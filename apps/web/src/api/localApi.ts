import {
  applyBarracks,
  drawUnit,
  createRngState,
  judgeStage,
  migrateAccount,
  newAccount,
  Rng,
  rollRoster,
  type Account,
  type Answer,
  type DefenseConfig,
  type UnitInstance,
} from '@def/defense'
import { ApiError, type DevSnapshot, type GameApi } from './api.ts'

/**
 * 시험판 창구: 서버 대신 브라우저 안에서 엔진(account.ts)을 돌리고 localStorage 에 저장.
 * 서버를 붙이면 같은 GameApi 모양의 serverApi 로 바꾸기만 하면 됨.
 */
const ACCOUNT_KEY = 'defense.account.v1'
/** 예전 저장 (캐릭·권·기록이 화면 저장에 같이 있던 때) */

/** 브라우저 난수 (서버라면 서버가 굴림) */
const freshRng = () => new Rng(createRngState(crypto.getRandomValues(new Uint32Array(1))[0]!))

/** 시험용 막사: 씨앗으로 rosterSize 명을 뽑음 — 개발자 탭 "막사 다시 뽑기" 에서만 씀 (처음 계정은 빈 막사) */
export const testUnits = (cfg: DefenseConfig, seed: string) => rollRoster(cfg, createRngState(seed)).units

/** 개발자 상태 저장 슬롯 (2026-11-28): 계정 + 화면 저장(맵별 배치)을 문자열 그대로 보관, 최대 SNAP_MAX 개 */
const SAVE_KEY = 'defense.save.v1'
const SNAP_KEY = 'defense.devSnapshots.v1'
const SNAP_MAX = 10
type StoredSnap = DevSnapshot & { data: { account: string | null; save: string | null } }
/** JSON 파일 모양 (2026-11-30): 사람이 읽을 수 있게 계정·배치를 객체 그대로 */
const FILE_APP = 'defense-slime'
type SnapFile = { app: string; kind: 'devSnapshot'; version: 1; name: string; at: string; summary: DevSnapshot['summary']; data: { account: unknown; save: unknown } }
const summaryOf = (a: Account): DevSnapshot['summary'] => ({ units: a.units.length, best: a.best, gold: a.gold ?? 0, tickets: Object.values(a.tickets).reduce((n, v) => n + v, 0) })
const parseOr = (s: string | null) => {
  try {
    return s ? (JSON.parse(s) as unknown) : null
  } catch {
    return null
  }
}
/** 파일 읽기 + 검사 */
function readFile(text: string): SnapFile {
  let f: SnapFile
  try {
    f = JSON.parse(text) as SnapFile
  } catch {
    throw new ApiError('JSON 파일이 아니에요.')
  }
  const acc = f?.data?.account as Partial<Account> | null
  if (f?.app !== FILE_APP || f.kind !== 'devSnapshot' || !acc || !Array.isArray(acc.units) || typeof acc.tickets !== 'object') throw new ApiError('이 게임의 저장 파일이 아니에요.')
  return f
}
function readSnaps(): StoredSnap[] {
  try {
    return JSON.parse(localStorage.getItem(SNAP_KEY) ?? '[]') as StoredSnap[]
  } catch {
    return []
  }
}

