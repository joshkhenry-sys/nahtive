// Phase 6.8 production web routes. Membership is verified again server-side.
(function(){
 const origin=globalThis.location?.origin;
 globalThis.NahtiveConversePilotConfig=Object.freeze({
  enabled:['https://www.nahtive.com','https://nahtive.com'].includes(origin),
  clientOrigin:origin,founderOnly:true,
  endpoint:'wss://vhjnjajxfvpxvvdfxzmo.supabase.co/functions/v1/converse-live-pilot',
  subscriberEndpoint:'wss://vhjnjajxfvpxvvdfxzmo.supabase.co/functions/v1/converse-live-subscriber',
  subscriberFounder:true,
  issuer:'https://vhjnjajxfvpxvvdfxzmo.supabase.co/auth/v1'
 });
})();
