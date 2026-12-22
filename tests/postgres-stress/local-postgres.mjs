// Always starts its own empty disposable cluster. Never accepts an existing
// database URL or reads production credentials. Loopback-only listener,
// random port and SCRAM password; no Unix sockets or remote listener.
import {mkdtemp,rm,writeFile,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {randomBytes} from 'node:crypto';
import net from 'node:net';
import pg from 'pg';
const run=promisify(execFile);
export async function newLocalPostgres(){
 const root=await mkdtemp(join(tmpdir(),'nahtive-pg-'));
 const data=join(root,'data'),pwfile=join(root,'password'),log=join(root,'postgres.log');
 const password=randomBytes(32).toString('hex'),listener=net.createServer();
 await new Promise((r,j)=>{listener.once('error',j);listener.listen(0,'127.0.0.1',r);});
 const port=listener.address().port;await new Promise(r=>listener.close(r));
 const bin=process.env.NAHTIVE_TEST_PG_BIN?resolve(process.env.NAHTIVE_TEST_PG_BIN):null;
 const binary=name=>bin?join(bin,name):name;
 let attempted=false;
 const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!k.startsWith('PG')));
 const command=(name,args)=>run(binary(name),args,{env,timeout:30000,maxBuffer:1048576});
 const cfg={host:'127.0.0.1',port,user:'nahtive_fixture',database:'postgres',password,ssl:false,options:'',connectionTimeoutMillis:4000,statement_timeout:12000,query_timeout:15000};
 const connections=new Set();
 async function client(role){
  const c=new pg.Client(cfg);await c.connect();connections.add(c);
  try{if(role){if(!['anon','authenticated','service_role'].includes(role))throw Error('invalid_role');await c.query('SET ROLE '+role);}return c;}catch(e){await close(c);throw e;}
 }
 async function close(c){connections.delete(c);await c.end();}
 async function stop(){
  await Promise.allSettled([...connections].map(c=>close(c)));
  if(attempted){
   let running=true;
   try{await command('pg_ctl',['-D',data,'status']);}catch(e){if(e.code===3)running=false;else throw Error('fixture status unavailable; temporary directory retained');}
   if(running)await command('pg_ctl',['-D',data,'-m','immediate','-w','stop']);
  }
  await rm(root,{recursive:true,force:true});
 }
 try{
  await writeFile(pwfile,password+'\n',{mode:0o600});
  await command('initdb',['-D',data,'-U','nahtive_fixture','--auth-host=scram-sha-256','--auth-local=reject','--pwfile='+pwfile,'--no-locale','--encoding=UTF8']);
  await rm(pwfile);
  attempted=true;
  await command('pg_ctl',['-D',data,'-l',log,'-o',"-c listen_addresses=127.0.0.1 -c unix_socket_directories='' -c port="+port+" -c max_connections=64 -c fsync=off -c synchronous_commit=off -c full_page_writes=off",'-w','start']);
  const admin=await client();
  const {rows:[r]}=await admin.query("select current_setting('server_version') as version,current_setting('default_transaction_isolation') as isolation,host(inet_server_addr()) as address,current_setting('data_directory') as directory");
  if(r.address!=='127.0.0.1'||r.directory!==data||r.isolation!=='read committed')throw Error('unexpected fixture connection');
  return{admin,client,close,stop,version:r.version};
 }catch(e){try{await stop();}catch{}throw e;}
}
export async function installCandidate(admin,{hardening=true}={}){
 await admin.query(`
 CREATE ROLE anon NOLOGIN NOBYPASSRLS;
 CREATE ROLE authenticated NOLOGIN NOBYPASSRLS;
 CREATE ROLE service_role NOLOGIN BYPASSRLS;
 GRANT USAGE ON SCHEMA public TO anon,authenticated,service_role;
 CREATE SCHEMA auth;
 CREATE TABLE auth.users(id uuid PRIMARY KEY);
 CREATE TABLE public.billing_entitlements(user_id uuid PRIMARY KEY,founder boolean NOT NULL DEFAULT false,subscription_status text NOT NULL);
 GRANT SELECT (user_id,founder,subscription_status) ON public.billing_entitlements TO service_role;
 `);
 for(const path of ['../../supabase/migrations/20261221202800_converse_live_pilot_edge_budget.sql','../../docs/reliability/phase-6-3-subscriber-budget-candidate.sql','../../docs/reliability/phase-6-5-concurrent-budget-candidate.sql','../../docs/reliability/phase-6-6-operations-candidate.sql',...(hardening?['../../docs/reliability/phase-6-7-isolation-candidate.sql']:[])]){
  await admin.query(await readFile(new URL(path,import.meta.url),'utf8'));
 }
}
