-- 랭킹 (2026-12-26 사용자): 총사령관 레벨 · 최고 스테이지. 규칙은 docs/design.md "랭킹"
-- 순위에 쓰는 값은 기록이 저장될 때마다 자동으로 따로 적어 둠 → 순위를 볼 때 모든 계정의 큰 기록을 열지 않음
alter table app.game_accounts
  add column rank_level int not null default 0, -- 가장 높은 총사령관 레벨 (없으면 0)
  add column rank_best int not null default 0,
  add column rank_stars int not null default 0,
  add column rank_unit jsonb; -- 그 총사령관

create function app.fill_rank() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.rank_unit := null;
  -- 레벨이 같으면 특수능력 2개인 쪽
  select u into new.rank_unit from jsonb_array_elements(new.data -> 'units') with ordinality as t (u, n)
    where u ->> 'rank' = 'legend'
    order by coalesce((u ->> 'commanderLevel')::int, 1) desc, (coalesce(jsonb_typeof(u -> 'ability2'), 'null') = 'object') desc, n
    limit 1;
  new.rank_level := case when new.rank_unit is null then 0 else coalesce((new.rank_unit ->> 'commanderLevel')::int, 1) end;
  new.rank_best := coalesce((new.data ->> 'best')::int, 0);
  new.rank_stars := coalesce((select sum(value::int) from jsonb_each_text(new.data -> 'stars')), 0);
  return new;
end $$;
create trigger fill_rank before insert or update of data on app.game_accounts for each row execute function app.fill_rank();
update app.game_accounts set data = data where data is not null;

-- 랭킹에 나오는 계정: 카카오 · 구글을 연결했고 정지되지 않음
create function app.can_rank(a app.game_accounts) returns boolean
language sql stable set search_path = '' as $$
  select a.status = 'active' and coalesce(a.ban_until <= now(), true)
    and exists (select 1 from app.login_methods m where m.account_id = a.id and m.provider <> 'id')
$$;
-- 순서를 정하는 값. 앞에서부터 큰 쪽이 위, 모두 같으면 공동 순위
create function app.rank_key(a app.game_accounts, p_by text) returns int[]
language sql immutable set search_path = '' as $$
  select case when p_by = 'stage' then array[a.rank_best, a.rank_stars, a.rank_level] else array[a.rank_level, a.rank_best] end
$$;

-- 위에서 100명 + 내 순위. 고유번호 · 계정 id 는 내보내지 않음
create function public.srv_ranking(p_by text, p_account uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'list', coalesce((select jsonb_agg(to_jsonb(r) order by r.rank, r.nickname) from (
      select rank() over (order by app.rank_key(a, p_by) desc) as rank, a.nickname, a.rank_level as level, a.rank_best as best, a.rank_stars as stars,
        a.rank_unit as unit, a.data -> 'migrateV' as "migrateV", coalesce(a.id = p_account, false) as me
      from app.game_accounts a where app.can_rank(a) and (app.rank_key(a, p_by))[1] > 0
      order by app.rank_key(a, p_by) desc, a.nickname limit 100) r), '[]'::jsonb),
    'me', (select jsonb_build_object('nickname', m.nickname, 'level', m.rank_level, 'best', m.rank_best, 'joined', app.can_rank(m),
        'rank', case when app.can_rank(m) and (app.rank_key(m, p_by))[1] > 0 then
          (select count(*) + 1 from app.game_accounts a where app.can_rank(a) and app.rank_key(a, p_by) > app.rank_key(m, p_by)) end)
      from app.game_accounts m where m.id = p_account))
$$;

revoke all on function app.fill_rank(), app.can_rank(app.game_accounts), app.rank_key(app.game_accounts, text), public.srv_ranking(text, uuid) from public, anon, authenticated;
grant execute on function public.srv_ranking(text, uuid) to service_role;
