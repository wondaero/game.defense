-- 디펜슬라임 계정 서버 (2026-12-25). 정책 원문 · 바꾼 점: docs/account-spec.md
--   로그인 수단(login_methods) ── 게임 계정(game_accounts, UID) ── 게임 데이터
-- 표는 모두 app 스키마(밖에 안 열림). 읽기 · 쓰기는 아래 srv_* 함수로만, 함수는 서버(service_role)만 부를 수 있음

create schema if not exists app;
revoke all on schema app from public, anon, authenticated;

create table app.game_accounts (
  id uuid primary key default gen_random_uuid(),
  -- 계정 고유번호: 9자리 무작위. 줄을 지우지 않으므로 다시 쓰이지 않음
  uid bigint not null unique check (uid between 100000000 and 999999999),
  status text not null default 'active' check (status in ('active', 'merged', 'deleted')),
  merged_into uuid references app.game_accounts (id),
  nickname text,
  data jsonb,
  -- 맵별 배치 · 배치 그룹
  settings jsonb,
  -- 데이터가 바뀔 때마다 +1 (다른 기기가 먼저 바꿨는지 확인)
  version bigint not null default 1,
  settings_version bigint not null default 1,
  -- 기기 기록 가져오기는 계정당 한 번
  local_imported_at timestamptz,
  created_at timestamptz not null default now(),
  last_played_at timestamptz,
  closed_at timestamptz,
  check ((status = 'active') = (data is not null))
);
create unique index game_accounts_nickname on app.game_accounts (lower(nickname)) where nickname is not null;

create table app.login_methods (
  auth_user_id uuid primary key,
  account_id uuid not null references app.game_accounts (id),
  provider text not null check (provider in ('id', 'google', 'kakao')),
  game_id text unique,
  linked_at timestamptz not null default now(),
  -- 종류마다 하나. 연결 해제 기능이 없으므로 이걸로 소셜 계정 교체도 막힘
  unique (account_id, provider),
  check ((provider = 'id') = (game_id is not null))
);

create table app.runs (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references app.game_accounts (id),
  stage_no int not null,
  seed bigint not null,
  mode text not null check (mode in ('manual', 'auto')),
  started_at timestamptz not null default now(),
  -- 끝난 판의 답. 답을 못 받은 기기가 다시 물으면 같은 답을 줌 (보상 두 번 없음)
  result jsonb
);
create index runs_account on app.runs (account_id, started_at desc);

-- 계정 연동 · 통합: 지금 계정이 발급 → 같은 브라우저에서 상대 로그인으로 증명
create table app.link_tickets (
  code_hash text primary key,
  account_id uuid not null references app.game_accounts (id),
  browser_hash text not null,
  other_auth_user_id uuid,
  expires_at timestamptz not null default now() + interval '10 minutes'
);

create table app.signups (
  request_id uuid primary key,
  game_id text not null unique,
  browser_hash text not null,
  ip_hash text not null,
  done boolean not null default false,
  created_at timestamptz not null default now()
);
create index signups_browser on app.signups (browser_hash, created_at);
create index signups_ip on app.signups (ip_hash, created_at);

create table app.browser_blocks (
  browser_hash text primary key,
  until timestamptz not null
);

-- 통합 · 가져오기로 버린 기록: 고장 복구용 7일 보관 (이용자에겐 복구 불가로 안내)
create table app.archives (
  id bigint generated always as identity primary key,
  account_id uuid not null references app.game_accounts (id),
  reason text not null check (reason in ('merge', 'import')),
  nickname text,
  data jsonb not null,
  settings jsonb,
  created_at timestamptz not null default now(),
  purge_at timestamptz not null default now() + interval '7 days'
);

-- 지워야 할 로그인 사용자 (지우다 실패하면 다음 정리 때 다시)
create table app.auth_cleanup (
  auth_user_id uuid primary key,
  created_at timestamptz not null default now()
);

-- 개발자 도구를 쓸 수 있는 계정
create table app.admins (
  account_id uuid primary key references app.game_accounts (id),
  fails int not null default 0,
  locked_until timestamptz
);

do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'app' loop
    execute format('alter table app.%I enable row level security', t);
    execute format('revoke all on app.%I from public, anon, authenticated, service_role', t);
  end loop;
end $$;

-- ───────── 안에서만 쓰는 도우미 ─────────

