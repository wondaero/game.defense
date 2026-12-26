// 디펜슬라임 게임 서버 (2026-12-25). 정책: docs/account-spec.md · 설계: docs/server-plan.md
// 화면은 { action, ... } 만 보내고, 뽑기 · 합성 · 판 판정은 모두 여기서 같은 게임 규칙(engine.js)으로 함.
// 답: { ok: true, ... } 또는 { ok: false, code, error }. error 는 플레이어에게 그대로 보여 줘도 되는 말
import { applyBarracks, clearRecord, createRngState, DEFAULT_CONFIG, ENGINE_ID, GOLD_BOXES, judgeStage, makeNickname, newAccount, randomNickname, restoreAccount, Rng, stageOpen } from '../_shared/engine.js'
import { cleanupUsers, createIdUser, deleteUser, devPassword, hash, humanCheck, idEmail, passwordOk, rpc, serve, setUserPassword, whoIs, type AuthUser } from '../_shared/backend.ts'
import { cleanAction, cleanLocalAccount, cleanPlacements, cleanSettings, isObj, sameData } from '../_shared/clean.ts'

type Obj = Record<string, unknown>
type Data = ReturnType<typeof newAccount>
interface Row {
  id: string
  uid: number
  nickname: string | null
  data: Data
  settings: unknown
  version: number
  settingsVersion: number
  localImported: boolean
  createdAt: string
  lastPlayedAt: string | null
  methods: { provider: 'id' | 'google' | 'kakao'; gameId: string | null }[]
  admin: boolean
  ban: { until: string | null; reason: string | null } | null
}
class Refuse extends Error {
  constructor(readonly code: string, message: string, readonly extra: Obj = {}) {
    super(message)
  }
}

/** 같은 IP 에서 24시간에 만들 수 있는 일반 게임 ID (*임시*) — 통신사는 여러 명이 IP 를 같이 씀 */
const SIGNUPS_PER_IP = 20
/** 계정을 합치거나 지우는 일은 이 시간 안에 직접 로그인했어야 함 */
const FRESH_MS = 10 * 60_000
/** 가장 빠른 배속 ×4. 판을 이보다 빨리 끝냈다고 하면 거절 (시계 차이를 봐서 20% 여유) */
const MAX_SPEED = 4
/** 친구 초대: 친구가 이 탄을 깨면 상자, 이 인원까지 (실제 판단은 DB — 바꾸려면 마이그레이션도) */
const INVITE_STAGE = 20
const INVITE_MAX = 10
const INVITE_CODE = /^[0-9A-HJKMNP-TV-Z]{10}$/
const NICKNAME = /^[가-힣A-Za-z0-9]{2,10}$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const MAX_BODY = 2_000_000

const rand32 = () => crypto.getRandomValues(new Uint32Array(1))[0]!
const freshRng = () => new Rng(createRngState(rand32()))
const makeInviteCode = () => [...crypto.getRandomValues(new Uint8Array(10))].map((b) => '0123456789ABCDEFGHJKMNPQRSTVWXYZ'[b % 32]).join('')
const makeGameId = () => {
  const h = [...crypto.getRandomValues(new Uint8Array(6))].map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase()
  return `DS-${h.slice(0, 4)}-${h.slice(4, 8)}-${h.slice(8)}`
}

const view = (r: Row) => ({
  id: r.id,
  uid: r.uid,
  nickname: r.nickname,
  data: r.data,
  settings: r.settings,
  version: r.version,
  settingsVersion: r.settingsVersion,
  localImported: r.localImported,
  methods: r.methods,
  /** 소셜을 하나라도 연결하면 정식 계정 (랭킹 등) */
  full: r.methods.some((m) => m.provider !== 'id'),
  admin: r.admin,
  ban: r.ban,
})
/** 비교 화면용 요약 */
const summary = (r: Row) => ({ id: r.id, uid: r.uid, nickname: r.nickname, version: r.version, methods: r.methods.map((m) => m.provider), lastPlayedAt: r.lastPlayedAt, ...dataSummary(r.data) })
const dataSummary = (d: Data) => ({
  best: d.best,
  stars: Object.values(d.stars).reduce((n: number, v) => n + (v as number), 0),
  gold: d.gold,
  tickets: Object.values(d.tickets).reduce((n: number, v) => n + (v as number), 0),
  units: d.units.length,
  structures: d.structures?.length ?? 0,
  topCommanderLevel: d.units.reduce((n: number, u) => (u.rank === 'legend' ? Math.max(n, u.commanderLevel ?? 1) : n), 0),
  /** 한 번이라도 깨거나 뽑은 기록이 있나 */
  played: d.best > 0 || d.units.length > 0,
})

