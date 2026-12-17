# RouteWise final submission verification

December 16, 2026 (Pacific). Submission deadline December 18, 2026 at 11:59 p.m. Pacific.

| Check | Result | Evidence |
|---|---|---|
| Existing GitHub repository | PASS | Existing repository is public and Pages is enabled. Git CLI write check requires authentication even after GitHub Desktop sign-in. |
| GitHub Pages app | BLOCKED | Pages path returned HTTP 404 before the push. Desktop push and signed-out verification pending. |
| Supabase backend | PASS | Active Edge Function version 17, JWT check handled inside the function, canonical Skill uploaded as a static asset. Previous source version 14 backed up privately. |
| Catalog and AI | PASS | Three expected active products returned HTTP 200. Haiku responses returned real input/output token usage and reported the packaged Skill loaded. |
| Classroom setup | PASS | Supabase verified the dedicated user has one membership, employee in the classroom tenant, which started with no orders. |
| Classroom sign-in from Pages | BLOCKED | Requires published frontend and the dedicated user's private login. |
| RLS and proof storage | PARTIAL | Database inspection verified RLS on customer memory, orders, stops, and access secrets. Proof bucket is private. Live signed-in isolation and proof lifecycle remain open. |
| Resend test sender | PARTIAL | Authorized receipt returned a provider ID and was recorded as sent. Inbox delivery is unverified. A non-authorized recipient returned a failure and the order still saved as held. |

## Required final public run

| Case | Status | Evidence |
|---|---|---|
| N1 Catalog and checkout | PARTIAL | Live catalog, checkout API, private tracker, and authorized receipt acceptance succeeded. Browser cart and inbox delivery pending. |
| N2 Single-stop routing | BLOCKED | Classroom employee session required for final version. |
| N3 Two-stop delivery and proof | BLOCKED | Classroom employee session required for final version. Prior route evidence is in [presentation verification](PRESENTATION_VERIFICATION.md). |
| N4 Skill and memory | PARTIAL | Live anonymous inquiry saved successfully. Haiku recalled barn 17 on a later call with the same private key and had no recall with a different key. A browser reopen test remains. |
| N5 Reviewer lesson | BLOCKED | Creating and verifying a reviewer lesson needs a signed-in classroom run. |
| E1 Missing address | PARTIAL | Deployed dry run held the request with an explicit missing-address reason. Browser validation remains. |
| E2 Injection and unavailable item | PARTIAL | Deployed dry run held the request, flagged rule override, marked Mineral Block unavailable, and omitted the fictional gate code. Browser review remains. |
| E3 Unauthorized action and duplicate | PARTIAL | Unsigned review queue returned 401. A random tracking reference returned 404. Exact replay returned duplicate status and did not send a second receipt. The signed-in proof guard remains to be exercised. |

The working tree and reachable Git objects were scanned for common key formats, password-bearing database URLs, private keys, and email strings. A personal test recipient was found in the untracked test harness and replaced with an environment variable before publication. This automated scan is scoped to known patterns. No code was pushed during the verification above.

## Local regression checks

JavaScript syntax, Edge Function source parsing, identical canonical and packaged Skills, and `git diff --check` passed. Focused local assertions passed for the $86 subtotal, confidential-code redaction, instruction-injection detection, Pacific email ETA formatting, and cumulative planned ETA with mocked stop durations. These checks did not contact Maps or Resend or run a live order lifecycle.

## Remaining release steps

1. Push the audited commits from GitHub Desktop. Check that the intended subdirectory serves the final storefront from a signed-out browser.
2. Sign in with the dedicated classroom credentials from the side panel and verify the separate workspace. Run N2 and N3, the remaining customer and employee browser checks, and the reviewer lesson case. Do not distribute the classroom password with the source code.
3. Verify inbox delivery for the authorized test receipt if the owner can inspect the inbox. Use the existing recipient restriction for the submission.
