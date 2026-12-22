# Phase 6.6 — operational monitoring and release gates

Review branch only. No production SQL, deploy, budget increase, new provider,
scheduler, telemetry export, external analytics, or paid calls. The founder
pilot is not changed; subscriber rollout remains disabled. The current
subscription price, voice, audio settings, lesson grading and 90-second
lease remain as before.

## 1. Owner-only accounting

After review and application of the earlier 6.3 and 6.5 SQL, the 6.6
candidate defines one aggregate, read-only function:
`public.converse_live_operations_snapshot_v5()`.
It returns a consistent UTC statement-time snapshot, separate confirmed
and outstanding reservation totals, subscriber and shared totals, founder
remaining allowance, cohort size, configured capacity, starting/bound
reservations, unresolved or old-month reservations, monthly settlement
and all-time overrun counts. No raw account, lease, provider identifiers,
audio or transcript. Explicit EXECUTE is granted only to service_role
(and the function owner); app roles are denied. No policy or ledger writes.
The snapshot reports DB configuration, not whether Edge flags, mobile
clients, or provider invoicing are correct.

The owner may export the JSON value from a trusted SQL console:
```sql
SELECT public.converse_live_operations_snapshot_v5();
```
This is not a public API or user dashboard. Do not place service credentials
or global cost data in client code. Only run in the reviewed environment
after its SQL is installed. The present founder pilot has not been migrated.

## 2. Private gateway telemetry

Future subscriber gateway processes emit one sanitized terminal
`converse_ops_attempt_v1` event per finished upgraded gateway connection.
It reports route, normalized reason and outcome, provider dial/ready
status, elapsed and startup latency, confirmed charged seconds and overrun,
and v4 uncertainty-mark outcome if known. Logs contain no account identity,
lease ID, token, transcript, request body, raw exception or provider ID.
The legacy founder route does not emit the new event. No extra provider
requests or audio tokens are needed by telemetry. Storage/logging may
have separate infrastructure costs. Log failures must not alter admission,
audio, settlement or cleanup.

Ready latency is measured from gateway attachment to ready notification
attempt, not the audio's first audible reply or conversational turn
latency. Provider startup includes provider connection/bind.
A confirmed settlement does not imply a good conversation.
No per-utterance telemetry, new database event table or logging of audio.

These are best-effort logs, not a billing ledger. A hard worker crash may
never emit a terminal log; an ambiguous reservation or late reconciliation
may differ from the later ledger status. Failed HTTP upgrades, rejected
origins, and per-isolate HTTP capacity refusals are outside this event
sample. Use restricted platform Edge/API logs for those. Do not forward
all raw platform logs to the operator report. Export only normalized
JSON payloads from the specified event to a private JSON array, deduplicate
using platform log event IDs before dropping them, and record export coverage.
Do not expose raw platform metadata. See Supabase's official [Logs in
Studio](https://supabase.com/docs/guides/observability/logs) guide.

## 3. Offline operator report

Save the SQL JSON value as a private snapshot JSON file. Optionally export
the normalized terminal payloads into a JSON array. No API key, network
call or write to the live DB is needed for this report.

```sh
node scripts/operations/converse-report.mjs --snapshot snapshot.json --events events.json
```

Optional `--rate-microusd-per-minute` is a **verified operator-supplied**
audio-cycle rate in USD millionths/minute. Example only: 50000 represents
$0.05/min; not a claim about current OpenAI rates. If no rate is provided,
cost is null. The report estimates confirmed, reserved and shared cap
cost separately; never treats estimates as vendor invoices; excludes
other AI use, app store fees and infrastructure. Reserved seconds are
commitments, not proven spend. Add any other metered provider charges
separately in invoice reconciliation. The DB remains the source of truth
for admitted/reserved time; actual provider billing can exceed reserves.

Report exit codes: 0 no detected blockers, 1 attention, 2 blocked, 3 invalid
input. Even 0 never means approved for release. Invalid, inconsistent or
future-dated snapshots are rejected; older than five minutes is blocked.
Do not use stale snapshots to authorize starts. Cost cap configuration
has not changed. Suggested thresholds (owner may revise after staging):
- Critical: unresolved uncertain or old-month pending, actual overrun,
  cap invariant violation, shared budget exceeded or stale snapshot.
- Warning: available seconds below 45 or at least 80% committed; observed
  startup failure rate >=20% with >=10 provider dial attempts in six hours;
  ready P95 >=5 sec with >=10 ready attempts; uncertainty in log sample;
  repeated invalid commands/audio (5), failed authentication (10),
  capacity refusals (10), or duplicate account session refusals (5).
- Informational: disabled rollout, capacity full, insufficient founder
  allowance, no log sample. No export means no observed sample, not that
  all sessions succeeded. Partial/duplicated samples can bias metrics.
  The abnormal signals are aggregate, not proof of individual abuse.

## 4. Required staged release gates (all need explicit evidence)

- [ ] Review 6.3, 6.5 and 6.6 candidates against production schema and
  platform advisors; apply only in authorized staging initially disabled.
- [ ] Verify anon/authenticated RPC denial and no leaked global reports or
  credentials. Confirm private log access, retention and expected costs.
- [ ] Test multiple independent PostgreSQL connections racing admissions
  and finalization. Test cap, one account/one session, paid status and
  kill switch; check failure/reservation retention on worker crashes.
- [ ] Validate actual provider billing, reconcile rounding, failed starts,
  overruns and month rollover against an invoice; choose approved unit rate.
- [ ] Test actual signed iOS and Android builds, interruptions, Bluetooth,
  backgrounding, reconnection, Spanish audio and turn latency.
- [ ] Review current owner-only sample, alert thresholds and clear any
  unresolved/review cases via authenticated provider reconciliation.
- [ ] Approve shared spend, per-user allowance, enrolled cohort and
  maximum simultaneous sessions. Keep default one until approved.
- [ ] Approve telemetry coverage and alert delivery, then deliberately
  deploy the subscriber endpoint and opt in the bounded test cohort.

Do not auto-unpause or auto-refund. If staging has a critical alert, stop
new subscriber admissions (turn off subscriber activation flags and DB
policy using reviewed owner procedures), let already bound calls end by
their hard deadlines, and reconcile via verified provider evidence. Do
not delete unresolved leases or assume a disconnected transport is free.
The operator report never changes live admission or billing.

## Verification

Run all tests:
```sh
node --test tests/*.test.cjs tests/*.test.mjs
npm ci --prefix tests/database-replay --ignore-scripts --no-audit --no-fund
npm --prefix tests/database-replay test
```
Tests exercise privacy-safe output, log isolation, read-only aggregate SQL,
cost/threshold checks, anomalous attempt sample handling and actual SQL
replay. PGlite is not real multi-worker Postgres. No actual service alerts,
scheduled polls, vendor invoices, real-device builds or paid provider
sessions were tested. Phase 6.7 should tackle staging verification and
read-only alert delivery approval, before any paid subscriber activation.
