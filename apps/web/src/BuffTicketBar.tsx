import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { BUFF_TICKET_KINDS, BUFF_TICKET_NAMES, buffEndsAt, type BuffTicketKind, type BuffTicketState } from '@def/defense'
import { useBackClose } from './backClose.ts'
import { Icon } from './Icon.tsx'
import './buffTickets.css'

function BuffIcon({ kind }: { kind: BuffTicketKind }) {
  if (kind === 'rewardBoost') return <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="#ffdf7a" stroke="#8b5c24" strokeWidth="2" /><path d="M12 7v10m-4-5h8" stroke="#8b5c24" strokeWidth="2" strokeLinecap="round" /></svg>
  const paths = kind === 'autoSpeed2' ? 'M5 7l5 5-5 5m7-10l5 5-5 5' : 'M3 7l5 5-5 5m7-10l5 5-5 5m7-10l5 5-5 5'
  return <svg aria-hidden="true" viewBox="0 0 24 24"><path d={paths} fill="none" stroke="#41669b" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
}

function remaining(until: number, now: number): string {
  const seconds = Math.max(0, Math.ceil((until - now) / 1000))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

export function BuffTicketBar({ state, onUse }: {
  state?: BuffTicketState
  onUse: (kind: BuffTicketKind) => Promise<void>
}) {
  const [now, setNow] = useState(Date.now)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef(false)
  const close = () => { setOpen(false); setError('') }
  useBackClose(open, close)
  const until = Math.max(state?.rewardUntil ?? 0, state?.auto?.until ?? 0)
  const ticking = until > now
  useEffect(() => {
    if (!ticking) return
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [ticking])
  const autoKind = state?.auto?.speed === 4 ? 'autoSpeed4' : 'autoSpeed2'
  const active = BUFF_TICKET_KINDS.filter(kind => (kind === 'rewardBoost' || kind === autoKind) && buffEndsAt(state, kind) > now)
  const total = BUFF_TICKET_KINDS.reduce((sum, kind) => sum + (state?.counts?.[kind] ?? 0), 0)
  const canUseTicket = BUFF_TICKET_KINDS.some(kind => (state?.counts?.[kind] ?? 0) > 0 && buffEndsAt(state, kind) <= now)
  const act = async (run: () => Promise<void>) => {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setError('')
    try {
      await run()
      setNow(Date.now())
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      pending.current = false
      setBusy(false)
    }
  }
  return <>
    <button type="button" className={`buff-ticket-bar${!open && canUseTicket ? ' bt-has-ticket' : ''}`} aria-label="버프 티켓 열기" onClick={() => { setNow(Date.now()); setOpen(true) }}>
      {active.length ? active.map(kind => <span className="bt-timer" key={kind}>
        <BuffIcon kind={kind} /><span>{BUFF_TICKET_NAMES[kind]}<strong>{remaining(buffEndsAt(state, kind), now)}</strong></span>
      </span>) : <><Icon name="ticket" /><b>버프 티켓</b><span className="bt-status">{`보유 ${total}장`}</span><span aria-hidden="true">›</span></>}
    </button>
    {open && createPortal(<div className="modal-backdrop sheet bt-backdrop" onClick={close}>
      <section className="modal sheet bt-sheet" role="dialog" aria-modal="true" aria-labelledby="buff-ticket-title" onClick={e => e.stopPropagation()}>
        <div className="bt-heading"><h2 className="modal-title" id="buff-ticket-title">버프 티켓</h2><button type="button" autoFocus onClick={close} aria-label="닫기"><Icon name="close" /></button></div>
        <ul>
          {BUFF_TICKET_KINDS.map(kind => {
            const count = state?.counts?.[kind] ?? 0
            const locked = buffEndsAt(state, kind) > now
            const current = active.includes(kind)
            return <li key={kind}>
              <BuffIcon kind={kind} /><b>{BUFF_TICKET_NAMES[kind]}</b><span className="bt-status">{count}장</span>
              <button type="button" className="primary" disabled={busy || locked || !count} aria-label={`${BUFF_TICKET_NAMES[kind]} 사용`} onClick={() => void act(() => onUse(kind))}>
                {current ? remaining(buffEndsAt(state, kind), now) : locked ? '대기' : count ? '사용' : '없음'}
              </button>
            </li>
          })}
        </ul>
        <p>한 장당 1시간 · 앱을 닫아도 시간이 흘러요.</p>
        <p>보상은 클리어할 때, 자동 배속은 판을 시작할 때 적용돼요.</p>
        {error && <p role="alert">{error}</p>}
      </section>
    </div>, document.body)}
  </>
}
