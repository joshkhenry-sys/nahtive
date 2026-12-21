// Private founder testing on the canonical web domain. The server has its
// own independent allowlist. Installed native apps and all other origins
// continue using their existing standard engines.
globalThis.NahtiveConversePilotConfig=Object.freeze({
 enabled:globalThis.location?.origin==='https://www.nahtive.com',
 clientOrigin:'https://www.nahtive.com',
 founderOnly:true,
 endpoint:'wss://vhjnjajxfvpxvvdfxzmo.supabase.co/functions/v1/converse-live-pilot',
 issuer:'https://vhjnjajxfvpxvvdfxzmo.supabase.co/auth/v1'
});
