import { useState } from 'react'
import { useBackClose } from './backClose.ts'
import { Icon } from './Icon.tsx'
import './weeklyRewardPreview.css'

const days = ['일', '월', '화', '수', '목', '금', '토']
const milestones = [
  [4, '뽑기권 3장'],
  [5, '능력치 변경권 보통·B급·A급 각 1장'],
  [6, '무지개 병사 티켓 1장'],
  [7, '자동 2배속권·보상 2배권·총사령관 레벨업 티켓 각 1장'],
] as const

export function WeeklyRewardPreview() {
  const [open, setOpen] = useState(false)
  const close = () => setOpen(false)
  useBackClose(open, close)
  return <>
    <button type="button" onClick={() => setOpen(true)}><Icon name="ticket" /> 주간 보상 미리보기</button>
    {open && <div className="modal-backdrop weekly-preview-back" onClick={close} onKeyDown={ev => { if (ev.key === 'Escape') { ev.stopPropagation(); close() } }}>
      <section className="modal weekly-preview" role="dialog" aria-modal="true" aria-labelledby="weekly-preview-title" onClick={ev => ev.stopPropagation()}>
        <div className="bt-heading">
          <h2 id="weekly-preview-title" className="modal-title">주간 보상</h2>
          <button type="button" autoFocus aria-label="닫기" onClick={close}><Icon name="close" /></button>
        </div>
        <p className="weekly-preview-note">미리보기 · 예시 데이터</p>
        <div className="weekly-preview-progress">
          <div><b>오늘의 재도전</b><strong>7 / 10</strong></div>
          <progress aria-label="오늘의 재도전" value={7} max={10} />
          <small>수동 재도전 클리어만 집계돼요</small>
          <small>오늘 보상 · 능력치 변경권(보통) 1장</small>
        </div>
        <ol className="weekly-preview-days">
          {days.map((day, index) => <li key={day} data-complete={index < 3}>
            {day}<span aria-label={index < 3 ? '완료' : '미완료'}>{index < 3 ? '✓' : '–'}</span>
          </li>)}
        </ol>
        <div className="weekly-preview-milestones">
          <b>주간 누적 3 / 7일</b>
          <ul>{milestones.map(([day, reward]) => <li key={day}><b>{day}일</b><span>{reward}</span></li>)}</ul>
        </div>
        <button className="primary" disabled type="button">오늘 보상 받기</button>
      </section>
    </div>}
  </>
}
