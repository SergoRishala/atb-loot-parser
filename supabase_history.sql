-- ── Історія дій: щоденні файли в закритому сховищі, у базі останні 31 день (history.py) ──
-- Файл дня = усі рядки events, taps, moves і guest_env за добу за Києвом. Запити до ШІ з events і підписи натискань у ньому маскуються; самі розмови від 25.57 лежать у moves (вид a).
-- День видаляється з бази лише через hist_drop: файл щойно прочитано і кількість рядків збігається з базою.
insert into storage.buckets (id, name, public) values ('history','history',false) on conflict (id) do update set public=false;

create table if not exists public.hist_days (day date primary key, path text not null, bytes int not null, sha text not null, n jsonb not null, vids text[] not null,
  made_at timestamptz not null default now(), dropped_at timestamptz);
create index if not exists hist_days_vids on public.hist_days using gin (vids);
create index if not exists moves_t on public.moves (t);
create index if not exists guest_env_t on public.guest_env (t0);
alter table public.hist_days enable row level security;
revoke all on public.hist_days from public, anon, authenticated;
grant select, insert, update, delete on public.hist_days to service_role;

create or replace function public.hist_b(p_day date) returns timestamptz language sql stable set search_path='' as $$ select p_day::timestamp at time zone 'Europe/Kyiv' $$;

create or replace function public.hist_n(p_day date) returns jsonb language sql stable set search_path=public as $$
select jsonb_build_object(
 'events',(select count(*) from events where t>=hist_b(p_day) and t<hist_b(p_day+1)),
 'taps',(select count(*) from taps where t>=hist_b(p_day) and t<hist_b(p_day+1)),
 'moves',(select count(*) from moves where t>=hist_b(p_day) and t<hist_b(p_day+1)),
 'env',(select count(*) from guest_env where t0>=hist_b(p_day) and t0<hist_b(p_day+1))) $$;

create or replace function public.hist_day(p_day date) returns jsonb language sql stable set search_path=public as $$
select jsonb_build_object('v',1,'day',p_day,'tz','Europe/Kyiv',
 'events',(select coalesce(jsonb_agg(case when e.type='search' and e.data ? 'ai' then to_jsonb(e)||'{"data":{"ai":1}}' else to_jsonb(e) end order by e.t,e.id),'[]') from events e where t>=hist_b(p_day) and t<hist_b(p_day+1)),
 'taps',(select coalesce(jsonb_agg(case when tp.z='ai' then to_jsonb(tp)||'{"l":null}' else to_jsonb(tp) end order by tp.t,tp.id),'[]') from taps tp where t>=hist_b(p_day) and t<hist_b(p_day+1)),
 'moves',(select coalesce(jsonb_agg(to_jsonb(m) order by m.t,m.id),'[]') from moves m where t>=hist_b(p_day) and t<hist_b(p_day+1)),
 'env',(select coalesce(jsonb_agg(to_jsonb(g) order by g.t0),'[]') from guest_env g where t0>=hist_b(p_day) and t0<hist_b(p_day+1))) $$;

-- make: минулі дні без файлу або ті, куди дійшли запізнілі записи; drop: дні, старші за 31, файл яких актуальний
create or replace function public.hist_todo() returns jsonb language sql stable set search_path=public as $$
with td as (select (now() at time zone 'Europe/Kyiv')::date d),
cut as (select coalesce(max(day),'2000-01-01'::date) d from hist_days where dropped_at is not null),
f as (select least((select min(t) from events where t>=hist_b((select d+1 from cut))),(select min(t) from taps where t>=hist_b((select d+1 from cut))),(select min(t) from moves where t>=hist_b((select d+1 from cut))),(select min(t0) from guest_env where t0>=hist_b((select d+1 from cut)))) t),
days as (select g::date d, hist_n(g::date) n from f, td, generate_series((f.t at time zone 'Europe/Kyiv')::date, td.d-1, interval '1 day') g where f.t is not null),
x as (select days.*, h.n hn, h.sha from days left join hist_days h on h.day=days.d)
select jsonb_build_object(
 'make',(select coalesce(jsonb_agg(d order by d),'[]') from x where hn is distinct from n and (hn is not null or n<>'{"events":0,"taps":0,"moves":0,"env":0}')),
 'drop',(select coalesce(jsonb_agg(jsonb_build_object('day',x.d,'sha',x.sha) order by x.d),'[]') from x, td where hn=n and x.d < td.d-31)) $$;

create or replace function public.hist_left() returns int language sql stable set search_path=public as $$ select jsonb_array_length(j->'make')+jsonb_array_length(j->'drop') from hist_todo() j $$;

