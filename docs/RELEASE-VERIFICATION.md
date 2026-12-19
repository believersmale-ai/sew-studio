# Sewsiness release verification

A green pull request is **validated in GitHub**, not **live on Railway**. Record the PR links, target GitHub commit, Railway deployment ID and commit, database migration evidence, and smoke-test results in the release record.

## Before promotion

1. Check the fork's current `main` against the branch the Railway service deploys. Review every commit that will ship, not just the latest pull request. Verify the exact candidate has successful release, TypeScript and PostgreSQL checks; do not infer success from an earlier commit.
2. Rehearse the upgrade on staging PostgreSQL with synthetic records representing the previous release. Verify a recent backup and a tested restore path before scheduling a production migration. Railway runs `npm run db:migrate` during pre-deploy; startup also runs the migration runner. Verify the required migrations in `private.schema_migrations` on the intended database using approved read-only access. Never paste database connection strings or customer records into a release log.
3. Keep the previous Railway deployment ID and review whether the preceding app is compatible with the resulting schema. Rolling back a Railway application does not undo a database migration. If a migration fails, inspect the schema and its ledger before retrying; do not manually mark an unverified migration as complete.

## Hosted public smoke test

Run with Node.js 22 or newer, using the canonical host for the environment:

```sh
node scripts/check-release.mjs https://www.sewsiness.com
```

This checks the health response, public homepage and public Academy over HTTPS. It uses no session, writes no application data, and exits non-zero if a check fails. It does not verify which commit is serving, database schema, authenticated workflows, checkout, or tenant isolation. A healthy public page is not proof the new feature is live. Verify the deployed commit separately in Railway and check it contains the release changes.

## Browser checks before release

The **Studio browser validation** workflow runs six suites against a production build backed by a disposable PostgreSQL database. It checks studio sign-in and registration entry, account and notification controls, Academy entry, the public header and footer, interrupted order recovery, and ready-to-wear checkout on phone and desktop sizes. Checkout handoffs are simulated; the job has no live payment credentials and does not create live orders.

To run the same checks locally, build with `npm run build`, install Playwright 1.57.0 with Chromium in a local test runner, set `NODE_PATH` to that runner's node_modules, and point `DATABASE_URL` at a disposable loopback database named `rtw_showcase_fixture`. Then run `bash scripts/check-studio-browser.sh`. The script rejects non-local URLs before applying migrations. The scheduled public smoke workflow also checks the exact `/studio` path used by the Android APK, Academy, the public shop, database readiness, and the Studio web-update identifier.

## Pilot checks that still need a person

- **Android:** use the current Sewsiness test APK and an approved account. Compare one existing Studio record to the browser without editing it. Leave the app inactive for 20 minutes, reopen it, and confirm sign-in is required. Separately check file and print behavior on a physical phone.
- **iPad:** a signed build and an app record in App Store Connect are needed before TestFlight. Use the same live Studio URL. Verify sign-in, account permissions, idle sign-out, and file and print behavior on a physical iPad before inviting testers. Simulator success alone does not produce an invite link.
- **Payments:** test checkout in Paystack test mode first. Any live transaction must be separately authorized, with a nominated tester and explicit reconciliation or refund instructions. Do not enter real customer details in a demo.

## Academy release acceptance

Verify first on staging. Use dedicated test accounts and sample data for any authorized production checks.

| Scenario | Required result |
| --- | --- |
| Existing studio account | Open a published course from the studio, enter the LMS and enrol without another email code. Resume progress after reloading. |
| Signed-out public visitor | Browse the catalogue and free previews. Enrolment still requires the existing email verification. |
| Course order | The public Academy and signed-in LMS both show START, START Tools, RUN, RUN Tools, GROW, GROW Tools in that sequence. |
| Official curriculum | The four intended shared programmes are withdrawn, the online courses remain published, and existing cohort history is retained. Confirm the four intended rows in staging before promotion. |
| Suggested templates | An eligible studio can copy and edit a template. A second studio cannot see its copy, and edits do not change the shared source. |
| Mobile and keyboard | On a narrow screen, navigate from catalogue to lesson and back without clipping. With the keyboard, verify visible focus and access to enrol, navigation, and admin confirmations. |

For the current Academy release, the two new database migrations are `20270201_studio_academy_identity.sql` then `20270202_academy_curriculum_templates_and_order.sql`. Record public and authenticated outcomes separately. If actual access is unavailable, label the corresponding verification **not run**, not **passed**.
