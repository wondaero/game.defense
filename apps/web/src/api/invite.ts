import { OLD_ADDRESS } from './move.ts'

/** 친구 초대 링크 (2026-12-26): https://…/?invite=코드 로 들어오면 코드를 기억해 두고, 새 계정을 만들 때 서버로 보냄 */
const KEY = 'defense.invite.v1'
const KEEP_MS = 7 * 86_400_000
export const CODE = /^[0-9A-HJKMNP-TV-Z]{10}$/

/** 초대 링크로 막 들어왔나 (주소에서 한 번만 읽고 지움) */
export function takeInvite(): boolean {
  if (OLD_ADDRESS) return false
  const q = new URLSearchParams(location.search)
  const code = q.get('invite')
  if (code === null) return false
  q.delete('invite')
  history.replaceState(history.state, '', `${location.pathname}${q.size ? `?${q}` : ''}${location.hash}`)
  if (!CODE.test(code)) return false
  localStorage.setItem(KEY, JSON.stringify({ code, at: Date.now() }))
  return true
}
export function invitedBy(): string | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { code: string; at: number } | null
    return v && Date.now() - v.at < KEEP_MS ? v.code : null
  } catch {
    return null
  }
}
export const forgetInvite = () => localStorage.removeItem(KEY)

/** 'shared' · 'copied' · 'closed'(공유 창을 그냥 닫음) · 'failed' */
export async function shareInvite(code: string): Promise<'shared' | 'copied' | 'closed' | 'failed'> {
  const url = `${location.origin}/?invite=${code}`
  if (navigator.share) {
    try {
      await navigator.share({ title: '디펜슬라임', text: '같이 디펜슬라임 하자! 이 링크로 시작하면 무지개 티켓 1장을 받아.', url })
      return 'shared'
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'closed'
      // 공유 창이 없는 브라우저 → 복사
    }
  }
  return navigator.clipboard.writeText(url).then(
    () => 'copied' as const,
    () => 'failed' as const,
  )
}
