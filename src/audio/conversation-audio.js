/* Ñahtive audio analysis and encoding — extracted from the Phase 2 web baseline, behavior unchanged. */
(function (root) {
  'use strict';
    function converseVad(){return {floor:null,hotSince:null,hotPeak:null,onset:null,lastVoice:null,first:null,prev:null,earlyLevel:null,voiceLevel:null};}
    function converseVadSample(v,db,t){
      if(!Number.isFinite(db)||!Number.isFinite(t))return false;
      db=Math.max(-100,Math.min(0,db));
      if(v.first===null){v.first=t;v.prev=t;v.floor=Math.max(-95,Math.min(-15,db));v.earlyLevel=db;return false;}
      if(t<=v.prev)return false;
      const prev=v.prev;v.prev=t;
      if(v.onset===null){
        // Relative threshold allows quiet voices without interpreting steady room noise as speech.
        const threshold=Math.max(-73,v.floor+6);
        if(db>=threshold){
          if(v.hotSince===null){v.hotSince=t;v.hotPeak=db;}else v.hotPeak=Math.max(v.hotPeak,db);
          if(t-v.hotSince>=.15){v.onset=v.hotSince;v.lastVoice=t;v.voiceLevel=v.hotPeak;return false;}
        }else{
          v.hotSince=null;v.hotPeak=null;
          // If speech was already in progress when the first meter sample arrived,
          // a sustained level followed by a substantial drop can recover that onset.
          if(t-v.first>=.30&&v.earlyLevel>=-64&&db<=v.earlyLevel-10){
            v.onset=v.first;v.lastVoice=prev;v.voiceLevel=v.earlyLevel;
            v.floor=Math.max(-95,Math.min(-15,db));return false;
          }
          v.floor=Math.max(-95,Math.min(-15,db<v.floor?v.floor*.35+db*.65:v.floor*.98+db*.02));
        }
        v.earlyLevel=v.earlyLevel*.82+db*.18;
        return false;
      }
      // Match both the ambient floor and the user's relative speaking volume.
      // This prevents ordinary room noise from keeping the turn open forever.
      const threshold=Math.max(-74,v.floor+3.5,v.voiceLevel-12);
      if(db>=threshold){v.lastVoice=t;v.voiceLevel=Math.max(db,v.voiceLevel*.90+db*.10);}
      return t-v.lastVoice>=2.6&&v.lastVoice-v.onset>=.15;
    }
    function converseDecode(b64){const raw=atob(b64);const data=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)data[i]=raw.charCodeAt(i);return data;}
    function converseEncode(buf){const bytes=new Uint8Array(buf);let raw='';for(let i=0;i<bytes.length;i+=16384)raw+=String.fromCharCode(...bytes.subarray(i,i+16384));return btoa(raw);}
    function converseWav(pcm,rate,allowBoost=false){
      if(!Number.isFinite(rate)||rate<8000||rate>192000)throw Error('Invalid audio sample rate.');
      const n=Math.min(240000,Math.floor(pcm.length*16000/rate));if(n<5600)throw Error('Speak for at least one second, then try again.');
      const buf=new ArrayBuffer(44+n*2),v=new DataView(buf),tag=(o,t)=>{for(let i=0;i<t.length;i++)v.setUint8(o+i,t.charCodeAt(i));};
      tag(0,'RIFF');v.setUint32(4,buf.byteLength-8,true);tag(8,'WAVE');tag(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,16000,true);v.setUint32(28,32000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);tag(36,'data');v.setUint32(40,n*2,true);
      let sum=0,peak=0;const ratio=rate/16000;
      for(let i=0;i<n;i++){const start=i*ratio,end=Math.min((i+1)*ratio,pcm.length);let avg=0;for(let j=Math.floor(start);j<Math.ceil(end);j++){const weight=Math.min(end,j+1)-Math.max(start,j);if(weight>0)avg+=(pcm[j]||0)*weight;}const sample=Math.round(Math.max(-1,Math.min(1,avg/Math.max(.0001,end-start)))*32767);v.setInt16(44+i*2,sample,true);sum+=sample*sample;peak=Math.max(peak,Math.abs(sample));}
      const rms=Math.sqrt(sum/n);
      // Very quiet but locally detected speech can otherwise fail the server's minimum
      // amplitude check. Apply bounded gain only to a confirmed or explicitly sent turn.
      if((peak<200||rms<45)&&allowBoost&&peak>=32&&rms>=5){
        const gain=Math.min(8,30000/peak,Math.max(1,800/peak,100/rms));
        for(let i=0;i<n;i++)v.setInt16(44+i*2,Math.round(v.getInt16(44+i*2,true)*gain),true);
        peak*=gain;sum*=gain*gain;
      }
      if(peak<200||Math.sqrt(sum/n)<45)throw Error('No clear microphone audio. Check your microphone and try again.');return buf;
    }
    function converseNativeWav(result,allowBoost=false){
      const raw=typeof result==='string'?result:result?.wav||result?.base64||result?.audioBase64||result?.wavBase64||result?.audio;
      if(typeof raw!=='string')throw Error('Native microphone returned no recording.');
      const b=converseDecode(raw.replace(/^data:audio\/[^;]+;base64,/,'')),v=new DataView(b.buffer),tag=i=>String.fromCharCode(...b.subarray(i,i+4));
      if(b.length<44||tag(0)!=='RIFF'||tag(8)!=='WAVE')throw Error('Native microphone returned an invalid WAV.');
      let fmt=null,data=null;for(let i=12;i+8<=b.length;){const n=v.getUint32(i+4,true);if(i+8+n>b.length)break;if(tag(i)==='fmt '&&n>=16)fmt={format:v.getUint16(i+8,true),channels:v.getUint16(i+10,true),rate:v.getUint32(i+12,true),bits:v.getUint16(i+22,true)};if(tag(i)==='data')data=b.subarray(i+8,i+8+n);i+=8+n+(n%2);}
      if(!fmt||!data||fmt.format!==1||fmt.bits!==16||fmt.channels<1||fmt.channels>2)throw Error('Unsupported native recording format.');
      const count=Math.floor(data.length/(fmt.channels*2)),samples=new Float32Array(count),d=new DataView(data.buffer,data.byteOffset,data.byteLength);
      for(let i=0;i<count;i++){let sum=0;for(let ch=0;ch<fmt.channels;ch++)sum+=d.getInt16((i*fmt.channels+ch)*2,true)/32768;samples[i]=sum/fmt.channels;}return converseWav(samples,fmt.rate,allowBoost);
    }

    function converseRecordedSpeech(wav){
      const d=new DataView(wav),levels=[];let sum=0,n=0;
      for(let i=44;i+1<d.byteLength;i+=2){const x=d.getInt16(i,true)/32768;sum+=x*x;n++;if(n===1600){levels.push(20*Math.log10(Math.max(1e-5,Math.sqrt(sum/n))));sum=0;n=0;}}
      if(levels.length<4)return false;
      const sorted=levels.slice().sort((a,b)=>a-b),floor=sorted[Math.floor(sorted.length*.2)],threshold=Math.max(-70,floor+8);
      // Require at least 300 ms of elevated energy, not an isolated click.
      let hot=0;for(const db of levels){hot=db>=threshold?hot+1:0;if(hot>=3)return true;}return false;
    }
  root.NahtiveConversationAudio = Object.freeze({
    converseVad,
    converseVadSample,
    converseDecode,
    converseEncode,
    converseWav,
    converseNativeWav,
    converseRecordedSpeech
  });
})(globalThis);
