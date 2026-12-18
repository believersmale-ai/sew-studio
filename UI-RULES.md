# Sewsiness UI rules

Approved scope: presentation-only cleanup. Keep the existing Sewsiness logo, maroon #800020, white backgrounds, one font (Inter), restrained gold only where the brand already uses it, consistent spacing. Do not change database schema, authentication, API contracts, business logic, calculations, payment validation, feature access, or studio membership permissions. Preserve all existing features and fields.

- Use headings, plain rows and dividers instead of nested cards. Show each piece of information once per screen. Use exactly one responsive workspace masthead and page title at all viewport sizes. Do not repeat a page or section title immediately below its active navigation label. Keep actual navigation labels, unique content headings, accessible labels, and dialog titles. Show the brand once on sign-in screens.
- One primary action per screen or modal; secondary actions are outlined. Keep functional controls, accessible labels and meaningful status indicators; remove decorative icons, sparkles and empty/flat charts.
- Remove the dashboard Smart Assistant and AI Trend Suggestions sections, not unrelated business functions.
- Replace grids of zero-value stat cards with counts in tabs or a single summary line.
- Use customer instead of client in user-visible copy, sentence case and short plain labels. Use correct singular/plural.
- Provide clear loading, empty and error states; an empty state explains what to do next. Preserve real errors rather than treat failures as empty records.
- At least 44 px touch targets; mobile layouts must not overflow at 320 px. Keep forms complete, clear and responsive.
- Owner dashboard order: urgent orders, money, New order / Add customer / Take measurement / Record payment, production stages, active orders. Other actions belong in More; studio search and setup remain reachable.
- Keep a searchable, section-grouped menu of all destinations allowed for the current role and studio, consistently available on desktop and mobile. Prioritize up to four direct mobile destinations plus More; keep every other authorized destination accessible in More. Do not hide authorized functionality for visual simplicity. Preserve operational summaries outside the concise dashboard in Studio overview. Navigation filtering must respect existing studio options, role grants and training permissions.
- Team: title Team members, counts in tabs, no gender tag on roster rows (retain the registration and edit fields).
- Use shared header, section, row, button, form and state components. Group pages by dashboard, list, detail, form or settings; reread these rules per group.
- Show individual snapshots and obtain explicit owner approval before committing UI reviews. The owner approved this redesign and authorized a pull request to main on 17 December 2026. Keep the PR separate from main until it is reviewed and approved for merge; do not deploy directly. Build and regression validation where possible. Never present a mockup as a live-app screenshot.

## Approved recovery exception (17 December 2026)

- Restore the existing photographic login and burgundy/gold presentation, not the plain workspace style. Keep one brand mark and the current full registration/authentication flows.
- Every signed-in studio may browse published Academy-wide curriculum outlines when the platform and role permit; exclude studio-only programmes, drafts, criteria, materials and personal records. Keep training operations subject to existing Academy eligibility and permissions. Core operations must not depend on selected business type, and intentional platform switches and subscription rules remain intact.



## Approved existing-account Academy learning exception (17 December 2026)

- Existing authenticated studio members use their current account to enter free published online Academy learning without a second email verification. Resolve learner ownership by the immutable authenticated user ID, not by matching email. Preserve separate email-only learner records, public visitor verification, privacy, studio role/platform controls, and private apprenticeship eligibility. A bounded additive learner-identity migration is required for this explicit authentication exception; no unrelated auth or data changes.

## Approved Academy curriculum exception (18 December 2026)

- Online business courses and apprenticeship curriculum are different catalogues. Set START, START Tools, RUN, RUN Tools, GROW, GROW Tools order and allow Academy admins to reorder the courses without changing content or enrolments.
- Withdraw the exact Academy-wide curriculum programmes START, RUN (all exact copies) and GROW; do not delete learner records or studio-specific programmes. Allow Academy admins to withdraw and restore published curriculum. Existing learners can finish; no new enrolments into withdrawn programmes.
- The Academy-wide default publishes suggested templates, not enrolment targets. Signed-in studios may browse outlines; eligible owners/trainers customize independent studio copies. Preserve shared originals, tenant boundaries, draft privacy, and training eligibility. Protect curriculum already in use; make a fresh version instead of rewriting learner history.
- Public website: keep existing brand, content settings, site destinations, shopping, order tracking, registration, live/replay sessions, learning and verification. Put published Academy courses before the registration form; keep all actions reachable.
