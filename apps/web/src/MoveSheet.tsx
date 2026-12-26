import { useState } from 'react'
import { alreadySent, hereSummary, NEW_HOME, sendToNewHome, summaryOf, type Moved } from './api/move.ts'
import { useBackClose } from './backClose.ts'
import { Compare } from './Compare.tsx'
import { showAlert } from './dialog.tsx'

const HOST = new URL(NEW_HOME).host

/** 옛 주소에서 뜨는 창: 새 주소로 기록 보내기 */
export function MoveOut({ onClose }: { onClose: () => void }) {
  const [busy, setBusy] = useState(false)
  const [here] = useState(hereSummary)
  useBackClose(true, onClose)
  const go = () => {
    if (!here) return location.assign(NEW_HOME)
    setBusy(true)
    sendToNewHome().catch((e: unknown) => {
      setBusy(false)
      void showAlert(e instanceof Error ? e.message : String(e))
    })
  }
  return (
    <div className="modal-backdrop account-back" onClick={onClose}>
      <div className="modal account-sheet" role="dialog" aria-label="새 주소로 이사했어요" onClick={(e) => e.stopPropagation()}>
        <div className="modal-title">새 주소로 이사했어요</div>
        <code className="ac-id ac-host">{HOST}</code>
        {here ? (
          <>
            <p>
              이 앱의 기록을 새 주소로 옮겨 주세요. 로그인은 새 주소에서 할 수 있어요.
              {'\n'}({here.best}탄 · 병사 {here.units}명 · 골드 {here.gold.toLocaleString()})
            </p>
            {alreadySent() && <p className="ac-warn">전에 한 번 옮겼어요. 새 주소에서 이어서 해 주세요. 다시 옮기면 지금 이 앱의 기록을 보내요.</p>}
            <p className="ac-warn">새 주소에서 "새 버전이 있어요"가 나오면 먼저 업데이트해 주세요. 옮겨도 이 앱의 기록은 지워지지 않아요.</p>
          </>
        ) : (
          <p>이 앱에는 옮길 기록이 없어요. 새 주소에서 시작해 주세요.</p>
        )}
        <div className="row pause-row">
          <button disabled={busy} onClick={onClose}>
            나중에
          </button>
          <button className="primary inline" disabled={busy} onClick={go}>
            {here ? '기록 옮기기' : '새 주소 열기'}
          </button>
        </div>
      </div>
    </div>
  )
}

/** 새 주소에서 뜨는 창: 옛 주소에서 온 기록 받기 */
export function MoveIn({ moved, onKeep, onClose }: { moved: Moved; onKeep: () => void; onClose: () => void }) {
  const [here] = useState(hereSummary)
  const from = summaryOf(moved.account)!
  useBackClose(true, onClose)
  return (
    <div className="modal-backdrop account-back">
      <div className="modal account-sheet" role="dialog" aria-label="기록 옮기기">
        <div className="modal-title">옛 앱의 기록을 옮길까요?</div>
        {here ? (
          <>
            <p>여기에도 기록이 있어요. 옮기면 여기 기록은 옛 앱의 기록으로 바뀌고, 합쳐지지 않아요.</p>
            <Compare a={['여기', here]} b={['옛 앱', from]} />
          </>
        ) : (
          <p>
            {from.best}탄 · 병사 {from.units}명 · 골드 {from.gold.toLocaleString()} · 티켓 {from.tickets.toLocaleString()}장
          </p>
        )}
        <div className="row pause-row">
          <button onClick={onClose}>취소</button>
          <button className="primary inline" onClick={onKeep}>
            옮기기
          </button>
        </div>
      </div>
    </div>
  )
}
