/**
 * 스프라이트 그리기 (2026-11-28: PNG 없이 SVG 코드에서 바로).
 * - 그림 원본 = scripts/sprites/art.mjs (SVG 태그). 고치면 개발 서버가 바로 다시 그림
 * - 판 위에 그릴 땐 시트(SVG)를 픽셀로 바꿔 둔 것(RASTER_SCALE 배)을 잘라 그림 → 가벼움
 * - 캐릭 목록 얼굴 등 HTML 에선 첫 프레임 SVG 를 그대로 배경으로 (어떤 화면에서도 선명)
 *
 * 메모리 (2026-11-29 고침): 시트 한 장이 4.5~6MB(픽셀)라, 예전처럼 59장을 열자마자 다 바꿔 두면 320MB.
 * → **쓰는 시트만** 바꿔 둠: 탄을 열 때 그 탄의 병사·슬라임 것을 알려 주면(stageSprites) 그것만 준비하고, 나머지는 여유 몇 장만 남기고 버림.
 *   보통 한 탄에 8~20장(40~100MB). 소품 시안(acc_*)처럼 판에 안 나오는 그림은 아예 안 바꿈
 */
import { spriteBook } from '../../../scripts/sprites/sheet.mjs'
import { canvasMb, freeCanvas, onCanvasWipe, watchCanvas } from './canvasMem.ts'

const book = spriteBook()
const meta = book.meta
/**
 * 픽셀로 바꿀 때 배율. 2026-11-29: 2 → 1.5 (메모리 약 절반, 사용자). 프레임 한 칸 128 → 192px —
 * 판에서 병사 한 명은 화면에 60~80 CSS px × 기기 배율 3 ≈ 200px 안팎이라 거의 같은 선명도 (명장면 2배 확대 때만 살짝 덜 또렷)
 */
const RASTER_SCALE = 1.5
/** 그림 범위를 찾을 때 시트를 이만큼 줄여서 봄 (2026-12-01 성능). 프레임 크기(frame × RASTER_SCALE = 192)가 이 수로 나뉘어야 함 */
const SCAN_DOWN = 4
/** 줄인 사본에서 찾은 범위에 더하는 여유(원래 크기 px). 모든 시트(82장)로 재 보니 2 면 정확한 범위를 다 덮음 (1·0 은 얼음·날개 몇 장이 1px 잘림) */
const SCAN_PAD = 2

/**
 * 프레임(s×s)이 cols 칸씩 늘어선 픽셀(4바이트씩, 알파 = 위 8비트)에서, 모든 프레임의 그림이 닿는 범위를 프레임 안 좌표 [x0, y0, x1, y1] 로. 그림이 없으면 null.
 * 줄마다 칸별로 지금 범위 밖(왼쪽 x0 앞 · 오른쪽 x1 뒤)만 살펴봄 → 이미 범위 안인 가운데 픽셀은 건너뜀
 */
function frameBounds(px: Uint32Array, width: number, height: number, s: number, cols: number): [number, number, number, number] | null {
  const opaque = (i: number) => px[i]! >>> 24 !== 0
  let x0 = s
  let y0 = s
  let x1 = -1
  let y1 = -1
  for (let y = 0; y < height; y++) {
    const fy = y % s
    const rowOff = y * width
    let hit = false
    for (let k = 0; k < cols; k++) {
      const base = rowOff + k * s
      for (let fx = 0; fx < Math.min(x0, s); fx++) {
        if (opaque(base + fx)) {
          x0 = fx
          if (fx > x1) x1 = fx
          hit = true
          break
        }
      }
      for (let fx = s - 1; fx > x1; fx--) {
        if (opaque(base + fx)) {
          x1 = fx
          if (fx < x0) x0 = fx
          hit = true
          break
        }
      }
      if (!hit && (fy < y0 || fy > y1)) {
        for (let fx = Math.max(0, x0); fx <= x1; fx++) {
          if (opaque(base + fx)) {
            hit = true
            break
          }
        }
      }
    }
    if (hit) {
      if (fy < y0) y0 = fy
      if (fy > y1) y1 = fy
    }
  }
  return x1 < 0 ? null : [x0, y0, x1, y1]
}
/** 이번 탄 목록(stageSprites)에 없는 시트는 이만큼만 남김 (배치 화면에서 새로 올린 병사 · 방금 전 탄의 그림) */
const EXTRA_SHEETS = 4
/** 맹독처럼 색을 입힌 시트는 따로 몇 장만 */
const MAX_TINTED = 4
/** 방금(이 시간 안에) 그린 시트는 자리가 모자라도 안 버림 — 지금 화면에 나오는 그림을 버렸다 다시 만드는 일 방지 */
const RECENT_MS = 3000
/**
 * 그림이 가끔 안 나오던 것 (2026-11-30 사용자: 병사만 안 보이고 투사체·맵은 나옴) 막기:
 * - 한 장 준비가 RASTER_TIMEOUT_MS 넘게 안 끝나면 포기하고 다음으로 (예전엔 한 장이 멈추면 뒤 그림이 줄줄이 막힘)
 * - 실패한 그림은 RETRY_MS 뒤에 다시 시도 (최대 MAX_TRIES 번, 예전엔 한 번 실패하면 끝까지 안 그림)
 * - 브라우저가 메모리를 비우며 캔버스를 지우면(contextlost) 그 시트를 버리고 다시 준비
 */
