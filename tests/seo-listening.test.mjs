import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const lessonScript=readFileSync(new URL("../seo-listening.js",import.meta.url),"utf8");
const practiceScript=readFileSync(new URL("../seo-library.js",import.meta.url),"utf8");
function field(value="") {
 return {value,textContent:"",disabled:false,dataset:{},listeners:{},addEventListener(name,fn){this.listeners[name]=fn;},fire(name){this.listeners[name]?.({preventDefault(){}});}};
}
function passage(text) {
 const fields={"[data-speak]":field(),"[data-stop]":field(),"[data-speed]":field("0.8"),".audio-status":field(),".transcript-es":{textContent:text}};
 return {fields,querySelector:s=>fields[s]};
}
function setup(voices) {
 const p=passage("Hola, me llamo Lucía."),q=passage("Soy de Colombia.");
 const out=field(),option=field("0"),form=field();
 form.dataset={correct:"1",reason:"Explanation."};
 form.querySelector=s=>s===".feedback"?out:option;
 const played=[],events=[],window={};
 const synth={getVoices:()=>voices, cancel(){},speak(u){played.push(u);u.onstart?.();}};
 window.speechSynthesis=synth;
 window.SpeechSynthesisUtterance=function(text){this.text=text;};
 window.nahtiveAnalytics={track:name=>events.push(name)};
 window.addEventListener=()=>{};
 const doc={querySelectorAll(s){return s===".listening-passage"?[p,q]:s===".listening-question"?[form]:[];}};
 vm.runInNewContext(lessonScript,{window,document:doc,setTimeout:()=>1,clearTimeout:()=>{}});
 return {p,q,played,events,form,out,option};
}
test("uses Spanish only; never falls back to an English voice",()=>{
 const {p,played}=setup([{lang:"en-US",localService:true}]);
 p.fields["[data-speak]"].fire("click");
 assert.equal(played.length,0);
 assert.match(p.fields[".audio-status"].textContent,/No Spanish voice/);
});
test("Spanish selection, speed, switching, stopping, finish and no transcript auto-reveal",()=>{
 const {p,q,played}=setup([{lang:"en-US",localService:true},{lang:"es-ES",localService:true},{lang:"es-CO",localService:true}]);
 p.fields["[data-speak]"].fire("click");
 assert.equal(played[0].lang,"es-CO");assert.equal(played[0].rate,0.8);
 assert.equal(played[0].text,"Hola, me llamo Lucía.");
 assert.equal(p.fields["[data-stop]"].disabled,false);
 q.fields["[data-speak]"].fire("click");
 assert.equal(played[1].text,"Soy de Colombia.");
 assert.equal(p.fields["[data-stop]"].disabled,true);
 q.fields["[data-stop]"].fire("click");
 assert.match(q.fields[".audio-status"].textContent,/stopped/);
 q.fields["[data-speak]"].fire("click");played[2].onend();
 assert.match(q.fields[".audio-status"].textContent,/Finished/);
});
test("listening check reports incorrect and correct responses, tracks event name only",()=>{
 const {form,option,out,events}=setup([]);
 form.fire("submit");assert.equal(out.dataset.status,"retry");
 option.value="1";form.fire("submit");assert.equal(out.dataset.status,"correct");
 assert.deepEqual(events,["practice_answer_checked","practice_answer_checked"]);
});
test("existing text practice script recognizes correct and accent-sensitive answers",()=>{
 const input=field("hable"),out=field(),form=field(),events=[];
 form.dataset={answer:"hablé",reason:"Use preterite."};
 form.querySelector=s=>s==="input"?input:out;
 const document={querySelectorAll:()=>[form],querySelector:()=>null};
 vm.runInNewContext(practiceScript,{document,window:{nahtiveAnalytics:{track:name=>events.push(name)}}});
 form.fire("submit");assert.match(out.textContent,/Check the written accent/);
 input.value="hablé";form.fire("submit");assert.equal(out.dataset.status,"correct");
 input.value="wrong";form.fire("submit");assert.equal(out.dataset.status,"retry");
 assert.equal(events.length,3);
});
