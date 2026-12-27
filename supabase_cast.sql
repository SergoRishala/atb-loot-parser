-- Розсилка гостям (cast.py, вкладка «Розсилка» в адмінці). Виконується після supabase_guest.sql і supabase_stats.sql.
-- Кожен отримувач — рядок у guest_msgs з bc = id розсилки, тож показ на сайті, прочитання й відповіді ті самі, що й в окремих повідомлень.

create table if not exists casts (id bigint generated always as identity primary key, created timestamptz not null default now(),
  kind text not null check (kind in ('msg','ask')), yn boolean not null default false, text text not null, f jsonb not null default '{}', who text not null default '',
  until timestamptz, open boolean not null default false, push boolean not null default false, canceled timestamptz, nonce text unique);
alter table guest_msgs add column if not exists bc bigint references casts(id) on delete cascade;
alter table guest_msgs add column if not exists push timestamptz;                       -- коли пробували надіслати сповіщення застосунку
alter table guest_msgs add column if not exists push_ok boolean not null default false;
alter table guest_msgs add column if not exists adm_read boolean not null default false; -- відповідь гостя адмін уже бачив
alter table guest_msgs add column if not exists re text;                                 -- на що це відповідь: fb:12, idea:3, ans:45
create unique index if not exists guest_msgs_bc on guest_msgs (bc, vid) where bc is not null;
create index if not exists guest_msgs_re on guest_msgs (re) where re is not null;

-- підписка на сповіщення застосунку: одна на браузер гостя
create table if not exists push_subs (endpoint text primary key, vid text not null, p256dh text not null, auth text not null, created timestamptz not null default now(), seen timestamptz not null default now());
create index if not exists push_subs_vid on push_subs (vid);
alter table store_ideas add column if not exists vid text;
alter table store_ideas add column if not exists seen boolean not null default false;

alter table casts enable row level security;
alter table push_subs enable row level security;
revoke all on casts, push_subs from public, anon, authenticated;
grant select, insert, update, delete on casts, push_subs to service_role;
grant update on store_ideas to service_role;

-- гості, яким можна писати, з усім, за чим їх вибираємо. Боти й заблоковані не входять; adm — браузери адміна й приховані в аналітиці
create or replace function cast_base(p_vid text default null)
returns table (vid text, name text, city text, country text, device text, os text, browser text, lang text, src text, first timestamptz, last timestamptz, visits int,
  adm boolean, pwa boolean, push boolean, types text[], stores text[], tags text[], pinned boolean, theme text, net text, batt int)
language sql stable set search_path = public as $$
with e as (select * from events x where p_vid is null or x.vid=p_vid),
g as (select e.vid, min(t) first, max(t) last, max(coalesce(e.visits,1)) visits, bool_or(coalesce(is_admin,false)) admin, bool_or(coalesce(standalone,false)) pwa,
  (array_agg(e.city order by t desc) filter (where e.city is not null))[1] city, (array_agg(e.country order by t desc) filter (where e.city is not null))[1] country,
  (array_agg(e.device order by t desc))[1] device, (array_agg(e.os order by t desc))[1] os, (array_agg(e.browser order by t desc))[1] browser,
  (array_agg(split_part(e.lang,'-',1) order by t desc) filter (where e.lang<>''))[1] lang, coalesce((array_agg(e.ref_host order by t) filter (where e.ref_host is not null))[1],'напряму') src,
  array_agg(distinct e.type) types, coalesce(array_agg(distinct e.data->>'store') filter (where e.data ? 'store'),'{}') stores
  from e group by e.vid)
select g.vid, l.name, g.city, g.country, g.device, g.os, g.browser, g.lang, g.src, g.first, g.last, g.visits, g.admin or coalesce(l.ignore,false), g.pwa,
  exists (select 1 from push_subs s where s.vid=g.vid), g.types, g.stores, coalesce(l.tags,'{}'), coalesce(l.pinned,false), n.data->>'theme', n.data->>'net', coalesce(n.batt1,n.batt0)::int
 from g left join visitor_labels l on l.vid=g.vid
  left join lateral (select * from guest_env v where v.vid=g.vid order by v.t1 desc limit 1) n on true
 where g.device is distinct from 'бот' and not exists (select 1 from guest_blocks b where b.vid=g.vid) $$;

