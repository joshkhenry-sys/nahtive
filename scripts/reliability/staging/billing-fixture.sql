-- Synthetic local-only baseline. Not a production migration, not production billing.
create table public.billing_entitlements (
  user_id uuid primary key references auth.users(id) on delete cascade,
  founder boolean not null default false,
  subscription_status text not null default 'none'
);
create table public.billing_daily_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  used integer not null,
  primary key (user_id,day)
);
alter table public.billing_entitlements enable row level security;
alter table public.billing_daily_usage enable row level security;
revoke all on public.billing_entitlements,public.billing_daily_usage from public,anon,authenticated,service_role;
grant select on public.billing_entitlements to service_role;
grant all on public.billing_daily_usage to service_role;
