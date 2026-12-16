import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import vm from "node:vm";
const lessonScript=readFileSync(new URL("../seo-listening.js",import.meta.url),"utf8");
const practiceScript=readFileSync(new URL("../seo-library.js",import.meta.url),"utf8");
function field(value="") {
 return {value,textContent:"",disabled:false,dataset:{},listeners:{},addEventListener(name,fn){this.listeners[name]=fn;},fire(name){this.listeners[name]?.({preventDefault(){}});}};
}
function passage() {
 const audio={...field(),currentTime:0,playbackRate:1,preservesPitch:false,paused:true,playCalls:0,pauseCalls:0,
   play(){this.playCalls++;this.paused=false;this.fire("playing");return Promise.resolve();},
   pause(){this.pauseCalls++;this.paused=true;},load(){this.error=null;}};
 const fields={"[data-speak]":field(),"[data-stop]":field(),"[data-speed]":field("0.8"),".audio-status":field(),"[data-recording]":audio,".transcript":{...field(),hidden:true},".transcript-lock":field()};
 return {audio,fields,questions:[],querySelector:s=>fields[s],querySelectorAll(s){return s===".listening-question"?this.questions:[];}};
}
function setup() {
 const p=passage(),q=passage();
 const out=field(),option=field("0"),form=field(),events=[],window={};
 form.dataset={correct:"1",reason:"Explanation."};
 form.querySelector=s=>s===".feedback"?out:option;
 window.speechSynthesis={speak(){throw new Error("Device speech must never be used");}};
 window.nahtiveAnalytics={track:name=>events.push(name)};
 window.addEventListener=()=>{};
 const doc={querySelectorAll(s){return s===".listening-passage"?[p,q]:s===".listening-question"?[form]:[];}};
 vm.runInNewContext(lessonScript,{window,document:doc,setTimeout:()=>1,clearTimeout:()=>{}});
 return {p,q,events,form,out,option};
}
test("plays saved audio, preserves pitch, updates speed and never uses speech synthesis",()=>{
 const {p}=setup();
 p.fields["[data-speak]"].fire("click");
 assert.equal(p.audio.playCalls,1);assert.equal(p.audio.playbackRate,.8);
 assert.equal(p.audio.preservesPitch,true);
 assert.equal(p.audio.paused,false);
 assert.equal(p.fields["[data-stop]"].disabled,false);
 p.fields["[data-speed]"].value="1";p.fields["[data-speed]"].fire("change");
 assert.equal(p.audio.playbackRate,1);
 assert.match(p.fields[".audio-status"].textContent,/Playing Spanish audio/);
});
test("switching, stopping, replay and finishing",()=>{
 const {p,q}=setup();
 p.fields["[data-speak]"].fire("click");p.audio.currentTime=2;
 q.fields["[data-speak]"].fire("click");
 assert.equal(p.audio.paused,true);assert.equal(p.audio.currentTime,0);
 assert.equal(p.fields["[data-stop]"].disabled,true);
 assert.equal(p.fields[".transcript"].hidden,true);
 q.fields["[data-stop]"].fire("click");
 assert.equal(q.audio.paused,true);
 assert.match(q.fields[".audio-status"].textContent,/stopped/);
 q.fields["[data-speak]"].fire("click");q.audio.fire("ended");
 assert.match(q.fields[".audio-status"].textContent,/Finished/);
 assert.equal(q.fields["[data-speak]"].disabled,false);
});
test("playback errors restore controls and permit retry",async()=>{
 const {p}=setup();
 const play=p.audio.play;
 p.audio.play=()=>Promise.reject(Error("network error"));
 p.fields["[data-speak]"].fire("click");
 await Promise.resolve();
 assert.match(p.fields[".audio-status"].textContent,/couldn't start/);
 assert.equal(p.fields[".transcript"].hidden,false);
 assert.equal(p.fields["[data-speak]"].disabled,false);
 p.audio.play=play;
 p.fields["[data-speak]"].fire("click");
 p.audio.fire("waiting");assert.match(p.fields[".audio-status"].textContent,/Buffering/);
 p.audio.fire("playing");assert.match(p.fields[".audio-status"].textContent,/Playing/);
 p.audio.fire("error");assert.match(p.fields[".audio-status"].textContent,/temporarily unavailable/);
 assert.equal(p.fields["[data-speak]"].disabled,false);
});
test("all six lessons have two distinct versioned public MP3 recordings, disclose AI, and retain transcripts",()=>{
 const root=new URL("../resources/",import.meta.url);
 const lessons=readdirSync(root).filter(name=>/^spanish-[ab][12]-listening-/.test(name));
 assert.equal(lessons.length,6);
 const urls=new Set();
 for(const lesson of lessons){
  const html=readFileSync(new URL(lesson+"/index.html",root),"utf8");
  const matches=[...html.matchAll(/<audio data-recording preload="none" src="([^"]+)"><\/audio>/g)];
  assert.equal(matches.length,2);
  matches.forEach((m,i)=>{
   assert.equal(m[1],"https://vhjnjajxfvpxvvdfxzmo.supabase.co/storage/v1/object/public/public-listening-audio/"+lesson+"-"+(i+1)+"-v1.mp3");
   urls.add(m[1]);
  });
  assert.equal([...html.matchAll(/class="transcript-es"/g)].length,2);
  assert.equal([...html.matchAll(/<details class="transcript" hidden>/g)].length,2);
  assert.doesNotMatch(html,/<summary>Show answer<\/summary>/);
  assert.match(html,/AI-generated recordings/);
  assert.doesNotMatch(html,/available Spanish voice on your browser/);
 }
 assert.equal(urls.size,12);
 assert.doesNotMatch(lessonScript,/speechSynthesis|SpeechSynthesisUtterance/);
});
function practiceForm({listening=false,answer="hablé",passage=null}={}) {
 const input=field(),out=field(),button=field(),form=field();
 form.classList={contains:name=>name==="listening-question"&&listening};
 form.dataset=listening ? {correct:"1",solution:"Bogotá",reason:"Explanation."} : {answer,reason:"Use preterite."};
 form.querySelector=s=>s===".feedback"?out:s==='button[type="submit"]'?button:s==="details"?null:input;
 form.querySelectorAll=s=>s==="input"?[input]:[];
 form.closest=()=>passage;
 if(passage)passage.questions.push(form);
 return {form,input,out,button};
}
function initPractice(forms) {
 const events=[];
 const document={querySelectorAll:()=>forms.map(f=>f.form),querySelector:()=>null};
 vm.runInNewContext(practiceScript,{document,window:{nahtiveAnalytics:{track:name=>events.push(name)}}});
 return events;
}
test("typed practice withholds solution on first wrong or accent-only mistake; duplicate and blank attempts do not advance",()=>{
 const f=practiceForm(),events=initPractice([f]);
 f.input.value="  ";f.form.fire("submit");assert.equal(events.length,0);
 f.input.value="hable";f.form.fire("submit");
 assert.match(f.out.textContent,/Check the written accent/);assert.doesNotMatch(f.out.textContent,/hablé/);
 assert.equal(f.button.disabled,false);
 f.input.value=" HABLE ";f.form.fire("submit");assert.match(f.out.textContent,/different answer/);assert.equal(events.length,1);
 f.input.value="hablar";f.form.fire("submit");assert.equal(f.out.dataset.status,"review");assert.match(f.out.textContent,/Correct answer: hablé/);
 assert.equal(f.button.disabled,true);assert.equal(f.input.disabled,true);
 f.form.fire("submit");assert.equal(events.length,2);
});
test("correct first and second attempts give explanation without requiring a retry",()=>{
 const a=practiceForm(),b=practiceForm(),events=initPractice([a,b]);
 a.input.value="hablé";a.form.fire("submit");assert.match(a.out.textContent,/Correct! Use preterite/);
 b.input.value="hablar";b.form.fire("submit");assert.doesNotMatch(b.out.textContent,/hablé|Use preterite/);
 b.input.value="hablé";b.form.fire("submit");assert.match(b.out.textContent,/Correct on your second attempt/);
 assert.equal(b.form.dataset.resolved,"true");assert.equal(events.length,3);
});
test("listening transcript unlocks only after valid attempts at every question in its own passage",()=>{
 const p=passage(),q=passage(),a=practiceForm({listening:true,passage:p}),b=practiceForm({listening:true,passage:p}),c=practiceForm({listening:true,passage:p}),other=practiceForm({listening:true,passage:q});
 const events=initPractice([a,b,c,other]);
 a.form.fire("submit");assert.equal(a.form.dataset.attempted,undefined);
 a.input.value="0";a.form.fire("submit");assert.match(a.out.textContent,/Listen again/);assert.doesNotMatch(a.out.textContent,/Bogotá|Explanation/);
 a.form.fire("submit");assert.match(a.out.textContent,/different answer/);assert.equal(events.length,1);
 b.input.value="1";b.form.fire("submit");assert.equal(p.fields[".transcript"].hidden,true);
 assert.match(p.fields[".transcript-lock"].textContent,/2 of 3/);
 c.input.value="2";c.form.fire("submit");assert.equal(p.fields[".transcript"].hidden,false);
 assert.match(p.fields[".transcript-lock"].textContent,/Transcript unlocked/);assert.equal(q.fields[".transcript"].hidden,true);
 a.input.value="2";a.form.fire("submit");assert.match(a.out.textContent,/Correct answer: Bogotá — Explanation/);
 assert.equal(a.button.disabled,true);assert.equal(events.length,4);
});
function inlineScript(path) {
 const html=readFileSync(new URL("../"+path,import.meta.url),"utf8");
 return {html,code:html.match(/<script>([\s\S]*?)<\/script>/)[1]};
}
function mockElement(value="") {
 return {...field(value),hidden:false,children:[],open:false,
  replaceChildren(){this.children=[];},append(child){this.children.push(child);},focus(){},
  insertRow(){const row={insertCell(){const cell={textContent:""};return cell;}};this.children.push(row);return row;},
  click(){if(!this.disabled)this.onclick?.();}};
}
test("conjugation trainer hides its reference until a correct answer or two different errors",()=>{
 const {html,code}=inlineScript("spanish-conjugation-trainer/index.html");
 assert.match(html,/<details id="reference" hidden>/);
 const ids=Object.fromEntries(["verb","tense","prompt","answer","feedback","check","reference","table"].map(id=>[id,mockElement()]));
 ids.verb.value="hablar";ids.tense.value="0";
 const random=Object.create(Math);random.random=()=>0;
 vm.runInNewContext(code,{document:{getElementById:id=>ids[id]},Math:random});
 assert.equal(ids.reference.hidden,true);
 ids.answer.value="hablar";ids.check.click();assert.match(ids.feedback.textContent,/Try again/);assert.equal(ids.reference.hidden,true);
 ids.check.click();assert.match(ids.feedback.textContent,/different answer/);assert.equal(ids.reference.hidden,true);
 ids.answer.value="hablas";ids.check.click();assert.match(ids.feedback.textContent,/Model answer: hablo/);assert.equal(ids.reference.hidden,false);
 ids.check.click();assert.equal(ids.reference.hidden,true);assert.equal(ids.reference.open,false);
});
for(const [path,correct] of [["spanish-vocabulary-test/index.html","tomorrow"],["spanish-sentence-builder/index.html","Vivo en México."]]){
 test(path+" supports retry and retains first-attempt scoring",()=>{
  const {html,code}=inlineScript(path);
  assert.match(html,/First-attempt score/);
  const ids=Object.fromEntries(["answers","feedback","next","progress","count","question"].map(id=>[id,mockElement()]));
  vm.runInNewContext(code,{document:{getElementById:id=>ids[id],createElement:()=>mockElement()}});
  let opts=ids.answers.children;
  opts.find(o=>o.textContent!==correct).click();assert.match(ids.feedback.textContent,/Try another answer/);assert.equal(ids.next.hidden,true);
  assert.doesNotMatch(ids.feedback.textContent,new RegExp(correct.replace(/[.*+?^$\x7B\x7D()|[\]\\]/g,"\\$&")));
  opts.find(o=>o.textContent===correct).click();assert.match(ids.feedback.textContent,/Correct on your second attempt/);assert.equal(ids.next.hidden,false);
  ids.next.click();opts=ids.answers.children;opts[0].click();if(ids.next.hidden)opts.find(o=>!o.disabled).click();assert.equal(ids.next.hidden,false);
 });
}
