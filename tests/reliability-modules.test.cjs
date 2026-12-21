'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..');
function load(file,namespace){
 const context=vm.createContext({atob,btoa});
 vm.runInContext(fs.readFileSync(path.join(root,file),'utf8'),context,{filename:file});
 return context[namespace];
}
const audio=load('src/audio/conversation-audio.js','NahtiveConversationAudio');
const language=load('src/learning/lesson-language.js','NahtiveLessonLanguage');
const pcm=(n,gain=.15)=>Float32Array.from({length:n},(_,i)=>Math.sin(i*.15)*gain);
const wave=buf=>Buffer.from(new Uint8Array(buf));
const plain=value=>JSON.parse(JSON.stringify(value));

test('audio and lesson modules have a frozen, DOM-independent public API',()=>{
 assert.ok(Object.isFrozen(audio));assert.ok(Object.isFrozen(language));
 assert.deepEqual(Object.keys(audio).sort(),['converseVad','converseVadSample','converseDecode','converseEncode','converseWav','converseNativeWav','converseRecordedSpeech'].sort());
 assert.deepEqual(Object.keys(language).sort(),['normalizeText','getPronunciationTarget','validListeningText'].sort());
 assert.notStrictEqual(audio.converseVad(),audio.converseVad());
});

test('WAV format is mono 16 kHz PCM, duration is bounded, and native round trip works',()=>{
 const b=wave(audio.converseWav(pcm(800000),48000));
 assert.equal(b.toString('ascii',0,4),'RIFF');assert.equal(b.readUInt32LE(24),16000);
 assert.equal(b.readUInt16LE(22),1);assert.equal(b.readUInt16LE(34),16);assert.equal(b.readUInt32LE(40),480000);
 const sample=audio.converseWav(pcm(16000),16000), encoded=audio.converseEncode(sample);
 assert.deepEqual(wave(audio.converseDecode(encoded)),wave(sample));
 const converted=wave(audio.converseNativeWav({wav:'data:audio/wav;base64,'+encoded}));
 assert.equal(converted.readUInt32LE(40),32000);
 assert.throws(()=>audio.converseWav(pcm(8000),0),/Invalid audio sample rate/);
});

test('quiet input is not silently boosted unless a turn was detected or sent',()=>{
 const quiet=pcm(16000,.003);
 assert.throws(()=>audio.converseWav(quiet,16000),/No clear microphone audio/);
 const boosted=wave(audio.converseWav(quiet,16000,true));
 let peak=0;for(let i=44;i<boosted.length;i+=2)peak=Math.max(peak,Math.abs(boosted.readInt16LE(i)));
 assert.ok(peak>=200&&peak<=800);
 assert.throws(()=>audio.converseWav(new Float32Array(16000),16000,true),/No clear microphone audio/);
});

test('recorded WAV detection ignores stationary audio and an isolated click, but detects sustained speech',()=>{
 let samples=pcm(16000,.02);
 assert.equal(audio.converseRecordedSpeech(audio.converseWav(samples,16000)),false);
 // One elevated 100 ms window must not count as speech.
 samples.set(pcm(1600,.15),4800);
 assert.equal(audio.converseRecordedSpeech(audio.converseWav(samples,16000)),false);
 samples.set(pcm(6400,.15),4800);
 assert.equal(audio.converseRecordedSpeech(audio.converseWav(samples,16000)),true);
});

test('pronunciation practice keeps a safe single phrase and excludes an entire dialogue',()=>{
 const single={chunkDrill:{shadowEs:'Me llamo Ana.',shadowEn:'My name is Ana.'},blindListening:{promptEs:'Hola, soy Ana.'}};
 assert.deepEqual(plain(language.getPronunciationTarget(single)),{es:'Me llamo Ana.',en:'My name is Ana.',isolated:false});
 const dialogue='— Hola, ¿cómo te llamas? — Me llamo Ana.';
 const mixed={blindListening:{promptEs:dialogue},chunkDrill:{shadowEs:dialogue,shadowEn:'— Hello, what is your name? — My name is Ana.',chunkEs:'Me llamo Ana.',meaningEn:'My name is Ana.'}};
 assert.deepEqual(plain(language.getPronunciationTarget(mixed)),{es:'Me llamo Ana.',en:'My name is Ana.',isolated:true});
 assert.deepEqual(plain(language.getPronunciationTarget(null)),{es:'',en:'',isolated:true});
});

test('language normalization and listening guard retain previous behavior',()=>{
 assert.equal(language.normalizeText('  ¡Mañána, SÍ!  '),'manana si');
 assert.equal(language.normalizeText(null),'');
 assert.equal(language.validListeningText('Listen to this dialogue.'),false);
 assert.equal(language.validListeningText('¿Cómo te llamas?'),false);
 assert.equal(language.validListeningText('Hola. Me llamo Ana.'),true);
 assert.equal(language.validListeningText(''),false);
});

test('all same-origin modules load synchronously before the application runtime',()=>{
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8'),app=html.indexOf('    const LEVELS = [');
 assert.ok(app>0);
 for(const url of ['/src/audio/conversation-audio.js','/src/audio/audio-lifecycle.js','/src/learning/lesson-language.js','/src/learning/lesson-grading.js','/src/learning/lesson-session.js','/src/learning/lesson-progress.js','/src/learning/lesson-view.js','/src/account/learner-storage.js','/src/account/cloud-sync.js']){
  const tag='<script src="'+url+'"></script>';
  assert.equal(html.split(tag).length,2);
  assert.ok(html.indexOf(tag)<app);
 }
});
