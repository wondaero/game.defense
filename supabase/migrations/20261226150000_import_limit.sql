-- 기기 기록 가져오기: "계정당 한 번"을 함수(IMPORT_ONCE)가 정함 (2026-12-26 사용자: 옮기기가 확인될 때까지 제한을 풀어 둠)
drop function public.srv_import_local(uuid, bigint, jsonb, jsonb);

-- 'ok' · 'used' · 'conflict'. 바뀌기 전 기록은 archives 에 7일
create function public.srv_import_local(p_account uuid, p_version bigint, p_data jsonb, p_settings jsonb, p_once boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a app.game_accounts;
begin
  select * into a from app.game_accounts where id = p_account and status = 'active' for update;
  if a.id is null or a.version <> p_version then return jsonb_build_object('status', 'conflict'); end if;
  if p_once and a.local_imported_at is not null then return jsonb_build_object('status', 'used'); end if;
  insert into app.archives (account_id, reason, nickname, data, settings) values (a.id, 'import', a.nickname, a.data, a.settings);
  delete from app.runs where account_id = a.id;
  update app.game_accounts set data = p_data, settings = p_settings, version = version + 1, settings_version = settings_version + 1,
    local_imported_at = now(), last_played_at = now() where id = a.id returning * into a;
  return jsonb_build_object('status', 'ok', 'account', app.account_json(a));
end $$;

revoke all on function public.srv_import_local(uuid, bigint, jsonb, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.srv_import_local(uuid, bigint, jsonb, jsonb, boolean) to service_role;
