import { AlphabetSoldier } from './AlphabetSoldier.tsx'
import { GroupTags, groupCounts, groupWarn, type PlacementGroup } from './PlacementGroups.tsx'
import { buffSources, type RealStatValues } from './RealStats.tsx'
import { showAlert, showConfirm, showRichAlert } from './dialog.tsx'
import { Icon, type IconName } from './Icon.tsx'
import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react'
import { useBackClose } from './backClose.ts'
import { faceUrl } from './sprites.ts'
import {
  ABILITY_NAMES,
  abilityDesc,
  sameAbility,
  topAbilityOf,
  topTicketName,
  TOP_TICKET_KINDS,
  TOP_TICKET_SELL,
  type AbilityKind,
  COMMANDER_ABILITY2_LEVEL,
  MERGE_COST,
  PROMOTE,
  promoteInput,
  RANK_STATS,
  type PromoteTo,
  STAT_KEY_NAMES,
  STAT_KEYS,
  STAT_TICKET_KEEP,
  baseStats,
  statsWithMorale,
  unitResist,
  statScore,
  statTier,
  STAT_TIERS,
  TICKET_NAMES,
  UNIT_TICKET_KINDS,
  commanderBaseLevelCost,
  commanderFailsOf,
  commanderLevelChanceBp,
  DISBAND_COUNT,
  commanderLevelCost,
  commanderLevelOf,
  moraleMulBpOf,
  moraleOf,
  moraleRadiusOf,
  type Account,
  STRUCTURE_MERGE_COUNT,
  STRUCTURE_MERGE_MAX_KINDS,
  STRUCTURE_BIND_BP, STRUCTURE_BIND_MAX, boundLetters, isBoundStructure, structureLetters, STRUCTURE_REROLL_RAINBOWS,
  type Structure,
  type BarracksAction,
  type BarracksOutcome,
  type DefenseConfig,
  type StatGrade,
  type StatKey,
  type ShopTicketKind,
  type TicketKind,
  type UnitTicketKind,
  type UnitInstance,
  SHOP_PRICES,
  rosterCap,
  RANK_NAMES,
  LETTER_RANGES,
  LETTER_SWAP_COST,
  letterMaterialTier,
  unitLetter,
  WORDS,
  missingLetters,
} from '@def/defense'
import { LetterTierTiles, showWordGuide } from './Words.tsx'
import { AbBox, AbilityDesc, CommanderLevelBadge, idNumber, RosterTools, UnitFace, UnitRow, viewRoster, type RosterView } from './UnitList.tsx'
import { abilityText, fmtCompact, fmtMul, unitLook } from './format.ts'
import type { GameApi } from './api/api.ts'
import { AbilityRolls } from './abilityRolls.tsx'

/** 총사령관 레벨업 때 사기 충전이 어떻게 바뀌나 (2026-12-12 사용자: 배율은 소수 둘째 자리) */
const mul2 = (bp: number) => {
  const m = bp / 10_000
  return m < 100 ? `×${m.toFixed(2)}` : fmtMul(bp)
}
function commanderLevelDiff(from: number): string[] {
  const a = { rank: 'legend' as const, commanderLevel: from }
  const b = { rank: 'legend' as const, commanderLevel: from + 1 }
  const out = [`배율 ${mul2(moraleMulBpOf(a))} → ${mul2(moraleMulBpOf(b))}`]
  if (moraleOf(b) !== moraleOf(a)) out.push(`+${moraleOf(a)} → +${moraleOf(b)}`)
  if (moraleRadiusOf(b) !== moraleRadiusOf(a)) out.push('범위 주변 5×5 → 판 전체')
  return out
}
import { DevUnitEditor } from './DevUnitEditor.tsx'

/**
 * 막사: 캐릭 목록 + 캐릭 뽑기 · 합성 (메인) / 능력치 변경 · 특수능력 변경 (캐릭을 누르면 뜨는 창, 2026-11-28).
 * 화면은 계정을 직접 고치지 않고 api.barracks(요청)만 보냄 → 검사·난수·저장은 api 쪽(지금 localApi, 나중에 서버)
 */
/** 합성 모드: 만들 권(target)을 고른 뒤 캐릭 고르기 (2026-11-28) */
type Mode =
  | null
  | { kind: 'merge'; target: ShopTicketKind; ids: string[] }
  | { kind: 'promote'; to: PromoteTo; ids: string[] }
  /** 사령관 글자 바꾸기 (2026-12-11): 병사 LETTER_SWAP_COST 명 고르기 — 같은 색이면 그 색 구간 · 섞이면 A~Z 전체 (2026-12-16) */
  | { kind: 'letter'; unitId: string; ids: string[] }
const TIER_SHORT = ['', '흰색', '노랑', '초록', '파랑', '보라'] as const
const PROMOTE_ORDER: PromoteTo[] = ['commander', 'supreme', 'legend']
type Popup =
  | null
  | { kind: 'drawn'; unit: UnitInstance; bonus: number; rainbow?: boolean; /** 병사 티켓으로 받았으면 (v184) */ unitTicket?: UnitTicketKind }
  | { kind: 'drawnMany'; units: UnitInstance[]; bonus: number }
  /** 캐릭 자세히 + 능력치 변경 · 특수능력 변경 (아래에서 올라오는 창) — 2026-11-28 */
  | { kind: 'unit'; unitId: string; /** 특별 티켓(희귀급·전설급) 버튼 보기 (2026-12-07 사용자) */ rare?: boolean }
  /** 능력치 변경: 등급 고르기 (보통 · 상급 · 최상급) */
  | { kind: 'gradePick'; unitId: string }
  | { kind: 'statPick'; grade: StatGrade; unit: UnitInstance; keep: StatKey[] }
  | { kind: 'abilityPick'; unit: UnitInstance }
  /** 개발자: 능력치·특수능력 직접 편집 (2026-11-29) */
  | { kind: 'devEdit'; unit: UnitInstance }
  /** 결과 창. redo = 같은 캐릭에 같은 권으로 바로 다시 (2026-11-28) */
  | { kind: 'changed'; title: string; before: UnitInstance; after: UnitInstance; note?: string; redo: Redo; slot?: 1 | 2 }
  /** 합성: 만들 권 고르기 */
  | { kind: 'mergePick' }
  /** 최상급 특수능력 티켓 (2026-12-23): unitId 가 있으면 그 병사에게 쓰기, 없으면 목록 · 팔기 */
  | { kind: 'topTickets'; unitId?: string }
  | { kind: 'topDone'; ability: AbilityKind; before: UnitInstance; after: UnitInstance; slot: 1 | 2 }
  | { kind: 'mergeConfirm'; target: ShopTicketKind; ids: string[] }
  | { kind: 'merged'; count: number; target: ShopTicketKind; rewards: TicketKind[] }
  | { kind: 'promoted'; to: PromoteTo; unit: UnitInstance; expandedTo?: number }
  /** 전설 이름 짓기 (2026-12-01 사용자: 최대 6글자, 한 번 정하면 못 바꿈) */

/** 특수조합 재료 문구 (barracks.ts promoteInput 과 같은 기준) */
const PROMOTE_INPUT_TEXT: Record<PromoteTo, string> = { commander: '무지개', supreme: '모범병사', legend: '사령관' }
const topTicketCount = (t: Account['topTickets']) => Object.values(t ?? {}).reduce((a, n) => a + (n ?? 0), 0)
type Redo = { type: 'stat'; grade: StatGrade; keep: StatKey[] } | { type: 'ability'; slot?: 1 | 2 }
const STAT_GRADES = ['statNormal', 'statHigh', 'statTop'] as const satisfies readonly StatGrade[]
/** 탄 보상으로만 받는 능력치 변경 티켓 (2026-12-07 사용자): 희귀급 3개 유지 · 전설급 4개 유지. 살 수 없어 가진 장 수가 있을 때만 보여 줌 */
const RARE_STAT_GRADES = ['statRare', 'statLegend'] as const satisfies readonly StatGrade[]
const GRADE_SHORT: Record<StatGrade, string> = { statNormal: '보통', statHigh: 'B급', statTop: 'A급', statRare: 'S급', statLegend: 'SS급' }
/** 배지 숫자: 9999 까지 그대로, 넘으면 9999+ (2026-11-28) */
const badgeText = (n: number) => (n > 9999 ? '9999+' : String(n))
/** 권 아이콘 (합성 결과 창) */
const TICKET_ICON: Record<TicketKind, IconName> = { draw: 'ticket', statNormal: 'rerollBronze', statHigh: 'rerollSilver', statTop: 'rerollGold', statRare: 'rerollRare', statLegend: 'rerollLegend', ability: 'sparkle', abilityGrant: 'gift', rainbow: 'rainbow', commanderLevel: 'crown', unitCommander: 'tkCommander', unitSupreme: 'tkSupreme', unitLegend: 'tkLegend' }

