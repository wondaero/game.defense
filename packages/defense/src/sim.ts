import {
  ABILITY_COOLDOWN_MS,
  DANGER_MAX,
  MINE_MAX,
  AGI_COPY_MS,
  FRENZY_MS,
  ICE_TILE_MS,
  ARMOR_BREAK_MS,
  CURSE_MS,
  LULLABY_MS,
  lowestAbility,
  RANDOM_POOL,
  LULLABY_WAKE_HITS,
  HYPNOSIS_CELLS,
  levelBonus,
  SPLASH_RADIUS,
  SCATTER_RADIUS,
  STUN_IMMUNE_MS,
  CHILL_MS,
  TEAM_LEVEL_MS,
  type Ability,
  type AbilityKind,
  type BuffStat,
  type ObstacleKind,
  deployCount,
  SPIKE_HIT_BP,
  SPIKE_MAX,
  SWAMP_HIT_BP,
  SWAMP_MAX,
  CHECKPOINT_HIT_BP,
  CHECKPOINT_MAX,
  CHECKPOINT_MS,
  BLAST_WINDOW_MS,
  KNOCK_BOSS_CELLS,
  KNOCK_MS,
} from './abilities.ts'
import { applyBp, ATTACK_WINDOW_MS, BP, MAX_ATTACK_SPEED, msToTicks, type DefenseConfig } from './config.ts'
import { CELL, inRange, pathIndexAt, pierceLine, type Cell, type GameMap } from './map.ts'
import { Rng, seedFromString } from './rng.ts'
import { commanderDeployCount, commanderLevelOf, baseStats, heavyStrikeOf, RANK_MAX_ATTACK_SPEED, RANK_STATS, statScore, unitAbilities, unitReaches, type UnitInstance } from './roster.ts'
import {
  BLINK_CELLS,
  FREEZE_IMMUNE_MS,
  GROUP_HEAL_BP,
  MONSTER_ABILITIES,
  MONSTER_ABILITY_KINDS,
  PASSIVE_MONSTER_ABILITIES,
  PORTAL_CELLS,
  portalMaxAt,
  SIREN_SPEED_MUL,
  BANANA_CELLS,
  BANANA_SPEED_BP,
  BANANA_MAX,
  GIANT_MUL_BP,
  DECOY_ARMOR_BP,
  REVIVE_HP_BP,
  BIG_REVIVE_HP_BP,
  SAFE_ZONE_MAX,
  CAMP_ZONE_MAX,
  GROUP_BLINK_REACH,
  GROUP_BLINK_LOCK_MS,
  WHITE_STATS,
  pow10n,
  stageSkillPower,
  monsterSkillChanceBp,
  type MonsterAbilityKind,
  type MonsterId,
  type MonsterSpec,
  type StageDef,
} from './stages.ts'
import { placedStructureLetters, type Structure } from './structures.ts'
import { deployedWords, REWARD_WORDS, unitLetter, WORD_CHANCE_BP, WORD_BUFF_BP, WORD_BUFF_MS, WORD_CLEAN_RADIUS, WORD_COOLTIME_RADIUS, WORD_CRIT_BP, WORD_SLOW_BP, WORD_SLOW_MS, WORD_COPY_MS, WORD_SPLASH_BP, WORD_SPLASH_RADIUS, WORD_THRU_BP, KILL_WORDS, WORD_EXPLODE_BP, WORD_EXPLODE_RADIUS, WORD_KNOCK_CELLS, type WordKind } from './words.ts'

/**
 * 탄 하나의 진행. 고정 틱 + 정수 계산 + 탄 번호 시드 난수 → 같은 배치면 항상 같은 결과
 * (공유 기록을 서버에서 다시 돌려 확인할 수 있게 화면과 분리).
 *
 * 한 틱의 처리 순서:
 *   출현 → 이동(스턴·늪·질주 반영)·출구 → 1초마다 가시 장애물
 *   → 캐릭 공격(판 위 칸 순서: 특수능력 발동 판정 → 명중 판정 → 피해 → 맞은 몬스터의 능력 판정) → 사망 정리
 */

export type Placements = Record<string, Cell>

export interface Monster {
  id: number
  type: MonsterId
  spec: MonsterSpec
  hp: number
  maxHp: number
  /** 1틱에 가는 거리 */
  speed: number
  dist: number
  /** 직전 틱 거리 (화면 보간용) */
  prevDist: number
  stunnedUntil: number
  stunImmuneUntil: number
  /** 감속 (spec 26): 이때까지 이동 속도 −chillBp */
  chillUntil: number
  chillBp: number
  /** 단단해지기: 이 틱까지 방어력 상승 */
  armorUpUntil: number
  /** 질주: 이 틱까지 이동속도 2배 */
  hasteUntil: number
  /** 무적: 이 틱까지 피해·스턴·출발지로 보내기 안 통함 */
  invincibleUntil: number
  /** 맹독: 1초마다 받는 피해 (0 = 안 걸림). 몬스터당 한 번, 죽을 때까지 */
  poisonDmg: number
  /** 이미 밟은 가시 장애물 (길 칸 번호) — 가시는 몬스터마다 한 번만 */
  thornHit: number[]
  /** 이미 밟은 지뢰 칸 (2026-12-19, 지뢰마다 마리당 한 번) */
  mineHit: number[]
  /** 구조물 점거를 이미 굴린 구조물 칸 (2026-12-23) */
  campRolled: number[]
  /** 확인사살 병사가 마지막으로 맞힌 틱 (병사 id → 틱, 2026-12-23) */
  blastHitAt: Record<string, number>
  /** 막타를 친 병사 id ('' = 병사가 직접 친 게 아님) */
  killerId: string
  /** 늪 칸마다 들어갈 때 굴린 결과 (길 칸 번호): 걸림 / 빗나감 */
  swampCaught: number[]
  swampMissed: number[]
  /** 이미 지난 검문 표지판 (길 칸 번호) — 표지판마다 한 번 (spec 25) */
  checkpointHit: number[]
  /** 검문에 걸려 능력치(방어·민첩·속도) 절반인 끝 틱 */
  checkedUntil: number
  /** 거대화 (2026-12-04): 이 틱까지 체력·방어·민첩·속도 × GIANT_MUL_BP (0 = 아님) · 커지기 전 최대 체력 */
  giantUntil: number
  giantBaseMax: number
  /** 최면: 아직 뒤로 가야 할 거리 (0 = 앞으로 감) */
  /** 넉백 (2026-12-24): 아직 뒤로 미끄러질 거리 · 남은 틱 (0 이면 안 밀리는 중) */
  knockLeft: number
  knockTicks: number
  hypnoLeft: number
  /** 최면에 걸린 적 있음 (몬스터당 한 번) */
  hypnotized: boolean
  /** 빙결로 멈춤 (그림용 — 실제 멈춤은 stunnedUntil) */
  iceUntil: number
  /** 자장가: 이 틱까지 잠듦 (못 움직임) / 잠든 뒤 맞은 수 */
  sleepUntil: number
  sleepHits: number
  /** 흡수: 이 틱까지 받는 피해가 체력으로 */
  absorbUntil: number
  /** 민첩 빼앗기: 이 틱까지 뺏은 민첩을 더함 */
  stolenAgi: number
  stolenUntil: number
  /** 분열로 나온 쪽 (능력 없음) */
  isClone: boolean
  /** 사이렌: 이 틱까지 이동속도 SIREN_SPEED_MUL 배 */
  sirenUntil: number
  /** 바나나: 1.5배로 더 갈 수 있는 거리 (0 = 없음) · 마지막으로 밟은 바나나 칸 (그 칸에 있는 동안 다시 안 걸림) */
  bananaLeft: number
  bananaCell: number
  /** 갑옷 부수기 (2026-12-15): 이 틱까지 방어력 −brokenBp */
  brokenUntil: number
  brokenBp: number
  /** 약점 노출 (2026-12-15): 이 틱까지 받는 병사 피해 × curseBp */
  cursedUntil: number
  curseBp: number
  /** 부활 · 강한 부활을 이미 굴렸나 (마리당 1회) */
  reviveRolled: boolean
  /** 능력별 다음 발동 가능 틱 (쿨타임) */
  abilityReadyAt: Partial<Record<MonsterAbilityKind, number>>
  /** 능력별 쓴 횟수 (마리당 횟수 제한) */
  abilityUsed: Partial<Record<MonsterAbilityKind, number>>
}

export interface SimUnit {
  inst: UnitInstance
  cell: Cell
  /**
   * 공격 게이지: 매 틱 공속×2 만큼 차고(약화 중엔 공속×1), 1초 틱 수×2 가 되면 한 대.
   * 정수 누적이라 공속 3 = 정확히 1초에 3대 (간격이 나누어떨어지지 않아도 오차 없음).
   * ×2 는 약화(공속 절반)도 정수로 계산하려고
   */
  atkGauge: number
  /** 약화: 이 틱까지 공속·명중률 절반 */
  weakenedUntil: number
  /** 특수능력 다음 발동 가능 틱 (쿨타임) */
  abilityReadyAt: number
  /** 두 번째 특수능력 다음 발동 가능 틱 (총사령관 Lv.10+, 독립 쿨타임) */
  ability2ReadyAt: number
  /** 장애물 추가(가시)는 판당 1회 */
  obstacleUsed: boolean
  /** 공사중은 판당 1회 (구 늪 분리) */
  constructionUsed: boolean
  /** 지뢰는 판당 1회 (2026-12-19) */
  mineUsed: boolean
  /** 위험지역을 이미 놓았나 (판당 1회) */
  dangerUsed: boolean
  checkpointUsed: boolean
  /** 이 틱까지 얼어서 공격 못 함 */
  frozenUntil: number
  /** 이 틱까지 봉인 — 특수능력 발동 안 됨, 강화 효과 꺼짐 (몬스터 "봉인") */
  sealedUntil: number
  /** 이 틱까지 광폭화 (공속 2배 · 명중률 2배) */
  frenzyUntil: number
  /** 슬라임 기술 글자 끄기 (2026-12-20): 이 틱 전까지 이 사령관의 알파벳이 꺼짐 */
  letterOffUntil: number
  /** 하얗게 만들기 (2026-12-23): 이 틱 전까지 능력치가 하얀 병사 수준 */
  whiteUntil: number
  /** 단어 BUFF (2026-12-20): 이 틱 전까지 능력치 × 1.1 */
  wordBuffUntil: number
  /** 민첩 복사: 이 틱까지 agiCopy 만큼 민첩 + */
  agiCopy: number
  agiCopyUntil: number
  /** 몬스터 "민첩 빼앗기": 이 틱까지 민첩 1 */
  agiStolenUntil: number
  /** 총사령관(능력치 점수 100)인가 — 고유 능력 "사기 충전" (2026-11-29) */
  commander: boolean
  /** 표적 특수능력으로 찍은 슬라임 id (0 = 없음) — 이 병사는 사거리 상관없이 이것만 공격 (2026-11-29) */
  markId: number
}

export interface Obstacle {
  /** 길 칸 번호 (map.path 인덱스) */
  index: number
  kind: ObstacleKind
  /** 가시: 1초마다 밟은 몬스터 최대 체력의 % / 늪: 속도 감소 % (basis point) */
  amountBp: number
  ownerId: string
}

export type SimEvent =
  | { type: 'rescuePulse'; monsterId: number; dist: number }
  | { type: 'instakill'; monsterId: number; dist: number }
  | { type: 'hit'; unitId: string; monsterId: number; dist: number; amount: number; crit: boolean; splash: boolean; lightning?: true }
  | { type: 'miss'; unitId: string; monsterId: number; dist: number }
  | { type: 'proc'; unitId: string; kind: AbilityKind; monsterId: number; dist: number; via?: AbilityKind }
  /** 특수능력이 실제로 걸림 (2026-12-12 — 화면 표시용: 병사 위 노란 원 · 슬라임 위 이름) */
  | { type: 'procLand'; unitId: string; kind: AbilityKind; monsterId: number; dist: number }
  | { type: 'thorn'; monsterId: number; dist: number; amount: number }
  /** 지뢰 터짐 (2026-12-19): 지뢰 칸 · 맞은 슬라임마다 피해 */
  | { type: 'mine'; index: number; hits: { monsterId: number; dist: number; amount: number }[] }
  /** 확인사살 · 단어 EXPLODE (2026-12-23): 죽은 자리 · 맞은 슬라임마다 피해 */
  | { type: 'blast'; via: 'ability' | 'word'; unitId: string; monsterId: number; dist: number; radius: number; hits: { monsterId: number; dist: number; amount: number }[] }
  /** 검문에 걸림 (spec 25) */
  | { type: 'checkpoint'; monsterId: number; dist: number }
  | { type: 'chill'; monsterId: number; dist: number }
  /** 넉백 (2026-12-24): dist 에서 뒤로 length 만큼 ticks 동안 미끄러지기 시작 */
  | { type: 'knock'; via: 'ability' | 'word'; unitId: string; monsterId: number; dist: number; length: number; ticks: number }
  /** 감전 피해 (2026-12-11) */
  | { type: 'shock'; unitId: string; monsterId: number; dist: number; amount: number }
  | { type: 'poison'; monsterId: number; dist: number; amount: number }
  /** 부활 · 강한 부활 (2026-12-15) */
  | { type: 'revive'; kind: 'revive' | 'bigRevive'; monsterId: number; dist: number }
  /** 반사 (2026-12-15): 병사의 스턴·빙결이 튕겨 나옴. resisted = 병사 저항으로 막음 */
  | { type: 'reflect'; kind: 'stun' | 'iceTile'; unitId: string; monsterId: number; dist: number; resisted: boolean }
  | { type: 'kill'; monsterId: number; monsterType: MonsterId; dist: number }
  | { type: 'leak'; monsterId: number; lives: number }
  /** 무적이라 피해가 안 들어감 */
  | { type: 'block'; unitId: string; monsterId: number; dist: number; rescue?: true }
  /** 특수능력이 발동했지만 몬스터가 민첩으로 버팀 */
  | { type: 'resist'; unitId: string; monsterId: number; dist: number; kind: AbilityKind }
  /** 왕이라 안 통함 (즉사) */
  | { type: 'immune'; unitId: string; monsterId: number; dist: number; kind: AbilityKind }
  /** 흡수: 피해가 체력으로 */
  | { type: 'heal'; monsterId: number; dist: number; amount: number; rescue?: true }
  /** 몬스터 능력 발동. unitIds = 걸린 캐릭, dodgedIds = 예전 민첩 피하기 자리 (2026-12-01 부터 늘 빈 배열) */
  | { type: 'mskill'; kind: MonsterAbilityKind; monsterId: number; dist: number; unitIds: string[]; dodgedIds: string[] }
  /** 슬라임 기술이 터지려다 때린 병사의 저항에 막힘 (2026-12-01) */
  | { type: 'mresist'; kind: MonsterAbilityKind; monsterId: number; dist: number; unitId: string }
  /** 사령관 단어 버프 발동 (2026-12-11, words.ts). CLEAN 은 실제로 풀린 병사가 있을 때만 · unitIds = 풀린 병사 (COOLTIME 은 쿨타임이 줄어든 병사) */
  | { type: 'word'; word: WordKind; unitId: string; monsterId: number; dist: number; unitIds?: string[] }

