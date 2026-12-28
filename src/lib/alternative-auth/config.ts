export const CANONICAL_AUTH_ORIGIN = "https://www.sewsiness.com";
export const GOOGLE_CALLBACK = CANONICAL_AUTH_ORIGIN + "/api/auth/google/callback";

export function authConfig() {
  // Production never accepts a caller-supplied host, RP ID, callback or origin.
  const googleId = process.env.GOOGLE_OAUTH_CLIENT_ID?.trim();
  const googleSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim();
  const google = process.env.SEW_GOOGLE_LOGIN_ENABLED === "1" && Boolean(googleId && googleSecret);
  const passkeys = process.env.SEW_PASSKEYS_ENABLED === "1";
  const googleRegistration=google&&process.env.SEW_GOOGLE_REGISTRATION_ENABLED==="1";
  return { google, googleRegistration, passkeys, googleId, googleSecret, origin: CANONICAL_AUTH_ORIGIN, rpID: "www.sewsiness.com" };
}
