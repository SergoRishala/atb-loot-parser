-- Схема бази в Supabase (проєкт «akcii»). Уже застосована; файл — для довідки.
create extension if not exists pg_trgm with schema extensions;
create table if not exists public.products (
  key text primary key, store text not null, name text not null,
  new_price numeric, old_price numeric, discount int not null default 0,
  image text, url text, volume text, unit_price numeric, unit_label text, promo text,
  category text, subcategory text, category_url text, subcategory_url text,
  q jsonb, until text, seen text, pop int, run text, updated_at timestamptz not null default now());
create index if not exists products_store_disc on public.products (store, discount desc);
create index if not exists products_pop on public.products (pop);
create index if not exists products_run on public.products (run);
create index if not exists products_name_trgm on public.products using gin (name extensions.gin_trgm_ops);
create table if not exists public.meta (k text primary key, v jsonb);
alter table public.products enable row level security;
alter table public.meta enable row level security;
-- політик немає: читає й пише лише сервер секретним ключем (права публічного ключа забрано в кінці файлу)
create or replace function public.showcase(n int default 30) returns setof public.products
language sql stable set search_path = '' as $$
  select (x.p).* from (select p, row_number() over (partition by p.store order by p.discount desc, p.pop) as rn
  from public.products p) x where x.rn <= n $$;
create table if not exists public.logs (id bigint generated always as identity primary key, t timestamptz not null default now(),
  level text not null default 'info', src text, inst text, job text, msg text not null, ctx jsonb, tb text);
create index if not exists logs_t on public.logs (t desc);
create index if not exists logs_job on public.logs (job, t desc);
create index if not exists logs_level on public.logs (level, t desc);
alter table public.logs enable row level security;   -- без політик: лише сервер секретним ключем
create table if not exists public.jobs (id text primary key, status text, title text, snap jsonb, log jsonb, log_from int default 0,
  error text, inst text, src text, cancel boolean not null default false, save boolean not null default false,
  updated_at timestamptz not null default now());
alter table public.jobs enable row level security;   -- без політик: стан задач бачить лише сервер
create table if not exists public.queue (id text primary key, kind text not null default 'update', params jsonb,
  status text not null default 'queued', worker text, created_at timestamptz not null default now(), taken_at timestamptz, finished_at timestamptz);
alter table public.queue enable row level security;   -- черга задач для Mac, лише сервер
-- перегляд: public.stores_summary і public.store_<магазин> (views з security_invoker)
alter table public.queue add column if not exists result jsonb;   -- відповідь Mac на пошук із сайту
create table if not exists public.events (id bigint generated always as identity primary key, t timestamptz not null default now(),
  vid text not null, sid text, type text not null, data jsonb, path text, ref text, ref_host text, device text, os text, browser text, ua text,
  country text, city text, lang text, screen text, tz text, utm jsonb, ip_hash text, visits int, standalone boolean);
alter table public.events enable row level security;   -- статистика відвідувачів, лише сервер
-- public.analytics_summary(p_days) — зведення для адмінки (див. міграцію visitor_events)

-- ═════════ Сповіщення про знижки (сайт + Telegram-бот). Виконати один раз. ═════════
create table if not exists public.watchers(
 id uuid primary key default gen_random_uuid(), chat_id bigint unique, name text,
 is_admin boolean not null default false, paused boolean not null default false, blocked boolean not null default false,
 state jsonb not null default '{}'::jsonb, username text, stores text[], code text, code_exp timestamptz, test_at timestamptz, link_code text unique, link_exp timestamptz,
 created timestamptz not null default now(), last_seen timestamptz not null default now());
create index if not exists watchers_code on public.watchers(code);
create index if not exists watchers_un on public.watchers(username);
create table if not exists public.watcher_tokens(token_hash text primary key,
 watcher_id uuid not null references public.watchers(id) on delete cascade, created timestamptz not null default now());