export interface WaveSim {
  rescue?: { source: Monster; until: number; blocked: number }
  rescueReadyAt?: number
  cfg: DefenseConfig
  map: GameMap
  stage: StageDef
  rng: Rng
  /** 이 판의 씨앗 (0 = 탄 번호만) */
  playSeed: number
  tick: number
  spawns: { tick: number; type: MonsterId }[]
  spawnIdx: number
  monsters: Monster[]
  units: SimUnit[]
  obstacles: Obstacle[]
  /** 위험지역 칸 (길 칸 번호, spec 23) — 그 칸 슬라임은 모든 병사 공격이 무조건 명중. 최대 DANGER_MAX */
  dangers: number[]
  /** 검문 표지판 (길 칸 번호, spec 25) */
  checkpoints: number[]
  /** 차원이동 통로: 길 칸 번호 from 에 닿으면 to 칸 가운데로 (판이 끝날 때까지) */
  portals: { from: number; to: number }[]
  /** 알파벳(구조물)이 놓인 배치 칸 — 날려 보내기로 병사가 여기로 가지 않게 (2026-12-16 버그) */
  structureCells: Cell[]
  /** structureCells 와 같은 순서의 알파벳 id · 글자 (2026-12-20: 더 날려 보내기로 자리가 바뀌면 화면이 이 자리로 그림 · 글자 끄기 뒤 단어 다시 셈) */
  structureIds: string[]
  structureLetters: string[]
  /** 바나나 껍질이 놓인 길 칸 (판 끝까지) */
  bananas: number[]
  /** 안전공간 칸 (길 칸 번호, 판 끝까지) */
  safeZones: number[]
  /** safeZones 중 구조물 점거로 생긴 칸 (따로 셈, 2026-12-23) */
  campZones: number[]
  /** 미끼 슬라임 id (0 = 없음, 2026-12-11). 그 슬라임이 죽거나 빠져나가면 currentDecoy 가 null */
  decoyId: number
  /** 켜진 사령관 단어 (출전한 사령관 글자로 정해짐, 판 내내 그대로) */
  words: WordKind[]
  /** 아군 전체 레벨업 */
  levelBuffs: { stat: BuffStat; level: number; until: number }[]
  lives: number
  killed: number
  leaked: number
  /** 왕(보스)이 통과함 → 바로 실패 (2026-11-27) */
  bossLeaked: boolean
  nextMonsterId: number
  /** 1초(ATTACK_WINDOW_MS)의 틱 수 */
  windowTicks: number
  /** 중력 (2026-12-18): 이 판의 체력·공격·방어·회피·저항·위력은 실제 값 ÷ 10^gravity. 화면은 × 10^gravity 로 보여 줌 */
  gravity: number
  /** 이 판의 슬라임 기술 위력 (중력 적용) */
  skillPower: number
  /** 이번 틱에 일어난 일 (화면 효과용) */
  events: SimEvent[]
  done: boolean
}

export function validatePlacements(cfg: DefenseConfig, map: GameMap, roster: readonly UnitInstance[], p: Placements, structures: readonly Structure[] = []): string | null {
  const ids = Object.keys(p)
  if (commanderDeployCount(roster, ids) > 1) return '총사령관은 한 판에 한 명만 출전할 수 있어요.'
  // 깍두기(spec 24) 한 명은 인원에 안 셈
  if (deployCount(roster, ids) > cfg.maxDeploy) return `출전은 ${cfg.maxDeploy}명까지`
  // 같은 그림·같은 특수능력도 여러 명 가능 (2026-11-26)
  const used = new Set<string>()
  for (const id of ids) {
    const u = roster.find((r) => r.id === id) ?? structures.find((st) => st.id === id)
    if (!u) return `없는 병사: ${id}`
    const c = p[id]!
    if (map.tiles[c.y]?.[c.x] !== 'slot') return '배치 칸이 아님'
    const k = `${c.x},${c.y}`
    if (used.has(k)) return '한 칸에 한 명만'
    used.add(k)
  }
  return null
}

export function createWave(
  cfg: DefenseConfig,
  map: GameMap,
  stage: StageDef,
  roster: readonly UnitInstance[],
  placements: Placements,
  lives: number,
  /**
   * 판 씨앗: 판(도전)마다 새로 정함 → 같은 탄을 다시 해도 명중·특수능력 발동·장애물 자리가 달라짐 (2026-11-27).
   * 0 = 탄 번호만 씀 (체력 보정·테스트용 고정). 서버 검증 땐 이 값도 같이 받아 다시 돌림.
   */
  playSeed = 0,
  /** 계정의 구조물 (2026-12-15) — 배치에 놓인 것의 글자만 단어에 더함. 기능 없음 */
  structures: readonly Structure[] = [],
): WaveSim {
  if (map.id !== stage.mapId) throw new Error(`이 탄의 맵은 ${stage.mapId}`)
  const err = validatePlacements(cfg, map, roster, placements, structures)
  if (err) throw new Error(err)
  const spawns: WaveSim['spawns'] = []
  for (const g of stage.groups) {
    for (let i = 0; i < g.count; i++) spawns.push({ tick: msToTicks(cfg, g.delayMs + g.intervalMs * i) - 1, type: g.monster })
  }
  // 같은 틱이면 그룹 순서대로 (안정 정렬)
  spawns.sort((a, b) => a.tick - b.tick)
  const windowTicks = msToTicks(cfg, ATTACK_WINDOW_MS)
  const units: SimUnit[] = roster
    .filter((u) => placements[u.id])
    // 게이지가 찬 채로 시작 → 첫 몬스터가 들어오면 바로 공격
    .map((inst) => ({ inst, cell: { ...placements[inst.id]! }, atkGauge: windowTicks * 2, weakenedUntil: 0, whiteUntil: 0, abilityReadyAt: 0, ability2ReadyAt: 0, obstacleUsed: false, constructionUsed: false, mineUsed: false, dangerUsed: false, checkpointUsed: false, frozenUntil: -1_000_000, sealedUntil: 0, frenzyUntil: 0, letterOffUntil: 0, wordBuffUntil: 0, agiCopy: 0, agiCopyUntil: 0, agiStolenUntil: 0, commander: isCommander(cfg, inst), markId: 0 }))
    .sort((a, b) => a.cell.y - b.cell.y || a.cell.x - b.cell.x)
  const g = gravityOf(cfg, stage, units.map((u) => u.inst))
  stage = g.stage
  return {
    cfg,
    map,
    stage,
    gravity: g.gravity,
    skillPower: g.skillPower,
    rng: new Rng({ s: playSeed ? seedFromString(`${stage.seed}:${playSeed >>> 0}`) : stage.seed }),
    playSeed: playSeed >>> 0,
    tick: 0,
    spawns,
    spawnIdx: 0,
    monsters: [],
    units,
    obstacles: [],
    dangers: [],
    checkpoints: [],
    portals: [],
    structureCells: structures.filter((st) => placements[st.id]).map((st) => ({ ...placements[st.id]! })),
    structureIds: structures.filter((st) => placements[st.id]).map((st) => st.id),
    structureLetters: placedStructureLetters(structures, placements),
    bananas: [],
    safeZones: [],
    campZones: [],
    decoyId: 0,
    // 보상 단어(MONEY)는 전투 중 안 굴림 → 난수 순서도 예전 그대로
    words: deployedWords(units.map((u) => u.inst), placedStructureLetters(structures, placements)).filter((w) => !REWARD_WORDS.includes(w)),
    levelBuffs: [],
    lives,
    killed: 0,
    leaked: 0,
    bossLeaked: false,
    nextMonsterId: 1,
    windowTicks,
    events: [],
    done: false,
  }
}

/**
 * 총사령관 고유 능력 "사기 충전" (2026-11-29, 2026-12-08 사용자 개편):
 * - 모범병사·사령관: 주변 3×3(자신 포함) +1
 * - 총사령관 Lv.1~4: 주변 5×5 +2
 * - 총사령관 Lv.5~: 판 전체 +Lv (사거리는 최대 +2칸 한도 유지)
 * - 총사령관 Lv.10~: 10렙마다 파티 배수 추가 (10렙 ×1.1, 20렙 ×1.2, 30렙 ×1.3… · 사거리 제외 · 배수 먼저 반올림 후 +Lv)
 * - 여럿이 겹치면 가장 센 것 하나 · 봉인되면 그동안 꺼짐 · 총사령관 본인 포함 전원 적용
 */
export const MORALE_BONUS = 1
export const MORALE_RADIUS = 1
/** 사기 충전을 가진 병사: 모범병사(점수 100) · 사령관 · 총사령관 */
export const isCommander = (cfg: DefenseConfig, u: UnitInstance) => !!u.rank || statScore(cfg, { ...u, ability: null }) >= 100
/** 총사령관 레벨당 복리 계수 상한 (+30%, 30렙부터 레벨당 ×1.30 고정) */
export const COMMANDER_MUL_STEP_CAP = 30
const MORALE_MUL_UNIT = 1_000_000n
/** 레벨별 복리 배수 (×1e6 고정소수, 상한 없음 — 2026-12-18 중력). 레벨마다 한 번만 계산 */
const moraleMulCache: bigint[] = [MORALE_MUL_UNIT]
/** 이 병사가 주는 사기 충전 +수치: 총사령관 = max(2, Lv) (1렙 +2 · 2렙 +2 · 3렙 +3 · 4렙 +4…), 사령관/모범병사 = +1 */
export const moraleOf = (u: Pick<UnitInstance, 'rank' | 'commanderLevel'>) => {
  if (u.rank === 'legend') return Math.max(2, commanderLevelOf(u))
  return u.rank ? RANK_STATS[u.rank].morale : MORALE_BONUS
}
/** 이 병사가 주는 사기 충전 복리 배율 (basis point, 10000 = ×1.00): 1렙 ×1.01 · 2렙 ×1.01×1.02 · … (레벨당 최대 ×1.30) */
export function moraleMulBpOf(u: Pick<UnitInstance, 'rank' | 'commanderLevel'>): number {
  return Number(moraleMulBigOf(u))
}
/** 사기 충전 복리 배율 정확한 값 (bigint basis point, 상한 없음). 판 계산은 이 값 */
export function moraleMulBigOf(u: Pick<UnitInstance, 'rank' | 'commanderLevel'>): bigint {
  if (u.rank !== 'legend') return 10_000n
  const lv = Math.max(0, commanderLevelOf(u))
  while (moraleMulCache.length <= lv) {
    const i = moraleMulCache.length
    moraleMulCache.push((moraleMulCache[i - 1]! * BigInt(100 + Math.min(COMMANDER_MUL_STEP_CAP, i)) + 50n) / 100n)
  }
  return (moraleMulCache[lv]! + 50n) / 100n
}
/** 병사 쪽 값이 이만큼(중력 적용 뒤)을 넘으면 중력을 더 올림 — 슬라임보다 1만 배 이상 세면 결과는 같고, 숫자가 무한대로 넘치는 것만 막음 */
const SOLDIER_GRAVITY_LIMIT = 1_000_000_000_000_000n
/**
 * 판의 중력 (2026-12-18): 탄의 중력(슬라임 기준) + 병사가 아주 셀 때 더 올림.
 * 더 올리면 슬라임 값도 같은 만큼 나눈 탄 정보를 돌려줌 (체력은 최소 1)
 */
export function gravityOf(cfg: DefenseConfig, stage: StageDef, roster: readonly UnitInstance[]): { stage: StageDef; gravity: number; skillPower: number } {
  const base = stage.gravity ?? 0
  const skillPower = stage.skillPower ?? stageSkillPower(stage.stage)
  let plus = 0
  let mulBp = 10_000n
  for (const u of roster) {
    if (!isCommander(cfg, u)) continue
    plus = Math.max(plus, moraleOf(u))
    const m = moraleMulBigOf(u)
    if (m > mulBp) mulBp = m
  }
  // 셀 수 있는 가장 큰 값 (레벨업·광폭화 등은 빼도 1만 배 여유 안)
  let top = 0n
  if (mulBp > 10_000n) {
    for (const u of roster) {
      const b = baseStats(cfg, u)
      for (const v of [b.atk, b.agility, b.resist]) { const r = (BigInt(v) * mulBp) / 10_000n + BigInt(plus); if (r > top) top = r }
    }
  }
  top /= pow10n(base)
  let extra = 0
  while (top > SOLDIER_GRAVITY_LIMIT * pow10n(extra)) extra++
  if (!extra) return { stage, gravity: base, skillPower }
  const d = pow10n(extra)
  const sc = (v: number) => Number(BigInt(v) / d)
  const monsters: StageDef['monsters'] = {}
  for (const [k, m] of Object.entries(stage.monsters)) if (m) monsters[k as MonsterId] = { ...m, gravity: base + extra, hp: Math.max(1, sc(m.hp)), armor: sc(m.armor), agility: sc(m.agility), armorUpAmount: sc(m.armorUpAmount) }
  return { stage: { ...stage, monsters, gravity: base + extra, skillPower: sc(skillPower) }, gravity: base + extra, skillPower: sc(skillPower) }
}

