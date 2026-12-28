-- Аналітика: хто що натискав, радар, рекомендації, картка товару, журнал помилок.
-- Викликає лише сервер (service_role) через /api/admin/an/*; з браузера ці функції недоступні.

-- події за період + товар (pkey), магазин, розділ (v) і чи була дія на радарі
create or replace function an_ev(p_days int, p_excl boolean)
returns table (id bigint, t timestamptz, vid text, sid text, type text, data jsonb, device text, os text, browser text, city text, country text,
  lang text, screen text, ref_host text, utm jsonb, visits int, standalone boolean, is_admin boolean, pkey text, store text, v text, radar boolean)
language sql stable as $$
with e as (select e.*, row_number() over (partition by e.sid order by e.t, e.id) rn,
   e.type in ('visit','page','tab','search','store_open','story_open','category','promo_open','radar_store') nav
  from events e where e.t >= now() - make_interval(days=>p_days)
   and (not p_excl or not coalesce(e.is_admin,false))
   and not exists (select 1 from visitor_labels l where l.vid=e.vid and l.ignore)),
w as (select e.*, max(case when nav then rn end) over (partition by sid order by rn rows between unbounded preceding and 1 preceding) prev from e),
hosts as (select split_part(x.data->>'key','/',3) host, min(x.data->>'store') store from events x
  where x.type in ('product_open','cart_add') and x.data->>'key' like 'http%' and x.data ? 'store' group by 1)
select w.id, w.t, w.vid, w.sid, w.type, w.data, w.device, w.os, w.browser, w.city, w.country, w.lang, w.screen, w.ref_host, w.utm, w.visits, w.standalone, w.is_admin,
  case when w.type in ('product_open','cart_add','cart_remove','out_click') then coalesce(w.data->>'key', w.data->>'url') end,
  case when w.type='out_click' then coalesce(w.data->>'store', h.store) else coalesce(w.data->>'store', w.data->>'name') end,
  coalesce(w.data->>'name',w.data->>'title',w.data->>'cat',w.data->>'tab',w.data->>'sort',left(w.data::text,60)),
  case when w.type='radar_store' or (w.type='tab' and w.data->>'tab'='radar') then true
       when w.type not in ('product_open','cart_add','cart_remove','out_click','store_open') then false
       when w.data ? 'from' then w.data->>'from'='radar'
       else coalesce(n.type='radar_store' or (n.type='tab' and n.data->>'tab'='radar'), false) end
from w left join e n on n.sid=w.sid and n.rn=w.prev
 left join hosts h on w.type='out_click' and h.host=split_part(w.data->>'url','/',3) $$;

-- товари, радар, магазини
create or replace function an_more(p_days int, p_excl boolean default true) returns jsonb language sql stable as $$
with ev as materialized (select * from an_ev(p_days,p_excl)),
pe as (select pkey key, count(*) filter (where type='product_open') opens, count(*) filter (where type='out_click') outs, count(*) filter (where type='cart_add') carts,
   count(distinct vid) people, count(distinct vid) filter (where type='product_open') open_people, count(distinct vid) filter (where type='cart_add') cart_people,
   count(distinct vid) filter (where type='out_click') out_people,
   count(*) filter (where radar and type='product_open') r_opens, count(distinct vid) filter (where radar and type='product_open') r_people,
   count(*) filter (where radar and type='cart_add') r_carts, max(t) last,
   (array_agg(data order by t desc) filter (where data ? 'name'))[1] d
  from ev where type in ('product_open','out_click','cart_add') and pkey is not null group by pkey),
pr as materialized (select pe.*, coalesce(p.name, d->>'name') name, coalesce(p.store, d->>'store') store, coalesce(p.new_price, an_num(d->>'price')) price,
   coalesce(p.discount, an_num(d->>'disc')) disc, p.image, p.key is not null in_db
  from pe left join products p on p.key=pe.key where coalesce(p.name, d->>'name') is not null),
al as (select vid, t, data->>'t' title from ev where type='alert_add')
select jsonb_build_object(
 'products',(select coalesce(jsonb_agg(to_jsonb(x)-'d' order by opens desc, people desc),'[]') from (select * from pr order by opens+outs+carts desc limit 300) x),
 'recs',(select coalesce(jsonb_agg(to_jsonb(x)-'d' order by cart_people desc, open_people desc, last desc),'[]') from (select * from pr where cart_people>0 order by cart_people desc, open_people desc, last desc limit 100) x),
 'stores',(select coalesce(jsonb_agg(x order by opens desc, products desc),'[]') from (select store, count(*) filter (where type in ('store_open','story_open')) opens,
    count(distinct vid) filter (where type in ('store_open','story_open')) people, count(*) filter (where type='product_open') products,
    count(*) filter (where type='out_click') outs, count(*) filter (where type='cart_add') carts, count(*) filter (where type='promo_open') promos
   from ev where store is not null and type in ('store_open','story_open','product_open','out_click','cart_add','promo_open') group by 1) x),
 'radar',jsonb_build_object(
  'kpi',(select jsonb_build_object('opens',count(*) filter (where type='tab' and radar),'people',count(distinct vid) filter (where type='tab' and radar),
     'taps',count(*) filter (where type='radar_store'),'tap_people',count(distinct vid) filter (where type='radar_store'),
     'products',count(*) filter (where radar and type='product_open'),'product_people',count(distinct vid) filter (where radar and type='product_open'),
     'stores',count(*) filter (where radar and type='store_open'),'store_people',count(distinct vid) filter (where radar and type='store_open'),
     'carts',count(*) filter (where radar and type='cart_add'),'cart_people',count(distinct vid) filter (where radar and type='cart_add'),
     'outs',count(*) filter (where radar and type='out_click'),'out_people',count(distinct vid) filter (where radar and type='out_click'),
     'alerts',count(*) filter (where type='alert_add'),'alert_people',count(distinct vid) filter (where type='alert_add'),
     'visitors',count(distinct vid)) from ev),
  'by_day',(select coalesce(jsonb_agg(x order by d),'[]') from (select (t at time zone 'Europe/Kyiv')::date d, count(*) filter (where type='tab') opens, count(distinct vid) filter (where type='tab') people,
     count(*) filter (where type='radar_store') taps, count(*) filter (where type='product_open') products from ev where radar group by 1) x),
  'stores',(select coalesce(jsonb_agg(x order by taps desc, products desc),'[]') from (select store, count(*) filter (where type='radar_store') taps, count(distinct vid) people,
     count(*) filter (where type='product_open') products, count(*) filter (where type='store_open') opens, count(*) filter (where type='cart_add') carts
     from ev where radar and store is not null group by 1) x),
  'products',(select coalesce(jsonb_agg(to_jsonb(x)-'d' order by r_people desc, r_opens desc),'[]') from (select * from pr where r_opens+r_carts>0 order by r_people desc, r_opens desc limit 100) x),
  'people',(select coalesce(jsonb_agg(x order by last desc),'[]') from (select ev.vid, max(l.name) as name, max(device) device, max(city) city, count(*) filter (where type='tab') opens,
     array_agg(distinct store) filter (where type='radar_store') tapped, count(*) filter (where type='radar_store') taps, count(*) filter (where type='product_open') products,
     array_agg(distinct data->>'name') filter (where type='product_open' and data ? 'name') names,
     count(*) filter (where type='store_open') stores, count(*) filter (where type='cart_add') carts, count(*) filter (where type='out_click') outs,
     (select count(*) from al where al.vid=ev.vid) alerts, max(t) last from ev left join visitor_labels l on l.vid=ev.vid where radar group by ev.vid) x),
  'watches',(select coalesce(jsonb_agg(x order by created desc),'[]') from (select w.title, w.emoji, w.min_discount, w.stores, w.created, r.name, r.username, r.chat_id is not null tg, r.is_admin,
     (select coalesce(sum(h.n),0) from watch_hits h where h.watch_id=w.id) hits from watches w join watchers r on r.id=w.watcher_id where not (p_excl and r.is_admin)) x))
) $$;

-- хто саме стоїть за цифрою: люди + їхні дії. p_f — фільтр (типи дій, товар, магазин, запит, пристрій, день, година…)
create or replace function an_who(p_days int, p_excl boolean, p_f jsonb) returns jsonb language sql stable as $$
with ev as materialized (select * from an_ev(p_days, p_excl or p_f ? 'mins')),
sess as (select sid from ev group by sid having not bool_or(type in ('search','store_open','story_open','product_open','cart_add','out_click','category','promo_open'))),
vmax as (select vid, max(coalesce(visits,1)) v from ev group by vid),
s as (select id, lower(btrim(regexp_replace(data->>'q','^\.',''))) q from ev where type in ('search','search_done')),
hit as materialized (select ev.* from ev left join s on s.id=ev.id where
 (not p_f ? 'types' or ev.type in (select jsonb_array_elements_text(p_f->'types')))
 and (not p_f ? 'mins' or t > now() - make_interval(mins=>(p_f->>'mins')::int))
 and (not p_f ? 'key' or pkey = p_f->>'key')
 and (not p_f ? 'store' or store = p_f->>'store')
 and (not p_f ? 'v' or v = p_f->>'v')
 and (not p_f ? 'radar' or radar)
 and (not p_f ? 'q' or s.q = p_f->>'q')
 and (not p_f ? 'w' or p_f->>'w' = any(regexp_split_to_array(s.q,'\s+')))
 and (not p_f ? 'exact' or data->>'q' like '.%')
 and (not p_f ? 'zero' or (coalesce(an_num(data->>'live'),0)=0 and coalesce(an_num(data->>'shown'),0)=0))
 and (not p_f ? 'clicked' or exists (select 1 from ev c where c.sid=ev.sid and c.t>ev.t and c.type in ('product_open','out_click','cart_add')))
 and (not p_f ? 'day' or (t at time zone 'Europe/Kyiv')::date = (p_f->>'day')::date)
 and (not p_f ? 'dow' or extract(isodow from t at time zone 'Europe/Kyiv') = (p_f->>'dow')::int)
 and (not p_f ? 'h' or extract(hour from t at time zone 'Europe/Kyiv') = (p_f->>'h')::int)
 and (not p_f ? 'src' or coalesce(ref_host,'напряму') = p_f->>'src')
 and (not p_f ? 'utm' or (utm is not null and coalesce(utm->>'utm_source', case when utm ? 'fbclid' then 'facebook' when utm ? 'gclid' then 'google ads' end) is not distinct from p_f->>'utm'
      and utm->>'utm_campaign' is not distinct from p_f->>'camp'))
 and (not p_f ? 'device' or coalesce(device,'?') = p_f->>'device')
 and (not p_f ? 'os' or coalesce(os,'?') = p_f->>'os')
 and (not p_f ? 'browser' or coalesce(browser,'?') = p_f->>'browser')
 and (not p_f ? 'screen' or screen = p_f->>'screen')
 and (not p_f ? 'lang' or lang = p_f->>'lang')
 and (not p_f ? 'city' or (city is not distinct from p_f->>'city' and country is not distinct from p_f->>'country'))
 and (not p_f ? 'cities' or city||'|'||country in (select jsonb_array_elements_text(p_f->'cities')))
 and (not p_f ? 'pwa' or coalesce(standalone,false) = (p_f->>'pwa')::boolean)
 and (not p_f ? 'first' or coalesce(visits,1)<=1)
 and (not p_f ? 'new' or not exists (select 1 from events o where o.vid=ev.vid and o.t < now() - make_interval(days=>p_days)))
 and (not p_f ? 'vmin' or exists (select 1 from vmax m where m.vid=ev.vid and m.v between (p_f->>'vmin')::int and (p_f->>'vmax')::int))
 and (not p_f ? 'bounce' or ev.sid in (select sid from sess)))
select jsonb_build_object(
 'n',(select count(*) from hit),'people',(select count(distinct vid) from hit),'sessions',(select count(distinct sid) from hit),
 'persons',(select coalesce(jsonb_agg(x order by n desc, last desc),'[]') from (select h.vid, max(l.name) as name, bool_or(coalesce(h.is_admin,false)) admin,
    max(device) device, max(os) os, max(browser) browser, max(city) city, count(*) n, min(t) first, max(t) last,
    (select jsonb_object_agg(type,n) from (select type, count(*) n from hit k where k.vid=h.vid group by 1) z) what
    from hit h left join visitor_labels l on l.vid=h.vid group by h.vid order by count(*) desc limit 300) x),
 'events',(select coalesce(jsonb_agg(x order by t desc),'[]') from (select h.t, h.vid, h.type, h.data, h.store, h.device, h.city, l.name label from hit h left join visitor_labels l on l.vid=h.vid order by h.t desc limit 300) x)
) $$;

-- картка товару: з бази, а якщо його там уже нема — те, що запам'ятала статистика
create or replace function an_product(p_key text) returns jsonb language sql stable as $$
select jsonb_build_object('item',(select to_jsonb(p) - 'q' - 'run' from products p where p.key=p_key),
 'seen',(select data from events where type in ('product_open','cart_add','cart_remove') and data->>'key'=p_key and data ? 'name' order by t desc limit 1)) $$;

-- журнал: помилки за текстом, днем чи задачею
create or replace function an_logs(p_level text default null, p_msg text default null, p_day date default null, p_job text default null) returns jsonb language sql stable as $$
select coalesce(jsonb_agg(x order by t desc),'[]') from (select t, level, src, inst, job, msg, ctx, left(tb,4000) tb from logs
 where (p_level is null or level=p_level) and (p_msg is null or left(msg,140)=p_msg) and (p_job is null or job=p_job)
  and (p_job is not null or t>now()-interval '14 days') and (p_day is null or (t at time zone 'Europe/Kyiv')::date=p_day)
 order by t desc limit 150) x $$;

revoke all on function an_ev(int,boolean), an_more(int,boolean), an_who(int,boolean,jsonb), an_product(text), an_logs(text,text,date,text) from public, anon, authenticated;
grant execute on function an_ev(int,boolean), an_more(int,boolean), an_who(int,boolean,jsonb), an_product(text), an_logs(text,text,date,text) to service_role;

-- розміри екранів: скільки людей і яка частина екрана дістається сторінці (медіана вікна браузера)
create or replace function an_screens(p_days int, p_excl boolean default true) returns jsonb language sql stable as $$
select coalesce(jsonb_agg(x order by n desc, screen),'[]') from (select screen, device, count(distinct vid) n,
  round(percentile_cont(0.5) within group (order by an_num(data->>'w'))) w, round(percentile_cont(0.5) within group (order by an_num(data->>'h'))) h
 from an_ev(p_days,p_excl) where screen ~ '^[0-9]{3,4}x[0-9]{3,4}$' and device <> 'бот' group by 1,2 order by 3 desc limit 60) x $$;

revoke all on function an_screens(int,boolean) from public, anon, authenticated;
grant execute on function an_screens(int,boolean) to service_role;

-- ── Telegram адміна (notify.py): підсумок дня і скільки людей зараз на сайті. Без адміна, прихованих відвідувачів і ботів ──
create or replace function an_day(p_day date) returns jsonb language sql stable as $$
with b as (select (p_day::timestamp at time zone 'Europe/Kyiv') t0, ((p_day+1)::timestamp at time zone 'Europe/Kyiv') t1, ((p_day-1)::timestamp at time zone 'Europe/Kyiv') tp),
adm as (select distinct vid from events, b where is_admin and t >= b.t0 - interval '30 days' and t < b.t1),
al as (select e.*, e.t >= b.t0 cur from events e, b where e.t >= b.tp and e.t < b.t1
  and not exists (select 1 from adm where adm.vid=e.vid) and not exists (select 1 from visitor_labels l where l.vid=e.vid and l.ignore)),
hum as (select * from al where device is distinct from 'бот'),
ev as (select * from hum where cur),
nw as (select count(*) n from (select distinct vid from ev) v where not exists (select 1 from events x, b where x.vid=v.vid and x.t < b.t0)),
s as (select lower(btrim(regexp_replace(data->>'q','^\.',''))) q, vid, sid, an_num(data->>'db') db from ev where type='search' and coalesce(btrim(data->>'q'),'')<>''),
sd as (select lower(btrim(regexp_replace(data->>'q','^\.',''))) q, max(greatest(coalesce(an_num(data->>'live'),0),coalesce(an_num(data->>'shown'),0))) n from ev where type='search_done' group by 1),
st as (select q, count(*) n, count(distinct vid) people, greatest(max(coalesce(db,0)), coalesce((select n from sd where sd.q=s.q),0)) found from s group by q),
c as (select coalesce(data->>'key',data->>'name') key, count(*) n, count(distinct vid) people, (array_agg(data order by t desc))[1] d
  from ev where type='cart_add' and data ? 'name' group by 1)
select jsonb_build_object(
 'people',(select count(distinct vid) from ev), 'prev',(select count(distinct vid) from hum where not cur), 'new',(select n from nw),
 'sessions',(select count(distinct sid) from ev), 'bots',(select count(distinct vid) from al where cur and device='бот'),
 'searches',(select count(*) from s), 'search_people',(select count(distinct vid) from s),
 'carts',(select count(*) from ev where type='cart_add'), 'cart_people',(select count(distinct vid) from ev where type='cart_add'),
 'outs',(select count(*) from ev where type='out_click'), 'opens',(select count(*) from ev where type='product_open'),
 'top_q',(select coalesce(jsonb_agg(x),'[]') from (select q,n,people from st order by people desc,n desc,q limit 10) x),
 'zero',(select coalesce(jsonb_agg(x),'[]') from (select q,n,people from st where found=0 order by people desc,n desc,q limit 6) x),
 'top_cart',(select coalesce(jsonb_agg(x),'[]') from (select key,n,people,d->>'name' name,d->>'store' store,an_num(d->>'price') price,an_num(d->>'disc') disc from c order by people desc,n desc,key limit 10) x),
 'stores',(select coalesce(jsonb_agg(x),'[]') from (select data->>'store' store, count(distinct vid) people from ev
   where type in ('store_open','radar_store') and data ? 'store' group by 1 order by 2 desc,1 limit 5) x),
 'cities',(select coalesce(jsonb_agg(x),'[]') from (select city, count(distinct vid) n from ev where city is not null group by 1 order by 2 desc,1 limit 6) x),
 'refs',(select coalesce(jsonb_agg(x),'[]') from (select coalesce(ref_host,'напряму') src, count(distinct vid) n from ev where type in ('visit','page') group by 1 order by 2 desc,1 limit 5) x),
 'bad_logins',(select count(*) from admin_log, b where path='/api/admin/login' and status in (401,429) and t>=b.t0 and t<b.t1),
 'errors',(select count(*) from logs, b where level='error' and t>=b.t0 and t<b.t1),
 'bot_new',(select count(*) from watchers, b where chat_id is not null and created>=b.t0 and created<b.t1),
 'db_at',(select max(updated_at) from products)) $$;

create or replace function adm_live() returns int language sql stable as $$
 select count(distinct vid)::int from events where t > now()-interval '10 min' and t <= now()+interval '1 min' and not coalesce(is_admin,false) and device is distinct from 'бот' $$;

revoke all on function an_day(date), adm_live() from public, anon, authenticated;
grant execute on function an_day(date), adm_live() to service_role;

-- Розклад (pg_cron рахує в UTC, тому дві години на вибір, а чи зараз 00 за Києвом, перевіряємо самі; повтори о 00:05 і 00:20 — на випадок збою)
create extension if not exists pg_cron;
select cron.schedule('admin-day', '0,5,20 21,22 * * *', $$select net.http_post('https://naradari.vercel.app/api/cron/admin?k=day', timeout_milliseconds := 55000)
  where extract(hour from now() at time zone 'Europe/Kyiv')=0$$);
select cron.schedule('admin-live', '*/5 * * * *', $$select net.http_post('https://naradari.vercel.app/api/cron/admin?k=live', timeout_milliseconds := 55000) where public.adm_live() >= 10$$);
select cron.schedule('cron-clean', '30 3 * * *', $$delete from cron.job_run_details where end_time < now()-interval '3 days'$$);

