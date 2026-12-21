/* Ñahtive learner storage. Explicit owner and storage dependencies; legacy keys preserved. */
(function(root){
  'use strict';

  function ownerKey(key,owner){return key+':owner:'+(owner||'guest');}
  function assessmentKey(owner,level){return 'nahtive-assessment-v1:'+owner+':'+level;}
  function speakingDraftKey(owner,id){return ownerKey('nahtive-speaking-pending:'+id,owner);}

  // An identity comparison alone cannot distinguish A → B → A while requests are pending.
  function createOwnerScope(getOwner){
    let epoch=0;
    return Object.freeze({
      capture:()=>Object.freeze({owner:getOwner()||null,epoch}),
      invalidate:()=>{epoch++;},
      isCurrent:token=>!!token&&token.epoch===epoch&&token.owner===(getOwner()||null)
    });
  }

  function resetLearnerState(state,user){
    state.user=user;state.personalizationEnabled=true;state.collectiveLearningOptIn=false;
    state.completedIds=[];state.curriculumProgress=[];state.activeLesson=null;state.speakingAllowanceLimit=null;state.step5RetrySession=null;
    state.liveConversation=[];state.liveConversationEvaluation=null;state.skillScore=0;state.streak=0;state.lastPracticeDate=null;
    state.selectedLevel='A1';state.plan='free';state.voicePersona='Aoede';state.activeWorkspaceView='overview';
  }

  function appendGenerated(lessons,candidates,isValidLesson,markRemote=false){
    const ids=new Set(lessons.map(lesson=>lesson.id));
    for(const lesson of candidates){
      if(isValidLesson(lesson)&&!ids.has(lesson.id)){
        if(markRemote)lesson.generated=true;
        lessons.push(lesson);ids.add(lesson.id);
      }
    }
  }
  function persistGenerated(storage,key,owner,lessons){
    try{storage.setItem(ownerKey(key,owner),JSON.stringify(lessons.filter(lesson=>lesson.generated===true)));return true;}
    catch{return false;}
  }
  function loadGenerated(storage,key,owner,lessons,isValidLesson){
    try{
      const saved=JSON.parse(storage.getItem(ownerKey(key,owner))||'[]');
      if(Array.isArray(saved))appendGenerated(lessons,saved,isValidLesson);
    }catch{}
  }
  function loadProgress(storage,keys,state,voicePersonas){
    state.plan='free'; // Browser data must never grant membership, even if the saved JSON is malformed.
    try{
      const owner=state.user?.id,saved=JSON.parse(storage.getItem(ownerKey(keys.PROGRESS,owner))||'{}');
      if(Array.isArray(saved.completedIds))state.completedIds=saved.completedIds;
      if(typeof saved.skillScore==='number')state.skillScore=saved.skillScore;
      if(typeof saved.streak==='number')state.streak=saved.streak;
      if(saved.lastPracticeDate)state.lastPracticeDate=saved.lastPracticeDate;
      if(saved.selectedLevel)state.selectedLevel=saved.selectedLevel;
      const savedPersona=storage.getItem(ownerKey(keys.VOICE_PERSONA,owner));
      if(savedPersona&&voicePersonas[savedPersona])state.voicePersona=savedPersona;
    }catch{}
  }
  function saveProgress(storage,keys,state){
    try{
      const owner=state.user?.id;
      storage.setItem(ownerKey(keys.PROGRESS,owner),JSON.stringify({completedIds:state.completedIds,skillScore:state.skillScore,streak:state.streak,lastPracticeDate:state.lastPracticeDate,selectedLevel:state.selectedLevel}));
      storage.setItem(ownerKey(keys.PLAN,owner),state.plan);
      storage.setItem(ownerKey(keys.VOICE_PERSONA,owner),state.voicePersona);
      return true;
    }catch{return false;}
  }
  function saveSession(storage,key,owner,snapshot){
    try{
      const scoped=ownerKey(key,owner);
      if(!snapshot)storage.removeItem(scoped);
      else storage.setItem(scoped,JSON.stringify(snapshot));
      return true;
    }catch{return false;}
  }
  function readSession(storage,key,owner){
    try{return JSON.parse(storage.getItem(ownerKey(key,owner)));}catch{return null;}
  }
  function copySpeakingDraft(local,session,key,owner,lessonId){
    if(!owner)return false;
    try{
      const snapshot=readSession(session,key,owner);
      if(!snapshot||snapshot.lessonId!==lessonId||snapshot.step!==5)return false;
      local.setItem(speakingDraftKey(owner,lessonId),JSON.stringify(snapshot));return true;
    }catch{return false;}
  }
  function readSpeakingDraft(storage,owner,id){
    if(!owner)return null;
    try{const draft=JSON.parse(storage.getItem(speakingDraftKey(owner,id))||'null');return draft?.lessonId===id&&draft.step===5?draft:null;}
    catch{return null;}
  }
  function forgetSpeakingDraft(storage,owner,id){try{storage.removeItem(speakingDraftKey(owner,id));}catch{}}
  function readAssessment(storage,owner,level){
    if(!owner)return [];
    try{return JSON.parse(storage.getItem(assessmentKey(owner,level))||'[]').filter(x=>x&&x.scores);}catch{return [];}
  }
  function writeAssessment(storage,owner,level,entries){storage.setItem(assessmentKey(owner,level),JSON.stringify(entries));}
  root.NahtiveLearnerStorage=Object.freeze({ownerKey,assessmentKey,speakingDraftKey,createOwnerScope,resetLearnerState,appendGenerated,persistGenerated,loadGenerated,loadProgress,saveProgress,saveSession,readSession,copySpeakingDraft,readSpeakingDraft,forgetSpeakingDraft,readAssessment,writeAssessment});
})(globalThis);
