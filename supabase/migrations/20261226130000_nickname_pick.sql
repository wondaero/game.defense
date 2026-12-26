-- 닉네임은 정해진 단어(형용사 + 명사)에서 고름 (2026-12-26). 이미 쓰는 이름이면 뒤에 가장 작은 빈 숫자: '용감한 슬라임 2'
drop function public.srv_set_nickname(uuid, text);

-- 정해진 닉네임. 계정이 없으면 null
create function public.srv_pick_nickname(p_account uuid, p_base text) returns text
language plpgsql security definer set search_path = '' as $$
declare cur text; n int; made text;
begin
  select nickname into cur from app.game_accounts where id = p_account and status = 'active' for update;
  if not found then return null; end if;
  -- 같은 단어를 다시 고르면 숫자도 그대로
  if cur = p_base or starts_with(cur, p_base || ' ') then return cur; end if;
  loop
    select min(i) into n from generate_series(1, 1 + (select count(*)::int from app.game_accounts where nickname = p_base or starts_with(nickname, p_base || ' '))) i
      where not exists (select 1 from app.game_accounts where lower(nickname) = lower(p_base || case when i = 1 then '' else ' ' || i end));
    made := p_base || case when n = 1 then '' else ' ' || n end;
    begin
      update app.game_accounts set nickname = made where id = p_account;
      return made;
    exception when unique_violation then
      -- 같은 순간에 다른 사람이 먼저 가져감 → 다음 숫자
    end;
  end loop;
end $$;

revoke all on function public.srv_pick_nickname(uuid, text) from public, anon, authenticated;
grant execute on function public.srv_pick_nickname(uuid, text) to service_role;