create or replace function public.hist_saved(p_day date, p_path text, p_bytes int, p_sha text, p_n jsonb, p_vids text[]) returns boolean language sql set search_path=public as $$
insert into hist_days (day,path,bytes,sha,n,vids) values (p_day,p_path,p_bytes,p_sha,p_n,p_vids)
on conflict (day) do update set path=excluded.path, bytes=excluded.bytes, sha=excluded.sha, n=excluded.n, vids=excluded.vids, made_at=now() where hist_days.dropped_at is null returning true $$;

-- Видаляє один день. Перший запис кожного гостя лишається: інакше давній гість рахувався б як новий.
create or replace function public.hist_drop(p_day date, p_n jsonb) returns boolean language plpgsql set search_path=public as $$
declare a timestamptz := hist_b(p_day); b timestamptz := hist_b(p_day+1);
begin
 if p_day >= (now() at time zone 'Europe/Kyiv')::date-31 then return false; end if;
 perform 1 from hist_days where day=p_day and dropped_at is null and n=p_n for update;
 if not found or hist_n(p_day) is distinct from p_n then return false; end if;
 if exists (select 1 from hist_days where day<p_day and dropped_at is null) then return false; end if;
 delete from events e where e.t>=a and e.t<b and exists (select 1 from events o where o.vid=e.vid and (o.t,o.id)<(e.t,e.id));
 delete from taps where t>=a and t<b;
 delete from moves where t>=a and t<b;
 delete from guest_env where t0>=a and t0<b;
 update hist_days set dropped_at=now() where day=p_day;
 return true;
end $$;

create or replace function public.hist_files(p_vid text) returns jsonb language sql stable set search_path=public as $$
select coalesce(jsonb_agg(day order by day desc),'[]') from hist_days where dropped_at is not null and vids @> array[p_vid] $$;

create or replace function public.hist_list() returns jsonb language sql stable set search_path=public as $$
select jsonb_build_object('keep',31,'items',(select coalesce(jsonb_agg(jsonb_build_object('day',day,'bytes',bytes,'n',n,'guests',cardinality(vids),'indb',dropped_at is null) order by day desc),'[]') from hist_days)) $$;

-- an_replay (supabase_replay.sql): дні, які вже лише у файлах, із бази не беремо
create or replace function public.an_replay(p_vid text) returns jsonb language sql stable set search_path = public as $$
with c as materialized (select hist_b(coalesce(max(day)+1,'2000-01-01'::date)) t0 from hist_days where dropped_at is not null)
select jsonb_build_object(
 'name',(select name from visitor_labels where vid=p_vid),
 'sids',(select coalesce(jsonb_object_agg(sid,x),'{}') from (select sid, jsonb_build_array((array_agg(screen order by t desc) filter (where screen<>''))[1], (array_agg(device order by t desc))[1],
    (array_agg(os order by t desc))[1], (array_agg(browser order by t desc))[1], (array_agg(city order by t desc) filter (where city is not null))[1], bool_or(coalesce(standalone,false))) x
   from events where vid=p_vid and coalesce(sid,'')<>'' and t>=(select t0 from c) group by sid) q),
 'ev',(select coalesce(jsonb_agg(jsonb_build_array(t,sid,type,data) order by t,id),'[]') from (select id, t, sid, type,
    case when type='search' and data ? 'ai' then '{"ai":1}'::jsonb else data end data
   from events where vid=p_vid and coalesce(sid,'')<>'' and type<>'search_done' and coalesce(path,'') !~ '[?&]edit=' and t>=(select t0 from c) order by t desc, id desc limit 6000) q),
 'tp',(select coalesce(jsonb_agg(jsonb_build_array(t,sid,k,z,case when z='ai' then null else l end,x,y,w) order by t,id),'[]') from
   (select * from taps where vid=p_vid and coalesce(sid,'')<>'' and t>=(select t0 from c) order by t desc, id desc limit 10000) q),
 'mv',(select coalesce(jsonb_agg(jsonb_build_array(t,sid,d) order by t,id),'[]') from (select * from moves where vid=p_vid and t>=(select t0 from c) order by t desc, id desc limit 6000) q)) $$;

do $$ declare f text; begin
 for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname='public' and (p.proname like 'hist\_%' or p.proname='an_replay') loop
  execute format('revoke all on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to service_role', f);
 end loop; end $$;
select cron.schedule('history-day','25 21,22,23,2 * * *',$$select net.http_post('https://naradari.vercel.app/api/cron/history', timeout_milliseconds := 280000) where public.hist_left() > 0$$);