const RASTER_TIMEOUT_MS = 2500
const RETRY_MS = 1500
const MAX_TRIES = 4

const urls = new Map<string, string>()
const faceUrls = new Map<string, string>()
/**
 * 픽셀로 바꾼 시트. 2026-11-29: 프레임마다 둘레 빈 여백을 잘라 냄 — 모든 프레임에서 그림이 닿는 칸(합친 범위)만 남김.
 * cw·ch = 잘라 낸 칸 크기, ox·oy = 원래 프레임 안에서 잘라 낸 칸이 시작하는 자리 (모두 시트 픽셀)
 */
interface Sheet {
  cv: HTMLCanvasElement
  /** 마지막으로 그린 시각 (performance.now) */
  used: number
  cw: number
  ch: number
  ox: number
  oy: number
}
const sheets = new Map<string, Sheet>()
const tinted = new Map<string, Sheet>()
const pending = new Map<string, Promise<void>>()
const failed = new Set<string>()
/** 실패 횟수 · 마지막 실패 시각 (다시 시도 간격) */
const tries = new Map<string, { n: number; at: number }>()
/** 그리려고 했는데 시트가 없던 첫 시각 (오래 기다리면 대신 그림) */
const waitingSince = new Map<string, number>()
/** 시트가 새로 준비되거나 비워질 때마다 +1 — 배치 화면이 "그림이 바뀌었으니 다시 그려야 함"을 알게 (2026-11-30) */
let version = 0
export const spriteVersion = () => version
/** 이번 탄에서 쓰는 시트 (stageSprites 가 정함) — 여기 든 것은 안 버림 */
let keep = new Set<string>()
/** 한 번에 한 장씩 바꿈 (여러 장을 한꺼번에 바꾸면 그 순간 화면이 멈칫) */
let queue: Promise<void> = Promise.resolve()

/** 별칭이면 실제 그림 이름 */
const fileOf = (id: string) => meta.entities[id]?.file ?? id

const blobUrl = (svg: string) => URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))

/** 시트 SVG 의 주소 (개발자 탭 "스프라이트 모아 보기"용). 없으면 null */
export function sheetUrl(id: string): string | null {
  const file = fileOf(id)
  const hit = urls.get(file)
  if (hit) return hit
  const svg = book.sheetSvg(file)
  if (!svg) return null
  const url = blobUrl(svg)
  urls.set(file, url)
  return url
}

/**
 * 스프라이트 프레임 한 칸만 든 SVG 의 주소 (목록 얼굴용, 2026-11-29).
 * 시트 전체를 배경으로 쓰면 얼굴 하나 칠할 때마다 안 보이는 프레임(18~24칸)까지 그려야 해서 목록 스크롤이 무거웠음
 */
