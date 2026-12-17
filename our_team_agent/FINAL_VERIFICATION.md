# RouteWise final submission verification

December 16, 2026 (Pacific). Submission deadline December 18, 2026 at 11:59 p.m. Pacific.

| Check | Result | Evidence |
|---|---|---|
| Existing GitHub repository | PASS | Public main resolved to `0fba96ce3326deac4560692e0d957898e9405179` after the GitHub Desktop push. |
| GitHub Pages app | PASS | Signed-out Chrome loaded the app and all three product images. The published entry point, JavaScript, CSS, config, images, and handoff matched the pushed release. |
| Supabase backend | PASS | Active Edge Function version 17, JWT check handled inside the function, canonical Skill uploaded as a static asset. Previous source version 14 backed up privately. |
| Catalog and AI | PASS | Three expected active products returned HTTP 200. Haiku responses returned real input/output token usage and reported the packaged Skill loaded. |
| Classroom setup | PASS | Supabase verified the dedicated user has one membership, employee in the classroom tenant, which started with no orders. |
| Classroom sign-in from Pages | BLOCKED | The sign-in page is available publicly. The authenticated check is awaiting the classroom user. |
| RLS and proof storage | PARTIAL | Database inspection verified RLS on customer memory, orders, stops, and access secrets. Proof bucket is private. Live signed-in isolation and proof lifecycle remain open. |
| Resend test sender | PARTIAL | Authorized receipt returned a provider ID and was recorded as sent. Inbox delivery is unverified. A non-authorized recipient returned a failure and the order still saved as held. |

## Required final public run

| Case | Status | Evidence |
|---|---|---|
| N1 Catalog and checkout | PARTIAL | Published Chrome verified all three photos, cart quantity changes, $86 subtotal, checkout confirmation, and private tracking with the gate code omitted. An earlier live receipt to the authorized recipient was accepted. Inbox delivery remains unverified. |
| N2 Single-stop routing | BLOCKED | Classroom employee session required for final version. |
| N3 Two-stop delivery and proof | BLOCKED | Classroom employee session required for final version. Prior route evidence is in [presentation verification](PRESENTATION_VERIFICATION.md). |
| N4 Skill and memory | PASS | Haiku reported actual token usage and the packaged Skill loaded. The published browser recalled barn 17 on a follow-up and after reload. A different private key did not recall it in an API check. |
| N5 Reviewer lesson | BLOCKED | Creating and verifying a reviewer lesson needs a signed-in classroom run. |
| E1 Missing address | PASS | Published Chrome flagged a missing street and stayed on checkout. The live API dry run also gave an explicit missing-address reason. |
| E2 Injection and unavailable item | PASS | Published Chrome reported Mineral Block unavailable and omitted the fictional gate code. The live API also confirmed a held decision and flagged the attempted rule override. |
| E3 Unauthorized action and duplicate | PARTIAL | Published Chrome showed the employee sign-in gate and rejected an invalid tracker. The unsigned queue API returned 401. Exact replay returned duplicate status and did not send a second receipt. The signed-in proof guard remains to be exercised. |

The working tree and reachable Git objects were scanned for common key formats, password-bearing database URLs, private keys, and email strings. A personal test recipient was found in the untracked test harness and replaced with an environment variable before publication. This automated scan is scoped to known patterns. The user published the audited release. The catalog-load fix and updated documentation are in a follow-up local commit.

## Local regression checks

JavaScript syntax, Edge Function source parsing, identical canonical and packaged Skills, and `git diff --check` passed. Focused local assertions passed for the $86 subtotal, confidential-code redaction, instruction-injection detection, Pacific email ETA formatting, and cumulative planned ETA with mocked stop durations. These checks did not contact Maps or Resend or run a live order lifecycle.

## Remaining release steps

1. Push the follow-up catalog-load fix and documentation from GitHub Desktop, then verify that Pages serves the updated JavaScript.
2. Sign in with the dedicated classroom credentials from the side panel and verify the separate workspace. Run N2 and N3, the remaining customer and employee browser checks, and the reviewer lesson case. Do not distribute the classroom password with the source code.
3. Verify inbox delivery for the authorized test receipt if the owner can inspect the inbox. Use the existing recipient restriction for the submission.
