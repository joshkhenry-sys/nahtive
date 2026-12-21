'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const html=readFileSync(join(__dirname,'..','index.html'),'utf8');
// Exercise the actual application functions, not a copied implementation.
const start=html.indexOf('    var converseReviewBusy=false;');
const end=html.indexOf('    async function endLiveConversation()',start);
assert.ok(start>=0&&end>start,'conversation boundaries changed: update regression harness');
const source=html.slice(start,end);

function harness({platform='ios',meter=true,turnReply=null,denyMic=false,micGate=null}={}){
 let now=0,seq=0,meterReadings=[],nativeRecording=false,webTracks=[],fetchOverride=null;
 const timers=new Map(),calls=[],turns=[],els={},events={},docEvents={},sent=[];
 const setTimeout=(fn,delay=0)=>{const id=++seq;timers.set(id,{fn,at:now+delay});return id};
 const clearTimeout=id=>timers.delete(id);
 const flush=async()=>{for(let i=0;i<25;i++)await Promise.resolve()};
 const step=async()=>{if(!timers.size)return false;const [id,t]=[...timers].sort((a,b)=>a[1].at-b[1].at)[0];timers.delete(id);now=t.at;t.fn();await flush();return true};
 const el=()=>({hidden:false,disabled:false,textContent:'',style:{},classList:{add(){}},append(...nodes){for(const node of nodes)if(node.id)els[node.id]=node},remove(){if(this.id)delete els[this.id]},replaceChildren(){},setAttribute(){},querySelector(){return null}});
 const document={getElementById:id=>els[id]??(els[id]=Object.assign(el(),{id})),querySelector:()=>null,createElement:()=>el(),body:{appendChild(){}},addEventListener:(name,fn)=>docEvents[name]=fn,hidden:false};
 const pcm=new Float32Array(16000);for(let i=0;i<pcm.length;i++)pcm[i]=Math.sin(i*.15)*.2;
 const audioFiles=[];
 const native={
  async start(opts){calls.push({kind:'native-start'});nativeRecording=true;return{metering:opts.converseMeter&&meter,conversePlayback:true}},
  async meter(){return meterReadings.shift()??{recording:nativeRecording,db:-65}},
  async stop(){calls.push({kind:'native-stop'});nativeRecording=false;return{wav:audioFiles.at(-1)}},
  async playConverse(){calls.push({kind:'native-play'});return{finished:true}},
  async stopConversePlayback(){calls.push({kind:'native-stop-play'})}
 };
 class Audio{play(){return Promise.resolve()}pause(){}removeAttribute(){}load(){}}
 class Peer{
  constructor(){this.iceGatheringState='complete';this.localDescription={sdp:'fixture-offer'};this.channel={readyState:'open',send:x=>sent.push(JSON.parse(x))};calls.push({kind:'peer'})}
  addTrack(){} createDataChannel(){return this.channel}async createOffer(){return this.localDescription}async setLocalDescription(){}async setRemoteDescription(){}close(){calls.push({kind:'peer-close'})}
 }
 const getUserMedia=async()=>{calls.push({kind:'web-mic'});if(denyMic)throw Error('Fixture microphone denied');if(micGate)await micGate;const track={readyState:'live',enabled:true,stop(){this.readyState='ended';calls.push({kind:'web-stop'})}};webTracks.push(track);return{getTracks:()=>[track],getAudioTracks:()=>[track]}};
 const c=vm.createContext({
  window:{addEventListener:(name,fn)=>events[name]=fn,Capacitor:{getPlatform:()=>platform,Plugins:{NahtivePronunciation:native}},RTCPeerConnection:Peer},
  navigator:{mediaDevices:{getUserMedia}},RTCPeerConnection:Peer,document,Audio,Blob,URL:{createObjectURL:()=>'blob:fixture',revokeObjectURL(){}},atob,btoa,AbortController,console:{error(){},warn(){},log(){}},performance:{now:()=>now},
  setTimeout,clearTimeout,state:{user:{id:'fixture-user'},selectedLevel:'A1',step:5,activeLesson:{id:'fixture-lesson',level:'A1',title:'Order coffee',curriculum:{objective:'Order a drink'},opiScenario:{situationEn:'At a café',targetEs:'Un café, por favor.'}},liveConversation:[]},
  liveVoiceSession:null,lessonConversationBusy:false,phase5SpeakingBusy:false,sbClient:{auth:{getSession:async()=>({data:{session:{access_token:'fixture-only'}}})},supabaseKey:'fixture-only',functions:{invoke:async(name,body)=>{calls.push({kind:'invoke',name,body:body.body});assert.equal(name,'create-live-token');return{data:{sdp:'fixture-answer',sessionMaxSeconds:300}}}}}, // server budget deliberately too large, client must cap it
  createSilentAudioUrl:()=>'blob:silent',addConversationTurn:(speaker,text,source)=>{turns.push({speaker,text,source});c.state.liveConversation.push({speaker,text,source})},saveActiveSession(){},renderLessonStep(){},setLessonSpeakingPhase(){},recordSpeakingAllowance(){},currentSpeakingLimit(){return null},openAccountModal(){calls.push({kind:'signin'})},
  fetch:async(url,opt)=>{assert.equal(opt.headers.Authorization,'Bearer fixture-only');const body=JSON.parse(opt.body);const endpoint=new URL(url).pathname.split('/').pop();assert.ok(['converse-turn','lesson-voice-turn'].includes(endpoint));calls.push({kind:'request',endpoint,body});if(fetchOverride)return fetchOverride(body);const d=body.action==='start'?{sessionId:'fixture-session',turnLimit:8,sessionMaxSeconds:240,reply:'Hola',audio:'AQID'}:(turnReply??{transcript:'Un café, por favor.',reply:'Aquí tiene.',audio:'AQID',remaining:7,done:endpoint==='lesson-voice-turn'});return{ok:true,status:200,json:async()=>d}},
  endLiveConversation:async()=>{calls.push({kind:'end'});if(c.liveVoiceSession?.lessonRealtime){c.liveVoiceSession.stream.getTracks().forEach(t=>t.stop());c.liveVoiceSession.pc.close();c.liveVoiceSession=null}else c.converseLeave()}
 });
 vm.runInContext(readFileSync(join(__dirname,'..','src/audio/conversation-audio.js'),'utf8'),c,{filename:'conversation-audio.js'});
 for(const file of ['src/audio/audio-lifecycle.js','src/account/learner-storage.js'])vm.runInContext(readFileSync(join(__dirname,'..',file),'utf8'),c,{filename:file});
 c.learnerScope=c.NahtiveLearnerStorage.createOwnerScope(()=>c.state.user?.id||null);
 vm.runInContext(source,c,{filename:'index.html conversation'});
 audioFiles.push(c.converseEncode(c.converseWav(pcm,16000)));
 const finishGreeting=async()=>{const s=c.liveVoiceSession;assert.equal(s.phase,'playing');assert.equal(typeof s.player.onended,'function');s.player.onended();await flush()};
 const speech=()=>{meterReadings=[...Array.from({length:4},()=>({recording:true,db:-65})),...Array.from({length:8},()=>({recording:true,db:-24})),...Array.from({length:30},()=>({recording:true,db:-65}))]};
 const until=async (pred,max=500)=>{for(let i=0;i<max&&!pred();i++){if(!await step())break}assert.ok(pred(),'expected state never reached')};
 return{c,calls,turns,events,els,sent,webTracks,flush,step,until,speech,finishGreeting,now:()=>now,timers,setAudio:(val)=>audioFiles.push(val),setFetch:fn=>fetchOverride=fn,requests:()=>calls.filter(x=>x.kind==='request'),turnRequests:()=>calls.filter(x=>x.kind==='request'&&x.body.action==='turn')};
}

