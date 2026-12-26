// 밖에서 온 값 거르기. 서버에는 누구나 아무 값이나 보낼 수 있으므로, 아는 칸만 골라 새로 만듦
import { ABILITY_KINDS, BUFF_TICKET_KINDS, newAccount, restoreAccount } from './engine.js'

type Obj = Record<string, unknown>
export const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const int = (v: unknown, min: number, max: number): v is number => Number.isSafeInteger(v) && (v as number) >= min && (v as number) <= max
/** 이름 값: 짧은 영문 · 숫자만. 'constructor' 같은 자바스크립트 기본 이름은 막음 */
export const isWord = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9]{1,24}$/.test(v) && !(v in {})
const words = (v: unknown, max: number): v is string[] => Array.isArray(v) && v.length <= max && v.every(isWord)

/** 막사 요청의 칸 (엔진 BarracksAction 과 같아야 함) — '?' 는 없어도 되는 칸 */
const ACTIONS: Record<string, Record<string, 'word' | 'words' | 'count' | 'slot' | 'block'>> = {
  claimWeeklyReward: {},
  useBuffTicket: { kind: 'word' },
  draw: {},
  drawAll: {},
  rerollStats: { unitId: 'word', grade: 'word', keep: 'words' },
  rerollAbility: { unitId: 'word', 'slot?': 'slot' },
  grantAbility: { unitId: 'word' },
  merge: { unitIds: 'words', target: 'word' },
  promote: { unitIds: 'words', to: 'word' },
  buy: { kind: 'word', 'count?': 'count' },
  sell: { kind: 'word', 'count?': 'count' },
  claimPerfect: { block: 'block' },
  drawRainbow: {},
  drawTickets: { kind: 'word' },
  useUnitTicket: { kind: 'word' },
  claimGift40: {},
  claimGift100: {},
  levelCommander: { unitId: 'word' },
  disband: { unitId: 'word' },
  swapLetter: { unitId: 'word', materialIds: 'words' },
  goldBox: { 'box?': 'word', 'count?': 'count' },
  useTopTicket: { kind: 'word', unitId: 'word', 'slot?': 'slot' },
  sellTopTicket: { kind: 'word' },
  bindStructures: { ids: 'words' },
  rerollStructure: { structureId: 'word', materialIds: 'words' },
}
export const ACTION_TYPES = Object.keys(ACTIONS)
const STATS = ['atk', 'range', 'attackSpeed', 'agility', 'resist']

export function cleanAction(v: unknown): Obj | null {
  if (!isObj(v) || typeof v.type !== 'string' || !Object.hasOwn(ACTIONS, v.type)) return null
  const out: Obj = { type: v.type }
  for (const [key, kind] of Object.entries(ACTIONS[v.type]!)) {
    const name = key.replace('?', '')
    const x = v[name]
    if (x === undefined && key.endsWith('?')) continue
    const ok = kind === 'word' ? isWord(x) : kind === 'words' ? words(x, 300) : kind === 'count' ? int(x, 1, 9999) : kind === 'slot' ? x === 1 || x === 2 : int(x, 0, 100_000)
    if (!ok) return null
    out[name] = x
  }
  if (out.type === 'rerollStats' && !(out.keep as string[]).every((k) => STATS.includes(k))) return null
  return out
}

export type Placements = Record<string, { x: number; y: number }>
export function cleanPlacements(v: unknown, max = 400): Placements | null {
  if (!isObj(v)) return null
  const e = Object.entries(v)
  if (e.length > max) return null
  const out: Placements = {}
  for (const [id, c] of e) {
    if (!isWord(id) || !isObj(c) || !int(c.x, 0, 99) || !int(c.y, 0, 99)) return null
    out[id] = { x: c.x, y: c.y }
  }
  return out
}

/** 맵별 배치 + 배치 그룹 */
export function cleanSettings(v: unknown): { placementsByMap: Record<string, Placements>; placementGroups: Obj[] } | null {
  if (!isObj(v)) return null
  const maps = Object.entries(isObj(v.placementsByMap) ? v.placementsByMap : {})
  const groups = Array.isArray(v.placementGroups) ? v.placementGroups : []
  if (maps.length > 200 || groups.length > 20) return null
  const placementsByMap: Record<string, Placements> = {}
  for (const [id, p] of maps) {
    const c = cleanPlacements(p)
    if (!c || id.length > 40 || id in {}) return null
    placementsByMap[id] = c
  }
  const placementGroups: Obj[] = []
  for (const g of groups) {
    if (!isObj(g) || typeof g.id !== 'string' || g.id.length > 60 || typeof g.name !== 'string' || g.name.length > 40 || !words(g.members, 600)) return null
    placementGroups.push({ id: g.id, name: g.name, members: g.members })
  }
  return { placementsByMap, placementGroups }
}

const counts = (v: unknown, keys: readonly string[], max: number): Record<string, number> => {
  const out: Record<string, number> = {}
  if (isObj(v)) for (const k of keys) if (int(v[k], 0, max)) out[k] = v[k] as number
  return out
}

function cleanAbility(v: unknown): Obj | null | undefined {
  if (v === null || v === undefined) return null
  if (!isObj(v) || !(ABILITY_KINDS as readonly unknown[]).includes(v.kind)) return undefined
  const out: Obj = {}
  for (const [k, x] of Object.entries(v)) {
    if (!isWord(k)) return undefined
    if (typeof x === 'number' ? !int(x, 0, 1_000_000) : !(typeof x === 'boolean' || isWord(x))) return undefined
    out[k] = x
  }
  return out
}

