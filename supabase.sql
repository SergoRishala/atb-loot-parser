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
create policy "products readable by everyone" on public.products for select to anon, authenticated using (true);
create policy "meta readable by everyone" on public.meta for select to anon, authenticated using (true);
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
