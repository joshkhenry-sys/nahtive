# Phase 7.5 — Scalable account deletion intake and automated fulfillment

## Status
This is a staged candidate for release. Standard requests are intended to be processed automatically; human review is reserved for exceptions. The intake, service-only durable job queue, worker orchestration, and queue adapter are implemented and tested against isolated fixtures. Worker policy defaults OFF. Actual provider cleanup, session/write barriers, billing-resolution, Auth deletion and completion-email delivery adapters, a scheduler, and production smoke testing remain launch gates. Do not activate the intake or publish a service deadline before the full automated fulfillment path and an exception-handling process are operational. No existing customer or founder account is deleted by this candidate. The existing web support address is the external request route. The UI explains that deletion is pending, not complete. The versioned new request records consent to immediate web-subscription cancellation; mobile store cancellation remains separate.

Apple permits reasonable processing time, provided the app gives a timeframe and sends confirmation on completion. Google requires a discoverable in-app path, an accessible external request option and removal of associated data. A 30-day target is a proposed operational commitment, not a statement of universal legal requirements; confirm jurisdiction-specific deadlines and any shorter applicable deadlines before publishing.

## Phase 7.5 completion checkpoint
- Intake now defaults OFF independently of the worker and denies direct authenticated table inserts. The invoker RPC delegates to an owner-restricted helper in a non-exposed schema that checks authenticated identity, exact confirmation and the locked policy. Public support stays available; the UI does not advertise a processing deadline before release.
- The durable worker must see an actual request before entering ready-to-delete, and no request before moving into identity-removed. Auth removal/erasure must still be verified independently, not inferred from the request row alone.
- Concrete server-side Supabase Auth adapter, authenticated scheduler handler and Resend sending/verified-delivery modules are staged. All provider calls are mocked in tests. **They are not registered, deployed or activated.** The Auth adapter will not run without independent reviewed billing, quiescence, write-barrier, storage, non-cascade, provider and retention checks.
- Resend requires a verified Ñahtive sender, a domain-restricted sending key, and a signed delivery webhook. A successful send API response is not actual delivery. Persist the first attempt time before sending and the provider receipt before allowing a delivery event to complete the job. Retry with the same key within 23 hours; uncertain sends outside that window require review rather than risking duplicate mail. Verify raw webhook payload signature and freshness, exact receipt and recipient. Only a matching delivered event permits final job cleanup.
- Production inspection: `pg_cron` and `pg_net` are not currently installed. Do not schedule the worker until the server endpoint, Vault-held credentials, privileges and end-to-end sandbox tests are verified. Use the aggregate-only `account_deletion_operations_v1()` RPC once deployed; do not log job or recipient rows.
- No provider credentials, billing changes, actual account deletion, scheduler, live migrations or email sends were performed. **Keep intake and worker disabled until all release gates below pass.**

### Resend configuration (owner action before deployment)
1. In Resend add and verify a sending domain (e.g. a dedicated subdomain of nahtive.com). Publish only the exact DNS records supplied by Resend; preserve existing mail, web and authentication records. Confirm verification using the provider dashboard.
2. Create a domain-restricted Sending access API key and select a sender such as `privacy@nahtive.com` if that exact domain is verified. Configure secrets directly in the server environment: never put credentials in GitHub files or chat.
3. Register the authenticated delivery webhook endpoint after it is implemented/deployed; subscribe to `email.delivered` and configure the endpoint's signing secret. Test accepted, delayed, invalid-signature, duplicate, early callback and delivered cases using a dedicated synthetic inbox.
4. Complete the previously listed reconciliation and privacy adapters and independently verify the identity/write barrier before enabling either switch. Alert only on unresolved exceptions, expired/ambiguous delivery, and approaching targets. Keep a separate owner-controlled kill switch and preserve the pending job upon transient failure.

Provider documentation: https://resend.com/docs/api-reference/emails/send-email ; https://resend.com/docs/webhooks/verify-webhooks-requests ; https://resend.com/changelog/idempotency-keys .


### December 26, 2026 — live email preflight
- Owner verified the root domain in Resend and configured `RESEND_API_KEY`, `RESEND_FROM_EMAIL=noreply@nahtive.com`, and `RESEND_WEBHOOK_SECRET` in Supabase Edge Function secrets. No secrets are stored here.
- Deployed `account-deletion-email-webhook` with Svix signature verification and an explicitly synthetic-only delivery sink. It has no database client and cannot modify account or billing records. The sender test was limited to Resend's `delivered@resend.dev` address, with an expiring authenticated trigger and stable idempotency key. The temporary send endpoint is now inert (410 handler, JWT enforced).
- API accepted the synthetic send. Initial signed callbacks returned 401 because the verifier required a 32-byte key; corrected to support Svix's documented 24-byte signing-key example while keeping HMAC-SHA256 signature verification and replay limits. A second synthetic test was accepted, and the Svix delivery callback subsequently returned HTTP 204 (observed in Supabase edge logs). This is simulated provider delivery, not delivery to a real recipient or proof of account deletion.
- No actual account data was deleted, no customer was emailed, and no worker, scheduler, intake or migration was activated. Replace the synthetic sink with the verified real queue adapter only after the production gates are complete.


