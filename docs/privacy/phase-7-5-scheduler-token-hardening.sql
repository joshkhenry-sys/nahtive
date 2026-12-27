-- Managed pg_net installations can grant SQL roles access to the temporary
-- HTTP queue even after REVOKE attempts. Use short-lived, one-use scheduler
-- tokens instead of placing a reusable Vault credential in that queue.
begin;
create table nahtive_deletion_private.scheduler_tokens (
 token_hash bytea primary key,
 expires_at timestamptz not null
);
alter table nahtive_deletion_private.scheduler_tokens enable row level security;
revoke all on nahtive_deletion_private.scheduler_tokens from public,anon,authenticated,service_role;
create or replace function nahtive_deletion_private.verify_worker_token(p_token text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if p_token is null or p_token !~ '^[a-f0-9]{64}$' then return false; end if;
 delete from nahtive_deletion_private.scheduler_tokens
 where token_hash=extensions.digest(p_token,'sha256') and expires_at>statement_timestamp();
 return found;
end $$;
revoke all on function nahtive_deletion_private.verify_worker_token(text) from public,anon,authenticated,service_role;
grant execute on function nahtive_deletion_private.verify_worker_token(text) to service_role;

create or replace function nahtive_deletion_private.invoke_worker()
returns bigint language plpgsql security definer set search_path='' as $$
declare token text;
begin
 if not nahtive_deletion_private.runtime_ready() then return null; end if;
 if not exists(select 1 from public.account_deletion_requests_v1) and not exists(select 1 from public.account_deletion_jobs_v1 where not needs_review and next_attempt_at<=statement_timestamp()) then return null; end if;
 delete from nahtive_deletion_private.scheduler_tokens where expires_at<=statement_timestamp();
 token:=encode(extensions.gen_random_bytes(32),'hex');
 insert into nahtive_deletion_private.scheduler_tokens(token_hash,expires_at) values(extensions.digest(token,'sha256'),statement_timestamp()+interval '3 minutes');
 return net.http_post(
  url:='https://vhjnjajxfvpxvvdfxzmo.supabase.co/functions/v1/account-deletion-worker',
  headers:=jsonb_build_object('Content-Type','application/json','x-nahtive-worker-token',token),
  body:='{}'::jsonb,timeout_milliseconds:=120000);
end $$;
revoke all on function nahtive_deletion_private.invoke_worker() from public,anon,authenticated,service_role;
commit;
