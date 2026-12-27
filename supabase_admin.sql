-- Входи в адмінку: окремий запис на кожен браузер, щоб можна було забрати доступ саме в нього (server.py, is_admin).
-- sid на «l» — старі спільні входи (до 25.46), прив'язані до vid браузера.
create table if not exists admin_sessions (sid text primary key, vid text, created timestamptz not null default now(), seen timestamptz not null default now(), revoked timestamptz);
create index if not exists admin_sessions_vid on admin_sessions (vid);
alter table admin_sessions enable row level security;
revoke all on admin_sessions from public, anon, authenticated;
grant select, insert, update, delete on admin_sessions to service_role;

-- чи діє вхід. Порожній sid — старий вхід без vid: чий він, невідомо, тож діє, лише поки ні в кого старого доступу не забирали
create or replace function admin_check(p_sid text, p_vid text) returns boolean language plpgsql as $$
begin
 if p_sid='' then return not exists (select 1 from admin_sessions where sid like 'l%' and revoked is not null); end if;
 insert into admin_sessions as s (sid,vid) values (p_sid,nullif(p_vid,'')) on conflict (sid) do update set vid=coalesce(excluded.vid,s.vid), seen=now()
  where s.revoked is null and (s.vid is distinct from coalesce(excluded.vid,s.vid) or s.seen < now()-interval '5 minutes');
 return (select revoked is null from admin_sessions where sid=p_sid);
end $$;

create or replace function admin_revoke(p_vid text, p_old text) returns void language plpgsql as $$
begin
 delete from admin_sessions where seen < now()-interval '90 days';
 update admin_sessions set revoked=now() where vid=p_vid and revoked is null;
 insert into admin_sessions(sid,vid,revoked) values (p_old,p_vid,now()) on conflict (sid) do nothing;
end $$;

create or replace function admin_access(p_vid text) returns jsonb language sql stable as $$
select jsonb_build_object('active',count(*) filter (where revoked is null),'revoked',max(revoked)) from admin_sessions where vid=p_vid $$;

revoke all on function admin_check(text,text), admin_revoke(text,text), admin_access(text) from public, anon, authenticated;
grant execute on function admin_check(text,text), admin_revoke(text,text), admin_access(text) to service_role;
