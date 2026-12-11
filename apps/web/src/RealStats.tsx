import { memo } from 'react'
import { RANK_NAMES, RANK_STATS, unitAbilities, type UnitInstance } from '@def/defense'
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
  return (
    <p className="real-line">
      <b className="rl-tag">실전</b> 공격 <b>{fmtCompact(s.atk)}</b> × 공속 <b>{s.attackSpeed}</b> = 초당 <b>{fmtCompact(s.atk * s.attackSpeed)}</b>
      <span className="rl-src">{src.length ? `반영: ${src.join(' · ')}` : '버프 없음'}</span>
    </p>
  )
})

/** 전투 중 병사 창: 지금 실제 값 표 */
export function RealStatBox({ u, s, title, note }: { u: UnitInstance; s: RealStatValues; title: string; note?: string }) {
  const src = buffSources(u, s)
  return (
    <div className="real-box">
      <b className="rb-title">{title}</b>
      <ul>
        <li>
          공격력 <b>{fmtCompact(s.atk)}</b>
        </li>
        <li>
          공속 <b>{s.attackSpeed}</b>
          <small>/초</small>
        </li>
        <li>
          사거리 <b>{s.range}</b>
          <small>칸</small>
        </li>
        <li>
          명중률 <b>{fmtCompact(s.agility)}</b>
        </li>
        <li>
          저항 <b>{fmtCompact(s.resist)}</b>
        </li>
        <li>
          초당 공격력 <b>{fmtCompact(s.atk * s.attackSpeed)}</b>
        </li>
      </ul>
      <p className="rb-note">
        {src.length ? `반영: ${src.join(' · ')}` : '받는 버프 없음'}
        <br />
        피해 = 공격력 − 슬라임 방어력 (최소 1){note ? ` · ${note}` : ''}
      </p>
    </div>
  )
}
