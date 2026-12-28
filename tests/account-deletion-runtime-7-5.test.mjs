import test from 'node:test';
import assert from 'node:assert/strict';
import {createDeletionRuntime} from '../supabase/functions/_shared/account-deletion-runtime.mjs';
import {createDeletionDataReader} from '../supabase/functions/_shared/account-deletion-data.mjs';
const job={job_id:'00000000-0000-4000-8000-000000000001',user_id:'00000000-0000-4000-8000-000000000002',claim_token:'00000000-0000-4000-8000-000000000003'};
test('runtime defaults disabled and cannot be enabled without independent adapters',async()=>{
 assert.deepEqual(await createDeletionRuntime()(),{status:'disabled'});
 assert.throws(()=>createDeletionRuntime({enabled:true}),/release_evidence_required/);
});
test('inventory reader rejects wrong owner, changed schema, ambiguous counts and stale lease',async()=>{
 const valid={owner:job.user_id,jobId:job.job_id,schemaKnown:true,identityAbsent:true,requestExists:false,cascadeRows:0,residualRows:0,storageRows:0};
 let data=valid,owned=true,calls=0;
 const read=createDeletionDataReader({queue:{stillOwned:async()=>owned},db:{rpc:async(n,a)=>{calls++;assert.equal(n,'account_deletion_data_inventory_v1');assert.deepEqual(a,{p_job_id:job.job_id,p_claim:job.claim_token});return {data};}}});
 assert.equal((await read(job)).associatedDataRemoved,true);
 for(const patch of [{owner:job.job_id},{jobId:job.user_id},{schemaKnown:false},{cascadeRows:'0'},{residualRows:-1},{storageRows:null}]){
  data={...valid,...patch};assert.equal((await read(job)).known,false);
 }
 data={...valid,storageRows:1};assert.equal((await read(job)).associatedDataRemoved,false);
 data={...valid,residualRows:1};assert.equal((await read(job)).nonCascadeCleared,false);
 data=valid;owned=false;const before=calls;assert.equal((await read(job)).known,false);assert.equal(calls,before);
});
