# Phase 1 — engineering reliability baseline

Date: 2026-12-20. Scope: source inventory, recovery checkpoints, read-only checks, and release gates. This branch is not a release. No runtime code, configuration, production data, models, entitlements, or billing behavior was changed.

## Immutable commit references (do not advance baseline branches)

| Snapshot | Branch | Commit |
| --- | --- | --- |
| Website | reliability/baseline-web-2026-12-20 | 11f964ff5bb33e59f6350257a1696fc33239842e |
| Mobile installer source | reliability/baseline-mobile-2026-12-20 | 3f32b35e6c1280c577f8424861fa2ed90152c917 |

The production domain was verified READY at the website commit. The baseline branches are recovery pointers, not enforced branch protection. Keep them unchanged. The mobile baseline captures tracked installer source, not the locally assembled native applications.

## Inventory and findings

| Area | Observed | Priority / next action |
| --- | --- | --- |
| Main page | 817,346 JavaScript-string characters, 7,857 lines, 305 named function declarations; website git blob 4a23cc7fcc35b029b1fdb09b5e230f95c98933a3 | High: extract small, testable modules in stages, without changing behavior |
| Mobile branch page | 632,954 characters, 6,697 lines, 192 named function declarations; blob 54e1ad3dfceed0cdf80d1c811403760ac6a80fb3 | High: establish a reproducible shared application build |
| Source divergence | 20 paths unique to web, 29 unique to mobile, 10 shared paths with different blob hashes | High: reconcile deliberately; do not blindly merge or copy the web HTML over a working native package |
| Mobile changes | 40 CJS scripts on mobile-app-shell; 39 use string replacement; multiple overlapping conversation installers | High: preserve current device-working source and replace installer chains with a supported build process |
| Native build | Neither baseline tracks ios/, android/, www/, package.json or the native lockfile | Critical: owner must archive local project before updating; verify release signing and dependencies without committing secrets |
| Backend reproducibility | The deployment contains source and migration history outside the two tracked snapshots | Critical: reconcile privately; no destructive migration, schema reset, or production deployment during phase 1 |
| Browser dependencies | CDN-hosted Tailwind and major-version-only Supabase JS import | Medium: pin/lock dependencies and introduce a deterministic build after parity tests |
| Existing automation | Inline JS workflow on main/PR; scope workflow on specific older branches/PRs | High: cover development and release branches and all existing offline tests |

Counts are static indicators, not complexity scores. The inventory did not find repeated names in the simple named-function declaration scan; this does not rule out duplicated logic, nested handlers or runtime conflicts. No security audit or complete device certification is claimed.

## Baseline checks performed

- Compared website deployment commit with GitHub main.
- Parsed ten inline classic JS blocks and one JSON-LD block per tracked root HTML file without executing app code; no syntax/JSON errors. External scripts were not fetched or executed.
- Syntax-parsed all 40 mobile CJS scripts without executing them; no failures.
- Ran the repository's four JavaScript test files plus the billing purchase TypeScript test under Node 24 against the pinned web sources; 25 passed, zero failed.
- Verified a separate private snapshot of deployed Edge Function source and migration listing. It intentionally contains no customer data, signing materials, or environment secret export; it is not a database restore backup.
- Deno-specific curriculum/assessment checks, real browser authorization, native builds, device audio, payments against actual Stripe and complete backup restoration are not certified by this pass.

No paid AI requests were required for these checks.

## Required owner checkpoint: local native project

Before modifying anything on Mac, archive the entire current project locally (including untracked source and Git history). Do not publish the archive; it may contain private configuration and credentials. Exclude reproducible dependency/build caches, not native source, configuration, or the lockfile.

```bash
(
  set -e
  umask 077
  mkdir -p "$HOME/nahtive-backups"
  backup="$HOME/nahtive-backups/nahtive-native-$(date +%Y%m%d-%H%M%S).tar.gz"
  test -d "$HOME/Desktop/nahtive/ios"
  test -d "$HOME/Desktop/nahtive/android"
  test -f "$HOME/Desktop/nahtive/www/index.html"
  tar -czf "$backup" \
    --exclude='nahtive/node_modules' \
    --exclude='nahtive/android/.gradle' \
    --exclude='nahtive/android/build' \
    --exclude='nahtive/android/app/build' \
    --exclude='nahtive/ios/DerivedData' \
    -C "$HOME/Desktop" nahtive
  gzip -t "$backup"
  tar -tzf "$backup" >/dev/null
  shasum -a 256 "$backup"
  echo "Verified archive: $backup"
)
```

Archive verification does not prove it can be rebuilt. Signing identities and other external credentials may reside outside this folder; preserve them securely separately. Record package versions and local source hashes after archiving. Test extraction to an isolated folder before relying on the archive for rollback. Never reset or clean the owner's existing working copy.

## Phase 2 release gates

1. Create a development build and staging backend that cannot mutate production data or consume production AI credits by default. Preview URLs alone do not provide backend isolation.
2. Add CI for all existing offline tests; use deterministic fixtures for speech/AI and Stripe. Add coverage for login/session ownership, quota enforcement, steps 1–6, device audio lifecycle, interrupted/failed requests, grading, hands-free completion and consent. Test old behavior before refactoring it.
3. Add testable boundaries for voice capture, silence detection, playback, realtime lifecycle, grading and account ownership. Preserve lesson-final realtime on supported web browsers, low-cost open Converse and native fallback until explicitly approved.
4. Establish a real-device matrix: desktop Chrome and Safari, iPhone Safari (including desktop mode), iOS Capacitor, Android browser and Android Capacitor. Verify record/playback and interruption/route change, with denial/retry and navigation cleanup.
5. Require passing CI, documented device checks and approval before production merge. Use the web commit and previous production deployment as recovery references. Database rollback is a separate controlled operation; never restore by guessing migration order.
6. Reconcile deployed schema/migration history and the full local mobile source before claiming a reproducible release. Never expose secrets/signing material in source control.

Phase 1 repository work is complete; local archive confirmation remains required. No production deployment or branch merge is authorized by this document.
