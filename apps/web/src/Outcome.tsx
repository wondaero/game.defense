/** 확률 도전 결과 창 (2026-12-23 사용자: 글을 안 읽어도 성공 · 실패를 알게) — 총사령관 레벨업 · 글자 묶기 */
import type { ReactNode } from 'react'
import { showRichAlert } from './dialog.tsx'

export const showOutcome = (o: { ok: boolean; title: string; /** 큰 글자 아래 한 줄 */ main: ReactNode; /** 강조 칸 */ note?: string; lines?: readonly string[] }) =>
  showRichAlert(
    <div className={`outcome ${o.ok ? 'win' : 'lose'}`}>
      <div className="oc-top">
        <small>{o.title}</small>
        <svg className="oc-mark" viewBox="0 0 64 64" aria-hidden="true">
          <circle cx="32" cy="32" r="29" />
          <path d={o.ok ? 'M18 33l10 10 19-21' : 'M21 21l22 22M43 21L21 43'} />
        </svg>
        <strong>{o.ok ? '성공!' : '실패'}</strong>
        <div className="oc-main">{o.main}</div>
      </div>
      {o.note && <p className="oc-note">{o.note}</p>}
      {!!o.lines?.length && (
        <ul>
          {o.lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      )}
    </div>,
  )