export function Barracks(props: {
  cfg: DefenseConfig
  account: Account
  api: GameApi
  /** removedIds = 합성으로 없어진 캐릭 (배치에서도 빼야 함) */
  onAccount: (next: Account, removedIds?: string[]) => void
  view: RosterView
  onView: (v: RosterView) => void
  /** 개발자 모드면 병사 창에 [개발자: 직접 바꾸기] (2026-11-29) */
  dev?: boolean
  /** 설정 > 능력 설명의 티켓 설명 열기 (2026-11-30) */
  onOpenGuide?: () => void
  /** 병사 뽑기 티켓 0장일 때 상점으로 이동 (2026-12-08 사용자) */
  onOpenShop?: () => void
  /** 병사가 배치된 스테이지 글 (자세히 창에 보임, 2026-12-01) */
  usedStages?: (unitId: string) => string
  /** 어느 맵에든 놓인 id (알파벳 바꾸기에서 "판에 놓임", 2026-12-16) */
  placedIds?: ReadonlySet<string>
  /** 배치 그룹 (2026-12-23 사용자: 막사 보기에도) — 고른 그룹은 배치 화면과 같이 씀 */
  groups: readonly PlacementGroup[]
  groupId?: string
  onGroup: (id: string) => void
  /** 병사 · 알파벳 id → 그룹 이름들 */
  groupNames: ReadonlyMap<string, readonly string[]>
}) {
  const { cfg, account } = props
  const { units, tickets } = account
  const [mode, setMode] = useState<Mode>(null)
  /** 방금 눌러 본 병사 (2026-12-01 사용자): 창을 닫아도 목록에서 초록 테두리로 표시 — 어디까지 봤는지 */
  const [lastId, setLastId] = useState<string | null>(null)
  const [popup, setPopup] = useState<Popup>(null)
  // 합성·승급 선택 모드 먼저 등록 → 위에 뜬 팝업이 닫힌 뒤 한 번 더 뒤로가면 선택 모드 취소
  useBackClose(!!mode, () => setMode(null))
  const popupBackKey = !popup ? false : popup.kind === 'unit' && popup.rare ? 'unit:rare' : popup.kind
  useBackClose(popupBackKey, () =>
    setPopup((p) => {
      if (!p) return null
      if (p.kind === 'topTickets' && p.unitId) return { kind: 'unit', unitId: p.unitId }
      if (p.kind === 'gradePick') return { kind: 'unit', unitId: p.unitId }
      if (p.kind === 'statPick' || p.kind === 'abilityPick' || p.kind === 'devEdit') return { kind: 'unit', unitId: p.unit.id }
      if (p.kind === 'unit' && p.rare) return { kind: 'unit', unitId: p.unitId }
      return null
    }),
  )
  const [busy, setBusy] = useState(false)
  // 2026-11-30 성능: 창·바쁨 상태가 바뀔 때마다 100명을 다시 정렬하지 않게
  const group = props.groups.find((g) => g.id === props.groupId)
  const members = useMemo(() => (group ? new Set(group.members) : null), [group])
  const shown = useMemo(() => (members ? viewRoster(cfg, units.filter((u) => members.has(u.id)), { ...props.view, filter: 'all' }) : viewRoster(cfg, units, props.view)), [cfg, units, props.view, members])
  /** 알파벳 병사 보기 (그룹을 고르면 그룹이 먼저) */
  const alphaView = !members && props.view.filter === 'alpha'
  const groupOptions = useMemo(() => groupCounts(props.groups, units, account.structures ?? []), [props.groups, units, account.structures])

  /** 요청 보내기 → 새 계정 받기. 안 되면 이유를 알림 */
  const send = async (action: BarracksAction): Promise<BarracksOutcome | null> => {
    if (busy) return null
    setBusy(true)
    try {
      const { account: next, outcome } = await props.api.barracks(action)
      props.onAccount(next, action.type === 'merge' || action.type === 'promote' ? action.unitIds : action.type === 'mergeStructures' || action.type === 'bindStructures' ? action.ids : action.type === 'swapLetter' || action.type === 'rerollStructure' ? action.materialIds : action.type === 'disband' ? [action.unitId] : undefined)
      return outcome
    } catch (e) {
      void showAlert(e instanceof Error ? e.message : String(e))
      return null
    } finally {
      setBusy(false)
    }
  }

  const levelCommander = async (u: UnitInstance) => {
    const o = await send({ type: 'levelCommander', unitId: u.id })
    if (o?.type === 'commanderLeveled') {
      const msg = o.unlockedAbility2
        ? `Lv.${o.level} 달성!\n\n사기 충전\n${commanderLevelDiff(o.level - 1).map((x) => `· ${x}`).join('\n')}\n\n두 번째 특수능력(최상급) 해금: ${ABILITY_NAMES[o.unlockedAbility2.kind]}`
        : o.success
          ? `Lv.${o.level} 달성!\n\n사기 충전\n${commanderLevelDiff(o.level - 1).map((x) => `· ${x}`).join('\n')}`
          : o.nextCost === 0
            ? `레벨업에 실패했어요. Lv.${o.level} 유지\n다음 도전은 무료(100% 확정)예요!`
            : typeof o.nextCost === 'number'
              ? `레벨업에 실패했어요. Lv.${o.level} 유지\n다음 도전 비용이 ${o.nextCost}장으로 할인됐어요!`
              : `레벨업에 실패했어요. Lv.${o.level} 유지`
      void showAlert(msg, '총사령관 레벨업')
    }
  }

  /** 총사령관 분해 (2026-12-10 사용자): 반드시 확인 창(설명까지) → 사령관 4명 */
  const disband = async (u: UnitInstance) => {
    const lv = commanderLevelOf(u)
    const room = rosterCap(cfg, account) - (units.length - 1 + DISBAND_COUNT)
    if (room < 0) {
      void showAlert(`막사 자리가 ${-room}칸 모자라요.\n병사를 비우고 다시 분해해 주세요.`, '총사령관 분해')
      return
    }
    const abilities = u.ability2 ? '특수능력 2개' : '특수능력'
    const ok = await showConfirm({
      title: '총사령관 분해',
      message:
        `총사령관${lv > 1 ? ` Lv.${lv}` : ''}을 분해해서 사령관 ${DISBAND_COUNT}명으로 만들까요?\n\n` +
        `· 총사령관의 ${lv > 1 ? `레벨(Lv.${lv})과 ` : ''}${abilities}은 사라져요.\n` +
        (lv > 1 ? '· 레벨업에 쓴 티켓은 돌려받지 못해요.\n' : '') +
        `· 사령관 ${DISBAND_COUNT}명은 능력치가 모두 최고이고, 특수능력은 각자 새로 무작위로 붙어요.\n` +
        `· 총사령관은 사령관 5명으로 만들어요 (분해하면 ${DISBAND_COUNT}명)\n` +
        `· 막사 자리가 ${DISBAND_COUNT - 1}칸 비어 있어야 해요 (1명 → ${DISBAND_COUNT}명)\n\n` +
        '되돌릴 수 없어요.',
      ok: '분해하기',
      danger: true,
    })
    if (!ok) return
    const o = await send({ type: 'disband', unitId: u.id })
    if (o?.type === 'disbanded') {
      setPopup(null)
      setLastId(o.units[0]?.id ?? null)
      void showAlert(`사령관 ${o.units.length}명이 생겼어요!\n\n${o.units.map((x, i) => `${i + 1}. ${x.ability ? ABILITY_NAMES[x.ability.kind] : '특수능력 없음'}`).join('\n')}`, '총사령관 분해')
    }
  }

  const draw = async () => {
    if ((tickets.draw ?? 0) < 1) {
      const go = await showConfirm({
        title: '뽑기 티켓 부족',
        message: '뽑기 티켓이 없어요.\n상점으로 갈까요?',
        ok: '상점',
        cancel: '취소',
      })
      if (go) props.onOpenShop?.()
      return
    }
    const o = await send({ type: 'draw' })
    if (o?.type === 'drawn') setPopup({ kind: 'drawn', unit: o.unit, bonus: o.bonus })
  }
  /** 무지개 티켓 뽑기 (2026-12-04 사용자): 무지개(능력치 점수 88 이상) 1명 */
  const drawRainbow = async () => {
    const o = await send({ type: 'drawRainbow' })
    if (o?.type === 'drawn') {
      setLastId(o.unit.id)
      setPopup({ kind: 'drawn', unit: o.unit, bonus: 0, rainbow: true })
    }
  }
  /** 병사 티켓 쓰기 (2026-12-15 사용자, v184): 총사령관 · 사령관 · 모범병사 1명 */
  const useUnitTicket = async (kind: UnitTicketKind) => {
    const o = await send({ type: 'useUnitTicket', kind })
    if (o?.type === 'drawn') {
      setLastId(o.unit.id)
      setPopup({ kind: 'drawn', unit: o.unit, bonus: 0, unitTicket: kind })
    }
  }
  /** 모두 뽑기: 남은 뽑기 티켓을 한 번에 → 뽑힌 캐릭 목록 (점수 높은 순) */
  const drawAll = async () => {
    const o = await send({ type: 'drawAll' })
    if (o?.type === 'drawnMany') setPopup({ kind: 'drawnMany', units: o.units, bonus: o.bonus })
  }

  /** 캐릭 누르기: 합성 중이면 고르기, 아니면 자세히 창 */
  const clickRef = useRef<(u: UnitInstance) => void>(() => {})
  /** 늘 같은 함수 (UnitRow memo 가 통하게) — 안에서는 최신 onUnitClick 을 부름 */
  const onPick = useCallback((u: UnitInstance) => clickRef.current(u), [])
  const onUnitClick = (u: UnitInstance) => {
    // 빠르게 연달아 눌러도 빠짐없이 (이전 상태 기준으로 갱신)
    if (mode?.kind === 'merge') setMode((m) => (m?.kind === 'merge' ? { ...m, ids: m.ids.includes(u.id) ? m.ids.filter((x) => x !== u.id) : [...m.ids, u.id] } : m))
    // 글자 바꾸기: 재료가 되는 병사만(색은 섞여도 됨), 20명까지
    else if (mode?.kind === 'letter') {
      if (!letterPickable(u)) return
      setMode((m) => (m?.kind === 'letter' ? { ...m, ids: m.ids.includes(u.id) ? m.ids.filter((x) => x !== u.id) : m.ids.length >= LETTER_SWAP_COST ? m.ids : [...m.ids, u.id] } : m))
    }
    // 승급: 재료가 될 수 있는 병사만, 정해진 수까지 (2026-12-01)
    else if (mode?.kind === 'promote') {
      if (!promoteInput(cfg, mode.to, u)) return
      setMode((m) => (m?.kind === 'promote' ? { ...m, ids: m.ids.includes(u.id) ? m.ids.filter((x) => x !== u.id) : m.ids.length >= PROMOTE[m.to].count ? m.ids : [...m.ids, u.id] } : m))
    } else {
      setLastId(u.id)
      setPopup({ kind: 'unit', unitId: u.id })
    }
  }

  clickRef.current = onUnitClick

  /**
   * 글자 바꾸기 재료 색: 고른 병사가 모두 같은 색이면 그 색(1~5) · 섞였으면 'mixed'(A~Z 전체, 2026-12-16 사용자) · 아직 없으면 null.
   * 바꾸기 직후엔 재료가 막사에서 먼저 빠짐 → 못 찾으면 null
   */
  const letterTiers = mode?.kind === 'letter' ? new Set(mode.ids.map((id) => units.find((x) => x.id === id)).filter((x): x is UnitInstance => !!x).map((x) => letterMaterialTier(cfg, x))) : new Set<null>()
  const letterTier: 1 | 2 | 3 | 4 | 5 | 'mixed' | null = letterTiers.size === 0 || letterTiers.has(null) ? null : letterTiers.size > 1 ? 'mixed' : ([...letterTiers][0] as 1 | 2 | 3 | 4 | 5)
  /** 무지개 · 계급 말고는 누구든 재료 (색이 섞여도 됨) */
  const letterPickable = (u: UnitInstance) => letterMaterialTier(cfg, u) !== null
  /** 자동으로 채우기: 같은 색이면 그 색에서, 섞였으면 아무 색에서 — 특수능력 없는 · 점수 낮은 병사부터 */
  const letterAutoFill = () => {
    if (mode?.kind !== 'letter' || letterTier === null) return
    const picked = new Set(mode.ids)
    const rest = units
      .filter((u) => !picked.has(u.id) && u.id !== mode.unitId && letterPickable(u) && (letterTier === 'mixed' || letterMaterialTier(cfg, u) === letterTier))
      .map((u) => ({ u, s: statScore(cfg, u), a: u.ability ? 1 : 0 }))
      .sort((a, b) => a.a - b.a || a.s - b.s)
      .slice(0, LETTER_SWAP_COST - mode.ids.length)
      .map((x) => x.u.id)
    setMode({ ...mode, ids: [...mode.ids, ...rest] })
  }
  /**
   * 합성 [전체 선택] (2026-12-11 사용자): 지금 목록(필터·정렬)에 보이는 병사를 모두 고름 — 누구든 허용, 장수 배수도 안 맞춤.
   * 누르면 확인 창 하나: 특수능력·무지개·계급·출전 중 몇 명이 들어가는지. 이미 다 골랐으면 해제 (확인 없음)
   */
  const mergeShownAll = mode?.kind === 'merge' && shown.length > 0 && shown.every((u) => mode.ids.includes(u.id))
  const mergeSelectAll = async () => {
    if (mode?.kind !== 'merge') return
    const shownIds = new Set(shown.map((u) => u.id))
    if (mergeShownAll) {
      setMode((m) => (m?.kind === 'merge' ? { ...m, ids: m.ids.filter((id) => !shownIds.has(id)) } : m))
      return
    }
    const add = shown.filter((u) => !mode.ids.includes(u.id))
    const count = (f: (u: UnitInstance) => boolean) => add.filter(f).length
    const special = (k: string) => count((u) => unitLook(cfg, u).special === k)
    const parts: [string, number][] = [
      ['특수능력 있는 병사', count((u) => !!u.ability)],
      ['무지개', count((u) => !unitLook(cfg, u).special && unitLook(cfg, u).tier === 6)],
      ['모범병사', special('commander')],
      ['사령관', special('supreme')],
      ['총사령관', special('legend')],
      ['출전 중인 병사', count((u) => !!props.usedStages?.(u.id))],
      ['그룹에 든 병사', count((u) => props.groupNames.has(u.id))],
    ]
    const warn = parts.filter(([, n]) => n > 0)
    const ok = await showConfirm({
      title: '전체 선택',
      message:
        `지금 목록의 ${add.length}명을 모두 고를까요?\n\n` +
        (warn.length ? warn.map(([k, n]) => `· ${k} ${n}명이 들어가요.`).join('\n') : '· 특수능력·무지개·계급·출전 중·그룹 병사는 없어요.') +
        '\n\n합성하기를 눌러야 실제로 합성돼요.',
      ok: '모두 고르기',
      danger: warn.length > 0,
    })
    if (!ok) return
    setMode((m) => (m?.kind === 'merge' ? { ...m, ids: [...m.ids, ...add.map((u) => u.id).filter((id) => !m.ids.includes(id))] } : m))
  }

  const doLetter = async (unitId: string, ids: string[]) => {
    const u = units.find((x) => x.id === unitId)
    if (!u || letterTier === null) return
    const range = letterTier === 'mixed' ? 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' : LETTER_RANGES[letterTier]
    const withAb = ids.filter((id) => units.find((x) => x.id === id)?.ability).length
    const grouped = groupWarn(ids, props.groupNames)
    const ok = await showConfirm({
      title: '알파벳 바꾸기',
      message:
        `${letterTier === 'mixed' ? '색이 섞인' : TIER_SHORT[letterTier]} 병사 ${ids.length}명을 넣어 사령관 ${unitLetter(u) ?? ''}의 알파벳을 바꿀까요?\n\n` +
        `· ${range[0]}~${range.at(-1)}${letterTier === 'mixed' ? ' 전체' : ''} 중 하나가 무작위로 나와요${unitLetter(u) && range.includes(unitLetter(u)!) ? ` (지금 알파벳 ${unitLetter(u)} 는 빼고)` : ''}\n` +
        (letterTier === 'mixed' ? '· 같은 색 20명을 넣으면 그 색 알파벳 몇 개 중에서 나와서 원하는 알파벳을 노리기 쉬워요.\n' : '') +
        (withAb ? `· 넣는 병사 중 ${withAb}명은 특수능력이 있어요.\n` : '') +
        '· 넣은 병사는 사라져요.' +
        (grouped ? `\n\n${grouped}` : ''),
      ok: '바꾸기',
      danger: true,
    })
    if (!ok) return
    const o = await send({ type: 'swapLetter', unitId, materialIds: ids })
    if (o?.type === 'letterSwapped') {
      setMode(null)
      setLastId(o.unit.id)
      void showAlert(`${o.from ?? '?'} → ${o.to}`, '알파벳 바꾸기 완료')
    }
  }

  /** 티켓 한 장 쓰는 안내 줄: "능력치 변경 티켓(B급) 1장 사용 · 남은 3장" */
  // 티켓 이름은 줄바꿈 안 되는 빈칸을 그대로 둠 ("변경 / 티켓" 처럼 갈라지지 않게) · 남은 장 수는 따로 한 줄 (2026-12-16 사용자: 줄바꿈이 헷갈림)
  const ticketLine = (k: TicketKind) => `${TICKET_NAMES[k]} 1장을 써요.\n(남은 티켓 ${Math.max(0, (tickets[k] ?? 0) - 1)}장)`
  /**
   * 능력치 바꾸기. redo = 결과 창 [다시 바꾸기]에서 이어서 누름 · 유지할 능력치를 고르는 창을 거침 → 확인 창 없음 (2026-12-16 사용자: 상세 창에서 처음 누를 때만 한 번 물어봄, 잘못 눌러 바로 바뀌지 않게).
   * 무지개 · 모범병사는 바꾸면 거의 낮아짐 → 다시 바꾸기여도 매번 물어봄 (2026-11-30 사용자)
   */
  const doStat = async (grade: StatGrade, unit: UnitInstance, keep: StatKey[], redo = false) => {
    if (unit.rank) return void showAlert('사령관·총사령관은 능력치를 바꿀 수 없어요.')
    const look = unitLook(cfg, unit)
    if (look.tier >= 6 || !redo) {
      const commander = look.special === 'commander'
      const warn = look.tier >= 6 ? (commander ? `${look.title}이에요 (능력치 모두 최고).\n바꾸면 지금보다 낮아져요.\n` : `${look.title}예요.\n바꾸면 지금보다 낮아질 수 있어요.\n`) : ''
      const ok = await showConfirm({
        title: '능력치 바꾸기',
        message: `${warn}능력치를 새로 정해요.${keep.length ? `\n(유지: ${keep.map((k) => STAT_KEY_NAMES[k]).join(' · ')})` : ''}\n\n${ticketLine(grade)}`,
        ok: '바꾸기',
        danger: look.tier >= 6,
      })
      if (!ok) return
    }
    const o = await send({ type: 'rerollStats', unitId: unit.id, grade, keep })
    if (o?.type === 'changed') setPopup({ kind: 'changed', title: `${TICKET_NAMES[grade]} 사용`, before: o.before, after: o.after, note: o.gainedAbility ? '럭키! 특수능력이 생겼어요. (5%)' : undefined, redo: { type: 'stat', grade, keep } })
    else setPopup(null)
  }
  /** 특수능력 바꾸기. redo = 결과 창 [다시 바꾸기] → 확인 창 없음 (총사령관은 늘 물어봄) — 2026-12-16 사용자 */
  const doAbility = async (unit: UnitInstance, slot: 1 | 2 = 1, redo = false) => {
    const slotLabel = unit.ability2 ? ` (${slot}번 슬롯)` : ''
    // 총사령관은 탄생·10렙 해금 시 최상급 특수능력 → 바꾸면 수치가 무작위 (2026-12-01, 2026-12-08)
    const legend = unit.rank === 'legend'
    if (
      (legend || !redo) &&
      !(await showConfirm({
        title: `특수능력 바꾸기${slotLabel}`,
        message: legend
          ? `총사령관의 ${unit.ability2 ? `${slot}번 ` : ''}특수능력을 바꿀까요?\n종류도 수치도 무작위로 나와요.\n\n${ticketLine('ability')}`
          : `특수능력을 새로 정해요.\n\n${ticketLine('ability')}`,
        ok: '바꾸기',
        danger: legend,
      }))
    )
      return
    const o = await send({ type: 'rerollAbility', unitId: unit.id, slot })
    if (o?.type === 'changed')
      setPopup({
        kind: 'changed',
        title: unit.ability2 ? `특수능력 ${slot} 변경 티켓 사용` : '특수능력 변경 티켓 사용',
        before: o.before,
        after: o.after,
        slot,
        redo: { type: 'ability', slot },
      })
    else setPopup(null)
  }
  const doGrant = async (unit: UnitInstance, asked = false) => {
    // 부여도 티켓을 쓰니 한 번 물어봄 (2026-12-16 사용자) — 이미 고르는 창을 거쳤으면(asked) 안 물음
    if (!asked && !(await showConfirm({ title: '특수능력 부여', message: `특수능력이 하나 생겨요.\n\n${ticketLine('abilityGrant')}`, ok: '쓰기' }))) return
    const o = await send({ type: 'grantAbility', unitId: unit.id })
    if (o?.type === 'changed') setPopup({ kind: 'changed', title: '특수능력 부여 티켓 사용', before: o.before, after: o.after, note: '특수능력이 생겼어요!', redo: { type: 'ability' } })
    else setPopup(null)
  }
  /** 최상급 특수능력 티켓 (2026-12-23 사용자): 적힌 능력의 최상급으로 바꿈 (없던 병사면 생김) */
  const doTopTicket = async (unit: UnitInstance, kind: AbilityKind, slot: 1 | 2) => {
    const cur = slot === 2 ? unit.ability2 : unit.ability
    const ok = await showConfirm({
      title: topTicketName(kind),
      message: `${cur ? `${unit.ability2 ? `${slot}번 ` : ''}특수능력 「${ABILITY_NAMES[cur.kind]}」이 사라지고\n` : ''}최상급 「${ABILITY_NAMES[kind]}」이 붙어요.\n${abilityDesc(topAbilityOf(kind))}\n\n티켓 1장을 써요.`,
      ok: '쓰기',
      danger: !!cur,
    })
    if (!ok) return
    const o = await send({ type: 'useTopTicket', kind, unitId: unit.id, slot })
    if (o?.type === 'topAbilitySet') setPopup({ kind: 'topDone', ability: o.kind, before: o.before, after: o.after, slot: o.slot })
  }
  const sellTopTicket = async (kind: AbilityKind) => {
    if (!(await showConfirm({ title: '티켓 팔기', message: `${topTicketName(kind)} 1장을 ${TOP_TICKET_SELL.toLocaleString()} 골드에 팔까요?\n판 티켓은 되돌릴 수 없어요.`, ok: '팔기', danger: true }))) return
    await send({ type: 'sellTopTicket', kind })
  }
  /** 상세 창에서 바로 티켓 사기 (2026-12-01 사용자): 티켓이 없으면 버튼이 [골드로 사기] → 사면 배지 1, 한 번 더 누르면 사용. 창은 그대로 */
  const doBuy = async (kind: ShopTicketKind) => {
    await send({ type: 'buy', kind })
  }
  const devSave = async (u: UnitInstance) => {
    if (!props.api.dev) return
    const next = await props.api.dev.setUnit(u)
    props.onAccount(next)
    setPopup({ kind: 'unit', unitId: u.id })
  }
  const doMerge = async (target: ShopTicketKind, ids: string[]) => {
    const o = await send({ type: 'merge', unitIds: ids, target })
    if (o?.type === 'merged') {
      setMode(null)
      setPopup({ kind: 'merged', count: o.count, target: o.target, rewards: o.rewards })
    } else setPopup(null)
  }

  /** 승급 (2026-12-01): 확인 → 요청 → 새 병사 보여 주기 */
  const doPromote = async (to: PromoteTo, ids: string[]) => {
    const p = PROMOTE[to]
    // 2026-12-04: 총사령관(예전 전설) 이름 짓기 없앰 → 다른 계급과 같은 확인 창, 특수능력만 최상급이라고 알림
    const ab = to === 'legend' ? '특수능력은 새로 최상급으로 붙어요.' : '특수능력은 새로 무작위로 붙어요.'
    // 총사령관이 이미 있으면 먼저 알림 (2026-12-10 사용자: 한 판에 1명만 출전)
    const legends = to === 'legend' ? units.filter((u) => u.rank === 'legend').length : 0
    const warn = legends > 0 ? `총사령관이 이미 ${legends}명 있어요. 한 판에 1명만 출전할 수 있어요.\n(필요 없으면 분해해서 사령관 ${DISBAND_COUNT}명으로 돌릴 수 있어요)\n\n그래도 ` : ''
    const grouped = groupWarn(ids, props.groupNames)
    const ok = await showConfirm({ title: legends > 0 ? '총사령관이 이미 있어요' : `${p.name} 만들기`, message: `${warn}${p.from} ${p.count}명을 합쳐 ${p.name} 1명을 만들까요?\n넣은 병사와 그 특수능력은 사라지고, ${ab}${grouped ? `\n\n${grouped}` : ''}`, ok: '만들기', danger: true })
    if (!ok) return
    const o = await send({ type: 'promote', unitIds: ids, to })
    if (o?.type === 'promoted') {
      setMode(null)
      setLastId(o.unit.id)
      setPopup({ kind: 'promoted', to: o.to, unit: o.unit, expandedTo: o.expandedTo })
    }
  }

  const mergeIds = mode?.kind === 'merge' || mode?.kind === 'promote' || mode?.kind === 'letter' ? mode.ids : []
  const mergeCost = mode?.kind === 'merge' ? MERGE_COST[mode.target] : 0
  const promoteOk = mode?.kind === 'promote' && mode.ids.length === PROMOTE[mode.to].count
  const mergeOk = mergeCost > 0 && mergeIds.length >= mergeCost && mergeIds.length % mergeCost === 0

  return (
    <section className="barracks-page">
      {/* 위쪽 고정: 버튼 · 권 현황 · 안내 띠 · 제목 · 보기/정렬 — 스크롤해도 붙어 있고 캐릭 목록만 움직임 */}
      <div className="barracks-sticky">
        {/* 메인 버튼 2개 (2026-11-28): 캐릭 뽑기 · 합성. 능력치·특수능력 변경은 캐릭을 누르면 */}
        <div className="barracks-actions two">
          <button title="병사 뽑기" className={`act draw ${tickets.draw ? '' : 'empty'}`} onClick={() => void draw()} disabled={!!mode || busy}>
            <span className="big">
              <Icon name="ticket" />
            </span>
            <span className="label">병사 뽑기</span>
            {tickets.draw > 0 && <b className="badge">{badgeText(tickets.draw)}</b>}
          </button>
          <button title="병사 합성" className={`act merge ${mode ? 'on' : ''}`} onClick={() => (mode ? setMode(null) : setPopup({ kind: 'mergePick' }))}>
            <span className="big">
              <Icon name="flask" />
            </span>
            <span className="label">합성</span>
          </button>
        </div>
        {/* 가진 티켓 한 줄 = 아이콘 + 장 수 (2026-11-29): 능력치 변경 보통 동 · 상급 은 · 최상급 금 · 특수능력 변경 · 부여. 0장은 흐리게, 이름은 길게 누르면(title) */}
        <div className="ticket-line icons">
          {/* 무지개 티켓도 맨 끝에 (2026-12-04, 옛 계정은 값이 없을 수 있어 ?? 0) */}
          {/* 희귀급·전설급(2026-12-07)은 가진 게 있을 때만 — 280px 한 줄 유지 */}
          {(['statNormal', 'statHigh', 'statTop', ...RARE_STAT_GRADES.filter((g) => (tickets[g] ?? 0) > 0), 'ability', 'abilityGrant', 'rainbow', ...((tickets.commanderLevel ?? 0) > 0 ? ['commanderLevel'] : [])] as TicketKind[]).map((k) => (
            <span key={k} className={tickets[k] ? '' : 'zero'} title={`${TICKET_NAMES[k].replace('\u00a0', ' ')} ${tickets[k] ?? 0}장`}>
              <Icon name={TICKET_ICON[k]} /> <b>{tickets[k] ?? 0}</b>
            </span>
          )).map((el) => {
            // 무지개 칸 = 병사 티켓 합계 (2026-12-15 사용자, v184: 무지개 + 총사령관 · 사령관 · 모범병사 티켓). 종류별은 길게 누르면 · 아래 띠
            if (el.key !== 'rainbow') return el
            const parts = (['rainbow', ...UNIT_TICKET_KINDS] as const).map((k) => [k, tickets[k] ?? 0] as const)
            const sum = parts.reduce((a, [, n]) => a + n, 0)
            return (
              <span key="rainbow" className={sum ? '' : 'zero'} title={parts.map(([k, n]) => `${TICKET_NAMES[k].replace(/\u00a0/g, ' ')} ${n}장`).join(' · ')}>
                <Icon name="rainbow" /> <b>{sum}</b>
              </span>
            )
          })}
        </div>
        {/* 병사 티켓 띠 (2026-12-15 사용자, v184: 상자에서 나온 총사령관 · 사령관 · 모범병사 티켓) + 무지개 티켓 띠 (2026-12-04, 안 D): 가진 게 있을 때만 */}
        {!mode &&
          ([...UNIT_TICKET_KINDS, 'rainbow'] as const).map((k) =>
            (tickets[k] ?? 0) > 0 ? (
              <div key={k} className={`rainbow-strip tk-${k}`}>
                <span className="rs-text">
                  <Icon name={TICKET_ICON[k]} /> {TICKET_NAMES[k].replace(/\u00a0/g, ' ')} <b>{tickets[k]}장</b>
                </span>
                <button className="rs-btn" disabled={busy} onClick={() => void (k === 'rainbow' ? drawRainbow() : useUnitTicket(k))}>
                  {k === 'rainbow' ? '뽑기' : '받기'}
                </button>
              </div>
            ) : null,
          )}

        {!mode && topTicketCount(account.topTickets) > 0 && (
          <div className="rainbow-strip tk-top">
            <span className="rs-text">
              <Icon name="sparkle" /> 최상급 특수능력 티켓 <b>{topTicketCount(account.topTickets)}장</b>
            </span>
            <button className="rs-btn" onClick={() => setPopup({ kind: 'topTickets' })}>
              보기
            </button>
          </div>
        )}
        {mode?.kind === 'promote' && (
          <div className="mode-bar">
            <div className="merge-calc">
              <div className="mc-what">
                <b>{PROMOTE[mode.to].name}</b> 만들기 · {PROMOTE[mode.to].from} {PROMOTE[mode.to].count}명
              </div>
              <div className="mc-count">
                {mode.ids.length} / {PROMOTE[mode.to].count}명{promoteOk && <span className="mc-ok"> ✓</span>}
              </div>
              <div className="mc-hint">{promoteOk ? '[합성하기]를 눌러 주세요.' : `${PROMOTE[mode.to].from}만 고를 수 있어요 (흐린 병사는 안 돼요)`}</div>
            </div>
            <button onClick={() => setPopup({ kind: 'mergePick' })}>바꾸기</button>
            <button className="primary inline" disabled={!promoteOk} onClick={() => void doPromote(mode.to, mode.ids)}>
              합성하기
            </button>
            <button onClick={() => setMode(null)}>취소</button>
          </div>
        )}
        {mode?.kind === 'letter' && (() => {
          const target = units.find((x) => x.id === mode.unitId)
          const ok = mode.ids.length === LETTER_SWAP_COST
          return (
            <div className="mode-bar letter-bar">
              <div className="merge-calc">
                <div className="mc-what">
                  <b>사령관 {target ? unitLetter(target) ?? '' : ''}</b> 알파벳 바꾸기 · 병사 {LETTER_SWAP_COST}명
                </div>
                <div className="mc-count">
                  {mode.ids.length} / {LETTER_SWAP_COST}명
                  {letterTier === 'mixed' ? <> · 색 섞임 → <b>A~Z 전체</b></> : letterTier !== null && <> · {TIER_SHORT[letterTier]} → <LetterTierTiles tier={letterTier} have={units.map(unitLetter).filter((l): l is string => !!l)} /></>}
                  {ok && <span className="mc-ok"> ✓</span>}
                </div>
                <div className="mc-hint">{ok ? '[바꾸기]를 눌러 주세요.' : '같은 색만 넣으면 그 색 알파벳 · 섞으면 A~Z 전체 (무지개·계급 제외)'}</div>
              </div>
              <button disabled={letterTier === null || ok} onClick={letterAutoFill}>
                자동 채우기
              </button>
              <button className="primary inline" disabled={!ok} onClick={() => void doLetter(mode.unitId, mode.ids)}>
                바꾸기
              </button>
              <button onClick={() => setMode(null)}>취소</button>
            </div>
          )
        })()}
        {mode?.kind === 'merge' && (
          <div className="mode-bar merge-bar">
            {/* 계산: n명 → 몇 장 + (남는 사람 / 단위) — 2026-11-28 */}
            {(() => {
              const n = mergeIds.length
              const full = Math.floor(n / mergeCost)
              const rem = n % mergeCost
              return (
                <div className="merge-calc">
                  <div className="mc-what">
                    <b>{TICKET_NAMES[mode.target]}</b> · {mergeCost}명에 1장
                  </div>
                  <div className="mc-count">
                    {n}명 → <b>{full}장</b>
                    {rem > 0 && (
                      <span className="mc-rem">
                        {' '}
                        + ({rem}/{mergeCost})
                      </span>
                    )}
                    {rem === 0 && full > 0 && <span className="mc-ok"> ✓</span>}
                  </div>
                  {rem > 0 && (
                    <div className="mc-hint">
                      {mergeCost - rem}명 더 고르면 {full + 1}장{full > 0 ? ` · 또는 ${rem}명 빼면 ${full}장` : ''} — 딱 맞아야 합성돼요.
                    </div>
                  )}
                  {n === 0 && <div className="mc-hint">합성할 병사를 누르세요.</div>}
                </div>
              )
            })()}
            <button disabled={!shown.length} onClick={() => void mergeSelectAll()}>{mergeShownAll ? '선택 해제' : '전체 선택'}</button>
            <button onClick={() => setPopup({ kind: 'mergePick' })}>티켓 변경</button>
            <button className="primary inline" disabled={!mergeOk} onClick={() => setPopup({ kind: 'mergeConfirm', target: mode.target, ids: mergeIds })}>
              합성하기
            </button>
            <button onClick={() => setMode(null)}>취소</button>
          </div>
        )}

        {/* 인원 · 보기 · 정렬 한 줄 (2026-11-28, "막사 (n/100명)" 제목 줄 대신) */}
        <RosterTools cfg={cfg} view={props.view} onChange={props.onView} roster={units} alphaCount={(account.structures ?? []).length} groups={groupOptions} groupId={group?.id} onGroup={props.onGroup} lead={<><b>{units.length}</b> / {rosterCap(cfg, account)}</>} />
      </div>
      {alphaView && <AlphaMerge groupNames={props.groupNames} structures={account.structures ?? []} unitLetters={units.map(unitLetter).filter((l): l is string => !!l)} placed={props.placedIds} sort={props.view.sort} busy={busy} onMerge={(ids) => send({ type: 'mergeStructures', ids })} onBind={(ids) => send({ type: 'bindStructures', ids })} cfg={cfg} units={units} onReroll={(structureId, materialIds) => send({ type: 'rerollStructure', structureId, materialIds })} />}
      {!alphaView && units.length === 0 && <p className="empty-note">
          아직 병사가 없어요.
          <br />위 <b>병사 뽑기</b>로 첫 병사를 뽑아 보세요!
        </p>}
      <ul className="roster picking">
        {!alphaView && shown.map((u) => (
          <UnitRow key={u.id} u={u} cfg={cfg} groups={props.groupNames.get(u.id)} selected={mode ? mergeIds.includes(u.id) : u.id === lastId} dim={(mode?.kind === 'promote' && !promoteInput(cfg, mode.to, u)) || (mode?.kind === 'letter' && !letterPickable(u))} onPick={onPick} />
        ))}
      </ul>
      {members && !mode && groupOptions.find((g) => g.id === group?.id)?.count === 0 && <p className="empty-note">이 그룹에 남은 병사가 없어요.</p>}
      {members && !mode && (account.structures ?? []).some((st) => members.has(st.id)) && <AlphaMerge only={members} groupNames={props.groupNames} structures={account.structures ?? []} unitLetters={units.map(unitLetter).filter((l): l is string => !!l)} placed={props.placedIds} sort={props.view.sort} busy={busy} onMerge={async () => null} onBind={async () => null} cfg={cfg} units={units} onReroll={async () => null} />}

      {popup && <BarracksPopup groupNames={props.groupNames} topTickets={account.topTickets} onTopTicket={doTopTicket} onSellTop={sellTopTicket} onOpenGuide={() => { setPopup(null); props.onOpenGuide?.() }} popup={popup} cfg={cfg} units={units} itemLetters={structureLetters(account.structures ?? [])} tickets={tickets} rosterMax={rosterCap(cfg, account)} gold={account.gold ?? 0} onBuy={doBuy} onClose={() => setPopup(null)} onStat={doStat} onAbility={doAbility} onGrant={doGrant} onDrawAll={drawAll} onDrawRainbow={drawRainbow} onLevelCommander={levelCommander} onDisband={disband} onLetterStart={(u) => {
            setMode({ kind: 'letter', unitId: u.id, ids: [] })
            setPopup(null)
          }} dev={props.dev} onDevSave={devSave} onMerge={doMerge} onMergeTarget={(target) => {
            setMode({ kind: 'merge', target, ids: mode?.kind === 'merge' ? mode.ids : [] })
            setPopup(null)
          }} onPromoteTarget={(to) => {
            setMode({ kind: 'promote', to, ids: [] })
            setPopup(null)
          }} setPopup={setPopup} usedStages={props.usedStages} />}
    </section>
  )
}

