# Phase 4.8 — Release-readiness evidence and rollback rehearsal

Candidate runtime checkpoint: `99b330801e0d36df3ce4eddb81efdb137975b9f0` (Phase 4.7).
Production web baseline: `11f964ff5bb33e59f6350257a1696fc33239842e`.
Phase 4.8 modifies only test/operational tooling and documentation. It does not
promote this or any other commit, execute a production migration, change
repository protections, create paid resources, use provider keys, or build a
native app.

## Verified rollback foundation (2026-12-21)

- Read-only Vercel deployment lookup: the actual production domain resolved to
  READY at the baseline SHA above. No alias or deployment change.
- Fresh read-only Supabase function metadata matched the previously verified
  private archive for **all 14 functions**: exact deployed version, bundle
  checksum, gateway JWT flag and ACTIVE status. The archive's independent
  checksum inventory matched all 53 recorded files, including 24 historical
  migrations and 24 function source files. This is source recovery, not a
  database backup, nor a copy of secrets or customer data.
- Local candidate Git blob checks matched the pinned Phase 4.7 commit for the
  three voice handler entrypoints, the shared module and the web HTML.
- A temporary-directory rehearsal installed the archived source set, replaced
  the three voice functions and installed the new shared module, then restored
  the old source set. All 24 source file hashes matched the original; other
  functions were untouched. The temporary tree was removed. There was no
  hosted bundle redeployment, Vercel rollback, or device binary rollback.
- A separate PostgreSQL fixture rehearsal ran the narrow review-only grants
  inside a transaction, checked the result and rolled back. It then committed
  the grants **only in a disposable fixture**, verified allowance enforcement,
  reversed only newly added column permissions, and confirmed the prior
  effective ACLs and pre-existing `id` read were retained. This also reproduced
  the original missing-read failure after restoration. The test does not
  authorize production compensating SQL.
- Fresh read-only production catalog still has both missing required column
  reads, with all four RLS flags enabled, all five quota RPCs service-only
  invoker, and no broad read, transcript read, or lesson data write privileges.

## Release evidence

[The recorded evidence snapshot](phase-4-8-evidence.json) contains only
non-secret release metadata and status; no source archive, raw speech,
credentials, device recordings, customer data or hosted deployment ID. It
pins the already-tested runtime commit, not the new tooling commit. Any
runtime change requires a new candidate and fresh evidence. Historical
reports do not become current simply by editing their timestamps.

The CLI is a read-only local evidence evaluator. It requires explicit full
candidate and production-baseline SHAs, exact five successful jobs, the
required provider and device tests, recovery verification, and the live
permission contract. Every passing record must bind to both SHAs, have a
reference, contain structured evidence and be within its freshness window.
Production baseline, permissions and rollback readiness are valid for at most
24 hours; remaining checks for 14 days. A false, missing, stale, unknown or
wrong-release gate blocks review (exit 2).

```sh
node scripts/reliability/voice-release-gate.mjs \
  99b330801e0d36df3ce4eddb81efdb137975b9f0 \
  11f964ff5bb33e59f6350257a1696fc33239842e \
  docs/reliability/phase-4-8-evidence.json
```

Expected result today: **reviewReady: false; productionAuthorized: false**.
Four of fifteen evidence groups pass; ten have not been fully run and one
has a verified failure. The 4.6 real isolated stack passed, but every
staging-isolation surface including billing and analytics has not yet been
verified, so that broader release gate is still incomplete.

This is not a remotely enforced deployment control: evidence documents are
editable and references are not authenticated by the CLI. The release reviewer
must independently inspect actual run logs, source fingerprints, test
attestations and recent production metadata. Even a complete report always
returns `productionAuthorized: false` and merely permits human review. Do not
configure a required deployment workflow to deploy based solely on this JSON.
There have been no changes to branch protections or Vercel auto-deployment.

## Repeat source-only rehearsal, locally

The private Phase 4.3 archive is already saved separately. Extract a fresh
copy privately; do not upload it or copy it into Git. Verify its published
checksum manifest first. Run the command from the tooling checkout, with a
separate verified checkout of the pinned runtime candidate:

```sh
node scripts/reliability/rollback-rehearsal.cjs \
  /path/to/verified-candidate-checkout \
  /path/to/private-phase4-3/recovery \
  /path/to/private-phase4-3/nahtive-phase4-backend-inventory-2026-12-20.json
```

The isolated rehearsal uses only a new temporary directory. It compares every
file to the independent recovery inventory, exercises the scoped candidate
source replacement, restores the original source set, and deletes the
temporary tree. It refuses unexpected candidate files or symlinks and never
touches either input checkout. Scope is the three reviewed voice functions,
not arbitrary future imports or unrelated source changes. Review the exact
Git blob hashes and candidate shared dependencies independently before use.

## Production release/rollback sequence — approval required

1. Keep the release branch separate. Complete Phase 4.7 physical Mac browser,
   iPhone Safari, iOS native device, Android native device, real bounded
   provider tests, and premium final-lesson WebRTC two-way playback plus
   confirmed server/browser close. Obtain explicit cost approval before paid
   provider tests. Verify actual isolated billing/Auth/analytics and native
   build fingerprints. Do not route staging to production.
2. Refresh all production metadata immediately before any release decision.
   Record the exact Vercel deployment ID privately, the 14 current Edge bundle
   versions and hashes, the complete private recovery archive, native source
   and signed binary backups, and a separately verified database recovery
   strategy. The historical source archive is not a production-data backup.
   A newer production commit/function version invalidates the recorded
   baseline; stop and reconcile.
3. The two narrow database reads are presently missing in production.
   Confirm the isolated rehearsal, inspect existing ACLs/grantors and
   dependencies, seek separate approval for the exact reviewed change, and
   recheck the catalog after it. Do not blindly revoke pre-existing permissions,
   replay historical SQL, alter migration registration or directly deploy from
   the recovery archive. No migration or revoke is included in this phase.
4. Verify all release evidence against the exact intended runtime commit.
   Only after the evidence and the owner approve promotion, coordinate a
   matched web + three Edge handler release. Preserve the previously approved
   backend and web release. Review real device builds separately; app-store
   users cannot be instantly rolled back like a web deployment.
5. Monitor Auth, allowance failures, recognition and response errors, playback,
   timeouts, provider usage/cost, lesson completion and checkout immediately.
   Pause rollout on confirmed broken microphone/playback, unauthorized quota
   use, increased duplicate provider requests, broken grading or billing, or
   unexpected production drift. Do not retry automatically.
6. If rollback is approved, identify the affected surfaces; restore the
   known-good matched web/Edge source versions and JWT settings using the
   verified rollback target. Confirm health and exact deployment identity.
   Retain safe additive column grants unless a separately reviewed database
   rollback is necessary; only reverse the exact introduced privilege delta
   after checking dependencies and baseline ACLs. Never restore a stale full
   database over learner updates simply to reverse source code. Preserve
   transcripts, progress, purchases and entitlement records. A native rollback
   is a separate signed build/release, not a Git reset.

**Status:** release tooling and local source/ACL rehearsals are complete;
production permission changes and actual provider/device evidence are still
blocked. No live deployment or paid request occurred.
