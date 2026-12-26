import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { App } from './App.tsx'
import type { GameSession } from './api/session.ts'
import type { ServerError } from './api/serverApi.ts'
import { isServerMode, setServerMode, takeFlow } from './api/mode.ts'
import { installDone, installWanted, keepMoved, OLD_ADDRESS, takeMoved, type Moved } from './api/move.ts'
import { forgetInvite, takeInvite } from './api/invite.ts'
import { showAlert } from './dialog.tsx'
import './account.css'
import './ranking.css'
import './coach.css'

const AccountSheet = lazy(() => import('./AccountSheet.tsx').then((m) => ({ default: m.AccountSheet })))
const MoveIn = lazy(() => import('./MoveSheet.tsx').then((m) => ({ default: m.MoveIn })))
const InviteWelcome = lazy(() => import('./Invite.tsx').then((m) => ({ default: m.InviteWelcome })))
const InstallSheet = lazy(() => import('./MoveSheet.tsx').then((m) => ({ default: m.InstallSheet })))
const MoveOut = lazy(() => import('./MoveSheet.tsx').then((m) => ({ default: m.MoveOut })))

/** 구글 · 카카오에 다녀온 것이면 하던 일 (주소는 처음 한 번만 봄) */
const FLOW = takeFlow()
/** 친구 초대 링크로 들어옴 */
const INVITED = takeInvite()
/** 옛 주소에서 가져온 기록 */
const MOVED = takeMoved()

/**
 * 어디에 저장하며 노는지 정함 (2026-12-25): 로그인 안 함 = 이 기기(예전 그대로), 로그인함 = 서버.
 * 바뀌면 App 을 통째로 새로 켬 (key) → 두 기록이 섞이지 않음
 */
