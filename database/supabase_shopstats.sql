-- ═══ Статистика магазинів (сторінка «Статистика» в нижньому доку, shopstats.js) ═══
-- База рахує все сама раз на оновлення й кладе готову відповідь у meta k=shopstats.
-- Сайт лише читає цей рядок (/api/shopstats), ні телефон, ні сервер нічого не рахують.
-- Тут тільки товари й магазини, про гостей нічого немає.

-- тип товару за назвою. Порядок умов важливий: перша, що підійшла, перемагає. null — не впізнали
create or replace function public.shop_type(p_store text, p_name text) returns text
language plpgsql immutable set search_path = '' as $$
declare
 r text := lower(p_name);                                       -- як є: для латинських назв
 t text := replace(replace(translate(lower(p_name), 'aeiopcxy', 'аеіорсху'), '’', ''''), 'ʼ', '''');   -- АТБ пише кирилицю впереміш із латинкою
 pharm boolean := p_store in ('Подорожник','АНЦ','Аптека 9-1-1','Аптека 3і','Бажаємо здоров''я');
 beauty boolean := p_store in ('Ева','Брокард','Мейкап');
 food boolean := not pharm and not beauty and p_store not in ('Sinsay','JYSK','Епіцентр','Rozetka');
begin
 if t ~ '(для (дорослих )?(кот|кіш|кош|собак|цуцен|тварин)|\mкорм\M|наповнювач|котяч|собач)' then return 'pets'; end if;
 if t ~ '(підгуз|пустушк|\mсоска\M|пляшечк|для годуван|іграш|конструктор|ляльк|брязкал|настільна гра|дитяч.{0,20}(пюре|каш|суміш)|пюре.{0,25}(дит|чудо-чадо)|суміш.{0,20}(молочн|дитяч)|розмальовк|пластилін)' or r ~ '\mlego\M' then return 'kids'; end if;
 if food and t ~ '\m(вино|пиво|горілка|коньяк|віскі|ром|джин|лікер|бренді|текіла|шампанське|просекко|вермут|сидр|настоянка|аперитив|напій (винний|алкогольний|слабоалк\S*)|ромовий напій|коктейль (винний|алкогольний))\M' then return 'alco'; end if;
 if t ~ '(ялинк|різдв.{0,20}(прикрас|декор)|прикрас.{0,20}різдв|гірлянд|новорічн|дід мороз|санта|адвент)' and t !~ '(цукерк|шоколад|печиво)' then return 'ny'; end if;
 if t ~ '(для прання|пральн|(миття|для) посуд[уо]|чищен|для унітаз|відбілюв|для (білизн|тканин)|плямовивід|серветк|туалетний папір|папір туалет|рушник.{0,4} папер|губк[аи]\M.{0,20}(кух|посуд|для миття)|для приб|пакет.{0,8} для|освіжувач|миюч.{0,3} засіб|блок.{0,12} туалет|туалетний блок|поліроль)' and t !~ '(пилосос|машина|посудомийна маш)' then return 'chem'; end if;
 if not food or t ~ '\m(шкарпет|колгот|футболк|шорти|капц|халат|рукавич|труси|піжам)' then
  if t ~ '\m(курт|пухов|світшот|бутс|поло\M|велосипедк|бейсболк|тайтс|пальт|сукн|сукон|штан|джинс|кросів|кед|черевик|чобот|чобіт|туфл|босоніж|сандал|тапоч|капц|в''єтнам|шльопан|футболк|сорочк|блуз|спідниц|шорт|светр|худі|толстовк|кофт|кардиган|жилет|піджак|лосин|легінс|колгот|шкарпет|труси|бюстгальтер|бра\M|топ\M|кроп-топ|лонгслів|боді|піжам|халат|купальн|плавк|шапк|шарф|рукавич|сумк|рюкзак|ремін|кепк|комбінез|пуловер|джемпер|майк|костюм|вітровк|парк)' and not beauty and p_store not in ('Епіцентр','JYSK') and t !~ 'для (волос|обличчя)' then return 'cloth'; end if;
 end if;
 if t ~ '(парфум|туалетна вода|одеколон|\mдухи\M|аромат для тіла)' or r ~ '(eau de|parfum)' then return 'perf'; end if;
 if t ~ '(зубн|шампун|для душ|гель-душ|\mмило\M|прокладк|тампон|дезодорант|антиперспірант|бритв|голін|ватн|іригатор|інтимн)' then return 'hyg'; end if;
 if t ~ '(для (шкіри|контуру|обличч|облич|волос|тіла|губ|вій|брів|очей|нігтів|рук|ніг|макіяж|вмиван)|туш\M|помад|міцеляр|сироватка|консилер|\mрум''яна|пудра для|тональн|сонцезахис|хайлайтер|патчі|бальзам-|лак для|фарба для вол)' and p_store not in ('JYSK','Епіцентр') and t !~ '(\mфен\M|плойк|випрямляч|щипці|машинк)' then return 'beauty'; end if;
 if t ~ '\m(телевіз|ноутбук|смартфон|мобільний|планшет|фотоапарат|об''єктив|навушник|монітор|годинник|смарт|колонка|пилосос|праск|чайник|блендер|міксер|мультипіч|мультиварк|мікрохвил|кавоварк|кавомаш|тостер|холодильн|морозильн|пральна маш|посудомийна|духов|варильн|витяжк|бойлер|водонагр|обігрів|конвектор|кондиціонер|вентилятор|фен\M|плойк|випрямляч|тример|епілятор|принтер|роутер|павербанк|зарядн|кабель|ігров|аерогрил|гриль|м''ясоруб|соковитис|робот|зволожувач|машинка для|батарейк|акумулятор)' or r ~ '\m(ssd|usb|iphone|macbook|playstation|xbox)' and t !~ 'чохол' then return 'tech'; end if;
 if t ~ '\m(світильник|люстр|торшер|спот\M|ламп|підвіс\M|бра\M|ліхтар|прожектор|нічник|трек)' then return 'light'; end if;
 if t ~ '\m(диван|крісл|стіл\M|стол|стілець|стільц|ліжк|матрац|матрас|комод|шаф|тумб|полиц|стелаж|банкетк|пуф|табурет|дзеркал|вішалк|вішак|ковдр|подушк|постіл|простирад|підковдр|наволоч|плед|покривал|штор|гардин|тюл|ролет|рушник|килим|ваз|свічк|кошик|рамк|відро|кашпо|горщик|наматрацник|скатертин|декор)' then return 'home'; end if;
 if t ~ '\m(сковор|каструл|тарілк|чашк|мисок|миск|келих|кухол|склянк|ніж\M|ножі|контейнер|термос|термокруж|пляшка для|форма для|деко\M|таця|салатник|столов|ложк|виделк|ополоник|дошка|пательн|блюдо|глечик|набір посуд)' then return 'dish'; end if;
 if t ~ '\m(дрил|шурупов|болгарк|перфорат|лобзик|пила|викрутк|молоток|інструмент|змішувач|раковин|унітаз|ванн|душова|плитк|ламінат|шпалер|фарб|клей|ручка|замок|насос|шланг|газонокос|генератор|зварюв)' and not beauty and not pharm then return 'tools'; end if;
 if food then
  if t ~ '^(крем-сир|сир|масло|молоко|вершки|йогурт)\M' then return 'dairy'; end if;
  if t ~ '(заморож|пельмен|вареник|морозив|млинці|хінкал)' then return 'ice'; end if;
  if t ~ '(цукерк|шоколад|печиво|вафл|батончик|\mторт|тістечк|зефір|мармелад|круасан|пряник|жуйк|гумка жув|драже|халв|рулет біскв|кекс|льодяник|десерт)' then return 'sweet'; end if;
  if t ~ '(\mкав[аи]\M|\mчай\M|какао|цикорі)' then return 'coffee'; end if;
  if t ~ '(чипс|сухарик|горіх|арахіс|насіння|фісташк|снек|попкорн|мигдал|кеш''ю|грінк|крекер)' then return 'snack'; end if;
  if t ~ '(ковбас|сосиск|сардел|м''яс|\mкур(к|я|ч)|свин|ялович|фарш|шинк|бекон|індич|паштет|балик|салям|стейк|ребр|качк)' and t !~ '(смаком|локшин)' then return 'meat'; end if;
  if t ~ '(\mриб|оселед|лосос|сьомг|форел|тунец|тунц|ікра|креветк|скумбр|крабов|кальмар|мідії|шпрот|хек\M|минта|анчоус)' then return 'fish'; end if;
  if t ~ '(\mсир\M|\mсирок|\mсирн|молоко|йогурт|кефір|сметан|вершк|ряжанк|творог|моцарел|\mяйц|масло\M|маргарин|спред|бринз|фета|закваск|айран)' then return 'dairy'; end if;
  if t ~ '(\mнапій|\mвода\M|\mсік\M|нектар|лимонад|енергет|квас\M|\mморс\M|узвар|комбуч|смузі)' then return 'drink'; end if;
  if t ~ '(соус|кетчуп|майонез|гірчиц|олія|оливк|маслин|консерв|марин|квасол|горош|кукурудз|приправ|спец[іи]|\mсіль\M|цукор|борошн|круп|\mрис\M|гречк|макарон|спагет|локшин|вермішел|пластівц|мюслі|вівсян|\mпаста|хліб|батон|лаваш|багет|булгур|кускус|\mсуп|варення|джем|мед\M|\mкаша)' then return 'groc'; end if;
  if t ~ '\m(яблук|банан|апельсин|мандарин|лимон|груш|виноград|ківі|ананас|картопл|цибул|морква|капуст|огір|помідор|томат|буряк|часник|кабач|перець|салат|гриб|печериц|авокадо|хурма|гранат|грейпфрут|зелень|кріп)' then return 'veg'; end if;
 end if;
 if pharm then return case when t ~ '(крем|\mгель|флюїд|лосьйон|молочко|емульс|тонік|спрей для тіла|маска|олійка)' and t !~ '(мазь|таблет|капс|для нос|назал)' then 'beauty' else 'med' end; end if;
 if beauty then return 'beauty'; end if;
 if p_store = 'Sinsay' then return 'cloth'; end if;
 if p_store = 'JYSK' then return 'home'; end if;
 return null;
end $$;

-- товари зі знижкою з готовим типом: звідси сторінка бере ряд із 20 товарів під смужкою чи сектором.
-- win — у скільки разів цей самий товар дорожчий деінде (лише якщо тут найнижча ціна з пар «Порівняння»)
create table if not exists public.shop_goods (key text primary key, s text not null, t text, d int not null, np numeric not null, op numeric, pic boolean, win numeric, nm text);
create index if not exists shop_goods_st on public.shop_goods (s, t, d desc);
alter table public.shop_goods enable row level security;
revoke all on public.shop_goods from public, anon, authenticated;
grant select on public.shop_goods to service_role;

create or replace function public.shop_goods_fill() returns void
language sql set search_path = '' as $$
 delete from public.shop_goods where true;
 insert into public.shop_goods(key, s, t, d, np, op, pic, win, nm)
 with i as (select g.gid, p.key, p.store s, p.new_price np from public.compare_groups g join public.products p on p.key = any(g.keys) where p.new_price > 0
   union all select g.gid, null, e->>'store', (e->>'new_price')::numeric from public.compare_groups g, jsonb_array_elements(coalesce(g.ext, '[]'::jsonb)) e
   where (e->>'new_price')::numeric > 0 and not exists (select 1 from public.products p where p.key = e->>'key')),
 w as (select key, np, min(np) over (partition by gid) lo, max(np) over (partition by gid) hi from i),
 v as (select key, max(round(hi / lo, 3)) win from w where key is not null and np = lo and hi > lo and hi <= lo * 3 group by key)
 select p.key, p.store, public.shop_type(p.store, p.name), greatest(coalesce(p.discount, 0), 0), p.new_price, p.old_price, coalesce(p.image, '') <> '', v.win, p.name
 from public.products p left join v using (key) where p.new_price > 0 and (p.discount between 1 and 99 or v.win is not null) $$;

-- ряд товарів. p_type: '' — усі, '-' — тип не впізнали. p_mode: d найбільші знижки, half від −50%, h0…h9 десятки відсотків,
-- sv економія в гривнях, lt до 50 ₴, mp ціна біля типової, nine ціни на дев'ятку, win тут дешевше, ніж деінде, ty по одному з кожного типу
create or replace function public.shop_goods_row(p_store text, p_type text default '', p_mode text default 'd', p_lim int default 20) returns jsonb
language sql stable set search_path = '' as $$
 with a as (select * from public.shop_goods g where g.s = p_store and (p_type = '' or g.t = p_type or (p_type = '-' and g.t is null))
   and case when p_mode = 'win' then win is not null else d between 1 and 99 end
   and case when p_mode = 'half' then d >= 50 when p_mode ~ '^h[0-9]$' then d / 10 = substr(p_mode, 2)::int when p_mode = 'sv' then op > np when p_mode = 'lt' then np <= 50
     when p_mode = 'nine' then np >= 1 and (floor(np)::bigint % 10 = 9 or round(np % 1, 2) >= .9) when p_mode = 'ty' then t is not null else true end),
 md as materialized (select percentile_cont(.5) within group (order by np)::numeric m from a),
 b as (select a.*, row_number() over (partition by a.nm, a.np order by a.d desc, a.key) dup, row_number() over (partition by a.t order by a.pic desc, a.d desc, a.op - a.np desc nulls last, a.key) rt from a),
 c as (select b.key, row_number() over (order by b.pic desc,
     case p_mode when 'sv' then np - op when 'lt' then np when 'mp' then abs(np - md.m) when 'win' then -win else -d end, op - np desc nulls last, b.key) rn
   from b, md where dup = 1 and (p_mode <> 'ty' or rt = 1) order by rn limit least(greatest(p_lim, 1), 40))
 select jsonb_build_object('rows', coalesce((select jsonb_agg((select to_jsonb(p) - 'run' - 'updated_at' - 'seen' - 'category_url' - 'subcategory_url' from public.products p where p.key = c.key) order by c.rn) from c where exists (select 1 from public.products p where p.key = c.key)), '[]'::jsonb)) $$;

-- ключі товарів магазину зі знижкою за типами ('-' — тип не впізнали): рядок категорій угорі сторінки магазину
create or replace function public.shop_types_map(p_store text) returns jsonb
language sql stable set search_path = '' as $$
 select coalesce(jsonb_object_agg(t, k), '{}'::jsonb) from (select coalesce(g.t, '-') t, jsonb_agg(g.key order by g.key) k from public.shop_goods g where g.s = p_store and g.d between 1 and 99 group by 1) q $$;

create or replace function public.shop_stats() returns jsonb
language sql stable set search_path = '' as $$
with a as materialized (
  select p.key, p.store s, p.new_price np, p.old_price op, p.discount d, p.image, p.pop, sg.t
  from public.products p join public.shop_goods sg using (key) where p.discount between 1 and 99 and p.new_price > 0),
 st as (select s, count(*) n, min(d) mn, max(d) mx, round(avg(d), 1) av,
   percentile_disc(.1) within group (order by d) p10, percentile_disc(.5) within group (order by d) md, percentile_disc(.9) within group (order by d) p90,
   count(*) filter (where d >= 50) d50, count(*) filter (where np <= 50) lt50, count(*) filter (where op > np) no,
   round(percentile_cont(.5) within group (order by np)::numeric) mp, round(coalesce(avg(op - np) filter (where op > np), 0)) sv,
   round(coalesce(max(op - np) filter (where op > np), 0)) smx, round(coalesce(sum(op - np) filter (where op > np), 0)) ssum,
   count(*) filter (where np >= 1 and (floor(np)::bigint % 10 = 9 or round(np % 1, 2) >= .9)) nine,
   (array_agg(key order by d desc, (image is null or image = ''), op - np desc nulls last, key))[1] top
   from a group by s),
 h as (select s, jsonb_agg(coalesce(c, 0) order by b) h from (select x.s, b, (select count(*) from a where a.s = x.s and a.d / 10 = b) c from st x, generate_series(0, 9) b) q group by s),
 al as (select store s, count(*) c from public.products group by store),                                      -- усі товари бази, і без знижки
 ts as (select t, s, count(*) n, round(avg(d), 1) av, max(d) mx from a where t is not null group by t, s),
 tt as (select t, count(*) n, round(avg(d), 1) av, (array_agg(key order by d desc, op - np desc nulls last, key) filter (where image <> ''))[1] top from a where t is not null group by t),
 rec as (select (select key from a where op > np and image <> '' order by d desc, op - np desc limit 1) pct,
   (select key from a where op > np and image <> '' order by op - np desc, key limit 1) uah,
   (select key from a where op > np and image <> '' order by np, d desc, key limit 1) cheap,
   (select key from a where op > np and image <> '' order by np desc, key limit 1) dear),
 -- той самий товар у різних магазинах: готові пари вкладки «Порівняння»
 i as (select g.gid, p.store s, p.new_price np from public.compare_groups g join public.products p on p.key = any(g.keys) where p.new_price > 0
   union all select g.gid, e->>'store', (e->>'new_price')::numeric from public.compare_groups g, jsonb_array_elements(coalesce(g.ext, '[]'::jsonb)) e
   where (e->>'new_price')::numeric > 0 and not exists (select 1 from public.products p where p.key = e->>'key')),
 m as (select gid, s, min(np) np from i group by gid, s),
 w as (select m.*, min(np) over (partition by gid) lo, max(np) over (partition by gid) hi, count(*) over (partition by gid) c from m),
 sm as (select s, count(*) n, count(*) filter (where np = lo) win, round(avg(np / lo * 100 - 100), 1) ov from w where c > 1 and hi > lo and hi <= lo * 3 group by s),
 gp as (select gid, min(lo) lo, min(hi) hi, min(s) filter (where np = lo) sl, min(s) filter (where np = hi) sh from w where c > 1 and hi > lo and hi <= lo * 3 group by gid)
select jsonb_build_object(
 'at', now(), 'n', (select count(*) from a), 'sum', (select sum(ssum) from st), 'av', (select round(avg(d), 1) from a), 'typed', (select count(t) from a),
 'stores', (select jsonb_agg(to_jsonb(st) || jsonb_build_object('h', h.h, 'all', al.c) order by n desc) from st join h using (s) join al using (s)),
 'types', (select jsonb_agg(to_jsonb(tt) || jsonb_build_object('st', (select jsonb_agg(jsonb_build_array(s, n, av, mx) order by av desc) from ts where ts.t = tt.t)) order by n desc) from tt),
 'rec', (select to_jsonb(rec) from rec),
 'same', jsonb_build_object('n', (select count(*) from gp), 'st', (select jsonb_agg(to_jsonb(sm) order by n desc) from sm),
   'gap', (select jsonb_agg(to_jsonb(q) || (select jsonb_build_object('title', title, 'image', image, 'size', size) from public.compare_groups where gid = q.gid)) from (select * from gp where lo >= 20 order by hi / lo desc, gid limit 12) q)),
 -- товари, на які є посилання вище, цілком: сторінка відкриває їх без додаткових запитів
 'items', (select jsonb_object_agg(p.key, to_jsonb(p) - 'run' - 'updated_at' - 'seen' - 'category_url' - 'subcategory_url') from public.products p
   where p.key in (select top from st union select top from tt union select unnest(array[pct, uah, cheap, dear]) from rec))) $$;

-- рахує наново, лише коли змінилася база або пари порівняння. pg_cron кличе раз на 10 хвилин
create or replace function public.shop_stats_refresh(p_force boolean default false) returns boolean
language plpgsql set search_path = '' as $$
declare ver text; j jsonb;
begin
 select md5(string_agg(k || x, '|' order by k)) into ver from (
   select k, coalesce(m.v->>'updated', '') || coalesce(m.v->>'merged', '') || coalesce(m.v->>'count', '') || coalesce(m.v->>'at', '') x from public.meta m where k in ('db', 'compare_info')) q;
 if not p_force and exists (select 1 from public.meta where k = 'shopstats' and meta.v->>'v' = ver) then return false; end if;
 perform public.shop_goods_fill();
 j := public.shop_stats();
 if coalesce((j->>'n')::int, 0) = 0 then raise exception 'порожня база: лишаємо стару статистику'; end if;      -- відкочує й shop_goods
 insert into public.meta(k, v) values ('shopstats', j || jsonb_build_object('v', ver)) on conflict (k) do update set v = excluded.v;
 return true;
end $$;

revoke all on function public.shop_type(text, text), public.shop_goods_fill(), public.shop_goods_row(text, text, text, int), public.shop_types_map(text), public.shop_stats(), public.shop_stats_refresh(boolean) from public, anon, authenticated;
grant execute on function public.shop_type(text, text), public.shop_goods_fill(), public.shop_goods_row(text, text, text, int), public.shop_types_map(text), public.shop_stats(), public.shop_stats_refresh(boolean) to service_role;
select cron.schedule('shop-stats', '*/10 * * * *', 'select public.shop_stats_refresh()');
