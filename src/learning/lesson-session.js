/* Ñahtive lesson state serialization, initialization and restoration. Storage and UI stay in the controller. */
(function (root) {
  'use strict';

  function snapshot(state,speakingLimit) {
    return {
          lessonId: state.activeLesson.id,
          step: state.step, readingAnswer:state.readingAnswer,readingSubmitted:state.readingSubmitted,readingCorrect:state.readingCorrect,readingIndex:state.readingIndex||0,readingResults:state.readingResults||[],
          step1Answer: state.step1Answer,
          p7EvidenceVersion:state.p7EvidenceVersion||0,p7ListeningHelp:!!state.p7ListeningHelp,p7GrammarHelp:state.p7GrammarHelp||[],p7SpeakingHelp:!!state.p7SpeakingHelp,p7SpeakingAttempts:state.p7SpeakingAttempts||0,
          step1Submitted: state.step1Submitted,
          step1TranscriptUnlocked: state.step1TranscriptUnlocked,
          step1Correct: state.step1Correct,
          step2Listened: state.step2Listened,
          step2PhraseRevealed: state.step2PhraseRevealed,
          liveConversation: state.liveConversation,
          liveConversationEvaluation: state.liveConversationEvaluation,
          labIndex:state.labIndex||0,labResults:state.labResults||[],labFirstResults:state.labFirstResults||[],labFeedback:state.labFeedback||null,
          step3Answer: state.step3Answer,
          step3Submitted: state.step3Submitted,
          step3Correct: state.step3Correct,
          step3ShuffledOptions: state.step3ShuffledOptions,
          step3CorrectValue: state.step3CorrectValue,
          step4BuiltTiles: state.step4BuiltTiles,
          step4PoolTiles: state.step4PoolTiles,
          sentenceVersion:4,step4Mode:state.step4Mode,step4OriginalMode:state.step4OriginalMode,step4Typed:state.step4Typed,step4Checked:state.step4Checked,step4Correct:state.step4Correct,step4Attempts:state.step4Attempts,step4HelpUsed:state.step4HelpUsed,step4ModelShown:state.step4ModelShown,step4Reviewed:state.step4Reviewed,step4Confusions:state.step4Confusions,
          step5Passed: state.step5Passed,
          speakingAllowanceLimit:speakingLimit,step5RetrySession:state.step5RetrySession?{mode:'lesson',level:state.step5RetrySession.level,situation:state.step5RetrySession.situation,ready:false}:null,
          step5LiveTranscript: state.step5LiveTranscript,          step5ScorePct: state.step5ScorePct,
          step5FeedbackHtml: state.step5FeedbackHtml,
          step5CurveballRevealed: state.step5CurveballRevealed
        };
  }
  function restore(state,raw,found,activeOverride,shuffleArray,restoreSentenceTraining) {
        state.activeLesson = activeOverride?.id===found.id?activeOverride:found;
        state.speakingAllowanceLimit=raw.speakingAllowanceLimit?.owner===state.user?.id&&raw.speakingAllowanceLimit?.lessonId===found.id?raw.speakingAllowanceLimit:null;
        state.step = raw.step || 1;state.readingAnswer=raw.readingAnswer||null;state.readingSubmitted=Boolean(raw.readingSubmitted);state.readingCorrect=Boolean(raw.readingCorrect);state.readingIndex=Number(raw.readingIndex)||0;state.readingResults=Array.isArray(raw.readingResults)?raw.readingResults:[];
        state.step1Answer = raw.step1Answer || null;
        state.p7EvidenceVersion=raw.p7EvidenceVersion===7?7:0;state.p7ListeningHelp=raw.p7EvidenceVersion===7?!!raw.p7ListeningHelp:true;state.p7GrammarHelp=Array.isArray(raw.p7GrammarHelp)?raw.p7GrammarHelp:[];state.p7SpeakingHelp=raw.p7EvidenceVersion===7?!!raw.p7SpeakingHelp:true;state.p7SpeakingAttempts=Number(raw.p7SpeakingAttempts)||0;
        state.step1Submitted = Boolean(raw.step1Submitted);
        state.step1TranscriptUnlocked = Boolean(raw.step1TranscriptUnlocked);
        state.step1Correct = Boolean(raw.step1Correct);
        state.step2Listened = Boolean(raw.step2Listened);
        state.step2PhraseRevealed = Boolean(raw.step2PhraseRevealed);
        state.liveConversation = Array.isArray(raw.liveConversation) ? raw.liveConversation : [];
        state.liveConversationEvaluation = raw.liveConversationEvaluation || null;
        state.labIndex=raw.labIndex||0;state.labResults=raw.labResults||[];state.labFirstResults=raw.labFirstResults||[];state.labFeedback=raw.labFeedback||null;
        state.step3Answer = raw.step3Answer || null;
        state.step3Submitted = Boolean(raw.step3Submitted);
        state.step3Correct = Boolean(raw.step3Correct);
        state.step3ShuffledOptions = Array.isArray(raw.step3ShuffledOptions) && raw.step3ShuffledOptions.length
          ? raw.step3ShuffledOptions
          : shuffleArray(found.patternDrill.options);
        state.step3CorrectValue = raw.step3CorrectValue || found.patternDrill.correct;

        restoreSentenceTraining(raw,found);

        state.step5Passed = Boolean(raw.step5Passed && Array.isArray(raw.liveConversation) &&
          raw.liveConversation.some(turn => turn && turn.speaker === 'You' && turn.source === 'microphone'));
        state.step5LiveTranscript = raw.step5LiveTranscript || '';
        state.step5ScorePct = raw.step5ScorePct || 0;
        state.step5FeedbackHtml = raw.step5FeedbackHtml || '';
        state.step5RetrySession=raw.step5RetrySession?.mode==='lesson'&&state.liveConversation.some(t=>t.speaker==='You'&&t.source==='microphone')?{mode:'lesson',level:raw.step5RetrySession.level,situation:raw.step5RetrySession.situation,ready:false}:null;
        state.step5CurveballRevealed = Boolean(raw.step5CurveballRevealed);
        state.step5IsListening = false;

  }
  function reset(state,found,activeBlind,activePattern,isReplay,shuffleArray,prepareAssembleTiles) {
      state._step1Opts = shuffleArray(activeBlind.options);
      state.step = 1;
      state.readingAnswer=null;state.readingSubmitted=false;state.readingCorrect=false;state.readingIndex=0;state.readingResults=[];
      state.step1Answer = null;
      state.p7EvidenceVersion=isReplay?0:7;state.p7ListeningHelp=false;state.p7GrammarHelp=[];state.p7SpeakingHelp=false;state.p7SpeakingAttempts=0;
      state.step1Submitted = false;
      state.step1TranscriptUnlocked = false;
      state.step1Correct = false;
      state.step2Listened = false;
      state.step2PhraseRevealed = false;

      state.labIndex=0;state.labResults=[];state.labFirstResults=[];
      state.step3Answer = null;
      state.step3Submitted = false;
      state.step3Correct = false;
      state.step3ShuffledOptions = shuffleArray(activePattern.options);
      state.step3CorrectValue = activePattern.correct;
      state.step3TimerSeconds = 10;

      prepareAssembleTiles(found);

      state.step5Passed = false;
      state.step5IsListening = false;
      state.step5LiveTranscript = '';
      state.step5ScorePct = 0;
      state.step5FeedbackHtml = '';
      state.step5RetrySession = null;
      state.step5CurveballRevealed = false;
      state.liveConversation = [];
      state.liveConversationEvaluation = null;

  }
  function variant(found,completedIds,validListeningText) {
      const isReplay = completedIds.includes(found.id);
      const useVar = isReplay && Boolean(found.variation) && validListeningText(found.variation.blindPromptEs);

      const activeBlind = useVar ? {
        promptEs: found.variation.blindPromptEs,
        elisionNote: found.blindListening.elisionNote,
        contextEn: `Variation Drill · ${found.blindListening.contextEn}`,
        questionEn: found.variation.blindQuestionEn,
        options: found.variation.blindOptions,
        correct: found.variation.blindCorrect,
        explanation: found.blindListening.explanation
      } : found.blindListening;

      const activePattern = useVar ? {
        promptEn: found.patternDrill.promptEn,
        baseEs: found.variation.patternBaseEs,
        cueEn: found.variation.patternCueEn,
        options: found.variation.patternOptions,
        correct: found.variation.patternCorrect,
        explanation: found.patternDrill.explanation
      } : found.patternDrill;

      const activeOpi = useVar ? {
        situationEn: found.variation.opiSituationEn,
        targetEs: found.variation.opiTargetEs,
        hintEn: found.variation.opiHintEn
      } : found.opiScenario;

      return {isReplay,activeBlind,activePattern,activeOpi};
  }
  root.NahtiveLessonSession = Object.freeze({
    snapshot,
    restore,
    reset,
    variant
  });
})(globalThis);
