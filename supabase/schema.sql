-- NECalcul8r commercial access foundation.
-- Run this in Supabase SQL editor before enabling VITE_SUPABASE_URL/VITE_SUPABASE_ANON_KEY.

create extension if not exists pgcrypto;

create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  invite_code text not null unique,
  seat_limit integer not null default 1 check (seat_limit >= 0),
  access_status text not null default 'trial' check (access_status in ('trial', 'active', 'expired', 'disabled')),
  purchase_source text not null default 'manual' check (purchase_source in ('manual', 'admin', 'stripe', 'company_external', 'buildrpro')),
  stripe_customer_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text,
  role text not null default 'user' check (role in ('user', 'admin')),
  is_platform_admin boolean not null default false,
  org_id uuid references public.organizations(id) on delete set null,
  org_role text not null default 'individual' check (org_role in ('individual', 'owner', 'member')),
  access_type text not null default 'trial' check (
    access_type in ('trial', 'permanent', 'paid', 'external_company', 'company_seat', 'buildrpro_included', 'app_store', 'google_play', 'apple_app_store')
  ),
  access_status text not null default 'trial' check (access_status in ('trial', 'active', 'expired', 'disabled')),
  trial_start_date date,
  trial_end_date date,
  purchase_source text not null default 'manual' check (
    purchase_source in ('manual', 'admin', 'stripe', 'company_external', 'buildrpro', 'google_play', 'apple_app_store', 'app_store', 'license_key')
  ),
  subscription_status text,
  created_date timestamptz not null default now(),
  updated_date timestamptz not null default now()
);

create table if not exists public.organization_memberships (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  org_role text not null default 'member' check (org_role in ('owner', 'member')),
  status text not null default 'active' check (status in ('invited', 'active', 'disabled')),
  created_at timestamptz not null default now(),
  unique (org_id, profile_id)
);

create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid references public.profiles(id) on delete cascade,
  org_id uuid references public.organizations(id) on delete cascade,
  provider text not null check (provider in ('stripe', 'google_play', 'apple_app_store', 'manual')),
  provider_customer_id text,
  provider_subscription_id text,
  provider_product_id text,
  provider_price_id text,
  status text not null,
  seats integer not null default 1 check (seats >= 0),
  current_period_end timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (profile_id is not null or org_id is not null)
);

create table if not exists public.entitlements (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid references public.profiles(id) on delete cascade,
  org_id uuid references public.organizations(id) on delete cascade,
  subscription_id uuid references public.subscriptions(id) on delete set null,
  source text not null check (source in ('manual', 'admin', 'stripe', 'company_external', 'buildrpro', 'google_play', 'apple_app_store', 'app_store', 'owner_grant')),
  access_type text not null check (
    access_type in ('permanent', 'paid', 'external_company', 'company_seat', 'buildrpro_included', 'app_store', 'google_play', 'apple_app_store')
  ),
  status text not null default 'active' check (status in ('active', 'expired', 'disabled')),
  subscription_status text,
  seats integer not null default 1 check (seats >= 0),
  starts_at timestamptz not null default now(),
  expires_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (profile_id is not null or org_id is not null)
);

create table if not exists public.purchase_events (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid references public.profiles(id) on delete set null,
  org_id uuid references public.organizations(id) on delete set null,
  provider text not null check (provider in ('stripe', 'google_play', 'apple_app_store', 'manual')),
  event_type text not null,
  provider_event_id text,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.google_play_purchases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  package_name text not null,
  product_id text not null,
  base_plan_id text not null,
  purchase_token text not null,
  purchase_state text not null,
  acknowledgement_state text,
  auto_renewing boolean,
  started_at timestamptz,
  expires_at timestamptz,
  last_verified_at timestamptz,
  raw_status jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (package_name, purchase_token)
);

