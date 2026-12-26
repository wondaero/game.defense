import { NICK_ADJECTIVES, NICK_NOUNS } from '@def/defense'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { auth, forgetLink, linkAuth, startLinking, tokenOf, TURNSTILE_KEY } from './api/auth.ts'
import { saveFlow, setServerMode, type Flow } from './api/mode.ts'
import { newServer, openSession, settingsOf, type GameSession } from './api/session.ts'
import { ServerError, type ServerAccount } from './api/serverApi.ts'
import { forgetInvite, invitedBy } from './api/invite.ts'
import { hereSummary, recordLine } from './api/move.ts'
import { useBackClose } from './backClose.ts'
import { Compare } from './Compare.tsx'
import { showAlert, showConfirm } from './dialog.tsx'

/**
 * 계정 창 (2026-12-25): 로그인 · 가입 · 기기 기록 옮기기 · 연동/통합 · 비밀번호 · 탈퇴. 정책: docs/account-spec.md
 */
type Provider = 'id' | 'google' | 'kakao'
type Social = 'google' | 'kakao'
interface Summary {
  best: number
  stars: number
  gold: number
  tickets: number
  units: number
  structures: number
  topCommanderLevel: number
  played: boolean
}
interface Side extends Summary {
  id: string
  uid: number
  nickname: string | null
  version: number
  methods: Provider[]
  lastPlayedAt: string | null
}
type View =
  | { v: 'busy'; text: string }
  | { v: 'login' }
  | { v: 'idLogin' }
  | { v: 'signup' }
  | { v: 'signed'; gameId: string; next: () => void }
  | { v: 'fresh'; provider: Social }
  | { v: 'local'; session: GameSession; local: Summary; server: Side }
  | { v: 'me' }
  | { v: 'password'; add: boolean }
  | { v: 'link' }
  | { v: 'linkId'; code: string }
  | { v: 'free'; code: string; mine: Side; provider: Provider }
  | { v: 'compare'; code: string; mine: Side; other: Side; recommend: string | null }
  | { v: 'reauth' }