-- Денний ліміт запитів до ШІ на ключі сайту: who='*' — усі разом, інакше одна людина
create table if not exists ai_quota (day date not null, who text not null, n int not null default 0, primary key (day, who));
alter table ai_quota enable row level security;
revoke all on ai_quota from public, anon, authenticated;
grant select, insert, update, delete on ai_quota to service_role;

create or replace function ai_take(p_who text, p_one integer, p_all integer) returns text language plpgsql as $$
declare d date := (now() at time zone 'Europe/Kyiv')::date; a int; b int;
begin
 delete from ai_quota where day < d - 40;
 select n into b from ai_quota where day = d and who = '*';
 if coalesce(b, 0) >= p_all then return 'all'; end if;
 insert into ai_quota as q values (d, p_who, 1) on conflict (day, who) do update set n = q.n + 1 where q.n < p_one returning n into a;
 if a is null then return 'one'; end if;
 insert into ai_quota as q values (d, '*', 1) on conflict (day, who) do update set n = q.n + 1;
 return 'ok';
end $$;
revoke all on function ai_take(text, integer, integer) from public, anon, authenticated;
grant execute on function ai_take(text, integer, integer) to service_role;

-- Вкладка «Рекомендації» на сайті: що за 30 днів клало в кошик (потім — відкривало) найбільше різних людей
create or replace function recs_page(p_lim int default 120) returns jsonb language sql stable as $$
with e as (select x.data->>'key' key, x.vid, x.type from events x
   where x.t >= now()-interval '30 days' and x.type in ('cart_add','product_open') and x.data ? 'key'
    and not coalesce(x.is_admin,false) and x.device is distinct from 'бот'
    and not exists (select 1 from visitor_labels l where l.vid=x.vid and l.ignore)),
