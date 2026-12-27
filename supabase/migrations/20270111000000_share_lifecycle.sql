-- Phase 11b: links follow the publication. A link without a publication can never be served, so when the publication goes
-- and is not replaced in the same transaction (purge, loss of the last layer, restore rollback), its links go with it.
-- Republishing and preview refresh delete the old published row and promote the draft in one transaction, so the check
-- runs at commit, when it can see whether a publication exists again.
create or replace function private.drop_links_with_publication() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.outfit_versions where outfit = old.outfit and kind = 'published') then
    delete from public.share_links where owner = old.owner and outfit = old.outfit;
  end if;
  return null;
end $$;
create constraint trigger outfit_versions_drop_links after delete on public.outfit_versions
  deferrable initially deferred for each row when (old.kind = 'published') execute function private.drop_links_with_publication();
revoke all on function private.drop_links_with_publication() from public, anon, authenticated;

-- The impact preview names the live links that would stop working, per outfit, so the purge consent covers them.
create or replace function private.deletion_impact(uid uuid, p_item uuid) returns jsonb language plpgsql stable set search_path = '' as $$
declare it public.clothing_items%rowtype; o record; pub jsonb; dr jsonb; outcome text; list jsonb := '[]'::jsonb;
begin
  select * into it from public.clothing_items where id = p_item and owner = uid;
  if not found then return null; end if;
  for o in
    select ou.id, ou.revision from public.outfits ou
    where ou.owner = uid and exists (select 1 from public.outfit_items i join public.outfit_versions v on v.id = i.version
                                     where v.outfit = ou.id and i.clothing_id = p_item)
    order by ou.id
  loop
    select jsonb_build_object('layers', count(*), 'remaining', count(*) filter (where i.clothing_id <> p_item), 'title', max(v.title))
      into pub from public.outfit_versions v join public.outfit_items i on i.version = v.id where v.outfit = o.id and v.kind = 'published' group by v.id;
    select jsonb_build_object('layers', count(*), 'remaining', count(*) filter (where i.clothing_id <> p_item), 'title', max(v.title))
      into dr from public.outfit_versions v join public.outfit_items i on i.version = v.id where v.outfit = o.id and v.kind = 'draft' group by v.id;
    if pub is not null and (pub->>'remaining')::int = 0 then
      outcome := case when dr is null or (dr->>'remaining')::int = 0 then 'delete_outfit' else 'remove_publication' end;
    elsif dr is not null and (dr->>'remaining')::int = 0 then
      outcome := case when pub is null then 'delete_outfit' else 'discard_draft' end;
    else
      outcome := 'remove_layers';
    end if;
    list := list || jsonb_build_array(jsonb_build_object('id', o.id, 'revision', o.revision, 'published', pub, 'draft', dr, 'outcome', outcome));
    pub := null; dr := null;
  end loop;
  return jsonb_build_object('item', jsonb_build_object('id', it.id, 'revision', it.revision, 'archived', it.archived_at is not null, 'name', it.name),
    'outfits', list,
    -- links that stop working: live links of every outfit whose publication goes
    'links', coalesce((select jsonb_agg(jsonb_build_object('outfit', l.outfit, 'title', e->'published'->>'title', 'count', l.n) order by l.outfit)
      from jsonb_array_elements(list) e
      join lateral (select s.outfit, count(*)::int n from public.share_links s
                    where s.owner = uid and s.outfit = (e->>'id')::uuid and s.revoked_at is null and (s.expires_at is null or s.expires_at > now())
                    group by s.outfit) l on true
      where e->>'outcome' in ('delete_outfit', 'remove_publication')), '[]'::jsonb));
end $$;

