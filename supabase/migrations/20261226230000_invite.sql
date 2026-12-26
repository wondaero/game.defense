-- 친구 초대 (2026-12-26 사용자): 링크로 들어와 새 계정을 만든 친구 = 무지개 티켓 1장, 그 친구가 20탄을 처음 깨면 초대한 사람 = 5만 상자 1개 (10명까지). 규칙은 docs/design.md "친구 초대"
alter table app.game_accounts add column invite_code text unique;

create table app.invites (
  -- 초대받은 계정: 한 번만
  friend_id uuid primary key references app.game_accounts (id),
  inviter_id uuid references app.game_accounts (id), -- 초대한 사람이 탈퇴하면 null
  created_at timestamptz not null default now(),
  gift_at timestamptz, -- 친구가 무지개 티켓을 받은 때
  cleared_at timestamptz, -- 친구가 20탄을 깬 때
  earned boolean not null default false, -- 상자가 생겼나 (10명을 넘으면 깨도 false)
  boxed_at timestamptz -- 상자를 연 때
);
create index invites_inviter on app.invites (inviter_id);
-- 초대 선물을 받은 카카오 · 구글: 탈퇴하고 다시 가입해도 또 못 받게. 원본 대신 되짚을 수 없는 값만
create table app.invite_used (
  identity_hash text primary key,
  created_at timestamptz not null default now()
);
alter table app.invites enable row level security;
alter table app.invite_used enable row level security;
revoke all on app.invites, app.invite_used from public, anon, authenticated, service_role;

-- 내 초대 상태. 링크 코드가 없으면 p_code 로 정함
create function public.srv_invite(p_account uuid, p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c text;
begin
  update app.game_accounts set invite_code = p_code where id = p_account and status = 'active' and invite_code is null;
  select invite_code into c from app.game_accounts where id = p_account;
  return (select jsonb_build_object('code', c, 'joined', count(*), 'earned', count(*) filter (where earned), 'boxes', count(*) filter (where earned and boxed_at is null),
      'gift', exists (select 1 from app.invites f where f.friend_id = p_account and f.gift_at is null))
    from app.invites where inviter_id = p_account);
end $$;

-- 새 계정을 초대에 잇기. 'ok' · 'used'(이미 받은 카카오 · 구글) · 'none'(없는 코드 · 새 계정이 아님)
create function public.srv_invite_join(p_account uuid, p_code text, p_identity text) returns text
language plpgsql security definer set search_path = '' as $$
declare i app.game_accounts; n int;
begin
  perform 1 from app.game_accounts where id = p_account and status = 'active' and created_at > now() - interval '10 minutes' for update;
  if not found then return 'none'; end if;
  -- 답을 못 받아 다시 보낸 것
  if exists (select 1 from app.invites where friend_id = p_account) then return 'ok'; end if;
  select * into i from app.game_accounts where invite_code = p_code;
  -- 초대한 계정이 통합됐으면 남은 계정으로
  while i.status = 'merged' loop
    select * into i from app.game_accounts where id = i.merged_into;
  end loop;
  if i.id is null or i.status <> 'active' or i.id = p_account then return 'none'; end if;
  insert into app.invite_used (identity_hash) values (p_identity) on conflict do nothing;
  get diagnostics n = row_count;
  if n = 0 then return 'used'; end if;
  insert into app.invites (friend_id, inviter_id) values (p_account, i.id);
  return 'ok';
end $$;

-- 받기: 새 version · null = 그 사이 계정이 바뀜 · -1 = 받을 것이 없음
create function public.srv_invite_claim(p_account uuid, p_version bigint, p_data jsonb, p_kind text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare f uuid;
begin
  perform 1 from app.game_accounts where id = p_account and status = 'active' and version = p_version for update;
  if not found then return null; end if;
  if p_kind = 'gift' then
    update app.invites set gift_at = now() where friend_id = p_account and gift_at is null returning friend_id into f;
  else
    update app.invites set boxed_at = now() where friend_id = (
      select friend_id from app.invites where inviter_id = p_account and earned and boxed_at is null order by cleared_at limit 1 for update) returning friend_id into f;
  end if;
  if f is null then return -1; end if;
  return public.srv_commit(p_account, p_version, p_data);
end $$;

-- 친구가 서버에서 20탄 이상을 처음 깸 → 상자
create function app.invite_cleared() returns trigger
language plpgsql set search_path = '' as $$
declare i uuid;
begin
  select inviter_id into i from app.invites where friend_id = new.account_id and cleared_at is null;
  if i is not null then
    -- 두 친구가 같은 순간에 깨도 10명을 안 넘게
    perform pg_advisory_xact_lock(hashtextextended(i::text, 3));
    update app.invites set cleared_at = now(), earned = (select count(*) from app.invites where inviter_id = i and earned) < 10
      where friend_id = new.account_id and cleared_at is null;
  end if;
  return null;
end $$;
create trigger invite_cleared after insert on app.stage_records for each row when (new.stage_no >= 20) execute function app.invite_cleared();

create function app.invite_closed() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'merged' then
    -- 받을 상자는 남은 계정으로. 자기 자신을 초대한 셈이 되면 끊음
    update app.invites set inviter_id = nullif(new.merged_into, friend_id) where inviter_id = new.id;
    update app.invites set inviter_id = null where friend_id = new.id and inviter_id = new.merged_into;
  else
    update app.invites set inviter_id = null where inviter_id = new.id;
    update app.game_accounts set invite_code = null where id = new.id;
  end if;
  return null;
end $$;
create trigger invite_closed after update of status on app.game_accounts for each row when (old.status = 'active' and new.status <> 'active') execute function app.invite_closed();

revoke all on function app.invite_cleared(), app.invite_closed(), public.srv_invite(uuid, text), public.srv_invite_join(uuid, text, text), public.srv_invite_claim(uuid, bigint, jsonb, text) from public, anon, authenticated;
grant execute on function public.srv_invite(uuid, text), public.srv_invite_join(uuid, text, text), public.srv_invite_claim(uuid, bigint, jsonb, text) to service_role;
