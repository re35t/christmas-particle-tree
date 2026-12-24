begin;
create table public.ornaments (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 msg text not null check (char_length(msg) between 1 and 120 and msg ~ '[^[:space:]]'),
 c smallint not null check (c between 0 and 4),
 a double precision not null check (a between -6.284 and 6.284),
 t double precision not null check (t between 0.03 and 1),
 created_at timestamptz not null default now()
);
create index ornaments_owner_idx on public.ornaments(owner_id);
create index ornaments_recent_idx on public.ornaments(created_at desc,id);
alter table public.ornaments enable row level security;
revoke all on public.ornaments from anon, authenticated, public;
grant select on public.ornaments to anon, authenticated;
grant insert(msg,c,a,t), update(msg,c,a,t), delete on public.ornaments to authenticated;
create policy read_wishes on public.ornaments for select to anon, authenticated using(true);
create policy hang_own on public.ornaments for insert to authenticated with check ((select auth.uid())=owner_id);
create policy move_own on public.ornaments for update to authenticated using ((select auth.uid())=owner_id) with check ((select auth.uid())=owner_id);
create policy remove_own on public.ornaments for delete to authenticated using ((select auth.uid())=owner_id);
alter publication supabase_realtime add table public.ornaments;
commit;
