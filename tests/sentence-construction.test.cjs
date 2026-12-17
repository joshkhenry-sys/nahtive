const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {runtime,transform}=require('../mobile/install-sentence-construction.cjs');
let renders=0,audio=0,store=new Map();
const state={user:{id:'test-user'},personalizationEnabled:true,step:4};
const nodes={'lesson-primary-btn':{},'sentence-reset-response':{},'sentence-construction-feedback':{}};
const c=vm.createContext({state,localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},learnerStorageKey:k=>k+':'+state.user.id,shuffleArray:a=>[...a].reverse(),normalizeText:s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[¿?¡!.,;:()"'“”]/g,'').trim(),renderLessonStep:()=>{renders++},saveActiveSession(){},playNativeAudio:()=>{audio++},document:{getElementById:id=>nodes[id]},escapeHtml:s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')});
const code=runtime.toString(); vm.runInContext(code.slice(code.indexOf('{')+1,code.lastIndexOf('}')),c);
const make=(level='A1',target='Vivo en Denver.',id='l1')=>({id,level,assemble:{targetEs:target,promptEn:'Build the sentence: “I live in Denver.”',tiles:['Denver.','soy','en','Vivo','de']},patternDrill:{correct:'Vivo en Denver.',options:['Vivo en Denver.','Vive en Denver.']}});
const l=make();state.activeLesson=l;c.prepareAssembleTiles(l);
assert.equal(state.step4Mode,'bank');assert.equal(state.step4PoolTiles.length,6);assert(state.step4PoolTiles.some(t=>t.word==='soy'));assert(c.sentenceTileLabel('¿Dónde?')==='dónde');
const initial=c.sentenceFullDeck().map(t=>t.id).join(',');
const find=w=>state.step4PoolTiles.findIndex(t=>c.sentenceKey(t.word)===w);
c.pickPoolTile(find('soy'));c.checkSentenceTraining(l);assert(!state.step4Correct);assert.equal(audio,0);assert.equal(state.step4Attempts,1);c.resetStage4Tiles();assert.equal(c.sentenceFullDeck().map(t=>t.id).join(','),initial);assert.equal(state.step4Attempts,1);
for(const w of ['vivo','en','denver'])c.pickPoolTile(find(w));c.checkSentenceTraining(l);assert(state.step4Correct);assert.equal(audio,1);assert.equal(state.step4Attempts,2);
let restored={sentenceVersion:4,step4PoolTiles:state.step4PoolTiles,step4BuiltTiles:state.step4BuiltTiles,step4Mode:'bank',step4OriginalMode:'bank',step4Attempts:2,step4Checked:true,step4Correct:true};c.restoreSentenceTraining(restored,l);assert(state.step4Correct);assert.equal(state.step4Attempts,2);assert.equal(c.sentenceFullDeck().length,6);
assert(c.sentenceMatches('Estudio en casa después.',{targetEs:'Después, estudio en casa.'}));
assert(c.sentenceMatches('Yo vivo en Denver.',l.assemble));assert(!c.sentenceMatches('Vive en Denver.',l.assemble));assert(!c.sentenceMatches('Tengo veinte anos.',{targetEs:'Tengo veinte años.'}));assert(c.sentenceMatches('Resido en Denver.',{targetEs:l.assemble.targetEs,acceptedResponses:['Resido en Denver.']}));
for(const level of ['A1','A2','B1','B2','C1','C2']){
 const a=make(level,'Después, estudio en casa.',level);c.prepareAssembleTiles(a);assert.equal(state.step4Mode,['A1','A2'].includes(level)?'bank':level==='B1'?'guided':'independent');
 const card={},dock={},btn={};c.renderSentenceTraining(a,card,dock,btn);assert(card.innerHTML.includes('sentence-construction-training'));assert(btn.disabled);assert(card.innerHTML.includes(state.step4Mode==='bank'?'Word bank':'textarea'));
}
const advanced=make('C1','Vivo en Denver.','adv');state.activeLesson=advanced;state.step=4;c.prepareAssembleTiles(advanced);c.setSentenceTyped('Resido en Denver.');assert(!nodes['lesson-primary-btn'].disabled);assert(!nodes['sentence-reset-response'].disabled);c.checkSentenceTraining(advanced);assert(!state.step4Correct);c.revealSentenceModel();assert(state.step4HelpUsed&&state.step4ModelShown);c.continueSentenceAfterReview();assert.equal(state.step,5);assert(state.step4Reviewed&&!state.step4Correct);
const key='nahtive-sentence-training-v4:test-user';
store.set(key,JSON.stringify([0,1,2].map(i=>({lesson:'other'+i,target:'otro '+i,level:'A1',first:true,mode:'bank'}))));assert.equal(c.sentenceMode(l),'guided');
store.set(key,JSON.stringify([0,1,2].map(i=>({lesson:'other'+i,target:'otro '+i,level:'A1',first:true,mode:i<2?'guided':'bank'}))));assert.equal(c.sentenceMode(l),'independent');
store.set(key,JSON.stringify([{lesson:'other',target:'vives en madrid',level:'A1',first:false,mode:'bank',confusions:[['vives','vive']]}]));
const similar=make('A1','Vives en Lima.','new');assert(c.sentenceCandidates(similar).includes('vive'));
state.personalizationEnabled=false;assert.equal(c.sentenceMode(l),'bank');assert(!store.has(key));
console.log('Sentence construction regression tests passed.');
