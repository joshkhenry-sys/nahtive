# Curriculum QA remediation — release gate (2026-12-28)
Baseline production commit: 1d52df4b3671a8b2184d6e8b9bddbaa23268747f.
This branch is an implementation candidate, **not ready for production**. No
production Supabase writes, migrations, function deployment or main merge were
performed. Keep new curriculum expansion frozen.

| Finding | State |
|---|---|
| QA-01 | Client playback-completion gate and practice-only transcript path; mocked audio tests. Real device playback still required. |
| QA-02 | Known responses remain deterministic, other typed responses go through existing level-aware writing assessor, usage cap unchanged. Network/quota failures are unobservable. Editorial review and real Model/ASR validation pending. |
| QA-03 | Lexis starts independent with word-bank support; first observed failure remains eligible even after retries and speaking first evidence is also retained. Browser-derived practice scores are not authoritative; V9 uses first canonical server-scored responses. |
| QA-04 | Implemented service-only first-response claim/finalize, canonical issued task, authenticated evidence gateway, protected objective progress and client reader. Legacy write revocation is a separate staged cutover. Disposable PostgreSQL CI covers ownership, RLS, receipts, retry, independent/assisted and delayed retrieval; live Supabase staging/native QA still required. |
| QA-05 | Staged non-destructive version-aware issuance and no-quota retired unfinished replacement SQL. Not an active migration; needs gateway/client integration and disposable DB tests. |
| QA-06 | Three explicitly misaligned advanced lexical tasks revised privately; 71 lexis variants still require editorial sign-off. |
| QA-07 | Practice pass distinguished from independent mastery; actual CEFR rater calibration still required. |
| QA-08 | Guided scenario-specific action/evidence validation, artifact cleanup, numeric ASR tokens, optional follow-up excluded by rubric, untested categories null. Model-derived action list and transcript source still provisional, not acoustic certification. |
| QA-09 | 175 combined versioned private lesson candidates, including 194 additional comprehension item rewrites. All 512 structurally valid. All 1,664 delivered listening/reading questions meet the 72 length-rank checks (max 39.67%, chance 33.33%, cap 40%). Private bank saved separately. Independent editorial review before publication. |
| QA-10 | Existing retention pilot not activated; implement independent fresh-context evidence and delayed retrieval. |
| QA-11 | Existing intensive-transfer pilot not activated; continue independent reading/writing/mediation and extended speaking in existing units. |
| QA-12 | Reviewed-bank miss does not auto-generate a paid new lesson; releases reservation. Legacy requests remain compatible. |
| QA-13 | 34 local regression fixtures (mocked assessors; no paid calls), full-bank private gate, Deno type check, disposable PostgreSQL integration and concurrency CI. Actual staging device and provider checks remain required. |

## Release sequence
1. Verify CI and real staging browser/iOS/Android playback, state restore,
   first/retry and help flow, valid alternative + outage/quota, no forced
   conversation follow-up, review bank-miss behavior (including older clients).
2. Set up disposable, access-restricted database with schema and synthetic users.
   Exercise the V9 evidence SQL and separate cutover in disposable PostgreSQL; the QA-05 version-transition draft still needs integration testing against the production-shaped schema. Use service-role
   credentials only in server-side gateway. Never accept arbitrary client scores. Do not reset
   historical progress or enrollments.
3. Complete private content editorial QA for all levels, recheck longest/shortest
   character and word heuristics, ambiguity and correct-answer leakage. Verify
   immutable versions and rollbacks; only publish approved rows. Do not commit
   private answer keys to repository.
4. Human-rater benchmark (all levels; user speech anonymized), 1/7/21 day pilot,
   full reading/writing/mediation and extended interaction evidence. No claim
   of validated CEFR proficiency based on structural tests or mock scores.
5. Obtain explicit release approval; deploy staged migration, edge functions,
   web and verify native clients with rollout/rollback checklist.

## V9 evidence rollout and limitations
- V9 progress is a separate read model. Existing completed lessons and legacy scores remain stored; do not transfer browser-derived legacy scores into V9. Existing learners start verified evidence at “Not assessed yet.”
- Server verifies account and issued canonical bank row; actual first submitted responses are scored deterministically or by the existing level-aware assessor under existing user AI quotas. Partial grammar tasks and assisted work do not create independent mastery. New secure confidence requires successful distinct issued tasks at least 24 hours apart after the most recent failure.
- The browser reports assistance, listening participation and microphone transcript; this is not independent acoustic verification or invigilated CEFR certification. The client also receives practice content; no claim of cheat-proof assessment.
- Deploy additive SQL and gateway before the compatible web/native clients, then separately revoke legacy writes only after older-client migration and smoke testing. Keep version-transition publication isolated; never run the bank-version or cutover draft automatically. Rollback should preserve all newly recorded history.
- Deno and synthetic PostgreSQL CI run without Supabase production credentials. Use a restricted Supabase staging instance to validate production schema parity, Auth/PostgREST and service quotas before release.
