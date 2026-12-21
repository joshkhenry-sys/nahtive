import { createInterface } from 'node:readline';
import { C,L,R,fixtureId,token,wav,createVoiceFixture } from './voice-fixture.mjs';

// Only synthetic requests enter the actual handler; all provider HTTP calls
// are intercepted by voice-fixture. No URL or secret can be supplied by a caller.
const f=await createVoiceFixture();
const send=value=>process.stdout.write('VOICE_FIXTURE '+JSON.stringify(value)+'\n');
try{
  await f.applyReviewGrant();
  const input=createInterface({input:process.stdin,crlfDelay:Infinity});
  send({ready:true,userId:fixtureId(11),token:token(11),wav:wav().toString('base64')});
  for await(const line of input){
    try{
      if(line.length>1000000)throw Error('Fixture input too large');
      const msg=JSON.parse(line);
      if(msg.op==='fault'){
        if(!['none','text-timeout','invalid-tts'].includes(msg.value))throw Error('Unexpected fault mode');
        f.setFault(msg.value==='text-timeout'?{text:'timeout'}:msg.value==='invalid-tts'?{tts:'invalid-audio'}:{});
        send({ok:true});continue;
      }
      if(msg.op==='trace'){
        send({calls:f.calls,unexpected:f.unexpected});continue;
      }
      if(msg.op!=='request'||![C,L,R].includes(msg.name)||msg.method!=='POST'||typeof msg.body!=='object'||typeof msg.auth!=='string')throw Error('Unexpected fixture input');
      const result=await f.call(msg.name,11,msg.body,{auth:msg.auth});
      send(result);
    }catch(e){send({fixtureError:String(e?.message||e)});}
  }
}finally{await f.close();}