/**
 * 팝업 위치 규칙 (2026-11-28):
 * 기준 하나: "이 창에서 같은 캐릭에 대해 다음 행동을 할 수 있는가?"
 * - 있으면 sheet(아래에서 올라옴): 캐릭 창 · 등급 고르기 · 유지 고르기 · 특수능력 변경 확인 · 변경 결과(다시 바꾸기)
 * - 없으면 가운데: 확인만 누르는 결과(뽑기 · 합성 · 탄 결과)와 경고 확인(합성 확인 · 진행 중 탄 나가기 · 초기화)
 */
function Modal({ title, children, onClose, sheet }: { title: string; children: ReactNode; onClose: () => void; sheet?: boolean }) {
  return (
    <div className={`modal-back ${sheet ? 'sheet' : ''}`} onClick={onClose}>
      <div className={`modal ${sheet ? 'sheet' : ''}`} onClick={(e) => e.stopPropagation()}>
        {title && <h3>{title}</h3>}
        {children}
      </div>
    </div>
  )
}

/** 캐릭 자세히 (창 위쪽): 큰 얼굴 · 이름 · 등급·점수 · 능력치 5개(뜻 포함) · 특수능력 전체 설명 */
/** keep: 능력치 변경(상급·최상급)에서 유지할 능력치를 능력치 줄 체크로 고를 때 (2026-11-28) */
export function UnitDetail({ u, cfg, groups, keep, stages, ownedLetters, itemLetters, liveStats }: { /** 속한 배치 그룹 이름 (2026-12-23) */ groups?: readonly string[]; /** 황금 상자 알파벳 글자 (2026-12-15, 알파벳 상세 창에서 따로) */ itemLetters?: readonly string[]; u: UnitInstance; cfg: DefenseConfig; keep?: { picked: StatKey[]; need: number; onToggle: (k: StatKey) => void }; /** 이 병사가 배치된 스테이지 글 (2026-12-01 사용자, 막사 자세히만). 빈 글 = 없음, undefined = 안 보임 */ stages?: string; /** 막사에 있는 사령관 글자 전부 (단어 목록 창에 불 켜기, 2026-12-11 사용자). 없으면 이 병사 글자만 */ ownedLetters?: readonly string[]; liveStats?: { stats: RealStatValues; title: string; note?: string } }) {
  const look = unitLook(cfg, u)
  const b = baseStats(cfg, u)
  const ab = abilityText(u)
  const letter = unitLetter(u)
  /** 능력치 한 줄 = 이름 · 값 · 최소 ━━●━━ 최대 막대 (2026-11-28). 유지 선택(keep)에서는 특수능력 보정을 뺀 순수 능력치와 만땅(MAX)을 표시 */
  const row = (key: StatKey, label: string, now: number, orig: number, unit: string, min: number, max: number) => {
    const shown = keep ? orig : now
    const buffed = !keep && now !== orig
    const isMax = !!keep && orig >= max
    const pos = (v: number) => Math.max(0, Math.min(100, ((v - min) / Math.max(1, max - min)) * 100))
    const on = !!keep?.picked.includes(key)
    const full = !!keep && keep.picked.length >= keep.need
    return (
      <li
        className={keep ? `pickable ${isMax ? 'is-max' : ''} ${on ? 'keep-on' : ''} ${!on && full ? 'keep-off' : ''}` : ''}
        onClick={keep ? () => keep.onToggle(key) : undefined}
        role={keep ? 'checkbox' : undefined}
        aria-checked={keep ? on : undefined}
      >
        {keep && <span className={`keep-box ${on ? 'on' : ''}`}>{on ? '✓' : ''}</span>}
        <span className="k">{label}</span>
        <span className="v">
          <b className={buffed ? 'up' : ''}>{shown}</b>
          {unit}
          {buffed && <small className={now > orig ? 'up' : ''}>{now > orig ? '▲' : '▼'}</small>}
        </span>
        <span className="sbar">
          <i>{min}</i>
          <span className="track">
            {/* 손잡이가 막대 끝에서 반쯤 삐져나가 숫자에 붙지 않게, 손잡이 중심이 움직이는 길이 = 막대 − 손잡이 폭 */}
            <span className="fill" style={{ width: `calc(7px + (100% - 14px) * ${pos(shown) / 100})` }} />
            <span className={`knob ${buffed ? 'up' : ''}`} style={{ left: `calc(7px + (100% - 14px) * ${pos(shown) / 100})` }} />
          </span>
          <i>{max}</i>
        </span>
      </li>
    )
  }
  const score = statScore(cfg, u)
  return (
    <div className="unit-detail">
      <div className="ud-head">
        <UnitFace body={look.body} tool={look.tool} rainbow={look.tier === 6} big />
        <div className="ud-title">
          <div className="ud-name-row">
            <b className={`tier-pill t${look.tier} ${look.special ?? ''}`}>{look.title}</b>
            <CommanderLevelBadge u={u} big />
          </div>
          {/* 등급 사다리 (2026-11-28): 흰 - 노랑 - 초록 - 파랑 - 보라 - 무지개, 내 등급만 크게 */}
          <div className="tier-ladder" aria-label={`${look.tierName} 등급`}>
            {STAT_TIERS.map((t, i) => (
              <span key={t.tier} className={`tl-step ${t.tier === look.tier ? 'me' : ''} ${t.tier < look.tier ? 'past' : ''}`}>
                {i > 0 && <i className="tl-line" />}
                <b className={`tl-dot t${t.tier}`} title={`${t.name} (${t.min}점~)`} />
              </span>
            ))}
          </div>
          <div className="dim ud-score">{score}점</div>
        </div>
      </div>
      {liveStats ? (
        <div className="ud-live">
          <div className="ud-live-head"><b>{liveStats.title}</b><span>막사 기준</span></div>
          <ul className="ud-stats">
            {([
              ['atk', '공격력', ''],
              ['range', '사거리', '칸'],
              ['attackSpeed', '공속', ''],
              ['agility', '명중률', ''],
              ['resist', '저항', ''],
            ] as const).map(([stat, label, suffix]) => {
              const current = liveStats.stats[stat]
              return (
                <li key={stat}>
                  <span className="k">{label}</span>
                  <b className={current > b[stat] ? 'up' : current < b[stat] ? 'down' : undefined}>{fmtCompact(current)}{suffix}</b>
                  <small>{fmtCompact(b[stat])}{suffix}</small>
                </li>
              )
            })}
          </ul>
          <p className="ud-live-note">
            <b>초당 공격력 {fmtCompact(liveStats.stats.atk * liveStats.stats.attackSpeed)}</b>
            {liveStats.note && <span>{liveStats.note}</span>}
            <span>{buffSources(u, liveStats.stats).join(' · ') || '받는 버프 없음'}</span>
            <span>피해 = 공격력 − 슬라임 방어력 (최소 1)</span>
          </p>
        </div>
      ) : (
        <ul className={`ud-stats tier-t${look.tier} ${keep ? 'picking' : ''}`}>
          {row('atk', '공격력', b.atk, u.atk, '', cfg.atk.min, cfg.atk.max)}
          {row('range', '사거리', b.range, u.range, '칸', cfg.range.min, cfg.range.max)}
          {row('attackSpeed', '공속', b.attackSpeed, u.attackSpeed, '', cfg.attackSpeed.min, cfg.attackSpeed.max)}
          {row('agility', '명중률', b.agility, u.agility, '', cfg.agility.min, cfg.agility.max)}
          {row('resist', '저항', b.resist, unitResist(u), '', cfg.resist.min, cfg.resist.max)}
        </ul>
      )}
      {/* 사령관·총사령관·전설 고유 능력 (2026-11-29, 12-01 계급, 12-08 5렙+/10렙+ 개편): 뽑는 특수능력과 별개 */}
      {(look.special === 'commander' || look.special === 'supreme' || look.special === 'legend') && (() => {
        const m = moraleOf(u)
        const mul = moraleMulBpOf(u)
        const mulText = mul > 10_000 ? fmtMul(mul) : ''
        const radius = moraleRadiusOf(u)
        const area = radius === Infinity ? '판 전체' : radius === 2 ? '주변 5×5(24칸)' : '주변 8칸'
        const selfBuffed = u.rank === 'legend' ? statsWithMorale(cfg, u, m, mul) : null
        const buffDetails = (
          <div className="ab2 big unique-ab">
            <p className="ab2-box">
              <strong className="ab-desc morale-summary">
                {area} · {mulText ? `${mulText} 후 ` : ''}+{m}
              </strong>
              <span className="ab-note">본인을 포함한 범위 안 아군에게 판 내내 적용</span>
              <span className="ab-note">
                공격력 · 공속 · 명중률 · 저항{mulText ? ` ${mulText} 후` : ''} +{m} · 공속 최대 10 · 사거리 +{Math.min(2, m)}칸(최대 +2) · 여럿이 겹치면 가장 센 것 하나 · 봉인되면 꺼짐
              </span>
              {selfBuffed && (
                <span className="ab-note">
                  전투 적용(본인): 공격 {fmtCompact(selfBuffed.atk)} · 사거리 {selfBuffed.range} · 공속 {Math.min(10, selfBuffed.attackSpeed)} · 명중 {fmtCompact(selfBuffed.agility)} · 저항 {fmtCompact(selfBuffed.resist)}
                </span>
              )}
            </p>
            {u.rank && (
              <p className="ab2-box rank-note">
                <span className="ab-desc">
                  {RANK_NAMES[u.rank]}: 기본 능력치 × {RANK_STATS[u.rank].mulBp / 10000} (반올림) · 사거리 +{RANK_STATS[u.rank].rangePlus} · 공속 최대 10
                </span>
                {u.rank === 'legend' && (
                  <>
                    <span className="ab-note">Lv.{commanderLevelOf(u)} · 1렙 ×1.01 · 2렙 ×1.02 · 3렙 ×1.03… 복리(30렙+ ×1.30 상한) 후 +max(2, Lv)</span>
                    <span className="ab-note">Lv.5 판 전체 개방 · Lv.10 최상급 특수능력 2번째 칸 해금</span>
                  </>
                )}
                <span className="ab-note">능력치 변경 티켓은 못 써요 · 특수능력 변경은 돼요.</span>
              </p>
            )}
          </div>
        )
        return (
          <div className="unit-detail-links">
            <button type="button" aria-haspopup="dialog" onClick={() => void showRichAlert(buffDetails, '사기 충전 버프')}>
              사기 충전{m > 1 ? ` +${m}` : ''} <span className="buff-label">(버프)</span> <span aria-hidden="true">›</span>
            </button>
            {letter && (
              <button type="button" aria-haspopup="dialog" onClick={() => void showWordGuide(ownedLetters ?? [letter], 'owned', letter, itemLetters)}>
                알파벳 <span className="letter-tile">{letter}</span> <span aria-hidden="true">›</span>
              </button>
            )}
          </div>
        )
      })()}
      {ab && u.ability ? (
        <div className="ab2 big">
          <b className="ab2-title">
            {u.ability2 ? '특수능력 1' : '특수능력'}: <span>{ab.name}</span>
          </b>
          {/* 뽑을 수 있는 값 전부 + 이 캐릭이 뽑은 값 강조 (2026-11-28) */}
          <AbBox measureKey={JSON.stringify(u.ability)}>
            <AbilityRolls ability={u.ability} />
          </AbBox>
        </div>
      ) : (
        <p className="dim">특수능력 없음 — 부여 티켓으로 붙이거나, 능력치 변경 때 5% 확률로 생겨요.</p>
      )}
      {u.ability2 ? (
        <div className="ab2 big">
          <b className="ab2-title">
            특수능력 2: <span>{ABILITY_NAMES[u.ability2.kind]}</span>
          </b>
          <AbBox measureKey={JSON.stringify(u.ability2)}>
            <AbilityRolls ability={u.ability2} />
          </AbBox>
        </div>
      ) : u.rank === 'legend' ? (
        <p className="dim" style={{ marginTop: 8, fontSize: 12 }}>
          특수능력 2: Lv.{COMMANDER_ABILITY2_LEVEL}이 되면 최상급 특수능력 1개가 더 열려요 (같은 능력은 안 나와요).
        </p>
      ) : null}
      {!!groups?.length && (
        <div className="ud-groups">
          <b>그룹</b>
          <GroupTags names={groups} />
        </div>
      )}
      {stages !== undefined && (
        <p className={`ud-used ${stages ? '' : 'none'}`}>
          <Icon name="swords" />
          {stages ? (
            <>
              <span className="ud-used-k">출전 중</span>
              {/* 묶음마다 줄바꿈 안 되게, 넘치면 묶음 사이에서만 줄바꿈 */}
              <span className="ud-used-v">
                {stages.split(' · ').map((s, i) => (
                  <b key={i}>{s}</b>
                ))}
              </span>
            </>
          ) : (
            '배치된 스테이지 없음'
          )}
        </p>
      )}
    </div>
  )
}

