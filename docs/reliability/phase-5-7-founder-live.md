# Phase 5.7: founder-only live Converse on canonical web
Route the normal web Converse start button to the existing private live gateway
only when the current authenticated account's confirmed billing entitlement marks
it as founder. The gateway independently authenticates and checks its one-account
database allowlist and 600-second pilot budget; no new billing or hosting resources.
All non-founder accounts, native builds, lesson stages and ordinary graded practice
keep their existing controller. The pilot still uses 90-second leases, provisional
captions, and no automatic fallback to a paid session. The stable private preview
origin remains accepted. Founder can explicitly select Standard graded practice.
Local client routing/audio tests and native Deno WebSocket fixture passed. Actual
provider latency and audible naturalness require a founder live microphone test.
