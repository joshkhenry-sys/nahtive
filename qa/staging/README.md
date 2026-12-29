# Curriculum QA remediation — release gate (2026-12-28)
Baseline production commit: 1d52df4b3671a8b2184d6e8b9bddbaa23268747f.
This branch is an implementation candidate, **not ready for production**. No
production Supabase writes, migrations, function deployment or main merge were
performed. Keep new curriculum expansion frozen.

| Finding | State |
|---|---|
| QA-01 | Client playback-completion gate and practice-only transcript path; mocked audio tests. Real device playback still required. |
| QA-02 | Known responses remain deterministic, other typed responses go through existing level-aware writing assessor, usage cap unchanged. Network/quota failures are unobservable. Editorial review and real Model/ASR validation pending. |
| QA-03 | Lexis starts independent with word-bank support; first observed failure remains eligible even after retries and speaking first evidence is also retained. Browser-derived evidence not authoritative. |
| QA-04 | Additive service-only receipt schema staged in verified-evidence-v9.sql. No integration/cutover: old client mastery write paths remain. Block production release until tested canonical gateway, score derivation, version binding, protected progress/read model and privilege cutover. |
| QA-05 | Staged non-destructive version-aware issuance and no-quota retired unfinished replacement SQL. Not an active migration; needs gateway/client integration and disposable DB tests. |
| QA-06 | Three explicitly misaligned advanced lexical tasks revised privately; 71 lexis variants still require editorial sign-off. |
| QA-07 | Practice pass distinguished from independent mastery; actual CEFR rater calibration still required. |
| QA-08 | Guided scenario-specific action/evidence validation, artifact cleanup, numeric ASR tokens, optional follow-up excluded by rubric, untested categories null. Model-derived action list and transcript source still provisional, not acoustic certification. |
| QA-09 | 44 versioned private lesson candidates (3 context leak, 3 lexis alignment, 3 alternatives, 36 option rewrites, overlaps). All 512 structurally valid. Length clues still exceed threshold, notably C2 listening; do not publish before editorial sign-off. |
| QA-10 | Existing retention pilot not activated; implement independent fresh-context evidence and delayed retrieval. |
| QA-11 | Existing intensive-transfer pilot not activated; continue independent reading/writing/mediation and extended speaking in existing units. |
| QA-12 | Reviewed-bank miss does not auto-generate a paid new lesson; releases reservation. Legacy requests remain compatible. |
| QA-13 | 22 local regression fixtures (mocked assessors; no paid calls), CI wiring. Full private bank and staged device/integration suite still required. |

## Release sequence
1. Verify CI and real staging browser/iOS/Android playback, state restore,
   first/retry and help flow, valid alternative + outage/quota, no forced
   conversation follow-up, review bank-miss behavior (including older clients).
2. Set up disposable, access-restricted database with schema and synthetic users.
   Exercise both SQL drafts under concurrency and RLS. Use service-role
   credentials only in server-side gateway. Complete gateway and client wiring;
   no arbitrary client score may become authoritative mastery. Do not reset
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