r as (select key, count(distinct vid) filter (where type='cart_add') c, count(distinct vid) o from e group by 1),
x as (select p.key,p.store,p.name,p.new_price,p.old_price,p.discount,p.image,p.url,p.volume,p.unit_price,p.unit_label,p.promo,p.category,p.subcategory,p.q,p.until,p.pop,
   row_number() over (order by r.c desc, r.o desc, p.discount desc nulls last, p.key) rn
  from r join products p on p.key=r.key)
select coalesce(jsonb_agg(to_jsonb(x)-'rn' order by rn),'[]') from x where rn <= p_lim $$;
revoke all on function recs_page(int) from public, anon, authenticated;
grant execute on function recs_page(int) to service_role;

-- Пропозиції магазинів від відвідувачів
create table if not exists store_ideas (id bigint generated always as identity primary key, at timestamptz not null default now(), name text not null, text text not null default '');
alter table store_ideas enable row level security;
revoke all on store_ideas from public, anon, authenticated;
grant select, insert, delete on store_ideas to service_role;

-- Відгуки й побажання гостей (кружечок «Контакти», contacts.py)
create table if not exists feedback (id bigint generated always as identity primary key, at timestamptz not null default now(), kind text not null default 'review',
 text text not null, contact text not null default '', vid text, ip_hash text, device text, seen boolean not null default false);
