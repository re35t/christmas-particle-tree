begin;

-- 1. Support server-seeded read-only preset gifts (owner_id NULL strictly for presets).
alter table public.ornaments
  add column if not exists is_preset boolean not null default false;

alter table public.ornaments
  alter column owner_id drop not null;

alter table public.ornaments
  drop constraint if exists ornaments_owner_preset_chk;

alter table public.ornaments
  add constraint ornaments_owner_preset_chk
  check (
    (is_preset = true and owner_id is null)
    or (is_preset = false and owner_id is not null)
  );

-- Explicit least-privilege grants (is_preset and owner_id are NOT writable by clients).
revoke all on public.ornaments from anon, authenticated, public;
grant select (id, owner_id, msg, c, a, t, is_preset, created_at) on public.ornaments to anon, authenticated;
grant insert (msg, c, a, t) on public.ornaments to authenticated;
grant update (msg) on public.ornaments to authenticated;
grant delete on public.ornaments to authenticated;

-- 2. Tighten RLS policies (always require auth.uid() match and non-preset rows for writes).
drop policy if exists hang_own on public.ornaments;
create policy hang_own on public.ornaments
  for insert to authenticated
  with check (
    (select auth.uid()) is not null
    and (select auth.uid()) = owner_id
    and is_preset = false
  );

drop policy if exists move_own on public.ornaments;
create policy move_own on public.ornaments
  for update to authenticated
  using (
    (select auth.uid()) = owner_id
    and is_preset = false
  )
  with check (
    (select auth.uid()) = owner_id
    and is_preset = false
  );

drop policy if exists remove_own on public.ornaments;
create policy remove_own on public.ornaments
  for delete to authenticated
  using (
    (select auth.uid()) = owner_id
    and is_preset = false
  );

-- 3. Composite index for fast per-user quota and cooldown checks.
create index if not exists ornaments_owner_created_idx
  on public.ornaments (owner_id, created_at desc);

-- 4. SECURITY INVOKER trigger to sanitize text and enforce per-user quota & cooldown.
create or replace function public.enforce_ornament_rules()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_count integer;
  v_last timestamptz;
begin
  -- Strip ASCII control characters and trim outer whitespace.
  new.msg := btrim(regexp_replace(coalesce(new.msg, ''), E'[\\x00-\\x08\\x0B\\x0C\\x0E-\\x1F\\x7F]', '', 'g'));

  if char_length(new.msg) < 1 or char_length(new.msg) > 120 then
    raise exception '心愿内容需在 1 到 120 个字符之间' using errcode = '23514';
  end if;

  if v_uid is not null then
    -- Defense-in-depth: client requests can never create or modify preset rows.
    new.is_preset := false;

    if tg_op = 'INSERT' then
      select count(*), max(created_at)
        into v_count, v_last
        from public.ornaments
        where owner_id = v_uid
          and is_preset = false;

      if v_count >= 12 then
        raise exception '已达到单人挂饰数量上限（最多 12 个）' using errcode = '23514';
      end if;

      if v_last is not null and (now() - v_last) < interval '5 seconds' then
        raise exception '发送过于频繁，请稍后再试' using errcode = '23514';
      end if;
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_ornament_rules() from public, anon, authenticated;

drop trigger if exists ornaments_enforce_rules_trg on public.ornaments;
create trigger ornaments_enforce_rules_trg
  before insert or update on public.ornaments
  for each row
  execute function public.enforce_ornament_rules();

-- 5. Idempotently seed the 32 initial festive ornaments so the tree renders 100% from Supabase.
insert into public.ornaments (owner_id, is_preset, msg, c, a, t)
select
  null,
  true,
  (array[
    '平安喜乐，万事胜意',
    '愿每个冬天都有温暖相伴',
    '圣诞快乐！',
    '愿你所愿，皆能实现'
  ])[(i % 4) + 1],
  (array[0, 1, 3, 0, 4, 1, 2])[(i % 7) + 1],
  (mod((i * 2.4)::numeric, (2 * pi())::numeric) - case when mod((i * 2.4)::numeric, (2 * pi())::numeric) > pi()::numeric then (2 * pi())::numeric else 0::numeric end)::double precision,
  0.15 + 0.83 * power((i + 0.5) / 32.0, 0.8)
from generate_series(0, 31) as s(i)
where not exists (
  select 1 from public.ornaments where is_preset = true
);

commit;