const str = (v: unknown, name: string, re: RegExp): string => {
  if (typeof v !== 'string' || !re.test(v)) throw new Refuse('BAD_REQUEST', `잘못된 요청이에요. (${name})`)
  return v
}
const password = (v: unknown): string => {
  if (typeof v !== 'string' || [...v].length < 10) throw new Refuse('PASSWORD_SHORT', '비밀번호는 10자 이상이어야 해요.')
  if (new TextEncoder().encode(v).length > 72) throw new Refuse('PASSWORD_LONG', '비밀번호가 너무 길어요.')
  return v
}

/** 요청 하나를 처리하는 동안 필요한 것 */
class Ctx {
  constructor(readonly req: Request, readonly body: Obj) {}
  private me: AuthUser | null | undefined
  async user(): Promise<AuthUser> {
    if (this.me === undefined) {
      const token = /^Bearer (.+)$/.exec(this.req.headers.get('authorization') ?? '')?.[1]
      this.me = token && token.split('.').length === 3 ? await whoIs(token) : null
    }
    if (!this.me) throw new Refuse('LOGIN', '다시 로그인해 주세요.')
    return this.me
  }
  async freshUser(): Promise<AuthUser> {
    const u = await this.user()
    if (Date.now() - u.signedInAt > FRESH_MS) throw new Refuse('REAUTH', '안전을 위해 한 번 더 로그인해 주세요.')
    return u
  }
  async find(): Promise<Row | null> {
    const row = await rpc<Row | null>('srv_me', { p_user: (await this.user()).id })
    return row && { ...row, data: restoreAccount(row.data) }
  }
  /** 내 게임 계정. 화면이 알고 있는 계정과 다르면(통합된 뒤 남은 예전 화면) 거절 */
  async account(allowBanned = false): Promise<Row> {
    const row = await this.find()
    if (!row) throw new Refuse('NO_ACCOUNT', '게임 계정이 없어요.')
    if (this.body.accountId !== row.id) throw new Refuse('ACCOUNT_CHANGED', '계정이 바뀌었어요. 게임을 다시 불러올게요.')
    if (row.ban && !allowBanned) throw new Refuse('BANNED', '이용이 정지된 계정이에요.', { ban: row.ban })
    return row
  }
  browser = () => hash('browser', str(this.body.browserId, 'browserId', UUID))
  /** Cloudflare 가 적어 준 주소를 먼저 (x-forwarded-for 앞부분은 보낸 쪽이 꾸밀 수 있음) */
  ip = () => this.req.headers.get('cf-connecting-ip') ?? this.req.headers.get('x-real-ip') ?? this.req.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim() ?? 'unknown'
}
const stale = async (c: Ctx) => {
  const row = await c.find()
  return new Refuse('STALE', '다른 기기에서 먼저 바뀌었어요. 최신 기록을 불러왔어요.', row ? { account: view(row) } : {})
}

/** 계정 데이터를 바꾸고 저장. 화면이 본 version 이 지금과 같아야 함 → 다른 기기가 바꾼 걸 덮어쓰지 않음 */
async function change<T extends Obj>(c: Ctx, fn: (row: Row) => { data: Data; out: T }) {
  const row = await c.account()
  if (c.body.version !== row.version) throw await stale(c)
  const { data, out } = fn(row)
  const version = await rpc<number | null>('srv_commit', { p_account: row.id, p_version: row.version, p_data: data })
  if (version === null) throw await stale(c)
  return { ...out, data, version }
}

