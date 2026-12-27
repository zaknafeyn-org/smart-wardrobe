-- Align display preference ranges with docs/DESIGN_SYSTEM.md (phone 2-4, tablet 3-6, desktop 4-10; batches 25/50/100).
alter table public.user_settings
  drop constraint user_settings_columns_phone_check,
  drop constraint user_settings_columns_tablet_check,
  drop constraint user_settings_columns_desktop_check,
  drop constraint user_settings_batch_size_check;

update public.user_settings set
  columns_phone = least(greatest(columns_phone, 2), 4),
  columns_tablet = least(greatest(columns_tablet, 3), 6),
  columns_desktop = least(greatest(columns_desktop, 4), 10),
  batch_size = case when batch_size in (25, 50, 100) then batch_size else 25 end;

alter table public.user_settings
  alter column columns_tablet set default 5,
  alter column columns_desktop set default 6,
  add constraint user_settings_columns_phone_check check (columns_phone between 2 and 4),
  add constraint user_settings_columns_tablet_check check (columns_tablet between 3 and 6),
  add constraint user_settings_columns_desktop_check check (columns_desktop between 4 and 10),
  add constraint user_settings_batch_size_check check (batch_size in (25, 50, 100));
