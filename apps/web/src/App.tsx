import { AlphabetSoldier } from './AlphabetSoldier.tsx'
import { rainbowBalloonThrow, unitThrow, usesBalloonThrow } from '../../../scripts/sprites/sheet.mjs'
import { showAlert, showConfirm, showRichAlert } from './dialog.tsx'
import { handleBackClose, useBackClose } from './backClose.ts'
import { BackButton, Icon, ICON_NAMES, MonAbIcon, type IconName } from './Icon.tsx'
import { createPortal } from 'react-dom'
import { lazy, memo, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  attackCellCount,
  autoBuffSpeed,
  isBuffTicket,
  MORALE_BONUS,
  smartPlace,
  placeLetters,
  unitLetter,
  deployCount,
  commanderDeployCount,
  pierceLine,
  ABILITY_NAMES,
  createRngState,
  createWave,
  DEFAULT_CONFIG,
  LAST_NORMAL_STAGE,
  STAGES_PER_MAP,
  stageMapId,
  MAP_DEFS,
  MONSTER_ABILITIES,
  monsterAbilityDesc,
  parseMap,
  pathIndexAt,
  positionAt,
  SPLASH_RADIUS,
  SCATTER_RADIUS,
  SHOP_PRICES,
  sellPrice,
  type ShopTicketKind,
  type TicketKind,
  gift40Pending,
  GIFT_STAGE,
  gift100Pending,
  GIFT100_STAGE,
  baseStats,
  starsFor,
  REFERENCE_MAX_STAGE,
  referenceSummary,
  stageHpBp,
  type Account,
  type StageReward,
  TICKET_NAMES,
  statScore,
  stageDef,
  stageSummary,
  stepWave,
  type Cell,
  type GameMap,
  type DefenseConfig,
  type StageDef,
  type AbilityKind,
  type MonsterAbilityKind,
  type MonsterSpec,
  type Placements,
  placedStructureLetters,
  GOLD_BOXES,
  GOLD_BOX_KINDS,
  GOLD_BOX_TICKET_SET,
  goldBoxPrizeName,
  topTicketName,
  type GoldBoxKind,
  type UnitInstance,
  type WaveSim,
  WORD_COLOR,
  statsWithMorale,
  placedStats,
  unitStatsNow,
  moraleBonusAt,
  moraleMulBpAt,
} from '@def/defense'
import { CELL_PX, draw, allAttackOrbPos, monsterImpactPos, monsterSize, monsterScreenPos, monsterSprite, facesRightAtAttack, unitStrikeOrigin, newAnimState, PAD, prepMorale, prepMoraleMulBp, warmBoardText, type Fx, MON_AB_PROPS } from './draw.ts'
import { motionDuration, spriteCacheStats, stageSprites, spritesReady, spriteVersion } from './sprites.ts'
import { groundCacheStats } from './ground.ts'
import { glyphCacheStats } from './glyphs.ts'
import { ResultOverlay } from './ResultOverlay.tsx'
import { previewUpdate, setPlaying, usePwa } from './pwa.ts'
import { bgm, getSoundPrefs, setSoundPrefs, sfx, unlockAudio, holdAudio, type SoundPrefs, canVibrate, vibrate, isLite } from './sound.ts'
import { GroupNameDialog, GroupTags, groupCounts, groupNamesById, PLACEMENT_GROUP_MAX, type PlacementGroup } from './PlacementGroups.tsx'
import { BuffTicketBar } from './BuffTicketBar.tsx'
import { WEEKLY_REWARDS_FROM } from '@def/defense'
import { WeeklyRewardPreview, useWeeklyRewardClock } from './WeeklyRewardPreview.tsx'
import { StageMap } from './StageMap.tsx'
import { Title } from './Title.tsx'
import { fmtCompact, realValue, UNKNOWN_SHORT, monsterAbilityIcon, unitLook, stageName, stageRangeName, stageTheme } from './format.ts'
import { idNumber, RosterTools, splitDesc, UnitFace, UnitRow, viewFilterLabel, viewRoster, type RosterView } from './UnitList.tsx'
import { Barracks, UnitDetail } from './Barracks.tsx'
import { showWordGuide, WordBar } from './Words.tsx'
import { RealStatLine } from './RealStats.tsx'
import { UpdateHistory } from './UpdateBanner.tsx'
import { hasNewMonsterCodex, hasNewUnitCodex } from './codexMeta.ts'
import { SHOP_ITEMS } from './ticketGuide.ts'
import type { DevSnapshot, GameApi } from './api/api.ts'
import { createLocalApi } from './api/localApi.ts'

// 자주 안 쓰는 화면은 따로 받음 (2026-11-28 최적화): 성능 시험 · 스프라이트 모아 보기 · 도감 → 첫 화면이 가벼워짐
const Bench = lazy(() => import('./Bench.tsx').then((m) => ({ default: m.Bench })))
const Codex = lazy(() => import('./Codex.tsx').then((m) => ({ default: m.Codex })))
const GameGuide = lazy(() => import('./Guides.tsx').then((m) => ({ default: m.GameGuide })))
const SoldierGuide = lazy(() => import('./Guides.tsx').then((m) => ({ default: m.SoldierGuide })))
const SlimeGuide = lazy(() => import('./Guides.tsx').then((m) => ({ default: m.SlimeGuide })))
const LiteGuide = lazy(() => import('./Guides.tsx').then((m) => ({ default: m.LiteGuide })))
const ProbabilityGuide = lazy(() => import('./ProbabilityGuide.tsx').then((m) => ({ default: m.ProbabilityGuide })))
const SpriteGallery = lazy(() => import('./SpriteGallery.tsx').then((m) => ({ default: m.SpriteGallery })))

const MAPS = MAP_DEFS.map(parseMap)
/** 소품이 다음 공격 전에 닿도록: 공격 간격(실제 시간)의 이 비율 안에 날아감 · 최소 시간(ms, 실제 시간) — 2026-12-15 사용자 */
const THROW_FIT = 0.7
const THROW_MIN_MS = 80
const mapById = (id: string) => MAPS.find((m) => m.id === id)!

/** 타이틀에 온 뒤 이 시간 동안은 뒤로 가기를 받아 둠 (마구 눌러도 타이틀에서 멈춤, 2026-11-30) */
const TITLE_HOLD_MS = 900

/** 화면: 탄 고르기 → 탄 준비(출연 몬스터 보고 배치) → 진행 → 결과 */
type Screen = 'select' | 'prepare' | 'play' | 'result' | 'bench'

/**
 * 브라우저에 저장하는 화면 설정 (2026-11-27).
 * 캐릭·권·최고 기록·별은 "계정"이라 여기 말고 api(지금은 localApi, 나중엔 서버)가 가짐
 */
interface Save {
  /** 최근에 연 탄 (지도를 열면 여기로 스크롤, 2026-11-30) */
  lastStage?: number
  /** 실제로 전투에 들어간 마지막 탄 */
  lastPlayedStage?: number
  rosterSeed: string
  placementsByMap: Record<string, Placements>
  placementGroups?: PlacementGroup[]
  unlockAll: boolean
}
const SAVE_KEY = 'defense.save.v1'
/** 관통 레이저 자리: 각도 = 병사 칸 → 맞은 칸, 맞은 부위(슬라임 몸)에서 양쪽으로 판 끝까지 (관통 특수능력 · 단어 THRU) */
function beamLine(map: GameMap, sim: WaveSim, unitCell: { x: number; y: number }, dist: number, monsterId: number) {
  const hitCell = map.path[pathIndexAt(map, dist)]!
  const ax = hitCell.x - unitCell.x
  const ay = hitCell.y - unitCell.y
  const alen = Math.hypot(ax, ay) || 1
  const ux = ax / alen
  const uy = ay / alen
  const m = sim.monsters.find((x) => x.id === monsterId)
  const impact = monsterImpactPos(map, dist, monsterId, m?.spec.size ?? 0.22, !!m?.isClone)
  const W = map.width * CELL_PX
  const H = map.height * CELL_PX
  const reach = (sx: number, sy: number) => {
    let t = Infinity
    if (sx > 0) t = Math.min(t, (W - impact.x) / sx)
    if (sx < 0) t = Math.min(t, -impact.x / sx)
    if (sy > 0) t = Math.min(t, (H - impact.y) / sy)
    if (sy < 0) t = Math.min(t, -impact.y / sy)
    return Number.isFinite(t) ? Math.max(0, t) : 0
  }
  const tf = reach(ux, uy)
  const tb = reach(-ux, -uy)
  return { from: { x: impact.x - ux * tb, y: impact.y - uy * tb }, to: { x: impact.x + ux * tf, y: impact.y + uy * tf }, center: impact }
}

function loadSave(): Save {
  const empty: Save = { rosterSeed: '시험판-1', placementsByMap: {}, unlockAll: false }
  try {
    const raw = localStorage.getItem(SAVE_KEY)
    return raw ? { ...empty, ...(JSON.parse(raw) as Partial<Save>) } : empty
  } catch {
    return empty
  }
}

/** 몬스터 능력 효과 색 */
const MSKILL_COLOR: Record<MonsterAbilityKind, string> = {
  freeze: '#81d4fa',
  fullHeal: '#69f0ae',
  groupHeal: '#69f0ae',
  haste: '#ffab40',
  blink: '#ce93d8',
  invincible: '#ffd54f',
  scatter: '#ce93d8',
  weaken: '#b388ff',
  armorUp: '#cfd8dc',
  seal: '#90a4ae',
  agiSteal: '#4db6ac',
  absorb: '#69f0ae',
  split: '#aed581',
  headset: '#9fa8da',
  siren: '#ff5252',
  portal: '#ce93d8',
  safeZone: '#a5d6a7',
  cleanse: '#80deea',
  selfCleanse: '#b2ebf2',
  banana: '#fff176',
  giant: '#ff8a80',
  decoy: '#ffcc80',
  revive: '#fff59d',
  bigRevive: '#fff59d',
  reflect: '#e0f7fa',
  rescue: '#83ffc6',
  bigScatter: '#e1bee7',
  letterOff: '#80deea',
  whiten: '#ffffff',
  campZone: '#a5d6a7',
  groupBlink: '#ce93d8',
}

/** 폭발 고리를 한꺼번에 그리는 최대 개수 (휴대폰 성능) */
const BLAST_FX_MAX = 12

const pct = (bp: number) => `${Math.round(bp / 100)}%`
/** 뽑기 공속은 1~5 */
const clampSpeed = (v: number) => Math.min(5, Math.max(1, Math.round(v)))

