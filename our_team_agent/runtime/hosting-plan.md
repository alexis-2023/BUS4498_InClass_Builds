# Routewise hosting plan

This plan describes the fictional BUS 4498 delivery assistant. It is a reusable SaaS-style workflow for small local-delivery businesses, presented with the fictional Mustang Feed & Supply tenant. The repository is `alexis-2023/BUS4498_InClass_Builds`; the application folder is `our_team_agent`; the Supabase project URL is recorded in `config.js.example` and no secret belongs in this plan.

## What the app does

Customers browse approved products, submit an order with a fictional address and placement directions, track status, receive employee-approved Resend notifications, view an expiring proof-photo link, and report a problem. Employees sign in with Supabase Auth, review customer context and structured instructions, approve orders, build routes, assign stops, schedule delivery days, obtain Google Geocoding/Routes ETAs, upload proof, mark delivered, approve/send notifications, and pause or resume the assistant.

## SaaS boundaries

Every directly queried business-owned row carries `business_id`; access secrets and proof rows are reached only through a tenant-owned order and are checked against that order's business. The seeded business is a feed store; future tenants can supply their own catalog, warehouse, members, memory, routes, orders, zones, and policies. Access codes use a restricted table separate from AI memory. Delivery photos use the private `delivery-proofs` storage bucket and signed links.

## Who does what

AI drafts answers, extracts placement instructions, summarizes memory, and drafts notifications. Deterministic code calculates prices, fees, inventory checks, delivery status, route order, Google ETA, duplicates, pause behavior, dry-run behavior, and tenant filters. A signed-in employee approves orders, status transitions, proof visibility, lessons, and every notification send.

## External tools

| Tool | Use | Secret location |
|---|---|---|
| Resend | Approved transactional customer email | Supabase Secret `RESEND_API_KEY`; sender in `RESEND_FROM_EMAIL` |
| Google Geocoding and Routes | Address coordinates and route distance/duration | Supabase Secret `GOOGLE_MAPS_API_KEY` |
| Anthropic | Optional AI draft and model comparison | Supabase Secret `ANTHROPIC_API_KEY` |

## Hosting

GitHub Pages serves only the static frontend and its public Supabase URL/publishable key. Supabase Edge Function `agent` holds all credentials and privileged database/storage access. Apply migrations in order and deploy without restoring the supplied backup. Never commit or push from this task.