const NAME: Record<Provider, string> = { id: '게임 ID', google: '구글', kakao: '카카오' }
const oauthName = (p: Social) => (p === 'kakao' ? ('custom:kakao' as const) : p)
const idEmail = (id: string) => `${id.trim().toLowerCase()}@id.wondaero.app`
const LOCAL = 'defense.account.v1'
const LOCAL_SAVE = 'defense.save.v1'
const asked = (id: string) => `defense.localAsked.${id}`
/** 어떤 기기 기록을 두고 "계정 기록"을 골랐는지: 그 뒤 기기 기록이 바뀌면(다시 옮김 · 로그아웃하고 함) 또 물어봄 */
const localPrint = () => {
  let h = 0
  for (const c of localStorage.getItem(LOCAL) ?? '') h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0
  return String(h)
}
/** 이 브라우저 표시 (하루 가입 수 제한 · 연동을 같은 브라우저에서 마치는지) */
const browserId = () => {
  const KEY = 'defense.browser.v1'
  const id = localStorage.getItem(KEY) ?? crypto.randomUUID()
  localStorage.setItem(KEY, id)
  return id
}
const parse = (raw: string | null): unknown => {
  try {
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}
/** 이 기기에 논 기록이 있나 */
const localRecord = () => {
  const a = parse(localStorage.getItem(LOCAL)) as { units?: unknown[]; best?: number } | null
  return a && ((a.units?.length ?? 0) > 0 || (a.best ?? 0) > 0) ? a : null
}
const copy = (text: string) =>
  navigator.clipboard.writeText(text).then(
    () => showAlert('복사했어요.'),
    () => showAlert('복사하지 못했어요. 길게 눌러 복사해 주세요.'),
  )
const gameIdOf = (a: ServerAccount) => a.methods.find((m) => m.provider === 'id')?.gameId ?? null

/** 닉네임 고르기: 정해진 형용사 + 명사 (직접 입력 없음 → 욕설 걸러낼 필요 없음) */
function NickPick({ now, busy, onPick }: { now: string | null; busy: boolean; onPick: (adjective: string, noun: string) => void }) {
  const [word0, word1] = (now ?? '').split(' ')
  const [adj, setAdj] = useState(NICK_ADJECTIVES.includes(word0!) ? word0! : NICK_ADJECTIVES[0]!)
  const [noun, setNoun] = useState(NICK_NOUNS.includes(word1!) ? word1! : NICK_NOUNS[0]!)
  const any = (list: readonly string[]) => list[Math.floor(Math.random() * list.length)]!
  return (
    <div className="ac-nick">
      {([['앞 단어', NICK_ADJECTIVES, adj, setAdj], ['뒤 단어', NICK_NOUNS, noun, setNoun]] as const).map(([label, list, value, set]) => (
        <select key={label} aria-label={`닉네임 ${label}`} value={value} onChange={(e) => set(e.target.value)}>
          {list.map((w) => (
            <option key={w}>{w}</option>
          ))}
        </select>
      ))}
      <button
        disabled={busy}
        onClick={() => {
          setAdj(any(NICK_ADJECTIVES))
          setNoun(any(NICK_NOUNS))
        }}
      >
        🎲 무작위
      </button>
      <button disabled={busy || (adj === word0 && noun === word1)} onClick={() => onPick(adj, noun)}>
        이걸로 정하기
      </button>
    </div>
  )
}

export function AccountSheet({ session, flow, onPlay, onLogout, onClose }: { session: GameSession | null; flow: Flow | null; onPlay: (s: GameSession) => void; onLogout: () => void; onClose: () => void }) {
  const [view, setView] = useState<View>(flow ? { v: 'busy', text: '확인하는 중…' } : { v: session ? 'me' : 'login' })
  const [busy, setBusy] = useState(false)
  const [me, setMe] = useState<ServerAccount | null>(session?.server.current() ?? null)
  const home = (): View => ({ v: session ? 'me' : 'login' })
  const close = () => {
    if (busy) return
    if (view.v === 'compare' || view.v === 'free' || view.v === 'linkId') forgetLink()
    if (view.v === 'local') return finish(view.session)
    // 게임 ID 를 보여 주던 중 뒤로 가기: 가입은 이미 됐으므로 이어서 게임으로
    if (view.v === 'signed') return view.next()
    onClose()
  }
  useBackClose(true, close)

  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    try {
      await fn()
    } catch (e) {
      if (e instanceof ServerError && e.code === 'REAUTH') setView({ v: 'reauth' })
      else {
        setView((v) => (v.v === 'busy' ? home() : v))
        void showAlert(e instanceof Error ? e.message : String(e))
      }
    } finally {
      setBusy(false)
    }
  }

  // ── 로그인한 뒤 ──
  const finish = (s: GameSession) => {
    onPlay(s)
    onClose()
  }
  /** 서버 기록으로 놀 준비. 기기 기록이 있으면: 서버에 논 기록이 없을 때는 옮기고, 있으면 고르게 */
  const enter = async () => {
    setView({ v: 'busy', text: '기록을 불러오는 중…' })
    const s = await openSession()
    if (!s) {
      const { provider } = await newServer().call<{ provider: Provider | null }>('enter')
      if (provider !== 'google' && provider !== 'kakao') throw new Error('이 로그인으로는 게임을 할 수 없어요.')
      return setView({ v: 'fresh', provider })
    }
    setServerMode(true)
    const a = s.account
    const local = localRecord()
    if (!local || localStorage.getItem(asked(a.id)) === localPrint()) return finish(s)
    const r = await s.server.call<{ status: string; local?: Summary; server?: Side }>('localInspect', { accountId: a.id, local })
    if (r.status !== 'compare') {
      if (r.status !== 'bad') localStorage.setItem(asked(a.id), localPrint())
      if (r.status === 'used') await showAlert('이미 한 번 옮긴 계정이에요.\n계정에 있는 기록으로 이어서 해요. 이 기기의 기록도 그대로 남아 있어요.')
      if (r.status === 'bad') await showAlert('이 기기의 기록은 옮길 수 없는 모양이에요.\n기기에는 그대로 남아 있어요.')
      return finish(s)
    }
    if (!r.server!.played) return importLocal(s)
    setView({ v: 'local', session: s, local: r.local!, server: r.server! })
  }
  const create = async () => {
    const { invite } = await newServer().call<{ invite: string }>('create', { invite: invitedBy() })
    if (invite === 'used') await showAlert('이 계정은 전에 초대 선물을 받아서 또 받을 수 없어요.\n게임은 그대로 할 수 있어요.')
    forgetInvite()
  }
  const importLocal = async (s: GameSession) => {
    setView({ v: 'busy', text: '이 기기의 기록을 옮기는 중…' })
    const now = s.server.current()!
    const save = parse(localStorage.getItem(LOCAL_SAVE)) as Parameters<typeof settingsOf>[0]
    await s.server.call('localImport', { accountId: now.id, version: now.version, local: localRecord(), settings: settingsOf(save), agree: true })
    // 원본은 지우지 않고 이름만 바꿔 둠 → 로그아웃하면 이 기기는 새로 시작, 문제가 생기면 되살릴 수 있음
    for (const k of [LOCAL, LOCAL_SAVE]) {
      const raw = localStorage.getItem(k)
      if (raw) localStorage.setItem(`${k}.moved`, raw)
      localStorage.removeItem(k)
    }
    const next = await openSession()
    if (!next) throw new Error('기록을 다시 불러오지 못했어요.')
    finish(next)
    void showAlert('이 기기의 기록을 계정으로 옮겼어요.\n이제 다른 기기에서도 이어서 할 수 있어요.')
  }
  const social = (p: Social, f: Flow = { kind: 'login' }) =>
    run(async () => {
      const c = f.kind === 'link' ? linkAuth() : auth()
      saveFlow(f)
      const { error } = await c.signInWithOAuth({ provider: oauthName(p), options: { redirectTo: `${location.origin}/` } })
      if (error) throw new Error('로그인 화면을 열지 못했어요.')
      setView({ v: 'busy', text: `${NAME[p]} 화면으로 가는 중…` })
    })
  const signInId = async (c: ReturnType<typeof auth>, id: string, pw: string) => {
    const { error } = await c.signInWithPassword({ email: idEmail(id), password: pw })
    if (error) throw new Error(error.status === 400 ? '게임 ID나 비밀번호가 달라요.' : '로그인하지 못했어요. 잠시 뒤에 다시 해 주세요.')
  }

  // ── 연동 ──
  const linkServer = () => newServer(() => tokenOf(linkAuth()))
  const startLink = async () => {
    const { code } = await session!.server.call<{ code: string }>('linkStart', { accountId: me!.id, browserId: browserId() })
    forgetLink()
    startLinking()
    return code
  }
  const inspect = async (code: string) => {
    setView({ v: 'busy', text: '상대 계정을 확인하는 중…' })
    if (!(await tokenOf(linkAuth()))) throw new Error('로그인하지 못했어요. 다시 해 주세요.')
    const s = linkServer()
    const r = await s.call<{ status: 'free' | 'compare'; mine: Side; other?: Side; recommend?: string | null }>('linkInspect', { code, browserId: browserId() })
    if (r.status === 'compare') return setView({ v: 'compare', code, mine: r.mine, other: r.other!, recommend: r.recommend ?? null })
    const { provider } = await s.call<{ provider: Provider }>('enter')
    setView({ v: 'free', code, mine: r.mine, provider })
  }
  const confirmLink = async (code: string, keep: Side, other?: Side) => {
    // 남은 배치를 먼저 저장해야 고른 기록이 온전함
    await session?.flush()
    setView({ v: 'busy', text: '연동하는 중…' })
    await linkServer().call('linkConfirm', { code, browserId: browserId(), keep: keep.id, versions: other ? { [keep.id]: keep.version, [other.id]: other.version } : {}, agree: true })
    // 지금 로그인이 없어진 쪽(버린 게임 ID)이면 상대 로그인을 이어받음
    let next: GameSession | null = null
    try {
      next = await openSession()
    } catch (e) {
      if (!(e instanceof ServerError) || e.code !== 'LOGIN') throw e
    }
    if (!next) {
      const s = (await linkAuth().getSession()).data.session
      if (s) await auth().setSession(s)
      next = await openSession()
    }
    forgetLink()
    if (!next) throw new Error('연동은 됐어요. 다시 로그인해 주세요.')
    finish(next)
    void showAlert('연동했어요.\n이제 어느 방법으로 로그인해도 같은 기록이에요.')
  }

  // 구글 · 카카오 화면에서 뒤로 가기로 돌아오면(페이지가 그대로 되살아남) 처음으로
  useEffect(() => {
    const on = (e: PageTransitionEvent) => {
      if (!e.persisted) return
      forgetLink()
      setView(home())
    }
    window.addEventListener('pageshow', on)
    return () => window.removeEventListener('pageshow', on)
  }, [])
  // 구글 · 카카오에 다녀온 다음
  const started = useRef(false)
  useEffect(() => {
    if (!flow || started.current) return
    started.current = true
    void run(async () => {
      if (flow.kind === 'link') {
        try {
          await inspect(flow.code)
        } catch (e) {
          forgetLink()
          throw e
        }
        return
      }
      if (!(await tokenOf(auth()))) throw new Error('로그인하지 못했어요. 다시 해 주세요.')
      await enter()
    })
  }, [])

  const body = (): { title: string; el: ReactNode; noClose?: boolean } => {
    switch (view.v) {
      case 'busy':
        return { title: '계정', el: <p>{view.text}</p>, noClose: true }
      case 'login':
        return {
          title: '로그인',
          el: (
            <>
              <p>로그인하면 기록이 서버에 저장돼서 다른 기기에서도 이어서 할 수 있어요.</p>
              <SocialButtons busy={busy} onPick={(p) => void social(p)} />
              {/* 입력칸은 눌러야 나옴 (2026-12-25 사용자) */}
              <button className="ac-wide" disabled={busy} onClick={() => setView({ v: 'idLogin' })}>
                게임 ID로 로그인
              </button>
            </>
          ),
        }
      case 'idLogin':
        return {
          title: '게임 ID로 로그인',
          el: (
            <>
              <IdForm busy={busy} onSubmit={(id, pw) => void run(async () => { await signInId(auth(), id, pw); await enter() })} />
              {TURNSTILE_KEY && (
                <button className="link" disabled={busy} onClick={() => setView({ v: 'signup' })}>
                  게임 ID 새로 만들기
                </button>
              )}
            </>
          ),
        }
      case 'signup':
        return {
          title: '게임 ID 만들기',
          el: (
            <>
              <p>이메일 없이 비밀번호만 정하면 게임 ID를 만들어 드려요.</p>
              <p className="ac-warn">게임 ID나 비밀번호를 잊으면 찾기 어려워요. 나중에 카카오나 구글을 연동해 두세요.</p>
              <PasswordForm
                busy={busy}
                captcha
                ok="만들기"
                onSubmit={(pw, captcha) =>
                  void run(async () => {
                    // 답을 못 받아 다시 눌러도 하나만 만들어지게 번호를 남겨 둠
                    const KEY = 'defense.signup.v1'
                    const requestId = sessionStorage.getItem(KEY) ?? crypto.randomUUID()
                    sessionStorage.setItem(KEY, requestId)
                    let gameId = ''
                    try {
                      gameId = (await newServer(async () => null).call<{ gameId: string }>('signup', { password: pw, requestId, browserId: browserId(), captcha })).gameId
                    } catch (e) {
                      if (e instanceof ServerError && e.code !== 'OFFLINE' && e.code !== 'SIGNUP_BUSY') sessionStorage.removeItem(KEY)
                      throw e
                    }
                    sessionStorage.removeItem(KEY)
                    await signInId(auth(), gameId, pw)
                    setView({ v: 'signed', gameId, next: () => void run(enter) })
                  })
                }
              />
            </>
          ),
        }
      case 'signed':
        return {
          title: '게임 ID가 나왔어요',
          noClose: true,
          el: (
            <>
              <code className="ac-id">{view.gameId}</code>
              <p className="ac-warn">다른 기기에서 로그인할 때 꼭 필요해요. 지금 복사하거나 적어 두세요.</p>
              <div className="row pause-row">
                <button onClick={() => void copy(view.gameId)}>복사</button>
                <button className="primary inline" disabled={busy} onClick={view.next}>
                  게임 시작
                </button>
              </div>
            </>
          ),
        }
      case 'fresh': {
        const here = hereSummary()
        return {
          title: here ? '이 기록으로 시작할까요?' : '처음 오셨네요',
          el: (
            <>
              {here ? (
                <>
                  <p>이 기기의 기록을 {NAME[view.provider]} 계정으로 옮겨요.</p>
                  <p className="ac-have">
                    {recordLine(here)}
                  </p>
                </>
              ) : (
                <p>이 {NAME[view.provider]} 로그인에는 아직 게임 기록이 없어요.</p>
              )}
              {invitedBy() && <p className="ac-have">친구 초대 선물 · 무지개 티켓 1장</p>}
              <p>다른 방법으로 만든 계정이 있으면, 그 방법으로 로그인한 다음 [내 계정]에서 {NAME[view.provider]} 연동을 해 주세요.</p>
              <div className="row pause-row">
                <button disabled={busy} onClick={() => void run(async () => { await auth().signOut({ scope: 'local' }); setView({ v: 'login' }) })}>
                  다른 방법
                </button>
                <button className="primary inline" disabled={busy} onClick={() => void run(async () => { await create(); await enter() })}>
                  {here ? '이 기록으로 시작' : '새로 시작'}
                </button>
              </div>
            </>
          ),
        }
      }
      case 'local':
        return {
          title: '어느 기록으로 할까요?',
          el: (
            <>
              <p>이 기기와 계정에 모두 기록이 있어요. 하나만 고를 수 있고 합쳐지지 않아요.</p>
              <Compare a={['이 기기', view.local]} b={['계정', view.server]} />
              <div className="row pause-row">
                <button
                  disabled={busy}
                  onClick={() =>
                    void showConfirm({ title: '이 기기 기록으로 바꾸기', message: `계정에 있던 기록(${recordLine(view.server)})이 사라져요. 되돌릴 수 없고, 이 계정에서는 한 번만 할 수 있어요.`, ok: '바꾸기', danger: true }).then((y) => {
                      if (y) void run(() => importLocal(view.session))
                    })
                  }
                >
                  이 기기 기록
                </button>
                <button
                  className="primary inline"
                  disabled={busy}
                  onClick={() => {
                    localStorage.setItem(asked(view.session.account.id), localPrint())
                    finish(view.session)
                  }}
                >
                  계정 기록
                </button>
              </div>
              <p className="ac-note">계정 기록을 골라도 이 기기 기록은 지워지지 않아요. 나중에 [내 계정]에서 옮길 수 있어요.</p>
            </>
          ),
        }
      case 'me':
        return { title: '내 계정', el: me && mePage() }
      case 'password':
        return {
          title: view.add ? '게임 ID 만들기' : '비밀번호 바꾸기',
          el: (
            <>
              <p>{view.add ? '이 계정에 게임 ID를 하나 더해요. 기록은 그대로예요.' : '바꾸면 다른 기기의 게임 ID 로그인은 풀려요.'}</p>
              <PasswordForm
                busy={busy}
                ok={view.add ? '만들기' : '바꾸기'}
                onSubmit={(pw) =>
                  void run(async () => {
                    const r = await session!.server.call<{ gameId?: string }>(view.add ? 'addGameId' : 'setPassword', { accountId: me!.id, password: pw })
                    if (view.add) return setView({ v: 'signed', gameId: r.gameId!, next: () => void run(enter) })
                    // 게임 ID 로 들어와 있었으면 내 로그인도 풀리므로 새 비밀번호로 다시
                    const id = gameIdOf(me!)
                    if (id && (await auth().getUser()).error) await signInId(auth(), id, pw)
                    setView({ v: 'me' })
                    void showAlert('비밀번호를 바꿨어요.')
                  })
                }
              />
            </>
          ),
        }
      case 'link': {
        const has = new Set(me!.methods.map((m) => m.provider))
        return {
          title: '계정 연동',
          el: (
            <>
              <p>연동할 계정으로 한 번 로그인해 주세요. 그 계정에 다른 기록이 있으면 둘 중 하나를 고를 수 있어요.</p>
              <p className="ac-warn">한 번 연동한 카카오 · 구글은 다른 계정으로 바꿀 수 없어요.</p>
              <SocialButtons busy={busy} skip={has} verb="연동" onPick={(p) => void run(async () => { const code = await startLink(); await social(p, { kind: 'link', code }) })} />
              <button disabled={busy} className="ac-wide" onClick={() => void run(async () => setView({ v: 'linkId', code: await startLink() }))}>
                다른 게임 ID 계정과 통합
              </button>
            </>
          ),
        }
      }
      case 'linkId':
        return {
          title: '게임 ID로 확인',
          el: (
            <>
              <p>합칠 계정의 게임 ID와 비밀번호를 넣어 주세요.</p>
              <IdForm busy={busy} ok="확인" onSubmit={(id, pw) => void run(async () => { await signInId(linkAuth(), id, pw); await inspect(view.code) })} />
            </>
          ),
        }
      case 'free':
        return {
          title: `${NAME[view.provider]} 연동`,
          el: (
            <>
              <p>지금 기록은 그대로 두고 {NAME[view.provider]} 로그인을 더해요.</p>
              <p className="ac-warn">연동한 {NAME[view.provider]} 계정은 나중에 다른 계정으로 바꿀 수 없어요.</p>
              <div className="row pause-row">
                <button disabled={busy} onClick={close}>
                  취소
                </button>
                <button className="primary inline" disabled={busy} onClick={() => void run(() => confirmLink(view.code, view.mine))}>
                  연동하기
                </button>
              </div>
            </>
          ),
        }
      case 'compare': {
        const pick = (keep: Side, drop: Side) =>
          void showConfirm({
            title: '이 기록만 남길까요?',
            message: `남는 기록: ${keep.uid} · ${recordLine(keep)}\n\n사라지는 기록: ${drop.uid} · ${recordLine(drop)} · 티켓 ${drop.tickets}장${drop.methods.includes('id') && keep.methods.includes('id') ? '\n사라지는 쪽의 게임 ID로는 더 로그인할 수 없어요.' : ''}\n\n합쳐지지 않고, 되돌릴 수 없어요.`,
            ok: '동의하고 통합',
            danger: true,
          }).then((y) => {
            if (y) void run(() => confirmLink(view.code, keep, drop))
          })
        return {
          title: '남길 기록 고르기',
          el: (
            <>
              <p>두 계정에 모두 기록이 있어요. 하나만 남고 다른 하나는 사라져요.</p>
              <Compare a={['지금 계정', view.mine]} b={['연동할 계정', view.other]} />
              {view.recommend && <p>{view.recommend === view.mine.id ? '지금 계정' : '연동할 계정'}에만 논 기록이 있어서 그쪽을 추천해요.</p>}
              <div className="row pause-row">
                <button className={view.recommend === view.mine.id ? 'primary inline' : ''} disabled={busy} onClick={() => pick(view.mine, view.other)}>
                  지금 계정
                </button>
                <button className={view.recommend === view.other.id ? 'primary inline' : ''} disabled={busy} onClick={() => pick(view.other, view.mine)}>
                  연동할 계정
                </button>
              </div>
            </>
          ),
        }
      }
      case 'reauth': {
        const id = me && gameIdOf(me)
        const has = new Set(me?.methods.map((m) => m.provider))
        return {
          title: '한 번 더 로그인',
          el: (
            <>
              <p>계정을 바꾸는 일이라 본인인지 확인할게요. 로그인한 뒤 10분 안에 다시 해 주세요.</p>
              <SocialButtons busy={busy} skip={new Set((['google', 'kakao'] as const).filter((p) => !has.has(p)))} onPick={(p) => void social(p)} />
              {id && <IdForm busy={busy} fixedId={id} ok="확인" onSubmit={(x, pw) => void run(async () => { await signInId(auth(), x, pw); setView({ v: 'me' }); void showAlert('확인했어요. 다시 눌러 주세요.') })} />}
            </>
          ),
        }
      }
    }
  }

  const mePage = () => {
    const a = me!
    const has = (p: Provider) => a.methods.some((m) => m.provider === p)
    const id = gameIdOf(a)
    return (
      <div className="ac-me">
        <dl>
          <dt>닉네임</dt>
          <dd>{a.nickname ?? '-'}</dd>
          <dt>고유번호</dt>
          <dd>
            {a.uid} <button className="link" onClick={() => void copy(String(a.uid))}>복사</button>
          </dd>
          {id && (
            <>
              <dt>게임 ID</dt>
              <dd>
                {id} <button className="link" onClick={() => void copy(id)}>복사</button>
              </dd>
            </>
          )}
          <dt>로그인</dt>
          <dd>{a.methods.map((m) => NAME[m.provider]).join(' · ')}</dd>
        </dl>
        {!a.full && <p className="ac-warn">지금은 체험 계정이에요. 카카오나 구글을 연동하면 게임 ID를 잊어도 기록을 지킬 수 있어요.</p>}
        <NickPick
          now={a.nickname}
          busy={busy}
          onPick={(adjective, noun) =>
            void run(async () => {
              const r = await session!.server.call<{ nickname: string }>('setNickname', { accountId: a.id, adjective, noun })
              const next = { ...session!.server.current()!, nickname: r.nickname }
              session!.server.adopt(next)
              setMe(next)
              void showAlert(`닉네임을 정했어요.\n${r.nickname}`)
            })
          }
        />
        {(!has('google') || !has('kakao') || !id) && (
          <button className="ac-wide" disabled={busy} onClick={() => setView({ v: 'link' })}>
            계정 연동
          </button>
        )}
        <button className="ac-wide" disabled={busy} onClick={() => setView({ v: 'password', add: !id })}>
          {id ? '게임 ID 비밀번호 바꾸기' : '게임 ID 만들기'}
        </button>
        {!a.localImported && localRecord() && (
          <button
            className="ac-wide"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await session!.flush()
                localStorage.removeItem(asked(a.id))
                await enter()
              })
            }
          >
            이 기기 기록 가져오기
          </button>
        )}
        <button
          className="ac-wide"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              if (!a.full && !(await showConfirm({ title: '로그아웃', message: `다시 들어오려면 게임 ID와 비밀번호가 필요해요.\n${id}`, ok: '로그아웃' }))) return
              await session!.flush()
              await auth().signOut({ scope: 'local' })
              onLogout()
            })
          }
        >
          로그아웃
        </button>
        <button
          className="link ac-leave"
          disabled={busy}
          onClick={() =>
            void showConfirm({ title: '회원 탈퇴', message: '병사 · 티켓 · 골드 · 스테이지 기록과 로그인 정보가 바로 모두 사라져요. 되돌릴 수 없고, 7일 동안 이 기기에서 게임 ID를 새로 만들 수 없어요.', ok: '탈퇴하기', danger: true }).then((y) => {
              if (y)
                void run(async () => {
                  await session!.server.call('withdraw', { accountId: a.id, browserId: browserId(), agree: true })
                  await auth().signOut({ scope: 'local' })
                  onLogout()
                })
            })
          }
        >
          회원 탈퇴
        </button>
      </div>
    )
  }

  const { title, el, noClose } = body()
  return (
    <div className="modal-backdrop account-back" onClick={noClose ? undefined : close}>
      <div className="modal account-sheet" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="modal-title">{title}</div>
        {el}
        {!noClose && !['fresh', 'free', 'local', 'compare'].includes(view.v) && (
          <div className="row pause-row">
            <button disabled={busy} onClick={() => (view.v === 'login' || view.v === 'me' ? close() : (view.v === 'linkId' && forgetLink(), setView(view.v === 'signup' ? { v: 'idLogin' } : home())))}>
              {view.v === 'login' || view.v === 'me' ? '닫기' : '뒤로'}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

function SocialButtons({ busy, skip, verb = '로그인', onPick }: { busy: boolean; skip?: ReadonlySet<string>; verb?: string; onPick: (p: Social) => void }) {
  return (
    <div className="ac-social">
      {!skip?.has('kakao') && (
        <button className="ac-kakao" disabled={busy} onClick={() => onPick('kakao')}>
          카카오 {verb}
        </button>
      )}
      {!skip?.has('google') && (
        <button className="ac-google" disabled={busy} onClick={() => onPick('google')}>
          Google {verb}
        </button>
      )}
    </div>
  )
}

function IdForm({ busy, ok = '로그인', fixedId, onSubmit }: { busy: boolean; ok?: string; fixedId?: string; onSubmit: (id: string, pw: string) => void }) {
  return (
    <form
      className="ac-form"
      onSubmit={(e: FormEvent<HTMLFormElement>) => {
        e.preventDefault()
        const f = new FormData(e.currentTarget)
        onSubmit(String(f.get('id')), String(f.get('pw')))
      }}
    >
      <input name="id" defaultValue={fixedId} readOnly={!!fixedId} required autoComplete="username" autoCapitalize="characters" spellCheck={false} placeholder="게임 ID (DS-…)" aria-label="게임 ID" />
      <input name="pw" type="password" required autoComplete="current-password" placeholder="비밀번호" aria-label="비밀번호" />
      <button disabled={busy}>{ok}</button>
    </form>
  )
}

function PasswordForm({ busy, ok, captcha, onSubmit }: { busy: boolean; ok: string; captcha?: boolean; onSubmit: (pw: string, captcha: string | null) => void }) {
  const [bad, setBad] = useState('')
  const box = useRef<HTMLDivElement>(null)
  const token = useRef<string | null>(null)
  const reset = useRef<() => void>(() => {})
  useEffect(() => {
    if (!captcha || TURNSTILE_KEY === 'test') return
    let gone = false
    let id = ''
    void loadTurnstile().then(
      (t) => {
        if (gone || !box.current) return
        id = t.render(box.current, { sitekey: TURNSTILE_KEY, size: 'flexible', language: 'ko', callback: (x) => (token.current = x), 'expired-callback': () => (token.current = null) })
        reset.current = () => {
          token.current = null
          t.reset(id)
        }
      },
      () => setBad('사람 확인을 불러오지 못했어요. 인터넷을 확인해 주세요.'),
    )
    return () => {
      gone = true
      if (id) window.turnstile?.remove(id)
    }
  }, [captcha])
  // 한 번 보낸 확인은 다시 못 씀 → 실패하고 돌아오면 새로
  const was = useRef(busy)
  useEffect(() => {
    if (was.current && !busy) reset.current()
    was.current = busy
  }, [busy])
  return (
    <form
      className="ac-form"
      onSubmit={(e: FormEvent<HTMLFormElement>) => {
        e.preventDefault()
        const f = new FormData(e.currentTarget)
        const pw = String(f.get('pw'))
        if ([...pw].length < 10) return setBad('비밀번호는 10자 이상이어야 해요.')
        if (new TextEncoder().encode(pw).length > 72) return setBad('비밀번호가 너무 길어요.')
        if (pw !== f.get('pw2')) return setBad('비밀번호 두 개가 서로 달라요.')
        if (captcha && TURNSTILE_KEY !== 'test' && !token.current) return setBad('사람 확인이 끝날 때까지 기다려 주세요.')
        setBad('')
        onSubmit(pw, token.current)
      }}
    >
      <input name="pw" type="password" required autoComplete="new-password" placeholder="비밀번호 (10자 이상)" aria-label="비밀번호" />
      <input name="pw2" type="password" required autoComplete="new-password" placeholder="비밀번호 확인" aria-label="비밀번호 확인" />
      <div ref={box} />
      {bad && <p className="ac-bad">{bad}</p>}
      <button className="primary" disabled={busy}>
        {ok}
      </button>
    </form>
  )
}

interface Turnstile {
  render: (el: HTMLElement, o: { sitekey: string; size: string; language: string; callback: (t: string) => void; 'expired-callback': () => void }) => string
  reset: (id: string) => void
  remove: (id: string) => void
}
declare global {
  interface Window {
    turnstile?: Turnstile
  }
}
/** 사람 확인(Cloudflare Turnstile) — 가입 창을 열 때만 받음 */
function loadTurnstile(): Promise<Turnstile> {
  if (window.turnstile) return Promise.resolve(window.turnstile)
  return new Promise((ok, no) => {
    const s = document.createElement('script')
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
    s.onload = () => (window.turnstile ? ok(window.turnstile) : no(new Error('turnstile')))
    s.onerror = no
    document.head.append(s)
  })
}
