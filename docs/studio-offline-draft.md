# Studio order costing draft: scope and rollout

## What this change supports

An authorized, signed-in studio owner can opt to save the numeric costing fields from an already-open **Orders → New order → Costing** form. The draft is scoped to the current account and studio, in the same browser tab, with a 24-hour restore window. Restoring conflicting values asks for confirmation first. The save requires no network, does not create an order, and reconnecting does not submit it. Confirmed order creation clears a restored draft; owners can remove retained costing explicitly, and sign-out clears local costing drafts in that tab.

Only material, labour and other costs, an optional markup and optional manual price, currency and timestamp are written. There is no customer or staff ID in the payload, no order ID or creation request ID, no customer names, free text, measurements, dates, photos, attachments, payments, or cached app responses. Studio/account IDs only partition the storage key. A currency change blocks restoration and no numbers are converted implicitly. Session storage is not encrypted or guaranteed durable, so avoid using it on untrusted/shared devices.

A phone and tablet can **each** save a draft in their own open tab. This is not cross-device synchronization, cold-start offline Studio, or a payment queue. Current service worker intentionally does not cache Studio HTML or API data; this PR does not alter it or add a server endpoint. Existing reconnect/retry behavior on explicitly creating an order is unchanged.

## Cross-device follow-on, not implemented

- First define whether costing-only drafts are enough and decide server retention/deletion. Implement an authenticated owner-and-studio-scoped draft resource with explicit append/update operations; derive identity from the authenticated session, never a requester-provided owner. Enforce studio isolation in storage and recheck current permissions on every list/read/write/delete.
- Sync only an explicit opt-in from the owner after reconnect, over the authenticated session. Display **Device only**, **Syncing**, **Synced**, **Conflict**, or **Offline** as appropriate. A manual sync may send allowlisted costing values, not an order or payment. Resume the draft on the second device only after sign-in and an explicit restore.
- Give each draft a stable ID, expiry, and authoritative monotonic version. A version-checked update (for example `If-Match`) must reject stale writes with a conflict and show both versions so the owner can choose. Use an idempotency token for sync retries. Avoid wall-clock last-writer-wins, queued order mutations, and implicit overwrite. Creating an order remains an independent, explicit operation with its existing duplicate protections.
- Test both devices through app entry against identical authenticated fixtures; include reconnect, permission revocation and studio switch, expiry, stale revisions, simultaneous edits, retrying the same sync request, and confirmation that no order/payment is created. Verify a signed-in physical phone/tablet, then stage rather than enabling broad rollout by default.


## Cross-device follow-up
The review branch adds an optional online transfer for costing numbers only. In New Order → Pricing, use **Check synced costing** before writing. A draft remains attached to the verified account and studio until removed or replaced; local drafts still expire separately. On a second device signed into the same studio, review and explicitly apply the values. Neither reading, applying, saving nor removing a draft creates an order. Each replacement and removal requires the exact last-seen revision; a conflict leaves both the server draft and current form unchanged.

Only the owner can use the feature. No customer identifiers, measurements, images, notes or payment data are captured. Device A and B must be online at transfer time. No cached offline startup, background queue, or automatic merge is added. This follow-up requires the additive database migration and a manually reviewed merge. Before promoting, run GitHub checks and repeat the flow from phone and tablet against an isolated test studio.
