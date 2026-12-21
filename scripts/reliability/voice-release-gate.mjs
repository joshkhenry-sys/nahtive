// Read-only evidence evaluator. No network, deploy, migration, checkout, or
// GitHub protection changes. Evidence is local and must be independently
// reviewed: this tool is NOT a trusted authorization service.
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const sha=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const project='vhjnjajxfvpxvvdfxzmo';
const requiredRPC=['public.converse_start_v1(uuid,text)','public.converse_reserve_turn_v1(uuid,uuid)','public.lesson_voice_start_v1(uuid,text,text,text,text)','public.lesson_voice_reserve_turn_v1(uuid,uuid)','public.consume_live_conversation_usage(uuid,text,text,text)'];
const jobs=['Offline regression and syntax','Curriculum and assessment checks','Isolated browser interaction checks','Isolated database and voice integration','Disposable Auth, PostgREST and Edge staging'];
const voiceFiles=['converse-turn/index.ts','create-live-token/index.ts','lesson-voice-turn/index.ts','_shared/voice-integration.ts'];
const allTrue=(obj,keys)=>keys.every(k=>obj?.[k]===true);
const allFalse=(obj,keys)=>keys.every(k=>obj?.[k]===false);
const signatures=(object,keys)=>!!object&&Object.keys(object).sort().join('|')===[...keys].sort().join('|');
const provider=(d,mode,sequence)=>d?.mode===mode&&d.providerContract==='passed'&&d.complete===true&&d.blocked===false&&Array.isArray(d.attempts)&&d.attempts.length===sequence.length&&d.attempts.every((a,i)=>a.kind===sequence[i]&&Number.isInteger(a.status)&&a.status>=200&&a.status<300);
export const required=Object.freeze({
  ci:d=>signatures(d?.jobs,jobs)&&jobs.every(k=>d.jobs[k]==='success')&&Array.isArray(d.runIds)&&d.runIds.length===2&&new Set(d.runIds).size===2&&d.runIds.every(n=>Number.isSafeInteger(n)&&n>0),
  productionBaseline:d=>d?.projectRef===project&&d.verifiedFunctions===14&&d.sourceInventoryMatched===true&&d.webReady===true&&d.webCommitMatches===true,
  sourceRollback:d=>d?.kind==='source-rollback-rehearsal'&&d.passed===true&&d.restoredExactly===true&&d.functions===14&&d.sourceFiles===24&&signatures(d.candidateHashes,voiceFiles)&&voiceFiles.every(k=>hash(d.candidateHashes[k])),
  grantRehearsal:d=>allTrue(d,['requiredReadsAfterGrant','originalAclRestored','unrelatedAclPreserved','quotaStillEnforced']),
  stagingIsolation:d=>allTrue(d,['isolatedAuth','isolatedDatabase','providerGuard','billingTestOnly','analyticsIsolated','noProductionRoutes']),
  liveConverse:d=>provider(d,'converse',['tts','stt','text','tts']),
  liveLessonFallback:d=>provider(d,'lesson',['text','tts','azure','text','tts']),
  desktopBrowser:d=>allTrue(d,['physicalMic','transcriptAccurate','playbackNatural','handsFreeRearmed','micReleased']),
  iphoneSafari:d=>allTrue(d,['normalMode','desktopMode','permissionRecovery','transcriptAccurate','playbackNatural','handsFreeRearmed','micReleased']),
  iosNative:d=>allTrue(d,['buildFingerprintVerified','permissionRecovery','converse','lessonFallback','transcriptAccurate','playbackNatural','handsFreeRearmed','micReleased','grading','signIn']),
  androidNative:d=>allTrue(d,['buildFingerprintVerified','permissionRecovery','converse','lessonFallback','transcriptAccurate','playbackNatural','handsFreeRearmed','micReleased','grading','signIn']),
  premiumRealtime:d=>allTrue(d,['desktopWeb','mobileWeb','twoWayAudio','correctModelRoute','openConverseExcluded','serverDeadline90s','browserDeadline90s','providerCloseConfirmed','grading']),
  billingAuth:d=>allTrue(d,['testModeCheckout','noProductionCharges','signInRefresh','accountIsolation','purchaseEntitlement','noDuplicateAllowance']),
  rollbackReadiness:d=>allTrue(d,['freshPrivateBackendRecovery','verifiedNativeBackup','currentWebRollbackTarget','databaseRecoveryReviewed','rollbackOwnerAssigned']),
  productionPrivileges:d=>allTrue(d,['lessons_rls','attempts_rls','converse_rls','lesson_voice_rls','lesson_required_read','attempt_required_read'])&&allFalse(d,['lesson_broad_read','attempt_broad_read','attempt_transcript_read','lesson_write_access'])&&signatures(d.voice_rpc_privileges,requiredRPC)&&requiredRPC.every(k=>allTrue(d.voice_rpc_privileges[k],['exists','service_execute'])&&allFalse(d.voice_rpc_privileges[k],['anon_execute','authenticated_execute','definer']))
});
export function assess(e,{candidate,baseline,now=Date.now()}={}){
  if(!sha(candidate)||!sha(baseline)||candidate===baseline||!Number.isFinite(now))throw Error('Explicit distinct candidate and production baseline SHAs required');
  if(!e||e.schemaVersion!==1||!e.checks||typeof e.checks!=='object'||Array.isArray(e.checks))throw Error('Invalid evidence document');
  const blockers=[],passed=[];
  if(e.candidate!==candidate||e.productionBaseline!==baseline)blockers.push({check:'identity',reason:'Candidate or production baseline changed'});
  for(const k of Object.keys(e.checks))if(!Object.hasOwn(required,k))blockers.push({check:k,reason:'Unexpected evidence key'});
  for(const [k,validator] of Object.entries(required)){
    const item=e.checks[k];
    if(!item||item.status!=='passed'){blockers.push({check:k,reason:item?.status==='failed'?'Reported failure':'Missing passing evidence'});continue;}
    const date=Date.parse(item.capturedAt);
    const maxAge=(['productionBaseline','productionPrivileges','rollbackReadiness'].includes(k)?24:14*24)*3600000;
    if(item.candidate!==candidate||item.productionBaseline!==baseline||!Number.isFinite(date)||date>now||now-date>maxAge){
      blockers.push({check:k,reason:'Stale, future-dated, or wrong-release evidence'});continue;
    }
    // A short reference/identifier, not source data or credentials.
    if(typeof item.reference!=='string'||!item.reference.trim()||item.reference.length>240||!validator(item.details)){
      blockers.push({check:k,reason:'Incomplete or invalid evidence contract'});continue;
    }
    passed.push(k);
  }
  return {reviewReady:blockers.length===0,productionAuthorized:false,candidate,productionBaseline:baseline,passed,blockers,
    note:'Local evidence checks only. Reports and manual attestations are not independently authenticated; verify references, obtain explicit production approval, and recheck live drift before any promotion.'};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    const [candidate,baseline,file,...extra]=process.argv.slice(2);
    if(!file||extra.length)throw Error('Usage: node voice-release-gate.mjs CANDIDATE_SHA BASELINE_SHA EVIDENCE_JSON');
    const result=assess(JSON.parse(await readFile(file,'utf8')),{candidate,baseline});
    console.log(JSON.stringify(result,null,2));process.exitCode=result.reviewReady?0:2;
  }catch(e){console.error('RELEASE REVIEW BLOCKED: '+e.message);process.exitCode=2;}
}
