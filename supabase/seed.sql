-- Synthetic local data only. No real identities or secrets.
insert into public.app_meta (key, value) values ('schema_version', 'phase-1-baseline')
on conflict (key) do update set value = excluded.value;

-- Synthetic operator and member allowlist for local development and tests. Never real addresses.
insert into public.allowlist (email_normalized, initial_role) values
  ('operator@example.test', 'admin'),
  ('member@example.test', 'user')
on conflict (email_normalized) do nothing;
