'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const MARK='NAHTIVE_CURRICULUM_PHASE1_V1';
function one(s,a,b,label){const n=s.split(a).length-1;if(n!==1)throw Error(label+': expected one anchor, found '+n+'. No changes written.');return s.replace(a,()=>b);}
const HELPERS=String.raw`
    // NAHTIVE_CURRICULUM_PHASE1_V1 — objective-based lesson grading and preserved Spanish spelling.
    function phase1SpeakingEvidence(level,extended){
      if(!extended)return {turns:1,words:1,unique:1};
      return level==='A1'?{turns:1,words:1,unique:1}:level==='A2'?{turns:2,words:5,unique:3}:{turns:3,words:9,unique:4};
    }
    function phase1WritingKey(value){
      return String(value||'').normalize('NFC').toLocaleLowerCase('es').replace(/[¿?¡!.,;:()"“”]/g,'').replace(/\s+/g,' ').trim();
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
`;
function transform(src){
 if(src.includes(MARK))return src;
 let s=one(src,'    function normalizeText(str) {',HELPERS+'\n    function normalizeText(str) {','phase1 helpers');
 s=one(s,"const level = state.selectedLevel || lesson?.level || 'A1';","const level = practiceMode ? (state.selectedLevel || 'A1') : (lesson?.level || state.selectedLevel || 'A1');",'active lesson level');
 s=one(s,"const learnerLevel=state.selectedLevel||lesson.level||'A1';","const learnerLevel=lesson.level||state.selectedLevel||'A1';",'guided task level');
 s=one(s,"const requiredTurns = level === 'A1' ? 1 : level === 'A2' ? 2 : 3;\n      const scenario =","const policy=phase1SpeakingEvidence(level,practiceMode);\n      const requiredTurns=policy.turns;\n      const scenario =",'end evidence policy');
 s=one(s,"const minWords = level === 'A1' ? 1 : level === 'A2' ? 5 : 9;\n      const minUniqueWords = level === 'A1' ? 1 : level === 'A2' ? 3 : 4;","const minWords=policy.words;\n      const minUniqueWords=policy.unique;",'lesson evidence gate');
 s=one(s,"mode: assessmentMode?'lesson_assessment':practiceMode ? 'open_practice' : 'lesson_assessment'","mode: assessmentMode?'cumulative_assessment':practiceMode ? 'open_practice' : 'lesson_assessment'",'assessment mode');
 s=one(s,"const score = Math.round((Number(evaluation.taskCompletion||0)*0.30 + Number(evaluation.comprehensibility||0)*0.25 + Number(evaluation.turnTaking||0)*0.20 + Number(evaluation.languageControl||0)*0.20 + Number(evaluation.repairStrategy||0)*0.05) * 25);","const {score,met:objectiveMet}=phase1ConversationResult(evaluation);",'server rubric');
 s=one(s,"(score >= 70 ? 'Conversation objective met' : 'Keep building this skill')","(objectiveMet ? 'Conversation objective met' : 'Keep building this skill')",'feedback heading');
 s=one(s,'state.step5ScorePct = score; state.step5Passed = score >= 70;','state.step5ScorePct = score; state.step5Passed = objectiveMet;','passing objective');
 s=one(s,"'Please have a longer conversation with at least ' + requiredTurns + ' spoken turns.'","(practiceMode?'Keep speaking so there is enough evidence to review the exchange.':'The recorded exchange did not provide enough evidence of this task. Try the task again.')",'insufficient evidence text');
 s=one(s,"const message = 'Not enough spoken conversation yet. Use your microphone for at least ' + requiredTurns + ' turns and say a few complete thoughts. Typed text does not count.';","const message = practiceMode?'Not enough spoken conversation yet. Use your microphone and respond to the partner. Typed text does not count.':'No usable spoken response was captured. Check the microphone and try again. A short relevant answer can be enough for this lesson.';",'microphone feedback');
 s=one(s,"const level = state.selectedLevel || state.activeLesson?.level || 'A1';\n      const requiredTurns = level === 'A1' ? 1 : level === 'A2' ? 2 : 3;","const level = state.activeLesson?.level || state.selectedLevel || 'A1';\n      const policy=phase1SpeakingEvidence(level,false);\n      const requiredTurns=policy.turns;",'saved lesson evidence');
 s=one(s,"const minimumWords = level === 'A1' ? 1 : level === 'A2' ? 5 : 9;","const minimumWords=policy.words;",'saved speaking words');
 s=one(s,"if(pd.missingWord&&normalizeText(answer)===normalizeText(pd.missingWord)||normalizeText(answer)===normalizeText(pd.correct)){","if((pd.missingWord&&phase1WritingKey(answer)===phase1WritingKey(pd.missingWord))||phase1WritingKey(answer)===phase1WritingKey(pd.correct)){",'Spanish exact-match spelling');
 s=one(s,'state.labFeedback=result;state.labResults=state.labResults||[];state.labResults[idx]=result.score;','state.labFeedback=result;state.labResults=state.labResults||[];state.labResults[idx]=result.task>=90?result.score:Math.min(result.score,79);','task gate for recorded lab score');
 s=one(s,'state.step3Correct=result.score>=90&&result.task>=90;','state.step3Correct=result.score>=phase1WritingThreshold(lesson.level)&&result.task>=90;','level-based writing threshold');
 s=one(s,'state.labResults.every(x=>x>=90)','state.labResults.every(x=>x>=phase1WritingThreshold(lesson.level))','consistent writing completion');
 // The first guided A2 task uses a familiar taught frame; no new UI or extra paid call.
 s=one(s,"A2:'Simple routine exchanges, familiar vocabulary, short linked sentences, common past or future expressions only when taught. One question at a time; accept natural variants.',","A2:'Bridge from A1: reuse familiar sentence frames and one new communication move. Simple routine exchanges, familiar vocabulary, short linked sentences, common past or future expressions only when taught. One question at a time; accept natural variants.',",'A2 course guidance');
 return s;
}
function validate(html){let count=0;for(const [,attrs,code] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){if(!/\bsrc=|type=["'](?:module|application\/ld\+json|application\/json)/i.test(attrs)){new vm.Script(code);count++;}}if(!count)throw Error('No inline scripts validated');}
function install(root){const f=path.join(root,'www/index.html');const src=fs.readFileSync(f,'utf8'),out=transform(src);validate(out);if(src===out){console.log('Curriculum Phase 1 already installed.');return;}const backup=path.join(root,'.nahtive-curriculum-phase1-backup','www/index.html');fs.mkdirSync(path.dirname(backup),{recursive:true});if(!fs.existsSync(backup))fs.copyFileSync(f,backup);fs.writeFileSync(f+'.tmp',out);fs.renameSync(f+'.tmp',f);console.log('Curriculum Phase 1 installed. Existing lessons, membership limits, logins, and native audio setup preserved. Run npx cap copy and rebuild. Backup: '+backup);}
if(require.main===module)install(process.cwd());
module.exports={transform,validate,HELPERS};
