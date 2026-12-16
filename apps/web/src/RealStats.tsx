import { memo } from 'react'
import { RANK_NAMES, RANK_STATS, heavyStrikeOf, unitAbilities, type UnitInstance } from '@def/defense'
import { fmtCompact, fmtMul } from './format.ts'

/**
 * 실전 능력치 (2026-12-11 사용자: 배치했을 때 버프까지 받은 실제 공격력·공속).
 * 막사 상세는 그 병사 혼자 값, 이건 그 자리에서 전투에 들어가는 값 — 계급 · 전체 강화 · 호크아이 · 사기 충전.
 * 확률로 켜지는 것(아군 레벨업 · 광폭화 · 단어 · 특수능력 발동)은 빼고 계산
 */
export type RealStatValues = { atk: number; range: number; attackSpeed: number; agility: number; resist: number; plus: number; mulBp: number }

/** 이 값에 들어간 버프 (짧은 글) */
export function buffSources(u: UnitInstance, s: Pick<RealStatValues, 'plus' | 'mulBp'>): string[] {
  const out: string[] = []
  if (u.rank) out.push(`${RANK_NAMES[u.rank]} ×${RANK_STATS[u.rank].mulBp / 10_000}`)
  for (const a of unitAbilities(u)) {
    if (a.kind === 'boostAll') out.push(`전체 강화 ${fmtMul(a.mulBp)}`)
    if (a.kind === 'hawkeye') out.push(`호크아이 사거리 +${a.plus}`)
  }
  if (s.plus > 0 || s.mulBp > 10_000) out.push(`사기 충전${s.mulBp > 10_000 ? ` ${fmtMul(s.mulBp)}` : ''}${s.plus > 0 ? ` +${s.plus}` : ''}`)
  return out
}

/** 배치 화면 목록 줄 아래 한 줄: 초당 공격력 + 반영된 버프 */
export const RealStatLine = memo(function RealStatLine({ u, s }: { u: UnitInstance; s: RealStatValues }) {
  const src = buffSources(u, s)
  const multiplier = heavyStrikeOf(u)?.multiplier ?? 1
  return (
    <p className="real-line">
      <b className="rl-tag">실전</b> 공격 <b>{fmtCompact(s.atk)}</b>{multiplier > 1 && <> × 한 방 <b>{multiplier}</b></>} × 공속 <b>{s.attackSpeed}</b> = 초당 <b>{fmtCompact(s.atk * multiplier * s.attackSpeed)}</b>
      <span className="rl-src">{src.length ? `반영: ${src.join(' · ')}` : '버프 없음'}</span>
    </p>
  )
})
