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
import { canvasMb, freeCanvas } from './canvasMem.ts'

const book = spriteBook()
const meta = book.meta
/** 픽셀로 바꿀 때 배율 (예전 PNG 와 같은 2배 — 칸 하나가 화면에서 60px 안팎이라 충분) */
const RASTER_SCALE = 2
/** 이번 탄 목록(stageSprites)에 없는 시트는 이만큼만 남김 (배치 화면에서 새로 올린 병사 · 방금 전 탄의 그림) */
const EXTRA_SHEETS = 4
/** 맹독처럼 색을 입힌 시트는 따로 몇 장만 */
const MAX_TINTED = 4
/** 방금(이 시간 안에) 그린 시트는 자리가 모자라도 안 버림 — 지금 화면에 나오는 그림을 버렸다 다시 만드는 일 방지 */
const RECENT_MS = 3000

const urls = new Map<string, string>()
const faceUrls = new Map<string, string>()
interface Sheet {
  cv: HTMLCanvasElement
  /** 마지막으로 그린 시각 (performance.now) */
  used: number
}
const sheets = new Map<string, Sheet>()
const tinted = new Map<string, Sheet>()
const pending = new Map<string, Promise<void>>()
const failed = new Set<string>()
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
 * 첫 프레임 한 칸만 든 SVG 의 주소 (목록 얼굴용, 2026-11-29).
 * 시트 전체를 배경으로 쓰면 얼굴 하나 칠할 때마다 안 보이는 프레임(18~24칸)까지 그려야 해서 목록 스크롤이 무거웠음
 */
export function faceUrl(id: string): string | null {
  const file = fileOf(id)
  const hit = faceUrls.get(file)
  if (hit) return hit
  const svg = book.faceSvg(file)
  if (!svg) return null
  const url = blobUrl(svg)
  faceUrls.set(file, url)
  return url
}

/** 시트 한 장을 픽셀로 */
async function rasterize(file: string): Promise<HTMLCanvasElement> {
  const e = meta.entities[file]
  const url = sheetUrl(file)
  if (!e || !url) throw new Error(`그림 없음: ${file}`)
  const img = new Image()
  img.src = url
  await img.decode()
  const cv = document.createElement('canvas')
  cv.width = Math.round(e.cols * meta.frame * RASTER_SCALE)
  cv.height = Math.round(e.rows * meta.frame * RASTER_SCALE)
  cv.getContext('2d')!.drawImage(img, 0, 0, cv.width, cv.height)
  return cv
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
  const job = (queue = queue.then(async () => {
    try {
      // 시트 사이에 한 박자 쉼 → 여러 장을 바꾸는 동안에도 화면이 그려지고 터치가 먹음
      await new Promise((r) => setTimeout(r, 0))
      const cv = await rasterize(file)
      sheets.set(file, { cv, used: performance.now() })
      trimSheets()
    } catch {
      // 못 바꾼 그림은 다시 시도하지 않음 → 그리는 쪽이 동그라미로 대신 그림 (spriteMissing)
      failed.add(file)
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
export function stageSprites(ids: Iterable<string | null | undefined>): Promise<void> {
  keep = filesOf(ids)
  trimSheets()
  return Promise.all([...keep].map(request)).then(() => undefined)
}

/** 그릴 수 없는 그림인가 (이름이 없거나 바꾸다 실패) — 준비 중인 것은 false */
export function spriteMissing(id: string): boolean {
  const file = fileOf(id)
  return !meta.entities[file] || failed.has(file)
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
function blit(ctx: CanvasRenderingContext2D, img: HTMLCanvasElement, row: number, frames: number, fps: number, loop: boolean, t: number, x: number, y: number, size: number, flip: boolean) {
  let f = Math.floor((Math.max(0, t) * fps) / 1000)
  f = loop ? f % frames : Math.min(f, frames - 1)
  const S = meta.frame * RASTER_SCALE
  // size = 그림(여백 뺀) 크기 → 실제로 그릴 프레임은 여백만큼 더 큼
  size = size / meta.content
  const top = y - size * meta.footY
  if (flip) {
    ctx.save()
    ctx.translate(x, 0)
    ctx.scale(-1, 1)
    ctx.drawImage(img, f * S, row * S, S, S, -size / 2, top, size, size)
    ctx.restore()
  } else {
    ctx.drawImage(img, f * S, row * S, S, S, x - size / 2, top, size, size)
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
    void request(file)
    return false
  }
  sh.used = performance.now()
  blit(ctx, sh.cv, m.row, m.frames, m.fps, m.loop, t, x, y, size, flip)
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
    const S = meta.frame * RASTER_SCALE
    for (let row = 0; row < e.rows; row++) {
      const g = c.createLinearGradient(0, row * S, 0, (row + 1) * S)
      for (const [at, col] of tint.stops) g.addColorStop(at, col)
      c.fillStyle = g
      c.fillRect(0, row * S, cv.width, S)
    }
    sh = { cv, used: now }
    tinted.set(key, sh)
    evict(tinted, MAX_TINTED)
  }
  sh.used = now
  blit(ctx, sh.cv, m.row, m.frames, m.fps, m.loop, t, x, y, size, flip)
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
    return { id, name: e.name, cols: e.cols, url: sheetUrl(id), motions: Object.entries(e.motions).map(([n, m]) => `${n} ${m.frames}프레임`) }
  })
}
