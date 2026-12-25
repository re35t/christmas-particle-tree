begin;

create table public.ornament_replies (
  id uuid primary key default gen_random_uuid(),
  ornament_id uuid not null references public.ornaments(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  msg text not null check (char_length(msg) between 1 and 120 and msg ~ '[^[:space:]]'),
  created_at timestamptz not null default now()
);
create index ornament_replies_thread_idx on public.ornament_replies(ornament_id, created_at desc, id);
create index ornament_replies_owner_idx on public.ornament_replies(owner_id, created_at desc);

alter table public.ornament_replies enable row level security;
revoke all on public.ornament_replies from anon, authenticated, public;
grant select(id, ornament_id, msg, created_at) on public.ornament_replies to anon, authenticated;
grant insert(ornament_id, msg) on public.ornament_replies to authenticated;
create policy read_replies on public.ornament_replies
  for select to anon, authenticated using (true);
create policy reply_as_self on public.ornament_replies
  for insert to authenticated with check ((select auth.uid()) is not null and (select auth.uid()) = owner_id);

-- Enforce a per-anonymous-identity cooldown and per-thread quota atomically.
-- Owner UUIDs are not readable by visitors; the trigger alone can count them.
create function public.enforce_reply_rules()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_count integer;
  v_last timestamptz;
begin
  new.msg := btrim(regexp_replace(coalesce(new.msg, ''), E'[\\x00-\\x08\\x0B\\x0C\\x0E-\\x1F\\x7F]', '', 'g'));
  if char_length(new.msg) < 1 or char_length(new.msg) > 120 then
    raise exception '回复内容需在 1 到 120 个字符之间' using errcode = '23514';
  end if;
  if v_uid is not null then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_uid::text, 1));
    select max(created_at) into v_last from public.ornament_replies where owner_id = v_uid;
    if v_last is not null and (now() - v_last) < interval '5 seconds' then
      raise exception '发送过于频繁，请稍后再试' using errcode = '23514';
    end if;
    select count(*) into v_count from public.ornament_replies where owner_id = v_uid and ornament_id = new.ornament_id;
    if v_count >= 12 then
      raise exception '已达到每人每个挂饰的回复上限（最多 12 条）' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.enforce_reply_rules() from public, anon, authenticated;
create trigger ornament_replies_enforce_rules
  before insert on public.ornament_replies for each row
  execute function public.enforce_reply_rules();

alter publication supabase_realtime add table public.ornament_replies;
commit;
