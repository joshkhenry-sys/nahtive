# Phase 4.6 — Controlled local Supabase staging

Base: Phase 4.5 commit 07d6c3ea59c6245425f8815cf50dc4234a854725.

No hosted Ñahtive staging branch exists. Do not use the unrelated Supabase project, change production, or deploy a normal Ñahtive preview pointing to production. This phase prepares a disposable, **voice-only** local Supabase project (not a complete app stack). The source checkout, native apps and production function files are unchanged.

## Staging isolation

- `prepare-voice-staging.mjs` creates a new, private-permission directory outside the checkout, refuses to overwrite any directory and copies two exact candidate handlers plus the shared integration module. It uses an independent project ID, distinct local ports and a synthetic billing baseline plus six existing voice quota migrations. Only its local seed applies the Phase 4.3 reviewed read-column grant. It is not a production migration.
- A random local project identity is verified through a read-only fixture RPC **before** synthetic account creation. The smoke runner accepts only the local API port, an anon-role key and the exact generated identity. It does not even use a service key.
- The staging-only adapter permits only the local Auth user endpoint and the exact four quota RPCs. Every actual provider URL is intercepted with synthetic responses, all other requests are rejected, redirects are disabled, and the adapter refuses real provider credentials or a hosted Supabase address. The candidate handlers remain byte-for-byte intact in the generated directory. No genuine speech synthesis, transcription, payments or analytics.
- The two functions retain gateway JWT verification. The legacy WebRTC token path is intentionally not staged: real WebRTC and its watchdog need a separately approved provider test. Do not deploy the generated staging folder to hosted infrastructure.
- The separate CI workflow runs only disposable local Supabase services in a runner, creates synthetic accounts, and tears down its own services. It has read-only repository permissions, no project access token and no production secrets. The regular offline CI remains in place.

## Run locally on a Mac

Docker Desktop (or another compatible local Docker engine) must be started. Node 24+ and temporary disk space for the local container images are required. Use a separate checkout of the candidate branch; do not change the current mobile app or production checkout.

With the repository checked out at this candidate commit, run:
```sh
STAGING="$(mktemp -d)/nahtive-voice-staging"
node scripts/reliability/prepare-voice-staging.mjs "$STAGING"
npx --yes supabase@3.7.0 start --workdir "$STAGING"
npx --yes supabase@3.7.0 status -o json --workdir "$STAGING" |
  node scripts/reliability/smoke-voice-staging.mjs "$STAGING"
npx --yes supabase@3.7.0 db query --read-only \
  --file "$PWD/docs/reliability/phase-4-5-voice-preflight.sql" --workdir "$STAGING"
npx --yes supabase@3.7.0 stop --workdir "$STAGING"
```

Do not run link, db push, functions deploy, --remote, or use production credentials with this fixture. The local CLI may need to download images. If a port/project conflict occurs, stop and investigate; don't stop an unrelated stack. A separate temporary directory is intentionally used. For true reproducibility, keep the candidate SHA when sharing results.

## Intended smoke checks

1. Verify the generated identity; reject any nonlocal or privileged credential target before writes.
2. Exercise real local email/password signup, sign-in, refresh and Auth user verification using synthetic accounts.
3. Reject unsigned-in function calls and client execution of reserved quota RPCs; verify PostgREST ownership.
4. Start Converse and submit a synthetic WAV through the actual Edge handler; check a second account cannot reserve the first account's turn; verify remaining allowance.
5. Start an owned final lesson after Converse and verify its protected allowance, actual reservation and completion response.
6. Repeat permission preflight against local database catalog. Required reads and RLS must pass; broad reads, transcript access and client RPC execution must remain absent.

## Status and limitations

The local package, strict target validation and provider transport guard are unit tested. This execution environment has no Docker runtime. The CLI version 3.7.0 successfully initialized and parsed local configuration; a bounded attempt to download the experimental native service stack did not complete. The separate hosted GitHub runner is the full local-stack validation route. Do not mark the real staging smoke as passed unless that job actually succeeds.

This is not a full production schema restore, a device build, a public preview, or a real provider quality test. Live OAuth/Google/Apple, actual speech quality and hands-free capture, the premium WebRTC lesson, Stripe, and final grading still require separate approval and validation. No hosted branch or paid provider requests are part of this implementation.

## Verified disposable staging result

**PASS** — 2026-12-21, [GitHub staging run 50827334718](https://github.com/joshkhenry-sys/nahtive/actions/runs/50827334718), candidate commit `8a7cc5436fd5aa92d4de6bcec45e720d99aa7335`. The first workflow configuration attempt failed before creating services; the runner-path correction resolved it.

The actual runner log confirms:

- Local project identity; real local signup, sign-in, refresh, and user verification.
- Anonymous Edge access and direct authenticated quota RPC rejected.
- Actual PostgREST row ownership.
- Actual Converse handler, cross-account denial, and turn reservation.
- Actual final-lesson handler and independent protected allowance.
- The read-only catalog query returned all four RLS flags true, both required-read flags true, broad table read, transcript read, and lesson write flags false. All five exact RPCs existed, ran with invoker privileges, and were executable by service role but not anon or authenticated.
- Local Supabase was stopped at the end of the runner.

Speech outputs remained synthetic and testing used synthetic accounts only; the WebRTC route was excluded. No hosted staging branch, production grant, production deployment, or actual AI calls occurred. This is a successful scoped real-stack rehearsal, not approval for production promotion.
