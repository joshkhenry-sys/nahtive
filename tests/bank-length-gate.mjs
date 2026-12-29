// Run only in an authorized environment with private bank JSON. Reports counts,
// never lesson text or answer keys. Chance = 1/3, ties divided fairly.
import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
export const normalize=s=>String(s||'').normalize('NFC').toLocaleLowerCase('es').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
export function rankCredit(q,measure,rank){
 const sizes=q.options.map(measure),sorted=[...sizes].sort((a,b)=>a-b),chosen=sizes[q.options.indexOf(q.correct)];
 return chosen===sorted[rank]?1/sizes.filter(n=>n===chosen).length:0;
}
const measures={words:s=>normalize(s).split(' ').filter(Boolean).length,characters:s=>s.normalize('NFC').length};
export function gate(rows,limit=.4){
 const groups=[],failures=[];
 const levels={A1:[128,1],A2:[128,2],B1:[64,3],B2:[64,3],C1:[64,3],C2:[64,3]};
 if(rows.length!==512||new Set(rows.map(r=>r.id)).size!==512)failures.push('Unexpected bank size or duplicate ID');
 for(const [level,[count,readingCount]] of Object.entries(levels)){
 const lessons=rows.filter(r=>r.level_code===level).map(r=>r.lesson);
 if(lessons.length!==count)failures.push(level+' enrollment count');
 const l=[],r=[];
 for(const lesson of lessons){
 const qs=[lesson.blindListening,lesson.reading,...(lesson.reading.additionalQuestions||[])];
 if(qs.length!==readingCount+1)failures.push(level+' reading count');
 const seenQ=new Set(),seenA=new Set();
 for(const q of qs){
 if(!q.questionEn||!Array.isArray(q.options)||q.options.length!==3||!q.options.includes(q.correct)||new Set(q.options.map(normalize)).size!==3||q.options.some(s=>!normalize(s))||seenQ.has(normalize(q.questionEn))||seenA.has(normalize(q.correct)))failures.push(level+' invalid/duplicate item');
 const contains=(a,b)=>(' '+normalize(a)+' ').includes(' '+normalize(b)+' ');
 if(contains(q.questionEn,q.correct)||q===qs[0]&&contains(q.contextEn,q.correct))failures.push(level+' answer in prompt');
 seenQ.add(normalize(q.questionEn));seenA.add(normalize(q.correct));
 }
 l.push(qs[0]);r.push(...qs.slice(1));
 }
 for(const [skill,qs] of [['listening',l],['reading',r]])for(const [measure,fn] of Object.entries(measures))for(let rank=0;rank<3;rank++){
 const rate=qs.reduce((n,q)=>n+rankCredit(q,fn,rank),0)/qs.length;
 if(rate>limit+1e-12)failures.push(level+' '+skill+' '+measure+' '+rank);
 groups.push({level,skill,measure,rank:['shortest','middle','longest'][rank],n:qs.length,percent:Number((rate*100).toFixed(2))});
 }
 }
 return {lessons:rows.length,items:groups.filter(g=>g.measure==='words'&&g.rank==='shortest').reduce((n,g)=>n+g.n,0),checks:groups.length,maxPercent:Math.max(...groups.map(g=>g.percent)),threshold:limit*100,groups,failures};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const result=gate(JSON.parse(fs.readFileSync(process.argv[2],'utf8')));
 console.log(JSON.stringify(result,null,2));if(result.failures.length)process.exitCode=1;
}