test('speech detection waits for a full pause, ignores stationary noise, and validates WAVs',()=>{
 const {c}=harness();let v=c.converseVad();for(let i=0;i<80;i++)assert.equal(c.converseVadSample(v,-47,i*.1),false);assert.equal(v.onset,null);
 v=c.converseVad();let sentAt;for(let i=0;i<60;i++){const t=i*.1,db=(t>=.4&&t<1.4)||(t>=2&&t<2.8)?-25:-65;if(c.converseVadSample(v,db,t)){sentAt=t;break}}
 assert.ok(sentAt>=5.3&&sentAt<=5.6,'short mid-sentence pause must not cut speech');
 assert.throws(()=>c.converseWav(new Float32Array(16000),16000),/No clear microphone audio/);
 const samples=Float32Array.from({length:48000},(_,i)=>Math.sin(i*.12)*.2);
 const wav=c.converseWav(samples,48000);const b=Buffer.from(new Uint8Array(wav));
 assert.equal(b.toString('ascii',0,4),'RIFF');assert.equal(b.readUInt32LE(24),16000);assert.equal(b.readUInt16LE(22),1);assert.equal(b.readUInt32LE(40),32000);
 assert.throws(()=>c.converseNativeWav('AQID'),/invalid WAV/);
});

test('open Converse stays turn-based and resumes automatically after a spoken turn',async()=>{
 const h=harness();await h.c.startLiveConversation('practice');await h.flush();const s=h.c.liveVoiceSession;
 assert.equal(s.engine,'turn-v1');await h.finishGreeting();h.speech();await h.until(()=>h.turnRequests().length===1);await h.flush();
 assert.ok(h.requests().every(r=>r.endpoint==='converse-turn'));assert.equal(h.turns.find(t=>t.speaker==='You').text,'Un café, por favor.');
 await h.until(()=>s.phase==='recording');assert.equal(h.turnRequests().length,1);h.c.converseLeave();await h.flush();assert.equal(h.c.liveVoiceSession,null);
 assert.equal(h.timers.size,0);assert.equal(h.calls.filter(x=>x.kind==='invoke').length,0);
});

