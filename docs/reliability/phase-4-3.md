# Phase 4.3 — isolated backend reconstruction

Development checkpoint only; no deployed changes, no live API or payment calls,
and no new hosted resources. Private recovery evidence from Phase 4.2 remains
outside this public repository.

## Actual replay

- PostgreSQL 17.12 native single-user backend (private disposable cluster,
  verified pinned package; no socket or DSN) ran the original 24 migration
  bodies, each hash checked, in order. Strict history-only replay stopped after
  13 successes at the Phase 2 prerequisite foreign key.
- Added separately captured current reference definitions for missing static
  curriculum units, objectives and registrations, and the two observed
  preference columns at their dependency points. These are review-only
  reconstruction inputs, not asserted historical migrations. With the reviewed
  inputs, all 24 historical SQL bodies executed successfully, without modifying
  their content. The five previously untracked tables were then reconstructed.
- The reconstructed catalog matched 33/33 public relations, 239/239 columns and
  recorded defaults/column ACLs, 163/163 constraints, 71/71 indexes, 34/34 RLS
  policies, 3/3 triggers and 14/14 public routines. All 20 recorded public/private
  routine definition MD5 hashes and ACL/configuration records matched. One
  observed missing read grant was reapplied locally to obtain 33/33 table ACLs.
  Four of five extension records match; the managed Vault extension was not
  available in the native fixture.
- Native standalone mode did not enforce row policies despite a changed SQL role;
  its ownership-test results cannot be used as evidence. A separate, pinned
  in-memory PostgreSQL 17.5 (PGlite) run replayed all 24 migrations plus the
  same review inputs, positively verified `row_security_active`, and executed
  the synthetic tests with actual role enforcement. 26 of 27 passed; the sole
  remaining failure was the free final-lesson start's missing server read grant.

## Permission regression

The final lesson's eligibility path reads owned generated lesson metadata and
completion records. The uncorrected reconstructed ACL denies this server read.
The review-only column-scoped candidate in
[phase-4-3-voice-read.sql.review](phase-4-3-voice-read.sql.review) passed five
additional isolated scenarios, including an owned final lesson, previous-client
fallback, completed-lesson classification, and preservation of client and
server write boundaries. It is intentionally not placed in `supabase/migrations`.

The new CI job exercises the public repository's relevant voice SQL with a
synthetic example. It reproduces the missing privilege before applying the
review-only candidate **only within the in-memory fixture**, verifies RLS
enforcement, then checks turn caps, cross-account denial, existing allowance
semantics, client RPC denial and narrow read privileges. It accepts no DSN, API
key or credentials. To run it independently:

```bash
cd tests/database-replay
npm ci --ignore-scripts --no-audit --no-fund
npm test
```

## Remaining release gates

This is a genuine database-engine replay, not a full managed Supabase
reconstruction or a customer-data backup. The isolated auth schema/UID function
and role defaults are synthetic fixtures; OAuth, token validation, PostgREST,
Storage, Vault, Realtime, Edge Function provider flows and concurrency on a
multi-connection server remain unverified. No production migration or grant has
been executed. Before any release, use a disposable full local Supabase stack,
verify effective full role/default grants and actual JWT/RLS and mock-provider
flows, review the narrow permission correction, and explicitly authorize any
production deployment. Do not mark historical migration IDs as repaired.
