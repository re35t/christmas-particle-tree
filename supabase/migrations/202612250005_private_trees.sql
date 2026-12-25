begin;
create schema private_trees;
revoke all on schema private_trees from public, anon, authenticated;
create table private_trees.trees (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null unique,
 share_token text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text,'-',''),
 title text not null check (length(title) between 1 and 30),
 greeting text not null check (length(greeting)<=120),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
alter table private_trees.trees enable row level security;
create table private_trees.wish_template (
 id uuid primary key default gen_random_uuid(),
 msg text not null check(length(msg) between 1 and 120),
 c integer not null check(c between 0 and 4),
 a double precision not null check(a between -pi() and pi()),
 t double precision not null check(t between 0.03 and 1),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table private_trees.limits (
 bucket text primary key, hits timestamptz[] not null
);
revoke all on all tables in schema private_trees from public, anon, authenticated;

-- Sliding window. The caller returns a status instead of rolling back on rejection.
create function private_trees.allow_request(k text, span interval, cap integer)
returns boolean language plpgsql set search_path='' as $$
declare recent timestamptz[];
begin
 insert into private_trees.limits values(k,'{}') on conflict do nothing;
 select hits into recent from private_trees.limits where bucket=k for update;
 recent := array(select h from unnest(recent) h where h > now()-span);
 if cardinality(recent)>=cap then return false; end if;
 update private_trees.limits set hits=array_append(recent,now()) where bucket=k;
 return true;
end $$;

-- Only the Edge function may supply the verified actor and the hashed IP.
create function public.personal_tree(op text, actor uuid, token text, payload jsonb, ip_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 tr private_trees.trees;
 tbl text;
 wishes jsonb;
 wid uuid;
 n integer;
 title_in text := btrim(payload->>'title');
 greeting_in text := btrim(payload->>'greeting');
 message_in text := btrim(payload->>'msg');
 missing constant jsonb := '{"status":404}';
 invalid constant jsonb := '{"status":400}';
 limited constant jsonb := '{"status":429}';
begin
 if op is null or op not in ('mine','create','read','edit','rotate','delete','add','update','remove') then return invalid; end if;
 if op <> 'read' and actor is null then return '{"status":401}'; end if;
 if op='mine' then
   return jsonb_build_object('token',(select share_token from private_trees.trees where owner_id=actor));
 end if;
 if op in ('create','edit') and (nullif(title_in,'') is null or length(title_in)>30 or greeting_in is null or length(greeting_in)>120) then return invalid; end if;
 if op in ('add','update') and (nullif(message_in,'') is null or length(message_in)>120) then return invalid; end if;
 if op='create' then
   if nullif(ip_hash,'') is null then return invalid; end if;
   perform pg_advisory_xact_lock(202612250005);
   if exists(select from private_trees.trees where owner_id=actor) then return '{"status":409}'; end if;
   select count(*) into n from private_trees.trees;
   if n>=1000 then return '{"status":503}'; end if;
   delete from private_trees.limits where hits[cardinality(hits)] < now()-interval '1 hour';
   if not private_trees.allow_request('ip:'||ip_hash,interval '1 hour',5) then return limited; end if;
   insert into private_trees.trees(owner_id,title,greeting) values(actor,title_in,greeting_in) returning * into tr;
   tbl := 'wishes_'||replace(tr.id::text,'-','');
   execute format('create table private_trees.%I (like private_trees.wish_template including all)',tbl);
   execute format('alter table private_trees.%I enable row level security',tbl);
   execute format('revoke all on private_trees.%I from public, anon, authenticated',tbl);
   if n+1>=800 then raise warning 'Personal tree capacity >= 80%%'; end if;
   return jsonb_build_object('token',tr.share_token);
 end if;

 if op='read' then
   select * into tr from private_trees.trees where share_token=token for share;
 else
   select * into tr from private_trees.trees where share_token=token and owner_id=actor for update;
 end if;
 if not found then return missing; end if;
 tbl := 'wishes_'||replace(tr.id::text,'-','');
 if op='read' then
   execute format('select jsonb_agg(jsonb_build_object(''id'',id,''msg'',msg,''c'',c,''a'',a,''t'',t) order by created_at,id) from private_trees.%I',tbl) into wishes;
   return jsonb_build_object('title',tr.title,'greeting',tr.greeting,'isOwner',coalesce(actor=tr.owner_id,false),'rows',coalesce(wishes,'[]'));
 end if;
 if not private_trees.allow_request('user:'||actor,interval '1 minute',30) then return limited; end if;
 case op
 when 'delete' then
   execute format('drop table private_trees.%I',tbl);
   delete from private_trees.trees where id=tr.id;
   return '{}';
 when 'rotate' then
   update private_trees.trees set share_token=default,updated_at=now() where id=tr.id returning share_token into token;
   return jsonb_build_object('token',token);
 when 'edit' then
   update private_trees.trees set title=title_in,greeting=greeting_in where id=tr.id;
 when 'add' then
   execute format('select count(*) from private_trees.%I',tbl) into n;
   if n>=200 then return '{"status":422}'; end if;
   execute format('insert into private_trees.%I(msg,c,a,t) values($1,$2,$3,$4) returning id',tbl)
    into wid using message_in,(payload->>'c')::integer,(payload->>'a')::float8,(payload->>'t')::float8;
 when 'update' then
   execute format('update private_trees.%I set msg=$1,updated_at=now() where id=$2 returning id',tbl)
    into wid using message_in,(payload->>'id')::uuid;
   if wid is null then return missing; end if;
 when 'remove' then
   execute format('delete from private_trees.%I where id=$1 returning id',tbl) into wid using (payload->>'id')::uuid;
   if wid is null then return missing; end if;
 end case;
 update private_trees.trees set updated_at=now() where id=tr.id;
 return jsonb_build_object('id',wid);
end $$;
revoke all on function public.personal_tree(text,uuid,text,jsonb,text) from public,anon,authenticated;
grant execute on function public.personal_tree(text,uuid,text,jsonb,text) to service_role;
commit;
