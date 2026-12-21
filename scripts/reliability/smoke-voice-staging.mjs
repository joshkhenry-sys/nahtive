import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID,randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const expectedAPI='http://127.0.0.1:56321';
export function validateTarget(manifest,status){
  assert.equal(manifest.type,'local-voice-fixture-v1');
  assert.equal(manifest.api,expectedAPI);
  assert.match(manifest.fixtureId,/^[0-9a-f-]{36}$/);
  const raw=status.API_URL??status.api?.url??status.api_url;
  // No arbitrary hosts, paths, redirects or environment fallback.
  assert.ok([expectedAPI,'http://localhost:56321'].includes(raw),'Unexpected local API URL');
  const key=status.ANON_KEY??status.auth?.anon_key??status.anon_key;
  assert.equal(typeof key,'string','Local anonymous key missing');
  const parts=key.split('.');
  assert.equal(parts.length,3,'Expected local legacy anon key');
  assert.equal(JSON.parse(Buffer.from(parts[1],'base64url')).role,'anon','Refusing privileged key');
  return key;
}
function wav(){
  const b=Buffer.alloc(32044);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);
  b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(16000,24);
  b.writeUInt32LE(32000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(b.length-44,40);
  for(let i=44;i<b.length;i+=2)b.writeInt16LE(Math.round(4000*Math.sin(i/12)),i);
  return b.toString('base64');
}
export async function smoke(manifest,status,transport=fetch){
  const anon=validateTarget(manifest,status);
  const request=async(path,method='POST',body,token=anon,extra={})=>{
    assert.match(path,/^\/(auth|rest|functions)\/v1\//);
    const r=await transport(expectedAPI+path,{method,headers:{apikey:anon,Authorization:'Bearer '+token,'Content-Type':'application/json',...extra},...(body===undefined?{}:{body:JSON.stringify(body)}),redirect:'error',signal:AbortSignal.timeout(60000)});
    const raw=await r.text();let out;try{out=JSON.parse(raw)}catch{out=null}
    return {status:r.status,ok:r.ok,out};
  };
  const check=(r,label)=>{assert.ok(r.ok,label+' returned '+r.status);return r.out;};
  // Verify the exact generated stack identity before creating any account or lesson.
  assert.equal(check(await request('/rest/v1/rpc/nahtive_local_voice_fixture_id','POST',{}),'stack identity'),manifest.fixtureId,'Local stack identity mismatch');
  console.log('PASS local stack identity');
  async function account(){
    const email='fixture-'+randomUUID()+'@example.com',password=randomBytes(24).toString('base64url')+'Aa1!';
    check(await request('/auth/v1/signup','POST',{email,password}),'local signup');
    const session=check(await request('/auth/v1/token?grant_type=password','POST',{email,password}),'local sign-in');
    assert.ok(session.access_token&&session.refresh_token);
    const fresh=check(await request('/auth/v1/token?grant_type=refresh_token','POST',{refresh_token:session.refresh_token}),'local refresh');
    const user=check(await request('/auth/v1/user','GET',undefined,fresh.access_token),'local user');
    assert.equal(user.id,session.user.id);
    return {id:user.id,token:fresh.access_token};
  }
  const a=await account(),b=await account();assert.notEqual(a.id,b.id);
  console.log('PASS real local signup, sign-in, refresh and user verification');
  const voice=(name,body,account)=>request('/functions/v1/'+name,'POST',body,account?.token||anon);
  assert.equal((await voice('converse-turn',{action:'start'})).status,401);
  const direct=await request('/rest/v1/rpc/converse_start_v1','POST',{p_user:a.id,p_level:'A1'},a.token);
  assert.equal(direct.ok,false);
  console.log('PASS anonymous Edge access and client quota RPC denied');
  const id='fixture-'+randomUUID(),situation='Introduce yourself.';
  const lesson={id,user_id:a.id,level_code:'A1',title:'Local synthetic introduction',lesson_data:{opiScenario:{situationEn:situation}}};
  check(await request('/rest/v1/generated_lessons','POST',lesson,a.token,{Prefer:'return=minimal'}),'owned lesson creation');
  const foreign=check(await request('/rest/v1/generated_lessons?id=eq.'+id,'GET',undefined,b.token),'foreign lesson lookup');
  assert.deepEqual(foreign,[]);
  console.log('PASS actual PostgREST row ownership');
  const c=check(await voice('converse-turn',{action:'start',level:'A1'},a),'Converse start');
  assert.equal(c.quota.bucket,'extra');assert.equal(c.turnLimit,12);assert.ok(c.sessionId);
  assert.equal((await voice('converse-turn',{action:'turn',sessionId:c.sessionId,wav:wav()},b)).status,429);
  const spoken=check(await voice('converse-turn',{action:'turn',sessionId:c.sessionId,wav:wav()},a),'Converse turn');
  assert.equal(spoken.remaining,11);assert.equal(spoken.transcript,'Hola, me llamo Ana.');
  assert.equal(spoken.reply,'Muy bien. ¿Y tú?');assert.equal(Buffer.from(spoken.audio,'base64').subarray(0,4).toString(),'RIFF');
  console.log('PASS actual Converse Edge handler, cross-user denial and reservation');
  const l=check(await voice('lesson-voice-turn',{action:'start',level:'A1',lessonId:id,situation,objective:'Introduce yourself',target:'Me llamo Ana.'},a),'lesson start');
  assert.equal(l.quota.bucket,'lesson');assert.equal(l.turnLimit,8);assert.equal(l.done,false);
  const response=check(await voice('lesson-voice-turn',{action:'turn',sessionId:l.sessionId,wav:wav()},a),'lesson turn');
  assert.equal(response.remaining,7);assert.equal(response.done,true);assert.equal(response.transcript,'Hola, me llamo Ana.');
  console.log('PASS actual lesson Edge handler and independent protected allowance');
  console.log('Local staging smoke passed; speech provider outputs are synthetic.');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const manifest=JSON.parse(await readFile(resolve(process.argv[2],'LOCAL-STAGING.json'),'utf8'));
  let input='';for await(const chunk of process.stdin){input+=chunk;if(input.length>100000)throw Error('Status input too large');}
  const status=JSON.parse(input);
  await smoke(manifest,status);
}
