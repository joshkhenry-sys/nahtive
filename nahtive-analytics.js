(() => {
  "use strict";
  const ID = "G-DCNEP22KJ8";
  const PREF = "nahtive-analytics-consent-v1";
  const DISABLE = "ga-disable-" + ID;
  const ORIGIN = "https://www.nahtive.com";
  const PUBLIC_PATHS = new Set(["/pronunciation","/resources/latin-american-vs-spain-spanish","/resources/how-long-to-learn-spanish","/terms","/resources","/spanish-conjugation-trainer","/resources/improve-spanish-pronunciation","/spanish-level-test","/curriculum","/resources/stop-translating-spanish","/privacy","/resources/intensive-language-training","/resources/a1-vs-a2-spanish","/","/methodology","/spanish-conversation","/spanish-for-beginners","/free-spanish-lessons","/latin-american-spanish","/spanish-learning-app","/verbs/ser","/spanish-pronunciation","/spanish-irregular-verbs","/verbs/estar","/spanish-vocabulary-test","/verbs/hacer","/spanish-grammar","/verbs","/spanish-sentence-builder","/verbs/tener","/verbs/venir","/verbs/escuchar","/verbs/leer","/verbs/comer","/verbs/escribir","/verbs/querer","/verbs/ir","/verbs/hablar","/verbs/aprender","/verbs/trabajar","/verbs/vivir","/verbs/estudiar","/verbs/decir","/verbs/poder","/verbs/saber","/verbs/usar","/verbs/caminar","/verbs/buscar","/verbs/pedir","/verbs/necesitar","/verbs/empezar","/verbs/tomar","/verbs/sentir","/verbs/llegar","/verbs/viajar","/verbs/pensar","/verbs/dormir","/verbs/pagar","/verbs/comprar","/verbs/entender","/verbs/oir","/verbs/seguir","/verbs/llevar","/verbs/poner","/verbs/volver","/verbs/cerrar","/verbs/salir","/verbs/traer","/verbs/jugar","/verbs/conocer","/verbs/recibir","/verbs/dar","/verbs/ver","/verbs/encontrar","/verbs/abrir","/resources/spanish-introductions-phrases","/resources/por-vs-para","/resources/spanish-gustar","/resources/spanish-indirect-object-pronouns","/resources/ser-vs-estar","/resources/spanish-direct-object-pronouns","/resources/spanish-reflexive-verbs","/verbs/esperar","/resources/spanish-travel-phrases","/resources/saber-vs-conocer","/resources/spanish-shopping-phrases","/resources/preterite-vs-imperfect","/resources/spanish-present-subjunctive","/resources/spanish-future-ir-a","/resources/spanish-restaurant-phrases","/resources/colombian-spanish-phrases","/resources/spanish-airport-check-in","/resources/spanish-hotel-room-problems","/resources/spanish-directions-practice","/resources/spanish-taxi-transport","/resources/spanish-making-appointments","/resources/spanish-renting-apartment","/resources/spanish-meeting-partners-family","/resources/spanish-asking-for-help","/resources/spanish-a1-listening-introductions","/resources/spanish-a1-listening-times","/resources/spanish-a2-listening-appointments","/resources/spanish-a2-listening-food","/resources/spanish-b1-listening-past-events","/resources/spanish-b1-listening-opinions","/resources/spanish-present-tense-practice","/resources/spanish-preterite-practice","/resources/spanish-imperfect-tense-practice","/resources/spanish-present-perfect-practice","/resources/spanish-articles-gender-practice","/resources/spanish-adjective-agreement-practice","/resources/spanish-negative-sentences-practice","/resources/spanish-demonstratives-practice","/resources/spanish-usted-commands-practice","/resources/spanish-comparatives-practice","/resources/colombian-spanish-slang","/resources/spanish-colombian-tu-usted-vos","/resources/spanish-colombian-everyday-vocabulary","/resources/spanish-colombian-food-vocabulary","/resources/spanish-mexican-slang","/resources/argentine-spanish-voseo"]);
  const EVENTS = new Set(["login", "sign_up", "returning_login", "lesson_start", "lesson_complete", "first_lesson_complete", "lesson_generated", "begin_checkout", "premium_offer_view", "premium_offer_lessons", "premium_offer_speaking", "premium_offer_assessment", "premium_offer_header", "level_test_complete", "practice_answer_checked"]);
  const DENIED = {analytics_storage:"denied",ad_storage:"denied",ad_user_data:"denied",ad_personalization:"denied"};
  let preference = null, initialized = false, viewed = false, panel = null, cleanupTimer = null, pendingLogin = null, campaign = null;
  const w = window, d = document;
  try { preference = localStorage.getItem(PREF); } catch {}
  if (!["granted","denied"].includes(preference)) preference = null;
  w[DISABLE] = true;
  const path = () => location.pathname.replace(/\/+$/, "") || "/";
  // NAHTIVE_GROWTH_ANALYTICS_V1: accept only marketing-only URLs on known public pages.
  const safeBase = () => location.protocol === "https:" &&
    ["www.nahtive.com","nahtive.com"].includes(location.hostname) && PUBLIC_PATHS.has(path()) &&
    (!location.hash || ["#main","#forms","#examples","#practice","#explanation"].includes(location.hash));
  const safePage = () => safeBase() && !location.search;
  const CAMPAIGN_KEYS = new Set(["utm_source","utm_medium","utm_campaign","utm_content","utm_id","utm_term"]);
  const CAMPAIGN_SOURCES = new Set(["google","bing","yahoo","duckduckgo","facebook","instagram","tiktok","youtube","linkedin","reddit","pinterest","threads","x","twitter","newsletter","email","discord","whatsapp","partner","referral","qr","direct","chatgpt","perplexity"]);
  const CAMPAIGN_MEDIA = new Set(["social","organic_social","organic-social","paid_social","paid-social","cpc","ppc","paid_search","paid-search","organic","organic_search","organic-search","email","newsletter","referral","affiliate","display","video","qr","offline"]);
  const campaignSlug = value => typeof value === "string" &&
    /^[a-zA-Z][a-zA-Z0-9_-]{0,47}$/.test(value) &&
    !/[0-9]{7,}|[a-fA-F0-9]{20,}|^eyJ/i.test(value);
  function preparePage() {
    if (!safeBase()) return false;
    if (!location.search) return true;
    if (preference !== "granted") return false;
    try {
      const query = new URLSearchParams(location.search), seen = new Set();
      for (const [key] of query) {
        if (!CAMPAIGN_KEYS.has(key) || seen.has(key)) return false;
        seen.add(key);
      }
      const source = (query.get("utm_source") || "").toLowerCase();
      const medium = (query.get("utm_medium") || "").toLowerCase();
      if (!CAMPAIGN_SOURCES.has(source) || !CAMPAIGN_MEDIA.has(medium)) return false;
      const next = {campaign_source:source,campaign_medium:medium};
      // Never transmit the raw query, click IDs, search terms or arbitrary parameters.
      for (const [key,field] of [["utm_campaign","campaign_name"],["utm_content","campaign_content"]]) {
        const value = query.get(key);
        if (campaignSlug(value)) next[field] = value;
      }
      history.replaceState(history.state,"",location.pathname + location.hash);
      if (!safePage()) return false;
      campaign = next;
      return true;
    } catch {return false;}
  }
  const sanitizedReferrer = () => {
    try { const ref = new URL(d.referrer); return /^https?:$/.test(ref.protocol) ? ref.origin + "/" : ""; } catch {return "";}
  };
  const context = () => ({
    page_location:ORIGIN + path(),
    page_referrer:sanitizedReferrer(),
    page_title:path() === "/" ? "Ñahtive | Spanish language training" : d.title.trim().slice(0,150)
  });
  function installTag() {
    if (preference !== "granted" || !preparePage()) return false;
    if (!initialized) {
      w.dataLayer = w.dataLayer || [];
      w.gtag = w.gtag || function(){w.dataLayer.push(arguments);};
      w.gtag("consent","default",DENIED);
      w.gtag("set","ads_data_redaction",true);
      w.gtag("set","url_passthrough",false);
      w.gtag("consent","update",{...DENIED,analytics_storage:"granted"});
      w.gtag("js",new Date());
      if (campaign) for (const [key,value] of Object.entries(campaign)) w.gtag("set",key,value);
      w.gtag("config",ID,{...context(),send_page_view:false,allow_google_signals:false,allow_ad_personalization_signals:false});
      w[DISABLE] = false;
      const tag = d.createElement("script");
      tag.async = true;
      tag.src = "https://www.googletagmanager.com/gtag/js?id=" + ID;
      tag.referrerPolicy = "no-referrer";
      d.head.appendChild(tag);
      initialized = true;
    } else {
      w[DISABLE] = false;
    }
    if (!viewed) {
      w.gtag("event","page_view",{...context(),send_to:ID});
      viewed = true;
    }
    if (pendingLogin) flushLogin();
    return true;
  }
  const PUR_RETURN = "nahtive-purchase-return-v1";
  const sentPurchases = new Set();
  function analyticsAllowed() { return preference === "granted" && preparePage(); }
  function trackPurchase(purchase) {
    if (!analyticsAllowed() || !purchase ||
        !/^np_[a-f0-9]{64}$/.test(purchase.transaction_id || "") ||
        !/^[A-Z]{3}$/.test(purchase.currency || "") ||
        typeof purchase.value !== "number" || !Number.isFinite(purchase.value) || purchase.value <= 0)
      return false;
    if (sentPurchases.has(purchase.transaction_id)) return true;
    if (!installTag()) return false;
    w.gtag("event","purchase",{
      ...context(),send_to:ID,transaction_id:purchase.transaction_id,
      currency:purchase.currency,value:purchase.value,
      items:[{item_id:"nahtive-premium-monthly",item_name:"Ñahtive Premium",price:purchase.value,quantity:1}]
    });
    sentPurchases.add(purchase.transaction_id);
    return true;
  }
  function track(name) {
    if (preference !== "granted" || !EVENTS.has(name) || !installTag()) return false;
    const payload = {...context(),send_to:ID};
    if (["login","sign_up","returning_login"].includes(name)) payload.method = "google";
    // No arbitrary parameters are accepted: no emails, IDs, scores, text, audio, or session details.
    w.gtag("event",name,payload);
    return true;
  }
  const LOGIN_PENDING = "nahtive-analytics-login-pending-v1";
  function markLoginStart() {
    if(preference === "granted") try {sessionStorage.setItem(LOGIN_PENDING,String(Date.now()));} catch {}
  }
  function cancelLogin() {try {sessionStorage.removeItem(LOGIN_PENDING);} catch {}}
  const SIGNUP_SEEN = "nahtive-analytics-signup-v1:";
  function settleLogin(user) {
    let at=0;
    try {at=Number(sessionStorage.getItem(LOGIN_PENDING)||0);sessionStorage.removeItem(LOGIN_PENDING);} catch {}
    const now=Date.now();
    if(preference!=="granted" || !Number.isFinite(at) || !at || now-at>15*60*1000 || at>now+10000 || !user) return;
    // Supabase's Google sign-in response does not expose a definitive new-user flag.
    // Count only accounts created during this explicit attempt, with a matching first sign-in time.
    const created=Date.parse(user.created_at || ""), signed=Date.parse(user.last_sign_in_at || "");
    const key=typeof user.id==="string" && /^[a-f0-9-]{36}$/i.test(user.id) ? SIGNUP_SEEN+user.id : "";
    let seen=false;
    if(key) try {seen=localStorage.getItem(key)==="1";} catch {}
    const isNew = key && !seen && Number.isFinite(created) && Number.isFinite(signed) &&
      created>=at-10000 && created<=now+10000 && signed>=created-1000 && signed-created<=10000 &&
      signed>=at-10000 && signed<=now+10000;
    const returning = seen || (Number.isFinite(created) && created<at-10000);
    pendingLogin={kind:isNew?"sign_up":returning?"returning_login":null, key:isNew?key:null};
    startWhenSafe();
  }
  function flushLogin() {
    const pending=pendingLogin;
    pendingLogin=null;
    const payload={...context(),send_to:ID,method:"google"};
    // Preserve the existing login metric for every completed, explicitly initiated sign-in.
    w.gtag("event","login",payload);
    if (pending.kind) w.gtag("event",pending.kind,payload);
    if (pending.key) try {localStorage.setItem(pending.key,"1");} catch {}
  }
  function removeAnalyticsCookies() {
    const names = d.cookie.split(";").map(c=>c.trim().split("=")[0]).filter(name=>name==="_ga" || name==="_ga_"+ID.slice(2));
    for (const name of names) for (const domain of ["","; domain=www.nahtive.com","; domain=nahtive.com","; domain=.nahtive.com"]) {
      d.cookie=name+"=; Max-Age=0; path=/"+domain+"; SameSite=Lax; Secure";
    }
  }
  function applyPreference(choice, persist=true) {
    preference=choice;
    if (persist) {try {localStorage.setItem(PREF,choice);} catch {}}
    if (choice==="granted") {
      if (initialized && preparePage()) {
        w[DISABLE]=false;
        w.gtag("consent","update",{...DENIED,analytics_storage:"granted"});
      }
      startWhenSafe();
    } else {
      w[DISABLE]=true;
      pendingLogin=null;campaign=null;cancelLogin();
      try {for(let i=localStorage.length-1;i>=0;i--){const key=localStorage.key(i);if(key?.startsWith(SIGNUP_SEEN))localStorage.removeItem(key);}}catch {}
      try { sessionStorage.removeItem(PUR_RETURN); } catch {}
      if (cleanupTimer) {clearInterval(cleanupTimer);cleanupTimer=null;}
      if (initialized) w.gtag("consent","update",DENIED);
      removeAnalyticsCookies();
    }
    if (panel) {panel.remove();panel=null;}
  }
  function startWhenSafe() {
    if (preference!=="granted") return;
    if (installTag()) {if(cleanupTimer){clearInterval(cleanupTimer);cleanupTimer=null;}return;}
    // Auth callbacks may clear their URL after the page loads. Retry briefly without sending anything.
    if (!cleanupTimer) {let tries=0;cleanupTimer=setInterval(()=>{
      if (preference!=="granted" || installTag() || ++tries>=30) {clearInterval(cleanupTimer);cleanupTimer=null;}
    },500);}
  }
  const style = d.createElement("style");
  style.textContent = "#nahtive-analytics-panel{box-sizing:border-box;position:fixed;z-index:2147483000;left:16px;right:16px;bottom:max(16px,env(safe-area-inset-bottom));max-width:390px;margin-right:auto;background:#FAF8F5;color:#0B1D36;border:1px solid #D8D3C8;border-radius:12px;padding:16px;box-shadow:0 6px 24px #0B1D361a;font:15px/1.5 system-ui,sans-serif;text-align:left;animation:nahtiveConsentIn .22s ease-out}#nahtive-analytics-panel .analytics-intro{display:flex;align-items:flex-start;gap:12px}#nahtive-analytics-panel .analytics-icon{width:24px;height:24px;flex:none;color:#0B1D36}#nahtive-analytics-panel h2{font:750 16px/1.3 system-ui,sans-serif;margin:0 0 5px;color:#0B1D36}#nahtive-analytics-panel p{margin:0 0 14px;color:#334155;font-size:13px}#nahtive-analytics-panel a{color:#0B1D36;text-decoration:underline}#nahtive-analytics-panel .analytics-actions{display:grid;grid-template-columns:1fr 1fr;gap:8px}#nahtive-analytics-panel button{font:650 14px/1.3 system-ui,sans-serif;min-width:0;min-height:44px;padding:8px;border:1px solid #0B1D36!important;border-radius:7px;background:#FAF8F5!important;color:#0B1D36!important;cursor:pointer}#nahtive-analytics-panel button:hover{background:#EEEAE0!important}#nahtive-analytics-panel button:focus-visible,#nahtive-analytics-panel a:focus-visible,[data-nahtive-analytics-settings]:focus-visible{outline:3px solid #0D6972;outline-offset:3px}button[data-nahtive-analytics-settings]{font:inherit!important;background:transparent!important;color:inherit!important;border:0!important;text-decoration:underline!important;cursor:pointer;padding:0!important}@keyframes nahtiveConsentIn{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:translateY(0)}}@media(max-width:600px){#nahtive-analytics-panel{max-width:none;margin:0}}@media(prefers-reduced-motion:reduce){#nahtive-analytics-panel{animation:none}}";
  d.head.appendChild(style);
  function showPreferences(focus=false) {
    if (panel) {if(focus)panel.querySelector("button")?.focus();return;}
    panel=d.createElement("section");
    panel.id="nahtive-analytics-panel";
    panel.setAttribute("role","region");
    panel.setAttribute("aria-label","Analytics preferences");
    panel.innerHTML="<div class=\"analytics-intro\"><svg class=\"analytics-icon\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.7\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z\"/><path d=\"m9 12 2 2 4-4\"/></svg><div><h2>Help us improve Ñahtive.</h2><p>We use optional Google Analytics to improve your experience. <a href=\"/privacy\">Learn more</a></p></div></div><div class=\"analytics-actions\"><button type=\"button\" data-choice=\"granted\">Allow analytics</button><button type=\"button\" data-choice=\"denied\">Decline</button></div>";
    panel.querySelectorAll("button").forEach(button=>button.addEventListener("click",()=>applyPreference(button.dataset.choice)));
    d.body.appendChild(panel);
    if(focus)panel.querySelector("button")?.focus();
  }
  function addSettingsLink() {
    if(!d.querySelector("[data-nahtive-analytics-settings]")) {
      const footer=d.querySelector('footer[aria-label="Website information"]') || d.querySelector("footer");
      if(footer) {
        const button=d.createElement("button");
        button.type="button";
        button.setAttribute("data-nahtive-analytics-settings","");
        button.textContent="Analytics preferences";
        footer.appendChild(button);
      }
    }
    d.querySelectorAll("[data-nahtive-analytics-settings]").forEach(button=>button.addEventListener("click",()=>showPreferences(true)));
  }
  w.nahtiveAnalytics=Object.freeze({track,trackPurchase,analyticsAllowed,showPreferences,markLoginStart,cancelLogin,settleLogin});
  w.addEventListener("hashchange",startWhenSafe);
  w.addEventListener("popstate",startWhenSafe);
  w.addEventListener("storage",event=>{if(event.key===PREF&&["granted","denied"].includes(event.newValue))applyPreference(event.newValue,false);});
  function ready(){addSettingsLink();if(preference==="granted")startWhenSafe();else if(preference===null)showPreferences();}
  if(d.readyState==="loading")d.addEventListener("DOMContentLoaded",ready,{once:true});else ready();
})();