-- Organization-managed digital card allocations. Public card rendering is not included.
create table public.digital_cards (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  employee_id uuid not null,
  card_slug text not null unique check (card_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  status text not null default 'active' check (status in ('active', 'inactive')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, employee_id)
    references public.employees(organization_id, id) on delete cascade
);

create index digital_cards_org_status_idx on public.digital_cards(organization_id, status);
create index digital_cards_employee_idx on public.digital_cards(organization_id, employee_id);

alter table public.digital_cards enable row level security;

create policy "members read digital cards" on public.digital_cards for select to authenticated
  using (public.is_org_member(organization_id));
create policy "admins manage digital cards" on public.digital_cards for all to authenticated
  using (public.has_org_role(organization_id, array['owner','admin']::public.organization_role[]))
  with check (public.has_org_role(organization_id, array['owner','admin']::public.organization_role[]));

grant select, insert, update, delete on public.digital_cards to authenticated;