export function App() {
  const [cfg, setCfg] = useState<DefenseConfig>({ ...DEFAULT_CONFIG })
  // 캐릭 목록 필터·정렬 (두 화면 공통)
  const [view, setView] = useState<RosterView>({ filter: 'all', sort: 'score' })
  // 아래 고정 메뉴 (2026-11-27): 막사 · 스테이지 · 상점
  const [tab, setTab] = useState<Tab>('stages')
  /** 지도 올라가는 연출 (2026-12-20 사용자): 아래 메뉴 [스테이지]를 누를 때만 하나 올림 — 그 밖(앱 켤 때 · 배치/결과에서 돌아올 때)은 연출 없이 바로 */
  const [mapScrollAnim, setMapScrollAnim] = useState(0)
  const tabRef = useRef<Tab>('stages')
  tabRef.current = tab
  /** 타이틀 화면 (2026-11-29): 앱을 열면 먼저. [게임 시작]·[설정]으로 첫 화면, 첫 화면에서 뒤로 가기 = 타이틀 */
  const [onTitle, setOnTitle] = useState(true)
  const onTitleRef = useRef(true)
  onTitleRef.current = onTitle
  const leaveTitle = (to: Tab) => {
    history.pushState({ main: true }, '')
    setTab(to)
    setOnTitle(false)
  }
  // 개발자 모드 (메모리에만): [끄기]를 누르거나 새로고침·탭 닫기·앱 다시 열기로 꺼짐 (시간 제한 없음, 2026-11-29 사용자)
  const [devOn, setDevOn] = useState(false)
  const [devAsk, setDevAsk] = useState(false)
  const [uiV2, setUiV2] = useState<string>(() => document.documentElement.dataset.uiV2 ?? '')
  const visibleTabs = TABS.filter((t) => t.id !== 'dev' || devOn)
  const [shopTab, setShopTab] = useState<'shop' | 'trade'>('shop')
  /** 설정 탭을 특정 페이지·자리로 열기 (병사 창 "자세히" 링크 → 능력 설명의 티켓 설명, 2026-11-30) */
  const [settingsOpen, setSettingsOpen] = useState<{ view: 'guide'; anchor?: string } | null>(null)
  /** 상점 줄 자세히 창 (누른 티켓) */
  const [shopInfo, setShopInfo] = useState<ShopTicketKind | null>(null)
  /** 개발자 탭: 스프라이트 모아 보기 펼침 */
  const [showSprites, setShowSprites] = useState(false)
  const [save, setSave] = useState<Save>(loadSave)
  const [groupId, setGroupId] = useState('')
  /** [그룹 저장] 이름 입력 창 */
  const [namingGroup, setNamingGroup] = useState(false)
  const placementGroups = save.placementGroups ?? []
  const activeGroup = placementGroups.find(group => group.id === groupId)
  /** 병사 · 알파벳 id → 그룹 이름들 (목록 꼬리표, 2026-12-23) */
  const groupNames = useMemo(() => groupNamesById(save.placementGroups ?? []), [save.placementGroups])
  const prepGroupNames = useMemo(
    () => activeGroup ? groupNamesById(placementGroups, activeGroup.id) : groupNames,
    [activeGroup, placementGroups, groupNames],
  )
  /** 보기에서 그룹 고르기 (막사 · 배치 화면 공통) */
  const pickGroup = (id: string) => {
    setGroupId(id)
    // 그룹 보기는 병사 + 알파벳을 함께 → 보기는 전체, 알파벳순 정렬은 점수순으로
    if (id && (view.sort === 'letter' || view.sort === 'acquired')) setView({ filter: 'all', sort: 'score' })
  }
  // 계정 창구: 지금은 브라우저 안(localApi), 서버를 붙이면 serverApi 로 바꿈 (화면 코드는 그대로)
  const cfgRef = useRef(cfg)
  cfgRef.current = cfg
  // 개발자 메뉴를 숨기면 "모든 탄 열기"도 저장값과 상관없이 꺼짐
  const unlockAll = devOn && save.unlockAll
  const unlockRef = useRef(unlockAll)
  unlockRef.current = unlockAll
  const api = useMemo<GameApi>(() => createLocalApi(() => cfgRef.current, () => unlockRef.current), [])
  const [account, setAccount] = useState<Account | null>(null)
  const weeklyNow = useWeeklyRewardClock()
  const weeklyOpen = !!account && weeklyNow >= WEEKLY_REWARDS_FROM
  useEffect(() => {
    void api.loadAccount().then(setAccount)
  }, [api])
  const best = account?.best ?? 0
  // 탄 시작 때 받은 판 번호(runId)와 그때의 배치 → 끝나면 이걸로 판정 요청
  const runRef = useRef<{ runId: string; stageNo: number; placements: Placements } | null>(null)
  const [screen, setScreen] = useState<Screen>('select')
  const [stageNo, setStageNo] = useState(1)
  // 40탄·100탄 돌파 선물을 늦게 드림: 선물이 생기기 전에 이미 해당 탄을 넘은 계정 → 스테이지 지도에서 한 번 받고 알림
  const giftAsked = useRef(false)
  const gift100Asked = useRef(false)
  useEffect(() => {
    if (!account || onTitle || screen !== 'select') return
    if (!giftAsked.current && gift40Pending(account)) {
      giftAsked.current = true
      api
        .barracks({ type: 'claimGift40' })
        .then(({ account: a }) => {
          setAccount(a)
          return showConfirm({ title: '늦은 선물', message: `${GIFT_STAGE}탄 돌파 선물을 늦게 드려요!\n무지개 티켓 1장`, ok: '막사에서 뽑기', cancel: '나중에' })
        })
        .then((go) => go && setTab('barracks'))
        .catch((e: unknown) => console.warn('40탄 선물 받기 실패', e))
      return
    }
    if (!gift100Asked.current && gift100Pending(account)) {
      gift100Asked.current = true
      api
        .barracks({ type: 'claimGift100' })
        .then(({ account: a }) => {
          setAccount(a)
          return showConfirm({ title: '100탄 돌파 선물', message: `${GIFT100_STAGE}탄 돌파 선물이 도착했어요!\n무지개 티켓 1장`, ok: '막사에서 뽑기', cancel: '나중에' })
        })
        .then((go) => go && setTab('barracks'))
        .catch((e: unknown) => console.warn('100탄 선물 받기 실패', e))
    }
  }, [account, onTitle, screen, api])
  /** 배치 화면 들어가기 전 그림 준비 (로딩 화면) — null 이면 다 됨 */
  const [loading, setLoading] = useState<{ done: number; total: number } | null>(null)
  const loadTokenRef = useRef(0)
  const [result, setResult] = useState<{ cleared: boolean; text: string; failureReason?: string; stars: number; reward?: StageReward } | null>(null)
  /**
   * 자동 모드 (2026-12-07 사용자): 한 번 깬 탄을 같은 배치로 반복. 전투는 그리지 않음(엔진만 돎 — 배터리).
   * 결과 창 맨 아래 [자동 모드] → 설명 창 → [시작]. 실패·판 수 채움·취소·앱 내림이면 멈춤 (앱을 내리면 그 판은 일시정지 창으로)
   */
  const [auto, setAutoState] = useState<AutoRun | null>(null)
  const autoRef = useRef<AutoRun | null>(null)
  const autoRoundSpeedRef = useRef(1)
  const [autoRoundSpeed, setAutoRoundSpeed] = useState(1)
  const stageEndedAt = useRef<number | undefined>(undefined)
  const setAuto = (a: AutoRun | null) => {
    autoRef.current = a
    setAutoState(a)
  }
  const [askAutoMode, setAskAutoMode] = useState(false)
  const [autoPick, setAutoPick] = useState(AUTO_RUNS[0]!)
  const [autoEnd, setAutoEnd] = useState<(AutoRun & { reason: AutoStop }) | null>(null)
  /** 자동 화면의 "이번 판 n초" 글자 (그리기 루프가 직접 고침 — 상태로 하면 App 전체가 다시 그려짐) */
  const autoTimeRef = useRef<HTMLSpanElement>(null)
  const autoScreenBodyRef = useRef<HTMLDivElement>(null)
  const autoClockDateRef = useRef<SVGTextElement>(null)
  const autoClockHourRef = useRef<SVGTextElement>(null)
  const autoClockColonRef = useRef<SVGTextElement>(null)
  const autoClockMinRef = useRef<SVGTextElement>(null)
  const autoClockSecRef = useRef<SVGTextElement>(null)
  const autoClockLedsRef = useRef<SVGGElement>(null)
  /** 다음 판 시작 (그리기 루프·판 끝 처리는 첫 화면 때 만든 함수라 최신 배치를 쓰려면 ref 로) */
  const autoNextRef = useRef<() => void>(() => {})
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null)
  const stopAuto = (reason: AutoStop, a: AutoRun) => {
    setAuto(null)
    holdAudio(false)
    vibrate(200)
    void wakeLockRef.current?.release().catch(() => {})
    wakeLockRef.current = null
    setAutoEnd({ ...a, reason })
    const midStage = (reason === 'cancel' || reason === 'hidden') && live.current.screen === 'play' && simRef.current && !simRef.current.done
    if (midStage) {
      // 스테이지 도중에 끈 경우(취소·뒤로가기·앱 내림): 플레이 화면 유지 + 뒤에 일시정지 팝업, 그 위에 자동 결과 팝업
      setAskLeave({ wasPaused: false })
      setPaused(true)
      return
    }
    // 판이 끝난 경우(done·fail) 또는 판 사이 찰나: 바로 배치 화면 위에 자동 결과 팝업
    runRef.current = null
    simRef.current = null
    fxRef.current = []
    animRef.current = newAnimState()
    finaleRef.current = null
    bossOnRef.current = false
    bgm.setTrack('peace')
    setSelectedId(null)
    setResult(null)
    live.current.screen = 'prepare'
    setScreen('prepare')
  }
  const [selectedId, setSelectedId] = useState<string | null>(null)
  /** 판 위 마우스 칸 (2026-11-30 성능: 상태였을 땐 칸을 옮길 때마다 App 전체 + 목록 100줄을 다시 그림 → ref, 그리기 루프만 읽음) */
  const hoverRef = useRef<Cell | null>(null)
  const [speed, setSpeed] = useState(1)
  useEffect(() => {
    if (!devOn && speed < 1) setSpeed(1)
  }, [devOn, speed])
  const [paused, setPaused] = useState(false)
  /** 진행 중 뒤로 가기를 눌렀을 때 묻는 창 (wasPaused = 창을 띄우기 전 일시정지였나) */
  const [askLeave, setAskLeave] = useState<{ wasPaused: boolean } | null>(null)
  const askLeaveRef = useRef(askLeave)
  askLeaveRef.current = askLeave
  const resumeFromAskLeave = () => {
    const cur = askLeaveRef.current
    if (!cur) return
    // 병사·몬스터 상세 창이 열려 있으면 일시정지 팝업을 닫아도 게임은 계속 멈춤 유지 (상세 창 닫을 때 재개)
    setPaused(infoPauseRef.current != null ? true : cur.wasPaused)
    setAskLeave(null)
  }
  /** 배치 화면 "모두 빼기" 확인 창 */
  const [askClear, setAskClear] = useState(false)
  /** 배치 화면 "자동 배치" 확인 창 */
  const [askAuto, setAskAuto] = useState(false)
  /** 배치 화면: 눌러 본 출연 몬스터 (2026-11-28) */
  const [monsterInfo, setMonsterInfo] = useState<{ spec: MonsterSpec; count: number } | null>(null)
  /** 진행 중 아래 목록에서 누른 병사 프로필 (2026-11-29) */
  const [unitInfo, setUnitInfo] = useState<UnitInstance | null>(null)
  /** 프로필 창이 연 일시정지인지 (닫을 때 원래 상태로) */
  const infoPauseRef = useRef<boolean | null>(null)
  /** 진행 중이면 일시정지하고 프로필 창 열기 */
  const openInfo = (open: () => void) => {
    if (live.current.screen === 'play' && infoPauseRef.current == null) {
      infoPauseRef.current = live.current.paused
      setPaused(true)
    }
    open()
  }
  const closeInfo = () => {
    setMonsterInfo(null)
    setUnitInfo(null)
    if (infoPauseRef.current != null) {
      setPaused(askLeaveRef.current ? true : infoPauseRef.current)
      infoPauseRef.current = null
    }
  }
  // 팝업이 열렸을 때 뒤로 가기 = 그 팝업만 닫기 (2026-11-30 사용자, backClose.ts)
  // 일시정지(askLeave)가 자동 결과(autoEnd)보다 아래에 깔리므로 먼저 등록 → 뒤로가기 1번에 자동 결과 닫힘, 2번에 일시정지 해제
  useBackClose(!!monsterInfo, closeInfo)
  useBackClose(!!unitInfo, closeInfo)
  useBackClose(!!shopInfo, () => setShopInfo(null))
  // 상점 상세 창 10장 사기 확인을 이미 받은 티켓 (창을 닫거나 다른 티켓을 열면 다시 물음, 2026-12-11 사용자)
  const shopTenOk = useRef<ShopTicketKind | null>(null)
  useEffect(() => {
    shopTenOk.current = null
  }, [shopInfo])
  useBackClose(askAuto, () => setAskAuto(false))
  useBackClose(askAutoMode, () => setAskAutoMode(false))
  useBackClose(askClear, () => setAskClear(false))
  useBackClose(devAsk, () => setDevAsk(false))
  useBackClose(showSprites, () => setShowSprites(false))
  useBackClose(!!askLeave, resumeFromAskLeave)
  useBackClose(!!autoEnd, () => setAutoEnd(null))
  // 판 진행 중엔 '새 버전' 띠를 숨김 (2026-11-30, pwa.ts)
  useEffect(() => setPlaying(screen === 'play'), [screen])
  /** 안전장치 (2026-11-30): 화면이 바뀌거나 다른 탄에 들어가면 열려 있던 팝업을 모두 닫음 */
  const closeAllPopups = () => {
    closeInfo()
    setShopInfo(null)
    setAskAuto(false)
    setAskAutoMode(false)
    setAskClear(false)
    setDevAsk(false)
    setAutoEnd(null)
  }
  /** 화면 버튼으로 탄 고르기에 돌아가는 중 (history.back 뒤 popstate 에서 묻지 않고 이동) */
  const leavingRef = useRef(false)
  /** 게임 종료 확인 뒤 뒤로 가는 중 (그 popstate 는 다시 묻지 않음) */
  /** 타이틀 보초 (2026-11-30): 타이틀에 온 시각 · 우리가 부른 뒤로 가기(보초 빼기)는 무시 */
  const titleAtRef = useRef(0)
  const skipPopRef = useRef(false)
  const holdTitle = () => {
    titleAtRef.current = Date.now()
    if (!history.state?.guard) history.pushState({ guard: true }, '')
    setTimeout(() => {
      if (!onTitleRef.current || !history.state?.guard) return
      skipPopRef.current = true
      history.back()
    }, TITLE_HOLD_MS)
  }
  /** 이번 판에서 통과한 슬라임 수 (제목 줄 별). 루프가 바뀔 때만 알려 줌 */
  const [leaked, setLeaked] = useState(0)
  const leakedRef = useRef(0)
  /** 제목 줄 시간 글자 — 루프가 직접 고쳐 씀 (React 는 이 안을 안 건드림) */
  const timeRef = useRef<HTMLSpanElement>(null)
  /** 개발자 모드 성능 표시 (판 왼쪽 위) */
  const perfRef = useRef<HTMLSpanElement>(null)

  useEffect(() => localStorage.setItem(SAVE_KEY, JSON.stringify(save)), [save])
  const stage = useMemo(() => stageDef(stageNo), [stageNo])
  const map = mapById(stage.mapId)
  const roster = useMemo(() => account?.units ?? [], [account])
  /** 구조물 (2026-12-15): 황금 상자에서만 · 글자만 · 판 칸 차지 · 출전 인원 밖 */
  const structures = useMemo(() => account?.structures ?? [], [account])
  // 저장된 배치 중 지금 보관함·설정에 맞는 것만
  const placements = useMemo(() => {
    const p: Placements = {}
    const saved = save.placementsByMap[map.id] ?? {}
    for (const u of roster) {
      const c = saved[u.id]
      // 깍두기(spec 24) 한 명은 인원에 안 셈
      if (c && map.tiles[c.y]?.[c.x] === 'slot' && commanderDeployCount(roster, [...Object.keys(p), u.id]) <= 1 && deployCount(roster, [...Object.keys(p), u.id]) <= cfg.maxDeploy) p[u.id] = c
    }
    // 구조물: 빈 배치 칸이면 (병사와 같은 칸이면 병사 우선)
    for (const st of structures) {
      const c = saved[st.id]
      if (c && map.tiles[c.y]?.[c.x] === 'slot' && !Object.values(p).some((q) => q.x === c.x && q.y === c.y)) p[st.id] = c
    }
    return p
  }, [save.placementsByMap, map, roster, structures, cfg.maxDeploy])
  const setPlacements = (p: Placements) => setSave((s) => ({ ...s, placementsByMap: { ...s.placementsByMap, [map.id]: p } }))

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const simRef = useRef<WaveSim | null>(null)
  const fxRef = useRef<Fx[]>([])
  const animRef = useRef(newAnimState())
  const accRef = useRef(0)
  /** 보스가 판에 있는지 (곡 바꾸기용) */
  const bossOnRef = useRef(false)
  /**
   * 결정적 순간 연출 (2026-11-29): 보스 처치 · 마지막 슬라임 처치(클리어) · 3번째 통과(실패) 때
   * 그 자리로 확대 + 슬로우 (배속과 상관없이 기본 속도 기준). 화면을 누르면 바로 넘김. 결과(엔진)는 이미 정해진 뒤라 판정엔 영향 없음
   */
  const [showFinale, setShowFinale] = useState(false)
  const finaleRef = useRef<{ start: number; endTick: number; x: number; y: number; monsterId?: number; tailFrom: number | null } | null>(null)
  /** 판을 다시 만들 재료 (엔진이 결정적 → 같은 재료·씨앗이면 같은 판). 연출 때 1초 앞으로 되감는 데 씀 */
  const replayRef = useRef<Parameters<typeof createWave> | null>(null)
  /** 마지막으로 연출을 보여 준 틱 (같은 순간을 두 번 보여 주지 않게) */
  const finaleDoneTickRef = useRef(-1)
  /** 화면 시간(효과·애니메이션용): 연출 중엔 느리게 흐름 */
  const vNowRef = useRef(performance.now())
  /** 연출 중 느리게 흐른 시간만큼 애니메이션 시계에 더함 */
  const clockOffRef = useRef(0)
  const live = useRef({ cfg, map, roster, structures, placements, selectedId, speed, paused, screen, stageNo, auto: !!auto })
  live.current = { cfg, map, roster, structures, placements, selectedId, speed, paused, screen, stageNo, auto: !!auto }

  /** 졸고 있는 그리기 루프를 바로 깨움 (배치·선택·화면이 바뀔 때) */
  const wakeRef = useRef<(() => void) | null>(null)
  useEffect(() => {
    wakeRef.current?.()
  }, [placements, selectedId, screen, stageNo, roster, speed, paused])
  // 그리기 + 진행 루프 (판이 보이는 화면에서만)
  const showBoard = screen !== 'select' && screen !== 'bench'
  useEffect(() => {
    if (!showBoard) return
    const canvas = canvasRef.current!
    const ctx = canvas.getContext('2d')!
    let raf = 0
    let last = performance.now()
    /**
     * 마지막으로 넣은 canvas.style.width (2026-11-29).
     * 요소에서 다시 읽어 비교하면 브라우저가 식을 정리해 돌려줘서(calc(42dvh * 0.8) → 33.6dvh) 늘 달라 보임
     * → 프레임마다 스타일을 다시 써서 화면 전체 스타일 계산이 초당 60번 돌고 있었음
     */
    let wantWidth = ''
    /** 화면에 보이는 판 폭(CSS px). 매 프레임 clientWidth 를 읽으면 레이아웃을 강제로 다시 재므로, 폭이 바뀔 때만 알림받음 */
    let cssWidth = canvas.clientWidth
    const ro = new ResizeObserver(() => {
      cssWidth = canvas.clientWidth
    })
    ro.observe(canvas)
    /** 결과 화면이 된 시각 (0 = 결과 화면 아님) */
    let resultSince = 0
    /** 제목 줄 시간 글자를 마지막으로 고친 시각 */
    let timeAt = 0
    let autoClockSecond = -1
    // 개발자 모드 성능 표시: 1초마다 프레임 수 · 한 프레임 계산 시간 평균
    let perfFrames = 0
    /** 배치 화면에서 마지막으로 그렸을 때의 재료 (같으면 안 그림) */
    let prepDrawn: { placements: unknown; sel: unknown; hover: unknown; stage: number; w: string; sv: number; at: number } | null = null
    /** 결과 화면에서 멈춘 뒤 마지막으로 그렸을 때의 재료 */
    let resultDrawn: { w: string; sv: number; at: number } | null = null
    let perfCost = 0
    let perfAt = last
    /**
     * 졸기 (2026-12-01 성능): 배치·결과 화면에서 다시 그릴 게 없으면 매 화면 갱신(초당 60번)마다 깨어나지 않고 잠깐 쉼.
     * 깨어나기만 해도 브라우저가 프레임을 만들어 휴대폰(4배 느린 CPU)에서 가만히 있어도 메인 스레드 20% 를 쓰던 것.
     * 손가락·마우스·키 입력이나 배치·선택이 바뀌면(wakeRef) 바로 깨고, 그 밖의 변화(그림 준비 등)는 DOZE_MS 안에 알아챔
     */
    let dozeTimer = 0
    const doze = () => {
      cancelAnimationFrame(raf)
      clearTimeout(dozeTimer)
      dozeTimer = window.setTimeout(() => {
        dozeTimer = 0
        raf = requestAnimationFrame(loop)
      }, DOZE_MS)
    }
    const wake = () => {
      if (!dozeTimer) return
      clearTimeout(dozeTimer)
      dozeTimer = 0
      raf = requestAnimationFrame(loop)
    }
    wakeRef.current = wake
    const wakeEvents = ['pointermove', 'pointerdown', 'pointerup', 'keydown', 'resize'] as const
    for (const e of wakeEvents) window.addEventListener(e, wake, { passive: true })
    const loop = (realNow: number) => {
      raf = requestAnimationFrame(loop)
      const L = live.current
      // 그리는 횟수 제한 (2026-11-29): 120Hz 화면에서 두 배로 그려 봐야 차이는 거의 없고 발열·배터리만 두 배 → 프레임 간격이 MIN_FRAME_MS 보다 짧으면 건너뜀.
      // 결과 화면은 판이 결과 창 뒤에 깔려 있을 뿐이라 잠깐 뒤(쓰러지는 모습이 끝난 뒤)부터 천천히
      if (L.screen !== 'result') resultSince = 0
      else if (!resultSince) resultSince = realNow
      // 배치 화면은 초당 30번 (2026-11-30: 판이 가만히 있고 블랙홀·숨쉬기 같은 느린 움직임뿐이라 60번이면 칠하기만 두 배)
      // 최적화 모드: 진행 중에도 초당 30번
      // 자동 모드: 그리지 않고 엔진만 → 0.25초에 한 번 깨어 밀린 틱을 몰아서 계산
      const minGap = L.auto && L.screen === 'play' ? AUTO_FRAME_MS : resultSince && realNow - resultSince > RESULT_SETTLE_MS ? RESULT_FRAME_MS : L.screen === 'prepare' || isLite() ? PREPARE_FRAME_MS : MIN_FRAME_MS
      if (realNow - last < minGap) return
      const dt = Math.min(L.auto ? 1000 : 250, realNow - last)
      last = realNow
      const hud = perfRef.current
      const frameStart = hud ? performance.now() : 0
      const sim = simRef.current
      const tickMs = 1000 / L.cfg.tickRate
      // 연출 (2026-11-29): 결정적 순간 1초 전으로 되감아 그 1초를 FINALE_SLOW 배(기본 속도 기준, 1초 → 3초)로 다시 보여 줌
      //   + 끝난 뒤 FINALE_TAIL_MS 동안 쓰러지는 모습을 느리게, 그다음 원래 크기로 돌아오며 결과
      const fin = finaleRef.current
      const finAge = fin ? realNow - fin.start : 0
      const total = FINALE_REPLAY_MS / FINALE_SLOW + FINALE_TAIL_MS
      const finT = fin ? Math.min(1, finAge / total) : 0
      const zin = 600 / total
      const zout = 1 - 450 / total
      const env = !fin ? 0 : finT < zin ? finT / zin : finT < zout ? 1 : Math.max(0, 1 - (finT - zout) / (1 - zout))
      const ease = env * env * (3 - 2 * env)
      const rate = fin ? FINALE_SLOW : 1
      vNowRef.current += dt * rate
      const now = vNowRef.current
      if (fin && sim) {
        if (sim.tick < fin.endTick) {
          // 되감은 1초를 느리게 진행
          accRef.current += dt * FINALE_SLOW
          while (accRef.current >= tickMs && sim.tick < fin.endTick) {
            accRef.current -= tickMs
            stepWave(sim)
            collectFx(sim, now)
          }
        } else {
          if (fin.tailFrom == null) fin.tailFrom = realNow
          clockOffRef.current += dt * FINALE_SLOW
        }
        if (finT >= 1) {
          // 화면을 눌러 건너뛴 경우 되감은 판이 아직 그 순간 전 → 그 순간까지 바로 돌려 둠 (2026-11-30 버그: 안 돌려 두면 다시 그 순간이 와서 연출이 또 시작 → 누를 때마다 무한 반복)
          while (sim.tick < fin.endTick && !sim.done) {
            stepWave(sim)
            collectFx(sim, now)
          }
          finaleDoneTickRef.current = fin.endTick
          finaleRef.current = null
          setShowFinale(false)
          accRef.current = 0
          if (sim.done) finishStage(sim)
        }
      } else if (sim && !sim.done && !L.paused && L.screen === 'play') {
        accRef.current += dt * (L.auto ? autoRoundSpeedRef.current : L.speed)
        while (accRef.current >= tickMs && !sim.done) {
          accRef.current -= tickMs
          stepWave(sim)
          if (sim.done) stageEndedAt.current = Date.now()
          // 자동 모드는 효과·소리·명장면 없음
          if (L.auto) continue
          collectFx(sim, now)
          // 결정적 순간이면: 같은 재료로 판을 새로 만들어 1초 전까지 돌려 둠 → 그 1초를 느리게 다시
          // (판 하나를 처음부터 다시 계산해도 2~5ms — npm run perf 로 잼. 따로 상태를 복사해 둘 필요 없음)
          // 이미 보여 준 순간(같은 틱)은 다시 안 함
          const f = getSoundPrefs().replay && !isLite() && sim.tick > finaleDoneTickRef.current ? finaleSpot(sim) : null
          if (f && replayRef.current) {
            const endTick = sim.tick
            const fresh = createWave(...replayRef.current)
            const from = Math.max(0, endTick - Math.round((FINALE_REPLAY_MS / 1000) * L.cfg.tickRate))
            while (fresh.tick < from && !fresh.done) stepWave(fresh)
            simRef.current = fresh
            animRef.current = newAnimState()
            fxRef.current = []
            clockOffRef.current = 0
            accRef.current = 0
            finaleRef.current = { start: realNow, endTick, ...f, tailFrom: null }
            setShowFinale(true)
            break
          }
        }
        // 보스 곡 (2026-11-28): 보스가 판에 나오면 보스 곡 + 등장음, 죽거나 통과해서 판에서 사라지면 평소 곡
        const bossOn = sim.monsters.some((m) => m.spec.id === 'boss')
        if (bossOn !== bossOnRef.current) {
          bossOnRef.current = bossOn
          if (bossOn) sfx.bossAppear()
          bgm.setTrack(bossOn ? 'boss' : 'peace')
        }
        if (sim.done && !finaleRef.current) finishStage(sim)
      }
      // 자동 모드: 이번 판 경과시간과 기기의 현재 시각(무지개 LED 디지털 시계)을 1초에 1회만 갱신한다.
      if (L.auto && L.screen === 'play') {
        const el = autoTimeRef.current
        const txt = `${Math.floor((simRef.current?.tick ?? 0) / L.cfg.tickRate)}초`
        if (el && el.textContent !== txt) el.textContent = txt
        const wallSecond = Math.floor(Date.now() / 1000)
        if (autoClockSecRef.current && autoClockSecond !== wallSecond) {
          const prevMinute = autoClockSecond >= 0 ? Math.floor(autoClockSecond / 60) : -1
          autoClockSecond = wallSecond
          const f = autoClockFrame(wallSecond)
          if (autoClockSecRef.current.textContent !== f.sec) autoClockSecRef.current.textContent = f.sec
          autoClockColonRef.current?.setAttribute('opacity', f.colonOpacity)
          const leds = autoClockLedsRef.current?.children
          if (leds) {
            for (let i = 0; i < leds.length; i++) {
              const op = i < f.lit ? '0.95' : '0.12'
              if (leds[i]!.getAttribute('opacity') !== op) leds[i]!.setAttribute('opacity', op)
            }
          }
          const curMinute = Math.floor(wallSecond / 60)
          if (curMinute !== prevMinute) {
            if (autoClockHourRef.current && autoClockHourRef.current.textContent !== f.hour) autoClockHourRef.current.textContent = f.hour
            if (autoClockMinRef.current && autoClockMinRef.current.textContent !== f.min) autoClockMinRef.current.textContent = f.min
            if (autoClockDateRef.current && autoClockDateRef.current.textContent !== f.date) autoClockDateRef.current.textContent = f.date
            if (autoScreenBodyRef.current) autoScreenBodyRef.current.style.transform = f.shift
          }
        }
        return
      }
      autoClockSecond = -1
      // 제목 줄의 시간 · 별 (2026-11-29): 예전엔 0.1초마다 화면 전체(App)를 다시 그려서 보여 줬음 → 배치 화면에선 병사 100명 목록이 초당 10번 다시 그려짐.
      // 지금은 시간 글자만 직접 바꾸고, 별은 통과 수가 바뀔 때만 상태를 바꿈
      const shown = simRef.current
      const timeEl = timeRef.current
      // 시간 글자는 0.1초(실제 시간)에 한 번만 — ×4 배속이면 숫자는 초당 40번 바뀌지만 그만큼 자주 고쳐 봐야 읽지도 못하고 레이아웃만 다시 잼
      if (timeEl && (realNow - timeAt >= 100 || !timeEl.firstChild)) {
        timeAt = realNow
        const txt = `${shown ? (shown.tick / L.cfg.tickRate).toFixed(1) : '0.0'}초`
        if (timeEl.textContent !== txt) timeEl.textContent = txt
      }
      if (shown && L.screen === 'play' && shown.leaked !== leakedRef.current) {
        leakedRef.current = shown.leaked
        setLeaked(shown.leaked)
      }
      // 배치 화면은 움직임을 멈추고, 바뀐 게 있을 때만 다시 그림 (2026-11-30 사용자: 자원 1번).
      // 바뀌는 것 = 배치 · 고른 병사 · 마우스 칸 · 탄 · 화면 폭 · 그림 준비 상태. 혹시 몰라 1초마다 한 번은 그림
      if (L.screen === 'prepare') {
        const sv = spriteVersion()
        const p = prepDrawn
        if (p && p.placements === L.placements && p.sel === L.selectedId && p.hover === hoverRef.current && p.stage === L.stageNo && p.w === wantWidth && p.sv === sv && realNow - p.at < 1000) return doze()
        prepDrawn = { placements: L.placements, sel: L.selectedId, hover: hoverRef.current, stage: L.stageNo, w: wantWidth, sv, at: realNow }
      } else prepDrawn = null
      // 결과 화면 (2026-11-30 성능): 쓰러지는 모습이 끝나면(RESULT_SETTLE_MS) 판은 결과 창 뒤에 멈춘 그림 → 폭·그림 준비가 바뀔 때만 (혹시 몰라 1초마다 한 번)
      if (resultSince && realNow - resultSince > RESULT_SETTLE_MS) {
        const sv = spriteVersion()
        const r = resultDrawn
        if (r && r.w === wantWidth && r.sv === sv && realNow - r.at < 1000) return doze()
        resultDrawn = { w: wantWidth, sv, at: realNow }
      } else resultDrawn = null
      // (now = 화면 시간: 연출 중엔 느리게)
      // 판은 논리 크기(W×H)로 그리고, 화면이 좁으면 CSS(max-width:100%)로 줄어든다.
      // 실제 표시 폭 × dpr 로 비트맵을 다시 잡아서 줄어들어도 흐려지지 않게.
      // 진행·결과 화면은 dpr 2 까지 (2026-11-30 성능: 3 이면 칠할 픽셀이 2.25배 — 움직이는 판에선 차이가 안 보임). 배치 화면은 멈춰 있어 3 까지
      const dpr = Math.min(L.screen === 'prepare' ? MAX_DPR : PLAY_MAX_DPR, window.devicePixelRatio || 1)
      const W = L.map.width * CELL_PX + PAD * 2
      const H = L.map.height * CELL_PX + PAD * 2
      // 배치 화면은 판을 작게(화면 높이의 약 42%) → 아래 캐릭 목록이 더 보이게 (2026-11-28)
      // 진행·결과 화면은 판을 최대한 크게: 폭은 화면 폭까지, 높이는 위 제목·아래 조작/가로 목록 몫(약 230px)만 남김 (2026-11-28)
      const ratio = (W / H).toFixed(4)
      const want = L.screen === 'prepare' ? `min(${W}px, calc(42dvh * ${ratio}))` : `min(${Math.round(W * 1.5)}px, max(calc(240px * ${ratio}), calc((100dvh - 180px) * ${ratio})))`
      if (want !== wantWidth) {
        wantWidth = want
        canvas.style.width = want
        cssWidth = canvas.clientWidth
      }
      const scale = (cssWidth || W) / W
      const bw = Math.round(W * scale * dpr)
      const bh = Math.round(H * scale * dpr)
      if (canvas.width !== bw || canvas.height !== bh) {
        canvas.width = bw
        canvas.height = bh
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0)
      const s = L.screen === 'prepare' ? null : simRef.current
      const alpha = s && !s.done ? Math.min(1, accRef.current / tickMs) : 1
      let spotlightX = 0
      let spotlightY = 0
      // 살아 있는 동안 표적을 따라가고, 처치·통과 뒤엔 마지막 위치에 머문다.
      if (fin && ease > 0) {
        const target = s?.monsters.find((m) => m.id === fin.monsterId)
        const focus = target
          ? monsterImpactPos(L.map, target.prevDist + (target.dist - target.prevDist) * alpha, target.id, target.spec.size, !!target.isClone)
          : fin
        const z = 1 + (FINALE_ZOOM - 1) * ease
        const left = Math.min(W - W / z, Math.max(0, focus.x + PAD - W / (2 * z)))
        const top = Math.min(H - H / z, Math.max(0, focus.y + PAD - H / (2 * z)))
        spotlightX = (focus.x + PAD - left) * z * scale * dpr
        spotlightY = (focus.y + PAD - top) * z * scale * dpr
        ctx.scale(z, z)
        ctx.translate(-left, -top)
      }
      const anim = animRef.current
      // 애니메이션 시계: 진행 중엔 게임 시간(일시정지·배속 따라감), 준비 화면은 실제 시간
      // 배치 화면은 시계를 0 에 고정 → 블랙홀·숨쉬기·깃발 등이 멈춘 모습
      const still = L.screen === 'prepare'
      anim.clock = s ? (s.tick - 1 + (s.done ? 1 : Math.min(1, accRef.current / tickMs))) * tickMs + clockOffRef.current : still ? 0 : now
      // 결과가 열린 뒤에는 남은 투척 효과가 끝날 때까지만 시계를 더 흘린다.
      if (s?.done && resultSince) anim.clock += realNow - resultSince
      fxRef.current = fxRef.current.filter((f) => (f.gameTime ? anim.clock : now) - f.born < f.life)
      anim.corpses = anim.corpses.filter((c) => anim.clock - c.at < motionDuration(c.sprite, 'die') + 100)
      draw(ctx, {
        anim,
        cfg: L.cfg,
        map: L.map,
        roster: L.roster,
        structures: L.structures,
        placements: L.placements,
        sim: s,
        alpha,
        selectedId: L.selectedId,
        hover: L.screen === 'prepare' ? hoverRef.current : null,
        fx: fxRef.current,
        now: still ? 0 : now,
        theme: stageTheme(L.stageNo),
        // 미리 그려 두는 그림(바닥·글자)의 해상도. 확대 연출 중엔 "최대 확대" 한 가지로 고정
        // — 확대 배율을 그대로 쓰면 프레임마다 값이 달라 바닥 그림을 프레임마다 새로 만들게 됨 (예전에 메모리가 쌓이던 원인)
        res: scale * dpr * (fin ? FINALE_ZOOM : 1),
      })
      // 화면 가장자리에 있는 슬라임도 밝게 보이도록 표적을 중심으로 어둡게 한다.
      if (fin && ease > 0) {
        ctx.setTransform(1, 0, 0, 1, 0, 0)
        const cw = canvas.width
        const ch = canvas.height
        const g = ctx.createRadialGradient(spotlightX, spotlightY, Math.min(cw, ch) * 0.25, spotlightX, spotlightY, Math.max(cw, ch) * 0.7)
        g.addColorStop(0, 'rgba(0,0,0,0)')
        g.addColorStop(1, `rgba(0,0,0,${0.45 * ease})`)
        ctx.fillStyle = g
        ctx.fillRect(0, 0, cw, ch)
      }
      // 개발자 모드: 판 위에 성능 표시 (1초마다) — 초당 그린 횟수 · 한 프레임 계산 시간(이 함수가 쓴 시간) 평균 · 효과 수 · 그림 메모리
      if (hud) {
        perfFrames++
        perfCost += performance.now() - frameStart
        if (realNow - perfAt >= 1000) {
          const sp = spriteCacheStats()
          const mb = sp.mb + groundCacheStats().mb + glyphCacheStats().mb
          hud.textContent = `${Math.round((perfFrames * 1000) / (realNow - perfAt))}fps · ${(perfCost / perfFrames).toFixed(1)}ms · 효과 ${fxRef.current.length} · 그림 ${sp.sheets}장 ${mb.toFixed(0)}MB`
          perfFrames = 0
          perfCost = 0
          perfAt = realNow
        }
      }
    }
    raf = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(raf)
      clearTimeout(dozeTimer)
      for (const e of wakeEvents) window.removeEventListener(e, wake)
      if (wakeRef.current === wake) wakeRef.current = null
      ro.disconnect()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showBoard])

  /** 이번 틱이 결정적 순간인지: 판 좌표 자리 or null. 보스 처치는 판마다 한 번 */
  function finaleSpot(sim: WaveSim): { x: number; y: number; monsterId?: number } | null {
    const { map } = live.current
    const exit = () => {
      const e = map.path.at(-1)!
      return { x: (e.x + 0.5) * CELL_PX, y: (e.y + 0.5) * CELL_PX }
    }
    const kills = sim.events.filter((e) => e.type === 'kill') as Extract<WaveSim['events'][number], { type: 'kill' }>[]
    const at = (k: (typeof kills)[number]) => ({
      ...monsterImpactPos(map, k.dist, k.monsterId, sim.stage.monsters[k.monsterType]?.size ?? 0.22),
      monsterId: k.monsterId,
    })
    if (sim.done) {
      if (sim.lives > 0) {
        const k = kills.at(-1)
        return k ? at(k) : exit()
      }
      // 같은 틱에 여러 마리가 통과해도 처음으로 패배를 낸 슬라임이 표적.
      const leak = sim.events.find((event) => event.type === 'leak' && event.lives <= 0)
      return leak?.type === 'leak'
        ? { ...monsterScreenPos(map, map.length, leak.monsterId), monsterId: leak.monsterId }
        : exit()
    }
    const boss = kills.find((k) => sim.stage.monsters[k.monsterType]?.id === 'boss')
    return boss ? at(boss) : null
  }

  function collectFx(sim: WaveSim, now: number) {
    const { map, cfg } = live.current
    const anim = animRef.current
    const at = (sim.tick - 1) * (1000 / cfg.tickRate)
    // 대기에서 바로 한 프레임 준비한 뒤 타격. 배속은 시뮬레이션 시계에 맞춘다.
    const unitPos = (id: string) => {
      const u = sim.units.find((x) => x.inst.id === id)
      return u ? { x: (u.cell.x + 0.5) * CELL_PX, y: (u.cell.y + 0.5) * CELL_PX } : null
    }
    /** 소품 던지기: 손을 떠나는 시각 · 날아가는 시간 (평타 효과와 관통 레이저가 같이 씀) */
    const throwTravel = (hand: { x: number; y: number }, to: { x: number; y: number }) => Math.min(270, Math.max(155, (Math.hypot(to.x - hand.x, to.y - hand.y) || 1) * 1.4))
    /**
     * 공속에 맞춘 날아가는 시간 (게임 시간 ms, 2026-12-15 사용자): 기본 시간 ÷ 공속, 그리고 실제 시간으로 다음 공격 간격의 THROW_FIT 안에 닿게 빨라짐 —
     * 소품이 줄줄이 이어져 보이지 않게. 그래도 THROW_MIN_MS 보다 짧아지진 않음 (그때는 겹치는 소품을 건너뜀)
     */
    const speedMul = finaleRef.current ? 1 : Math.max(1, live.current.speed)
    const propTravel = (u: (typeof sim.units)[number], hand: { x: number; y: number }, to: { x: number; y: number }) => {
      const as = Math.max(1, unitStatsNow(sim, u).attackSpeed)
      const intervalReal = 1000 / as / speedMul
      // 소품 속도 = 공속배 (2026-12-15 사용자: 공속 2면 2배 · 5면 5배 빠르게) — 공속 1 기준 거리별 155~270ms
      return Math.max(THROW_MIN_MS, Math.min(throwTravel(hand, to) / as, intervalReal * THROW_FIT)) * speedMul
    }
    const wordStack = new Map<number, number>()
    /** 이번 틱 폭발 피해: 여러 폭발에 맞은 슬라임도 숫자는 하나로 합쳐서 */
    const blastSum = new Map<number, { dist: number; amount: number }>()
    const procVia = new Map<string, AbilityKind>()
    for (const ev of sim.events) {
      // 효과음 (2026-11-28): 맞을 때만(때리는 순간·빗나감은 소리 없음) + 처치·특수능력·통과
      if (ev.type === 'hit') ev.crit ? sfx.crit() : sfx.hit()
      else if (ev.type === 'kill') sim.stage.monsters[ev.monsterType]?.id === 'boss' ? sfx.bossDown() : sfx.kill()
      else if (ev.type === 'proc') {
        if (ev.kind === 'lullaby') {
          // 자장가: 배경음을 잠깐 끄고 오르골 자장가 + 판 가득 음표 (2026-11-28)
          bgm.duck(2600)
          sfx.lullaby()
        } else sfx.proc()
      }
      else if (ev.type === 'leak') sfx.leak()
      // 특수능력 (2026-12-12 사용자): 터지면 병사 위 흰 "발동" · 실제로 걸리면 병사에 노란 원 + 슬라임 위 이름 (procLand)
      // 병사는 제자리라 잘 보임 · 원은 맵 색(모래·얼음·벚꽃)에서도 보이게 어두운 테두리
      if (ev.type === 'procLand') {
        const p = unitPos(ev.unitId)
        if (p) fxRef.current.push({ kind: 'skillLand', born: now, life: 550, to: p, color: '#ffeb3b' })
        if (ev.kind !== 'instakill') {
          const mp = monsterScreenPos(map, ev.dist, ev.monsterId)
          const via = procVia.get(`${ev.unitId}|${ev.kind}`)
          fxRef.current.push({ kind: 'text', born: now, life: 900, to: { x: mp.x, y: mp.y - 14 }, text: (via ? `${ABILITY_NAMES[via]} → ` : '') + ABILITY_NAMES[ev.kind] + '!', color: '#ffeb3b' })
        }
        continue
      }
      if (ev.type === 'proc') {
        if (ev.via) procVia.set(`${ev.unitId}|${ev.kind}`, ev.via)
        const p = unitPos(ev.unitId)
        if (p) fxRef.current.push({ kind: 'text', born: now, life: 700, to: { x: p.x, y: p.y - 14 }, text: '발동', color: '#ffffff' })
        if (p && ev.kind === 'allAttack') {
          const u = sim.units.find((unit) => unit.inst.id === ev.unitId)
          const to = (u?.inst.ability?.kind === 'allAttack' || u?.inst.ability2?.kind === 'allAttack') ? allAttackOrbPos(p, u.inst, sim) : p
          fxRef.current.push({ kind: 'orbFlash', born: now, life: 260, to })
        }
        if (ev.kind === 'lullaby' && p) fxRef.current.push({ kind: 'notes', born: now, life: 2400, to: p })
        if (ev.kind === 'pierce') {
          // 관통 레이저 (피해 = 엔진 pierceLine: 레이저가 지나가는 길 칸 전부, 화면도 판 끝까지)
          const su = sim.units.find((x) => x.inst.id === ev.unitId)
          const line = su ? pierceLine(map, su.cell, map.path[pathIndexAt(map, ev.dist)]!) : []
          const end = line[line.length - 1]
          if (p && end && su) {
            // 레이저 (2026-12-02 사용자): 각도 = 병사 칸 → 맞은 칸 (칸 가운데끼리 — 사거리 1 은 가로·세로, 사거리 2 는 45° 도),
            // 자리 = 총이 맞은 부위(슬라임 몸)를 지나는 그 각도의 직선, 길이 = 맞은 부위에서 양쪽으로 판 끝까지.
            // (예전: 주먹 자리 → 줄 끝 칸 가운데라 비스듬했음)
            const { from, to, center: impact } = beamLine(map, sim, su.cell, ev.dist, ev.monsterId)
            const center = impact
            // 레이저는 던진 소품이 표적에 닿는 순간 표적 양쪽으로 퍼진다.
            const facesRight = facesRightAtAttack(p.x, impact.x, anim.unitAttackAt.get(ev.unitId)?.facesRight)
            const hand = unitStrikeOrigin(p, su.inst, sim, true, facesRight)
            fxRef.current.push({ kind: 'beam', gameTime: true, born: at + unitThrow.atMs + propTravel(su, hand, impact), life: 460, from, to, center, lockMonsterId: ev.monsterId })
          }
        }
        if (ev.kind === 'splash') {
          // 광역공격: 맞힌 몬스터가 있는 칸 중심 범위 번쩍 + 판 흔들림
          const c = map.path[pathIndexAt(map, ev.dist)]!
          fxRef.current.push({ kind: 'area', born: now, life: 550, to: { x: (c.x + 0.5) * CELL_PX, y: (c.y + 0.5) * CELL_PX }, radius: SPLASH_RADIUS })
          anim.shakeUntil = now + 180
        }
        continue
      }
      // 사령관 단어 (2026-12-11): 노랑(특수능력)과 다른 청록 글자, 특수능력 글자보다 한 줄 위
      if (ev.type === 'word') {
        const mp = monsterScreenPos(map, ev.dist, ev.monsterId)
        // 같은 평타에 단어가 여럿이면 한 줄씩 위로
        const nth = wordStack.get(ev.monsterId) ?? 0
        wordStack.set(ev.monsterId, nth + 1)
        fxRef.current.push({ kind: 'text', born: now, life: 900, to: { x: mp.x, y: mp.y - 30 - nth * 14 }, text: `${ev.word}!`, color: WORD_COLOR })
        if (ev.word === 'SPLASH' || ev.word === 'CANCEL') fxRef.current.push({ kind: 'skill', born: now, life: 450, to: mp, color: WORD_COLOR })
        if (ev.word === 'THRU') {
          // 단어 관통 (2026-12-15): 관통 특수능력과 같은 레이저를 청록 한 가지 색으로 가늘게
          const su = sim.units.find((x) => x.inst.id === ev.unitId)
          if (su) fxRef.current.push({ kind: 'beam', born: now, life: 400, ...beamLine(map, sim, su.cell, ev.dist, ev.monsterId), lockMonsterId: ev.monsterId, color: WORD_COLOR })
        }
        if (ev.word === 'BUFF') {
          const p = unitPos(ev.unitId)
          if (p) fxRef.current.push({ kind: 'skill', born: now, life: 500, to: p, color: WORD_COLOR })
        }
        if (ev.word === 'CLEAN' || ev.word === 'COOLTIME') {
          for (const id of ev.unitIds ?? []) {
            const p = unitPos(id)
            if (p) fxRef.current.push({ kind: 'skill', born: now, life: 600, to: p, color: WORD_COLOR }, { kind: 'text', born: now, life: 800, to: { x: p.x, y: p.y - 18 }, text: ev.word === 'CLEAN' ? '정화' : '쿨타임 ½', color: WORD_COLOR })
          }
        }
        continue
      }
      // 감전 (2026-12-11): 노란 지지직 + 노란 숫자
      if (ev.type === 'shock') {
        const to = monsterScreenPos(map, ev.dist, ev.monsterId)
        fxRef.current.push({ kind: 'zap', born: now, life: 320, to }, { kind: 'text', born: now, life: 650, to: { x: to.x, y: to.y - 8 }, text: fmtCompact(ev.amount, sim.gravity, UNKNOWN_SHORT), color: '#fff176' })
        continue
      }
      // 부활 · 강한 부활 (2026-12-15): 노란 고리 + 이름
      if (ev.type === 'rescuePulse') {
        const to = monsterScreenPos(map, ev.dist, ev.monsterId)
        fxRef.current.push({ kind: 'rescuePulse', born: now, life: 340, to, color: MSKILL_COLOR.rescue })
        continue
      }
      if (ev.type === 'revive') {
        const to = monsterScreenPos(map, ev.dist, ev.monsterId)
        const color = MSKILL_COLOR[ev.kind]
        fxRef.current.push({ kind: 'skill', born: now, life: 700, to, color }, { kind: 'text', born: now, life: 1000, to: { x: to.x, y: to.y - 14 }, text: `${monsterAbilityIcon(ev.kind)} ${MONSTER_ABILITIES[ev.kind].name}!`, color })
        continue
      }
      // 반사 (2026-12-15): 슬라임에 거울 번쩍 + 이름, 슬라임 → 병사 빛줄기, 병사 위 "멈춤" (저항이면 "저항!")
      if (ev.type === 'reflect') {
        const to = monsterScreenPos(map, ev.dist, ev.monsterId)
        const color = MSKILL_COLOR.reflect
        const specSize = sim.monsters.find((m) => m.id === ev.monsterId)?.spec.size ?? 0.22
        const mirrorScale = Math.min(1.5, Math.max(0.85, monsterSize(specSize) / monsterSize(0.22)))
        fxRef.current.push({ kind: 'mirror', born: now, life: 420, to, size: mirrorScale }, { kind: 'text', born: now, life: 900, to: { x: to.x, y: to.y - 14 }, text: `${monsterAbilityIcon('reflect')} 반사!`, color })
        const p = unitPos(ev.unitId)
        if (p) fxRef.current.push({ kind: 'shot', born: now, life: 300, from: to, to: p, color }, { kind: 'text', born: now, life: 800, to: { x: p.x, y: p.y - 18 }, text: ev.resisted ? '저항!' : '멈춤', color: ev.resisted ? '#81d4fa' : '#e0f7fa' })
        continue
      }
      if (ev.type === 'poison') {
        fxRef.current.push({ kind: 'text', born: now, life: 600, to: monsterScreenPos(map, ev.dist, ev.monsterId), text: fmtCompact(ev.amount, sim.gravity, UNKNOWN_SHORT), color: '#ce93d8' })
        continue
      }
      // 검문에 걸림 (spec 25): 머리 위에 "검문!"
      if (ev.type === 'chill') {
        fxRef.current.push({ kind: 'text', born: now, life: 600, to: monsterScreenPos(map, ev.dist, ev.monsterId), text: '느려짐', color: '#81d4fa' })
        continue
      }
      if (ev.type === 'checkpoint') {
        fxRef.current.push({ kind: 'text', born: now, life: 700, to: monsterScreenPos(map, ev.dist, ev.monsterId), text: '검문!', color: '#ef5350' })
        continue
      }
      // 확인사살 · 단어 EXPLODE (2026-12-23 사용자): 죽은 칸에서 동그라미 + ' 선이 범위만큼 퍼짐. 동시에 BLAST_FX_MAX 개까지만 그림
      if (ev.type === 'blast') {
        const c = map.path[pathIndexAt(map, ev.dist)]!
        const to = { x: (c.x + 0.5) * CELL_PX, y: (c.y + 0.5) * CELL_PX }
        const word = ev.via === 'word'
        const color = word ? WORD_COLOR : '#ff5a36'
        if (fxRef.current.filter((f) => f.kind === 'blast' && now < f.born + f.life).length < BLAST_FX_MAX) fxRef.current.push({ kind: 'blast', born: now, life: 480, to, radius: ev.radius, color })
        const text = word ? 'EXPLODE!' : `${ABILITY_NAMES.blast}!`
        if (!fxRef.current.some((f) => f.text === text && now < f.born + f.life)) fxRef.current.push({ kind: 'text', born: now, life: 800, to: { x: to.x, y: to.y - (word ? 30 : 14) }, text, color: word ? WORD_COLOR : '#ffeb3b' })
        for (const h of ev.hits) blastSum.set(h.monsterId, { dist: h.dist, amount: (blastSum.get(h.monsterId)?.amount ?? 0) + h.amount })
        continue
      }
      // 지뢰 (2026-12-19): 지뢰 칸 둘레 3×3 번쩍 + 작은 흔들림 + 맞은 슬라임마다 피해 숫자
      if (ev.type === 'mine') {
        const c = map.path[ev.index]!
        fxRef.current.push({ kind: 'area', born: now, life: 450, to: { x: (c.x + 0.5) * CELL_PX, y: (c.y + 0.5) * CELL_PX }, radius: 1 })
        anim.shakeUntil = Math.max(anim.shakeUntil ?? 0, now + 120)
        for (const h of ev.hits) fxRef.current.push({ kind: 'text', born: now, life: 600, to: monsterScreenPos(map, h.dist, h.monsterId), text: fmtCompact(h.amount, sim.gravity, UNKNOWN_SHORT), color: '#ffab91' })
        continue
      }
      if (ev.type === 'thorn') {
        fxRef.current.push({ kind: 'text', born: now, life: 600, to: monsterScreenPos(map, ev.dist, ev.monsterId), text: fmtCompact(ev.amount, sim.gravity, UNKNOWN_SHORT), color: '#ef9a9a' })
        continue
      }
      if (ev.type === 'kill') {
        const p = monsterScreenPos(map, ev.dist, ev.monsterId)
        const spec = sim.stage.monsters[ev.monsterType]
        anim.corpses.push({ type: ev.monsterType, sprite: spec ? monsterSprite(spec) : `mon_${ev.monsterType}`, size: spec?.size ?? 0.22, x: p.x, y: p.y, flip: anim.monsterFlip.get(ev.monsterId) ?? false, at })
        anim.monsterHitAt.delete(ev.monsterId)
        anim.monsterFlip.delete(ev.monsterId)
        continue
      }
      if (ev.type === 'hit' || ev.type === 'miss' || ev.type === 'block') {
        if (ev.type === 'hit') anim.monsterHitAt.set(ev.monsterId, at)
        const from = unitPos(ev.unitId)
        const u = sim.units.find((x) => x.inst.id === ev.unitId)
        if (!from || !u) continue
        const monster = sim.monsters.find((m) => m.id === ev.monsterId)
        const kill = monster ? undefined : sim.events.find((event) => event.type === 'kill' && event.monsterId === ev.monsterId)
        const spec = monster?.spec ?? (kill?.type === 'kill' ? sim.stage.monsters[kill.monsterType] : undefined)
        const to = monsterImpactPos(map, ev.dist, ev.monsterId, spec?.size ?? 0.22, !!monster?.isClone)
        const targetMonsterId = ev.type === 'miss' ? undefined : ev.monsterId
        // 평타 효과 (2026-11-27): 사거리 2 = 빛 구슬이 날아감 · 사거리 1 = 몬스터 앞에서 베기. 맞으면 팡, 숫자는 도착할 때
        if (ev.type === 'hit' && ev.splash) {
          if (ev.lightning) {
            fxRef.current.push({ kind: 'lightning', born: now, life: 330, to, targetMonsterId })
            fxRef.current.push({ kind: 'text', born: now, life: 600, to, text: fmtCompact(ev.amount, sim.gravity, UNKNOWN_SHORT), color: '#9be9ff' })
          } else {
            if (u.inst.ability?.kind !== 'scatter' && u.inst.ability2?.kind !== 'scatter') fxRef.current.push({ kind: 'burst', born: now + 120, life: 260, to, targetMonsterId, color: '#ffb74d', size: 0.8 })
            fxRef.current.push({ kind: 'text', born: now + 120, life: 600, to, text: fmtCompact(ev.amount, sim.gravity, UNKNOWN_SHORT), color: '#ffb74d' })
          }
          continue
        }
        const crit = ev.type === 'hit' && ev.crit
        const look = unitLook(live.current.cfg, u.inst)
        const color = crit ? '#ff5252' : look.color
        const size = crit ? 1.6 : 1
        const water = look.tool.startsWith('tool_water_')
        const bakedBalloon = water && usesBalloonThrow(look.body)
        // 슬라임을 살짝 흩어 그리는 화면 좌표 대신 길 좌표로 정확히 같은 세로선을 확인한다.
        const target = bakedBalloon ? positionAt(map, ev.dist) : undefined
        const dx = target ? target.x - (u.cell.x + 0.5) : 0
        const dy = target ? target.y - (u.cell.y + 0.5) : 0
        const verticalThrow = target && dx === 0 && dy !== 0 ? (dy > 0 ? 'down' : 'up') : undefined
        const facesRight = target ? dx > 0 : facesRightAtAttack(from.x, to.x, anim.unitAttackAt.get(ev.unitId)?.facesRight)
        anim.unitAttackAt.set(ev.unitId, { at, motion: bakedBalloon ? rainbowBalloonThrow.motion : 'throw', facesRight, verticalThrow })
        const releaseMs = bakedBalloon ? rainbowBalloonThrow.releaseFrame * 1000 / rainbowBalloonThrow.fps : unitThrow.atMs
        const fireAt = at + releaseMs
        const hand = unitStrikeOrigin(from, u.inst, sim, true, facesRight, verticalThrow)
        const travel = propTravel(u, hand, to)
        // 앞 소품이 아직 날아가는 중이면 이번 소품은 그리지 않음 (맞는 효과 · 숫자 · 팔 동작은 그대로, 2026-12-15 사용자)
        const skipProp = (anim.throwEndAt.get(ev.unitId) ?? -Infinity) > fireAt
        if (!skipProp) anim.throwEndAt.set(ev.unitId, fireAt + travel)
        const d = Math.hypot(to.x - hand.x, to.y - hand.y) || 1
        // 빗나가면 슬라임을 지나 바닥에 떨어진다.
        const end = ev.type === 'miss' ? { x: to.x + ((to.x - hand.x) / d) * 26, y: to.y + ((to.y - hand.y) / d) * 26 } : to
        if (!skipProp) fxRef.current.push({ kind: 'throw', gameTime: true, born: fireAt, life: travel, from: hand, to: end, targetMonsterId, tool: look.tool, size: hand.size })
        if (water) {
          const rainbow = ['unit_t6', 'unit_cmd', 'unit_sup'].includes(look.body)
          const color = look.body === 'unit_leg' ? '#eef6ff' : look.color
          fxRef.current.push({ kind: 'water', gameTime: true, born: fireAt + travel, life: 260, to: end, targetMonsterId, color, rainbow, size: ev.type === 'miss' ? 0.72 : 1 })
        }
        if (ev.type === 'block') {
          if (!ev.rescue) fxRef.current.push({ kind: 'text', gameTime: true, born: fireAt + travel, life: 600, to, targetMonsterId, text: '무적', color: '#ffd54f' })
          continue
        }
        if (ev.type === 'miss') {
          fxRef.current.push({ kind: 'text', gameTime: true, born: fireAt + travel, life: 600, to, text: '빗나감', color: '#b0bec5' })
          continue
        }
        if ((u.inst.ability?.kind === 'scatter' || u.inst.ability2?.kind === 'scatter') && sim.tick >= u.sealedUntil) {
          const cell = map.path[pathIndexAt(map, ev.dist)]!
          fxRef.current.push({ kind: 'scatterCircle', gameTime: true, born: fireAt + travel, life: 230,
            to: { x: (cell.x + 0.5) * CELL_PX, y: (cell.y + 0.5) * CELL_PX }, radius: SCATTER_RADIUS })
        } else if (!water) fxRef.current.push({ kind: 'burst', gameTime: true, born: fireAt + travel, life: crit ? 380 : 260, to, targetMonsterId, color, size })
        fxRef.current.push({ kind: 'text', gameTime: true, born: fireAt + travel, life: crit ? 900 : 600, to, text: crit ? `${fmtCompact(ev.amount, sim.gravity, UNKNOWN_SHORT)}!!` : fmtCompact(ev.amount, sim.gravity, UNKNOWN_SHORT), color: crit ? '#ff5252' : '#fff' })
        if (crit) anim.shakeUntil = now + (releaseMs + travel) / (finaleRef.current ? 1 : live.current.speed) + 160
      } else if (ev.type === 'instakill') {
        const to = monsterScreenPos(map, ev.dist, ev.monsterId)
        fxRef.current.push({ kind: 'burst', born: now, life: 380, to, color: '#c178f8', size: 1.55 })
        fxRef.current.push({ kind: 'text', born: now, life: 850, to, text: '즉사!', color: '#e3b5ff' })
      } else if (ev.type === 'leak') {
        // 진동 (2026-11-30 사용자): 1마리째 짧게 · 2마리째 조금 세게(한 마리만 더 들어가면 끝) · 실패(3마리째 · 왕 통과)는 길게 한 번
        vibrate(ev.lives <= 0 ? 400 : ev.lives === 1 ? 120 : 70)
        const e = map.path.at(-1)!
        fxRef.current.push({ kind: 'leak', born: now, life: 500, to: { x: (e.x + 0.5) * CELL_PX, y: (e.y + 0.5) * CELL_PX } })
      } else if (ev.type === 'resist') {
        fxRef.current.push({ kind: 'text', born: now, life: 700, to: { ...monsterScreenPos(map, ev.dist, ev.monsterId), y: monsterScreenPos(map, ev.dist, ev.monsterId).y - 14 }, text: '버팀!', color: '#b0bec5' })
      } else if (ev.type === 'immune') {
        fxRef.current.push({ kind: 'text', born: now, life: 800, to: { ...monsterScreenPos(map, ev.dist, ev.monsterId), y: monsterScreenPos(map, ev.dist, ev.monsterId).y - 14 }, text: '왕은 안 통함', color: '#b0bec5' })
      } else if (ev.type === 'heal') {
        // 흡수: 피해가 체력으로
        if (ev.amount > 0) fxRef.current.push({ kind: 'text', born: now, life: 600, to: monsterScreenPos(map, ev.dist, ev.monsterId), text: ev.rescue ? '+' : `+${fmtCompact(ev.amount, sim.gravity, UNKNOWN_SHORT)}`, color: '#69f0ae' })
      } else if (ev.type === 'mskill') {
        if (ev.kind === 'siren') sfx.siren()
        const to = monsterScreenPos(map, ev.dist, ev.monsterId)
        const def = MONSTER_ABILITIES[ev.kind]
        const color = MSKILL_COLOR[ev.kind]
        fxRef.current.push({ kind: 'text', born: now, life: 900, to: { x: to.x, y: to.y - 14 }, text: `${monsterAbilityIcon(ev.kind)} ${def.name}!`, color })
        if (ev.kind === 'giant') {
          fxRef.current.push({ kind: 'giantPulse', born: now, life: 260, to, color })
        } else if (ev.kind !== 'rescue') {
          fxRef.current.push({ kind: 'skill', born: now, life: 600, to, color })
        }
        for (const id of ev.unitIds) {
          const p = unitPos(id)
          if (p) fxRef.current.push({ kind: 'shot', born: now, life: 300, from: to, to: p, color })
        }
        for (const id of ev.dodgedIds) {
          const p = unitPos(id)
          if (p) fxRef.current.push({ kind: 'text', born: now, life: 800, to: p, text: '피함!', color: '#a5d6a7' })
        }
      } else if (ev.type === 'mresist') {
        // 저항 (2026-12-01): 슬라임 기술이 터지려다 때린 병사의 저항에 막힘 → 병사 위에 "저항!" (기술 색 테두리 없이 연한 하늘색)
        const p = unitPos(ev.unitId)
        if (p) fxRef.current.push({ kind: 'text', born: now, life: 800, to: { x: p.x, y: p.y - 18 }, text: '저항!', color: '#81d4fa' })
      }
    }
    for (const [id, h] of blastSum) fxRef.current.push({ kind: 'text', born: now, life: 600, to: monsterScreenPos(map, h.dist, id), text: fmtCompact(h.amount, sim.gravity, UNKNOWN_SHORT), color: '#ffab91' })
    // 효과가 너무 많이 쌓이면 오래된 것부터 버림
    const over = fxRef.current.length - FX_MAX
    if (over > 0) fxRef.current.splice(0, over)
  }

  function finishStage(sim: WaveSim) {
    if (live.current.screen !== 'play') return
    live.current.screen = 'result'
    const run = runRef.current
    runRef.current = null
    const show = (r: { cleared: boolean; stars: number; killed: number; leaked: number; ticks: number; bossLeaked: boolean; reward?: StageReward }, note = '') => {
      const failureReason = r.cleared ? undefined : r.bossLeaked ? '왕이 통과했어요' : `${r.leaked}마리가 통과했어요`
      const leaks = r.cleared ? ` · ${r.leaked}마리 통과` : ''
      const text = `${r.killed}마리 처치${leaks} · ${(r.ticks / live.current.cfg.tickRate).toFixed(0)}초${note}`
      setResult({ cleared: r.cleared, text, failureReason, stars: r.stars, reward: r.reward })
      // 자동 모드: 보상을 모으고 다음 판 (실패 · 판 수를 채우면 멈춤)
      const a = autoRef.current
      if (a) {
        const ticketCount = a.ticketCount + (r.reward?.ticketCount ?? Number(!!r.reward?.ticket)) + Number(!!r.reward?.gift) + (r.reward?.commanderLevelCount ?? Number(!!r.reward?.commanderLevelTicket))
        const next: AutoRun = { ...a, done: a.done + 1, gold: a.gold + (r.reward?.gold ?? 0), ticketCount }
        if (!r.cleared) return stopAuto('fail', next)
        if (next.total > 0 && next.done >= next.total) return stopAuto('done', next)
        setAuto(next)
        autoNextRef.current()
        return
      }
      // 이기면 짧게 두 번 톡톡 (2026-11-30 사용자). 진 판은 슬라임이 들어올 때마다 이미 울려서 결과 창에선 안 울림
      if (r.cleared) {
        sfx.clear()
        vibrate([40, 70, 40])
      } else sfx.fail()
      setScreen('result')
    }
    const mine = { cleared: sim.lives > 0, stars: starsFor(sim.lives > 0, sim.leaked), killed: sim.killed, leaked: sim.leaked, ticks: sim.tick, bossLeaked: sim.bossLeaked }
    if (!run) return show(mine)
    api
      .finishStage({ ...run, finishedAt: stageEndedAt.current ?? Date.now() })
      .then(({ account, result }) => {
        setAccount(account)
        // 판정은 다시 돌린 결과를 믿음 (화면 결과와 다르면 알림 — 엔진 결정성이 깨졌다는 뜻)
        if (result.cleared !== mine.cleared || result.stars !== mine.stars) console.warn('화면 결과와 판정이 다름', mine, result)
        show(result)
      })
      .catch((e: unknown) => show(mine, ` · 기록 안 됨: ${e instanceof Error ? e.message : String(e)}`))
  }

  /**
   * 뒤로 가기 (2026-11-27): 탄 고르기가 아닌 화면(탄 준비·진행·결과·성능 시험)에 들어갈 때 브라우저 기록을 한 칸 쌓음
   * → 그 화면에서 뒤로 가기 = 탄 고르기로 (진행 중이면 일시정지하고 물어봄), 탄 고르기에서 뒤로 가기 = 진짜 이전 페이지
   */
  const enterSubScreen = () => {
    if (live.current.screen === 'select') history.pushState({ sub: true }, '')
  }
  /** 화면 버튼으로 탄 고르기에 돌아가기: 쌓은 기록 한 칸을 되돌림 → popstate 에서 이동 */
  const goSelect = () => {
    leavingRef.current = true
    history.back()
  }
  /** 진행 중 나가기: 일시정지하고 물어봄 */
  const askToLeave = () => {
    if (live.current.screen !== 'play') return
    // 자동 모드 중 뒤로 가기·Esc = 자동 취소
    if (autoRef.current) return stopAuto('cancel', autoRef.current)
    // 이미 창이 떠 있으면 그대로 (뒤로 가기를 여러 번 눌러도 게임이 다시 돌지 않게)
    setAskLeave((cur) => cur ?? { wasPaused: live.current.paused })
    setPaused(true)
  }
  // 다른 탭·다른 앱으로 가거나 화면이 꺼지면 일시정지 창 (2026-12-04 사용자) — 돌아오면 [계속하기]를 눌러야 다시 시작.
  // 판이 끝나 명장면·결과로 넘어가는 중엔 건드리지 않음
  const askToLeaveRef = useRef(askToLeave)
  askToLeaveRef.current = askToLeave
  const stopAutoRef = useRef(stopAuto)
  stopAutoRef.current = stopAuto
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState !== 'hidden') return
      const sim = simRef.current
      // 자동 모드 (2026-12-07 사용자): 앱을 내리면 자동이 풀리고 그 판은 일시정지 창 (판 사이면 다음 판 결과 창에서 멈춤)
      const a = autoRef.current
      if (a) {
        stopAutoRef.current('hidden', a)
        return
      }
      if (live.current.screen !== 'play' || !sim || sim.done || finaleRef.current) return
      askToLeaveRef.current()
    }
    document.addEventListener('visibilitychange', onHide)
    return () => document.removeEventListener('visibilitychange', onHide)
  }, [])
  // Esc(취소) 키 = 일시정지 창 열기/닫기 (기기 뒤로 가기와 같음)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || live.current.screen !== 'play') return
      if (askLeaveRef.current) resumeFromAskLeave()
      else askToLeave()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const onPop = () => {
      // 화면 버튼으로 명시적 이동(goSelect) 중이 아니면 열린 팝업·하위 화면 하나만 닫고 끝
      if (!leavingRef.current && handleBackClose()) return
      const sc = live.current.screen
      if (leavingRef.current || sc === 'prepare' || sc === 'result' || sc === 'bench') {
        leavingRef.current = false
        setAskLeave(null)
        closeAllPopups()
        live.current.screen = 'select'
        setScreen('select')
        return
      }
      if (sc === 'play') {
        // 바로 나가지 않음: 기록을 다시 채워 두고 일시정지 창을 띄움
        history.pushState({ sub: true }, '')
        askToLeave()
        return
      }
      // 포인트 지점 = 스테이지 (2026-12-08 사용자):
      // 막사·상점·설정·개발자에서 뒤로가기 → 스테이지 탭, 스테이지 탭에서 뒤로가기 → 타이틀, 타이틀에서 뒤로가기 → 종료.
      // 뒤로 가기를 마구 눌러도 반드시 타이틀을 거치게: 타이틀에 온 뒤 TITLE_HOLD_MS 동안은 보초 기록으로 뒤로 가기를 받아 둠,
      // 그 뒤엔 보초를 조용히 빼서 다음 뒤로 가기 한 번에 앱이 꺼지게 (안드로이드 설치 앱은 닫힘, 웹은 이전 페이지)
      if (sc === 'select') {
        if (skipPopRef.current) {
          skipPopRef.current = false
          return
        }
        if (!onTitleRef.current) {
          if (tabRef.current !== 'stages') {
            history.pushState({ main: true }, '')
            setTab('stages')
            return
          }
          setOnTitle(true)
          holdTitle()
          return
        }
        // 타이틀에 막 왔는데 또 누름 → 다시 붙잡아 둠
        if (Date.now() - titleAtRef.current < TITLE_HOLD_MS) history.pushState({ guard: true }, '')
      }
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /**
   * 이 탄의 판에 나올 그림 (2026-11-29): 배치한 병사의 몸·도구 + 출연 슬라임 (보스는 왼쪽 볼 때 쓰는 그림도).
   * 이 목록만 픽셀로 바꿔 두고 나머지는 버림 (sprites.ts stageSprites) — 예전엔 모든 그림 59장(320MB)을 열자마자 다 바꿔 뒀음
   */
  const spriteIdsFor = (st: StageDef, units: readonly UnitInstance[]) => {
    const ids: string[] = []
    const summary = stageSummary(st)
    // 얼음 그림은 병사를 얼리는 슬라임(freeze)이 나오는 탄에서만 (2026-12-02 성능: 물풍선 이후 모든 병사가 소품을 들어서 막사 전원의 얼음 그림까지 준비하느라 배치 화면 그림 메모리 43 → 54MB)
    const freezes = summary.some(({ spec }) => spec.abilities.includes('freeze'))
    // 하얗게 만들기에 걸리면 하얀 병사 몸으로 그림
    if (units.length && summary.some(({ spec }) => spec.abilities.includes('whiten'))) ids.push('unit_t1')
    for (const u of units) {
      const look = unitLook(cfg, u)
      ids.push(look.body)
      if (look.tool) ids.push(look.tool)
      if (look.tool && freezes) ids.push(look.frozenBody)
    }
    if (units.some((u) => u.ability?.kind === 'checkpoint' || u.ability2?.kind === 'checkpoint')) ids.push('map_checkpoint')
    if (units.some((u) => u.ability?.kind === 'mine' || u.ability2?.kind === 'mine')) ids.push('map_mine')
    if (units.some((u) => (u.ability?.kind === 'obstacle' && u.ability.obstacle === 'damage') || (u.ability2?.kind === 'obstacle' && u.ability2.obstacle === 'damage'))) ids.push('map_obstacle')
    if (units.some((u) => u.ability?.kind === 'construction' || u.ability2?.kind === 'construction' || (u.ability?.kind === 'obstacle' && u.ability.obstacle === 'slow') || (u.ability2?.kind === 'obstacle' && u.ability2.obstacle === 'slow'))) ids.push('map_construction')
    for (const { spec } of summary) {
      const id = monsterSprite(spec)
      ids.push(id)
      if (id.startsWith('mon_boss')) ids.push(`${id}_m`)
      for (const k of MON_AB_PROPS) if (spec.abilities.includes(k)) ids.push(`mab_${k}`)
      if (spec.abilities.includes('banana')) ids.push('map_banana_peel')
    }
    return ids
  }

  const openStage = (n: number) => {
    closeAllPopups()
    enterSubScreen()
    setStageNo(n)
    setSave((sv) => (sv.lastStage === n ? sv : { ...sv, lastStage: n }))
    simRef.current = null
    fxRef.current = []
    // 직전 판의 애니메이션 기록(쓰러진 슬라임 · 공격 시각 등)도 비움 (2026-11-30)
    animRef.current = newAnimState()
    setSelectedId(null)
    setResult(null)
    setScreen('prepare')
    // 로딩 (2026-11-30 사용자: 병사가 반드시 보여야 함): 배치 화면을 보여 주기 전에 이 탄의 슬라임 + 막사 병사 모두가 쓰는 몸·도구 그림을 다 준비.
    // 그동안 로딩 화면. 혹시 오래 걸리면 LOAD_MAX_MS 뒤엔 그냥 보여 줌 (덜 된 그림은 준비되는 대로, 오래 걸리면 동그라미로 대신)
    const st = stageDef(n)
    const ids = spriteIdsFor(st, roster)
    const token = ++loadTokenRef.current
    if (spritesReady(ids)) setLoading(null)
    else {
      setLoading({ done: 0, total: 1 })
      const finish = () => {
        if (loadTokenRef.current === token) setLoading(null)
      }
      void stageSprites(ids, (done, total) => {
        if (loadTokenRef.current === token) setLoading({ done, total })
      }).then(finish)
      setTimeout(finish, LOAD_MAX_MS)
    }
    // 그다음 판에 나올 글자의 글꼴도 미리 (처음 한 번만): 특수능력 이름 · 슬라임 능력 이름
    warmBoardText([...Object.values(ABILITY_NAMES), ...Object.values(MONSTER_ABILITIES).map((a) => a.name)])
  }

  const startStage = async () => {
    // 판마다 새 씨앗 (api 가 정함 — 서버라면 서버가 정해서 조작 불가) → 다시 해도 장애물 자리·명중·특수능력 발동이 달라짐
    const { runId, seed } = await api.startStage(stageNo, autoRef.current ? 'auto' : 'manual')
    // 이 판에 나올 그림이 다 준비된 뒤 시작 (보통 배치 화면에서 이미 끝나 있음). 혹시 오래 걸려도 SPRITE_WAIT_MS 뒤엔 그냥 시작 — 덜 된 그림은 준비되는 대로 나옴
    // 배치 화면 로딩 때와 같은 목록(막사 병사 모두) — 줄이면 안 쓰는 병사 그림을 버렸다가 재도전 때 다시 불러오느라 로딩이 또 뜸 (2026-11-30)
    await Promise.race([stageSprites(spriteIdsFor(stage, roster)), new Promise((r) => setTimeout(r, SPRITE_WAIT_MS))])
    stageEndedAt.current = undefined
    autoRoundSpeedRef.current = autoRef.current ? autoBuffSpeed(account?.buffTickets, Date.now()) : 1
    setAutoRoundSpeed(autoRoundSpeedRef.current)
    runRef.current = { runId, stageNo, placements: { ...placements } }
    replayRef.current = [cfg, map, stage, roster, placements, cfg.startLives, seed, structures]
    simRef.current = createWave(...replayRef.current)
    animRef.current = newAnimState()
    accRef.current = 0
    finaleRef.current = null
    setShowFinale(false)
    finaleDoneTickRef.current = -1
    clockOffRef.current = 0
    fxRef.current = []
    leakedRef.current = 0
    setLeaked(0)
    setSelectedId(null)
    setPaused(false)
    setSave((sv) => (sv.lastPlayedStage === stageNo ? sv : { ...sv, lastPlayedStage: stageNo }))
    live.current.screen = 'play'
    setScreen('play')
  }

  autoNextRef.current = () => void startStage()
  /** 자동 모드를 쓸 수 있나: 한 번 깬 탄 + 이 맵에 배치가 있고 모두 막사에 있는 병사 */
  const autoReady = stageNo <= best && Object.keys(placements).length > 0 && Object.keys(placements).every((id) => roster.some((u) => u.id === id) || structures.some((st) => st.id === id))
  const startAuto = () => {
    setAskAutoMode(false)
    setAutoEnd(null)
    setAuto({ total: autoPick, done: 0, gold: 0, ticketCount: 0 })
    holdAudio(true)
    // 화면 꺼짐 막기 (되는 브라우저만 — 아이폰 홈 화면 앱은 안 될 수 있음)
    const wl = (navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock
    wl?.request('screen')
      .then((l) => {
        if (autoRef.current) wakeLockRef.current = l
        else void l.release()
      })
      .catch(() => {})
    void startStage()
  }

  /** 출전한 병사 (사령관 단어 줄용, 배치가 바뀔 때만 새로) */
  const placedUnits = useMemo(() => roster.filter((u) => placements[u.id]), [roster, placements])
  /** 판에 놓인 병사 수 (구조물은 뺌, 2026-12-15) */
  const placedCount = placedUnits.length
  /** 판에 놓인 구조물 글자 (단어 줄용) */
  const placedLetters = useMemo(() => placedStructureLetters(structures, placements), [structures, placements])
  /** 출전 인원 (깍두기 한 명은 안 셈, spec 24) · 깍두기가 덤으로 나가 있나 */
  const deployed = deployCount(roster, Object.keys(placements))
  const hasLegend = roster.some((u) => u.rank === 'legend')
  const ghostOut = deployed < placedCount

  // 곡 (2026-11-28): 게임 진행 = 게임 곡(보스 나오면 보스 곡), 그 밖(메뉴·배치·결과) = 마을 곡
  useEffect(() => {
    if (screen === 'play') bgm.setTrack('peace')
    else {
      bossOnRef.current = false
      bgm.setTrack('town')
    }
  }, [screen])

  // 소리: 브라우저는 사용자가 한 번 눌러야 소리를 허락함 → 첫 터치·클릭·키 때 켬 (배경음도 그때 시작)
  useEffect(() => {
    const on = () => unlockAudio()
    window.addEventListener('pointerdown', on)
    window.addEventListener('keydown', on)
    return () => {
      window.removeEventListener('pointerdown', on)
      window.removeEventListener('keydown', on)
    }
  }, [])

  /** 진행 화면: 제목 높이를 CSS 변수로 → 판이 제목 바로 아래에 붙음 (제목·판 고정, 아래 목록만 스크롤, 2026-11-28) */
  useEffect(() => {
    const head = document.querySelector<HTMLElement>('header.play-head')
    if (!head) return
    const update = () => document.documentElement.style.setProperty('--head-h', `${Math.floor(head.getBoundingClientRect().height)}px`)
    update()
    const ro = new ResizeObserver(update)
    ro.observe(head)
    return () => ro.disconnect()
  }, [screen])

  /** 판 높이를 CSS 변수로 → 목록 머리(.roster-head)가 판 바로 아래에 붙음. 판이 옆에 있는 넓은 화면이면 0 */
  useEffect(() => {
    const board = document.querySelector<HTMLElement>('.board')
    const aside = document.querySelector<HTMLElement>('main > aside')
    if (!board || !aside) return
    const head = document.querySelector<HTMLElement>('header.play-head')
    const root = document.documentElement
    const update = () => {
      const b = board.getBoundingClientRect()
      const stacked = aside.getBoundingClientRect().left < b.right - 1
      root.style.setProperty('--board-h', stacked ? `${Math.floor(b.height)}px` : '0px')
      // 키가 낮은 화면(펼친 폴드 · 가로 화면 등, 2026-11-30 사용자): 위에 고정된 제목·판 아래로 남는 높이가 TIGHT_MIN_PX 보다 작으면
      // 고정을 풀고 화면 전체가 같이 스크롤 → 아래 목록이 조그만 틈에 갇히지 않음
      const fixed = (head?.offsetHeight ?? 0) + board.offsetHeight
      // 배치 화면은 판을 보면서 놓아야 해서 고정 유지 (2026-11-30 사용자) — 진행·결과 화면만
      root.classList.toggle('tight-view', live.current.screen !== 'prepare' && stacked && window.innerHeight - fixed < TIGHT_MIN_PX)
    }
    update()
    const ro = new ResizeObserver(update)
    ro.observe(board)
    ro.observe(aside)
    window.addEventListener('resize', update)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', update)
      root.classList.remove('tight-view')
    }
  }, [screen])

  /** 판에서 캐릭을 고르면 아래 목록에서 그 캐릭이 보이게 스크롤 (2026-11-28) */
  const scrollToUnit = (id: string | null | undefined) => {
    if (!id) return
    requestAnimationFrame(() => {
      const li = document.querySelector(`.roster [data-unit-id="${id}"]`)
      if (!li) return
      // 위에 붙은 판 바로 아래로 오게 (가운데로 맞추면 판에 가려질 수 있음)
      const boardH = document.querySelector('.board')?.getBoundingClientRect().height ?? 0
      const headH = document.querySelector('.roster-head')?.getBoundingClientRect().height ?? 0
      const top = li.getBoundingClientRect().top + window.scrollY - boardH - headH - 8
      window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' })
    })
  }

  const onCellClick = (c: Cell) => {
    // 연출 중 누르면 바로 넘김
    if (finaleRef.current) {
      finaleRef.current.start = -1e9
      return
    }
    if (screen !== 'prepare') {
      // 진행 중엔 지금 서 있는 자리 기준 (날려 보내기로 옮겨졌을 수 있음)
      const su = simRef.current?.units.find((u) => u.cell.x === c.x && u.cell.y === c.y)
      setSelectedId(su?.inst.id ?? null)
      scrollToUnit(su?.inst.id)
      return
    }
    // 병사·구조물(2026-12-15) 모두 같은 방식: 고르고 칸을 누르면 놓기 · 옮기기 · 자리 바꾸기
    const occupantId = Object.keys(placements).find((id) => placements[id]!.x === c.x && placements[id]!.y === c.y)
    const occupant = occupantId ? (roster.find((u) => u.id === occupantId) ?? structures.find((st) => st.id === occupantId)) : undefined
    if (map.tiles[c.y]?.[c.x] !== 'slot') return
    const sel = roster.find((u) => u.id === selectedId) ?? structures.find((st) => st.id === selectedId)
    if (!sel) {
      setSelectedId(occupant?.id ?? null)
      scrollToUnit(occupant?.id)
      return
    }
    if (occupant?.id === sel.id) {
      setSelectedId(null)
      return
    }
    const p = { ...placements }
    const from = p[sel.id]
    if (occupant) {
      if (from) p[occupant.id] = from
      else delete p[occupant.id]
    }
    p[sel.id] = c
    // 인원이 넘치면 놓지 않음 (깍두기 한 명은 안 셈 — 깍두기 자리에 다른 병사를 놓아 넘치는 경우도)
    if (commanderDeployCount(roster, Object.keys(p)) > 1) {
      void showAlert('총사령관은 한 판에 한 명만 출전할 수 있어요.')
      return
    }
    if (deployCount(roster, Object.keys(p)) > cfg.maxDeploy) return
    setPlacements(p)
    setSelectedId(null)
  }

  /** 10만 · 5만 상자 열기 (2026-12-15, v183): 확률 안내 + 확인 → 열기 → 결과 알림 */
  const openGoldBox = async (box: GoldBoxKind) => {
    const spec = GOLD_BOXES[box]
    const gold = account?.gold ?? 0
    const odds = (
      <table className="prob-table prob-table-compact">
        <thead><tr><th scope="col">보상</th><th scope="col" className="num">확률</th></tr></thead>
        <tbody>{spec.table.map(([prize, weight]) => <tr key={prize}>
          <td>{prize === 'structure'
            ? <span className="gold-box-letter"><AlphabetSoldier letter="A" /><span>{goldBoxPrizeName(box, prize).replace(' (', '\n(')}</span></span>
            : goldBoxPrizeName(box, prize)}</td>
          <td className="num">{weight / 100}%</td>
        </tr>)}</tbody>
      </table>
    )
    if (gold < spec.price) {
      return void showRichAlert(
        <><p>{spec.price.toLocaleString()} 골드가 필요해요. {(spec.price - gold).toLocaleString()} 골드 모자라요.</p>{odds}</>,
        spec.name, {},
      )
    }
    const y = await showConfirm({
      title: spec.name,
      message: <>
        <p>{spec.price.toLocaleString()} 골드로 열까요? (남는 골드 {(gold - spec.price).toLocaleString()})</p>
        {odds}
        <p>티켓 세트 1세트 = {GOLD_BOX_TICKET_SET.map((k) => TICKET_NAMES[k].replace(/\u00a0/g, ' ').replace(/ 티켓$/, '')).join(' · ')} 각 1장</p>
        <p>알파벳 병사의 팻말에는 A~Z 중 한 글자가 적혀 있어요. 빈 배치 칸에 놓으면 단어 철자에 쓰여요. 공격하지 않고 출전 인원에도 안 세요. 막사에서 5명 이상 합칠 수 있어요.</p>
      </>,
      scrollBody: {},
      ok: '열기',
    })
    if (!y) return
    try {
      const { account: a, outcome } = await api.barracks({ type: 'goldBox', box })
      setAccount(a)
      if (outcome.type !== 'goldBox') return
      const msg = isBuffTicket(outcome.prize)
        ? `${goldBoxPrizeName(box, outcome.prize)} 티켓을 받았어요!\n스테이지 화면의 버프 티켓에서 사용하세요.`
        : outcome.topKind
        ? `${topTicketName(outcome.topKind)}이 나왔어요!\n막사에서 병사를 누르면 쓸 수 있어요.`
        : outcome.structure
        ? `「${outcome.structure.letter}」 팻말을 든 병사를 얻었어요!\n배치 화면 보기에서 '알파벳 병사'를 골라 판의 빈 배치 칸에 놓아 주세요.`
        : ['legend', 'supreme', 'commander', 'rainbow'].includes(outcome.prize)
          ? `${goldBoxPrizeName(box, outcome.prize)} 1장을 받았어요!\n막사에서 [${outcome.prize === 'rainbow' ? '뽑기' : '받기'}]를 누르면 병사가 들어와요 (막사에 빈칸이 있어야 해요)`
          : outcome.gold
            ? `${outcome.gold.toLocaleString()} 골드를 받았어요!`
            : Object.entries(outcome.tickets.reduce<Record<string, number>>((m, k) => ((m[k] = (m[k] ?? 0) + 1), m), {}))
                .map(([k, n]) => `${TICKET_NAMES[k as TicketKind].replace(/\u00a0/g, ' ')} +${n}`)
                .join('\n')
      const big = outcome.prize === 'legend' ? '🎉 대박! 총사령관 티켓' : outcome.topKind ? '🎉 최상급 특수능력 티켓' : outcome.prize === 'gold4' ? '🎉 골드 두 배!' : spec.name
      void showAlert(msg, big)
    } catch (err) {
      void showAlert(err instanceof Error ? err.message : String(err), '열 수 없어요')
    }
  }

  /** 어느 맵에든 놓인 id (막사 알파벳 바꾸기에서 "판에 놓임" 표시, 2026-12-16) */
  const placedAnywhere = useMemo(() => new Set(Object.values(save.placementsByMap).flatMap((p) => Object.keys(p))), [save.placementsByMap])

  const removeUnit = (id: string) => {
    const p = { ...placements }
    delete p[id]
    setPlacements(p)
    setSelectedId(null)
  }

  const cellFromEvent = (e: React.MouseEvent<HTMLCanvasElement>): Cell => {
    // 화면에서 줄어든 비율만큼 되돌려서 논리 좌표로
    const r = e.currentTarget.getBoundingClientRect()
    const k = (map.width * CELL_PX + PAD * 2) / r.width
    return { x: Math.floor(((e.clientX - r.left) * k - PAD) / CELL_PX), y: Math.floor(((e.clientY - r.top) * k - PAD) / CELL_PX) }
  }

  const maxOpen = unlockAll ? Infinity : best + 1
  // 병사가 배치된 스테이지 (2026-12-01 사용자: 병사 자세히 창에). 배치는 맵마다 저장 → 그 맵을 쓰는 탄 묶음(4탄)으로.
  // 1~100탄은 "13~16탄", 무한은 "무한 13~16탄" — 무한도 맵이 처음부터 다시 돌아 같은 배치를 씀 (지도에 보이는 무한 INFINITE_SHOWN 탄까지)
  const usedStages = useCallback(
    (id: string) => {
      const maps = new Set(Object.entries(save.placementsByMap).filter(([, p]) => p[id]).map(([m]) => m))
      if (!maps.size) return ''
      // 이어진 묶음은 하나로 (1~4 · 5~8 · 9~12 → 1~12탄, 2026-12-01 사용자: 길어서 줄이 넘침). 1~100 과 무한은 따로
      const runs: [number, number][] = []
      for (let n = 1; n <= LAST_NORMAL_STAGE + INFINITE_SHOWN; n += STAGES_PER_MAP) {
        if (!maps.has(stageMapId(n))) continue
        const last = n + STAGES_PER_MAP - 1
        const prev = runs.at(-1)
        if (prev && prev[1] === n - 1 && n !== LAST_NORMAL_STAGE + 1) prev[1] = last
        else runs.push([n, last])
      }
      const L = LAST_NORMAL_STAGE
      return runs.map(([a, b]) => (a > L ? `무한 ${a - L}~${b - L}탄` : `${a}~${b}탄`)).join(' · ')
    },
    [save.placementsByMap],
  )
  // 배치 화면 목록 (2026-11-30 성능): 정렬은 재료가 바뀔 때만, 배치 화면이 아니면 안 함 · 줄 버튼은 늘 같은 함수
  const groupMembers = useMemo(() => activeGroup ? new Set(activeGroup.members) : null, [activeGroup])
  const groupRoster = useMemo(() => groupMembers ? roster.filter(unit => groupMembers.has(unit.id)) : roster, [roster, groupMembers])
  const groupStructures = useMemo(() => groupMembers ? structures.filter(item => groupMembers.has(item.id)) : structures, [structures, groupMembers])
  /** 알파벳 줄 목록 (알파벳 보기 · 그룹 보기에서 병사 아래) */
  const alphaList = (
              <ul className={`alpha-list${activeGroup ? ' group-alpha' : ''}`}>
                {groupStructures.length === 0 && <li className="empty-note">{activeGroup ? '이 그룹에 알파벳 병사가 없어요.' : '가진 알파벳 병사가 없어요 · 상점 10만·5만 상자에서 나와요.'}</li>}
                {[...groupStructures]
                  // 알파벳순 · 획득순(최근 먼저) — 보기 옆 정렬 (2026-12-15 사용자)
                  .sort((a, b) => (view.sort === 'acquired' ? idNumber(b.id) - idNumber(a.id) : a.letter.localeCompare(b.letter) || idNumber(a.id) - idNumber(b.id)))
                  .map((st) => (
                    <li key={st.id} className={`alpha-row${selectedId === st.id ? ' on' : ''}${placements[st.id] ? ' placed' : ''}`} onClick={() => toggleSel(st.id)}>
                      <AlphabetSoldier letter={st.letter} />
                      <span className="ar-name">
                        <span>
                          알파벳 병사 <b>{st.letter}</b>
                        </span>
                        <small>{placements[st.id] ? '판에 놓임' : '안 놓임'}</small>
                        <GroupTags names={prepGroupNames.get(st.id)} max={2} />
                      </span>
                      {placements[st.id] && (
                        <button
                          className="ar-remove"
                          onClick={(e) => {
                            e.stopPropagation()
                            removeUnit(st.id)
                          }}
                        >
                          빼기
                        </button>
                      )}
                    </li>
                  ))}
              </ul>
  )
  /** [그룹 저장]에 들어갈 지금 맵 배치 (병사 · 알파벳 id) */
  const placedMemberIds = useMemo(() => Object.keys(placements), [placements])
  const placedSummary = (() => {
    const nu = placedMemberIds.filter((id) => roster.some((u) => u.id === id)).length
    const na = placedMemberIds.length - nu
    return [nu ? `병사 ${nu}명` : '', na ? `알파벳 병사 ${na}명` : ''].filter(Boolean).join(' · ')
  })()
  /** 자동 배치 알파벳 후보 (2026-12-18 사용자: 보기 안에서만) — 그룹 = 그 그룹 알파벳 · 전체 = 가진 알파벳 전부 · 등급·능력 보기 = 없음 */
  const autoLetterCandidates = activeGroup ? groupStructures : view.filter === 'all' ? structures : []
  const prepList = useMemo(() => (screen === 'prepare' ? viewRoster(cfg, groupRoster, activeGroup ? { ...view, filter: 'all' } : view) : []), [screen, cfg, groupRoster, view, activeGroup])
  const removeRef = useRef(removeUnit)
  removeRef.current = removeUnit
  const onRemove = useCallback((id: string) => removeRef.current(id), [])
  const toggleSel = useCallback((id: string) => setSelectedId((cur) => (cur === id ? null : id)), [])
  // 지도 위 지금 탄에 서는 병사 = 막사에서 능력치 점수가 가장 높은 병사 (2026-11-29). 막사가 비면 흰색 기본 병사
  const heroLook = useMemo(() => {
    const top = viewRoster(cfg, roster, { filter: 'all', sort: 'score' })[0]
    return top ? unitLook(cfg, top) : { body: 'unit_t1', tool: null }
  }, [cfg, roster])

  if (screen === 'bench')
    return (
      <Suspense fallback={null}>
        <Bench onBack={goSelect} />
      </Suspense>
    )

  // ── 첫 화면: 아래 고정 메뉴로 막사 · 스테이지 · 상점 (2026-11-27) ──
  if (screen === 'select' && onTitle)
    return (
      <Title
        onStart={() => leaveTitle('stages')}
        settings={
          <>
            <SoundSettings compact />
            <InstallSection />
          </>
        }
      />
    )

  if (screen === 'select') {
    return (
      <div className={`app with-tabbar ${tab === 'stages' ? 'stages-view' : ''}`}>
        {/* 제목 줄 없음 (2026-11-28): 지금 탭은 아래 메뉴가 알려 줌. 골드는 쓰는 곳(상점 탭 줄 · 막사)에서만 */}
        {/* 스테이지 (2026-11-28): 풀밭 지도가 화면을 가득 채움 (아래 메뉴·정보 알약은 그 위에 떠 있음).
            무한 버튼 대신 100탄 위로 지도가 이어짐: 무한 1, 무한 2 … (깬 탄 + 몇 개 미리 보기) */}
        {tab === 'stages' && (
          <StageMap
            // 무한 탄은 깬 만큼 + 다음 한 탄만 (2026-12-01 사용자: 100개를 미리 다 보여 주지 않음). 개발자 "모든 탄 열기"면 INFINITE_SHOWN 개까지
            count={unlockAll ? LAST_NORMAL_STAGE + INFINITE_SHOWN : Math.max(LAST_NORMAL_STAGE, best + 1)}
            best={best}
            stars={account?.stars ?? {}}
            maxOpen={maxOpen}
            onOpen={openStage}
            bottomSpace={TABBAR_SPACE + (account ? 52 : 0) + (weeklyOpen ? 51 : 0)}
            hero={heroLook}
            claimed={account?.perfectBlocks ?? []}
            focus={save.lastStage ?? null}
            scrollAnim={mapScrollAnim}
            lastPlayed={save.lastPlayedStage ?? null}
            onClaim={(block) =>
              void api
                .barracks({ type: 'claimPerfect', block })
                .then(({ account: a, outcome }) => {
                  setAccount(a)
                  if (outcome.type === 'perfectClaimed') void showAlert(`${stageRangeName(outcome.from, outcome.to)} 모두 ★★★ 달성!\n${TICKET_NAMES[outcome.ticket].replace(/\u00a0/g, ' ')} +1`, '선물 상자')
                })
                .catch((e: unknown) => void showAlert(e instanceof Error ? e.message : String(e), '열 수 없어요'))
            }
          />
        )}

        {tab === 'barracks' && account && (
          <Barracks
            onOpenGuide={() => {
              setSettingsOpen({ view: 'guide', anchor: 'guide-tickets' })
              setTab('settings')
            }}
            onOpenShop={() => setTab('shop')}
            cfg={cfg}
            account={account}
            api={api}
            dev={devOn}
            usedStages={usedStages}
            onAccount={(next, removed) => {
              setAccount(next)
              // 합성으로 없어진 캐릭은 모든 맵 배치에서 뺌 (배치는 화면 설정)
              if (removed?.length)
                setSave((s) => ({
                  ...s,
                  placementsByMap: Object.fromEntries(Object.entries(s.placementsByMap).map(([m, p]) => [m, Object.fromEntries(Object.entries(p).filter(([id]) => !removed.includes(id)))])),
                }))
            }}
            view={view}
            onView={setView}
            placedIds={placedAnywhere}
            groups={placementGroups}
            groupId={activeGroup?.id}
            onGroup={pickGroup}
            groupNames={groupNames}
          />
        )}

        {tab === 'shop' && (
          <section>
            <div className="shop-top">
              <div className="seg">
                <button className={shopTab === 'shop' ? 'on' : ''} onClick={() => setShopTab('shop')}>
                  상점
                </button>
                <button className={shopTab === 'trade' ? 'on' : ''} onClick={() => setShopTab('trade')}>
                  거래소
                </button>
              </div>
              <span className="gold-pill">
                <Icon name="coin" /> {(account?.gold ?? 0).toLocaleString()}
              </span>
            </div>
            {shopTab === 'shop' ? (
              <>
                <p className="dim">탄을 깨서 모은 골드로 티켓을 사요 · 남는 티켓은 70% 값에 팔 수 있어요.</p>
                <ul className="shop-list">
                  {/* 10만 · 5만 상자 (2026-12-15 사용자, v183): 골드 소비처 — 바로 열림. 알파벳은 여기서만 나옴 */}
                  {GOLD_BOX_KINDS.map((box) => {
                    const spec = GOLD_BOXES[box]
                    return (
                      <li key={box} className="shop-row gold-box" onClick={() => void openGoldBox(box)}>
                        <span className="big">
                          <Icon name="gift" />
                        </span>
                        <div className="shop-name">
                          <b>{spec.name}</b>
                          <span className="have">알파벳 병사 · 총사령관 · 골드 등</span>
                        </div>
                        <button
                          className="buy"
                          disabled={(account?.gold ?? 0) < spec.price}
                          onClick={(e) => {
                            e.stopPropagation()
                            void openGoldBox(box)
                          }}
                        >
                          <Icon name="coin" /> {spec.price.toLocaleString()}
                        </button>
                      </li>
                    )
                  })}
                  {SHOP_ITEMS.map((it) => {
                    const price = SHOP_PRICES[it.kind]
                    const gold = account?.gold ?? 0
                    const have = account?.tickets[it.kind] ?? 0
                    return (
                      // 줄을 누르면 자세히 창, 값 버튼은 바로 구매 (2026-11-29)
                      <li key={it.kind} className="shop-row" onClick={() => setShopInfo(it.kind)}>
                        <span className="big">
                          <Icon name={it.icon} />
                        </span>
                        <div className="shop-name">
                          <b>{TICKET_NAMES[it.kind]}</b>
                          <span className="have">{have}장 보유</span>
                        </div>
                        <button
                          className="buy"
                          disabled={gold < price}
                          onClick={(e) => {
                            e.stopPropagation()
                            void api
                              .barracks({ type: 'buy', kind: it.kind })
                              .then(({ account: a }) => setAccount(a))
                              .catch((err: unknown) => void showAlert(err instanceof Error ? err.message : String(err)))
                          }}
                        >
                          <Icon name="coin" /> {price.toLocaleString()}
                        </button>
                      </li>
                    )
                  })}
                </ul>
                {shopInfo && (() => {
                  const it = SHOP_ITEMS.find((x) => x.kind === shopInfo)!
                  const price = SHOP_PRICES[it.kind]
                  const gold = account?.gold ?? 0
                  const have = account?.tickets[it.kind] ?? 0
                  return (
                    <div className="modal-backdrop" onClick={() => setShopInfo(null)}>
                      <div className="modal shop-info" onClick={(e) => e.stopPropagation()}>
                        <button className="sheet-close" aria-label="닫기" onClick={() => setShopInfo(null)}>
                          <Icon name="close" />
                        </button>
                        <div className="si-icon">
                          <Icon name={it.icon} size={52} />
                        </div>
                        <div className="modal-title">{TICKET_NAMES[it.kind]}</div>
                        <ul className="si-detail">
                          {it.detail.map((d) => (
                            <li key={d}>{d}</li>
                          ))}
                        </ul>
                        <p className="si-have">
                          {have}장 보유 · <Icon name="coin" /> {gold.toLocaleString()} 골드
                        </p>
                        <button
                          className="primary"
                          disabled={gold < price}
                          onClick={() =>
                            void api
                              .barracks({ type: 'buy', kind: it.kind })
                              .then(({ account: a }) => setAccount(a))
                              .catch((err: unknown) => void showAlert(err instanceof Error ? err.message : String(err)))
                          }
                        >
                          <Icon name="coin" /> {price.toLocaleString()} 골드로 사기
                        </button>
                        {/* 10장 사기 (2026-12-11 사용자): 골드 부족이면 흐림. 확인은 상세 창을 연 동안 처음 한 번만 — 창을 닫았다 열면 다시 물음 */}
                        <button
                          className="si-max"
                          disabled={gold < price * 10}
                          onClick={() => {
                            const buy10 = () =>
                              void api
                                .barracks({ type: 'buy', kind: it.kind, count: 10 })
                                .then(({ account: a }) => setAccount(a))
                                .catch((err: unknown) => void showAlert(err instanceof Error ? err.message : String(err)))
                            if (shopTenOk.current === it.kind) return buy10()
                            void showConfirm({
                              title: '10장 사기',
                              message: `${TICKET_NAMES[it.kind].replace(/\u00a0/g, ' ')} 10장을 살까요?\n${price * 10} 골드를 써요 (남는 골드 ${gold - price * 10}).\n이 창을 닫기 전까지는 다시 묻지 않아요.`,
                              ok: '10장 사기',
                            }).then((y) => {
                              if (!y) return
                              shopTenOk.current = it.kind
                              buy10()
                            })
                          }}
                        >
                          10장 사기
                          <small>
                            <Icon name="coin" /> {(price * 10).toLocaleString()}
                          </small>
                        </button>
                        {/* 최대로 사기 (2026-12-01 사용자): 가진 골드로 살 수 있는 만큼 한 번에 — 확인 창을 한 번 거침 */}
                        {Math.floor(gold / price) >= 2 && (
                          <button
                            className="si-max"
                            onClick={() => {
                              const n = Math.floor(gold / price)
                              void showConfirm({
                                title: '최대로 사기',
                                message: `${TICKET_NAMES[it.kind].replace(/\u00a0/g, ' ')} ${n}장을 살까요?\n${n * price} 골드를 써요 (남는 골드 ${gold - n * price}).`,
                                ok: `${n}장 사기`,
                              }).then((y) => {
                                if (!y) return
                                void api
                                  .barracks({ type: 'buy', kind: it.kind, count: n })
                                  .then(({ account: a }) => setAccount(a))
                                  .catch((err: unknown) => void showAlert(err instanceof Error ? err.message : String(err)))
                              })
                            }}
                          >
                            최대로 사기 · {Math.floor(gold / price)}장
                            <small>
                              <Icon name="coin" /> {(Math.floor(gold / price) * price).toLocaleString()}
                            </small>
                          </button>
                        )}
                        {gold < price && <p className="dim si-short">골드가 {price - gold} 모자라요.</p>}
                        {/* 팔기 (2026-12-01 사용자): 살 때 값의 70% — 남는 티켓·잘못 산 티켓. 되돌릴 수 없어서 확인 창을 거침 */}
                        {have > 0 && (
                          <div className="si-sell">
                            <button
                              onClick={() => {
                                const n = 1
                                void showConfirm({ title: '티켓 팔기', message: `${TICKET_NAMES[it.kind].replace(/\u00a0/g, ' ')} ${n}장을 ${sellPrice(it.kind) * n} 골드에 팔까요?\n(살 때 값의 70%)`, ok: '팔기' }).then((y) => {
                                  if (!y) return
                                  void api
                                    .barracks({ type: 'sell', kind: it.kind, count: n })
                                    .then(({ account: a }) => setAccount(a))
                                    .catch((err: unknown) => void showAlert(err instanceof Error ? err.message : String(err)))
                                })
                              }}
                            >
                              1장 팔기
                              <small>
                                +<Icon name="coin" /> {sellPrice(it.kind).toLocaleString()}
                              </small>
                            </button>
                            {have >= 2 && (
                              <button
                                onClick={() => {
                                  const n = have
                                  void showConfirm({ title: '모두 팔기', message: `${TICKET_NAMES[it.kind].replace(/\u00a0/g, ' ')} ${n}장을 모두 ${sellPrice(it.kind) * n} 골드에 팔까요?\n(살 때 값의 70%)`, ok: `${n}장 팔기`, danger: true }).then((y) => {
                                    if (!y) return
                                    void api
                                      .barracks({ type: 'sell', kind: it.kind, count: n })
                                      .then(({ account: a }) => setAccount(a))
                                      .catch((err: unknown) => void showAlert(err instanceof Error ? err.message : String(err)))
                                  })
                                }}
                              >
                                모두 팔기 · {have}장
                                <small>
                                  +<Icon name="coin" /> {(sellPrice(it.kind) * have).toLocaleString()}
                                </small>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  )
                })()}
              </>
            ) : (
              <p className="dim">다른 사람과 병사를 주고받는 곳 (서버를 붙인 뒤 만듦, 준비 중)</p>
            )}
          </section>
        )}

        {/* 설정 (2026-11-28): 소리 · 도감 메뉴. 나중에 계정 등 */}
        {tab === 'settings' && <SettingsPage cfg={cfg} onSecret={() => setDevAsk(true)} open={settingsOpen} onOpened={() => setSettingsOpen(null)} />}

        {/* 개발자 메뉴: 이스터에그 + 코드로 켬 (devOn, 아래 DEV_* 설명) */}
        {tab === 'dev' && devOn && (
          <>
            <section className="dev-status">
              <span>
                <Icon name="wrench" /> <b>개발자 모드 켜짐</b>
              </span>
              <button
                onClick={() => {
                  setDevOn(false)
                  setTab('settings')
                }}
              >
                개발자 모드 끄기
              </button>
            </section>
            <section>
              <h3>UI 모드 (실험)</h3>
              <div className="row">
                {(
                  [
                    ['', '기존 UI'],
                    ['arcade', '캐주얼 아케이드 (v2)'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id || 'v1'}
                    className={uiV2 === id ? 'on' : ''}
                    onClick={() => {
                      setUiV2(id)
                      if (id) document.documentElement.dataset.uiV2 = id
                      else delete document.documentElement.dataset.uiV2
                      try {
                        if (id) localStorage.setItem('defense.uiV2.v1', id)
                        else localStorage.removeItem('defense.uiV2.v1')
                      } catch {
                        /* ignore storage errors */
                      }
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <p className="hint">일반 유저는 기존 UI 그대로 유지돼요. URL 뒤에 ?ui=v2 를 붙여도 바로 볼 수 있어요.</p>
            </section>
            <section>
              <h3>진행</h3>
              <div className="row">
                <label>
                  <input type="checkbox" checked={save.unlockAll} onChange={(e) => setSave({ ...save, unlockAll: e.target.checked })} /> 모든 탄 열기
                </label>
                <button onClick={() => void showConfirm({ title: '스테이지 기록 지우기', message: '최고 기록 · 별 · 선물 상자 기록을 모두 지울까요?\n다시 깨면 처음 깬 것(뉴클리어)으로 쳐요.\n병사 · 티켓 · 골드는 그대로예요.', ok: '지우기', danger: true }).then((y) => {
                  if (!y) return
                  setSave((sv) => ({ ...sv, lastStage: undefined, lastPlayedStage: undefined }))
                  void api.dev?.resetStages().then(setAccount)
                })}>스테이지 기록 지우기</button>
                <button onClick={previewUpdate}>새 버전 안내 미리 보기</button>
              </div>
            </section>
            <section>
              <h3>막사</h3>
              <div className="row">
                <button onClick={() => void api.dev?.grantTickets(5).then(setAccount)}>
                  <Icon name="ticket" /> 티켓 모두 +5
                </button>
                <button onClick={() => void api.dev?.grantGold(500).then(setAccount)}>
                  <Icon name="coin" /> 골드 +500
                </button>
                {/* 특수조합 시험 (2026-12-01): 무지개 10 · 사령관 3 · 총사령관 5 → 막사 [합성] → 특수조합에서 바로 만들어 볼 수 있음 (전설 이름 짓기 창 포함) */}
                <button onClick={() => void api.dev?.grantRankSet().then(setAccount).catch((e: unknown) => void showAlert(e instanceof Error ? e.message : String(e)))}>특수조합 시험 병사 +18</button>
                <button
                  onClick={() =>
                    void showConfirm({ title: '막사 다시 뽑기', message: '막사 병사를 모두 새로 뽑을까요? 배치도 지워져요.', ok: '다시 뽑기', danger: true }).then((y) => void (y && api.dev?.resetBarracks(`시험판-${Math.floor(Math.random() * 1e6)}`).then((a) => {
                      setAccount(a)
                      setSave((s) => ({ ...s, placementsByMap: {}, placementGroups: [] }))
                    })))
                  }
                >
                  <Icon name="dice" /> 막사 전체 다시 뽑기
                </button>
              </div>
            </section>
            <section>
              <h3>소리 들어보기</h3>
              <p className="dim" style={{ margin: '0 0 6px' }}>
                파일 없이 그 자리에서 만든 소리 (sound.ts). 효과음은 게임에서 맞을 때·처치·특수능력·통과·끝날 때 남
              </p>
              <div className="row sound-test">
                <button onClick={() => (bgm.playing ? bgm.stop() : (unlockAudio(), bgm.start()))}>
                  <Icon name="music" /> 배경음 켜기/끄기
                </button>
                <button
                  onClick={() => {
                    unlockAudio()
                    bgm.setTrack(bgm.track === 'town' ? 'peace' : bgm.track === 'peace' ? 'boss' : 'town')
                  }}
                >
                  <Icon name="notes" /> 곡 넘기기 (마을 → 게임 → 보스)
                </button>
                {(
                  [
                    ['맞음', sfx.hit],
                    ['치명타', sfx.crit],
                    ['처치', sfx.kill],
                    ['특수능력', sfx.proc],
                    ['통과', sfx.leak],
                    ['클리어', sfx.clear],
                    ['실패', sfx.fail],
                    ['보스 등장', sfx.bossAppear],
                    ['보스 처치', sfx.bossDown],
                    ['자장가', () => (bgm.duck(2600), sfx.lullaby())],
                  ] as const
                ).map(([name, play]) => (
                  <button
                    key={name}
                    onClick={() => {
                      unlockAudio()
                      play()
                    }}
                  >
                    <Icon name="speaker" /> {name}
                  </button>
                ))}
              </div>
            </section>
            <section>
              <h3>그림</h3>
              <div className="row">
                <button
                  onClick={() => {
                    enterSubScreen()
                    live.current.screen = 'bench'
                    setScreen('bench')
                  }}
                >
                  <Icon name="test" /> 그리기 성능 시험 (200개~)
                </button>
                <button onClick={() => setShowSprites((v) => !v)}>{showSprites ? '스프라이트 접기' : <><Icon name="picture" /> 스프라이트 모아 보기</>}</button>
                <WeeklyRewardPreview />
              </div>
              {showSprites && (
                <Suspense fallback={<p className="dim">불러오는 중…</p>}>
                  <SpriteGallery />
                </Suspense>
              )}
              {/* 아이콘 모아 보기 (2026-11-28): 이모지 대신 그린 SVG 전부 */}
              <div className="icon-gallery">
                {ICON_NAMES.map((n) => (
                  <span key={n}>
                    <Icon name={n} size={32} />
                    <small>{n}</small>
                  </span>
                ))}
              </div>
            </section>
            <section>
              <h3>게임 설정</h3>
              <p className="dim" style={{ margin: '0 0 6px' }}>
                바꾸면 판 계산이 달라짐 (새로고침하면 기본값으로)
              </p>
              <Settings cfg={cfg} onChange={(p) => setCfg({ ...cfg, ...p })} />
            </section>
            <DevSnapshots api={api} />
            <section className="danger-zone">
              <h3>초기화</h3>
              <p className="dim" style={{ margin: '0 0 8px' }}>
                병사·스테이지 기록·별·골드·배치를 모두 지우고, 처음 시작할 때 주는 티켓(뽑기 티켓 · 능력치 변경 티켓 · 특수능력 변경 티켓)을 새로 받아요.
              </p>
              <button
                className="danger"
                onClick={() =>
                  void showConfirm({
                    title: '모든 데이터 초기화',
                    message: '병사·스테이지 기록·별·골드가 모두 사라지고, 처음 시작할 때 주는 티켓만 새로 받아요. 되돌릴 수 없어요.',
                    ok: '초기화',
                    danger: true,
                  }).then((y) => {
                    if (y)
                      void api.dev?.resetAll().then((a) => {
                        setAccount(a)
                        setSave((s) => ({ ...s, placementsByMap: {}, placementGroups: [] }))
                      })
                  })
                }
              >
                <Icon name="broom" /> 모든 데이터 초기화
              </button>
            </section>
          </>
        )}

        {tab === 'stages' && weeklyOpen && account && (
          <WeeklyRewardPreview live={{ state: account.weeklyRewards, now: weeklyNow,
            onClaim: async () => setAccount((await api.barracks({ type: 'claimWeeklyReward' })).account),
          }} />
        )}
        {tab === 'stages' && account && (
          <BuffTicketBar state={account.buffTickets}
            onUse={async kind => setAccount((await api.barracks({ type: 'useBuffTicket', kind })).account)}
          />
        )}
        <nav className="tabbar">
          {visibleTabs.map((t) => (
            <button
              key={t.id}
              className={tab === t.id ? 'on' : ''}
              onClick={() => {
                if (t.id === 'stages') setMapScrollAnim((n) => n + 1)
                setTab(t.id)
              }}
            >
              <span className="big">
                <Icon name={t.icon} />
              </span>
              {t.label}
            </button>
          ))}
        </nav>
        {devAsk && (
          <DevCodeModal
            onClose={() => setDevAsk(false)}
            onOk={() => {
              setDevAsk(false)
              setDevOn(true)
              setTab('dev')
            }}
          />
        )}
      </div>
    )
  }

  // ── 탄 준비 · 진행 · 결과 (판이 보이는 화면) ──
  const summary = stageSummary(stage)
  return (
    <div className={`app ${screen === 'prepare' ? 'prepare-view' : 'play-view'}`}>
      {/* 배치 화면 들어가기 전 로딩 (2026-11-30): 판(캔버스)은 그대로 두고 위를 덮음 — 판을 빼면 그리기 코드가 판을 못 찾음 */}
      {screen === 'prepare' && loading && (
        <div className="stage-loading" role="status">
          <div className="sl-title">{stageName(stageNo)}</div>
          <div className="sl-spinner" aria-hidden />
          <div className="sl-bar">
            <i style={{ width: `${Math.round((loading.done / Math.max(1, loading.total)) * 100)}%` }} />
          </div>
          <div className="sl-text">
            병사와 슬라임을 불러오는 중… {loading.done} / {loading.total}
          </div>
        </div>
      )}
      {/* 배치 화면은 제목 줄 없이 판부터 (2026-11-28) — 돌아가기·시작은 아래 떠 있는 버튼 */}
      {screen !== 'prepare' && (
      <header className={`play-head ${stageTheme(stageNo)}`}>
        {/* 진행 화면 제목 (2026-11-28 다시 정리): 한 줄 = 탄 이름(왼쪽) · 시간 · 지금 별(오른쪽 끝, 통과할 때마다 하나씩 꺼짐).
            ← 버튼은 없음 — 아래 일시정지 버튼 · 기기 뒤로 가기가 같은 일시정지 창을 엶 */}
        <h1>
          {stageNo > LAST_NORMAL_STAGE ? (
            <span className="ph-stage"><small>무한</small> {stageNo - LAST_NORMAL_STAGE}탄</span>
          ) : stageName(stageNo)}
          {stage.isBoss && <span className="boss-tag">보스</span>}
        </h1>
        {/* 오른쪽 묶음: 시간 · 별 (별이 맨 오른쪽 → 시간 자리수가 늘어도 별은 안 움직임, 2026-11-28) */}
        <div className="ph-right">
          {screen === 'play' && showFinale && <span className="ph-finale" role="status">명장면</span>}
          <span className="ph-time">
            {/* 시간 글자는 그리기 루프가 직접 씀 (0.1초마다 화면 전체를 다시 그리지 않게, 2026-11-29) */}
            <Icon name="timer" /> <span ref={timeRef} />
          </span>
          {(() => {
            // 지금 별 = 3 − 통과 수 (결과 화면이면 받은 별)
            const now = screen === 'result' && result ? result.stars : Math.max(0, 3 - leaked)
            return (
              <span className="ph-stars" title={`지금 별 ${now}개 (1마리 통과할 때마다 하나씩 줄어요)`}>
                {[1, 2, 3].map((k) => (
                  <i key={k} className={k <= now ? 'on' : 'lost'}>
                    ★
                  </i>
                ))}
              </span>
            )
          })()}
        </div>
      </header>
      )}

      {/* 결과 창: 판(고정·z-index 있는 상자) 밖에 둬야 화면 전체(제목까지)를 덮음 (2026-11-28) */}
      {screen === 'result' && result && (
        <ResultOverlay
          cleared={result.cleared}
          stars={result.stars}
          stage={stageNo}
          detail={result.text}
          failureReason={result.failureReason}
          reward={result.reward ? { ...result.reward, ticket: result.reward.ticket ? TICKET_NAMES[result.reward.ticket] : null, gift: result.reward.gift ? TICKET_NAMES[result.reward.gift] : undefined } : null}
          onNext={() => openStage(stageNo + 1)}
          onRetry={() => openStage(stageNo)}
          // 전설 혜택 (2026-12-03 사용자): 전설을 한 번이라도 만든 계정(막사 확장과 같은 표시) — 배치 화면 없이 같은 배치로 바로 시작
          onQuickRetry={
            QUICK_RETRY_ON && account?.barracksExpanded && Object.keys(placements).length > 0 && Object.keys(placements).every((id) => roster.some((u) => u.id === id))
              ? () => {
                  setResult(null)
                  void startStage()
                }
              : undefined
          }
          onAuto={stageNo <= best ? () => setAskAutoMode(true) : undefined}
          onSelect={goSelect}
          onBarracks={() => {
            setTab('barracks')
            goSelect()
          }}
          onShop={() => {
            setTab('shop')
            goSelect()
          }}
        />
      )}
      {/* 자동 모드 설명 · 시작 (2026-12-07 사용자) — 결과 창(z 60) 위로 나오게 body 에 바로 */}
      {createPortal(
        <>
      {askAutoMode && screen === 'result' && (
        <div className="modal-backdrop auto-back" onClick={() => setAskAutoMode(false)}>
          <div className="modal auto-mode-ask" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">자동 모드</div>
            <ul className="auto-explain">
              <li>{stageName(stageNo)}을 지금 배치 그대로 반복해요. 판을 시작할 때 적용 중인 자동 배속을 써요.</li>
              <li>전투 화면·효과·소리(배경음 포함)를 모두 끄고 계산만 해서 배터리를 아껴요 (진행 상황만 보여요)</li>
              <li>보상은 다시 깰 때와 같아요 · <b>실패하면 멈춰요.</b></li>
              <li>앱을 내리거나 화면이 꺼지면 자동이 풀리고 그 판은 일시정지돼요.</li>
              <li className="dim">화면이 꺼지지 않게 휴대폰 설정에서 화면 자동 꺼짐 시간을 늘려 주세요. 밝기를 낮추면 더 아껴요.</li>
            </ul>
            <div className="auto-runs" role="group" aria-label="판 수">
              {AUTO_RUNS.map((n) => (
                <button key={n} className={autoPick === n ? 'on' : ''} aria-pressed={autoPick === n} onClick={() => setAutoPick(n)}>
                  {n ? `${n}판` : '끝없이'}
                </button>
              ))}
            </div>
            {!autoReady && <p className="warn-line">이 맵의 배치가 바뀌었어요 — 재도전에서 배치한 뒤 써 주세요.</p>}
            <div className="row pause-row">
              <button onClick={() => setAskAutoMode(false)}>취소</button>
              <button className="primary inline" disabled={!autoReady} onClick={startAuto}>
                시작
              </button>
            </div>
          </div>
        </div>
      )}
      {/* 자동 모드 결과 (멈춘 까닭 + 모은 보상) — 진행 중 취소·앱 내림이면 플레이 화면 일시정지 창 위에 뜸 */}
      {autoEnd && (screen === 'play' || screen === 'prepare' || screen === 'result') && !askAutoMode && (
        <div className="modal-backdrop auto-back" onClick={() => setAutoEnd(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">{{ done: '자동 모드 끝', fail: '실패해서 멈췄어요', cancel: '자동 모드를 멈췄어요', hidden: '자동 모드가 풀렸어요' }[autoEnd.reason]}</div>
            <ul className="auto-explain">
              <li>
                {stageName(stageNo)} · {autoEnd.done}판 끝냄
              </li>
              <li>
                <Icon name="coin" /> +{autoEnd.gold.toLocaleString()} 골드
              </li>
              {autoEnd.ticketCount > 0 && <li>티켓 {autoEnd.ticketCount}장</li>}
            </ul>
            <div className="row pause-row">
              <button className="primary inline" onClick={() => setAutoEnd(null)}>
                확인
              </button>
            </div>
          </div>
        </div>
      )}
      {/* 자동 모드 진행 화면: 판은 안 그리고 완전 검정 OLED + 무지개 LED 디지털 시계 (1Hz 갱신 · 분당 미세 이동) */}
      {auto && screen === 'play' && (() => {
        const initClock = autoClockFrame(Math.floor(Date.now() / 1000))
        return (
          <div className="auto-screen" role="status">
            <div className="auto-screen-body" ref={autoScreenBodyRef} style={{ transform: initClock.shift }}>
              <div className="as-title">자동 진행 중</div>
              <div className="as-stage">{stageName(stageNo)}</div>
              <svg className="as-digital-clock" viewBox="0 0 220 148" role="img" aria-label="현재 시각 디지털 시계">
                <defs>
                  <linearGradient id="auto-clock-rb" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor="#ff6b8b" />
                    <stop offset="25%" stopColor="#ffd166" />
                    <stop offset="50%" stopColor="#4ade80" />
                    <stop offset="75%" stopColor="#38bdf8" />
                    <stop offset="100%" stopColor="#c084fc" />
                  </linearGradient>
                </defs>
                <line x1="20" y1="18" x2="200" y2="18" className="as-dc-rule" />
                <text x="110" y="36" className="as-dc-date" ref={autoClockDateRef}>{initClock.date}</text>
                <text x="56" y="88" className="as-dc-hm" ref={autoClockHourRef}>{initClock.hour}</text>
                <text x="97" y="84" className="as-dc-colon" ref={autoClockColonRef} opacity={initClock.colonOpacity}>:</text>
                <text x="138" y="88" className="as-dc-hm" ref={autoClockMinRef}>{initClock.min}</text>
                <text x="190" y="86" className="as-dc-sec" ref={autoClockSecRef}>{initClock.sec}</text>
                <g ref={autoClockLedsRef}>
                  {AUTO_LED_BARS.map((led, i) => (
                    <rect key={i} x={led.x} y="106" width="4" height="10" rx="1.5" fill={led.color} opacity={i < initClock.lit ? '0.95' : '0.12'} />
                  ))}
                </g>
                <line x1="20" y1="130" x2="200" y2="130" className="as-dc-rule" />
              </svg>
              <div className="as-count">
                {auto.done + 1}
                {auto.total ? ` / ${auto.total}` : ''}판째 · 이번 판 <span ref={autoTimeRef}>0초</span>
              </div>
              <div className="as-reward">
                <Icon name="coin" /> +{auto.gold.toLocaleString()} 골드{auto.ticketCount > 0 ? ` · 티켓 ${auto.ticketCount}장` : ''}
              </div>
              <div className="as-note">이번 판 {autoRoundSpeed}배속 · 실패하면 멈춰요.</div>
              <button className="as-cancel" onClick={() => stopAuto('cancel', auto)}>
                취소
              </button>
            </div>
          </div>
        )
      })()}
        </>,
        document.body,
      )}
      {/* 자동 배치 확인 (2026-11-28) */}
      {askAuto && (
        <div className="modal-backdrop" onClick={() => setAskAuto(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">자동 배치할까요?</div>
            <ul className="auto-explain">
              <li>
                지금 보기(<b>{activeGroup ? `그룹 ‘${activeGroup.name}’` : viewFilterLabel(view.filter)}</b>)의 병사 <b>{prepList.length}명</b> 중에서 골라요.
              </li>
              <li>능력치 점수가 높은 병사부터 골라요. 깍두기가 있으면 한 명 더 출전해요.</li>
              <li>병사마다 사거리 안에 들어오는 길 칸을 세고, 가장 많이 닿는 빈자리에 놓아요.</li>
              {autoLetterCandidates.length > 0 && <li>남은 칸에는 완성되는 단어에 필요한 알파벳 병사만 놓아요.</li>}
            </ul>
            {placedMemberIds.length > 0 && <p className="warn-line">지금 배치({placedSummary})는 모두 빠지고 새로 배치돼요.</p>}
            <div className="row pause-row">
              <button onClick={() => setAskAuto(false)}>취소</button>
              <button
                className="primary inline"
                onClick={() => {
                  // 2026-12-17 사용자: 지금 보기(그룹·등급·능력 …)에 보이는 병사로만
                  // 2026-12-18 사용자: 병사 먼저 → 남은 칸에 단어 완성에 쓰이는 알파벳만 (보기 안의 알파벳: 그룹 = 그 그룹 알파벳 · 전체 = 가진 알파벳 전부 · 등급·능력 보기 = 없음)
                  const placedUnits = smartPlace(cfg, map, prepList)
                  const unitLetters = roster.filter((u) => placedUnits[u.id]).map(unitLetter).filter((l): l is string => !!l)
                  setPlacements(placeLetters(map, placedUnits, unitLetters, autoLetterCandidates))
                  setSelectedId(null)
                  setAskAuto(false)
                }}
              >
                자동 배치
              </button>
            </div>
          </div>
        </div>
      )}
      {/* 모두 빼기 확인 (2026-11-28): 확인만 하는 창이라 가운데 */}
      {askClear && (
        <div className="modal-backdrop" onClick={() => setAskClear(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">모두 뺄까요?</div>
            <p>
              출전한 병사 {placedCount}명을 판에서 모두 빼요.
              <br />
              <span className="dim">이 맵의 배치가 지워져요.</span>
            </p>
            <div className="row pause-row">
              <button onClick={() => setAskClear(false)}>취소</button>
              <button
                className="danger"
                onClick={() => {
                  setPlacements({})
                  setSelectedId(null)
                  setAskClear(false)
                }}
              >
                모두 빼기
              </button>
            </div>
          </div>
        </div>
      )}
      {askLeave && (
        <div className="modal-backdrop">
          <div className="modal">
            <div className="modal-title">
              <Icon name="pause" /> 일시정지
            </div>
            {/* 일시정지 창에서도 소리 켜기/끄기·크기 (2026-11-28, 설정과 같은 값) */}
            <SoundSettings compact />
            {/* 명장면 다시 보기 켜기/끄기도 여기서 (2026-11-29, 설정과 같은 값) */}
            <ReplaySetting compact />
            <p className="dim">스테이지 화면으로 가면 지금 하던 판은 사라져요.</p>
            {/* 순서: 스테이지로(왼쪽) · 계속하기(오른쪽) — 결과 창과 같은 줄 순서 (2026-11-29 사용자) */}
            <div className="row pause-row">
              <button
                onClick={() => {
                  setAskLeave(null)
                  goSelect()
                }}
              >
                스테이지
              </button>
              <button
                className="primary inline"
                onClick={resumeFromAskLeave}
              >
                계속하기
              </button>
            </div>
          </div>
        </div>
      )}
      <main>
        <div className={`board ${stageTheme(stageNo)}`}>
          {/* 개발자 모드: 프레임 수 · 한 프레임 계산 시간 · 효과 수 · 그림 메모리 (그리기 루프가 1초마다 씀) */}
          {devOn && <span className="perf-hud" ref={perfRef} />}
          <canvas
            ref={canvasRef}
            onClick={(e) => onCellClick(cellFromEvent(e))}
            onMouseMove={(e) => {
              const c = cellFromEvent(e)
              const h = hoverRef.current
              if (c.x !== h?.x || c.y !== h?.y) hoverRef.current = c
            }}
            onMouseLeave={() => {
              hoverRef.current = null
            }}
          />
          {screen === 'prepare' && selectedId && (
            <p className="prep-selection-hint" role="status">
              {placements[selectedId] ? '옮길 칸을 눌러 주세요.' : '배치할 칸을 눌러 주세요.'}
            </p>
          )}
          {screen === 'play' && (
            <div className="controls">
              <div className={devOn ? "speed-controls dev-speeds" : "speed-controls"} role="group" aria-label="전투 배속">
                {(devOn ? [0.25, 0.5, 1, 2, 4] : [1, 2, 4]).map((s) => (
                  <button key={s} className={speed === s ? 'on' : ''} aria-pressed={speed === s} disabled={showFinale} onClick={() => setSpeed(s)}>
                    ×{s}
                  </button>
                ))}
              </div>
              {/* 일시정지 = 일시정지 창 (계속하기 · 스테이지로). 기기 뒤로 가기·Esc 도 같은 창 (2026-11-28) · 2026-12-20 사용자: 배속 오른쪽으로 (×4 와 사이 띄움) */}
              <button onClick={askToLeave}>
                <Icon name="pause" /> 일시정지
              </button>
            </div>
          )}
        </div>

        <aside>
          {screen === 'prepare' && (
            <section className="prep-monsters">
              <h3>
                {stageName(stageNo)} {stage.isBoss && <span className="boss-tag">보스</span>} 출연 슬라임 <span className="dim">· 눌러서 보기</span>
              </h3>
              {/* 그림 + 마릿수를 가로로, 누르면 능력치·특수능력 (2026-11-28) */}
              <MonsterChips summary={summary} onPick={(spec, count) => setMonsterInfo({ spec, count })} />
            </section>
          )}
          {/* 진행·결과 화면 (2026-11-28): 조작은 일시정지·배속뿐이라 막사 목록 대신 가로 목록 2줄만 → 판을 크게 */}
          {screen !== 'prepare' && (
            <div className="play-info">
              <section className="play-roster slime-roster">
                <h3>출연 슬라임 <span className="dim">눌러서 보기</span></h3>
                <MonsterChips summary={summary} onPick={(spec, count) => openInfo(() => setMonsterInfo({ spec, count }))} />
              </section>
              <section className="play-roster soldier-roster">
                <h3>출전 병사 {placedCount}명 <span className="dim">맵을 누르면 사거리</span></h3>
                {/* ? 설명 창 = 병사 상세처럼 그동안 일시정지 (2026-12-11 사용자) */}
                <WordBar units={placedUnits} extraLetters={placedLetters} onOpen={(letters, items) => openInfo(() => void showWordGuide(letters, 'deployed', undefined, items).then(closeInfo))} />
                <ul className="unit-chips">
                  {roster
                    .filter((u) => placements[u.id])
                    // 능력치 점수 높은 순 (2026-11-30 사용자) — 같으면 계급(전설 > 총사령관 > 사령관, 2026-12-01) → 원래 순서
                    .map((u, i) => ({ u, i, s: unitLook(cfg, u).score, r: u.rank === 'legend' ? 2 : u.rank === 'supreme' ? 1 : 0 }))
                    .sort((a, b) => b.s - a.s || b.r - a.r || a.i - b.i)
                    .map(({ u }) => {
                      const look = unitLook(cfg, u)
                      return (
                        <li key={u.id}>
                          <button className={selectedId === u.id ? 'on' : ''} onClick={() => openInfo(() => setUnitInfo(u))} title={look.title}>
                            <UnitFace body={look.body} tool={look.tool} rainbow={look.tier === 6} />
                          </button>
                        </li>
                      )
                    })}
                </ul>
              </section>
            </div>
          )}

          {screen === 'prepare' && (
          <section>
            {/* 판 바로 아래에 한 번 더 붙음: 출전 수·필터가 목록을 내려도 보이게 (2026-11-28) */}
            <div className="roster-head">
              <div className="roster-head-top">
                {/* 출전 현황 (2026-11-29): "출전 n / 10" (칸 막대는 사용자 요청으로 뺌) — 막사 인원은 아래 보기 칸(전체 n)에 있어서 뺌 */}
                <div className={`deploy-meter ${deployed >= cfg.maxDeploy ? 'full' : ''}`} aria-label={`출전 ${deployed} / ${cfg.maxDeploy}${ghostOut ? ' + 깍두기 1' : ''}`}>
                  <span className="dm-label">
                    출전 <b>{deployed}</b>
                    <small> / {cfg.maxDeploy}</small>
                    {/* 깍두기(spec 24): 인원 밖 한 명 */}
                    {ghostOut && <small className="dm-ghost"> +1</small>}
                  </span>
                  {/* 총사령관 출전 규칙 (2026-12-10 사용자: 잘 보이는 곳에 명시) — 총사령관이 있는 막사에만 */}
                  {hasLegend && <small className="dm-rule">총사령관은 1명만</small>}
                </div>
                {/* 자동 배치(기존 배치 지우고 새로, 능력치 점수 순 · 사거리 안 길 칸 최대) · 모두 빼기 — 둘 다 확인 창 (2026-11-28) */}
                {/* 그룹 저장 (2026-12-17 사용자: 자동 배치 줄로) — 그룹을 보기에서 고르면 [저장] = 그 그룹을 지금 배치로. 좁으면 세 버튼이 한꺼번에 둘째 줄로 */}
                <div className="place-tools">
                  <button
                    disabled={placedMemberIds.length === 0}
                    onClick={async () => {
                      if (activeGroup) {
                        if (!(await showConfirm({ title: '그룹 저장', message: `‘${activeGroup.name}’ 그룹을 지금 배치로 바꿀까요?\n(${placedSummary})`, ok: '저장' }))) return
                        setSave((prev) => ({ ...prev, placementGroups: (prev.placementGroups ?? []).map((g) => (g.id === activeGroup.id ? { ...g, members: placedMemberIds } : g)) }))
                        return
                      }
                      if (placementGroups.length >= PLACEMENT_GROUP_MAX) return void showAlert(`그룹은 ${PLACEMENT_GROUP_MAX}개까지 만들 수 있어요.\n보기에서 그룹을 골라 옆의 ✕로 지워 주세요.`, '그룹 저장')
                      setNamingGroup(true)
                    }}
                  >
                    그룹 저장
                  </button>
                  <button className="place-auto" disabled={prepList.length === 0} title={prepList.length === 0 ? '알파벳 병사 보기에서는 자동 배치를 못 써요' : undefined} onClick={() => setAskAuto(true)}>
                    자동 배치
                  </button>
                  <button disabled={placedCount === 0} onClick={() => setAskClear(true)}>
                    모두 빼기
                  </button>
                </div>
              </div>
              {/* 사령관 단어 (2026-12-11): 출전한 사령관에 글자가 있을 때만 */}
              <WordBar units={placedUnits} extraLetters={placedLetters} foldable />
              <RosterTools
                cfg={cfg}
                view={view}
                onChange={setView}
                roster={roster}
                alphaCount={structures.length}
                groups={groupCounts(placementGroups, roster, structures)}
                groupId={activeGroup?.id}
                onGroup={(id) => {
                  pickGroup(id)
                  setSelectedId(null)
                }}
                onGroupDelete={async () => {
                  if (!activeGroup) return
                  if (!(await showConfirm({ title: '그룹 삭제', message: `‘${activeGroup.name}’ 그룹을 지울까요?\n병사와 알파벳 병사는 그대로예요.`, ok: '삭제', danger: true }))) return
                  setSave((prev) => ({ ...prev, placementGroups: prev.placementGroups?.filter((g) => g.id !== activeGroup.id) }))
                  setGroupId('')
                }}
              />
              {namingGroup && (
                <GroupNameDialog
                  summary={`지금 판에 놓인 ${placedSummary}를 묶어요.`}
                  onClose={() => setNamingGroup(false)}
                  onSave={async (name) => {
                    const same = placementGroups.find((g) => g.name === name)
                    if (same && !(await showConfirm({ title: '그룹 저장', message: `‘${name}’ 그룹이 이미 있어요.\n지금 배치로 덮어쓸까요?`, ok: '덮어쓰기' }))) return
                    const id = same?.id ?? crypto.randomUUID()
                    setSave((prev) => {
                      const groups = prev.placementGroups ?? []
                      return { ...prev, placementGroups: same ? groups.map((g) => (g.id === id ? { ...g, members: placedMemberIds } : g)) : [...groups, { id, name, members: placedMemberIds }] }
                    })
                    setNamingGroup(false)
                    setGroupId(id)
                    setSelectedId(null)
                    if (view.sort === 'letter' || view.sort === 'acquired') setView({ filter: 'all', sort: 'score' })
                  }}
                />
              )}
            </div>
            {roster.length === 0 && view.filter !== 'alpha' && (
              <p className="empty-note">
                병사가 없어요.
                <br />
                <button className="link" onClick={() => { setTab('barracks'); goSelect() }}>막사</button>에서 뽑기 티켓으로 병사를 뽑아 오세요.
              </p>
            )}
            {/* 알파벳 보기 (2026-12-15 사용자): 줄을 눌러 고르고 판의 빈 배치 칸을 누르면 놓기 · 출전 인원 밖 · 개수 제한 없음 */}
            {view.filter === 'alpha' && !activeGroup && alphaList}
            <ul className="roster">
              {prepList.map((u) => (
                <PrepRow key={u.id} groups={prepGroupNames.get(u.id)} u={u} cfg={cfg} map={map} place={placements[u.id]} morale={placements[u.id] ? prepMorale(cfg, roster, placements, u, placements[u.id]!) : 0} moraleMulBp={placements[u.id] ? prepMoraleMulBp(cfg, roster, placements, u, placements[u.id]!) : 10_000} selected={selectedId === u.id} onToggle={toggleSel} onRemove={onRemove} />
              ))}
            </ul>
            {activeGroup && groupStructures.length > 0 && alphaList}
            <p className="hint">병사를 고른 뒤 초록 칸을 누르면 배치돼요. 판 위 병사를 고르고 다른 칸을 누르면 옮기거나 자리를 바꿔요. 배치는 맵마다 기억해요.</p>
          </section>
          )}
        </aside>
      </main>

      {/* 배치 화면 아래 떠 있는 버튼 2개 (2026-11-28) */}
      {screen === 'prepare' && (
        <div className="prep-bar">
          {/* [막사] [스테이지] [게임 시작] (2026-11-30 사용자) */}
          <button
            className="back-btn big"
            onClick={() => {
              setTab('barracks')
              goSelect()
            }}
          >
            막사
          </button>
          <button className="back-btn big" onClick={goSelect}>
            스테이지
          </button>
          <button className="primary" disabled={placedCount === 0} onClick={startStage}>
            {/* 그냥 "게임 시작" (2026-11-30 사용자) — 탄 번호는 위 출연 슬라임 제목에 있음 */}
            ▶ 게임 시작
          </button>
        </div>
      )}

      {/* 출연 슬라임 자세히 — 확인만 하는 창이라 가운데 */}
      {monsterInfo && (
        <div className="modal-back" onClick={closeInfo}>
          <div className="modal monster-info" onClick={(e) => e.stopPropagation()}>
            <div className="mi-head">
              <UnitFace body={monsterSprite(monsterInfo.spec)} tool={null} big />
              <b>{monsterInfo.spec.name}</b>
            </div>
            {/* 능력치 한 줄 + 특수능력은 도감과 같은 박스 (이름 · 설명 · 다음 줄 보충) */}
            {/* 능력치 = 캐릭 목록과 같은 꼬리표 (2026-11-28) */}
            <div className="stat-tags mi-stats">
              <span>
                체력 <b>{fmtCompact(Math.max(1, Math.floor((monsterInfo.spec.hp * cfg.monsterHpBp) / 10000)), monsterInfo.spec.gravity)}</b>
              </span>
              <span>
                방어 <b>{fmtCompact(monsterInfo.spec.armor, monsterInfo.spec.gravity)}</b>
              </span>
              <span>
                회피 <b>{fmtCompact(monsterInfo.spec.agility, monsterInfo.spec.gravity)}</b>
              </span>
              <span>
                속도 <b>{((monsterInfo.spec.speed * cfg.monsterSpeedBp) / 10000 / 1000).toFixed(1)}</b>칸/초
              </span>
            </div>
            {monsterInfo.spec.abilities.length === 0 && <p className="dim">특수능력 없음</p>}
            {monsterInfo.spec.abilities.map((k) => {
              const d = MONSTER_ABILITIES[k]
              const { main, notes } = splitDesc(d.name, monsterAbilityDesc(k, monsterInfo.spec, stageNo))
              return (
                <div key={k} className="ab mi-ab">
                  <b className="ab-name">
                    <MonAbIcon kind={k} size={18} /> {d.name}
                  </b>
                  <span className="ab-desc">{main}</span>
                  {notes.length > 0 && <span className="ab-note">{notes.join(' · ')}</span>}
                </div>
              )
            })}
            <div className="row end">
              <button className="primary inline" onClick={closeInfo}>
                {infoPauseRef.current != null ? '계속하기' : '확인'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 진행 중 병사 프로필 (2026-11-29): 일시정지 + 막사 자세히와 같은 모양 */}
      {unitInfo && (
        <div className="modal-back" onClick={closeInfo}>
          <div className="modal unit-info" onClick={(e) => e.stopPropagation()}>
            <div className="drawn-detail">
              {(() => {
                const sim = simRef.current
                const su = sim?.units.find((x) => x.inst.id === unitInfo.id)
                if (sim && su) {
                  const st = unitStatsNow(sim, su)
                  const now = sim.tick
                  const notes = [
                    now < su.frenzyUntil && '광폭화 중',
                    sim.levelBuffs.some((b) => now < b.until) && '아군 레벨업 중',
                    now < su.sealedUntil && '봉인 중(강화 꺼짐)',
                    now < su.weakenedUntil && '약화 중(공속·명중 절반)',
                    now < su.frozenUntil && '얼어서 못 때림',
                    now < su.agiStolenUntil && '민첩 뺏김',
                    now < su.whiteUntil && '하얘짐(능력치가 하얀 병사 수준)',
                  ].filter(Boolean) as string[]
                  return <UnitDetail u={unitInfo} cfg={cfg} liveStats={{ stats: { ...st, atk: realValue(st.atk, sim.gravity), agility: realValue(st.agility, sim.gravity), resist: realValue(st.resist, sim.gravity), plus: moraleBonusAt(sim, su.cell), mulBp: moraleMulBpAt(sim, su.cell) }, title: '현재 능력치', note: notes.join(' · ') || undefined }} />
                }
                const at = placements[unitInfo.id]
                const liveStats = at ? { stats: placedStats(cfg, roster, placements, unitInfo, at), title: '이 자리 능력치' } : undefined
                return <UnitDetail u={unitInfo} cfg={cfg} liveStats={liveStats} />
              })()}
            </div>
            <div className="row end">
              <button className="primary inline" onClick={closeInfo}>
                {infoPauseRef.current != null ? '계속하기' : '확인'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

/** 아래 고정 메뉴 (막사 · 스테이지 · 상점, 가운데 스테이지) */
type Tab = 'barracks' | 'stages' | 'shop' | 'settings' | 'dev'
/**
 * 개발자 모드 (2026-11-29 이스터에그):
 * - 설정 탭 "정보" 제목을 빠르게 7번 누르면 코드 입력 창
 * - 코드 = <달 영문 첫 글자><시 00~23><분 두 자리를 거꾸로>, 예) 11월 13시 59분 → n1395. 외운 시각부터 2분까지 허용 (외우는 사이 분이 바뀌어도 통과, 2026-11-29)
 * - 꺼지는 때: 개발자 탭 [개발자 모드 끄기] · 새로고침 · 탭 닫기 · 앱 다시 열기 (기억 안 함, 시간 제한 없음)
 * - 주소(URL)에는 아무것도 안 남김 → 방문 기록으로 다시 못 들어옴, 설치한 앱(주소창 없음)에서도 됨
 * 주의: 숨김일 뿐 보안이 아님(코드에 규칙이 보임) — 서버를 붙이면 개발 기능은 서버 api 에 아예 없어야 함
 */
/** 결정적 순간 연출: 길이(실제 시간) · 최대 확대 · 느린 배율 (*임시*) */
const FINALE_REPLAY_MS = 1000
const FINALE_TAIL_MS = 900
const FINALE_ZOOM = 1.45
const FINALE_SLOW = 1 / 3
/**
 * 그리기 횟수 제한 (2026-11-29, 발열·배터리):
 * - 프레임 간격이 MIN_FRAME_MS(9ms) 보다 짧으면 그 프레임은 건너뜀 → 120Hz·144Hz 화면은 절반(60·72번)만 그림. 60Hz·90Hz 는 그대로
 * - 결과 화면은 RESULT_SETTLE_MS 뒤부터 멈춘 그림 (폭·그림 준비가 바뀔 때만 다시, 2026-11-30) — 판이 결과 창 뒤에 깔려 있을 뿐이라
 * - 기기 배율(dpr)은 MAX_DPR 까지만 (3 을 넘겨 그려도 눈으로는 같고 픽셀 수만 늘어남)
 * - 판 위 효과는 FX_MAX 개까지 (넘으면 오래된 것부터 버림 — 전체 공격이 연달아 터질 때 등, 어차피 겹쳐서 안 보임)
 */
/** 결과 창 "바로 다시"(전설 혜택) — 2026-12-04 사용자 "일단 빼 줘": 전설 전용/모두에게 정할 때까지 숨김. 코드는 남김 (true 로 켜면 그대로 나옴) */
const QUICK_RETRY_ON = false
/** 자동 모드 (2026-12-07): 판 수 고르기 (0 = 끝없이) · 깨어나는 간격 */
const AUTO_RUNS = [10, 30, 0]
/** 자동 모드 무지개 LED 30칸 바 (2초 = 1칸, 2026-12-08 사용자 C안) */
const AUTO_LED_PALETTE = ['#ff6b8b', '#ff8b6b', '#ffb85c', '#ffd166', '#a3e635', '#4ade80', '#2dd4bf', '#38bdf8', '#818cf8', '#c084fc'] as const
const AUTO_LED_BARS = Array.from({ length: 30 }, (_, i) => ({
  x: Number((22 + i * 5.9).toFixed(1)),
  color: AUTO_LED_PALETTE[Math.floor((i / 30) * AUTO_LED_PALETTE.length)]!,
}))
const AUTO_DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] as const

/** 장시간 자동 모드 OLED 번인 방지용 미세 이동 좌표 (1분마다 한 칸) */
const AUTO_OLED_SHIFTS: readonly [number, number][] = [
  [0, 0], [2, 0], [2, 2], [0, 2], [-2, 2], [-2, 0], [-2, -2], [0, -2],
]

function autoClockFrame(wallSecond: number) {
  const clock = new Date(wallSecond * 1000)
  const hours = clock.getHours()
  const minutes = clock.getMinutes()
  const seconds = clock.getSeconds()
  const p2 = (n: number) => String(n).padStart(2, '0')
  const shiftIdx = Math.floor(wallSecond / 60) % AUTO_OLED_SHIFTS.length
  const [sx, sy] = AUTO_OLED_SHIFTS[shiftIdx]!
  return {
    date: `${p2(clock.getMonth() + 1)}.${p2(clock.getDate())} ${AUTO_DAYS[clock.getDay()]!}`,
    hour: p2(hours),
    min: p2(minutes),
    sec: p2(seconds),
    colonOpacity: seconds % 2 === 0 ? '1' : '0.28',
    lit: Math.ceil(seconds / 2),
    shift: `translate(${sx}px, ${sy}px)`,
  }
}
const AUTO_FRAME_MS = 250
type AutoRun = { total: number; done: number; gold: number; ticketCount: number }
type AutoStop = 'done' | 'fail' | 'cancel' | 'hidden'
const MIN_FRAME_MS = 9
/** 고정된 제목·판 아래로 이만큼(px)도 안 남으면 고정을 풀고 전체 스크롤 (*임시*) */
const TIGHT_MIN_PX = 200
const RESULT_FRAME_MS = 60
/** 배치 화면 그리기 간격 (초당 약 30번, 2026-11-30) */
const PREPARE_FRAME_MS = 31
/** 배치·결과 화면에서 다시 그릴 게 없을 때 쉬는 시간 (입력이 오면 바로 깸) */
const DOZE_MS = 200
const RESULT_SETTLE_MS = 1500
const MAX_DPR = 3
/** 진행·결과 화면의 dpr 상한 (2026-11-30) */
const PLAY_MAX_DPR = 2
const FX_MAX = 260
/** 게임 시작을 누른 뒤 그림 준비를 기다리는 최대 시간 */
const SPRITE_WAIT_MS = 3000
/** 배치 화면 로딩을 기다리는 최대 시간 (*임시*) */
const LOAD_MAX_MS = 12000
const DEV_CODE_GRACE_MIN = 2
const DEV_TAPS = 7
function devCodeOk(given: string): boolean {
  const MONTH = 'jfmamjjasond' // 1~12월 영문 첫 글자
  const p2 = (n: number) => String(n).padStart(2, '0')
  const code = (d: Date) => `${MONTH[d.getMonth()]}${p2(d.getHours())}${p2(d.getMinutes()).split('').reverse().join('')}`
  const g = given.trim().toLowerCase()
  const now = Date.now()
  for (let m = 0; m <= DEV_CODE_GRACE_MIN; m++) if (g === code(new Date(now - m * 60_000))) return true
  return false
}
try {
  sessionStorage.removeItem('defense.dev.v1') // 예전 방식 흔적
} catch {
  /* 무시 */
}
/** 아래 메뉴 높이 (지도가 1탄 아래로 이만큼 더 이어져 메뉴 밑까지 풀밭·길) */
const TABBAR_SPACE = 80
/** 무한 탄 수 상한: 개발자 "모든 탄 열기"일 때 지도에 보이는 수 · 배치된 스테이지 글에서 살펴보는 범위 (2026-12-01: 평소엔 깬 만큼 + 다음 한 탄만) */
const INFINITE_SHOWN = 100
const TABS: { id: Tab; icon: IconName; label: string }[] = [
  { id: 'barracks', icon: 'tent', label: '막사' },
  { id: 'stages', icon: 'road', label: '스테이지' },
  { id: 'shop', icon: 'cart', label: '상점' },
  { id: 'settings', icon: 'gear', label: '설정' },
  { id: 'dev', icon: 'wrench', label: '개발자' },
]
const TAB_TITLES: Record<Tab, string> = { barracks: '막사', stages: '스테이지', shop: '상점', settings: '설정', dev: '개발자' }
/** 막사에서 할 일 (아직 준비 중) */
const BARRACKS_ACTIONS = [
  { icon: '🎟️', label: '병사 뽑기' },
  { icon: '🔄', label: '능력치 변경' },
  { icon: '✨', label: '특수능력 변경' },
  { icon: '🧪', label: '합성' },
]
/**
 * 개발자: 지금 상태 저장 · 불러오기 (2026-11-28) — 시험(티켓 잔뜩 등) 전에 진짜 진행을 저장해 두고 나중에 되돌림.
 * 캐릭·티켓·스테이지 기록·별·골드·맵별 배치를 통째로. 불러오면 새로 고침
 */
/** JSON 파일로 내려받기 */
function downloadText(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
const fileStamp = (iso: string) => {
  const d = new Date(iso)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

function DevSnapshots({ api }: { api: GameApi }) {
  const [list, setList] = useState<DevSnapshot[]>(() => api.dev?.snapshots() ?? [])
  const [ask, setAsk] = useState<DevSnapshot | null>(null)
  // JSON 파일에서 불러오기 (2026-11-30): 고른 파일 내용 + 요약 → 확인 창
  const [fileAsk, setFileAsk] = useState<{ text: string; info: DevSnapshot } | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  useBackClose(!!ask, () => setAsk(null))
  useBackClose(!!fileAsk, () => setFileAsk(null))
  const pickFile = async (f: File | undefined) => {
    if (!f || !api.dev) return
    const text = await f.text()
    try {
      setFileAsk({ text, info: api.dev.peekJson(text) })
    } catch (e) {
      void showAlert(e instanceof Error ? e.message : String(e))
    }
  }
  if (!api.dev) return null
  const fmt = (iso: string) => {
    const d = new Date(iso)
    const p = (n: number) => String(n).padStart(2, '0')
    return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
  }
  return (
    <section className="dev-snaps">
      <h3>상태 저장</h3>
      <p className="dim" style={{ margin: '0 0 8px' }}>
        병사 · 티켓 · 스테이지 기록 · 별 · 골드 · 배치를 통째로 저장해요. 목록은 이 기기(최대 10개), JSON 파일은 다른 기기로 옮길 때
      </p>
      <div className="row snap-actions">
        <button className="primary inline" onClick={() => setList(api.dev!.saveSnapshot(`저장 ${list.length + 1}`))}>
          지금 상태 저장
        </button>
        <button onClick={() => downloadText(`defense-${fileStamp(new Date().toISOString())}.json`, api.dev!.exportJson())}>JSON 파일로 저장</button>
        <button onClick={() => fileRef.current?.click()}>JSON 파일 불러오기</button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            void pickFile(e.target.files?.[0])
            e.target.value = ''
          }}
        />
      </div>
      {list.length === 0 ? (
        <p className="dim" style={{ margin: '8px 0 0' }}>
          아직 저장한 상태가 없어요.
        </p>
      ) : (
        <ul className="snap-list">
          {list.map((s) => (
            <li key={s.id}>
              <div className="snap-info">
                <b>{fmt(s.at)}</b>
                <small className="dim">
                  병사 {s.summary.units} · {s.summary.best}탄 · 골드 {s.summary.gold.toLocaleString()} · 티켓 {s.summary.tickets}
                </small>
              </div>
              <button onClick={() => setAsk(s)}>불러오기</button>
              <button onClick={() => downloadText(`defense-${fileStamp(s.at)}.json`, api.dev!.exportJson(s.id))} title="이 저장을 JSON 파일로">
                JSON
              </button>
              <button className="snap-del" aria-label="지우기" onClick={() => setList(api.dev!.deleteSnapshot(s.id))}>
                <Icon name="close" size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {fileAsk && (
        <div className="modal-backdrop" onClick={() => setFileAsk(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">이 파일로 되돌릴까요?</div>
            <p>
              {fmt(fileAsk.info.at)} 에 저장한 파일
              <br />
              <small className="dim">
                병사 {fileAsk.info.summary.units} · {fileAsk.info.summary.best}탄 · 골드 {fileAsk.info.summary.gold.toLocaleString()} · 티켓 {fileAsk.info.summary.tickets}
              </small>
              <br />
              <span className="dim">지금 상태는 사라져요 (먼저 저장해 두세요)</span>
            </p>
            <div className="row pause-row">
              <button onClick={() => setFileAsk(null)}>취소</button>
              <button
                className="primary inline"
                onClick={() => {
                  try {
                    api.dev!.importJson(fileAsk.text)
                    location.reload()
                  } catch (e) {
                    setFileAsk(null)
                    void showAlert(e instanceof Error ? e.message : String(e))
                  }
                }}
              >
                불러오기
              </button>
            </div>
          </div>
        </div>
      )}
      {ask && (
        <div className="modal-backdrop" onClick={() => setAsk(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">이 상태로 되돌릴까요?</div>
            <p>
              {fmt(ask.at)} 에 저장한 상태로 바꿔요.
              <br />
              <span className="dim">지금 상태는 사라져요 (먼저 저장해 두세요)</span>
            </p>
            <div className="row pause-row">
              <button onClick={() => setAsk(null)}>취소</button>
              <button
                className="primary inline"
                onClick={() => {
                  api.dev!.loadSnapshot(ask.id)
                  location.reload()
                }}
              >
                불러오기
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}

/** 개발자 코드 입력 창 (이스터에그로 열림) */
function DevCodeModal({ onClose, onOk }: { onClose: () => void; onOk: () => void }) {
  const [v, setV] = useState('')
  const [bad, setBad] = useState(false)
  useBackClose(true, onClose)
  const submit = () => {
    if (devCodeOk(v)) onOk()
    else {
      setBad(true)
      setV('')
    }
  }
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-title">코드</div>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
        >
          <input
            className="dev-code"
            autoFocus
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            maxLength={8}
            value={v}
            onChange={(e) => {
              setV(e.target.value)
              setBad(false)
            }}
          />
          {bad && <p className="dev-bad">맞지 않아요.</p>}
          <div className="row pause-row">
            <button type="button" onClick={onClose}>
              취소
            </button>
            <button type="submit" className="primary inline">
              확인
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

/**
 * 설정 탭 (2026-11-28): 소리 · 화면 · 설치 · 정보 메뉴.
 * 2026-12-11 사용자 개편: 정보 = 게임 안내 · 병사 안내 · 슬라임 안내 · 특수능력 도감 · 확률 안내 · 업데이트 내역
 * (초보자가 읽기 쉽게: 한 줄 요약 · 표 · 예시, 계산식은 접어 둠 — Guides.tsx). 최적화 모드 설명은 화면 › 최적화 모드 "자세히"
 */
type SettingsView = 'main' | 'start' | 'guide' | 'slime' | 'codex' | 'prob' | 'lite' | 'updates'
const SETTINGS_TITLES: Record<Exclude<SettingsView, 'main'>, string> = {
  start: '게임 안내',
  guide: '병사 안내',
  slime: '슬라임 안내',
  codex: '특수능력 도감',
  prob: '확률 안내',
  lite: '최적화 모드',
  updates: '업데이트 내역',
}
function SettingsPage({ cfg, onSecret, open, onOpened }: { cfg: DefenseConfig; onSecret: () => void; open?: { view: 'guide'; anchor?: string } | null; onOpened?: () => void }) {
  const [view, setView] = useState<SettingsView>(open?.view ?? 'main')
  // 안내 페이지에서 뒤로가기 → 설정 메뉴로 (설정에서 한 번 더 뒤로가기 → 스테이지)
  useBackClose(view !== 'main' ? view : false, () => setView('main'))
  // 다른 화면에서 "자세히" 로 들어왔으면 그 페이지 · 그 자리로 (2026-11-30). 안내는 따로 받아 오므로 그 자리가 생길 때까지 잠깐 기다림
  useEffect(() => {
    if (!open) return
    setView(open.view)
    const id = open.anchor
    if (id) {
      let tries = 0
      const find = () => {
        const el = document.getElementById(id)
        if (el) el.scrollIntoView({ block: 'start', behavior: 'smooth' })
        else if (++tries < 60) requestAnimationFrame(find)
      }
      requestAnimationFrame(find)
    }
    onOpened?.()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])
  // 다른 안내로 넘어가면 맨 위부터
  const go = (v: SettingsView) => {
    setView(v)
    window.scrollTo({ top: 0 })
  }
  // "정보" 제목을 1.5초 간격 안으로 이어서 DEV_TAPS 번 누르면 개발자 코드 창 (이스터에그, 겉으론 아무 반응 없음)
  const taps = useRef<number[]>([])
  const tapInfo = () => {
    const n = Date.now()
    const prev = taps.current
    taps.current = prev.length && n - prev[prev.length - 1]! < 1500 ? [...prev, n] : [n]
    if (taps.current.length >= DEV_TAPS) {
      taps.current = []
      onSecret()
    }
  }
  if (view !== 'main') {
    const body =
      view === 'start' ? <GameGuide cfg={cfg} onGo={go} />
      : view === 'guide' ? <SoldierGuide cfg={cfg} onCodex={() => go('codex')} onProb={() => go('prob')} />
      : view === 'slime' ? <SlimeGuide />
      : view === 'codex' ? <Codex part="unit" />
      : view === 'prob' ? <ProbabilityGuide cfg={cfg} />
      : view === 'lite' ? <LiteGuide />
      : <UpdateHistory />
    return (
      <>
        <div className="settings-sub-head">
          <BackButton label="설정" onClick={() => setView('main')} />
          <b>{SETTINGS_TITLES[view]}</b>
        </div>
        <Suspense fallback={<p className="dim">불러오는 중…</p>}>{body}</Suspense>
      </>
    )
  }
  const menu: { v: SettingsView; icon: IconName; label: string; sub: string; isNew?: boolean }[] = [
    { v: 'start', icon: 'guide', label: '게임 안내', sub: '처음이라면 여기부터' },
    { v: 'guide', icon: 'swords', label: '병사 안내', sub: '능력치 · 등급 · 계급 · 티켓' },
    { v: 'slime', icon: 'warn', label: '슬라임 안내', sub: '종류 · 보스 · 슬라임 기술', isNew: hasNewMonsterCodex() },
    { v: 'codex', icon: 'book', label: '특수능력 도감', sub: '병사 특수능력 전부', isNew: hasNewUnitCodex() },
    { v: 'prob', icon: 'dice', label: '확률 안내', sub: '뽑기 · 합성 · 보상' },
    { v: 'updates', icon: 'sparkle', label: '업데이트 내역', sub: '그동안 바뀐 점' },
  ]
  return (
    <>
      <SoundSettings />
      <ReplaySetting onLiteMore={() => go('lite')} />
      <InstallSection />
      <section className="settings-menu">
        <h3 className="secret-tap" onClick={tapInfo}>
          정보
        </h3>
        {menu.map((m) => (
          <button key={m.v} onClick={() => go(m.v)}>
            <span>
              <Icon name={m.icon} /> {m.label} {m.isNew && <b className="new-badge">NEW</b>}
            </span>
            <small className="dim">{m.sub}</small>
            <i>›</i>
          </button>
        ))}
      </section>
    </>
  )
}

/** 앱 설치 (PWA, 2026-11-28): 이미 앱으로 열었으면 안 보임 */
function InstallSection() {
  const pwa = usePwa()
  if (pwa.standalone) return null
  return (
    <section className="install-section">
      <h3>앱으로 설치</h3>
      {pwa.canInstall ? (
        <>
          <p className="dim">홈 화면에 아이콘이 생기고, 주소창 없이 꽉 찬 화면으로 열려요.</p>
          <button className="primary" onClick={() => void pwa.install()}>
            <Icon name="install" /> 홈 화면에 설치
          </button>
        </>
      ) : pwa.ios ? (
        <p className="dim">
          Safari 아래 <b>공유 버튼</b> → <b>홈 화면에 추가</b>를 누르면 앱처럼 쓸 수 있어요.
        </p>
      ) : (
        <p className="dim">브라우저 메뉴(⋮)의 <b>앱 설치</b> 또는 <b>홈 화면에 추가</b>로 설치할 수 있어요.</p>
      )}
    </section>
  )
}

/** 최적화 모드 켜기/끄기 (2026-11-30): 설정엔 짧게, 자세한 건 "자세히" (2026-12-11 정보 메뉴에서 옮김) */
function LiteSetting({ compact, onMore }: { compact?: boolean; onMore?: () => void } = {}) {
  const [on, setOn] = useState(() => getSoundPrefs().lite)
  return (
    <div className="sound-row">
      <div className="sound-line">
        <span className="sound-name">최적화 모드</span>
        <button
          role="switch"
          aria-checked={on}
          className={`switch ${on ? 'on' : ''}`}
          onClick={() => {
            setSoundPrefs({ lite: !on })
            setOn(!on)
          }}
        >
          <i />
          <span className="sr">{on ? '켜짐' : '꺼짐'}</span>
        </button>
      </div>
      {!compact && (
        <p className="dim setting-note">
          폰이 뜨겁거나 느릴 때 켜세요. 꾸밈 효과를 줄여 가벼워져요{' '}
          {onMore && (
            <button type="button" className="link" onClick={onMore}>
              자세히 ›
            </button>
          )}
        </p>
      )}
    </div>
  )
}

/** 진동 켜기/끄기 (2026-11-30). 진동이 안 되는 기기(아이폰·컴퓨터)는 흐리게 + 안내 */
function VibrateSetting({ compact }: { compact?: boolean } = {}) {
  const ok = canVibrate()
  const [on, setOn] = useState(() => getSoundPrefs().vibrate)
  return (
    <div className="sound-row">
      <div className="sound-line">
        <span className="sound-name">진동</span>
        <button
          role="switch"
          aria-checked={ok && on}
          disabled={!ok}
          className={`switch ${ok && on ? 'on' : ''}`}
          onClick={() => {
            setSoundPrefs({ vibrate: !on })
            setOn(!on)
            if (!on) vibrate(60)
          }}
        >
          <i />
          <span className="sr">{ok && on ? '켜짐' : '꺼짐'}</span>
        </button>
      </div>
      {!ok ? <p className="dim setting-note">이 기기에서는 진동을 지원하지 않아요. (아이폰·컴퓨터)</p> : !compact && <p className="dim setting-note">슬라임이 도착지에 들어오면, 그리고 스테이지를 깨면 진동이 울려요.</p>}
    </div>
  )
}

/** 화면 설정: 결정적 순간 다시 보기 켜기/끄기 (기본 켜짐) */
/** compact = 일시정지 창 안 (2026-11-29): 제목·설명 없이 한 줄 */
function ReplaySetting({ compact, onLiteMore }: { compact?: boolean; onLiteMore?: () => void } = {}) {
  const [on, setOn] = useState(() => getSoundPrefs().replay)
  return (
    <section className={`sound-settings ${compact ? 'compact' : ''}`}>
      {!compact && <h3>화면</h3>}
      <div className="sound-row">
        <div className="sound-line">
          <span className="sound-name">명장면 다시 보기</span>
          <button
            role="switch"
            aria-checked={on}
            className={`switch ${on ? 'on' : ''}`}
            onClick={() => {
              setSoundPrefs({ replay: !on })
              setOn(!on)
            }}
          >
            <i />
            <span className="sr">{on ? '켜짐' : '꺼짐'}</span>
          </button>
        </div>
        {!compact && <p className="dim setting-note">보스 처치 · 마지막 처치 · 마지막 통과를 확대해서 천천히 보여 줘요.</p>}
      </div>
      {!compact && <VibrateSetting />}
      {/* 일시정지 창에서도 최적화 모드 (2026-11-30 사용자) — 판 도중에 켜도 바로 적용 */}
      <LiteSetting compact={compact} onMore={onLiteMore} />
    </section>
  )
}

/** 소리: 배경음·효과음 각각 켜기/끄기 + 크기 (이 기기에 저장) */
function SoundSettings({ compact }: { compact?: boolean } = {}) {
  const [p, setP] = useState<SoundPrefs>(getSoundPrefs)
  const set = (next: Partial<SoundPrefs>) => {
    setSoundPrefs(next)
    setP((cur) => ({ ...cur, ...next }))
  }
  const rows = [
    { on: 'bgm', vol: 'bgmVol', icon: 'music', name: '배경음' },
    { on: 'sfx', vol: 'sfxVol', icon: 'speaker', name: '효과음' },
  ] as const
  return (
    <section className={`sound-settings ${compact ? 'compact' : ''}`}>
      {!compact && <h3>소리</h3>}
      {rows.map((r) => (
        <div key={r.on} className={`sound-row ${p[r.on] ? '' : 'off'}`}>
          <div className="sound-line">
            <span className="sound-name">
              <Icon name={r.icon} /> {r.name}
            </span>
            {/* 켜기/끄기 스위치 */}
            <button
              role="switch"
              aria-checked={p[r.on]}
              className={`switch ${p[r.on] ? 'on' : ''}`}
              onClick={() => {
                unlockAudio()
                set({ [r.on]: !p[r.on] })
              }}
            >
              <i />
              <span className="sr">{p[r.on] ? '켜짐' : '꺼짐'}</span>
            </button>
          </div>
          <div className="sound-line">
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={p[r.vol]}
              disabled={!p[r.on]}
              aria-label={`${r.name} 크기`}
              className="vol"
              // 채워진 부분 길이 (직접 그린 막대라 값만큼 색칠)
              style={{ '--pct': `${p[r.vol]}%` } as React.CSSProperties}
              onChange={(e) => {
                unlockAudio()
                set({ [r.vol]: Number(e.target.value) })
              }}
              // 효과음은 손을 뗄 때 한 번 들려줌 (얼마나 큰지 바로 알게)
              onPointerUp={() => r.on === 'sfx' && sfx.hit()}
            />
            <b className="sound-vol">{p[r.vol]}</b>
          </div>
        </div>
      ))}
    </section>
  )
}

/** 출연 슬라임 가로 목록 (그림 + 마릿수, 누르면 자세히) — 배치·진행 화면 공용 (2026-11-28) */
function MonsterChips({ summary, onPick }: { summary: { spec: MonsterSpec; count: number }[]; onPick: (spec: MonsterSpec, count: number) => void }) {
  return (
    <ul className="monster-chips">
      {summary.map(({ spec, count }) => (
        <li key={spec.id}>
          <button onClick={() => onPick(spec, count)} title={spec.name}>
            <UnitFace body={monsterSprite(spec)} tool={null} />
            {/* 마릿수 = 오른쪽 위 뱃지 (막사 권 버튼과 같은 모양, 2026-11-28) */}
            <span className="badge">{count}</span>
            {spec.abilities.length > 0 && (
              <i className="chip-ab">
                {spec.abilities.map((a) => (
                  <MonAbIcon key={a} kind={a} size={14} />
                ))}
              </i>
            )}
          </button>
        </li>
      ))}
    </ul>
  )
}

function MonsterRow({ spec, count, cfg }: { spec: MonsterSpec; /** 없으면 마릿수 안 씀 (자세히 창) */ count?: number; cfg: DefenseConfig }) {
  const hp = Math.max(1, Math.floor((spec.hp * cfg.monsterHpBp) / 10000))
  const speed = (spec.speed * cfg.monsterSpeedBp) / 10000 / 1000
  return (
    <li>
      <div>
        <i className="dot" style={{ background: spec.color }} />
        <b>{spec.name}</b>
        {count !== undefined && ` ×${count}`}
        <span className="dim">
          {' '}
          체력 {fmtCompact(hp, spec.gravity)} · 방어 {fmtCompact(spec.armor, spec.gravity)} · 회피 {fmtCompact(spec.agility, spec.gravity)} · 속도 {speed.toFixed(1)}칸/초
        </span>
      </div>
      {spec.abilities.map((a) => (
        <div key={a} className="mab">
          ◆ {MONSTER_ABILITIES[a].name}: {monsterAbilityDesc(a, spec)}
        </div>
      ))}
    </li>
  )
}

function Settings({ cfg, onChange }: { cfg: DefenseConfig; onChange: (p: Partial<DefenseConfig>) => void }) {
  const num = (label: string, value: number, apply: (v: number) => Partial<DefenseConfig>, step = 1, min = 0) => (
    <label className="setting">
      <span>{label}</span>
      <input type="number" value={value} step={step} min={min} onChange={(e) => onChange(apply(Number(e.target.value) || 0))} />
    </label>
  )
  const range = (label: string, key: 'atk' | 'range', step = 1, min = 0) => (
    <>
      {num(`${label} 최소`, cfg[key].min, (v) => ({ [key]: { min: v, max: Math.max(v, cfg[key].max) } }), step, min)}
      {num(`${label} 최대`, cfg[key].max, (v) => ({ [key]: { min: Math.min(v, cfg[key].min), max: v } }), step, min)}
    </>
  )
  return (
    <div className="settings">
      <label className="setting">
        <span>특수능력 확률 100% (시험)</span>
        <input type="checkbox" checked={cfg.forceProc} onChange={(e) => onChange({ forceProc: e.target.checked })} />
      </label>
      <label className="setting">
        <span>사거리 모양</span>
        <select value={cfg.rangeShape} onChange={(e) => onChange({ rangeShape: e.target.value as DefenseConfig['rangeShape'] })}>
          <option value="diamond">마름모 (가로+세로)</option>
          <option value="square">사각형 (대각선 포함)</option>
        </select>
      </label>
      {num('출전 수', cfg.maxDeploy, (v) => ({ maxDeploy: Math.max(1, v) }), 1, 1)}
      {range('공격력', 'atk')}
      {range('사거리', 'range', 1, 1)}
      {num('공속 최소 (1초에 N대)', cfg.attackSpeed.min, (v) => ({ attackSpeed: { min: clampSpeed(v), max: Math.max(clampSpeed(v), cfg.attackSpeed.max) } }), 1, 1)}
      {num('공속 최대 (1초에 N대)', cfg.attackSpeed.max, (v) => ({ attackSpeed: { min: Math.min(clampSpeed(v), cfg.attackSpeed.min), max: clampSpeed(v) } }), 1, 1)}
      {num('명중률 최소', cfg.agility.min, (v) => ({ agility: { min: v, max: Math.max(v, cfg.agility.max) } }), 1, 1)}
      {num('명중률 최대', cfg.agility.max, (v) => ({ agility: { min: Math.min(v, cfg.agility.min), max: v } }), 1, 1)}
      {num('저항 최소', cfg.resist.min, (v) => ({ resist: { min: v, max: Math.max(v, cfg.resist.max) } }), 1, 1)}
      {num('저항 최대', cfg.resist.max, (v) => ({ resist: { min: Math.min(v, cfg.resist.min), max: v } }), 1, 1)}
      {num('슬라임 속도 (%)', cfg.monsterSpeedBp / 100, (v) => ({ monsterSpeedBp: Math.max(10, v) * 100 }), 10, 10)}
      {num('슬라임 체력 (%)', cfg.monsterHpBp / 100, (v) => ({ monsterHpBp: Math.max(10, v) * 100 }), 10, 10)}
      {num('몇 마리 통과하면 실패', cfg.startLives, (v) => ({ startLives: Math.max(1, v) }), 1, 1)}
      {num('특수능력 확률 (%)', cfg.abilityChanceBp / 100, (v) => ({ abilityChanceBp: Math.min(100, v) * 100 }), 10)}
      <button onClick={() => onChange({ ...DEFAULT_CONFIG })}>기본값으로</button>
      <p className="dim" style={{ gridColumn: '1 / -1', margin: 0 }}>
        능력치 범위를 바꾸면 병사가 다시 뽑혀요 (같은 씨앗이라도 숫자가 달라져요).
      </p>
    </div>
  )
}

/** 배치 화면 목록 한 줄 (2026-11-30 성능: memo — 바뀐 줄만 다시 그림) */
const PrepRow = memo(function PrepRow({ u, groups, cfg, map, place, morale, moraleMulBp, selected, onToggle, onRemove }: { u: UnitInstance; /** 속한 그룹 이름 */ groups?: readonly string[]; cfg: DefenseConfig; map: GameMap; place: Cell | undefined; /** 이 자리에서 사기 충전을 받나 */ morale: number; /** 10렙 단위 파티 배율 */ moraleMulBp: number; selected: boolean; onToggle: (id: string) => void; onRemove: (id: string) => void }) {
  return (
    <UnitRow
      u={u}
      cfg={cfg}
      stacked
      groups={groups}
      // 배치한 캐릭: 사거리 안에 들어오는 길 칸 수 (자리 고를 때 참고, 2026-11-28)
      note={place ? `닿는 길 ${attackCellCount(cfg, map, place, u, morale)}칸` : undefined}
      // 사기 충전을 받는 자리면 능력치 숫자도 버프 값으로 (2026-12-02 사용자)
      plus={place ? morale : 0}
      mulBp={place ? moraleMulBp : 10_000}
      // 실전 값 (2026-12-11 사용자): 그 자리에서 받는 버프까지 — 초당 공격력 + 반영된 버프
      footer={place ? <RealStatLine u={u} s={statsWithMorale(cfg, u, morale, moraleMulBp)} /> : undefined}
      selected={selected}
      placed={!!place}
      onClick={() => onToggle(u.id)}
    >
      {place && (
        <button
          onClick={(e) => {
            e.stopPropagation()
            onRemove(u.id)
          }}
        >
          빼기
        </button>
      )}
    </UnitRow>
  )
})
