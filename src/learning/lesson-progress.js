/* Ñahtive synchronous stage transitions. Rendering, audio and service calls stay in the controller. */
(function (root) {
  'use strict';

  function selectListening(state,opt) {
    if (state.step1Submitted) return false;
    state.step1Answer = opt;
    return true;
  }
  function submitListening(state,bl) {
          state.step1Submitted = true;
          state.step1TranscriptUnlocked = true;
          state.step1Correct = String(state.step1Answer).normalize('NFC').trim() === String(bl.correct).normalize('NFC').trim();
  }
  function advanceListening(state) {
          state._step1Opts = null;
          state.step = 2;
  }
  function submitGrammar(state,pd,result,idx,graded) {
            state.step3Submitted=true;state.step3CorrectValue=pd.correct;
            state.labFeedback=result;state.labResults=state.labResults||[];state.labResults[idx]=graded.score;
            state.labFirstResults=state.labFirstResults||[];if(state.labFirstResults[idx]==null)state.labFirstResults[idx]=graded.score;
            state.step3Correct=graded.met;
  }
  function advanceGrammar(state,lesson,tasks,writingThreshold) {
          if((state.labIndex||0)+1<tasks.length){state.labIndex=(state.labIndex||0)+1;state.step3Answer=null;state.step3Submitted=false;state.step3Correct=false;state.step3CorrectValue=tasks[state.labIndex].correct;return;}
          state.step3Correct=(state.labResults||[]).length===tasks.length&&state.labResults.every(x=>x>=writingThreshold(lesson.level));
          state.step = 6;
  }
  function advanceReading(state,base) {
    if(!base){state.readingSubmitted=false;state.readingResults=[];state.step=4;return null;}
    const qs=[base,...base.additionalQuestions],i=state.readingIndex||0;
    if(!state.readingSubmitted){
      state.readingSubmitted=true;state.readingCorrect=state.readingAnswer===qs[i].correct;
      state.readingResults=state.readingResults||[];state.readingResults[i]=state.readingCorrect?100:0;
      return {index:i,score:state.readingResults[i]};
    }else if(i+1<qs.length){state.readingIndex=i+1;state.readingAnswer=null;state.readingSubmitted=false;}
    else{state.step=4;}
    return null;
  }
  root.NahtiveLessonProgress = Object.freeze({
    selectListening,
    submitListening,
    advanceListening,
    submitGrammar,
    advanceGrammar,
    advanceReading
  });
})(globalThis);
