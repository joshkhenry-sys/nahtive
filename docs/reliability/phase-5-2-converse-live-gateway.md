# Phase 5.2 — Private authenticated Converse streaming gateway

**Candidate only.** Phase 5.1 was present in the local recovery workspace but
not committed to the pilot branch. This checkpoint includes it with the
approved 60-minute planned monthly allowance (previous draft: 100 minutes).
No migration or production deployment; no paid provider request.

## Architecture and boundaries

- Persistent Node WebSocket gateway, separate from the existing lesson and
  Converse turn-based paths. No API key, model selection, provider IDs or
  settlement RPCs are exposed to clients.
- Disabled by default. Explicit staging acknowledgement and exact permitted
  origins required. Supabase Auth validates the access token; service-role-only
  allowance RPCs additionally require an explicitly enabled pilot identity and
  active paid or founder entitlement. Trial/free users do not receive this
  service. One unresolved pilot session is allowed globally; no auto-retry.
- Provider model and voice are fixed to `gpt-live-1.1` / `luciernaga`. Server-owned
  primary WebSocket, client delegation with no tools and no backend Responses
  model; session recording storage disabled. The event shapes follow the
  [voice WebSocket guide](https://developers.openai.com/api/docs/guides/voice-websockets),
  [session lifecycle guide](https://developers.openai.com/api/docs/guides/live-conversations)
  and [model/pricing documentation](https://developers.openai.com/api/docs/models/gpt-live-1.1).
  Account-specific model/voice availability and actual live event payloads
  still require a controlled provider probe.
- UTC calendar month allowance: 3,600 seconds per eventual premium subscriber,
  600 seconds global for this private pilot, 180 seconds/session with an
  additional 15 seconds reserved. Confirmed usage reconciles upward-rounded
  seconds; unresolved/overrun leases block further sessions. Never forgive a
  reservation based on a client countdown.
- At $0.05 per active minute the 60-minute target is $3 in voice duration
  charges, and pilot's ten-minute initial reservation budget is about $0.50.
  This is not an invoice guarantee. Provider overrun, fees, taxes, network
  failure, and any other future model calls are separate. WebSocket sessions do
  not receive the lower paused WebRTC standby rate.
- Startup timeout of 12 seconds after reservation, 20-second no-input-frame
  inactivity cutoff, 180-second maximum session (or shorter lease), bounded
  PCM frames, paced byte allowance, queue backpressure checks and independent
  5-second shutdown grace. Idle cutoff here detects absence of input frames,
  not silent microphone content. Silence detection, barge-in playback,
  learner UI and adaptive pacing need real-device validation in Phase 5.3.
- The gateway checks the absolute lease deadline on every forwarded audio
  frame. Finalization requires the upstream provider's matching terminal
  session event and cumulative usage. Missing or invalid closure remains
  unconfirmed; operator reconciliation is required. Never retry automatically.

## Client protocol (not live in the app)

Connect to `/v1/converse/pilot` over TLS WebSocket with an allowed Origin.
First send JSON `{"type":"authenticate","token":"<Supabase access token>","level":"A2"}`.
No token in a URL, log or subprotocol. Wait for `ready` (includes sessionSeconds).
Send binary mono signed PCM16 little-endian 24 kHz audio in paced frames of
at most 4,800 bytes. Receive binary audio in the same format and small
`transcript` JSON events. The only additional JSON command accepted is
`{"type":"stop"}`. `ending` means input stopped; `ended.confirmed` is the
server-side reconciliation result if still connected. Loss of the connection
is not confirmation. Do not send audio until ready. No raw provider events
are exposed. The product client is intentionally unchanged.

## Offline verification

```sh
node --test tests/converse-live-pilot-guard.test.mjs tests/converse-live-pilot-gateway.test.mjs
(cd tests/database-replay && npm ci --ignore-scripts --no-audit --no-fund && node --test converse-live-pilot.test.mjs)
(cd services/converse-live-pilot && npm ci --ignore-scripts --no-audit --no-fund && node --test transport.test.mjs)
```

30 local checks passed: 8 lifecycle guard, 12 gateway cases, 8 PGlite database
cases and 2 real local WebSocket transport checks with a mock upstream. No live
provider connection, credentials or remote SQL was used. CI adds the transport
checks and includes the database and guard tests in existing suites.

## Staging gate and next step

Do not deploy from this branch until a staging-only database exists, the
review SQL has become a reviewed migration, its narrow entitlement reads and
RPC grants have been verified, and a separate provider project/key with a
budget alert exists. Configure the persistent service with
`CONVERSE_LIVE_PILOT_ENABLED=true`,
`CONVERSE_LIVE_PILOT_STAGING_ACK=isolated-staging-only`,
`CONVERSE_LIVE_PILOT_ORIGINS` (comma-separated exact staging origins only),
staging `SUPABASE_URL`, `SUPABASE_ANON_KEY`,
`SUPABASE_SERVICE_ROLE_KEY` and separate `OPENAI_API_KEY` secrets. Expose
the endpoint through TLS, with restricted access and an independent usage
alert. The service must be explicitly enabled and the user individually
allowlisted. Never enable against production merely to test.

Phase 5.3: build the opt-in client, preserve existing recorder/player and
turn-based fallback, then measure real audio latency and quality on desktop,
iOS, and Android with a separately approved capped paid test budget.
Phase 5.4: verify actual charges, closure and reconciliation, and rerun the
release gate before considering production. $19.99 subscription and all
existing grading, lessons and payment integrations remain untouched.
