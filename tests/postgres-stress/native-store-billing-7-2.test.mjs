import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {newLocalPostgres,installCandidate} from './local-postgres.mjs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const call=async(c,name,args=[])=> (await c.query('SELECT public.'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') AS result',args)).rows[0].result;
test('7.2 store observation candidate keeps ownership, sandbox, stale and unverified input isolated from existing membership',async()=>{
 const f=await newLocalPostgres();
 try{
  await installCandidate(f.admin);
  await f.admin.query(await readFile(new URL('../../docs/billing/phase-7-2-native-subscription-candidate.sql',import.meta.url),'utf8'));
  await f.admin.query('INSERT INTO auth.users SELECT unnest($1::uuid[])',[[id(1),id(2),id(3)]]);
  await f.admin.query("INSERT INTO public.billing_entitlements VALUES($1,true,'none'),($2,false,'active'),($3,false,'none')",[id(1),id(2),id(3)]);
  const c=await f.client('service_role'),a=await f.client('authenticated');
  const at=new Date(Date.now()-10000),later=new Date(at.getTime()+1000),expiry=new Date(Date.now()+86400000);
  const key='a'.repeat(64), args=['apple','production','premium.monthly',key,id(3),'active',expiry,at];
  const record=(...v)=>call(c,'native_store_record_verified_v1',v);
  const active=u=>call(c,'native_store_premium_active_v1',[id(u)]);
  assert.equal((await record(...args)).code,'store_product_not_enabled');
  await f.admin.query("INSERT INTO public.native_store_products_v1 VALUES('apple','production','premium.monthly',true),('apple','sandbox','premium.monthly',true),('google','production','premium.monthly',true)");
  assert.equal((await record(...args)).ok,true);assert.equal(await active(3),true);
  assert.equal((await record(...args)).code,'duplicate_store_observation');
  assert.equal((await record(...args.slice(0,4),id(2),...args.slice(5))).code,'store_ownership_conflict');
  assert.equal(await active(2),false);
  assert((await record('apple','sandbox','premium.monthly',key,id(1),'active',expiry,at)).ok);assert.equal(await active(1),false);
  assert((await record(...args.slice(0,5),'revoked',expiry,later)).ok);assert.equal(await active(3),false);
  assert.equal((await record(...args)).code,'stale_store_observation');
  assert((await record('google','production','premium.monthly','b'.repeat(64),id(3),'active',new Date(Date.now()-1000),at)).ok);assert.equal(await active(3),false);
  assert((await record('google','production','premium.monthly','c'.repeat(64),id(3),'pending',expiry,at)).ok);assert.equal(await active(3),false);
  assert((await record('google','production','premium.monthly','d'.repeat(64),id(3),'active',expiry,at)).ok);assert.equal(await active(3),true);
  await f.admin.query("UPDATE public.native_store_products_v1 SET enabled=false WHERE provider='google'");
  assert.equal(await active(3),false);
  await assert.rejects(call(a,'native_store_record_verified_v1',args),e=>e.code==='42501');
  await assert.rejects(call(a,'native_store_premium_active_v1',[id(3)]),e=>e.code==='42501');
  await assert.rejects(c.query('UPDATE public.native_store_products_v1 SET enabled=true'),e=>e.code==='42501');
  const {rows}=await f.admin.query('SELECT founder,subscription_status FROM public.billing_entitlements ORDER BY user_id');
  assert.deepEqual(rows,[{founder:true,subscription_status:'none'},{founder:false,subscription_status:'active'},{founder:false,subscription_status:'none'}]);
 }finally{await f.stop();}
});