async function linkTicket(c: Ctx) {
  const other = await c.freshUser()
  if (!other.provider) throw new Refuse('PROVIDER', '쓸 수 없는 로그인 방법이에요.')
  return { p_code: await hash('link', str(c.body.code, 'code', /^[0-9a-f]{64}$/)), p_browser: await c.browser(), p_other: other.id, p_provider: other.provider }
}
const PROVIDER_NAME: Record<string, string> = { id: '일반 게임 ID', google: '구글', kakao: '카카오' }
function linkRefuse(r: { status: string; provider?: string }) {
  if (r.status === 'same') return new Refuse('LINK_SAME', '이미 같은 게임 계정에 연결돼 있어요.')
  if (r.status === 'clash') return new Refuse('LINK_CLASH', `이미 다른 ${PROVIDER_NAME[r.provider!] ?? ''} 계정이 연결돼 있어서 연동할 수 없어요.`)
  if (r.status === 'changed') return new Refuse('LINK_CHANGED', '그 사이 기록이 바뀌었어요. 다시 비교해 주세요.')
  return new Refuse('LINK_EXPIRED', '연동 시간이 지났어요. 처음부터 다시 해 주세요.')
}

/** 운영자로 등록한 계정 + 비밀번호. 요청마다 확인 */
async function adminOnly(c: Ctx): Promise<Row> {
  const row = await c.account()
  if (!row.admin) throw new Refuse('NOT_FOUND', '없는 요청이에요.')
  const pw = devPassword()
  if (!pw) throw new Refuse('DEV_OFF', '서버에 DEV_PASSWORD 가 아직 없어요.')
  const right = typeof c.body.password === 'string' && (await hash('dev', c.body.password)) === (await hash('dev', pw))
  const gate = await rpc<string>('srv_dev_gate', { p_account: row.id, p_right: right })
  if (gate === 'locked') throw new Refuse('DEV_LOCKED', '비밀번호를 5번 틀려서 10분 동안 잠겼어요.')
  if (gate !== 'ok') throw new Refuse('DEV_PASSWORD', '비밀번호가 달라요.')
  return row
}
const whole = (v: unknown, max: number): v is number => Number.isSafeInteger(v) && Math.abs(v as number) <= max