export function faceUrl(id: string, motion?: string, frame = 0, offsetY = 0): string | null {
  const file = fileOf(id)
  const key = motion === undefined && frame === 0 && !offsetY ? file : `${file}:${motion}:${frame}:${offsetY}`
  const hit = faceUrls.get(key)
  if (hit) return hit
  const svg = book.faceSvg(file, motion, frame)
  if (!svg) return null
  const url = blobUrl(offsetY ? svg.replace(/(<svg[^>]*>)(.*)<\/svg>/s, `$1<g transform="translate(0 ${offsetY})">$2</g></svg>`) : svg)
  faceUrls.set(key, url)
  return url
}

/** 시트 한 장을 픽셀로 */
/** 시트 한 장을 픽셀로 + 빈 여백 잘라 내기 */
async function rasterize(file: string): Promise<Omit<Sheet, 'used'>> {
  const e = meta.entities[file]
  const url = sheetUrl(file)
  if (!e || !url) throw new Error(`그림 없음: ${file}`)
  const img = new Image()
  img.src = url
  // 가끔 끝나지 않는 경우가 있어 시간 제한
  await Promise.race([img.decode(), new Promise((_, rej) => setTimeout(() => rej(new Error('시간 초과')), RASTER_TIMEOUT_MS))])
  const S = Math.round(meta.frame * RASTER_SCALE)
  const full = document.createElement('canvas')
  full.width = e.cols * S
  full.height = e.rows * S
  const fc = full.getContext('2d', { willReadFrequently: true })!
  fc.drawImage(img, 0, 0, full.width, full.height)
  // 모든 프레임에서 그림(투명하지 않은 픽셀)이 닿는 범위를 프레임 안 좌표로 합침.
  // (2026-12-01 성능) 큰 시트 전체 픽셀을 읽는 게 로딩에서 가장 무거웠음(4배 느린 CPU 에서 41장 1.1초) →
  // 1/SCAN_DOWN 크기로 줄인 사본에서 찾고, 줄인 만큼 여유를 더해 원래 크기로 되돌림 (범위가 조금 넓어질 뿐 잘리지 않음)
  // 반씩 두 번 줄임: 딱 절반이면 2×2 픽셀을 고르게 섞어서 가는 선·작은 반짝이도 빠지지 않음 (한 번에 1/4 로 줄이면 건너뛸 수 있음)
  const s = S / SCAN_DOWN
  const half = document.createElement('canvas')
  half.width = e.cols * (S / 2)
  half.height = e.rows * (S / 2)
  half.getContext('2d', { willReadFrequently: true })!.drawImage(full, 0, 0, half.width, half.height)
  const small = document.createElement('canvas')
  small.width = e.cols * s
  small.height = e.rows * s
  const sc = small.getContext('2d', { willReadFrequently: true })!
  sc.drawImage(half, 0, 0, small.width, small.height)
  const px = new Uint32Array(sc.getImageData(0, 0, small.width, small.height).data.buffer)
  // 폭은 비우기 전에 (freeCanvas 는 크기를 0 으로 만듦)
  const b = frameBounds(px, small.width, small.height, s, e.cols)
  freeCanvas(half)
  freeCanvas(small)
  let x0: number, y0: number, x1: number, y1: number
  if (!b) {
    x0 = y0 = 0
    x1 = y1 = 0
  } else {
    const k = S / s
    x0 = Math.max(0, Math.floor(b[0] * k) - SCAN_PAD)
    y0 = Math.max(0, Math.floor(b[1] * k) - SCAN_PAD)
    x1 = Math.min(S - 1, Math.ceil((b[2] + 1) * k) - 1 + SCAN_PAD)
    y1 = Math.min(S - 1, Math.ceil((b[3] + 1) * k) - 1 + SCAN_PAD)
  }
  // 1px 여유 (부드러운 가장자리)
  x0 = Math.max(0, x0 - 1)
  y0 = Math.max(0, y0 - 1)
  const cw = Math.min(S, x1 + 2) - x0
  const ch = Math.min(S, y1 + 2) - y0
  const cv = document.createElement('canvas')
  watchCanvas(cv)
  cv.width = e.cols * cw
  cv.height = e.rows * ch
  const c = cv.getContext('2d')!
  for (let r = 0; r < e.rows; r++) for (let k = 0; k < e.cols; k++) c.drawImage(full, k * S + x0, r * S + y0, cw, ch, k * cw, r * ch, cw, ch)
  freeCanvas(full)
  return { cv, cw, ch, ox: x0, oy: y0 }
}

