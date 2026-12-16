export const BUFF_TICKET_KINDS = ['rewardBoost', 'autoSpeed2', 'autoSpeed4'] as const
export type BuffTicketKind = (typeof BUFF_TICKET_KINDS)[number]
export const BUFF_TICKET_NAMES: Record<BuffTicketKind, string> = {
  rewardBoost: '보상 2배',
  autoSpeed2: '자동 2배속',
  autoSpeed4: '자동 4배속',
}
export const BUFF_DURATION_MS = 60 * 60 * 1000
export const isBuffTicket = (kind: string): kind is BuffTicketKind => BUFF_TICKET_KINDS.some(k => k === kind)

export interface BuffTicketState {
  counts?: Partial<Record<BuffTicketKind, number>>
  giftClaimed?: boolean
  rewardUntil?: number
  auto?: { until: number; speed: 2 | 4 }
}

export function buffEndsAt(state: BuffTicketState | undefined, kind: BuffTicketKind): number {
  if (kind === 'rewardBoost') return state?.rewardUntil ?? 0
  return state?.auto?.until ?? 0
}

export function autoBuffSpeed(state: BuffTicketState | undefined, now: number): 1 | 2 | 4 {
  const active = state?.auto
  return active && active.until > now ? active.speed : 1
}
