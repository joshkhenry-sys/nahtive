# Phase 4.4 — Voice backend integration (isolated)

Base: reliability/phase-3 at 3bd2e1bce8a5ce15da63984e5f587d24fe7ee9ad.
Status: local integration checks passed; candidate changes only, no production migration or deployment.

## Verified behavior

- Exercise the actual public TypeScript entrypoints for Converse, lesson voice turns, and legacy realtime connection creation. Auth and provider HTTP are intercepted; actual quota RPCs run against an in-memory PGlite PostgreSQL fixture with role restrictions and six existing migrations.
- Missing, expired, or forged *synthetic* credentials never reach the provider. Auth service faults are distinguished from invalid credentials. This does not prove the deployed Supabase JWT gateway or Google/Apple OAuth flows.
- A malformed or failed quota response fails closed, before provider requests. Existing free/premium limits, owned session boundaries, UTC accounting, and expiry logic are unchanged. Cross-account turns are refused. A malformed/quiet recording is rejected before consumption.
- The existing separate Converse and protected lesson allowance paths remain separate. The Phase 4.3 read-column grant candidate is necessary in the reconstructed fixture and is exercised only in memory, never applied to production.
- A text model timeout or malformed response returns the already recognized transcript and the remaining allowance in both turn engines. The existing client adds the transcript and updates remaining before checking the error status. An invalid TTS container cannot be presented as WAV playback; the text reply survives. This is a basic RIFF/WAVE container sanity check, not full decoding.
- A speech recognition timeout does not automatically resend audio. Existing explicit-rejection Azure fallback remains intact. A non-speech response never calls text or TTS. Failed attempts after turn reservation remain charged against quota; no automatic refund or retry where provider billing is uncertain.
- Realtime practice remains blocked; the existing lesson/assessment model and voice selection are unchanged. Legacy connection creation validates the offer size, authenticates server-side, requires quota approval and a nonempty SDP field, and no longer returns raw provider errors. No WebRTC handshake or server watchdog is exercised.

## Reproduce

Run with Node.js 24 or newer:
```sh
cd tests/database-replay
npm ci --ignore-scripts --no-audit --no-fund
npm test
```

Local result: 36 Node test entries passed (two suite parents and 34 subtests), zero failures, zero skips. These include the Phase 4.3 five SQL/role subtests. The new integration suite includes 29 subtests and invokes the same three Edge Function sources used by the candidate branch. The existing CI job now runs both suites; voice handler Deno checks are also included in CI.

## Release boundaries

This is not a full isolated Supabase deployment, exact production restore, device test, or live provider test. The service is mocked at the HTTP boundary; the tests use synthetic accounts and synthetic audio, not production data. No actual provider requests, paid API calls, native builds, production database writes, migrations, secret changes, or deployments are part of this phase. Private recovered sources and live catalog data remain excluded from the repository. Other backend handlers, real OAuth/session renewal, real audio quality, WebRTC and its watchdog, and production role grants need separate validation before promotion. Retain the reviewed grant as a non-deployable .sql.review artifact until an approved release plan verifies the target roles and migration.