/** 색 입힌 시트 중 이 시트에서 만든 것 버리기 */
function dropTinted(file: string) {
  for (const [k, t] of tinted) {
    if (k.startsWith(`${file}|`)) {
      freeCanvas(t.cv)
      tinted.delete(k)
    }
  }
}

/** max 장이 넘으면 가장 오래 안 쓴 것부터 버림. pinned 에 든 것 · 방금 그린 것은 남김 */
function evict(map: Map<string, Sheet>, max: number, pinned?: Set<string>, onDrop?: (key: string) => void) {
  const now = performance.now()
  while (map.size > max) {
    let oldest: string | null = null
    let min = Infinity
    for (const [k, s] of map) {
      if (pinned?.has(k) || now - s.used < RECENT_MS) continue
      if (s.used < min) {
        min = s.used
        oldest = k
      }
    }
    if (oldest == null) return
    freeCanvas(map.get(oldest)!.cv)
    map.delete(oldest)
    onDrop?.(oldest)
  }
}
const trimSheets = () => evict(sheets, keep.size + EXTRA_SHEETS, keep, dropTinted)

/** 시트를 픽셀로 바꿔 달라고 줄 세움 (이미 있거나 바꾸는 중이면 그대로) */
function request(file: string): Promise<void> {
  if (sheets.has(file)) return Promise.resolve()
  const going = pending.get(file)
  if (going) return going
  if (failed.has(file) || !meta.entities[file]) return Promise.resolve()
  const tr = tries.get(file)
  if (tr && performance.now() - tr.at < RETRY_MS) return Promise.resolve()
  const job = (queue = queue.then(async () => {
    try {
      // 시트 사이에 한 박자 쉼 → 여러 장을 바꾸는 동안에도 화면이 그려지고 터치가 먹음
      await new Promise((r) => setTimeout(r, 0))
      const r = await rasterize(file)
      // 브라우저가 이 캔버스를 지우면 버리고 다음에 그릴 때 다시 준비
      r.cv.addEventListener('contextlost', () => {
        if (sheets.get(file)?.cv === r.cv) sheets.delete(file)
        dropTinted(file)
      })
      sheets.set(file, { ...r, used: performance.now() })
      tries.delete(file)
      version++
      trimSheets()
    } catch {
      // 잠깐 뒤 다시 시도, 여러 번 실패하면 그만 → 그리는 쪽이 동그라미로 대신 그림 (spriteMissing)
      const n = (tries.get(file)?.n ?? 0) + 1
      tries.set(file, { n, at: performance.now() })
      if (n >= MAX_TRIES) failed.add(file)
    } finally {
      pending.delete(file)
    }
  }))
  pending.set(file, job)
  return job
}

const filesOf = (ids: Iterable<string | null | undefined>) => {
  const out = new Set<string>()
  for (const id of ids) if (id) out.add(fileOf(id))
  return out
}

/**
 * 이번 탄에서 쓸 그림 목록을 알려 줌 (탄을 열 때 · 시작할 때): 목록의 그림을 준비하고,
 * 목록에 없는 시트는 여유(EXTRA_SHEETS) 몇 장만 남기고 오래된 것부터 버림 → 탄을 여러 개 해도 메모리가 쌓이지 않음.
 * 목록에 없는 그림을 그리면 drawSprite 가 false (그 프레임엔 안 보임) 를 돌려주고 알아서 준비를 시작함
 */
export function stageSprites(ids: Iterable<string | null | undefined>, onProgress?: (done: number, total: number) => void): Promise<void> {
  keep = filesOf(ids)
  trimSheets()
  const list = [...keep]
  let done = 0
  onProgress?.(0, list.length)
  // 실패했던 그림도 이번엔 다시 시도 (로딩 화면에서 한 번 더 기회)
  for (const f of list) {
    tries.delete(f)
    failed.delete(f)
  }
  return Promise.all(
    list.map((f) =>
      request(f).then(() => {
        done++
        onProgress?.(done, list.length)
      }),
    ),
  ).then(() => undefined)
}

