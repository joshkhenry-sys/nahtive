const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {runtime,prepareConfig,transform}=require('./install-mobile-firebase-analytics.cjs');
const delay=()=>new Promise(r=>setImmediate(r));
function harness(pref,platform='android'){
 const calls=[],map=new Map(pref?[['nahtive-native-analytics-consent-v1',pref]]:[]),buttons={granted:{dataset:{choice:'granted'},focus(){},addEventListener(_,fn){this.click=fn}},denied:{dataset:{choice:'denied'},focus(){},addEventListener(_,fn){this.click=fn}}};
 const p={setEnabled:async x=>calls.push(['enabled',x.enabled]),setConsent:async x=>calls.push(['consent',x]),logEvent:async x=>calls.push(['event',x])};
 const window={Capacitor:{getPlatform:()=>platform,Plugins:{FirebaseAnalytics:p}}};
 const document={head:{appendChild(){}},body:{appendChild(){}},readyState:'complete',querySelectorAll(){return []},createElement(){return {setAttribute(){},remove(){},querySelectorAll(){return Object.values(buttons)},querySelector(){return buttons.granted}}}};
 const localStorage={getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k),get length(){return map.size},key:i=>Array.from(map.keys())[i]};
 vm.runInNewContext(runtime,{window,document,localStorage,console,Date,Promise});
 return {calls,buttons,a:window.nahtiveAnalytics,map};
}
(async()=>{
 const h=harness(null);assert.equal(h.a.track('lesson_start'),false);await delay();
 assert.equal(h.calls[0][1],false);assert.equal(h.calls[1][1].analyticsStorage,'DENIED');
 h.buttons.granted.click();assert.equal(h.a.track('lesson_start'),true);await delay();
 assert.equal(h.calls.filter(c=>c[0]==='event').length,1);
 assert.equal(h.calls.filter(c=>c[0]==='consent').at(-1)[1].adStorage,'DENIED');
 assert.equal(h.a.track('anything',{email:'secret'}),false);
 h.a.showPreferences();h.buttons.denied.click();assert.equal(h.a.track('lesson_complete'),false);await delay();
 assert.equal(h.calls.filter(c=>c[0]==='enabled').at(-1)[1],false);
 const i=harness('granted','ios');await delay();i.a.trackLogin({id:'12345678-1234-4234-8234-123456789abc',created_at:new Date().toISOString(),last_sign_in_at:new Date().toISOString(),email:'secret@example.org'});await delay();
 assert.deepEqual(i.calls.filter(c=>c[0]==='event').map(c=>c[1].name),['login','sign_up']);
 assert.doesNotMatch(JSON.stringify(i.calls),/secret@example|12345678-1234/);
 assert.equal(harness(null,'web').a,undefined);
 assert.equal(i.a.trackPurchase({value:19.99}),false);
 const config=JSON.parse(prepareConfig('{"appId":"com.nahtive.app","plugins":{"SocialLogin":{"test":true}}}'));assert.equal(config.plugins.SocialLogin.test,true);assert.equal(config.experimental.ios.spm.swiftToolsVersion,'6.1');
 console.log('PASS: native opt-in, denial, event allowlist, signup privacy, no web or purchase reporting, existing config retained');
})().catch(e=>{console.error(e);process.exitCode=1});
