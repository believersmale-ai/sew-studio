# Native architecture and release gates

The current Capacitor remote WebView is a development wrapper, not the production architecture. Keep SEW_NATIVE_RELEASE blocked until the bundled client is reviewed. The Next.js server, database, migrations and secrets stay on Railway. A static export of the existing server application is not a supported substitute.

## Target architecture

Bundle a dedicated client with local navigation, startup artwork and offline recovery. Use a versioned HTTPS API at the canonical Sewsiness origin. Share validated business types and presentation components where practical; do not bundle server-only modules. Preserve the existing tenant and role checks on every server operation. Do not expose a native bridge to remote documents or arbitrary origins.

## Authentication

Design a separate native session exchange with short-lived access credentials and rotating revocable refresh credentials. Store refresh credentials only in Keychain or Android Keystore-backed storage. Never store passwords or reusable credentials in localStorage. Biometrics unlock local credentials only after explicit opt-in; they do not replace server authentication. Revoke on logout and account changes. Validate token audience, expiry, tenant membership and permissions server-side. Existing browser cookie sessions remain unchanged. No native token endpoint is enabled by this document.

## Device integrations

Use explicit user gestures for camera and file selection; retain server-side MIME, size and authorization checks. Register push tokens against authenticated users and studios, revoke on logout, and avoid sensitive notification payloads. Validate deep links against an allowlist and recheck authorization. Keep offline storage limited to non-sensitive assets until encrypted tenant-scoped storage and conflict resolution are reviewed.

## Release gates

- Bundled client starts without remote HTML and displays local branding offline.
- API authentication, rotation, revocation, tenant isolation and negative tests pass.
- Native bridge is unavailable to untrusted origins; external links open outside the privileged shell.
- Android and iOS physical-device tests cover keyboard, orientation, accessibility, camera, background/resume and logout.
- Dependency audit and production regression checks pass; signed release artifacts and privacy disclosures are reviewed.
- Only after these gates are met may the production release guard be replaced by a validated bundled configuration.

This is an architecture decision record, not an implemented native client or release approval.
