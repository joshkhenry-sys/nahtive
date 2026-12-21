'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
function section(a,b){const x=html.indexOf(a),y=html.indexOf(b,x);assert.ok(x>=0&&y>x,'lesson source boundaries changed');return html.slice(x,y)}
const source=section('    function renderLessonStep() {','    // NAHTIVE_PRONUNCIATION_PHASE4_V1')+'\n'+section('    async function handlePrimaryLessonAction() {','    function stopActiveSpeechRecognition()');
function harness(){
 const evidence=[],nodes={},opts=['María','Ana','José'];
 const node=()=>({classList:{remove(){},toggle(){},add(){}},style:{},dataset:{},parentElement:{setAttribute(){}},textContent:'',disabled:false});
 const stage=node();let buttons=[],markup='';
 Object.defineProperty(stage,'innerHTML',{get:()=>markup,set:value=>{markup=value;buttons=[...value.matchAll(/<button\b([^>]*\bdata-stage1-choice="(\d+)"[^>]*)>/g)].map(m=>{
   const attrs=m[1],index=Number(m[2]);return {dataset:{stage1Choice:m[2]},disabled:/\bdisabled\b/.test(attrs),pressed:/aria-pressed="true"/.test(attrs),answerState:/data-answer-state="([^"]+)"/.exec(attrs)?.[1],index,addEventListener(name,fn){if(name==='click')this.clickHandler=fn},click(){if(!this.disabled)this.clickHandler?.()}};
 })}});
 stage.querySelectorAll=selector=>{assert.equal(selector,'[data-stage1-choice]');return buttons};
 nodes['lesson-stage-card']=stage;
 const state={activeLesson:{id:'fixture',level:'A1',title:'Name',blindListening:{options:opts,correct:'Ana',contextEn:'Introductions',questionEn:'Name?',promptEs:'Me llamo Ana.',explanation:'She says Ana.'}},step:1,step1Submitted:false,step1TranscriptUnlocked:false,step1Answer:null};
 const c=vm.createContext({state,document:{getElementById:id=>nodes[id]??(nodes[id]=node())},phase4Reset(){},saveActiveSession(){},clearReflexTimer(){},stopActiveSpeechRecognition(){},lessonReading:()=>null,shuffleArray:a=>a.slice().reverse(),escapeHtml:s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;'),encodeArg:encodeURIComponent,normalizeText:s=>String(s).toLowerCase(),p6LessonCheck:(_lesson,kind,index,score)=>evidence.push({kind,index,score})});
 for(const file of ['lesson-language','lesson-grading','lesson-session','lesson-progress','lesson-view'])vm.runInContext(fs.readFileSync(path.join(__dirname,'..','src','learning',file+'.js'),'utf8'),c,{filename:file});
 vm.runInContext(source,c,{filename:'index.html lesson'});
 c.renderLessonStep();
 return{state,c,evidence,stage,nodes,button:label=>buttons.find(b=>state._step1Opts[b.index]===label),all:()=>buttons};
}
test('Stage 1 permits changing the answer before grading and locks only after submission',async()=>{
 const h=harness();assert.equal(h.all().length,3);h.button('María').click();assert.equal(h.state.step1Answer,'María');assert.equal(h.button('María').pressed,true);
 h.button('Ana').click();assert.equal(h.state.step1Answer,'Ana');assert.equal(h.button('María').pressed,false);assert.equal(h.button('Ana').pressed,true);
 await h.nodes['lesson-primary-btn'].onclick();assert.equal(h.state.step1Correct,true);assert.equal(h.button('Ana').answerState,'correct');assert.ok(h.all().every(b=>b.disabled));assert.equal(h.evidence[0].score,100);
 h.button('José').click();assert.equal(h.state.step1Answer,'Ana');
});
test('Stage 1 cannot grade an empty selection and records an incorrect submission once',async()=>{
 const h=harness();await h.nodes['lesson-primary-btn'].onclick();assert.equal(h.state.step1Submitted,false);assert.equal(h.evidence.length,0);
 h.button('José').click();await h.nodes['lesson-primary-btn'].onclick();assert.equal(h.state.step1Correct,false);assert.equal(h.button('José').answerState,'incorrect');assert.equal(h.button('Ana').answerState,'correct');assert.equal(h.evidence.length,1);assert.equal(h.evidence[0].score,0);
});
