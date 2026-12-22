const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const {patch}=require('../mobile/install-native-converse-6-1.cjs');
for(const scenario of [{label:'missing legacy assessment flag',decl:'',expected:1},{label:'declared idle assessment flag',decl:',phase5SpeakingBusy=false',expected:1},{label:'active assessment flag',decl:',phase5SpeakingBusy=true',expected:0}])test('scoped native start: '+scenario.label,async()=>{
 const after=patch(fs.readFileSync(path.resolve(__dirname,'../index.html'),'utf8'));
 const begin='    // NAHTIVE_NATIVE_CONVERSE_6_1_2_INLINE_BEGIN',end='    // NAHTIVE_NATIVE_CONVERSE_6_1_2_INLINE_END';
 const code=after.slice(after.indexOf(begin)+begin.length,after.indexOf(end));
 const warnings=[],statuses=[],span={textContent:'Start talking'},primary={querySelector:()=>span,setAttribute(n,v){this[n]=v;},getAttribute(n){return this[n];}},note={textContent:''};
 let started=0,clientOptions;
 const context={console:{warn:s=>warnings.push(s)},location:{origin:'https://localhost'},navigator:{mediaDevices:{getUserMedia(){}}},document:{querySelector:()=>note,getElementById:id=>id==='practice-live-start'?primary:null},NahtiveConversePilotConfig:{enabled:true,clientOrigin:'https://localhost',nativePlatform:'android',founderOnly:true},
  NahtiveConversePilot:{config:()=>({issuer:'https://example.invalid/auth/v1'}),createClient:x=>{clientOptions=x;return {start:async()=>{started++;},abandon(){}};}},statuses,AudioContext:function(){},AudioWorkletNode:function(){}};
 context.window=context;
 vm.createContext(context);
 const scope='(function(){\nlet state={user:{id:"test"},plan:"pro",selectedLevel:"A2",activeWorkspaceView:"conversation"},billingOwner="test",billingEntitlement={founder:true},liveVoiceSession=null,sbClient={auth:{getSession:async()=>({data:{session:{user:{id:"test"},access_token:"fake.token"}}})}},lessonConversationBusy=false,converseReviewBusy=false'+scenario.decl+';\nfunction converseStatus(s){statuses.push(s)} function converseButton(){};\n'+code+'\n globalThis.NahtiveConversePilotUI.refresh();globalThis.result=globalThis.NahtiveConversePilotUI.startDefault();})()';
 vm.runInContext(scope,context);await new Promise(r=>setImmediate(r));
 assert.equal(context.state,undefined);assert.equal(context.result,true);assert.equal(started,scenario.expected);if(scenario.expected){assert.equal(clientOptions.level,'A2');assert.equal(await clientOptions.getToken(),'fake.token');}else assert.equal(clientOptions,undefined);assert.deepEqual(warnings,[]);
});
test('diagnostics report only the name of a known missing app binding',()=>{
 const code=fs.readFileSync(path.resolve(__dirname,'../src/audio/converse-pilot-native-isolation.js'),'utf8'),warnings=[],statuses=[];
 const c={console:{warn:m=>warnings.push(m)},liveVoiceSession:null,converseStatus:m=>statuses.push(m),NahtiveConversePilotUI:{startDefault(){throw new ReferenceError('billingOwner is not defined');}}};
 vm.runInNewContext(code,c);assert(c.NahtiveConversePilotUI.startDefault());assert.match(warnings[0],/missing=billingOwner/);assert.match(statuses[0],/billingOwner/);
});
