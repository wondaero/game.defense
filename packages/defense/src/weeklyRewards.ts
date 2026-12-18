import type { TicketKind } from './barracks.ts'

const DAY_MS = 86_400_000
const KST_MS = 9 * 3_600_000
export const WEEKLY_REWARDS_FROM = Date.UTC(2026, 11, 31, 15)
export const WEEKLY_REPLAY_TARGET = 10
export const WEEKLY_DAILY_TICKETS: readonly TicketKind[] = [
  'draw', 'draw', 'statNormal', 'statNormal', 'ability', 'ability', 'abilityGrant',
]
export const WEEKLY_MILESTONES = [
  { days: 4, tickets: ['draw', 'draw', 'draw'], label: '뽑기 티켓 3장' },
  { days: 5, tickets: ['statNormal', 'statHigh', 'statTop'], label: '능력치 변경 티켓 보통·B급·A급 각 1장' },
  { days: 6, tickets: ['rainbow'], label: '무지개 티켓 1장' },
  { days: 7, tickets: ['commanderLevel'], label: '자동 2배속·보상 2배·총사령관 레벨업 티켓 각 1장' },
] as const satisfies readonly { days: number; tickets: readonly TicketKind[]; label: string }[]

type RewardDay = { count: number; claimed?: true }
export interface WeeklyRewardState {
  week: number
  days: Partial<Record<number, RewardDay>>
}

export function nextWeeklyRewardRefresh(now: number): number {
  return (Math.floor((now + KST_MS) / DAY_MS) + 1) * DAY_MS - KST_MS
}

export function weeklyRewardView(state: WeeklyRewardState | undefined, now: number) {
  const dayNumber = Math.floor((now + KST_MS) / DAY_MS)
  const weekday = new Date(dayNumber * DAY_MS).getUTCDay()
  const week = dayNumber - weekday
  const days = state?.week === week ? state.days : {}
  const today = days[weekday]
  return { week, weekday, days, count: today?.count ?? 0, claimed: !!today?.claimed,
    claimedDays: Object.values(days).filter(day => day?.claimed).length,
    enabled: now >= WEEKLY_REWARDS_FROM && !(state && state.week > week) }
}

export function recordWeeklyReplay(state: WeeklyRewardState | undefined, startedAt: number, finishedAt: number): WeeklyRewardState | undefined {
  if (startedAt < WEEKLY_REWARDS_FROM) return state
  const view = weeklyRewardView(state, finishedAt)
  if (!view.enabled || view.count >= WEEKLY_REPLAY_TARGET) return state
  return { week: view.week, days: { ...view.days, [view.weekday]: { count: view.count + 1 } } }
}
