import type { Account } from '@def/defense'

/**
 * 상황별 안내 (2026-12-26 사용자: "설명 창 여러 개 말고 상황 됐을 때마다 표시"). 규칙은 design.md "처음 안내"
 * 지금 상태만 보고 가리킬 버튼을 정함 — 순서를 따로 기억하지 않아서, 중간에 껐다 켜거나 딴 데로 가도 맞는 곳을 가리킴
 */
export interface CoachState {
  screen: 'select' | 'prepare' | 'play' | 'result' | 'bench'
  tab: string
  account: Pick<Account, 'units' | 'tickets' | 'best' | 'gold'>
  placed: number
  /** 결과 화면: 깼나 (아니면 null) */
  cleared: boolean | null
}
export interface Hint {
  /** 후보 버튼 (앞에서부터, 화면에 보이고 가려지지 않은 첫 번째를 가리킴) */
  at: string
  text: string
  /** 있으면 한 번만 보여 줌. 없으면 꼭 필요한 처음 안내(1탄을 깰 때까지) */
  once?: string
}
/** 이보다 많이 깬 사람에겐 안 나옴 */
export const COACH_UNTIL = 30
/** 1탄을 쉽게 깨는 인원 (5명 98% · 3명 78%, 2026-12-26 200번씩) */
const FIRST_UNITS = 5
const DRAW_PRICE = 500
const nav = (id: string) => `[data-coach="tab-${id}"]`

export function coachHints({ screen, tab, account, placed, cleared }: CoachState): Hint[] {
  const units = account.units.length
  const draws = account.tickets.draw ?? 0
  if (account.best >= COACH_UNTIL) return []
  if (screen === 'result') {
    if (cleared) return account.best === 1 ? [{ at: '[data-coach="next"]', text: '첫 승리! 다음 탄으로 가요', once: 'next' }] : []
    if (draws > 0) return [{ at: '[data-coach="result-barracks"]', text: `뽑기 티켓이 ${draws}장 있어요.\n병사를 더 뽑아 와요`, once: 'more' }]
    if ((account.gold ?? 0) >= DRAW_PRICE) return [{ at: '[data-coach="result-shop"]', text: '모은 골드로 뽑기 티켓을\n살 수 있어요', once: 'shop' }]
    return []
  }
  if (account.best === 0) {
    const needDraw = draws > 0 && units < FIRST_UNITS
    if (screen === 'prepare') {
      if (units === 0) return [{ at: '[data-coach="go-barracks"]', text: '병사가 없어요.\n막사에서 먼저 뽑아요' }]
      if (placed > 0) return [{ at: '[data-coach="start"]', text: '준비 끝! 눌러서 시작해요' }]
      return [
        { at: '[data-coach="auto-ok"]', text: '누르면 알아서 놓아 줘요' },
        { at: '[data-coach="auto"]', text: '병사를 알맞은 자리에 놓아요' },
      ]
    }
    if (screen !== 'select') return []
    if (tab === 'barracks')
      return needDraw
        ? [
            { at: '[data-coach="draw-all"]', text: '남은 티켓도 한 번에 뽑아요' },
            { at: '[data-coach="draw"]', text: `티켓이 ${draws}장 있어요.\n눌러서 병사를 뽑아요` },
          ]
        : units > 0
          ? [{ at: nav('stages'), text: '이제 슬라임을 막으러 가요' }]
          : []
    if (tab === 'stages') return needDraw || units === 0 ? [{ at: nav('barracks'), text: '먼저 병사를 뽑아요' }] : [{ at: '[data-coach="stage-1"]', text: '1탄을 눌러요' }]
    return []
  }
  if (screen === 'select' && tab === 'barracks') {
    const out: Hint[] = []
    if ((account.tickets.rainbow ?? 0) > 0) out.push({ at: '.rainbow-strip.tk-rainbow button', text: '무지개 병사를 뽑을 수 있어요!', once: 'rainbow' })
    if (units >= 15) out.push({ at: '[data-coach="merge"]', text: '병사가 많아졌어요.\n안 쓰는 병사는 합쳐서 티켓으로 바꿔요', once: 'merge' })
    if (account.best >= 3 && units > 0 && (account.tickets.statNormal ?? 0) > 0) out.push({ at: '.roster.picking > li', text: '병사를 누르면 티켓으로\n능력치를 바꿀 수 있어요', once: 'stat' })
    return out
  }
  return []
}

const KEY = 'defense.coach.v1'
export interface CoachMemo {
  off?: boolean
  seen: string[]
}
export function loadCoach(): CoachMemo {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as CoachMemo | null
    return v && Array.isArray(v.seen) ? v : { seen: [] }
  } catch {
    return { seen: [] }
  }
}
export const saveCoach = (m: CoachMemo) => localStorage.setItem(KEY, JSON.stringify(m))
