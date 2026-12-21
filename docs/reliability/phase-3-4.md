# Phase 3.4 — learner storage and cloud synchronization

Parent: 327fd0be56c4c349eb363e10241537c7795d3847 (Phase 3.3).
Development checkpoint only; production and native apps remain unchanged.

## Scope

- `src/account/learner-storage.js`: legacy owner-scoped keys, progress and generated lessons, active session snapshots, deferred speaking drafts, assessment evidence, learner reset, and account-generation guard.
- `src/account/cloud-sync.js`: profile/lesson/competency restoration, assessment recovery, generated lessons, attempt evidence, curriculum evidence and learner profile synchronization. Explicit client/state/owner dependencies; UI and auth lifecycle remain in the controller.
- Existing local storage key names, progress schema, session format, evidence fields, Supabase tables/RPC names and grading policies are retained. No migrations, billing changes, API model changes, or production database operations are introduced.

## Targeted reliability fixes

- Existing profile sync awaited a generated-lesson upload before reading the active user again; a switch could change the owner of the next request. Capture the initiating identity and generation, check it at each awaited boundary, and never write a follow-up request or apply a response after that generation is superseded. A → B → A is not the same generation. Same-owner metadata/token refresh does not invalidate legitimate work.
- Apply this guard to cloud restore, assessment recovery, generated attempt and curriculum follow-ups, lesson generation results, delayed sign-in work, initial session resolution and lesson completion UI.
- Clear a previous account's in-flight quota reference on identity change; keep the existing quota revision and server authority.
- A deferred speaking save now requires a successful current session write before copying a draft; a failed write cannot falsely promote an older snapshot into a newly saved response.
- Corrupt/unavailable browser progress cannot grant premium; only server-confirmed membership can. Duplicate generated lesson IDs are ignored in local restoration.

These checks protect the extracted client-side operations, not requests already submitted to the server. Server authentication/RLS remain required. Account preferences, billing transactions and the full audio/device lifecycle are outside this extraction; their existing guards remain. This is not database reconciliation, native Google sign-in validation, or a guarantee against every concurrent same-account write.

## Verification

- 16 new offline Node tests cover owner-scoped storage, corrupt storage, draft failures, account generation, deferred cloud requests, profile/lesson restoration, assessment merging, and evidence payload parity.
- 78 Node regression tests and syntax checks pass locally.
- An additional isolated browser scenario exercises the actual switchLearner controller and verifies account A/B/guest separation, preserved progress/speaking draft, and invalidation when returning to A. All network/provider requests are blocked by the fixture.
- GitHub Actions runs curriculum and browser checks. Real OAuth, cloud/RLS and physical iOS/Android tests remain necessary before release.

## Next

Phase 3.5: browser/native audio lifecycle adapter, retaining the premium lesson conversation and economical Converse routing. Then reconcile staging backend drift, establish reproducible native builds and test device/provider parity before deployment.
