# Phase 4.2 — private backend reconstruction checkpoint

Parent: Phase 4.1 (500f5292a1d6abf34eec9b609843e45183248df5).
Development checkpoint only. No production migrations, migration history repairs,
deployments, paid infrastructure, Stripe configuration or native builds were performed.

## Recovery evidence

On December 20, 2026 (Denver), read-only inventory and catalog queries established:

- All 24 live migration records were recovered, preserving the original recorded
  IDs/names and single statement-array entry in each. Verified all original UTF-8
  byte lengths and SHA-256 digests, totaling 286,545 SQL bytes.
- All 14 deployed functions (24 source files) were recovered from the private
  earlier source checkpoint and verified against the independent Phase 4.1
  source hashes. Live deployment versions, bundle identifiers and gateway JWT
  settings matched that earlier inventory.
- The exact recovery now includes both deployed function entry points missing
  from the public repo. Their live authorization settings are preserved as metadata;
  no auth configuration was modified and no live endpoint was invoked.
- Public catalog inventory contains 33 tables; five were not found by literal name
  in any of the recorded migrations. This is evidence that historical SQL alone
  is not a complete schema baseline. Reviewed catalog metadata for the five
  indicates ordinary service-only tables with RLS enabled and no policies;
  captured defaults, constraints, indexes, explicit grants and ownership. A candidate
  bootstrap is retained privately as review-only SQL, not a tracked migration.
- No application rows or credential/environment values were intentionally read.
  Historical source and schema metadata are private because the existing GitHub
  repository is public. A basic credential-pattern scan passed, not a guarantee
  there is no sensitive information in source. This is not a database backup.

## Migration reconciliation

| Alignment | Exact bytes | Outer whitespace only | Other differences / unavailable |
|---|---:|---:|---:|
| Same version and name (13) | 8 | 2 | 3 |
| Same name, different version (4) | 0 | 1 | 3 |
| Repository version without a matching live ID or name (2) | 0 | 0 | 2 |

11 live IDs are absent by exact ID in the repo. Six repo IDs are not registered
in the live history. Some differing migrations contain substantial content changes;
never rename, re-run, or mark an ID applied merely because the names resemble each
other. Even byte-equivalent outer whitespace is reported, not automatically repaired.

## Read-only tools

`scripts/reliability/backend-recovery.cjs` validates the complete extracted private
recovery file tree (strict paths; rejects symlinks, extra/missing files, duplicate
IDs and checksum differences). It compares each captured function version, gateway
JWT setting and file hash plus migration ID/name/hash against a separate earlier
inventory. It can compare repository and recovered migration directories; it never
executes SQL, sends requests, edits source or marks a migration as applied.

```bash
node scripts/reliability/backend-recovery.cjs \
  --recovery /private/extracted-recovery \
  --expected-project EXPECTED_PRODUCTION_PROJECT_REF \
  --expected-inventory /private/phase4-backend-inventory.json \
  --repository-migrations /path/to/reviewed-checkout/supabase/migrations
```

This verifies integrity against supplied evidence, not live freshness. The release
preflight from Phase 4.1 is still required with current records.

`scripts/reliability/catalog-bootstrap.cjs` reconstructs text only for a narrow,
explicitly reviewed service-only ordinary-table shape. It rejects unsupported
table options, sequence dependencies, policies/triggers, unsafe grants, unexpected
constraints and unsupported column types. It does not execute the generated SQL.
The private candidate uses the observed PostgreSQL 17 grants and requires fresh
role/default-privilege verification and a disposable database.

## Verification and remaining gates

- Independent Phase 4.1 inventory matches all recovered source and migration hashes.
  Verified the final compressed private archive by extracting it and running the
  read-only verifier against the separate inventory; 53 file checks passed.
- Eight additional offline tests exercise exact evidence matching, source tampering,
  modified manifests, JWT mismatch, unsafe paths, migration identifier versus body
  comparisons and service-only bootstrap generation/rejection.
- A real isolated database replay is not yet proven. This workspace has no
  PostgreSQL server, Supabase CLI or Docker runtime; the public catalog is not a full
  schema dump. Do not publish private SQL or use a public workflow to replay it.
- Next: instantiate a disposable local Supabase stack, never link to production,
  use synthetic accounts and mocked providers, compare all schema/permissions and
  recover any additional dependencies revealed by a clean replay. Continue with
  configuration isolation and device/native test evidence before a release.

The live application remains untouched. Nothing in this checkpoint authorizes
production migration repair, function deployment or a release.
