import alphabetSoldierUrl from './assets/alphabet-soldier.webp'
import { signFont } from './signFont.ts'
import { unitStrike, unitThrow, unitThrowTool, referenceUnitTool, usesRainbowReference, usesBalloonThrow, rainbowBalloonThrow } from '../../../scripts/sprites/sheet.mjs'
import { freeCanvas, onCanvasWipe, watchCanvas, freeCanvasMap } from './canvasMem.ts'
import { isLite } from './sound.ts'
import { baseStats, heavyStrikeOf, deployCount, inRange, unitReaches, isCommander, moraleMulBpOf, moraleOf, moraleRadiusOf, unitStatsNow, MONSTER_ABILITIES, GIANT_MUL_BP, msToTicks, positionAt, CELL, type Cell, type DefenseConfig, type GameMap, type Placements, type SimUnit, type Structure, type UnitInstance, type WaveSim } from '@def/defense'
import { unitLook } from './format.ts'
import { monsterAbilityIcon, MON_AB_COLOR } from './format.ts'
import { FONT } from './format.ts'
import { drawSprite, drawSpriteTinted, motionDuration, spriteMissing, type SpriteTint, spriteWaitMs } from './sprites.ts'
import { blastMarksGlyph, drawGlyph, glyphRes, textGlyph, warmText, badgeGlyph, glowGlyph } from './glyphs.ts'
import { drawBlackHole, drawFinishFlag, groundImage, type GroundMode } from './ground.ts'
import type { StageTheme } from './format.ts'

export const CELL_PX = 60
/** 슬라임 기술 동그라미 기호 글꼴 */
const BADGE_FONT = 'bold 7px ' + FONT
/** 판 둘레 여백 (가장자리 몬스터·입구 밖 몬스터가 잘리지 않게) */
export const PAD = 28
/** 캐릭 그림 크기 = 칸 × 이 값. 원래 크기 그대로 — 도구·모션이 칸 밖으로 넘쳐도 자르지 않음(넘침 허용, 2026-11-27) */
export const UNIT_SCALE = 0.98
const UNIT_FOOT_OFFSET = CELL_PX * 0.42

let scatterDisc: HTMLCanvasElement | undefined
onCanvasWipe(() => {
  if (scatterDisc) freeCanvas(scatterDisc)
  scatterDisc = undefined
})

function scatterDiscImage() {
  if (scatterDisc) return scatterDisc
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 3 * CELL_PX
  watchCanvas(canvas)
  const ctx = canvas.getContext('2d')!
  const r = canvas.width / 2
  const fill = ctx.createRadialGradient(r, r, 0, r, r, r)
  fill.addColorStop(0, 'rgba(255,140,30,0.03)')
  fill.addColorStop(0.45, 'rgba(255,140,30,0.08)')
  fill.addColorStop(0.82, 'rgba(255,140,30,0.40)')
  fill.addColorStop(0.94, 'rgba(255,165,48,0.62)')
  fill.addColorStop(1, 'rgba(255,179,64,0)')
  ctx.fillStyle = fill
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  scatterDisc = canvas
  return canvas
}

function unitLevelScale(sim: WaveSim | null) {
  let level = 0
  if (sim) for (const buff of sim.levelBuffs) if (sim.tick < buff.until && buff.level > level) level = buff.level
  return 1 + level * 0.1
}

function unitDrawSize(unit: UnitInstance, levelScale: number) {
  return CELL_PX * UNIT_SCALE * levelScale * (unit.rank === 'legend' ? 1.2 : 1)
}

/** 정면에서 거의 위아래에 있는 표적은 직전 방향으로 던진다. */
export function facesRightAtAttack(centerX: number, targetX: number, wasFacingRight = false) {
  const dx = targetX - centerX
  return Math.abs(dx) <= CELL_PX * 0.16 ? wasFacingRight : dx > 0
}

export type VerticalThrow = 'up' | 'down'

export function unitStrikeOrigin(center: { x: number; y: number }, unit: UnitInstance, sim: WaveSim, throwing = false, facesRight = false, verticalThrow?: VerticalThrow) {
  const size = unitDrawSize(unit, unitLevelScale(sim))
  const body = unitLook(sim.cfg, unit).body
  const hand = !unit.ability && !heavyStrikeOf(unit) && usesBalloonThrow(body)
    ? verticalThrow ? rainbowBalloonThrow.verticalHand[verticalThrow] : rainbowBalloonThrow.hand
    : referenceUnitTool.release
  const pose = throwing && usesRainbowReference(body)
    ? { x: (hand.x - 48) / 96, y: (hand.y - 88) / 96 }
    : throwing ? unitThrow : unitStrike
  return { x: center.x + pose.x * size * (facesRight ? -1 : 1), y: center.y + UNIT_FOOT_OFFSET + pose.y * size, size }
}


export function allAttackOrbPos(center: { x: number; y: number }, unit: UnitInstance, sim: WaveSim) {
  const size = unitDrawSize(unit, unitLevelScale(sim))
  return { x: center.x + 0.39 * size, y: center.y + UNIT_FOOT_OFFSET - 0.46 * size }
}

const THROW_FIXED = new Set(unitThrowTool.fixed)
const DEG = Math.PI / 180
/**
 * 소품을 손 자리 (hx, hy)(프레임 96 안 좌표) · 각도 angle(도)로 그림 — 시트의 대기 첫 프레임(오른손 자리)을 옮기고 돌려서 (2026-12-02 성능).
 * 발밑이 (footX, footY), size = 병사 그림 크기. 옮길 것도 돌릴 것도 없으면 그냥 그림
 */
function drawToolAt(ctx: CanvasRenderingContext2D, tool: string, footX: number, footY: number, size: number, hx: number, hy: number, angle: number) {
  const { hold } = unitThrowTool
  const s = size / 96
  const rot = THROW_FIXED.has(tool) ? 0 : angle - hold.angle
  if (rot === 0 && hx === hold.x && hy === hold.y) {
    drawSprite(ctx, tool, 'idle', 0, footX, footY, size)
    return
  }
  ctx.save()
  ctx.translate(footX + (hx - 48) * s, footY + (hy - 88) * s)
  if (rot) ctx.rotate(rot * DEG)
  drawSprite(ctx, tool, 'idle', 0, (48 - hold.x) * s, (88 - hold.y) * s, size)
  ctx.restore()
}
/** 병사 손의 소품: 던지기 모션이면 프레임마다 정해진 손 자리에 (손을 떠난 프레임엔 안 그림), 아니면 시트의 그 모션 그대로 */
function drawHeldTool(ctx: CanvasRenderingContext2D, tool: string, motion: string, t: number, footX: number, footY: number, size: number, reference: boolean) {
  if (reference) {
    const frame = Math.min(referenceUnitTool.frames.length - 1, Math.floor(Math.max(0, t) * unitThrowTool.fps / 1000))
    const at = motion === 'throw' ? referenceUnitTool.frames[frame] : motion === 'frozen' ? referenceUnitTool.frozen : referenceUnitTool.hold
    if (at) drawToolAt(ctx, tool, footX, footY, size, at.x, at.y, at.angle)
    return
  }
  if (motion !== 'throw') {
    drawSprite(ctx, tool, motion, t, footX, footY, size)
    return
  }
  const fr = unitThrowTool.frames
  const at = fr[Math.min(fr.length - 1, Math.floor((Math.max(0, t) * unitThrowTool.fps) / 1000))]
  if (at) drawToolAt(ctx, tool, footX, footY, size, at.x, at.y, at.angle)
}

/** 갑옷 부수기 표시: (x, y) 가운데, r = 반폭. 선으로만 (글자 그림 없음) */
function drawBrokenShield(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(r / 5.5, r / 5.5)
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(-4.8, -4.7)
  ctx.quadraticCurveTo(0, -6.4, 4.8, -4.7)
  ctx.lineTo(4.5, 0.5)
  ctx.quadraticCurveTo(4, 3.6, 0, 5.4)
  ctx.quadraticCurveTo(-4, 3.6, -4.5, 0.5)
  ctx.closePath()
  ctx.fillStyle = '#b7dce4'
  ctx.strokeStyle = '#69452f'
  ctx.lineWidth = 1.6
  ctx.fill()
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(-0.5, -4.4)
  ctx.lineTo(1.3, -1.7)
  ctx.lineTo(-1.5, 0.4)
  ctx.lineTo(0.3, 3.6)
  ctx.strokeStyle = '#354e61'
  ctx.lineWidth = 1.5
  ctx.stroke()
  ctx.restore()
}

/** 약점 노출: 돋보기 렌즈와 같은 네 갈래 별 */
function drawCurseSparkle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.beginPath()
  ctx.moveTo(0, -r)
  ctx.quadraticCurveTo(r * 0.24, -r * 0.24, r, 0)
  ctx.quadraticCurveTo(r * 0.24, r * 0.24, 0, r)
  ctx.quadraticCurveTo(-r * 0.24, r * 0.24, -r, 0)
  ctx.quadraticCurveTo(-r * 0.24, -r * 0.24, 0, -r)
  ctx.closePath()
  ctx.fillStyle = '#e5b5ff'
  ctx.strokeStyle = '#682c8b'
  ctx.lineWidth = Math.max(1, r * 0.23)
  ctx.fill()
  ctx.stroke()
  ctx.restore()
}

/** 미끼 화살표: (x, tipY) 가 화살 끝, s = 화살 높이 */
function drawDecoyArrow(ctx: CanvasRenderingContext2D, x: number, tipY: number, s: number) {
  const wingY = tipY - s * 0.52
  const top = tipY - s
  ctx.save()
  ctx.beginPath()
  ctx.moveTo(x - s * 0.2, wingY)
  ctx.lineTo(x - s * 0.2, top + s * 0.13)
  ctx.quadraticCurveTo(x - s * 0.2, top, x - s * 0.08, top)
  ctx.lineTo(x + s * 0.08, top)
  ctx.quadraticCurveTo(x + s * 0.2, top, x + s * 0.2, top + s * 0.13)
  ctx.lineTo(x + s * 0.2, wingY)
  ctx.lineTo(x + s * 0.4, wingY)
  ctx.quadraticCurveTo(x + s * 0.55, wingY, x + s * 0.41, wingY + s * 0.16)
  ctx.lineTo(x + s * 0.1, tipY - s * 0.05)
  ctx.quadraticCurveTo(x, tipY + s * 0.05, x - s * 0.1, tipY - s * 0.05)
  ctx.lineTo(x - s * 0.41, wingY + s * 0.16)
  ctx.quadraticCurveTo(x - s * 0.55, wingY, x - s * 0.4, wingY)
  ctx.closePath()
  ctx.lineJoin = 'round'
  ctx.lineWidth = 3
  ctx.strokeStyle = '#fff7e6'
  ctx.stroke()
  ctx.fillStyle = '#ff9f44'
  ctx.fill()
  ctx.lineWidth = 1
  ctx.strokeStyle = '#743b34'
  ctx.stroke()
  ctx.restore()
}

/** 넉백으로 멈춘 뒤 통통 튀는 시간 · 버틸 때 젖혔다 돌아오는 시간 (게임 시간 ms) */
const KNOCK_HOP_MS = 200
const KNOCK_LEAN_MS = 260
interface KnockPose { squash: number; lean: number; hop: number; wince: boolean; /** 미끄러진 자국: 출발 거리 · 진하기 */ skid: number; from: number; length: number; q: number }
/**
 * 넉백 자세 (2026-12-24 사용자: 모션 중요): 바람 방향으로 납작하게 젖혀짐 → 멈추면 통통 한 번 튐. 버티면 제자리에서 젖혔다 돌아옴.
 * 엔진이 옮기는 건 다음 틱부터라 한 틱(50ms) 뒤부터 시작
 */
function knockPose(anim: AnimState, map: GameMap, id: number, dist: number): KnockPose | null {
  const kn = anim.knock.get(id)
  if (!kn) return null
  const t = anim.clock - kn.at - 50
  if (t < 0) return null
  const total = kn.length ? kn.ms + KNOCK_HOP_MS : KNOCK_LEAN_MS
  if (t >= total) {
    anim.knock.delete(id)
    return null
  }
  const a = positionAt(map, Math.max(0, dist - 300))
  const b = positionAt(map, Math.min(map.length, dist + 300))
  const len = Math.hypot(a.x - b.x, a.y - b.y) || 1
  const bx = (a.x - b.x) / len
  const vertical = Math.abs(a.y - b.y) / len
  const base = { from: kn.from, length: kn.length }
  if (!kn.length) {
    const f = Math.sin((Math.PI * t) / KNOCK_LEAN_MS)
    return { ...base, squash: (0.08 + 0.04 * vertical) * f, lean: 0.3 * bx * f, hop: 0, wince: true, skid: 0, q: 1 }
  }
  if (t < kn.ms) {
    const q = t / kn.ms
    const f = Math.min(1, t / 45) * (1 - 0.55 * q * q)
    return { ...base, squash: (0.2 + 0.1 * vertical) * f, lean: 0.42 * bx * f, hop: 0, wince: true, skid: 1, q }
  }
  const h = (t - kn.ms) / KNOCK_HOP_MS
  return { ...base, squash: -0.1 * Math.sin(Math.PI * h) + 0.09 * (1 - h) * (1 - h), lean: 0, hop: 0.13 * Math.sin(Math.PI * h), wince: false, skid: 1 - h, q: 1 }
}

