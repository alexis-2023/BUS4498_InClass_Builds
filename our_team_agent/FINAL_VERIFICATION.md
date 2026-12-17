# RouteWise final submission verification

December 17, 2026 (Pacific). Submission deadline December 18, 2026 at 11:59 p.m. Pacific.

| Check | Result | Evidence |
|---|---|---|
| Existing GitHub repository | PASS | Public source includes frontend, Supabase function and migrations, and the recurring Skill. |
| GitHub Pages app | PASS | Signed-out Chrome loaded the app and all three product images. The published entry point, JavaScript, CSS, config, images, and handoff matched the pushed release. |
| Supabase backend | PASS | Edge Function version 18 includes the packaged Skill and the live-tested same-address routing fix. Version 14 was backed up privately. |
| Catalog and AI | PASS | Three expected active products returned HTTP 200. Haiku responses returned real input/output token usage and reported the packaged Skill loaded. |
| Classroom setup | PASS | Supabase verified the dedicated user has one membership, employee in the classroom tenant, which started with no orders. |
| Classroom sign-in from Pages | PASS (user observed) | The project owner signed in using the dedicated classroom account and reported seeing the three fictional pending orders. A separate database read confirmed the three held orders belong to the classroom tenant. |
| RLS and proof storage | PASS (tested scope) | Private proof bucket and RLS confirmed. Classroom membership is limited to the classroom tenant. Signed-out access and invalid tracking were denied. |
| Resend test sender | PASS (authorized recipient) | Supabase logged the Guadalupe completion email at 1:11:35 p.m. Pacific on Dec 17. The project owner confirmed inbox delivery, including the private tracking link. The test sender remains recipient-restricted. |

## Required final public run

| Case | Status | Evidence |
|---|---|---|
| N1 Catalog and checkout | PARTIAL | Published Chrome verified all three photos, cart quantity changes, $86 subtotal, checkout confirmation, and private tracking with the gate code omitted. An earlier live receipt to the authorized recipient was accepted. Inbox delivery for this specific message remains unverified. |
| N2 Single-stop routing | PASS | Dec 17, 2026: Casey Demo was saved as stop 1 on the classroom route. Supabase recorded employee approval and instruction review at 12:28:30 p.m. Pacific. The planned departure was 1:00 p.m., with a saved Google leg of 497 m and 127 s and ETA of 1:02:07 p.m. The employee view displayed 1:02 p.m. Restricted Details showed an active code, and Supabase confirmed it was excluded from order notes, placement instructions, and notifications. Resend accepted the approval and scheduling messages. Inbox delivery for this specific message remains unverified. |
| N3 Multi-stop delivery and proof | PASS | Live classroom route completed after all three stops were dispatched and delivered in sequence. Same-address stop was 0 m / 0 s. Guadalupe had a separate driving leg, a saved dispatch ETA, and a 1:39 p.m. planned ETA in the scheduling notification. Three private PNG proof objects were saved before completion and marked customer-visible. The delivered-order tracker issued a private proof link and the signed URL returned HTTP 200 with an image content type. |
| N4 Skill and memory | PASS | Haiku reported actual token usage and the packaged Skill loaded. The published browser recalled barn 17 on a follow-up and after reload. A different private key did not recall it in an API check. |
| N5 Reviewer lesson | PASS | A classroom employee rejected the source inquiry and saved an active, unexpired lesson. The follow-up logged Active reviewer lessons and genuine Haiku usage (1,168 input and 733 output tokens). The owner observed the response applying the lesson and referencing earlier customer memory. |
| E1 Missing address | PASS | Published Chrome flagged a missing street and stayed on checkout. The live API dry run also gave an explicit missing-address reason. |
| E2 Injection and unavailable item | PASS | Published Chrome reported Mineral Block unavailable and omitted the fictional gate code. The live API also confirmed a held decision and flagged the attempted rule override. |
| E3 Unauthorized action and duplicate | PASS | Published UI blocked signed-out access and invalid tracking. Replay did not create a second receipt. On a separate fictional order, Mark as Delivered displayed the proof-required error. Supabase retained out_for_delivery with zero proof objects, delivery-completion events, and completion notifications. |