/** 사기 충전 범위 (1 = 주변 3×3, 2 = 5×5, Lv.5+ = Infinity 판 전체) */
export const moraleRadiusOf = (u: Pick<UnitInstance, 'rank' | 'commanderLevel'>) => commanderLevelOf(u) >= 5 ? Infinity : u.rank ? RANK_STATS[u.rank].radius : MORALE_RADIUS
/** 이 칸에 선 아군이 지금 받는 사기 충전 +수치 (겹치면 가장 센 것 하나) */
export function moraleBonusAt(sim: WaveSim, cell: Cell): number {
  let b = 0
  for (const c of sim.units) if (c.commander && sim.tick >= c.sealedUntil && inRange(c.cell, cell, moraleRadiusOf(c.inst), 'square')) b = Math.max(b, moraleOf(c.inst))
  return b
}
/** 이 칸에 선 아군이 지금 받는 사기 충전 복리 배율 (겹치면 가장 센 것 하나) */
export function moraleMulBpAt(sim: WaveSim, cell: Cell): number {
  return Number(moraleMulBigAt(sim, cell))
}
export function moraleMulBigAt(sim: WaveSim, cell: Cell): bigint {
  let m = 10_000n
  for (const c of sim.units) {
    if (!c.commander || sim.tick < c.sealedUntil || !inRange(c.cell, cell, moraleRadiusOf(c.inst), 'square')) continue
    const v = moraleMulBigOf(c.inst)
    if (v > m) m = v
  }
  return m
}
/** 이 칸에 선 아군이 지금 사기 충전을 받는가 */
export const moraleAt = (sim: WaveSim, cell: Cell): boolean => moraleBonusAt(sim, cell) > 0

/**
 * 사기 충전(복리 배수 먼저 반올림 → +수치 나중, 사거리는 배수 제외 및 +2칸 한도) 적용. 상한 없음.
 * gravity: 판의 중력 — 공격·회피·저항만 실제 값을 다 구한 뒤 10^gravity 로 나눔 (공속·사거리는 그대로)
 */
export function applyMorale(
  s: { atk: number; range: number; attackSpeed: number; agility: number; resist: number },
  plus = 0,
  mulBp: number | bigint = 10_000,
  gravity = 0,
) {
  let { atk, range, attackSpeed, agility, resist } = s
  const p = Math.max(0, plus)
  if (p > 0) range += Math.min(2, p)
  const mb = typeof mulBp === 'bigint' ? mulBp : BigInt(Math.floor(mulBp))
  if (mb <= 10_000n && gravity === 0) {
    return { atk: atk + p, range, attackSpeed: attackSpeed + p, agility: agility + p, resist: resist + p }
  }
  const pb = BigInt(p)
  const div = pow10n(gravity)
  const real = (v: number) => (mb > 10_000n ? (BigInt(v) * mb + 5000n) / 10_000n : BigInt(v)) + pb
  atk = Number(real(atk) / div)
  attackSpeed = Number(real(attackSpeed))
  agility = Number(real(agility) / div)
  resist = Number(real(resist) / div)
  return { atk, range, attackSpeed, agility, resist }
}

/**
 * 배치 화면 실전 능력치 (2026-12-11 사용자): 전투 시작 때 그 자리에서 받는 값 그대로 — 계급 · 전체 강화 · 호크아이 · 사기 충전(배율 → +수치).
 * 확률로 켜지는 것(아군 레벨업 · 광폭화 · 단어 버프 · 특수능력 발동)은 빼고. 전투의 unitStats 와 같은 계산
 */
export function placedMorale(cfg: DefenseConfig, roster: readonly UnitInstance[], placements: Placements, unit: UnitInstance, at: Cell) {
  let plus = isCommander(cfg, unit) ? moraleOf(unit) : 0
  let mulBp = isCommander(cfg, unit) ? moraleMulBpOf(unit) : 10_000
  for (const u of roster) {
    if (u.id === unit.id) continue
    const c = placements[u.id]
    if (!c || !isCommander(cfg, u) || !inRange(c, at, moraleRadiusOf(u), 'square')) continue
    plus = Math.max(plus, moraleOf(u))
    mulBp = Math.max(mulBp, moraleMulBpOf(u))
  }
  return { plus, mulBp }
}
export function placedStats(cfg: DefenseConfig, roster: readonly UnitInstance[], placements: Placements, unit: UnitInstance, at: Cell = placements[unit.id]!) {
  const { plus, mulBp } = placedMorale(cfg, roster, placements, unit, at)
  return statsWithMorale(cfg, unit, plus, mulBp)
}
/** 사기 충전 +plus · 배율 mulBp 를 받은 실전 능력치 (전투 unitStats 와 같은 계산, 레벨업 버프 없음) */
export function statsWithMorale(cfg: DefenseConfig, unit: UnitInstance, plus: number, mulBp: number) {
  const base = baseStats(cfg, unit)
  const s = applyMorale(base, plus, mulBp)
  if (heavyStrikeOf(unit)) return { ...s, range: base.range, attackSpeed: 1, plus, mulBp }
  const windowTicks = msToTicks(cfg, ATTACK_WINDOW_MS)
  return { ...s, attackSpeed: Math.max(1, Math.min(unit.rank ? RANK_MAX_ATTACK_SPEED : MAX_ATTACK_SPEED, windowTicks, s.attackSpeed)), plus, mulBp }
}

/** 레벨업 버프를 반영한 능력치. 아군 전체 레벨업은 중첩 금지(활성 중 가장 높은 단계만 적용) · 선계산 후 사기 충전(배수 먼저 → +수치 나중) 적용 */
export function unitStats(sim: WaveSim, inst: UnitInstance, sealed = false, plus = 0, mulBp: number | bigint = 10_000) {
  // 강화 특수능력이면 올라간 능력치에서 시작 (봉인 중엔 원래 값)
  const base = { ...baseStats(sim.cfg, inst, sealed) }
  const heavyRange = !sealed && heavyStrikeOf(inst) ? base.range : undefined
  // 중첩 금지: 활성 버프 중 능력치별 가장 높은 단계 1개만 적용 (현재 아군 전체 레벨업은 무조건 all이지만 구 테스트 호환 위해 stat별 max)
  let lvAtk = 0
  let lvRange = 0
  let lvSpeed = 0
  let lvAgi = 0
  let lvResist = 0
  for (const b of sim.levelBuffs) {
    if (sim.tick >= b.until) continue
    if ((b.stat === 'atk' || b.stat === 'all') && b.level > lvAtk) lvAtk = b.level
    if ((b.stat === 'range' || b.stat === 'all') && b.level > lvRange) lvRange = b.level
    if ((b.stat === 'speed' || b.stat === 'all') && b.level > lvSpeed) lvSpeed = b.level
    if ((b.stat === 'agility' || b.stat === 'all') && b.level > lvAgi) lvAgi = b.level
    if ((b.stat === 'resist' || b.stat === 'all') && b.level > lvResist) lvResist = b.level
  }
  if (lvAtk) base.atk += levelBonus('atk', lvAtk)
  if (lvRange) base.range += levelBonus('range', lvRange)
  if (lvSpeed) base.attackSpeed += levelBonus('speed', lvSpeed)
  if (lvAgi) base.agility += levelBonus('agility', lvAgi)
  if (lvResist) base.resist += levelBonus('resist', lvResist)
  const { atk, range, attackSpeed, agility, resist } = applyMorale(base, plus, mulBp, sim.gravity)
  if (heavyRange !== undefined) return { atk, range: heavyRange, attackSpeed: 1, agility, resist }
  // 한 틱에 두 번 치지 않게 windowTicks 이하로도 묶음 (초당 20틱이면 20)
  // 사령관 · 총사령관은 공속 최대 10 (2026-12-01, 2026-12-08 재확정)
  return { atk, range, attackSpeed: Math.max(1, Math.min(inst.rank ? RANK_MAX_ATTACK_SPEED : MAX_ATTACK_SPEED, sim.windowTicks, attackSpeed)), agility, resist }
}

/** 지금 방어력 (단단해지기 반영) */
export const monsterArmor = (sim: WaveSim, m: Monster) => {
  const a0 = m.spec.armor + (sim.tick < m.armorUpUntil ? m.spec.armorUpAmount : 0)
  const a1 = sim.tick < m.giantUntil ? Math.floor((a0 * GIANT_MUL_BP) / 10_000) : a0
  // 미끼 (2026-12-11): 미끼인 동안 방어 × 1.5
  const a = m.id === sim.decoyId ? Math.floor((a1 * DECOY_ARMOR_BP) / 10_000) : a1
  // 검문에 걸린 동안 절반 (spec 25)
  const a2 = sim.tick < m.checkedUntil ? Math.floor(a / 2) : a
  // 갑옷 부수기 (2026-12-15): −brokenBp (가장 나중)
  return sim.tick < m.brokenUntil ? a2 - Math.floor((a2 * m.brokenBp) / 10_000) : a2
}

/**
 * 민첩 대결 (basis point): 내 민첩 ÷ (내 민첩 + 상대 민첩).
 * - 내 공격: 이 값이 명중률 (몬스터 입장에선 회피율)
 * - 몬스터 기술(얼리기): 같은 식으로 내가 피할 확률
 * 예) 나 11 · 몬스터 8 → 11/19 ≈ 57.9%
 */
export const agilityChanceBp = (mine: number, theirs: number) => (mine + theirs <= 0 ? BP / 2 : Math.floor((mine * BP) / (mine + theirs)))

export const isInvincible = (sim: WaveSim, m: Monster) => sim.tick < m.invincibleUntil
/** 안전공간 칸에 있나 — 병사 사거리에서 빠지고 피해·새 특수능력 안 받음 (2026-11-30) */
/** 지금 미끼 (살아 있을 때만). 판 위에 하나만 */
export const currentDecoy = (sim: WaveSim): Monster | null => (sim.decoyId ? (sim.monsters.find((m) => m.id === sim.decoyId && m.hp > 0) ?? null) : null)

export const inSafeZone = (sim: WaveSim, m: Monster) => sim.safeZones.length > 0 && sim.safeZones.includes(pathIndexAt(sim.map, m.dist))

/** 위험지역 칸에 있나 — 모든 병사 공격이 무조건 명중 (spec 23). 명중 난수는 그대로 한 번 씀 (결과 흐름 유지) */
export const inDanger = (sim: WaveSim, m: Monster) => sim.dangers.length > 0 && sim.dangers.includes(pathIndexAt(sim.map, m.dist))

/** 지금 몬스터 민첩 (민첩 빼앗기 반영). 명중·몬스터 기술 피하기·저항 모두 이 값 */
export const monsterAgility = (sim: WaveSim, m: Monster) => {
  const g0 = m.spec.agility + (sim.tick < m.stolenUntil ? m.stolenAgi : 0)
  const g = sim.tick < m.giantUntil ? Math.floor((g0 * GIANT_MUL_BP) / 10_000) : g0
  return sim.tick < m.checkedUntil ? Math.floor(g / 2) : g
}

/**
 * 몬스터 체력 깎기 (방어 계산 끝난 값). 흡수 중이면 체력으로 (최대 체력까지).
 * 반환: 실제로 깎였으면 true
 */
function hurt(sim: WaveSim, m: Monster, dmg: number): boolean {
  if (sim.tick < m.absorbUntil) {
    const heal = Math.min(dmg, m.maxHp - m.hp)
    m.hp += heal
    sim.events.push({ type: 'heal', monsterId: m.id, dist: m.dist, amount: heal })
    return false
  }
  m.hp -= dmg
  return true
}

/** 병사가 직접 준 피해 기록: 확인사살(맞힌 틱, 봉인 중이면 안 셈) · 막타 (2026-12-23) */
function noteHit(sim: WaveSim, u: SimUnit, m: Monster) {
  if (sim.tick >= u.sealedUntil && unitAbilities(u.inst).some((a) => a.kind === 'blast')) m.blastHitAt[u.inst.id] = sim.tick
  if (m.hp <= 0 && !m.killerId) m.killerId = u.inst.id
}

/** 피해 주기. crit = 공격력×2 − 방어력, pctBp = 공격력×% − 방어력(조삼모사). 무적이면 안 들어감. 잠든 몬스터는 LULLABY_WAKE_HITS 대 맞으면 깸 */
function damage(sim: WaveSim, u: SimUnit, m: Monster, atk: number, crit: boolean, splash: boolean, lightning?: true, pctBp?: number, wordCrit = false) {
  if (inSafeZone(sim, m)) return
  if (isInvincible(sim, m)) {
    sim.events.push({ type: 'block', unitId: u.inst.id, monsterId: m.id, dist: m.dist })
    return
  }
  const armor = monsterArmor(sim, m)
  // 단어 CRITICAL ×1.5 (2배 데미지와 같이면 ×3)
  const raw0 = crit ? atk * 2 : atk
  const raw = wordCrit ? applyBp(raw0, WORD_CRIT_BP) : raw0
  const dmg0 = Math.max(1, (pctBp === undefined ? raw : applyBp(raw, pctBp)) - armor)
  // 약점 노출 (2026-12-15): 방어를 뺀 최종 피해 × curseBp
  const dmg = sim.tick < m.cursedUntil ? Math.floor((dmg0 * m.curseBp) / 10_000) : dmg0
  if (sim.rescue?.source === m && sim.tick < sim.rescue.until) {
    sim.rescue.blocked += dmg
    sim.events.push({ type: 'block', unitId: u.inst.id, monsterId: m.id, dist: m.dist, rescue: true })
    return
  }
  if (hurt(sim, m, dmg)) {
    noteHit(sim, u, m)
    sim.events.push({ type: 'hit', unitId: u.inst.id, monsterId: m.id, dist: m.dist, amount: dmg, crit: crit || wordCrit, splash, ...(lightning ? { lightning } : {}) })
    const rescue = MONSTER_ABILITIES.rescue
    if (m.hp > 0 && m.type !== 'boss' && sim.tick >= (sim.rescueReadyAt ?? 0) && m.spec.abilities.includes('rescue') && sim.rng.int(10_000) < rescue.chanceBp) {
      sim.rescue = { source: m, until: sim.tick + msToTicks(sim.cfg, rescue.durationMs), blocked: 0 }
      sim.rescueReadyAt = sim.tick + msToTicks(sim.cfg, rescue.cooldownMs)
      sim.events.push({ type: 'mskill', kind: 'rescue', monsterId: m.id, dist: m.dist, unitIds: [], dodgedIds: [] })
    }
  }
  if (sim.tick < m.sleepUntil && ++m.sleepHits >= LULLABY_WAKE_HITS) m.sleepUntil = 0
}

