const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const {config}=require('../src/audio/converse-pilot-client.js');
const {patch}=require('../mobile/install-native-converse-6-1.cjs');
const source=path.resolve(__dirname,'..'),ui=fs.readFileSync(path.join(source,'src/audio/converse-pilot-ui.js'),'utf8');
const founderEndpoint='wss://example.org/functions/v1/converse-live-pilot',subscriberEndpoint='wss://example.org/functions/v1/converse-live-subscriber';
function fixture(plan='pro',status='active',founder=false,owner='member'){
 const messages=[],sessions=[],notes={textContent:''},primary={querySelector:()=>({}),getAttribute:()=>null,setAttribute(){}};
 const c={location:{origin:'https://www.nahtive.com'},navigator:{mediaDevices:{getUserMedia(){}}},AudioContext:function(){},AudioWorkletNode:function(){},console,document:{querySelector:()=>notes,getElementById:i=>i==='practice-live-start'?primary:null},messages,notes,sessions,
  NahtiveConversePilotConfig:{enabled:true,clientOrigin:'https://www.nahtive.com',founderOnly:true,endpoint:founderEndpoint,issuer:'https://example.org/auth/v1',subscriberEndpoint,subscriberFounder:true},
  NahtiveConversePilot:{config,createClient:opt=>{sessions.push(opt);return{start(){}}}},plan,status,founder,owner};
 c.window=c;vm.createContext(c);
 vm.runInContext('(function(){let state={user:{id:"member"},plan,activeWorkspaceView:"conversation"},billingOwner=owner,billingEntitlement={subscription_status:status,founder},liveVoiceSession=null,sbClient={},lessonConversationBusy=false,converseReviewBusy=false,phase5SpeakingBusy=false;function converseStatus(s){messages.push(s)}function converseButton(){};'+ui+';globalThis.ui=NahtiveConversePilotUI;globalThis.ui.refresh();})()',c);
 return{c,messages,sessions,notes};
}
test('paid subscribers and opted-in founder use new endpoint; free accounts do not gain paid access',()=>{
 for(const [status,founder] of [['active',false],['none',true]]){const f=fixture('pro',status,founder);assert.equal(f.c.ui.startDefault(),true);assert.equal(f.sessions[0].settings.endpoint,subscriberEndpoint);assert.equal(f.sessions[0].settings.budgetScope,'subscriber');}
 const free=fixture('free','none',false);assert.equal(free.c.ui.startDefault(),false);assert.equal(free.sessions.length,0);
 const unknown=fixture('pro','active',false,'different');assert.equal(unknown.c.ui.startDefault(),true);assert.equal(unknown.sessions.length,0);assert.match(unknown.messages.at(-1),/Checking your Premium/);
});
test('founder confirmed balance clearly reflects no individual cap; no shared figures exposed',()=>{
 const f=fixture('pro','none',true);f.c.ui.startDefault();
 f.sessions[0].onEnded({confirmed:true,reason:'session_limit',usage:{scope:'subscriber',chargedSeconds:90,overrun:false,founderUnlimited:true,userRemainingSeconds:null}});
 assert.match(f.notes.textContent,/no individual monthly limit/);assert.doesNotMatch(f.messages.at(-1),/Not enough monthly/);
});
