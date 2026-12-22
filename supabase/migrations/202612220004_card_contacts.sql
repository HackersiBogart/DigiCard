-- Visitor contact capture and tenant-protected phonebook.
create table public.card_contacts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  card_id uuid not null,
  full_name text not null check (char_length(trim(full_name)) between 2 and 120),
  email text not null check (char_length(email) <= 254 and email ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  phone text not null check (char_length(trim(phone)) between 5 and 40),
  contact_type text not null check (contact_type in ('lead', 'client', 'opportunity')),
  consented_at timestamptz not null,
  created_at timestamptz not null default now(),
  foreign key (organization_id, card_id)
    references public.digital_cards(organization_id, id) on delete cascade
);
create index card_contacts_org_created_idx on public.card_contacts(organization_id, created_at desc);
create index card_contacts_card_created_idx on public.card_contacts(card_id, created_at desc);
create unique index card_contacts_card_email_idx on public.card_contacts(card_id, lower(email));

alter table public.card_contacts enable row level security;
create policy "admins read organization phonebook" on public.card_contacts for select to authenticated
  using (public.has_org_role(organization_id, array['owner','admin']::public.organization_role[]));
create policy "verified cardholders read own phonebook" on public.card_contacts for select to authenticated
  using (
    (select auth.jwt() ->> 'email') is not null
    and exists (
      select 1 from public.digital_cards c
      join public.employees e on e.id = c.employee_id and e.organization_id = c.organization_id
      where c.id = card_contacts.card_id
        and c.organization_id = card_contacts.organization_id
        and c.status = 'active'
        and e.status = 'active'
        and lower(e.company_email) = lower((select auth.jwt() ->> 'email'))
    )
  );
grant select on public.card_contacts to authenticated;

-- Public callers can submit only to an active, published card, and cannot read contacts.
-- The honeypot is an additional bot signal; production deployment should add CAPTCHA/rate limiting.
create or replace function public.submit_card_contact(
  target_slug text, submitted_name text, submitted_email text, submitted_phone text,
  submitted_type text, consent boolean, honeypot text default ''
) returns uuid language plpgsql security definer
set search_path = '' as $$
declare target_org uuid; target_card uuid; new_contact_id uuid;
begin
  if coalesce(honeypot, '') <> '' then return null; end if;
  if consent is distinct from true then raise exception 'consent is required'; end if;
  if char_length(trim(coalesce(submitted_name, ''))) not between 2 and 120 then raise exception 'enter a valid name'; end if;
  if char_length(trim(coalesce(submitted_email, ''))) > 254 or trim(coalesce(submitted_email, '')) !~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'enter a valid email'; end if;
  if char_length(trim(coalesce(submitted_phone, ''))) not between 5 and 40 then raise exception 'enter a valid phone number'; end if;
  if submitted_type not in ('lead', 'client', 'opportunity') then raise exception 'invalid contact type'; end if;
  select c.organization_id, c.id into target_org, target_card
    from public.digital_cards c
    join public.digital_card_profiles p on p.organization_id = c.organization_id and p.card_id = c.id
    where c.card_slug = target_slug and c.status = 'active' and p.is_published
    limit 1;
  if target_card is null then raise exception 'card is unavailable'; end if;
  insert into public.card_contacts(organization_id, card_id, full_name, email, phone, contact_type, consented_at)
    values (target_org, target_card, trim(submitted_name), lower(trim(submitted_email)), trim(submitted_phone), submitted_type, now())
    on conflict (card_id, lower(email)) do nothing
    returning id into new_contact_id;
  if new_contact_id is null then
    select id into new_contact_id from public.card_contacts
      where card_id = target_card and lower(email) = lower(trim(submitted_email));
  end if;
  return new_contact_id;
end
$$;
revoke all on function public.submit_card_contact(text,text,text,text,text,boolean,text) from public;
grant execute on function public.submit_card_contact(text,text,text,text,text,boolean,text) to anon, authenticated;

create or replace function public.list_cardholder_organizations()
returns table (id uuid, name text, slug text, role text)
language sql stable security definer set search_path = '' as $$
  select distinct o.id, o.name, o.slug, 'employee'::text
  from public.organizations o
  join public.digital_cards c on c.organization_id = o.id and c.status = 'active'
  join public.employees e on e.organization_id = c.organization_id and e.id = c.employee_id
  where lower(e.company_email) = lower((select auth.jwt() ->> 'email'))
    and exists (select 1 from public.card_contacts x where x.organization_id = o.id and x.card_id = c.id)
$$;
revoke all on function public.list_cardholder_organizations() from public, anon;
grant execute on function public.list_cardholder_organizations() to authenticated;
