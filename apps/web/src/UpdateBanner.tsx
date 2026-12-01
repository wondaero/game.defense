import { useEffect, useState } from 'react'
import { Icon } from './Icon.tsx'
import { usePwa } from './pwa.ts'
import BUNDLED from './updates.json'

/**
 * 새 버전 안내 창 (2026-12-01 사용자, 예전엔 위쪽 띠).
 * - 업데이트 내용은 src/updates.json 하나 (최신이 위, v 는 올릴 때마다 +1). **올릴 때마다 새 항목 추가** (CLAUDE.md)
 * - 이 기기 버전 = 지금 앱에 들어 있는 updates.json 의 가장 큰 v
 * - 새 버전이 받아지면 서버의 최신 updates.json 을 받아(서비스 워커가 미리 저장하지 않는 파일) 이 기기보다 큰 v 를 모두 날짜별로 보여 줌
 * - 판 진행 중엔 숨겼다가 끝나면 보여 줌 (pwa.showBanner)
 */
export interface UpdateNote {
  v: number
  date: string
  items: string[]
}
export const UPDATE_NOTES = BUNDLED as UpdateNote[]
export const APP_VERSION = UPDATE_NOTES.reduce((m, n) => Math.max(m, n.v), 0)

export function UpdateBanner() {
  const pwa = usePwa()
  const [notes, setNotes] = useState<UpdateNote[] | null>(null)
  // 닫으면 다음에 새로 받음
  useEffect(() => {
    if (!pwa.needRefresh) setNotes(null)
  }, [pwa.needRefresh])
  useEffect(() => {
    if (!pwa.needRefresh || notes) return
    let gone = false
    fetch(`./updates.json?t=${Date.now()}`, { cache: 'no-store' })
      .then((r) => (r.ok ? (r.json() as Promise<UpdateNote[]>) : []))
      .then((all) => !gone && setNotes(all.filter((n) => pwa.preview || n.v > APP_VERSION).sort((a, b) => b.v - a.v)))
      .catch(() => !gone && setNotes([]))
    return () => {
      gone = true
    }
  }, [pwa.needRefresh, pwa.preview, notes])
  if (!pwa.showBanner) return null
  return (
    <div className="modal-back update-back">
      <div className="modal update-modal" role="dialog" aria-label="새 버전">
        <div className="modal-title">
          <Icon name="sparkle" /> 새 버전이 있어요
        </div>
        <div className="update-notes">
          {notes === null ? (
            <p className="dim">바뀐 내용을 불러오는 중…</p>
          ) : notes.length === 0 ? (
            <p className="dim">업데이트하면 새 버전으로 바뀌어요.</p>
          ) : (
            notes.map((n) => (
              <section key={n.v}>
                <h4>{n.date}</h4>
                <ul>
                  {n.items.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
              </section>
            ))
          )}
        </div>
        <div className="row update-actions">
          <button onClick={pwa.later}>나중에</button>
          <button className="primary" onClick={pwa.update}>
            업데이트
          </button>
        </div>
      </div>
    </div>
  )
}
