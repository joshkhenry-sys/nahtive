const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const {config,createClient}=require('../src/audio/converse-pilot-client.js');
const {patch}=require('../mobile/install-native-converse-6-1.cjs');
const settings={enabled:true,budgetScope:'subscriber',endpoint:'wss://test.example.org/functions/v1/converse-live-subscriber',issuer:'https://test.example.org/auth/v1'};
const pilot={...settings,budgetScope:'pilot',endpoint:'wss://test.example.org/functions/v1/converse-live-pilot'};
test('client endpoint and budget scope must match exactly; founder configuration unchanged',()=>{
 assert.equal(config(settings).budgetScope,'subscriber');assert.equal(config(pilot).budgetScope,'pilot');
 for(const v of [{...settings,budgetScope:undefined},{...settings,budgetScope:'pilot'},{...settings,endpoint:pilot.endpoint},{...settings,endpoint:'wss://evil.example.org/functions/v1/converse-live-subscriber'},{...settings,endpoint:settings.endpoint+'?scope=subscriber'},{...settings,budgetScope:'other'}])assert.equal(config(v),null);
});
async function resultFor(cfg,usage,{confirmed=true,seconds=90}={}){
 const socket={readyState:0,bufferedAmount:0,sent:[],send(x){this.sent.push(typeof x==='string'?JSON.parse(x):x);},close(){this.readyState=3;}};
 const jwt='header.'+Buffer.from(JSON.stringify({iss:settings.issuer,exp:Date.now()/1000+3600})).toString('base64url')+'.signature';
 const c=createClient({settings:cfg,level:'A2',getToken:async()=>jwt,makeSocket:()=>socket,makeAudio:()=>({prepare:async()=>{},start(){},close(){},play(){}})});
 assert(await c.start());socket.readyState=1;socket.onopen();assert.deepEqual(Object.keys(socket.sent[0]).sort(),['level','token','type']);
 socket.onmessage({data:JSON.stringify({type:'ready',sessionSeconds:seconds})});const state=c.state;
 socket.onmessage({data:JSON.stringify({type:'ended',confirmed,usage})});return{state,result:await c.ended};
}
test('subscriber client accepts only confirmed own allowance, never global balance or pilot usage',async()=>{
 const good={scope:'subscriber',chargedSeconds:58,userRemainingSeconds:3542,overrun:false};
 assert.deepEqual((await resultFor(settings,good)).result.usage,good);
 for(const invalid of [{...good,userRemainingSeconds:3601},{...good,sharedRemainingSeconds:10000},{...good,pilotRemainingSeconds:495},{...good,scope:undefined},{...good,overrun:true}]){
  assert.equal((await resultFor(settings,invalid)).result.usage,undefined);
 }
 assert.equal((await resultFor(settings,good,{confirmed:false})).result.usage,undefined);
 assert.equal((await resultFor(pilot,good)).result.usage,undefined);
 assert.equal((await resultFor(settings,{chargedSeconds:58,pilotRemainingSeconds:13,overrun:false})).result.usage,undefined);
 assert.equal((await resultFor(settings,good,{seconds:180})).state,'stopping');
});
function uiFixture(status='active'){
 const source=path.resolve(__dirname,'..'),html=patch(fs.readFileSync(path.join(source,'index.html'),'utf8'));
 const begin='    // NAHTIVE_NATIVE_CONVERSE_6_1_2_INLINE_BEGIN',end='    // NAHTIVE_NATIVE_CONVERSE_6_1_2_INLINE_END',code=html.slice(html.indexOf(begin)+begin.length,html.indexOf(end));
 const notes={textContent:''},statuses=[],warnings=[],sessions=[],span={textContent:''},primary={querySelector:()=>span,setAttribute(n,v){this[n]=v;},getAttribute(n){return this[n];}};
 const context={console:{warn:x=>warnings.push(x)},location:{origin:'https://localhost'},navigator:{mediaDevices:{getUserMedia(){}}},AudioContext:function(){},AudioWorkletNode:function(){},notes,statuses,document:{querySelector:()=>notes,getElementById:id=>id==='practice-live-start'?primary:null},
 NahtiveConversePilotConfig:{...settings,clientOrigin:'https://localhost',nativePlatform:'android',founderOnly:false},
 NahtiveConversePilot:{config,createClient:options=>{const s={options,start(){},abandon(){}};sessions.push(s);return s;}},subStatus:status};
 context.window=context;vm.createContext(context);vm.runInContext('(function(){let state={user:{id:"owner"},plan:"pro",activeWorkspaceView:"conversation"},billingOwner="owner",billingEntitlement={subscription_status:subStatus},liveVoiceSession=null,sbClient={},lessonConversationBusy=false,converseReviewBusy=false;function converseStatus(s){statuses.push(s)} function converseButton(){};'+code+'\n globalThis.ui=NahtiveConversePilotUI;globalThis.ui.refresh();})()',context);
 return{context,notes,statuses,sessions,warnings};
}
test('subscriber UI requires paid entitlement and never falls back to a different engine',()=>{
 for(const status of ['none','trialing','canceled']){
  const f=uiFixture(status);assert.equal(f.context.ui.startDefault(),true);assert.equal(f.sessions.length,0);assert.match(f.statuses.at(-1),/active Premium/);
 }
});
test('subscriber UI shows only own confirmed allowance and handles uninvited users without fallback',async()=>{
 const f=uiFixture();await new Promise(r=>setImmediate(r));assert.match(f.notes.textContent,/monthly allowance/);assert.equal(f.context.ui.startDefault(),true);assert.equal(f.sessions.length,1);
 f.sessions[0].options.onEnded({confirmed:true,reason:'session_limit',usage:{scope:'subscriber',chargedSeconds:58,userRemainingSeconds:3542,overrun:false}});
 assert.match(f.notes.textContent,/Your last confirmed monthly allowance · 59:02/);assert.doesNotMatch(f.notes.textContent,/Private test|shared/i);
 f.context.ui.startDefault();f.sessions[1].options.onEnded({confirmed:false,reason:'subscriber_not_enabled'});assert.match(f.statuses.at(-1),/not been enabled/);assert.deepEqual(f.warnings,[]);
});
test('confirmed founder unlimited settlement remains scoped to subscriber and never leaks shared balance',async()=>{
 const good={scope:'subscriber',chargedSeconds:70,overrun:false,founderUnlimited:true,userRemainingSeconds:null};
 assert.deepEqual((await resultFor(settings,good)).result.usage,good);
 assert.equal((await resultFor(pilot,good)).result.usage,undefined);
 for(const invalid of [{...good,userRemainingSeconds:3600},{...good,sharedRemainingSeconds:12000},{...good,founderUnlimited:false}])assert.equal((await resultFor(settings,invalid)).result.usage,undefined);
});
