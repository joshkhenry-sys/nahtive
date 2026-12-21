# Phase 4.1 — infrastructure inventory and release preflight

Parent checkpoint: Phase 3.5 (6ea4c5ab5c6c065763292a16a46e5a2a2746a562).
This is an isolated development checkpoint. No production deployment, schema change,
migration repair, new cloud environment, billing configuration, native copy/sync,
provider calls or model changes are included.

## Observed on December 20, 2026 (Denver)

- Production Vercel deployment was READY, and main remained on its original commit.
- Supabase reported 14 active Edge Functions, of which 12 exist in the repository.
  21 deployed source files matched byte-for-byte, one differed only by terminal
  whitespace, and two missing entry points require private recovery/review.
- The live migration history contained 24 IDs and the repository held 19 files.
  13 IDs and names matched, of which 8 had matching recorded SQL byte hashes.
  5 matching IDs had differing bytes; this is not proof of semantic difference.
  11 live IDs have no identical ID in the repository; 4 have a same-name repository
  alias. 6 repository IDs are not registered in production. Do NOT re-run or mark
  any of these migrations as applied merely because names resemble each other.
- The historical statements field is available. Exact hashes were computed over
  UTF-8 bytes of the recorded statement array joined by newline. A hash mismatch
  can arise from comments, line endings, splitting or actual SQL differences.
- No separate Ñahtive Supabase development branch or staging project was found.
  A different application project is not approved staging. The public GitHub repo
  has installer scripts but no complete native projects or npm lockfile.
- The inventory was read-only; source contents absent from the public repository,
  live migration bodies, credentials and customer data are not included in this
  commit. The private recovery checkpoint remains separate.

## Tools

### Backend inventory preflight (offline)

`scripts/reliability/release-preflight.cjs` compares an explicitly selected checkout
or reviewed repository inventory against a fresh, independently acquired live inventory.
It detects missing/extra functions and files, exact source differences, missing or
changed gateway JWT settings, inactive functions, migration ID/name/content drift,
wrong-project/stale evidence and missing/unsafe staging contracts. Failure exits 2;
no commands are sent to Supabase.

Inventory format (synthetic illustrative values; hashes below are placeholders, not evidence):

```json
{
  "schemaVersion": 1,
  "projectRef": "aaaaaaaaaaaaaaaaaaaa",
  "capturedAt": "2026-12-21T04:00:00Z",
  "functions": [{
    "slug": "fixture-function",
    "version": 1,
    "status": "ACTIVE",
    "verifyJwt": true,
    "files": [{"name": "index.ts", "sha256": "64 lowercase hex characters"}]
  }],
  "migrations": [{
    "version": "20261220100000",
    "name": "fixture_migration",
    "sha256": "64 lowercase hex characters"
  }]
}
```

Repository inventory uses the same functions/files and migrations format, omitting
live-only project/time/status/version fields. When scanning a checkout, no JWT policy
is inferred, because the repo currently has no tracked deployment configuration;
the missing policy intentionally blocks approval. A reviewed repository inventory must
include independently checked explicit JWT expectations for each function. This tool
does not implement Supabase bundling of shared source and refuses ambiguous shared layouts.

```bash
node scripts/reliability/release-preflight.cjs \
  --repo /path/to/reviewed-checkout \
  --live-inventory /private/live-inventory.json \
  --expected-project EXPECTED_PRODUCTION_PROJECT_REF
```

For an externally verified exact commit inventory, pass `--repo-inventory /private/repo-inventory.json`
instead of `--repo`. Add `--staging-contract /private/staging-contract.json` only after
checking a separately authorized staging target. The contract shape is:

```json
{
  "projectRef": "bbbbbbbbbbbbbbbbbbbb",
  "supabaseUrl": "https://bbbbbbbbbbbbbbbbbbbb.supabase.co",
  "dataMode": "synthetic",
  "authMode": "isolated",
  "billingMode": "test",
  "aiMode": "mock"
}
```

Stages must point to a different project and require synthetic data, isolated auth,
test billing and mocked AI. The contract is declarative, not proof: it cannot verify
a client actually uses that URL, or that provider credentials are sandbox credentials.
Do not test the existing web app on a hosted preview until hardcoded production
endpoints have been replaced with a verified fail-closed staging configuration.

### Native checkpoint (read-only)

`scripts/reliability/native-preflight.cjs` reads an existing Capacitor working tree,
compares npm dependency declarations, lock and installed core/platform/plugin
versions, fingerprints key native build inputs, and verifies the HTML and local
scripts loaded by HTML are byte-identical in www and both native bundle directories.
It reports existence only for native Firebase config; no secret values/config
contents are printed. It installs nothing, runs no build and never copies files.

```bash
node /path/to/native-preflight.cjs --root "$HOME/Desktop/nahtive"
```

A passing native preflight is not a reproducible build or proof of signing, Google
authentication, target resource inclusion, audio/provider behavior, or physical
device compatibility. Full toolchain, build and smoke test evidence remain required.

## Verified behavior

- 11 new offline regression tests, covering drift, missing/incomplete evidence,
  unsafe staging, stale inventory, native dependency and copied asset mismatch,
  and omission of Firebase config values. They run in the existing reliability CI.
- The preflight was also run against fresh read-only inventories of the actual
  production backend and Phase 3.5 source tree. It correctly returned exit 2 and
  identified the known reconciliation gaps. This is the expected result.
- Offline CI remains separate from production release enforcement. No GitHub/Vercel
  required-check configuration or production release permission was changed here.

## Next gates

1. Privately reconstruct missing SQL history and deployed function sources; review
   ownership/authorization and reconcile equivalent/different SQL in an isolated
   database. Do not alter the production migration history to conceal drift.
2. Obtain approval for any paid staging resource. Prefer a local disposable stack
   with synthetic fixtures and no live credentials; prove production endpoints
   cannot be reached from staging before trying auth or voice.
3. Capture native input fingerprints on the owner's Mac without altering working
   builds. Establish a reproducible build from a separate checkout and run physical
   iOS/Android permission, login, billing sandbox and speech checks.
4. Configure required release checks only after the complete candidate has passed,
   with a verified pre-release backup, rollback and exact commit/target review.
