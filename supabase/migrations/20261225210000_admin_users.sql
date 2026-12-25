-- 운영자: 유저 찾기 · 지급/회수 · 닉네임 · 이용 정지 (2026-12-25). 부르기 전에 함수 쪽에서 운영자 계정 + 비밀번호를 확인함

alter table app.game_accounts add column ban_until timestamptz, add column ban_reason text;

-- 운영자가 한 일은 모두 남김
create table app.admin_log (
  -- 화면이 정한 번호: 답을 못 받아 다시 보내도 두 번 지급되지 않음
  request_id uuid primary key,
  admin_id uuid not null references app.game_accounts (id),
  account_id uuid not null references app.game_accounts (id),
  op text not null,
  detail jsonb not null,
  created_at timestamptz not null default now()
);
create index admin_log_account on app.admin_log (account_id, created_at desc);
alter table app.admin_log enable row level security;
revoke all on app.admin_log from public, anon, authenticated, service_role;

create or replace function app.account_json(a app.game_accounts) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', a.id, 'uid', a.uid, 'nickname', a.nickname,
    'data', a.data, 'settings', a.settings,
    'version', a.version, 'settingsVersion', a.settings_version,
    'localImported', a.local_imported_at is not null,
    'createdAt', a.created_at, 'lastPlayedAt', a.last_played_at,
    'methods', coalesce((select jsonb_agg(jsonb_build_object('provider', m.provider, 'gameId', m.game_id) order by m.provider)
                         from app.login_methods m where m.account_id = a.id), '[]'::jsonb),
    'admin', exists (select 1 from app.admins d where d.account_id = a.id),
    -- until 이 null 이면 기한 없음
    'ban', case when a.ban_until > now() then jsonb_build_object('until', case when isfinite(a.ban_until) then a.ban_until end, 'reason', a.ban_reason) end)
$$;

-- 고유번호 · 게임 ID 는 똑같아야, 닉네임은 일부만 맞아도. 빈 칸이면 최근에 논 순서
create function public.srv_admin_find(p_query text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'total', (select count(*) from app.game_accounts where status = 'active'),
    'list', coalesce((select jsonb_agg(to_jsonb(r)) from (
      select a.id, a.uid, a.nickname, a.status, coalesce(a.ban_until > now(), false) as banned,
        (a.data ->> 'best')::int as best, a.last_played_at as "lastPlayedAt"
      from app.game_accounts a
      where case when p_query = '' then a.status = 'active' else
        a.uid::text = p_query or strpos(lower(a.nickname), lower(p_query)) > 0
        or exists (select 1 from app.login_methods m where m.account_id = a.id and m.game_id = upper(p_query)) end
      order by coalesce(a.last_played_at, a.created_at) desc limit 30) r), '[]'::jsonb))
$$;

create function public.srv_admin_get(p_account uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select app.account_json(a) || jsonb_build_object(
    'status', a.status,
    'mergedInto', (select uid from app.game_accounts where id = a.merged_into),
    'log', coalesce((select jsonb_agg(to_jsonb(l)) from (
      select op, detail, created_at as at from app.admin_log where account_id = a.id order by created_at desc limit 20) l), '[]'::jsonb))
  from app.game_accounts a where a.id = p_account
$$;

create function public.srv_admin_done(p_request uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from app.admin_log where request_id = p_request)
$$;

-- 지급 · 회수: 계산은 함수가 하고, 그 사이 유저가 바꿨으면 false (다시 계산)
create function public.srv_admin_commit(p_request uuid, p_admin uuid, p_account uuid, p_version bigint, p_data jsonb, p_detail jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update app.game_accounts set data = p_data, version = version + 1 where id = p_account and status = 'active' and version = p_version;
  if not found then return false; end if;
  insert into app.admin_log (request_id, admin_id, account_id, op, detail) values (p_request, p_admin, p_account, 'grant', p_detail);
  return true;
end $$;

-- p_days null = 풀기, 0 = 기한 없음. 운영자 계정은 정지 못 함
create function public.srv_admin_ban(p_request uuid, p_admin uuid, p_account uuid, p_days int, p_reason text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update app.game_accounts set ban_reason = case when p_days is not null then p_reason end,
    ban_until = case when p_days is null then null when p_days = 0 then 'infinity'::timestamptz else now() + make_interval(days => p_days) end
  where id = p_account and status = 'active' and not exists (select 1 from app.admins where account_id = p_account);
  if not found then return false; end if;
  insert into app.admin_log (request_id, admin_id, account_id, op, detail)
    values (p_request, p_admin, p_account, case when p_days is null then 'unban' else 'ban' end, jsonb_build_object('days', p_days, 'reason', p_reason));
  return true;
end $$;

-- 'ok' · 'taken' · 'gone'. p_nickname null = 지우기
create function public.srv_admin_nickname(p_request uuid, p_admin uuid, p_account uuid, p_nickname text) returns text
language plpgsql security definer set search_path = '' as $$
declare old text;
begin
  select nickname into old from app.game_accounts where id = p_account and status = 'active' for update;
  if not found then return 'gone'; end if;
  update app.game_accounts set nickname = p_nickname where id = p_account;
  insert into app.admin_log (request_id, admin_id, account_id, op, detail)
    values (p_request, p_admin, p_account, 'nickname', jsonb_build_object('from', old, 'to', p_nickname));
  return 'ok';
exception when unique_violation then
  return case when exists (select 1 from app.admin_log where request_id = p_request) then 'ok' else 'taken' end;
end $$;

do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like 'srv\_admin\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