/** 이 그림들이 모두 준비됐나 (픽셀로 바뀐 시트가 있음) */
export function spritesReady(ids: Iterable<string | null | undefined>): boolean {
  for (const f of filesOf(ids)) if (!sheets.has(f) && !failed.has(f)) return false
  return true
}

/** 그릴 수 없는 그림인가 (이름이 없거나 바꾸다 실패) — 준비 중인 것은 false */
export function spriteMissing(id: string): boolean {
  const file = fileOf(id)
  return !meta.entities[file] || failed.has(file)
}

// 다른 앱에 갔다 돌아왔을 때: 브라우저가 지워 버린 캔버스(contextlost 알림 없이 지워지는 기기도 있음)는 버리고 다시 준비 (2026-11-30)
if (typeof document !== 'undefined')
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return
    for (const [file, sh] of sheets) {
      const c = sh.cv.getContext('2d') as (CanvasRenderingContext2D & { isContextLost?: () => boolean }) | null
      if (!c || c.isContextLost?.() || sh.cv.width === 0) {
        sheets.delete(file)
        dropTinted(file)
      }
    }
  })

// 캔버스가 통째로 지워지면(canvasMem 감시) 시트를 모두 버리고 다시 준비 — 지워진 시트는 그려도 아무것도 안 나옴
onCanvasWipe(() => {
  version++
  // 메모리도 돌려주고 비움 (2026-12-02)
  for (const sh of sheets.values()) freeCanvas(sh.cv)
  for (const sh of tinted.values()) freeCanvas(sh.cv)
  sheets.clear()
  tinted.clear()
  waitingSince.clear()
  tries.clear()
  failed.clear()
})

/** 그리려 했는데 아직 그림이 없어 기다린 시간 (ms, 없으면 0) — 오래 기다리면 화면이 동그라미로 대신 그림 */
export function spriteWaitMs(id: string): number {
  const at = waitingSince.get(fileOf(id))
  return at == null ? 0 : performance.now() - at
}

/** 시트 칸 수 (스프라이트 모아 보기 등) */
export function sheetGrid(id: string): { cols: number; rows: number } | null {
  const e = meta.entities[fileOf(id)]
  return e ? { cols: e.cols, rows: e.rows } : null
}

/** 모션 길이 (밀리초). 없으면 0 */
export function motionDuration(id: string, motion: string): number {
  const m = meta.entities[id]?.motions[motion]
  return m ? (m.frames * 1000) / m.fps : 0
}

/** 시트에서 프레임 하나를 잘라 그림 */
function blit(ctx: CanvasRenderingContext2D, sh: Sheet, row: number, frames: number, fps: number, loop: boolean, t: number, x: number, y: number, size: number, flip: boolean) {
  let f = Math.floor((Math.max(0, t) * fps) / 1000)
  f = loop ? f % frames : Math.min(f, frames - 1)
  // size = 그림(여백 뺀) 크기 → 원래 프레임 한 칸이 화면에서 D. 잘라 낸 칸은 그 안의 (ox, oy) 부터 (cw, ch)
  const D = size / meta.content
  const k = D / Math.round(meta.frame * RASTER_SCALE)
  const top = y - D * meta.footY + sh.oy * k
  const w = sh.cw * k
  const h = sh.ch * k
  if (flip) {
    ctx.save()
    ctx.translate(x, 0)
    ctx.scale(-1, 1)
    ctx.drawImage(sh.cv, f * sh.cw, row * sh.ch, sh.cw, sh.ch, -D / 2 + sh.ox * k, top, w, h)
    ctx.restore()
  } else {
    ctx.drawImage(sh.cv, f * sh.cw, row * sh.ch, sh.cw, sh.ch, x - D / 2 + sh.ox * k, top, w, h)
  }
}

/**
 * 스프라이트 한 장 그리기. 발밑(x, y) 기준, size = 화면에서의 그림 크기(px, 여백 뺀 것).
 * t = 모션 시작 후 지난 시간(밀리초). 반복 모션은 돌고, 아니면 마지막 프레임에 멈춤.
 * 그릴 수 없으면 false (아직 준비 전 등 — 준비는 알아서 시작).
 */
