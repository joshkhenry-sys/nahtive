import test from 'node:test';
import assert from 'node:assert/strict';
import {rankCredit,gate} from './bank-length-gate.mjs';
test('heuristic rank credit uses fair tie handling, all ranks total one',()=>{
 for(const q of [{options:['a','aa','aaa'],correct:'aa'},{options:['a','b','cc'],correct:'a'},{options:['a','b','c'],correct:'c'}]){
 assert.equal([0,1,2].reduce((n,i)=>n+rankCredit(q,s=>s.length,i),0),1);
 }
});
test('bank gate rejects systematic length shortcut and incomplete bank',()=>{
 const q={questionEn:'Which one?',contextEn:'Listen.',options:['a','bb','ccc'],correct:'ccc'};
 const rows=[{id:'1',level_code:'A1',lesson:{blindListening:q,reading:{...q,questionEn:'Other?',correct:'bb'}}}];
 assert.ok(gate(rows).failures.length>0);
});
