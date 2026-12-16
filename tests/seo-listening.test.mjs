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
 const fields={"[data-speak]":field(),"[data-stop]":field(),"[data-speed]":field("0.8"),".audio-status":field(),"[data-recording]":audio};
 return {audio,fields,querySelector:s=>fields[s]};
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
  assert.match(html,/AI-generated recordings/);
  assert.doesNotMatch(html,/available Spanish voice on your browser/);
 }
 assert.equal(urls.size,12);
 assert.doesNotMatch(lessonScript,/speechSynthesis|SpeechSynthesisUtterance/);
});
test("listening check reports incorrect and correct responses, tracks event name only",()=>{
 const {form,option,out,events}=setup();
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
