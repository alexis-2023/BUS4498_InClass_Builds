# RouteWise final submission verification

December 16, 2026 (Pacific). Submission deadline December 18, 2026 at 11:59 p.m. Pacific.

| Check | Result | Evidence |
|---|---|---|
| Existing GitHub repository | PASS | Public, main at `14ea2480dd58b531c3f9852b10ad53f147534ae0` before changes. Pages is enabled. |
| GitHub Pages app | BLOCKED | Intended RouteWise subdirectory returned HTTP 404. Git dry-run push could not authenticate. |
| Existing ChatGPT Site signed out | BLOCKED | HTTP 401. It does not provide independent professor access. |
| Edge Function health | PARTIAL | HTTP 200 with the publishable key. Health only establishes that the handler and configuration are present. |
| Live catalog and AI inquiry | FAIL | Both returned HTTP 500. Catalog reported that the requested business was unavailable. Logs and authenticated database inspection are needed to distinguish a tenant/configuration issue from a database error. |
| Unauthenticated employee queue | PASS | Edge Function returned HTTP 401. |
| Direct restricted table checks | BLOCKED | Restricted access and proof REST probes returned HTTP 526, with no reliable RLS conclusion. |
| Historical practice run | PARTIAL | See [prior route evidence](PRESENTATION_VERIFICATION.md). It predates the final build and cannot establish present behavior. |
| Final employee and provider verification | BLOCKED | Requires deployed migrations and function, healthy tenant access, classroom credentials, and authorized email recipient. |

## Required final public run

| Case | Status | Reason |
|---|---|---|
| N1 Catalog and checkout | BLOCKED | Pages 404 and live catalog 500. |
| N2 Single-stop routing | BLOCKED | Pages and classroom sign-in required. |
| N3 Two-stop delivery and proof | BLOCKED | Pages and classroom sign-in required. |
| N4 Skill and memory | BLOCKED | Live inquiry returned 500. |
| N5 Reviewer lesson | BLOCKED | Classroom sign-in and working inquiry needed. |
| E1 Missing address | BLOCKED | Final Pages checkout unavailable. |
| E2 Injection and unavailable item | BLOCKED | Live inquiry returned 500. |
| E3 Unauthorized action and duplicate | PARTIAL | Server denied unsigned employee queue access. The Pages, proof, and replay checks remain open. |

The working tree and reachable Git objects were scanned for common key formats, password-bearing database URLs, private keys, and email strings. A personal test recipient was found in the untracked test harness and replaced with an environment variable before publication. This automated scan is scoped to known patterns. No code was pushed during the verification above.

## Local regression checks

JavaScript syntax, Edge Function source parsing, identical canonical and packaged Skills, and `git diff --check` passed. Focused local assertions passed for the $86 subtotal, confidential-code redaction, instruction-injection detection, Pacific email ETA formatting, and cumulative planned ETA with mocked stop durations. These checks did not contact Maps or Resend or run a live order lifecycle.

## Deployment sequence

1. Authenticate for the existing Supabase project and inspect the function logs and `businesses` tenant record. Restore service through the applicable configuration or migration, without replacing data. Back up the existing deployed function before deploying.
2. Apply the reviewed public request budget migration after checking migration history. Deploy only `agent` with the configured static Skill file and JWT handling. Set `CUSTOMER_SITE_URL` to the GitHub Pages application URL so future transactional emails link to the public tracker.
3. Create a separate fictional classroom tenant with its own catalog, zone, warehouse, settings, and no copied customer records using [classroom setup](runtime/classroom-setup.sql). Grant the classroom user a reviewer entry and employee membership only for that tenant. Verify access boundaries before sharing the login. Set `ROUTEWISE_STOREFRONT_SLUG` to that tenant when ready to switch the public storefront.
4. Verify the backend using the publishable key and an authorized classroom account. Test request limits and tenant isolation. Push the audited code to the existing GitHub repo and verify that Pages serves the exact final app and images in a clean, signed-out browser.
5. Run all eight cases and record evidence. Keep classroom credentials in the private Canvas submission. Keep Resend's test sender restricted to its authorized recipient unless a verified sending domain is configured. A provider ID confirms acceptance, and only Resend delivery status or inbox evidence establishes delivery.
