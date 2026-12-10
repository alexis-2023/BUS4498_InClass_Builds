# Routewise Delivery Assistant

Routewise is the solo BUS 4498 final build: a reusable SaaS-style AI delivery assistant for small local businesses. The presentation tenant is the fictional Mustang Feed & Supply feed store, but the data model is tenant-ready for florists, landscapers, plumbing suppliers, and similar delivery businesses.

## Current deployment

The private presentation frontend is live at [Routewise Delivery Assistant](https://routewise-delivery-assistant.superdawn5.chatgpt.site). The Supabase project and `agent` Edge Function are deployed at `https://uqhbwmwrpnoriwocwjua.supabase.co`; sign in to the private Site with the presentation account. Resend, Google Maps, and optional AI behavior remain configuration-dependent on Supabase Secrets.

The customer view accepts catalog questions or orders, address, placement directions, and optional confidential access details. The employee view uses Supabase Auth to review inquiries and orders, edit and approve structured instructions, schedule zone-checked route stops, calculate a real Google Routes ETA from the warehouse or previous completed stop, reveal restricted access details, upload private proof photos, and approve/send Resend notifications.

AI is used for customer-language understanding, placement extraction, memory-aware drafts, and explanations. Deterministic application code owns catalog prices, totals, availability, statuses, route order, ETA results, duplicate protection, pause behavior, tenant filters, and the `dry_run` contract. Customer text never creates lessons or changes permissions.

## Folder map

- `index.html`, `app.js`, `style.css`: public customer tracker and protected employee workspace.
- `supabase/migrations/`: additive schema for the original inquiry agent plus businesses, members, orders, routes, stops, instructions, restricted access secrets, private proofs, notifications, reports, tenant keys, delivery zones, workflow approval fields, and notification tenant boundaries.
- `supabase/functions/agent/index.ts`: one Edge Function for customer requests, employee actions, Google Geocoding/Routes, Resend, signed proof links, memory, and the pause switch.
- `agent/skills/customer-inquiry/SKILL.md`: recurring Delivery Operations Skill used by every relevant agent run.
- `runtime/test-plan.md`: model comparison and test-mode contract.
- `HANDOFF.md`: setup and exactly five normal plus three edge acceptance cases.

## Safety boundaries

Use fictional data only. Never place `ANTHROPIC_API_KEY`, Supabase service keys, Google credentials, Resend credentials, or OAuth credentials in the repository. Apply migrations in order; do not restore the supplied backup or run destructive SQL. The `delivery-proofs` bucket is private, customer proof links expire after one hour, and access codes are stored outside AI memory and are never included in notification bodies.

Start with [HANDOFF.md](HANDOFF.md). It contains the exact local setup, secrets by name only, migration order, reviewer membership setup, test cases, and deployment checklist.