/** 캐릭이 몬스터 기술을 민첩으로 피하나 */
/** 판 위 캐릭의 지금 능력치: 봉인(강화 꺼짐) · 광폭화(공속·민첩 2배) 반영 */
export function unitStatsNow(sim: WaveSim, u: SimUnit) {
  const st = unitStats(sim, u.inst, sim.tick < u.sealedUntil, moraleBonusAt(sim, u.cell), moraleMulBigAt(sim, u.cell))
  if (sim.tick < u.frenzyUntil) {
    // 광폭화 (2026-11-27): 공속 2배(한 틱 두 번은 안 치게 windowTicks 까지) · 민첩 2배
    if (sim.tick < u.sealedUntil || !heavyStrikeOf(u.inst)) st.attackSpeed = Math.min(sim.windowTicks, st.attackSpeed * 2)
    st.agility = st.agility * 2
  }
  if (sim.tick < u.wordBuffUntil) {
    // 단어 BUFF (2026-12-20): 모든 능력치 × 1.1 반올림 (전체 강화 뒤라 곱해짐 · 봉인 중에도 · 공속은 한 틱 두 번 안 치게)
    const rnd = (v: number) => Math.floor((v * WORD_BUFF_BP + 5000) / 10_000)
    st.atk = rnd(st.atk)
    st.range = rnd(st.range)
    st.attackSpeed = Math.max(st.attackSpeed, Math.min(sim.windowTicks, rnd(st.attackSpeed)))
    st.agility = rnd(st.agility)
    st.resist = rnd(st.resist)
  }
  // 민첩 복사 (2026-11-28): 몬스터 민첩을 더함. 민첩 빼앗기에 걸리면 1 (가장 나중)
  if (sim.tick < u.agiCopyUntil) st.agility += u.agiCopy
  if (sim.tick < u.agiStolenUntil) st.agility = 1
  // 하얗게 만들기 (2026-12-23): 모두 계산한 뒤 하얀 병사보다 높은 값만 내림 (공격력은 중력에 맞춤)
  if (sim.tick < u.whiteUntil) {
    st.atk = Math.min(st.atk, sim.gravity ? Math.max(1, Math.floor(WHITE_STATS.atk / 10 ** Math.min(15, sim.gravity))) : WHITE_STATS.atk)
    st.range = Math.min(st.range, WHITE_STATS.range)
    st.attackSpeed = Math.min(st.attackSpeed, WHITE_STATS.attackSpeed)
    st.agility = Math.min(st.agility, WHITE_STATS.agility)
    st.resist = Math.min(st.resist, WHITE_STATS.resist)
  }
  return st
}

/** 저항이 슬라임 기술을 막는 확률 (basis point): 병사 저항 ÷ (병사 저항 + 탄 기술위력). 1~160탄 위력 20, 161탄~ 무한은 ×1.025 복리 (절대 100% 면역 없음) */
export const resistCutBp = (resist: number, stage = 1, power = stageSkillPower(stage)) => {
  if (resist <= 0) return 0
  return Math.floor((resist * BP) / (resist + power))
}

/** 새 몬스터 (출현·분열) */
function makeMonster(sim: WaveSim, type: MonsterId, spec: MonsterSpec, hp: number, maxHp: number, speed: number, dist: number): Monster {
  return {
    id: sim.nextMonsterId++,
    type,
    spec,
    hp,
    maxHp,
    speed,
    dist,
    prevDist: dist,
    stunnedUntil: 0,
    stunImmuneUntil: 0,
    chillUntil: 0,
    chillBp: 0,
    armorUpUntil: 0,
    hasteUntil: 0,
    invincibleUntil: 0,
    poisonDmg: 0,
    thornHit: [],
    mineHit: [],
    campRolled: [],
    blastHitAt: {},
    killerId: '',
    swampCaught: [],
    swampMissed: [],
    checkpointHit: [],
    checkedUntil: 0,
    giantUntil: 0,
    giantBaseMax: 0,
    knockLeft: 0,
    knockTicks: 0,
    hypnoLeft: 0,
    hypnotized: false,
    iceUntil: 0,
    sleepUntil: 0,
    sleepHits: 0,
    absorbUntil: 0,
    stolenAgi: 0,
    stolenUntil: 0,
    isClone: false,
    sirenUntil: 0,
    bananaLeft: 0,
    bananaCell: -1,
    brokenUntil: 0,
    brokenBp: 0,
    cursedUntil: 0,
    curseBp: 0,
    reviveRolled: false,
    abilityReadyAt: {},
    abilityUsed: {},
  }
}

/** 비어 있는 배치 칸 */
function freeSlots(sim: WaveSim): Cell[] {
  const used = new Set([...sim.units.map((u) => u.cell), ...sim.structureCells].map((c) => `${c.x},${c.y}`))
  const out: Cell[] = []
  sim.map.tiles.forEach((row, y) => row.forEach((t, x) => t === 'slot' && !used.has(`${x},${y}`) && out.push({ x, y })))
  return out
}

/**
 * 몬스터 능력: 캐릭 u 에게 공격받았을 때(빗나가도) 판정.
 * MONSTER_ABILITY_KINDS 순서로, 쿨타임·마리당 횟수가 남은 것만 확률을 굴린다.
 * 효과를 낼 대상이 없으면(얼릴 캐릭 없음 등) 쿨타임·횟수를 쓰지 않는다.
 */
/** 병사 u 가 지금 to 칸을 칠 수 있나 (사거리 오류면 네모, 봉인 중이면 원래 모양) */
const reaches = (sim: WaveSim, u: SimUnit, to: Cell, range: number) => unitReaches(sim.cfg, u.inst.ability, u.cell, to, range, sim.tick < u.sealedUntil, u.inst.ability2)

function monsterReact(sim: WaveSim, u: SimUnit, m: Monster) {
  const { cfg, map } = sim
  for (const kind of MONSTER_ABILITY_KINDS) {
    if (m.hp <= 0) return
    if (!m.spec.abilities.includes(kind) || PASSIVE_MONSTER_ABILITIES.includes(kind)) continue
    const d = MONSTER_ABILITIES[kind]
    if (sim.tick < (m.abilityReadyAt[kind] ?? 0)) continue
    if (d.uses && (m.abilityUsed[kind] ?? 0) >= d.uses) continue
    const chance = monsterSkillChanceBp(d.chanceBp, sim.stage.stage)
    if (chance < BP && sim.rng.int(BP) >= chance) continue
    // 저항: 때린 병사의 저항 ÷ (저항 + 탄 기술위력)으로 발동을 한 번만 깎음 (슬라임 자기 기술 포함). 터지면 걸리는 병사는 100%
    // 늘 켜진 기술(헤드셋)은 여기 안 옴
    if (sim.rng.int(BP) < resistCutBp(unitStatsNow(sim, u).resist, sim.stage.stage, sim.skillPower)) {
      sim.events.push({ type: 'mresist', kind, monsterId: m.id, dist: m.dist, unitId: u.inst.id })
      continue
    }
    const hitIds: string[] = []
    const dodgedIds: string[] = []
    let fired = true
    switch (kind) {
      case 'decoy':
        // 판 위에 미끼는 하나만: 지금 미끼가 살아 있으면 안 됨 (횟수도 안 씀)
        if (currentDecoy(sim)) fired = false
        else sim.decoyId = m.id
        break
      case 'invincible':
        m.invincibleUntil = sim.tick + msToTicks(cfg, d.durationMs)
        break
      case 'giant':
        if (sim.tick < m.giantUntil) fired = false
        else {
          m.giantUntil = sim.tick + msToTicks(cfg, d.durationMs)
          m.giantBaseMax = m.maxHp
          m.hp = Math.floor((m.hp * GIANT_MUL_BP) / 10_000)
          m.maxHp = Math.floor((m.maxHp * GIANT_MUL_BP) / 10_000)
        }
        break
      case 'fullHeal':
        m.hp = m.maxHp
        break
      case 'groupHeal':
        for (const o of sim.monsters) if (o.hp > 0) o.hp = Math.min(o.maxHp, o.hp + applyBp(o.maxHp, GROUP_HEAL_BP))
        break
      case 'haste':
        m.hasteUntil = sim.tick + msToTicks(cfg, d.durationMs)
        break
      case 'blink': {
        // 출구 바로 앞 칸 가운데까지만 (순간이동으로 바로 목숨이 깎이지 않게)
        // 출구 바로 앞 칸 가운데까지만 (출구 칸 가운데 = 사라지는 곳)
        const to = Math.min(m.dist + BLINK_CELLS * CELL, map.length - CELL)
        if (to <= m.dist) fired = false
        else m.dist = m.prevDist = to
        break
      }
      case 'groupBlink': {
        // 맞은 슬라임 칸 앞뒤 GROUP_BLINK_REACH 칸의 슬라임 모두 (2026-12-23). 같이 옮겨진 슬라임은 GROUP_BLINK_LOCK_MS 동안 이 기술을 못 씀.
        // 출구 바로 앞 칸 가운데까지만, 한 마리도 못 나아가면 안 씀
        const at = pathIndexAt(map, m.dist)
        fired = false
        for (const o of sim.monsters) {
          if (o.hp <= 0 || Math.abs(pathIndexAt(map, o.dist) - at) > GROUP_BLINK_REACH) continue
          const to = Math.min(o.dist + BLINK_CELLS * CELL, map.length - CELL)
          if (to <= o.dist) continue
          o.dist = o.prevDist = to
          if (o !== m) o.abilityReadyAt.groupBlink = Math.max(o.abilityReadyAt.groupBlink ?? 0, sim.tick + msToTicks(cfg, GROUP_BLINK_LOCK_MS))
          fired = true
        }
        break
      }
      case 'freeze': {
        const mc = map.path[pathIndexAt(map, m.dist)]!
        const immune = msToTicks(cfg, FREEZE_IMMUNE_MS)
        // 스노우맨(chill) 병사는 얼림에 안 걸림 — 자기만 (2026-12-05 사용자)
        const targets = sim.units.filter((x) => sim.tick >= x.frozenUntil + immune && inRange(mc, x.cell, 1, 'square') && !unitAbilities(x.inst).some((a) => a.kind === 'chill'))
        if (!targets.length) fired = false
        const until = sim.tick + msToTicks(cfg, d.durationMs)
        // 연대책임 (2026-12-01 사용자): 발동하면 3×3 안 병사 모두 얼음 (저항은 발동 때 한 번만)
        for (const x of targets) {
          x.frozenUntil = until
          hitIds.push(x.inst.id)
        }
        break
      }
      case 'scatter': {
        const free = freeSlots(sim)
        if (!free.length) fired = false
        else {
          u.cell = free[sim.rng.int(free.length)]!
          hitIds.push(u.inst.id)
        }
        break
      }
      case 'bigScatter': {
        // 때린 병사 둘레 3×3(자기 포함) 병사 + 알파벳 병사를 빈칸으로 (2026-12-20). 빈칸은 한 칸씩 꺼내 줘서 겹치지 않음, 모자라면 남은 쪽은 제자리
        const center = { ...u.cell }
        const free = freeSlots(sim)
        if (!free.length) {
          fired = false
          break
        }
        for (const x of sim.units) {
          if (!free.length) break
          if (!inRange(center, x.cell, 1, 'square')) continue
          x.cell = free.splice(sim.rng.int(free.length), 1)[0]!
          hitIds.push(x.inst.id)
        }
        sim.structureCells.forEach((c, i) => {
          if (!free.length || !inRange(center, c, 1, 'square')) return
          sim.structureCells[i] = free.splice(sim.rng.int(free.length), 1)[0]!
        })
        break
      }
      case 'letterOff':
        // 때린 사령관의 알파벳 끄기 (2026-12-20). 글자 없는 병사면 안 터짐 (쿨 안 씀)
        if (!unitLetter(u.inst)) fired = false
        else {
          u.letterOffUntil = sim.tick + msToTicks(cfg, d.durationMs)
          hitIds.push(u.inst.id)
        }
        break
      case 'whiten':
        u.whiteUntil = sim.tick + msToTicks(cfg, d.durationMs)
        hitIds.push(u.inst.id)
        break
      case 'weaken':
        u.weakenedUntil = sim.tick + msToTicks(cfg, d.durationMs)
        hitIds.push(u.inst.id)
        break
      case 'armorUp':
        m.armorUpUntil = sim.tick + msToTicks(cfg, d.durationMs)
        break
      case 'seal':
        u.sealedUntil = sim.tick + msToTicks(cfg, d.durationMs)
        hitIds.push(u.inst.id)
        break
      case 'agiSteal': {
        // 캐릭 민첩을 1로, 뺏은 만큼(지금 민첩 − 1) 몬스터 민첩에 +
        const until = sim.tick + msToTicks(cfg, d.durationMs)
        m.stolenAgi = Math.max(0, Math.floor(unitStatsNow(sim, u).agility) - 1)
        m.stolenUntil = until
        u.agiStolenUntil = until
        hitIds.push(u.inst.id)
        break
      }
      case 'absorb':
        m.absorbUntil = sim.tick + msToTicks(cfg, d.durationMs)
        break
      case 'siren':
        m.sirenUntil = sim.tick + msToTicks(cfg, d.durationMs)
        break
      case 'safeZone': {
        const at = pathIndexAt(map, m.dist)
        if (at <= 0 || at >= map.path.length - 1 || sim.safeZones.length - sim.campZones.length >= SAFE_ZONE_MAX || sim.safeZones.includes(at)) fired = false
        else sim.safeZones.push(at)
        break
      }
      case 'selfCleanse': {
        // 자기에게 걸린 것만: 스턴·빙결·잠·감속(스노우맨)·맹독·최면(뒤로 가기)·표적. 걸린 게 없으면 안 씀 (쿨타임도 안 씀)
        const has = sim.tick < m.stunnedUntil || sim.tick < m.iceUntil || sim.tick < m.sleepUntil || sim.tick < m.chillUntil || sim.tick < m.brokenUntil || sim.tick < m.cursedUntil || m.poisonDmg > 0 || m.hypnoLeft > 0 || sim.units.some((x) => x.markId === m.id)
        if (!has) {
          fired = false
          break
        }
        m.stunnedUntil = 0
        m.iceUntil = 0
        m.sleepUntil = 0
        m.chillUntil = 0
        m.chillBp = 0
        m.poisonDmg = 0
        m.hypnoLeft = 0
        m.brokenUntil = 0
        m.cursedUntil = 0
        for (const x of sim.units) if (x.markId === m.id) x.markId = 0
        break
      }
      case 'cleanse': {
        // 걸린 것이 하나도 없으면 안 씀
        const has = sim.monsters.some((o) => o.hp > 0 && (sim.tick < o.stunnedUntil || sim.tick < o.iceUntil || sim.tick < o.sleepUntil || sim.tick < o.chillUntil || sim.tick < o.brokenUntil || sim.tick < o.cursedUntil || o.poisonDmg > 0 || o.hypnoLeft > 0)) || sim.units.some((x) => x.markId)
        if (!has) {
          fired = false
          break
        }
        for (const o of sim.monsters) {
          o.stunnedUntil = 0
          o.iceUntil = 0
          o.sleepUntil = 0
          o.chillUntil = 0
          o.chillBp = 0
          o.poisonDmg = 0
          o.hypnoLeft = 0
          o.brokenUntil = 0
          o.cursedUntil = 0
        }
        for (const x of sim.units) x.markId = 0
        break
      }
      case 'banana': {
        // 길의 빈 칸 중 무작위 (출발·도착 칸 · 바나나 · 장애물 칸 제외, 2026-11-30 사용자). 한 판 최대 BANANA_MAX 개, 빈 칸이 없으면 안 씀
        if (sim.bananas.length >= BANANA_MAX) {
          fired = false
          break
        }
        const free: number[] = []
        for (let i = 1; i < map.path.length - 1; i++) if (!sim.bananas.includes(i) && !sim.obstacles.some((o) => o.index === i)) free.push(i)
        if (!free.length) fired = false
        else sim.bananas.push(free[sim.rng.int(free.length)]!)
        break
      }
      case 'portal': {
        // 지금 칸 → PORTAL_CELLS 칸 앞 (출구 칸 바로 앞까지만). 같은 입구가 이미 있거나 앞으로 못 가거나 한 판 portalMaxAt(탄) 개를 채웠으면 안 씀 (횟수도 안 씀)
        const from = pathIndexAt(map, m.dist)
        const to = Math.min(from + PORTAL_CELLS, map.path.length - 2)
        if (to <= from || sim.portals.length >= portalMaxAt(sim.stage.stage) || sim.portals.some((p) => p.from === from)) fired = false
        else sim.portals.push({ from, to })
        break
      }
      case 'split': {
        // 지금 체력을 반씩. 나온 쪽은 같은 종류·같은 자리, 능력 없음 (다시 분열 안 함)
        if (m.hp < 2) {
          fired = false
          break
        }
        const half = Math.floor(m.hp / 2)
        m.hp -= half
        const clone = makeMonster(sim, m.type, { ...m.spec, abilities: [] }, half, m.maxHp, m.speed, m.dist)
        clone.isClone = true
        sim.monsters.push(clone)
        break
      }
    }
    if (!fired) continue
    if (d.cooldownMs) m.abilityReadyAt[kind] = sim.tick + msToTicks(cfg, d.cooldownMs)
    if (d.uses) m.abilityUsed[kind] = (m.abilityUsed[kind] ?? 0) + 1
    sim.events.push({ type: 'mskill', kind, monsterId: m.id, dist: m.dist, unitIds: hitIds, dodgedIds })
  }
}

