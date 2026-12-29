import { NextResponse } from "next/server";
import { getTenant } from "@/lib/db/session";
import ZAI from "@/lib/ai-client";
import { styleConfiguration } from "@/lib/style-assist-provider";
import { reserveStyleAttempt,stylePlan,styleError } from "@/lib/style-assist.server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

interface SummaryBody {
  orderCount?: number;
  totalSales?: number;
  outstanding?: number;
  statusBreakdown?: Record<string, number>;
  paymentsThisMonth?: number;
  upcomingFittings?: number;
  customerSources?: Record<string, number>;
  [key: string]: unknown;
}

const SYSTEM_PROMPT =
  "You are a business advisor for a custom tailoring atelier in Ghana (currency GHS). Respond with ONLY valid JSON (no markdown).";

function buildUserPrompt(summary: SummaryBody): string {
  return [
    "Here is the studio's current data summary:",
    JSON.stringify(summary),
    "",
    "Provide 3-5 short, specific, actionable insights (one sentence each) for the atelier owner.",
    "Focus on outstanding payments, production bottlenecks, staffing, and client acquisition.",
    "Return JSON with this exact shape (no markdown fences, no extra text):",
    JSON.stringify({ suggestions: ["string", "string"] }),
  ].join("\n");
}

function stripJsonFences(text: string): string {
  let out = text.trim();
  if (out.startsWith("```")) {
    out = out.replace(/^```(?:json)?\s*/i, "");
  }
  if (out.endsWith("```")) {
    out = out.replace(/```\s*$/i, "");
  }
  return out.trim();
}

export async function POST(req: Request) {
  try {
    // Tenant guard — only authenticated users of a shop can call this route.
    const ctx = await getTenant();
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if(ctx.role!=="madam") return NextResponse.json({error:"Owner access required"},{status:403});
    const plan=await stylePlan(ctx);
    const config=await styleConfiguration();
    if(config.provider!=="anthropic" || !config.textReady) return NextResponse.json({error:"The separate Anthropic Trend Insights connection is not enabled."},{status:503});
    const body = (await req.json().catch(() => ({}))) as SummaryBody;
    if(body.consent!==true) return NextResponse.json({error:"Confirm permission to send the aggregate summary to the AI provider."},{status:400});
    const summary:SummaryBody={};
    for(const key of ["orderCount","totalSales","outstanding","paymentsThisMonth","upcomingFittings"] as const){
      const n=body[key]; if(typeof n==="number" && Number.isFinite(n) && Math.abs(n)<=1e12) summary[key]=n;
    }
    const userPrompt = buildUserPrompt(summary);
    await reserveStyleAttempt(ctx,plan,config,"text");

    const zai = await ZAI.create();
    const completion = await zai.chat.completions.create({
      messages: [
        { role: "assistant", content: SYSTEM_PROMPT },
        { role: "user", content: userPrompt },
      ],
      thinking: { type: "disabled" },
    });

    const raw = completion.choices?.[0]?.message?.content || "";
    const cleaned = stripJsonFences(raw);

    let parsed: { suggestions?: unknown };

    try {
      parsed = JSON.parse(cleaned);
    } catch (err) {
      return NextResponse.json(
        {
          error: "AI returned invalid JSON",
        },
        { status: 502 },
      );
    }

    const suggestions = Array.isArray(parsed.suggestions)
      ? parsed.suggestions.filter((s) => typeof s === "string").map((s) => String(s))
      : [];

    return NextResponse.json({ suggestions });
  } catch (err) {
    return styleError(err);
  }
}