create function app.account_json(a app.game_accounts) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', a.id, 'uid', a.uid, 'nickname', a.nickname,
    'data', a.data, 'settings', a.settings,
    'version', a.version, 'settingsVersion', a.settings_version,
    'localImported', a.local_imported_at is not null,
    'createdAt', a.created_at, 'lastPlayedAt', a.last_played_at,
    'methods', coalesce((select jsonb_agg(jsonb_build_object('provider', m.provider, 'gameId', m.game_id) order by m.provider)
                         from app.login_methods m where m.account_id = a.id), '[]'::jsonb),
    'admin', exists (select 1 from app.admins d where d.account_id = a.id))
$$;

create function app.my_account(p_user uuid) returns app.game_accounts
language sql stable set search_path = '' as $$
  select a.* from app.login_methods m join app.game_accounts a on a.id = m.account_id
  where m.auth_user_id = p_user and a.status = 'active'
$$;

create function app.new_uid() returns bigint
language plpgsql volatile set search_path = '' as $$
declare v bigint;
begin
  loop
    v := 100000000 + (('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12))::bit(48)::bigint % 900000000);
    exit when not exists (select 1 from app.game_accounts where uid = v);
  end loop;
  return v;
end $$;

-- ───────── 불러오기 · 만들기 · 저장 ─────────

create function public.srv_me(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select app.account_json(a) from app.my_account(p_user) a where a.id is not null
$$;

-- 새 게임 계정. 이미 있으면 그 계정을 그대로 돌려줌 (두 번 눌러도 하나)
create function public.srv_create(p_user uuid, p_provider text, p_game_id text, p_data jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a app.game_accounts;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user::text, 1));
  a := app.my_account(p_user);
  if a.id is null then
    insert into app.game_accounts (uid, data) values (app.new_uid(), p_data) returning * into a;
    insert into app.login_methods (auth_user_id, account_id, provider, game_id) values (p_user, a.id, p_provider, p_game_id);
    delete from app.auth_cleanup where auth_user_id = p_user;
  end if;
  return app.account_json(a);
end $$;

-- 읽은 뒤로 아무도 안 바꿨을 때만 저장. 새 version, 어긋나면 null
create function public.srv_commit(p_account uuid, p_version bigint, p_data jsonb) returns bigint
language sql security definer set search_path = '' as $$
  update app.game_accounts set data = p_data, version = version + 1, last_played_at = now()
  where id = p_account and status = 'active' and version = p_version returning version
$$;

create function public.srv_save_settings(p_account uuid, p_version bigint, p_settings jsonb) returns bigint
language sql security definer set search_path = '' as $$
  update app.game_accounts set settings = p_settings, settings_version = settings_version + 1
  where id = p_account and status = 'active' and settings_version = p_version returning settings_version
$$;

create function public.srv_set_nickname(p_account uuid, p_nickname text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update app.game_accounts set nickname = p_nickname where id = p_account and status = 'active';
  return found;
exception when unique_violation then
  return false;
end $$;

-- ───────── 판 ─────────

create function public.srv_start_run(p_account uuid, p_stage int, p_seed bigint, p_mode text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare r uuid;
begin
  -- 끝난 판은 하루만(다시 묻기용), 시작만 한 판은 최근 것 몇 개만
  delete from app.runs where account_id = p_account and (
    started_at < now() - interval '1 day'
    or id in (select id from app.runs where account_id = p_account order by started_at desc offset 20));
  insert into app.runs (account_id, stage_no, seed, mode) values (p_account, p_stage, p_seed, p_mode) returning id into r;
  return r;
end $$;

create function public.srv_get_run(p_account uuid, p_run uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('stageNo', stage_no, 'seed', seed, 'mode', mode,
    'startedAt', floor(extract(epoch from started_at) * 1000), 'now', floor(extract(epoch from now()) * 1000), 'result', result)
  from app.runs where id = p_run and account_id = p_account
$$;

-- 판 결과와 보상을 한꺼번에. 'ok' · 'conflict'(그 사이 계정이 바뀜 → 다시 계산) · 'done'(이미 끝난 판 → 예전 답)
create function public.srv_finish_run(p_account uuid, p_run uuid, p_version bigint, p_data jsonb, p_result jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v bigint; old jsonb;
begin
  select version into v from app.game_accounts where id = p_account and status = 'active' for update;
  if v is null then return jsonb_build_object('status', 'gone'); end if;
  select result into old from app.runs where id = p_run and account_id = p_account for update;
  if not found then return jsonb_build_object('status', 'gone'); end if;
  if old is not null then return jsonb_build_object('status', 'done', 'result', old); end if;
  if v <> p_version then return jsonb_build_object('status', 'conflict'); end if;
  update app.runs set result = p_result where id = p_run;
  update app.game_accounts set data = p_data, version = version + 1, last_played_at = now() where id = p_account;
  return jsonb_build_object('status', 'ok', 'version', v + 1);
end $$;

-- ───────── 일반 게임 ID 가입 ─────────

-- 자리 잡기: 'ok' · 'done'(같은 요청이 이미 끝남) · 'blocked'(탈퇴 7일) · 'browser' · 'ip'
create function public.srv_signup_reserve(p_request uuid, p_game_id text, p_browser text, p_ip text, p_ip_max int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s app.signups;
begin
  -- 동시에 여러 번 눌러도 차례대로 셈
  perform pg_advisory_xact_lock(hashtextextended(k, 2)) from unnest(array[p_browser, p_ip]) k order by k;
  delete from app.signups where not done and created_at < now() - interval '10 minutes';
  delete from app.signups where done and created_at < now() - interval '1 day';
  select * into s from app.signups where request_id = p_request;
  if s.request_id is not null and s.browser_hash = p_browser then
    return jsonb_build_object('status', case when s.done then 'done' else 'busy' end, 'gameId', s.game_id);
  end if;
  if exists (select 1 from app.browser_blocks where browser_hash = p_browser and until > now()) then return jsonb_build_object('status', 'blocked'); end if;
  if exists (select 1 from app.signups where browser_hash = p_browser) then return jsonb_build_object('status', 'browser'); end if;
  if (select count(*) from app.signups where ip_hash = p_ip) >= p_ip_max then return jsonb_build_object('status', 'ip'); end if;
  insert into app.signups (request_id, game_id, browser_hash, ip_hash) values (p_request, p_game_id, p_browser, p_ip);
  return jsonb_build_object('status', 'ok', 'gameId', p_game_id);
end $$;

create function public.srv_signup_cancel(p_request uuid) returns void
language sql security definer set search_path = '' as $$
  delete from app.signups where request_id = p_request and not done
$$;

create function public.srv_signup_finish(p_request uuid, p_user uuid, p_data jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare g text;
begin
  update app.signups set done = true where request_id = p_request and not done returning game_id into g;
  if g is null then return null; end if;
  return public.srv_create(p_user, 'id', g, p_data);
end $$;

-- 소셜로 시작한 계정에 일반 게임 ID 붙이기
create function public.srv_add_game_id(p_account uuid, p_user uuid, p_game_id text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from app.game_accounts where id = p_account and status = 'active' for update;
  if not found then return false; end if;
  insert into app.login_methods (auth_user_id, account_id, provider, game_id) values (p_user, p_account, 'id', p_game_id);
  return true;
exception when unique_violation then
  return false;
end $$;

create function public.srv_id_user(p_account uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select auth_user_id from app.login_methods where account_id = p_account and provider = 'id'
$$;

-- ───────── 연동 · 통합 ─────────

create function public.srv_link_start(p_account uuid, p_code text, p_browser text) returns void
language sql security definer set search_path = '' as $$
  delete from app.link_tickets where account_id = p_account or expires_at < now();
  insert into app.link_tickets (code_hash, account_id, browser_hash) values (p_code, p_account, p_browser);
$$;

-- 두 계정을 합칠 수 없는 까닭: 양쪽에 서로 다른 같은 종류 소셜이 있음
create function app.link_clash(a uuid, b uuid) returns text
language sql stable set search_path = '' as $$
  select x.provider from app.login_methods x join app.login_methods y on y.provider = x.provider
  where x.account_id = a and y.account_id = b and x.provider <> 'id' limit 1
$$;

-- 상대 로그인으로 증명. 그 전엔 아무 정보도 안 줌
--   'expired' · 'same'(이미 같은 계정) · 'free'(상대에 게임 기록 없음 → 붙이기만) · 'clash' · 'compare'(둘 중 고르기)
create function public.srv_link_inspect(p_code text, p_browser text, p_other uuid, p_provider text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t app.link_tickets; a app.game_accounts; b app.game_accounts; clash text;
begin
  select * into t from app.link_tickets where code_hash = p_code and browser_hash = p_browser and expires_at > now() for update;
  if t.code_hash is null then return jsonb_build_object('status', 'expired'); end if;
  -- 한 번 증명한 상대만 끝까지 갈 수 있음
  if t.other_auth_user_id is not null and t.other_auth_user_id <> p_other then return jsonb_build_object('status', 'expired'); end if;
  select * into a from app.game_accounts where id = t.account_id and status = 'active';
  if a.id is null then return jsonb_build_object('status', 'expired'); end if;
  update app.link_tickets set other_auth_user_id = p_other where code_hash = p_code;
  b := app.my_account(p_other);
  if b.id = a.id then return jsonb_build_object('status', 'same'); end if;
  if b.id is null then
    if exists (select 1 from app.login_methods where account_id = a.id and provider = p_provider) then
      return jsonb_build_object('status', 'clash', 'provider', p_provider);
    end if;
    return jsonb_build_object('status', 'free', 'mine', app.account_json(a));
  end if;
  clash := app.link_clash(a.id, b.id);
  if clash is not null then return jsonb_build_object('status', 'clash', 'provider', clash); end if;
  return jsonb_build_object('status', 'compare', 'mine', app.account_json(a), 'other', app.account_json(b));
end $$;

-- 최종 확인. 모두 한 번에 되거나 하나도 안 됨.
-- p_keep = 남길 계정 (상대에 기록이 없으면 내 계정), p_versions = 비교 화면에서 본 {계정 id: version}. 그 뒤 바뀌었으면 'changed'
create function public.srv_link_confirm(p_code text, p_browser text, p_other uuid, p_provider text, p_keep uuid, p_versions jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t app.link_tickets; k app.game_accounts; d app.game_accounts; b app.game_accounts; clash text;
begin
  select * into t from app.link_tickets
    where code_hash = p_code and browser_hash = p_browser and other_auth_user_id = p_other and expires_at > now() for update;
  if t.code_hash is null then return jsonb_build_object('status', 'expired'); end if;
  perform pg_advisory_xact_lock(hashtextextended(p_other::text, 1));
  b := app.my_account(p_other);
  if b.id = t.account_id then return jsonb_build_object('status', 'same'); end if;
  -- 늘 같은 차례로 잠가서 서로 기다리다 멈추지 않게
  perform 1 from app.game_accounts where id in (t.account_id, b.id) order by id for update;

  if b.id is null then
    if p_keep is distinct from t.account_id then return jsonb_build_object('status', 'changed'); end if;
    select * into k from app.game_accounts where id = t.account_id and status = 'active';
    if k.id is null then return jsonb_build_object('status', 'expired'); end if;
    if p_provider = 'id' or exists (select 1 from app.login_methods where account_id = k.id and provider = p_provider) then
      return jsonb_build_object('status', 'clash', 'provider', p_provider);
    end if;
    insert into app.login_methods (auth_user_id, account_id, provider) values (p_other, k.id, p_provider);
    delete from app.auth_cleanup where auth_user_id = p_other;
    delete from app.link_tickets where code_hash = p_code;
    return jsonb_build_object('status', 'ok', 'account', app.account_json(k));
  end if;

  if p_keep not in (t.account_id, b.id) then return jsonb_build_object('status', 'changed'); end if;
  select * into k from app.game_accounts where id = p_keep and status = 'active';
  select * into d from app.game_accounts where id = case when p_keep = b.id then t.account_id else b.id end and status = 'active';
  if k.id is null or d.id is null then return jsonb_build_object('status', 'expired'); end if;
  if (p_versions ->> k.id::text)::bigint is distinct from k.version or (p_versions ->> d.id::text)::bigint is distinct from d.version then
    return jsonb_build_object('status', 'changed');
  end if;
  clash := app.link_clash(k.id, d.id);
  if clash is not null then return jsonb_build_object('status', 'clash', 'provider', clash); end if;

  -- 일반 ID 가 둘 다 있으면 남기는 계정 것만 살림
  if exists (select 1 from app.login_methods where account_id = k.id and provider = 'id') then
    insert into app.auth_cleanup (auth_user_id) select auth_user_id from app.login_methods where account_id = d.id and provider = 'id' on conflict do nothing;
    delete from app.login_methods where account_id = d.id and provider = 'id';
  end if;
  update app.login_methods set account_id = k.id where account_id = d.id;
  insert into app.archives (account_id, reason, nickname, data, settings) values (d.id, 'merge', d.nickname, d.data, d.settings);
  delete from app.runs where account_id = d.id;
  delete from app.link_tickets where account_id in (k.id, d.id);
  -- 개발자 권한은 옮기지 않음
  delete from app.admins where account_id = d.id;
  update app.game_accounts set status = 'merged', merged_into = k.id, data = null, settings = null, nickname = null, closed_at = now() where id = d.id;
  update app.game_accounts set version = version + 1 where id = k.id returning * into k;
  return jsonb_build_object('status', 'ok', 'account', app.account_json(k));
end $$;

-- ───────── 기기 기록 가져오기 (계정당 한 번) ─────────

-- 'ok' · 'used' · 'conflict'
create function public.srv_import_local(p_account uuid, p_version bigint, p_data jsonb, p_settings jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a app.game_accounts;
begin
  select * into a from app.game_accounts where id = p_account and status = 'active' for update;
  if a.id is null or a.version <> p_version then return jsonb_build_object('status', 'conflict'); end if;
  if a.local_imported_at is not null then return jsonb_build_object('status', 'used'); end if;
  insert into app.archives (account_id, reason, nickname, data, settings) values (a.id, 'import', a.nickname, a.data, a.settings);
  delete from app.runs where account_id = a.id;
  update app.game_accounts set data = p_data, settings = p_settings, version = version + 1, settings_version = settings_version + 1,
    local_imported_at = now(), last_played_at = now() where id = a.id returning * into a;
  return jsonb_build_object('status', 'ok', 'account', app.account_json(a));
end $$;

-- ───────── 탈퇴 · 정리 ─────────

create function public.srv_withdraw(p_account uuid, p_browser text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from app.game_accounts where id = p_account and status = 'active' for update;
  if not found then return false; end if;
  insert into app.auth_cleanup (auth_user_id) select auth_user_id from app.login_methods where account_id = p_account on conflict do nothing;
  delete from app.login_methods where account_id = p_account;
  delete from app.runs where account_id = p_account;
  delete from app.link_tickets where account_id = p_account;
  delete from app.archives where account_id = p_account or account_id in (select id from app.game_accounts where merged_into = p_account);
  delete from app.admins where account_id = p_account;
  update app.game_accounts set status = 'deleted', data = null, settings = null, nickname = null, closed_at = now() where id = p_account;
  insert into app.browser_blocks (browser_hash, until) values (p_browser, now() + interval '7 days')
    on conflict (browser_hash) do update set until = excluded.until;
  return true;
end $$;

create function public.srv_cleanup_list() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select auth_user_id from app.auth_cleanup order by created_at limit 20
$$;

create function public.srv_cleanup_done(p_user uuid) returns void
language sql security definer set search_path = '' as $$
  delete from app.auth_cleanup where auth_user_id = p_user
$$;

create function app.purge() returns void
language sql security definer set search_path = '' as $$
  delete from app.archives where purge_at < now();
  delete from app.browser_blocks where until < now();
  delete from app.link_tickets where expires_at < now();
  delete from app.signups where created_at < now() - interval '1 day' or (not done and created_at < now() - interval '10 minutes');
  delete from app.runs where started_at < now() - interval '1 day';
$$;

-- ───────── 개발자 ─────────

-- 비밀번호 확인 전 · 후. 5번 틀리면 10분 잠금. 'ok' · 'locked' · 'no'
create function public.srv_dev_gate(p_account uuid, p_right boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare d app.admins;
begin
  select * into d from app.admins where account_id = p_account for update;
  if d.account_id is null then return 'no'; end if;
  if d.locked_until > now() then return 'locked'; end if;
  if p_right then
    update app.admins set fails = 0, locked_until = null where account_id = p_account;
    return 'ok';
  end if;
  update app.admins set fails = case when d.fails >= 4 then 0 else d.fails + 1 end,
    locked_until = case when d.fails >= 4 then now() + interval '10 minutes' end where account_id = p_account;
  return 'no';
end $$;

-- ───────── 권한: 서버만 ─────────

do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'app' or (n.nspname = 'public' and p.proname like 'srv\_%') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    if f::text like 'srv\_%' or f::text like 'public.srv\_%' then
      execute format('grant execute on function %s to service_role', f);
    end if;
  end loop;
end $$;

-- 매일 새벽 정리 (7일 지난 보관 기록 등)
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('defenslime-purge', '17 18 * * *', 'select app.purge()');
  end if;
end $$;
