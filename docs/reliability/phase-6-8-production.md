# Phase 6.8 — controlled production rollout

Approved configuration: 3600 seconds per active paid Premium subscriber per
UTC month, 18000 seconds total shared monthly ledger, five parallel sessions,
one pending lease/account, and 90-second per-session hard cutoff plus reserve
overhead. Complimentary Founder Premium has **no personal monthly limit**
on the new subscriber gateway when included; it still uses the SAME shared
18000-second ceiling, one-account and per-session protections. Legacy
founder endpoint stays compatible with older installed native builds and
retains its original 600-second cap until they switch to the new route.
No price, voice, model, lesson grading, infrastructure, or payment policy
change. Shared cap includes previous confirmed and reserved founder usage
this month. These are admission limits, not a warranty of provider invoices.

Installed migration versions: 20261222204111 (safeguards and default-off
launch policy), 20261222204325 (founder personal-cap exemption). The applied
SQL is versioned under supabase/migrations. Review candidates in docs are
historical, not additional migrations to run. The production subscriber Edge
Function chooses v4 explicitly, requires an existing provider key, and has
the database policy as its primary switch; setting
CONVERSE_LIVE_SUBSCRIBER_ENABLED=false additionally refuses upgrades.
Initial policy is disabled. Enable only via an owner-approved transactional
policy update guarded by the shared advisory lock. No keys are committed.

Active paid accounts auto-qualify if the owner enables all_active_subscribers;
canceled/free/trialing accounts do not. Explicit disabled cohort rows override
automatic access. Founder access requires include_founder plus a server-verified
founder entitlement and the original founder pilot allowlist. Owner-only
operations snapshot v5 includes the current policy and eligible counts.
Global balances never go to a learner; the founder client receives an explicit
no personal allowance marker, not a misleading numeric shared balance.

Web uses verified app membership to select the new route; server identity
and DB policy remain decisive. Free users keep the standard experience.
No automatic fallback on Premium connection failure. Existing native builds
continue to use their installed assets until updated. To upgrade the working
local Capacitor project, use the reviewed 6.8 installer flag, which adds
subscriber routing while preserving the verified Swift source and native
audio diagnostic settings:
```sh
node mobile/install-native-converse-6-1.cjs . --phase-6-8
npx cap copy android
npx cap copy ios
```
Rebuild/sign in Android Studio and Xcode; this does not itself publish app
store builds. If you have a detached local repository, fetch the released
branch first and run the installer from the local Capacitor project using
its path. Back up and stop if configuration is unrecognized.

Kill switch: an owner can transactionally acquire pg_advisory_xact_lock
(4367398801) and update policy enabled=false. This stops new admissions/
fresh binds; already-active sessions retain their deadlines. No guessed
refunds or deletion of unresolved leases. Uncertainty and overrun freeze
new admissions for review. Monitor with private v5 snapshot and subscriber
terminal events documented in 6.6. No recurring alerts are scheduled here;
real provider invoice verification remains separate.

Deployment procedure: install SQL while disabled, verify privileges,
deploy separate subscriber function, merge reviewed app code, confirm
production deploy readiness, then enable the approved policy. No paid
provider smoke call without separately documented live evidence.