create table if not exists public.apple_app_store_purchases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  bundle_id text not null,
  product_id text not null,
  transaction_id text not null,
  original_transaction_id text not null,
  environment text,
  purchase_state text not null,
  started_at timestamptz,
  expires_at timestamptz,
  last_verified_at timestamptz,
  raw_status jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (bundle_id, original_transaction_id)
);

create table if not exists public.license_keys (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  plan_key text not null,
  seats integer not null default 1,
  max_redemptions integer not null default 1,
  redemption_count integer not null default 0,
  status text not null default 'active' check (status in ('active', 'exhausted', 'revoked')),
  note text,
  org_id uuid references public.organizations(id) on delete set null,
  expires_at timestamptz,
  access_expires_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  last_redeemed_by uuid references public.profiles(id) on delete set null,
  last_redeemed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.access_grants (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  grant_type text not null check (grant_type in ('owner_full_access')),
  active boolean not null default true,
  starts_at timestamptz not null default now(),
  expires_at timestamptz,
  reason text not null,
  granted_by_user_id uuid not null references public.profiles(id) on delete restrict,
  revoked_at timestamptz,
  revoked_by_user_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.app_records (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null,
  org_id uuid references public.organizations(id) on delete set null,
  created_by_id uuid not null references public.profiles(id) on delete cascade,
  created_by text,
  data jsonb not null default '{}'::jsonb,
  created_date timestamptz not null default now(),
  updated_date timestamptz not null default now()
);

create index if not exists profiles_org_id_idx on public.profiles(org_id);
create index if not exists entitlements_profile_id_idx on public.entitlements(profile_id);
create index if not exists entitlements_org_id_idx on public.entitlements(org_id);
create index if not exists google_play_purchases_user_id_idx on public.google_play_purchases(user_id);
create index if not exists google_play_purchases_product_id_idx on public.google_play_purchases(product_id);
create index if not exists apple_app_store_purchases_user_id_idx on public.apple_app_store_purchases(user_id);
create index if not exists apple_app_store_purchases_product_id_idx on public.apple_app_store_purchases(product_id);
create index if not exists apple_app_store_purchases_transaction_id_idx on public.apple_app_store_purchases(transaction_id);
create index if not exists license_keys_code_idx on public.license_keys(code);
create index if not exists license_keys_status_idx on public.license_keys(status);
create index if not exists access_grants_user_id_idx on public.access_grants(user_id);
create index if not exists access_grants_active_idx on public.access_grants(active);
create index if not exists app_records_entity_type_idx on public.app_records(entity_type);
create index if not exists app_records_created_by_id_idx on public.app_records(created_by_id);

alter table public.organizations enable row level security;
alter table public.profiles enable row level security;
alter table public.organization_memberships enable row level security;
alter table public.subscriptions enable row level security;
alter table public.entitlements enable row level security;
alter table public.purchase_events enable row level security;
alter table public.google_play_purchases enable row level security;
alter table public.apple_app_store_purchases enable row level security;
alter table public.license_keys enable row level security;
alter table public.access_grants enable row level security;
alter table public.app_records enable row level security;

create or replace function public.current_profile()
returns public.profiles
language sql
stable
security definer
set search_path = public
set row_security = off
as $$
  select * from public.profiles where id = auth.uid();
$$;

create or replace function public.current_is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = public
set row_security = off
as $$
  select coalesce((select is_platform_admin from public.profiles where id = auth.uid()), false);
$$;

create or replace function public.current_profile_org_id()
returns uuid
language sql
stable
security definer
set search_path = public
set row_security = off
as $$
  select org_id from public.profiles where id = auth.uid();
$$;

create or replace function public.current_profile_org_role()
returns text
language sql
stable
security definer
set search_path = public
set row_security = off
as $$
  select org_role from public.profiles where id = auth.uid();
$$;

create or replace function public.current_profile_role()
returns text
language sql
stable
security definer
set search_path = public
set row_security = off
as $$
  select role from public.profiles where id = auth.uid();
$$;

create or replace function public.current_can_manage_codebook()
returns boolean
language sql
stable
security definer
set search_path = public
set row_security = off
as $$
  select public.current_is_platform_admin() or coalesce(public.current_profile_role(), '') = 'admin';
$$;

create or replace function public.session_profile()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
set row_security = off
as $$
declare
  profile_row public.profiles;
  org_row public.organizations;
  entitlement_rows jsonb;
begin
  if auth.uid() is null then
    return null;
  end if;

  select * into profile_row
  from public.profiles
  where id = auth.uid();

  if profile_row.id is null then
    return jsonb_build_object('profile', null, 'org', null, 'entitlements', '[]'::jsonb);
  end if;

  if profile_row.org_id is not null then
    select * into org_row
    from public.organizations
    where id = profile_row.org_id;
  end if;

  select coalesce(jsonb_agg(to_jsonb(e) order by e.created_at desc), '[]'::jsonb)
    into entitlement_rows
  from public.entitlements e
  where e.profile_id = profile_row.id
     or (profile_row.org_id is not null and e.org_id = profile_row.org_id);

  return jsonb_build_object(
    'profile', to_jsonb(profile_row),
    'org', to_jsonb(org_row),
    'entitlements', entitlement_rows
  );
end;
$$;

create or replace function public.organization_by_invite(code text)
returns table (
  id uuid,
  name text,
  invite_code text,
  seat_limit integer,
  access_status text,
  purchase_source text
)
language sql
stable
security definer
set search_path = public
as $$
  select o.id, o.name, o.invite_code, o.seat_limit, o.access_status, o.purchase_source
  from public.organizations o
  where o.invite_code = upper(trim(code))
  limit 1;
$$;

create or replace function public.complete_registration_profile(
  organization_name text default null,
  invite_code text default null
)
returns public.profiles
language plpgsql
security definer
set search_path = public
set row_security = off
as $$
declare
  auth_user auth.users;
  normalized_invite text;
  org_name text;
  target_org public.organizations;
  created_profile public.profiles;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  select * into auth_user from auth.users where id = auth.uid();
  if auth_user.id is null then
    raise exception 'Authenticated user not found' using errcode = 'P0002';
  end if;

  normalized_invite := upper(nullif(trim(coalesce(invite_code, '')), ''));
  org_name := nullif(trim(coalesce(organization_name, '')), '');

  if normalized_invite is not null then
    select * into target_org
    from public.organizations
    where upper(invite_code) = normalized_invite
    limit 1;

    if target_org.id is null then
      raise exception 'Invalid invite code' using errcode = 'P0002';
    end if;
  elsif org_name is not null then
    insert into public.organizations (
      name,
      invite_code,
      access_status,
      purchase_source,
      seat_limit
    )
    values (
      org_name,
      upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
      'trial',
      'manual',
      1
    )
    returning * into target_org;
  end if;

  insert into public.profiles (
    id,
    email,
    full_name,
    org_id,
    org_role,
    role,
    access_type,
    access_status,
    trial_start_date,
    trial_end_date,
    purchase_source,
    subscription_status
  )
  values (
    auth_user.id,
    lower(auth_user.email),
    coalesce(nullif(auth_user.raw_user_meta_data->>'full_name', ''), split_part(lower(auth_user.email), '@', 1)),
    target_org.id,
    case when target_org.id is null then 'individual' when normalized_invite is null then 'owner' else 'member' end,
    'user',
    'trial',
    'trial',
    current_date,
    current_date + 30,
    'manual',
    null
  )
  on conflict (id) do update
  set
    full_name = excluded.full_name,
    org_id = coalesce(public.profiles.org_id, excluded.org_id),
    org_role = case
      when public.profiles.org_id is null then excluded.org_role
      else public.profiles.org_role
    end,
    updated_date = now()
  returning * into created_profile;

  return created_profile;
end;
$$;

create or replace function public.grant_profile_access(
  target_profile_id uuid,
  access_updates jsonb default '{}'::jsonb,
  grant_source text default 'admin'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  actor record;
  target record;
  v_access_status text;
  v_access_type text;
  v_trial_start_date date;
  v_trial_end_date date;
  v_purchase_source text;
  v_subscription_status text;
  v_plan_key text;
  v_customer_tier_id text;
  v_calculator_tier_id text;
  v_calculator_limit integer;
  v_has_nec_tables boolean;
  v_can_export_complete_reports boolean;
  v_company_seat_limit integer;
  v_seat_limit integer;
  v_entitlement_source text;
  v_entitlement_status text;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  select * into actor from public.profiles where id = auth.uid();
  if actor.id is null then
    raise exception 'Profile not found for current user' using errcode = 'P0002';
  end if;

  select * into target from public.profiles where id = target_profile_id;
  if target.id is null then
    raise exception 'Target profile not found' using errcode = 'P0002';
  end if;

  if not actor.is_platform_admin then
    raise exception 'Forbidden' using errcode = '42501';
  end if;

  if actor.id = target_profile_id and not actor.is_platform_admin then
    raise exception 'Access changes must be granted by an administrator' using errcode = '42501';
  end if;

  v_access_status := coalesce(nullif(access_updates->>'access_status', ''), target.access_status, 'trial');
  v_access_type := coalesce(nullif(access_updates->>'access_type', ''), target.access_type, 'trial');
  v_trial_start_date := coalesce(nullif(access_updates->>'trial_start_date', '')::date, target.trial_start_date);
  v_trial_end_date := coalesce(nullif(access_updates->>'trial_end_date', '')::date, target.trial_end_date);
  v_purchase_source := coalesce(nullif(access_updates->>'purchase_source', ''), nullif(grant_source, ''), target.purchase_source, 'manual');
  v_subscription_status := coalesce(nullif(access_updates->>'subscription_status', ''), target.subscription_status);
  v_plan_key := coalesce(
    nullif(access_updates->>'plan_key', ''),
    nullif(access_updates->>'calculator_tier_id', ''),
    case when v_access_type = 'permanent' then 'owner_full_access' else 'individual_36_plus' end
  );
  v_customer_tier_id := coalesce(
    nullif(access_updates->>'customer_tier_id', ''),
    case when v_plan_key like 'company_%' then v_plan_key else 'individual' end
  );
  v_calculator_tier_id := coalesce(
    nullif(access_updates->>'calculator_tier_id', ''),
    case when v_plan_key like 'company_%' then 'individual_36_plus' else v_plan_key end
  );

  if v_plan_key not in ('free', 'individual_6_15', 'individual_16_25', 'individual_26_35', 'individual_36_plus', 'company_0_10', 'company_11_20', 'company_unlimited', 'owner_full_access') then
    raise exception 'Invalid plan_key: %', v_plan_key using errcode = '22023';
  end if;

  v_calculator_limit := case
    when nullif(access_updates->>'calculator_limit', '') is not null then (access_updates->>'calculator_limit')::integer
    when v_plan_key = 'free' then 5
    when v_plan_key = 'individual_6_15' then 15
    when v_plan_key = 'individual_16_25' then 25
    when v_plan_key = 'individual_26_35' then 35
    else null
  end;
  v_has_nec_tables := coalesce(nullif(access_updates->>'has_nec_tables', '')::boolean, v_plan_key <> 'free');
  v_can_export_complete_reports := coalesce(nullif(access_updates->>'can_export_complete_reports', '')::boolean, v_plan_key <> 'free');
  v_company_seat_limit := case
    when nullif(access_updates->>'company_seat_limit', '') is not null then (access_updates->>'company_seat_limit')::integer
    when v_plan_key = 'company_0_10' then 10
    when v_plan_key = 'company_11_20' then 20
    else null
  end;
  v_seat_limit := case
    when nullif(access_updates->>'seat_limit', '') is not null then (access_updates->>'seat_limit')::integer
    when v_company_seat_limit is not null then v_company_seat_limit
    else 1
  end;

  if v_access_status not in ('trial', 'active', 'expired', 'disabled') then
    raise exception 'Invalid access_status: %', v_access_status using errcode = '22023';
  end if;

  if v_access_type not in ('trial', 'permanent', 'paid', 'external_company', 'company_seat', 'buildrpro_included', 'app_store', 'google_play', 'apple_app_store') then
    raise exception 'Invalid access_type: %', v_access_type using errcode = '22023';
  end if;

  if v_access_status = 'active' and v_access_type = 'trial' then
    v_access_type := 'permanent';
    if v_purchase_source = 'manual' then
      v_purchase_source := 'admin';
    end if;
  end if;

  if v_access_type in ('permanent', 'paid', 'external_company', 'company_seat', 'buildrpro_included', 'app_store', 'google_play', 'apple_app_store')
     and v_access_status = 'trial' then
    v_access_status := 'active';
  end if;

  if v_purchase_source = 'base44_payments' then
    v_purchase_source := 'manual';
  end if;

  if v_purchase_source not in ('manual', 'admin', 'stripe', 'company_external', 'buildrpro', 'google_play', 'apple_app_store', 'app_store', 'license_key') then
    v_purchase_source := 'admin';
  end if;

  update public.profiles
  set
    access_status = v_access_status,
    access_type = v_access_type,
    trial_start_date = v_trial_start_date,
    trial_end_date = v_trial_end_date,
    purchase_source = v_purchase_source,
    subscription_status = v_subscription_status,
    updated_date = now()
  where id = target_profile_id;

  if v_access_status = 'active' and v_access_type <> 'trial' then
    update public.entitlements
    set status = 'expired', updated_at = now()
    where profile_id = target_profile_id
      and status = 'active';

    v_entitlement_source := case
      when v_access_type = 'permanent' then 'owner_grant'
      when v_purchase_source = 'stripe' then 'stripe'
      when v_purchase_source = 'company_external' then 'company_external'
      when v_purchase_source = 'buildrpro' then 'buildrpro'
      when v_purchase_source = 'google_play' then 'google_play'
      when v_purchase_source = 'apple_app_store' then 'apple_app_store'
      when v_purchase_source = 'app_store' then 'app_store'
      when v_purchase_source = 'manual' then 'manual'
      else 'admin'
    end;

    if v_entitlement_source = 'owner_grant' then
      insert into public.access_grants (
        user_id,
        grant_type,
        active,
        starts_at,
        expires_at,
        reason,
        granted_by_user_id
      )
      values (
        target_profile_id,
        'owner_full_access',
        true,
        now(),
        null,
        coalesce(nullif(access_updates->>'reason', ''), nullif(access_updates->>'note', ''), 'Platform owner full-access grant.'),
        actor.id
      );
    end if;

    insert into public.entitlements (
      profile_id,
      source,
      access_type,
      status,
      subscription_status,
      seats,
      starts_at,
      expires_at,
      metadata
    )
    values (
      target_profile_id,
      v_entitlement_source,
      v_access_type,
      'active',
      coalesce(v_subscription_status, 'active'),
      coalesce(v_seat_limit, 1),
      now(),
      null,
      jsonb_build_object(
        'granted_by', actor.id,
        'grant_source', grant_source,
        'plan_key', v_plan_key,
        'customer_tier_id', v_customer_tier_id,
        'calculator_tier_id', v_calculator_tier_id,
        'calculator_limit', v_calculator_limit,
        'has_nec_tables', v_has_nec_tables,
        'can_export_complete_reports', v_can_export_complete_reports,
        'company_seat_limit', v_company_seat_limit,
        'seat_limit', v_seat_limit
      )
    );
  else
    v_entitlement_status := case when v_access_status = 'disabled' then 'disabled' else 'expired' end;
    update public.entitlements
    set status = v_entitlement_status, updated_at = now()
    where profile_id = target_profile_id
      and status = 'active';
  end if;

  return jsonb_build_object(
    'ok', true,
    'profile_id', target_profile_id,
    'access_status', v_access_status,
    'access_type', v_access_type,
    'plan_key', v_plan_key
  );
end;
$$;

drop policy if exists "profiles read own org" on public.profiles;
create policy "profiles read own org"
  on public.profiles for select
  using (
    id = auth.uid()
    or public.current_is_platform_admin()
    or (public.current_profile_org_role() = 'owner' and org_id = public.current_profile_org_id())
  );

drop policy if exists "profiles insert own" on public.profiles;
create policy "profiles insert own"
  on public.profiles for insert
  with check (id = auth.uid());

drop policy if exists "profiles update own or org owner" on public.profiles;
drop policy if exists "profiles update platform admin" on public.profiles;
create policy "profiles update platform admin"
  on public.profiles for update
  using (
    id = auth.uid()
    or public.current_is_platform_admin()
  )
  with check (
    id = auth.uid()
    or public.current_is_platform_admin()
  );

drop policy if exists "organizations read own" on public.organizations;
create policy "organizations read own"
  on public.organizations for select
  using (
    public.current_is_platform_admin()
    or id = public.current_profile_org_id()
  );

drop policy if exists "organizations create" on public.organizations;
create policy "organizations create"
  on public.organizations for insert
  with check (auth.uid() is not null);

drop policy if exists "organizations update owner" on public.organizations;
drop policy if exists "organizations update platform admin" on public.organizations;
create policy "organizations update platform admin"
  on public.organizations for update
  using (
    public.current_is_platform_admin()
  )
  with check (
    public.current_is_platform_admin()
  );

drop policy if exists "entitlements read assigned" on public.entitlements;
create policy "entitlements read assigned"
  on public.entitlements for select
  using (
    public.current_is_platform_admin()
    or profile_id = auth.uid()
    or org_id = public.current_profile_org_id()
  );

drop policy if exists "subscriptions read assigned" on public.subscriptions;
create policy "subscriptions read assigned"
  on public.subscriptions for select
  using (
    public.current_is_platform_admin()
    or profile_id = auth.uid()
    or org_id = public.current_profile_org_id()
  );

drop policy if exists "access grants read platform admin or own" on public.access_grants;
create policy "access grants read platform admin or own"
  on public.access_grants for select
  using (
    public.current_is_platform_admin()
    or user_id = auth.uid()
  );

drop policy if exists "google play purchases read platform admin or own" on public.google_play_purchases;
create policy "google play purchases read platform admin or own"
  on public.google_play_purchases for select
  using (
    public.current_is_platform_admin()
    or user_id = auth.uid()
  );

drop policy if exists "apple purchases read platform admin or own" on public.apple_app_store_purchases;
create policy "apple purchases read platform admin or own"
  on public.apple_app_store_purchases for select
  using (
    public.current_is_platform_admin()
    or user_id = auth.uid()
  );

drop policy if exists "memberships read own org" on public.organization_memberships;
create policy "memberships read own org"
  on public.organization_memberships for select
  using (
    public.current_is_platform_admin()
    or profile_id = auth.uid()
    or org_id = public.current_profile_org_id()
  );

drop policy if exists "app records read scoped" on public.app_records;
create policy "app records read scoped"
  on public.app_records for select
  using (
    entity_type in ('ArticleVerification', 'CalculatorTierSettings')
    or created_by_id = auth.uid()
    or (entity_type = 'DiscrepancyReport' and public.current_is_platform_admin())
  );

drop policy if exists "app records create own" on public.app_records;
create policy "app records create own"
  on public.app_records for insert
  with check (
    created_by_id = auth.uid()
    and (entity_type <> 'CalculatorTierSettings' or public.current_is_platform_admin())
  );

drop policy if exists "app records update own" on public.app_records;
create policy "app records update own"
  on public.app_records for update
  using (
    (created_by_id = auth.uid() and entity_type <> 'CalculatorTierSettings')
    or (entity_type = 'DiscrepancyReport' and public.current_is_platform_admin())
    or (entity_type = 'ArticleVerification' and public.current_can_manage_codebook())
    or (entity_type = 'CalculatorTierSettings' and public.current_is_platform_admin())
  )
  with check (
    (created_by_id = auth.uid() and entity_type <> 'CalculatorTierSettings')
    or (entity_type = 'DiscrepancyReport' and public.current_is_platform_admin())
    or (entity_type = 'ArticleVerification' and public.current_can_manage_codebook())
    or (entity_type = 'CalculatorTierSettings' and public.current_is_platform_admin())
  );

drop policy if exists "app records delete own" on public.app_records;
create policy "app records delete own"
  on public.app_records for delete
  using (
    (created_by_id = auth.uid() and entity_type <> 'CalculatorTierSettings')
    or (entity_type = 'DiscrepancyReport' and public.current_is_platform_admin())
    or (entity_type = 'ArticleVerification' and public.current_can_manage_codebook())
    or (entity_type = 'CalculatorTierSettings' and public.current_is_platform_admin())
  );

-- Discrepancy report attachments. Object paths are scoped by user id:
--   <auth.uid()>/<timestamp>-<random>-<filename>
-- Reads are private. Admins resolve attachments through short-lived signed
-- URLs from the Discrepancy Reports page.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'discrepancy-report-attachments',
  'discrepancy-report-attachments',
  false,
  10485760,
  array['image/png', 'image/jpeg', 'image/webp', 'image/gif']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "report attachments authenticated upload" on storage.objects;
create policy "report attachments authenticated upload"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'discrepancy-report-attachments'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "report attachments public read" on storage.objects;
drop policy if exists "report attachments admin read" on storage.objects;
create policy "report attachments admin read"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'discrepancy-report-attachments'
    and public.current_is_platform_admin()
  );

-- Writes to subscriptions, entitlements, and purchase_events should be performed
-- by Supabase Edge Functions using the service role key after verifying Stripe,
-- Google Play, or Apple receipt/webhook signatures.
--
-- Keep direct profile access grants server-side. Browser clients may update
-- basic profile fields, but payment/access fields should be changed through
-- `grant-access` or verified purchase/webhook functions using the service role.
grant usage on schema public to anon, authenticated;

grant select, insert on public.profiles to authenticated;
revoke update on public.profiles from anon, authenticated;
grant update (full_name, updated_date) on public.profiles to authenticated;

grant select, insert, update on public.organizations to authenticated;
grant select on public.organization_memberships to authenticated;
grant select on public.subscriptions to authenticated;
grant select on public.entitlements to authenticated;
grant select, insert on public.purchase_events to authenticated;
grant select on public.google_play_purchases to authenticated;
grant select on public.apple_app_store_purchases to authenticated;
grant select on public.access_grants to authenticated;
grant select, insert, update, delete on public.app_records to authenticated;

grant execute on function public.current_profile() to anon, authenticated;
grant execute on function public.current_is_platform_admin() to anon, authenticated;
grant execute on function public.current_profile_org_id() to anon, authenticated;
grant execute on function public.current_profile_org_role() to anon, authenticated;
grant execute on function public.current_profile_role() to authenticated;
grant execute on function public.current_can_manage_codebook() to authenticated;
grant execute on function public.session_profile() to authenticated;
grant execute on function public.organization_by_invite(text) to authenticated;
grant execute on function public.complete_registration_profile(text, text) to authenticated;
grant execute on function public.grant_profile_access(uuid, jsonb, text) to authenticated;
