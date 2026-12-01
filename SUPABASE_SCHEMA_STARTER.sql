-- RRICO Sale: banco compartilhado com isolamento por organização.
-- Execute uma vez no SQL Editor do projeto Supabase antes de conectar o CRM.
-- O navegador usa somente a chave publishable; nunca use sb_secret/service_role aqui.

create extension if not exists pgcrypto;

create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 100),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);

create table if not exists public.memberships (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner','admin','manager','sales','viewer')),
  created_at timestamptz not null default now(),
  primary key (organization_id, user_id)
);

create table if not exists public.crm_records (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  record_type text not null check (record_type in ('contacts','leads','deals','activities')),
  record_id uuid not null,
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  created_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, record_type, record_id),
  check (data->>'id' = record_id::text)
);

create index if not exists memberships_user_id_idx on public.memberships(user_id);
create index if not exists crm_records_org_type_idx on public.crm_records(organization_id, record_type);

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists crm_records_touch_updated_at on public.crm_records;
create trigger crm_records_touch_updated_at
before update on public.crm_records
for each row execute function public.touch_updated_at();

-- Security-definer helpers avoid recursive RLS checks on memberships.
create or replace function public.is_org_member(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.organization_id = p_organization_id
      and m.user_id = (select auth.uid())
  );
$$;

create or replace function public.can_write_org(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.organization_id = p_organization_id
      and m.user_id = (select auth.uid())
      and m.role in ('owner','admin','manager','sales')
  );
$$;

-- First sign-in creates a private workspace and owner membership for that user.
-- Further logins return the existing workspace and never enroll another user.
create or replace function public.create_or_get_workspace(p_name text default 'RRICO GROUP')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_organization_id uuid;
  v_name text := coalesce(nullif(trim(p_name), ''), 'RRICO GROUP');
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  select m.organization_id into v_organization_id
  from public.memberships m
  where m.user_id = v_user_id
  order by m.created_at
  limit 1;

  if v_organization_id is null then
    insert into public.organizations(name, created_by)
    values (left(v_name, 100), v_user_id)
    returning id into v_organization_id;

    insert into public.memberships(organization_id, user_id, role)
    values (v_organization_id, v_user_id, 'owner');
  end if;

  return v_organization_id;
end;
$$;

alter table public.organizations enable row level security;
alter table public.memberships enable row level security;
alter table public.crm_records enable row level security;

drop policy if exists "members read their organization" on public.organizations;
create policy "members read their organization"
on public.organizations for select to authenticated
using (public.is_org_member(id));

drop policy if exists "users read their own memberships" on public.memberships;
create policy "users read their own memberships"
on public.memberships for select to authenticated
using (user_id = (select auth.uid()));

drop policy if exists "members read organization records" on public.crm_records;
create policy "members read organization records"
on public.crm_records for select to authenticated
using (public.is_org_member(organization_id));

drop policy if exists "writers insert organization records" on public.crm_records;
create policy "writers insert organization records"
on public.crm_records for insert to authenticated
with check (public.can_write_org(organization_id) and created_by = (select auth.uid()));

drop policy if exists "writers update organization records" on public.crm_records;
create policy "writers update organization records"
on public.crm_records for update to authenticated
using (public.can_write_org(organization_id))
with check (public.can_write_org(organization_id));

drop policy if exists "writers delete organization records" on public.crm_records;
create policy "writers delete organization records"
on public.crm_records for delete to authenticated
using (public.can_write_org(organization_id));

revoke all on function public.is_org_member(uuid) from public, anon;
revoke all on function public.can_write_org(uuid) from public, anon;
revoke all on function public.create_or_get_workspace(text) from public, anon;
grant execute on function public.is_org_member(uuid) to authenticated;
grant execute on function public.can_write_org(uuid) to authenticated;
grant execute on function public.create_or_get_workspace(text) to authenticated;

grant usage on schema public to authenticated;
grant select on public.organizations, public.memberships to authenticated;
grant select, insert, update, delete on public.crm_records to authenticated;

alter table public.crm_records replica identity full;
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'crm_records'
  ) then
    alter publication supabase_realtime add table public.crm_records;
  end if;
end;
$$;
