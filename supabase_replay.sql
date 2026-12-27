-- ── Відтворення візиту (/admin/replay, replay.html, replay-in.js) ──
-- Гортання, перемикання екранів і списки, які бачив гість. Один рядок — пачка за кілька секунд, пише лише сервер з /api/track.
-- d = [[мс від t, вид, …], …]: s гортання, v розмір вікна, o що відкрито, c перемикач чи список, h повернувся на вкладку, r що показав пошук.
-- Розмови з ШІ й тексти повідомлень сюди не потрапляють.
create table if not exists public.moves (id bigint generated always as identity primary key, t timestamptz not null default now(), vid text not null, sid text not null, d jsonb not null);
create index if not exists moves_vid on public.moves (vid, t);
alter table public.moves enable row level security;
revoke all on public.moves from public, anon, authenticated;
grant select, insert, update, delete on public.moves to service_role;
create index if not exists taps_vid on public.taps (vid, t);

create or replace function public.an_replay(p_vid text) returns jsonb language sql stable set search_path = public as $$
select jsonb_build_object(
 'name',(select name from visitor_labels where vid=p_vid),
 'sids',(select coalesce(jsonb_object_agg(sid,x),'{}') from (select sid, jsonb_build_array((array_agg(screen order by t desc) filter (where screen<>''))[1], (array_agg(device order by t desc))[1],
    (array_agg(os order by t desc))[1], (array_agg(browser order by t desc))[1], (array_agg(city order by t desc) filter (where city is not null))[1], bool_or(coalesce(standalone,false))) x
   from events where vid=p_vid and coalesce(sid,'')<>'' group by sid) q),
 'ev',(select coalesce(jsonb_agg(jsonb_build_array(t,sid,type,data) order by t,id),'[]') from (select id, t, sid, type,
    case when type='search' and data ? 'ai' then '{"ai":1}'::jsonb else data end data
   from events where vid=p_vid and coalesce(sid,'')<>'' and type<>'search_done' and coalesce(path,'') !~ '[?&]edit=' order by t desc, id desc limit 6000) q),
 'tp',(select coalesce(jsonb_agg(jsonb_build_array(t,sid,k,z,case when z='ai' then null else l end,x,y,w) order by t,id),'[]') from
   (select * from taps where vid=p_vid and coalesce(sid,'')<>'' order by t desc, id desc limit 10000) q),
 'mv',(select coalesce(jsonb_agg(jsonb_build_array(t,sid,d) order by t,id),'[]') from (select * from moves where vid=p_vid order by t desc, id desc limit 6000) q)) $$;
revoke all on function public.an_replay(text) from public, anon, authenticated;
grant execute on function public.an_replay(text) to service_role;
