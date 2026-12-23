-- Extend captured contacts in place; existing rows are preserved.
alter table public.card_contacts
  alter column card_id drop not null,
  alter column email drop not null,
  alter column phone drop not null,
  drop constraint if exists card_contacts_phone_check,
  add column if not exists owner_id uuid references auth.users(id) on delete cascade,
  add column if not exists first_name text not null default '',
  add column if not exists middle_name text not null default '',
  add column if not exists last_name text not null default '',
  add column if not exists photo_data text,
  add column if not exists job_title text not null default '',
  add column if not exists industry text not null default '',
  add column if not exists telephone text not null default '',
  add column if not exists website text not null default '',
  add column if not exists business_address text not null default '',
  add column if not exists linkedin_url text not null default '',
  add column if not exists social_links jsonb not null default '[]'::jsonb,
  add column if not exists category text not null default 'lead',
  add column if not exists tags text[] not null default '{}',
  add column if not exists met_at text not null default '',
  add column if not exists connected_on date,
  add column if not exists notes text not null default '',
  add column if not exists is_favorite boolean not null default false,
  add column if not exists source text not null default 'manual_entry',
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists deleted_at timestamptz;

alter table public.card_contacts
  add constraint card_contacts_category_check check (category in ('client','prospect','business_partner','supplier','colleague','professional_connection','personal','other','lead','opportunity')),
  add constraint card_contacts_source_check check (source in ('vcon_nfc_card','vcon_digital_profile','manual_entry','other')),
  add constraint card_contacts_social_links_array_check check (jsonb_typeof(social_links) = 'array');
alter table public.card_contacts add constraint card_contacts_photo_data_check
  check (photo_data is null or (photo_data like 'data:image/jpeg;base64,%' and char_length(photo_data) <= 250000));

update public.card_contacts set
  first_name = split_part(full_name, ' ', 1),
  last_name = case when position(' ' in full_name) > 0 then substring(full_name from position(' ' in full_name) + 1) else '' end,
  category = case when contact_type in ('lead','client','opportunity') then contact_type else 'lead' end,
  source = case when card_id is not null then 'vcon_digital_profile' else 'manual_entry' end,
  updated_at = coalesce(updated_at, created_at)
where first_name = '' and last_name = '';

create index card_contacts_owner_created_idx on public.card_contacts(owner_id, created_at desc) where deleted_at is null;
create index card_contacts_org_live_idx on public.card_contacts(organization_id, created_at desc) where deleted_at is null;

create or replace function public.is_assigned_cardholder(target_org uuid, target_card uuid)
returns boolean language sql stable security definer
set search_path = '' as $$
  select exists (
    select 1 from public.digital_cards c
    join public.employees e on e.id = c.employee_id and e.organization_id = c.organization_id
    where c.id = target_card and c.organization_id = target_org
      and c.status = 'active' and e.status = 'active'
      and lower(e.company_email) = lower((select auth.jwt() ->> 'email'))
  )
$$;
revoke all on function public.is_assigned_cardholder(uuid,uuid) from public, anon;
grant execute on function public.is_assigned_cardholder(uuid,uuid) to authenticated;

create policy "owners admins manage phonebook" on public.card_contacts for all to authenticated
  using (owner_id = (select auth.uid()) or public.has_org_role(organization_id, array['owner','admin']::public.organization_role[]))
  with check (owner_id = (select auth.uid()) or public.has_org_role(organization_id, array['owner','admin']::public.organization_role[]));
create policy "cardholders manage assigned contacts" on public.card_contacts for all to authenticated
  using (card_id is not null and public.is_assigned_cardholder(organization_id, card_id))
  with check (card_id is not null and public.is_assigned_cardholder(organization_id, card_id));

grant insert, update, delete on public.card_contacts to authenticated;
