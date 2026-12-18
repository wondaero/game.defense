import { useEffect, useState } from 'react'
import {
  nextWeeklyRewardRefresh, TICKET_NAMES, WEEKLY_DAILY_TICKETS, WEEKLY_MILESTONES, WEEKLY_REPLAY_TARGET,
  weeklyRewardView, type WeeklyRewardState,
} from '@def/defense'
import { useBackClose } from './backClose.ts'
import { Icon } from './Icon.tsx'
import './weeklyRewardPreview.css'

const days = ['일', '월', '화', '수', '목', '금', '토']
const previewNow = Date.UTC(2027, 0, 5)
const previewState: WeeklyRewardState = {
  week: weeklyRewardView(undefined, previewNow).week,
  days: { 0: { count: 10, claimed: true }, 1: { count: 10, claimed: true }, 2: { count: 7 } },
}

export function useWeeklyRewardClock() {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const sync = () => {
      clearTimeout(timer)
      const time = Date.now()
      setNow(time)
      timer = setTimeout(sync, nextWeeklyRewardRefresh(time) - time)
    }
    sync()
    document.addEventListener('visibilitychange', sync)
    window.addEventListener('pageshow', sync)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', sync)
      window.removeEventListener('pageshow', sync)
    }
  }, [])
  return now
}

type Props = { state: WeeklyRewardState | undefined; now: number; onClaim: () => Promise<void> }

export function WeeklyRewardPreview({ live }: { live?: Props }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const close = () => { setOpen(false); setError('') }
  useBackClose(open, close)
  const view = live
    ? weeklyRewardView(live.state, live.now)
    : weeklyRewardView(previewState, previewNow)
  const ready = view.enabled && !view.claimed && view.count >= WEEKLY_REPLAY_TARGET
  const claim = async () => {
    if (!live || busy || !ready) return
    setBusy(true)
    setError('')
    try { await live.onClaim() }
    catch (e) { setError(e instanceof Error ? e.message : String(e)) }
    finally { setBusy(false) }
  }
  return <>
    <button type="button" className={live ? 'buff-ticket-bar weekly-reward-bar' : undefined} onClick={() => setOpen(true)}>
      <Icon name="ticket" /><b>{live ? '주간 보상' : '주간 보상 미리보기'}</b>
      {live && <span className="bt-status">{view.claimed ? '오늘 완료' : ready ? '받을 보상' : `${view.count} / ${WEEKLY_REPLAY_TARGET}`}</span>}
    </button>
    {open && <div className="modal-backdrop weekly-preview-back" onClick={close} onKeyDown={ev => { if (ev.key === 'Escape') { ev.stopPropagation(); close() } }}>
      <section className="modal weekly-preview" role="dialog" aria-modal="true" aria-labelledby="weekly-preview-title" onClick={ev => ev.stopPropagation()}>
        <div className="bt-heading">
          <h2 id="weekly-preview-title" className="modal-title">주간 보상</h2>
          <button type="button" autoFocus aria-label="닫기" onClick={close}><Icon name="close" /></button>
        </div>
        {!live && <p className="weekly-preview-note">미리보기 · 예시 데이터</p>}
        <div className="weekly-preview-progress">
          <div><b>오늘의 재도전</b><strong>{view.count} / {WEEKLY_REPLAY_TARGET}</strong></div>
          <progress aria-label="오늘의 재도전" value={view.count} max={WEEKLY_REPLAY_TARGET} />
          <small>이미 깬 탄을 수동으로 다시 깨면 세요.</small>
          <small>오늘 보상 · {TICKET_NAMES[WEEKLY_DAILY_TICKETS[view.weekday]!]} 1장</small>
        </div>
        <ol className="weekly-preview-days">
          {days.map((day, index) => {
            const complete = !!view.days[index]?.claimed
            return <li key={day} data-complete={complete}>
              {day}<span aria-label={complete ? '완료' : '미완료'}>{complete ? '✓' : '–'}</span>
            </li>
          })}
        </ol>
        <div className="weekly-preview-milestones">
          <b>주간 누적 {view.claimedDays} / 7일</b>
          <ul>{WEEKLY_MILESTONES.map(({ days, label }) => <li key={days}><b>{days}일</b><span>{label}{view.claimedDays >= days ? ' ✓' : ''}</span></li>)}</ul>
        </div>
        <p className="weekly-preview-note">오늘 목표는 한국 시간 자정, 주간 진행은 일요일 자정에 초기화돼요.</p>
        {error && <p role="alert">{error}</p>}
        <button className="primary" disabled={!live || !ready || busy} type="button" onClick={() => void claim()}>
          {view.claimed ? '오늘 보상 받았어요' : '오늘 보상 받기'}
        </button>
      </section>
    </div>}
  </>
}