const actions: Record<string, (c: Ctx) => Promise<Obj>> = {
  /** 로그인한 뒤 처음. 게임 계정이 없으면 account: null → 화면이 새로 시작(create)할지 연동할지 물음 */
  async enter(c) {
    const row = await c.find()
    // 닉네임이 없으면(새 계정 · 운영자가 지움) 무작위로 하나
    if (row && !row.nickname) row.nickname = await rpc<string | null>('srv_pick_nickname', { p_account: row.id, p_base: randomNickname(freshRng()) })
    return { account: row && view(row), provider: (await c.user()).provider }
  },
  /** 카카오 · 구글로 새 게임 시작 */
  async create(c) {
    const u = await c.user()
    // 일반 게임 ID 는 signup 으로만 (로그인 서버에 직접 가입해서 제한을 피하는 것 막기)
    if (u.provider !== 'google' && u.provider !== 'kakao') throw new Refuse('PROVIDER', '카카오나 구글로 로그인해 주세요.')
    const row = await rpc<Row>('srv_create', { p_user: u.id, p_provider: u.provider, p_game_id: null, p_data: newAccount() })
    // 초대가 잘못돼도 계정 만들기는 됨
    const code = c.body.invite
    const invite = typeof code === 'string' && INVITE_CODE.test(code) && u.identity ? await rpc<string>('srv_invite_join', { p_account: row.id, p_code: code, p_identity: await hash('identity', `${u.provider}:${u.identity}`) }) : 'none'
    return { account: view(row), invite }
  },
  /** 일반 게임 ID 가입 (로그인 없이). 답을 못 받았으면 같은 requestId 로 다시 부르면 됨 */
  async signup(c) {
    const pw = password(c.body.password)
    const request = str(c.body.requestId, 'requestId', UUID)
    const browser = await c.browser()
    const human = await humanCheck(c.body.captcha, c.ip())
    if (human === 'off') throw new Refuse('SIGNUP_OFF', '지금은 새로 가입할 수 없어요.')
    if (human === 'fail') throw new Refuse('CAPTCHA', '사람인지 확인하지 못했어요. 다시 해 주세요.')
    const r = await rpc<{ status: string; gameId?: string }>('srv_signup_reserve', { p_request: request, p_game_id: makeGameId(), p_browser: browser, p_ip: await hash('ip', c.ip()), p_ip_max: SIGNUPS_PER_IP })
    if (r.status === 'done') {
      if (await passwordOk(r.gameId!, pw)) return { gameId: r.gameId, email: idEmail(r.gameId!) }
      throw new Refuse('SIGNUP_BROWSER', '이 기기에서는 하루에 하나만 만들 수 있어요.')
    }
    if (r.status === 'busy') throw new Refuse('SIGNUP_BUSY', '가입하는 중이에요. 잠시 뒤에 다시 해 주세요.')
    if (r.status === 'blocked') throw new Refuse('SIGNUP_BLOCKED', '탈퇴한 뒤 7일 동안은 새로 가입할 수 없어요.')
    if (r.status === 'browser') throw new Refuse('SIGNUP_BROWSER', '이 기기에서는 하루에 하나만 만들 수 있어요.')
    if (r.status === 'ip') throw new Refuse('SIGNUP_IP', '지금 접속한 곳에서 가입이 너무 많아요. 내일 다시 해 주세요.')
    let user: string | null = null
    try {
      user = await createIdUser(r.gameId!, pw)
      if (!(await rpc<Row | null>('srv_signup_finish', { p_request: request, p_user: user, p_data: newAccount() }))) throw new Error('signup expired')
    } catch (e) {
      // 마무리가 됐는데 답만 못 받은 경우까지 지우지 않게, 계정이 안 생긴 것만 되돌림
      if (user && !(await rpc<Row | null>('srv_me', { p_user: user }))) await deleteUser(user)
      await rpc('srv_signup_cancel', { p_request: request })
      throw e
    }
    return { gameId: r.gameId, email: idEmail(r.gameId!) }
  },
  /** 소셜로 시작한 계정에 일반 게임 ID 붙이기 */
  async addGameId(c) {
    const pw = password(c.body.password)
    await c.freshUser()
    const row = await c.account()
    if (row.methods.some((m) => m.provider === 'id')) throw new Refuse('HAS_ID', '이미 게임 ID가 있어요.')
    const gameId = makeGameId()
    const user = await createIdUser(gameId, pw)
    let added = false
    try {
      added = await rpc<boolean>('srv_add_game_id', { p_account: row.id, p_user: user, p_game_id: gameId })
    } finally {
      if (!added && !(await rpc<Row | null>('srv_me', { p_user: user }))) await deleteUser(user)
    }
    if (!added) throw new Refuse('HAS_ID', '이미 게임 ID가 있어요.')
    return { gameId }
  },
  /** 게임 ID 비밀번호 바꾸기 · 잊었을 때 소셜로 로그인해서 새로 정하기. 다른 기기의 게임 ID 로그인은 풀림 */
  async setPassword(c) {
    const pw = password(c.body.password)
    await c.freshUser()
    const user = await rpc<string | null>('srv_id_user', { p_account: (await c.account()).id })
    if (!user) throw new Refuse('NO_ID', '이 계정에는 게임 ID가 없어요.')
    await setUserPassword(user, pw)
    return {}
  },
  async setNickname(c) {
    const base = makeNickname(c.body.adjective, c.body.noun)
    if (!base) throw new Refuse('BAD_REQUEST', '목록에 있는 단어로 골라 주세요.')
    const nickname = await rpc<string | null>('srv_pick_nickname', { p_account: (await c.account()).id, p_base: base })
    if (!nickname) throw new Refuse('NO_ACCOUNT', '게임 계정이 없어요.')
    return { nickname }
  },

  /** 친구 초대: 내 링크 코드 · 들어온 친구 수 · 받을 것 */
  async invite(c) {
    const row = await c.account()
    if (!row.methods.some((m) => m.provider !== 'id')) throw new Refuse('NOT_FULL', '카카오나 구글을 연동하면 초대할 수 있어요.')
    return { ...(await rpc<Obj>('srv_invite', { p_account: row.id, p_code: makeInviteCode() })), stage: INVITE_STAGE, max: INVITE_MAX }
  },
  /** kind: gift = 초대받은 무지개 티켓 · box = 친구가 20탄을 깬 5만 상자 하나 열기 */
  async inviteClaim(c) {
    const kind = c.body.kind
    if (kind !== 'gift' && kind !== 'box') throw new Refuse('BAD_REQUEST', '잘못된 요청이에요.')
    const row = await c.account()
    if (c.body.version !== row.version) throw await stale(c)
    let data: Data = { ...row.data, tickets: { ...row.data.tickets, rainbow: (row.data.tickets.rainbow ?? 0) + 1 } }
    let outcome: unknown = null
    if (kind === 'box') {
      // 상자값을 잠깐 얹어서 상점과 똑같이 엶 → 내 골드는 안 줄어듦
      const r = applyBarracks(DEFAULT_CONFIG, { ...row.data, gold: row.data.gold + GOLD_BOXES.b50k.price }, { type: 'goldBox', box: 'b50k' }, freshRng(), Date.now())
      if (!r.ok) throw new Refuse('GAME', r.error)
      data = r.account
      outcome = r.value
    }
    const version = await rpc<number | null>('srv_invite_claim', { p_account: row.id, p_version: row.version, p_data: data, p_kind: kind })
    if (version === null) throw await stale(c)
    if (version < 0) throw new Refuse('GAME', '이미 받았어요.')
    return { data, version, outcome }
  },

  /** 랭킹 보기 (로그인 안 해도 됨). by: level = 총사령관 레벨 · stage = 서버에서 깬 가장 높은 스테이지와 그때 가장 좋은 병사. 남의 것은 병사 하나와 최고 기록만 나감 */
  async ranking(c) {
    const me = await c.find().catch((e) => {
      if (e instanceof Refuse) return null
      throw e
    })
    const r = await rpc<{ list: (Obj & { unit: Data['units'][number] | null; migrateV: number | null })[]; me: Obj | null }>('srv_ranking', { p_by: c.body.by === 'stage' ? 'stage' : 'level', p_account: me?.id ?? null })
    return {
      me: r.me,
      list: r.list.map(({ migrateV, unit, ...x }) => {
        // 오래 안 들어온 계정의 옛 특수능력도 지금 모양으로
        const u = unit && restoreAccount({ units: [unit], migrateV: migrateV ?? 0 }).units[0]!
        return { ...x, unit: u && { id: 'u1', image: u.image, atk: u.atk, range: u.range, attackSpeed: u.attackSpeed, agility: u.agility, resist: u.resist, ability: u.ability, ability2: u.ability2, rank: u.rank, commanderLevel: u.commanderLevel, letter: u.letter } }
      }),
    }
  },

  async barracks(c) {
    const action = cleanAction(c.body.request)
    if (!action) throw new Refuse('BAD_REQUEST', '잘못된 요청이에요.')
    return await change(c, (row) => {
      const r = applyBarracks(DEFAULT_CONFIG, row.data, action as unknown as Parameters<typeof applyBarracks>[2], freshRng(), Date.now())
      if (!r.ok) throw new Refuse('GAME', r.error)
      return { data: r.account, out: { outcome: r.value } }
    })
  },
  async startStage(c) {
    // 화면과 서버의 게임 규칙이 다르면 판 결과가 달라짐 → 새로 고침
    if (c.body.engine !== ENGINE_ID) throw new Refuse('UPDATE', '새 버전이 나왔어요. 게임을 다시 열어 주세요.')
    const row = await c.account()
    const n = c.body.stageNo
    if (!Number.isSafeInteger(n) || !stageOpen(row.data, n as number)) throw new Refuse('GAME', '아직 열리지 않은 탄이에요.')
    const seed = rand32() || 1
    const runId = await rpc<string>('srv_start_run', { p_account: row.id, p_stage: n, p_seed: seed, p_mode: c.body.mode === 'auto' ? 'auto' : 'manual' })
    return { runId, seed }
  },
  async finishStage(c) {
    const runId = str(c.body.runId, 'runId', UUID)
    const placements = cleanPlacements(c.body.placements)
    if (!placements) throw new Refuse('BAD_REQUEST', '잘못된 배치예요.')
    for (let i = 0; i < 4; i++) {
      const row = await c.account()
      const run = await rpc<{ stageNo: number; seed: number; mode: string; startedAt: number; now: number; result: unknown } | null>('srv_get_run', { p_account: row.id, p_run: runId })
      if (!run) throw new Refuse('GAME', '시작하지 않은 탄이에요.')
      if (run.result) return { result: run.result, data: row.data, version: row.version }
      const r = judgeStage(DEFAULT_CONFIG, row.data, { stageNo: run.stageNo, placements, seed: run.seed }, freshRng(), false, run.now, run.mode === 'manual' ? run.startedAt : undefined)
      if (!r.ok) throw new Refuse('GAME', r.error)
      const least = (r.value.ticks / DEFAULT_CONFIG.tickRate / MAX_SPEED) * 1000 * 0.8
      if (run.now - run.startedAt < least) throw new Refuse('TOO_FAST', '아직 끝나지 않은 판이에요.')
      const record = r.value.cleared ? clearRecord(DEFAULT_CONFIG, row.data.units, placements) : null
      const done = await rpc<{ status: string; version?: number; result?: unknown }>('srv_finish_run', { p_account: row.id, p_run: runId, p_version: row.version, p_data: r.account, p_result: r.value, p_record: record && { ...record, ticks: r.value.ticks, stars: r.value.stars, migrateV: row.data.migrateV ?? 0 } })
      if (done.status === 'ok') return { result: r.value, data: r.account, version: done.version }
      // 'conflict' · 'done' → 다시 읽어서 (보상 두 번 없음)
    }
    throw new Refuse('BUSY', '잠시 뒤에 다시 해 주세요.')
  },
  async saveSettings(c) {
    const settings = cleanSettings(c.body.settings)
    if (!settings) throw new Refuse('BAD_REQUEST', '잘못된 배치예요.')
    const row = await c.account()
    const v = c.body.settingsVersion === row.settingsVersion ? await rpc<number | null>('srv_save_settings', { p_account: row.id, p_version: row.settingsVersion, p_settings: settings }) : null
    if (v === null) throw await stale(c)
    return { settingsVersion: v }
  },

  /** 연동 1: 지금 계정으로. 받은 code 를 들고 같은 브라우저에서 상대 방법으로 로그인 */
  async linkStart(c) {
    await c.freshUser()
    const row = await c.account()
    const code = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('')
    await rpc('srv_link_start', { p_account: row.id, p_code: await hash('link', code), p_browser: await c.browser() })
    return { code, minutes: 10 }
  },
  /** 연동 2: 상대로 로그인한 상태에서. free = 붙이기만 하면 됨, compare = 두 기록 중 하나 고르기 */
  async linkInspect(c) {
    const r = await rpc<{ status: string; provider?: string; mine?: Row; other?: Row }>('srv_link_inspect', await linkTicket(c))
    if (r.status !== 'free' && r.status !== 'compare') throw linkRefuse(r)
    const mine = summary({ ...r.mine!, data: restoreAccount(r.mine!.data) })
    if (r.status === 'free') return { status: 'free', mine }
    const other = summary({ ...r.other!, data: restoreAccount(r.other!.data) })
    // 한쪽만 해 봤으면 그쪽을 추천
    return { status: 'compare', mine, other, recommend: mine.played === other.played ? null : mine.played ? mine.id : other.id }
  },
  /** 연동 3: 최종 동의. keep = 남길 계정 id, versions = 비교 화면에서 본 버전. 남기지 않은 기록은 사라짐 */
  async linkConfirm(c) {
    if (c.body.agree !== true) throw new Refuse('AGREE', '사라지는 기록을 확인하고 동의해 주세요.')
    const versions = isObj(c.body.versions) ? Object.fromEntries(Object.entries(c.body.versions).filter(([k, v]) => UUID.test(k) && Number.isSafeInteger(v))) : {}
    const r = await rpc<{ status: string; provider?: string; account?: Row }>('srv_link_confirm', { ...(await linkTicket(c)), p_keep: str(c.body.keep, 'keep', UUID), p_versions: versions })
    if (r.status !== 'ok') throw linkRefuse(r)
    await cleanupUsers().catch((e) => console.error('cleanup', e))
    return { account: view({ ...r.account!, data: restoreAccount(r.account!.data) }) }
  },

  /** 기기 기록 가져오기 1: 서버 기록과 비교만 */
  async localInspect(c) {
    const row = await c.account()
    const local = cleanLocalAccount(c.body.local)
    if (!local) return { status: 'bad' }
    if (sameData(local, row.data)) return { status: 'same' }
    if (row.localImported) return { status: 'used' }
    return { status: 'compare', local: dataSummary(local), server: summary(row) }
  },
  /** 기기 기록 가져오기 2: 서버 기록을 기기 기록으로 바꿈 (계정당 한 번) */
  async localImport(c) {
    if (c.body.agree !== true) throw new Refuse('AGREE', '사라지는 기록을 확인하고 동의해 주세요.')
    const local = cleanLocalAccount(c.body.local)
    if (!local) throw new Refuse('LOCAL_BAD', '이 기기의 기록을 읽을 수 없어요.')
    const row = await c.account()
    if (c.body.version !== row.version) throw await stale(c)
    const r = await rpc<{ status: string; account?: Row }>('srv_import_local', { p_account: row.id, p_version: row.version, p_data: local, p_settings: cleanSettings(c.body.settings) })
    if (r.status === 'used') throw new Refuse('LOCAL_USED', '기기 기록은 한 번만 가져올 수 있어요.')
    if (r.status !== 'ok') throw await stale(c)
    return { account: view(r.account!) }
  },

  /** 탈퇴: 게임 기록 · 로그인 수단을 바로 지움 */
  async withdraw(c) {
    if (c.body.agree !== true) throw new Refuse('AGREE', '사라지는 기록을 확인하고 동의해 주세요.')
    const browser = await c.browser()
    await c.freshUser()
    await rpc('srv_withdraw', { p_account: (await c.account(true)).id, p_browser: browser })
    await cleanupUsers().catch((e) => console.error('cleanup', e))
    return {}
  },

  /** 개발자 도구: 관리자로 등록한 계정 + 비밀번호(요청마다 확인) */
  async dev(c) {
    await adminOnly(c)
    const { op, n } = c.body
    if (op === 'check') return {}
    return await change(c, ({ data: a }) => {
      const num = Number.isSafeInteger(n) && Math.abs(n as number) <= 1_000_000_000 ? (n as number) : 0
      let data: Data | null = null
      if (op === 'grantGold') data = { ...a, gold: Math.max(0, a.gold + num) }
      else if (op === 'grantTickets') data = { ...a, tickets: Object.fromEntries(Object.entries(a.tickets).map(([k, v]) => [k, Math.max(0, (v as number) + num)])) as Data['tickets'] }
      else if (op === 'resetStages') data = { ...a, best: 0, stars: {}, perfectBlocks: [] }
      else if (op === 'resetAll') data = newAccount()
      else if (op === 'setAccount') data = cleanLocalAccount(c.body.data)
      if (!data) throw new Refuse('BAD_REQUEST', '잘못된 요청이에요.')
      return { data, out: {} }
    })
  },

  /** 유저 관리: find(찾기) · get(보기) · grant(지급/회수) · ban · nickname. 바꾸는 요청은 requestId 로 두 번 처리되지 않음 */
  async adminUsers(c) {
    const me = await adminOnly(c)
    const { op } = c.body
    if (op === 'find') return await rpc<Obj>('srv_admin_find', { p_query: typeof c.body.query === 'string' ? c.body.query.trim().slice(0, 40) : '' })
    const target = str(c.body.target, 'target', UUID)
    const get = async () => {
      const u = await rpc<(Row & { status: string; mergedInto: number | null; log: unknown[] }) | null>('srv_admin_get', { p_account: target })
      if (!u) throw new Refuse('NO_USER', '없는 유저예요.')
      return u
    }
    const show = async () => {
      const u = await get()
      const data = u.data && restoreAccount(u.data)
      return {
        user: {
          id: u.id, uid: u.uid, nickname: u.nickname, status: u.status, mergedInto: u.mergedInto, methods: u.methods, admin: u.admin, ban: u.ban,
          createdAt: u.createdAt, lastPlayedAt: u.lastPlayedAt, log: u.log,
          summary: data && dataSummary(data), tickets: data && data.tickets,
        },
      }
    }
    if (op === 'get') return await show()
    const request = str(c.body.requestId, 'requestId', UUID)
    if (await rpc<boolean>('srv_admin_done', { p_request: request })) return await show()
    const who = { p_request: request, p_admin: me.id, p_account: target }
    const reason = typeof c.body.reason === 'string' ? c.body.reason.trim().slice(0, 100) : ''
    if (op === 'grant') {
      const gold = c.body.gold ?? 0
      const add = isObj(c.body.tickets) ? Object.entries(c.body.tickets).filter(([, n]) => n !== 0) : []
      const kinds = newAccount().tickets as Record<string, number>
      if (!whole(gold, 1_000_000_000) || !add.every(([k, n]) => Object.hasOwn(kinds, k) && whole(n, 100_000)) || (!gold && !add.length)) throw new Refuse('BAD_REQUEST', '줄 것을 다시 확인해 주세요.')
      for (let i = 0; i < 4; i++) {
        const u = await get()
        if (u.status !== 'active') throw new Refuse('NO_USER', '탈퇴했거나 통합된 계정이에요.')
        const data = restoreAccount(u.data)
        const tickets = { ...data.tickets } as Record<string, number>
        // 가진 것보다 많이 회수하면 0 까지만
        for (const [k, n] of add) tickets[k] = Math.max(0, tickets[k]! + (n as number))
        const next = { ...data, gold: Math.max(0, data.gold + gold), tickets }
        if (await rpc<boolean>('srv_admin_commit', { ...who, p_version: u.version, p_data: next, p_detail: { gold, tickets: Object.fromEntries(add), reason } })) return await show()
      }
      throw new Refuse('BUSY', '잠시 뒤에 다시 해 주세요.')
    }
    if (op === 'ban' || op === 'unban') {
      const days = op === 'unban' ? null : c.body.days
      if (days !== null && (!whole(days, 3650) || days < 0)) throw new Refuse('BAD_REQUEST', '정지 기간을 다시 확인해 주세요.')
      if (!(await rpc<boolean>('srv_admin_ban', { ...who, p_days: days, p_reason: reason }))) throw new Refuse('NO_USER', '정지할 수 없는 계정이에요. (운영자 · 탈퇴 · 통합)')
      return await show()
    }
    if (op === 'nickname') {
      const nickname = c.body.nickname === null ? null : str(c.body.nickname, '닉네임은 한글 · 영문 · 숫자 2~10자', NICKNAME)
      const r = await rpc<string>('srv_admin_nickname', { ...who, p_nickname: nickname })
      if (r === 'taken') throw new Refuse('NICKNAME_TAKEN', '이미 쓰는 닉네임이에요.')
      if (r !== 'ok') throw new Refuse('NO_USER', '탈퇴했거나 통합된 계정이에요.')
      return await show()
    }
    throw new Refuse('BAD_REQUEST', '잘못된 요청이에요.')
  },
}

