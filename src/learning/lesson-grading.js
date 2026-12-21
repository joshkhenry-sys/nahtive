/* Ñahtive grading policy and evidence calculations. Extracted from Phase 3.1; thresholds unchanged. */
(function (root) {
  'use strict';

    function phase1SpeakingEvidence(level,extended){
      if(!extended)return {turns:1,words:1,unique:1};
      return level==='A1'?{turns:1,words:1,unique:1}:level==='A2'?{turns:2,words:5,unique:3}:{turns:3,words:9,unique:4};
    }
    function phase1WritingKey(value){
      return String(value||'').normalize('NFC').toLocaleLowerCase('es').replace(/[¿?¡!.,;:()"“”]/g,'').replace(/\s+/g,' ').trim();
    }
function p7ModelMatch(answer,task){
 const targets=[task.correct,...(Array.isArray(task.acceptedResponses)?task.acceptedResponses:[])];
 return targets.some(t=>typeof t==='string'&&phase1WritingKey(t)&&phase1WritingKey(answer)===phase1WritingKey(t)) ||
   Boolean(task.missingWord&&phase1WritingKey(answer)===phase1WritingKey(task.missingWord));
}
function p7GrammarScore(result,level){
 if(!result||!['score','task','grammar','construction','spelling'].every(k=>typeof result[k]==='number'&&Number.isFinite(result[k])&&result[k]>=0&&result[k]<=100))throw Error('Assessment unavailable');
 const threshold=phase1WritingThreshold(level),met=result.task>=90&&result.score>=threshold;
 return {score:met?Math.round(result.score):Math.min(Math.round(result.score),threshold-1),met};
}
function p7GrammarFirst(state,lesson,languageLabTasks){
 const count=languageLabTasks(lesson).length,first=state.labFirstResults||[],help=state.p7GrammarHelp||[];
 const eligible=state.p7EvidenceVersion===7&&count>0&&first.length===count&&Array.from({length:count},(_,i)=>Number.isFinite(first[i])&&!help[i]).every(Boolean);
 const score=eligible?Math.round(first.reduce((a,b)=>a+b,0)/count):0;
 return {score,criterionMet:eligible&&first.every(n=>n>=phase1WritingThreshold(lesson.level)),masteryEligible:eligible};
}
function p7ObjectiveEvidence(state,lesson,languageLabTasks){
 const type=lesson?.curriculum?.objectiveType,threshold=Number(lesson?.curriculum?.masteryThreshold||80);
 if(type==='listening'){
  const eligible=state.p7EvidenceVersion===7&&state.step1Submitted&&!state.p7ListeningHelp;
  return {criterionMet:eligible&&!!state.step1Correct,score:eligible&&state.step1Correct?100:0,basis:'unaided_listening_first_response',masteryEligible:eligible};
 }
 if(type==='grammar')return {...p7GrammarFirst(state,lesson,languageLabTasks),basis:'grammar_first_response'};
 if(type==='lexis'){
  const eligible=state.p7EvidenceVersion===7&&state.step4OriginalMode==='independent'&&state.step4Mode==='independent'&&state.step4Attempts===1&&!state.step4HelpUsed&&!state.step4Reviewed;
  return {criterionMet:eligible&&state.step4Correct,score:eligible&&state.step4Correct?100:0,basis:'independent_lexical_retrieval',masteryEligible:eligible&&!!state.step4Correct};
 }
 const score=Math.round(Math.max(0,Math.min(100,Number(state.step5ScorePct)||0)));
 // A passed conversation is valid practice; a revealed model is assisted.
 const eligible=state.p7EvidenceVersion===7&&!state.p7SpeakingHelp&&state.p7SpeakingAttempts===1&&hasStage5Attempt(state);
 return {criterionMet:eligible&&score>=threshold&&!!state.step5Passed,score,basis:'first_unassisted_communication',masteryEligible:eligible};
}
function p7NewLessonBonus(state,isNew,lesson,languageLabTasks){
 return isNew?((state.step1Correct&&!state.p7ListeningHelp?4:1)+(p7GrammarFirst(state,lesson,languageLabTasks).criterionMet?4:1)+Math.round((Number(state.step5ScorePct)||0)/20)):0;
}
function p7ReadingOptions(lesson,index,options){
 const arr=[...options];let seed=2166136261;
 for(const c of String(lesson.id)+'|'+index){seed=Math.imul(seed^c.charCodeAt(0),16777619)>>>0;}
 for(let i=arr.length-1;i>0;i--){seed=(Math.imul(seed,1664525)+1013904223)>>>0;const j=seed%(i+1);[arr[i],arr[j]]=[arr[j],arr[i]];}
 return arr;
}
    function phase1WritingThreshold(level){return level==='A1'?80:level==='A2'?85:90;}
    function phase1ConversationResult(evaluation){
      const legacy=Math.round((Number(evaluation.taskCompletion||0)*.30+Number(evaluation.comprehensibility||0)*.25+Number(evaluation.turnTaking||0)*.20+Number(evaluation.languageControl||0)*.20+Number(evaluation.repairStrategy||0)*.05)*25);
      const eligible=Number(evaluation.taskCompletion)>=3&&Number(evaluation.comprehensibility)>=2;
      const reported=Number.isFinite(evaluation.score)?Math.max(0,Math.min(100,Math.round(evaluation.score))):legacy;
      const score=eligible?reported:Math.min(69,reported);
      const met=eligible&&score>=70&&evaluation.objectiveMet!==false;
      return {score,met};
    }
    function languageLabScore(answer,target){
      const a=root.NahtiveLessonLanguage.normalizeText(answer).split(/\s+/).filter(Boolean),b=root.NahtiveLessonLanguage.normalizeText(target).split(/\s+/).filter(Boolean);
      let row=Array.from({length:b.length+1},(_,i)=>i);
      for(let i=1;i<=a.length;i++){let next=[i];for(let j=1;j<=b.length;j++)next[j]=Math.min(next[j-1]+1,row[j]+1,row[j-1]+(a[i-1]===b[j-1]?0:1));row=next;}
      return Math.round(100*Math.max(0,1-row[b.length]/Math.max(a.length,b.length,1)));
    }
    function tokenEditDistance(expected, actual) {
      const rows = expected.length + 1;
      const cols = actual.length + 1;
      const dp = Array.from({ length: rows }, () => new Array(cols).fill(0));
      for (let r = 0; r < rows; r++) dp[r][0] = r;
      for (let c = 0; c < cols; c++) dp[0][c] = c;
      for (let r = 1; r < rows; r++) {
        for (let c = 1; c < cols; c++) {
          const cost = expected[r - 1] === actual[c - 1] ? 0 : 1;
          dp[r][c] = Math.min(
            dp[r - 1][c] + 1,
            dp[r][c - 1] + 1,
            dp[r - 1][c - 1] + cost
          );
        }
      }
      return dp[rows - 1][cols - 1];
    }
    function spokenResponseScore(spokenRaw, expectedText) {
      const expected = root.NahtiveLessonLanguage.normalizeText(expectedText).split(' ').filter(Boolean);
      const actual = root.NahtiveLessonLanguage.normalizeText(spokenRaw).split(' ').filter(Boolean);
      if (!expected.length || !actual.length) return 0;
      const distance = tokenEditDistance(expected, actual);
      return Math.max(0, Math.round((1 - distance / Math.max(expected.length, actual.length)) * 100));
    }
    function hasStage5Attempt(state) {
      const level = state.activeLesson?.level || state.selectedLevel || 'A1';
      const policy=phase1SpeakingEvidence(level,false);
      const requiredTurns=policy.turns;
      const turns = (state.liveConversation || []).filter(turn => turn && turn.speaker === 'You' && turn.source === 'microphone' && typeof turn.text === 'string' && turn.text.trim());
      const spokenWords = turns.map(turn => turn.text).join(' ').trim().split(/\s+/).filter(Boolean);
      const minimumWords=policy.words;
      return turns.length >= requiredTurns && spokenWords.length >= minimumWords;
    }
  root.NahtiveLessonGrading = Object.freeze({
    phase1SpeakingEvidence,
    phase1WritingKey,
    p7ModelMatch,
    p7GrammarScore,
    p7GrammarFirst,
    p7ObjectiveEvidence,
    p7NewLessonBonus,
    p7ReadingOptions,
    phase1WritingThreshold,
    phase1ConversationResult,
    languageLabScore,
    tokenEditDistance,
    spokenResponseScore,
    hasStage5Attempt
  });
})(globalThis);