export function createLocalApi(getCfg: () => DefenseConfig, getUnlockAll: () => boolean): GameApi {
  const read = (): Account => {
    try {
      const raw = localStorage.getItem(ACCOUNT_KEY)
      // 예전 저장엔 없던 칸은 기본값으로
      if (raw) {
        const a = JSON.parse(raw) as Partial<Account>
        // 새로 생긴 티켓 종류(특수능력 부여 등)는 0 으로 채움
        const zero = Object.fromEntries(Object.keys(newAccount().tickets).map((k) => [k, 0])) as Account['tickets']
        // 구 저장(migrateV 누락)은 0으로 넘겨 1회성 마이그레이션(migrateAccount)이 정확히 1번만 실행되게 함
        const merged: Account = { ...newAccount(), ...a, buffTickets: a.buffTickets, migrateV: a.migrateV ?? 0, tickets: { ...zero, ...(a.tickets ?? newAccount().tickets) } }
        const migrated = migrateAccount(merged)
        if (migrated !== merged) write(migrated)
        return migrated
      }
    } catch {
      /* 깨진 저장은 새로 */
    }
    // 처음 들어온 기기 (2026-11-28): 빈 막사 + 처음 지급 티켓만 (START_TICKETS). 캐릭은 뽑기 티켓으로 직접 뽑음
    // (예전엔 시험용 100명을 미리 넣어 줬음 — 개발자 탭 "막사 다시 뽑기"로 여전히 받을 수 있음)
    const acc = newAccount()
    write(acc)
    return acc
  }
  const write = (acc: Account) => localStorage.setItem(ACCOUNT_KEY, JSON.stringify(acc))
  const take = <T>(a: Answer<T>): { account: Account; value: T } => {
    if (!a.ok) throw new ApiError(a.error)
    write(a.account)
    return { account: a.account, value: a.value }
  }
  // 탄 시작 때 준 씨앗 (서버라면 서버가 기억)
  const runs = new Map<string, { stageNo: number; seed: number; manualStartedAt?: number }>()

  return {
    async loadAccount() {
      return read()
    },
    async barracks(action) {
      const { account, value } = take(applyBarracks(getCfg(), read(), action, freshRng()))
      return { account, outcome: value }
    },
    async startStage(stageNo, mode = 'manual') {
      const seed = crypto.getRandomValues(new Uint32Array(1))[0]! || 1
      const runId = `${Date.now()}-${seed}`
      runs.set(runId, { stageNo, seed, manualStartedAt: mode === 'manual' ? Date.now() : undefined })
      return { runId, seed }
    },
    async finishStage({ runId, stageNo, placements, finishedAt = Date.now() }) {
      const run = runs.get(runId)
      if (!run || run.stageNo !== stageNo) throw new ApiError('시작하지 않은 탄이에요.')
      runs.delete(runId)
      const { account, value } = take(judgeStage(getCfg(), read(), { stageNo, placements, seed: run.seed }, freshRng(), getUnlockAll(), finishedAt, run.manualStartedAt))
      return { account, result: value }
    },
    dev: {
      get unlockAll() {
        return getUnlockAll()
      },
      async setUnit(unit) {
        const a = read()
        if (!a.units.some((u) => u.id === unit.id)) throw new ApiError('없는 병사예요.')
        const next = { ...a, units: a.units.map((u) => (u.id === unit.id ? { ...unit } : u)) }
        write(next)
        return next
      },
      async grantRankSet() {
        const a = read()
        const cfg = getCfg()
        const rng = freshRng()
        const top = { atk: cfg.atk.max, range: cfg.range.max, attackSpeed: cfg.attackSpeed.max, agility: cfg.agility.max, resist: cfg.resist.max }
        const kinds: ('rainbow' | 'commander' | 'supreme')[] = [...Array(10).fill('rainbow'), ...Array(3).fill('commander'), ...Array(5).fill('supreme')]
        const room = Math.max(0, cfg.rosterSize - a.units.length)
        let id = a.nextUnitId
        const add: UnitInstance[] = kinds.slice(0, room).map((k) => {
          const u = drawUnit(cfg, rng, `u${id++}`)
          // 무지개: 공격만 한 칸 낮춰 99점 근처 · 사령관: 모두 최고 · 총사령관: 모두 최고 + 계급
          if (k === 'rainbow') return { ...u, ...top, atk: cfg.atk.max - 1 }
          return { ...u, ...top, ...(k === 'supreme' ? { rank: 'supreme' as const } : {}) }
        })
        if (!add.length) throw new ApiError('막사에 자리가 없어요.')
        const next = { ...a, units: [...a.units, ...add], nextUnitId: id }
        write(next)
        return next
      },
      async grantGold(n) {
        const a = read()
        const next = { ...a, gold: (a.gold ?? 0) + n }
        write(next)
        return next
      },
      async grantTickets(n) {
        const a = read()
        const tickets = Object.fromEntries(Object.entries(a.tickets).map(([k, v]) => [k, v + n])) as Account['tickets']
        const next = { ...a, tickets }
        write(next)
        return next
      },
      async resetBarracks(seed) {
        const a = read()
        const units = testUnits(getCfg(), seed)
        const next = { ...a, units, nextUnitId: units.length + 1 }
        write(next)
        return next
      },
      async resetAll() {
        const next = newAccount()
        write(next)
        runs.clear()
        return next
      },
      snapshots() {
        return readSnaps().map(({ data: _d, ...meta }) => meta)
      },
      saveSnapshot(name) {
        const a = read()
        const snap = {
          id: `${Date.now()}`,
          name,
          at: new Date().toISOString(),
          summary: summaryOf(a),
          data: { account: localStorage.getItem(ACCOUNT_KEY), save: localStorage.getItem(SAVE_KEY) },
        }
        const list = [snap, ...readSnaps()].slice(0, SNAP_MAX)
        localStorage.setItem(SNAP_KEY, JSON.stringify(list))
        return list.map(({ data: _d, ...meta }) => meta)
      },
      loadSnapshot(id) {
        const s = readSnaps().find((x) => x.id === id)
        if (!s) throw new ApiError('없는 저장이에요.')
        if (s.data.account) localStorage.setItem(ACCOUNT_KEY, s.data.account)
        else localStorage.removeItem(ACCOUNT_KEY)
        if (s.data.save) localStorage.setItem(SAVE_KEY, s.data.save)
        else localStorage.removeItem(SAVE_KEY)
        runs.clear()
      },
      exportJson(id) {
        let name = '지금 상태'
        let at = new Date().toISOString()
        let account = localStorage.getItem(ACCOUNT_KEY)
        let save = localStorage.getItem(SAVE_KEY)
        if (id) {
          const s = readSnaps().find((x) => x.id === id)
          if (!s) throw new ApiError('없는 저장이에요.')
          ;({ name, at } = s)
          account = s.data.account
          save = s.data.save
        }
        const acc = parseOr(account) as Account | null
        const file: SnapFile = { app: FILE_APP, kind: 'devSnapshot', version: 1, name, at, summary: acc ? summaryOf({ ...newAccount(), ...acc }) : { units: 0, best: 0, gold: 0, tickets: 0 }, data: { account: acc, save: parseOr(save) } }
        return JSON.stringify(file, null, 2)
      },
      peekJson(text) {
        const f = readFile(text)
        return { id: 'file', name: f.name, at: f.at, summary: summaryOf({ ...newAccount(), ...(f.data.account as Account) }) }
      },
      importJson(text) {
        const f = readFile(text)
        localStorage.setItem(ACCOUNT_KEY, JSON.stringify(f.data.account))
        if (f.data.save) localStorage.setItem(SAVE_KEY, JSON.stringify(f.data.save))
        else localStorage.removeItem(SAVE_KEY)
        runs.clear()
        return { id: 'file', name: f.name, at: f.at, summary: summaryOf({ ...newAccount(), ...(f.data.account as Account) }) }
      },
      deleteSnapshot(id) {
        const list = readSnaps().filter((x) => x.id !== id)
        localStorage.setItem(SNAP_KEY, JSON.stringify(list))
        return list.map(({ data: _d, ...meta }) => meta)
      },
      async resetStages() {
        const next = { ...read(), best: 0, stars: {}, perfectBlocks: [] }
        write(next)
        return next
      },
    },
  }
}
