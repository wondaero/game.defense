// 데이터베이스 함수(srv_*) · 로그인 서버 부르기 · 해시
declare const Deno: { env: { get(k: string): string | undefined }; serve(h: (r: Request) => Promise<Response>): void }

const env = (k: string) => Deno.env.get(k) ?? ''
const URL_ = env('SUPABASE_URL')
/** 서버 전용 키. Supabase 가 함수 안에 넣어 줌 — 코드 · 화면 · 기록에 절대 남기지 않음 */
const KEY = env('SUPABASE_SERVICE_ROLE_KEY') || ((JSON.parse(env('SUPABASE_SECRET_KEYS') || '{}') as Record<string, string>).default ?? '')
const auth: Record<string, string> = { apikey: KEY, ...(KEY.startsWith('eyJ') ? { Authorization: `Bearer ${KEY}` } : {}) }
const json = { 'Content-Type': 'application/json' }

export async function rpc<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const r = await fetch(`${URL_}/rest/v1/rpc/${name}`, { method: 'POST', headers: { ...auth, ...json }, body: JSON.stringify(args) })
  const text = await r.text()
  if (!r.ok) throw new Error(`${name} ${r.status}: ${text.slice(0, 300)}`)
  return (text ? JSON.parse(text) : null) as T
}

export interface AuthUser {
  id: string
  /** 로그인한 방법: 'email' = 일반 게임 ID */
  provider: 'id' | 'google' | 'kakao' | null
  /** 카카오 · 구글이 준 이 사람의 번호. 저장할 땐 꼭 hash() 로 */
  identity: string | null
  /** 실제로 로그인한 시각(ms). 자동 연장된 시각이 아님 */
  signedInAt: number
}

/** 로그인 서버에 물어서 확인 (로그아웃 · 지워진 사용자는 여기서 걸림) */
export async function whoIs(token: string): Promise<AuthUser | null> {
  const r = await fetch(`${URL_}/auth/v1/user`, { headers: { apikey: KEY, Authorization: `Bearer ${token}` } })
  await (r.ok ? null : r.body?.cancel())
  if (r.status >= 500) throw new Error(`auth ${r.status}`)
  if (!r.ok) return null
  const u = (await r.json()) as { id: string; app_metadata?: { provider?: string }; identities?: { id?: string; provider?: string }[] }
  const p = u.app_metadata?.provider
  // 위에서 진짜로 확인된 토큰이라 내용을 읽어도 됨
  const claims = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(token.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)))) as { amr?: { timestamp?: number }[] }
  return {
    id: u.id,
    provider: p === 'google' ? 'google' : p === 'custom:kakao' ? 'kakao' : p === 'email' ? 'id' : null,
    identity: u.identities?.find((i) => i.provider === p)?.id ?? null,
    signedInAt: Math.max(0, ...(claims.amr ?? []).map((a) => a.timestamp ?? 0)) * 1000,
  }
}

/** 게임 ID 는 로그인 서버에 이 주소로 저장 (메일을 받지 않는 우리 주소) */
export const idEmail = (gameId: string) => `${gameId.toLowerCase()}@id.wondaero.app`

async function admin(method: string, path: string, body?: unknown) {
  return await fetch(`${URL_}/auth/v1/admin/users${path}`, { method, headers: { ...auth, ...json }, ...(body ? { body: JSON.stringify(body) } : {}) })
}
export async function createIdUser(gameId: string, password: string): Promise<string> {
  const r = await admin('POST', '', { email: idEmail(gameId), password, email_confirm: true })
  if (!r.ok) throw new Error(`createUser ${r.status}: ${(await r.text()).slice(0, 200)}`)
  return ((await r.json()) as { id: string }).id
}
export async function setUserPassword(id: string, password: string) {
  const r = await admin('PUT', `/${id}`, { password })
  if (!r.ok) throw new Error(`setPassword ${r.status}: ${(await r.text()).slice(0, 200)}`)
  await r.body?.cancel()
}
export async function deleteUser(id: string): Promise<boolean> {
  const r = await admin('DELETE', `/${id}`)
  await r.body?.cancel()
  return r.ok || r.status === 404
}
/** 게임 ID · 비밀번호가 맞는지 */
export async function passwordOk(gameId: string, password: string): Promise<boolean> {
  const r = await fetch(`${URL_}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: KEY, ...json }, body: JSON.stringify({ email: idEmail(gameId), password }) })
  await r.body?.cancel()
  return r.ok
}

/** 지울 로그인 사용자 치우기. 실패하면 목록에 남아 다음에 다시 */
export async function cleanupUsers() {
  for (const id of await rpc<string[]>('srv_cleanup_list')) if (await deleteUser(id)) await rpc('srv_cleanup_done', { p_user: id })
}

const enc = new TextEncoder()
const hmacKey = crypto.subtle.importKey('raw', enc.encode(`defenslime:${KEY}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
/** IP · 브라우저 식별자 · 연동 코드는 원본 대신 이 값만 저장 (서버 키 없이는 되짚을 수 없음) */
export async function hash(kind: string, value: string): Promise<string> {
  const sig = await crypto.subtle.sign('HMAC', await hmacKey, enc.encode(`${kind}:${value}`))
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** 사람 확인(Cloudflare Turnstile). 비밀 값이 없으면 가입을 닫아 둠 */
export async function humanCheck(token: unknown, ip: string): Promise<'ok' | 'fail' | 'off'> {
  if (env('ALLOW_NO_CAPTCHA') === 'local-test-only') return 'ok'
  const secret = env('TURNSTILE_SECRET')
  if (!secret) return 'off'
  if (typeof token !== 'string' || !token || token.length > 4096) return 'fail'
  const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', headers: json, body: JSON.stringify({ secret, response: token, remoteip: ip }) })
  return ((await r.json()) as { success?: boolean }).success ? 'ok' : 'fail'
}

export const devPassword = () => env('DEV_PASSWORD')
export const serve = (h: (r: Request) => Promise<Response>) => Deno.serve(h)