create index if not exists watcher_tokens_w on public.watcher_tokens(watcher_id);
create table if not exists public.watches(
 id bigint generated always as identity primary key, watcher_id uuid not null references public.watchers(id) on delete cascade,
 title text not null, emoji text, any_pats text[], cat_pats text[], all_pats text[], stores text[],
 min_discount int not null default 1, created timestamptz not null default now(), checked timestamptz);
create index if not exists watches_w on public.watches(watcher_id);
create table if not exists public.watch_seen(watch_id bigint not null references public.watches(id) on delete cascade,
 h bigint not null, price real not null, seen date not null default current_date, primary key(watch_id,h));
create table if not exists public.watch_hits(
 id bigint generated always as identity primary key, watch_id bigint not null references public.watches(id) on delete cascade,
 watcher_id uuid not null references public.watchers(id) on delete cascade, n int not null, items jsonb not null,
 created timestamptz not null default now(), tg_sent timestamptz, read_at timestamptz);
create index if not exists watch_hits_w on public.watch_hits(watcher_id, created desc);
create index if not exists watch_hits_x on public.watch_hits(watch_id);
create table if not exists public.link_tries(id bigint generated always as identity primary key, k text not null, t timestamptz not null default now());
create index if not exists link_tries_t on public.link_tries(t);
alter table public.link_tries enable row level security;
alter table public.watchers enable row level security;
alter table public.watcher_tokens enable row level security;
alter table public.watches enable row level security;
alter table public.watch_seen enable row level security;
alter table public.watch_hits enable row level security;

create or replace function public.wn(t text) returns text language sql immutable set search_path='' as
$$ select ' '||lower(translate(coalesce(t,''), '’ʼ`Ёё"«»“”„().,;:!?/\+-–—_[]*&|™®%', '''''''Ее'||repeat(' ',40)))||' ' $$;

create or replace function public.watch_match(p_any text[], p_cat text[], p_all text[], p_stores text[], p_min int)
returns table(key text,store text,name text,new_price numeric,old_price numeric,discount int,image text,url text,volume text)
language sql stable set search_path='' as $$
 select p.key,p.store,p.name,p.new_price,p.old_price,p.discount,p.image,p.url,p.volume
 from public.products p, lateral (select public.wn(p.name) as t) w
 where p.new_price > 0 and (p_min <= 0 or (p.discount >= p_min and p.discount < 95))
  and (coalesce(cardinality(p_stores),0)=0 or p.store = any(p_stores))
  and (coalesce(cardinality(p_any),0)=0 or w.t like any(p_any))
  and (coalesce(cardinality(p_cat),0)=0 or w.t like any(p_cat))
  and (coalesce(cardinality(p_all),0)=0 or w.t like all(p_all)) $$;

create or replace function public.watch_find(p_any text[], p_cat text[], p_all text[], p_stores text[], p_min int, p_limit int, p_offset int default 0)
returns jsonb language sql stable set search_path='' as $$
 with m as materialized (select * from public.watch_match(p_any,p_cat,p_all,p_stores,p_min))
 select jsonb_build_object('n',(select count(*) from m),
  'items',coalesce((select jsonb_agg(t) from (select * from m order by discount desc,new_price,key limit p_limit offset p_offset) t),'[]'::jsonb)) $$;

create or replace function public.watch_check(p_watch bigint, p_seed boolean default false) returns int
language plpgsql set search_path='' as $$
declare w public.watches; cnt int; its jsonb; st text[];
begin
 select * into w from public.watches where id=p_watch for update;
 if not found then return 0; end if;
 select coalesce(nullif(w.stores,'{}'), stores) into st from public.watchers where id=w.watcher_id;
 with m as materialized (
  select distinct on (h) hashtextextended(x.key,0) h, x.* from public.watch_match(w.any_pats,w.cat_pats,w.all_pats,st,greatest(w.min_discount,1)) x order by h),
 f as materialized (select m.* from m left join public.watch_seen s on s.watch_id=p_watch and s.h=m.h where s.h is null or m.new_price < s.price*0.97),
 up as (insert into public.watch_seen(watch_id,h,price,seen) select p_watch,h,new_price::real,current_date from m
  on conflict(watch_id,h) do update set price=excluded.price, seen=excluded.seen returning 1)
 select (select count(*) from f), (select jsonb_agg(t) from (select store,name,new_price,old_price,discount,image,url from f order by discount desc,new_price limit 12) t)
  into cnt, its;
 if cnt>0 and not p_seed then
  insert into public.watch_hits(watch_id,watcher_id,n,items) values (p_watch,w.watcher_id,cnt,its);
 end if;
 delete from public.watch_seen where watch_id=p_watch and seen < current_date-14;
 update public.watches set checked=now() where id=p_watch;
 return cnt;
