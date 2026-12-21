# Phase 4.7 — Controlled provider and device validation

This branch adds validation tools, not a production release. Phase 4.6 already
passed real disposable Supabase Auth, database permissions and turn-handler
integration. This phase intentionally keeps production, the offline staging
guard, the native app files and provider selection unchanged.

## Gate A: isolated actual browser microphone rehearsal (free)

Use a **separate checkout** so the working native iOS/Android project is not
overwritten. On the Mac:

```sh
cd ~/Desktop/nahtive
git fetch origin reliability/phase-3
git worktree add --detach ~/Desktop/nahtive-phase47 FETCH_HEAD
cd ~/Desktop/nahtive-phase47
npm ci --prefix tests/database-replay --ignore-scripts --no-audit --no-fund
python3 -m venv .phase47-venv
source .phase47-venv/bin/activate
python -m pip install -r tests/browser/requirements.txt
python -m playwright install chromium
python tests/browser/manual_voice_device.py
```

Node 24+ and a working Python 3 environment are required. The browser opens an
isolated virtual HTTPS origin with all external traffic (including WebRTC)
blocked. Permit microphone access if requested; use a normal microphone and
speakers. The opening and subsequent replies are **fixture tones**, not AI
voice. Wait for the prompt, say "Hola, me llamo Ana", pause for three seconds, and
repeat after the next tone. Do not press Send. The candidate controller must
generate two valid microphone turns, rearm after playback, and release the
microphone on exit. The local TypeScript handlers and PostgreSQL quota logic
run; all provider responses are synthetic, so any displayed recognized text
does NOT demonstrate transcription accuracy.

If necessary, re-run with `--export-wav "$HOME/nahtive-test-turn.wav"` to save the
first actual recording explicitly. It is written privately, never overwritten,
and stays on the Mac. No recording is saved by default. Simulated input is a
separate developer-only mode; it is never proof a physical mic worked.

## Gate B: opt-in live turn-provider contract (potential API charges)

This is not run by CI or during setup. It runs on the Mac using the same checked
out candidate. Use a separate provider test project/key with its own usage
limits; the program cannot determine whether a key belongs to production.
Do not paste secrets into chat, commit them, or set them in the app. Review
provider pricing and limits first. This is a request-count ceiling, not a
guaranteed monetary cap. No test retry, streaming, WebRTC or real provider
fallback is allowed.

After exporting a single non-sensitive 1–15 second WAV from Gate A, and only
if you decide to incur the cost, set the test API key in the terminal (zsh):

```sh
read -rs 'NAHTIVE_TEST_OPENAI_KEY?Separate OpenAI test key: '
echo
export NAHTIVE_TEST_OPENAI_KEY
node scripts/reliability/run-voice-provider-probe.mjs --approved-live-test \
  converse "$HOME/nahtive-test-turn.wav" "$HOME/nahtive-converse-probe"
unset NAHTIVE_TEST_OPENAI_KEY
```

Converse: at most four requests (opening TTS, one OpenAI STT, one text reply,
one reply TTS). The isolated lesson turn-mode equivalent is at most five
(opening text and TTS, one Azure recognition, reply text and TTS). For that
test separately, supply `NAHTIVE_TEST_OPENAI_KEY`,
`NAHTIVE_TEST_AZURE_KEY` and `NAHTIVE_TEST_AZURE_REGION` from disposable test
projects in the terminal, and substitute `lesson` plus a new output directory.
Unset all test variables afterward. There is no automatic rerun or Azure
fallback for Converse.

The actual Edge handler is invoked with synthetic Auth and an in-memory
PostgreSQL quota fixture. Only the exact approved provider request sequence is
allowed through. No real Supabase, Stripe, analytics, production users or data.
The transport pins hosts, validates method, models, token limits, input size,
recording format and TTS length; it disables redirects, counts attempts before
sending, times out, and stops on a rejection or ambiguous network failure.
An explicitly approved test can still be billed for a failed or timed-out
request. The request ceiling is per execution; manually rerunning incurs
another possible charge. The original offline Supabase guard is unchanged.

Review `report.json` for HTTP status and latency (safe to share). Inspect
`transcript-private.txt` and listen to the two WAVs locally. A contract pass
alone does not establish natural voice quality or accurate transcription.
Keep recordings and the private transcript out of GitHub and chat.

## Gate C: physical device / premium realtime acceptance — still required

The Mac Chromium rehearsal does not certify iOS WebKit, the actual native
Swift audio bridge, Android, or the premium WebRTC lesson endpoint. A separate
controlled test build with isolated credentials and a tested server watchdog
must be available before executing real premium WebRTC. Do not point a test
build at production just to pass this gate.

Record each result as PASS/FAIL/NOT RUN with candidate SHA, platform, OS/browser,
physical device, and no raw speech/transcripts or credentials:

| Platform | Test | Acceptance |
| --- | --- | --- |
| macOS desktop browser | Converse | Two complete utterances, automatic submit/rearm, audio audible, no clipping |
| iPhone Safari normal and desktop mode | Converse | Permission prompt/denial recovery, full phrase after 3s pause, automatic listening, playback |
| iPhone real native app | Converse / final lesson turn fallback | No beeps/route conflict; actual native meter, complete transcript, automatic rearm, grading and mic released |
| Android native app | Converse / final lesson turn fallback | Grant/deny permission; speaker, headset, interrupt, background and leave; release mic and no duplicate reservations |
| Desktop and mobile web | Premium final lesson WebRTC | Correct model/voice route, no expensive provider for open Converse, audible two-way exchange, role-play stays on objective, finish and grade, 90s server/browser deadline and confirmed close |
| All target platforms | Interruption / failure | Timeout or denied permission visible, no automatic duplicate paid request, transcript retained on reply failure, no stale audio after leave |

The real WebRTC session is excluded from the bounded turn probe deliberately:
it cannot be certified by an SDP stub or a simulated tone. Keep the production
promotion blocked until live provider/device evidence and the exact reviewed
database privilege change are validated; Phase 4.6 proved the grant only
in isolated staging. First resolve any failed gate; do not merge automatically.

## Local verification (2026-12-21)

- 122/122 base regression tests and 38/38 local database/handler tests passed,
  including actual candidate request bodies routed through the bounded probe
  with a synthetic transport.
- A headless Chromium rehearsal using a deterministic simulated audio input
  completed two hands-free turns without a Send click, automatically rearmed,
  released microphone tracks, and made no external requests. CI repeats the
  simulated microphone rehearsal. Physical inputs and playback remain NOT RUN.
- No provider keys, genuine AI requests, or production changes were used.
