-- Повідомлення гостям, блокування і спільний кошик для «двох акаунтів» однієї людини.
-- Гість = vid у його браузері. Усе викликає лише сервер (service_role): /api/guest і /api/admin/guest.
-- Акаунти об'єднуються лише тоді, коли «це я» натиснули на ОБОХ пристроях.

create table if not exists guest_links (id bigint generated always as identity primary key, a text not null, b text not null,
  status text not null default 'wait' check (status in ('wait','joined','no','cancel')), created timestamptz not null default now(), done timestamptz, check (a <> b));
create unique index if not exists guest_links_wait on guest_links (least(a,b), greatest(a,b)) where status='wait';
create index if not exists guest_links_a on guest_links (a);
create index if not exists guest_links_b on guest_links (b);

-- kind: msg — просто повідомлення, ask — запитання, link — «це теж ваш акаунт?»; yn — відповідь кнопками Так/Ні
create table if not exists guest_msgs (id bigint generated always as identity primary key, vid text not null, kind text not null check (kind in ('msg','ask','link')),
  text text not null default '', yn boolean not null default false, link_id bigint references guest_links(id) on delete cascade,
  created timestamptz not null default now(), seen timestamptz, answer text, answered timestamptz, canceled boolean not null default false);
create index if not exists guest_msgs_vid on guest_msgs (vid, id desc);

create table if not exists guest_blocks (vid text primary key, text text not null default '', created timestamptz not null default now());

create table if not exists guest_groups (id bigint generated always as identity primary key, cart jsonb not null default '{}', fav jsonb not null default '{}', updated timestamptz not null default now());
create table if not exists guest_members (vid text primary key, gid bigint not null references guest_groups(id) on delete cascade, joined timestamptz not null default now(), synced boolean not null default false);
create index if not exists guest_members_gid on guest_members (gid);

alter table guest_links enable row level security;
alter table guest_msgs enable row level security;
alter table guest_blocks enable row level security;
alter table guest_groups enable row level security;
alter table guest_members enable row level security;
revoke all on guest_links, guest_msgs, guest_blocks, guest_groups, guest_members from public, anon, authenticated;
grant select, insert, update, delete on guest_links, guest_msgs, guest_blocks, guest_groups, guest_members to service_role;

-- що показати гостю зараз. Про другий акаунт тут немає нічого, крім самого запитання
create or replace function guest_state(p_vid text) returns jsonb language sql stable as $$
select jsonb_build_object(
 'block',(select jsonb_build_object('text',text) from guest_blocks where vid=p_vid),
 'msgs',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'kind',kind,'text',text,'yn',yn) order by id),'[]') from (select * from guest_msgs
    where vid=p_vid and not canceled and answered is null and (kind<>'msg' or seen is null) order by id limit 10) m),
 'group',(select jsonb_build_object('gid',gid,'synced',synced) from guest_members where vid=p_vid)) $$;

create or replace function guest_seen(p_vid text, p_id bigint) returns void language sql as $$
update guest_msgs set seen=now() where id=p_id and vid=p_vid and seen is null $$;

-- обидва погодились: одна група на двох (або дві групи стають однією)
create or replace function guest_join(p_a text, p_b text) returns void language plpgsql as $$
declare ga bigint; gb bigint;
begin
 perform pg_advisory_xact_lock(hashtext('guest_join'));
 select gid into ga from guest_members where vid=p_a;
 select gid into gb from guest_members where vid=p_b;
 if ga is not null and ga=gb then return; end if;
 if ga is null and gb is null then
  insert into guest_groups default values returning id into ga;
  insert into guest_members(vid,gid) values (p_a,ga),(p_b,ga);
 elsif ga is null then insert into guest_members(vid,gid) values (p_a,gb);
 elsif gb is null then insert into guest_members(vid,gid) values (p_b,ga);
 else
  update guest_groups g set cart=o.cart||g.cart, fav=o.fav||g.fav, updated=now() from guest_groups o where g.id=ga and o.id=gb;
  update guest_members set gid=ga where gid=gb;
  delete from guest_groups where id=gb;
 end if;
