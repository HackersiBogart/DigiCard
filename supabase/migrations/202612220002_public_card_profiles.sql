-- Explicitly public fields are isolated from private employee records.
create table public.digital_card_profiles (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  card_id uuid not null unique,
  display_name text not null check (char_length(trim(display_name)) between 1 and 120),
  job_title text not null default '' check (char_length(job_title) <= 120),
  company_name text not null default '' check (char_length(company_name) <= 160),
  biography text not null default '' check (char_length(biography) <= 1200),
  avatar_data text check (avatar_data is null or (avatar_data like 'data:image/jpeg;base64,%' and char_length(avatar_data) <= 250000)),
  public_email text not null default '' check (char_length(public_email) <= 254),
  public_phone text not null default '' check (char_length(public_phone) <= 40),
  website_url text not null default '' check (char_length(website_url) <= 2048),
  is_published boolean not null default false,
  updated_at timestamptz not null default now(),
  foreign key (organization_id, card_id)
    references public.digital_cards(organization_id, id) on delete cascade
);

create or replace function public.is_active_digital_card(target_org uuid, target_card uuid)
returns boolean language sql stable security definer
set search_path = '' as $$
  select exists (select 1 from public.digital_cards c
    where c.organization_id = target_org and c.id = target_card and c.status = 'active')
$$;
revoke all on function public.is_active_digital_card(uuid, uuid) from public, anon;
grant execute on function public.is_active_digital_card(uuid, uuid) to anon, authenticated;

alter table public.digital_card_profiles enable row level security;
create policy "public read published active card profiles" on public.digital_card_profiles
  for select to anon, authenticated
  using (is_published and public.is_active_digital_card(organization_id, card_id));
create policy "members read unpublished card profiles" on public.digital_card_profiles
  for select to authenticated
  using (public.is_org_member(organization_id));
create policy "admins manage card profiles" on public.digital_card_profiles
  for all to authenticated
  using (public.has_org_role(organization_id, array['owner','admin']::public.organization_role[]))
  with check (public.has_org_role(organization_id, array['owner','admin']::public.organization_role[]));
grant select on public.digital_card_profiles to anon, authenticated;
grant insert, update, delete on public.digital_card_profiles to authenticated;

-- Public lookup returns only explicitly published fields for an active card slug.
create or replace function public.get_published_card_by_slug(target_slug text)
returns table (
  display_name text, job_title text, company_name text, biography text, avatar_data text,
  public_email text, public_phone text, website_url text
) language sql stable security definer
set search_path = '' as $$
  select p.display_name, p.job_title, p.company_name, p.biography, p.avatar_data,
      p.public_email, p.public_phone, p.website_url
  from public.digital_card_profiles p
  join public.digital_cards c on c.id = p.card_id and c.organization_id = p.organization_id
  where c.card_slug = target_slug and c.status = 'active' and p.is_published
  limit 1
$$;
revoke all on function public.get_published_card_by_slug(text) from public;
grant execute on function public.get_published_card_by_slug(text) to anon, authenticated;