export function drawSprite(ctx: CanvasRenderingContext2D, id: string, motion: string, t: number, x: number, y: number, size: number, flip = false): boolean {
  const e = meta.entities[id]
  const m = e?.motions[motion]
  if (!e || !m) return false
  const file = e.file ?? id
  const sh = sheets.get(file)
  if (!sh) {
    if (!waitingSince.has(file)) waitingSince.set(file, performance.now())
    void request(file)
    return false
  }
  waitingSince.delete(file)
  sh.used = performance.now()
  blit(ctx, sh, m.row, m.frames, m.fps, m.loop, t, x, y, size, flip)
  return true
}

/** 그림에 입히는 색: 프레임 위(0) → 아래(1) 세로 그라데이션. key = 이 색의 이름 (색 입힌 시트를 구분) */
export interface SpriteTint {
  key: string
  stops: readonly (readonly [number, string])[]
}

/**
 * 그림에만 세로 그라데이션 색을 입혀 그리기 (2026-11-28 맹독: 위는 보라, 아래로 갈수록 원래 색).
 * 2026-11-29: 색 입힌 시트를 한 번 만들어 두고 씀 — 예전엔 맹독 걸린 슬라임마다 매 프레임 임시 캔버스에 그리고 덧칠해서 옮겼음
 */
export function drawSpriteTinted(ctx: CanvasRenderingContext2D, id: string, motion: string, t: number, x: number, y: number, size: number, flip: boolean, tint: SpriteTint): boolean {
  const e = meta.entities[id]
  const m = e?.motions[motion]
  if (!e || !m) return false
  const file = e.file ?? id
  const base = sheets.get(file)
  if (!base) {
    void request(file)
    return false
  }
  const now = performance.now()
  base.used = now
  const key = `${file}|${tint.key}`
  let sh = tinted.get(key)
  if (!sh) {
    const cv = document.createElement('canvas')
    cv.width = base.cv.width
    cv.height = base.cv.height
    const c = cv.getContext('2d')!
    c.drawImage(base.cv, 0, 0)
    // 그림 픽셀 위에만 덮임(source-atop). 줄(모션)마다 프레임 위~아래로 같은 그라데이션
    c.globalCompositeOperation = 'source-atop'
    // 그라데이션은 원래 프레임(잘라 내기 전) 위~아래 기준
    const S = Math.round(meta.frame * RASTER_SCALE)
    for (let row = 0; row < e.rows; row++) {
      const top = row * base.ch - base.oy
      const g = c.createLinearGradient(0, top, 0, top + S)
      for (const [at, col] of tint.stops) g.addColorStop(at, col)
      c.fillStyle = g
      c.fillRect(0, row * base.ch, cv.width, base.ch)
    }
    sh = { cv, used: now, cw: base.cw, ch: base.ch, ox: base.ox, oy: base.oy }
    tinted.set(key, sh)
    evict(tinted, MAX_TINTED)
  }
  sh.used = now
  blit(ctx, sh, m.row, m.frames, m.fps, m.loop, t, x, y, size, flip)
  return true
}

/** 지금 픽셀로 들고 있는 시트 수 · 메모리(MB) — 개발자 탭 "메모리" 표시용 */
export function spriteCacheStats(): { sheets: number; tinted: number; mb: number; total: number } {
  let mb = 0
  for (const s of sheets.values()) mb += canvasMb(s.cv)
  for (const s of tinted.values()) mb += canvasMb(s.cv)
  return { sheets: sheets.size, tinted: tinted.size, mb, total: book.ids.length }
}

/** 개발자 탭 "스프라이트 모아 보기"용 목록 (2026-11-28: 만든 파일 없이 화면에서 바로 — 배포판에서도 404 없음) */
export function spriteList(): { id: string; name: string; cols: number; url: string | null; motions: string[] }[] {
  return book.ids.map((id) => {
    const e = meta.entities[id]!
    const motionNames: Record<string, string> = {
      throw: e.motions.balloonThrow ? '특수능력 소품 투척' : '투척',
      balloonThrow: '기본 물풍선 좌우',
      balloonThrowVertical: '기본 물풍선 위아래 핵심 컷',
    }
    return {
      id, name: e.name, cols: e.cols, url: sheetUrl(id),
      motions: Object.entries(e.motions).map(([name, motion]) => `${motionNames[name] ?? name} ${motion.frames}프레임`),
    }
  })
}
