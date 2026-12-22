# Phase 6.5 — concurrent subscriber capacity (review candidate)

No production deployment, schema change, budget increase, enrollment or price
change. The founder pilot keeps its existing model, voice, 90-second limit and
600-second test budget. No Render or mobile installation is required for this
candidate.

## Admission and accounting

The new v4 review SQL defaults to one active conversation globally. An owner
may later explicitly approve up to five active subscriber conversations,
each on a distinct paid, enrolled account. A per-account partial unique
index prevents duplicate pending leases; all reservation versions and
settlement share the existing global transaction advisory lock. The v1 and
v3 endpoints remain globally exclusive. The migration refuses to run while
any existing lease is pending.

The shared ledger counts confirmed usage plus all full outstanding
reservations (session time plus 15 seconds). The per-account and shared
monthly ceilings remain the phase 6.3 defaults and constraints. Admission
shrinks a final lease or refuses it; expired, unknown or explicitly uncertain
leases keep their reserved seconds. A confirmed overrun pauses new starts.
Actual provider usage is still charged, including overruns. These controls
limit app-authorized commitments, not an absolute guarantee of a vendor bill.

V4 binds a provider identity only on its own lease and checks enrollment,
subscription and rollout again before forwarding. The gateway marks an
unconfirmed reservation after transport failure, including a disconnect
during reservation. It keeps the worker lifetime open until the bounded
mark attempt completes. Provider-confirmed closure alone settles a lease.
If the worker dies, marking fails, or a timed-out reservation commits later,
the held reservation still counts and expiration blocks further starts;
there may be a bounded interval before uncertainty is detected, so real
provider and worker failure testing is required. Existing active calls
retain their deadlines; the kill switch prevents new admissions and binds,
not instant termination of existing bound calls.

## Activation (not performed)

The existing subscriber flags and disabled-by-default DB policy remain
necessary. V4 also requires CONVERSE_LIVE_SUBSCRIBER_CONCURRENCY_ENABLED=true
and CONVERSE_LIVE_SUBSCRIBER_CONCURRENCY_ACK=concurrency-v4-reviewed.
Partial v4 configuration refuses admission, rather than falling back.
Do not enable any flags without approved limits, reviewed migrations and
staging validation. New UI reasons distinguish an existing account session
from capacity saturation, with no automatic retry. No change to the current
client configuration, model, voice, or lesson grading.

## Verification and next release gates

Run all Node tests and the PGlite replay suite:
```
node --test tests/*.test.cjs tests/*.test.mjs
npm ci --prefix tests/database-replay --ignore-scripts --no-audit --no-fund
npm --prefix tests/database-replay test
```

Offline tests cover capacity, duplicate accounts, shared and per-account
budget enforcement, lease/rollout isolation, uncertainty, retained
reservations, legacy coexistence refusal, provider-confirmed settlement,
permissions and migration preconditions. An integration test runs two
independent gateway instances with overlapping mocked provider sessions
against one real SQL replay. PGlite serializes DB operations on one
connection; this is NOT a multi-process PostgreSQL load test.

Before increasing cap or launching publicly: test concurrent transactions
from independent real PostgreSQL connections, Supabase worker crashes and
network/provider loss, verify provider invoices and settlement, confirm
real iOS and Android audio builds, and get explicit owner approval of cost,
configuration, cohort and shared monthly ceiling. Phase 6.6 should prepare
operational monitoring and release criteria for those checks.
