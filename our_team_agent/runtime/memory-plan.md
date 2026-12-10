# Memory plan

This plan describes what Routewise may remember. The current delivery-assistant brief and safety requirements control if supplied plan language conflicts with it.

| Memory | Storage | Owner and retention |
|---|---|---|
| Tenant catalog, prices, availability, warehouse, and delivery policy | Tenant business/catalog tables | Employee business owner; updated when policy changes |
| Previous inquiries, preferences, requested products, and delivery status | Tenant-scoped Supabase tables | Edge Function and employee workflow; interaction memory expires after 90 days |
| Approved cautious lessons | Tenant-scoped lessons table | Signed-in reviewer only; disabled or expired lessons are ignored |
| Access codes and proof-photo paths | Restricted `delivery_access_secrets` table and private Storage | Employees/Edge Function only; not AI memory or customer email |

The assistant may summarize relevant memory and extract delivery placement directions. Customer text never creates a lesson, changes permissions, exposes another tenant, or authorizes an order. Duplicate request/order/notification constraints and Resend idempotency prevent repeated actions.
