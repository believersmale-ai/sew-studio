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


// An explicitly configured pilot is fail-closed. Removing both variables is
// the only way to return to the separately approved global passkey behavior.
// Never expose this list from a public API or send it to the client.
const USER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function passkeyPilotEligible(userId: string, env: NodeJS.ProcessEnv=process.env): boolean {
  const mode=env.SEW_PASSKEY_PILOT_MODE, raw=env.SEW_PASSKEY_PILOT_USER_IDS;
  if(mode===undefined&&raw===undefined)return true;
  if(mode!=="1"||!raw||raw.length>1800||!USER_ID.test(userId))return false;
  const ids=raw.split(",").map(id=>id.trim().toLowerCase());
  if(ids.length>40||ids.some(id=>!USER_ID.test(id)))return false;
  return ids.includes(userId.toLowerCase());
}
