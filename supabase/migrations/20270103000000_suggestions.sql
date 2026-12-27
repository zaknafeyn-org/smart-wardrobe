-- Suggestions from the caller's own garments of a category. SECURITY INVOKER: row level security scopes every row to the owner.
create or replace function public.suggest_for_category(p_category uuid, p_limit integer default 5)
returns table (kind text, ref text, uses bigint)
language sql stable set search_path = '' as $$
  (select 'tag'::text, ct.tag_id::text, count(*)
     from public.clothing_tags ct join public.clothing_items i on i.id = ct.item_id and i.owner = ct.owner
     where i.category_id = p_category and i.archived_at is null
     group by ct.tag_id order by 3 desc, 2 limit greatest(1, least(p_limit, 20)))
  union all
  (select 'brand'::text, i.brand, count(*)
     from public.clothing_items i
     where i.category_id = p_category and i.archived_at is null and i.brand is not null
     group by i.brand order by 3 desc, 2 limit greatest(1, least(p_limit, 20)));
$$;
revoke all on function public.suggest_for_category(uuid, integer) from public, anon, authenticated;
grant execute on function public.suggest_for_category(uuid, integer) to authenticated;