test('native final exercise uses lesson endpoint and does not rearm when task is done',async()=>{
 const h=harness();await h.c.startLiveConversation('lesson');await h.flush();const s=h.c.liveVoiceSession;assert.equal(s.engine,'lesson-turn-v1');await h.finishGreeting();
 h.speech();await h.until(()=>s.taskDone&&s.phase==='ready');assert.ok(h.requests().every(r=>r.endpoint==='lesson-voice-turn'));assert.equal(h.requests()[0].body.lessonId,'fixture-lesson');
 assert.equal(h.els['lesson-primary-btn'].disabled,false);assert.match(h.els['live-conversation-status'].textContent,/Finish & grade/);assert.equal(h.turnRequests().length,1);
 h.c.converseLeave();await h.flush();assert.equal(h.c.state.step5LiveTranscript,'Un café, por favor.');assert.equal(h.c.state.step5RetrySession.mode,'lesson');assert.equal(h.timers.size,0);
});

test('silent capture does not upload audio and can rearm; leaving cancels pending timers',async()=>{
 const h=harness();h.setAudio(h.c.converseEncode(h.c.converseWav(Float32Array.from({length:16000},(_,i)=>Math.sin(i*.2)*.04),16000)));
 await h.c.startTurnConverse();await h.flush();await h.finishGreeting();await h.until(()=>h.now()>31000);
 assert.equal(h.turnRequests().length,0);assert.ok(h.calls.filter(x=>x.kind==='native-start').length>=2);
 h.c.converseLeave();await h.flush();assert.equal(h.timers.size,0);assert.equal(h.c.liveVoiceSession,null);
});

test('a stale response cannot write another account’s conversation',async()=>{
 const h=harness();let release;h.setFetch(()=>new Promise(r=>release=r));const s={owner:'fixture-user',mode:'practice',engine:'turn-v1',closing:false};h.c.liveVoiceSession=s;
 const promise=h.c.converseRequest(s,{action:'turn'});await h.flush();assert.equal(h.requests().length,1);h.c.state.user={id:'other-fixture-user'};
 release({ok:true,status:200,json:async()=>({transcript:'do not append'})});
 await assert.rejects(promise,/Conversation ended/);assert.equal(h.turns.length,0);
});

test('browser final uses realtime, caps duration at 90 seconds, and releases the microphone',async()=>{
 const h=harness({platform:'web'});await h.c.startLiveConversation('lesson');await h.flush();
 assert.equal(h.c.liveVoiceSession.lessonRealtime,true);assert.equal(h.requests().length,0);
 const invocation=h.calls.find(x=>x.kind==='invoke');assert.equal(invocation.name,'create-live-token');assert.equal(invocation.body.mode,'lesson');assert.equal(invocation.body.lessonId,'fixture-lesson');
 const timer=[...h.timers.values()].find(x=>x.at===90000);assert.ok(timer);await h.until(()=>h.c.liveVoiceSession===null);
 assert.equal(h.now(),90000);assert.ok(h.webTracks.every(t=>t.readyState==='ended'));assert.ok(h.calls.some(x=>x.kind==='peer-close'));
});

test('browser permission denial does not request a realtime token',async()=>{
 const h=harness({platform:'web',denyMic:true});await h.c.startLiveConversation('lesson');await h.flush();
 assert.equal(h.calls.filter(x=>x.kind==='invoke').length,0);assert.equal(h.requests().length,0);assert.equal(h.c.liveVoiceSession,null);
 assert.match(h.els['live-conversation-status'].textContent,/microphone denied/);
});

test('a late microphone permission grant after pagehide releases the stream without requesting a paid live token',async()=>{
 let release;const micGate=new Promise(r=>release=r),h=harness({platform:'web',micGate});
 const pending=h.c.startLiveConversation('lesson');await h.flush();
 assert.ok(h.calls.some(x=>x.kind==='web-mic'));
 h.events.pagehide();release();await pending;await h.flush();
 assert.equal(h.c.liveVoiceSession,null);assert.equal(h.c.lessonConversationBusy,false);assert.equal(h.els['lesson-primary-btn'].disabled,false);
 assert.ok(h.webTracks.length===1&&h.webTracks.every(t=>t.readyState==='ended'));
 assert.equal(h.calls.filter(x=>x.kind==='peer'||x.kind==='invoke').length,0);
});