/** 합성 확인 창: 넣는 병사 목록 · 누르면 그 위에 병사 자세히 창이 겹쳐 뜸 (2026-11-29) */
function MergeConfirm({ units: list, groupNames, target, cfg, onClose, onMerge }: { units: UnitInstance[]; groupNames: ReadonlyMap<string, readonly string[]>; target: ShopTicketKind; cfg: DefenseConfig; onClose: () => void; onMerge: () => void }) {
  const [pick, setPick] = useState<UnitInstance | null>(null)
  useBackClose(!!pick, () => setPick(null))
  // 아까운 병사(파랑 이상 · 특수능력 있음)가 섞였으면 한 번 더 알려 줌
  const precious = list.filter((u) => statTier(cfg, u).tier >= 4 || u.ability)
  const n = list.length / MERGE_COST[target]
  const grouped = groupWarn(list.map((u) => u.id), groupNames)
  return (
    <>
      <Modal title={`${list.length}명 합성`} onClose={onClose}>
        <p>
          받는 것: <b>{TICKET_NAMES[target]} {n}장</b>
          {/* 확률 안내는 무조건 2번째 줄 (2026-11-29) */}
          {target === 'statNormal' && (<><br /><span className="dim">(장마다 1% A급 · 5% B급)</span></>)}
        </p>
        {/* 문장마다 한 줄 (2026-11-29) */}
        {precious.length > 0 && (
          <p className="warn">
            <Icon name="warn" /> 좋은 병사 {precious.length}명이 들어 있어요.
            <br />
            (파랑 이상이거나 특수능력이 있어요)
            <br />
            합성하면 사라져요.
          </p>
        )}
        {grouped && (
          <p className="warn pre">
            <Icon name="warn" /> {grouped}
          </p>
        )}
        {/* 창 안 병사 목록 = 모두 뽑기와 같은 모양(얼굴·이름 / 능력치 / 특수능력, 병사마다 구분선), 누르면 자세히 */}
        <ul className="roster drawn-list">
          {list.map((u) => (
            <UnitRow key={u.id} u={u} cfg={cfg} groups={groupNames.get(u.id)} stacked onClick={() => setPick(u)} />
          ))}
        </ul>
        <div className="row end">
          <button onClick={onClose}>취소</button>
          <button className="primary inline" onClick={onMerge}>
            합성하기
          </button>
        </div>
      </Modal>
      {pick && <UnitPeek u={pick} cfg={cfg} onClose={() => setPick(null)} />}
    </>
  )
}

