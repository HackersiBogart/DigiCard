alter table public.card_contacts
  add column if not exists company_name text not null default ''
    check (char_length(company_name) <= 160);

create or replace function public.submit_card_contact(
  target_slug text, submitted_name text, submitted_company text, submitted_email text,
  submitted_phone text, submitted_type text, consent boolean, honeypot text default ''
) returns uuid language plpgsql security definer
set search_path = '' as $$
declare target_org uuid; target_card uuid; new_contact_id uuid;
begin
  if coalesce(honeypot, '') <> '' then return null; end if;
  if consent is distinct from true then raise exception 'consent is required'; end if;
  if char_length(trim(coalesce(submitted_name, ''))) not between 2 and 120 then raise exception 'enter a valid name'; end if;
  if char_length(trim(coalesce(submitted_company, ''))) > 160 then raise exception 'company name is too long'; end if;
  if char_length(trim(coalesce(submitted_email, ''))) > 254 or trim(coalesce(submitted_email, '')) !~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'enter a valid email'; end if;
  if char_length(trim(coalesce(submitted_phone, ''))) not between 5 and 40 then raise exception 'enter a valid phone number'; end if;
  if submitted_type not in ('lead', 'client', 'opportunity') then raise exception 'invalid contact type'; end if;
  select c.organization_id, c.id into target_org, target_card
    from public.digital_cards c
    join public.digital_card_profiles p on p.organization_id = c.organization_id and p.card_id = c.id
    where c.card_slug = target_slug and c.status = 'active' and p.is_published
    limit 1;
  if target_card is null then raise exception 'card is unavailable'; end if;
  insert into public.card_contacts(organization_id, card_id, full_name, company_name, email, phone, contact_type, consented_at)
    values (target_org, target_card, trim(submitted_name), trim(coalesce(submitted_company, '')), lower(trim(submitted_email)), trim(submitted_phone), submitted_type, now())
    on conflict (card_id, lower(email)) do nothing
    returning id into new_contact_id;
  if new_contact_id is null then
    select id into new_contact_id from public.card_contacts
      where card_id = target_card and lower(email) = lower(trim(submitted_email));
  end if;
  return new_contact_id;
end
$$;
revoke all on function public.submit_card_contact(text,text,text,text,text,text,boolean,text) from public;
grant execute on function public.submit_card_contact(text,text,text,text,text,text,boolean,text) to anon, authenticated;
