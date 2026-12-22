-- Repair a previously-created public lookup function whose return shape predates avatar_data.
-- The function is recreated because PostgreSQL cannot alter OUT/RETURNS TABLE columns in place.
alter table public.digital_card_profiles
  add column if not exists avatar_data text
    check (avatar_data is null or (avatar_data like 'data:image/jpeg;base64,%' and char_length(avatar_data) <= 250000));

drop function if exists public.get_published_card_by_slug(text);

create function public.get_published_card_by_slug(target_slug text)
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
