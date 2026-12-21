# Phase 5.1 — Premium Converse: offline allowance and shutdown foundation

**Status:** offline candidate only, no migration, provider session, native build,
or production rollout. Branch from the Phase 4.8 evidence commit
`84509820735dc6b122ab2b520543f017d50d92d7`. The current functioning mobile output
correction and latency tuning on `mobile-app-shell` are not altered. This is
not a replacement for the Phase 4.8 release-readiness gate.

## Target and cost boundaries

- Keep all existing pathways intact. Add an optional premium streaming Converse
  path using the previously preferred `gpt-live-1.1` / `luciernaga`. No changes
  to lesson, assessment, pronunciation, Google sign-in or standard turn-based
  Converse. Streaming is not yet connected to the app.
- Eventually target 3,600 seconds (60 minutes) monthly per eligible subscriber.
  At the documented $0.05/minute active rate this is approximately $3 of active
  voice usage before any other fees, taxes, backend calls, or unexpected
  overrun. Standby rate is $0.02/minute. See the
  [official model documentation](https://developers.openai.com/api/docs/models/gpt-live-1.1).
- Private pilot: default deny/empty allowlist; active paid entitlement or founder
  plus explicit operator enablement. Trials are excluded from premium streaming
  during the pilot. One unresolved session globally, 600 reserved/confirmed
  seconds total per UTC month, one session of at most 180 seconds plus 15 seconds
  of reserved startup/shutdown headroom. No payment, entitlement or provider key
  is changed in Phase 5.1.
- Check and reserve **before** creating the provider socket. The proposed SQL uses
  server-only invoker RPCs, a global transaction lock plus a unique pending-lease
  index, and RLS with no client grants. Existing entitlement column privileges
  must be verified before staging; absence fails closed. No broad entitlement
  grant is included. Failed, uncertain or expired sessions remain reserved and
  block new pilot sessions. Verified provider closure reconciles upward-rounded
  seconds only once. Overrun is charged as reported and blocks further launches
  pending operator review. Account deletion does not erase the global charge.

## Why a server-owned primary transport

Do not issue a directly connected paid WebRTC session to an untrusted client
with only a JavaScript countdown or best-effort edge sideband. The planned
gateway owns the upstream primary WebSocket, and checks its absolute database
lease deadline for every audio frame. It sends `session.close` on expiry or
disconnect, stops forwarding microphone input immediately, waits at most five
seconds for verified final usage, then forcibly closes its transport. The
browser/mobile app must never be able to submit provider configuration,
session-control, usage or finalization events, the API key, or provider IDs.
Use a persistent authenticated server, not a fragile request-background task.

The guard in `supabase/functions/_shared/converse-live-pilot-guard.mjs` implements
this lifecycle **against injected server-owned transport callbacks**. It is not
an actual gateway endpoint, provider connection, or authorization middleware.
Only server-authenticated identity plus an unused successful reserve can
construct the guard. The adapter must abort any still-connecting upstream socket
on deadline and must not open a socket when guard validation fails. Bind the
provider ID from the gateway's own `session.started` event before any client
audio forwarding; forward bounded PCM frames only. Reconcile via the matching
provider's `session.closed` event, not a client timer or disconnect. Confirm the
provider's event schema and final billing in a paid isolated trial.
[Primary WebSocket guide](https://developers.openai.com/api/docs/guides/voice-websockets);
[session close and usage guidance](https://developers.openai.com/api/docs/guides/live-conversations).

An app-level reservation is not an absolute invoice guarantee if the gateway or
provider fails. Until confirmed closure the reservation remains charged locally
and other sessions remain blocked. An external project-level spend alert/budget
and independent provider usage reconciliation are still required. Do not
advertise 60 minutes as released or available before those safeguards pass.

## Offline checks

The review-only SQL is deliberately outside `supabase/migrations`. Generate a
new actual migration with the Supabase CLI only after staging approval. No
operator SQL has been executed against the hosted database. PGlite tests run in
an in-memory PostgreSQL fixture, and fake timers/transport callbacks test the
guard. No provider calls are made.

```sh
node --test tests/converse-live-pilot-guard.test.mjs
cd tests/database-replay
npm ci --ignore-scripts --no-audit --no-fund
node --test converse-live-pilot.test.mjs
```

## Next phases, in order

1. **5.2** — Dedicated authenticated streaming gateway, verified provider
   protocol, PCM framing/limits and one-time lease allocation. No public
   deployment. Deterministic mock-provider integration, invalid credentials,
   malformed frames, startup races, disconnects, cap exhaustion, and closure
   reconciliation. Obtain a controlled paid test budget before provider probes.
2. **5.3** — Opt-in pilot mobile/web client with native iOS streaming isolated
   from the proven recorder/player, Android transport and unchanged standard
   fallback. Measure audible first-reply latency, full duplex interruption,
   recognition/accent, and speaker/headset routing on real devices.
3. **5.4** — Verify actual provider invoice/usage, forced shutdown,
   failure reconciliation, no idle spend, and usage-reset/entitlement handling;
   then re-run release gate and review any production access or quota increase.

No rollout is authorized by this checkpoint.
