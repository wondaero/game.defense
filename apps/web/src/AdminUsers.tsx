import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { TICKET_NAMES, type TicketKind } from '@def/defense'
import { auth, authToken, SERVER_KEY, SERVER_URL } from './api/auth.ts'
import { createServerApi, ServerError, type ServerAccount } from './api/serverApi.ts'
import { isServerMode } from './api/mode.ts'
import { markAdminReturn } from './adminReturn.ts'
import { useBackClose } from './backClose.ts'
import { showAlert, showConfirm } from './dialog.tsx'
import './adminUsers.css'

/**
 * 유저 관리 (2026-12-25 사용자: 개발자 페이지에서 유저 제어). 서버 계정만 다룸 — 기기에만 있는 기록은 안 보임.
 * 화면을 숨기는 건 편의일 뿐이고, 진짜 확인(운영자 계정 + 비밀번호)은 서버가 요청마다 함
 */
interface Found {
  id: string
  uid: number
  nickname: string | null
  status: Status
  banned: boolean
  best: number | null
  lastPlayedAt: string | null
}
type Status = 'active' | 'merged' | 'deleted'
interface Log {
  op: 'grant' | 'ban' | 'unban' | 'nickname'
  detail: { gold?: number; tickets?: Record<string, number>; reason?: string; days?: number; from?: string | null; to?: string | null }
  at: string
}
interface User {
  id: string
  uid: number
  nickname: string | null
  status: Status
  mergedInto: number | null
  methods: ServerAccount['methods']
  admin: boolean
  ban: ServerAccount['ban']
  createdAt: string
  lastPlayedAt: string | null
  log: Log[]
  summary: { best: number; stars: number; gold: number; units: number; structures: number; topCommanderLevel: number } | null
  tickets: Record<string, number> | null
}

const PROVIDER = { id: '게임 ID', google: '구글', kakao: '카카오' }
const STATUS: Record<Status, string> = { active: '이용 중', merged: '통합됨', deleted: '탈퇴' }
const BAN_DAYS: [number, string][] = [
  [1, '1일'],
  [3, '3일'],
  [7, '7일'],
  [30, '30일'],
  [0, '기한 없음'],
]
const ticketName = (k: string) => (TICKET_NAMES[k as TicketKind] ?? k).replace(/\u00a0/g, ' ')
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'short' }) : '없음')
const plus = (n: number) => `${n > 0 ? '+' : ''}${n.toLocaleString()}`
const gifts = (gold = 0, tickets: Record<string, number> = {}) => [...(gold ? [`골드 ${plus(gold)}`] : []), ...Object.entries(tickets).map(([k, n]) => `${ticketName(k)} ${plus(n)}`)].join(' · ')
const say = (e: unknown) => void showAlert(e instanceof Error ? e.message : String(e))
function logText({ op, detail: d }: Log): string {
  const why = d.reason ? ` (${d.reason})` : ''
  if (op === 'grant') return gifts(d.gold, d.tickets) + why
  if (op === 'ban') return `정지 ${d.days ? `${d.days}일` : '기한 없음'}${why}`
  if (op === 'unban') return '정지 풀기'
  return `닉네임 ${d.from ?? '없음'} → ${d.to ?? '없음'}`
}