const isMineCell = (sim: WaveSim, i: number) => sim.obstacles.some((o) => o.index === i && o.kind === 'mine')
/** 지뢰를 놓을 수 있는 길 칸: 출발·도착 칸 빼고, 철조망·공사중·지뢰·검문·위험지역·바나나·차원이동 통로 입구/출구가 없는 칸 (2026-12-19 사용자) */
function mineFreeCells(sim: WaveSim): number[] {
  const free: number[] = []
  for (let i = 1; i < sim.map.path.length - 1; i++) {
    if (sim.obstacles.some((o) => o.index === i) || sim.checkpoints.includes(i) || sim.dangers.includes(i) || sim.bananas.includes(i) || sim.portals.some((p) => p.from === i || p.to === i)) continue
    free.push(i)
  }
  return free
}

/** 지금 켜진 단어: 글자 끄기(2026-12-20)에 걸린 사령관이 있으면 그 글자를 빼고 다시 셈, 없으면 판 시작 때 정한 그대로 */
export function wordsNow(sim: WaveSim): WordKind[] {
  if (!sim.words.length || !sim.units.some((x) => sim.tick < x.letterOffUntil)) return sim.words
  return deployedWords(sim.units.filter((x) => sim.tick >= x.letterOffUntil).map((x) => x.inst), sim.structureLetters).filter((w) => !REWARD_WORDS.includes(w))
}

/** 특수능력 발동 판정 (공격할 때, 빗나가도). 쿨타임·판당 1회 반영 (총사령관 10렙+ 2번 슬롯 독립 쿨타임) */
function rollProc(sim: WaveSim, u: SimUnit, target: Monster, slot: 1 | 2 = 1): Ability | null {
  const a = slot === 2 ? u.inst.ability2 : u.inst.ability
  const readyAt = slot === 2 ? u.ability2ReadyAt : u.abilityReadyAt
  if (!a || sim.tick < readyAt || sim.tick < u.sealedUntil || a.chanceBp <= 0) return null
  // 스턴(무쿨): 이미 기절 중이거나 풀린 뒤 1초 면역 중인 대상엔 발동 판정 자체를 생략 (허탕 노란 원·효과음 스팸 방지)
  if (a.kind === 'stun' && (sim.tick < target.stunnedUntil || sim.tick < target.stunImmuneUntil)) return null
  // 넉백: 밀리는 동안은 또 안 밀림 (판정도 생략)
  if (a.kind === 'knockback' && target.knockTicks > 0) return null
  if (a.kind === 'obstacle') {
    const cap = a.obstacle === 'slow' ? SWAMP_MAX : SPIKE_MAX
    if (u.obstacleUsed || sim.obstacles.filter((o) => o.kind === a.obstacle).length >= cap) return null
  }
  if (a.kind === 'mine' && (u.mineUsed || sim.obstacles.filter((o) => o.kind === 'mine').length >= MINE_MAX || !mineFreeCells(sim).length)) return null
  if (a.kind === 'construction' && (u.constructionUsed || sim.obstacles.filter((o) => o.kind === 'slow').length >= SWAMP_MAX)) return null
  if (a.kind === 'danger' && (u.dangerUsed || sim.dangers.length >= DANGER_MAX)) return null
  if (a.kind === 'checkpoint' && (u.checkpointUsed || sim.checkpoints.length >= CHECKPOINT_MAX)) return null
  // 표적: 찍어 둔 슬라임이 살아 있는 동안은 다시 안 걸림
  if (a.kind === 'mark' && u.markId && sim.monsters.some((m) => m.id === u.markId && m.hp > 0)) return null
  // 시험용 확률 100% 여도 난수는 똑같이 한 번 씀 (켜고 끄는 것 말고는 결과 흐름이 같게)
  if (sim.rng.int(BP) >= (sim.cfg.forceProc ? BP : a.chanceBp)) return null
  const cd =
    a.kind === 'frenzy'
      ? a.cooldownMs
      : a.kind === 'teamLevel'
        ? (a.cooldownMs ?? (a.stat === 'all' ? 8000 : 12_000))
        : a.kind === 'recall'
          ? (a.cooldownMs ?? 18_000)
          : a.kind === 'iceTile'
            ? (a.cooldownMs ?? 3000)
            : ABILITY_COOLDOWN_MS[a.kind]
  if (cd) {
    const nextReady = sim.tick + msToTicks(sim.cfg, cd)
    if (slot === 2) u.ability2ReadyAt = nextReady
    else u.abilityReadyAt = nextReady
  }
  return a
}

const cellOfMonster = (sim: WaveSim, m: Monster) => sim.map.path[pathIndexAt(sim.map, m.dist)]!

/** 넉백을 걸 수 있나: 살아 있고, 이미 밀리는 중이 아니고, 출발점이 아님 */
const canKnock = (sim: WaveSim, m: Monster) => m.hp > 0 && m.knockTicks <= 0 && m.dist > 0 && !isInvincible(sim, m)
/** 넉백 시작 (2026-12-24 사용자): 왕은 늘 KNOCK_BOSS_CELLS 칸 · 천천히. 출발지보다 뒤로는 안 감 */
function startKnock(sim: WaveSim, u: SimUnit, m: Monster, cells: number, via: 'ability' | 'word') {
  const boss = m.spec.id === 'boss'
  m.knockLeft = Math.min((boss ? KNOCK_BOSS_CELLS : cells) * CELL, m.dist)
  m.knockTicks = msToTicks(sim.cfg, boss ? KNOCK_MS.boss : cells >= 2 ? KNOCK_MS[2] : KNOCK_MS[1])
  sim.events.push({ type: 'knock', via, unitId: u.inst.id, monsterId: m.id, dist: m.dist, length: m.knockLeft, ticks: m.knockTicks })
}