function cleanUnit(u: unknown): Obj | null {
  if (!isObj(u) || typeof u.id !== 'string' || !/^u\d{1,8}$/.test(u.id)) return null
  if (typeof u.image !== 'string' || u.image.length > 60) return null
  if (!int(u.atk, 1, 100) || !int(u.range, 1, 10) || !int(u.attackSpeed, 1, 10) || !int(u.agility, 1, 100)) return null
  const ability = cleanAbility(u.ability)
  const ability2 = cleanAbility(u.ability2)
  if (ability === undefined || ability2 === undefined) return null
  const out: Obj = { id: u.id, image: u.image, atk: u.atk, range: u.range, attackSpeed: u.attackSpeed, agility: u.agility, ability }
  if (u.ability2 !== undefined) out.ability2 = ability2
  if (u.resist !== undefined) {
    if (!int(u.resist, 0, 100)) return null
    out.resist = u.resist
  }
  if (u.rank !== undefined) {
    if (u.rank !== 'supreme' && u.rank !== 'legend') return null
    out.rank = u.rank
  }
  if (u.commanderLevel !== undefined) {
    if (!int(u.commanderLevel, 1, 1000)) return null
    out.commanderLevel = u.commanderLevel
  }
  if (int(u.commanderFails, 0, 10_000)) out.commanderFails = u.commanderFails
  if (typeof u.letter === 'string' && /^[A-Z]$/.test(u.letter)) out.letter = u.letter
  return out
}

/** 칸 순서와 상관없이 같은 값인가 (JSON 값끼리) */
export function sameData(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => sameData(x, b[i]))
  if (!isObj(a) || !isObj(b)) return a === b
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => sameData(a[k], b[k]))
}

/**
 * 기기 기록 → 서버 계정 (시험 기간 이전용). 모양이 틀리거나 말이 안 되게 큰 값이면 null.
 * 기기 기록은 조작할 수 있어서 완전히 막지는 못함 — 정식 출시 때 이 기능을 끄고 초기화 (server-plan.md)
 */
export function cleanLocalAccount(v: unknown) {
  if (!isObj(v) || !Array.isArray(v.units) || v.units.length > 200 || !isObj(v.tickets)) return null
  const units = v.units.map(cleanUnit)
  if (units.some((u) => !u) || new Set(units.map((u) => u!.id)).size !== units.length) return null
  const rawStructures = v.structures ?? []
  if (!Array.isArray(rawStructures) || rawStructures.length > 5000) return null
  const structures: { id: string; letter: string }[] = []
  for (const s of rawStructures) {
    if (!isObj(s) || typeof s.id !== 'string' || !/^st\d{1,8}$/.test(s.id) || typeof s.letter !== 'string' || !/^[A-Z]{1,3}$/.test(s.letter)) return null
    structures.push({ id: s.id, letter: s.letter })
  }
  if (new Set(structures.map((s) => s.id)).size !== structures.length) return null
  if (!int(v.best, 0, 3000) || !int(v.gold ?? 0, 0, 1_000_000_000)) return null
  const stars: Record<number, number> = {}
  if (isObj(v.stars)) for (const [k, n] of Object.entries(v.stars)) if (/^\d{1,4}$/.test(k) && Number(k) >= 1 && Number(k) <= v.best && int(n, 0, 3)) stars[Number(k)] = n
  const base = newAccount()
  const after = (ids: string[], head: number, next: unknown) => Math.max(1, int(next, 1, 100_000_000) ? next : 1, ...ids.map((id) => Number(id.slice(head)) + 1))
  const out: Obj = {
    units,
    structures,
    tickets: counts(v.tickets, Object.keys(base.tickets), 1_000_000),
    topTickets: counts(v.topTickets, ABILITY_KINDS, 100_000),
    nextUnitId: after(units.map((u) => u!.id as string), 1, v.nextUnitId),
    nextStructureId: after(structures.map((s) => s.id), 2, v.nextStructureId),
    best: v.best,
    stars,
    gold: v.gold ?? 0,
    perfectBlocks: Array.isArray(v.perfectBlocks) ? [...new Set(v.perfectBlocks.filter((b) => int(b, 0, 300)))] : [],
    migrateV: int(v.migrateV, 0, 1000) ? v.migrateV : 0,
  }
  for (const k of ['barracksExpanded', 'gift40', 'gift100']) if (v[k] === true) out[k] = true
  if (isObj(v.buffTickets)) out.buffTickets = { counts: counts(v.buffTickets.counts, BUFF_TICKET_KINDS, 100_000), giftClaimed: v.buffTickets.giftClaimed === true }
  if (isObj(v.weeklyRewards) && int(v.weeklyRewards.week, 0, 1e15) && isObj(v.weeklyRewards.days)) {
    const days: Obj = {}
    for (const [k, d] of Object.entries(v.weeklyRewards.days)) if (/^[0-7]$/.test(k) && isObj(d) && int(d.count, 0, 1000)) days[k] = { count: d.count, ...(d.claimed === true ? { claimed: true } : {}) }
    out.weeklyRewards = { week: v.weeklyRewards.week, days }
  }
  return restoreAccount(out)
}
