-- Candidate only. Do not install in production until native purchase verification,
-- store credentials, account binding and cross-source entitlement tests are ready.
-- Keep Stripe and Founder records untouched. This schema is not an entitlement grant.
begin;
create table public.native_store_products_v1 (
 provider text not null check(provider in ('apple','google')),
 environment text not null check(environment in ('sandbox','production')),
 product_id text not null check(length(product_id) between 1 and 128),
 enabled boolean not null default false,
 primary key(provider,environment,product_id)
);
create table public.native_store_memberships_v1 (
 provider text not null,
 environment text not null,
 product_id text not null,
 -- A keyed server hash of the provider's canonical subscription identifier.
 -- Never persist the raw App Store transaction or Google purchase token here.
 purchase_key text not null check(purchase_key ~ '^[a-f0-9]{64}$'),
 user_id uuid not null references auth.users(id) on delete cascade,
 status text not null check(status in ('active','expired','revoked','pending')),
 access_until timestamptz not null,
 observed_at timestamptz not null,
 primary key(provider,environment,purchase_key),
 foreign key(provider,environment,product_id) references public.native_store_products_v1(provider,environment,product_id)
);
create index native_store_membership_user_v1 on public.native_store_memberships_v1(user_id,environment,status,access_until);
alter table public.native_store_products_v1 enable row level security;
alter table public.native_store_memberships_v1 enable row level security;
revoke all on public.native_store_products_v1,public.native_store_memberships_v1 from public,anon,authenticated,service_role;
grant select on public.native_store_products_v1 to service_role;
grant select,insert,update on public.native_store_memberships_v1 to service_role;

-- Called only by a trusted server adapter AFTER authenticating the store's
-- current authoritative response and matching the provider account binding
-- to the signed-in Supabase user. Never expose this RPC to app users.
-- The observation timestamp must be captured at the start of the verified
-- server fetch, so late older work cannot overwrite a newer observation.
create function public.native_store_record_verified_v1(
 p_provider text,p_environment text,p_product text,p_purchase_key text,p_user uuid,
 p_status text,p_access_until timestamptz,p_observed_at timestamptz
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare prior public.native_store_memberships_v1;
begin
 if current_setting('transaction_isolation')<>'read committed' then return jsonb_build_object('ok',false,'code','unsupported_isolation'); end if;
 if p_user is null or p_provider is null or p_provider not in ('apple','google')
 or p_environment is null or p_environment not in ('sandbox','production') or p_product is null or length(p_product) not between 1 and 128
 or p_purchase_key is null or p_purchase_key !~ '^[a-f0-9]{64}$'
 or p_status is null or p_status not in ('active','expired','revoked','pending')
 or p_access_until is null or not isfinite(p_access_until) or p_observed_at is null or not isfinite(p_observed_at)
 or p_observed_at>clock_timestamp()+interval '10 seconds' then
  return jsonb_build_object('ok',false,'code','invalid_store_observation');
 end if;
 if not exists(select 1 from public.native_store_products_v1 p where p.provider=p_provider and p.environment=p_environment and p.product_id=p_product and p.enabled) then
  return jsonb_build_object('ok',false,'code','store_product_not_enabled');
 end if;
 -- Serialize observations of one purchase; the unique constraint independently
 -- prevents duplicate ownership. Never reassign a purchase on restore.
 perform pg_advisory_xact_lock(hashtextextended('nahtive_store_v1:'||p_provider||':'||p_environment||':'||p_purchase_key,0));
 select * into prior from public.native_store_memberships_v1 m where m.provider=p_provider and m.environment=p_environment and m.purchase_key=p_purchase_key for update;
 if found then
  if prior.user_id<>p_user or prior.product_id<>p_product then return jsonb_build_object('ok',false,'code','store_ownership_conflict'); end if;
  if prior.observed_at>p_observed_at then return jsonb_build_object('ok',false,'code','stale_store_observation'); end if;
  if prior.observed_at=p_observed_at then
   return jsonb_build_object('ok',prior.status=p_status and prior.access_until=p_access_until,'code','duplicate_store_observation');
  end if;
  update public.native_store_memberships_v1 m set status=p_status,access_until=p_access_until,observed_at=p_observed_at where m.provider=p_provider and m.environment=p_environment and m.purchase_key=p_purchase_key;
 else
  insert into public.native_store_memberships_v1(provider,environment,product_id,purchase_key,user_id,status,access_until,observed_at)
   values(p_provider,p_environment,p_product,p_purchase_key,p_user,p_status,p_access_until,p_observed_at);
 end if;
 return jsonb_build_object('ok',true,'code','verified_observation_recorded');
end $$;
-- This is intentionally separate from the Stripe-backed billing_entitlements.
-- Sandbox, disabled products, expired/pending/revoked records never qualify.
-- Phase 7.3 must integrate the production resolver across ALL Premium gates.
create function public.native_store_premium_active_v1(p_user uuid)
returns boolean language sql stable security invoker set search_path='' as $$
 select exists(select 1 from public.native_store_memberships_v1 m join public.native_store_products_v1 p using(provider,environment,product_id)
  where m.user_id=p_user and m.environment='production' and p.enabled and m.status='active' and m.access_until>statement_timestamp());
$$;
revoke all on function public.native_store_record_verified_v1(text,text,text,text,uuid,text,timestamptz,timestamptz),public.native_store_premium_active_v1(uuid) from public,anon,authenticated,service_role;
grant execute on function public.native_store_record_verified_v1(text,text,text,text,uuid,text,timestamptz,timestamptz),public.native_store_premium_active_v1(uuid) to service_role;
commit;
