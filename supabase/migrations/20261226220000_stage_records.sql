-- 탄을 깬 덱 기록 (2026-12-26 사용자): 스테이지 랭킹은 서버에서 실제로 깬 기록만. 한 판이라도 깨면 나옴
-- 탄마다 계정당 하나, 더 나은 덱이면 바꿈: 알파벳 병사 없는 쪽 → 가장 높은 등급이 낮은 쪽 → 그 총사령관 레벨이 낮은 쪽 → 인원 적은 쪽 → 빠른 쪽
create table app.stage_records (
  account_id uuid not null references app.game_accounts (id),
  stage_no int not null,
  letters boolean not null,
  grade int not null,
  level int not null,
  count int not null,
  ticks int not null,
  stars int not null,
  deck jsonb not null,
  -- 가장 좋은 병사 (깬 순간의 모습) · 그때 기록의 변환 번호
  unit jsonb not null,
  migrate_v int not null,
  created_at timestamptz not null default now(),
  primary key (account_id, stage_no)
);
alter table app.stage_records enable row level security;
revoke all on app.stage_records from public, anon, authenticated, service_role;

-- 통합 · 탈퇴로 기록이 없어지거나 기기 기록으로 바꾸면 깬 기록도 지움
create function app.drop_stage_records() returns trigger
language plpgsql set search_path = '' as $$
begin
  delete from app.stage_records where account_id = new.id;
  return null;
end $$;
create trigger drop_stage_records after update on app.game_accounts for each row
  when (new.data is null or (new.local_imported_at is not null and new.local_imported_at is distinct from old.local_imported_at))
  execute function app.drop_stage_records();

drop function public.srv_finish_run(uuid, uuid, bigint, jsonb, jsonb);
-- p_record: 깼으면 덱 기록, 못 깼으면 null
create function public.srv_finish_run(p_account uuid, p_run uuid, p_version bigint, p_data jsonb, p_result jsonb, p_record jsonb default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v bigint; old jsonb; n int;
begin
  select version into v from app.game_accounts where id = p_account and status = 'active' for update;
  if v is null then return jsonb_build_object('status', 'gone'); end if;
  select result, stage_no into old, n from app.runs where id = p_run and account_id = p_account for update;
  if not found then return jsonb_build_object('status', 'gone'); end if;
  if old is not null then return jsonb_build_object('status', 'done', 'result', old); end if;
  if v <> p_version then return jsonb_build_object('status', 'conflict'); end if;
  update app.runs set result = p_result where id = p_run;
  update app.game_accounts set data = p_data, version = version + 1, last_played_at = now() where id = p_account;
  if p_record is not null then
    insert into app.stage_records as s (account_id, stage_no, letters, grade, level, count, ticks, stars, deck, unit, migrate_v)
      values (p_account, n, (p_record ->> 'letters')::boolean, (p_record ->> 'grade')::int, (p_record ->> 'level')::int, (p_record ->> 'count')::int,
        (p_record ->> 'ticks')::int, (p_record ->> 'stars')::int, p_record -> 'deck', p_record -> 'unit', (p_record ->> 'migrateV')::int)
      on conflict (account_id, stage_no) do update set letters = excluded.letters, grade = excluded.grade, level = excluded.level, count = excluded.count,
        ticks = excluded.ticks, stars = excluded.stars, deck = excluded.deck, unit = excluded.unit, migrate_v = excluded.migrate_v, created_at = now()
      where (excluded.letters, excluded.grade, excluded.level, excluded.count, excluded.ticks) < (s.letters, s.grade, s.level, s.count, s.ticks);
  end if;
  return jsonb_build_object('status', 'ok', 'version', v + 1);
end $$;

-- 순위에 드는 계정과 순서. key 는 앞에서부터 큰 쪽이 위, 모두 같으면 공동 순위
create function app.ranked(p_by text) returns table (id uuid, key int[], level int, best int, count int, unit jsonb, migrate_v int)
language sql stable set search_path = '' as $$
  select a.id, array[a.rank_level, a.rank_best], a.rank_level, a.rank_best, null::int, a.rank_unit, null::int
    from app.game_accounts a where p_by = 'level' and a.rank_level > 0 and app.can_rank(a)
  union all
  select a.id, array[r.stage_no, a.rank_stars, a.rank_level], r.level, r.stage_no, r.count, r.unit, r.migrate_v
    from app.game_accounts a cross join lateral (select * from app.stage_records s where s.account_id = a.id order by s.stage_no desc limit 1) r
    where p_by = 'stage' and app.can_rank(a)
$$;

create or replace function public.srv_ranking(p_by text, p_account uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with e as materialized (select * from app.ranked(p_by)),
  top as (select rank() over (order by e.key desc) as rank, e.*, a.nickname, a.rank_stars, a.data
    from e join app.game_accounts a on a.id = e.id order by e.key desc, a.nickname limit 100)
  select jsonb_build_object(
    'list', coalesce((select jsonb_agg(jsonb_build_object('rank', t.rank, 'nickname', t.nickname, 'level', t.level, 'best', t.best, 'stars', t.rank_stars, 'count', t.count,
        'unit', t.unit, 'migrateV', coalesce(to_jsonb(t.migrate_v), t.data -> 'migrateV'), 'me', coalesce(t.id = p_account, false)) order by t.rank, t.nickname) from top t), '[]'::jsonb),
    'me', (select jsonb_build_object('nickname', m.nickname, 'joined', app.can_rank(m), 'level', e.level, 'best', e.best,
        'rank', case when e.id is not null then (select count(*) + 1 from e o where o.key > e.key) end)
      from app.game_accounts m left join e on e.id = m.id where m.id = p_account))
$$;
drop function app.rank_key(app.game_accounts, text);

revoke all on function app.drop_stage_records(), app.ranked(text), public.srv_finish_run(uuid, uuid, bigint, jsonb, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.srv_finish_run(uuid, uuid, bigint, jsonb, jsonb, jsonb) to service_role;
