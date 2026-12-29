# Combined compliance candidate — review and release checklist

This document describes the test and operational acceptance process for the integrated candidate. It is not evidence of legal registration, regulatory approval, existing production practices or certification. No operational data, credentials, regulator submissions or actual certificate information should be committed.

## Scope and acceptance gates

- Optional platform-admin MFA enrollment remains off by default. Existing enrolled-factor authorization cannot be bypassed by disabling enrollment. Secure encryption-key custody, independent restore, offline recovery codes and an organisational recovery process are operational prerequisites; no live key or enrollment is included.
- Keep the verified staged #402 professional assistant, local operations, user/studio consent and existing free-tier feature gates intact. The paid OpenAI draft is excluded.
- Governance records and platform-security event metadata are super-admin only. Privacy request and retention operations must separately require a current, explicitly designated reviewer grant; the super-admin role alone never grants access to the requests.
- Permit only privacy-management paths to bypass paid-plan write restrictions when the independently authenticated identity, studio ownership and role/menu checks allow it. No exemption for customer profile edits, measurements, order/payment mutations, exports or any other business operations.
- Separate customer marketing permission from account/AI permission. No inference or transfer of customer information to AI. Notices and versioned permissions require actual evidence; withdrawal works without paid access, and future marketing must fail closed.
- Data rights and retention work is review-only: no uncontrolled data exports, automatic deletion, external email or customer-data disclosure. Legal holds, responsibility disputes, and retention constraints require authorised review.
- Export and security evidence must be minimised and privately scoped. No raw customer data or actor identifiers across tenants in aggregate compliance view. Append-only metadata is not privileged-owner-proof/WORM.
- Backup and configuration/media/isolated restore evidence must distinguish fixture tests, hosted workflow results and actual authorised production tests. Never infer live encryption, data residency, restorable backup or compliance based only on code presence or synthetic evidence.
- No external data processing, paid account creation, real provider call, production change or deployment is authorised by a review candidate.

## Verification

1. Verify each exact reviewed input tree and base; apply only its delta from the shared #402 checkpoint. Review all overlaps, migration prefix uniqueness, authority and route changes. Verify the final diff against the exact upstream #282 baseline and exclude unrelated changes.
2. Run full optimized production build and TypeScript.
3. Run focused policy, route and disposable PostgreSQL tests: administrator roles/revocation, explicit reviewer grant, tenant membership and read-only plan, privacy mutation methods/path allowlist, incident/audit integrity, export no-store and owner-only, consent/AI gates and shared free budget, backup synthetic workflow guards.
4. Exercise actual compiled browser UI at phone and desktop widths with synthetic identities, mocked/loopback requests only. Check both governance and rights views, denied roles, withdrawal independent of plan, no automatic mutation and assistant feature gates.
5. Report exact GitHub draft head/tree, passed tests, hosted CI pending/failed checks, known operational/legal work and visual previews. Repository publication does not imply production deployment or regulator compliance.

### Forward-only reconciliation
The upstream checkpoint already contains migration 20270223. To safely upgrade existing installations, preserve that migration byte-for-byte and apply new migration 20270227 after optional MFA schema 20270226. This replaces the metadata-only mirror function to include admin_security events; no historic data/backfill, no credentials and no live enrollment.
