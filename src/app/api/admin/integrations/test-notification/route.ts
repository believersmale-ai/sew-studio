import { getSystemAdminSession } from "@/lib/db/session";
import { getSettings } from "@/lib/integration-settings";

const SUBJECT = "Sewsiness email delivery test";
const BODY = "This is a one-time test of Sewsiness email delivery through Google Apps Script. No customer data or action is involved.";

export async function POST(request: Request) {
  const json = (ok: boolean, message: string, status = 200) =>
    Response.json({ ok, message }, { status, headers: { "Cache-Control": "no-store" } });
  const session = await getSystemAdminSession();
  if (!session) return json(false, "Platform administrator sign-in required.", 401);
  if (!session.isSuper) return json(false, "Only a platform owner can send this pilot test.", 403);
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") ?? "")) return json(false, "JSON required.", 415);
  const input = await request.json().catch(() => null);
  if (input?.target !== "apps-script") return json(false, "This test supports Apps Script only.", 400);
  const email = session.email.trim();
  if (!/^[^\s<>,;@]+@[^\s<>,;@]+\.[^\s<>,;@]+$/.test(email) ||
      (input.to !== undefined && (typeof input.to !== "string" || input.to.trim().toLowerCase() !== email.toLowerCase()))) {
    return json(false, "Test delivery is limited to your signed-in administrator email.", 400);
  }
  const { apps_script_url: url, apps_script_secret: secret } = await getSettings(["apps_script_url", "apps_script_secret"]);
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url) || secret.length < 32) {
    return json(false, "Save the Apps Script deployment URL and matching shared secret first.", 409);
  }
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ channel: "email", recipient: email, title: SUBJECT, body: BODY, type: "integration_test", secret }),
      signal: AbortSignal.timeout(10_000),
    });
    const reply = response.ok ? await response.json().catch(() => null) : null;
    if (reply?.ok === true) return json(true, "Google accepted the test email. Check your inbox or Spam to confirm receipt.");
    if (reply?.code === "pilot_only") return json(false, "The Google script does not allow this test address in pilot mode.", 502);
    if (reply?.code === "sender_unverified") return json(false, "Google has not verified hello@sewsiness.com as a From address for this deployment.", 502);
    if (reply?.code === "quota_exhausted") return json(false, "The Google sending account has no remaining daily email quota.", 502);
    if (reply?.code === "unauthorized") return json(false, "The saved secret does not match the Apps Script project.", 502);
  } catch {
    // Do not expose secrets, response bodies, or ambiguous delivery details.
  }
  return json(false, "Google did not confirm the test. Check your inbox before trying again.", 502);
}
