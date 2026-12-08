-- "整批復原": undo one bulk change (e.g. a whole day set to one driver) in
-- one go from the admin /history page.
--
-- p_history_ids are the history rows of that one bulk change (same device,
-- same instant). For each, only the fields that change touched are put back,
-- and only where the order still holds the value the bulk change set — so a
-- field someone fixed by hand afterwards is left alone. Restoring several
-- stacked bulk changes works newest first: each one hands back the value
-- the next one down set.
--
-- p_dry_run = true changes nothing and returns what would happen:
--   { restored, skipped, changes: [{field, from, to, count}] }

create or replace function public.jhdn_restore_batch(p_history_ids bigint[], p_dry_run boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  admin_name text;
  e public."JHDN_order_history";
  cur jsonb;
  patch jsonb;
  f text;
  cols text;
  tally jsonb := '{}'::jsonb;
  tkey text;
  restored integer := 0;
  skipped integer := 0;
begin
  select display_name into admin_name
  from public."JHDN_admins"
  where user_id = auth.uid();
  if admin_name is null then
    raise exception '沒有復原權限' using errcode = '42501';
  end if;

  if not p_dry_run then
    perform set_config('jhdn.device', '還原（' || admin_name || '）', true);
  end if;

  for e in
    select * from public."JHDN_order_history"
    where id = any (p_history_ids) and op = 'UPDATE'
    order by changed_at desc, id desc
  loop
    select to_jsonb(o) into cur from public."JHDN_orders" o where o.id = e.order_id;
    if cur is null then
      skipped := skipped + 1;
      continue;
    end if;

    patch := '{}'::jsonb;
    for f in
      select k from jsonb_object_keys(e.new_row) k
      where k not in ('id', 'created_at', 'updated_at', 'updated_by')
        and (e.old_row -> k) is distinct from (e.new_row -> k)
    loop
      if (cur -> f) is not distinct from (e.new_row -> f) then
        patch := patch || jsonb_build_object(f, e.old_row -> f);
        tkey := f || chr(31) || coalesce(e.new_row ->> f, '') || chr(31) || coalesce(e.old_row ->> f, '');
        tally := tally || jsonb_build_object(tkey, coalesce((tally ->> tkey)::int, 0) + 1);
      end if;
    end loop;

    if patch = '{}'::jsonb then
      skipped := skipped + 1;
      continue;
    end if;
    restored := restored + 1;

    if not p_dry_run then
      select string_agg(quote_ident(k), ', ') into cols from jsonb_object_keys(patch) k;
      execute format(
        'update public."JHDN_orders" set (%s) = (select %s from jsonb_populate_record(null::public."JHDN_orders", $1)) where id = $2',
        cols, cols)
        using patch, e.order_id;
    end if;
  end loop;

  return jsonb_build_object(
    'restored', restored,
    'skipped', skipped,
    'changes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'field', split_part(k, chr(31), 1),
        'from', nullif(split_part(k, chr(31), 2), ''),
        'to', nullif(split_part(k, chr(31), 3), ''),
        'count', (v #>> '{}')::int
      ) order by (v #>> '{}')::int desc)
      from jsonb_each(tally) as t(k, v)
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.jhdn_restore_batch(bigint[], boolean) from public, anon;
grant execute on function public.jhdn_restore_batch(bigint[], boolean) to authenticated;