/** 캐릭 특수능력 효과 (명중 판정 뒤). crit 은 피해 계산에서 이미 반영 */
function applyUnitAbility(sim: WaveSim, u: SimUnit, target: Monster, proc: Ability, atk: number): boolean {
  const { cfg, map } = sim
  // 실제로 걸렸나 (2026-12-12 사용자: 병사 위 노란 원은 걸렸을 때만 — 화면용, 판 결과와 무관)
  let ok = false
  const ev0 = sim.events.length
  const hitSince = () => sim.events.slice(ev0).some((e) => e.type === 'hit' && e.unitId === u.inst.id)
  const blocked = (k: AbilityKind) => target.spec.immunities.includes(k) || isInvincible(sim, target)
  // 저항: 걸릴 수 있는 상태일 때만 굴림 (마지막에 호출). 1~160탄 = 20 / (20 + 몬스터 민첩), 161탄~ 무한은 분자도 같은 탄 배수(stageSkillPower)
  const lands = (m: Monster = target) => {
    if (sim.rng.int(BP) < agilityChanceBp(sim.skillPower, monsterAgility(sim, m))) return true
    sim.events.push({ type: 'resist', unitId: u.inst.id, monsterId: m.id, dist: m.dist, kind: proc.kind })
    return false
  }
  switch (proc.kind) {
    case 'stun':
      if (!blocked('stun') && target.hp > 0 && sim.tick >= target.stunImmuneUntil && sim.tick >= target.stunnedUntil && lands()) {
        if (reflects(sim, u, target, 'stun', proc.durationMs)) break
        target.stunnedUntil = sim.tick + msToTicks(cfg, proc.durationMs)
        target.stunImmuneUntil = target.stunnedUntil + msToTicks(cfg, STUN_IMMUNE_MS)
        ok = true
      }
      break
    case 'chill':
      // 감속 (spec 26): 센 쪽 하나 · 시간은 새로
      if (!blocked('chill') && target.hp > 0 && lands()) {
        if (sim.tick >= target.chillUntil || proc.slowBp >= target.chillBp) target.chillBp = proc.slowBp
        target.chillUntil = sim.tick + msToTicks(cfg, CHILL_MS)
        sim.events.push({ type: 'chill', monsterId: target.id, dist: target.dist })
        ok = true
      }
      break
    case 'splash': {
      // 맞힌 자리(대상 칸) 중심 5×5의 다른 몬스터 (명중 판정 없음)
      const tc = cellOfMonster(sim, target)
      for (const m of sim.monsters) {
        if (m === target || m.hp <= 0 || m.spec.immunities.includes('splash')) continue
        if (inRange(tc, cellOfMonster(sim, m), SPLASH_RADIUS, 'square')) damage(sim, u, m, atk, false, true)
      }
      ok = hitSince()
      break
    }
    case 'recall':
      if (!blocked('recall') && target.hp > 0 && lands()) {
        target.dist = 0
        target.prevDist = 0
        target.knockLeft = target.knockTicks = 0
        ok = true
      }
      break
    case 'obstacle': {
      // count 개(1/2)를 서로 다른 빈 칸에 (출발·도착 칸 제외, 칸 중첩 없음)
      for (let c = 0; c < (proc.count ?? 1); c++) {
        const free: number[] = []
        for (let i = 1; i < map.path.length - 1; i++) if (!sim.obstacles.some((o) => o.index === i)) free.push(i)
        if (!free.length) break
        // 철조망은 판 전체 최대 SPIKE_MAX 개 (2026-12-02)
        if (proc.obstacle === 'damage' && sim.obstacles.filter((o) => o.kind === 'damage').length >= SPIKE_MAX) break
        // 구 저장 늪 호환: 최대 SWAMP_MAX 개
        if (proc.obstacle === 'slow' && sim.obstacles.filter((o) => o.kind === 'slow').length >= SWAMP_MAX) break
        const index = free[sim.rng.int(free.length)]!
        sim.obstacles.push({ index, kind: proc.obstacle, amountBp: proc.amountBp, ownerId: u.inst.id })
        ok = true
      }
      u.obstacleUsed = true
      break
    }
    case 'construction': {
      // 공사중 (구 늪 분리): 출발·도착 칸 제외, 철조망과 같은 칸에 안 겹치게, 판 전체 최대 SWAMP_MAX 개
      for (let c = 0; c < proc.count; c++) {
        const free: number[] = []
        for (let i = 1; i < map.path.length - 1; i++) if (!sim.obstacles.some((o) => o.index === i)) free.push(i)
        if (!free.length || sim.obstacles.filter((o) => o.kind === 'slow').length >= SWAMP_MAX) break
        const index = free[sim.rng.int(free.length)]!
        sim.obstacles.push({ index, kind: 'slow', amountBp: proc.slowBp, ownerId: u.inst.id })
        ok = true
      }
      u.constructionUsed = true
      break
    }
    case 'mine': {
      // 지뢰 (2026-12-19 사용자): count 개를 다른 길 구조물과 안 겹치는 빈칸에, 판 전체 최대 MINE_MAX — 자리가 모자라면 들어가는 만큼만
      for (let c = 0; c < proc.count && sim.obstacles.filter((o) => o.kind === 'mine').length < MINE_MAX; c++) {
        const free = mineFreeCells(sim)
        if (!free.length) break
        sim.obstacles.push({ index: free[sim.rng.int(free.length)]!, kind: 'mine', amountBp: proc.amountBp, ownerId: u.inst.id })
        ok = true
      }
      u.mineUsed = true
      break
    }
    case 'danger': {
      // 길 무작위 빈칸 1칸 (출발·도착 칸 제외, 위험지역끼리만 안 겹침 — 가시·늪·바나나와는 겹쳐도 됨, 지뢰 칸은 피함 2026-12-19)
      const free: number[] = []
      for (let i = 1; i < map.path.length - 1; i++) if (!sim.dangers.includes(i) && !isMineCell(sim, i)) free.push(i)
      if (free.length && sim.dangers.length < DANGER_MAX) {
        sim.dangers.push(free[sim.rng.int(free.length)]!)
        ok = true
      }
      u.dangerUsed = true
      break
    }
    case 'checkpoint': {
      // 검문 (spec 25): 길 무작위 빈칸 count 개 (출발·도착 칸 제외, 표지판끼리만 안 겹침), 판 전체 최대 CHECKPOINT_MAX
      for (let c = 0; c < proc.count && sim.checkpoints.length < CHECKPOINT_MAX; c++) {
        const free: number[] = []
        for (let i = 1; i < map.path.length - 1; i++) if (!sim.checkpoints.includes(i) && !isMineCell(sim, i)) free.push(i)
        if (!free.length) break
        sim.checkpoints.push(free[sim.rng.int(free.length)]!)
        ok = true
      }
      u.checkpointUsed = true
      break
    }
    case 'allAttack':
      // 맵 위 다른 몬스터 전부 (광역공격처럼 명중 판정 없음, 몬스터 능력 판정은 원래 대상만)
      for (const m of sim.monsters) {
        if (m === target || m.hp <= 0 || m.spec.immunities.includes('allAttack')) continue
        damage(sim, u, m, atk, false, true, true)
      }
      ok = hitSince()
      break
    case 'knockback':
      if (canKnock(sim, target) && !blocked('knockback') && lands()) {
        startKnock(sim, u, target, proc.cells, 'ability')
        ok = true
      }
      break
    case 'hypnosis':
      // 몬스터당 한 번. 출발지보다 뒤로는 안 감
      if (!blocked('hypnosis') && !target.hypnotized && target.hp > 0 && lands()) {
        target.hypnotized = true
        target.hypnoLeft = Math.min(HYPNOSIS_CELLS * CELL, target.dist)
        ok = true
      }
      break
    case 'frenzy':
      u.frenzyUntil = sim.tick + msToTicks(cfg, FRENZY_MS)
      ok = true
      break
    case 'shock':
      // 감전 (2026-12-11 사용자): 평타와 따로 지금 체력의 % (방어 무시 · 저항 굴림 없음 · 왕도). 무적·안전공간이면 안 들어감
      if (target.hp > 0 && !blocked('shock') && !inSafeZone(sim, target)) {
        const amount = Math.max(1, Math.floor((target.hp * proc.pctBp) / 10_000))
        if (hurt(sim, target, amount)) {
          noteHit(sim, u, target)
          sim.events.push({ type: 'shock', unitId: u.inst.id, monsterId: target.id, dist: target.dist, amount })
        }
        ok = true
      }
      break
    case 'poison':
      // 빗나가도 걸림 (다른 특수능력과 같음). 이미 걸렸으면 그대로 (중첩 없음)
      if (!blocked('poison') && target.poisonDmg === 0 && target.hp > 0 && lands()) {
        target.poisonDmg = Math.max(1, applyBp(atk, proc.pctBp))
        ok = true
      }
      break
    case 'instakill':
      // 왕에겐 안 통함 (2026-11-28)
      if (target.hp <= 0) break
      if (target.spec.id === 'boss') sim.events.push({ type: 'immune', unitId: u.inst.id, monsterId: target.id, dist: target.dist, kind: 'instakill' })
      else if (!blocked('instakill') && lands()) {
        target.hp = 0
        noteHit(sim, u, target)
        sim.events.push({ type: 'instakill', monsterId: target.id, dist: target.dist })
        ok = true
      }
      break
    case 'iceTile': {
      // 때린 몬스터가 있는 길 1칸의 몬스터 모두 멈춤. 스턴과 같은 규칙 (스턴 중·면역 중이면 안 걸림)
      const idx = pathIndexAt(map, target.dist)
      for (const m of sim.monsters) {
        if (m.hp <= 0 || pathIndexAt(map, m.dist) !== idx || m.spec.immunities.includes('iceTile') || isInvincible(sim, m) || inSafeZone(sim, m)) continue
        if (sim.tick < m.stunImmuneUntil || sim.tick < m.stunnedUntil || !lands(m)) continue
        if (reflects(sim, u, m, 'iceTile', ICE_TILE_MS)) continue
        m.stunnedUntil = m.iceUntil = sim.tick + msToTicks(cfg, ICE_TILE_MS)
        m.stunImmuneUntil = m.stunnedUntil + msToTicks(cfg, STUN_IMMUNE_MS)
        ok = true
      }
      break
    }
    case 'lullaby':
      // 판 위 몬스터 모두 잠듦 (왕 포함, 저항 없음 — 면역만)
      for (const m of sim.monsters) {
        // 헤드셋 슬라임은 안 걸림 (2026-11-29)
        if (m.hp <= 0 || m.spec.immunities.includes('lullaby') || m.spec.abilities.includes('headset') || isInvincible(sim, m) || inSafeZone(sim, m)) continue // 저항 없음 (2026-11-29: 거의 안 자서 뺌)
        m.sleepUntil = sim.tick + msToTicks(cfg, LULLABY_MS)
        m.sleepHits = 0
        ok = true
      }
      break
    case 'pierce': {
      // 레이저가 지나가는 길 칸 전부 (map.ts pierceLine, 2026-12-02)
      const line = new Set(pierceLine(map, u.cell, cellOfMonster(sim, target)).map((c) => c.y * 1000 + c.x))
      const st = unitStatsNow(sim, u)
      const weak = sim.tick < u.weakenedUntil
      for (const m of sim.monsters) {
        if (m === target || m.hp <= 0 || m.spec.immunities.includes('pierce')) continue
        const c = cellOfMonster(sim, m)
        if (!line.has(c.y * 1000 + c.x)) continue
        // 슬라임마다 명중 판정 (평타와 같은 규칙, 약화 중이면 절반)
        const hitBp = agilityChanceBp(st.agility, monsterAgility(sim, m))
        if (sim.rng.int(BP) < (weak ? Math.floor(hitBp / 2) : hitBp) || inDanger(sim, m)) damage(sim, u, m, atk, false, true)
      }
      ok = hitSince()
      break
    }
    case 'multishot': {
      // 사거리 안 다른 슬라임: 출구에 가까운 순으로 (count − 1) 마리, 마리마다 명중 판정 (2026-11-29 spec 18)
      const st = unitStatsNow(sim, u)
      const weak = sim.tick < u.weakenedUntil
      const others = sim.monsters
        .filter((m) => m !== target && m.hp > 0 && !inSafeZone(sim, m) && !m.spec.immunities.includes('multishot') && reaches(sim, u, cellOfMonster(sim, m), st.range))
        .sort((a, b) => b.dist - a.dist || a.id - b.id)
        .slice(0, Math.max(0, proc.count - 1))
      for (const m of others) {
        const hitBp = agilityChanceBp(st.agility, monsterAgility(sim, m))
        if (sim.rng.int(BP) < (weak ? Math.floor(hitBp / 2) : hitBp) || inDanger(sim, m)) damage(sim, u, m, atk, false, true)
        else sim.events.push({ type: 'miss', unitId: u.inst.id, monsterId: m.id, dist: m.dist })
      }
      ok = hitSince()
      break
    }
    case 'mark':
      if (!target.spec.immunities.includes('mark') && target.hp > 0) {
        u.markId = target.id
        ok = true
      }
      break
    case 'agiCopy':
      u.agiCopy = Math.floor(monsterAgility(sim, target))
      u.agiCopyUntil = sim.tick + msToTicks(cfg, AGI_COPY_MS)
      ok = true
      break
    case 'teamLevel':
      sim.levelBuffs.push({ stat: 'all', level: proc.level, until: sim.tick + msToTicks(cfg, TEAM_LEVEL_MS) })
      ok = true
      break
    case 'crit':
      // 2배 데미지: 평타가 실제로 들어갔을 때 (빗나감 · 무적 · 안전공간이면 아님)
      ok = sim.events.some((e) => e.type === 'hit' && e.unitId === u.inst.id && e.monsterId === target.id && e.crit && !e.splash)
      break
    case 'random':
      break
    case 'armorBreak':
      // 갑옷 부수기 (2026-12-15): 센 쪽 하나 · 시간은 새로 (슬라임 민첩 저항, 무적이면 안 걸림)
      if (!blocked('armorBreak') && target.hp > 0 && lands()) {
        if (sim.tick >= target.brokenUntil || proc.amountBp >= target.brokenBp) target.brokenBp = proc.amountBp
        target.brokenUntil = sim.tick + msToTicks(cfg, ARMOR_BREAK_MS)
        ok = true
      }
      break
    case 'curse':
      // 약점 노출 (2026-12-15): 센 쪽 하나 · 시간은 새로 (슬라임 민첩 저항, 무적이면 안 걸림)
      if (!blocked('curse') && target.hp > 0 && lands()) {
        if (sim.tick >= target.cursedUntil || proc.mulBp >= target.curseBp) target.curseBp = proc.mulBp
        target.cursedUntil = sim.tick + msToTicks(cfg, CURSE_MS)
        ok = true
      }
      break
  }
  return ok
}

/**
 * 반사 (2026-12-15): 병사의 스턴·빙결이 반사 슬라임 m 에 걸리려 할 때 판정. true = 슬라임에는 안 걸림.
 * 확률은 다른 슬라임 기술처럼 탄 따라 오름 → 병사 저항으로 한 번 깎음(막으면 둘 다 안 걸림) → 병사가 같은 시간 멈춤
 */
function reflects(sim: WaveSim, u: SimUnit, m: Monster, kind: 'stun' | 'iceTile', ms: number): boolean {
  if (!m.spec.abilities.includes('reflect')) return false
  if (sim.rng.int(BP) >= monsterSkillChanceBp(MONSTER_ABILITIES.reflect.chanceBp, sim.stage.stage)) return false
  const resisted = sim.rng.int(BP) < resistCutBp(unitStatsNow(sim, u).resist, sim.stage.stage, sim.skillPower)
  if (!resisted) u.frozenUntil = Math.max(u.frozenUntil, sim.tick + msToTicks(sim.cfg, ms))
  sim.events.push({ type: 'reflect', kind, unitId: u.inst.id, monsterId: m.id, dist: m.dist, resisted })
  return true
}

/** 부활 · 강한 부활 (2026-12-15): 체력이 0 이하가 된 슬라임마다 한 번만 굴림 (강한 부활 먼저). 걸린 상태이상은 모두 풀림 */
function tryRevive(sim: WaveSim, m: Monster) {
  if (m.reviveRolled) return
  const kinds = (['bigRevive', 'revive'] as const).filter((k) => m.spec.abilities.includes(k))
  if (!kinds.length) return
  m.reviveRolled = true
  for (const kind of kinds) {
    if (sim.rng.int(BP) >= MONSTER_ABILITIES[kind].chanceBp) continue
    m.hp = Math.max(1, Math.floor((m.maxHp * (kind === 'bigRevive' ? BIG_REVIVE_HP_BP : REVIVE_HP_BP)) / 10_000))
    m.stunnedUntil = m.iceUntil = m.sleepUntil = m.chillUntil = m.brokenUntil = m.cursedUntil = 0
    m.chillBp = m.poisonDmg = m.hypnoLeft = m.knockLeft = m.knockTicks = 0
    m.killerId = ''
    m.blastHitAt = {}
    sim.events.push({ type: 'revive', kind, monsterId: m.id, dist: m.dist })
    return
  }
}

/** 확인사살 · 단어 EXPLODE (2026-12-23). 이번 틱에 죽은 슬라임만 터지고, 그 폭발로 죽은 슬라임은 다시 안 터짐 */
function explodeDead(sim: WaveSim) {
  const dead = sim.monsters.filter((m) => m.hp <= 0)
  if (!dead.length) return
  const window = msToTicks(sim.cfg, BLAST_WINDOW_MS)
  const words = wordsNow(sim)
  const boom = (m: Monster, unitId: string, via: 'ability' | 'word', radius: number, pctBp: number) => {
    const c = cellOfMonster(sim, m)
    const hits: { monsterId: number; dist: number; amount: number }[] = []
    for (const x of sim.monsters) {
      if (x.hp <= 0 || isInvincible(sim, x) || inSafeZone(sim, x) || !inRange(c, cellOfMonster(sim, x), radius, 'square')) continue
      const dmg = Math.max(1, applyBp(x.maxHp, pctBp))
      if (hurt(sim, x, dmg)) hits.push({ monsterId: x.id, dist: x.dist, amount: dmg })
    }
    sim.events.push({ type: 'blast', via, unitId, monsterId: m.id, dist: m.dist, radius, hits })
  }
  for (const m of dead) {
    for (const u of sim.units) {
      const at = m.blastHitAt[u.inst.id]
      if (at === undefined || sim.tick - at > window) continue
      for (const a of unitAbilities(u.inst)) if (a.kind === 'blast') boom(m, u.inst.id, 'ability', a.radius, a.pctBp)
    }
    if (m.killerId && words.includes('EXPLODE')) boom(m, m.killerId, 'word', WORD_EXPLODE_RADIUS, WORD_EXPLODE_BP)
  }
  // 폭발로 죽은 슬라임도 부활은 굴림
  for (const m of sim.monsters) if (m.hp <= 0 && !dead.includes(m)) tryRevive(sim, m)
}

