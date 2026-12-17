# RouteWise live-practice verification addendum

**Date:** December 11, 2026 (America/Los_Angeles)
**Scope:** ETA visibility, route-stop data, completion state, email ETA formatting, scheduling interface.
**Data source:** Supabase production records inspected in the authenticated dashboard. No credentials, private tracking tokens, or restricted access codes are included here.

## Actual two-stop record

A Dec 11 production route contains two ordered stops. Stop 1 is in San Luis Obispo and stop 2 is in Guadalupe; both `route_stops` rows and their delivery orders are `delivered`.

The two-stop route queried directly recorded:

| Stop | Destination (city-level) | Status | Google leg distance | Google leg duration | Stored ETA (Pacific) | Actual arrival (Pacific) |
|---|---|---:|---:|---:|---|---|
| 1 | San Luis Obispo | Delivered | 497 m | 102 s | Dec 11, 7:45:43 AM | Dec 11, 7:47:29 AM |
| 2 | Guadalupe | Delivered | 52,714 m | 2,374 s | Dec 11, 3:22:38 PM | Dec 11, 2:44:04 PM |

The route row originally remained `in_progress` despite both stops being delivered. A targeted update changed the stale route statuses for three Dec 11 routes that had no open stops. Follow-up query verified all three as `completed`; the two-stop route has 2 delivered stops and 0 skipped stops. No orders or stops were deleted.

The user separately reported that the Los Osos and Guadalupe practice orders completed their lifecycle and that Resend marked both On Our Way and delivery-completion messages Delivered. The route records show the Los Osos order on a separate one-stop route; the two-stop route visible in the database was San Luis Obispo → Guadalupe. Do not present the Los Osos order as a stop on that two-stop route.

The database stores per-stop distance, duration, ETA, and actual arrival, but does not store a request-origin coordinate snapshot. The sequence is consistent with the first leg leaving the configured San Luis Obispo warehouse and the second leg leaving the previous stop; the historical route request origins cannot be independently proven from persisted records alone.

## Issue found and correction prepared

The public order lookup selected order fields but never queried `route_stops`, and the tracker UI displayed only the delivery date. Therefore stored ETA existed but was not returned/rendered. The focused correction now returns `eta_at` and `actual_arrival_at` by the private customer token; renders planned/updated ETA according to status; and renders completion time from `delivered_at`. Employee order cards and route stops also display ETA/completion using Pacific time.

The schedule/reschedule employee interfaces now use a date picker and 30-minute AM/PM departure times, convert them through `America/Los_Angeles`, inherit the selected route's departure, and clear a route when its date no longer matches. A confirmation warns before dispatching a delivery on a different Pacific calendar date. The modal body scrolls separately from its action buttons.

Planned ETA is calculated only after a successful Google Routes response. For a later stop, its planned ETA adds the preceding recorded Google leg durations and its own leg duration to the selected route departure. The first planned leg uses the warehouse; subsequent planned legs use the previous route stop. At dispatch, routing continues to use the latest completed preceding stop. Scheduled, rescheduled, and On Our Way emails include a readable Pacific ETA only when one exists. Route completion is recalculated after a delivery is marked delivered.

**Unloading time:** No unloading/service-duration setting exists in the current tenant schema. No service minutes were invented; the new planned calculation includes driving time only. **Manual reorder:** Not added; the current backend has no stop-reorder operation, and the observed route was already complete.

## Verification status

- **Production database route membership, sequence, Google values, actual arrivals:** Verified by direct query.
- **Stale route status correction:** Verified; three Dec 11 routes completed, including two-stop route (2/2 delivered).
- **User-reported Resend delivery:** The user confirmed 2 On Our Way and 2 delivery-completion emails showed Delivered. No new emails were sent during this addendum.
- **Code validation:** `node --check app.js` passed. Deno and Supabase CLI are not installed in this workspace.
- **Frontend publication:** Published to the existing private Site; the live storefront was reloaded and its three active products and photos were visible. The employee workspace and tracking view were not exercised in this deployment pass.
- **Supabase function:** The updated local function was not deployed. A dashboard-editor deployment attempt failed to bundle after the editor contained repeated copies of the source. The production function was not updated by that failed attempt; the new ETA API fields, route details, and scheduling behavior are therefore not live-verified.
- **Function source validation:** `node --check app.js` and `git diff --check` passed. Deno/Supabase CLI are unavailable here, and the dashboard deploy rejected its editor contents. Do not treat the local TypeScript as deployed or typechecked.
- **Two-stop verification boundary:** Existing production route records were inspected; no new orders, route assignments, dispatches, proof uploads, or emails were created during this pass. The user separately reports the Los Osos and Guadalupe practice run completed successfully. The database two-stop route actually observed was San Luis Obispo → Guadalupe.
- **Scheduling / dashboard browser verification:** Pending a successful Edge Function deployment and a fresh signed-in employee verification. The visible public storefront alone does not prove these changes work end to end.
- **Access:** The existing Site access policy is custom owner-only. Access was not broadened by this work.