const ORIGINS = ['https://defenslime.wondaero.app', 'http://localhost:5180']
serve(async (req) => {
  const origin = req.headers.get('origin') ?? ''
  const headers = {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
    'Access-Control-Allow-Origin': ORIGINS.includes(origin) ? origin : ORIGINS[0]!,
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Max-Age': '86400',
  }
  const reply = (body: Obj, status = 200) => new Response(JSON.stringify(body), { status, headers })
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (req.method !== 'POST') return reply({ ok: false, code: 'BAD_REQUEST', error: '잘못된 요청이에요.' }, 405)
  let name = ''
  try {
    const text = await req.text()
    if (text.length > MAX_BODY) throw new Refuse('TOO_BIG', '보낸 내용이 너무 커요.')
    let body: unknown = null
    try {
      body = JSON.parse(text)
    } catch {
      /* 아래에서 거절 */
    }
    name = isObj(body) && typeof body.action === 'string' ? body.action : ''
    if (!isObj(body) || !Object.hasOwn(actions, name)) throw new Refuse('BAD_REQUEST', '잘못된 요청이에요.')
    return reply({ ok: true, ...(await actions[name]!(new Ctx(req, body))) })
  } catch (e) {
    if (e instanceof Refuse) return reply({ ok: false, code: e.code, error: e.message, ...e.extra })
    console.error(name, e)
    return reply({ ok: false, code: 'SERVER', error: '서버에 문제가 생겼어요. 잠시 뒤에 다시 해 주세요.' }, 500)
  }
})
