# Permissions and boundaries plan

Routewise helps small local-delivery businesses manage customer requests, orders, routes, proof photos, and approved notifications. The current delivery brief, safety constraints, and rubric control if supplied plan language conflicts with this plan.

## May do automatically

- Read the selected tenant's approved catalog, memory, business knowledge, and active reviewer lessons.
- Answer product questions from approved facts and extract draft products/placement instructions.
- Calculate totals from catalog rows and create a held draft order.
- Draft scheduled, out-for-delivery, and delivered notifications.

## Must ask an employee

- Approve, reject, edit, schedule, start, or complete an order.
- Decide that an address is in a delivery zone or override unavailable inventory.
- Approve a notification, call Resend, make proof visible, or create a lesson.
- Use Google route results to set an ETA; missing configuration or provider failure is an error, never a fake ETA.

## Never

- Invent prices, availability, delivery dates, fees, routes, zones, or ETAs.
- Send email or change order status without recorded employee approval.
- Expose access codes, proof photos, customer memory, or another tenant's records.
- Put credentials in frontend files, the repository, AI lessons, public logs, notification bodies, or proof captions.

## Enforcement

Supabase Auth identifies employees; `reviewers` and `business_members` authorize them. Operational tables use service-role access from the Edge Function and tenant filters; proofs are in a private bucket; access codes are in a separate restricted table. Unique constraints, status guards, Resend idempotency keys, the pause switch, and the `dry_run` path enforce the boundaries in code and database structure.

The owner can pause or resume the assistant. Customers can report a problem, which is recorded for employee review and cannot itself change an order decision.
