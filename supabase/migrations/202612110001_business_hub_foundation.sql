-- VCON Business Hub foundation. Additive only; does not modify public card data.
create extension if not exists pgcrypto;

create type public.organization_role as enum ('owner', 'admin', 'manager', 'employee');

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 160),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.organization_members (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.organization_role not null default 'employee',
  created_at timestamptz not null default now(),
  primary key (organization_id, user_id)
);
create index organization_members_user_id_idx on public.organization_members(user_id);

create table public.departments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 120),
  created_at timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, name)
);

create table public.branches (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 120),
  created_at timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, name)
);

create table public.employees (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  employee_code text not null check (char_length(trim(employee_code)) between 1 and 80),
  user_id uuid references auth.users(id) on delete set null,
  first_name text not null check (char_length(trim(first_name)) between 1 and 100),
  last_name text not null check (char_length(trim(last_name)) between 1 and 100),
  display_name text,
  job_title text,
  department_id uuid,
  branch_id uuid,
  company_email text,
  status text not null default 'active' check (status in ('active', 'inactive', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, employee_code),
  unique (organization_id, id),
  foreign key (organization_id, department_id) references public.departments(organization_id, id),
  foreign key (organization_id, branch_id) references public.branches(organization_id, id)
);
create index employees_org_status_idx on public.employees(organization_id, status);

create or replace function public.is_org_member(target_org uuid)
returns boolean language sql stable security definer
set search_path = '' as $$
  select exists (select 1 from public.organization_members m
    where m.organization_id = target_org and m.user_id = (select auth.uid()))
$$;

create or replace function public.has_org_role(target_org uuid, allowed public.organization_role[])
returns boolean language sql stable security definer
set search_path = '' as $$
  select exists (select 1 from public.organization_members m
    where m.organization_id = target_org and m.user_id = (select auth.uid()) and m.role = any(allowed))
$$;

alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;
alter table public.departments enable row level security;
alter table public.branches enable row level security;
alter table public.employees enable row level security;

create policy "members read organizations" on public.organizations for select to authenticated
  using (public.is_org_member(id));
create policy "admins update organizations" on public.organizations for update to authenticated
  using (public.has_org_role(id, array['owner','admin']::public.organization_role[]))
  with check (public.has_org_role(id, array['owner','admin']::public.organization_role[]));
create policy "admins delete organizations" on public.organizations for delete to authenticated
  using (public.has_org_role(id, array['owner']::public.organization_role[]));

create policy "members read memberships" on public.organization_members for select to authenticated
  using (public.is_org_member(organization_id));
create policy "owners admins manage memberships" on public.organization_members for all to authenticated
  using (public.has_org_role(organization_id, array['owner','admin']::public.organization_role[]))
  with check (public.has_org_role(organization_id, array['owner','admin']::public.organization_role[]));

create policy "members read departments" on public.departments for select to authenticated
  using (public.is_org_member(organization_id));
create policy "admins manage departments" on public.departments for all to authenticated
  using (public.has_org_role(organization_id, array['owner','admin']::public.organization_role[]))
  with check (public.has_org_role(organization_id, array['owner','admin']::public.organization_role[]));
create policy "members read branches" on public.branches for select to authenticated
  using (public.is_org_member(organization_id));
create policy "admins manage branches" on public.branches for all to authenticated
  using (public.has_org_role(organization_id, array['owner','admin']::public.organization_role[]))
  with check (public.has_org_role(organization_id, array['owner','admin']::public.organization_role[]));
create policy "members read employees" on public.employees for select to authenticated
  using (public.is_org_member(organization_id));
create policy "admins manage employees" on public.employees for all to authenticated
  using (public.has_org_role(organization_id, array['owner','admin']::public.organization_role[]))
  with check (public.has_org_role(organization_id, array['owner','admin']::public.organization_role[]));

revoke all on function public.is_org_member(uuid) from public, anon;
revoke all on function public.has_org_role(uuid, public.organization_role[]) from public, anon;
grant execute on function public.is_org_member(uuid) to authenticated;
grant execute on function public.has_org_role(uuid, public.organization_role[]) to authenticated;

-- Atomic, authenticated tenant bootstrap; clients cannot create an unowned tenant.
create or replace function public.create_organization(org_name text, org_slug text)
returns uuid language plpgsql security definer
set search_path = '' as $$
declare new_org_id uuid;
begin
  if (select auth.uid()) is null then raise exception 'authentication required'; end if;
  insert into public.organizations(name, slug) values (trim(org_name), lower(trim(org_slug)))
    returning id into new_org_id;
  insert into public.organization_members(organization_id, user_id, role)
    values (new_org_id, (select auth.uid()), 'owner');
  return new_org_id;
end
$$;
revoke all on function public.create_organization(text, text) from public, anon;
grant execute on function public.create_organization(text, text) to authenticated;

grant select, insert, update, delete on public.organizations, public.organization_members,
  public.departments, public.branches, public.employees to authenticated;
