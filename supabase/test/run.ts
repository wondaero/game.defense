// 서버 통째 시험: 내 컴퓨터에 띄운 진짜 Supabase(로그인 · DB · 함수)에 요청을 보냄. 실제 서버는 건드리지 않음
//   npx supabase start → supabase/functions/.env 에 ALLOW_NO_CAPTCHA=local-test-only, DEV_PASSWORD=local-dev-password → npm run server:test
// 구글 · 카카오는 진짜 로그인 대신, 로그인한 사용자의 "방법" 칸만 DB 에서 바꿔 흉내 냄
import { execFileSync } from 'node:child_process'
import { createHmac, randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { autoPlace, createRngState, DEFAULT_CONFIG, drawUnit, MAP_DEFS, newAccount, parseMap, Rng, stageDef, type Account } from '../../packages/defense/src/index.ts'
import { ENGINE_ID } from '../functions/_shared/engine.js'
import { createServerApi, type ServerAccount } from '../../apps/web/src/api/serverApi.ts'
import { ACTION_TYPES, cleanLocalAccount } from '../functions/_shared/clean.ts'

const st = JSON.parse(execFileSync('npx', ['-y', 'supabase', 'status', '-o', 'json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })) as Record<string, string>
const URL_ = st.API_URL!
const ANON = st.PUBLISHABLE_KEY ?? st.ANON_KEY!
const SERVICE = st.SERVICE_ROLE_KEY!
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(URL_)) throw new Error('내 컴퓨터의 Supabase 에서만 시험')
const sql = (q: string) => execFileSync('psql', [st.DB_URL!, '-At', '-v', 'ON_ERROR_STOP=1', '-c', q], { encoding: 'utf8' }).trim()

type Res = Record<string, any>
let pass = 0
const fails: string[] = []
const check = (name: string, ok: unknown, info?: unknown) => {
  if (ok) pass++
  else fails.push(`${name}${info === undefined ? '' : ` → ${JSON.stringify(info).slice(0, 300)}`}`)
}
const call = async (token: string | null, body: Res, headers: Res = {}): Promise<Res> => {
  const r = await fetch(`${URL_}/functions/v1/game`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers }, body: JSON.stringify(body) })
  const text = await r.text()
  try {
    return JSON.parse(text) as Res
  } catch {
    return { ok: false, code: `HTTP ${r.status}`, error: text.slice(0, 200) }
  }
}
const signIn = async (email: string, password: string): Promise<string | null> => {
  const r = await fetch(`${URL_}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })
  return ((await r.json()) as Res).access_token ?? null
}
const idLogin = (gameId: string, pw: string) => signIn(`${gameId.toLowerCase()}@id.wondaero.app`, pw)
/** 로그인만 한 소셜 사용자 (게임 계정은 아직 없음) */
const social = async (provider: 'google' | 'custom:kakao') => {
  const email = `t-${randomUUID()}@example.com`
  const r = await fetch(`${URL_}/auth/v1/admin/users`, { method: 'POST', headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'social-test-pw', email_confirm: true }) })
  const id = ((await r.json()) as Res).id as string
  sql(`update auth.users set raw_app_meta_data = raw_app_meta_data || '{"provider":"${provider}"}' where id = '${id}'`)
  return { id, token: (await signIn(email, 'social-test-pw'))!, login: () => signIn(email, 'social-test-pw') }
}
const PW = '열글자넘는비밀번호입니다'
const newBrowser = () => randomUUID()
let ipN = 0
const newIp = () => ({ 'cf-connecting-ip': `test-${process.pid}-${++ipN}-${Date.now()}` })
const signup = (over: Res = {}, ip: Res = newIp()) => call(null, { action: 'signup', password: PW, requestId: randomUUID(), browserId: newBrowser(), ...over }, ip)
/** 가입 + 로그인 + 불러오기 */
const idUser = async () => {
  const browserId = newBrowser()
  const s = await signup({ browserId })
  const token = (await idLogin(s.gameId, PW))!
  const acc = (await call(token, { action: 'enter' })).account as Res
  return { gameId: s.gameId as string, token, acc, browserId }
}
const socialUser = async (p: 'google' | 'custom:kakao') => {
  const u = await social(p)
  return { ...u, acc: (await call(u.token, { action: 'create' })).account as Res, browserId: newBrowser() }
}
const setData = (id: string, patch: Partial<Account>) => sql(`update app.game_accounts set data = data || '${JSON.stringify(patch)}' where id = '${id}'`)
const strong = () => {
  const rng = new Rng(createRngState(7))
  return Array.from({ length: 10 }, (_, i) => ({ ...drawUnit(DEFAULT_CONFIG, rng, `u${i + 1}`), atk: 30, attackSpeed: 5, agility: 10 }))
}

const tests: Record<string, () => Promise<void>> = {
  async '일반 가입 · 재로그인 · 제한'() {
    const browserId = newBrowser()
    const requestId = randomUUID()
    const ip = newIp()
    const s = await signup({ browserId, requestId }, ip)
    check('가입', s.ok && /^DS-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/.test(s.gameId), s)
    const again = await signup({ browserId, requestId }, ip)
    check('답을 못 받아 다시 불러도 같은 ID', again.ok && again.gameId === s.gameId, again)
    check('다시 부를 때 비밀번호가 다르면 ID 를 안 알려 줌', !(await signup({ browserId, requestId, password: '전혀다른비밀번호열글자' }, ip)).gameId)
    check('같은 브라우저 하루 1개', (await signup({ browserId }, ip)).code === 'SIGNUP_BROWSER')
    check('비밀번호 10자', (await signup({ password: '123456789' })).code === 'PASSWORD_SHORT')
    const token = await idLogin(s.gameId, PW)
    const e = await call(token, { action: 'enter' })
    check('재로그인해서 불러오기', e.ok && e.account.data.tickets.draw === 5 && e.account.full === false, e)
    check('고유번호 9자리', e.account.uid >= 1e8 && e.account.uid < 1e9)
    check('틀린 비밀번호', (await idLogin(s.gameId, '틀린비밀번호열글자이상')) === null)
    const many = newIp()
    const codes = await Promise.all(Array.from({ length: 22 }, () => signup({}, many)))
    check('같은 IP 20개까지', codes.filter((r) => r.ok).length === 20 && codes.filter((r) => r.code === 'SIGNUP_IP').length === 2, codes.map((c) => c.code))
    const b2 = newBrowser()
    const race = await Promise.all(Array.from({ length: 5 }, () => signup({ browserId: b2 })))
    check('같은 브라우저 동시에 5번 → 1개', race.filter((r) => r.ok).length === 1, race.map((c) => c.code))
    check('원본 IP · 브라우저 값은 저장 안 함', sql(`select count(*) from app.signups where browser_hash = '${browserId}' or ip_hash like 'test-%'`) === '0')
    // 로그인 서버에 직접 가입해도 게임 계정은 못 만듦
    const email = `x-${randomUUID()}@example.com`
    await fetch(`${URL_}/auth/v1/signup`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'direct-signup-pw' }) })
    const direct = await signIn(email, 'direct-signup-pw')
    check('직접 가입으로 제한 우회 불가', direct && (await call(direct, { action: 'create' })).code === 'PROVIDER')
  },

  async '소셜 가입 · 이어하기'() {
    for (const p of ['google', 'custom:kakao'] as const) {
      const u = await social(p)
      check(`${p} 처음엔 계정 없음`, (await call(u.token, { action: 'enter' })).account === null)
      const both = await Promise.all([1, 2, 3].map(() => call(u.token, { action: 'create' })))
      check(`${p} 동시에 만들어도 하나`, both.every((r) => r.ok) && new Set(both.map((r) => r.account.uid)).size === 1, both)
      check(`${p} 정식 계정`, both[0]!.account.full === true)
      const a = both[0]!.account
      const d = await call(u.token, { action: 'barracks', accountId: a.id, version: a.version, request: { type: 'drawAll' } })
      check(`${p} 뽑기`, d.ok && d.data.units.length === 5 && d.version === a.version + 1, d)
      const other = await call(await u.login(), { action: 'enter' })
      check(`${p} 다른 기기에서 이어하기`, other.account.data.units.length === 5)
    }
  },

  async '남의 기록 · 표 직접 접근 차단'() {
    const a = await idUser()
    const b = await idUser()
    check('남의 계정 id 로 요청', (await call(b.token, { action: 'barracks', accountId: a.acc.id, version: 1, request: { type: 'draw' } })).code === 'ACCOUNT_CHANGED')
    check('로그인 없이', (await call(null, { action: 'enter' })).code === 'LOGIN')
    check('가짜 토큰', (await call('a.b.c', { action: 'enter' })).code === 'LOGIN')
    check('공개 키를 토큰으로', (await call(ANON, { action: 'enter' })).code === 'LOGIN')
    const hdr = { apikey: ANON, Authorization: `Bearer ${b.token}`, 'Content-Type': 'application/json' }
    const names = sql(`select string_agg(proname, ',') from pg_proc p join pg_namespace n on n.oid = pronamespace where nspname = 'public' and proname like 'srv\\_%'`).split(',')
    for (const n of names) {
      const args = sql(`select coalesce(proargnames::text, '{}') from pg_proc where proname = '${n}'`).replace(/[{}]/g, '').split(',').filter(Boolean)
      const r = await fetch(`${URL_}/rest/v1/rpc/${n}`, { method: 'POST', headers: hdr, body: JSON.stringify(Object.fromEntries(args.map((x) => [x, null]))) })
      const t = await r.text()
      check(`플레이어가 ${n} 직접 호출 불가`, !r.ok && /permission denied|42501/.test(t), t)
    }
    for (const t of ['game_accounts', 'login_methods', 'runs', 'admins']) {
      const r = await fetch(`${URL_}/rest/v1/${t}?select=*`, { headers: { ...hdr, 'Accept-Profile': 'app' } })
      check(`표 ${t} 안 보임`, !r.ok, await r.text())
    }
    check('app 스키마 권한 없음', sql(`select has_schema_privilege('authenticated', 'app', 'usage') or has_schema_privilege('anon', 'app', 'usage') or has_schema_privilege('service_role', 'app', 'usage')`) === 'f')
  },

  async '조작 요청'() {
    const u = await idUser()
    setData(u.acc.id, { gold: 1000 })
    const bad: Res[] = [{ type: 'buy', kind: 'draw', count: -5 }, { type: 'buy', kind: 'constructor' }, { type: 'sell', kind: 'toString', count: 1 }, { type: 'goldBox', box: 'constructor' }, { type: 'buy', kind: 'draw', count: 1.5 }, { type: '__proto__' }, { type: 'constructor' }, { type: 'merge', unitIds: 'u1', target: 'draw' }, { type: 'rerollStats', unitId: 'u1', grade: 'statTop', keep: ['atk', 'hack'] }, { type: 'rerollAbility', unitId: 'u1', slot: 3 }]
    for (const request of bad) {
      const r = await call(u.token, { action: 'barracks', accountId: u.acc.id, version: u.acc.version, request })
      check(`막음 ${JSON.stringify(request)}`, r.code === 'BAD_REQUEST', r)
    }
    check('골드 그대로', sql(`select data->>'gold' from app.game_accounts where id = '${u.acc.id}'`) === '1000')
    check('없는 요청', (await call(u.token, { action: 'constructor' })).code === 'BAD_REQUEST')
    for (const type of ACTION_TYPES) {
      const r = await call(u.token, { action: 'barracks', accountId: u.acc.id, version: 1, request: { type, kind: 'draw', unitId: 'u99', unitIds: ['u98'], materialIds: [], ids: [], structureId: 'st1', to: 'supreme', target: 'draw', grade: 'statHigh', keep: [], block: 0, count: 9999 } })
      check(`요청 ${type} 서버 오류 없음`, r.ok || ['GAME', 'STALE'].includes(r.code), r)
    }
  },

  async '동시 접속 · 중복 획득'() {
    const u = await idUser()
    const req = { action: 'barracks', accountId: u.acc.id, version: u.acc.version, request: { type: 'draw' } }
    const rs = await Promise.all([1, 2, 3, 4, 5, 6].map(() => call(u.token, req)))
    check('같은 화면에서 동시에 6번 → 1번만', rs.filter((r) => r.ok).length === 1 && rs.filter((r) => r.code === 'STALE').length === 5, rs.map((r) => r.code))
    check('늦은 쪽은 최신 기록을 받음', rs.find((r) => r.code === 'STALE')!.account.data.units.length === 1)
    check('티켓도 1장만 씀', sql(`select data->'tickets'->>'draw' from app.game_accounts where id = '${u.acc.id}'`) === '4')
    const s1 = await call(u.token, { action: 'saveSettings', accountId: u.acc.id, settingsVersion: 1, settings: { placementsByMap: { m1: { u1: { x: 1, y: 2 } } }, placementGroups: [{ id: 'g', name: '그룹', members: ['u1'] }] } })
    check('배치 저장', s1.ok && s1.settingsVersion === 2, s1)
    check('옛 화면의 배치 저장은 거절', (await call(u.token, { action: 'saveSettings', accountId: u.acc.id, settingsVersion: 1, settings: {} })).code === 'STALE')
    check('다른 기기에 배치가 보임', (await call(await idLogin(u.gameId, PW), { action: 'enter' })).account.settings.placementsByMap.m1.u1.y === 2)
  },

  async '판 시작 · 판정 · 보상'() {
    const u = await idUser()
    const units = strong()
    setData(u.acc.id, { units, nextUnitId: 11 })
    const stage = stageDef(1)
    const map = parseMap(MAP_DEFS.find((m) => m.id === stage.mapId)!)
    const placements = autoPlace(DEFAULT_CONFIG, map, units)
    const base = { accountId: u.acc.id }
    check('옛 버전 화면', (await call(u.token, { action: 'startStage', ...base, stageNo: 1, engine: 'old' })).code === 'UPDATE')
    check('안 열린 탄', (await call(u.token, { action: 'startStage', ...base, stageNo: 5, engine: ENGINE_ID })).code === 'GAME')
    const run = await call(u.token, { action: 'startStage', ...base, stageNo: 1, mode: 'manual', engine: ENGINE_ID })
    check('시작', run.ok && run.seed > 0, run)
    const fin = { action: 'finishStage', ...base, runId: run.runId, placements }
    check('바로 끝났다고 하면 거절', (await call(u.token, fin)).code === 'TOO_FAST')
    sql(`update app.runs set started_at = now() - interval '5 minutes' where id = '${run.runId}'`)
    const other = await idUser()
    check('남의 판', (await call(other.token, { ...fin, accountId: other.acc.id })).code === 'GAME')
    const rs = await Promise.all([1, 2, 3, 4].map(() => call(u.token, fin)))
    check('동시에 4번 끝내도 답이 같음', rs.every((r) => r.ok) && rs.every((r) => isDeepStrictEqual(r.result, rs[0]!.result)), rs)
    const r = rs[0]!
    check('깸 · 기록', r.result.cleared && r.data.best === 1 && r.data.stars[1] === r.result.stars, r.result)
    check('보상 한 번만', Number(sql(`select data->>'gold' from app.game_accounts where id = '${u.acc.id}'`)) === r.result.reward.gold)
    check('시작 안 한 판', (await call(u.token, { ...fin, runId: randomUUID() })).code === 'GAME')
    // 화면과 서버 판정이 같은가: 같은 씨앗 · 배치
    const { judgeStage } = await import('../../packages/defense/src/index.ts')
    const mine = judgeStage(DEFAULT_CONFIG, { ...newAccount(), units }, { stageNo: 1, placements, seed: run.seed }, new Rng(createRngState(1)))
    check('화면과 같은 판정', mine.ok && mine.value.ticks === r.result.ticks && mine.value.killed === r.result.killed && mine.value.stars === r.result.stars)
    // 판이 도는 사이 다른 기기에서 뽑기를 해도 둘 다 남음
    const run2 = await call(u.token, { action: 'startStage', ...base, stageNo: 1, engine: ENGINE_ID })
    sql(`update app.runs set started_at = now() - interval '5 minutes' where id = '${run2.runId}'`)
    const [f2, d2] = await Promise.all([call(u.token, { ...fin, runId: run2.runId }), call(u.token, { action: 'barracks', ...base, version: r.version, request: { type: 'draw' } })])
    const now = (await call(u.token, { action: 'enter' })).account.data as Account
    check('판 끝내기는 항상 저장', f2.ok && now.gold >= r.data.gold + f2.result.reward.gold, f2)
    check('뽑기는 됐거나 다시 하라고 함', d2.ok ? now.units.length === 11 : d2.code === 'STALE', d2)
  },

  async '연동: 기록 없는 소셜 붙이기'() {
    const u = await idUser()
    const k = await social('custom:kakao')
    const start = await call(u.token, { action: 'linkStart', accountId: u.acc.id, browserId: u.browserId })
    check('시작', start.ok && start.code.length === 64, start)
    const q = { code: start.code, browserId: u.browserId }
    check('다른 브라우저에서 이어 하기 불가', (await call(k.token, { action: 'linkInspect', ...q, browserId: newBrowser() })).code === 'LINK_EXPIRED')
    check('틀린 코드', (await call(k.token, { action: 'linkInspect', ...q, code: 'f'.repeat(64) })).code === 'LINK_EXPIRED')
    check('확인 없이 바로 확정 불가', (await call(k.token, { action: 'linkConfirm', ...q, keep: u.acc.id, versions: {}, agree: true })).code === 'LINK_EXPIRED')
    const i = await call(k.token, { action: 'linkInspect', ...q })
    check('붙이기만', i.ok && i.status === 'free' && i.mine.uid === u.acc.uid, i)
    check('증명한 사람만 확정', (await call((await social('google')).token, { action: 'linkConfirm', ...q, keep: u.acc.id, versions: {}, agree: true })).code === 'LINK_EXPIRED')
    check('동의 없이 불가', (await call(k.token, { action: 'linkConfirm', ...q, keep: u.acc.id, versions: {} })).code === 'AGREE')
    const c = await call(k.token, { action: 'linkConfirm', ...q, keep: u.acc.id, versions: {}, agree: true })
    check('체험 → 정식, 고유번호 · 기록 그대로', c.ok && c.account.full && c.account.uid === u.acc.uid, c)
    check('카카오로 들어가도 같은 계정', (await call(k.token, { action: 'enter' })).account.uid === u.acc.uid)
    check('코드는 한 번만', (await call(k.token, { action: 'linkConfirm', ...q, keep: u.acc.id, versions: {}, agree: true })).code === 'LINK_EXPIRED')
    // 카카오 바꿔치기
    const k2 = await social('custom:kakao')
    const s2 = await call(u.token, { action: 'linkStart', accountId: u.acc.id, browserId: u.browserId })
    check('다른 카카오로 교체 불가', (await call(k2.token, { action: 'linkInspect', code: s2.code, browserId: u.browserId })).code === 'LINK_CLASH')
    // 구글까지
    const g = await social('google')
    const s3 = await call(u.token, { action: 'linkStart', accountId: u.acc.id, browserId: u.browserId })
    const q3 = { code: s3.code, browserId: u.browserId }
    await call(g.token, { action: 'linkInspect', ...q3 })
    const c3 = await call(g.token, { action: 'linkConfirm', ...q3, keep: u.acc.id, versions: {}, agree: true })
    check('일반 · 카카오 · 구글 셋 다', c3.ok && c3.account.methods.length === 3, c3)
    check('이미 연결된 것', (await (async () => {
      const s4 = await call(u.token, { action: 'linkStart', accountId: u.acc.id, browserId: u.browserId })
      return call(g.token, { action: 'linkInspect', code: s4.code, browserId: u.browserId })
    })()).code === 'LINK_SAME')
  },

  async '통합: 양쪽에 기록'() {
    for (const keepMine of [true, false]) {
      const a = await idUser()
      const b = await socialUser('custom:kakao')
      setData(a.acc.id, { gold: 1_000_000, best: 120 })
      setData(b.acc.id, { gold: 50_000, best: 20 })
      const s = await call(a.token, { action: 'linkStart', accountId: a.acc.id, browserId: a.browserId })
      const q = { code: s.code, browserId: a.browserId }
      const i = await call(b.token, { action: 'linkInspect', ...q })
      check('비교', i.status === 'compare' && i.mine.best === 120 && i.other.best === 20 && i.other.gold === 50_000, i)
      const keep = keepMine ? a : b
      const drop = keepMine ? b : a
      const versions = { [i.mine.id]: i.mine.version, [i.other.id]: i.other.version }
      check('남의 계정을 남기기 불가', (await call(b.token, { action: 'linkConfirm', ...q, keep: randomUUID(), versions, agree: true })).code === 'LINK_CHANGED')
      check('본 뒤로 바뀌면 다시 비교', (await call(b.token, { action: 'linkConfirm', ...q, keep: keep.acc.id, versions: { ...versions, [drop.acc.id]: 999 }, agree: true })).code === 'LINK_CHANGED')
      check('거절된 뒤 둘 다 그대로', sql(`select count(*) from app.game_accounts where id in ('${a.acc.id}', '${b.acc.id}') and status = 'active'`) === '2')
      const both = await Promise.all([1, 2, 3].map(() => call(b.token, { action: 'linkConfirm', ...q, keep: keep.acc.id, versions, agree: true })))
      check('동시에 확정해도 한 번', both.filter((r) => r.ok).length === 1, both)
      const c = both.find((r) => r.ok)!
      check('고른 기록 그대로 · 합산 없음', c?.account.uid === keep.acc.uid && c.account.data.gold === (keepMine ? 1_000_000 : 50_000) && c.account.data.best === (keepMine ? 120 : 20), c)
      const viaId = await call(await idLogin(a.gameId, PW), { action: 'enter' })
      const viaKakao = await call(await b.login(), { action: 'enter' })
      check('어느 로그인이든 같은 기록', viaId.account.uid === keep.acc.uid && viaKakao.account.uid === keep.acc.uid)
      check('예전 화면의 저장 거절', (await call(drop.token, { action: 'barracks', accountId: drop.acc.id, version: drop.acc.version, request: { type: 'draw' } })).code === 'ACCOUNT_CHANGED')
      check('버린 계정: 기록 없음 · 고유번호는 남음', sql(`select status || (data is null)::text from app.game_accounts where uid = ${drop.acc.uid}`) === 'mergedtrue')
      check('7일 보관', sql(`select round(extract(epoch from purge_at - now()) / 86400) from app.archives where account_id = '${drop.acc.id}'`) === '7')
      sql(`update app.archives set purge_at = now() - interval '1 second' where account_id = '${drop.acc.id}'; select app.purge()`)
      check('기간 지나면 완전 삭제', sql(`select count(*) from app.archives where account_id = '${drop.acc.id}'`) === '0')
    }
  },

  async '통합: 일반 ID 둘 · 같은 소셜 둘 · 중간 고장'() {
    const a = await idUser()
    const b = await idUser()
    const link = async (x: Res, y: Res) => {
      const s = await call(x.token, { action: 'linkStart', accountId: x.acc.id, browserId: x.browserId })
      const q = { code: s.code, browserId: x.browserId }
      const i = await call(y.token, { action: 'linkInspect', ...q })
      return { i, go: (keep: string) => call(y.token, { action: 'linkConfirm', ...q, keep, versions: i.mine && { [i.mine.id]: i.mine.version, [i.other.id]: i.other.version }, agree: true }) }
    }
    const l = await link(a, b)
    // 통합하는 도중 DB 오류가 나면 전부 되돌아가는가
    sql(`create function app.boom() returns trigger language plpgsql as 'begin raise exception ''test''; end'; create trigger boom before insert on app.archives for each row when (new.account_id = '${b.acc.id}') execute function app.boom()`)
    const broken = await l.go(a.acc.id)
    sql('drop trigger boom on app.archives; drop function app.boom()')
    check('중간 고장 → 오류로 답', broken.code === 'SERVER', broken)
    check('중간 고장 → 둘 다 그대로', (await call(a.token, { action: 'enter' })).account.uid === a.acc.uid && (await call(b.token, { action: 'enter' })).account.uid === b.acc.uid)
    const ok = await l.go(a.acc.id)
    check('다시 하면 됨', ok.ok && ok.account.methods.length === 1 && ok.account.methods[0].gameId === a.gameId, ok)
    check('버린 게임 ID 로는 로그인 불가', (await idLogin(b.gameId, PW)) === null)
    check('버린 로그인으로 요청 불가', (await call(b.token, { action: 'enter' })).code === 'LOGIN')
    const g1 = await socialUser('google')
    const g2 = await socialUser('google')
    check('구글이 서로 다르면 중단', (await link(g1, g2)).i.code === 'LINK_CLASH')
    check('중단된 뒤 그대로', (await call(g2.token, { action: 'enter' })).account.uid === g2.acc.uid)
  },

  async '게임 ID 붙이기 · 비밀번호 새로 정하기'() {
    const g = await socialUser('google')
    const r = await call(g.token, { action: 'addGameId', accountId: g.acc.id, password: PW })
    check('소셜 계정에 게임 ID', r.ok, r)
    const t = await idLogin(r.gameId, PW)
    check('그 ID 로 같은 계정', (await call(t, { action: 'enter' })).account.uid === g.acc.uid)
    check('두 개는 안 됨', (await call(g.token, { action: 'addGameId', accountId: g.acc.id, password: PW })).code === 'HAS_ID')
    const n = await call(g.token, { action: 'setPassword', accountId: g.acc.id, password: '새로정한비밀번호열글자' })
    check('소셜로 새 비밀번호', n.ok, n)
    check('옛 비밀번호 불가 · 새것 가능', (await idLogin(r.gameId, PW)) === null && !!(await idLogin(r.gameId, '새로정한비밀번호열글자')))
    check('다른 기기의 게임 ID 로그인은 풀림', (await call(t, { action: 'enter' })).code === 'LOGIN')
    check('소셜 로그인은 그대로', (await call(g.token, { action: 'enter' })).ok)
  },

  async '오래된 로그인으로는 합치기 · 탈퇴 불가'() {
    const u = await idUser()
    const [h, p] = u.token.split('.') as [string, string]
    const claims = JSON.parse(Buffer.from(p, 'base64url').toString()) as Res
    claims.amr = [{ method: 'password', timestamp: Math.floor(Date.now() / 1000) - 3600 }]
    const head = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url')
    const body = Buffer.from(JSON.stringify(claims)).toString('base64url')
    const old = `${head}.${body}.${createHmac('sha256', st.JWT_SECRET!).update(`${head}.${body}`).digest('base64url')}`
    check('놀이는 됨', (await call(old, { action: 'enter' })).ok, h)
    for (const x of [{ action: 'linkStart' }, { action: 'withdraw', agree: true }, { action: 'setPassword', password: PW }]) check(`${x.action} → 다시 로그인`, (await call(old, { ...x, accountId: u.acc.id, browserId: u.browserId })).code === 'REAUTH')
    const forged = `${head}.${body}.${createHmac('sha256', 'wrong').update('x').digest('base64url')}`
    check('서명을 꾸민 토큰', (await call(forged, { action: 'enter' })).code === 'LOGIN')
  },

  async '기기 기록 가져오기'() {
    const u = await socialUser('google')
    const units = strong()
    const local = { ...newAccount(), units, nextUnitId: 11, best: 30, stars: { 1: 3, 30: 2 }, gold: 777 }
    const settings = { placementsByMap: { m1: { u1: { x: 0, y: 0 } } }, placementGroups: [] }
    const i = await call(u.token, { action: 'localInspect', accountId: u.acc.id, local })
    check('비교', i.status === 'compare' && i.local.best === 30 && i.server.best === 0, i)
    check('동의 없이 불가', (await call(u.token, { action: 'localImport', accountId: u.acc.id, version: 1, local, settings })).code === 'AGREE')
    const bad = [{ ...local, gold: 1e12 }, { ...local, units: [{ ...units[0], atk: 99999 }] }, { ...local, units: [units[0], units[0]] }, { units: 'x' }, null]
    for (const b of bad) check('말이 안 되는 기록 거절', (await call(u.token, { action: 'localImport', accountId: u.acc.id, version: 1, local: b, agree: true })).code === 'LOCAL_BAD')
    const r = await call(u.token, { action: 'localImport', accountId: u.acc.id, version: 1, local, settings, agree: true })
    check('가져오기', r.ok && r.account.data.best === 30 && r.account.data.gold === 777 && r.account.data.units.length === 10 && r.account.settings.placementsByMap.m1 && r.account.uid === u.acc.uid, r)
    check('똑같은 기록이면 묻지 않음', (await call(u.token, { action: 'localInspect', accountId: u.acc.id, local })).status === 'same')
    const more = { ...local, gold: 888 }
    check('한 번만', (await call(u.token, { action: 'localInspect', accountId: u.acc.id, local: more })).status === 'used' && (await call(u.token, { action: 'localImport', accountId: u.acc.id, version: r.account.version, local: more, agree: true })).code === 'LOCAL_USED')
    // 횟수를 초기화하면 다시 한 번
    sql(`update app.game_accounts set local_imported_at = null where id = '${u.acc.id}'`)
    const c2 = await call(u.token, { action: 'localInspect', accountId: u.acc.id, local: more })
    check('초기화하면 다시 비교', c2.status === 'compare' && c2.local.gold === 888 && c2.server.gold === 777, c2)
    const r2 = await call(u.token, { action: 'localImport', accountId: u.acc.id, version: r.account.version, local: more, agree: true })
    check('다시 가져오기 · 앞 기록은 보관', r2.ok && r2.account.data.gold === 888 && sql(`select count(*) from app.archives where account_id = '${u.acc.id}' and reason = 'import' and (data ->> 'gold')::int = 777`) === '1', r2)
    sql(`insert into app.stage_records values ('${u.acc.id}', 3, false, 1, 0, 1, 1, 1, '{}', '{}', 3); update app.game_accounts set settings_version = settings_version + 1, data = data where id = '${u.acc.id}'`)
    check('놀기 · 배치 저장으로는 깬 기록이 안 지워짐', sql(`select count(*) from app.stage_records where account_id = '${u.acc.id}'`) === '1')
    sql(`update app.game_accounts set local_imported_at = null where id = '${u.acc.id}'`)
    const r3 = await call(u.token, { action: 'localImport', accountId: u.acc.id, version: r2.account.version, local, agree: true })
    check('기기 기록으로 바꾸면 깬 기록은 지워짐', r3.ok && sql(`select count(*) from app.stage_records where account_id = '${u.acc.id}'`) === '0', r3.code)
    check('그 뒤엔 또 막힘', (await call(u.token, { action: 'localInspect', accountId: u.acc.id, local: more })).status === 'used')
    // 실제로 나올 수 있는 병사는 모두 통과해야 함
    const rng = new Rng(createRngState(99))
    let lost = 0
    for (let n = 0; n < 60; n++) {
      const many = Array.from({ length: 100 }, (_, k) => drawUnit({ ...DEFAULT_CONFIG, abilityChanceBp: 10_000 }, rng, `u${k + 1}`))
      const acc = { ...newAccount(), units: many, nextUnitId: 101 }
      if (!isDeepStrictEqual((cleanLocalAccount(acc) as Account | null)?.units, many)) lost++
    }
    check('뽑은 병사 6000명이 그대로 옮겨짐', lost === 0, lost)
  },

  async '랭킹'() {
    const cmd = (i: number, level: number, two = false) => ({ id: `u${i}`, image: 'img1', atk: 30, range: 3, attackSpeed: 5, agility: 10, resist: 5, ability: { kind: 'stun', chanceBp: 1000, durationMs: 1000 }, ...(two ? { ability2: { kind: 'crit', chanceBp: 1000 } } : {}), rank: 'legend', commanderLevel: level })
    const [a, b, c, d] = await Promise.all([socialUser('google'), socialUser('custom:kakao'), socialUser('google'), idUser()])
    const white = { ...cmd(9, 1), rank: undefined, commanderLevel: undefined }
    // 이 시험 계정끼리만 비교되게 아주 큰 값
    setData(a.acc.id, { units: [cmd(1, 700), cmd(2, 900), cmd(3, 900, true)], best: 2001, stars: { 1: 3 }, gold: 12345 } as never)
    setData(b.acc.id, { units: [white, cmd(1, 900)], best: 2005, stars: { 1: 1 } } as never)
    setData(c.acc.id, { units: [white], best: 2005, stars: { 1: 3 } } as never)
    setData(d.acc.id, { units: [cmd(1, 999)], best: 2999 } as never)
    for (const u of [a, b, c]) u.acc = (await call(u.token, { action: 'enter' })).account
    const rank = (by: string, token: string | null) => call(token, { action: 'ranking', by })
    const names = (r: Res) => r.list.filter((x: Res) => x.best >= 2000).map((x: Res) => x.nickname)
    const lv = await rank('level', a.token)
    check('레벨 → 스테이지 순서 · 총사령관 없으면 · 게임 ID 만이면 안 나옴', isDeepStrictEqual(names(lv), [b.acc.nickname, a.acc.nickname]), lv)
    const mine = lv.list.find((x: Res) => x.me)
    check('가장 높은 레벨 한 명 · 같으면 능력 2개', mine.level === 900 && mine.unit.commanderLevel === 900 && mine.unit.ability2?.kind === 'crit' && mine.unit.ability.kind === 'stun', mine)
    check('내 순위', lv.me.rank === 2 && lv.me.joined && lv.me.level === 900, lv.me)
    check('한 판도 안 깨면 스테이지 순위 없음', isDeepStrictEqual(names(await rank('stage', c.token)), []) && (await rank('stage', c.token)).me.rank === null)
    // 실제로 깬 것처럼: 판을 만들고 판정 결과를 저장
    const clear = (u: Res, stage: number, x: Res) => {
      const run = sql(`select public.srv_start_run('${u.acc.id}', ${stage}, 1, 'manual')`)
      const rec = { letters: false, grade: 9, level: 900, count: 5, ticks: 100, stars: 3, deck: { 9: 1 }, unit: cmd(1, 900), migrateV: 3, ...x }
      return sql(`select public.srv_finish_run(id, '${run}', version, data, '{}', '${JSON.stringify(rec)}') ->> 'status' from app.game_accounts where id = '${u.acc.id}'`)
    }
    check('깬 기록 저장', clear(a, 2001, {}) === 'ok' && clear(b, 2005, {}) === 'ok' && clear(c, 2005, { grade: 1, level: 0, count: 3, unit: white }) === 'ok')
    const st = await rank('stage', c.token)
    check('스테이지 → 별 → 레벨 순서', isDeepStrictEqual(names(st), [c.acc.nickname, b.acc.nickname, a.acc.nickname]) && st.me.rank === 1, st)
    check('깬 병사 · 인원', st.list[0].count === 3 && st.list[0].unit.rank === undefined && st.list[0].level === 0 && st.list[1].unit.commanderLevel === 900, st.list[0])
    const kept = () => sql(`select count || '/' || ticks || '/' || letters from app.stage_records where account_id = '${c.acc.id}' and stage_no = 2005`)
    const same = { grade: 1, level: 0, unit: white }
    clear(c, 2005, { ...same, count: 4, ticks: 1 })
    check('더 나쁜 덱이면 그대로', kept() === '3/100/false', kept())
    clear(c, 2005, { ...same, count: 1, ticks: 1, letters: true })
    check('알파벳 병사를 쓴 판은 밀림', kept() === '3/100/false', kept())
    clear(c, 2005, { ...same, count: 3, ticks: 90 })
    check('더 빠르면 바뀜', kept() === '3/90/false', kept())
    clear(c, 2002, { ...same })
    check('낮은 탄을 깨도 가장 높은 탄', (await rank('stage', c.token)).me.best === 2005)
    check('총사령관이 없으면 레벨 순위 없음', (await rank('level', c.token)).me.rank === null)
    const guest = await rank('level', null)
    check('로그인 안 해도 봄', guest.ok && guest.me === null && guest.list.length === lv.list.length && guest.list.every((x: Res) => !x.me))
    check('로그인이 풀렸어도 봄', (await rank('level', 'a.b.c')).ok)
    const text = JSON.stringify([lv, st, guest])
    check('남의 고유번호 · 계정 · 골드는 안 나감', [a, b, c].every((u) => !text.includes(u.acc.id) && !text.includes(String(u.acc.uid))) && !text.includes('12345') && !text.includes('gold'))
    const idOnly = await rank('level', d.token)
    check('게임 ID 만 있으면 참여 안 됨', idOnly.me.joined === false && idOnly.me.rank === null, idOnly.me)
    setData(b.acc.id, { best: 2001 } as never)
    const tie = await rank('level', a.token)
    check('똑같으면 공동 순위', tie.me.rank === 1 && tie.list[0].rank === 1 && tie.list[1].rank === 1, tie.me)
    sql(`update app.game_accounts set ban_until = now() + interval '1 day' where id = '${b.acc.id}'`)
    check('정지되면 빠짐', isDeepStrictEqual(names(await rank('level', a.token)), [a.acc.nickname]))
    for (const u of [a, b, c, d]) check('탈퇴', (await call(u.token, { action: 'withdraw', accountId: u.acc.id, browserId: u.browserId, agree: true })).ok)
    check('탈퇴하면 빠짐 · 깬 기록도 지움', names(await rank('stage', null)).length === 0 && [a, b, c].every((u) => sql(`select count(*) from app.stage_records where account_id = '${u.acc.id}'`) === '0'))
  },

  async '운영자: 유저 관리'() {
    const boss = await socialUser('google')
    const u = await idUser()
    const go = (x: Res, who = boss) => call(who.token, { action: 'adminUsers', accountId: who.acc.id, password: 'local-dev-password', target: u.acc.id, requestId: randomUUID(), ...x })
    check('운영자가 아니면 없는 요청', (await go({ op: 'find' })).code === 'NOT_FOUND')
    sql(`insert into app.admins (account_id) values ('${boss.acc.id}')`)
    check('비밀번호가 다르면 거절', (await go({ op: 'find', password: 'x' })).code === 'DEV_PASSWORD')
    const nick = (await call(u.token, { action: 'setNickname', accountId: u.acc.id, adjective: '졸린', noun: '수달' })).nickname as string
    for (const query of [String(u.acc.uid), nick, nick.slice(0, 5), u.gameId, u.gameId.toLowerCase()]) check(`찾기 ${query}`, (await go({ op: 'find', query })).list?.some((x: Res) => x.uid === u.acc.uid))
    check('없는 유저 찾기 · 특수문자', (await go({ op: 'find', query: "%_'" })).list?.length === 0)
    const all = await go({ op: 'find', query: '' })
    check('최근 유저 목록', all.list.length > 0 && all.list.length <= 30 && all.total > 0, all)
    const requestId = randomUUID()
    const give = { op: 'grant', gold: 500, tickets: { draw: 3, rainbow: 1 }, reason: '보상', requestId }
    const gs = await Promise.all([go(give), go(give), go(give)])
    const g = await go(give)
    check('같은 지급을 여러 번 보내도 한 번', g.ok && g.user.summary.gold === 500 && g.user.tickets.draw === 8 && g.user.tickets.rainbow === 1 && g.user.log.length === 1, [g, ...gs])
    check('유저 화면에 보임', (await call(u.token, { action: 'enter' })).account.data.gold === 500)
    const back = await go({ op: 'grant', gold: -9999, tickets: { draw: -2 } })
    check('회수는 0 까지', back.user.summary.gold === 0 && back.user.tickets.draw === 6, back)
    for (const bad of [{ gold: 1.5 }, { gold: 1e12 }, { tickets: { constructor: 1 } }, { tickets: { draw: '5' } }, {}]) check(`막음 ${JSON.stringify(bad)}`, (await go({ op: 'grant', ...bad })).code === 'BAD_REQUEST')
    // 유저가 노는 중에 지급해도 둘 다 남음
    const ver = (await call(u.token, { action: 'enter' })).account.version
    const [play, gift] = await Promise.all([call(u.token, { action: 'barracks', accountId: u.acc.id, version: ver, request: { type: 'draw' } }), go({ op: 'grant', gold: 70 })])
    const now = (await call(u.token, { action: 'enter' })).account.data
    check('노는 중 지급', gift.ok && now.gold === 70 && (play.ok ? now.units.length === 1 : play.code === 'STALE'), [play.code, gift.code])
    const ban = await go({ op: 'ban', days: 7, reason: '시험' })
    check('7일 정지', ban.ok && ban.user.ban.reason === '시험' && Math.round((Date.parse(ban.user.ban.until) - Date.now()) / 864e5) === 7, ban)
    const v2 = (await call(u.token, { action: 'enter' })).account
    check('정지된 유저는 까닭을 봄', v2.ban.reason === '시험')
    for (const x of [{ action: 'barracks', version: v2.version, request: { type: 'draw' } }, { action: 'startStage', stageNo: 1, engine: ENGINE_ID }, { action: 'linkStart', browserId: u.browserId }]) check(`정지 중 ${x.action} 불가`, (await call(u.token, { ...x, accountId: u.acc.id })).code === 'BANNED')
    check('기한 없는 정지', (await go({ op: 'ban', days: 0 })).user.ban.until === null)
    check('풀기', (await go({ op: 'unban' })).user.ban === null && (await call(u.token, { action: 'barracks', accountId: u.acc.id, version: v2.version, request: { type: 'draw' } })).ok)
    check('운영자 자신은 정지 불가', (await go({ op: 'ban', days: 1, target: boss.acc.id })).code === 'NO_USER')
    check('닉네임 지우기', (await go({ op: 'nickname', nickname: null })).user.nickname === null)
    check('지우면 다음 접속 때 무작위로 새로', /^[가-힣]+ [가-힣]+/.test((await call(u.token, { action: 'enter' })).account.nickname))
    check('한 일이 모두 남음', (await go({ op: 'get' })).user.log.length === 7, (await go({ op: 'get' })).user.log)
    await go({ op: 'ban', days: 0 })
    check('정지돼도 탈퇴는 됨', (await call(u.token, { action: 'withdraw', accountId: u.acc.id, browserId: u.browserId, agree: true })).ok)
    const gone = await go({ op: 'get' })
    check('탈퇴한 유저 보기 · 지급 불가', gone.user.status === 'deleted' && gone.user.summary === null && (await go({ op: 'grant', gold: 1 })).code === 'NO_USER', gone)
  },

  async '화면용 창구(serverApi)'() {
    const u = await idUser()
    setData(u.acc.id, { units: strong(), nextUnitId: 11 })
    const code = async (p: Promise<unknown>) => p.then(() => 'ok', (e: Res) => e.code)
    let seen: ServerAccount | null = null
    const opts = { url: URL_, publishableKey: ANON, token: async () => u.token, retryMs: 20 }
    const phone = createServerApi({ ...opts, onRefresh: (a) => (seen = a) })
    const pc = createServerApi(opts)
    check('불러오기', (await phone.loadAccount()).units.length === 10 && phone.current()?.uid === u.acc.uid)
    const five = await Promise.all([1, 2, 3, 4, 5].map(() => phone.barracks({ type: 'draw' })))
    check('빨리 5번 눌러도 차례대로 모두 됨', five.at(-1)!.account.units.length === 15)
    await pc.loadAccount()
    await phone.barracks({ type: 'claimGift40' }).catch((e: Error) => check('게임 규칙 거절 말 그대로', e.message.includes('40탄')))
    await pc.saveSettings({ placementsByMap: {}, placementGroups: [] })
    setData(u.acc.id, { tickets: { ...newAccount().tickets, draw: 3 } })
    await pc.barracks({ type: 'draw' })
    check('다른 기기가 먼저 바꾸면 STALE', (await code(phone.barracks({ type: 'draw' }))) === 'STALE')
    check('최신 기록을 받아 화면에 알림', (seen as ServerAccount | null)?.data.units.length === 16)
    check('그다음 요청은 됨', (await code(phone.barracks({ type: 'draw' }))) === 'ok')
    const map = parseMap(MAP_DEFS.find((m) => m.id === stageDef(1).mapId)!)
    const run = await phone.startStage(1)
    sql(`update app.runs set started_at = now() - interval '5 minutes' where id = '${run.runId}'`)
    // 서버는 처리했는데 답이 오다가 끊긴 상황
    const real = globalThis.fetch
    let cut = 0
    globalThis.fetch = (async (...a: Parameters<typeof fetch>) => {
      const r = await real(...a)
      if (cut++ === 0) throw new Error('끊김')
      return r
    }) as typeof fetch
    const f = await phone.finishStage({ runId: run.runId, stageNo: 1, placements: autoPlace(DEFAULT_CONFIG, map, strong()) }).finally(() => (globalThis.fetch = real))
    check('답이 끊겨도 다시 물어 결과를 받고 보상은 한 번', cut === 2 && f.result.cleared && f.account.gold === f.result.reward.gold, f.result)
    globalThis.fetch = (async () => Promise.reject(new Error('끊김'))) as typeof fetch
    const off = await code(phone.barracks({ type: 'draw' }))
    globalThis.fetch = real
    check('인터넷이 계속 끊기면 OFFLINE', off === 'OFFLINE')
    check('로그인 안 됨', (await code(createServerApi({ ...opts, token: async () => null }).loadAccount())) === 'LOGIN')
  },

  async '친구 초대'() {
    /** 카카오 번호가 있는 새 사용자 (같은 번호로 다시 가입하는 것도 흉내) */
    const person = async (sub: string = randomUUID()) => {
      const u = await social('custom:kakao')
      sql(`update auth.identities set provider = 'custom:kakao', provider_id = '${sub}' where user_id = '${u.id}'`)
      return { ...u, sub }
    }
    const join = async (code: unknown, sub?: string) => {
      const u = await person(sub)
      const r = await call(u.token, { action: 'create', invite: code })
      return { ...u, acc: r.account as Res, invite: r.invite as string }
    }
    const state = (u: Res) => call(u.token, { action: 'invite', accountId: u.acc.id })
    const claim = async (u: Res, kind: string) => call(u.token, { action: 'inviteClaim', accountId: u.acc.id, version: Number(sql(`select version from app.game_accounts where id = '${u.acc.id}'`)), kind })
    const clear = (u: Res, stage: number) => {
      const run = sql(`select public.srv_start_run('${u.acc.id}', ${stage}, 1, 'manual')`)
      const rec = { letters: false, grade: 1, level: 0, count: 5, ticks: 100, stars: 3, deck: { 1: 5 }, unit: strong()[0], migrateV: 3 }
      sql(`select public.srv_finish_run(id, '${run}', version, data, '{}', '${JSON.stringify(rec)}') from app.game_accounts where id = '${u.acc.id}'`)
    }
    const a = await socialUser('google')
    const s0 = await state(a)
    check('초대 코드', s0.ok && /^[0-9A-Z]{10}$/.test(s0.code) && s0.joined === 0 && s0.boxes === 0 && !s0.gift && s0.max === 10, s0)
    check('다시 봐도 같은 코드', (await state(a)).code === s0.code)
    check('게임 ID 만이면 못 함', (await state(await idUser())).code === 'NOT_FULL')
    for (const bad of [null, 'x', 'ZZZZZZZZZZ', { a: 1 }]) check(`없는 초대 ${JSON.stringify(bad)} 도 시작은 됨`, await join(bad).then((u) => !!u.acc && u.invite === 'none'))
    const f = await join(s0.code)
    check('초대로 시작', f.invite === 'ok' && (await state(f)).gift, f)
    check('다시 보내도 됨', (await call(f.token, { action: 'create', invite: s0.code })).invite === 'ok')
    const gs = await Promise.all([1, 2, 3].map(() => claim(f, 'gift')))
    check('무지개 티켓은 동시에 받아도 1장', gs.filter((g) => g.ok).length === 1 && sql(`select data->'tickets'->>'rainbow' from app.game_accounts where id = '${f.acc.id}'`) === '1', gs.map((g) => g.code))
    check('또 받기 불가', (await claim(f, 'gift')).code === 'GAME')
    clear(f, 19)
    const s1 = await state(a)
    check('19탄까지는 상자 없음', s1.joined === 1 && s1.boxes === 0 && (await claim(a, 'box')).code === 'GAME', s1)
    clear(f, 20)
    clear(f, 21)
    check('20탄을 깨면 상자 하나', (await state(a)).boxes === 1)
    const gold = Number(sql(`select data->>'gold' from app.game_accounts where id = '${a.acc.id}'`))
    const bs = await Promise.all([1, 2, 3].map(() => claim(a, 'box')))
    const box = bs.filter((x) => x.ok)
    check('상자는 한 번만 · 골드 안 씀', box.length === 1 && box[0]!.outcome.type === 'goldBox' && box[0]!.outcome.box === 'b50k' && box[0]!.data.gold === gold + (box[0]!.outcome.gold ?? 0), bs)
    check('남의 상자는 못 받음', (await claim(f, 'box')).code === 'GAME')
    // 이미 하던 사람
    const old = await person()
    old.acc = (await call(old.token, { action: 'create' })).account
    sql(`update app.game_accounts set created_at = now() - interval '1 hour' where id = '${old.acc.id}'`)
    check('하던 계정은 초대 안 됨', (await call(old.token, { action: 'create', invite: s0.code })).invite === 'none')
    // 탈퇴하고 같은 카카오로 다시
    const w = await call(f.token, { action: 'withdraw', accountId: f.acc.id, browserId: newBrowser(), agree: true })
    check('탈퇴하고 다시 와도 선물은 한 번', w.ok && (await join(s0.code, f.sub)).invite === 'used', w)
    check('카카오 번호는 원본으로 안 남김', sql(`select count(*) from app.invite_used where identity_hash like '%${f.sub}%'`) === '0')
    // 10명까지
    const more = await Promise.all(Array.from({ length: 11 }, () => join(s0.code)))
    for (const m of more) clear(m, 25)
    const s2 = await state(a)
    check('상자는 10명까지', s2.joined === 12 && s2.earned === 10 && s2.boxes === 9, s2)
    // 초대한 사람이 통합 · 탈퇴
    const b = await socialUser('google')
    sql(`update app.game_accounts set status = 'merged', merged_into = '${b.acc.id}', data = null where id = '${a.acc.id}'`)
    check('통합하면 상자도 옮겨 감 · 옛 링크도 됨', (await state(b)).boxes === 9 && (await join(s0.code)).invite === 'ok' && (await state(b)).joined === 13, await state(b))
    check('초대한 사람 탈퇴', (await call(b.token, { action: 'withdraw', accountId: b.acc.id, browserId: newBrowser(), agree: true })).ok && (await join(s0.code)).invite === 'none')
    const last = more[0]!
    check('초대한 사람이 떠나도 친구 선물은 그대로', (await claim(last, 'gift')).ok)
  },

  async '닉네임 · 탈퇴 · 개발자'() {
    const u = await idUser()
    const v = await socialUser('google')
    // 만든 뒤 화면이 불러올 때(enter) 붙음
    const vn = (await call(v.token, { action: 'enter' })).account.nickname
    check('새 계정은 무작위 닉네임', [u.acc.nickname, vn].every((x) => /^[가-힣]+ [가-힣]+/.test(x)), [u.acc.nickname, vn])
    check('다시 불러와도 그대로', (await call(v.token, { action: 'enter' })).account.nickname === vn)
    const pick = async (who: Res, adjective: unknown, noun: unknown) => call(who.token, { action: 'setNickname', accountId: who.acc.id, adjective, noun })
    sql(`update app.game_accounts set nickname = null where nickname like '빛나는 도넛%'`)
    check('닉네임', (await pick(u, '빛나는', '도넛')).nickname === '빛나는 도넛')
    check('같은 닉네임이면 숫자', (await pick(v, '빛나는', '도넛')).nickname === '빛나는 도넛 2')
    check('같은 걸 다시 골라도 그대로', (await pick(v, '빛나는', '도넛')).nickname === '빛나는 도넛 2')
    await pick(u, '졸린', '만두')
    const w3 = await socialUser('google')
    check('빈 숫자부터', (await pick(w3, '빛나는', '도넛')).nickname === '빛나는 도넛')
    const many = await Promise.all([1, 2, 3, 4].map(() => socialUser('google')))
    const got = await Promise.all(many.map((m) => pick(m, '빛나는', '도넛')))
    check('한꺼번에 골라도 안 겹침', isDeepStrictEqual(got.map((g) => g.nickname).sort(), ['빛나는 도넛 3', '빛나는 도넛 4', '빛나는 도넛 5', '빛나는 도넛 6']), got)
    for (const [a, n] of [['<b>', '도넛'], ['도넛', '빛나는'], [null, '도넛'], [['빛나는'], '도넛'], ['빛나는', '도넛 2']]) check(`목록에 없는 단어 ${a} ${n}`, (await pick(v, a, n)).code === 'BAD_REQUEST')
    check('직접 쓴 닉네임은 안 받음', (await call(v.token, { action: 'setNickname', accountId: v.acc.id, nickname: '직접쓴이름' })).code === 'BAD_REQUEST')
    const dev = (x: Res) => call(v.token, { action: 'dev', accountId: v.acc.id, version: 1, password: 'local-dev-password', op: 'grantGold', n: 500, ...x })
    check('관리자가 아니면 없는 요청', (await dev({})).code === 'NOT_FOUND')
    sql(`insert into app.admins (account_id) values ('${v.acc.id}')`)
    const g = await dev({})
    check('관리자 골드', g.ok && g.data.gold === 500, g)
    for (let i = 0; i < 5; i++) check('틀린 비밀번호', (await dev({ password: 'x' })).code === 'DEV_PASSWORD')
    check('5번 틀리면 잠금 (맞아도)', (await dev({})).code === 'DEV_LOCKED')
    check('동의 없이 탈퇴 불가', (await call(u.token, { action: 'withdraw', accountId: u.acc.id, browserId: u.browserId })).code === 'AGREE')
    const w = await call(u.token, { action: 'withdraw', accountId: u.acc.id, browserId: u.browserId, agree: true })
    check('탈퇴', w.ok, w)
    check('탈퇴 뒤 로그인 불가', (await idLogin(u.gameId, PW)) === null)
    check('기록 삭제 · 고유번호는 다시 안 씀', sql(`select status || (data is null)::text || (nickname is null)::text from app.game_accounts where uid = ${u.acc.uid}`) === 'deletedtruetrue')
    check('7일 재가입 제한', (await signup({ browserId: u.browserId })).code === 'SIGNUP_BLOCKED')
    check('지울 사용자 남지 않음', sql('select count(*) from app.auth_cleanup') === '0')
  },
}

const only = process.argv[2]
for (const [name, fn] of Object.entries(tests)) {
  if (only && !name.includes(only)) continue
  const before = fails.length
  const t = Date.now()
  try {
    await fn()
  } catch (e) {
    fails.push(`${name}: ${(e as Error).stack?.split('\n').slice(0, 3).join(' | ')}`)
  }
  console.log(`${fails.length === before ? '✓' : '✗'} ${name} (${((Date.now() - t) / 1000).toFixed(1)}초)`)
}
console.log(`\n확인 ${pass}개 통과, ${fails.length}개 실패`)
for (const f of fails) console.log(' ✗', f)
process.exit(fails.length ? 1 : 0)
