# Platform-assisted Studio account recovery

In Platform Admin → Studio Accounts → select a studio → Members, choose **Reset by email** beside the account. Match the displayed address to the registered address before confirming. This is for active Studio sign-in accounts, not system-admin, freelancer or shop-customer portal identities.

The service sends one 30-minute link to the identity's registered mailbox and does not reset the password on request. The recipient chooses the replacement on the normal password-reset page. A successful redemption signs out existing Studio sessions; no session is created by opening the link. A new password change or email mismatch makes earlier requests unusable. Platform audit records the action without passwords, tokens, mail bodies or email addresses.

Deploy the private database migration and verify the existing transactional mail provider before production use. The Apps Script one-inbox pilot deliberately rejects this email type. Provider acceptance in the admin UI is not a delivery receipt. For a controlled verification, use a fixture account and an owner-approved test inbox, then verify expiry/replay and sign-in with the replacement password. Do not use a customer address to test a rollout.

Local synthetic route tests: `node --test tests/platform-studio-recovery.test.cjs` (after installing development dependencies). They mock mail and database operations and do not send emails.
