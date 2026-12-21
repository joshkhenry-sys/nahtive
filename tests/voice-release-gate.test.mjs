import {test} from 'node:test';
import assert from 'node:assert/strict';
import {assess,required} from '../scripts/reliability/voice-release-gate.mjs';
const candidate='a'.repeat(40),baseline='b'.repeat(40),now=Date.parse('2026-12-21T12:00:00Z');
const truth=keys=>Object.fromEntries(keys.split(' ').map(k=>[k,true]));
const provider=(mode,kinds)=>({mode,providerContract:'passed',complete:true,blocked:false,attempts:kinds.map(kind=>({kind,status:200}))});
const rpc=Object.fromEntries(['public.converse_start_v1(uuid,text)','public.converse_reserve_turn_v1(uuid,uuid)','public.lesson_voice_start_v1(uuid,text,text,text,text)','public.lesson_voice_reserve_turn_v1(uuid,uuid)','public.consume_live_conversation_usage(uuid,text,text,text)'].map(x=>[x,{exists:true,service_execute:true,anon_execute:false,authenticated_execute:false,definer:false}]));
const evidence=()=>{
  const details={
    ci:{jobs:Object.fromEntries(['Offline regression and syntax','Curriculum and assessment checks','Isolated browser interaction checks','Isolated database and voice integration','Disposable Auth, PostgREST and Edge staging'].map(x=>[x,'success'])),runIds:[1,2]},
    productionBaseline:{projectRef:'vhjnjajxfvpxvvdfxzmo',verifiedFunctions:14,...truth('sourceInventoryMatched webReady webCommitMatches')},
    sourceRollback:{kind:'source-rollback-rehearsal',passed:true,restoredExactly:true,functions:14,sourceFiles:24,candidateHashes:Object.fromEntries(['converse-turn/index.ts','create-live-token/index.ts','lesson-voice-turn/index.ts','_shared/voice-integration.ts'].map(x=>[x,'c'.repeat(64)]))},
    grantRehearsal:truth('requiredReadsAfterGrant originalAclRestored unrelatedAclPreserved quotaStillEnforced'),
    stagingIsolation:truth('isolatedAuth isolatedDatabase providerGuard billingTestOnly analyticsIsolated noProductionRoutes'),
    liveConverse:provider('converse',['tts','stt','text','tts']),
    liveLessonFallback:provider('lesson',['text','tts','azure','text','tts']),
    desktopBrowser:truth('physicalMic transcriptAccurate playbackNatural handsFreeRearmed micReleased'),
    iphoneSafari:truth('normalMode desktopMode permissionRecovery transcriptAccurate playbackNatural handsFreeRearmed micReleased'),
    iosNative:truth('buildFingerprintVerified permissionRecovery converse lessonFallback transcriptAccurate playbackNatural handsFreeRearmed micReleased grading signIn'),
    androidNative:truth('buildFingerprintVerified permissionRecovery converse lessonFallback transcriptAccurate playbackNatural handsFreeRearmed micReleased grading signIn'),
    premiumRealtime:truth('desktopWeb mobileWeb twoWayAudio correctModelRoute openConverseExcluded serverDeadline90s browserDeadline90s providerCloseConfirmed grading'),
    billingAuth:truth('testModeCheckout noProductionCharges signInRefresh accountIsolation purchaseEntitlement noDuplicateAllowance'),
    rollbackReadiness:truth('freshPrivateBackendRecovery verifiedNativeBackup currentWebRollbackTarget databaseRecoveryReviewed rollbackOwnerAssigned'),
    productionPrivileges:{...truth('lessons_rls attempts_rls converse_rls lesson_voice_rls lesson_required_read attempt_required_read'),lesson_broad_read:false,attempt_broad_read:false,attempt_transcript_read:false,lesson_write_access:false,voice_rpc_privileges:rpc}
  };
  return {schemaVersion:1,candidate,productionBaseline:baseline,checks:Object.fromEntries(Object.entries(details).map(([k,d])=>[k,{candidate,productionBaseline:baseline,status:'passed',capturedAt:new Date(now).toISOString(),reference:'synthetic-test-only',details:structuredClone(d)}]))};
};
const check=e=>assess(e,{candidate,baseline,now});
test('even complete evidence only permits human review, never authorizes deployment',()=>{
  const r=check(evidence());assert.equal(r.reviewReady,true);assert.equal(r.productionAuthorized,false);assert.equal(r.passed.length,Object.keys(required).length);
});
test('every missing gate independently blocks promotion review',()=>{
  for(const id of Object.keys(required)){const e=evidence();delete e.checks[id];const r=check(e);assert.equal(r.reviewReady,false,id);assert.equal(r.blockers[0].check,id);}
});
test('wrong source or baseline, new/unknown gates and old or future evidence are not accepted',()=>{
  for(const mutate of [e=>e.candidate=baseline,e=>e.productionBaseline=candidate,e=>e.checks.ci.candidate=baseline,e=>e.checks.productionBaseline.capturedAt='2026-12-19T12:00:00Z',e=>e.checks.iosNative.capturedAt='2026-12-22T12:00:00Z',e=>e.checks.newGate={status:'passed'}]){
    const e=evidence();mutate(e);assert.equal(check(e).reviewReady,false);
  }
});
test('no synthetic mic substitution, provider retry or unconfirmed realtime close',()=>{
  for(const mutate of [e=>e.checks.desktopBrowser.details.physicalMic=false,e=>e.checks.liveConverse.details.attempts.push({kind:'tts',status:200}),e=>e.checks.liveLessonFallback.details.attempts[2].status=429,e=>e.checks.premiumRealtime.details.providerCloseConfirmed=false]){
    const e=evidence();mutate(e);assert.equal(check(e).reviewReady,false);
  }
});
test('missing narrow reads, broad privilege, missing RPC or client execution block review',()=>{
  for(const mutate of [d=>d.lesson_required_read=false,d=>d.lesson_broad_read=true,d=>delete d.voice_rpc_privileges['public.converse_start_v1(uuid,text)'],d=>d.voice_rpc_privileges['public.converse_start_v1(uuid,text)'].authenticated_execute=true]){
    const e=evidence();mutate(e.checks.productionPrivileges.details);assert.equal(check(e).reviewReady,false);
  }
});
test('failed and incomplete jobs or missing rollback hashes are blockers',()=>{
  for(const mutate of [e=>e.checks.ci.details.jobs['Offline regression and syntax']='failure',e=>delete e.checks.ci.details.jobs['Disposable Auth, PostgREST and Edge staging'],e=>delete e.checks.sourceRollback.details.candidateHashes['_shared/voice-integration.ts']]){
    const e=evidence();mutate(e);assert.equal(check(e).reviewReady,false);
  }
});