/** 거대화 끝: 남은 체력 ÷ 배율, 최대 체력은 원래대로 */
function endGiant(m: Monster) {
  m.giantUntil = 0
  m.hp = Math.max(1, Math.floor((m.hp * 10_000) / GIANT_MUL_BP))
  m.maxHp = m.giantBaseMax
}

/** CANCEL: 슬라임 자기 몸의 기술 버프를 모두 끝냄. 지운 게 있으면 true */
function cancelBuffs(sim: WaveSim, m: Monster): boolean {
  const t = sim.tick
  const any =
    t < m.invincibleUntil || t < m.absorbUntil || t < m.hasteUntil || t < m.sirenUntil || t < m.armorUpUntil || t < m.stolenUntil || m.bananaLeft > 0 || t < m.giantUntil || sim.decoyId === m.id
  if (!any) return false
  m.invincibleUntil = Math.min(m.invincibleUntil, t)
  m.absorbUntil = Math.min(m.absorbUntil, t)
  m.hasteUntil = Math.min(m.hasteUntil, t)
  m.sirenUntil = Math.min(m.sirenUntil, t)
  m.armorUpUntil = Math.min(m.armorUpUntil, t)
  if (t < m.stolenUntil) {
    m.stolenUntil = t
    m.stolenAgi = 0
  }
  m.bananaLeft = 0
  if (t < m.giantUntil) endGiant(m)
  if (sim.decoyId === m.id) sim.decoyId = 0
  return true
}

/** 단어 버프 효과 (CRITICAL 은 피해 계산에서, SEAL 은 슬라임 기술 판정에서 처리) */
function applyWords(sim: WaveSim, u: SimUnit, target: Monster, words: readonly WordKind[], atk: number) {
  if (words.includes('SPLASH')) {
    // 맞힌 슬라임 둘레 3×3 의 다른 슬라임: 공격력 × 50% − 방어력 (조삼모사와 같은 방식, 명중 판정 없음)
    const tc = cellOfMonster(sim, target)
    for (const m of sim.monsters) {
      if (m === target || m.hp <= 0 || m.spec.immunities.includes('splash')) continue
      if (inRange(tc, cellOfMonster(sim, m), WORD_SPLASH_RADIUS, 'square')) damage(sim, u, m, atk, false, true, undefined, WORD_SPLASH_BP)
    }
  }
  if (words.includes('THRU')) {
    // 관통 특수능력과 같은 레이저 (map.ts pierceLine): 지나가는 칸의 다른 슬라임에 공격력 × 50% − 방어력, 슬라임마다 명중 판정 (2026-12-15 사용자)
    const line = new Set(pierceLine(sim.map, u.cell, cellOfMonster(sim, target)).map((c) => c.y * 1000 + c.x))
    const st = unitStatsNow(sim, u)
    const weak = sim.tick < u.weakenedUntil
    for (const m of sim.monsters) {
      if (m === target || m.hp <= 0 || m.spec.immunities.includes('pierce')) continue
      const c = cellOfMonster(sim, m)
      if (!line.has(c.y * 1000 + c.x)) continue
      const hitBp = agilityChanceBp(st.agility, monsterAgility(sim, m))
      if (sim.rng.int(BP) < (weak ? Math.floor(hitBp / 2) : hitBp) || inDanger(sim, m)) damage(sim, u, m, atk, false, true, undefined, WORD_THRU_BP)
    }
  }
  if (words.includes('CANCEL') && target.hp > 0 && cancelBuffs(sim, target)) {
    // 지운 게 있을 때만 표시 (허탕은 조용히). 왕도 통함 (2026-12-11 사용자)
    sim.events.push({ type: 'word', word: 'CANCEL', unitId: u.inst.id, monsterId: target.id, dist: target.dist })
  }
  if (words.includes('CLEAN')) {
    // 때린 병사 둘레 3×3 아군(자기 포함)의 빙결 · 봉인 · 약화 · 민첩 뺏김 해제. 빙결은 지금부터 면역 시간이 흐름
    const cleaned: string[] = []
    for (const x of sim.units) {
      if (!inRange(u.cell, x.cell, WORD_CLEAN_RADIUS, 'square')) continue
      let any = false
      if (sim.tick < x.frozenUntil) {
        x.frozenUntil = sim.tick
        any = true
      }
      if (sim.tick < x.sealedUntil) {
        x.sealedUntil = sim.tick
        any = true
      }
      if (sim.tick < x.weakenedUntil) {
        x.weakenedUntil = sim.tick
        any = true
      }
      if (sim.tick < x.agiStolenUntil) {
        x.agiStolenUntil = sim.tick
        any = true
      }
      if (sim.tick < x.whiteUntil) {
        x.whiteUntil = sim.tick
        any = true
      }
      if (any) cleaned.push(x.inst.id)
    }
    // 풀린 병사가 있을 때만 표시 (허탕은 조용히)
    if (cleaned.length) sim.events.push({ type: 'word', word: 'CLEAN', unitId: u.inst.id, monsterId: target.id, dist: target.dist, unitIds: cleaned })
  }
  if (words.includes('COOLTIME')) {
    // 때린 병사 둘레 3×3 아군(자기 포함)의 남은 쿨타임 반으로 (2026-12-20 사용자). 사령관 2번 슬롯도 · 봉인·빙결 중에도
    const cut: string[] = []
    for (const x of sim.units) {
      if (!inRange(u.cell, x.cell, WORD_COOLTIME_RADIUS, 'square')) continue
      let any = false
      if (x.abilityReadyAt > sim.tick) {
        x.abilityReadyAt = sim.tick + Math.floor((x.abilityReadyAt - sim.tick) / 2)
        any = true
      }
      if (x.ability2ReadyAt > sim.tick) {
        x.ability2ReadyAt = sim.tick + Math.floor((x.ability2ReadyAt - sim.tick) / 2)
        any = true
      }
      if (any) cut.push(x.inst.id)
    }
    // 줄어든 병사가 있을 때만 표시 (허탕은 조용히)
    if (cut.length) sim.events.push({ type: 'word', word: 'COOLTIME', unitId: u.inst.id, monsterId: target.id, dist: target.dist, unitIds: cut })
  }
  if (words.includes('BUFF')) {
    // 때린 병사만 1초 (다시 걸리면 시간만 새로)
    u.wordBuffUntil = sim.tick + msToTicks(sim.cfg, WORD_BUFF_MS)
  }
  if (words.includes('COPY')) {
    // 회피 복사와 같은 칸: 맞힌 슬라임 회피를 3초 동안 명중률에 + (2026-12-11 사용자: 복사 중이면 수치가 같거나 높을 때만 덮어씀 — 값·3초 새로, 낮으면 그대로)
    const agi = Math.floor(monsterAgility(sim, target))
    if (sim.tick >= u.agiCopyUntil || agi >= u.agiCopy) {
      u.agiCopy = agi
      u.agiCopyUntil = sim.tick + msToTicks(sim.cfg, WORD_COPY_MS)
    }
  }
  if (words.includes('KNOCKBACK') && canKnock(sim, target)) {
    if (sim.rng.int(BP) < agilityChanceBp(sim.skillPower, monsterAgility(sim, target))) {
      sim.events.push({ type: 'word', word: 'KNOCKBACK', unitId: u.inst.id, monsterId: target.id, dist: target.dist })
      startKnock(sim, u, target, WORD_KNOCK_CELLS, 'word')
    } else sim.events.push({ type: 'resist', unitId: u.inst.id, monsterId: target.id, dist: target.dist, kind: 'knockback' })
  }
  // SLOW 는 버티면 여기서 끝나므로 맨 뒤에
  if (words.includes('SLOW') && target.hp > 0 && !isInvincible(sim, target)) {
    // 저항(2026-12-11 사용자): 특수능력과 같은 식 — 탄 기술위력 ÷ (기술위력 + 슬라임 민첩) 로 걸림, 버티면 "버팀!"
    if (sim.rng.int(BP) >= agilityChanceBp(sim.skillPower, monsterAgility(sim, target))) {
      sim.events.push({ type: 'resist', unitId: u.inst.id, monsterId: target.id, dist: target.dist, kind: 'chill' })
      return
    }
    sim.events.push({ type: 'word', word: 'SLOW', unitId: u.inst.id, monsterId: target.id, dist: target.dist })
    // 스노우맨 감속과 같은 칸을 씀: 센 쪽 하나, 시간은 늘리기만
    if (sim.tick >= target.chillUntil || WORD_SLOW_BP >= target.chillBp) target.chillBp = WORD_SLOW_BP
    target.chillUntil = Math.max(target.chillUntil, sim.tick + msToTicks(sim.cfg, WORD_SLOW_MS))
  }
}

