// Manual validation only. No import-time network, credentials, or CI activation.
// The actual candidate handlers supply request bodies, while this transport
// replaces only fixture credentials and enforces a single fixed call sequence.
export const plans=Object.freeze({
  converse:Object.freeze(['tts','stt','text','tts']),
  lesson:Object.freeze(['text','tts','azure','text','tts'])
});
const OPENAI='https://api.openai.com';
const paths={stt:'/v1/audio/transcriptions',text:'/v1/responses',tts:'/v1/audio/speech'};
const fail=()=>{throw Error('Provider probe blocked a request outside its approved contract');};
export function checkPcm(wav){
  if(!(wav instanceof Uint8Array)||wav.length<32044||wav.length>480044||wav.length%2)return false;
  const d=Buffer.from(wav),tag=(i,s)=>d.subarray(i,i+s.length).toString()===s;
  if(!tag(0,'RIFF')||!tag(8,'WAVEfmt ')||!tag(36,'data')||d.readUInt32LE(4)!==d.length-8||
     d.readUInt32LE(16)!==16||d.readUInt16LE(20)!==1||d.readUInt16LE(22)!==1||
     d.readUInt32LE(24)!==16000||d.readUInt32LE(28)!==32000||d.readUInt16LE(32)!==2||
     d.readUInt16LE(34)!==16||d.readUInt32LE(40)!==d.length-44)return false;
  let sum=0,peak=0;
  for(let i=44;i<d.length;i+=2){const n=d.readInt16LE(i);peak=Math.max(peak,Math.abs(n));sum+=n*n;}
  return peak>=200&&Math.sqrt(sum/((d.length-44)/2))>=45;
}
export function createProbe({mode,openaiKey,azureKey,azureRegion,transport,approved=false}={}){
  if(approved!==true||!Object.hasOwn(plans,mode)||typeof transport!=='function'||
      typeof openaiKey!=='string'||!openaiKey.startsWith('sk-')||/\s/.test(openaiKey)||
      (mode==='lesson'&&(!azureKey||/\s/.test(azureKey)||!/^[a-z0-9]+$/.test(azureRegion||'')||azureRegion==='fixture'))) {
    throw Error('Explicit approval, mode and separate test credentials required');
  }
  const plan=plans[mode],trace=[];let blocked=false,busy=false;
  const reject=()=>{blocked=true;fail();};
  const status=()=>({attempts:trace.map(t=>({...t})),complete:!blocked&&!busy&&trace.length===plan.length&&trace.every(t=>t.status>=200&&t.status<300),blocked});
  async function request(kind,input,opts={}){
    if(blocked||busy||plan[trace.length]!==kind)return reject();
    // No caller-supplied hosts, redirects, header forwarding, keys or model changes.
    let target,body=opts.body,headers;
    try{
      const url=new URL(input);
      if(opts.method!=='POST'||url.username||url.password||url.hash)return reject();
      if(kind==='azure'){
        if(url.href!=='https://fixture.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=es-MX&format=simple'||!checkPcm(body))return reject();
        target='https://'+azureRegion+'.stt.speech.microsoft.com'+url.pathname+url.search;
        headers={'Ocp-Apim-Subscription-Key':azureKey,'Content-Type':'audio/wav; codecs=audio/pcm; samplerate=16000',Accept:'application/json'};
      }else{
        if(url.origin!==OPENAI||url.pathname!==paths[kind]||url.search)return reject();
        target=OPENAI+paths[kind];headers={Authorization:'Bearer '+openaiKey};
        if(kind==='stt'){
          if(!(body instanceof FormData)||body.get('model')!=='gpt-transcribe'||body.get('file')?.size>480044||
             !checkPcm(new Uint8Array(await body.get('file').arrayBuffer())))return reject();
        }else{
          const p=JSON.parse(body);
          if(body.length>14000)return reject();
          if(kind==='text'&&(p.model!=='gpt-5.4-mini'||p.store!==false||!Number.isInteger(p.max_output_tokens)||p.max_output_tokens<1||p.max_output_tokens>(mode==='lesson'?220:150)))return reject();
          if(kind==='tts'&&(p.model!=='gpt-4o-mini-tts'||p.voice!=='marin'||p.response_format!=='wav'||typeof p.input!=='string'||p.input.length>350||!p.input.trim()))return reject();
          headers['Content-Type']='application/json';
        }
      }
    }catch{return reject();}
    // STT file validation awaits; another caller could have entered meanwhile.
    if(blocked||busy||plan[trace.length]!==kind)return reject();
    busy=true;
    const record={kind,status:null,elapsedMs:null};
    trace.push(record); // reserve before transmission, including if it times out
    const start=Date.now();
    try{
      const timeout=AbortSignal.timeout(22000);
      const signal=opts.signal?AbortSignal.any([opts.signal,timeout]):timeout;
      const r=await transport(target,{method:'POST',headers,body,redirect:'error',signal});
      record.status=r.status;
      if(!r.ok)blocked=true; // even explicit rejection cannot invoke another paid fallback
      return r;
    }catch{blocked=true;throw Error('Provider transport failed; no retry allowed');}
    finally{record.elapsedMs=Date.now()-start;busy=false;}
  }
  return Object.freeze({request,status});
}
