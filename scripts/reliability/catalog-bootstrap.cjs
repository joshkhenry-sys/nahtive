'use strict';
// Produces review-only SQL text for a narrow catalog shape. Never connects to a database.
// Refuses anything beyond simple, service-only ordinary tables; a person must review
// the resulting statements against the catalog and replay on an isolated empty database.
const ident=x=>{if(typeof x!=='string'||!/^[a-z_][a-z0-9_]*$/.test(x))throw Error('Unsupported catalog identifier');return '"'+x+'"';};
const qualified=x=>'public.'+ident(x);
const fragment=x=>{if(typeof x!=='string'||!x.trim()||/[;\x00]|--|\/\*/.test(x))throw Error('Unsupported SQL fragment');return x;};
const types=new Set(['uuid','text','smallint','integer','numeric(5,2)','boolean','text[]','jsonb','timestamp with time zone']);
const privileges=new Set(['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER','MAINTAIN']);
function buildCandidate(catalog,metadata){
  const tables=metadata.tableOptions;
  if(!Array.isArray(tables)||!tables.length||!Array.isArray(metadata.sequenceDependencies)||metadata.sequenceDependencies.length)throw Error('Unsupported table or sequence inventory');
  const result=['-- REVIEW ONLY. Historical schema reconstruction candidate, NOT a Supabase migration.',
    '-- Do not execute on production. Requires a disposable PostgreSQL 17 / Supabase fixture.',
    '-- Do not apply unless the complete schema, privileges and dependency order are reviewed.',
    'BEGIN;','SET LOCAL search_path = pg_catalog, public;'];
  const tableNames=new Set();
  for(const table of [...tables].sort((a,b)=>a.relation.localeCompare(b.relation))){
    const name=table.relation,target=qualified(name);
    if(tableNames.has(name)||table.kind!=='r'||table.persistence!=='p'||table.is_partition||table.options!==null||table.access_method!=='heap'||table.owner!=='postgres'||table.rls!==true||table.force_rls!==false||table.inheritance_count!==0)throw Error('Unsupported table options: '+name);
    tableNames.add(name);
    const rel=catalog.relations.find(x=>x.name===name);
    if(!rel||rel.rls_enabled!==true||rel.force_rls!==false||rel.anon_select||rel.authenticated_select||rel.policies!==0)throw Error('Unsafe or incomplete RLS evidence: '+name);
    if(catalog.policies.some(p=>p.relation===name)||catalog.triggers.some(t=>t.relation===name))throw Error('Policies or triggers require manual reconstruction: '+name);
    const columns=metadata.columnDefinitions.filter(x=>x.relation===name).sort((a,b)=>a.ordinal-b.ordinal),seen=new Set();
    if(!columns.length)throw Error('No columns: '+name);
    const statements=columns.map((c,i)=>{
      if(c.ordinal!==i+1||seen.has(c.name)||!types.has(c.type)||typeof c.not_null!=='boolean'||c.identity!==''||c.generated!==''||c.custom_collation!==null||c.column_acl)throw Error('Unsupported column shape: '+name);
      seen.add(c.name);
      return '  '+ident(c.name)+' '+c.type+(c.default_expression!==null?' DEFAULT '+fragment(c.default_expression):'')+(c.not_null?' NOT NULL':'');
    });
    const constraints=catalog.constraints.filter(c=>c.relation===name),conNames=new Set();
    for(const c of constraints){
      if(conNames.has(c.name)||!['p','u','c','f'].includes(c.type))throw Error('Unsupported constraint: '+name);
      conNames.add(c.name);
      const sql=fragment(c.definition);
      const prefix={p:'PRIMARY KEY (',u:'UNIQUE (',c:'CHECK (',f:'FOREIGN KEY ('}[c.type];
      if(!sql.startsWith(prefix)||c.type==='f'&&!/ REFERENCES auth\.users\(id\)(?: ON DELETE CASCADE)?$/.test(sql))throw Error('Foreign-key or constraint dependency requires manual review: '+name);
      statements.push('  CONSTRAINT '+ident(c.name)+' '+sql);
    }
    result.push('CREATE TABLE '+target+' (\n'+statements.join(',\n')+'\n);');
    result.push('ALTER TABLE '+target+' OWNER TO postgres;','ALTER TABLE '+target+' ENABLE ROW LEVEL SECURITY;');
    const indexes=catalog.indexes.filter(x=>x.relation===name);
    for(const idx of indexes){
      const backed=constraints.find(c=>c.name===idx.name&&['p','u'].includes(c.type));
      if(idx.is_valid!==true)throw Error('Invalid index requires review: '+idx.name);
      if(backed){if(!idx.is_unique)throw Error('Constraint index mismatch');continue;}
      ident(idx.name);
      const sql=fragment(idx.definition);
      if(!sql.startsWith('CREATE INDEX '+idx.name+' ON public.'+name+' USING ')&&!sql.startsWith('CREATE UNIQUE INDEX '+idx.name+' ON public.'+name+' USING '))throw Error('Unsupported index definition: '+idx.name);
      result.push(sql+';');
    }
    const grants=metadata.grants.filter(x=>x.relation===name),byRole=new Map();
    for(const g of grants){
      if(!['postgres','service_role'].includes(g.grantee)||g.grantor!=='postgres'||g.grantable!==false||!privileges.has(g.privilege))throw Error('Unexpected grant: '+name);
      if(!byRole.has(g.grantee))byRole.set(g.grantee,new Set());
      byRole.get(g.grantee).add(g.privilege);
    }
    if(!byRole.has('postgres')||!byRole.has('service_role'))throw Error('Incomplete service-only grant evidence: '+name);
    // Remove broad defaults in a fresh fixture before applying the recorded explicit grants.
    result.push('REVOKE ALL PRIVILEGES ON TABLE '+target+' FROM PUBLIC, anon, authenticated, service_role;');
    for(const [role,grants] of [...byRole.entries()].sort((a,b)=>a[0].localeCompare(b[0])))result.push('GRANT '+[...grants].sort().join(', ')+' ON TABLE '+target+' TO '+ident(role)+';');
    result.push('');
  }
  result.push('COMMIT;','-- Independently verify catalog parity, including effective grants from role memberships.','');
  return result.join('\n');
}
module.exports={buildCandidate};
