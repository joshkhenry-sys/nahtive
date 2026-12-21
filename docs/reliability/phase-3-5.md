# Phase 3.5 — audio resource lifecycle and interrupted-session recovery

Parent: cac21085254d872cc901cd9e1369b6e144e05739 (Phase 3.4).
Development checkpoint only. No native project, production backend, database or model changes.

## Changes

- `src/audio/audio-lifecycle.js` isolates injectable browser and native-plugin adapters: permission request generation, audio context/track ownership, capture node cleanup, serial native recorder start/stop, playback ownership/URL disposal, ICE waiting and realtime teardown.
- Keep microphone constraints, VAD thresholds, PCM/WAV format, hands-free policy, turn limits, provider routes and voice choices unchanged. Native final exercise still uses lesson-voice-turn; browser final exercise still uses the existing realtime pilot with the 90-second cap. Open Converse still uses converse-turn. Pronunciation assessment remains distinct.
- A late permission grant after cancellation stops its stream without negotiating or requesting a paid realtime token. A superseded cache read cannot initiate model speech generation or play audio on a different screen/account. A request already dispatched to a provider may still cost money.
- Failed/partial capture graphs release every allocated node. Native recorder commands are serialized; stale/duplicate stop cannot stop a different recorder. A failed or late playback completion cannot revive a stopped session.
- On account/lesson exit and page interruption, stop owned audio and invalidate pending negotiations. For cancelled starts, restore the visible controls for retry. On backgrounding, an active pronunciation recording stops; an already captured recording is not discarded merely because the screen is hidden. Ongoing browser lesson connections retain the existing graceful end behavior on visibility loss; navigating out cancels rather than automatically grading an exited exercise.
- Audio cleanup is idempotent for realtime sessions; abort ICE waits, clear timers, remove handlers and revoke owned URLs. Keep already established realtime close callbacks valid until graceful closure or teardown. Stale closing responses cannot populate another learner's state.

## Verification

- Offline adapter and application regression tests cover permission/ICE cancellation, native recorder ordering and failure recovery, partial graph cleanup, cancelled decode/native playback, URL/track/peer disposal, and restored controls without a paid live start.
- All Node regressions and syntax checks pass locally. Offline browser suite adds a delayed lesson audio-cache read followed by account switch, checking that playback stops and no model call is made.
- No real device microphone, recording quality, real provider, OAuth, staging database or production deployment has been tested in this phase. Physical iOS and Android parity and a repeatable native build remain release requirements.

## Next

Reconcile staging backend drift; establish reproducible native builds and verify real-device/provider parity before any production merge.
