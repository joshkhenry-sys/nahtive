# Phase 6.7 — pre-launch verification and concurrency hardening

**Review branch only.** No production schema changes, rollout flags, deployment,
budget changes, scheduled alerts, provider calls or real-device installs.
The founder stays on the working voice and existing private budget. Subscriber
access is not activated.

## What was verified

A disposable native PostgreSQL 17.12 cluster was run on local loopback with
a random port/password and fixture-only account/entitlement rows. It had no
route to the live Supabase database or voice provider. Schema candidates
6.3, 6.5 and 6.6 were replayed against the existing baseline; tests then
reproduced a concurrency defect, installed the 6.7 hardening candidate, and
exercised real independent PostgreSQL backend connections.
The test barrier holds the shared advisory lock until pg_locks confirms all
workers are genuinely waiting; it does not simulate contention with a single
connection.

- At configured cap 5: 24 distinct paid accounts racing -> exactly 5
  admitted, 19 denied, 525 seconds reserved, 75 seconds remaining.
- 24 simultaneous requests for one account -> exactly one pending lease.
- Four attempts for the final 45 seconds -> one reservation, no overspend.
- Native race of settlement with admissions, mixed legacy/concurrent
  endpoints, and per-account ceiling/duplicate lease IDs.
- Connection loss before commit rolls back; after commit the reservation
  holds and only authenticated provider-confirmed settlement releases it.
- Revocation and switch-off before fresh bind/admission, app-role denial,
  and rejection of unsupported isolation levels.

The fixture deliberately disables fsync/full-page writes; it tests database
transaction and connection behavior, NOT physical host crash durability.
No actual Edge runtime crash, paid sessions, invoices or physical devices
were exercised. The capacity of five is a test ceiling, not a load
benchmark or promise of public-scale availability.

## Corrective review SQL

Real PostgreSQL reproduced two different admitted leases at cap 1 when a
trusted service caller ran with REPEATABLE READ: the advisory lock
serialized the writers, but could not refresh the waiting transaction's
older snapshot. Production currently uses READ COMMITTED and has only the
founder endpoint; the multi-user candidate was never deployed.

`phase-6-7-isolation-candidate.sql` explicitly denies admission and binding
at other isolation levels across v1, v3 and v4. This is an additive review
candidate to be applied only after the 6.3/6.5/6.6 candidates and after no
leases are pending. Legacy v1 binding also refuses subscriber leases.
The existing global lock and provider-confirmed settlement remain. The
user_id index covers the foreign key flagged by the performance advisor.
No billing caps, models, prompts, price or account enrollment are changed.
Existing RPC execute privileges are reasserted service-only. If a client
configures unsupported isolation, the gateway fails closed on its existing
generic reservation/bind rejection; never silently retries a paid start.

Use the owner operations procedures with the same advisory lock for
reviewed policy changes. Disabling intake prevents new admissions/binds,
not immediate termination of already-active sessions.

## Read-only production audit

The existing live schema was inspected without writes: PostgreSQL 17.12,
default READ COMMITTED, founder v1 present, subscriber v3/v4 and ops v5
not installed. The expected entitlement/lease columns are present. Founder
reserve, bind and finalize are security invoker functions; anon and
authenticated roles lack execute; trusted service_role has execute.
The service-only tables have RLS enabled with no ordinary user policy, an
intentional info-level advisor finding. Do not add a public read policy.
The existing owner audit found a user_id foreign-key index recommendation
(addressed in the candidate), plus unrelated password leak protection and
other performance findings to review separately. Live audit is a
point-in-time check, not approval of all production security/performance.

## Billing evidence and operating-cost gate

`scripts/operations/converse-billing-reconcile.mjs` reads a private,
operator-normalized aggregate JSON. It checks actual supplied audio
charges against the approved audio budget, counts, unresolved/overrun
status and—only for a confirmed comparable duration metric—the
necessary per-session ceil-rounding range. An aggregate match is not
an item-level match. The script cannot authenticate the invoice or
match sessions itself.

