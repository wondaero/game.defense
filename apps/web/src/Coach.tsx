import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { coachHints, loadCoach, saveCoach, type CoachState, type Hint } from './coach.ts'

interface Spot {
  hint: Hint
  x: number
  y: number
  w: number
  h: number
}
const LOOK_MS = 250

/** 지금 누를 버튼을 밝히고 손가락으로 가리킴 (coach.ts). 다른 버튼도 그대로 눌림 — 막지 않음 */
export function Coach(state: CoachState) {
  const [memo, setMemo] = useState(loadCoach)
  const [spot, setSpot] = useState<Spot | null>(null)
  const scrolled = useRef('')
  const hints = coachHints(state).filter((h) => (h.once ? !memo.seen.includes(h.once) : !memo.off))
  const key = JSON.stringify(hints)
  const done = (h: Hint) => {
    const next = h.once ? { ...memo, seen: [...memo.seen, h.once] } : { ...memo, off: true }
    saveCoach(next)
    setMemo(next)
  }
  const doneRef = useRef(done)
  doneRef.current = done

  useEffect(() => {
    const list = JSON.parse(key) as Hint[]
    if (!list.length) return setSpot(null)
    /** 화면에 보이고, 다른 창에 가려지지 않은 버튼만 */
    const find = (): Spot | null => {
      for (const hint of list) {
        const el = document.querySelector<HTMLElement>(hint.at)
        if (!el || (el as HTMLButtonElement).disabled) continue
        const r = el.getBoundingClientRect()
        if (!r.width) continue
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
        if (hit && el.contains(hit)) return { hint, x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }
        // 화면 밖이면 한 번만 데려다줌
        const middle = r.top + r.height / 2
        if ((middle < 0 || middle > innerHeight) && scrolled.current !== hint.at && !document.querySelector('.modal')) {
          scrolled.current = hint.at
          el.scrollIntoView({ block: 'center', behavior: 'smooth' })
        }
      }
      return null
    }
    const look = () =>
      setSpot((s) => {
        const n = find()
        return JSON.stringify(n) === JSON.stringify(s) ? s : n
      })
    look()
    const timer = window.setInterval(look, LOOK_MS)
    window.addEventListener('scroll', look, { capture: true, passive: true })
    window.addEventListener('resize', look)
    // 한 번만 나오는 안내는 그 버튼을 누르면 끝
    const click = (e: MouseEvent) => {
      const h = list.find((x) => x.once && (e.target as Element).closest?.(x.at))
      if (h) doneRef.current(h)
    }
    document.addEventListener('click', click, true)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('scroll', look, { capture: true })
      window.removeEventListener('resize', look)
      document.removeEventListener('click', click, true)
    }
  }, [key])

  if (!spot || !hints.some((h) => h.at === spot.hint.at)) return null
  const { hint, x, y, w, h } = spot
  const above = y + h / 2 > innerHeight / 2
  const width = Math.min(240, innerWidth - 16)
  const left = Math.max(8, Math.min(innerWidth - width - 8, x + w / 2 - width / 2))
  return createPortal(
    <div className={`coach ${hint.once ? 'once' : ''}`} role="status">
      <div className="coach-ring" style={{ left: x - 4, top: y - 4, width: w + 8, height: h + 8 }} />
      <div className="coach-tip" style={{ left, width, ...(above ? { bottom: innerHeight - y + 10 } : { top: y + h + 10 }) }}>
        {!above && <i style={{ left: x + w / 2 - left }}>👆</i>}
        <div className="coach-say">
          <p>{hint.text}</p>
          <button onClick={() => done(hint)}>{hint.once ? '알겠어요' : '안내 그만 보기'}</button>
        </div>
        {above && <i className="down" style={{ left: x + w / 2 - left }}>👇</i>}
      </div>
    </div>,
    document.body,
  )
}