### December 26 — billing and checkout admission safety candidate
- The production schema has two local customer/subscription mappings (billing_entitlements and learner_memberships). Existing checkout can start a provider session before either local mapping is written. Missing local rows and email-based matching are not proof that a customer has no billing history.
- New service-only read-only Stripe inventory uses restricted credentials, pins the documented API version, scopes by customer and mode, checks full pagination and cross-account identity. It refuses nonterminal subscriptions (even scheduled cancellation), open/unknown checkout sessions, unsettled invoices, conflicting local mappings, protected founder accounts, unresolved store/risk evidence and lost leases. No subscription cancellation, refund, payment or Stripe write is implemented or performed.
- Local activity reader counts pending lesson generations, unexpired lesson voice sessions, unclosed and uncertain Converse leases. These observations are NOT a write barrier or proof of external provider settlement.
- Staged checkout admission SQL and tests: updated intake and checkout begin share a per-owner transaction advisory lock. Record a durable operation BEFORE provider calls; allow a late exact receipt even after intake; new admission is blocked once deletion is requested. Invalid callers and stale identity are rejected. This candidate must NOT be applied to current production checkout until the endpoint is integrated, legacy history reviewed and sandbox-tested, and recovery/settlement (including portal behavior) is implemented. The isolated fixture verifies sequential interleavings, not production concurrency. Portal sessions deliberately remain unresolved; no blanket closure or timer-based proof.
- Remaining gates: choose explicit web-subscription cancellation policy and customer disclosure, implement sandbox-safe provider cancellation and risk reconciliation, checkout admission/recovery integration, session revocation plus comprehensive write barrier, storage and non-cascade cleanup, retention policy, real delivery queue and scheduler. Keep both switches OFF.


### December 26 — owner approved immediate web cancellation for explicit deletion
- New v2 intake and client consent require `DELETE` plus `delete-web-cancel-now-v1`; older requests/clients cannot trigger cancellation. The user is told that paid web access ends when verified deletion is processed, no refund is issued automatically (support can review refund requests), and mobile-store renewal remains separate. Email intake must obtain equivalent verified consent before creating a job.
- Staged Stripe cancellation adapter only uses the requested user's exact bound subscription via a separate restricted key, defaults disabled, and verifies the provider identity, mode, terminal status and durable requested_at/consent before acting. Independent checkout, risk, payment, retention and store evidence is required. It rejects conflicting or missing mappings, founder, schedules, additional active subscriptions, unclosed sessions, unpaid invoices and pending invoice items; no invoice/refund API mutation. Uses Stripe DELETE with invoice_now=false and prorate=false, then GET-verifies the same subscription. A cancellation response never proves erasure or completes the job. Regular billing reconciliation must run again.
- No live provider cancellation executed. Local fixtures cover exact scope, no extra invoice/proration, consent, lease, account/mode mismatch, unsettled activity and retries. A real synthetic Stripe sandbox test (and actual app worker integration) remains required before any activation. Keep intake, cancellation and worker switches OFF.


### December 26 — Stripe sandbox cancellation verified
- Used only the separate Ñahtive sandbox (livemode=false), an explicitly labeled synthetic customer with Denver CO ZIP 80216, no email or payment method, and the existing sandbox USD 19.99 monthly price. Created a seven-day trial with missing-payment-method cancellation; tax calculation was disabled because no head-office address or registrations are configured and the owner preferred proceeding. No live tax settings were changed.
- Verified one preexisting zero-dollar paid trial invoice. Called the exact synthetic subscription's Stripe cancel API with invoice_now=false and prorate=false. The response was canceled. Independently listed all subscriptions and invoices for that synthetic customer: status canceled, one identical invoice before and after, total amount due and paid both zero, no additional invoice. All objects were test-mode. The synthetic customer and canceled trial remain in sandbox for audit; no real subscription or payment was changed.
- This confirms provider cancellation semantics, not the complete server worker or paid-invoice/dispute flows. No live mutation or activation. Tax calculation remains unverified and is separate from deletion.

## Intake and operations
- Apply the reviewed candidate SQL only after local role tests pass and the release plan is approved. It adds self-only RLS and two authenticated invoker RPCs, with intake closed by default. Apply the separate worker candidate after it; it adds a service-only job queue, lease fencing, verification checkpoints, retry handling, and disabled-by-default policy. No browser-callable destructive RPC. Neither founder nor billing/quota data is modified.
- On the latest signed app, choose Account > Delete account. The user must check request status and type DELETE. Submission is idempotent and server derives identity from authentication. The UI displays "Request received" only on a valid receipt. Support remains available if sign-in is impossible.
- Cancellations and subscription expiration are not deletion requests, and never enqueue a deletion. The existing Stripe portal and subscription update/deletion webhook are deployed; verify actual cancellation-at-period-end settings and full lifecycle/risk events, including failed payment. Native-store products and callbacks remain staged.
- Schedule the worker on the server only after real provider adapters are implemented and validated. Each pass claims one explicit authenticated request, completes one checkpoint, verifies lease ownership, and retries transient failures. A verified contact is held only in the private durable job until the completion email succeeds. The queue job survives Auth removal and is then erased. Use a stable job ID for delivery deduplication.
- Monitor exception, retry and deadline counts automatically; alert the owner only when a job needs review, is stuck, or approaches its deadline. Set up the alert and monitored support email before publishing. No scheduler or production monitoring is enabled by this change.
- Read-only queue for the owner in logged-in Supabase SQL Editor (not a public client; avoid sharing results):

  ```sql
  select r.user_id, r.requested_at,
         r.requested_at + interval '30 days' as target_by,
         u.email
  from public.account_deletion_requests_v1 r
  join auth.users u on u.id = r.user_id
  order by r.requested_at;
  ```

  Operational counts (no customer identifiers):

  ```sql
  select count(*) as pending,
         count(*) filter (where requested_at < now() - interval '21 days') as approaching_target,
         count(*) filter (where requested_at < now() - interval '30 days') as overdue
  from public.account_deletion_requests_v1;
  ```

