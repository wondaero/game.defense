import { GoTrueClient } from '@supabase/auth-js'

/**
 * 로그인 (Supabase Auth). 게임 로그인과 개발자 페이지 유저 관리가 같이 씀 (로그인할 때만 받는 파일)
 * 여기 키는 앱에 넣는 공개용. 비밀 키(sb_secret · service_role)는 절대 넣지 말 것
 */
const env = import.meta.env as Record<string, string | undefined>
/** 내 컴퓨터 시험용 Supabase 를 쓸 때만 VITE_ 값으로 바꿈 */
export const SERVER_URL = env.VITE_SUPABASE_URL ?? 'https://rwmlqwfkkufamfjgwapd.supabase.co'
export const SERVER_KEY = env.VITE_SUPABASE_KEY ?? 'sb_publishable_Ya7Y4Lz0Pl58QdsobpbOhg_jKo5rSS2'

/** 사람 확인(Cloudflare Turnstile) 공개 키. 비어 있으면 "게임 ID 새로 만들기"를 안 보임 */
export const TURNSTILE_KEY = env.VITE_TURNSTILE_KEY ?? ''

const client = (storageKey: string, detectSessionInUrl: boolean) =>
  new GoTrueClient({ url: `${SERVER_URL}/auth/v1`, headers: { apikey: SERVER_KEY }, storageKey, flowType: 'pkce', detectSessionInUrl, persistSession: true, autoRefreshToken: true })

const LINK_KEY = 'defense.auth.link.v1'
/** 연동 확인 중엔 주소의 로그인 결과를 "상대 로그인" 쪽이 받음 → 지금 로그인이 바뀌지 않음 */
let linking = false
let mainClient: GoTrueClient | null = null
let linkClient: GoTrueClient | null = null
export const startLinking = () => {
  linking = true
}
export const auth = () => (mainClient ??= client('defense.auth.v1', !linking))
export const linkAuth = () => (linkClient ??= client(LINK_KEY, linking))
/** 상대 로그인 흔적 지우기 (서버의 로그인은 그대로 둠 — 이어받아 쓸 수 있음) */
export const forgetLink = () => {
  void linkClient?.stopAutoRefresh()
  linkClient = null
  linking = false
  for (const k of Object.keys(localStorage)) if (k.startsWith(LINK_KEY)) localStorage.removeItem(k)
}
export const tokenOf = async (c: GoTrueClient) => (await c.getSession()).data.session?.access_token ?? null
export const authToken = () => tokenOf(auth())
