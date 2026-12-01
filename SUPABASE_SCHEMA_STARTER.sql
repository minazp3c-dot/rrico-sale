-- RRICO Sale: base inicial para evolução com Supabase
-- Revise e aplique em ambiente de desenvolvimento antes de produção.
create extension if not exists pgcrypto;

create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text unique not null,
  created_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  created_at timestamptz not null default now()
);

create table if not exists public.memberships (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner','admin','manager','sales','viewer')),
  created_at timestamptz not null default now(),
  unique (organization_id, user_id)
);

create table if not exists public.contacts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  company text,
  email text,
  phone text,
  contact_type text default 'Cliente',
  created_at timestamptz not null default now()
);

create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  company text,
  source text,
  status text not null default 'Novo lead',
  estimated_value numeric(14,2) not null default 0,
  owner_id uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.deals (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  title text not null,
  client_name text,
  amount numeric(14,2) not null default 0,
  stage text not null default 'Novo',
  expected_close_date date,
  owner_id uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.activities (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  title text not null,
  activity_type text,
  due_date date,
  status text not null default 'Pendente',
  owner_id uuid references auth.users(id),
  created_at timestamptz not null default now()
);

-- Habilite RLS. Políticas de produção devem validar membership
-- e permissões por organização/usuário antes de liberar leitura/escrita.
alter table public.organizations enable row level security;
alter table public.profiles enable row level security;
alter table public.memberships enable row level security;
alter table public.contacts enable row level security;
alter table public.leads enable row level security;
alter table public.deals enable row level security;
alter table public.activities enable row level security;

-- Não adicione políticas permissivas genéricas em produção.
-- Configure políticas específicas por tabela após definir o modelo de autorização.
