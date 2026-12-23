# Design measurements and Academy practice planner

**Measurements are separate from the drawing**. Designers keep unchanged
editable front/back illustrations and an optional measurement panel:
- Body dimensions and finished garment dimensions are distinct. Inches are the
  default; centimetres can be selected. The stored values stay in centimetres
  and unit switching never changes their physical length.
- Common fields are shown first; expand for the remaining standard fields.
- An owner may choose a customer directly, even without an order, and copy a
  specific saved **Confirmed** measurement set (or select a linked order and
  its customer). Draft sets are excluded. Allowed body dimensions and recorded
  finished garment dimensions are copied separately; no customer name, notes,
  contact information or approval is stored in the draft. The original saved
  measurement record is never written. Manual draft edits remain independent.
- Older design documents without measurements continue to open.

In an Academy-enabled studio, trainers and apprentices open **Curriculum →
Practice design planner**. The practice tables and endpoints are separate from
customer/order/design-production records; there is no link to a real order,
and the practice UI never reads the customer measurement API.

- Trainers create sample exercises and publish them to currently assigned,
  active apprentices in their own studio. Published exercises are read-only
  unless the trainer returns them to draft.
- Apprentices create independent drawings and measurements or start a private
  copy of a published exercise. They may submit to their assigned active
  trainer; submitted work is locked until review or a request for changes.
- Trainers can see and review only submitted work from their own active
  apprentices. They can add feedback and mark reviewed or request changes.
  Feedback remains in the learning workspace, not a live customer or grade
  record. A changed mentor or inactive membership cuts off prior access.
- Platform menu/role permissions, Academy entitlement and plan write limits
  apply. No new curriculum programme, grade, inventory, order, cost, invoice
  or payment is created. Use sample data and fabric images, not customer
  photos/measurements, for practice.

The browser suite exercises desktop owner, desktop trainer, mobile apprentice
and the separate panel (no measurement text rendered in the SVG). The disposable
database suite verifies cross-studio isolation, trainer assignments, immutable
submissions, review/resubmit and the read-only confirmed-measurement copy.