create index if not exists feedback_at on feedback (at desc);
alter table feedback enable row level security;
revoke all on feedback from public, anon, authenticated;
grant select, insert, update, delete on feedback to service_role;

-- ── «Сьогодні» (p_days = 0 — від 00:00 за Києвом), закріплені гості, більше про гостя ──
create or replace function an_t0(p_days int) returns timestamptz language sql stable set search_path = '' as $$
 select case when p_days<=0 then date_trunc('day', now() at time zone 'Europe/Kyiv') at time zone 'Europe/Kyiv' else now()-make_interval(days=>p_days) end $$;

-- функції, що рахують за період, беруть початок з an_t0; an_report ще порівнює «сьогодні» з учора до цієї ж години і дає by_hour
do $do$ declare r record; d text; begin
 for r in select p.oid, p.proname from pg_proc p where p.pronamespace='public'::regnamespace and p.proname in ('an_ev','an_who','an_report','heat_ev') loop
  d := pg_get_functiondef(r.oid);
  if d like '%an_t0(%' then continue; end if;
  d := regexp_replace(d, 'now\(\)\s*-\s*make_interval\(days=>p_days\)', 'public.an_t0(p_days)', 'g');
  if r.proname='an_report' then
   d := regexp_replace(d, 'now\(\)\s*-\s*make_interval\(days=>2\*p_days\) tp', 'case when p_days<=0 then public.an_t0(0)-interval ''1 day'' else now()-make_interval(days=>2*p_days) end tp');
   d := replace(d, '(select tp from prm),(select t0 from prm),p_excl', '(select tp from prm),(select tp+(t1-t0) from prm),p_excl');
   d := regexp_replace(d, '''heat'',\s*\(', $x$'by_hour', (select coalesce(jsonb_agg(x order by h),'[]') from (select extract(hour from t at time zone 'Europe/Kyiv')::int h, count(distinct vid) visitors, count(distinct sid) sessions,
     count(*) filter (where type='search') searches, count(*) filter (where type='product_open') opens, count(*) filter (where type='out_click') outs from ev group by 1) x),
 'heat', ($x$);
  end if;
  execute d;
 end loop; end $do$;

alter table visitor_labels add column if not exists pinned boolean not null default false;

create or replace function an_visitors(p_days int, p_q text default '', p_lim int default 300) returns jsonb language sql stable as $$
with ev as (select * from events where t >= an_t0(p_days)),
v as (select vid, min(t) first, max(t) last, count(distinct sid) sessions, count(*) events,
  count(*) filter (where type='search') searches, count(*) filter (where type='product_open') opens, count(*) filter (where type='out_click') outs,
  count(*) filter (where type='cart_add') carts, max(coalesce(visits,1)) visits, bool_or(coalesce(is_admin,false)) admin,
  (array_agg(device order by t desc))[1] device, (array_agg(os order by t desc))[1] os, (array_agg(browser order by t desc))[1] browser,
  (array_agg(city order by t desc) filter (where city is not null))[1] city, (array_agg(country order by t desc) filter (where country is not null))[1] country,
  (array_agg(fp order by t desc) filter (where fp is not null))[1] fp, (array_agg(ip_hash order by t desc) filter (where ip_hash is not null))[1] ip,
  (array_agg(screen order by t desc))[1] screen, (array_agg(coalesce(ref_host,'напряму') order by t))[1] src,
  (array_agg(data->>'q' order by t desc) filter (where type='search'))[1:3] last_q, count(*) filter (where t >= an_t0(0)) today,
  max(least(coalesce(an_num(data->>'secs'),0),14400)) filter (where type='leave') max_secs
  from ev group by vid)
select coalesce(jsonb_agg(x order by x.last desc),'[]') from (
 select v.*, (select min(t) from events e where e.vid=v.vid) first_ever, l.name, l.note, l.tags, coalesce(l.ignore,false) ignore, coalesce(l.pinned,false) pinned,
  (select count(distinct e.vid) from events e where v.fp is not null and e.fp=v.fp and e.vid<>v.vid) same_fp,
  (select count(distinct e.vid) from events e where v.ip is not null and e.ip_hash=v.ip and e.vid<>v.vid) same_ip
 from v left join visitor_labels l using(vid)
 where p_q='' or concat_ws(' ',v.vid,l.name,l.note,array_to_string(l.tags,' '),v.city,v.device,v.os,v.browser) ilike '%'||p_q||'%'
   or exists (select 1 from ev e where e.vid=v.vid and e.type='search' and e.data->>'q' ilike '%'||p_q||'%')
 order by coalesce(l.pinned,false) desc, v.last desc limit p_lim) x $$;

-- усе для інфографіки в профілі гостя: за весь час, без обмеження кількості подій
create or replace function an_visitor_more(p_vid text) returns jsonb language sql stable set search_path = public as $$
with ev as materialized (select * from events where vid=p_vid)
select jsonb_build_object(
 'types',(select coalesce(jsonb_object_agg(type,n),'{}') from (select type, count(*) n from ev group by 1) x),
 'places',(select coalesce(jsonb_agg(x order by n desc),'[]') from (select city, country, count(*) n, max(t) last from ev where city is not null or country is not null group by 1,2) x),
 'devices',(select coalesce(jsonb_agg(x order by last desc),'[]') from (select device, os, browser, (array_agg(screen order by t desc) filter (where screen<>''))[1] screen, bool_or(coalesce(standalone,false)) pwa,
    count(*) n, max(t) last from ev group by 1,2,3) x),
 'hours',(select coalesce(jsonb_agg(jsonb_build_array(h,n)),'[]') from (select extract(hour from t at time zone 'Europe/Kyiv')::int h, count(*) n from ev group by 1) x),
 'days',(select coalesce(jsonb_agg(x order by d),'[]') from (select (t at time zone 'Europe/Kyiv')::date d, count(*) n, count(distinct sid) sessions from ev group by 1) x),
 'searches',(select coalesce(jsonb_agg(x order by n desc, last desc),'[]') from (select lower(btrim(regexp_replace(data->>'q','^\.',''))) q, count(*) n, max(t) last from ev where type='search' and coalesce(data->>'q','')<>'' group by 1 order by 2 desc limit 30) x),
 'stores',(select coalesce(jsonb_agg(x order by n desc),'[]') from (select data->>'store' store, count(*) n from ev where type in ('store_open','story_open','radar_store','product_open','out_click','cart_add') and data ? 'store' group by 1) x),
 'products',(select coalesce(jsonb_agg(x order by adds desc, outs desc, opens desc, last desc),'[]') from (select data->>'key' key, max(data->>'name') as name, max(data->>'store') store, count(*) filter (where type='product_open') opens,
    count(*) filter (where type='cart_add') adds, count(*) filter (where type='cart_remove') rems, count(*) filter (where type='out_click') outs, max(t) last
    from ev where type in ('product_open','cart_add','cart_remove','out_click') and data ? 'key' group by 1 order by 5 desc, 7 desc, 4 desc, 8 desc limit 12) x)) $$;

revoke all on function an_t0(int), an_visitors(int,text,int), an_visitor_more(text) from public, anon, authenticated;
grant execute on function an_t0(int), an_visitors(int,text,int), an_visitor_more(text) to service_role;

-- ── стан пристрою під час візиту (заряд, тема, з'єднання): один рядок на сеанс, пише лише сервер з /api/track ──
create table if not exists guest_env (vid text not null, sid text not null, t0 timestamptz not null default now(), t1 timestamptz not null default now(),
 batt0 smallint, batt1 smallint, chg boolean, data jsonb not null default '{}', primary key (vid, sid));
create index if not exists guest_env_vid on guest_env (vid, t1 desc);
alter table guest_env enable row level security;
revoke all on guest_env from public, anon, authenticated;
grant select, insert, update, delete on guest_env to service_role;

create or replace function guest_env_put(p_vid text, p_sid text, p_batt int, p_chg boolean, p_data jsonb) returns void language sql set search_path = public as $$
 insert into guest_env as g (vid, sid, batt0, batt1, chg, data) values (p_vid, p_sid, p_batt, p_batt, p_chg, p_data)
 on conflict (vid, sid) do update set t1=now(), batt0=coalesce(g.batt0, excluded.batt0), batt1=coalesce(excluded.batt1, g.batt1), chg=coalesce(excluded.chg, g.chg), data=g.data||excluded.data $$;
revoke all on function guest_env_put(text,text,int,boolean,jsonb) from public, anon, authenticated;
grant execute on function guest_env_put(text,text,int,boolean,jsonb) to service_role;

-- останні 14 візитів — у профіль гостя
do $do$ declare d text := pg_get_functiondef('public.an_visitor_more(text)'::regprocedure); begin
 if d not like '%guest_env%' then
  execute replace(d, $x$ 'types',($x$, $x$ 'env',(select coalesce(jsonb_agg(x order by t1 desc),'[]') from (select t0, t1, batt0, batt1, chg, data from guest_env where vid=p_vid order by t1 desc limit 14) x),
 'types',($x$);
 end if; end $do$;

-- ── пристрої гостей: один рядок на гостя; модель і версію системи з рядка браузера розбирає devices.py ──
create or replace function an_devices(p_days int, p_excl boolean default true, p_vid text default null) returns jsonb language sql stable set search_path = public as $$
with g as materialized (select vid, max(t) last, (array_agg(device order by t desc))[1] device, (array_agg(os order by t desc))[1] os, (array_agg(browser order by t desc))[1] browser,
   (array_agg(lang order by t desc) filter (where lang<>''))[1] lang, (array_agg(city order by t desc) filter (where city is not null))[1] city,
   coalesce((array_agg(country order by t desc) filter (where city is not null))[1], (array_agg(country order by t desc) filter (where country is not null))[1]) country,
   bool_or(coalesce(is_admin,false)) admin
  from events e where (p_vid is null or vid=p_vid) and (p_vid is not null or (t >= an_t0(p_days) and (not p_excl or not coalesce(is_admin,false))
   and coalesce(device,'')<>'бот' and not exists (select 1 from visitor_labels l where l.vid=e.vid and l.ignore))) group by vid),
a as materialized (select e.* from events e join g using(vid)),
m as (select vid, min(t) first, max(coalesce(visits,1)) visits, bool_or(coalesce(standalone,false)) pwa,
   (array_agg(coalesce(utm->>'utm_source', nullif(ref_host,''), case when utm ? 'fbclid' and browser='Instagram' then 'instagram' when utm ? 'fbclid' then 'facebook/instagram' when utm ? 'gclid' then 'google ads' end, 'напряму') order by t))[1] src from a group by 1),
u as (select vid, jsonb_agg(ua order by t desc) uas from (select vid, ua, max(t) t from a where ua<>'' group by 1,2) x group by 1),
s as (select vid, jsonb_agg(screen order by t desc) screens from (select vid, screen, max(t) t from a where screen<>'' group by 1,2) x group by 1),
q as (select vid, jsonb_agg(q order by t desc) filter (where i<=12) qs from (select vid, q, t, row_number() over (partition by vid order by t desc) i from (
   select vid, lower(btrim(regexp_replace(data->>'q','^\.',''))) q, max(t) t from a where type='search' and btrim(coalesce(data->>'q',''))<>'' group by 1,2) y) x group by 1),
sh as (select vid, jsonb_agg(store order by n desc, store) shops from (select vid, data->>'store' store, count(*) n from a
   where type in ('store_open','story_open','radar_store','product_open','out_click','cart_add') and coalesce(data->>'store','')<>'' group by 1,2) x group by 1),
-- кошик: скільки товарів було, коли його відкривали востаннє, плюс те, що додали чи прибрали після того
co as (select distinct on (vid) vid, t, coalesce(an_num(data->>'items'),0)::int n from a where type='cart_open' order by vid, t desc),
ck as (select a.vid, a.data->>'key' k, sum(case when type='cart_add' then 1 else -1 end) filter (where a.t<=co.t and co.n>0) b,
   sum(case when type='cart_add' then 1 else -1 end) filter (where co.t is null or a.t>co.t or co.n>0) z
   from a left join co using(vid) where a.type in ('cart_add','cart_remove') and a.data ? 'key' group by 1,2),
c as (select vid, greatest(0, coalesce(max(co.n),0) + coalesce(sum((coalesce(z,0)>0)::int - (coalesce(b,0)>0)::int),0))::int cart from co full join ck using(vid) group by 1),
n as (select x.vid, jsonb_object_agg(k.key, k.value order by x.t1) env from guest_env x join g using(vid), jsonb_each(x.data) k group by 1),
b as (select distinct on (x.vid) x.vid, x.batt1, x.chg from guest_env x join g using(vid) where x.batt1 is not null order by x.vid, x.t1 desc)
select coalesce(jsonb_agg(to_jsonb(x) order by x.last desc),'[]') from (
 select g.*, m.first, m.visits, m.pwa, m.src, l.name, coalesce(u.uas,'[]') uas, coalesce(s.screens,'[]') screens, coalesce(n.env,'{}') env, b.batt1 batt, b.chg, c.cart,
  coalesce(q.qs,'[]') qs, coalesce(sh.shops,'[]') shops
 from g join m using(vid) left join visitor_labels l using(vid) left join u using(vid) left join s using(vid) left join n using(vid) left join b using(vid)
  left join c using(vid) left join q using(vid) left join sh using(vid) order by g.last desc limit 5000) x $$;
revoke all on function an_devices(int,boolean,text) from public, anon, authenticated;
grant execute on function an_devices(int,boolean,text) to service_role;

-- ── з яких мереж заходив гість: IP, місто за IP і тип з'єднання, якщо його назвав браузер ──
-- пише лише сервер з /api/track, читає лише адмінка; старше за 31 день стирається; у щоденні файли історії IP не йде
create table if not exists guest_net (vid text not null, ip text not null, city text, country text, net text, sid text, n int not null default 1,
 t0 timestamptz not null default now(), t1 timestamptz not null default now(), primary key (vid, ip));
create index if not exists guest_net_ip on guest_net (ip) where net is not null;
alter table guest_net enable row level security;
revoke all on guest_net from public, anon, authenticated;
grant select, insert, update, delete on guest_net to service_role;

create or replace function guest_net_put(p_vid text, p_sid text, p_ip text, p_city text, p_country text, p_net text) returns void language sql set search_path = public as $$
 insert into guest_net as g (vid, ip, city, country, net, sid) values (p_vid, p_ip, p_city, p_country, p_net, p_sid)
 on conflict (vid, ip) do update set t1=now(), city=coalesce(excluded.city, g.city), country=coalesce(excluded.country, g.country), net=coalesce(excluded.net, g.net),
  n=g.n+(g.sid is distinct from excluded.sid)::int, sid=excluded.sid $$;

-- без гостя: остання мережа кожного; з гостем: усі його мережі, а ще міста й типи з візитів, коли IP ще не записували
create or replace function guest_nets(p_vid text default null) returns jsonb language sql stable set search_path = public as $$
with k as (select ip, mode() within group (order by net) known from guest_net where net is not null group by 1),
r as (select g.vid, g.ip, g.city, g.country, g.net, g.n, g.t0, g.t1, k.known, count(*) over (partition by g.vid) nets, row_number() over (partition by g.vid order by g.t1 desc) i
  from guest_net g left join k using(ip) where p_vid is null or g.vid=p_vid),
o as (select x.vid, null::text ip, e.city, max(e.country) country, x.data->>'net' net, count(distinct x.sid)::int n, min(x.t0) t0, max(x.t1) t1 from guest_env x
  join lateral (select city, country from events e where e.vid=x.vid and e.sid=x.sid and e.city is not null order by t desc limit 1) e on true
  where p_vid is not null and x.vid=p_vid and x.data->>'net' in ('wifi','cellular','ethernet')
   and x.t1 < coalesce((select min(t0) from guest_net where vid=p_vid), now()) group by 1,3,5)
select coalesce(jsonb_agg(to_jsonb(y) order by y.t1 desc),'[]') from (
 select vid, ip, city, country, net, n, t0, t1, known, nets from r where p_vid is not null or i=1
 union all select vid, ip, city, country, net, n, t0, t1, null, null from o) y $$;

revoke all on function guest_net_put(text,text,text,text,text,text), guest_nets(text) from public, anon, authenticated;
grant execute on function guest_net_put(text,text,text,text,text,text), guest_nets(text) to service_role;
select cron.schedule('guest-net-clean', '40 3 * * *', $$delete from public.guest_net where t1 < now()-interval '31 days'$$);
