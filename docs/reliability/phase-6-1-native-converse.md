# Phase 6.1 — founder-only native Converse pilot

The installed Capacitor bundles were intentionally excluded in Phase 5.7.
Phase 6.1 supplies an additive installer, not a replacement index.html. It
uses the current GPT-Live 1.2 client, preserves all lesson/assessment routing,
and keeps the same founder entitlement, one-account server allowlist, 90-second
lease, 600-second shared monthly pilot budget, and no paid automatic reconnect.
There is no Render change, lesson grading change, or new plan.

From the existing local Capacitor project (www, ios, android), clone a fresh
copy of the repository into a temporary directory and execute
`node /path/to/repo/mobile/install-native-converse-6-1.cjs .`.
It verifies standard local Capacitor config and all patch anchors, makes a
backup outside www, and installs only the Converse scripts and hooks.
Then run `npx cap copy` and rebuild on each physical device. No plugin
installation or native source replacement is performed. If project config
uses a custom origin or a different webDir, stop and review rather than
automatically allowing it. The source installer does not admit remote pages.

The gateway adds the two exact default local native origins,
capacitor://localhost and https://localhost. They pass only the initial
WebSocket upgrade filter; as before the authentic JWT and DB reservation
are required before any upstream call. Reject null, file, wildcard, and
arbitrary origins. If WKWebView serializes its actual WebSocket Origin as
null, the session will be rejected: do not widen the gateway; investigate
a native socket bridge or another narrowly authenticated solution.

On iOS the optional existing NahtiveLiveAudio bridge applies/refreshes the
speaker route around continuous WebAudio, restoring it when the session
ends. Both platforms retain the existing microphone and AudioWorklet
prerequisites; native platform support is not claimed until tested on real
devices. Non-founders keep their previous engine; eligible founder sessions
do not switch to standard grading on errors.

Verification: Node tests for installer/idempotency, route bridge cleanup,
authorization and cost controls, original mobile fixture syntax/routing,
and Edge origin restrictions; no real provider call in these tests. Test
the installed phones with the founder account, one at a time: confirm
the private-test note and Start live conversation; say hola; check audible
partner output, interruption/quiet pause, then end normally and confirm
the ledger settled. Do not increase allowances or activate paid rollout
until these physical tests and independent provider invoice review pass.
