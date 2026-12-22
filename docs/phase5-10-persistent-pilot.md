# Phase 5.10 — persistent voice relay candidate

This isolated branch does not change the production site, lesson grading, model,
voice, client controls, subscription price, or monthly budget. The Render service
must begin disabled and must not receive real calls at deployment. Free compute
is for the private test only; idle spin-down creates cold starts and workspace
usage limits are shared. Do not switch public users to it.

Commands: from repository root, build with
`npm ci --prefix services/converse-persistent-pilot --ignore-scripts --no-audit --no-fund && npm --prefix services/converse-persistent-pilot test`.
Start: `node services/converse-persistent-pilot/server.mjs`. Health: `GET /health`.
The disabled service must refuse every voice upgrade, even on the correct origin.

Configure actual secrets only via Render's secret environment variables, never
in the repo or in a conversation. Required keys before activation:
SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, OPENAI_API_KEY.
Keep CONVERSE_LIVE_PILOT_ENABLED=false until the migration and release gates
are reviewed. The activation flag and founder-only acknowledgment are
separate, and the service checks the exact Supabase project and canonical origin.
Only provider-confirmed closure releases reservation seconds. No automatic retry.

The candidate SQL in docs is NOT an applied migration. It extends the table
constraint and adds a service-only, founder-only v2 reserve function; v1
remains capped at 90 seconds. Both share the same global pending lock, same
600-second monthly pilot cap, same 15-second reserve, and same 3600-second
eventual per-user limit. In a local PostgreSQL-compatible replay, v2 reserved
180 seconds, v1 retained 90 seconds, duplicate/concurrent starts were refused,
invalid provider finalization was rejected, the 600-second ceiling was shared
exactly, and authenticated users could not execute v2 directly.

Release gates: verify disabled health/deployment; privately configure secrets;
review and apply candidate migration only after confirming no pending/overrun
lease; verify live founder allowlist and remaining budget; test founder-only
endpoint with the existing budget; compare provider usage to actual provider
billing; validate iOS/Android microphone, output routing, interruptions, and
continuity with real devices. Do not route production calls until verified.
No claims of live 180-second performance until a real sustained test passes.
