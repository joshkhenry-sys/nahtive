# Phase 5.9 — Live Converse allowance visibility

The private founder-only release continues to use GPT-Live 1.2 / luciernaga,
with the existing 600-second pilot-wide monthly budget, 90-second maximum
lease and 15-second reservation overhead. No new provider, secret, database
permissions, user eligibility, pricing, grade or public quota changes.

The server now reports the actual remaining lease time after provider binding,
so the UI countdown does not restart a full 90 seconds after connection.
The server lease is authoritative even if the browser timer is delayed.
On a valid provider-confirmed closure, the existing finalize RPC must succeed
and return the actual upward-rounded usage before a remaining allowance
snapshot can be sent. An overrun reports zero available and remains blocked by
the existing review gate. Unconfirmed or invalid usage never returns a balance.
The displayed balance is the private pilot's snapshot from the last call,
not a fresh authorization decision or a released 60-minute subscription quota.
The next reserve is always independently authorized by the database.

The founder UI uses the existing status/help area, no engine-selection buttons
or additional AI calls. Fresh page loads show the session cap; a confirmed
balance is shown after the next successful call. No lesson-stage changes.

Local Node integration tests cover the relative countdown, confirmed and
invalid usage, denial before dialing, closure and cost protection. The
native Deno fixture is updated for the new protocol but has not been rerun
in this workspace. Independent provider invoice reconciliation and real device
voice tests remain release gates.

Longer calls: do not increase the lease beyond the current reviewed Edge
lifetime. Supabase free workers have a 150-second wall-clock limit shared
across requests, and a longer user-facing session needs a tested persistent
relay or other authoritative lifecycle design. No automatic paid reconnect.
