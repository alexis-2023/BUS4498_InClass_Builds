# Mustang Feed & Supply active catalog

This is made-up demo data for BUS 4498 testing. The database seed is the source the agent reads at runtime.

| SKU | Product | Price | Availability |
|---|---|---:|---|
| FEED-50 | All-Purpose Feed | $24.00 per 50 lb bag | Available |
| ALF-20 | Alfalfa Hay Bale | $20.00 per bale | Available |
| BED-20 | Pine Bedding | $18.00 per bag | Available |

Mineral Block (`MIN-01`) is retained in Supabase as an inactive historical product and is not offered by the active catalog or AI assistant.

Business policy: the assistant may answer catalog questions and prepare delivery drafts. It never changes prices, confirms an order, decides delivery-zone eligibility, changes status, exposes an access code, or sends an email without a reviewer decision. The demo warehouse is fictional and has a 50-mile delivery zone with an $8 delivery fee below the free-delivery threshold.
