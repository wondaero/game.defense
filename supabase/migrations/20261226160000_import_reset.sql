-- 기기 기록 가져오기 횟수를 한 번 초기화 (2026-12-26 사용자): 옮기기가 제대로 안 되던 동안 쓴 1회를 돌려줌.
-- 그 뒤로는 다시 계정당 한 번. 게임 기록은 건드리지 않음
update app.game_accounts set local_imported_at = null where local_imported_at is not null;
