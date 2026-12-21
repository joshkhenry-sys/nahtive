# Phase 3.1 — first modularization checkpoint

This is the first increment of Phase 3, based on the green Phase 2 commit 6dfce1b1e420cdfa623accb3386ea8e349cc7ec5. Do not deploy or merge it into production yet.

## What changed

- `src/audio/conversation-audio.js`: voice-activity state and sample processing, base64, PCM/WAV conversion, native WAV conversion, and secondary speech detection.
- `src/learning/lesson-language.js`: existing text normalization, pronunciation phrase selection, and listening-content validation.
- The existing global application functions remain as small forwarding adapters. Both modules load synchronously, from the same origin, before the application runtime.
- Original algorithm blocks are byte-for-byte identical to the Phase 2 source. No thresholds, grading policies, AI routing, usage limits, UI or call sites were changed.
- The offline conversation harness loads the actual audio module before the application excerpt. Browser smoke routes permit only the two fixture script paths. The syntax checker includes modules automatically.
- Seven focused module tests cover API boundaries, WAV duration/format, guarded gain, speech detection, isolated pronunciation references, language normalization, and script ordering.

## Boundaries

These are classic JavaScript modules with frozen namespaces for compatibility with the current static application and inline event handlers. They do not yet introduce a bundler or migrate to ES-module imports. If a script file is missing from a build, its dependent feature cannot work; the browser smoke checks must confirm both script files actually load. Preserve both files in any future web or native asset packaging.

Only the web reliability branch is changed. Existing native installers and locally assembled iOS/Android builds are not updated; never copy this branch's HTML over those working installations. Actual device and provider tests, a reproducible native build, and a separate staging backend remain gates before release.

## Verification

Local syntax and regression tests should be run via the Phase 2 commands. GitHub Actions must pass the three existing offline, curriculum, and isolated browser jobs. No external paid AI or production database requests are required. This change is an engineering refactor, not a user-visible functionality release.

## Next increments

- Separate lesson progression/state and grading orchestration behind narrow contracts.
- Separate UI rendering, account synchronization and storage.
- Introduce an audio lifecycle adapter with browser and native implementations, tested against the existing voice regressions.
- Reconcile staging schema and runtime source drift privately before a separate backend is provisioned.
- Establish a reproducible shared native build and real-device parity before promotion.