/** 목록 창 위에 겹쳐 뜨는 병사 자세히 (2026-11-29): 닫으면 아래 목록이 스크롤 위치 그대로 남음 */
function UnitPeek({ u, cfg, onClose }: { u: UnitInstance; cfg: DefenseConfig; onClose: () => void }) {
  return (
    <Modal title="" onClose={onClose}>
      <div className="drawn-detail">
        <UnitDetail u={u} cfg={cfg} />
      </div>
      <div className="row end">
        <button className="primary inline" onClick={onClose}>
          닫기
        </button>
      </div>
    </Modal>
  )
}

/** 뽑기 덤 알림 (1% 럭키) */
function DrawBonus({ n }: { n: number }) {
  return (
    <p className="draw-bonus">
      <span className="lucky-tag">LUCKY!</span>
      <Icon name="rerollBronze" /> 능력치 변경 티켓(보통) <b>+{n}</b>
    </p>
  )
}

/** 모두 뽑기 결과 (2026-11-29): 막사와 같은 보기(능력 있음/없음) · 정렬로 목록, 창 안에서만 스크롤 */
function DrawnMany({ units, bonus, cfg, onClose }: { units: UnitInstance[]; bonus: number; cfg: DefenseConfig; onClose: () => void }) {
  const [view, setView] = useState<RosterView>({ filter: 'all', sort: 'score' })
  // 목록에서 누른 병사 → 그 위에 자세히 창이 겹쳐 뜸 (2026-11-29)
  const [pick, setPick] = useState<UnitInstance | null>(null)
  useBackClose(!!pick, () => setPick(null))
  const list = useMemo(() => viewRoster(cfg, units, view), [cfg, units, view])
  return (
    <>
      <Modal title={`${units.length}명이 왔어요!`} onClose={onClose}>
        {bonus > 0 && <DrawBonus n={bonus} />}
        <div className="drawn-tools">
          <RosterTools cfg={cfg} view={view} onChange={setView} roster={units} />
        </div>
        <ul className="roster drawn-list">
          {list.map((u) => (
            <UnitRow key={u.id} u={u} cfg={cfg} stacked onPick={setPick} />
          ))}
          {list.length === 0 && <p className="dim">해당하는 병사가 없어요.</p>}
        </ul>
        <div className="row end">
          <button className="primary inline" onClick={onClose}>
            확인
          </button>
        </div>
      </Modal>
      {pick && <UnitPeek u={pick} cfg={cfg} onClose={() => setPick(null)} />}
    </>
  )
}

