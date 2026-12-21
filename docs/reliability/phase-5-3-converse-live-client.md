# Phase 5.3 — Opt-in streaming Converse client

**Staging candidate, not a release.** Default flag is OFF. The actual gateway
and paid provider remain disabled until isolated staging validation and a
separately configured provider project are ready.

- Adds real microphone capture via an isolated AudioWorklet, continuous
  area-weighted resampling to PCM16LE 24 kHz in 20 ms (960-byte) frames, and
  Web Audio playback of binary response chunks. Uses echo cancellation and
  no extra transcription/response synthesis requests.
- Existing regular Converse, mobile recorder/player, lesson exercises,
  pricing, and grading are retained. The pilot has an explicit **Try live
  Converse** action available only when the configured preview origin matches
  and the signed-in learner has a premium plan. The gateway independently
  checks authenticated staging identity, allowlist and entitlement.
- A variant of the pilot config can provide an isolated staging Supabase
  public anon key. In that case the pilot uses a separate non-persisted staging
  session with an explicit staging test account sign-in, NOT the production
  Supabase session. Only the gateway endpoint configured in the reviewed
  artifact receives an issuer-matching token. Never put a service role key,
  OpenAI key, password or access token in this config. Do not allow URL/local
  storage flags to redirect the gateway.
- On disconnect, navigation, account switch, missing permission, app
  background or session limit, microphone and playback are shut down. The
  client never automatically opens another paid session. Standard Converse
  remains accessible with the normal Start talking button. Client-side
  timeouts and silence detection are convenience measures only; the server
  keeps authoritative quota and settlement controls.
- Streaming transcript fragments are not full speaking turns and the API does
  not emit a transcript-done event. Do not treat fragments as multiple scored
  learner utterances. The pilot displays provisional independent captions;
  standard Converse and the structured lesson assessments retain their
  existing grading. Premium transcript grouping and feedback must be validated
  before replacing the standard experience. We do not yet claim barge-in,
  audible first-response time, iOS speaker output or complete native parity.

## Test evidence

```sh
node --test tests/converse-pilot-client.test.cjs
python tests/browser/converse_pilot_audio.py
```

Nine Node tests pass locally: client state, auth, no audio before ready, safe
shutdown, limits, and exact-rate PCM conversion. The browser fixture uses a
simulated microphone and mock provider, real AudioWorklet/AudioContext. It is
added to CI; the local Chromium binary was missing and the browser download
was blocked, so browser pass is not claimed until CI completes.
The mobile installer was verified against the saved Phase 4.11 native
`www/index.html` fixture without changing the existing voice controller.

## Staging and deployment

Default `src/audio/converse-pilot-config.js` is disabled. For a separate
reviewed staging artifact only, replace its public config with settings
`enabled:true`, `endpoint` (exact TLS gateway URL ending
`/v1/converse/pilot`), `issuer` (isolated staging Supabase HTTPS URL ending
`/auth/v1`), `clientOrigin` (exact preview origin), and optionally
`stagingAnonKey` (staging public anon key, never a secret). If the app's auth
issuer does not match staging, **use the staging account sign-in**.
Create a distinct staging account with active/founder entitlement and pilot
allowlist; test the staging budget and narrow privileges before enabling it.
No production migrations, payment changes or provider authorization occur in
this phase. A Vercel preview only serves the disabled client; the persistent
gateway cannot run as a Vercel serverless request.

Mobile: run `node mobile/install-converse-live-pilot.cjs /path/to/app/www`
from the pilot source, review the backup and default-disabled config, then
sync and build locally with Capacitor. Installer requires expected source
anchors; it refuses mismatched versions and preserves existing native fallback.
Native device tests have not run. AudioWorklet support and speaker routing must
be verified on actual iOS and Android; unsupported devices fall back explicitly.

Next: isolated staging database/RPC migration, persistent WebSocket service,
separate provider project with alert and approved pilot budget; test device
latency, audio playback and interruption; verify invoice and existing feedback
integration before production release.
