-- Товари, які гості знайшли пошуком у магазинах: додаються в базу (server.py, save_found). Уже застосовано.
-- found_at — коли товар уперше додав пошук. Звичайні оновлення бази цього стовпця не чіпають.
alter table public.products add column if not exists found_at timestamptz;
create index if not exists products_found on public.products (found_at) where found_at is not null;

-- нові товари додає; уже додані пошуком — оновлює (ціна, фото, дата); товари з акцій не чіпає
create or replace function public.found_add(p_rows jsonb) returns int language plpgsql set search_path = '' as $$
declare n int; room int;
begin
 select greatest(0, 20000 - count(*)) into room from public.products where found_at is not null;
 with r as (select distinct on (x.key) x.* from jsonb_populate_recordset(null::public.products, p_rows) x
   where x.key <> '' and x.store <> '' and x.name <> '' and x.new_price > 0 order by x.key),
 up as (update public.products p set name = r.name, new_price = r.new_price, old_price = r.old_price, discount = coalesce(r.discount, 0),
    image = coalesce(nullif(r.image, ''), p.image), unit_price = r.unit_price, unit_label = r.unit_label, seen = r.seen
   from r where p.key = r.key and p.found_at is not null),
 ins as (insert into public.products (key, store, name, new_price, old_price, discount, image, url, volume, unit_price, unit_label, promo,
     category, subcategory, category_url, subcategory_url, q, until, seen, run, found_at)
   select key, store, name, new_price, old_price, coalesce(discount, 0), image, url, volume, unit_price, unit_label, promo,
     category, subcategory, category_url, subcategory_url, '["пошук"]', until, seen, 'search', now()
   from r where not exists (select 1 from public.products p where p.key = r.key) order by key limit room
   on conflict (key) do nothing returning 1)
 select count(*) into n from ins;
 return n;
end $$;
revoke all on function public.found_add(jsonb) from public, anon, authenticated;
grant execute on function public.found_add(jsonb) to service_role;

-- оновлення магазину прибирає товари, яких нема серед акцій; знайдене пошуком лишається 7 днів після останньої перевірки ціни.
-- Навмисне очищення з адмінки спершу скидає found_at.
create or replace function public.found_keep() returns trigger language plpgsql set search_path = '' as $$
begin
 if old.seen >= to_char((now() at time zone 'Europe/Kyiv') - interval '7 days', 'YYYY-MM-DD"T"HH24:MI:SS') then return null; end if;
 return old;
end $$;
revoke all on function public.found_keep() from public, anon, authenticated;
create or replace trigger found_keep before delete on public.products for each row when (old.found_at is not null) execute function public.found_keep();
select cron.schedule('found-clean', '10 4 * * *', $$delete from public.products where found_at is not null$$);