end $$;

-- відповідь гостя. Для 'link' приймаємо лише yes/no; повертає ok | wait (чекаємо другий пристрій) | joined | null (нема на що відповідати)
create or replace function guest_answer(p_vid text, p_id bigint, p_answer text) returns text language plpgsql as $$
declare m guest_msgs; l guest_links;
begin
 select * into m from guest_msgs where id=p_id and vid=p_vid and kind<>'msg' and not canceled and answered is null;
 if m.id is null or coalesce(btrim(p_answer),'')='' then return null; end if;
 if m.kind='ask' then
  update guest_msgs set answer=left(btrim(p_answer),1000), answered=now(), seen=coalesce(seen,now()) where id=p_id and answered is null;
  return case when found then 'ok' end;
 end if;
 if p_answer not in ('yes','no') then return null; end if;
 select * into l from guest_links where id=m.link_id for update;            -- дві відповіді одночасно — по черзі
 if l.status<>'wait' then return null; end if;
 update guest_msgs set answer=p_answer, answered=now(), seen=coalesce(seen,now()) where id=p_id and answered is null;
 if not found then return null; end if;
 if p_answer='no' then
  update guest_links set status='no', done=now() where id=l.id;
  update guest_msgs set canceled=true where link_id=l.id and answered is null;
  return 'ok';
 end if;
 if (select count(distinct vid) from guest_msgs where link_id=l.id and answer='yes' and vid in (l.a,l.b)) < 2 then return 'wait'; end if;
 perform guest_join(l.a,l.b);
 update guest_links set status='joined', done=now() where id=l.id;
 return 'joined';
end $$;

-- спільний кошик: пристрій надсилає лише свої зміни. p_first — перший обмін після об'єднання: нічого не губимо, беремо більшу кількість
create or replace function guest_sync(p_vid text, p_set jsonb, p_del jsonb, p_fset jsonb, p_fdel jsonb) returns jsonb language plpgsql as $$
declare g bigint; first boolean; c jsonb; f jsonb; k text; v jsonb;
begin
 select gid, not synced into g, first from guest_members where vid=p_vid;
 if g is null then return null; end if;
 select cart, fav into c, f from guest_groups where id=g for update;
 if not first then
  c := c - array(select jsonb_array_elements_text(p_del));
  f := f - array(select jsonb_array_elements_text(p_fdel));
 end if;
 for k, v in select * from jsonb_each(p_set) loop
  if first and c ? k and (c->k->>'q')::numeric > (v->>'q')::numeric then continue; end if;
  if (c ? k) or (select count(*) from jsonb_object_keys(c)) < 300 then c := c || jsonb_build_object(k, v); end if;
 end loop;
 if (select count(*) from jsonb_object_keys(f)) < 1000 then f := f || p_fset; end if;
 update guest_groups set cart=c, fav=f, updated=now() where id=g and (cart<>c or fav<>f);
 if first then update guest_members set synced=true where vid=p_vid; end if;
 return jsonb_build_object('cart',c,'fav',f,'gid',g);
end $$;

-- роз'єднати: кожен лишається зі своєю копією кошика; групу з одного прибираємо
create or replace function guest_leave(p_vid text) returns boolean language plpgsql as $$
declare g bigint;
begin
 perform pg_advisory_xact_lock(hashtext('guest_join'));
 delete from guest_members where vid=p_vid returning gid into g;
 if g is null then return false; end if;
 if (select count(*) from guest_members where gid=g) < 2 then delete from guest_groups where id=g; end if;
 return true;
end $$;

