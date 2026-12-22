# Phase 7.3 — Unified Premium access, purchase protection and restore

**Status: reviewed candidate; not deployed to production.** No provider keys, app-store products, payment sessions or store charges have been created. The existing Stripe checkout/webhook, Founder entitlement, voice model and deployed access policy remain unchanged. Real StoreKit/Play Billing verification from Phase 7.2 is still a prerequisite.

## Scope

- One $19.99 monthly Premium tier, one account, one 3,600-second Converse allowance for active paid membership. Eligible Founder has no personal monthly cap. Preserve existing Stripe trial behavior: trialing qualifies for generic Premium lesson/assessment quotas but not the active-paid-only live Converse route.
- The new security-invoker view `billing_effective_entitlements_v1` resolves independent Stripe, Apple, Google and Founder grants. Only enabled, unexpired, active **production** store observations qualify, and a separate owner-controlled switch defaults off. An expired/revoked Apple or Google grant cannot revoke Stripe or Founder membership. Overlapping valid grants still produce one account row.
- The candidate replaces the seven current production SQL references in lesson/AI usage and active-paid Converse eligibility/operations with the effective view. Existing per-account lease and quota ledgers are unchanged. Legacy private pilot bindings, founder checks and Stripe webhook source writes deliberately stay on raw Stripe/Founder data. The unused legacy subscriber-v3 route is unchanged.
- New service-only membership summary returns flags rather than raw customer IDs. Proposed `billing-membership` Edge Function validates Supabase user identity and derives the account server-side, ignores body account selectors, restricts origins and returns a no-cache sanitized summary. The staged client patch is not applied to the production HTML; it rejects another account's or stale response.
- Server-only restore orchestration requires a trusted provider verification adapter and a verified account binding; rejects sandbox and ownership conflicts, records current provider observations, and returns a fresh membership result. Receipt restoration is not necessarily entitlement restoration: expired/refunded purchases remain inactive. No public restore endpoint exists, and no raw tokens are stored or logged by this core.
- Account-level purchase intent serializes checkouts across all three channels and rejects already entitled accounts (including Founder and existing Stripe trials), pending store purchases and unresolved intents. Only a trusted backend with terminal provider evidence can release an intent; a paid intent cannot release before the corresponding provider membership is recorded. Verified native observations use the same account lock.

## Verification

Use `docs/billing/phase-7-2-native-subscription-candidate.sql` then `docs/billing/phase-7-3-unified-entitlement-candidate.sql` on an isolated test database. The seven original gate definitions are captured in the local test fixture (schema only). Recheck the exact production function definitions, ACLs and current schema before adopting the candidate. The test fixture uses PostgreSQL 17.12 with isolated connections; it does not contain actual subscriber or payment records. 97 Node tests and 15 PostgreSQL tests passed, including simultaneous cross-provider starts, quota routing, independent revocation, sandbox exclusion, role isolation, JWT-identity boundary and stale UI responses.

To generate a separate web or Capacitor HTML candidate without modifying the input:

```sh
node scripts/billing/prepare-membership-client-7-3.cjs index.html /tmp/nahtive-membership-candidate.html
```

Do not deploy the resulting HTML before the reviewed backend is available. Deploy and smoke-test the protected read endpoint first. Verify the real iOS/Android Origin behavior in signed builds.

## Before any live activation

1. Finish Phase 7.2 provider purchase/restore implementations, app records, monthly product IDs, server secrets, signed sandbox transactions and store notification handling. The candidate intentionally does not implement Apple's cryptographic or Google's authenticated purchase verification.
2. Review all current DB and Edge gates again; install versioned migrations in production with the native access switch off. Run database security/performance advisors and verify explicit grants, source preservation, and regression behavior for existing Stripe/Founder accounts. Deploy the new membership endpoint and verify no cross-user reads; ship the staged UI change only after that succeeds.
3. Wire Stripe and both native checkout initiators to the purchase-intent begin/resolve contract **before** enabling any store products or allowing new native purchases. Use provider idempotency where available. Existing external or already-open checkout sessions and unsolicited provider purchases require reconciliation; a local lock cannot prevent charges in a payment system that has already accepted them. Reconcile pending and ambiguous attempts, protect verified restore against new checkout, audit provider notifications, do not clear timeouts blindly, and ensure support can resolve abandoned intents safely.
4. Confirm purchase/restore, renewal, cancellation at period end, refund/revocation, billing retry/grace policy, account switching, current entitlement propagation and cross-platform purchases on both actual device stores. Keep signed proof verification independent of client claims.
5. Configure verified production products, then enable native entitlement resolution only after the owner authorizes deployment. The switch disables native-derived access, so use it deliberately; never erase store/Stripe or Founder records. Review any multiple source subscriptions for customer support, not automatic cancellation.

The code is deliberately staged rather than production-enabled until these requirements are met.
