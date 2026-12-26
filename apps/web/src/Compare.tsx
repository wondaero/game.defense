import type { ReactNode } from 'react'
import type { MoveSummary } from './api/move.ts'

type Side = MoveSummary & { uid?: number; nickname?: string | null; lastPlayedAt?: string | null }

/** 두 기록 비교표 (로그인 · 통합 · 옛 주소에서 옮기기). 계정 줄은 어느 한쪽이라도 계정일 때만 */
export function Compare({ a, b }: { a: [string, Side]; b: [string, Side] }) {
  const account = a[1].uid !== undefined || b[1].uid !== undefined
  const rows: [string, (s: Side) => ReactNode][] = [
    ['고유번호', (s) => s.uid ?? '-'],
    ['닉네임', (s) => s.nickname ?? '-'],
    ['최고', (s) => `${s.best}탄`],
    ['별', (s) => s.stars],
    ['골드', (s) => s.gold.toLocaleString()],
    ['티켓', (s) => `${s.tickets.toLocaleString()}장`],
    ['병사', (s) => `${s.units}명`],
    ['알파벳 병사', (s) => `${s.structures}명`],
    ['총사령관', (s) => (s.topCommanderLevel ? `Lv.${s.topCommanderLevel}` : '-')],
    ['마지막 플레이', (s) => (s.lastPlayedAt ? new Date(s.lastPlayedAt).toLocaleDateString('sv-SE').slice(2).replaceAll('-', '.') : '-')],
  ]
  return (
    <table className="ac-compare">
      <thead>
        <tr>
          <th />
          <th>{a[0]}</th>
          <th>{b[0]}</th>
        </tr>
      </thead>
      <tbody>
        {rows.filter(([k]) => account || !['고유번호', '닉네임', '마지막 플레이'].includes(k)).map(([k, f]) => (
          <tr key={k}>
            <th>{k}</th>
            <td>{f(a[1])}</td>
            <td>{f(b[1])}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
