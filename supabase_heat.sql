-- ── Теплова карта натискань (/admin/heatmap, heat.js): кожне натискання на кнопку чи картку ──
-- k — що натиснули («#tHome», «st:АТБ», «card:<ключ товару>»), z — де саме на сторінці («dock», «stories», «band:АТБ»), l — підпис, x/y — точка всередині кнопки (0..1)
create table if not exists public.taps (id bigint generated always as identity primary key, t timestamptz not null default now(), vid text not null, sid text,
 k text not null, z text, l text, x real, y real, w int, device text, os text, browser text, city text, country text, is_admin boolean not null default false);
create index if not exists taps_t on public.taps (t);
create index if not exists taps_k on public.taps (k, t);
create index if not exists taps_sid on public.taps (sid);
alter table public.taps enable row level security;
revoke all on public.taps from public, anon, authenticated;
grant all on public.taps to service_role;

-- натискання за період: точні з taps, а для сеансів до появи taps — відновлені з events (лише ті дії, де кнопку видно однозначно)
create or replace function public.heat_ev(p_days int, p_excl boolean, p_dev text)
returns table (t timestamptz, vid text, k text, z text, l text, device text, os text, browser text, city text, is_admin boolean, exact boolean)
language sql stable set search_path = public as $$
with t0 as (select min(t) t from taps),
raw as (
 select t, vid, k, z, l, device, os, browser, city, is_admin, true exact from taps where t >= now() - make_interval(days=>p_days)
 union all
 select e.t, e.vid, m.k, m.z, m.l, e.device, e.os, e.browser, e.city, coalesce(e.is_admin,false), false
 from events e cross join t0 cross join lateral (select
   case e.type
    when 'tab' then case e.data->>'tab' when 'home' then '#tHome' when 'promos' then '#tPromo' when 'catalog' then '#tCats' when 'compare' then '#tCmp'
      when 'radar' then 'st:radar' when 'shops' then 'on:openShops' when 'alerts' then 'on:openAlerts' end
    when 'cart_open' then '#tCart' when 'search' then '#q' when 'sort_open' then 'on:openSort' when 'suggest_open' then 'st:add'
    when 'store_open' then 'st:'||(e.data->>'store') when 'radar_store' then 'rd:'||(e.data->>'store')
    when 'promo_open' then 'pp:'||(e.data->>'store')||'|'||(e.data->>'i')
    when 'product_open' then 'card:'||(e.data->>'key') when 'cart_add' then 'card:'||(e.data->>'key')||'/+' end k,
   case e.type when 'cart_open' then 'dock' when 'search' then 'top' when 'sort_open' then 'top' when 'suggest_open' then 'stories' when 'radar_store' then 'radar' when 'promo_open' then 'promo'
    when 'store_open' then case when e.data->>'from'='radar' then 'radar' else 'stories' end
    when 'tab' then case when e.data->>'tab'='radar' then 'stories' when e.data->>'tab' in ('shops','alerts') then 'groups' else 'dock' end end z,
   case when e.type in ('product_open','cart_add') then e.data->>'name' when e.type in ('store_open','radar_store','promo_open') then e.data->>'store' end l) m
 where e.t >= now() - make_interval(days=>p_days) and m.k is not null and (t0.t is null or e.t < t0.t + interval '1 day')
  and not exists (select 1 from taps x where x.sid=e.sid)
  -- кошик сам перемальовується після «+» і «−», це не натискання на кнопку «Кошик»
  and not (e.type='cart_open' and exists (select 1 from events c where c.vid=e.vid and c.t between e.t - interval '2 seconds' and e.t and c.type in ('cart_add','cart_remove'))))
select r.* from raw r where r.device is distinct from 'бот'
 and (p_dev = '' or (p_dev = 'pc') = (r.device = 'комп''ютер'))
 and (not p_excl or (not r.is_admin and not exists (select 1 from visitor_labels v where v.vid=r.vid and v.ignore))) $$;

create or replace function public.heat_sum(p_days int, p_excl boolean default true, p_dev text default '') returns jsonb language sql stable set search_path = public as $$
with e as materialized (select * from heat_ev(p_days,p_excl,p_dev))
select jsonb_build_object('n',(select count(*) from e),'people',(select count(distinct vid) from e),'since',(select min(t) from taps),
 'first',(select min(t) from e),'old',(select count(*) from e where not exact),
 'zones',(select coalesce(jsonb_object_agg(z,jsonb_build_array(n,p)),'{}') from (select z, count(*) n, count(distinct vid) p from e where z is not null group by 1) q),
 'rows',(select coalesce(jsonb_agg(jsonb_build_array(k,z,n,p,l) order by n desc),'[]') from (select k, z, count(*) n, count(distinct vid) p,
   (array_agg(l order by t desc) filter (where coalesce(l,'')<>''))[1] l from e group by k,z order by n desc limit 4000) q)) $$;

-- хто натискав: p_k — кнопка, p_z — зона (порожньо = будь-яка)
create or replace function public.heat_who(p_days int, p_excl boolean, p_dev text, p_k text default '', p_z text default '') returns jsonb language sql stable set search_path = public as $$
with e as materialized (select * from heat_ev(p_days,p_excl,p_dev) where (p_k='' or k=p_k) and (p_z='' or z=p_z or (p_k<>'' and z is null)))
select jsonb_build_object('n',(select count(*) from e),'people',(select count(distinct vid) from e),
 'days',(select coalesce(jsonb_agg(jsonb_build_array(d,n) order by d),'[]') from (select (t at time zone 'Europe/Kyiv')::date d, count(*) n from e group by 1) q),
 'what',(select coalesce(jsonb_agg(jsonb_build_array(k,z,n,p,l) order by n desc),'[]') from (select k, max(z) z, count(*) n, count(distinct vid) p,
   (array_agg(l order by t desc) filter (where coalesce(l,'')<>''))[1] l from e group by k order by n desc limit 30) q),
 'persons',(select coalesce(jsonb_agg(q order by n desc, last desc),'[]') from (select e.vid, max(v.name) as name, bool_or(e.is_admin) admin, (array_agg(e.device order by t desc))[1] device,
   (array_agg(e.os order by t desc))[1] os, (array_agg(e.browser order by t desc))[1] browser, (array_agg(e.city order by t desc))[1] city, count(*) n, max(t) last
   from e left join visitor_labels v on v.vid=e.vid group by e.vid order by count(*) desc, max(t) desc limit 200) q)) $$;

revoke all on function public.heat_ev(int,boolean,text), public.heat_sum(int,boolean,text), public.heat_who(int,boolean,text,text,text) from public, anon, authenticated;
grant execute on function public.heat_ev(int,boolean,text), public.heat_sum(int,boolean,text), public.heat_who(int,boolean,text,text,text) to service_role;