end $$;
revoke all on function public.watch_match(text[],text[],text[],text[],int) from public,anon,authenticated;
revoke all on function public.watch_find(text[],text[],text[],text[],int,int,int) from public,anon,authenticated;
revoke all on function public.watch_check(bigint,boolean) from public,anon,authenticated;
grant execute on function public.watch_match(text[],text[],text[],text[],int) to service_role;
grant execute on function public.watch_find(text[],text[],text[],text[],int,int,int) to service_role;
grant execute on function public.watch_check(bigint,boolean) to service_role;

-- ── База закрита для публічного ключа (anon / authenticated): сайт ходить у неї лише через сервер ──
drop policy if exists "products readable by everyone" on public.products;
drop policy if exists "meta readable by everyone" on public.meta;
grant execute on all functions in schema public to service_role;
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke execute on functions from anon, authenticated;
alter default privileges for role postgres revoke execute on functions from public;

-- ═════════ Порівняння цін: однакові товари в різних магазинах (рахує compare.py) ═════════
create table if not exists public.compare_groups (gid text primary key, title text not null, image text, size text, cat text,
  keys text[] not null, run text, created timestamptz not null default now());
alter table public.compare_groups enable row level security;
revoke all on public.compare_groups from public, anon, authenticated;
grant all on public.compare_groups to service_role;
alter table public.compare_groups add column if not exists ext jsonb not null default '[]';
-- що знайшов пошук інших магазинів для кожного товару АТБ (compare.py, seek); на сайт іде лише те, що пройшло перевірку в build
create table if not exists public.compare_found (atb_key text not null, store text not null, items jsonb not null default '[]', at timestamptz not null default now(), primary key (atb_key, store));
create index if not exists compare_found_at on public.compare_found (at);
alter table public.compare_found enable row level security;
revoke all on public.compare_found from public, anon, authenticated;
grant all on public.compare_found to service_role;
-- той самий товар в інших магазинах, для картки товару (товар може бути і знайденим пошуком, тобто лише в ext)
create or replace function public.compare_of(p_key text) returns jsonb language sql stable set search_path = '' as $$
 with g as materialized (select keys, ext from public.compare_groups where keys @> array[p_key] or ext @> jsonb_build_array(jsonb_build_object('key', p_key)) limit 1),
 i as (
  select p.key, p.store, p.name, p.new_price, p.old_price, p.url, p.image, p.volume, p.discount, p.unit_price, p.unit_label
  from g cross join lateral unnest(g.keys) k join public.products p on p.key = k where p.new_price > 0
  union all
  select e.key, e.store, e.name, e.new_price, e.old_price, e.url, e.image, e.volume, e.discount, e.unit_price, e.unit_label
  from g cross join lateral jsonb_to_recordset(g.ext) as e(key text, store text, name text, new_price numeric, old_price numeric, url text, image text,
   volume text, discount numeric, unit_price numeric, unit_label text) where (select 1 from public.products p where p.key = e.key limit 1) is null)
 select coalesce(jsonb_agg(to_jsonb(i) order by new_price, store), '[]'::jsonb) from i $$;
revoke all on function public.compare_of(text) from public, anon, authenticated;
grant execute on function public.compare_of(text) to service_role;
-- чи лишилось що дошукувати (6 — кількість магазинів у SEEK)
create or replace function public.cmp_left() returns bigint language sql stable security definer set search_path = '' as $$
 select case when exists (select 1 from public.meta where k = 'compare' and v->>'enabled' = 'false') then 0 else
  (select count(*) * 6 from public.products where store = 'АТБ')
  - (select count(*) from public.compare_found f join public.products p on p.key = f.atb_key where f.at > now() - interval '24 hours' and p.store = 'АТБ')
  + (select count(*) from public.meta where k = 'compare_seek' and v->>'dirty' = 'true') end $$;