-- чи підходить гість (рядок cast_base) під фільтри. В одному фільтрі досить будь-якого збігу, різні фільтри діють разом.
-- skip — кого адмін прибрав зі списку вручну
create or replace function cast_ok(b jsonb, f jsonb) returns boolean language sql stable set search_path = public as $$
select (not (b->>'adm')::boolean or coalesce((f->>'adm')::boolean,false))
 and (not f ? 'skip' or not f->'skip' ? (b->>'vid'))
 and (not f ? 'city' or f->'city' ? ((b->>'city')||'|'||coalesce(b->>'country','')))
 and (not f ? 'device' or f->'device' ? (b->>'device'))
 and (not f ? 'os' or f->'os' ? (b->>'os'))
 and (not f ? 'browser' or f->'browser' ? (b->>'browser'))
 and (not f ? 'lang' or f->'lang' ? (b->>'lang'))
 and (not f ? 'src' or f->'src' ? (b->>'src'))
 and (not f ? 'theme' or f->'theme' ? (b->>'theme'))
 and (not f ? 'net' or f->'net' ? (b->>'net'))
 and (not f ? 'batt' or (b->>'batt')::int <= (f->>'batt')::int)
 and (not f ? 'pwa' or (b->>'pwa')::boolean = (f->>'pwa')::boolean)
 and (not f ? 'push' or (b->>'push')::boolean = (f->>'push')::boolean)
 and (not f ? 'did' or b->'types' ?| array(select jsonb_array_elements_text(f->'did')))
 and (not f ? 'store' or b->'stores' ?| array(select jsonb_array_elements_text(f->'store')))
 and (not f ? 'tag' or b->'tags' ?| array(select jsonb_array_elements_text(f->'tag')))
 and (not f ? 'pin' or (b->>'pinned')::boolean)
 and (not f ? 'named' or coalesce(b->>'name','')<>'')
 and (not f ? 'vmin' or (b->>'visits')::int >= (f->>'vmin')::int)
 and (not f ? 'vmax' or (b->>'visits')::int <= (f->>'vmax')::int)
 and (not f ? 'seen' or (b->>'last')::timestamptz >= now()-make_interval(days=>(f->>'seen')::int))
 and (not f ? 'away' or (b->>'last')::timestamptz < now()-make_interval(days=>(f->>'away')::int))
 and (not f ? 'fresh' or (b->>'first')::timestamptz >= now()-make_interval(days=>(f->>'fresh')::int))
 and (not f ? 'q' or exists (select 1 from events e where e.vid=b->>'vid' and e.type='search' and strpos(lower(e.data->>'q'), lower(f->>'q'))>0)) $$;

create or replace function cast_people(p_f jsonb, p_vid text default null) returns setof jsonb language sql stable set search_path = public as $$
select j from (select to_jsonb(b) j from cast_base(p_vid) b) x where cast_ok(j, p_f) $$;

-- скільки людей отримає і хто це; facets — усі можливі значення фільтрів із кількістю гостей
create or replace function cast_audience(p_f jsonb, p_facets boolean default false) returns jsonb language sql stable set search_path = public as $$
with p as materialized (select j from cast_people(p_f - 'skip') j),
 a as (select j from p where not coalesce(p_f->'skip','[]') ? (j->>'vid')),
 b as materialized (select j from cast_people(jsonb_build_object('adm', coalesce((p_f->>'adm')::boolean,false))) j where p_facets),
 v as (select k, v, count(*) n from b, lateral (
   select k, j->>k v from unnest(array['device','os','browser','lang','src','theme','net']) k
   union all select 'city', (j->>'city')||'|'||coalesce(j->>'country','')
   union all select 'store', jsonb_array_elements_text(j->'stores') union all select 'tag', jsonb_array_elements_text(j->'tags') union all select 'did', jsonb_array_elements_text(j->'types')
   union all select 'is', x from unnest(array[case when (j->>'pwa')::boolean then 'pwa' end, case when (j->>'push')::boolean then 'push' end, case when (j->>'pinned')::boolean then 'pin' end,
     case when j->>'name'<>'' then 'named' end, case when j ? 'batt' and j->>'batt' is not null then 'batt' end]) x) z where v<>'' group by 1,2)
select jsonb_build_object('n',(select count(*) from a),'push',(select count(*) from a where (j->>'push')::boolean),
 'people',(select coalesce(jsonb_agg(x order by x->>'last' desc),'[]') from (select j - 'types' - 'stores' - 'src' - 'first' x from p order by j->>'last' desc limit 500) y),
 'facets',case when p_facets then (select coalesce(jsonb_object_agg(k,l),'{}') from (select k, jsonb_agg(jsonb_build_array(v,n) order by n desc, v) l from v group by k) z) end,
 'total',case when p_facets then (select count(*) from b) end) $$;

