# Native authentication integration gates

The native access verifier is internal and must not be used as an RLS bypass. No public login, refresh or protected business endpoint is enabled by this change.

Before exposing authentication:
- Verify actual PostgreSQL schema, credentials status and account revocation semantics. Reuse existing password verification, rate limiting and lockout logic; never introduce a parallel password store.
- Bind session creation to server-verified identity and current studio membership, not client-supplied roles or studio IDs.
- Revalidate account and membership during refresh in the same transaction; revoke sessions on password reset, account disablement and membership removal.
- Integrate a request-scoped RLS client and existing menu/role/plan authorization before exposing business data.
- Test expired, revoked and replayed tokens, removed membership, suspended studio, forced password change, concurrent refresh and cross-studio access on isolated PostgreSQL.
- Implement secure device storage before delivering refresh tokens to the native client.
- Keep the production release guard active until review and physical-device validation pass.