export function Root() {
  const [session, setSession] = useState<GameSession | null>(null)
  const [n, setN] = useState(0)
  const [phase, setPhase] = useState<'local' | 'opening' | 'playing' | 'stopped'>(() => (isServerMode() ? 'opening' : 'local'))
  const [stopped, setStopped] = useState<ServerError | null>(null)
  const [sheet, setSheet] = useState(!!FLOW || OLD_ADDRESS)
  const [flow, setFlow] = useState(FLOW)

  const [invited, setInvited] = useState(INVITED)
  // 이미 계정이 있으면 초대는 끝 (새로 온 사람만)
  useEffect(() => {
    if (!invited || phase !== 'playing') return
    setInvited(false)
    forgetInvite()
    void showAlert('초대 선물은 처음 시작하는 친구만 받을 수 있어요.\n지금 계정으로 계속해 주세요.')
  }, [invited, phase])
  const [moved, setMoved] = useState<Moved | null>(null)
  /** 옛 앱에서 온 사람: 새 앱 깔기 안내 (기록을 받는 중이면 그 뒤에) */
  const [install, setInstall] = useState(() => !OLD_ADDRESS && !MOVED && installWanted())
  useEffect(() => {
    let gone = false
    void MOVED?.then((m) => {
      if (gone) return
      if (m) setMoved(m)
      else void showAlert('옮길 기록을 읽지 못했어요.\n옛 앱에서 [기록 옮기기]를 다시 눌러 주세요.')
    })
    return () => {
      gone = true
    }
  }, [])

  const stop = useCallback((e: ServerError) => {
    setStopped(e)
    setSheet(false)
    setPhase('stopped')
  }, [])
  const play = useCallback((s: GameSession) => {
    setServerMode(true)
    setSession(s)
    setPhase('playing')
    setN((x) => x + 1)
  }, [])
  const playLocal = useCallback(() => {
    setServerMode(false)
    setSession(null)
    setSheet(false)
    setPhase('local')
    setN((x) => x + 1)
  }, [])
  const open = useCallback(async () => {
    setPhase('opening')
    try {
      const [auth, { openSession }] = await Promise.all([import('./api/auth.ts'), import('./api/session.ts')])
      if (FLOW?.kind === 'link') auth.startLinking()
      const s = await openSession(stop)
      if (s) play(s)
      else {
        // 로그인은 돼 있는데 게임 계정이 없음 → 계정 창이 새로 만들지 물어봄
        setSheet(true)
        setFlow({ kind: 'login' })
        setPhase('local')
      }
    } catch (e) {
      stop(e as ServerError)
    }
  }, [play, stop])
  useEffect(() => {
    // 로그인하고 막 돌아온 것이면 계정 창이 이어서 함
    if (isServerMode() && FLOW?.kind !== 'login') void open()
    else if (FLOW?.kind === 'link') void open()
    else if (FLOW) setPhase('local')
  }, [open])

  const code = stopped?.code
  return (
    <>
      {phase === 'opening' && (
        <div className="gate">
          <p>기록을 불러오는 중…</p>
        </div>
      )}
      {phase === 'stopped' && (
        <div className="gate">
          <b>{code === 'BANNED' ? '이용이 정지된 계정이에요' : code === 'LOGIN' ? '다시 로그인해 주세요' : code === 'ACCOUNT_CHANGED' ? '계정이 바뀌었어요' : '기록을 불러오지 못했어요'}</b>
          <p>
            {code === 'BANNED'
              ? `${stopped?.ban?.until ? `${new Date(stopped.ban.until).toLocaleString('ko-KR')}까지` : '기한 없음'}${stopped?.ban?.reason ? `\n${stopped.ban.reason}` : ''}`
              : code === 'LOGIN'
                ? '로그인이 풀렸어요. 기록은 서버에 그대로 있어요.'
                : code === 'ACCOUNT_CHANGED'
                  ? '다른 기기에서 계정을 통합했거나 바꿨어요.'
                  : (stopped?.message ?? '')}
          </p>
          {code === 'LOGIN' ? (
            <button className="primary" onClick={() => setSheet(true)}>
              로그인
            </button>
          ) : (
            <button className="primary" onClick={() => void open()}>
              다시 불러오기
            </button>
          )}
          <button onClick={playLocal}>로그인하지 않고 하기</button>
        </div>
      )}
      {(phase === 'local' || phase === 'playing') && <App key={n} session={session} onAccount={() => setSheet(true)} />}
      {moved && phase !== 'opening' && (
        <Suspense fallback={null}>
          <MoveIn
            moved={moved}
            onClose={() => {
              setMoved(null)
              setInstall(true)
            }}
            onKeep={() => {
              keepMoved(moved)
              setMoved(null)
              setInstall(true)
              // 화면이 새 기록을 다시 읽게
              if (phase === 'local') setN((x) => x + 1)
              // 이미 로그인돼 있으면 바로 계정 기록과 비교해서 고르게
              if (phase === 'playing')
                return void session!.flush().then(() => {
                  setFlow({ kind: 'login' })
                  setSheet(true)
                })
              void showAlert('기록을 옮겼어요.')
            }}
          />
        </Suspense>
      )}
      {install && !sheet && !moved && (phase === 'local' || phase === 'playing') && (
        <Suspense fallback={null}>
          <InstallSheet
            loggedIn={phase === 'playing'}
            onLogin={() => setSheet(true)}
            onClose={() => {
              installDone()
              setInstall(false)
            }}
          />
        </Suspense>
      )}
      {invited && !sheet && phase === 'local' && (
        <Suspense fallback={null}>
          <InviteWelcome
            onLogin={() => {
              setInvited(false)
              setSheet(true)
            }}
            onClose={() => setInvited(false)}
          />
        </Suspense>
      )}
      {sheet && OLD_ADDRESS && (
        <Suspense fallback={null}>
          <MoveOut onClose={() => setSheet(false)} />
        </Suspense>
      )}
      {sheet && !OLD_ADDRESS && phase !== 'opening' && (
        <Suspense fallback={null}>
          <AccountSheet
            session={phase === 'playing' ? session : null}
            flow={flow}
            onPlay={(s) => {
              play(s)
              setFlow(null)
            }}
            onLogout={() => {
              playLocal()
              void showAlert('로그아웃했어요.\n이제 이 기기에만 저장돼요.')
            }}
            onClose={() => {
              setSheet(false)
              setFlow(null)
            }}
          />
        </Suspense>
      )}
    </>
  )
}
