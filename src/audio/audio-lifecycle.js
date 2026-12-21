/* Ñahtive audio lifecycle adapters. Inject browser/native resources; no AI or UI policy. */
(function(root){
  'use strict';
  function attempt(fn){try{return fn();}catch{return undefined;}}
  function settle(fn){try{Promise.resolve(fn()).catch(()=>{});}catch{}}
  function tracks(stream,kind='all'){return attempt(()=>kind==='audio'?stream?.getAudioTracks?.():stream?.getTracks?.())||[];}
  function stopStream(stream){for(const track of tracks(stream))attempt(()=>track.stop());}
  function muteWeb(s){for(const track of tracks(s.webStream,'audio'))attempt(()=>{track.enabled=false;});}
  function closeContext(ctx){if(ctx)settle(()=>ctx.close());}
  function revoke(urlApi,url){if(url)attempt(()=>urlApi.revokeObjectURL(url));}
  function releaseWebMic(s){
    s.webEpoch=(s.webEpoch||0)+1;
    const stream=s.webStream;s.webStream=null;s.webInput=null;s.webInputError=null;
    stopStream(stream);
  }
  function closeWeb(s){releaseWebMic(s);const ctx=s.webCtx;s.webCtx=null;closeContext(ctx);}
  function nativeMic(cap){const plugin=cap?.getPlatform?.()==='ios'&&cap?.Plugins?.NahtivePronunciation;return plugin?.start&&plugin?.stop?plugin:null;}
  function prepareWeb(s,retry,{AudioContextCtor,mediaDevices,isActive,native}){
    if(native||!isActive(s))return;
    if(!AudioContextCtor||!mediaDevices?.getUserMedia){s.webInputError=Error('Microphone recording unavailable on this device.');return;}
    // The caller must invoke synchronously from the user's Start/Speak gesture.
    if(!s.webCtx||s.webCtx.state==='closed')try{s.webCtx=new AudioContextCtor();}catch(e){s.webInputError=e;return;}
    if(s.webCtx.state!=='running')settle(()=>s.webCtx.resume());
    if(retry&&(s.webInputError||s.webStream?.getAudioTracks().every(t=>t.readyState==='ended')))releaseWebMic(s);
    if(s.webInput||s.webInputError||s.webStream)return;
    const epoch=s.webEpoch||0;
    try{
      s.webInput=mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true}}).then(stream=>{
        if(!isActive(s)||(s.webEpoch||0)!==epoch){stopStream(stream);throw Error('Microphone request cancelled.');}
        s.webStream=stream;muteWeb(s);return stream;
      }).catch(e=>{if((s.webEpoch||0)===epoch&&isActive(s))s.webInputError=e;throw e;});
      void s.webInput.catch(()=>{});
    }catch(e){s.webInputError=e;}
  }
  function deadline(p,ms,message,{setTimeout,clearTimeout}){
    let id;return Promise.race([p,new Promise((_,reject)=>{id=setTimeout(()=>reject(Error(message)),ms);})]).finally(()=>clearTimeout(id));
  }
  function createCaptureGraph(ctx,stream,onAudio){
    let source,processor,sink,disposed=false;
    const dispose=()=>{
      if(disposed)return;disposed=true;
      if(processor)attempt(()=>{processor.onaudioprocess=null;});
      for(const node of [processor,source,sink])if(node)attempt(()=>node.disconnect());
    };
    try{
      source=ctx.createMediaStreamSource(stream);processor=ctx.createScriptProcessor(2048,1,1);sink=ctx.createGain();sink.gain.value=0;
      processor.onaudioprocess=onAudio;source.connect(processor);processor.connect(sink);sink.connect(ctx.destination);
      return {dispose};
    }catch(error){dispose();throw error;}
  }
  function createSerialQueue(){
    let barrier=Promise.resolve();
    return Object.freeze({run(fn){const work=barrier.then(fn);barrier=work.catch(()=>{});return work;}});
  }
  function createNativeCapture(plugin,queue){
    let started=false;
    return Object.freeze({
      start(options,isActive){return queue.run(async()=>{if(!isActive())return null;const result=await plugin.start(options);started=true;return result;});},
      stop(){return queue.run(async()=>{if(!started)return null;started=false;return await plugin.stop();});}
    });
  }
  function releasePlayerUrls(player,urlApi){
    for(const key of ['_nahtiveObjectUrl','_nahtiveSilentUrl']){
      const url=player?.[key];if(url){player[key]=null;revoke(urlApi,url);}
    }
  }
  function disposeElement(player,urlApi,{reset=false,clearSource=false}={}){
    if(!player)return;
    player.onended=null;player.onerror=null;
    attempt(()=>player.pause());
    if(reset)attempt(()=>{player.currentTime=0;});
    if(clearSource){attempt(()=>player.removeAttribute('src'));attempt(()=>player.load());}
    releasePlayerUrls(player,urlApi);
  }
  function stopPlayback(s,destroy,{urlApi,clearTimeout}){
    clearTimeout(s.playTimer);s.playTimer=null;s.playToken=(s.playToken||0)+1;
    const src=s.webPlayer;s.webPlayer=null;
    if(src){attempt(()=>{src.onended=null;});attempt(()=>src.stop());attempt(()=>src.disconnect());}
    if(s.nativePlaying){s.nativePlaying=false;settle(()=>s.nativePlugin.stopConversePlayback());}
    if(s.player)disposeElement(s.player,urlApi,{clearSource:true});
    for(const key of ['audioUrl','silentUrl']){const url=s[key];s[key]=null;revoke(urlApi,url);}
    if(destroy)s.player=null;
  }
  function prime(s,{AudioCtor,createSilentAudioUrl}){
    const p=s.player||new AudioCtor();s.player=p;p.playsInline=true;p.preload='auto';p.volume=0;p.loop=true;s.silentUrl=createSilentAudioUrl();p.src=s.silentUrl;settle(()=>p.play());
  }
  function playReply(s,encoded,{valid,done,decode,AudioCtor,BlobCtor,urlApi}){
    const web=()=>{
      if(!valid())return;
      try{
        const p=s.player||new AudioCtor();s.player=p;
        s.audioUrl=urlApi.createObjectURL(new BlobCtor([decode(encoded)],{type:'audio/wav'}));
        p.loop=false;p.volume=1;p.playsInline=true;p.src=s.audioUrl;
        const silent=s.silentUrl;s.silentUrl=null;revoke(urlApi,silent);
        p.onended=()=>done(false);p.onerror=()=>done(true);Promise.resolve(p.play()).catch(()=>done(true));
      }catch{done(true);}
    };
    if(s.nativePlayback&&s.nativePlugin){
      try{
        s.player?.pause();s.nativePlaying=true;
        Promise.resolve(s.nativePlugin.playConverse({wav:encoded})).then(result=>{if(!valid())return;s.nativePlaying=false;if(result?.finished===true)done(false);else web();},()=>{if(!valid())return;s.nativePlaying=false;web();});
      }catch{s.nativePlaying=false;web();}
    }else if(s.webCtx?.state==='running'){
      try{
        const ctx=s.webCtx,bytes=decode(encoded);
        ctx.decodeAudioData(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)).then(buffer=>{
          if(!valid())return;
          let source;try{source=ctx.createBufferSource();source.buffer=buffer;source.connect(ctx.destination);s.webPlayer=source;source.onended=()=>done(false);source.start();}
          catch{if(s.webPlayer===source)s.webPlayer=null;if(source){attempt(()=>{source.onended=null;});attempt(()=>source.stop());attempt(()=>source.disconnect());}web();}
        },()=>web());
      }catch{web();}
    }else web();
  }
  function disposeTurn(s,{clearTimeout,urlApi}){
    clearTimeout(s.usageTimer);clearTimeout(s.autoTimer);
    attempt(()=>s.controller?.abort());const capture=s.capture;attempt(()=>capture?.cancel());s.capture=null;
    stopPlayback(s,true,{clearTimeout,urlApi});closeWeb(s);
  }
  function disposeRealtime(s,{clearTimeout,notify=false}){
    if(!s||s.audioDisposed)return;
    s.audioDisposed=true;attempt(()=>s.iceController?.abort());
    clearTimeout(s.usageTimer);clearTimeout(s.closeTimeout);
    for(const timer of Object.values(s.transcriptTimers||{}))clearTimeout(timer);
    if(notify)attempt(()=>{if(s.dataChannel?.readyState==='open')s.dataChannel.send(JSON.stringify({type:'session.close'}));});
    attempt(()=>s.closeResolver?.(false));s.closeResolver=null;
    if(s.dataChannel){attempt(()=>{s.dataChannel.onopen=null;});attempt(()=>{s.dataChannel.onmessage=null;});}
    if(s.pc){attempt(()=>{s.pc.ontrack=null;});attempt(()=>{s.pc.onconnectionstatechange=null;});}
    stopStream(s.stream);attempt(()=>s.pc?.close());
    if(s.remoteAudio){attempt(()=>s.remoteAudio.pause());attempt(()=>{s.remoteAudio.srcObject=null;});attempt(()=>s.remoteAudio.remove());}
  }
  // A pending permission/ICE request may resolve after a learner has left.
  function createStartGate(){
    let epoch=0,pending=false;
    return Object.freeze({
      begin(){pending=true;return ++epoch;},
      isCurrent(token){return token===epoch;},
      finish(token){if(token===epoch)pending=false;},
      cancel(){const was=pending;if(was){pending=false;epoch++;}return was;}
    });
  }
  function waitForIce(pc,ms,{setTimeout,clearTimeout,signal}){
    if(signal?.aborted)return Promise.reject(Error('Voice connection cancelled.'));
    if(pc.iceGatheringState==='complete')return Promise.resolve(true);
    return new Promise((resolve,reject)=>{
      let timeout;
      const cleanup=()=>{clearTimeout(timeout);attempt(()=>pc.removeEventListener('icegatheringstatechange',changed));attempt(()=>signal?.removeEventListener('abort',cancel));};
      const cancel=()=>{cleanup();reject(Error('Voice connection cancelled.'));};
      const changed=()=>{if(pc.iceGatheringState==='complete'){cleanup();resolve(true);}};
      timeout=setTimeout(()=>{cleanup();reject(Error('The secure audio connection timed out. Please try again.'));},ms);
      try{pc.addEventListener('icegatheringstatechange',changed);signal?.addEventListener('abort',cancel,{once:true});if(signal?.aborted)cancel();else changed();}catch(e){cleanup();reject(e);}
    });
  }

  root.NahtiveAudioLifecycle=Object.freeze({stopStream,muteWeb,closeContext,revoke,releaseWebMic,closeWeb,nativeMic,prepareWeb,deadline,createCaptureGraph,createSerialQueue,createNativeCapture,releasePlayerUrls,disposeElement,stopPlayback,prime,playReply,disposeTurn,disposeRealtime,createStartGate,waitForIce});
})(globalThis);
