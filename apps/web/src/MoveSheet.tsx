import { useEffect, useState } from 'react'
import { alreadySent, hereSummary, NEW_HOME, openNewHome, sendToNewHome, summaryOf, type Moved } from './api/move.ts'
import { useBackClose } from './backClose.ts'
import { Compare } from './Compare.tsx'
import { showAlert } from './dialog.tsx'
import { Icon } from './Icon.tsx'
import { usePwa } from './pwa.ts'

const HOST = new URL(NEW_HOME).host

/** 옛 주소에서 뜨는 창: 새 앱 받기 (기록을 담아 새 주소를 엶 — 설치는 새 주소에서만 할 수 있음) */
export function MoveOut({ onClose }: { onClose: () => void }) {
  const [busy, setBusy] = useState(false)
  const [here] = useState(hereSummary)
  const [sent] = useState(alreadySent)
  useBackClose(true, onClose)
  const send = () => {
    setBusy(true)
    sendToNewHome().catch((e: unknown) => {
      setBusy(false)
      void showAlert(e instanceof Error ? e.message : String(e))
    })
  }
  return (
    <div className="modal-backdrop account-back" onClick={onClose}>
      <div className="modal account-sheet" role="dialog" aria-label="앱을 다시 받아 주세요" onClick={(e) => e.stopPropagation()}>
        <div className="modal-title">앱을 다시 받아 주세요</div>
        <p>게임 주소가 바뀌었어요. 새 앱에서는 로그인해서 다른 기기에서도 이어서 할 수 있어요.</p>
        <code className="ac-id ac-host">{HOST}</code>
        {here && !sent && (
          <p>
            아래 버튼을 누르면 기록도 함께 옮겨요.
            {'\n'}({here.best}탄 · 병사 {here.units}명 · 골드 {here.gold.toLocaleString()})
          </p>
        )}
        {here && sent && <p className="ac-warn">기록은 전에 보냈어요. 이제 새 앱에서 이어서 해 주세요.</p>}
        <button className="primary ac-get" disabled={busy} onClick={here && !sent ? send : openNewHome}>
          <Icon name="install" /> 새 앱 받기
        </button>
        {here && sent && (
          <button className="link" disabled={busy} onClick={send}>
            기록 다시 보내기
          </button>
        )}
        <div className="row pause-row">
          <button disabled={busy} onClick={onClose}>
            나중에
          </button>
        </div>
      </div>
    </div>
  )
}

/** 새 주소에서 뜨는 창: 로그인 → 새 앱 깔기 → 옛 앱 지우기 */
export function InstallSheet({ loggedIn, onLogin, onClose }: { loggedIn: boolean; onLogin: () => void; onClose: () => void }) {
  const pwa = usePwa()
  const [installed, setInstalled] = useState(false)
  useBackClose(true, onClose)
  useEffect(() => {
    const on = () => setInstalled(true)
    window.addEventListener('appinstalled', on)
    return () => window.removeEventListener('appinstalled', on)
  }, [])
  return (
    <div className="modal-backdrop account-back">
      <div className="modal account-sheet" role="dialog" aria-label="새 앱 받기">
        <div className="modal-title">새 앱 받기</div>
        <ol className="ac-steps">
          <li>
            <b>로그인{loggedIn && ' ✓'}</b>
            {loggedIn ? (
              <span>기록이 서버에 저장되고 있어요.</span>
            ) : (
              <>
                <span>기록을 서버에 저장해 두면 새 앱에서도 그대로 이어져요.</span>
                <button onClick={onLogin}>로그인</button>
              </>
            )}
          </li>
          <li>
            <b>새 앱 설치{installed && ' ✓'}</b>
            {installed ? (
              <span>홈 화면의 새 아이콘으로 열어 주세요.</span>
            ) : pwa.canInstall ? (
              <button className="primary" onClick={() => void pwa.install()}>
                <Icon name="install" /> 앱 설치
              </button>
            ) : (
              <>
                <span>
                  {pwa.ios
                    ? 'Safari에서 이 주소를 열고, 공유 버튼 → [홈 화면에 추가]를 눌러 주세요.'
                    : '오른쪽 위 메뉴(⋮)에서 [앱 설치]나 [홈 화면에 추가]를 눌러 주세요. 안 보이면 먼저 [Chrome에서 열기]를 눌러 주세요.'}
                </span>
                <button
                  onClick={() =>
                    void navigator.clipboard.writeText(`${NEW_HOME}/`).then(
                      () => showAlert('주소를 복사했어요.\n브라우저 주소창에 붙여 넣어 주세요.'),
                      () => showAlert(`복사하지 못했어요.\n브라우저에서 ${HOST} 를 열어 주세요.`),
                    )
                  }
                >
                  주소 복사
                </button>
              </>
            )}
          </li>
          <li>
            <b>옛 앱 지우기</b>
            <span>새 앱에서 기록이 보이는지 확인한 다음 지워 주세요.</span>
          </li>
        </ol>
        <div className="row pause-row">
          <button onClick={onClose}>{installed ? '닫기' : '나중에'}</button>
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
