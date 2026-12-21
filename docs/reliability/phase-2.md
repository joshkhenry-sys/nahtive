# Phase 2 — regression testing and isolated fixtures

## Safety and baseline

The owner confirmed a verified local native project archive. Phase 2 branches from the Phase 1 recovery checkpoint. It changes only tests, CI and this document; website UI, native sources, Supabase, payment settings, AI models and usage limits are untouched.

Do not use a normal hosted preview as a test environment: the existing app still contains production service endpoints. The offline browser fixture uses a synthetic origin, a stubbed Supabase client, intercepted browser requests, disabled WebRTC/microphone, blocked service workers and no real credentials. It is a functional smoke-test environment, not an independently provisioned database or visual staging deployment. Never test production billing or paid AI from an ordinary preview.

## Regression coverage

| Check | Implementation |
| --- | --- |
| Browser stage-one selection and grading logic | Actual render and click-handler code with a minimal deterministic DOM fixture; change selections; cannot submit empty; grade and lock once |
| Voice activity and WAV | Continuous quiet input, brief mid-sentence pause, sampling and WAV validation |
| Open Converse | Turn-based endpoint, automatic speech upload exactly once, playback completion/rearm and cleanup |
| Native final lesson | Lesson-specific endpoint, task completion, transcript preservation, no unwanted automatic rearm |
| Idle recording | No turn upload on stationary noise; rearm and teardown |
| Account ownership | Session response rejected after account switch |
| Web final lesson | Realtime request routing, 90-second client cap, microphone/peer cleanup |
| Permission denial | No realtime token requested |
| Existing offline tests | Analytics consent, purchase receipt verification, sentence construction and public SEO exercises |
| Browser fixture | Desktop/mobile viewport answer-selection and signed-out account modal (Chromium; CDN CSS stubbed) |
| Curriculum | Existing Deno type checks and assessment/scope tests |

The Node suite passed 34 tests locally. The new browser tests are authored but could not execute in the initial workspace because no working Chromium binary was available. Deno was also unavailable locally. The CI jobs are configured to execute these; their status must be verified before claiming the release gate passes.

## Run locally (optional; run in a separate repository checkout)

From the repository root on Node 24 and Python 3.12:

```bash
python3 tests/check-syntax.py
node --test tests/*.test.mjs tests/*.test.cjs supabase/functions/billing-checkout/purchase.test.ts
```

For the isolated browser fixture, install the pinned Playwright package into a disposable virtual environment and its Chromium browser. No provider credentials or AI credit is needed:

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r tests/browser/requirements.txt
python -m playwright install chromium
python tests/browser/offline_smoke.py
```

No test script should be run against the owner's working native application directory.

## Continuous integration and limitations

The reliability workflow runs on reliability branch pushes, main pushes (when the workflow is merged), and pull requests, with read-only repository permissions, no passed-in service secrets and no deployment job. CI is configured, not enforced as a merge rule yet. Do not merge or promote any production release until all required checks are confirmed and device testing has been performed.

Synthetic microphone and realtime fixtures do not verify provider behavior, browser audio hardware, actual quota enforcement, or Xcode/Android builds. Chromium mobile viewport is not Safari/iOS. The real-device matrix in Phase 1 remains required.

## Next gates

- Verify all three CI jobs. Resolve failures before promoting the workflow.
- Reconcile the backend migration history and missing live function source privately before provisioning or restoring a separate schema.
- Establish a staging project with distinct auth, database and sandbox billing/AI credentials only after cost and data-isolation approval. Mocked staging is the default meantime.
- Add production provider contract tests against fake payloads and deterministic schema, not live data or secrets.
- Protect main via required status checks once these checks have a stable green baseline, subject to repository administration.
- Refactor only after the necessary tests are green and the local native checkpoint is reproducible.
