# Sewsiness daily WhatsApp alerts (staged, OFF)

This is a separate opt-in channel for the same studio actions as the email digest.
No existing email settings or sender change. No customer name, garment details,
measurement, notes, contact details, price or arbitrary text is sent. No work,
no message. A separate daily ledger prevents repeating a claimed send even if
Meta's response is lost. An ambiguous delivery is never retried automatically.

## Sender setup (owner approval required before live activation)

Use a dedicated Sewsiness business number that the owner controls, not an
unrelated WhatsApp profile. Create/confirm the Sewsiness Meta business portfolio,
WhatsApp Business Account, approved sender display name and Cloud API app. Do
not migrate an existing active number or change its billing without approval.
Review current country-specific [Meta rates](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing)
and the proposed daily maximum before enabling. Create a narrowly scoped
server credential for the sender and store it only in Railway secret variables.
The Graph API version must be a currently supported version selected in Meta.
Do not place API tokens, webhook verification values or app secrets in source,
URLs, chat messages, or test output.

Create and approve the following **utility** template (Meta decides category and
approval). Exact name: `sewsiness_daily_studio_alert`, English locale `en`.
No media or promotional content; static button URL `https://www.sewsiness.com/app`.
Body (six positional parameters matching the application):
```
Sewsiness | Daily studio alert
{{1}}.
Studio: {{2}}

Here is your requested operational summary:
Overdue orders: {{3}}
Orders due within 7 days: {{4}}
Today's fittings: {{5}}
Overdue tasks: {{6}}

Open your studio for full details. Reply STOP or turn off WhatsApp alerts in Studio Settings > Operations.
```
Button: **Open my studio**. Sample parameters: Good morning, A. Owner;
Sample studio; 2 (#1234abcd due 2027-01-10; +1 more); 1 (#9876abcd due
2027-01-12); 1 (#abcd1234 at 10:00 GMT); 0. Provider must approve this exact
format, category and locale. Each category is capped to two validated references
and the remaining count; details use Ghana dates/times and the existing
recipient-local greeting. The authenticated dashboard provides the full list.

## Deployment gates

1. Apply additive migration `20270214_studio_whatsapp_reminders.sql` through
   normal isolated validation. Existing preferences and data stay intact.
2. Configure `SEWSINESS_WHATSAPP_SENDER_PHONE` (international digits without plus),
   `SEWSINESS_WHATSAPP_PHONE_NUMBER_ID`, `SEWSINESS_WHATSAPP_GRAPH_VERSION`,
   `SEWSINESS_WHATSAPP_ACCESS_TOKEN`, `SEWSINESS_WHATSAPP_APP_SECRET`,
   and a unique random `SEWSINESS_WHATSAPP_WEBHOOK_VERIFY_TOKEN` (32+ characters).
   Keep `SEWSINESS_WHATSAPP_SETUP_ENABLED`, `SEWSINESS_WHATSAPP_DAILY_ENABLED`,
   and `SEWSINESS_WHATSAPP_TEMPLATE_VERIFIED` unset until explicitly authorized.
3. In a controlled staging deployment, configure Meta webhook for
   `/api/webhooks/whatsapp`, subscribe only to the messages event. GET handshake
   requires the verify token; POST verifies the raw HMAC and configured sender ID.
   Unknown messages are ignored. Only setup enabled lets a new owner verify.
4. Signed-in eligible owners enter their international phone, tick explicit
   consent, and open the one-time WhatsApp link. They must send the prefilled
   challenge from that exact number. No outbound OTP is sent. Request expires
   after 10 minutes, is one-time, and is hashed at rest. The actual inbound
   number and current active owner/login email must match. Owners can turn off
   at any time and STOP revokes subscriptions even when new setup is disabled.
   Changing phone or account requires a new consent; no imports/default-on.
5. Confirm the privacy notice covers WhatsApp provider transit, purpose,
   consent withdrawal and retention. Before real users see setup, test with
   an owned staging phone and one synthetic studio; verify wrong number,
   expired/replayed code, cross-studio access, opt-out, correct recipient,
   no details for completed work, no duplicate sends, provider delivery status,
   email independence, and mobile browser. Confirm template still utility,
   prepared spending cap and number. No real studio test until authorized.
6. `SEWSINESS_WHATSAPP_SCHEDULER_SECRET` must be independent of email, 32+ characters.
   `SEWSINESS_WHATSAPP_DAILY_CAP` must be explicitly set to 1–50; no implicit
   default. Separate trusted scheduler calls POST `/api/internal/whatsapp-daily-digest`
   every five minutes during **07:00–07:59 Africa/Accra**, bearer secret only.
   Body cannot change time/recipient. Up to four claims per slot; if more
   eligible studios exist than the daily cap, some are skipped.
7. Enable the three gates only after approved sender, signed inbound verification,
   actual approved template and controlled receipt have all been verified.
   Provider acceptance is not confirmed delivery. Signed status callbacks update
   accepted rows, with no recipient phone or text in the delivery ledger.
   A very early status callback before the provider ID is saved might not be
   recorded; reconcile with Meta dashboard rather than replaying a message.

Rollback: disable DAILY_ENABLED to stop new dispatch, keep webhook available for
STOP/status, and optionally disable SETUP_ENABLED to stop new opt-ins. Email
remains unchanged. Delete expired pending verification rows and review private
delivery retention in accordance with the approved privacy notice; do not
export customer phone numbers or challenge links into external logs.
