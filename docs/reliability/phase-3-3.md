# Phase 3.3 — lesson interface separation

Parent: c89f7aa798d3edc7abcd914e7ef8fa5e3b673e8d (Phase 3.2).
Development checkpoint only; do not deploy to production yet.

## Scope

`src/learning/lesson-view.js` contains 11 DOM rendering functions: lesson header/route/progress, listening, pronunciation, speech studio mode, grammar, reading, sentence construction, guided speaking, speaking phase, speaking feedback, and allowance screen. It is loaded synchronously before the application controller from the same origin.

The controller still owns the original session saving and speech cleanup, lesson selection, random option initialization, reading recovery, stage transitions, grading calls, speaking quota/draft decisions, and the original global event handler entry points. The view takes explicit learner state, elements, and necessary rendering helpers or callbacks. The existing inline event-handler strings still invoke existing application globals; they are not yet converted into standalone event bindings. Dynamic pronunciation recording/result handlers and conversation workspace rendering outside the lesson remain in the controller. This is an incremental extraction, not a new UI or an isolated full native rendering layer.

Existing templates, CSS classes, accessibility labels, speaking copy, controls, stage order, grading thresholds, model routing, and session storage remain unchanged. The controller remains responsible for all network requests and audio device lifecycle. No new backend requests or paid AI calls are introduced.

## Verification

- Eight new view-level Node regressions check the explicit module API, five/six-stage route, pronunciation alternatives, grammar feedback, construction modes, speaking phase transitions, transcript filtering and speaking allowance callbacks.
- Existing Node Stage 1 tests now run against the actual view module. All 62 Node tests and local syntax checks pass.
- Two additional isolated browser scenarios exercise the real controls through all lesson exercise screens, including written/pronunciation alternatives, reading, sentence construction, and speaking-ready status, and the speaking feedback/retry renderer with a synthetic saved score. In this suite audio playback is stubbed and real external services and devices are blocked. GitHub Actions runs the browser and Deno curriculum checks.
- Not a visual comparison or full native/device/provider test.

## Next gates

Phase 3.4 should isolate account synchronization and storage effects, then extract browser/native audio lifecycle management behind a shared contract. Reconcile backend drift and establish a separate staging backend and reproducible native builds before promotion. Do not replace working native installations with this checkpoint.
