# Phase 4.5 — Isolated staging integration and release gate

Candidate base: 41386fe1289cc5046bcef754826d9a808e9cc26a (Phase 4.4).
Scope: an offline staging rehearsal, not a hosted staging deployment or production release.

## Implemented and verified

- Consolidated the previous provider/Auth/SQL fixture into a reusable local module. All 36 previous Node test entries still pass. A new read-only permission preflight brings the count to 37.
- Browser smoke testing now includes an actual browser-to-Edge contract rehearsal: the real client controller normalizes synthetic microphone WAV; Playwright intercepts the exact allowed voice function routes and forwards the request body and synthetic credential over the child process's stdin. Actual Edge handler code uses a real in-memory PGlite PostgreSQL database and real existing quota migrations. No external network fallback, actual API credentials, production data, listener, or provider requests.
- The new test checks open Converse and the final native-style turn engine, the independent allowance buckets, recognized microphone evidence, real remaining counts, one-provider-call order, dialogue UI, and transcript/remaining count retention when the text provider times out. It uses simulated native capture and player, not a real iPhone; the WebRTC lesson pilot and live evaluator remain outside this browser test.
- CI installs the locked fixture dependency and includes this browser rehearsal alongside the existing offline tests.

Local result: 37/37 Node entries (including nested tests) and 9/9 browser tests passed; no live AI costs. The browser used a locally provisioned Chromium binary because the normal download was blocked in the execution environment. CI uses its existing pinned Playwright version.

## Read-only production catalog preflight (2026-12-21)

The exact query in [phase-4-5-voice-preflight.sql](phase-4-5-voice-preflight.sql) was run against production metadata only. No learner rows, secrets, writes, migrations, or paid API calls.

| Check | Observed |
| --- | --- |
| RLS on generated lessons, attempts and both voice session tables | Enabled |
| All five exact voice quota RPCs | Exist; invoker security; only service-role execution among the tested roles |
| Required column read on generated lessons | Missing |
| Required column read on learner attempts | Missing |
| Broad service-role table reads, attempt transcript read, lesson data write | Not granted |
| All three voice functions | Active; gateway JWT verification enabled |
| Hosted Supabase development branches | None listed |

The missing reads reproduce the review-only failure. The prior narrow [grant candidate](phase-4-3-voice-read.sql.review) fixes the reconstructed database preflight: precisely the two required-read booleans change to true, with RLS, RPC and other privilege observations identical. It has **not** been applied to production. Catalog metadata cannot by itself prove actual deployed caller behavior, and this is not a complete security audit.

## Release sequence and stop conditions

1. Keep the candidate on the reliability branch. Record exact proposed commit, production web release and production function versions before any promotion. Preserve the private backend recovery sources and verified native backups.
2. Obtain approval for a separate hosted staging project/branch (may incur usage fees), or use an isolated local Supabase stack. Do not connect a public preview of the existing repository directly to production: the current client embeds the production project URL and public key. Prepare a staging-only client configuration and verify **every** API, Auth callback, billing, analytics and storage destination before exposing the preview. Use test credentials and synthetic accounts only. Do not put service-role or provider keys into HTML, JavaScript or native assets.
3. Reconstruct staging schema using the reviewed migration baseline; preserve live-only definitions and keep private sources outside public Git. Compare catalog, apply only the narrow reviewed grant in staging through an approved migration, and rerun the read-only preflight. All four RLS checks, both required-read checks and all five service-only invoker RPC checks must pass; the broad-read, transcript-read and write checks must remain false.
4. Deploy candidate voice functions to staging only, including their shared module; keep existing gateway JWT requirements. Prove genuine Auth sign-in/refresh and expiry, quota ownership and independent budgets, no duplicate charges after network faults, transcript retention, TTS playback, and provider error handling. Start with tightly controlled test accounts and a small approved provider budget. Verify actual WebRTC setup and closure at the configured deadline for the browser's premium lesson route.
5. Test the real iOS and Android apps and desktop/mobile web, including microphone permission, playback interruption, hands-free transitions, final lesson grading, account changes, and returning to a saved response. Confirm pricing and grade behavior have not regressed. Test Stripe only in test mode and prevent staging analytics from writing to production.
6. Release only after staging sign-off, all CI jobs pass, and the owner approves the production change. Prepare rollback as a matched web/Edge version set; revert a permission change only after checking its dependencies and the recorded pre-change ACLs. Monitor errors, quotas, speech spend and grading immediately after release. Stop promotion if any required check is missing or fails.

## Status

Offline candidate: passed. Hosted staging and production readiness: **blocked pending isolation, grant review, real provider/Auth/device verification, and explicit production promotion approval**. No migration, secret changes, hosted staging creation, production deployment or native rebuild was performed in this phase. Do not present this report as a full staging or device test.
