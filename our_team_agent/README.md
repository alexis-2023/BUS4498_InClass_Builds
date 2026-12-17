# Routewise Delivery Assistant

Routewise is the solo BUS 4498 final build: a reusable SaaS-style AI delivery assistant for small local businesses. The presentation tenant is the fictional Mustang Feed & Supply feed store, but the data model is tenant-ready for florists, landscapers, plumbing suppliers, and similar delivery businesses.

## Deployment status

The public submission URL is [RouteWise on GitHub Pages](https://alexis-2023.github.io/BUS4498_InClass_Builds/our_team_agent/). The existing [private presentation site](https://routewise-delivery-assistant.superdawn5.chatgpt.site) requires project access. See [final verification](FINAL_VERIFICATION.md) for test results and limitations.

The Supabase Edge Function uses the existing migrations and the canonical [Skill](agent/skills/customer-inquiry/SKILL.md). The deployment packages an identical copy under `supabase/functions/agent/SKILL.md`. Keep the two copies in sync. The runtime reads the packaged file before calling Anthropic. The public request limit is deployed on the Supabase project. The latest verified backend is Edge Function `agent` version 18. Set `CUSTOMER_SITE_URL` to the approved public storefront and `ROUTEWISE_STOREFRONT_SLUG` to the intended tenant if using a dedicated classroom business.

The public storefront uses routed Shop Products, Shopping Cart, Review Order, Confirmation, Ask a Question, and Track Order views. Customers select structured catalog products before entering delivery details; delivery and unloading instructions are optional, access-code fields resist browser autofill, and the cart is cleared only after a successful save. Employee Sign In opens a right-side drawer and, after Supabase Auth, the employee workspace opens in a separate tab. The employee view reviews inquiries and orders, edits/approves/declines pending work, schedules or reschedules routes, cancels eligible orders, calculates a real Google Routes ETA from the warehouse or previous completed stop, reveals restricted access details, uploads private proof photos, reports delivery issues, retains order history, and approves/sends Resend notifications.

AI drafts contextual customer responses and can flag when a request needs employee judgment. Fixed code extracts structured placement suggestions for employee review. A private browser key scopes inquiry memory across visits. Deterministic application code owns catalog prices, totals, availability, statuses, route order, ETA results, duplicate protection, pause behavior, tenant filters, and the `dry_run` contract. Customer text never creates lessons or changes permissions.

## Folder map

- `index.html`, `app.js`, `style.css`: routed public storefront, cart, checkout, confirmation, inquiry, tracking, and protected employee workspace.
- `supabase/migrations/`: additive schema for the original inquiry agent plus businesses, members, orders, routes, stops, instructions, restricted access secrets, private proofs, notifications, reports, tenant keys, delivery zones, workflow approval fields, notification tenant boundaries, and status history/failure tracking.
- `supabase/functions/agent/index.ts`: one Edge Function for customer requests, employee actions, Google Geocoding/Routes, Resend, signed proof links, memory, and the pause switch.
- `agent/skills/customer-inquiry/SKILL.md`: recurring Delivery Operations Skill used by every relevant agent run.
- `runtime/test-plan.md`: model comparison and test-mode contract.
- `HANDOFF.md`: setup and exactly five normal plus three edge acceptance cases.

## Safety boundaries

Use fictional data only. Never place `ANTHROPIC_API_KEY`, Supabase service keys, Google credentials, Resend credentials, or OAuth credentials in the repository. Apply migrations in order; do not restore the supplied backup or run destructive SQL. The `delivery-proofs` bucket is private, customer proof links expire after one hour, and access codes are stored outside AI memory and are never included in notification bodies.

The existing Resend test sender is limited to the authorized recipient. A completion email was confirmed in the authorized inbox. The separate initial receipt has provider acceptance recorded.

Product images supplied by the presenter are stored as WebP assets in `assets/products/`.

Start with [HANDOFF.md](HANDOFF.md) for the professor’s test instructions.
