# Phase 7.2 — Native subscriptions (implementation started; not enabled)

## Decisions

Keep one Ñahtive Premium subscription at the intended US price of $19.99 per month; the actual localized store price comes from each store. Existing Stripe web subscribers and the verified Founder membership must remain valid. Native users must not be charged through the private Android preview path in a public store release. Preserve the same 60-minute Converse allotment across devices for a paid account; don't allocate separately per payment provider or platform.

Prefer direct StoreKit 2 plus Google Play Billing with server-side Apple/Google verification to avoid selecting an additional paid subscription-management service without owner approval. RevenueCat is a possible alternative if the owner elects to use one managed wrapper. No third-party accounts, products, credentials, fees, or public purchases have been created by this change.

## Delivered candidate

`phase-7-2-native-subscription-candidate.sql` is a reviewed, locally tested **non-production** schema and service-only reconciliation contract. It:

- Separates native-store records from current Stripe-backed billing_entitlements.
- Has no enabled products by default. Sandbox activity never unlocks production access.
- Requires a store, environment, allowed product, account-bound keyed purchase identifier, current verified state, expiry, and server observation timestamp. Refuses ownership conflicts or stale observations; identical requests are idempotent.
- Does not accept a raw store token, a client assertion of payment, or client-controlled Premium status as authority. The trusted verification adapter must independently bind the store account identifier to the authenticated Supabase user, obtain the authoritative response, and record only verified observations.
- Does not grant the app access yet. The future entitlement projection must incorporate this resolver consistently across every UI, lesson, assessment, and Converse permission path without modifying Stripe customer/status fields or Founder status.

Tests run in isolated PostgreSQL 17: disabled product, active/expired/revoked/pending states, ownership and replay protection, sandbox separation, permission checks, preservation of Stripe and Founder records. Database input/ordering validation is not a substitute for actual Apple signature validation or Google API authentication.

## Store prerequisites and implementation gates

1. Confirm app records and exact bundle/application IDs in the actual developer portals.
2. Create one auto-renewing monthly subscription in App Store Connect and one monthly subscription/base plan in Play Console; choose IDs only after checking existing products. Enter $19.99 US where appropriate. Complete store agreements and payment details in the consoles.
3. Configure non-production store testing accounts and server-side verification credentials through the deployment secret manager (not Git, not chat, not the WebView).
4. Native StoreKit/Play Billing purchase bridge: require signed-in account, get price from store, prevent double-tap and duplicate cross-source purchase, restore safely, submit purchase proof over authenticated transport. Bind Apple appAccountToken and Google obfuscated account identity to the same account; do not trust JavaScript membership claims.
5. Server: verify Apple's signed transaction data and subscription status using official server libraries/API, including bundle, environment, product, account binding, revocation, expiry and relevant renewal state. Google's authenticated Developer API returns current subscription status and account identifiers; verify package/product and identity, handle linked/replacement tokens and acknowledge eligible purchases. Server-side cryptographic and provider-specific verification must be implemented and tested before using the candidate ledger. Unknown, pending, canceled/refunded or expired states must not become new unauthorized access; cancellation of auto-renew alone is not an immediate revocation of a still-valid period.
6. Apply store webhook/notification validation and re-fetch current authoritative status; handle duplicate/out-of-order delivery, restore and account conflicts, refund and expiry. Store any secret token needed for re-verification in a restricted encrypted secret store; never log it.
7. Phase 7.3: reconcile store, Stripe and Founder as independent grants into a single access decision; enforce store expiry, prevent duplicate active purchases, refresh entitlement without trusting client state, preserve per-account quotas. Install schema in production only after review; public purchase UI remains disabled until actual signed sandbox builds and verified production configurations pass the release gates.

Official reference links (review current versions before implementation):
- Apple App Store Review Guidelines: https://developer.apple.com/app-store/review/guidelines/
- Apple App Store Server API subscription status: https://developer.apple.com/documentation/appstoreserverapi/get-all-subscription-statuses
- Google Play payments policy: https://support.google.com/googleplay/android-developer/answer/10281818
- Google Play Developer API subscription verification: https://developers.google.com/android-publisher/api-ref/rest/v3/purchases.subscriptionsv2/get
- Optional RevenueCat Capacitor SDK: https://www.revenuecat.com/docs/getting-started/installation/capacitor

## Founder mobile compatibility fix (production)

Migration 20261222211905 restores the already-allowlisted, server-verified Founder access on the original mobile pilot route. It preserves old clients' bounded numeric test-balance protocol using a fresh compatibility window, not a real monthly balance; actual provider-confirmed charges are still stored in the same ledger. The old UI may show that compatibility balance. It retains the 90-second session limit, single legacy lease, uncertainty and overrun freezes, and obeys the subscriber policy emergency switch and optional global admission ceiling. No paid subscriber allowance, model, audio behavior, or historical usage is changed. The production rollback-only reservation test admitted the verified Founder account, left zero pending leases, and did not open an AI session. Upgraded native clients use the normal subscriber route.
