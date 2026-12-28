# Standalone studio app — development phase
Dependency: reviewed #431 candidate commit 8283610fa2ec10da1eb4f962fc09fc61c7a2a65d. This is a separate draft, not part of the consolidated release.
 
## Architecture and scope
The Capacitor native development package ships local application UI and assets, **not** a remote website or public-site WebView URL. The native secure storage bridge keeps refresh tokens in device-protected storage; access tokens stay in memory. Existing HTTPS native API routes provide actual studio records when authorized and enabled. This is a bundled cross-platform app, not a claim that every screen is implemented in platform-specific Swift/Kotlin UI.
 
This phase provides current-studio identity from the already authorized session, role-aware Home/Customers/Orders/More, compact studio statistics, authorized customer directory/profile, existing customer creation/edit and draft measurement entry, and scoped order summaries. Existing writes remain guarded by the server. Unavailable modules are marked Planned, not clickable fake screens or website redirects. Home and More no longer offer a “full studio in browser” substitute. Account recovery and new-account provisioning remain explicit external account flows (not automatic navigation or part of the signed-in studio). Until native equivalents are reviewed, these are gaps, not complete native functionality.
 
Current session authorization pins the active studio profile membership. A genuine switch requires listing active memberships and a server transaction selecting an authorized membership and rotating/revoking native credentials. No untrusted shop ID override, local selection illusion, or unreviewed multi-studio API is added.
 
## Next phases
1. Test native account recovery/verification, studio-switch session rotation, privacy and identity controls.
2. Complete role/plan-aware order creation and adjustments, production board, fittings/tasks, measurements confirmation and actual authorized server writes.
3. Add finance, costing, inventory, sales/receipts and staff functions with independent permissions, immutable audit, explicit payment confirmation and safe idempotency.
4. Native Academy, apprenticeship, notification centre, optional AI/voice and privacy scopes; no hidden data collection or paid AI activation.
5. Accessibility, Android/iOS device and network tests, secure offline drafts, stale/revoked session and cross-studio isolation regression, legal and company approval. Store distribution only after full supported workflows and security/legal review, protected signing custody and target SDK/OS requirements.
 
## Release constraints
Production release guard remains unchanged. This change neither activates native API flags nor enables billing, signing, uploads, paid tools, or production rollout. Browser harness uses synthetic API interception and cannot substitute for physical-device tests, real backend validation, or app-store approval.