function BarracksPopup(props: {
  popup: NonNullable<Popup>
  /** 설정 > 능력 설명의 티켓 설명 열기 */
  onOpenGuide?: () => void
  cfg: DefenseConfig
  units: UnitInstance[]
  /** 황금 상자 알파벳 글자 (2026-12-15) — 알파벳 상세 창에서 사령관 글자와 따로 보여 줌 */
  itemLetters: readonly string[]
  tickets: Account['tickets']
  /** 막사 최대 인원 (전설이 있으면 확장, rosterCap) */
  rosterMax: number
  gold: number
  onBuy: (kind: ShopTicketKind) => Promise<void>
  onClose: () => void
  onStat: (g: StatGrade, u: UnitInstance, keep: StatKey[], redo?: boolean) => Promise<void>
  onAbility: (u: UnitInstance, slot?: 1 | 2, redo?: boolean) => Promise<void>
  onGrant: (u: UnitInstance, asked?: boolean) => Promise<void>
  onDrawAll: () => Promise<void>
  onDrawRainbow: () => Promise<void>
  onLevelCommander: (u: UnitInstance) => Promise<void>
  onDisband: (u: UnitInstance) => Promise<void>
  onLetterStart: (u: UnitInstance) => void
  onMerge: (target: ShopTicketKind, ids: string[]) => Promise<void>
  onMergeTarget: (target: ShopTicketKind) => void
  onPromoteTarget: (to: PromoteTo) => void
  setPopup: (p: Popup) => void
  topTickets: Account['topTickets']
  onTopTicket: (u: UnitInstance, kind: AbilityKind, slot: 1 | 2) => Promise<void>
  onSellTop: (kind: AbilityKind) => Promise<void>
  dev?: boolean
  onDevSave: (u: UnitInstance) => Promise<void>
  usedStages?: (unitId: string) => string
  groupNames: ReadonlyMap<string, readonly string[]>
}) {
  const { popup: pp, cfg, onClose } = props
  const one = (u: UnitInstance) => (
    <ul className="roster">
      {/* 창이 좁아 능력치를 얼굴 아래 줄 폭 전체로 (2026-11-29) */}
      <UnitRow u={u} cfg={cfg} stacked />
    </ul>
  )
  switch (pp.kind) {
    case 'unit': {
      const u = props.units.find((x) => x.id === pp.unitId)
      if (!u) return null
      const rareCount = RARE_STAT_GRADES.reduce((t, g) => t + (props.tickets[g] ?? 0), 0)
      const canRerollStats = !u.rank && unitLook(cfg, u).special !== 'commander'
      const rareMode = !!pp.rare && rareCount > 0 && canRerollStats
      // 티켓이 없으면 그 버튼은 [골드로 사기] (2026-12-01 사용자: 상점에 갔다 와서 병사를 다시 찾는 게 불편) — 사면 배지 1, 한 번 더 누르면 사용
      const buying = (k: ShopTicketKind) => props.tickets[k] < 1
      const cantBuy = (k: ShopTicketKind) => buying(k) && props.gold < SHOP_PRICES[k]
      const buyLine = (k: ShopTicketKind) => (
        <span className="a-sub">
          {props.gold < SHOP_PRICES[k] ? '골드 부족 · ' : '구매 · '}
          <Icon name="coin" /> {SHOP_PRICES[k].toLocaleString()}
        </span>
      )
      return (
        <Modal title="" onClose={onClose} sheet>
          <button className="sheet-close" aria-label="닫기" onClick={onClose}>
            <Icon name="close" />
          </button>
          <UnitDetail u={u} cfg={cfg} groups={props.groupNames.get(u.id)} stages={props.usedStages?.(u.id)} ownedLetters={props.units.map(unitLetter).filter((l): l is string => !!l)} itemLetters={props.itemLetters} />
          {u.rank === 'legend' && (() => {
            const lv = commanderLevelOf(u)
            const fails = commanderFailsOf(u)
            const cost = commanderLevelCost(lv, fails)
            const baseCost = commanderBaseLevelCost(lv)
            const chanceBp = commanderLevelChanceBp(lv, fails)
            const have = props.tickets.commanderLevel ?? 0
            const sub =
              cost === 0
                ? '무료 확정 · 티켓 0장'
                : chanceBp >= 10_000
                  ? `확정 · 티켓 ${have} / ${cost}장`
                  : cost < baseCost
                    ? `성공 ${chanceBp / 100}% · 할인 ${cost}장(원래 ${baseCost}) · 보유 ${have}장`
                    : `성공 ${chanceBp / 100}% · 티켓 ${have} / ${cost}장`
            return (
              <div className="ud-actions commander-level-action">
                <button className="act stat grade-statLegend" disabled={have < cost} onClick={() => void props.onLevelCommander(u)}>
                  <span className="a-main"><Icon name="crown" /> 레벨업 Lv.{lv} → Lv.{lv + 1}</span>
                  <span className="a-sub">{sub}</span>
                </button>
                {/* 레벨업하면 바뀌는 사기 충전 (2026-12-12 사용자) */}
                <p className="lv-diff">
                  사기 충전 {commanderLevelDiff(lv).join(' · ')}
                  {lv + 1 === COMMANDER_ABILITY2_LEVEL && !u.ability2 ? ' · 특수능력 2 열림' : ''}
                </p>
                {/* 출전 규칙 안내 (2026-12-10 사용자: 잘 보이는 곳에 명시) */}
                <p className="rule-note"><Icon name="crown" /> 총사령관은 한 판에 <b>1명</b>만 출전할 수 있어요.</p>
              </div>
            )
          })()}
          {u.rank === 'supreme' && (
            <div className="ud-actions four letter-action">
              <button className="act stat" onClick={() => props.onLetterStart(u)}>
                <span className="a-main">
                  <span className="letter-tile sm">{unitLetter(u) ?? '?'}</span> 알파벳 바꾸기
                </span>
                <span className="a-sub">병사 {LETTER_SWAP_COST}명: 같은 색 → 그 색 알파벳 · 섞임 → A~Z</span>
              </button>
            </div>
          )}
          {/* 특별 티켓 보기 (2026-12-07 사용자): 4개 대신 희귀급·전설급 2개 */}
          {rareMode ? (
            <div className="ud-actions four">
              {RARE_STAT_GRADES.map((g) => (
                <button key={g} className={`act stat grade-${g}`} disabled={!!u.rank || (props.tickets[g] ?? 0) < 1} onClick={() => props.setPopup({ kind: 'statPick', grade: g, unit: u, keep: [] })}>
                  <span className="a-main">
                    <Icon name={TICKET_ICON[g]} /> 능력치 · {GRADE_SHORT[g]}
                  </span>
                  <span className="a-sub">{`${STAT_TICKET_KEEP[g]}개 유지하고 ${STAT_KEYS.length - STAT_TICKET_KEEP[g]}개 변경`}</span>
                  {(props.tickets[g] ?? 0) > 0 && <b className="badge">{badgeText(props.tickets[g] ?? 0)}</b>}
                </button>
              ))}
            </div>
          ) : (
          <>
          {/* 바로 쓰기 4개 (2026-11-28): 능력치 변경 보통·상급·최상급 · 특수능력 변경 — 등급 고르는 단계 없이 바로. 총사령관 10렙+(2슬롯)은 1·2번 슬롯 골라서 변경 */}
          <div className={canRerollStats || u.ability2 ? 'ud-actions four' : 'ud-actions four ability-only'}>
            {canRerollStats && STAT_GRADES.map((g) => (
              <button key={g} className={`act stat grade-${g} ${buying(g) ? 'buy' : ''}`} disabled={!!u.rank || cantBuy(g)} onClick={() => (buying(g) ? void props.onBuy(g) : STAT_TICKET_KEEP[g] === 0 ? void props.onStat(g, u, []) : props.setPopup({ kind: 'statPick', grade: g, unit: u, keep: [] }))}>
                {/* 문구 (2026-11-30 사용자: 더 분명하게): 윗줄 = 어떤 티켓, 아랫줄 = 무엇이 바뀌나 (티켓이 없으면 값) */}
                <span className="a-main">
                  <Icon name={TICKET_ICON[g]} /> 능력치 · {GRADE_SHORT[g]}
                </span>
                {buying(g) && !u.rank ? buyLine(g) : <span className="a-sub">{STAT_TICKET_KEEP[g] ? `${STAT_TICKET_KEEP[g]}개 유지하고 ${STAT_KEYS.length - STAT_TICKET_KEEP[g]}개 변경` : `${STAT_KEYS.length}개 모두 변경`}</span>}
                {props.tickets[g] > 0 && <b className="badge">{badgeText(props.tickets[g])}</b>}
              </button>
            ))}
            {/* 4번째 칸: 특수능력 있으면 "변경"(2슬롯이면 1·2번 개별 선택), 없으면 "부여" */}
            {u.ability && u.ability2 ? (
              ([1, 2] as const).map((slot) => (
                <button key={slot} className={`act ability ${buying('ability') ? 'buy' : ''}`} disabled={cantBuy('ability')} onClick={() => void (buying('ability') ? props.onBuy('ability') : props.onAbility(u, slot))}>
                  <span className="a-main">
                    <Icon name="sparkle" /> 특수능력 {slot} 변경
                  </span>
                  {buying('ability') ? buyLine('ability') : <span className="a-sub">{slot === 1 ? ABILITY_NAMES[u.ability!.kind] : ABILITY_NAMES[u.ability2!.kind]} 교체</span>}
                  {props.tickets.ability > 0 && <b className="badge">{badgeText(props.tickets.ability)}</b>}
                </button>
              ))
            ) : u.ability ? (
              <button className={`act ability ${buying('ability') ? 'buy' : ''}`} disabled={cantBuy('ability')} onClick={() => void (buying('ability') ? props.onBuy('ability') : props.onAbility(u, 1))}>
                <span className="a-main">
                  <Icon name="sparkle" /> 특수능력 변경
                </span>
                {buying('ability') ? buyLine('ability') : <span className="a-sub">무작위로 능력 변경</span>}
                {props.tickets.ability > 0 && <b className="badge">{badgeText(props.tickets.ability)}</b>}
              </button>
            ) : (
              <button className={`act grant ${buying('abilityGrant') ? 'buy' : ''}`} disabled={cantBuy('abilityGrant')} onClick={() => void (buying('abilityGrant') ? props.onBuy('abilityGrant') : props.onGrant(u))}>
                <span className="a-main">
                  <Icon name="gift" /> 특수능력 부여
                </span>
                {buying('abilityGrant') ? buyLine('abilityGrant') : <span className="a-sub">무작위로 능력 부여</span>}
                {props.tickets.abilityGrant > 0 && <b className="badge">{badgeText(props.tickets.abilityGrant)}</b>}
              </button>
            )}
          </div>
          </>
          )}
          {/* 특별 티켓 안내 한 줄 (2026-12-07 사용자): 가진 게 있을 때만. 누르면 위 버튼이 특별 티켓 2개로 바뀜 (다시 누르면 원래 4개) */}
          {rareCount > 0 && canRerollStats && (
            <button className="rare-text" onClick={() => props.setPopup({ kind: 'unit', unitId: u.id, rare: !rareMode })}>
              {rareMode ? (
                <>‹ 원래 티켓으로</>
              ) : (
                <>
                  <Icon name="sparkle" /> 특별 티켓이 있네요! <u>보기 ›</u>
                </>
              )}
            </button>
          )}
          {/* 최상급 특수능력 티켓 (2026-12-23): 가진 게 있을 때만 */}
          {topTicketCount(props.topTickets) > 0 && (
            <button className="rare-text" onClick={() => props.setPopup({ kind: 'topTickets', unitId: u.id })}>
              <Icon name="sparkle" /> 최상급 특수능력 티켓 {topTicketCount(props.topTickets)}장 <u>쓰기 ›</u>
            </button>
          )}
          {/* 안내 한 줄 (2026-11-30 사용자): 한 번 물어본 뒤 적용(2026-12-16) + 자세한 설명 링크 (설정 > 능력 설명 > 티켓) */}
          <p className="ud-note">
            누르면 한 번 물어본 뒤 적용돼요 ·{' '}
            <button className="link" onClick={() => props.onOpenGuide?.()}>
              자세한 설명 ›
            </button>
          </p>
          {/* 총사령관 분해 (2026-12-10 사용자): 상세창 맨 아래 빨간 버튼 · 누르면 반드시 확인 창 */}
          {u.rank === 'legend' && (
            <button className="disband-btn" onClick={() => void props.onDisband(u)}>
              총사령관 분해 → 사령관 {DISBAND_COUNT}명
            </button>
          )}
          {/* 개발자 모드: 티켓 없이 능력치·특수능력을 직접 (2026-11-29) */}
          {props.dev && (
            <button className="dev-edit-btn" onClick={() => props.setPopup({ kind: 'devEdit', unit: u })}>
              <Icon name="wrench" /> 개발자: 직접 바꾸기
            </button>
          )}
        </Modal>
      )
    }
    case 'devEdit':
      return (
        <Modal title="" onClose={onClose} sheet>
          <button className="sheet-close" aria-label="닫기" onClick={onClose}>
            <Icon name="close" />
          </button>
          <DevUnitEditor cfg={cfg} unit={pp.unit} onCancel={() => props.setPopup({ kind: 'unit', unitId: pp.unit.id })} onSave={(u) => void props.onDevSave(u)} />
        </Modal>
      )
    case 'gradePick': {
      const u = props.units.find((x) => x.id === pp.unitId)
      if (!u) return null
      return (
        <Modal title="" onClose={onClose} sheet>
          <button className="sheet-close" aria-label="닫기" onClick={onClose}>
            <Icon name="close" />
          </button>
          <UnitDetail u={u} cfg={cfg} />
          <h4 className="sheet-step">능력치 변경 티켓 — 어떤 걸 쓸까요?</h4>
          <div className="grade-pick">
            {[...STAT_GRADES, ...RARE_STAT_GRADES.filter((g) => (props.tickets[g] ?? 0) > 0)].map((g) => {
              const keep = STAT_TICKET_KEEP[g]
              const n = props.tickets[g] ?? 0
              return (
                <button key={g} disabled={n < 1} onClick={() => (STAT_TICKET_KEEP[g] === 0 ? void props.onStat(g, u, []) : props.setPopup({ kind: 'statPick', grade: g, unit: u, keep: [] }))}>
                  <b>{GRADE_SHORT[g]}</b>
                  <span>{keep ? `${keep}개 골라 유지, 나머지 다시` : `${STAT_KEYS.length}개 모두 다시`}</span>
                  <em>{n}장</em>
                </button>
              )
            })}
          </div>
          <div className="row end">
            <button onClick={() => props.setPopup({ kind: 'unit', unitId: u.id })}>뒤로</button>
          </div>
        </Modal>
      )
    }
    case 'drawn':
      return (
        <Modal title={pp.unit.rank === 'legend' ? '🎉 총사령관이 왔어요!' : pp.unit.rank === 'supreme' ? '사령관이 왔어요!' : pp.unitTicket === 'unitCommander' ? '모범병사가 왔어요!' : pp.rainbow ? '무지개 병사가 왔어요!' : '새 병사가 왔어요!'} onClose={onClose}>
          {/* 캐릭 자세히와 같은 모양: 등급 사다리 · 능력치 막대 · 특수능력 (2026-11-29) */}
          {pp.bonus > 0 && <DrawBonus n={pp.bonus} />}
          <div className="drawn-detail">
            <UnitDetail u={pp.unit} cfg={cfg} />
          </div>
          <div className="row end">
            {/* 뽑기 티켓이 더 있으면 남은 것 한 번에 (2026-11-29) */}
            {/* 한 번에 뽑을 수 = 남은 티켓과 막사 빈자리 중 작은 것 (2026-11-29) */}
            {(() => {
              // 무지개 티켓으로 뽑았으면: 무지개 티켓이 더 있을 때 한 장 더 (2026-12-04)
              if (pp.unitTicket) return null
              if (pp.rainbow)
                return (props.tickets.rainbow ?? 0) > 0 && props.units.length < props.rosterMax ? (
                  <button onClick={() => void props.onDrawRainbow()}>
                    <Icon name="rainbow" /> 한 장 더 ({props.tickets.rainbow})
                  </button>
                ) : null
              const n = Math.min(props.tickets.draw, props.rosterMax - props.units.length)
              return n > 0 ? (
                <button onClick={() => void props.onDrawAll()}>
                  <Icon name="ticket" /> {n}명 한 번에 뽑기
                </button>
              ) : null
            })()}
            <button className="primary inline" onClick={onClose}>
              확인
            </button>
          </div>
        </Modal>
      )
    case 'drawnMany':
      return <DrawnMany units={pp.units} bonus={pp.bonus} cfg={cfg} onClose={onClose} />
    case 'statPick': {
      const need = STAT_TICKET_KEEP[pp.grade]
      const toggle = (k: StatKey) => props.setPopup({ ...pp, keep: pp.keep.includes(k) ? pp.keep.filter((x) => x !== k) : pp.keep.length < need ? [...pp.keep, k] : pp.keep })
      return (
        <Modal title="" onClose={onClose} sheet>
          <button className="sheet-close" aria-label="닫기" onClick={onClose}>
            <Icon name="close" />
          </button>
          <UnitDetail u={pp.unit} cfg={cfg} keep={need > 0 ? { picked: pp.keep, need, onToggle: toggle } : undefined} />
          <h4 className="sheet-step">{TICKET_NAMES[pp.grade]} 쓰기</h4>
          {need > 0 ? (
            <p className="dim keep-hint">
              유지할 능력치 {need}개를 <b>위에서 체크</b>하세요 <b className="keep-count">{pp.keep.length} / {need}</b>
            </p>
          ) : (
            <p className="dim">공격력·사거리·공속·명중률·저항을 모두 다시 뽑아요. 특수능력은 그대로 (없으면 5% 확률로 생김)</p>
          )}
          <div className="row end">
            <button onClick={onClose}>취소</button>
            <button className="primary inline" disabled={pp.keep.length !== need} onClick={() => void props.onStat(pp.grade, pp.unit, pp.keep, true)}>
              바꾸기
            </button>
          </div>
        </Modal>
      )
    }
    case 'abilityPick':
      return (
        <Modal title="" onClose={onClose} sheet>
          <button className="sheet-close" aria-label="닫기" onClick={onClose}>
            <Icon name="close" />
          </button>
          <UnitDetail u={pp.unit} cfg={cfg} />
          {pp.unit.ability ? (
            <>
              <h4 className="sheet-step">특수능력 변경 티켓 쓰기</h4>
              <p className="dim">
                특수능력만 다시 뽑아요.
                <br />
                종류·수치 모두 새로 뽑고, 특수능력이 없어지지는 않아요.
              </p>
            </>
          ) : (
            <>
              <h4 className="sheet-step">특수능력 부여 티켓 쓰기</h4>
              <p className="dim">
                이 병사에 특수능력을 하나 붙여요.
                <br />
                종류·수치는 무작위 (능력치는 그대로)
              </p>
            </>
          )}
          <div className="row end">
            <button onClick={onClose}>취소</button>
            <button className="primary inline" onClick={() => void (pp.unit.ability ? props.onAbility(pp.unit, 1, true) : props.onGrant(pp.unit, true))}>
              {pp.unit.ability ? '바꾸기' : '붙이기'}
            </button>
          </div>
        </Modal>
      )
    case 'changed': {
      // 다시 바꾸기: 같은 캐릭에 같은 권(능력치는 같은 등급 · 같은 유지)으로 바로
      const r = pp.redo
      const rk: TicketKind = r.type === 'stat' ? r.grade : 'ability'
      const left = props.tickets[rk] ?? 0
      // 티켓이 없으면 같은 티켓을 골드로 구매 (2026-12-01 사용자, 병사 창과 같은 방식) — 사면 배지 1, 다시 누르면 다시 바꾸기
      // 희귀급·전설급(2026-12-07)은 살 수 없음 → 다 쓰면 다시 바꾸기 버튼 없음
      const buyable = rk in SHOP_PRICES
      const price = buyable ? SHOP_PRICES[rk as ShopTicketKind] : 0
      const short = left < 1 && props.gold < price
      // 결과 창에서 이어서 누르면 확인 창 없이 (redo = true, 2026-12-16 사용자)
      const redo = () => void (left < 1 ? props.onBuy(rk as ShopTicketKind) : r.type === 'stat' ? props.onStat(r.grade, pp.after, r.keep, true) : props.onAbility(pp.after, r.slot ?? 1, true))
      const keepText = r.type === 'stat' && r.keep.length ? `${r.keep.map((k) => STAT_KEY_NAMES[k]).join('·')} 유지` : ''
      return (
        <Modal title="" onClose={onClose} sheet>
          <button className="sheet-close" aria-label="닫기" onClick={onClose}>
            <Icon name="close" />
          </button>
          <h4 className="sheet-title">{pp.title}</h4>
          <ChangeDiff before={pp.before} after={pp.after} cfg={cfg} statReroll={r?.type === 'stat'} slot={pp.slot} />
          {pp.note && (
            <p className="lucky">
              <Icon name="sparkle" /> {pp.note}
            </p>
          )}
          {/* 버튼 자리 (2026-12-17 사용자): 앞 창(유지 고르기 · 특수능력 쓰기)에서 [바꾸기]가 오른쪽이라 [다시 바꾸기]도 오른쪽 — 같은 자리를 이어 누르면 계속 바뀜. 결과는 이미 들어가 있어 왼쪽은 [닫기](X 와 같음) */}
          <div className="redo-row">
            <button className="redo-close" onClick={onClose}>
              닫기
            </button>
            {(buyable || left > 0) && (
            <button className={`act ${r.type === 'stat' ? 'stat' : 'ability'} ${left < 1 ? 'buy' : ''}`} disabled={short} onClick={redo}>
              <span>
                <Icon name={r.type === 'stat' ? 'reroll' : 'sparkle'} /> 다시 바꾸기
              </span>
              {left < 1 && (
                <small className="redo-buy">
                  {short ? '골드 부족 · ' : '티켓 구매 · '}
                  <Icon name="coin" /> {price.toLocaleString()}
                </small>
              )}
              {left > 0 && keepText && <small className="redo-keep">{keepText}</small>}
              {left > 0 && <b className="badge">{badgeText(left)}</b>}
            </button>
            )}
          </div>
        </Modal>
      )
    }
    case 'topTickets':
      return <TopTicketSheet unit={pp.unitId ? props.units.find((x) => x.id === pp.unitId) : undefined} cfg={cfg} have={props.topTickets} onClose={onClose} onBack={(id) => props.setPopup({ kind: 'unit', unitId: id })} onUse={props.onTopTicket} onSell={props.onSellTop} />
    case 'topDone':
      return (
        <Modal title="" onClose={onClose} sheet>
          <button className="sheet-close" aria-label="닫기" onClick={onClose}>
            <Icon name="close" />
          </button>
          <h4 className="sheet-title">{topTicketName(pp.ability)} 사용</h4>
          <ChangeDiff before={pp.before} after={pp.after} cfg={cfg} slot={pp.slot} />
          <div className="redo-row">
            <button className="redo-close" onClick={onClose}>
              닫기
            </button>
          </div>
        </Modal>
      )
    case 'mergePick':
      // 합성: 만들 권 먼저 고르기 (2026-11-28) — 이어서 캐릭을 고르는 작업이라 아래 창
      return (
        <Modal title="" onClose={onClose} sheet>
          <button className="sheet-close" aria-label="닫기" onClick={onClose}>
            <Icon name="close" />
          </button>
          <h4 className="sheet-title">무엇을 만들까요?</h4>
          <p className="dim" style={{ margin: '0 0 8px' }}>
            고른 티켓의 인원 단위로 병사를 넣어요. 예) 보통 3명 단위 → 12명이면 4장
          </p>
          <div className="grade-pick merge-pick">
            {(['statNormal', 'draw', 'statHigh', 'ability', 'statTop', 'abilityGrant'] as ShopTicketKind[]).map((k) => (
              <button key={k} disabled={props.units.length < MERGE_COST[k]} onClick={() => props.onMergeTarget(k)}>
                <b>
                  <Icon name={TICKET_ICON[k]} />
                </b>
                <span>
                  {TICKET_NAMES[k]}
                  {k === 'statNormal' && <small className="dim merge-note">가끔 1%{'\u00a0'}A급 · 5%{'\u00a0'}B급</small>}
                </span>
                <em>{MERGE_COST[k]}명</em>
              </button>
            ))}
          </div>
          {/* 특수조합 (2026-12-01, 이름 "승급" → "특수조합" 사용자): 무지개 10 → 사령관 · 사령관 3 → 총사령관 · 총사령관 5 → 전설 */}
          <h4 className="sheet-title promote-title">특수조합</h4>
          <div className="grade-pick merge-pick promote-pick">
            {PROMOTE_ORDER.map((to) => {
              const p = PROMOTE[to]
              const have = props.units.filter((u) => promoteInput(cfg, to, u)).length
              return (
                <button key={to} className={`promote-${to}`} disabled={have < p.count} onClick={() => props.onPromoteTarget(to)}>
                  <b className="promote-face">
                    <UnitFace body={to === 'legend' ? 'unit_leg' : to === 'supreme' ? 'unit_sup' : 'unit_cmd'} tool={null} />
                  </b>
                  {/* 2026-12-03 사용자: 이름 / "보유 병사:" / 재료 알약 하나(같은 계급은 재료가 아니라 안 보임 — 사령관으로 사령관 X), 재료가 없으면 "없음" */}
                  <span className="promote-info">
                    {/* 2026-12-03 사용자: 이 창은 만드는 과정(재료)만 — 결과(전설 특수능력 최상급 등)는 안 적음 */}
                    <span className="promote-name">
                      {p.name}
                      {/* 전설만 이름 바로 오른쪽에 작게 (2026-12-03 사용자) */}
                      {to === 'legend' && <small className="promote-result">특수능력 최상급</small>}
                    </span>
                    <small className="promote-sub">보유 병사:</small>
                    <span className="promote-pills">
                      {have > 0 && (
                        <i className="pill-input">
                          {PROMOTE_INPUT_TEXT[to]} {have}
                        </i>
                      )}
                      {have === 0 && <i className="pill-none">없음</i>}
                    </span>
                  </span>
                  {/* 오른쪽 = 필요한 재료 수 (2026-12-03 사용자: n/n 말고 "n명"). 다 모였으면 초록 */}
                  <em className={have >= p.count ? 'enough' : ''}>{p.count}명</em>
                </button>
              )
            })}
          </div>
        </Modal>
      )
    case 'promoted':
      return (
        <Modal title={`${PROMOTE[pp.to].name} 탄생!`} onClose={onClose}>
          <div className="drawn-detail">
            <UnitDetail u={pp.unit} cfg={cfg} />
          </div>
          {/* 첫 전설 = 막사 확장 공사 (2026-12-03 사용자) */}
          {pp.expandedTo && (
            <p className="barracks-expanded">
              <Icon name="tent" /> 막사 확장 공사 완료! 이제 병사를 최대 <b>{pp.expandedTo}명</b>까지 둘 수 있어요.
            </p>
          )}
          <div className="row end">
            <button className="primary inline" onClick={onClose}>
              확인
            </button>
          </div>
        </Modal>
      )
    case 'mergeConfirm':
      return <MergeConfirm groupNames={props.groupNames} units={props.units.filter((u) => pp.ids.includes(u.id))} target={pp.target} cfg={cfg} onClose={onClose} onMerge={() => void props.onMerge(pp.target, pp.ids)} />
    case 'merged': {
      // 받은 권 모아 세기 (보통 합성은 행운으로 상급·최상급이 섞일 수 있음)
      const got = new Map<TicketKind, number>()
      for (const k of pp.rewards) got.set(k, (got.get(k) ?? 0) + 1)
      const lucky = pp.target === 'statNormal' ? pp.rewards.filter((k) => k !== 'statNormal').length : 0
      return (
        <Modal title="합성 완료" onClose={onClose}>
          {[...got].map(([k, c]) => (
            <p key={k} className="big-reward">
              <Icon name={TICKET_ICON[k]} /> {TICKET_NAMES[k]} +{c}
            </p>
          ))}
          {lucky > 0 && <p className="lucky">
              <span className="lucky-tag">LUCKY!</span> {lucky}장이 보통 대신 B급 이상으로 나왔어요.</p>}
          <div className="row end">
            <button className="primary inline" onClick={onClose}>
              확인
            </button>
          </div>
        </Modal>
      )
    }
  }
}

