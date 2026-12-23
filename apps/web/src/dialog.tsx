/**
 * 디자인된 알림 · 확인 창 (2026-11-29): 브라우저 alert/confirm 대신.
 * 어디서든 `await showAlert('…')`, `if (await showConfirm({ … })) …` 로 부름. 창은 main.tsx 의 <DialogHost /> 가 그림
 */
import { useEffect, useState, type ReactNode } from 'react'
import { useBackClose } from './backClose.ts'

interface Req {
  title?: string
  /** 글 또는 그림 섞인 내용 (단어 설명 창 등, 2026-12-11) */
  message: string | ReactNode
  ok: string
  cancel?: string
  danger?: boolean
  scrollBody?: { header?: ReactNode }
  resolve: (v: boolean) => void
}
let push: ((r: Req) => void) | null = null
const queue: Req[] = []

function open(r: Omit<Req, 'resolve'>): Promise<boolean> {
  return new Promise((resolve) => {
    const req = { ...r, resolve }
    if (push) push(req)
    else queue.push(req)
  })
}

/** 알림 (확인 버튼 하나) */
export const showAlert = (message: string, title?: string) => open({ message, title, ok: '확인' }).then(() => undefined)

/** 글자 칸 등 화면 조각이 든 알림 (확인 버튼 하나) */
export const showRichAlert = (message: ReactNode, title?: string, scrollBody?: Req['scrollBody']) => open({ message, title, scrollBody, ok: '확인' }).then(() => undefined)

/** 확인 (취소 / 동작). danger 면 동작 버튼이 빨강 */
export const showConfirm = (o: { title?: string; message: ReactNode; ok?: string; cancel?: string; danger?: boolean; scrollBody?: Req['scrollBody'] }) =>
  open({ title: o.title, message: o.message, ok: o.ok ?? '확인', cancel: o.cancel ?? '취소', danger: o.danger, scrollBody: o.scrollBody })

export function DialogHost() {
  const [list, setList] = useState<Req[]>([])
  useEffect(() => {
    push = (r) => setList((l) => [...l, r])
    if (queue.length) setList((l) => [...l, ...queue.splice(0)])
    return () => {
      push = null
    }
  }, [])
  const cur = list[0]
  const close = (v: boolean) => {
    cur?.resolve(v)
    setList((l) => l.slice(1))
  }
  // 뒤로 가기 = 취소 (취소 버튼이 없는 알림은 확인)
  useBackClose(!!cur, () => close(!cur?.cancel))
  if (!cur) return null
  return (
    <div className="modal-backdrop dialog-back" onClick={() => cur.cancel && close(false)}>
      <div className={`modal dialog${cur.scrollBody ? ' scroll-body' : ''}`} role="alertdialog" aria-label={cur.title} onClick={(e) => e.stopPropagation()}>
        {cur.title && <div className="modal-title">{cur.title}</div>}
        {cur.scrollBody?.header}
        {typeof cur.message === 'string' ? <p className="dialog-msg">{cur.message}</p> : <div className="dialog-msg rich" tabIndex={cur.scrollBody ? 0 : undefined}>{cur.message}</div>}
        <div className="row pause-row">
          {cur.cancel && <button onClick={() => close(false)}>{cur.cancel}</button>}
          <button className={cur.danger ? 'danger' : 'primary inline'} autoFocus onClick={() => close(true)}>
            {cur.ok}
          </button>
        </div>
      </div>
    </div>
  )
}
