import { readFile, mkdir, writeFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createProbe,checkPcm } from './voice-provider-probe.mjs';
import { C,L,createVoiceFixture } from '../../tests/database-replay/voice-fixture.mjs';

// Explicit CLI only: one start + one turn, no retries and never the live endpoint.
// Use a disposable API project, not any production credentials.
const [flag,mode,input,output,...extra]=process.argv.slice(2);
if(flag!=='--approved-live-test'||!['converse','lesson'].includes(mode)||!input||!output||extra.length){
  console.error('Usage: node scripts/reliability/run-voice-provider-probe.mjs --approved-live-test converse|lesson recording.wav NEW_PRIVATE_OUTPUT_DIR');
  process.exit(2);
}
const filepath=resolve(input);
if((await stat(filepath)).size>480044)throw Error('Recording exceeds 15 seconds or is not 16 kHz PCM WAV');
const recording=await readFile(filepath);
if(!checkPcm(recording))throw Error('Supply one audible 1–15 second mono PCM16 WAV at 16 kHz from the device rehearsal.');
const transport=globalThis.fetch.bind(globalThis);
const probe=createProbe({approved:true,mode,openaiKey:process.env.NAHTIVE_TEST_OPENAI_KEY,azureKey:process.env.NAHTIVE_TEST_AZURE_KEY,azureRegion:process.env.NAHTIVE_TEST_AZURE_REGION,transport});
const dest=resolve(output);
await mkdir(dest,{mode:0o700}); // exclusive, no overwrite
const write=(name,body)=>writeFile(resolve(dest,name),body,{mode:0o600,flag:'wx'});
let f, result={mode,providerContract:'incomplete',physicalPlayback:'not_verified',transcriptionQuality:'not_verified'};
try{
  f=await createVoiceFixture({providerTransport:probe.request});
  await f.applyReviewGrant();
  const name=mode==='converse'?C:L;
  const start=await f.start(name,11);
  if(start.status!==200||!start.body.sessionId||!start.body.audio||!start.body.reply||probe.status().blocked)throw Error('Opening failed; stopped without retry');
  await write('opening.wav',Buffer.from(start.body.audio,'base64'));
  console.log('Opening request passed. Reply audio saved locally.');
  const turn=await f.turn(name,11,start.body.sessionId,recording);
  if(turn.status!==200||!turn.body.transcript||!turn.body.reply||!turn.body.audio||
     turn.body.remaining!==(mode==='converse'?11:7)||!probe.status().complete||f.unexpected.length)throw Error('Turn failed; stopped without retry');
  await write('reply.wav',Buffer.from(turn.body.audio,'base64'));
  // Keep actual content private on the Mac. Do not include it in diagnostic reports.
  await write('transcript-private.txt',turn.body.transcript+'\n\nPartner: '+turn.body.reply+'\n');
  result.providerContract='passed';
  console.log('One real provider turn passed. Listen to reply.wav and review transcript-private.txt locally.');
}catch{
  console.error('Provider validation did not pass. No retry was attempted. Inspect report.json for request status.');
  process.exitCode=1;
}finally{
  if(f)await f.close();
  await write('report.json',JSON.stringify({...result,...probe.status()},null,2)+'\n');
}
