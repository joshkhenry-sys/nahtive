# Phase 6.4 — subscriber gateway integration (review candidate)

No live changes. The existing founder endpoint, model/voice, account access,
configuration, price and 600-second shared test ceiling remain unchanged.
This branch prepares a separate subscriber Edge Function and client contract.
It does not deploy a function, apply SQL, enable a cohort or change billing.

## Boundaries

- New endpoint: `/functions/v1/converse-live-subscriber`. Fixed subscriber
  scope, exact permitted web/Capacitor origins, no preview or wildcard origins.
  The existing founder endpoint remains pilot-scoped.
- Two explicit server-side rollout flags are required, plus a configured
  provider key. The Phase 6.3 SQL policy must separately be enabled and the
  authenticated active subscriber explicitly enrolled. Flags and credentials
  never appear in browser configuration. A disabled endpoint rejects upgrade
  before auth, reserve or provider traffic.
- Service-only v3 reserve and bind; shared v1 provider-confirmed finalization.
  Strict scope-specific lease validation denies malformed or cross-scope leases
  before opening a provider socket. No automatic fallback or retry.
- Existing GPT-Live 1.2, luciernaga, 24 kHz PCM, natural interaction prompt,
  90-second Edge lease and 15-second billing reserve are retained.
- Subscriber settlement includes only their own confirmed monthly remaining
  seconds; no shared remaining budget, provider identity or unrelated account
  data is forwarded. Client rejects mismatched/malformed usage.
- Current web and native configuration files are unchanged. A future trusted
  rollout artifact must explicitly choose subscriber scope and its matching
  endpoint. The UI requires an active Premium subscription; trialing/founder-only
  accounts are not automatically admitted; server cohort gate remains decisive.

## Verification

Offline tests exercise disabled/invalid origin, both flags, authentication and RPC
routing, denied entitlement, cross-scope and malformed reservations, late
revocation, provider-confirmed settlement, overruns, client allowance validation
and no fallback. Integration test uses real Phase 6.3 SQL replay (PGlite) and
simulated Edge and provider sockets. No provider or live Supabase requests.

Run:
```
node --test tests/converse-subscriber-gateway-6-4.test.mjs tests/converse-subscriber-client-6-4.test.cjs
npm ci --prefix tests/database-replay --ignore-scripts --no-audit --no-fund
npm --prefix tests/database-replay test
```

## Remaining release gates (do not skip)

1. Verify real iOS and Android builds from 6.2; review 6.1.6 Xcode diagnostics.
2. Approve shared rollout spend and per-user allowance; review and apply
   Phase 6.3 migration initially disabled; verify database advisors/privileges.
3. Validate Deno/Supabase build and WebSocket auth configuration. The browser
   authenticates immediately after the upgrade with its Supabase JWT; the
   platform's HTTP upgrade auth settings must be reviewed for this separate
   function. Never expose service/provider keys to the client.
4. Keep subscriber env flags off until approved, enable only in the intended
   environment, confirm exact origins, review logs and real provider settlement.
5. Confirm Stripe and future mobile store entitlement lifecycle and cancellation
   behavior. No Apple/Google in-app purchase changes are made here.
6. The shared ledger still deliberately permits one active/pending paid lease
   globally; this is a controlled cohort candidate, NOT a public-scale release.
   Broad release requires separate concurrency/capacity and reconciliation tests,
   provider billing validation, approved cap, and staged actual device tests.
   The Edge wall-clock limit remains; no longer session or Render migration here.