/**
 * 변경 결과 (2026-11-28): 전/후를 통째로 두 번 보여 주지 않고 바뀐 것만 — 주식처럼 오르면 빨강 ▲ · 내리면 파랑 ▼ · 그대로 회색 –
 * 능력치 변경 창에서는 특수능력(boostAll·호크아이 등) 보정을 뺀 순수 능력치만 보여 주고, 만땅(최고값)에는 금색 테두리 + MAX 표시 (2026-12-07)
 */
/** 최상급 특수능력 티켓 (2026-12-23 사용자): 능력마다 소지품 그림 카드 한 장(겹치면 숫자), 고른 티켓의 설명 · 버튼은 아래에 고정 */
function TopTicketSheet({ unit: u, cfg, have, onClose, onBack, onUse, onSell }: {
  unit?: UnitInstance
  cfg: DefenseConfig
  have: Account['topTickets']
  onClose: () => void
  onBack: (unitId: string) => void
  onUse: (u: UnitInstance, kind: AbilityKind, slot: 1 | 2) => Promise<void>
  onSell: (kind: AbilityKind) => Promise<void>
}) {
  const [picked, setPicked] = useState<AbilityKind | null>(null)
  const kinds = TOP_TICKET_KINDS.filter((k) => (have?.[k] ?? 0) > 0)
  // 고른 티켓을 다 쓰거나 팔면 첫 티켓으로
  const sel = picked && kinds.includes(picked) ? picked : kinds[0]
  const top = sel && topAbilityOf(sel)
  return (
    <Modal title="" onClose={u ? () => onBack(u.id) : onClose} sheet>
      <button className="sheet-close" aria-label="닫기" onClick={onClose}>
        <Icon name="close" />
      </button>
      <h4 className="sheet-title">최상급 특수능력 티켓</h4>
      <p className="dim top-note">{u ? `${unitLook(cfg, u).title}에게 쓸 티켓을 골라 주세요.` : '병사를 누르면 쓸 수 있어요. 안 쓰는 티켓은 팔 수 있어요.'}</p>
      {!sel && <p className="dim">가진 티켓이 없어요.</p>}
      <div className="top-grid">
        {kinds.map((k) => (
          <button key={k} className={`top-card ${k === sel ? 'on' : ''}`} aria-pressed={k === sel} onClick={() => setPicked(k)}>
            <span className="top-art" aria-hidden>
              <i style={{ backgroundImage: `url(${faceUrl(`tool_${k}`)})` }} />
            </span>
            <span className="top-name">{ABILITY_NAMES[k]}</span>
            {have![k]! > 1 && <b className="badge">{badgeText(have![k]!)}</b>}
          </button>
        ))}
      </div>
      {sel && top && (
        <div className="top-pick">
          <b>
            {ABILITY_NAMES[sel]} 최상급 <em>{have![sel]}장</em>
          </b>
          <small>{abilityDesc(top)}</small>
          <div className="top-btns">
            {!u ? (
              <button onClick={() => void onSell(sel)}>
                팔기 <Icon name="coin" /> {TOP_TICKET_SELL.toLocaleString()}
              </button>
            ) : (
              (u.ability2 ? ([1, 2] as const) : ([1] as const)).map((slot) => {
                const cur = slot === 2 ? u.ability2 : u.ability
                const other = slot === 2 ? u.ability : u.ability2
                const already = !!cur && sameAbility(cur, top)
                return (
                  <button key={slot} className="primary inline" disabled={already || other?.kind === sel} onClick={() => void onUse(u, sel, slot)}>
                    {already ? '이미 최상급' : other?.kind === sel ? `${slot === 1 ? 2 : 1}번에 있음` : u.ability2 ? `${slot}번에 쓰기` : '쓰기'}
                  </button>
                )
              })
            )}
          </div>
        </div>
      )}
    </Modal>
  )
}

function ChangeDiff({ before, after, cfg, statReroll, slot = 1 }: { before: UnitInstance; after: UnitInstance; cfg: DefenseConfig; statReroll?: boolean; slot?: 1 | 2 }) {
  const lb = unitLook(cfg, before)
  const la = unitLook(cfg, after)
  const rb = { atk: before.atk, range: before.range, attackSpeed: before.attackSpeed, agility: before.agility, resist: unitResist(before) }
  const ra = { atk: after.atk, range: after.range, attackSpeed: after.attackSpeed, agility: after.agility, resist: unitResist(after) }
  const scoreBefore = statScore(cfg, before)
  const scoreAfter = statScore(cfg, after)
  const delta = (d: number) => {
    const v = Math.round(d * 10) / 10
    return v > 0 ? <em className="up">▲{v}</em> : v < 0 ? <em className="down">▼{-v}</em> : <em className="same">–</em>
  }
  const line = (label: string, from: number, to: number, isMax: boolean, unit = '') => (
    <li key={label} className={isMax ? 'is-max' : undefined}>
      <span className="k">{label}</span>
      <span className="v">
        {from}
        {unit} → <b>{to}</b>
        {unit}
      </span>
      {delta(to - from)}
    </li>
  )
  const pill = (look: ReturnType<typeof unitLook>) => <b className={`tier-pill t${look.tier} ${look.special ?? ''}`}>{look.title}</b>
  const prevAb = slot === 2 ? (before.ability2 ?? null) : before.ability
  const nextAb = slot === 2 ? (after.ability2 ?? null) : after.ability
  const abBName = prevAb ? ABILITY_NAMES[prevAb.kind] : null
  const abAName = nextAb ? ABILITY_NAMES[nextAb.kind] : null
  const slotTitle = after.ability2 || before.ability2 ? `특수능력 ${slot}` : '특수능력'
  const sameAbility = JSON.stringify(prevAb) === JSON.stringify(nextAb)
  const sameRaw = rb.atk === ra.atk && rb.range === ra.range && rb.attackSpeed === ra.attackSpeed && rb.agility === ra.agility && rb.resist === ra.resist
  return (
    <div className="change-diff">
      {/* 전 → 후: 이름 꼬리표 + 캐릭 그림, 양쪽 각각 가운데 정렬 */}
      <div className="cd-name">
        <div className="cd-side">
          <span className="cd-pill-row">
            {pill(lb)}
            <CommanderLevelBadge u={before} />
          </span>
          <UnitFace body={lb.body} tool={lb.tool} rainbow={lb.tier === 6} big />
        </div>
        <span className="arrow">→</span>
        <div className="cd-side">
          <span className="cd-pill-row">
            {pill(la)}
            <CommanderLevelBadge u={after} />
          </span>
          <UnitFace body={la.body} tool={la.tool} rainbow={la.tier === 6} big />
        </div>
      </div>
      {/* 능력치가 하나도 안 바뀌었으면(특수능력 변경) 한 줄로 */}
      {!statReroll && sameRaw ? (
        <p className="dim cd-same">능력치 그대로 (점수 {scoreAfter})</p>
      ) : (
        <ul className="cd-stats">
          {line('능력치 점수', scoreBefore, scoreAfter, scoreAfter >= 100)}
          {line('공격력', rb.atk, ra.atk, ra.atk >= cfg.atk.max)}
          {line('사거리', rb.range, ra.range, ra.range >= cfg.range.max, '칸')}
          {line('공속', rb.attackSpeed, ra.attackSpeed, ra.attackSpeed >= cfg.attackSpeed.max)}
          {line('명중률', rb.agility, ra.agility, ra.agility >= cfg.agility.max)}
          {line('저항', rb.resist, ra.resist, ra.resist >= cfg.resist.max)}
        </ul>
      )}
      {sameAbility ? (
        <p className="dim cd-same">{abAName ? `${slotTitle} 그대로 (${abAName})` : '특수능력 없음'}</p>
      ) : (
        <div className="ab2 big">
          <b className="ab2-title">
            {slotTitle}: <span>{abBName ?? '없음'}</span> → <span>{abAName ?? '없음'}</span>
          </b>
          {/* 바뀐 특수능력은 후보 전부 + 뽑힌 값 강조 (2026-12-01 사용자: 최상급인지 바로 보이게) */}
          {nextAb && (
            <AbBox measureKey={JSON.stringify(nextAb)}>
              <AbilityRolls ability={nextAb} />
            </AbBox>
          )}
        </div>
      )}
    </div>
  )
}

/** 글자마다 한 단어에 가장 많이 들어가는 수 (단어는 글자를 따로 셈 — C 는 CRITICAL · CANCEL 에 2개) */
const LETTER_NEED: ReadonlyMap<string, number> = (() => {
  const m = new Map<string, number>()
  for (const w of WORDS) {
    const c = new Map<string, number>()
    for (const ch of w) c.set(ch, (c.get(ch) ?? 0) + 1)
    for (const [ch, n] of c) m.set(ch, Math.max(m.get(ch) ?? 0, n))
  }
  return m
})()
type AlphaTag = 'need' | 'spare' | 'none'
const ALPHA_TAG_NAME: Record<AlphaTag, string> = { need: '필요', spare: '남음', none: '단어에 없음' }

/**
 * 알파벳마다 꼬리표 (2026-12-16 사용자): 단어에 없음 · 필요 · 남음.
 * 가진 글자 = 사령관 글자 + 알파벳 (출전 조합은 안 따짐). 사령관 글자가 먼저 필요 수를 채우고, 남은 필요 수만큼 오래된 알파벳부터 "필요"
 */
function alphaTags(structures: readonly Structure[], unitLetters: readonly string[]): Map<string, AlphaTag> {
  const out = new Map<string, AlphaTag>()
  const byLetter = new Map<string, Structure[]>()
  /** 글자를 묶은 병사 (2026-12-23): 한 글자라도 필요하면 '필요' — 칸을 아끼니 한 글자 병사보다 먼저 필요 수를 채움 */
  const boundHas = new Map<string, number>()
  for (const st of structures.filter(isBoundStructure).sort((a, b) => idNumber(a.id) - idNumber(b.id))) {
    let tag: AlphaTag = 'none'
    for (const l of st.letter) {
      const need = LETTER_NEED.get(l) ?? 0
      if (!need) continue
      const had = boundHas.get(l) ?? 0
      if (need - unitLetters.filter((x) => x === l).length > had) tag = 'need'
      else if (tag === 'none') tag = 'spare'
      boundHas.set(l, had + 1)
    }
    out.set(st.id, tag)
  }
  for (const st of structures.filter((x) => !isBoundStructure(x)).sort((a, b) => idNumber(a.id) - idNumber(b.id))) byLetter.set(st.letter, [...(byLetter.get(st.letter) ?? []), st])
  for (const [l, sts] of byLetter) {
    const need = LETTER_NEED.get(l) ?? 0
    let left = Math.max(0, need - unitLetters.filter((x) => x === l).length - (boundHas.get(l) ?? 0))
    for (const st of sts) {
      if (!need) out.set(st.id, 'none')
      else if (left > 0) {
        out.set(st.id, 'need')
        left--
      } else out.set(st.id, 'spare')
    }
  }
  return out
}

/**
 * 막사 알파벳 보기 · 알파벳 바꾸기 (2026-12-16 사용자): 5개 이상 → 새 알파벳 1개, 넣은 글자는 새 글자에서 빠짐.
 * 판에 놓인 알파벳도 고를 수 있음 (바꾸면 모든 맵 배치에서 빠짐 — 확인 창에서 알림)
 */
