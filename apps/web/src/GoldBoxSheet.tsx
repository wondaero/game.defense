/** 10만 · 5만 상자 창 (2026-12-23 사용자): 나오는 것만 짧게 · 확률은 [확률 자세히] · 1개 / 10개 / 최대 열기 */
import { useState } from 'react'
import {
  BUFF_TICKET_NAMES,
  GOLD_BOX_MAX_COUNT,
  GOLD_BOX_TICKET_SET,
  GOLD_BOXES,
  goldBoxPrizeName,
  TICKET_NAMES,
  topTicketName,
  type BarracksOutcome,
  type GoldBoxKind,
} from '@def/defense'
import { AlphabetSoldier } from './AlphabetSoldier.tsx'
import { showConfirm, showRichAlert } from './dialog.tsx'
import { Icon, type IconName } from './Icon.tsx'

type BoxResult = Extract<BarracksOutcome, { type: 'goldBox' }>

const REWARDS: readonly (readonly [IconName, string])[] = [
  ['tkLegend', '총사령관 티켓'],
  ['sparkle', '최상급 특수능력 티켓'],
  ['tkSupreme', '사령관 티켓'],
  ['tkCommander', '모범병사 티켓'],
  ['rainbow', '무지개 티켓'],
  ['crown', '총사령관 레벨업 티켓'],
]

/** 상자마다 보상 확률표 */
function showOdds(box: GoldBoxKind) {
  const spec = GOLD_BOXES[box]
  void showRichAlert(
    <>
      <table className="prob-table prob-table-compact">
        <thead><tr><th scope="col">보상</th><th scope="col" className="num">확률</th></tr></thead>
        <tbody>{spec.table.map(([prize, weight]) => <tr key={prize}>
          <td>{prize === 'structure'
            ? <span className="gold-box-letter"><AlphabetSoldier letter="A" /><span>{goldBoxPrizeName(box, prize).replace(' (', '\n(')}</span></span>
            : goldBoxPrizeName(box, prize)}</td>
          <td className="num">{weight / 100}%</td>
        </tr>)}</tbody>
      </table>
      <p>티켓 세트 1세트 = {GOLD_BOX_TICKET_SET.map((k) => TICKET_NAMES[k].replace(/\u00a0/g, ' ').replace(/ 티켓$/, '')).join(' · ')} 각 1장</p>
      <p>알파벳 병사는 A~Z 중 한 글자가 적힌 팻말을 들어요. 빈 배치 칸에 놓으면 단어 철자에 쓰여요. 공격하지 않고 출전 인원에도 안 세요.</p>
    </>,
    `${spec.name} 확률`,
    {},
  )
}

/** 여러 개 연 결과: 귀한 것부터, 같은 것끼리 모음 */
function showResults(box: GoldBoxKind, results: readonly BoxResult[]) {
  const n = (p: BoxResult['prize']) => results.filter((r) => r.prize === p).length
  const legend = n('legend')
  const tops = results.flatMap((r) => (r.topKind ? [topTicketName(r.topKind)] : [])).sort()
  const letters = results.flatMap((r) => (r.structure ? [r.structure.letter] : [])).sort()
  const gold = results.reduce((a, r) => a + (r.gold ?? 0), 0)
  const sets = n('ticketSet') * GOLD_BOXES[box].ticketSets
  const rows: [string, string][] = []
  for (const p of ['supreme', 'commander', 'rainbow', 'levelTicket'] as const) if (n(p)) rows.push([goldBoxPrizeName(box, p).replace(/ 1장$/, ''), `${n(p)}장`])
  if (letters.length) rows.push([`알파벳 병사 ${letters.join(' · ')}`, `${letters.length}명`])
  if (gold) rows.push(['골드', `+${gold.toLocaleString()}`])
  for (const k of Object.keys(BUFF_TICKET_NAMES) as (keyof typeof BUFF_TICKET_NAMES)[]) if (n(k)) rows.push([`${BUFF_TICKET_NAMES[k]} 티켓`, `${n(k)}장`])
  if (sets) rows.push(['티켓 세트', `${sets}세트`])
  void showRichAlert(
    <div className="gb-result">
      {legend > 0 && <p className="gb-big">🎉 총사령관 티켓 {legend}장</p>}
      {tops.length > 0 && <p className="gb-big">🎉 {tops.join(' · ')}</p>}
      <ul>
        {rows.map(([a, b]) => (
          <li key={a}>
            <span>{a}</span>
            <b>{b}</b>
          </li>
        ))}
      </ul>
    </div>,
    `${GOLD_BOXES[box].name} ${results.length}개를 열었어요`,
    {},
  )
}

export function GoldBoxSheet({ box, gold, onOpen, onClose }: { box: GoldBoxKind; gold: number; /** 1개 결과는 부르는 쪽이 알림을 띄움 */ onOpen: (count: number) => Promise<BarracksOutcome | null>; onClose: () => void }) {
  const [busy, setBusy] = useState(false)
  const { name, price, gold: prizes } = GOLD_BOXES[box]
  const max = Math.min(GOLD_BOX_MAX_COUNT, Math.floor(gold / price))
  const open = async (count: number) => {
    if (busy) return
    setBusy(true)
    try {
      if (count > 1 && !(await showConfirm({ title: name, message: `${count}개를 열까요?\n${(price * count).toLocaleString()} 골드를 써요 (남는 골드 ${(gold - price * count).toLocaleString()}).`, ok: `${count}개 열기` }))) return
      const o = await onOpen(count)
      if (o?.type === 'goldBoxes') showResults(box, o.results)
    } finally {
      setBusy(false)
    }
  }
  const man = (g: number) => `${g / 10_000}만`
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal shop-info gold-box-sheet" onClick={(e) => e.stopPropagation()}>
        <button className="sheet-close" aria-label="닫기" onClick={onClose}>
          <Icon name="close" />
        </button>
        <div className="modal-title">{name}</div>
        <ul className="gb-rewards">
          {REWARDS.map(([icon, label]) => (
            <li key={label}>
              <Icon name={icon} /> {label}
            </li>
          ))}
          <li>
            <span className="gold-box-letter"><AlphabetSoldier letter="A" /></span> 알파벳 병사
          </li>
          <li>
            <Icon name="coin" /> 골드 {man(prizes.gold1)}~{man(prizes.gold4)}
          </li>
          <li>
            <Icon name="timer" /> 버프 티켓
          </li>
          <li>
            <Icon name="ticket" /> 티켓 세트
          </li>
        </ul>
        <button className="gb-odds" onClick={() => showOdds(box)}>
          확률 자세히
        </button>
        <p className="si-have">
          <Icon name="coin" /> {gold.toLocaleString()} 골드
        </p>
        <button className="primary" disabled={busy || max < 1} onClick={() => void open(1)}>
          1개 열기 <small><Icon name="coin" /> {price.toLocaleString()}</small>
        </button>
        <button className="si-max" disabled={busy || max < 10} onClick={() => void open(10)}>
          10개 열기 <small><Icon name="coin" /> {(price * 10).toLocaleString()}</small>
        </button>
        {max >= 2 && (
          <button className="si-max" disabled={busy} onClick={() => void open(max)}>
            최대로 열기 · {max}개 <small><Icon name="coin" /> {(price * max).toLocaleString()}</small>
          </button>
        )}
        {max < 1 && <p className="dim si-short">골드가 {(price - gold).toLocaleString()} 모자라요.</p>}
      </div>
    </div>
  )
}
