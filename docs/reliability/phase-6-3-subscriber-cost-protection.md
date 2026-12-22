# Phase 6.3 — subscriber cost protection (review candidate)

**Status:** prepared and tested offline; not applied or deployed. No changes to
the live founder test, mobile builds, user entitlement, price or AI model.

## Proposed cost envelope

GPT-Live 1.2 audio: $0.05/active minute; standby $0.02/minute.
Source: https://developers.openai.com/api/docs/models/gpt-live-1.2
(verified December 22, 2026).
Budget conservatively at the active-audio rate across recorded voice seconds.
The existing startup requests audio only, no video, no tools/delegation and no
stored audio. Backend models and tools, other Ñahtive AI features, store
commission, payment fees, taxes, refunds and hosting are not included.

Proposed single-tier $19.99 subscription with up to 60 minutes of ledger
allowance per UTC calendar month (3600 seconds). At the published active rate,
that is approximately $3.00 for the voice allowance. With 50 paying users all
using 60 minutes, the voice allocation would be approximately $150/month.
This is a bounded allocation target, NOT a guaranteed invoice ceiling: provider
overruns or pricing changes remain possible and must be reconciled. Unconfirmed
minutes remain reserved, and 15 seconds of headroom are included in every lease
reservation. Consequently the available speaking time can be slightly less than
the allowance.

| Scenario | Active audio usage/user | Estimated monthly voice cost/user |
| --- | ---: | ---: |
| Light | 10 minutes | $0.50 |
| Regular | 30 minutes | $1.50 |
| Proposed allowance | 60 minutes | $3.00 |

The subscriber rollout starts **disabled**, with an empty cohort. Default shared
ceiling stays at the existing 600 seconds; raising it is an explicit owner
decision, not part of this candidate. The policy permits 600–3600 seconds per
user/month and a shared cap of 600–180000 seconds/month. Max 90 seconds per
session and 15s reservation overhead remain unchanged. The global cap includes
all founder and subscriber charges. The initial controlled cohort is deliberately
limited to one paid session at a time across the whole system.

## How the candidate works

- Separate v3 opt-in table, active billing entitlement required on reserve and
  bind. Founder v1 stays the same. No app client can mutate rollout state.
- The v3 reserve RPC runs under the existing transactional lock and ledger
  uniqueness guard. It denies duplicate requests, unresolved reservations,
  any recorded overrun, exhausted account/global allowance, or insufficient
  time before UTC month boundary. Only then may a future gateway dial provider.
- v3 bind checks rollout, eligibility and deadline again, recording even revoked
  or late starts for safe provider-confirmed settlement.
- Reuse trusted v1 finalization. Never refund an expired or disconnected lease
  without provider-confirmed usage. Global overrun blocks further reservations.
- Owner/service-only readiness function reports aggregate confirmed/reserved
  seconds, outstanding sessions, overruns, remaining shared allocation, and
  enrolled active members. No user or provider IDs.

## Run offline tests

From repository root:
```
npm ci --prefix tests/database-replay --ignore-scripts --no-audit --no-fund
npm --prefix tests/database-replay test
```
Uses pinned PGlite and synthetic identities. No live Supabase or OpenAI calls.
The SQL file beside this document is a review candidate, not a migration in
supabase/migrations. Do not apply it automatically.

## Release gates before any subscriber starts

1. Verify 6.1.6 on physical iOS and 6.2 on both physical devices; compare actual
   latency, routing, backgrounding, reconnect and session ending.
2. Obtain owner approval for proposed per-account/shared caps and verify actual
   OpenAI invoice reconciliation, current pricing and margin after other costs.
3. Apply the reviewed migration through the normal Supabase migration workflow,
   initially disabled. Run advisors and verify privileges and readiness snapshot.
4. Integrate a separate disabled-by-default subscriber gateway and client
   contract. Current v1 gateway and v1 UI must NOT be pointed at v3: v1
   intentionally validates/display limits up to 600 seconds and uses v1 binding.
   New client should expose only its own monthly allowance, not the global cap.
5. Verify active plan and cancellation/expiry propagation for Stripe and mobile
   store entitlements. Native purchases are not enabled by this candidate.
6. Enable a small explicitly selected paid cohort only after a successful
   end-to-end test and budget approval. Keep the global one-pending constraint
   during controlled testing.
7. Before broad rollout, independently design and test concurrent leases with
   per-account uniqueness, atomic aggregate cap, capacity monitoring,
   provider reconciliation, and emergency controls. Do not simply delete the
   global unique index.
8. Kill switch: disabling the v3 policy stops future reservations and prevents
   a not-yet-bound lease streaming; an already-active call can run to its
   original hard deadline (max 90s). Founder v1 is independent. Do not promise
   immediate active-call termination or unconfirmed refunds.
