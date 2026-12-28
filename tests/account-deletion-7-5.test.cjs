const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const code=html.split('// BEGIN_ACCOUNT_DELETION_CLIENT_7_5')[1].split('// END_ACCOUNT_DELETION_CLIENT_7_5')[0];
const empty={available:true,pending:false,requested_at:null},receipt={available:true,pending:true,requested_at:'2026-12-22T21:00:00Z'};
function fixture(responses=[]){
  const elements=Object.fromEntries(['details','confirmation','phrase','submit','status','retry'].map(k=>[k,{open:false,hidden:false,disabled:false,style:{},value:'',textContent:''}]));
  const calls=[],state={user:{id:'user-a'}};
  const context=vm.createContext({state,document:{getElementById(id){return elements[id.replace('account-deletion-','')];}},
    sbClient:{async rpc(name,args){calls.push({name,args});const x=responses.shift();if(typeof x==='function')return x();if(!x)throw Error('unexpected call');return x;},functions:{async invoke(name,options){calls.push({name,args:options.body});const x=responses.shift();if(typeof x==='function')return x();if(!x)throw Error('unexpected call');return x;}}}});
  vm.runInContext(code,context);context.resetAccountDeletionOwner();
  async function open(){elements.details.open=true;await context.refreshAccountDeletion();}
  function type(s){elements.phrase.value=s;context.accountDeletionUpdateButton();}
  return{context,state,elements,calls,open,type};
}
test('account settings include explicit deletion and renewal information without stale Converse marketing',()=>{
  assert.match(html,/id="account-deletion-details"/);
  assert.match(html,/Type DELETE to confirm/);
  assert.match(html,/web subscription will be canceled immediately/);
  assert.match(html,/60 minutes of live Converse monthly/);
  assert.doesNotMatch(html,/40 live conversations daily/);
  assert.match(html,/resetAccountDeletionOwner\(\);\s*if\(state.user\)setTimeout\(refreshBillingEntitlement/);
});
test('request requires checked status and exact confirmation, then locks duplicate submissions',async()=>{
  const f=fixture([{data:empty},{data:receipt}]);
  await f.open();assert.equal(f.elements.submit.disabled,true);
  f.type('delete');assert.equal(f.elements.submit.disabled,true);await f.context.submitAccountDeletion();
  f.type('DELETE');assert.equal(f.elements.submit.disabled,false);
  await f.context.submitAccountDeletion();
  assert.equal(f.calls.length,2);assert.equal(f.calls[1].name,'account-deletion-request');assert.equal(f.calls[1].args.p_confirmation,'DELETE');assert.equal(f.calls[1].args.p_billing_consent,'delete-web-cancel-now-v1');
  assert.equal(f.elements.confirmation.hidden,true);
  assert.match(f.elements.status.textContent,/not yet been deleted/);
  await f.context.submitAccountDeletion();assert.equal(f.calls.length,2);
});
test('existing pending request is shown, cannot submit again',async()=>{
  const f=fixture([{data:receipt}]);await f.open();
  assert.equal(f.elements.confirmation.hidden,true);assert.match(f.elements.status.textContent,/Request received/);
  f.type('DELETE');await f.context.submitAccountDeletion();assert.equal(f.calls.length,1);
});
test('ambiguous failure shows retry and no false success',async()=>{
  const f=fixture([{data:empty},{error:Error('transient network failure')},{data:receipt}]);
  await f.open();f.type('DELETE');await f.context.submitAccountDeletion();
  assert.match(f.elements.status.textContent,/could not confirm/);assert.equal(f.elements.retry.hidden,false);
  await f.context.refreshAccountDeletion();assert.match(f.elements.status.textContent,/Request received/);
});
test('late receipt for different account or a closed settings panel cannot affect new UI',async()=>{
  let resolve;const deferred=new Promise(r=>resolve=r);const f=fixture([{data:empty},()=>deferred,{data:empty}]);await f.open();f.type('DELETE');
  const pending=f.context.submitAccountDeletion();
  f.state.user={id:'user-b'};f.context.resetAccountDeletionOwner();
  resolve({data:receipt});await pending;assert.doesNotMatch(f.elements.status.textContent,/Request received/);
  await f.open();assert.match(f.elements.status.textContent,/No pending request/);
  assert.equal(f.elements.phrase.value,'');
  f.context.closeAccountDeletion();assert.equal(f.elements.confirmation.hidden,true);
});
test('malformed or unavailable response fails closed',async()=>{
  const f=fixture([{data:{pending:true,requested_at:'bad'}}]);await f.open();
  assert.equal(f.elements.confirmation.hidden,true);assert.equal(f.elements.retry.hidden,false);
  await f.context.submitAccountDeletion();assert.equal(f.calls.length,1);
});

test('disabled or missing intake capability does not expose the submit form',async()=>{
  const f=fixture([{data:{available:false,pending:false,requested_at:null}}]);
  await f.open();f.type('DELETE');await f.context.submitAccountDeletion();
  assert.equal(f.elements.confirmation.hidden,true);assert.equal(f.elements.submit.disabled,true);
  assert.equal(f.calls.length,1);assert.match(f.elements.status.textContent,/not available/);
  const g=fixture([{data:{pending:false,requested_at:null}}]);
  await g.open();assert.equal(g.elements.confirmation.hidden,true);
});