revoke all on function public.cmp_left() from public, anon, authenticated;
select cron.schedule('compare-seek', '* * * * *', $$select net.http_post('https://naradari.vercel.app/api/cron/compare', timeout_milliseconds := 58000) where public.cmp_left() > 0$$);
-- сторінка готового списку; ціни беруться живі з products, зниклі товари самі випадають
create or replace function public.compare_page(p_q text default '', p_cat text default '', p_store text default '', p_sort text default 'pct',
  p_off int default 0, p_lim int default 24) returns jsonb language sql stable set search_path = '' as $$
 with i as materialized (
  select g.gid, g.title, g.image, g.size, g.cat, p.key, p.store, p.name, p.new_price, p.old_price, p.url, p.image as img, p.volume, p.discount, p.unit_price, p.unit_label
  from public.compare_groups g cross join lateral unnest(g.keys) k join public.products p on p.key = k where p.new_price > 0
  union all                                    -- знайдене пошуком у магазині, чого немає в нашій базі
  select g.gid, g.title, g.image, g.size, g.cat, e.key, e.store, e.name, e.new_price, e.old_price, e.url, e.image, e.volume, e.discount, e.unit_price, e.unit_label
  from public.compare_groups g cross join lateral jsonb_to_recordset(g.ext) as e(key text, store text, name text, new_price numeric, old_price numeric, url text, image text,
   volume text, discount numeric, unit_price numeric, unit_label text) where g.ext <> '[]' and (select 1 from public.products p where p.key = e.key limit 1) is null),
 g as materialized (
  select gid, max(title) title, max(image) image, max(size) size, max(cat) cat, count(*) n, min(new_price) lo, max(new_price) hi,
   public.wn(string_agg(name, ' ')) txt, array_agg(store) stores,
   jsonb_agg(jsonb_build_object('key', key, 'store', store, 'name', name, 'new_price', new_price, 'old_price', old_price, 'url', url,
    'image', img, 'volume', volume, 'discount', discount, 'unit_price', unit_price, 'unit_label', unit_label) order by new_price, store) items
  from i group by gid having count(distinct store) > 1),
 q as materialized (select * from g where (p_store = '' or p_store = any(stores)) and not exists (
   select 1 from regexp_split_to_table(btrim(public.wn(p_q)), '\s+') w where w <> '' and position(' ' || w in g.txt) = 0)),
 f as materialized (select * from q where p_cat = '' or cat = p_cat)
 select jsonb_build_object('all', (select count(*) from q), 'n', (select count(*) from f),
  'cats', coalesce((select jsonb_object_agg(cat, c) from (select cat, count(*) c from q group by cat) x), '{}'::jsonb),
  'stores', coalesce((select jsonb_object_agg(s, c) from (select s, count(*) c from g, unnest(stores) s group by s) x), '{}'::jsonb),
  'rows', coalesce((select jsonb_agg(jsonb_build_object('gid', gid, 'title', title, 'image', image, 'size', size, 'cat', cat, 'lo', lo, 'hi', hi, 'items', items) order by rn)
   from (select f.*, row_number() over (order by p_sort = 'atb' and 'АТБ' = any(stores) desc, case p_sort when 'sum' then hi - lo when 'pct' then (hi - lo) / hi else n end desc, hi - lo desc, gid) rn from f) o
   where rn > p_off and rn <= p_off + p_lim), '[]'::jsonb)) $$;
revoke all on function public.compare_page(text,text,text,text,int,int) from public, anon, authenticated;
grant execute on function public.compare_page(text,text,text,text,int,int) to service_role;

