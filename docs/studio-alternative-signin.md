# Studio sign-in pilot: Google and passkeys

These options ship **disabled** by default. The original email/password,
password recovery, notification mail, registration, and native app routes stay
unchanged. No new user accounts are created via Google. An existing Studio
member first signs in normally, opens their own Profile → Password & security,
confirms their current password, then links Google or adds a passkey. Google is
bound by its immutable subject and verified matching email, never email alone.
Platform administrators and freelancer accounts are excluded in this first release.

## Setup gate (owner-controlled, separate from Google Apps Script email)

1. Verify the database migration and full CI in the isolated/staging build.
2. Create a dedicated Google OAuth **Web application** client for Sewsiness in
   the owner's Google Cloud project. Configure the required consent screen,
   authorized domain, and exactly
   `https://www.sewsiness.com/api/auth/google/callback` as the redirect URI.
   Needed scopes only: `openid email`. No Gmail scopes, no refresh token
   persistence, no email-provider changes. Do not copy OAuth credentials into
   GitHub, screenshots, chat, or logs.
3. Configure `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET` as
   server-only deployment secrets. Default-disabled feature flags:
   `SEW_GOOGLE_LOGIN_ENABLED=1`, `SEW_PASSKEYS_ENABLED=1`. Enable only after
   the responsible owner approves a staged pilot, not by setting them locally
   in production. WebAuthn origin and RP ID are fixed to
   `https://www.sewsiness.com` / `www.sewsiness.com`; bare-domain, preview,
   and embedded browser origins do not offer these buttons. No native
   Capacitor WebView Google OAuth: use system-browser/native auth integration
   in a later separately tested app build.
4. Test owner-controlled disposable account on desktop Chrome/Safari, Android
   Chrome and iPhone Safari. Validate Google link/unlink, cancellation, wrong
   account, verified email mismatch, sign in, revoked Studio membership,
   suspended account, password reset, and password fallback. Test fingerprint,
   Face ID or device PIN using device passkeys. Passkeys do not expose
   fingerprint or face data to Sewsiness. Real Google consent and physical
   devices are not validated by the local virtual-authenticator suite.
5. Only then enable for real Studio accounts. Keep the existing password and
   recovery routes. Turn flags off if either new route fails; the original
   sign-in remains available. Changing/resetting the password invalidates all
   previous linked sign-in methods; reconnect Google and replace old passkeys
   with the new password. Removing a method signs out other web sessions.
   Native and Academy identity systems are intentionally unchanged.

Authentication is based on one-time five-minute provider intents, host-only
secure cookies, explicit reauthentication, exact OIDC nonce/state/PKCE and
signature/issuer/audience/expiry enforcement, WebAuthn origin/RP and required
user verification, transactional account/session locks, password-version
binding and normal Studio role/membership checks. Only hashes, verified
provider subjects and public passkey material are persisted; no Google access
tokens or biometric samples are stored. Connection and key management require
the current password. The existing one-day session and idle logout apply.

The integration test uses an explicitly named disposable PostgreSQL database,
locally signed fake Google tokens validated by the real verifier, and Chromium
virtual WebAuthn credentials. It does not contact Google's OAuth endpoints or
the public website. Production dependencies are audited by normal CI.


## Controlled browser passkey pilot

The global `SEW_PASSKEYS_ENABLED` gate remains disabled by default. Do not enable it publicly to test a single synthetic account. In a specifically approved, controlled pilot, set `SEW_PASSKEY_PILOT_MODE=1` and `SEW_PASSKEY_PILOT_USER_IDS` to a private comma-separated list of up to 40 exact existing synthetic studio-account UUIDs (not email addresses). Setting either pilot variable invokes the strict pilot; missing/empty/invalid mode or IDs deny passkey enrollment and sign-in for every account. To leave pilot mode, remove both variables only after explicit public-launch approval. Never paste these identifiers into public logs/screenshots. No migration or additional cryptographic secret is required by this pilot gate.

Eligible accounts must still satisfy all existing account, session, studio, current-password, WebAuthn and enrolled-factor checks. Eligibility is checked independently at enrollment start, enrollment completion, and credential assertion completion; removing a user from the pilot prevents previously enrolled passkeys from authenticating. An excluded user may still remove their own prior passkeys after signing in with their password and completing any required MFA. Public capability checks return only ordinary feature booleans; they never expose allowlist membership or IDs. The anonymous passkey button may appear while a controlled pilot is active, but non-pilot credentials cannot be enrolled or used. Password and Google routes are unaffected.

Verify deployed schema first, then test only authorized synthetic accounts on physical browsers; keep Google flags off until the company OAuth configuration is approved. Re-disable the global passkey flag on any error. This is a browser pilot only; native app authentication remains separate.