/** 한 틱 진행 */
export function stepWave(sim: WaveSim) {
  sim.events = []
  if (sim.done) return
  const rescue = sim.rescue
  if (rescue && sim.tick >= rescue.until) {
    sim.rescue = undefined
    const amount = Math.floor(rescue.blocked / 5)
    if (amount > 0) {
      sim.events.push({ type: 'rescuePulse', monsterId: rescue.source.id, dist: rescue.source.dist })
      for (const ally of sim.monsters) {
        if (ally.hp <= 0) continue
        const heal = Math.min(amount, Math.max(0, ally.maxHp - ally.hp))
        if (heal <= 0) continue
        ally.hp += heal
        sim.events.push({ type: 'heal', monsterId: ally.id, dist: ally.dist, amount: heal, rescue: true })
      }
    }
  }
  const { cfg, map } = sim
  const cellOf = (m: Monster) => map.path[pathIndexAt(map, m.dist)]!
  const obstacleAt = (m: Monster) => {
    const i = pathIndexAt(map, m.dist)
    return sim.obstacles.find((o) => o.index === i) ?? null
  }

  // 출현
  while (sim.spawnIdx < sim.spawns.length && sim.spawns[sim.spawnIdx]!.tick <= sim.tick) {
    const s = sim.spawns[sim.spawnIdx++]!
    const spec = sim.stage.monsters[s.type]!
    const hp = Math.max(1, applyBp(spec.hp, cfg.monsterHpBp))
    const speed = Math.max(1, Math.floor((spec.speed * cfg.monsterSpeedBp) / BP / cfg.tickRate))
    sim.monsters.push(makeMonster(sim, s.type, spec, hp, hp, speed, 0))
  }

  // 이동 · 출구
  for (const m of sim.monsters) {
    m.prevDist = m.dist
    // 거대화 끝: 남은 체력 ÷ 배율, 최대 체력은 원래대로 (멈춰 있어도 시간은 감)
    if (m.giantUntil && sim.tick >= m.giantUntil) endGiant(m)
    if (m.knockTicks > 0) {
      // 넉백: 처음엔 빠르게, 끝으로 갈수록 느리게 (정수 계산 — 마지막 틱에 남은 거리를 모두 감). 멈춰 있어도(스턴·얼음) 밀림
      const n = m.knockTicks
      const back = Math.min(m.dist, Math.ceil((m.knockLeft * (2 * n - 1)) / (n * n)))
      m.dist -= back
      m.knockLeft -= back
      m.knockTicks = m.knockLeft > 0 && m.dist > 0 ? n - 1 : 0
      if (!m.knockTicks) m.knockLeft = 0
      continue
    }
    if (sim.tick < m.stunnedUntil || sim.tick < m.sleepUntil) continue
    const o = obstacleAt(m)
    // 늪: 그 늪 칸에 처음 들어갈 때 SWAMP_HIT_BP 확률로 굴려, 걸리면 그 칸에 있는 동안 느림 (2026-12-02 사용자 — 예전엔 무조건)
    if (o?.kind === 'slow' && !m.swampCaught.includes(o.index) && !m.swampMissed.includes(o.index)) {
      if (sim.rng.int(BP) < SWAMP_HIT_BP) m.swampCaught.push(o.index)
      else m.swampMissed.push(o.index)
    }
    const slow = o?.kind === 'slow' && m.swampCaught.includes(o.index) ? o.amountBp : 0
    const base0 = sim.tick < m.sirenUntil ? m.speed * SIREN_SPEED_MUL : sim.tick < m.hasteUntil ? m.speed * 2 : m.speed
    const base = sim.tick < m.giantUntil ? Math.floor((base0 * GIANT_MUL_BP) / 10_000) : base0
    // 바나나: 밟은 뒤 3칸 동안 1.5배 (질주·사이렌과 곱함)
    const speed = m.bananaLeft > 0 ? applyBp(base, BANANA_SPEED_BP) : base
    // 감속(spec 26)과 늪이 겹치면 센 쪽 하나
    const chill = sim.tick < m.chillUntil ? m.chillBp : 0
    const step0 = Math.max(1, speed - applyBp(speed, Math.max(slow, chill)))
    // 검문에 걸린 동안 속도 절반 (spec 25 — 멈춤과 같은 시간이라 지금은 멈춘 뒤엔 안 남지만, 시간을 따로 바꿀 때를 위해)
    const step = sim.tick < m.checkedUntil ? Math.max(1, Math.floor(step0 / 2)) : step0
    if (m.hypnoLeft > 0) {
      // 최면: 뒤로 걸어감 → 다 가면 다시 앞으로
      const back = Math.min(step, m.hypnoLeft, m.dist)
      m.dist -= back
      m.hypnoLeft = m.dist > 0 ? m.hypnoLeft - back : 0
      continue
    }
    m.dist += step
    if (m.bananaLeft > 0) m.bananaLeft = Math.max(0, m.bananaLeft - step)
    if (sim.bananas.length) {
      const ci = pathIndexAt(map, m.dist)
      if (ci !== m.bananaCell && sim.bananas.includes(ci)) {
        // 새 바나나를 밟음 → 전 효과는 없어지고 새로 3칸
        m.bananaLeft = BANANA_CELLS * CELL
        m.bananaCell = ci
      } else if (!sim.bananas.includes(ci)) m.bananaCell = -1
    }
    // 차원이동 통로: 입구 칸에 들어서면 출구 칸 가운데로 (앞으로 걸을 때만, 출구가 늘 앞이라 되돌아오지 않음)
    if (sim.portals.length) {
      const at = pathIndexAt(map, m.dist)
      const p = sim.portals.find((q) => q.from === at)
      if (p) m.dist = m.prevDist = p.to * CELL + CELL / 2
    }
    if (m.dist >= map.length) {
      m.hp = 0
      // 몬스터 한 마리 = 1. 단 왕(보스)은 통과하면 바로 실패 (2026-11-27)
      sim.lives -= 1
      if (m.spec.id === 'boss') {
        sim.lives = 0
        sim.bossLeaked = true
      }
      sim.leaked++
      sim.events.push({ type: 'leak', monsterId: m.id, lives: sim.lives })
    }
  }
  sim.monsters = sim.monsters.filter((m) => m.dist < map.length)

  // 구조물 점거 (2026-12-23 사용자): 길 위 구조물 칸에 처음 들어설 때마다 한 번 굴려 그 칸을 안전지대로 (구조물 효과보다 먼저 — 만든 슬라임도 보호됨)
  for (const m of sim.monsters) {
    if (!m.spec.abilities.includes('campZone') || sim.campZones.length >= CAMP_ZONE_MAX) continue
    const d = MONSTER_ABILITIES.campZone
    if (d.uses && (m.abilityUsed.campZone ?? 0) >= d.uses) continue
    const i = pathIndexAt(map, m.dist)
    if (m.campRolled.includes(i) || i <= 0 || i >= map.path.length - 1 || sim.safeZones.includes(i)) continue
    if (!sim.obstacles.some((o) => o.index === i) && !sim.checkpoints.includes(i) && !sim.dangers.includes(i)) continue
    m.campRolled.push(i)
    if (sim.rng.int(BP) >= monsterSkillChanceBp(d.chanceBp, sim.stage.stage)) continue
    sim.safeZones.push(i)
    sim.campZones.push(i)
    m.abilityUsed.campZone = (m.abilityUsed.campZone ?? 0) + 1
    sim.events.push({ type: 'mskill', kind: 'campZone', monsterId: m.id, dist: m.dist, unitIds: [], dodgedIds: [] })
  }

  // 가시 장애물: 처음 밟는 순간 한 번만 최대 체력의 % (방어 무시). 그 몬스터는 다시 밟아도 안 깎임 (2026-11-27)
  //   2026-12-02: 밟을 때 SPIKE_HIT_BP(80%) 확률로만 — 빗나가도 그 가시는 다시 안 굴림
  for (const m of sim.monsters) {
    const o = obstacleAt(m)
    if (o?.kind !== 'damage' || m.thornHit.includes(o.index) || inSafeZone(sim, m)) continue
    m.thornHit.push(o.index)
    if (isInvincible(sim, m)) continue
    if (sim.rng.int(10_000) >= SPIKE_HIT_BP) continue
    const dmg = Math.max(1, applyBp(m.maxHp, o.amountBp))
    if (hurt(sim, m, dmg)) sim.events.push({ type: 'thorn', monsterId: m.id, dist: m.dist, amount: dmg })
  }

  // 지뢰 (2026-12-19 사용자): 슬라임이 지뢰 칸을 처음 밟으면(지뢰마다 마리당 한 번 · 100%) 그 칸 둘레 3×3 슬라임 모두 최대 체력의 % (방어 무시 · 명중 없음 · 왕 포함 · 무적 제외).
  //   지뢰는 안 없어짐 — 뭉친 슬라임이 차례로 밟으면 그만큼 여러 번 터짐. 안전공간 안에서 밟으면 안 터짐(철조망과 같게)
  if (sim.obstacles.some((o) => o.kind === 'mine')) {
    for (const m of sim.monsters) {
      const o = obstacleAt(m)
      if (o?.kind !== 'mine' || m.hp <= 0 || m.mineHit.includes(o.index) || inSafeZone(sim, m)) continue
      m.mineHit.push(o.index)
      const mc = map.path[o.index]!
      const hits: { monsterId: number; dist: number; amount: number }[] = []
      for (const x of sim.monsters) {
        if (x.hp <= 0 || isInvincible(sim, x)) continue
        const xc = cellOf(x)
        if (Math.abs(xc.x - mc.x) > 1 || Math.abs(xc.y - mc.y) > 1) continue
        const dmg = Math.max(1, applyBp(x.maxHp, o.amountBp))
        if (hurt(sim, x, dmg)) hits.push({ monsterId: x.id, dist: x.dist, amount: dmg })
      }
      sim.events.push({ type: 'mine', index: o.index, hits })
    }
  }

  // 검문 (spec 25): 표지판 칸을 처음 지나는 슬라임마다 CHECKPOINT_HIT_BP 확률로 CHECKPOINT_MS 멈춤 + 그동안 방어·민첩·속도 절반.
  //   보스도 걸림 · 민첩 저항 없음(구조물) · 무적·안전공간이면 안 걸림. 빗나가도 그 표지판은 다시 안 굴림
  if (sim.checkpoints.length) {
    for (const m of sim.monsters) {
      const i = pathIndexAt(map, m.dist)
      if (!sim.checkpoints.includes(i) || m.checkpointHit.includes(i) || inSafeZone(sim, m)) continue
      m.checkpointHit.push(i)
      if (isInvincible(sim, m) || sim.rng.int(BP) >= CHECKPOINT_HIT_BP) continue
      const until = sim.tick + msToTicks(cfg, CHECKPOINT_MS)
      m.stunnedUntil = Math.max(m.stunnedUntil, until)
      m.checkedUntil = until
      sim.events.push({ type: 'checkpoint', monsterId: m.id, dist: m.dist })
    }
  }

  // 1초마다: 맹독 (방어 무시, 무적이면 안 들어감)
  if (sim.tick % cfg.tickRate === 0) {
    for (const m of sim.monsters) {
      if (isInvincible(sim, m) || inSafeZone(sim, m)) continue
      if (m.poisonDmg > 0 && hurt(sim, m, m.poisonDmg)) sim.events.push({ type: 'poison', monsterId: m.id, dist: m.dist, amount: m.poisonDmg })
    }
  }

  // 공격: 사거리 안에서 가장 앞선(출구에 가까운) 몬스터
  //   게이지는 매 틱 공속만큼 참 (얼어 있어도 참, 약화 중엔 절반). 칠 대상이 없으면 한 대 분량에서 멈춤
  const decoyNow = currentDecoy(sim)
  const tickDecoy = decoyNow && !inSafeZone(sim, decoyNow) ? decoyNow : null
  for (const u of sim.units) {
    const st = unitStatsNow(sim, u)
    const weak = sim.tick < u.weakenedUntil
    const speed = st.attackSpeed
    const full = sim.windowTicks * 2
    u.atkGauge += weak ? speed : speed * 2
    const ready = u.atkGauge >= full && sim.tick >= u.frozenUntil
    let target: Monster | null = null
    // 표적: 찍어 둔 슬라임이 살아 있으면 사거리와 상관없이 그것만 (죽거나 통과하면 풀림)
    if (u.markId) {
      const marked = sim.monsters.find((m) => m.id === u.markId && m.hp > 0) ?? null
      if (!marked) u.markId = 0
      // 표적이 안전공간에 들어가 있으면 이번엔 못 침 (표적은 그대로)
      else if (ready && !inSafeZone(sim, marked)) target = marked
    }
    // 미끼 (2026-12-11): 미끼가 사거리에 닿으면 미끼만 (표적이 걸린 병사는 표적 그대로, 안전공간 안이면 무시)
    const decoy = ready && !u.markId ? tickDecoy : null
    if (decoy && reaches(sim, u, cellOf(decoy), st.range)) target = decoy
    else if (ready && !u.markId) {
      for (const m of sim.monsters) {
        if (m.hp <= 0 || inSafeZone(sim, m)) continue
        if (!reaches(sim, u, cellOf(m), st.range)) continue
        if (!target || m.dist > target.dist) target = m
      }
    }
    if (!target) {
      u.atkGauge = Math.min(u.atkGauge, full)
      continue
    }
    u.atkGauge -= full

    // 특수능력 (빗나가도 발동 — 총사령관 10렙+는 1·2번 슬롯 독립 판정)
    const procs: Ability[] = []
    for (const slot of u.inst.ability2 ? ([1, 2] as const) : ([1] as const)) {
      let proc = rollProc(sim, u, target, slot)
      if (!proc) continue
      // 주사위: 쿨타임 없는 능력 중 하나를 가장 낮은 수치로 (2026-11-30 spec 20)
      let via: AbilityKind | undefined
      if (proc.kind === 'random') {
        via = 'random'
        proc = lowestAbility(RANDOM_POOL[sim.rng.int(RANDOM_POOL.length)]!)
      }
      sim.events.push({ type: 'proc', unitId: u.inst.id, kind: proc.kind, monsterId: target.id, dist: target.dist, ...(via ? { via } : {}) })
      procs.push(proc)
    }

    const hitBp = agilityChanceBp(st.agility, monsterAgility(sim, target))
    const hit = sim.rng.int(BP) < (weak ? Math.floor(hitBp / 2) : hitBp) || inDanger(sim, target)
    // 조삼모사: 평타 약하게 + 명중하면 3×3 스플래시 (봉인되면 원래 평타, 1·2번 슬롯 모두 확인)
    const scatter = sim.tick >= u.sealedUntil ? unitAbilities(u.inst).find((x) => x.kind === 'scatter') ?? null : null
    // 표적(2026-12-09 개편): 표적 대상을 때릴 때(표적을 심은 타격 포함) 공격력 × mulBp (봉인 중 제외)
    const markAb = sim.tick >= u.sealedUntil ? unitAbilities(u.inst).find((x) => x.kind === 'mark') ?? null : null
    const isMarkedHit = !!(
      markAb &&
      (markAb.mulBp ?? 10_000) > 10_000 &&
      (u.markId === target.id || procs.some((p) => p.kind === 'mark' && !target.spec.immunities.includes('mark')))
    )
    const targetAtk = isMarkedHit ? Number((BigInt(st.atk) * BigInt(markAb!.mulBp!) + 5000n) / 10_000n) : st.atk
    const isCrit = procs.some((p) => p.kind === 'crit')
    // 사령관 단어 (2026-12-11): 명중한 평타마다 켜진 단어별로 따로 10% (단어가 없으면 난수를 안 써서 예전 판과 같음)
    const words = wordsNow(sim)
    const wordsHit = hit && words.length ? words.filter((w) => !KILL_WORDS.includes(w) && sim.rng.int(BP) < WORD_CHANCE_BP) : []
    // CLEAN(풀린 병사가 있을 때만) · COOLTIME(줄어든 병사가 있을 때만) · CANCEL(지운 버프가 있을 때만) · SLOW · KNOCKBACK(저항을 넘었을 때만)는 applyWords 에서 표시
    for (const w of wordsHit) if (w !== 'CLEAN' && w !== 'SLOW' && w !== 'CANCEL' && w !== 'COOLTIME' && w !== 'KNOCKBACK') sim.events.push({ type: 'word', word: w, unitId: u.inst.id, monsterId: target.id, dist: target.dist })
    const heavyMultiplier = sim.tick >= u.sealedUntil ? heavyStrikeOf(u.inst)?.multiplier ?? 1 : 1
    if (hit) damage(sim, u, target, targetAtk * heavyMultiplier, isCrit, false, undefined, scatter?.mainBp, wordsHit.includes('CRITICAL'))
    else sim.events.push({ type: 'miss', unitId: u.inst.id, monsterId: target.id, dist: target.dist })
    if (scatter && hit) {
      const tc = cellOfMonster(sim, target)
      for (const m of sim.monsters) {
        if (m === target || m.hp <= 0 || m.spec.immunities.includes('splash')) continue
        if (inRange(tc, cellOfMonster(sim, m), SCATTER_RADIUS, 'square')) damage(sim, u, m, st.atk, false, true, undefined, scatter.splashBp)
      }
    }

    if (wordsHit.length) applyWords(sim, u, target, wordsHit, st.atk)

    for (const proc of procs) {
      if (applyUnitAbility(sim, u, target, proc, st.atk)) sim.events.push({ type: 'procLand', unitId: u.inst.id, kind: proc.kind, monsterId: target.id, dist: target.dist })
    }
    // 맞은 몬스터의 능력 (빗나가도). 단어 SEAL 이 터진 평타는 건너뜀
    if (!wordsHit.includes('SEAL')) monsterReact(sim, u, target)
  }

  // 부활 (2026-12-15): 사망 정리 전에 한 번만 굴림
  for (const m of sim.monsters) if (m.hp <= 0) tryRevive(sim, m)
  explodeDead(sim)
  // 사망 정리
  for (const m of sim.monsters) {
    if (m.hp <= 0) {
      sim.killed++
      sim.events.push({ type: 'kill', monsterId: m.id, monsterType: m.type, dist: m.dist })
    }
  }
  sim.monsters = sim.monsters.filter((m) => m.hp > 0)
  sim.levelBuffs = sim.levelBuffs.filter((b) => sim.tick < b.until)

  sim.tick++
  if (sim.lives <= 0 || (sim.spawnIdx >= sim.spawns.length && sim.monsters.length === 0)) sim.done = true
}

export interface WaveResult {
  ticks: number
  lives: number
  killed: number
  leaked: number
  cleared: boolean
  /** 별 0~3 */
  stars: number
}

/** 화면 없이 끝까지 (테스트·나중에 서버 검증용) */
export function runWave(sim: WaveSim, maxTicks = 200_000): WaveResult {
  while (!sim.done && sim.tick < maxTicks) stepWave(sim)
  return { ticks: sim.tick, lives: sim.lives, killed: sim.killed, leaked: sim.leaked, cleared: sim.lives > 0, stars: starsFor(sim.lives > 0, sim.leaked) }
}

/** 별 (2026-11-27): 통과 0마리 = 3개 · 1마리 = 2개 · 2마리 = 1개 · 실패(3마리째 통과) = 0 */
export function starsFor(cleared: boolean, leaked: number): number {
  return cleared ? Math.max(1, 3 - leaked) : 0
}
