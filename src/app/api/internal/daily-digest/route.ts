import { getPool } from "@/lib/db/pool";
import { getSettings } from "@/lib/integration-settings";
import { authorizeDigestSchedule, digestDay, runStudioDigest } from "@/lib/studio-daily-digest";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const reply = (state: string, status = 200) => Response.json({ state }, { status, headers: { "Cache-Control": "no-store" } });
  if (process.env.SEWSINESS_DAILY_DIGEST_ENABLED !== "true") return reply("disabled", 404);
  if (!authorizeDigestSchedule(process.env.SEWSINESS_DAILY_DIGEST_SCHEDULER_SECRET, request.headers.get("authorization"))) {
    return reply("unauthorized", 401);
  }
  const now = new Date();
  if (!digestDay(now)) return reply("outside_window");
  try {
    const config = await getSettings(["apps_script_url", "apps_script_secret"]);
    const script = { url: config.apps_script_url, secret: config.apps_script_secret };
    const cap = Number(process.env.SEWSINESS_DAILY_DIGEST_MAX_ATTEMPTS || 40);
    const results: Record<string, number> = {};
    const deadline = Date.now() + 43_000;
    for (let i = 0; i < 4 && Date.now() < deadline; i++) {
      const current = new Date();
      if (digestDay(current) !== digestDay(now)) break;
      const state = await runStudioDigest(getPool(), current, script, cap, fetch, 4);
      if (state === "not_configured") return reply(state, 503);
      results[state] = (results[state] ?? 0) + 1;
      if (!["accepted", "failed", "unconfirmed", "suppressed"].includes(state)) break;
    }
    console.info("[daily-digest] Scheduled result", JSON.stringify(results));
    return Response.json({ state: "processed", results }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    // Do not expose recipient addresses, shared credentials, SQL or provider data.
    console.error("[daily-digest] Dispatch could not complete");
    return reply("unavailable", 503);
  }
}
