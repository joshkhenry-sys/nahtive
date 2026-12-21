# Phase 3.2 — lesson engine checkpoint

Parent: c3c0fee04c9447a37aee32405e326d657b80f3fc (Phase 3.1).
This is a development checkpoint, not a production rollout.

## Modules

- `src/learning/lesson-grading.js`: existing Spanish writing match and thresholds, first-attempt mastery evidence, reading option ordering, conversation eligibility/score and token-distance calculations. The original grading algorithms are retained. Dependencies are explicit (learner state, task lookup, language utilities).
- `src/learning/lesson-session.js`: snapshot, restore, new/replay initialization and variation selection. Existing session storage keys, persisted properties, legacy defaults, sentence recovery, owner checking for speaking limits, and microphone-only completion behavior are preserved. Storage access, pending-draft handling, and DOM rendering remain in the controller.
- `src/learning/lesson-progress.js`: synchronous listening selection/submission/advance, grammar submission and first-attempt retention, and intervening reading-question transitions. State is passed explicitly; rendering, evidence side effects, paid assessment requests, stale-result checks, and audio remain in the controller.

The application still exposes the original global entry points for inline handlers. Classic same-origin scripts load synchronously before the application. Stage numbering, grading thresholds, audio models, API endpoints, usage allowances, analytics, storage schema, and visible interface are unchanged. The original sentence-training, lesson audio, final conversation, and completion orchestration remain in the existing controller. This is deliberately an incremental extraction, not a full engine replacement.

## Verification

- 13 new offline module regressions cover writing and scoring thresholds, first-attempt evidence, typed-vs-microphone eligibility, replay variation, saved state, legacy sessions, and listening/grammar/reading progress.
- The existing stage-one regression uses the actual new modules and still exercises the original rendered buttons.
- The isolated browser suite loads all five same-origin modules, checks desktop/mobile answer selection, and adds a saved-answer restoration check. All remote services, microphone and WebRTC are blocked.
- Local syntax checks and all 54 Node tests pass. Browser and Deno checks run in GitHub Actions (the local Chromium launcher is present but has no browser executable).

## Release boundaries and remaining work

Do not copy these files to the locally assembled native apps or merge into main yet. No production or backend changes are made by this checkpoint. The isolated Chromium fixture is not a physical iOS/Android or real AI-provider test. A separate staging backend and a reproducible native build are still required. Phase 3.3 should separate rendering from the controller, then extract account/storage synchronization and audio lifecycle adapters behind tested interfaces.
