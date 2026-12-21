/* Ñahtive cloud learning synchronization. Injected client, owner generation, state and callbacks.
 * Requests already in flight cannot be undone; every follow-up request or state mutation checks its original scope.
 */
(function(root){
  'use strict';
  const storage=root.NahtiveLearnerStorage;
  const current=(token,isCurrent)=>!!token?.owner&&isCurrent(token);

  function mergeProfile(state,profile,preferencesCurrent,clearSentenceHistory){
    if(!profile)return;
    state.completedIds=[...new Set([...(profile.completed_ids||[]),...state.completedIds])];
    state.skillScore=Math.max(state.skillScore,Number(profile.skill_score||0));
    state.streak=Math.max(state.streak,Number(profile.streak||0));
    state.lastPracticeDate=profile.last_practice_date||state.lastPracticeDate;
    state.selectedLevel=profile.selected_level||state.selectedLevel;
    if(preferencesCurrent()){
      state.personalizationEnabled=profile.personalization_enabled!==false;
      if(!state.personalizationEnabled)clearSentenceHistory();
      state.collectiveLearningOptIn=profile.collective_learning_opt_in===true;
    }
  }
  async function restoreAssessmentEvidence(client,local,token,isCurrent){
    if(!current(token,isCurrent))return false;
    const owner=token.owner;
    const {data,error}=await client.from('learner_assessment_evidence').select('level,evidence_id,objective,scores,recorded_at').eq('user_id',owner).order('recorded_at',{ascending:false}).limit(600);
    if(!current(token,isCurrent))return false;
    if(error)throw error;
    for(const level of ['A1','A2','B1','B2','C1','C2']){
      if(!current(token,isCurrent))return false;
      const entriesLocal=storage.readAssessment(local,owner,level),merged=new Map();
      for(const x of [...(data||[]).filter(x=>x.level===level).map(x=>({id:x.evidence_id,objective:x.objective,scores:x.scores,at:x.recorded_at})),...entriesLocal]){
        if(!merged.has(x.id)||Date.parse(x.at)>Date.parse(merged.get(x.id).at))merged.set(x.id,x);
      }
      const entries=[...merged.values()].sort((a,b)=>Date.parse(a.at)-Date.parse(b.at)).slice(-100);
      storage.writeAssessment(local,owner,level,entries);
      const pending=entries.filter(x=>!(data||[]).some(y=>y.level===level&&y.evidence_id===x.id&&Date.parse(y.recorded_at)>=Date.parse(x.at)));
      if(pending.length){
        const {error}=await client.from('learner_assessment_evidence').upsert(pending.map(x=>({user_id:owner,level,evidence_id:x.id,objective:x.objective,scores:x.scores,recorded_at:x.at})),{onConflict:'user_id,level,evidence_id'});
        if(!current(token,isCurrent))return false;
        if(error)throw error;
      }
    }
    return true;
  }
  async function restoreCloud({client,state,lessons,token,isCurrent,isValidLesson,restoreAssessmentEvidence,preferencesCurrent,clearSentenceHistory,onProfileReady,onRestored}){
    if(!current(token,isCurrent))return false;
    const owner=token.owner;
    await restoreAssessmentEvidence();
    if(!current(token,isCurrent))return false;
    const {data:profile,error:profileError}=await client.from('learner_profiles').select('*').eq('user_id',owner).maybeSingle();
    if(!current(token,isCurrent))return false;
    if(profileError)throw profileError;
    mergeProfile(state,profile,preferencesCurrent,clearSentenceHistory);
    onProfileReady(profile);
    if(!current(token,isCurrent))return false;
    const {data:curriculumProgress,error:curriculumProgressError}=await client.from('learner_competency_progress')
      .select('competency_id,current_score,confidence,attempts,evidence,last_assessed_at,next_review_at,updated_at').eq('user_id',owner);
    if(!current(token,isCurrent))return false;
    if(curriculumProgressError)throw curriculumProgressError;
    state.curriculumProgress=curriculumProgress||[];
    const {data:remoteLessons,error:lessonsError}=await client.from('generated_lessons').select('lesson_data').eq('user_id',owner).order('created_at',{ascending:false}).limit(100);
    if(!current(token,isCurrent))return false;
    if(lessonsError)throw lessonsError;
    storage.appendGenerated(lessons,(remoteLessons||[]).slice().reverse().map(row=>row.lesson_data),isValidLesson,true);
    // Restoring merged browser progress must not upload a profile or generated lessons.
    onRestored();
    return true;
  }

  function generatedRow(lesson,owner){return {id:lesson.id,user_id:owner,level_code:lesson.level,title:lesson.title,lesson_data:lesson};}
  async function syncGeneratedLesson(client,token,isCurrent,lesson){
    if(!current(token,isCurrent))return false;
    if(!lesson?.generated)return true;
    const {error}=await client.from('generated_lessons').upsert(generatedRow(lesson,token.owner),{onConflict:'id'});
    if(!current(token,isCurrent))return false;
    if(error)throw error;
    return true;
  }
  function attemptRow(state,lesson,attemptOwner,p7GrammarFirst){
      const stageScores = {
        listening: state.p7ListeningHelp?null:(state.step1Correct?100:0),
        phrase_exposure: state.step2Listened ? 100 : 0,
        pattern_drill: p7GrammarFirst(lesson).masteryEligible?p7GrammarFirst(lesson).score:null,
        ...(state.readingSubmitted?{reading:state.readingResults?.length?Math.round(state.readingResults.reduce((a,b)=>a+b,0)/state.readingResults.length):state.readingCorrect?100:0}:{}),
        sentence_assembly: state.step4HelpUsed||state.step4Mode!=='independent'||state.step4Attempts!==1||!state.step4Correct ? null : 100,
        independent_speaking: Math.max(0, Math.min(100, Number(state.step5ScorePct || 0)))
      };
      // Listening to the phrase is exposure, not proof of shadowing mastery.
      // Keep it visible in the evidence record but exclude it from the assessed mean.
      const assessedValues = [stageScores.listening,stageScores.pattern_drill,stageScores.reading,stageScores.sentence_assembly,stageScores.independent_speaking].filter(Number.isFinite);
      const overall = Math.round(assessedValues.reduce((sum, score) => sum + score, 0) / assessedValues.length);
      const attemptRow={
        user_id: attemptOwner,
        lesson_id: lesson.id,
        stage_scores: { ...stageScores, sentence_construction: {mode:state.step4OriginalMode,attempts:state.step4Attempts,assisted:!!state.step4HelpUsed,reviewed:!!state.step4Reviewed,model_match:!!state.step4Correct}, live_conversation_evaluation: state.liveConversationEvaluation || null },
        overall_score: overall,
        listening_correct: state.step1Correct,
        pattern_correct: state.step3Correct,
        assembly_correct: !!(state.step4Correct&&!state.step4HelpUsed),
        speaking_score: stageScores.independent_speaking,
        transcript: state.step5LiveTranscript || null,
        completed_at: new Date().toISOString()
      };
    return attemptRow;
  }
  async function syncGeneratedAttempt(client,token,isCurrent,lesson,row){
    if(!current(token,isCurrent)||!lesson?.generated||row.user_id!==token.owner)return false;
    if(!await syncGeneratedLesson(client,token,isCurrent,lesson)||!current(token,isCurrent))return false;
    const {error}=await client.from('learner_generated_attempts').upsert(row,{onConflict:'user_id,lesson_id',ignoreDuplicates:true});
    if(!current(token,isCurrent))return false;
    if(error)throw error;
    return true;
  }
  async function syncCurriculumObjectiveProgress(client,state,token,isCurrent,lesson,evaluation){
    if(!current(token,isCurrent)||!lesson?.curriculum?.objectiveId)return false;
    const competencyId=lesson.curriculum.objectiveId;
    if(!await syncGeneratedLesson(client,token,isCurrent,lesson)||!current(token,isCurrent))return false;
    const {data,error}=await client.rpc('record_curriculum_evidence_v7',{p_objective:competencyId,p_lesson:lesson.id,p_score:evaluation.score,p_criterion:evaluation.criterionMet,p_eligible:evaluation.masteryEligible,p_basis:evaluation.basis});
    if(!current(token,isCurrent))return false;
    if(error)throw error;
    if(data)state.curriculumProgress=[...(state.curriculumProgress||[]).filter(r=>r.competency_id!==competencyId),data];
    return true;
  }

  async function syncProgress(client,state,allLessons,token,isCurrent,isValidLesson){
    if(!current(token,isCurrent))return false;
    const owner=token.owner,lessons=allLessons.filter(lesson=>lesson.generated&&isValidLesson(lesson));
    if(lessons.length){
      const {error}=await client.from('generated_lessons').upsert(lessons.map(lesson=>generatedRow(lesson,owner)),{onConflict:'id'});
      if(!current(token,isCurrent))return false;
      if(error)throw error;
    }
    // Preserve the existing latest-state write, but only if the initiating identity is still current.
    if(!current(token,isCurrent))return false;
    const {error}=await client.from('learner_profiles').upsert({
      user_id:owner,selected_level:state.selectedLevel,skill_score:state.skillScore,streak:state.streak,
      completed_ids:state.completedIds,last_practice_date:state.lastPracticeDate||null,updated_at:new Date().toISOString()
    },{onConflict:'user_id'});
    if(!current(token,isCurrent))return false;
    if(error)throw error;
    return true;
  }
  root.NahtiveCloudSync=Object.freeze({mergeProfile,restoreAssessmentEvidence,restoreCloud,generatedRow,syncGeneratedLesson,attemptRow,syncGeneratedAttempt,syncCurriculumObjectiveProgress,syncProgress});
})(globalThis);