## Fulfillment adapter requirements and exception runbook (server/owner only; never run indiscriminately)
1. Verify the exact request owner. In-app request is authenticated; securely verify any email request before action. Confirm identity by account UUID, never guess from display name. If there is any doubt, stop and verify.
2. Before removing identity or entitlements, inspect the selected user's actual subscription in the original provider (Stripe or, once launched, Apple/Google). Cancel web renewal appropriately, and explain how to cancel store renewal. Account deletion is available even if the customer does not cancel; don't create an obstacle, but ensure they understand the consequences. Preserve only necessary accounting/payment/security records under a documented retention basis; do not retain learning details alongside them.
3. Ensure ongoing lessons, voice sessions, outstanding Converse leases and unsettled provider usage are reconciled. Stop active access/refresh sessions and review JWT expiry/revocation. Supabase notes an already-issued access token may remain valid until expiry; confirm sensitive APIs and writes cannot recreate personal records after deletion. Do not silently destroy unsettled usage records.
4. Inventory user-owned storage (including ownership and path association), all user data in database, and any provider content/retention. Delete user-owned storage via supported Storage API first; do not directly delete storage metadata. Review OpenAI, Azure, other provider logs, sign-in provider tokens, billing, analytics and backups for applicable retention and deletion mechanisms. If Apple Sign In is added, revoke Apple tokens as required. Do not claim a third party erased data until confirmed. 
5. Live schema inventory (2026-12-22): the following public tables have user_id FKs to auth.users with ON DELETE CASCADE: ai_collective_contributions, ai_learning_events, billing_daily_usage, billing_entitlements, converse_live_pilot_users_v1, converse_live_subscriber_users_v3, converse_sessions_v1, curriculum_bank_issues_v8, generated_lessons, learner_adaptive_evidence, learner_ai_memory, learner_assessment_evidence, learner_attempts, learner_competency_progress, learner_curriculum_checks_v7, learner_daily_usage, learner_generated_attempts, learner_memberships, learner_profiles, learner_retention_cards, lesson_generation_requests, lesson_speaking_daily_claims, lesson_voice_sessions_v1. Recheck current schema on each fulfillment, including tables added in future releases. ai_service_daily_usage.actor stores UUID text without an FK: handle it explicitly according to applicable retention requirements. converse_live_leases_v1 sets user_id null; ensure provider_session_id and other residual identifiers are removed when no longer needed and reconciliation remains correct. ai_collective_insights is derived aggregate data: recompute affected aggregates using remaining contributions; enforce existing minimum-contributor rules. Verify objects by ownership and path; at inspection no owned objects were present, which does not guarantee future state.
6. Remove verified account and its associated personal data using the supported Auth admin deletion workflow once all prerequisites are satisfied. The queue row and cascading records disappear with the auth user; verify absence, not just sign-out or disabled status. Verify no unintended account or entitlement changed. Validate storage and external cleanup; address retained backups under documented expiry rules. Clear device/browser learning data associated with the removed account where feasible and prevent cross-account access. If any check fails, keep the request open and escalate rather than claiming completion.
7. Send a final confirmation to the verified email (retaining it only as needed to fulfill the request). Explain any necessary lawfully retained records and expected expiry. Record completion without unnecessary personal data. Never ask the user to send passwords or sign-in codes.

## Release gates
- Verified automated worker adapters, completion notification, server scheduler, exception alert, proposed turnaround and provider retention review. Routine requests must complete without owner intervention.
- Test with dedicated synthetic free and paid sandbox accounts; test actual end-to-end deletion including Stripe sandbox, active voice, revocation, device state, provider records, backups, collective aggregates and confirmation. Never test destructive fulfillment on the founder or real paying accounts.
- Publish the external support page and verify URL from both stores, and review current privacy disclosures/provider retention. Verify signed builds of both mobile platforms. The candidate queue and worker skeleton alone are not a statement of complete store compliance or approval.
- After future billing schema changes, re-audit FKs and non-cascading records.

Official references:
- https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion/
- https://support.google.com/googleplay/android-developer/answer/13327111
- https://supabase.com/docs/guides/auth/managing-user-data
