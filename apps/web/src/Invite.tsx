import type { Account, BarracksOutcome } from '@def/defense'
import { useEffect, useState } from 'react'
import { shareInvite } from './api/invite.ts'
import type { GameSession } from './api/session.ts'
import { useBackClose } from './backClose.ts'
import { showAlert } from './dialog.tsx'
import { Icon } from './Icon.tsx'

/** 친구 초대 (2026-12-26 사용자). 규칙은 design.md "친구 초대", 서버 action invite · inviteClaim */
export interface InviteState extends Record<string, unknown> {
  code: string
  /** 들어온 친구 · 20탄을 깨서 상자가 생긴 친구 · 안 연 상자 */
  joined: number
  earned: number
  boxes: number
  /** 초대받은 선물(무지개 티켓)이 남아 있나 */
  gift: boolean
  stage: number
  max: number
}

export function InviteSheet({ session, onLogin, onAccount, onBox, onClose }: { session: GameSession | null; onLogin: () => void; onAccount: (a: Account) => void; /** 상자 결과 알림 */ onBox: (o: BarracksOutcome) => void; onClose: () => void }) {
  const [state, setState] = useState<InviteState | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  /** 카카오 · 구글을 연결한 계정만 */
  const full = !!session?.server.current()?.full
  useBackClose(true, onClose)
  const load = async () => {
    setError('')
    try {
      setState(await session!.server.call<InviteState>('invite', { accountId: session!.server.current()!.id }))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }
  useEffect(() => {
    if (full) void load()
  }, [])
  const claim = async (kind: 'gift' | 'box') => {
    setBusy(true)
    try {
      const { account, outcome } = await session!.server.inviteClaim(kind)
      onAccount(account)
      if (outcome) onBox(outcome)
      else void showAlert('무지개 티켓 1장을 받았어요!\n막사에서 [뽑기]를 누르면 무지개 병사가 나와요.', '초대 선물')
    } catch (e) {
      void showAlert(e instanceof Error ? e.message : String(e))
    }
    await load()
    setBusy(false)
  }
  const share = async () => {
    const r = await shareInvite(state!.code)
    if (r === 'copied') void showAlert('초대 링크를 복사했어요.\n친구에게 붙여 넣어 보내 주세요.')
    if (r === 'failed') void showAlert('링크를 보내지 못했어요. 다른 브라우저에서 해 주세요.')
  }
  return (
    <div className="modal-backdrop account-back invite-back" onClick={onClose}>
      <div className="modal account-sheet invite-sheet" role="dialog" aria-label="친구 초대" onClick={(e) => e.stopPropagation()}>
        <div className="modal-title">친구 초대</div>
        {state?.gift && (
          <div className="iv-get">
            <Icon name="rainbow" />
            <span>
              <b>초대 선물이 왔어요</b>
              <small>무지개 티켓 1장</small>
            </span>
            <button className="primary" disabled={busy} onClick={() => void claim('gift')}>
              받기
            </button>
          </div>
        )}
        {!!state?.boxes && (
          <div className="iv-get">
            <Icon name="gift" />
            <span>
              <b>5만 상자 {state.boxes}개</b>
              <small>친구가 {state.stage}탄을 깼어요</small>
            </span>
            <button className="primary" disabled={busy} onClick={() => void claim('box')}>
              1개 열기
            </button>
          </div>
        )}
        <ul className="iv-rules">
          <li>
            <Icon name="rainbow" />
            <span>
              <b>친구</b> 무지개 티켓 1장
              <small>링크로 들어와 카카오나 구글로 새로 시작하면</small>
            </span>
          </li>
          <li>
            <Icon name="gift" />
            <span>
              <b>나</b> 5만 상자 1개
              <small>그 친구가 20탄을 처음 깨면 (10명까지)</small>
            </span>
          </li>
        </ul>
        {!full ? (
          <>
            <p>{session ? '카카오나 구글을 연동하면 초대할 수 있어요.' : '카카오나 구글로 로그인하면 초대할 수 있어요.'}</p>
            <button className="primary ac-get" onClick={onLogin}>
              {session ? '내 계정' : '로그인'}
            </button>
          </>
        ) : error ? (
          <>
            <p>{error}</p>
            <button className="ac-wide" onClick={() => void load()}>
              다시 불러오기
            </button>
          </>
        ) : (
          <>
            <p className="ac-have">{state ? `들어온 친구 ${state.joined}명 · 20탄 깬 친구 ${state.earned}/${state.max}명` : '불러오는 중…'}</p>
            <button className="primary ac-get" disabled={!state} onClick={() => void share()}>
              초대 링크 보내기
            </button>
          </>
        )}
        <div className="row pause-row">
          <button onClick={onClose}>닫기</button>
        </div>
      </div>
    </div>
  )
}

/** 초대 링크로 처음 들어온 사람에게 뜨는 창 */
export function InviteWelcome({ onLogin, onClose }: { onLogin: () => void; onClose: () => void }) {
  useBackClose(true, onClose)
  return (
    <div className="modal-backdrop account-back">
      <div className="modal account-sheet invite-sheet" role="dialog" aria-label="친구가 초대했어요" onClick={(e) => e.stopPropagation()}>
        <div className="modal-title">친구가 초대했어요!</div>
        <p>카카오나 구글로 새로 시작하면 선물을 드려요.</p>
        <p className="ac-have iv-gift">
          <Icon name="rainbow" /> 무지개 티켓 1장
        </p>
        <button className="primary ac-get" onClick={onLogin}>
          선물 받고 시작하기
        </button>
        <div className="row pause-row">
          <button onClick={onClose}>나중에</button>
        </div>
      </div>
    </div>
  )
}