/** 넉백으로 미끄러진 자국 두 줄 + 발 앞 먼지 (지나온 길 위에) */
function drawSkid(ctx: CanvasRenderingContext2D, map: GameMap, id: number, k: KnockPose, dist: number, size: number) {
  if (!k.skid || k.from - dist < 20) return
  const drop = size * 0.42
  ctx.save()
  ctx.lineCap = ctx.lineJoin = 'round'
  ctx.strokeStyle = `rgba(84,58,36,${0.34 * k.skid})`
  ctx.lineWidth = Math.max(2, size * 0.07)
  const steps = 6
  for (const side of [-1, 1]) {
    ctx.beginPath()
    for (let i = 0; i <= steps; i++) {
      const at = monsterScreenPos(map, dist + ((k.from - dist) * i) / steps, id)
      ctx.lineTo(at.x + side * size * 0.16, at.y + drop + side * size * 0.05)
    }
    ctx.stroke()
  }
  if (!isLite()) {
    // 먼지: 지나온 쪽에 셋, 커지면서 흐려짐
    const big = k.length > CELL ? 1.3 : 1
    const age = k.q < 1 ? k.q : 2 - k.skid
    for (let i = 0; i < 3; i++) {
      const at = monsterScreenPos(map, Math.min(k.from, dist + (k.from - dist) * (0.15 + i * 0.32)), id)
      const r = size * (0.07 + 0.05 * age + i * 0.012) * big
      ctx.fillStyle = `rgba(255,248,232,${0.75 * k.skid * (1 - i * 0.2)})`
      ctx.strokeStyle = `rgba(120,92,62,${0.4 * k.skid})`
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.arc(at.x + (i % 2 ? 1 : -1) * size * 0.2, at.y + drop - size * 0.06 * age, r, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
    }
  }
  ctx.restore()
}

/** 손선풍기와 단어 넉백의 짧은 돌풍. 슬라임이 밀리는 거리는 몸과 미끄럼 자국으로 읽힌다. */
function drawGust(ctx: CanvasRenderingContext2D, from: { x: number; y: number }, to: { x: number; y: number }, k: number, size: number, color: string) {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const reach = Math.min(Math.max(24, Math.hypot(dx, dy)), CELL_PX * (0.88 + 0.22 * size))
  ctx.save()
  ctx.translate(from.x, from.y)
  ctx.rotate(Math.atan2(dy, dx))
  ctx.lineCap = 'round'
  const travel = k * reach * 0.54
  ctx.globalAlpha = Math.min(1, k * 12) * (1 - k)
  ctx.beginPath()
  for (let i = -1; i <= 1; i++) {
    const x = 13 + travel + i * 4
    const y = i * 6 * size
    const length = reach * (i === 0 ? 0.53 : 0.36)
    ctx.moveTo(x, y)
    ctx.quadraticCurveTo(x + length * 0.55, y - 3 * size, x + length, y)
  }
  ctx.strokeStyle = '#479f9b'
  ctx.lineWidth = 3.3
  ctx.stroke()
  ctx.strokeStyle = color
  ctx.lineWidth = 1.6
  ctx.stroke()
  ctx.restore()
}

export function fanHeadOrigin(hand: { x: number; y: number; size: number }, aim: { x: number; y: number }) {
  const angle = ((aim.x < hand.x ? -1 : 1) * 28 + 6) * DEG
  const scale = hand.size / 96 * 1.03 * 1.12
  return {
    x: hand.x + (3 * Math.cos(angle) + 22 * Math.sin(angle)) * scale,
    y: hand.y + (3 * Math.sin(angle) - 22 * Math.cos(angle)) * scale,
  }
}

/** 넉백이 터진 병사가 앞으로 내민 손선풍기: 손 자리(hand)에서 aim 쪽으로 기울고 날개가 빠르게 돎 */
function drawFan(ctx: CanvasRenderingContext2D, tool: string, hand: { x: number; y: number }, aim: { x: number; y: number }, k: number, size: number, clock: number) {
  const dir = aim.x < hand.x ? -1 : 1
  const pop = 1.12 + 0.22 * Math.sin(Math.min(1, k * 4) * Math.PI * 0.5) * (1 - k * 0.5)
  const tilt = dir * 28
  ctx.save()
  ctx.translate(hand.x, hand.y)
  ctx.scale(pop, pop)
  drawToolAt(ctx, tool, 0, 0, size, 48, 88, tilt)
  // 시트 안 날개 위에 도는 날개를 덧그림 (art.mjs knockback 의 머리 가운데 (3,-22), 6도 기울기)
  const s = (size / 96) * 1.03
  ctx.rotate((tilt + 6) * DEG)
  ctx.translate(3 * s, -22 * s)
  ctx.fillStyle = '#e6fbf6'
  ctx.beginPath()
  ctx.arc(0, 0, 10 * s, 0, Math.PI * 2)
  ctx.fill()
  ctx.rotate(clock / 28)
  ctx.fillStyle = 'rgba(56,165,150,0.8)'
  for (let i = 0; i < 3; i++) {
    ctx.beginPath()
    ctx.ellipse(0, -5 * s, 3.4 * s, 4.8 * s, 0.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.rotate((Math.PI * 2) / 3)
  }
  ctx.fillStyle = '#ffd25e'
  ctx.beginPath()
  ctx.arc(0, 0, 2.8 * s, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

/** 화면 효과 (시간은 performance.now 밀리초) */
/** '#rrggbb' + 투명도 → rgba() (단어 레이저 등) */
const withAlpha = (hex: string, a: number) => {
  const n = parseInt(hex.slice(1), 16)
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`
}

export interface Fx {
  /** bolt = 날아가는 빛 구슬 · slash = 베기 반달 · burst = 맞은 자리 팡 (2026-11-27 평타 효과) */
  kind: 'blast' | 'rescuePulse' | 'shot' | 'text' | 'leak' | 'skill' | 'bolt' | 'slash' | 'burst' | 'area' | 'beam' | 'notes' | 'throw' | 'water' | 'lightning' | 'orbFlash' | 'giantPulse' | 'scatterCircle' | 'zap' | 'skillLand' | 'mirror' | 'gust' | 'fan'
  /** area: 칸 반경 (5×5 = 2) */
  radius?: number
  /** 크기 배율 (2배 데미지는 크게) */
  size?: number
  /** 베기 방향 (라디안) */
  angle?: number
  /** 투척과 착탄은 일시정지·배속을 따르는 게임 시계로 잰다. */
  gameTime?: boolean
  born: number
  life: number
  from?: { x: number; y: number }
  to: { x: number; y: number }
  targetMonsterId?: number
  tool?: string
  /** beam: 레이저가 퍼지기 시작하는 자리 (던진 소품이 맞은 곳) — 있으면 여기서 양쪽(from · to)으로 뻗어 나감 */
  center?: { x: number; y: number }
  /** beam: 나오는 순간 이 슬라임의 지금 자리로 줄 전체를 한 번 옮김 (총이 날아가는 동안 슬라임이 움직여서) — 옮긴 뒤엔 지움 */
  lockMonsterId?: number
  text?: string
  color?: string
  /** 무지개 병사 평타 (2026-12-01 사용자): 빛 구슬 꼬리 · 베기 반달을 무지개색으로 */
  rainbow?: boolean
}

/** 무지개 평타 색 (빨주노초파보) */
const RAINBOW = ['#ff5252', '#ffa726', '#ffee58', '#66bb6a', '#42a5f5', '#ab47bc'] as const

export interface DrawInput {
  cfg: DefenseConfig
  map: GameMap
  roster: readonly UnitInstance[]
  placements: Placements
  sim: WaveSim | null
  /** 0~1: 직전 틱과 현재 틱 사이 (부드러운 이동) */
  alpha: number
  selectedId: string | null
  hover: Cell | null
  fx: Fx[]
  now: number
  anim: AnimState
  /** 판 스킨 (풀밭 / 얼음) */
  theme?: StageTheme
  /**
   * 판 좌표 1px 이 화면 픽셀 몇 개인가 (보이는 크기 × 기기 배율, 확대 연출 중엔 × 최대 확대).
   * 미리 그려 두는 그림(바닥 · 글자)을 이 해상도로 준비 — 캔버스에서 매번 읽어 오지 않고 부르는 쪽이 알려 줌 (2026-11-29)
   */
  res: number
  /** 계정 구조물 (2026-12-15) — 배치에 놓인 것만 판에 그림 (글자 팻말) */
  structures?: readonly Structure[]
}

/** 화면용 애니메이션 상태 (게임 계산과 무관). clock = 게임 시간(밀리초) → 일시정지·배속 따라감 */
export interface AnimState {
  clock: number
  unitAttackAt: Map<string, { at: number; motion: 'attack' | 'throw' | 'balloonThrow'; facesRight: boolean; verticalThrow?: VerticalThrow; holdMs?: number }>
  /** 병사별 마지막으로 그린 소품이 닿는 시각(게임 시간) — 겹치면 새 소품은 건너뜀 (2026-12-15 사용자) */
  throwEndAt: Map<string, number>
  monsterHitAt: Map<number, number>
  /** 넉백 (2026-12-24): 미끄러지기 시작한 게임 시각 · 걸리는 시간 · 출발 거리. 버틴 슬라임은 length 0 (몸만 젖혀짐) */
  knock: Map<number, { at: number; ms: number; from: number; length: number }>
  /** 손선풍기를 내밀고 있는 동안(게임 시각까지)은 다음 던지기 동작으로 안 바뀜 */
  fanEndAt: Map<string, number>
  /** 몬스터가 마지막으로 왼쪽을 보고 있었나 (위아래로 갈 땐 그대로) */
  monsterFlip: Map<number, boolean>
  corpses: { type: string; sprite: string; size: number; x: number; y: number; flip: boolean; at: number }[]
  /** 이 시각(실제 시간)까지 화면 살짝 흔들림 (2배 데미지) */
  shakeUntil?: number
}

export const newAnimState = (): AnimState => ({ clock: 0, unitAttackAt: new Map(), throwEndAt: new Map(), monsterHitAt: new Map(), knock: new Map(), fanEndAt: new Map(), monsterFlip: new Map(), corpses: [] })

/** 몬스터 그림 크기 (px) */
/** 몬스터 그림 이름. 보스는 섞인 특성 조합마다 그림이 다름 (mon_boss_hp_armor_agi 등) */
export const monsterSprite = (spec: { id: string; traits: readonly string[] }) => (spec.id === 'boss' && spec.traits.length >= 3 ? `mon_boss_${spec.traits.join('_')}` : `mon_${spec.id}`)
/** 좌우 뒤집어 그릴 때: 왕 모자 글자가 거꾸로 안 보이게 글자만 미리 뒤집어 둔 그림(_m)을 씀 */
const facing = (id: string, flip: boolean) => (flip && id.startsWith('mon_boss') ? `${id}_m` : id)

/** 거대화 그림 배율: 커지고 줄어드는 데 걸리는 틱 (20틱 = 1초 → 3틱 = 0.15초) */
const GIANT_RAMP_TICKS = 3
function giantScale(sim: WaveSim, until: number, alpha: number): number {
  if (!until) return 1
  const now = sim.tick + alpha
  const start = until - msToTicks(sim.cfg, MONSTER_ABILITIES.giant.durationMs)
  const k = Math.max(0, Math.min(1, (now - start) / GIANT_RAMP_TICKS, (until - now) / GIANT_RAMP_TICKS))
  return 1 + ((GIANT_MUL_BP - 10_000) / 10_000) * k
}
export const monsterSize = (specSize: number) => CELL_PX * (specSize * 2 + 0.4)

/** 가는 방향이 왼쪽이면 뒤집기 */
export function monsterFacesLeft(map: GameMap, dist: number, id: number, memo: Map<number, boolean>): boolean {
  const a = positionAt(map, Math.max(0, dist - 40))
  const b = positionAt(map, dist)
  const dx = b.x - a.x
  if (Math.abs(dx) > 0.001) memo.set(id, dx < 0)
  return memo.get(id) ?? false
}

/** 맹독 색: 몸 위쪽부터 보라로 물듦 (아래는 원래 색) */
const POISON_TINT: SpriteTint = {
  key: 'poison',
  stops: [
    [0.15, 'rgba(126,30,160,0.92)'],
    [0.5, 'rgba(156,56,184,0.62)'],
    [0.86, 'rgba(186,104,200,0)'],
  ],
}
/** 팡 효과의 불똥 6방향 */
/** 자장가 음표 (모양 k 는 크기도 정해져 있음: 26 + 7k) */
const NOTE_GLYPHS = ['♪', '♫', '♬', '♩']
const NOTE_COLORS = ['#ff80ab', '#80d8ff', '#ffd54f', '#b388ff', '#69f0ae', '#ff9e80']
const NOTE_FONT = (px: number) => `900 ${px}px system-ui, sans-serif`

let warmed = false
/**
 * 판에 나오는 글자의 글꼴을 미리 준비 (한 번만, 판을 처음 열 때 부름). 조금씩 나눠서 함 → 한꺼번에 하면 그 순간 멈칫.
 * 재 보니 자장가 음표가 처음 뜨는 프레임이 글꼴 찾기로 혼자 길었음 (나머지 프레임의 수십 배)
 */
export async function warmBoardText(extra: readonly string[] = []) {
  if (warmed) return
  warmed = true
  const jobs: [string, string][] = [
    ...NOTE_GLYPHS.map((g, k): [string, string] => [NOTE_FONT(26 + k * 7), g]),
    ['bold 13px ' + FONT, '0123456789!+ 빗나감 버팀 피함 무적 왕은 안 통함'],
    ['bold 13px ' + FONT, extra.join(' ')],
    ['bold 16px ' + FONT, 'Z'],
    ['bold 18px ' + FONT, '?'],
    ['bold 14px ' + FONT, '↓ ⇄ 명중 1'],
    ['bold 7px ' + FONT, Object.values(MONSTER_ABILITIES).map((a) => a.icon).join('') + monsterAbilityIcon('giant')],
    ['16px serif', '🔒'],
  ]
  for (const [font, text] of jobs) {
    await new Promise((r) => setTimeout(r, 40))
    warmText(font, text)
  }
}

/**
 * 차원이동 입구·출구 (2026-11-30 사용자 안): 바닥에 눕힌 고리 4개.
 * 맨 아래 고리는 바닥에 고정, 나머지 3개가 입구는 위에서 아래로 내려가며 빨려 들어가고(아래에 닿으며 흐려짐),
 * 출구는 바닥에서 위로 올라가며 흐려짐 — 계속 반복. 색은 보라
 */
export function portalSwirl(ctx: CanvasRenderingContext2D, x: number, y: number, now: number, out: boolean) {
  const rx = CELL_PX * 0.3
  const ry = rx * 0.34
  const H = CELL_PX * 0.5 // 고리가 오가는 높이
  const baseY = y + CELL_PX * 0.12
  ctx.save()
  // 바닥 빛 (고정 고리 아래 은은하게)
  const g = ctx.createRadialGradient(x, baseY, 0, x, baseY, rx * 1.2)
  g.addColorStop(0, out ? 'rgba(234,128,252,0.55)' : 'rgba(74,20,140,0.6)')
  g.addColorStop(1, 'rgba(142,36,170,0)')
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.ellipse(x, baseY, rx * 1.2, ry * 1.6, 0, 0, Math.PI * 2)
  ctx.fill()
  // 고정 고리 (바닥)
  ctx.lineWidth = 3
  ctx.strokeStyle = 'rgba(206,147,216,0.95)'
  ctx.beginPath()
  ctx.ellipse(x, baseY, rx, ry, 0, 0, Math.PI * 2)
  ctx.stroke()
  // 움직이는 고리 3개
  for (let k = 0; k < 3; k++) {
    const t = (now / 1300 + k / 3) % 1 // 0 → 1
    // 입구: 위(t=0) → 바닥(t=1) / 출구: 바닥(t=0) → 위(t=1)
    const h = out ? t * H : (1 - t) * H
    const fade = out ? 1 - t : t < 0.15 ? t / 0.15 : 1 - Math.max(0, (t - 0.8) / 0.2)
    const scale = out ? 1 - t * 0.25 : 0.75 + t * 0.25
    ctx.globalAlpha = Math.max(0, fade) * 0.95
    ctx.lineWidth = 2.4
    ctx.strokeStyle = k % 2 ? '#ea80fc' : '#b388ff'
    ctx.beginPath()
    ctx.ellipse(x, baseY - h, rx * scale, ry * scale, 0, 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.globalAlpha = 1
  ctx.restore()
  ctx.lineWidth = 1
}

/** 머리(쓴 것 포함) 꼭대기 높이 (몸 크기 비율, 발밑에서 위로): 맨머리 · 투구/깃털 모자 · 왕 모자 · 투구 위 왕 모자 */
export function headTop(spec: { id: string; traits: readonly string[] }): number {
  if (spec.id === 'boss') return spec.traits.includes('armor') ? 1.04 : 0.80
  return spec.traits.includes('armor') ? 0.79 : 0.57
}
/** 경광등 높이 (몸 크기 비율) */
const SIREN_H = 0.2
/** 사이렌 경광등. 발동하면 빨강·파랑이 번갈아 켜지고 작은 빛살이 보인다. */
export function drawSirenLamp(ctx: CanvasRenderingContext2D, x: number, baseY: number, size: number, on: boolean, now: number) {
  const red = Math.floor(now / 120) % 2 === 0
  const lampColor = red ? '#ff5971' : '#5a9cff'
  const baseH = size * 0.05
  const domeH = size * 0.15
  const domeBottom = baseY - baseH
  const domeTop = domeBottom - domeH

  ctx.save()
  ctx.lineJoin = 'round'
  ctx.lineWidth = Math.max(1, size * 0.032)
  ctx.strokeStyle = '#2a2230'
  ctx.fillStyle = on ? lampColor : '#ce5c6e'
  ctx.beginPath()
  ctx.roundRect(x - size * 0.11, domeTop, size * 0.22, domeH, [domeH * 0.7, domeH * 0.7, 0, 0])
  ctx.fill()
  ctx.stroke()

  ctx.fillStyle = '#60556a'
  ctx.beginPath()
  ctx.roundRect(x - size * 0.14, domeBottom, size * 0.28, baseH, baseH / 2)
  ctx.fill()
  ctx.stroke()

  ctx.lineCap = 'round'
  ctx.strokeStyle = '#ffe4e9'
  ctx.beginPath()
  ctx.moveTo(x - size * 0.055, domeTop + size * 0.06)
  ctx.lineTo(x - size * 0.025, domeTop + size * 0.037)
  ctx.stroke()
  if (on) {
    ctx.strokeStyle = lampColor
    ctx.beginPath()
    for (const side of [-1, 1]) {
      ctx.moveTo(x + side * size * 0.17, domeTop + size * 0.05)
      ctx.lineTo(x + side * size * 0.23, domeTop + size * 0.018)
    }
    ctx.stroke()
  }
  ctx.restore()
}

/** 배치 중: 이 자리에 선 병사가 받는 사기 충전 (사령관 자신은 늘 · 옮기는 병사의 옛 자리는 빼고 · 겹치면 센 것 하나: 전설 +2, 나머지 +1) */
export function prepMorale(cfg: DefenseConfig, roster: readonly UnitInstance[], placements: Placements, unit: UnitInstance, at: Cell): number {
  let b = isCommander(cfg, unit) ? moraleOf(unit) : 0
  for (const u of roster) {
    if (u.id === unit.id) continue
    const c = placements[u.id]
    if (c && isCommander(cfg, u) && inRange(c, at, moraleRadiusOf(u), 'square')) b = Math.max(b, moraleOf(u))
  }
  return b
}

/** 배치 중: 이 자리에 선 병사가 받는 총사령관 10렙 단위 파티 배율 (basis point, 10000 = ×1.0) */
export function prepMoraleMulBp(cfg: DefenseConfig, roster: readonly UnitInstance[], placements: Placements, unit: UnitInstance, at: Cell): number {
  let m = isCommander(cfg, unit) ? moraleMulBpOf(unit) : 10_000
  for (const u of roster) {
    if (u.id === unit.id) continue
    const c = placements[u.id]
    if (c && isCommander(cfg, u) && inRange(c, at, moraleRadiusOf(u), 'square')) m = Math.max(m, moraleMulBpOf(u))
  }
  return m
}

/** 사기 충전의 발밑 고리와 빛. 그림은 색 세 가지 × 배율 두 가지까지 보관. */
const BLESS_WIDTH = CELL_PX * 0.95
const BLESS_HEIGHT = CELL_PX * 0.86
const BLESS_FOOT_Y = BLESS_HEIGHT - CELL_PX * 0.14
const BLESS_RING_RX = BLESS_WIDTH * 0.41
const BLESS_RING_RY = CELL_PX * 0.095
const BLESS_SPARKLES = [
  { x: -0.92, y: -0.39, rise: 0.33 },
  { x: 0.88, y: 0.48, rise: 0.38 },
  { x: -0.32, y: 0.95, rise: 0.19 },
  { x: 0.47, y: 0.88, rise: 0.26 },
  { x: -0.73, y: 0.68, rise: 0.32 },
]
const auraCache = new Map<string, HTMLCanvasElement>()
onCanvasWipe(() => freeCanvasMap(auraCache))

type AuraRank = 'commander' | 'supreme' | 'legend'
const AURA_PRIORITY = { commander: 0, supreme: 1, legend: 2 }
type AuraPalette = {
  fill: string
  fillGrad?: readonly string[]
  light: string
  lightStops?: readonly (readonly [number, string])[]
  edge: string
  ring: string
  ringGrad?: readonly string[]
  sparkles?: readonly string[]
}
const AURA_COLORS: Record<AuraRank, AuraPalette> = {
  commander: {
    fill: 'rgba(77,246,217,0.43)',
    light: '0,207,179',
    edge: 'rgba(12,91,88,0.9)',
    ring: '#9affed',
  },
  supreme: {
    fill: 'rgba(194,136,253,0.43)',
    light: '153,72,248',
    edge: 'rgba(78,35,122,0.9)',
    ring: '#e9bcff',
  },
  // 총사령관 (2026-12-08 사용자 A안 확정): 헬멧 진주 광택과 통일된 오로라 진주 오라
  legend: {
    fill: 'rgba(246,240,255,0.62)',
    fillGrad: ['#fff6dc', '#f6d6ef', '#d6ccff', '#c2ecfa', '#ffffff'],
    light: '235,228,255',
    lightStops: [
      [0, 'rgba(210,196,255,0)'],
      [0.26, 'rgba(240,184,230,0.28)'],
      [0.6, 'rgba(196,216,255,0.62)'],
      [1, 'rgba(255,250,255,0.92)'],
    ],
    edge: 'rgba(84,70,124,0.94)',
    ring: '#fff9ff',
    ringGrad: ['#fff6dc', '#f2b8e4', '#c5b4ff', '#a8e4fa', '#fffdfb'],
    sparkles: ['#ffffff', '#f7c8ec', '#b6ecff'],
  },
}

function blessAura(res: number, rank: AuraRank): HTMLCanvasElement {
  const r = Math.max(1, Math.min(4, Math.ceil(res * 2) / 2))
  const ck = [rank, r].join(':')
  const hit = auraCache.get(ck)
  if (hit) return hit
  const w = BLESS_WIDTH
  const h = BLESS_HEIGHT
  const cx = w / 2
  const foot = BLESS_FOOT_Y
  const cv = document.createElement('canvas')
  watchCanvas(cv)
  cv.width = Math.round(w * r)
  cv.height = Math.round(h * r)
  const c = cv.getContext('2d')!
  c.scale(r, r)

  const palette = AURA_COLORS[rank]
  // 고리 폭 전체를 채우고 위와 양옆만 서서히 흐린다.
  const glow = c.createLinearGradient(0, 0, 0, foot)
  if (palette.lightStops) {
    for (const [stop, col] of palette.lightStops) glow.addColorStop(stop, col)
  } else {
    glow.addColorStop(0, `rgba(${palette.light},0)`)
    glow.addColorStop(0.24, `rgba(${palette.light},0.30)`)
    glow.addColorStop(0.58, `rgba(${palette.light},0.69)`)
    glow.addColorStop(1, `rgba(${palette.light},0.94)`)
  }
  c.fillStyle = glow
  c.beginPath()
  c.moveTo(cx - BLESS_RING_RX, 0)
  c.lineTo(cx + BLESS_RING_RX, 0)
  c.lineTo(cx + BLESS_RING_RX, foot)
  c.ellipse(cx, foot, BLESS_RING_RX, BLESS_RING_RY, 0, 0, Math.PI)
  c.closePath()
  c.fill()

  const sides = c.createLinearGradient(cx - BLESS_RING_RX, 0, cx + BLESS_RING_RX, 0)
  sides.addColorStop(0, 'transparent')
  sides.addColorStop(0.14, '#000')
  sides.addColorStop(0.86, '#000')
  sides.addColorStop(1, 'transparent')
  c.globalCompositeOperation = 'destination-in'
  c.fillStyle = sides
  c.fillRect(0, 0, w, h)
  c.globalCompositeOperation = 'source-over'

  c.beginPath()
  c.ellipse(cx, foot, BLESS_RING_RX, BLESS_RING_RY, 0, 0, Math.PI * 2)
  if (palette.fillGrad) {
    const fg = c.createLinearGradient(cx - BLESS_RING_RX, foot, cx + BLESS_RING_RX, foot)
    palette.fillGrad.forEach((col, i) => fg.addColorStop(i / (palette.fillGrad!.length - 1), col))
    c.save()
    c.globalAlpha = 0.68
    c.fillStyle = fg
    c.fill()
    c.restore()
  } else {
    c.fillStyle = palette.fill
    c.fill()
  }
  c.strokeStyle = palette.edge
  c.lineWidth = 3.5
  c.stroke()
  if (palette.ringGrad) {
    const rg = c.createLinearGradient(cx - BLESS_RING_RX, foot - BLESS_RING_RY, cx + BLESS_RING_RX, foot + BLESS_RING_RY)
    palette.ringGrad.forEach((col, i) => rg.addColorStop(i / (palette.ringGrad!.length - 1), col))
    c.strokeStyle = rg
  } else {
    c.strokeStyle = palette.ring
  }
  c.lineWidth = 2
  c.stroke()
  auraCache.set(ck, cv)
  while (auraCache.size > 6) {
    const k = auraCache.keys().next().value as string
    freeCanvas(auraCache.get(k)!)
    auraCache.delete(k)
  }
  return cv
}

/** 사기 충전 범위 그림 (최근 2장, 2026-11-30) — 판 + 여백(PAD) 크기, 바깥 번짐이 여백까지 나가도 되게 */
const zoneCache = new Map<string, HTMLCanvasElement>()
onCanvasWipe(() => freeCanvasMap(zoneCache))
/** cmds: 사기 충전을 가진 병사 칸 + 범위 r (모범병사·사령관 1 = 3×3, 총사령관 2 = 5×5 / 5렙+ 판 전체) */
function moraleZone(map: GameMap, cmds: (Cell & { r: number })[], res: number, pearl = false): HTMLCanvasElement {
  const key = `${map.id}|${cmds.map((c) => c.x + ',' + c.y + ',' + c.r).sort().join(';')}|${pearl ? 'p' : 'g'}|${res}`
  const hit = zoneCache.get(key)
  if (hit) return hit
  const W = map.width * CELL_PX + PAD * 2
  const H = map.height * CELL_PX + PAD * 2
  const cv = document.createElement('canvas')
  watchCanvas(cv)
  cv.width = Math.round(W * res)
  cv.height = Math.round(H * res)
  const c = cv.getContext('2d')!
  c.scale(res, res)
  c.translate(PAD, PAD)
  const inZ = (x: number, y: number) => x >= 0 && y >= 0 && x < map.width && y < map.height && cmds.some((m) => Math.abs(m.x - x) <= m.r && Math.abs(m.y - y) <= m.r)
  // 1) 안쪽: 총사령관이면 오로라 진주빛, 일반 지휘관이면 은은한 금빛 (범위 모양으로 자름)
  c.save()
  c.beginPath()
  for (let y = 0; y < map.height; y++) for (let x = 0; x < map.width; x++) if (inZ(x, y)) c.rect(x * CELL_PX, y * CELL_PX, CELL_PX, CELL_PX)
  c.clip()
  for (const m of cmds) {
    const cx = (m.x + 0.5) * CELL_PX
    const cy = (m.y + 0.5) * CELL_PX
    const g = c.createRadialGradient(cx, cy, CELL_PX * 0.2, cx, cy, CELL_PX * 1.75)
    if (pearl) {
      g.addColorStop(0, 'rgba(255,248,255,0.36)')
      g.addColorStop(0.6, 'rgba(222,202,255,0.18)')
      g.addColorStop(1, 'rgba(176,226,252,0.24)')
    } else {
      g.addColorStop(0, 'rgba(255,236,150,0.34)')
      g.addColorStop(0.6, 'rgba(255,214,64,0.16)')
      g.addColorStop(1, 'rgba(255,200,40,0.26)')
    }
    c.fillStyle = g
    c.fillRect(cx - CELL_PX * 2, cy - CELL_PX * 2, CELL_PX * 4, CELL_PX * 4)
  }
  c.restore()
  // 2) 테두리: 범위 밖과 맞닿는 변만 (겹친 지휘관은 하나로 이어짐)
  const edges = new Path2D()
  for (let y = 0; y < map.height; y++)
    for (let x = 0; x < map.width; x++) {
      if (!inZ(x, y)) continue
      const X = x * CELL_PX
      const Y = y * CELL_PX
      if (!inZ(x, y - 1)) (edges.moveTo(X, Y), edges.lineTo(X + CELL_PX, Y))
      if (!inZ(x, y + 1)) (edges.moveTo(X, Y + CELL_PX), edges.lineTo(X + CELL_PX, Y + CELL_PX))
      if (!inZ(x - 1, y)) (edges.moveTo(X, Y), edges.lineTo(X, Y + CELL_PX))
      if (!inZ(x + 1, y)) (edges.moveTo(X + CELL_PX, Y), edges.lineTo(X + CELL_PX, Y + CELL_PX))
    }
  c.lineCap = 'round'
  c.lineJoin = 'round'
  const strokes = pearl
    ? ([
        [14, 'rgba(205,186,255,0.20)'],
        [9, 'rgba(182,222,255,0.30)'],
        [5.5, '#6a5a96'],
        [3.5, '#f6e9ff'],
        [1.3, 'rgba(255,255,255,0.98)'],
      ] as const)
    : ([
        [14, 'rgba(255,200,40,0.16)'],
        [9, 'rgba(255,200,40,0.28)'],
        [5.5, '#a8740a'],
        [3.5, '#ffd54f'],
        [1.2, 'rgba(255,255,230,0.95)'],
      ] as const)
  for (const [w, col] of strokes) {
    c.lineWidth = w
    c.strokeStyle = col
    c.stroke(edges)
  }
  // 3) 바깥으로 튀어나온 모서리마다 반짝이 별 (빛 번짐 + 네 갈래 별)
  const star = (x: number, y: number, r: number) => {
    const g = c.createRadialGradient(x, y, 0, x, y, r * 1.9)
    g.addColorStop(0, pearl ? 'rgba(255,250,255,0.95)' : 'rgba(255,248,200,0.9)')
    g.addColorStop(1, pearl ? 'rgba(196,178,255,0)' : 'rgba(255,214,64,0)')
    c.fillStyle = g
    c.beginPath()
    c.arc(x, y, r * 1.9, 0, Math.PI * 2)
    c.fill()
    c.fillStyle = pearl ? '#ffffff' : '#fffde7'
    c.strokeStyle = pearl ? '#9c86d6' : '#e0a800'
    c.lineWidth = 1
    c.beginPath()
    c.moveTo(x, y - r)
    c.quadraticCurveTo(x, y, x + r, y)
    c.quadraticCurveTo(x, y, x, y + r)
    c.quadraticCurveTo(x, y, x - r, y)
    c.quadraticCurveTo(x, y, x, y - r)
    c.closePath()
    c.fill()
    c.stroke()
  }
  for (let y = 0; y <= map.height; y++)
    for (let x = 0; x <= map.width; x++) {
      // 이 꼭짓점을 둘러싼 네 칸 중 범위 안이 딱 1칸이면 바깥 모서리
      const n = (inZ(x - 1, y - 1) ? 1 : 0) + (inZ(x, y - 1) ? 1 : 0) + (inZ(x - 1, y) ? 1 : 0) + (inZ(x, y) ? 1 : 0)
      if (n === 1) star(x * CELL_PX, y * CELL_PX, 10)
    }
  zoneCache.set(key, cv)
  while (zoneCache.size > 2) {
    const k = zoneCache.keys().next().value as string
    freeCanvas(zoneCache.get(k)!)
    zoneCache.delete(k)
  }
  return cv
}

/** 사거리 미리 보기 그림 (최근 2장만, 2026-11-30 성능) */
const rangeCache = new Map<string, HTMLCanvasElement>()
onCanvasWipe(() => freeCanvasMap(rangeCache))
function rangeOverlay(map: GameMap, cfg: DefenseConfig, ability: UnitInstance['ability'], origin: Cell, r: number, res: number, ability2?: UnitInstance['ability2']): HTMLCanvasElement {
  const isSq = ability?.kind === 'squareRange' || ability2?.kind === 'squareRange'
  const key = `${map.id}|${origin.x},${origin.y}|${r}|${isSq ? 'sq' : ''}|${cfg.rangeShape}|${res}`
  const hit = rangeCache.get(key)
  if (hit) return hit
  const cv = document.createElement('canvas')
  watchCanvas(cv)
  cv.width = Math.round(map.width * CELL_PX * res)
  cv.height = Math.round(map.height * CELL_PX * res)
  const ctx = cv.getContext('2d')!
  ctx.scale(res, res)
  const inR = (x: number, y: number) => x >= 0 && y >= 0 && x < map.width && y < map.height && unitReaches(cfg, ability, origin, { x, y }, r, false, ability2)
  const PINK = '255,45,149'
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      if (!inR(x, y)) continue
      const path = map.tiles[y]![x] === 'path'
      ctx.fillStyle = `rgba(${PINK},${path ? 0.4 : 0.14})`
      ctx.beginPath()
      ctx.roundRect(x * CELL_PX + 2, y * CELL_PX + 2, CELL_PX - 4, CELL_PX - 4, 8)
      ctx.fill()
      if (path) {
        // 공격이 실제로 닿는 길 칸: 흰 테두리 + 분홍 테두리 (어떤 바탕에서도 보이게 두 겹)
        ctx.lineWidth = 4
        ctx.strokeStyle = 'rgba(255,255,255,0.9)'
        ctx.stroke()
        ctx.lineWidth = 2
        ctx.strokeStyle = `rgba(${PINK},1)`
        ctx.stroke()
      }
    }
  }
  // 범위 바깥선: 이웃 칸이 범위 밖인 변만 굵게 (흰 + 분홍 두 겹)
  ctx.lineCap = 'round'
  for (const [w, col] of [
    [5, 'rgba(255,255,255,0.95)'],
    [2.5, `rgba(${PINK},1)`],
  ] as const) {
    ctx.lineWidth = w
    ctx.strokeStyle = col
    ctx.beginPath()
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        if (!inR(x, y)) continue
        const X = x * CELL_PX
        const Y = y * CELL_PX
        if (!inR(x, y - 1)) (ctx.moveTo(X, Y), ctx.lineTo(X + CELL_PX, Y))
        if (!inR(x, y + 1)) (ctx.moveTo(X, Y + CELL_PX), ctx.lineTo(X + CELL_PX, Y + CELL_PX))
        if (!inR(x - 1, y)) (ctx.moveTo(X, Y), ctx.lineTo(X, Y + CELL_PX))
        if (!inR(x + 1, y)) (ctx.moveTo(X + CELL_PX, Y), ctx.lineTo(X + CELL_PX, Y + CELL_PX))
      }
    }
    ctx.stroke()
  }
  rangeCache.set(key, cv)
  while (rangeCache.size > 2) {
    const oldest = rangeCache.keys().next().value as string
    freeCanvas(rangeCache.get(oldest)!)
    rangeCache.delete(oldest)
  }
  return cv
}

/** 슬라임 기술 소품을 겹쳐 그리는 기술 (그림은 art.mjs MON_AB_PROPS → 시트 mab_<기술>) */
export const MON_AB_PROPS = ['invincible', 'scatter', 'freeze', 'banana', 'rescue'] as const
/** 천사 고리를 올릴 높이 (몸 크기 비율): 보스 왕 모자(투구 위면 더) · 투구·깃털 모자 */
function haloLift(spec: { id: string; traits: readonly string[] }): number {
  if (spec.id === 'boss') return spec.traits.includes('armor') ? 0.42 : 0.28
  return spec.traits.includes('armor') ? 0.16 : 0
}

/**
 * 슬라임 헤드셋 (2026-11-30): 머리 위를 넘는 띠 + 양쪽 귀덮개 + 바라보는 쪽 마이크.
 * 슬라임 몸(그림 96 칸 기준 폭 77 · 꼭대기 발밑에서 52 위)에 맞춘 비율. 매 프레임 선 몇 개라 가벼움
 */
export function drawHeadset(ctx: CanvasRenderingContext2D, x: number, foot: number, size: number, flip: boolean) {
  const S = size
  const dir = flip ? -1 : 1
  ctx.save()
  ctx.lineCap = 'round'
  // 띠
  ctx.strokeStyle = '#263238'
  ctx.lineWidth = Math.max(2.5, S * 0.07)
  ctx.beginPath()
  ctx.moveTo(x - S * 0.4, foot - S * 0.36)
  ctx.bezierCurveTo(x - S * 0.42, foot - S * 0.74, x + S * 0.42, foot - S * 0.74, x + S * 0.4, foot - S * 0.36)
  ctx.stroke()
  ctx.strokeStyle = '#78909c'
  ctx.lineWidth = Math.max(1, S * 0.025)
  ctx.stroke()
  // 귀덮개
  for (const sx of [-1, 1]) {
    const cx = x + sx * S * 0.41
    const cy = foot - S * 0.32
    ctx.fillStyle = '#37474f'
    ctx.strokeStyle = '#1c1f22'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.roundRect(cx - S * 0.07, cy - S * 0.11, S * 0.14, S * 0.22, S * 0.06)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = '#00e5ff'
    ctx.beginPath()
    ctx.roundRect(cx - S * 0.035 + sx * S * 0.015, cy - S * 0.06, S * 0.05, S * 0.12, S * 0.025)
    ctx.fill()
  }
  // 마이크 (바라보는 쪽 귀덮개에서 입 쪽으로)
  ctx.strokeStyle = '#263238'
  ctx.lineWidth = Math.max(1.5, S * 0.035)
  ctx.beginPath()
  ctx.moveTo(x + dir * S * 0.41, foot - S * 0.24)
  ctx.quadraticCurveTo(x + dir * S * 0.4, foot - S * 0.1, x + dir * S * 0.22, foot - S * 0.13)
  ctx.stroke()
  ctx.fillStyle = '#263238'
  ctx.beginPath()
  ctx.arc(x + dir * S * 0.2, foot - S * 0.13, S * 0.04, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
  ctx.lineWidth = 1
}

/** 몬스터마다 길 옆으로 살짝 흩어 그리기 (화면용, 계산엔 영향 없음) */
const jitter = (id: number) => ({ x: (((id * 37) % 9) - 4) * 0.035, y: (((id * 53) % 9) - 4) * 0.035 })

/**
 * 블랙홀에서 나오는 모습 (2026-11-27, 그림만 — 판정은 그대로): 첫 칸에선 블랙홀 가운데(반 칸)에서 시작해 반 속도로 나옴.
 * 좌우 흔들림(jitter)도 블랙홀에선 0 → 한 칸 지나면 원래대로
 */
const emergeT = (dist: number) => Math.min(1, Math.max(0, dist / 1000))
export function monsterScreenPos(map: GameMap, dist: number, id: number) {
  const p = positionAt(map, dist < 1000 ? 500 + dist / 2 : dist)
  const j = jitter(id)
  const e = emergeT(dist)
  return { x: (p.x + j.x * e) * CELL_PX, y: (p.y + j.y * e) * CELL_PX }
}

function monsterDrawSize(baseSize: number, dist: number, isClone: boolean) {
  return monsterSize(baseSize) * (0.25 + 0.75 * emergeT(dist)) * (isClone ? 0.85 : 1)
}

// 몸통은 스프라이트의 y=36~88. 장식이나 경로 중심 대신 몸통 중심을 겨냥한다.
const monsterBodyY = (pathY: number, size: number) => pathY + size * (0.42 + (62 - 88) / 96)
export function monsterImpactPos(map: GameMap, dist: number, id: number, baseSize: number, isClone = false) {
  const p = monsterScreenPos(map, dist, id)
  return { x: p.x, y: monsterBodyY(p.y, monsterDrawSize(baseSize, dist, isClone)) }
}

let alphabetSoldier: HTMLImageElement | undefined

/** 한 장의 공용 그림 위에 글자만 얹는다. */
function drawStructure(ctx: CanvasRenderingContext2D, c: Cell, letter: string, gres: number, picked: boolean) {
  if (!alphabetSoldier) {
    alphabetSoldier = new Image()
    alphabetSoldier.src = alphabetSoldierUrl
  }
  const cx = (c.x + 0.5) * CELL_PX
  const foot = (c.y + 0.5) * CELL_PX + UNIT_FOOT_OFFSET
  const height = CELL_PX * 0.8
  const width = height * 244 / 380
  if (picked) {
    ctx.fillStyle = '#a5d6a780'
    ctx.fillRect(c.x * CELL_PX + 3, c.y * CELL_PX + 3, CELL_PX - 6, CELL_PX - 6)
    ctx.strokeStyle = '#2e7d32'
    ctx.lineWidth = 2
    ctx.strokeRect(c.x * CELL_PX + 3, c.y * CELL_PX + 3, CELL_PX - 6, CELL_PX - 6)
    ctx.lineWidth = 1
  }
  if (alphabetSoldier.complete && alphabetSoldier.naturalWidth) ctx.drawImage(alphabetSoldier, cx - width / 2, foot - height, width, height)
  const size = signFont(letter, 14, 20)
  drawGlyph(ctx, textGlyph(letter, `bold ${size}px ` + FONT, size, '#3f3123', '#fff8e1', 1, gres), cx, foot - height * 0.29)
}

export function draw(ctx: CanvasRenderingContext2D, d: DrawInput) {
  const { map, cfg } = d
  // (판 지우기는 부르는 쪽이 캔버스 전체를 한 번 지움)
  ctx.save()
  ctx.translate(PAD, PAD)
  // 2배 데미지: 판이 살짝 흔들림
  if (!isLite() && d.anim.shakeUntil && d.now < d.anim.shakeUntil) ctx.translate(Math.sin(d.now * 0.9) * 3, Math.cos(d.now * 1.3) * 2)

  // 글자 그림 해상도 (0.5 단계)
  const gres = glyphRes(d.res)
  // 진행 중엔 sim 의 실제 자리 (날려 보내기로 옮겨질 수 있음), 준비 중엔 배치
  const onBoard: { x: number; y: number; u: UnitInstance; su: SimUnit | null }[] = []
  if (d.sim) for (const su of d.sim.units) onBoard.push({ x: su.cell.x, y: su.cell.y, u: su.inst, su })
  else
    for (const u of d.roster) {
      const c = d.placements[u.id]
      if (c) onBoard.push({ x: c.x, y: c.y, u, su: null })
    }
  const selected = d.roster.find((u) => u.id === d.selectedId) ?? null
  // 사거리 미리 보기: 선택한 캐릭을 마우스 칸(배치 중) 또는 선 자리 기준으로
  const selectedCell = selected ? (d.sim?.units.find((s) => s.inst.id === selected.id)?.cell ?? d.placements[selected.id]) : null
  const rangeOrigin = selected ? (d.hover && map.tiles[d.hover.y]?.[d.hover.x] === 'slot' && !d.sim ? d.hover : selectedCell) : null

  // 바닥: 풀밭 + 부드러운 길 (배치 중에만 배치 칸 네모·길 방향 화살표). 맵마다 한 번 그려 둔 그림을 씀
  const mode: GroundMode = d.sim ? 'play' : 'prepare'
  // 바닥 + 판 둘레 덤불 숲(여백 PAD 까지, 2026-11-30)
  ctx.drawImage(groundImage(map, mode, CELL_PX, d.res, d.theme, PAD), -PAD, -PAD, map.width * CELL_PX + PAD * 2, map.height * CELL_PX + PAD * 2)
  drawBlackHole(ctx, map, CELL_PX, d.now)

  // 총사령관 사기 충전 범위 (2026-11-30 사용자): 배치 화면에서만 주변 3×3 에 황금 테두리 + 안쪽 금빛 + 모서리 반짝이.
  // 멈춘 그림 한 장(자리가 바뀔 때만 새로) — 배치 화면은 바뀔 때만 그려서 움직이는 효과는 안 넣음(성능). 총사령관을 옮기는 중이면 마우스 칸 기준
  if (!d.sim) {
    const cmds: (Cell & { r: number })[] = []
    let hasLegend = false
    for (const b of onBoard)
      if (isCommander(cfg, b.u) && !(selected && b.u.id === selected.id && rangeOrigin && rangeOrigin !== selectedCell)) {
        cmds.push({ x: b.x, y: b.y, r: moraleRadiusOf(b.u) })
        if (b.u.rank === 'legend') hasLegend = true
      }
    if (selected && rangeOrigin && rangeOrigin !== selectedCell && isCommander(cfg, selected)) {
      cmds.push({ ...rangeOrigin, r: moraleRadiusOf(selected) })
      if (selected.rank === 'legend') hasLegend = true
    }
    if (cmds.length) ctx.drawImage(moraleZone(map, cmds, Math.max(1, Math.min(4, Math.ceil(d.res * 2) / 2)), hasLegend), -PAD, -PAD, map.width * CELL_PX + PAD * 2, map.height * CELL_PX + PAD * 2)
  }

  // 사거리 미리 보기 (2026-11-28): 풀밭·얼음 어디서나 튀는 진한 분홍 — 공격 닿는 길 칸은 진하게 채우고 테두리, 범위 바깥선은 굵게, 천천히 숨쉬기
  if (rangeOrigin && selected) {
    // 2026-11-30 성능: 칸마다 따로 그리던 것을 한 장으로 그려 두고(자리·사거리가 바뀔 때만 새로) 숨쉬기는 투명도로
    const pulse = 0.85 + 0.15 * Math.sin(d.now / 260)
    // 사거리 = 실제로 쓰이는 값 (2026-11-30 사용자): 진행 중엔 엔진의 지금 능력치(사기 충전 · 아군 레벨업 · 봉인 반영),
    // 배치 중엔 기본 사거리 + 그 자리에서 사기 충전을 받으면 +1 (총사령관 자신은 늘 받음, 옮기는 중이면 옛 자리는 빼고 셈)
    const su = d.sim?.units.find((x) => x.inst.id === selected.id)
    const r = su && d.sim ? unitStatsNow(d.sim, su).range : baseStats(cfg, selected).range + (heavyStrikeOf(selected) ? 0 : Math.min(2, prepMorale(cfg, d.roster, d.placements, selected, rangeOrigin)))
    const ov = rangeOverlay(map, cfg, selected.ability, rangeOrigin, r, Math.max(1, Math.min(4, Math.ceil(d.res * 2) / 2)), selected.ability2)
    ctx.globalAlpha = pulse
    ctx.drawImage(ov, 0, 0, map.width * CELL_PX, map.height * CELL_PX)
    ctx.globalAlpha = 1
  }

  // 판에 놓인 구조물 (2026-12-15): 배치 칸을 차지 · 글자만
  const placedStructures = (d.structures ?? []).filter((st) => d.placements[st.id])
  const selectedStructure = d.sim ? null : (d.structures?.find((st) => st.id === d.selectedId) ?? null)
  if (!d.sim && (selected || selectedStructure)) {
    // 배치 안내는 캐시된 바닥 위에 현재 선택으로만 그린다. (구조물은 인원 밖이라 늘 빈칸에 놓을 수 있음)
    const selectedCell = selected ? (d.placements[selected.id] ?? null) : selectedStructure ? (d.placements[selectedStructure.id] ?? null) : null
    const canUseEmpty = selectedCell || !selected || deployCount(d.roster, [...Object.keys(d.placements), selected.id]) <= cfg.maxDeploy
    const occupied = new Set([...onBoard.map(({ x, y }) => y * map.width + x), ...placedStructures.map((st) => d.placements[st.id]!.y * map.width + d.placements[st.id]!.x)])
    const inset = 6
    const edge = CELL_PX - inset * 2
    if (canUseEmpty) {
      ctx.beginPath()
      map.tiles.forEach((row, y) => row.forEach((tile, x) => {
        if (tile === 'slot' && !occupied.has(y * map.width + x)) {
          ctx.roundRect(x * CELL_PX + inset, y * CELL_PX + inset, edge, edge, 8)
        }
      }))
      ctx.fillStyle = 'rgba(143,224,186,0.24)'
      ctx.strokeStyle = '#75b89a'
      ctx.lineWidth = 1.5
      ctx.fill()
      ctx.stroke()
    }
    if (selectedCell) {
      ctx.beginPath()
      ctx.roundRect(selectedCell.x * CELL_PX + inset, selectedCell.y * CELL_PX + inset, edge, edge, 8)
      ctx.fillStyle = 'rgba(143,224,186,0.38)'
      ctx.strokeStyle = '#379b72'
      ctx.lineWidth = 3.5
      ctx.fill()
      ctx.stroke()
    }
    ctx.lineWidth = 1
  }

  // 진행 중엔 판 위 자리(더 날려 보내기로 바뀔 수 있음, 2026-12-20), 배치 화면은 배치 자리
  const structureCell = (id: string) => {
    const k = d.sim ? d.sim.structureIds.indexOf(id) : -1
    return k >= 0 ? d.sim!.structureCells[k]! : d.placements[id]!
  }
  for (const st of placedStructures) drawStructure(ctx, structureCell(st.id), st.letter, gres, !d.sim && st.id === d.selectedId)

  // 장애물: 윤형 철조망(피해) · 공사중(감속) · 지뢰(2026-12-19)
  for (const o of d.sim?.obstacles ?? []) {
    const c = map.path[o.index]!
    const spriteId = o.kind === 'damage' ? 'map_obstacle' : o.kind === 'mine' ? 'map_mine' : 'map_construction'
    drawSprite(ctx, spriteId, 'idle', 0, (c.x + 0.5) * CELL_PX, (c.y + 0.66) * CELL_PX, CELL_PX)
  }

  // 위험지역 (2026-12-01 spec 23): 칸에 붉은 경고 바닥(테두리가 천천히 깜빡) + 노란 삼각 표지판(느낌표). 그 칸의 슬라임은 무조건 맞음
  for (const di of d.sim?.dangers ?? []) {
    const c = map.path[di]!
    const x0 = c.x * CELL_PX + 5
    const y0 = c.y * CELL_PX + 5
    const w = CELL_PX - 10
    const blink = 0.55 + 0.45 * Math.sin(d.now / 260)
    ctx.fillStyle = 'rgba(229,57,53,0.18)'
    ctx.beginPath()
    ctx.roundRect(x0, y0, w, w, 8)
    ctx.fill()
    ctx.globalAlpha = blink
    ctx.strokeStyle = '#e53935'
    ctx.lineWidth = 2.5
    ctx.setLineDash([7, 5])
    ctx.stroke()
    ctx.setLineDash([])
    ctx.globalAlpha = 1
    // 표지판: 칸 가운데 위쪽에 기둥 + 노란 삼각형 + 느낌표
    const sx = (c.x + 0.5) * CELL_PX
    const sy = (c.y + 0.42) * CELL_PX
    const sz = CELL_PX * 0.2
    ctx.strokeStyle = '#5d4037'
    ctx.lineWidth = 2.5
    ctx.beginPath()
    ctx.moveTo(sx, sy)
    ctx.lineTo(sx, sy + sz * 1.6)
    ctx.stroke()
    ctx.fillStyle = '#fdd835'
    ctx.strokeStyle = '#3e2723'
    ctx.lineWidth = 1.8
    ctx.lineJoin = 'round'
    ctx.beginPath()
    ctx.moveTo(sx, sy - sz)
    ctx.lineTo(sx + sz * 1.05, sy + sz * 0.75)
    ctx.lineTo(sx - sz * 1.05, sy + sz * 0.75)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
    ctx.strokeStyle = '#212121'
    ctx.lineWidth = 2.4
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(sx, sy - sz * 0.45)
    ctx.lineTo(sx, sy + sz * 0.2)
    ctx.stroke()
    ctx.fillStyle = '#212121'
    ctx.beginPath()
    ctx.arc(sx, sy + sz * 0.48, 1.6, 0, Math.PI * 2)
    ctx.fill()
    ctx.lineCap = 'butt'
    ctx.lineJoin = 'miter'
  }
  ctx.lineWidth = 1

  // 검문 가로대는 검문 칸에 정적 스프라이트로 그린다.
  for (const ci of d.sim?.checkpoints ?? []) {
    const c = map.path[ci]!
    drawSprite(ctx, 'map_checkpoint', 'idle', 0, (c.x + 0.5) * CELL_PX, (c.y + 0.66) * CELL_PX, CELL_PX)
  }

  // 바나나 껍질은 길 위에 놓이는 정적 스프라이트로 그림.
  for (const bi of d.sim?.bananas ?? []) {
    const c = map.path[bi]!
    drawSprite(ctx, 'map_banana_peel', 'idle', 0, (c.x + 0.5) * CELL_PX, (c.y + 0.55) * CELL_PX, CELL_PX)
  }
  ctx.lineWidth = 1

  // 차원이동 통로 (2026-11-29): 입구·출구 칸에 보라 소용돌이, 입구 → 출구 점선
  for (const pt of d.sim?.portals ?? []) {
    const a = map.path[pt.from]!
    const b = map.path[pt.to]!
    const ax = (a.x + 0.5) * CELL_PX
    const ay = (a.y + 0.5) * CELL_PX
    const bx = (b.x + 0.5) * CELL_PX
    const by = (b.y + 0.5) * CELL_PX
    ctx.save()
    ctx.setLineDash([4, 6])
    ctx.lineDashOffset = -d.now / 40
    ctx.strokeStyle = 'rgba(206,147,216,0.8)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(ax, ay)
    ctx.lineTo(bx, by)
    ctx.stroke()
    ctx.restore()
    portalSwirl(ctx, ax, ay, d.now, false)
    portalSwirl(ctx, bx, by, d.now, true)
  }

  // 안전공간 (2026-11-30): 칸에 반투명 초록 방패 돔 + 테두리
  for (const at of d.sim?.safeZones ?? []) {
    const c = map.path[at]!
    const x = c.x * CELL_PX
    const y = c.y * CELL_PX
    const pulse = 0.85 + 0.15 * Math.sin(d.now / 400 + at)
    ctx.fillStyle = `rgba(102,187,106,${0.28 * pulse})`
    ctx.strokeStyle = `rgba(46,125,50,${0.9 * pulse})`
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.roundRect(x + 3, y + 3, CELL_PX - 6, CELL_PX - 6, 12)
    ctx.fill()
    ctx.stroke()
    ctx.lineWidth = 1
    drawGlyph(ctx, textGlyph('⛨', 'bold 18px ' + FONT, 18, '#ffffff', 'rgba(27,94,32,0.9)', 3, gres), x + CELL_PX - 12, y + 12)
  }

  // 마우스 칸 (배치 중)
  if (d.hover && !d.sim && map.tiles[d.hover.y]?.[d.hover.x] === 'slot') {
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = 2.5
    ctx.beginPath()
    ctx.roundRect(d.hover.x * CELL_PX + 3, d.hover.y * CELL_PX + 3, CELL_PX - 6, CELL_PX - 6, 8)
    ctx.stroke()
    ctx.lineWidth = 1
  }

  // 캐릭 (스프라이트: 기본 idle, 공격하면 attack, 얼면 frozen)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  let idx = 0
  // 칸보다 크게 그려도 되게(넘침 허용): 위쪽 칸부터 그려서 아래 칸 캐릭이 앞에 보이게
  const levelScale = unitLevelScale(d.sim)
  onBoard.sort((a, b) => a.y - b.y || a.x - b.x)
  const sim = d.sim
  const sources = sim
    ? sim.units.filter((u) => u.commander && sim.tick >= u.sealedUntil).map((u) => ({ cell: u.cell, unit: u.inst }))
    : onBoard.filter(({ u }) => isCommander(cfg, u)).map(({ x, y, u }) => ({ cell: { x, y }, unit: u }))
  // 같은 세기의 버프가 겹치면 높은 계급의 색을 표시한다.
  const blessed = onBoard.map((cell) => {
    let rank: AuraRank | undefined
    let bonus = 0
    for (const source of sources) {
      if (!inRange(source.cell, cell, moraleRadiusOf(source.unit), 'square')) continue
      const next = source.unit.rank ?? 'commander'
      const strength = moraleOf(source.unit)
      if (!rank || strength > bonus || (strength === bonus && AURA_PRIORITY[next] > AURA_PRIORITY[rank])) {
        rank = next
        bonus = strength
      }
    }
    return rank
  })
  for (let i = 0; i < onBoard.length; i++) {
    const aura = blessed[i]
    if (!aura) continue
    const { x, y } = onBoard[i]!
    const cx = (x + 0.5) * CELL_PX
    const foot = (y + 0.5) * CELL_PX + UNIT_FOOT_OFFSET
    ctx.globalAlpha = 0.95 + 0.05 * Math.sin(d.now / 520 + x * 1.7 + y)
    ctx.drawImage(blessAura(d.res, aura), cx - BLESS_WIDTH / 2, foot - BLESS_FOOT_Y, BLESS_WIDTH, BLESS_HEIGHT)
  }
  ctx.globalAlpha = 1
  let bi = 0
  for (const { x, y, u, su } of onBoard) {
    const cx = (x + 0.5) * CELL_PX
    const cy = (y + 0.5) * CELL_PX
    const look = unitLook(cfg, u)
    const aura = blessed[bi++]
    const frozen = !!(su && d.sim && d.sim.tick < su.frozenUntil)
    const weakened = !!(su && d.sim && d.sim.tick < su.weakenedUntil)
    const sealed = !!(su && d.sim && d.sim.tick < su.sealedUntil)
    const frenzy = !!(su && d.sim && d.sim.tick < su.frenzyUntil)
    const agiCopy = !!(su && d.sim && d.sim.tick < su.agiCopyUntil)
    const agiStolen = !!(su && d.sim && d.sim.tick < su.agiStolenUntil)
    if (agiCopy) {
      // 민첩 복사: 발밑 하늘색 고리
      ctx.strokeStyle = 'rgba(77,208,225,0.95)'
      ctx.fillStyle = 'rgba(77,208,225,0.18)'
      ctx.lineWidth = 2.5
      ctx.beginPath()
      ctx.ellipse(cx, cy + CELL_PX * 0.4, CELL_PX * 0.38, CELL_PX * 0.13, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
      ctx.lineWidth = 1
    }
    if (frenzy) {
      // 광폭화: 발밑 빨간 불꽃 고리 (깜빡임)
      const pulse = 0.55 + 0.45 * Math.sin(d.now / 70)
      ctx.fillStyle = `rgba(255,82,34,${0.25 + 0.2 * pulse})`
      ctx.strokeStyle = `rgba(255,145,0,${0.6 + 0.4 * pulse})`
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.ellipse(cx, cy + CELL_PX * 0.38, CELL_PX * 0.42, CELL_PX * 0.15, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
      ctx.lineWidth = 1
    }
    if (d.sim && u.id === d.selectedId) {
      ctx.fillStyle = 'rgba(255,245,157,0.35)'
      ctx.strokeStyle = '#fff59d'
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.ellipse(cx, cy + CELL_PX * 0.36, CELL_PX * 0.36, CELL_PX * 0.12, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
      ctx.lineWidth = 1
    }
    const attack = d.anim.unitAttackAt.get(u.id)
    const atkRaw = attack ? d.anim.clock - attack.at : Infinity
    // 손선풍기(넉백)는 팔을 내민 자세로 holdMs 동안 멈춰 있음
    const heldFrom = unitThrow.atMs + 1
    const atkT = attack?.holdMs && atkRaw > heldFrom ? Math.max(heldFrom, atkRaw - attack.holdMs) : atkRaw
    // 배치 화면(판이 안 돎)은 항상 기본 모습 — 직전 판의 공격 기록이 남아 공격 자세로 멈춰 있던 것 (2026-11-30)
    const motion = !d.sim ? 'idle' : frozen ? 'frozen' : attack && atkT < motionDuration(look.body, attack.motion) ? attack.motion : 'idle'
    // 배치 화면(판이 아직 안 돎)은 모두 기본 모습(첫 프레임) — 병사마다 다른 순간에 멈춰 있지 않게 (2026-11-30)
    const t = !d.sim ? 0 : (motion === 'attack' || motion === 'throw' || motion === 'balloonThrow') ? atkT : d.anim.clock + idx * 377
    idx++
    // 몸(헬멧 색 = 능력치 등급) + 손 도구(특수능력). 얼었을 땐 도구를 얼음 뒤에
    const foot = cy + UNIT_FOOT_OFFSET
    // 아군 전체 레벨업 중엔 캐릭이 커짐: +1 = 1.1배 · +2 = 1.2배 · +3 = 1.3배 (여러 개면 가장 높은 것) — 글자 대신 (2026-11-27)
    // 전설은 1.2배 (2026-12-01 사용자)
    const size = unitDrawSize(u, levelScale)
    // 유리 가면과 기본 물풍선은 빙결 중에도 얼음 앞에서 보이게 한다.
    const reference = usesRainbowReference(look.body)
    const bakedBalloon = motion === rainbowBalloonThrow.motion
    const frame = Math.floor(t * rainbowBalloonThrow.fps / 1000)
    const middleFrame = bakedBalloon && frame > 0 && frame <= rainbowBalloonThrow.releaseFrame
    const verticalThrow = middleFrame ? attack?.verticalThrow : undefined
    const facesRight = !!attack?.facesRight && (motion === 'throw' || middleFrame)
    // 세로 두 방향의 가운데 3컷만 한 줄에 넣고, 첫 정면과 복귀 프레임은 기존 줄에서 읽는다.
    const bodyMotion = verticalThrow ? rainbowBalloonThrow.verticalMotion : motion
    const bodyTime = verticalThrow
      ? (frame - 0.5 + (verticalThrow === 'up' ? rainbowBalloonThrow.releaseFrame : 0)) * 1000 / rainbowBalloonThrow.fps
      : t
    if (facesRight) {
      ctx.save()
      ctx.translate(2 * cx, 0)
      ctx.scale(-1, 1)
    }
    const toolBehindIce = frozen && !reference && !look.tool.startsWith('tool_water_') && look.tool !== 'tool_ghost'
    if (toolBehindIce && look.tool) drawHeldTool(ctx, look.tool, motion, t, cx, foot, size, reference)
    // 하얗게 만들기 (2026-12-23): 걸린 동안 하얀 병사 몸으로 (물풍선 던지는 동작은 그 몸에만 있어 던질 때만 원래 몸)
    const whitened = !!(su && d.sim && d.sim.tick < su.whiteUntil)
    const bodySprite = frozen ? look.frozenBody : whitened && !bakedBalloon ? 'unit_t1' : look.body
    // 깍두기(spec 24): 몸만 반투명 (소품 유리 가면은 그대로, 얼었을 땐 얼음이 보이게 그대로) — 불투명도 0.6 은 GPT 시안 추천값
    const ghost = (u.ability?.kind === 'ghost' || u.ability2?.kind === 'ghost') && !frozen
    if (ghost) ctx.globalAlpha = GHOST_BODY_ALPHA
    const drawn = drawSprite(ctx, bodySprite, bodyMotion, bodyTime, cx, foot, size)
    if (ghost) ctx.globalAlpha = 1
    if (!bakedBalloon && !toolBehindIce && look.tool && drawn) drawHeldTool(ctx, look.tool, motion, t, cx, foot, size, reference)
    if (facesRight) ctx.restore()
    if (aura && drawn && !isLite()) {
      // 둥근 빛 알갱이가 서로 다른 속도로 떠오르며 밝아졌다 옅어진다.
      const palette = AURA_COLORS[aura]
      const cols = palette.sparkles ?? [palette.ring]
      for (let k = 0; k < BLESS_SPARKLES.length; k++) {
        const p = BLESS_SPARKLES[k]!
        const t = (d.now / (2250 + k * 360) + k / BLESS_SPARKLES.length + x * 0.21 + y * 0.37) % 1
        const fade = Math.sin(t * Math.PI)
        const sx = cx + p.x * BLESS_RING_RX + p.x * t * 4 + Math.sin(t * Math.PI * 2) * 2
        const sy = foot + p.y * BLESS_RING_RY - t * CELL_PX * p.rise
        const glow = glowGlyph(cols[k % cols.length]!, 4, gres)
        ctx.globalAlpha = fade * 0.92
        drawGlyph(ctx, glow, sx, sy, (k === 2 ? 0.56 : 0.79) + fade * 0.25)
      }
      ctx.globalAlpha = 1
    }
    // 그림을 준비하는 잠깐은 그냥 안 그림 (곧 나옴). 그림 자체가 없거나 1.5초 넘게 못 그리면 동그라미로 대신 (병사가 안 보이는 일 없게, 2026-11-30)
    if (!drawn && (spriteMissing(bodySprite) || spriteWaitMs(bodySprite) > 1500)) {
      ctx.fillStyle = look.color
      ctx.beginPath()
      ctx.arc(cx, cy, CELL_PX * 0.4, 0, Math.PI * 2)
      ctx.fill()
      if (frozen) {
        ctx.fillStyle = 'rgba(129,212,250,0.6)'
        ctx.fillRect(x * CELL_PX + 3, y * CELL_PX + 3, CELL_PX - 6, CELL_PX - 6)
      }
    }
    if (sealed) {
      // 봉인: 사슬 자물쇠 (특수능력·닌자·장군 효과 꺼짐)
      // 그려 둔 그림으로 (그림 글자는 매 프레임 그리면 특히 무거움, 2026-11-30)
      drawGlyph(ctx, textGlyph('🔒', '16px serif', 16, '#000', null, 0, gres), cx + CELL_PX * 0.32, cy - CELL_PX * 0.36)
    }
    if (agiStolen) {
      // 몬스터에게 민첩을 빼앗김: 민첩 1
      drawGlyph(ctx, textGlyph('명중 1', 'bold 11px ' + FONT, 11, '#80cbc4', '#000', 3, gres), cx, cy + CELL_PX * 0.5)
    }
    if (whitened) {
      drawGlyph(ctx, textGlyph('하얘짐', 'bold 11px ' + FONT, 11, '#ffffff', '#455a64', 3, gres), cx, cy - CELL_PX * 0.52)
    }
    if (weakened) {
      // 약화: 보라 아래 화살표
      drawGlyph(ctx, textGlyph('↓', 'bold 14px ' + FONT, 14, '#b388ff', '#000', 3, gres), cx - CELL_PX * 0.36, cy - CELL_PX * 0.34)
    }
  }

  // 죽는 몬스터 (die 모션 한 번)
  // 배치 화면에선 안 그림 (직전 판에 쓰러진 슬라임이 출발지 등에 남아 보이던 것, 2026-11-30)
  for (const c of d.sim ? d.anim.corpses : []) {
    const size = monsterSize(c.size)
    drawSprite(ctx, facing(c.sprite, c.flip), 'die', d.anim.clock - c.at, c.x, c.y + size * 0.42, size, c.flip)
  }

  const impactCenters = new Map<number, { x: number; y: number }>()
  const tracksImpact = d.fx.some((f) => f.targetMonsterId !== undefined || f.lockMonsterId !== undefined)
  // 몬스터 (직전 틱 ~ 현재 틱 사이를 보간). 뒤에 있는 것부터
  if (d.sim) {
    // 표적 특수능력이 찍은 슬라임 id (2026-11-29)
    const marked = new Set<number>()
    for (const su of d.sim.units) if (su.markId) marked.add(su.markId)
    const ms = [...d.sim.monsters].sort((a, b) => a.dist - b.dist)
    for (const m of ms) {
      const dist = m.prevDist + (m.dist - m.prevDist) * d.alpha
      const p = monsterScreenPos(map, dist, m.id)
      const t = m.spec
      // 블랙홀에서 나오며 작게 → 원래 크기
      // 분열로 나온 쪽은 조금 작게 (2026-11-28)
      // 거대화 (2026-12-04): 2초 동안 GIANT_MUL_BP 배 — 앞뒤 GIANT_RAMP_TICKS 동안 부드럽게 커지고 줄어듦
      const size = monsterDrawSize(t.size, dist, !!m.isClone) * giantScale(d.sim, m.giantUntil, d.alpha)
      if (tracksImpact) impactCenters.set(m.id, { x: p.x, y: monsterBodyY(p.y, size) })
      // 최면 중엔 뒤로 걸으니 반대쪽을 봄
      const flip = monsterFacesLeft(map, dist, m.id, d.anim.monsterFlip) !== m.hypnoLeft > 0
      const stunned = d.sim.tick < m.stunnedUntil
      const hitAt = d.anim.monsterHitAt.get(m.id)
      const hitT = hitAt === undefined ? Infinity : d.anim.clock - hitAt
      const push = knockPose(d.anim, map, m.id, dist)
      // 밀리는 동안은 눈을 질끈 감은 맞은 표정 (하얗게 번쩍이는 첫 프레임은 빼고)
      const motion = stunned ? 'stun' : push?.wince || hitT < motionDuration(monsterSprite(m.spec), 'hit') ? 'hit' : 'walk'
      const mt = motion === 'hit' ? (push?.wince ? 100 : hitT) : d.anim.clock + m.id * 137
      const foot = p.y + size * 0.42
      if (push) {
        drawSkid(ctx, map, m.id, push, dist, size)
        ctx.save()
        ctx.translate(p.x, foot - push.hop * size)
        ctx.transform(1 + push.squash, 0, -push.lean, 1 - push.squash, 0, 0)
        ctx.translate(-p.x, -foot)
      }
      if (d.sim.tick < m.giantUntil) {
        ctx.fillStyle = 'rgba(134,57,39,0.25)'
        ctx.strokeStyle = 'rgba(223,109,71,0.65)'
        ctx.lineWidth = 1.4
        ctx.beginPath()
        ctx.ellipse(p.x, foot + 1, size * 0.48, size * 0.13, 0, 0, Math.PI * 2)
        ctx.fill()
        ctx.stroke()
        ctx.lineWidth = 1
      }
      if (d.sim.tick < m.chillUntil) {
        // 감속 중에는 이동 방향 뒤쪽 발밑에 작은 서리 조각을 남긴다.
        const back = flip ? 1 : -1
        const x = p.x + back * size * 0.36
        const y = foot + 2
        const chip = Math.max(2, size * 0.075)
        ctx.beginPath()
        ctx.moveTo(x, y - chip)
        ctx.lineTo(x + chip, y)
        ctx.lineTo(x, y + chip)
        ctx.lineTo(x - chip, y)
        ctx.closePath()
        const trailX = x + back * chip * 2
        ctx.moveTo(trailX, y - chip * 1.6)
        ctx.lineTo(trailX + chip * 0.65, y - chip)
        ctx.lineTo(trailX, y - chip * 0.4)
        ctx.lineTo(trailX - chip * 0.65, y - chip)
        ctx.closePath()
        ctx.fillStyle = '#c9effd'
        ctx.strokeStyle = '#437fa9'
        ctx.lineWidth = 1
        ctx.fill()
        ctx.stroke()
      }
      if (d.sim.tick < m.invincibleUntil) {
        // 무적: 금색 원
        ctx.strokeStyle = '#ffd54f'
        ctx.lineWidth = 2.5
        ctx.beginPath()
        ctx.arc(p.x, foot - size * 0.42, size * 0.5, 0, Math.PI * 2)
        ctx.stroke()
        ctx.lineWidth = 1
      }
      if (d.sim.tick < m.hasteUntil) {
        // 질주: 뒤쪽 주황 줄
        ctx.strokeStyle = '#ffab40'
        ctx.lineWidth = 2
        const back = flip ? 1 : -1
        for (const dy of [-0.2, 0, 0.2]) {
          ctx.beginPath()
          ctx.moveTo(p.x + back * size * 0.35, foot - size * (0.42 + dy))
          ctx.lineTo(p.x + back * size * 0.6, foot - size * (0.42 + dy))
          ctx.stroke()
        }
        ctx.lineWidth = 1
      }
      if (d.sim.tick < m.armorUpUntil) {
        // 단단해지기: 발밑 회색 방패 고리
        ctx.strokeStyle = '#eceff1'
        ctx.lineWidth = 3
        ctx.beginPath()
        ctx.ellipse(p.x, foot - 2, size * 0.42, size * 0.14, 0, 0, Math.PI * 2)
        ctx.stroke()
        ctx.lineWidth = 1
      }
      if (d.sim.tick < m.absorbUntil) {
        // 흡수: 초록 고리가 안으로 빨려 들어감
        const q = (d.now / 400) % 1
        ctx.strokeStyle = `rgba(105,240,174,${0.4 + 0.6 * q})`
        ctx.lineWidth = 3
        ctx.beginPath()
        ctx.arc(p.x, foot - size * 0.42, size * (0.75 - 0.3 * q), 0, Math.PI * 2)
        ctx.stroke()
        ctx.lineWidth = 1
      }
      // 맹독 (2026-11-28): 몸 위쪽부터 보라로 물듦 (아래는 원래 색), 뽀글 방울은 아래에서
      const spriteId = facing(monsterSprite(m.spec), flip)
      const drawn = m.poisonDmg > 0 ? drawSpriteTinted(ctx, spriteId, motion, mt, p.x, foot, size, flip, POISON_TINT) : drawSprite(ctx, spriteId, motion, mt, p.x, foot, size, flip)
      // 슬라임 기술 소품 (2026-11-30): 무적 = 천사 고리 · 날려 보내기 = 부채 · 얼리기 = 눈꽃 삔 (몸과 같은 모션으로 겹쳐 그림)
      if (drawn)
        for (const k of MON_AB_PROPS) {
          if (!t.abilities.includes(k)) continue
          // 천사 고리는 머리 위라 투구·모자·왕 모자를 쓰면 그만큼 위로
          const up = k === 'invincible' ? haloLift(t) * size
            : k === 'banana' ? (headTop(t) - 0.57) * size : 0
          drawSprite(ctx, `mab_${k}`, motion, mt, p.x, foot - up, size, flip)
        }
      if (d.sim.rescue?.source === m) {
        ctx.beginPath()
        ctx.ellipse(p.x, foot, size * 0.53, size * 0.17, 0, 0, Math.PI * 2)
        ctx.strokeStyle = '#7affbd'
        ctx.lineWidth = 1.8
        ctx.stroke()
        ctx.lineWidth = 1
      }
      // 헤드셋 슬라임 (2026-11-30): 자장가 면역이 눈에 보이게 머리에 헤드셋
      if (t.abilities.includes('headset')) drawHeadset(ctx, p.x, foot, size, flip)
      // 사이렌 경광등 (2026-11-30 사용자: 체력 막대 위에 떠 있으면 혹 같음 → 머리 위에 올려 둠). 몸·모자 다음에 그려서 머리에 얹힌 모양
      if (t.abilities.includes('siren')) drawSirenLamp(ctx, p.x, foot - headTop(t) * size, size, d.sim.tick < m.sirenUntil, d.now)
      if (push) ctx.restore()
      if (d.sim.tick < m.iceUntil) {
        // 빙결: 반투명 얼음 덩어리 + 반짝 줄
        const w = size * 0.8
        const h = size * 0.85
        const x0 = p.x - w / 2
        const y0 = foot - h
        ctx.fillStyle = 'rgba(179,229,252,0.55)'
        ctx.strokeStyle = '#e1f5fe'
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.roundRect(x0, y0, w, h, size * 0.12)
        ctx.fill()
        ctx.stroke()
        ctx.strokeStyle = 'rgba(255,255,255,0.9)'
        ctx.beginPath()
        ctx.moveTo(x0 + w * 0.18, y0 + h * 0.2)
        ctx.lineTo(x0 + w * 0.38, y0 + h * 0.08)
        ctx.moveTo(x0 + w * 0.2, y0 + h * 0.38)
        ctx.lineTo(x0 + w * 0.5, y0 + h * 0.16)
        ctx.stroke()
        ctx.lineWidth = 1
      }
      if (d.sim.tick < m.sleepUntil) {
        // 자장가: Z 가 올라가며 커짐 (글자 그림 하나를 크기만 바꿔 그림)
        const z = textGlyph('Z', 'bold 16px ' + FONT, 16, '#b3e5fc', 'rgba(0,0,0,0.5)', 3, gres)
        for (let k = 0; k < 2; k++) {
          const q = (d.now / 800 + k / 2 + m.id * 0.13) % 1
          ctx.globalAlpha = 1 - q
          drawGlyph(ctx, z, p.x + size * (0.2 + 0.25 * q), foot - size * (0.9 + 0.4 * q), (size * (0.22 + 0.16 * q)) / 16)
        }
        ctx.globalAlpha = 1
      }
      if (d.sim.tick < m.stolenUntil && m.stolenAgi > 0) {
        // 민첩 빼앗기: 머리 옆 청록 ⇄
        // 글자 그림은 16px 한 벌만 만들고 크기는 그릴 때 맞춤 (2026-12-01 성능: 등장 확대 중 크기가 매 프레임 달라 새 그림이 계속 생기던 것)
        const arrows = textGlyph('⇄', 'bold 16px ' + FONT, 16, '#4db6ac', 'rgba(0,0,0,0.55)', 3, gres)
        drawGlyph(ctx, arrows, p.x - size * 0.42, foot - size * 0.78, (size * 0.28) / 16)
      }
      if (m.hypnoLeft > 0) {
        // 최면: 머리 위에 물음표가 계속 퐁퐁 (세 개가 번갈아 올라가며 흐려짐)
        const qm = textGlyph('?', 'bold 18px ' + FONT, 18, '#e1bee7', 'rgba(0,0,0,0.55)', 3, gres)
        for (let k = 0; k < 3; k++) {
          const t = ((d.now / 900 + k / 3 + m.id * 0.17) % 1)
          ctx.globalAlpha = 1 - t
          drawGlyph(ctx, qm, p.x + (k - 1) * size * 0.28 + Math.sin(d.now / 200 + k) * 2, foot - size * (0.95 + t * 0.45), (size * (0.32 + 0.1 * (1 - t))) / 18)
        }
        ctx.globalAlpha = 1
      }
      if (m.poisonDmg > 0 && !isLite()) {
        // 맹독: 위로 올라가는 보라 방울 (최적화 모드면 몸 색만) (몸 색은 위에서 그라데이션, 발밑 타원은 없앰)
        const ph = (d.anim.clock / 600 + m.id * 0.37) % 1
        ctx.fillStyle = 'rgba(186,104,200,0.85)'
        for (let k = 0; k < 3; k++) {
          const q = (ph + k / 3) % 1
          ctx.beginPath()
          ctx.arc(p.x + (k - 1) * size * 0.18, foot - size * (0.55 + q * 0.45), 2 + (1 - q) * 2, 0, Math.PI * 2)
          ctx.fill()
        }
      }
      if (!drawn) {
        ctx.fillStyle = t.color
        ctx.strokeStyle = '#000'
        ctx.beginPath()
        ctx.arc(p.x, p.y, t.size * CELL_PX, 0, Math.PI * 2)
        ctx.fill()
        ctx.stroke()
      }
      if (marked.has(m.id)) {
        // 표적: 빨간 조준 고리 + 십자 (천천히 돎)
        const cy = foot - size * 0.42
        const r = size * 0.55
        ctx.save()
        ctx.translate(p.x, cy)
        ctx.rotate(d.now / 900)
        ctx.strokeStyle = '#ff1744'
        ctx.lineWidth = 2.2
        ctx.beginPath()
        ctx.arc(0, 0, r, 0, Math.PI * 2)
        ctx.stroke()
        ctx.beginPath()
        for (let k = 0; k < 4; k++) {
          const a = (k * Math.PI) / 2
          ctx.moveTo(Math.cos(a) * r * 0.7, Math.sin(a) * r * 0.7)
          ctx.lineTo(Math.cos(a) * r * 1.25, Math.sin(a) * r * 1.25)
        }
        ctx.stroke()
        ctx.restore()
        ctx.lineWidth = 1
      }
      // 체력 막대 + 몬스터 능력 표시
      // 경광등을 머리에 단 슬라임은 체력 막대를 경광등 위로 (2026-11-30)
      const top = t.abilities.includes('siren') ? Math.min(foot - size * 0.82, foot - (headTop(t) + SIREN_H) * size - 6) : foot - size * 0.82
      const bw = Math.max(18, size * 0.6)
      ctx.fillStyle = '#000'
      ctx.fillRect(p.x - bw / 2, top, bw, 4)
      ctx.fillStyle = m.hp / m.maxHp > 0.5 ? '#66bb6a' : m.hp / m.maxHp > 0.25 ? '#ffca28' : '#ef5350'
      ctx.fillRect(p.x - bw / 2, top, (bw * Math.max(0, m.hp)) / m.maxHp, 4)
      if (t.abilities.length) {
        // 능력 표시 = 도감과 같은 색 동그라미 + 흰 기호 (2026-11-28), 체력 막대 오른쪽에 나란히
        // 2026-11-30 성능: 동그라미를 기술마다 한 번 그려 둔 그림으로 (예전엔 매 프레임 글자를 그림)
        const r = 5.5
        for (let i = 0; i < t.abilities.length; i++) {
          const a = t.abilities[i]!
          drawGlyph(ctx, badgeGlyph(monsterAbilityIcon(a), MON_AB_COLOR[a], r, BADGE_FONT, gres), p.x + bw / 2 + 3 + r + i * (r * 2 + 1), top + 2)
        }
      }
      const decoy = m.id === d.sim.decoyId
      const arrowSize = Math.max(9, size * 0.28)
      if (decoy) drawDecoyArrow(ctx, p.x, top - 5 - Math.abs(Math.sin(d.now / 180)) * 4, arrowSize)
      const markerScale = Math.min(1.45, Math.max(0.9, size / 36))
      if (d.sim.tick < m.brokenUntil) {
        const radius = 5.5 * markerScale
        drawBrokenShield(ctx, p.x - bw / 2 - radius - 2, top + 2, radius)
      }
      if (d.sim.tick < m.cursedUntil) {
        const radius = 5 * markerScale
        const side = Math.max(bw * 0.3, decoy ? arrowSize * 0.5 + radius + 3 : 0)
        const bob = isLite() ? 0 : Math.sin(d.now / 260 + m.id) * 1.5
        drawCurseSparkle(ctx, p.x - side, top - radius - 4 - bob, radius)
      }
    }
  }

  // 도착 깃발 (2026-12-14 사용자): 병사·슬라임보다 위에 (도착 칸 옆 병사 머리가 깃발을 덮지 않게). 효과는 그 위
  drawFinishFlag(ctx, map, CELL_PX, d.now)

  // 효과
  const lite = isLite()
  for (const f of d.fx) {
    // 최적화 모드: 꾸밈 효과(팡 · 발동 고리 · 자장가 음표)는 안 그림
    if (lite && (f.kind === 'burst' || f.kind === 'water' || f.kind === 'skill' || f.kind === 'notes' || f.kind === 'orbFlash' || f.kind === 'giantPulse' || f.kind === 'scatterCircle' || f.kind === 'gust')) continue
    const k = ((f.gameTime ? d.anim.clock : d.now) - f.born) / f.life
    if (k < 0 || k > 1) continue
    const to = f.targetMonsterId === undefined ? f.to : (impactCenters.get(f.targetMonsterId) ?? f.to)
    ctx.globalAlpha = 1 - k
    if (f.kind === 'throw' && f.from && f.tool) {
      const dx = to.x - f.from.x
      const dy = to.y - f.from.y
      const lift = Math.min(35, Math.max(15, Math.hypot(dx, dy) * 0.28))
      // 양 끝은 손과 표적, 중간에서만 위로 올라가는 포물선.
      const x = f.from.x + dx * k
      const y = f.from.y + dy * k - 4 * lift * k * (1 - k)
      ctx.save()
      ctx.globalAlpha = 1
      ctx.translate(x, y)
      ctx.rotate((dx < 0 ? -1 : 1) * Math.PI * 2 * k)
      // 손잡이(손 자리)가 회전 중심 — 시트의 대기 그림을 그대로 씀
      drawToolAt(ctx, f.tool, 0, 0, f.size ?? CELL_PX * UNIT_SCALE, 48, 88, unitThrowTool.flightAngle)
      ctx.restore()
    } else if (f.kind === 'gust' && f.from) {
      ctx.globalAlpha = 1
      drawGust(ctx, f.from, to, k, f.size ?? 1, f.color ?? '#e4fffa')
    } else if (f.kind === 'fan' && f.tool) {
      ctx.globalAlpha = 1
      drawFan(ctx, f.tool, to, f.from ?? to, k, f.size ?? CELL_PX * UNIT_SCALE, d.anim.clock)
    } else if (f.kind === 'scatterCircle') {
      const r = ((f.radius ?? 1) + 0.5) * CELL_PX
      ctx.globalAlpha = 1
      ctx.drawImage(scatterDiscImage(), to.x - r, to.y - r, 2 * r, 2 * r)
    } else if (f.kind === 'shot' && f.from) {
      ctx.strokeStyle = f.color ?? '#fff'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(f.from.x, f.from.y)
      ctx.lineTo(to.x, to.y)
      ctx.stroke()
      ctx.lineWidth = 1
    } else if (f.kind === 'text') {
      // 글자 그림을 한 번 만들어 두고 복사 (같은 숫자·색이 계속 나옴)
      drawGlyph(ctx, textGlyph(f.text ?? '', 'bold 13px ' + FONT, 13, f.color ?? '#fff', '#000', 3, gres), to.x, to.y - 16 - k * 18)
    } else if (f.kind === 'bolt' && f.from) {
      const sz = f.size ?? 1
      const dx = to.x - f.from.x
      const dy = to.y - f.from.y
      const distance = Math.hypot(dx, dy) || 1
      const x = f.from.x + dx * k
      const y = f.from.y + dy * k
      const tail = Math.min(k, 12 * sz / distance)
      const color = f.rainbow ? RAINBOW[Math.floor(k * RAINBOW.length) % RAINBOW.length]! : (f.color ?? '#fff')

      ctx.globalAlpha = 0.65
      ctx.strokeStyle = color
      ctx.lineWidth = 2 * sz
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(x - dx * tail, y - dy * tail)
      ctx.lineTo(x, y)
      ctx.stroke()
      ctx.globalAlpha = 1
      ctx.fillStyle = color
      ctx.strokeStyle = '#fffdf2'
      ctx.lineWidth = 0.8 * sz
      ctx.beginPath()
      ctx.arc(x, y, 2.7 * sz, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
      ctx.lineCap = 'butt'
      ctx.lineWidth = 1
    } else if (f.kind === 'slash') {
      // 베기: 맞은 자리에서 반달이 휙 돌아감
      const sz = f.size ?? 1
      const a0 = (f.angle ?? 0) - 1.2 + k * 1.4
      ctx.lineCap = 'round'
      ctx.strokeStyle = f.color ?? '#fff'
      ctx.lineWidth = 6 * sz
      if (f.rainbow) {
        // 무지개: 반달을 6토막으로 나눠 빨 → 보
        for (let i = 0; i < 6; i++) {
          ctx.strokeStyle = RAINBOW[i]!
          ctx.beginPath()
          ctx.arc(to.x, to.y, 15 * sz, a0 + (2.1 * i) / 6, a0 + (2.1 * (i + 1)) / 6 + 0.02)
          ctx.stroke()
        }
      } else {
        ctx.beginPath()
        ctx.arc(to.x, to.y, 15 * sz, a0, a0 + 2.1)
        ctx.stroke()
      }
      ctx.strokeStyle = '#ffffff'
      ctx.lineWidth = 2 * sz
      ctx.beginPath()
      ctx.arc(to.x, to.y, 15 * sz, a0 + 0.3, a0 + 1.8)
      ctx.stroke()
      ctx.lineCap = 'butt'
      ctx.lineWidth = 1
    } else if (f.kind === 'water') {
      const radius = (f.size ?? 1) * (4 + 13 * k)
      ctx.strokeStyle = f.rainbow ? RAINBOW[Math.min(RAINBOW.length - 1, Math.floor(k * RAINBOW.length))]! : (f.color ?? '#aee8ff')
      ctx.lineWidth = 1.6
      ctx.beginPath()
      ctx.ellipse(to.x, to.y, radius, radius * 0.42, 0, 0, Math.PI * 2)
      ctx.stroke()
      ctx.fillStyle = '#c8f4ff'
      ctx.beginPath()
      for (let i = 0; i < 6; i++) {
        const angle = i * Math.PI / 3
        const x = to.x + Math.cos(angle) * radius
        const y = to.y + Math.sin(angle) * radius * 0.68 - 8 * k * (1 - k)
        const drop = 1 + (1 - k) * (i % 2 ? 1.7 : 0.8)
        ctx.moveTo(x + drop, y)
        ctx.arc(x, y, drop, 0, Math.PI * 2)
      }
      ctx.fill()
      ctx.lineWidth = 1
    } else if (f.kind === 'burst') {
      const sz = f.size ?? 1
      ctx.strokeStyle = f.color ?? '#fff'
      ctx.lineWidth = 1.6 * sz
      ctx.beginPath()
      ctx.arc(to.x, to.y, (3 + k * 9) * sz, 0, Math.PI * 2)
      ctx.stroke()
      ctx.lineWidth = 1
    } else if (f.kind === 'rescuePulse') {
      const reach = Math.hypot(d.map.width * CELL_PX + 2 * PAD, d.map.height * CELL_PX + 2 * PAD)
      ctx.strokeStyle = f.color ?? '#83ffc6'
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.arc(to.x, to.y, 8 + k * reach, 0, Math.PI * 2)
      ctx.stroke()
      ctx.lineWidth = 1
    } else if (f.kind === 'blast') {
      // 확인사살 · EXPLODE: 긴 표시가 실제 범위까지 퍼지며 사라짐
      const half = ((f.radius ?? 1) + 0.5) * CELL_PX
      ctx.globalAlpha = (1 - k) ** 1.3
      drawGlyph(ctx, blastMarksGlyph(f.color ?? '#ff5a36', gres), to.x, to.y, (half * (0.35 + 0.65 * (1 - (1 - k) ** 2))) / 50)
    } else if (f.kind === 'area') {
      // 광역공격 (2026-11-28): 맞힌 칸 중심 (2r+1)×(2r+1) 범위가 주황으로 번쩍 + 가운데서 퍼지는 충격파
      const r = f.radius ?? 2
      const half = (r + 0.5) * CELL_PX
      const flash = k < 0.25 ? k / 0.25 : 1 - (k - 0.25) / 0.75
      ctx.globalAlpha = 1
      // 판 밖은 칠하지 않음
      ctx.save()
      ctx.beginPath()
      ctx.rect(0, 0, map.width * CELL_PX, map.height * CELL_PX)
      ctx.clip()
      ctx.fillStyle = `rgba(255,140,30,${0.32 * flash})`
      ctx.strokeStyle = `rgba(255,214,90,${0.95 * flash})`
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.roundRect(to.x - half, to.y - half, half * 2, half * 2, 12)
      ctx.fill()
      ctx.stroke()
      // 칸 격자 (범위가 몇 칸인지 보이게)
      ctx.strokeStyle = `rgba(255,230,150,${0.35 * flash})`
      ctx.lineWidth = 1
      for (let i = 1; i < r * 2 + 1; i++) {
        const o = -half + i * CELL_PX
        ctx.beginPath()
        ctx.moveTo(to.x + o, to.y - half)
        ctx.lineTo(to.x + o, to.y + half)
        ctx.moveTo(to.x - half, to.y + o)
        ctx.lineTo(to.x + half, to.y + o)
        ctx.stroke()
      }
      // 충격파 고리
      ctx.strokeStyle = `rgba(255,120,20,${1 - k})`
      ctx.lineWidth = 5 * (1 - k) + 1
      ctx.beginPath()
      ctx.arc(to.x, to.y, 8 + k * half * 1.2, 0, Math.PI * 2)
      ctx.stroke()
      ctx.lineWidth = 1
      ctx.restore()
    } else if (f.kind === 'beam' && f.from) {
      if (f.lockMonsterId !== undefined && f.center) {
        const live = impactCenters.get(f.lockMonsterId)
        if (live) f.center = live
        f.lockMonsterId = undefined
        // 끝점은 맞은 자리에서 같은 방향으로 화면(판 + 둘레 테두리 PAD) 끝까지 다시 잼 (2026-12-02 사용자: 대각선 레이저가 화면 끝까지 안 닿음 —
        // 예전엔 칸 영역 끝까지만 재고, 슬라임을 따라 옮길 때 끝점까지 통째로 밀어서 한쪽이 짧아졌음)
        const dx = f.to.x - f.from.x
        const dy = f.to.y - f.from.y
        const len = Math.hypot(dx, dy) || 1
        const ux = dx / len
        const uy = dy / len
        const W = d.map.width * CELL_PX
        const H = d.map.height * CELL_PX
        const c = f.center
        const reach = (sx: number, sy: number) => {
          let t = Infinity
          if (sx > 0) t = Math.min(t, (W + PAD - c.x) / sx)
          if (sx < 0) t = Math.min(t, (-PAD - c.x) / sx)
          if (sy > 0) t = Math.min(t, (H + PAD - c.y) / sy)
          if (sy < 0) t = Math.min(t, (-PAD - c.y) / sy)
          return Number.isFinite(t) ? Math.max(0, t) : 0
        }
        const tf = reach(ux, uy)
        const tb = reach(-ux, -uy)
        f.to = { x: c.x + ux * tf, y: c.y + uy * tf }
        f.from = { x: c.x - ux * tb, y: c.y - uy * tb }
      }
      // 관통 레이저 (2026-11-28): 무지개 빛줄기 — 색이 빔을 따라 흘러가며 번쩍했다 가늘어짐
      const fade = 1 - k
      ctx.globalAlpha = 1
      ctx.lineCap = 'round'
      const grad = (a: number) => {
        const g = ctx.createLinearGradient(f.from!.x, f.from!.y, f.to.x, f.to.y)
        for (let i = 0; i <= 6; i++) g.addColorStop(i / 6, `hsla(${(i * 60 + k * 720) % 360},100%,60%,${a})`)
        return g
      }
      // 맞은 자리(center)에서 시작하면: 처음 30% 동안 양쪽으로 뻗어 나감 (2026-12-02 사용자)
      let a = f.from
      let b = f.to
      if (f.center) {
        const grow = Math.min(1, k / 0.3)
        const e = 1 - (1 - grow) * (1 - grow)
        const c = f.center
        a = { x: c.x + (f.from.x - c.x) * e, y: c.y + (f.from.y - c.y) * e }
        b = { x: c.x + (f.to.x - c.x) * e, y: c.y + (f.to.y - c.y) * e }
      }
      // 색이 정해지면(단어 THRU — 2026-12-15) 그 색 한 가지로 가늘게: 관통 특수능력(무지개)과 구별
      const layers: readonly (readonly [number, string | CanvasGradient])[] = f.color
        ? [
            [10, withAlpha(f.color, 0.3 * fade)],
            [5, withAlpha(f.color, 0.95 * fade)],
            [1.5, `rgba(255,255,255,${fade})`],
          ]
        : [
            [16, grad(0.3 * fade)],
            [8, grad(0.95 * fade)],
            [2.5, `rgba(255,255,255,${fade})`],
          ]
      for (const [w, style] of layers) {
        ctx.strokeStyle = style
        ctx.lineWidth = w * (0.6 + 0.4 * fade)
        ctx.beginPath()
        ctx.moveTo(a.x, a.y)
        ctx.lineTo(b.x, b.y)
        ctx.stroke()
      }
      if (f.center && k < 0.35) {
        // 맞은 자리 번쩍
        const r = CELL_PX * (0.18 + k * 0.9)
        ctx.globalAlpha = 1 - k / 0.35
        ctx.fillStyle = '#ffffff'
        ctx.beginPath()
        ctx.arc(f.center.x, f.center.y, r, 0, Math.PI * 2)
        ctx.fill()
        ctx.globalAlpha = 1
      }
      ctx.lineCap = 'butt'
      ctx.lineWidth = 1
    } else if (f.kind === 'notes') {
      // 자장가 (2026-11-28): 캐릭에게서 커다란 음표가 쏟아져 나와 판 전체로 퍼지며 둥실둥실 떠오름
      // 2026-11-29: 음표 26개를 매 프레임 글자로 그리던 것(테두리 글자라 가장 무거웠음) → 음표 그림 12가지(모양 4 × 색 6 중 나오는 짝)를 만들어 두고 복사
      const span = Math.max(map.width, map.height) * CELL_PX
      const ms = d.now - f.born
      for (let i = 0; i < 26; i++) {
        // 음표마다 조금씩 늦게 나옴 → 쏟아지는 느낌
        const t = (ms - i * 45) / (f.life - 26 * 45)
        if (t <= 0 || t >= 1) continue
        const ang = i * 2.399963 // 황금각 → 고르게 퍼짐
        const ease = 1 - (1 - t) * (1 - t)
        const dist = ease * span * (0.45 + (i % 5) * 0.12)
        const x = to.x + Math.cos(ang) * dist + Math.sin(t * 9 + i) * 8
        const y = to.y + Math.sin(ang) * dist * 0.8 - t * CELL_PX * 1.2
        const px = 26 + (i % 4) * 7
        const note = textGlyph(NOTE_GLYPHS[i % 4]!, NOTE_FONT(px), px, NOTE_COLORS[i % NOTE_COLORS.length]!, 'rgba(255,255,255,0.95)', 4, gres)
        ctx.globalAlpha = t > 0.7 ? (1 - t) / 0.3 : 1
        ctx.save()
        ctx.translate(x, y)
        ctx.rotate(Math.sin(t * 6 + i) * 0.35)
        // 처음 15% 동안 커지며 나옴
        drawGlyph(ctx, note, 0, 0, t < 0.15 ? t / 0.15 : 1)
        ctx.restore()
      }
    } else if (f.kind === 'giantPulse') {
      ctx.strokeStyle = f.color ?? '#ff8a80'
      ctx.lineWidth = 4 - 2 * k
      ctx.beginPath()
      ctx.ellipse(to.x, to.y + 9, 9 + k * 23, 4 + k * 8, 0, 0, Math.PI * 2)
      ctx.stroke()
      ctx.lineWidth = 1
    } else if (f.kind === 'orbFlash') {
      drawGlyph(ctx, glowGlyph('#67cef4', 16, gres), to.x, to.y, 0.72 + k * 0.55)
      ctx.strokeStyle = '#d9faff'
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.moveTo(to.x - 10, to.y - 4)
      ctx.lineTo(to.x - 7, to.y - 9)
      ctx.lineTo(to.x - 3, to.y - 8)
      ctx.lineTo(to.x, to.y - 12)
      ctx.moveTo(to.x + 10, to.y - 4)
      ctx.lineTo(to.x + 12, to.y)
      ctx.lineTo(to.x + 9, to.y + 4)
      ctx.stroke()
      ctx.lineWidth = 1
    } else if (f.kind === 'lightning') {
      const seed = f.targetMonsterId ?? 0
      const flip = seed % 2 === 0 ? 1 : -1
      const x = to.x
      const y = to.y
      const height = 38 + seed % 5
      ctx.save()
      ctx.lineJoin = 'round'
      ctx.lineCap = 'round'
      if (k < 0.75) {
        ctx.beginPath()
        ctx.moveTo(x + 8 * flip, y - height)
        ctx.lineTo(x - 8 * flip, y - 23)
        ctx.lineTo(x + 4 * flip, y - 26)
        ctx.lineTo(x - 5 * flip, y - 12)
        ctx.lineTo(x + 5 * flip, y - 15)
        ctx.lineTo(x, y)
        ctx.strokeStyle = '#287bb9'
        ctx.lineWidth = 4.6
        ctx.stroke()
        ctx.strokeStyle = '#e1fcff'
        ctx.lineWidth = 2
        ctx.stroke()
      }
      if (!lite) {
        ctx.strokeStyle = '#7cdfff'
        ctx.lineWidth = 1.5
        ctx.beginPath()
        ctx.moveTo(x - 5, y + 1)
        ctx.lineTo(x - 9 - k * 5, y - 4)
        ctx.lineTo(x - 14 - k * 5, y + 1)
        ctx.moveTo(x + 5, y + 1)
        ctx.lineTo(x + 9 + k * 5, y - 3)
        ctx.lineTo(x + 14 + k * 5, y + 1)
        ctx.stroke()
      }
      ctx.restore()
    } else if (f.kind === 'mirror') {
      const side = (8 + k * 5) * (f.size ?? 1)
      ctx.save()
      ctx.translate(to.x, to.y - 4)
      ctx.rotate(-Math.PI / 4)
      ctx.beginPath()
      ctx.roundRect(-side * .7, -side * .7, side * 1.4, side * 1.4, side * .28)
      ctx.fillStyle = '#bce4f1'
      ctx.strokeStyle = '#56758d'
      ctx.lineWidth = 2
      ctx.fill()
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(-side * .46, side * .23)
      ctx.lineTo(side * .25, -side * .48)
      if (!lite) {
        ctx.moveTo(-side * .15, side * .4)
        ctx.lineTo(side * .41, -side * .16)
      }
      ctx.strokeStyle = '#fff'
      ctx.lineWidth = 1.65
      ctx.lineCap = 'round'
      ctx.stroke()
      ctx.restore()
    } else if (f.kind === 'zap') {
      // 감전 (2026-12-11): 슬라임 둘레에 노란 지지직 (전체 공격의 하늘색 번개와 다른 색·모양)
      const r = 9 + k * 6
      ctx.save()
      ctx.lineJoin = 'round'
      ctx.strokeStyle = '#fff59d'
      ctx.lineWidth = 2
      ctx.beginPath()
      for (let i = 0; i < (lite ? 3 : 5); i++) {
        const a = (i / (lite ? 3 : 5)) * Math.PI * 2 + (f.born % 7)
        const cx = Math.cos(a)
        const cy = Math.sin(a)
        ctx.moveTo(to.x + cx * r * 0.55, to.y + cy * r * 0.55)
        ctx.lineTo(to.x + cx * r * 0.85 - cy * 3, to.y + cy * r * 0.85 + cx * 3)
        ctx.lineTo(to.x + cx * r * 1.05 + cy * 2, to.y + cy * r * 1.05 - cx * 2)
        ctx.lineTo(to.x + cx * r * 1.35, to.y + cy * r * 1.35)
      }
      ctx.stroke()
      ctx.strokeStyle = '#fbc02d'
      ctx.lineWidth = 1
      ctx.stroke()
      ctx.restore()
    } else if (f.kind === 'skillLand') {
      // 특수능력이 실제로 걸림 (2026-12-12): 노란 원 + 어두운 테두리 (모래·얼음·벚꽃 바닥에서도 보이게). 가벼워서 lite 에서도 그림
      const r = 10 + k * 34
      ctx.lineWidth = 4.5
      ctx.strokeStyle = 'rgba(40,30,0,0.55)'
      ctx.beginPath()
      ctx.arc(to.x, to.y, r, 0, Math.PI * 2)
      ctx.stroke()
      ctx.lineWidth = 2.5
      ctx.strokeStyle = f.color ?? '#ffeb3b'
      ctx.stroke()
      ctx.lineWidth = 1
    } else if (f.kind === 'leak' || f.kind === 'skill') {
      ctx.strokeStyle = f.color ?? '#f44336'
      ctx.lineWidth = 4
      ctx.beginPath()
      ctx.arc(to.x, to.y, 10 + k * 40, 0, Math.PI * 2)
      ctx.stroke()
      ctx.lineWidth = 1
    }
    ctx.globalAlpha = 1
  }
  ctx.restore()
}

/** 깍두기 병사 몸 불투명도 (2026-12-01, GPT 시안 추천 0.6) */
const GHOST_BODY_ALPHA = 0.6
