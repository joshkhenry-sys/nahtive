# Phase 6.9 — Individual allowances, aggregate monitoring

Owner-approved launch policy: $19.99/month unchanged, 3,600 seconds per active paid account each UTC month, no individual founder monthly allowance for the explicitly eligible founder. The 18,000-second aggregate threshold is an operator warning, not a subscriber admission ceiling when shared_cap_enforced=false. The old pilot remains capped and isolated; upgraded native builds must use the subscriber route.

Migration 20261222205947 adds shared_cap_enforced with a safe default of true. Deploy the compatible subscriber gateway before switching the policy to false under the existing transaction lock. The new guard rejects malformed reservations; uncapped reservations require null aggregate remaining seconds. The v5 operations snapshot and offline report distinguish advisory thresholds from enforced ceilings. Existing legacy status/reservation routes remain unchanged; use the v5 operations snapshot for the subscriber gateway.

All usage still enters the same ledger. One active lease per account, five concurrent sessions system-wide, the existing 90-second session deadline plus reservation overhead, monthly boundary, verified entitlement, provider-confirmed settlement, uncertainty and overrun freezes, and the emergency admission switch remain. Founder access is not exempt from these protections. Aggregate spending is not a fixed financial ceiling in this mode. Provider cost estimates require an operator-supplied rate. No scheduled alert or new paid provider call is required.

To restore the aggregate admission ceiling, set shared_cap_enforced=true under the existing transaction advisory lock; if usage has already exceeded that ceiling, new sessions will be denied until policy adjustment or the next UTC month. Disable enabled for emergency admission suspension. Do not manually refund unresolved leases.

Validation: 87 Node tests, 12 isolated PostgreSQL 17.12 tests, including the advisory-threshold policy, and existing legacy behavior.