export function AdminUsers() {
  const server = useMemo(() => createServerApi({ url: SERVER_URL, publishableKey: SERVER_KEY, token: authToken }), [])
  const [state, setState] = useState<'loading' | 'out' | 'in' | 'offline'>('loading')
  const [me, setMe] = useState<ServerAccount | null>(null)
  /** 확인된 운영자 비밀번호 — 메모리에만 (새로 고치면 다시 입력) */
  const [password, setPassword] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const load = async () => {
    setState('loading')
    try {
      if (!(await authToken())) return setState('out')
      setMe((await server.call<{ account: ServerAccount | null }>('enter')).account)
      setState('in')
    } catch (e) {
      setState(e instanceof ServerError && e.code === 'LOGIN' ? 'out' : 'offline')
    }
  }
  useEffect(() => {
    void load()
  }, [])
  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    try {
      await fn()
    } catch (e) {
      say(e)
    } finally {
      setBusy(false)
    }
  }
  const login = (provider: 'google' | 'custom:kakao') =>
    run(async () => {
      markAdminReturn()
      const { error } = await auth().signInWithOAuth({ provider, options: { redirectTo: `${location.origin}/` } })
      if (error) throw new Error('로그인 화면을 열지 못했어요.')
    })
  const logout = () =>
    run(async () => {
      await auth().signOut({ scope: 'local' })
      setPassword(null)
      setMe(null)
      setState('out')
    })
  const ask = <T extends Record<string, unknown>>(body: Record<string, unknown>, pw = password) => server.call<T>('adminUsers', { accountId: me!.id, password: pw, ...body })

  return (
    <section className="admin-users">
      <h3>유저 관리</h3>
      {state === 'loading' && <p className="dim">불러오는 중…</p>}
      {state === 'offline' && (
        <>
          <p className="dim">서버에 연결하지 못했어요.</p>
          <button onClick={() => void load()}>다시 하기</button>
        </>
      )}
      {state === 'out' && (
        <>
          <p className="dim">운영자 계정으로 로그인해 주세요. 게임 기록은 바뀌지 않아요.</p>
          <div className="row">
            <button disabled={busy} onClick={() => void login('google')}>
              구글로 로그인
            </button>
            <button disabled={busy} onClick={() => void login('custom:kakao')}>
              카카오로 로그인
            </button>
          </div>
        </>
      )}
      {state === 'in' && (
        <p className="au-me dim">
          <span>{me ? `내 고유번호 ${me.uid}` : '게임 계정 없음'}</span>
          {/* 게임도 이 로그인을 쓰는 중이면 여기서 끊지 않음 (게임 설정의 내 계정에서) */}
          {!isServerMode() && (
            <button className="link" disabled={busy} onClick={() => void logout()}>
              로그아웃
            </button>
          )}
        </p>
      )}
      {state === 'in' && !me && (
        <>
          <p className="dim">이 로그인에는 서버 게임 계정이 없어요. 하나 만들어야 운영자로 등록할 수 있어요.</p>
          <button disabled={busy} onClick={() => void run(async () => setMe((await server.call<{ account: ServerAccount }>('create')).account))}>
            서버 게임 계정 만들기
          </button>
        </>
      )}
      {state === 'in' && me && !me.admin && <NotAdmin uid={me.uid} onCheck={() => void load()} />}
      {state === 'in' && me?.admin && password === null && (
        <form
          className="row"
          onSubmit={(e: FormEvent<HTMLFormElement>) => {
            e.preventDefault()
            const pw = String(new FormData(e.currentTarget).get('pw') ?? '')
            void run(async () => {
              await ask({ op: 'find', query: '' }, pw)
              setPassword(pw)
            })
          }}
        >
          <input name="pw" type="password" autoComplete="off" placeholder="운영자 비밀번호" aria-label="운영자 비밀번호" />
          <button disabled={busy}>열기</button>
        </form>
      )}
      {state === 'in' && me?.admin && password !== null && <Users ask={ask} />}
    </section>
  )
}

/** 운영자 등록은 데이터베이스 주인만 할 수 있게 Supabase 화면에서 직접 */
function NotAdmin({ uid, onCheck }: { uid: number; onCheck: () => void }) {
  const text = `insert into app.admins (account_id) select id from app.game_accounts where uid = ${uid};`
  return (
    <>
      <p className="dim">아직 운영자가 아니에요. Supabase → SQL Editor 에 아래 한 줄을 붙여 넣고 Run 을 눌러 주세요.</p>
      <code className="au-sql">{text}</code>
      <div className="row">
        <button onClick={() => void navigator.clipboard.writeText(text).then(() => showAlert('복사했어요.'), () => showAlert('복사하지 못했어요. 길게 눌러 복사해 주세요.'))}>복사</button>
        <button onClick={onCheck}>등록했어요</button>
      </div>
    </>
  )
}

type Ask = <T extends Record<string, unknown>>(body: Record<string, unknown>) => Promise<T>