-- ── адмінка ──
create or replace function guest_admin(p_vid text) returns jsonb language sql stable as $$
select jsonb_build_object(
 'admin',(select exists (select 1 from events where vid=p_vid and is_admin)),
 'block',(select to_jsonb(b) from guest_blocks b where vid=p_vid),
 'msgs',(select coalesce(jsonb_agg(to_jsonb(m) order by id desc),'[]') from (select id,kind,text,yn,link_id,created,seen,answer,answered,canceled from guest_msgs where vid=p_vid and kind<>'link' order by id desc limit 100) m),
 'links',(select coalesce(jsonb_agg(x order by id desc),'[]') from (select l.id, l.status, l.created, l.done, o.vid, n.name,
     (select answer from guest_msgs m where m.link_id=l.id and m.vid=p_vid) mine, (select answer from guest_msgs m where m.link_id=l.id and m.vid=o.vid) other
    from guest_links l cross join lateral (select case when l.a=p_vid then l.b else l.a end vid) o left join visitor_labels n on n.vid=o.vid
    where p_vid in (l.a,l.b) order by l.id desc limit 50) x),
 'members',(select coalesce(jsonb_agg(jsonb_build_object('vid',o.vid,'name',n.name,'joined',o.joined)),'[]') from guest_members me join guest_members o on o.gid=me.gid and o.vid<>me.vid
    left join visitor_labels n on n.vid=o.vid where me.vid=p_vid),
 'cart',(select count(*) from guest_members me join guest_groups g on g.id=me.gid, jsonb_object_keys(g.cart) where me.vid=p_vid)) $$;

create or replace function guest_send(p_vid text, p_kind text, p_text text, p_yn boolean) returns bigint language sql as $$
insert into guest_msgs(vid,kind,text,yn) select p_vid,p_kind,left(btrim(p_text),1500),p_yn where p_kind in ('msg','ask') and btrim(p_text)<>'' returning id $$;

create or replace function guest_link(p_a text, p_b text) returns text language plpgsql as $$
declare i bigint;
begin
 if p_a=p_b then return 'same'; end if;
 if exists (select 1 from guest_members x join guest_members y using(gid) where x.vid=p_a and y.vid=p_b) then return 'joined'; end if;
 insert into guest_links(a,b) values (p_a,p_b) on conflict do nothing returning id into i;
 if i is null then return 'wait'; end if;
 insert into guest_msgs(vid,kind,link_id) values (p_a,'link',i),(p_b,'link',i);
 return 'ok';
end $$;

create or replace function guest_cancel(p_msg bigint, p_link bigint) returns void language plpgsql as $$
begin
 update guest_msgs set canceled=true where id=p_msg and kind<>'link' and answered is null;
 update guest_links set status='cancel', done=now() where id=p_link and status='wait';
 if found then update guest_msgs set canceled=true where link_id=p_link and answered is null; end if;
end $$;

-- себе (браузер, де входили в адмінку) заблокувати не можна
create or replace function guest_block(p_vid text, p_on boolean, p_text text) returns text language plpgsql as $$
begin
 if not p_on then delete from guest_blocks where vid=p_vid; return 'ok'; end if;
 if exists (select 1 from events where vid=p_vid and is_admin) then return 'admin'; end if;
 insert into guest_blocks(vid,text) values (p_vid,left(btrim(p_text),1000)) on conflict (vid) do update set text=excluded.text;
 return 'ok';
end $$;

revoke all on function guest_state(text), guest_seen(text,bigint), guest_join(text,text), guest_answer(text,bigint,text), guest_sync(text,jsonb,jsonb,jsonb,jsonb), guest_leave(text),
 guest_admin(text), guest_send(text,text,text,boolean), guest_link(text,text), guest_cancel(bigint,bigint), guest_block(text,boolean,text) from public, anon, authenticated;
grant execute on function guest_state(text), guest_seen(text,bigint), guest_join(text,text), guest_answer(text,bigint,text), guest_sync(text,jsonb,jsonb,jsonb,jsonb), guest_leave(text),
 guest_admin(text), guest_send(text,text,text,boolean), guest_link(text,text), guest_cancel(bigint,bigint), guest_block(text,boolean,text) to service_role;
