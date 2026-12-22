# Phase 7.1 — Public mobile release readiness

Phase 6 is complete: $19.99 Premium, 60 minutes of live Converse per paid account per UTC month, eligible Founder Premium exempt from the personal allowance, no shared monthly admission ceiling, 300-minute advisory threshold. Do not change the working model, conversation audio, lesson grading, or live policy during this step.

The native Capacitor projects and signing setup live on Joshua's Mac, not in the web repository. This release preflight is read-only and runs in the existing local project. It verifies the reviewed native live-duplex config (iOS), the newer subscriber endpoint, current inline hooks and audio assets, Swift plugin registration/revision, generated platform configs and byte-for-byte copied assets. It reports source microphone/network permission evidence without assuming that source manifests equal the final signed package. It must not print tokens or transcripts, open a paid session, change files, or submit an app.

## On the Mac

Use a current checkout of joshkhenry-sys/nahtive (main, including Phase 7.1). If it is separated from the native project, use the checkout's absolute script path and pass the native project path. Do not replace the native project or blindly overwrite locally modified Swift.

From the native Capacitor project, with the current source checkout available:

```sh
node mobile/install-native-converse-6-1.cjs . --phase-6-8
npx cap copy ios
npx cap copy android
node mobile/check-release-7-1.cjs . both
```

If only one platform is being prepared, use `ios` or `android` instead of `both` and copy only that platform. If the scripts are in a separate checkout, e.g. `/path/to/nahtive-source/mobile/check-release-7-1.cjs`, pass the current native-project directory as the first argument. The installer must preserve the existing working 6.1.6 Swift code and refuses unknown configurations.

A preflight with blockers is not suitable for a release build. A source preflight pass is not submission approval. Review any manual items, then rebuild with Xcode/Android Studio and test on actual devices.

## Release acceptance gates

- Signed release builds: increment platform build numbers, verify signing, microphone permission text and final merged Android permissions; check the packaged live audio route and release build version.
- On real iOS and Android devices: founder account, active paying account, and free account. Verify all tabs, login/logout, subscription-session access, existing lesson progress and assessments, sound in both directions, stop/restart, interruptions, and clean handling of exhausted allowance. Existing 90-second session boundary remains intentional; confirm user-facing messaging. No need to consume the entire allowance just to test it; use isolated fixtures for boundary cases.
- Public billing readiness is **not yet established**. The inspected app source recognizes existing Premium memberships and uses a private Android preview plugin for Stripe checkout; native subscription purchases are otherwise disabled. Before public submission, verify an appropriate store purchase flow, purchase/restore, renewals, cancellations/refunds, cross-device entitlement, founder handling, and server verification. Keep the one-tier $19.99 policy unless the owner approves a change. Never expose a private-preview checkout in a public build without separately verifying the intended distribution/payment policy.
- Confirm store listing assets, privacy disclosure and audio permissions/usage descriptions, support and deletion paths, test accounts, and release notes. Review all store prerequisites in the actual developer consoles.
- Use test distribution first; obtain owner sign-off before production store submission. This source check performs no store submission.

Phase 7.1 does not alter the website, provider, billing, quotas, or deployed Edge Function. Phase 7.2: address public native subscription readiness before store submission.
