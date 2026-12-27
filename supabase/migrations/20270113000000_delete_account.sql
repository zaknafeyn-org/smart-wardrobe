-- Phase 12b: permanent self-deletion (openspec operations: Account removal). Service role only; the edge function verifies the caller.

alter table public.memberships add column deletion_lease_until timestamptz;
-- Set once the global books were corrected for this account, so a repeat can never subtract twice.
alter table public.memberships add column deletion_counted boolean not null default false;

-- Starts (or resumes) a deletion: the member leaves 'active' (sessions end, every private path and public link stops),
-- and the owner's links are removed. Refuses the sole active admin. Safe to repeat.
create or replace function public.begin_account_deletion(p_user uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare m public.memberships%rowtype;
begin
  perform pg_advisory_xact_lock(hashtextextended('admin-membership', 0)); -- same lock as role and status changes
  select * into m from public.memberships where user_id = p_user for update;
  if not found then return 'gone'; end if;
  if m.status = 'deleting' then return 'resumed'; end if;
  if m.status <> 'active' then raise exception 'not_active' using errcode = 'P0001'; end if;
  if m.role = 'admin' and not exists (select 1 from public.memberships where role = 'admin' and status = 'active' and user_id <> p_user) then
    raise exception 'sole_admin' using errcode = 'P0001';
  end if;
  update public.memberships set status = 'deleting' where user_id = p_user; -- the trigger ends sessions
  delete from public.share_links where owner = p_user;
  insert into public.audit_events (actor, action, target) values (p_user, 'account.deletion_started', p_user::text);
  return 'started';
end $$;

-- Accounts whose deletion did not finish, leased like abandoned reservations so a crashed cleaner is retried.
create or replace function public.claim_deleting_accounts(p_limit integer default 5, lease interval default interval '5 minutes')
returns table (user_id uuid) language plpgsql security definer set search_path = '' as $$
begin
  return query
  with c as (
    select m.user_id from public.memberships m
    where m.status = 'deleting' and (m.deletion_lease_until is null or m.deletion_lease_until < now())
    order by m.status_changed_at limit greatest(1, least(p_limit, 20)) for update skip locked)
  update public.memberships m set deletion_lease_until = now() + lease from c where m.user_id = c.user_id
  returning m.user_id;
end $$;

-- Called only after the Storage API confirmed that the owner's folder is empty. Corrects the global counters from the owner's own
-- rows once (the marker makes a repeat a no-op), and removes every trace of the email from the allowlist, invitations and audit
-- targets. The membership STAYS: it is what the scheduled cleanup uses to find an account whose identity is not deleted yet, and
-- deleting the authentication user removes it, with everything it owns, through the foreign keys.
create or replace function public.finish_account_deletion(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.memberships%rowtype; mail text; sb bigint; si integer; rb bigint; ri integer;
begin
  perform 1 from public.global_capacity where singleton for update; -- global first, as everywhere
  select * into m from public.memberships where user_id = p_user for update;
  if not found then return; end if;
  if m.status <> 'deleting' then raise exception 'invalid_state' using errcode = 'P0001'; end if;
  if m.deletion_counted then return; end if;
  select email_normalized into mail from public.profiles where user_id = p_user;
  select coalesce(sum(main_bytes + thumb_bytes), 0) into sb from public.image_assets where owner = p_user;
  select count(*) into si from public.clothing_items where owner = p_user;
  select coalesce(sum(physical_bytes), 0), coalesce(sum(reserved_items), 0) into rb, ri
    from public.reservations where owner = p_user and state in ('reserved', 'cleaning');
  update public.global_capacity set
    stored_bytes = greatest(0, stored_bytes - sb), stored_items = greatest(0, stored_items - si),
    reserved_bytes = greatest(0, reserved_bytes - rb), reserved_items = greatest(0, reserved_items - ri) where singleton;
  if mail is not null then
    delete from public.allowlist where email_normalized = mail;
    delete from public.invitations where email_normalized = mail;
    update public.audit_events set target = 'deleted-account' where target = mail;
  end if;
  update public.memberships set deletion_counted = true where user_id = p_user;
  insert into public.audit_events (actor, action, target) values (p_user, 'account.deleted', p_user::text);
end $$;

revoke all on function public.begin_account_deletion(uuid), public.claim_deleting_accounts(integer, interval),
  public.finish_account_deletion(uuid) from public, anon, authenticated;
grant execute on function public.begin_account_deletion(uuid), public.claim_deleting_accounts(integer, interval),
  public.finish_account_deletion(uuid) to service_role;
