import { isEmail, requestSignIn, safeNext } from "@/lib/academy/auth";
import { clientIp, json, text } from "@/lib/academy/http";
import { tooManyRequests } from "@/lib/public-trainings";

export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  if (text(b.website, 50)) return json({ ok: true }); // honeypot
  const email = text(b.email, 254).toLowerCase();
  if (!isEmail(email)) return json({ error: "Please enter a valid email address." }, 400);
  if (tooManyRequests(`ac-ip:${clientIp(req)}`, 12) || tooManyRequests(`ac-em:${email}`, 5)) {
    return json({ error: "Too many attempts. Please wait a little and try again." }, 429);
  }
  try {
    const deliveryConfirmed = await requestSignIn(email, text(b.name, 120), safeNext(b.next));
    // A timeout might still deliver an email; allow the recipient to use the
    // issued OTP rather than misleading them or forcing an immediate resend.
    return json({ ok: true, deliveryConfirmed: deliveryConfirmed === true });
  } catch {
    console.error("[academy] sign-in request failed");
    return json({ error: "We could not request your code. Please try again." }, 500);
  }
}