function Users({ ask }: { ask: Ask }) {
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<{ total: number; list: Found[]; query: string } | null>(null)
  const [user, setUser] = useState<User | null>(null)
  const [busy, setBusy] = useState(false)
  useBackClose(!!user, () => setUser(null))
  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    try {
      await fn()
    } catch (e) {
      say(e)
    } finally {
      setBusy(false)
    }
  }
  const find = (q: string) => run(async () => setFound({ ...(await ask<{ total: number; list: Found[] }>({ op: 'find', query: q })), query: q.trim() }))
  useEffect(() => {
    void find('')
  }, [])

  if (user) return <UserDetail key={user.id} user={user} onChange={setUser} onBack={() => { setUser(null); void find(query) }} ask={ask} />
  return (
    <>
      <form
        className="row au-find"
        onSubmit={(e) => {
          e.preventDefault()
          void find(query)
        }}
      >
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="고유번호 · 닉네임 · 게임 ID" aria-label="유저 찾기" maxLength={40} />
        <button disabled={busy}>찾기</button>
      </form>
      {found && (
        <p className="dim">
          {found.query ? `찾은 유저 ${found.list.length}명` : `최근에 논 유저 ${found.list.length}명`} · 전체 {found.total.toLocaleString()}명{found.list.length === 30 && ' · 30명까지만 보여요'}
        </p>
      )}
      <ul className="snap-list">
        {found?.list.map((u) => (
          <li key={u.id}>
            <div className="snap-info">
              <b>
                {u.nickname ?? '닉네임 없음'} {u.banned && <i className="au-tag bad">정지</i>}
                {u.status !== 'active' && <i className="au-tag">{STATUS[u.status]}</i>}
              </b>
              <small className="dim">
                {u.uid} · {u.best ?? 0}탄 · {when(u.lastPlayedAt)}
              </small>
            </div>
            <button disabled={busy} onClick={() => void run(async () => setUser((await ask<{ user: User }>({ op: 'get', target: u.id })).user))}>
              보기
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}

function UserDetail({ user: u, onChange, onBack, ask }: { user: User; onChange: (u: User) => void; onBack: () => void; ask: Ask }) {
  const [busy, setBusy] = useState(false)
  const [gold, setGold] = useState('')
  const [kind, setKind] = useState<string>('draw')
  const [count, setCount] = useState('')
  const [reason, setReason] = useState('')
  const [days, setDays] = useState(7)
  const [nickname, setNickname] = useState('')
  const name = u.nickname ? `${u.nickname} (${u.uid})` : `${u.uid}`
  /** 답을 못 받은 요청을 똑같이 다시 누르면 같은 번호로 → 두 번 지급되지 않음 */
  const lost = useRef<{ key: string; id: string } | null>(null)
  const send = async (body: Record<string, unknown>, done: () => void) => {
    const key = JSON.stringify(body)
    const id = lost.current?.key === key ? lost.current.id : crypto.randomUUID()
    setBusy(true)
    try {
      onChange((await ask<{ user: User }>({ ...body, target: u.id, requestId: id })).user)
      lost.current = null
      // 까닭은 한 번만 씀 (지급 까닭이 정지 까닭으로 이어지지 않게 — 정지 까닭은 유저에게 보임)
      setReason('')
      done()
    } catch (e) {
      lost.current = e instanceof ServerError && e.code === 'OFFLINE' ? { key, id } : null
      say(e)
    } finally {
      setBusy(false)
    }
  }
  const grant = async (sign: 1 | -1) => {
    const g = Number(gold || 0) * sign
    const n = Number(count || 0) * sign
    if (!Number.isInteger(g) || !Number.isInteger(n) || g * sign < 0 || n * sign < 0 || (!g && !n)) return void showAlert('골드나 티켓 장수를 숫자로 적어 주세요.')
    const tickets = n ? { [kind]: n } : {}
    const verb = sign > 0 ? '주기' : '회수하기'
    if (await showConfirm({ title: verb, message: `${name}\n${gifts(g, tickets)}`, ok: verb, danger: sign < 0 }))
      await send({ op: 'grant', gold: g, tickets, reason }, () => {
        setGold('')
        setCount('')
      })
  }
  return (
    <div className="au-detail">
      <button className="link" onClick={onBack}>
        ‹ 목록
      </button>
      <p className="au-name">
        <b>{u.nickname ?? '닉네임 없음'}</b> <i className="au-tag">{STATUS[u.status]}</i> {u.admin && <i className="au-tag">운영자</i>} {u.ban && <i className="au-tag bad">정지</i>}
      </p>
      <dl>
        <dt>고유번호</dt>
        <dd>{u.uid}</dd>
        <dt>로그인</dt>
        <dd>{u.methods.map((m) => (m.gameId ? `${PROVIDER.id} ${m.gameId}` : PROVIDER[m.provider])).join(' · ') || '없음'}</dd>
        <dt>가입</dt>
        <dd>{when(u.createdAt)}</dd>
        <dt>마지막 플레이</dt>
        <dd>{when(u.lastPlayedAt)}</dd>
        {u.summary && (
          <>
            <dt>기록</dt>
            <dd>
              {u.summary.best}탄 · 별 {u.summary.stars}
            </dd>
            <dt>병사</dt>
            <dd>
              {u.summary.units}명 · 알파벳 병사 {u.summary.structures}명{u.summary.topCommanderLevel > 0 && ` · 총사령관 Lv.${u.summary.topCommanderLevel}`}
            </dd>
            <dt>골드</dt>
            <dd>{u.summary.gold.toLocaleString()}</dd>
          </>
        )}
        {u.tickets && (
          <>
            <dt>티켓</dt>
            <dd>
              {Object.entries(u.tickets)
                .filter(([, n]) => n > 0)
                .map(([k, n]) => `${ticketName(k)} ${n}`)
                .join(' · ') || '없음'}
            </dd>
          </>
        )}
        {u.ban && (
          <>
            <dt>정지</dt>
            <dd>
              {u.ban.until ? `${when(u.ban.until)} 까지` : '기한 없음'}
              {u.ban.reason && ` · ${u.ban.reason}`}
            </dd>
          </>
        )}
        {u.mergedInto && (
          <>
            <dt>통합된 곳</dt>
            <dd>{u.mergedInto}</dd>
          </>
        )}
      </dl>
      {u.status === 'active' && (
        <>
          <h4>까닭 (기록에 남음)</h4>
          <input className="au-wide" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={100} placeholder="예: 오류 보상" aria-label="까닭" />
          <h4>골드 · 티켓</h4>
          <div className="row">
            <input inputMode="numeric" value={gold} onChange={(e) => setGold(e.target.value)} placeholder="골드" aria-label="골드" />
          </div>
          <div className="row">
            <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="티켓 종류">
              {Object.keys(TICKET_NAMES).map((k) => (
                <option key={k} value={k}>
                  {ticketName(k)}
                </option>
              ))}
            </select>
            <input className="au-count" inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value)} placeholder="장수" aria-label="티켓 장수" />
          </div>
          <div className="row">
            <button disabled={busy} onClick={() => void grant(-1)}>
              회수하기
            </button>
            <button disabled={busy} onClick={() => void grant(1)}>
              주기
            </button>
          </div>
          <h4>닉네임</h4>
          <div className="row">
            <input value={nickname} onChange={(e) => setNickname(e.target.value)} placeholder="새 닉네임" aria-label="새 닉네임" maxLength={10} />
            <button disabled={busy || !nickname.trim()} onClick={() => void send({ op: 'nickname', nickname: nickname.trim() }, () => setNickname(''))}>
              바꾸기
            </button>
            {u.nickname && (
              <button disabled={busy} onClick={() => void showConfirm({ title: '닉네임 지우기', message: `${name} 닉네임을 지울까요?\n다음 접속 때 무작위로 새로 정해져요.`, ok: '지우기', danger: true }).then((y) => (y ? send({ op: 'nickname', nickname: null }, () => {}) : undefined))}>
                지우기
              </button>
            )}
          </div>
          {!u.admin && (
            <>
              <h4>이용 정지</h4>
              <div className="row">
                {u.ban ? (
                  <button disabled={busy} onClick={() => void send({ op: 'unban' }, () => {})}>
                    정지 풀기
                  </button>
                ) : (
                  <>
                    <select value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="정지 기간">
                      {BAN_DAYS.map(([d, label]) => (
                        <option key={d} value={d}>
                          {label}
                        </option>
                      ))}
                    </select>
                    <button
                      className="danger"
                      disabled={busy}
                      onClick={() =>
                        void showConfirm({ title: '이용 정지', message: `${name}\n${days ? `${days}일` : '기한 없이'} 정지할까요? 까닭은 유저에게도 보여요.\n까닭: ${reason || '없음'}`, ok: '정지하기', danger: true }).then((y) => (y ? send({ op: 'ban', days, reason }, () => {}) : undefined))
                      }
                    >
                      정지하기
                    </button>
                  </>
                )}
              </div>
            </>
          )}
        </>
      )}
      <h4>운영 기록</h4>
      {u.log.length === 0 ? (
        <p className="dim">없음</p>
      ) : (
        <ul className="au-log">
          {u.log.map((l, i) => (
            <li key={i}>
              <small className="dim">{when(l.at)}</small> {logText(l)}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
