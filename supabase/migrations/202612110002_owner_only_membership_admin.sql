-- Prevent admins from promoting themselves/others to owner or removing owners.
drop policy if exists "owners admins manage memberships" on public.organization_members;
create policy "owners manage memberships" on public.organization_members for all to authenticated
  using (public.has_org_role(organization_id, array['owner']::public.organization_role[]))
  with check (public.has_org_role(organization_id, array['owner']::public.organization_role[]));