-- p_nonce не дає надіслати те саме двічі, якщо відповідь сервера загубилась
create or replace function cast_send(p_kind text, p_yn boolean, p_text text, p_f jsonb, p_who text, p_days int, p_open boolean, p_push boolean, p_nonce text) returns jsonb
language plpgsql set search_path = public as $$
declare i bigint; n int;
begin
 if btrim(p_text)='' then return jsonb_build_object('err','text'); end if;
 insert into casts(kind,yn,text,f,who,until,open,push,nonce) values (p_kind,p_yn and p_kind='ask',left(btrim(p_text),1500),p_f,left(p_who,1000),
   case when p_days>0 then now()+make_interval(days=>p_days) end,p_open,p_push,p_nonce) on conflict (nonce) do nothing returning id into i;
 if i is null then
  select c.id into i from casts c where nonce=p_nonce;
  return jsonb_build_object('id',i,'n',(select count(*) from guest_msgs where bc=i),'again',true);
 end if;
 insert into guest_msgs(vid,kind,yn,text,bc) select j->>'vid',p_kind,p_yn and p_kind='ask',left(btrim(p_text),1500),i from cast_people(p_f) j;
 get diagnostics n = row_count;
 if n=0 and not p_open then delete from casts where id=i; return jsonb_build_object('err','nobody'); end if;
 return jsonb_build_object('id',i,'n',n);
end $$;

-- гість зайшов, а є розсилки «і тим, хто підійде пізніше»: додаємо його, якщо підходить
create or replace function cast_pull(p_vid text) returns int language plpgsql set search_path = public as $$
declare n int;
begin
 insert into guest_msgs(vid,kind,yn,text,bc) select p_vid,c.kind,c.yn,c.text,c.id from casts c
  where c.open and c.canceled is null and (c.until is null or c.until>now()) and not exists (select 1 from guest_msgs m where m.bc=c.id and m.vid=p_vid)
   and exists (select 1 from cast_people(c.f, p_vid)) order by c.id on conflict do nothing;
 get diagnostics n = row_count; return n;
end $$;

-- те саме, що в supabase_guest.sql, але прострочені розсилки не показуємо; open — є розсилка, під яку гість може підійти
create or replace function guest_state(p_vid text) returns jsonb language sql stable as $$
select jsonb_build_object(
 'block',(select jsonb_build_object('text',text) from guest_blocks where vid=p_vid),
 'msgs',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'kind',kind,'text',text,'yn',yn,'re',re is not null) order by id),'[]') from (select * from guest_msgs
    where vid=p_vid and not canceled and answered is null and (kind<>'msg' or seen is null)
     and not exists (select 1 from casts c where c.id=bc and c.until<now()) order by id limit 10) m),
 'open',(select exists (select 1 from casts c where c.open and c.canceled is null and (c.until is null or c.until>now()) and not exists (select 1 from guest_msgs m where m.bc=c.id and m.vid=p_vid))),
 'group',(select jsonb_build_object('gid',gid,'synced',synced) from guest_members where vid=p_vid)) $$;

create or replace function cast_list() returns jsonb language sql stable set search_path = public as $$
select coalesce(jsonb_agg(x order by id desc),'[]') from (select c.id, c.created, c.kind, c.yn, c.text, c.who, c.until, c.open, c.push, c.canceled, (c.until is not null and c.until<now()) expired, m.*
 from (select * from casts order by id desc limit 100) c cross join lateral (select count(*) n, count(*) filter (where seen is not null) seen, count(*) filter (where answered is not null) answered,
   count(*) filter (where answer='yes') yes, count(*) filter (where answer='no') no, count(*) filter (where push_ok) pushed,
   count(*) filter (where c.push and c.canceled is null and g.push is null and seen is null and not g.canceled and exists (select 1 from push_subs s where s.vid=g.vid)) push_left
  from guest_msgs g where g.bc=c.id) m) x $$;

create or replace function cast_one(p_id bigint) returns jsonb language sql stable set search_path = public as $$
select coalesce(jsonb_agg(x order by answered desc nulls last, seen desc nulls last, name nulls last, vid),'[]') from (select m.vid, l.name, m.seen, m.answer, m.answered, m.canceled, m.push_ok, e.city, e.device, e.os
 from guest_msgs m left join visitor_labels l on l.vid=m.vid
  left join lateral (select (select y.city from events y where y.vid=m.vid and y.city is not null order by t desc limit 1) city, z.device, z.os from events z where z.vid=m.vid order by t desc limit 1) e on true
 where m.bc=p_id order by m.answered desc nulls last, m.seen desc nulls last limit 2000) x $$;