function AlphaMerge(props: { /** 그룹 보기 (2026-12-23): 이 그룹 알파벳 병사 줄만, 합치기 · 바꾸기 줄은 숨김 */ only?: ReadonlySet<string>; structures: readonly Structure[]; groupNames: ReadonlyMap<string, readonly string[]>; unitLetters: readonly string[]; placed?: ReadonlySet<string>; sort: RosterView['sort']; busy: boolean; onMerge: (ids: string[]) => Promise<BarracksOutcome | null>; onBind: (ids: string[]) => Promise<BarracksOutcome | null>; cfg: DefenseConfig; units: readonly UnitInstance[]; onReroll: (structureId: string, materialIds: string[]) => Promise<BarracksOutcome | null> }) {
  const [pick, setPick] = useState<string[] | null>(null)
  /** 글자 묶기 (2026-12-23 사용자): null = 안 하는 중 · 고른 병사 2~3명 */
  const [bind, setBind] = useState<string[] | null>(null)
  /** 무지개로 바꾸기 (2026-12-17 사용자): null = 안 하는 중 · { st } = 바꿀 알파벳 (아직 안 골랐으면 null) */
  const [rr, setRr] = useState<{ st: string | null; score: number | null } | null>(null)
  /** 같은 점수 무지개 묶음 (5명 이상만, 점수 높은 순) */
  const rainbowGroups = useMemo(() => {
    const m = new Map<number, UnitInstance[]>()
    for (const u of props.units) {
      if (!promoteInput(props.cfg, 'commander', u)) continue
      const sc = statScore(props.cfg, { ...u, ability: null })
      m.set(sc, [...(m.get(sc) ?? []), u])
    }
    return [...m.entries()].filter(([, us]) => us.length >= STRUCTURE_REROLL_RAINBOWS).sort((a, b) => b[0] - a[0])
  }, [props.units, props.cfg])
  const only = props.only
  const list = props.structures.filter((st) => !only || only.has(st.id)).sort((a, b) => (props.sort === 'acquired' ? idNumber(b.id) - idNumber(a.id) : a.letter.localeCompare(b.letter) || idNumber(a.id) - idNumber(b.id)))
  const letterOf = (id: string) => props.structures.find((st) => st.id === id)?.letter ?? '?'
  const tags = useMemo(() => alphaTags(props.structures, props.unitLetters), [props.structures, props.unitLetters])
  const allLetters = useMemo(() => [...props.unitLetters, ...structureLetters(props.structures)], [props.unitLetters, props.structures])
  /** 아직 못 켠 단어에 모자란 글자 (중복 없이, 알파벳순) */
  const missing = useMemo(() => [...new Set(WORDS.flatMap((w) => missingLetters(w, allLetters)))].sort(), [allLetters])
  /** 추천 고르기: 단어에 없음 → 남음 (필요 · 판에 놓인 건 안 고름 · 서로 다른 글자 25종까지) */
  const autoPick = () => {
    const order = [...list].filter((st) => !isBoundStructure(st) && tags.get(st.id) !== 'need' && !props.placed?.has(st.id)).sort((a, b) => (tags.get(a.id) === 'none' ? 0 : 1) - (tags.get(b.id) === 'none' ? 0 : 1))
    const out: string[] = []
    const ks = new Set<string>()
    for (const st of order) {
      if (!ks.has(st.letter) && ks.size >= STRUCTURE_MERGE_MAX_KINDS) continue
      ks.add(st.letter)
      out.push(st.id)
    }
    setPick(out)
  }
  const kinds = new Set((pick ?? []).map(letterOf))
  const ok = !!pick && pick.length >= STRUCTURE_MERGE_COUNT && kinds.size <= STRUCTURE_MERGE_MAX_KINDS
  const toggle = (st: Structure) => {
    if (!pick) return
    if (pick.includes(st.id)) return setPick(pick.filter((x) => x !== st.id))
    // 26종째 글자는 못 넣음 (나올 글자가 없어짐)
    if (!kinds.has(st.letter) && kinds.size >= STRUCTURE_MERGE_MAX_KINDS) return
    setPick([...pick, st.id])
  }
  const go = async () => {
    if (!pick || !ok) return
    const letters = pick.map(letterOf)
    const ex = [...kinds].sort()
    const placedN = pick.filter((id) => props.placed?.has(id)).length
    const grouped = groupWarn(pick, props.groupNames, '알파벳 병사')
    const y = await showConfirm({
      title: '알파벳 병사 합치기',
      message: `알파벳 병사 ${pick.length}명 (${letters.sort().join(' · ')})을 새 알파벳 병사 1명으로 합칠까요?\n\n새 병사의 글자는 ${ex.join(' · ')} 를 뺀 ${26 - ex.length}개 중에서 같은 확률로 나와요.\n넣은 알파벳 병사는 없어져요.${placedN ? `\n\n판에 놓인 알파벳 병사 ${placedN}명은 배치에서도 빠져요.` : ''}${grouped ? `\n\n${grouped}` : ''}`,
      ok: '합치기',
    })
    if (!y) return
    const o = await props.onMerge(pick)
    if (o?.type === 'structuresMerged') {
      setPick(null)
      void showAlert(`새 알파벳 병사 「${o.structure.letter}」 를 얻었어요!`, '알파벳 병사 합치기')
    }
  }
  const singles = props.structures.filter((st) => !isBoundStructure(st)).length
  const bindPct = bind ? (STRUCTURE_BIND_BP[bind.length] ?? 0) / 100 : 0
  const goBind = async () => {
    if (!bind || !bindPct) return
    const word = boundLetters(bind.map(letterOf))
    const placedN = bind.filter((id) => props.placed?.has(id)).length
    const needN = bind.filter((id) => tags.get(id) === 'need').length
    const grouped = groupWarn(bind, props.groupNames, '알파벳 병사')
    const y = await showConfirm({
      title: '글자 묶기',
      message: `알파벳 병사 ${bind.length}명을 「${word}」 병사 1명으로 묶을까요?\n\n성공 확률은 ${bindPct}%예요.\n실패하면 넣은 병사 ${bind.length}명이 모두 사라져요.\n묶은 병사는 다시 묶거나 합치거나 바꿀 수 없어요.${needN ? `\n\n단어에 필요한 병사 ${needN}명이 들어 있어요.` : ''}${placedN ? `\n\n판에 놓인 병사 ${placedN}명은 배치에서도 빠져요.` : ''}${grouped ? `\n\n${grouped}` : ''}`,
      ok: '묶기',
      danger: true,
    })
    if (!y) return
    const o = await props.onBind(bind)
    if (o?.type !== 'structuresBound') return
    setBind(null)
    if (o.structure) void showAlert(`성공! 「${o.structure.letter}」 병사가 생겼어요.`, '글자 묶기')
    else void showAlert(`실패했어요.\n넣은 알파벳 병사 ${o.removed.length}명이 사라졌어요.`, '글자 묶기')
  }
  /** 지금 고르는 중인 일에 이 병사를 못 넣나 (묶은 병사는 어디에도 못 넣음) */
  const locked = (st: Structure) => isBoundStructure(st) && !!(pick || rr || bind)
  const isOn = (id: string) => !!(pick?.includes(id) || bind?.includes(id) || rr?.st === id)
  const onRow = (st: Structure) => {
    if (locked(st)) return
    if (rr) return setRr({ ...rr, st: st.id })
    if (bind) return setBind(bind.includes(st.id) ? bind.filter((x) => x !== st.id) : bind.length < STRUCTURE_BIND_MAX ? [...bind, st.id] : bind)
    toggle(st)
  }
  const rrScore = rr ? (rr.score ?? rainbowGroups[0]?.[0] ?? null) : null
  /** 재료: 그 점수 무지개 중 안 놓인 · 특수능력 없는 병사부터 */
  const rrMats = () => {
    const us = rainbowGroups.find(([sc]) => sc === rrScore)?.[1] ?? []
    return [...us].sort((a, b) => (props.placed?.has(a.id) ? 1 : 0) - (props.placed?.has(b.id) ? 1 : 0) || (a.ability ? 1 : 0) - (b.ability ? 1 : 0) || idNumber(a.id) - idNumber(b.id)).slice(0, STRUCTURE_REROLL_RAINBOWS)
  }
  const goReroll = async () => {
    if (!rr?.st || rrScore === null) return
    const mats = rrMats()
    if (mats.length < STRUCTURE_REROLL_RAINBOWS) return
    const from = letterOf(rr.st)
    const withAb = mats.filter((u) => u.ability).length
    const placedU = mats.filter((u) => props.placed?.has(u.id)).length
    const grouped = groupWarn(mats.map((u) => u.id), props.groupNames, '무지개')
    const y = await showConfirm({
      title: '무지개로 알파벳 병사 바꾸기',
      message: `알파벳 병사(${from})의 글자를 다른 글자로 바꿀까요?\n\n새 글자는 지금 글자(${from})를 뺀 25개 중에서 같은 확률로 나와요.\n무지개 ${100 - rrScore}호(${rrScore}점) ${STRUCTURE_REROLL_RAINBOWS}명은 없어져요.${withAb ? `\n\n특수능력이 있는 무지개 ${withAb}명도 들어가요.` : ''}${placedU ? `\n판에 놓인 병사 ${placedU}명은 배치에서도 빠져요.` : ''}${grouped ? `\n\n${grouped}` : ''}${props.placed?.has(rr.st) ? '\n\n판에 놓인 알파벳 병사는 자리 그대로 글자만 바뀌어요.' : ''}`,
      ok: '바꾸기',
      danger: withAb > 0 || !!grouped,
    })
    if (!y) return
    const o = await props.onReroll(rr.st, mats.map((u) => u.id))
    if (o?.type === 'structureRerolled') {
      setRr({ st: rr.st, score: rr.score })
      void showAlert(`알파벳 병사 ${o.from} → 「${o.to}」 로 바뀌었어요!`, '무지개로 알파벳 병사 바꾸기')
    }
  }
  return (
    <ul className={`alpha-list${only ? ' group-alpha' : ''}`}>
      {/* 모자란 글자 + 단어 보기 (2026-12-16 사용자) */}
      {!only && <li className="alpha-guide">
        <span className="ag-text">
          {missing.length ? (
            <>
              모자란 알파벳 <b>{missing.join(' · ')}</b>
            </>
          ) : (
            '모든 단어를 켤 알파벳이 있어요.'
          )}
        </span>
        <button className="ag-btn" onClick={() => void showWordGuide(props.unitLetters, 'owned', undefined, structureLetters(props.structures))}>
          단어 보기
        </button>
      </li>}
      {!only && list.length === 0 && <li className="empty-note">가진 알파벳 병사가 없어요 · 상점 10만·5만 상자에서 나와요.</li>}
      {!only && !rr && !bind && singles >= STRUCTURE_MERGE_COUNT &&
        (pick ? (
          <li className="alpha-merge-bar">
            <span className="amb-text">
              <b>{pick.length}</b>명 골랐어요 · 빠지는 글자 <b>{kinds.size}</b> · 남은 글자 <b>{26 - kinds.size}</b>
            </span>
            <span className="amb-btns">
              <button onClick={autoPick}>추천 고르기</button>
              <button className="amb-go" disabled={!ok || props.busy} onClick={() => void go()}>
                합치기
              </button>
              <button onClick={() => setPick(null)}>취소</button>
            </span>
          </li>
        ) : (
          <li className="alpha-merge-bar">
            <span className="amb-text">
              알파벳 병사 {STRUCTURE_MERGE_COUNT}명 이상 → 새 알파벳 병사 1명 <small>(넣은 글자는 안 나와요 · 많이 넣을수록 원하는 글자에 가까워져요)</small>
            </span>
            <span className="amb-btns">
              <button className="amb-go" onClick={() => setPick([])}>
                합치기
              </button>
            </span>
          </li>
        ))}
      {!only && !rr && !pick && singles >= 2 &&
        (bind ? (
          <li className="alpha-merge-bar">
            <span className="amb-text">
              {bindPct ? (
                <>
                  「<b>{boundLetters(bind.map(letterOf))}</b>」 성공 <b>{bindPct}%</b> <small>(실패하면 모두 사라져요)</small>
                </>
              ) : (
                `묶을 알파벳 병사를 2~${STRUCTURE_BIND_MAX}명 눌러 주세요.`
              )}
            </span>
            <span className="amb-btns">
              <button className="amb-go" disabled={!bindPct || props.busy} onClick={() => void goBind()}>
                묶기
              </button>
              <button onClick={() => setBind(null)}>취소</button>
            </span>
          </li>
        ) : (
          <li className="alpha-merge-bar">
            <span className="amb-text">
              알파벳 병사 2~{STRUCTURE_BIND_MAX}명 → 글자를 모두 든 병사 1명 <small>(배치 칸을 아껴요 · 성공 2명 {STRUCTURE_BIND_BP[2]! / 100}% · 3명 {STRUCTURE_BIND_BP[3]! / 100}% · 실패하면 모두 사라져요)</small>
            </span>
            <span className="amb-btns">
              <button className="amb-go" onClick={() => setBind([])}>
                글자 묶기
              </button>
            </span>
          </li>
        ))}
      {!only && singles > 0 &&
        !pick &&
        !bind &&
        (rr ? (
          <li className="alpha-merge-bar rr">
            <span className="amb-text">
              {rr.st ? (
                <>
                  알파벳 병사 <b>{letterOf(rr.st)}</b> 골랐어요 · {letterOf(rr.st)} 뺀 25개 중 하나로
                </>
              ) : (
                '바꿀 알파벳 병사를 눌러 주세요.'
              )}
            </span>
            <span className="amb-btns">
              <select aria-label="재료 무지개" value={rrScore ?? ''} onChange={(e) => setRr({ ...rr, score: Number(e.target.value) })}>
                {rainbowGroups.map(([sc, us]) => (
                  <option key={sc} value={sc}>
                    무지개 {100 - sc}호 · {us.length}명
                  </option>
                ))}
              </select>
              <button className="amb-go" disabled={!rr.st || rrScore === null || props.busy} onClick={() => void goReroll()}>
                바꾸기
              </button>
              <button onClick={() => setRr(null)}>취소</button>
            </span>
          </li>
        ) : (
          <li className="alpha-merge-bar">
            <span className="amb-text">
              알파벳 병사 1명 + 같은 점수 무지개 {STRUCTURE_REROLL_RAINBOWS}명 → 그 병사의 글자를 다른 글자로 <small>{rainbowGroups.length ? '(알파벳 병사는 줄지 않아요)' : `(같은 점수 무지개 ${STRUCTURE_REROLL_RAINBOWS}명이 없어요)`}</small>
            </span>
            <span className="amb-btns">
              <button className="amb-go" disabled={!rainbowGroups.length} onClick={() => setRr({ st: null, score: null })}>
                바꾸기
              </button>
            </span>
          </li>
        ))}
      {list.map((st) => (
        <li key={st.id} className={`alpha-row${isOn(st.id) ? ' on' : ''}${locked(st) ? ' locked' : ''}${props.placed?.has(st.id) ? ' placed' : ''}`} onClick={() => onRow(st)}>
          <AlphabetSoldier letter={st.letter} />
          <span className="ar-name">
            <span>
              알파벳 병사 <b>{st.letter}</b>
            </span>
            <small>
              <i className={`ar-tag ${tags.get(st.id) ?? 'none'}`}>{ALPHA_TAG_NAME[tags.get(st.id) ?? 'none']}</i> {props.placed?.has(st.id) ? '판에 놓임' : '안 놓임'}
            </small>
            <GroupTags names={props.groupNames.get(st.id)} max={2} />
          </span>
          {(pick || rr || bind) && !locked(st) && <span className="ar-check">{isOn(st.id) ? '✓' : ''}</span>}
        </li>
      ))}
    </ul>
  )
}
