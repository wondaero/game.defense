import { GoTrueClient } from '@supabase/auth-js'

/**
 * 로그인 (Supabase Auth). 지금은 개발자 페이지의 유저 관리만 씀 — 게임 로그인 화면은 아직 없음 (2026-12-25 사용자)
 * 여기 키는 앱에 넣는 공개용. 비밀 키(sb_secret · service_role)는 절대 넣지 말 것
 */
const env = import.meta.env as Record<string, string | undefined>
/** 내 컴퓨터 시험용 Supabase 를 쓸 때만 VITE_ 값으로 바꿈 */
export const SERVER_URL = env.VITE_SUPABASE_URL ?? 'https://rwmlqwfkkufamfjgwapd.supabase.co'
export const SERVER_KEY = env.VITE_SUPABASE_KEY ?? 'sb_publishable_Ya7Y4Lz0Pl58QdsobpbOhg_jKo5rSS2'

export const auth = new GoTrueClient({
  url: `${SERVER_URL}/auth/v1`,
  headers: { apikey: SERVER_KEY },
  storageKey: 'defense.auth.v1',
  flowType: 'pkce',
  detectSessionInUrl: true,
  persistSession: true,
  autoRefreshToken: true,
})
export const authToken = async () => (await auth.getSession()).data.session?.access_token ?? null