create or replace function cast_cancel(p_id bigint) returns void language plpgsql set search_path = public as $$
begin
 update casts set canceled=now(), open=false where id=p_id and canceled is null;
 update guest_msgs set canceled=true where bc=p_id and answered is null and (kind='ask' or seen is null);
end $$;

-- наступна порція сповіщень: рядки позначаємо одразу, тож двічі одній людині не піде. p_msg — одне окреме повідомлення
create or replace function cast_push_take(p_id bigint, p_lim int, p_msg bigint default null) returns jsonb language sql set search_path = public as $$
with t as (update guest_msgs set push=now() where id in (select m.id from guest_msgs m left join casts c on c.id=m.bc
   where (case when p_msg is null then m.bc=p_id and c.push and c.canceled is null else m.id=p_msg end) and m.push is null and not m.canceled and m.seen is null and m.answered is null
    and exists (select 1 from push_subs s where s.vid=m.vid) order by m.id limit p_lim for update of m skip locked) returning id, vid, text, kind)
select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'text',t.text,'kind',t.kind,'endpoint',s.endpoint,'p256dh',s.p256dh,'auth',s.auth)),'[]') from t join push_subs s on s.vid=t.vid $$;

create or replace function cast_push_done(p_ok jsonb, p_gone jsonb) returns void language sql set search_path = public as $$
update guest_msgs set push_ok=true where id in (select v::bigint from jsonb_array_elements_text(p_ok) v);
delete from push_subs where endpoint in (select jsonb_array_elements_text(p_gone)) $$;

create or replace function push_save(p_vid text, p_endpoint text, p_p256dh text, p_auth text) returns void language sql set search_path = public as $$
delete from push_subs where vid=p_vid and endpoint<>p_endpoint;
insert into push_subs(endpoint,vid,p256dh,auth) values (p_endpoint,p_vid,p_p256dh,p_auth) on conflict (endpoint) do update set vid=excluded.vid, p256dh=excluded.p256dh, auth=excluded.auth, seen=now() $$;

-- ── вхідні: відповіді гостей, відгуки, пропозиції магазинів ──
create or replace function cast_inbox(p_count boolean default false) returns jsonb language sql stable set search_path = public as $$
with x as materialized (
 (select 'ans' src, id, answered at, vid, answer text, text q, kind, bc, null contact, not adm_read new from guest_msgs where answered is not null order by answered desc limit 300)
 union all (select 'fb', id, at, vid, text, null, kind, null, contact, not seen from feedback order by at desc limit 300)
 union all (select 'idea', id, at, vid, text, name, 'idea', null, null, not seen from store_ideas order by at desc limit 300))
select jsonb_build_object('new',(select count(*) from guest_msgs where answered is not null and not adm_read)+(select count(*) from feedback where not seen)+(select count(*) from store_ideas where not seen),
 'items',case when not p_count then (select coalesce(jsonb_agg(z order by at desc),'[]') from (select x.*, l.name, e.city, e.device, e.os, exists (select 1 from push_subs s where s.vid=x.vid) push,
   (select coalesce(jsonb_agg(jsonb_build_object('text',m.text,'at',m.created,'seen',m.seen,'answered',m.answered) order by m.id),'[]') from guest_msgs m where m.re=x.src||':'||x.id and not m.canceled) replies
  from x left join visitor_labels l on l.vid=x.vid
   left join lateral (select (select y.city from events y where y.vid=x.vid and y.city is not null order by t desc limit 1) city, z.device, z.os from events z where z.vid=x.vid order by t desc limit 1) e on true) z) end) $$;

create or replace function cast_read(p_at timestamptz) returns void language sql set search_path = public as $$
update guest_msgs set adm_read=true where answered<=p_at and not adm_read;
update feedback set seen=true where at<=p_at and not seen;
update store_ideas set seen=true where at<=p_at and not seen $$;

create or replace function cast_reply(p_vid text, p_re text, p_text text, p_ask boolean) returns bigint language sql set search_path = public as $$
insert into guest_msgs(vid,kind,text,re) select p_vid, case when p_ask then 'ask' else 'msg' end, left(btrim(p_text),1500), p_re where btrim(p_text)<>'' returning id $$;

do $$ declare r record; begin
 for r in select p.oid::regprocedure f from pg_proc p where p.pronamespace='public'::regnamespace and (p.proname like 'cast\_%' or p.proname in ('push_save','guest_state')) loop
  execute format('revoke all on function %s from public, anon, authenticated', r.f);
  execute format('grant execute on function %s to service_role', r.f);
 end loop; end $$;
