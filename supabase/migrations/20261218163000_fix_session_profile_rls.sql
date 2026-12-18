-- Unblock sign-in: recursive profiles RLS hangs every PostgREST table/RPC
-- used after password auth (profiles, organizations, entitlements, session RPCs).
-- Recreate SECURITY DEFINER helpers with row_security off, then non-recursive policies.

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

drop policy if exists "profiles read own org" on public.profiles;
create policy "profiles read own org"
  on public.profiles for select
  using (
    id = auth.uid()
    or public.current_is_platform_admin()
    or (public.current_profile_org_role() = 'owner' and org_id = public.current_profile_org_id())
  );

drop policy if exists "organizations read own" on public.organizations;
create policy "organizations read own"
  on public.organizations for select
  using (
    public.current_is_platform_admin()
    or id = public.current_profile_org_id()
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

drop policy if exists "memberships read own org" on public.organization_memberships;
create policy "memberships read own org"
  on public.organization_memberships for select
  using (
    public.current_is_platform_admin()
    or profile_id = auth.uid()
    or org_id = public.current_profile_org_id()
  );

revoke all on function public.current_profile() from public;
revoke all on function public.current_is_platform_admin() from public;
revoke all on function public.current_profile_org_id() from public;
revoke all on function public.current_profile_org_role() from public;
revoke all on function public.current_profile_role() from public;
revoke all on function public.current_can_manage_codebook() from public;
revoke all on function public.session_profile() from public;

grant execute on function public.current_profile() to anon, authenticated;
grant execute on function public.current_is_platform_admin() to anon, authenticated;
grant execute on function public.current_profile_org_id() to anon, authenticated;
grant execute on function public.current_profile_org_role() to anon, authenticated;
grant execute on function public.current_profile_role() to authenticated;
grant execute on function public.current_can_manage_codebook() to authenticated;
grant execute on function public.session_profile() to authenticated;
