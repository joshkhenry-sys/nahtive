'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const c=vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../src/audio/audio-lifecycle.js'),'utf8'),c);
const a=c.NahtiveAudioLifecycle;
function deferred(){let resolve,reject;const promise=new Promise((r,j)=>{resolve=r;reject=j});return {promise,resolve,reject};}
async function flush(){for(let i=0;i<12;i++)await Promise.resolve();}
const track=()=>({enabled:true,stopped:0,stop(){this.stopped++;}});
const stream=(...tracks)=>({getTracks:()=>tracks,getAudioTracks:()=>tracks});
const timers={setTimeout,clearTimeout};
test('lifecycle module exposes a frozen browser-independent adapter',()=>assert.ok(Object.isFrozen(a)));
test('web microphone is stopped if permission arrives after release',async()=>{
 const permission=deferred(),t=track(),s={};let closed=0;
 class Context{state='running';close(){closed++;}}
 a.prepareWeb(s,false,{AudioContextCtor:Context,mediaDevices:{getUserMedia:()=>permission.promise},isActive:()=>true});
 const pending=s.webInput;a.closeWeb(s);permission.resolve(stream(t));
 await assert.rejects(pending,/cancelled/);
 assert.equal(t.stopped,1);assert.equal(s.webStream,null);assert.equal(s.webInputError,null);assert.equal(closed,1);
});
test('web microphone starts muted and reuse avoids a second permission request',async()=>{
 const t=track(),s={};let count=0;
 const deps={AudioContextCtor:class{state='running';},mediaDevices:{getUserMedia:async()=>{count++;return stream(t);}},isActive:()=>true};
 a.prepareWeb(s,false,deps);await s.webInput;a.prepareWeb(s,false,deps);
 assert.equal(count,1);assert.equal(t.enabled,false);a.closeWeb(s);assert.equal(t.stopped,1);
});
test('track cleanup continues if another track throws',()=>{
 const t=track();a.stopStream(stream({stop(){throw Error('fixture');}},t));assert.equal(t.stopped,1);
});
function graphFixture(fail=false){
 const counts=[0,0,0];const nodes=counts.map((_,i)=>({gain:{value:1},connect(){if(fail&&i===2)throw Error('connection failure');},disconnect(){counts[i]++;if(i===1)throw Error('already disconnected');}}));
 const ctx={createMediaStreamSource:()=>nodes[0],createScriptProcessor:()=>nodes[1],createGain:()=>nodes[2],destination:{}};
 return {ctx,nodes,counts};
}
test('capture graph disconnects all nodes exactly once and detaches processor',()=>{
 const {ctx,nodes,counts}=graphFixture(),fn=()=>{};
 const g=a.createCaptureGraph(ctx,{},fn);assert.equal(nodes[1].onaudioprocess,fn);assert.equal(nodes[2].gain.value,0);
 g.dispose();g.dispose();assert.deepEqual(counts,[1,1,1]);assert.equal(nodes[1].onaudioprocess,null);
});
test('failed graph construction releases every allocated node',()=>{
 const {ctx,nodes,counts}=graphFixture(true);
 assert.throws(()=>a.createCaptureGraph(ctx,{},()=>{}),/connection failure/);assert.deepEqual(counts,[1,1,1]);assert.equal(nodes[1].onaudioprocess,null);
});
test('native start/stop serializes late permission and stops exactly once before another start',async()=>{
 const permission=deferred(),calls=[],queue=a.createSerialQueue(),plugin={async start(options){calls.push('start:'+options.id);if(options.id===1)await permission.promise;return {recording:true};},async stop(){calls.push('stop');return {wav:'fixture'};}};
 const first=a.createNativeCapture(plugin,queue),second=a.createNativeCapture(plugin,queue);
 const start=first.start({id:1},()=>true);await flush();
 const stop=first.stop(),again=first.stop(),next=second.start({id:2},()=>true);
 assert.deepEqual(calls,['start:1']);permission.resolve();await Promise.all([start,stop,again,next]);await second.stop();
 assert.deepEqual(calls,['start:1','stop','start:2','stop']);
});
test('a rejected native start does not poison the queue or stop another recorder',async()=>{
 const q=a.createSerialQueue(),calls=[],plugin={async start(){calls.push('start');if(calls.length===1)throw Error('denied');},async stop(){calls.push('stop');}};
 const first=a.createNativeCapture(plugin,q),second=a.createNativeCapture(plugin,q);
 await assert.rejects(first.start({},()=>true),/denied/);await first.stop();await second.start({},()=>true);await second.stop();
 assert.deepEqual(calls,['start','start','stop']);
});
test('native playback falling back after cancellation does not play audio',async()=>{
 const play=deferred(),s={nativePlayback:true,nativePlugin:{playConverse:()=>play.promise,stopConversePlayback:()=>Promise.resolve()}};
 let active=true,created=0,done=0;
 a.playReply(s,'fixture',{valid:()=>active,done:()=>done++,decode:()=>new Uint8Array(3),AudioCtor:class{constructor(){created++;}},BlobCtor:Blob,urlApi:URL});
 active=false;a.stopPlayback(s,true,{urlApi:URL,clearTimeout});play.reject(Error('fixture'));await flush();
 assert.equal(created,0);assert.equal(done,0);assert.equal(s.nativePlaying,false);
});
test('late audio decode cannot revive a stopped conversation',async()=>{
 const d=deferred();let active=true,created=0;const s={webCtx:{state:'running',decodeAudioData:()=>d.promise,createBufferSource(){created++;}}};
 a.playReply(s,'fixture',{valid:()=>active,done:()=>assert.fail('stale callback'),decode:()=>new Uint8Array(3),AudioCtor:class{},BlobCtor:Blob,urlApi:URL});
 active=false;d.resolve({});await flush();assert.equal(created,0);
});
test('player disposal releases owned URLs once despite repeated cleanup',()=>{
 const urls=[],player={_nahtiveObjectUrl:'blob:audio',_nahtiveSilentUrl:'blob:silent',pause(){},removeAttribute(){},load(){}};
 a.disposeElement(player,{revokeObjectURL:u=>urls.push(u)},{clearSource:true});
 a.disposeElement(player,{revokeObjectURL:u=>urls.push(u)},{clearSource:true});
 assert.deepEqual(urls,['blob:audio','blob:silent']);assert.equal(player.onended,null);
});
test('realtime teardown clears timers, detaches callbacks and stops microphone despite peer failure',()=>{
 const t=track(),cleared=[],remote={paused:false,srcObject:{},pause(){this.paused=true;},remove(){this.removed=true;}};
 const messages=[],pc={ontrack:()=>{},onconnectionstatechange:()=>{},close(){throw Error('fixture');}};
 let resolved;const s={stream:stream(t),pc,remoteAudio:remote,usageTimer:1,closeTimeout:2,transcriptTimers:{You:3},dataChannel:{readyState:'open',send:x=>messages.push(JSON.parse(x)),onopen:()=>{},onmessage:()=>{}},closeResolver:x=>resolved=x};
 a.disposeRealtime(s,{clearTimeout:id=>cleared.push(id),notify:true});
 assert.deepEqual(cleared,[1,2,3]);assert.deepEqual(messages,[{type:'session.close'}]);assert.equal(resolved,false);
 assert.equal(t.stopped,1);assert.equal(pc.ontrack,null);assert.equal(s.dataChannel.onmessage,null);assert.equal(remote.paused,true);assert.equal(remote.srcObject,null);assert.equal(remote.removed,true);
});
test('start gate rejects superseded permission without invalidating established graceful closure',()=>{
 const gate=a.createStartGate(),first=gate.begin();assert.equal(gate.cancel(),true);assert.equal(gate.isCurrent(first),false);
 const next=gate.begin();gate.finish(next);assert.equal(gate.cancel(),false);assert.equal(gate.isCurrent(next),true);
 const newer=gate.begin();assert.equal(gate.isCurrent(next),false);gate.finish(next);assert.equal(gate.cancel(),true);assert.equal(gate.isCurrent(newer),false);
});
test('ICE listener and timeout are removed on completion and timeout',async()=>{
 let listener;const pc={iceGatheringState:'gathering',addEventListener(_event,fn){listener=fn;},removeEventListener(_event,fn){assert.equal(fn,listener);listener=null;}};
 const pending=a.waitForIce(pc,100,timers);pc.iceGatheringState='complete';listener();assert.equal(await pending,true);assert.equal(listener,null);
 pc.iceGatheringState='gathering';await assert.rejects(a.waitForIce(pc,1,timers),/timed out/);assert.equal(listener,null);
});

test('disposing realtime cancels an outstanding ICE wait immediately',async()=>{
 let listener,cleared=false;const controller=new AbortController();
 const pc={iceGatheringState:'gathering',addEventListener(_name,fn){listener=fn;},removeEventListener(){listener=null;},close(){}};
 const wait=a.waitForIce(pc,12000,{setTimeout,clearTimeout:id=>{cleared=true;clearTimeout(id);},signal:controller.signal});
 const s={pc,iceController:controller};
 a.disposeRealtime(s,{clearTimeout});a.disposeRealtime(s,{clearTimeout});
 await assert.rejects(wait,/cancelled/);assert.equal(listener,null);assert.equal(cleared,true);
});
