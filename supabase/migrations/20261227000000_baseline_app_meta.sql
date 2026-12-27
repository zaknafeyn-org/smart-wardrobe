-- Phase 1 baseline: a minimal read-only table proving migrations, seed, RLS and type generation.
-- Replaced in scope by the membership schema in phase 2.
create table public.app_meta (
  key text primary key check (key = lower(key) and length(key) between 1 and 64),
  value text not null,
  updated_at timestamptz not null default now()
);

alter table public.app_meta enable row level security;

revoke all on public.app_meta from anon, authenticated;
grant select on public.app_meta to anon, authenticated;

create policy app_meta_public_read on public.app_meta
  for select to anon, authenticated using (true);
