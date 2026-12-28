-- A dedicated 256-bit scheduler token is created inside Vault, never returned
-- or copied to source. Cron does not invoke the worker until all release gates
-- and the worker kill switch are enabled.
begin;
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;
grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;
-- Pending HTTP headers contain the narrow worker token. Do not expose them.
revoke all on table net.http_request_queue from public,anon,authenticated,service_role;
revoke all on table net._http_response from public,anon,authenticated,service_role;
do $$ begin
 if not exists(select 1 from vault.secrets where name='nahtive_account_deletion_cron_v1') then
  perform vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'),'nahtive_account_deletion_cron_v1','Dedicated account deletion scheduler credential');
 end if;
end $$;

create function nahtive_deletion_private.runtime_ready()
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.account_deletion_worker_policy_v1 where singleton and enabled)
 and exists(select 1 from nahtive_deletion_private.runtime_policy p where singleton and billing_admission_verified
 and native_store_disabled and provider_admissions_verified and retention_reviewed and retention_disclosed)
$$;
revoke all on function nahtive_deletion_private.runtime_ready() from public,anon,authenticated,service_role;
grant execute on function nahtive_deletion_private.runtime_ready() to service_role;
create function public.account_deletion_runtime_ready_v1()
returns boolean language sql stable security invoker set search_path='' as $$select nahtive_deletion_private.runtime_ready()$$;
revoke all on function public.account_deletion_runtime_ready_v1() from public,anon,authenticated,service_role;
grant execute on function public.account_deletion_runtime_ready_v1() to service_role;

create function nahtive_deletion_private.verify_worker_token(p_token text)
returns boolean language plpgsql security definer set search_path='' as $$
declare expected text;
begin
 if p_token is null or p_token !~ '^[a-f0-9]{64}$' then return false; end if;
 select decrypted_secret into expected from vault.decrypted_secrets where name='nahtive_account_deletion_cron_v1';
 return coalesce(extensions.digest(expected,'sha256')=extensions.digest(p_token,'sha256'),false);
end $$;
revoke all on function nahtive_deletion_private.verify_worker_token(text) from public,anon,authenticated,service_role;
grant execute on function nahtive_deletion_private.verify_worker_token(text) to service_role;
create function public.verify_account_deletion_worker_token_v1(p_token text)
returns boolean language sql security invoker set search_path='' as $$select nahtive_deletion_private.verify_worker_token(p_token)$$;
revoke all on function public.verify_account_deletion_worker_token_v1(text) from public,anon,authenticated,service_role;
grant execute on function public.verify_account_deletion_worker_token_v1(text) to service_role;

create function nahtive_deletion_private.invoke_worker()
returns bigint language plpgsql security definer set search_path='' as $$
declare token text;
begin
 if not nahtive_deletion_private.runtime_ready() then return null; end if;
 if not exists(select 1 from public.account_deletion_requests_v1) and not exists(select 1 from public.account_deletion_jobs_v1 where not needs_review and next_attempt_at<=statement_timestamp()) then return null; end if;
 select decrypted_secret into token from vault.decrypted_secrets where name='nahtive_account_deletion_cron_v1';
 if token is null then return null; end if;
 return net.http_post(
  url:='https://vhjnjajxfvpxvvdfxzmo.supabase.co/functions/v1/account-deletion-worker',
  headers:=jsonb_build_object('Content-Type','application/json','x-nahtive-worker-token',token),
  body:='{}'::jsonb,timeout_milliseconds:=120000);
end $$;
revoke all on function nahtive_deletion_private.invoke_worker() from public,anon,authenticated,service_role;
select cron.schedule('nahtive-account-deletion-worker-v1','*/5 * * * *','select nahtive_deletion_private.invoke_worker()');
commit;
