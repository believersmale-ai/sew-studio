# Studio operational authorization — bounded review draft

Original reviewed baseline: upstream Sewsiness main `f5e7f584fa1ecd0241b19730c640ecc2f9ebde04`.
Review successor baseline: `72157f484114af58fa04ba1e1a5986f7c7b4810e` plus only the reviewed security delta and the trainee dashboard compatibility correction.
This draft changes operational data routes only; it does not activate billing,
change Academy enrollment, deploy code, or process live records.

## Decisions retained

- Owner continues to oversee studio-wide records and all approved workflows.
- Trainers retain their documented oversight of all studio orders/customers,
  including the cost data already shown within order views, unless an explicit
  finance restriction applies. Trainer tasks are their own and assigned mentees'.
- Staff and permitted trainees retain assigned orders and the existing unassigned
  production-board work. Customer detail and list are limited to customers whose
  orders are actually assigned to them.
- A trainee's personal Orders and Board grants remain distinct. Active membership
  and legacy profile flags must agree; an explicit platform role restriction wins.
  Board-only changes are limited to production status/stages. The trainee home
  uses a server-verified assigned-only summary and opens Board rather than full
  Orders when Board is the only grant. No false empty-work state or general Orders
  request is needed. Explicit Orders/Board grants are reflected by the role API
  and interface while explicit denies remain authoritative.
- Explicit platform role overrides continue to apply. A finance grant for a
  restricted role reveals only that role's authorized orders/payments, never all
  studio orders. Owner-only payment recording remains owner-only.
- Operational team/settings lookups retain minimal fields when the management
  menu is not granted. Incidental task/order relations do not expose contact
  details, financial fields, or unrelated customer records.
- Dashboard requests do not create missing settings records, and existing expired
  trials remain read-only, not erased. Suspended/removed/revoked sessions fail.

## Synthetic regression

Run on a disposable migrated PostgreSQL cluster on 127.0.0.1:54981 and local
application on 127.0.0.1:34981, using the same disposable database for both.
The fixture test resets that database's system role overrides and inserts fake
accounts, orders, tasks and payments; never use an existing deployment DB.
`STUDIO_ROLE_TEST_DB=postgres://postgres@127.0.0.1:54981/postgres STUDIO_ROLE_TEST_URL=http://127.0.0.1:34981 node --test tests/studio-data-access-db.test.cjs`.

The test exercises real HTTP, session cookies, and PostgreSQL RLS across two
synthetic studios. It includes owner/staff/trainer/trainee roles, board-only
grant and allowed stage write, explicit deny/grants, finance, scoped customers,
task embeds, roster/settings disclosure, expired trial, suspended studio,
removed profile, expired session, and cross-tenant denial. The complementary
`tests/studio-role-browser.cjs` exercises real sessions at 390px and 1440px,
including a Board-only trainee and an explicit platform Orders grant / Board
deny. It uses the same private loopback parameters and must only run on the
disposable synthetic fixture.

Scoped filter tests found a real shared SQL builder bug: constructing an
untyped array made PostgreSQL infer text and reject UUID comparisons. Parameterized
IN lists preserve per-column PostgreSQL inference without changing values or
interpolating SQL input.

## Further release gates

This is not a blanket change to every legacy menu. The global permissive
fallback remains for unrelated routes pending a route-by-route compatibility
audit. In particular check native/device endpoints, nested customer and
measurement mutations, assistant/export data, independent commerce, external
uploads, and remaining administration tools before production claims.
Run full CI, review owner and trainee/board mobile/desktop UI against actual
synthetic sessions, and reconcile with the separate registration, Academy,
Style Assist, splash and legal workstreams before any merge.