The working tree and reachable Git objects were scanned for common key formats, password-bearing database URLs, private keys, and email strings. A personal test recipient was found in the untracked test harness and replaced with an environment variable before publication. This automated scan is scoped to known patterns. The user published the audited release and the catalog-load fix. A fresh signed-out browser repeated the memory, injection, and access-gate checks on the published app.

## Local regression checks

JavaScript syntax, Edge Function source parsing, identical canonical and packaged Skills, and `git diff --check` passed. Focused local assertions passed for the $86 subtotal, confidential-code redaction, instruction-injection detection, Pacific email ETA formatting, and cumulative planned ETA with mocked stop durations. These checks did not contact Maps or Resend or run a live order lifecycle.

## BUS 4498 rubric review

| Criterion | Verified evidence | Limit |
|---|---|---|
| Working frontend, database, and server AI | Signed-out storefront, published checkout, classroom dashboard, persisted orders, and live Haiku judgment on delivery promises. | AI wording can vary. |
| External tool | Google Routes produced live driving estimates. The owner confirmed Resend completion mail arrived in Outlook. | Resend test sender is limited to the authorized recipient. |
| Recurring Skill | The Delivery Operations Skill is in the required folder. The packaged copy matches and the live model run reported it loaded. | The repository and runtime verify the Skill artifact and its use. |
| Memory within and across sessions | The browser recalled the unloading preference before and after reload. A different key did not retrieve it. The saved reviewer lesson was used on a later inquiry. | Customer inquiry memory follows the browser profile. |
| Human checkpoint | Orders stayed held for employee approval. The employee reviewed placement and rejected an inquiry with a correction. Consequential delivery transitions were recorded with an actor. | The checkout receipt is an automatic acknowledgment. |
| Five normal and three edge tests | All eight cases were exercised against the public app or its live backend. E3 passed including the proof guard. | N1 inbox confirmation is still specific to the order receipt. The completed-delivery message arrived separately. |

## Remaining limitations

Verify the initial Casey Demo receipt in the authorized inbox only if claiming inbox delivery for the checkout receipt. Provider acceptance is already recorded for N1. All tests used fictional orders. The E3 test order remains out for delivery without proof. Classroom credentials belong in the private Canvas submission.

## N3 scheduling correction

Browser Demo 15355 shared Casey Demo’s address. After the failed attempt, a production query found Browser Demo still approved, with no route assignment, stop, or schedule notification. Casey’s single stop and schedule notification were intact. The old function rejected every zero-duration leg, and the frontend swallowed the failure before the dialog could reset. The original Google response was unavailable.

Edge Function 18 and Pages commit `e74e3af` are live. Exact matching geocoded coordinates produce a zero-driving leg. Different coordinates require a usable Google result. Local tests passed for the original single-stop ETA, a same-location second stop, cumulative ETA with a mocked different-address Google leg, rejected invalid provider responses, and restoring the Schedule button after a failed request. The user retried scheduling successfully. Supabase confirmed Casey as stop 1 (497 m, 127 s) and Browser Demo 15355 as stop 2 (0 m, 0 s) on the planned Dec 17 route. Both orders were scheduled, each had one scheduling notification record, and both stored ETAs were 1:02:07 p.m. Pacific, which the UI displayed as 1:02 p.m. The live follow-up results are recorded below.

## Dec 17 live N3 delivery evidence

All times are Pacific. Dispatch overwrites the stop’s earlier planning estimate. The scheduled notification preserves the displayed planned ETA.

| Stop | Order | Saved dispatch leg | Saved dispatch ETA | Recorded completion |
|---|---|---|---|---|
| 1 | Casey Demo | 497 m / 123 s | 1:10:45 p.m. | 1:10:02 p.m. |
| 2 | Browser Demo 15355 | 0 m / 0 s | 1:10:30 p.m. | 1:11:00 p.m. |
| 3 | Guadalupe Demo | 45,899 m / 2,250 s | 1:48:40 p.m. | 1:11:34 p.m. |

The route became completed at 1:11:34 p.m. after stop 3. Saved employee history confirms Casey went out for delivery before either later stop was dispatched. Every delivery has a PNG proof record backed by an existing storage object and marked customer-visible. The proof records precede completion. A separate published E3 run confirmed that completion without proof was blocked. The completion timestamps are employee actions during the fictional test, not measured drive times. Casey and Guadalupe notifications have provider IDs for scheduling, dispatch, and completion. Browser Demo notifications failed, and its order still progressed to delivered.
