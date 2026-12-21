// Only this exact protected preview origin may start the private pilot.
// The backend still requires valid auth, paid/founder entitlement, allowlist,
// and reserved budget. Production is unchanged.
globalThis.NahtiveConversePilotConfig=Object.freeze({
 enabled:globalThis.location?.origin==='https://nahtive-git-reliability-converse-live-pilot-joshkhenry-7156.vercel.app',
 clientOrigin:'https://nahtive-git-reliability-converse-live-pilot-joshkhenry-7156.vercel.app',
 endpoint:'wss://vhjnjajxfvpxvvdfxzmo.supabase.co/functions/v1/converse-live-pilot',
 issuer:'https://vhjnjajxfvpxvvdfxzmo.supabase.co/auth/v1'
});