Before running it, the owner must independently match provider evidence
to the exact set of settled Converse sessions, excluding lessons,
grading, other projects/models, and other unrelated charges, while
accounting for boundary-crossing sessions and failed starts. Use the
lease budget_month attribution, and explicitly reconcile invoice UTC
period and provider timestamps. If the provider charges tokens, mixes
units, bills unmatched attempts, or does not expose comparable session
duration, record other billing_unit and require manual review; never
invent a duration or rate. Use a final provider invoice and verified
scope; a provisional current-month dashboard is not a final invoice.
Do not commit real invoice evidence to GitHub or display raw provider
identifiers in a client.

Example **synthetic** normalized input (not the production ledger or
real vendor billing):
```json
{
  "month_utc":"2026-12-01",
  "ledger":{"confirmed_sessions":3,"charged_seconds":32,"pending_sessions":0,"overrun_count":0},
  "provider":{"billing_unit":"seconds","matched_sessions":3,"usage_seconds":30.2,"actual_audio_charge_microusd":26000,"invoice_final":true},
  "approved_audio_budget_microusd":500000,
  "session_set_verified_by_owner":true
}
```
Use USD millionths, not floating dollar amounts. Run:
```sh
node scripts/operations/converse-billing-reconcile.mjs private-evidence.json
```
Exit 0 means no aggregate mismatch detected, not approval; 2 means
review required, 3 invalid input. No API calls or writes.

## Physical-device gates (not run here)

Test the signed iOS and Android staging builds separately, starting
with permissions and a local audio-only test when available. Only
perform paid Converse tests after the owner approves the bounded
additional budget. Keep the current natural voice and no per-turn
button clicks. On each platform verify:
- Microphone and audible greeting; natural Spanish backchannels and
  turn interruption without stalling; include natural "de" / "te"
  pronunciation in context without forcing transcript equivalence.
- No unexpected stop halfway through a thought. Verify partner voice
  audible, transcript behavior, timer/end flow, and restart only after
  confirmed closure.
- Switch speaker/Bluetooth/wired routes where available; incoming call,
  background/foreground, permission denial, network disconnect and
  reconnect. End cleanly; do not silently start a new paid session.
- Record device/OS/build, pass/fail, user-perceived latency, error category
  and whether ledger closes. Do not record raw conversations or IDs in
  exported logs. Gateway ready latency is not audible response latency.

## Remaining release decision

- [x] Native multi-connection transaction stress and regression of the
      reproduced flaw, plus read-only founder privilege/schema audit.
- [x] Offline aggregate billing checker and operator release checklist.
- [ ] Review and apply all candidates in an authorized isolated Supabase
      staging project; run advisors and Deno/Edge worker tests there.
- [ ] Real signed-device testing and actual provider invoice reconciliation.
- [ ] Approve spend, limits, test cohort and configuration; fund the
      approved test allowance. Existing founder remaining allowance may
      be too low to start another session; don't automatically top up.
- [ ] Approve actual alert delivery, private retention and logging budget;
      monitoring is prepared but not scheduled or deployed.
- [ ] Explicit owner approval before deploying to production and enabling
      subscriber access.

## Reproduce without production credentials

Install the pinned pg package in tests/postgres-stress. Supply a local
PostgreSQL 17 binary directory (initdb, postgres, pg_ctl) if it is not on
PATH. The harness starts and removes a fresh temporary cluster; never
accepts a database URL. Run as a non-root user who can bind a loopback TCP
port and start PostgreSQL.
```sh
npm ci --prefix tests/postgres-stress --ignore-scripts --no-audit --no-fund
NAHTIVE_TEST_PG_BIN=/path/to/postgresql/bin npm --prefix tests/postgres-stress test
node --test tests/*.test.cjs tests/*.test.mjs
npm ci --prefix tests/database-replay --ignore-scripts --no-audit --no-fund
npm --prefix tests/database-replay test
```

Next: 6.8 staging deployment readiness and the approved live verification
window, not a broad public rollout.