-- ═════════ Оновлення бази за розкладом (autoupd.py): плани, запуски, задачі магазинів у queue з kind = 'auto' ═════════
create table if not exists public.upd_plans (id text primary key, at timestamptz not null, rep text not null default '', settings jsonb not null, created_at timestamptz not null default now());
create table if not exists public.upd_runs (id text primary key, plan text, settings jsonb, started_at timestamptz not null default now(), finished_at timestamptz);
alter table public.upd_plans enable row level security;
alter table public.upd_runs enable row level security;
revoke all on public.upd_plans, public.upd_runs from public, anon, authenticated;
grant all on public.upd_plans, public.upd_runs to service_role;
create index if not exists queue_auto on public.queue (status) where kind = 'auto';
-- скільки запитів послати цієї хвилини: до 4 магазинів одночасно; задача без відповіді 6 хвилин вважається обірваною
create or replace function public.upd_left() returns int language sql stable security definer set search_path = '' as $$
 with t as (select count(*) filter (where status = 'queued') q, count(*) filter (where status = 'taken' and taken_at > now() - interval '6 minutes') r,
   count(*) filter (where status = 'taken' and taken_at <= now() - interval '6 minutes') s from public.queue where kind = 'auto' and status in ('queued', 'taken'))
 select greatest(least(q, 4 - r), case when s > 0 or exists (select 1 from public.upd_plans where at <= now())
   or (q + r = 0 and exists (select 1 from public.upd_runs where finished_at is null)) then 1 else 0 end)::int from t $$;
-- узяти одну задачу; двом запитам та сама не дістанеться
create or replace function public.upd_take() returns jsonb language plpgsql set search_path = '' as $$
declare t public.queue;
begin
 perform pg_advisory_xact_lock(20261226);
 update public.queue set status = case when coalesce((params->>'lost')::int, 0) < 2 then 'queued' else 'error' end,
   finished_at = case when coalesce((params->>'lost')::int, 0) < 2 then null else now() end,
   params = params || jsonb_build_object('lost', coalesce((params->>'lost')::int, 0) + 1),
   result = case when coalesce((params->>'lost')::int, 0) < 2 then result else '{"note": "Сервер не встиг, у базі лишилось як було"}'::jsonb end
  where kind = 'auto' and status = 'taken' and taken_at <= now() - interval '6 minutes';
 if (select count(*) from public.queue where kind = 'auto' and status = 'taken') >= 4 then return null; end if;
 update public.queue set status = 'taken', taken_at = now() where id = (select id from public.queue where kind = 'auto' and status = 'queued'
   order by coalesce((params->>'part')::int, 0) desc, created_at, id limit 1) returning * into t;
 return case when t.id is null then null else to_jsonb(t) end;
end $$;
-- прибрати товари магазину, яких немає серед зібраних (крім знайдених пошуком)
create or replace function public.upd_drop(p_store text, p_keep text[]) returns int language plpgsql set search_path = '' as $$
declare n int;
begin
 if coalesce(cardinality(p_keep), 0) = 0 then return 0; end if;
 delete from public.products p where p.store = p_store and p.q is null and not exists (select 1 from unnest(p_keep) h where h = left(md5(p.key), 12));
 get diagnostics n = row_count; return n;
end $$;
-- підсумок бази після оновлення: час, кількість, товари по магазинах
create or replace function public.upd_head(p_time text, p_sec int, p_settings jsonb) returns void language sql set search_path = '' as $$
 insert into public.meta (k, v) select 'db', jsonb_build_object('updated', p_time, 'duration_s', p_sec, 'settings', p_settings,
   'count', sum(c), 'stores', jsonb_object_agg(store, c)) from (select store, count(*) c from public.products group by store) s
 on conflict (k) do update set v = public.meta.v || excluded.v $$;
revoke all on function public.upd_left(), public.upd_take(), public.upd_drop(text, text[]), public.upd_head(text, int, jsonb) from public, anon, authenticated;
grant execute on function public.upd_left(), public.upd_take(), public.upd_drop(text, text[]), public.upd_head(text, int, jsonb) to service_role;
select cron.schedule('update-db', '* * * * *', $$select net.http_post('https://naradari.vercel.app/api/cron/update', timeout_milliseconds := 5000) from generate_series(1, public.upd_left())$$);
