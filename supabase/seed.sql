-- Synthetic local data only. No real identities or secrets.
insert into public.app_meta (key, value) values ('schema_version', 'phase-1-baseline')
on conflict (key) do update set value = excluded.value;
