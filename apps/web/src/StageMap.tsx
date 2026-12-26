import { Icon } from './Icon.tsx'
import { useEffect, useRef, useState } from 'react'
import { LAST_NORMAL_STAGE, STAGES_PER_MAP } from '@def/defense'
import { chapterTheme, THEME_START, stageName, stageRangeName, stageShort, stageTheme, type StageTheme } from './format.ts'
import { watchOnScreen } from './onScreen.ts'
import { sheetGrid, sheetUrl } from './sprites.ts'
import { CHERRY_PROPS, GRASS_PROPS, ICE_PROPS, Prop, SAND_PROPS, SEA_PROPS, SPACE_PROPS } from './Scenery.tsx'

import snowCliff from './assets/snow-cliff.svg'
import snowCrystals from './assets/snow-crystals.svg'
import edgeBlossom from './assets/edge-blossom.svg'
import edgeDune from './assets/edge-dune.svg'
import edgeShore from './assets/edge-shore.svg'
import edgeDriftIce from './assets/edge-drift-ice.svg'

const EDGE_ART = [
  { from: THEME_START.grass, art: edgeBlossom },
  { from: THEME_START.sand, art: edgeDune },
  { from: THEME_START.sea, art: edgeShore },
  { from: THEME_START.ice, art: edgeDriftIce },
]

const SNOW_ART = [
  { stage: THEME_START.space - 1, side: 'right', art: snowCliff, flip: false, offsetY: -9 },
  { stage: THEME_START.space - 2, side: 'left', art: snowCrystals, flip: false, offsetY: -8 },
  { stage: THEME_START.space - 4, side: 'right', art: snowCrystals, flip: true, offsetY: -20 },
  { stage: THEME_START.space - 5, side: 'left', art: snowCliff, flip: true, offsetY: -18 },
  { stage: THEME_START.ice + 6, side: 'right', art: snowCliff, flip: false, offsetY: -10 },
  { stage: THEME_START.ice + 3, side: 'left', art: snowCrystals, flip: false, offsetY: -8 },
] as const

const PROPS_OF: Record<StageTheme, readonly Parameters<typeof Prop>[0]['kind'][]> = {
  cherry: CHERRY_PROPS, grass: GRASS_PROPS, sand: SAND_PROPS, sea: SEA_PROPS, ice: ICE_PROPS, space: SPACE_PROPS,
}
const THEME_LABEL: Record<StageTheme, string> = {
  cherry: '벚꽃', grass: '풀숲', sand: '모래사장', sea: '바다', ice: '빙산', space: '우주',
}
const THEME_BANDS = Object.entries(THEME_START) as [StageTheme, number][]
const FIELD_OVERLAP = 58

/**
 * 탄 고르기: 풀밭 위 구불구불한 길에 탄이 동그라미로 놓인 지도.
 * **아래 = 1탄, 위 = 100탄** (2026-11-27: 아래에서 위로 올라가며 진행)
 * - 맵(알파벳)이 바뀌는 4탄마다 띠 색이 바뀌고 옆에 "맵 Q" 표지판
 * - 100탄 위로 무한 탄이 이어짐 (∞1, ∞2 …, 2026-11-28 무한 버튼 대신)
 * - 깬 탄 = 초록 + ✓, 다음 할 탄 = 금색으로 반짝, 보스 탄 = 크고 빨갛고 왕관, 못 여는 탄 = 회색 자물쇠
 */
/**
 * 2026-11-29 리뉴얼: 탄 = 비스듬한 입체 발판, 이어진 발판끼리 **모서리를 맞대고 붙음** (점선 길 없음, 사용자) → 세로가 짧아 스크롤도 줄어듦.
 * 발판(네모 TILE px 를 눕힌 마름모)의 폭 W·높이 H 에서: 한 탄 올라갈 때마다 위로 H/2, 옆으로 W/2 (= 마름모 모서리끼리 닿음).
 * 옆으로 몇 칸 가고 방향을 바꾸는지는 아래 SWINGS
 */
const TILE = 70
const TILT = 58 // 눕힌 각도 (styles.css .tile 의 rotateX 와 같게)
const TW = TILE * Math.SQRT2
const TH = TW * Math.cos((TILT * Math.PI) / 180)
const STEP = TH / 2 // 탄 사이 세로 간격 (px)
const DX = TW / 2 // 탄 사이 가로 간격 (px)
const TOP = 70
/** k번째 탄(1탄 = 0)의 가로 위치: 가운데에서 몇 px (지그재그) */
/**
 * 2026-11-29 사용자 배치: 한 번 꺾일 때마다 가로로 3칸 · 4칸 폭을 번갈아 씀 (대칭이 아니라 이어지는 느낌).
 * 옆으로 가는 칸 수 = 2 → 3 → 3 → 2 → 2 → 3 … (오른쪽 2칸, 왼쪽 3칸, 오른쪽 3칸, 왼쪽 2칸 → 처음 자리로) — 가로 4자리 안에서만 오감
 * (3·4 를 그냥 번갈아 가면 한쪽으로 계속 밀려 나가서 이 순서로)
 */
const SWINGS = [2, 3, 3, 2]
const SWING_U: number[] = (() => {
  const out = [0]
  let u = 0
  let dir = 1
  for (const len of SWINGS) {
    for (let i = 0; i < len; i++) out.push((u += dir))
    dir = -dir
  }
  out.pop() // 마지막은 처음 자리(0)와 같음 → 한 바퀴 = SWINGS 합
  return out
})()
const U_MIN = Math.min(...SWING_U)
const U_MAX = Math.max(...SWING_U)
/** k번째 탄(1탄 = 0)의 가로 위치: 가운데에서 몇 px */
const stageOffset = (k: number) => (SWING_U[((k % SWING_U.length) + SWING_U.length) % SWING_U.length]! - (U_MIN + U_MAX) / 2) * DX
const nodeY = (i: number) => TOP + i * STEP
/** 마지막으로 연출한 scrollAnim 번호 (2026-12-20) — 지도가 다시 그려져도(배치 → 스테이지) 같은 번호면 연출 안 함 */
let lastScrollAnim = 0
/** 길 양옆 풍경 칸 폭 (px) */
const SIDE_COL = 78

/** 풀밭 꽃잎 색 (분홍·빨강·하양·보라·주황·하늘) */
const FLOWER_COLORS = ['#ff8fb1', '#ff6b6b', '#ffffff', '#c792ea', '#ffb74d', '#81d4fa']

/** 칸마다 고정된 무작위 (장식 위치) */
const rand = (k: number) => {
  let h = Math.imul(k ^ 0x9e3779b9, 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

export function StageMap(props: { count: number; best: number; stars: Record<number, number>; maxOpen: number; onOpen: (n: number) => void; /** 아래 메뉴에 가리는 높이 — 1탄 아래로 길·풀밭이 이만큼 더 이어짐 */ bottomSpace?: number; /** 지금 탄 발판 위에 서는 병사 그림 (몸 · 도구, 2026-11-29) */ hero?: { body: string; tool: string | null } | null; /** 이미 연 10탄 묶음 선물 상자 */ claimed?: readonly number[]; onClaim?: (block: number) => void; /** 최근에 연 탄 — 지도를 열면 이 탄이 가운데 (없으면 다음 할 탄) */ focus?: number | null; lastPlayed?: number | null; /** 올라가는 연출 번호 (2026-12-20): 이 값이 지난번 연출 때보다 커졌을 때만 연출, 아니면 바로 그 자리 */ scrollAnim?: number }) {
  const { count, best, stars, maxOpen, onOpen, bottomSpace = 0, hero, claimed = [], onClaim, focus, lastPlayed, scrollAnim = 0 } = props
  const boxRef = useRef<HTMLDivElement>(null)
  // 지도 폭 (2026-11-29): 넓은 화면일수록 길 양옆에 풍경을 더 많이 — 좁으면 덜 (가로 스크롤 없이)
  const [boxW, setBoxW] = useState(360)
  useEffect(() => {
    const box = boxRef.current
    if (!box) return
    const ro = new ResizeObserver(() => setBoxW(box.clientWidth))
    ro.observe(box)
    setBoxW(box.clientWidth)
    return () => ro.disconnect()
  }, [])
  const current = Math.min(best + 1, count)
  const height = nodeY(count - 1) + TOP + bottomSpace
  /** n탄이 위에서 몇 번째 자리인가 (100탄 = 0) */
  const pos = (n: number) => count - n
  /** 위에서 i번째 자리의 가로 위치 (가운데에서 px) */
  const nodeX = (i: number) => stageOffset(count - 1 - i)
  /** "최근" 꼬리표를 놓을 쪽: 앞뒤 탄 발판이 없는 쪽 (위 탄이 왼쪽에 있으면 오른쪽 위) */
  const recentSide = (n: number) => {
    const x = nodeX(pos(n))
    const up = n < count ? nodeX(pos(n + 1)) - x : 0
    const down = n > 1 ? nodeX(pos(n - 1)) - x : 0
    // 꺾이는 탄(앞뒤가 같은 쪽 = 길 끝)은 바깥쪽이 화면 밖일 수 있어 발판 바로 위 (위 탄 발판과 안 겹치는 높이)
    if (up && down && Math.sign(up) === Math.sign(down)) return 't'
    return (up || -down) < 0 ? 'r' : 'l'
  }

  // 지도를 열면 최근에 연 탄(없으면 다음 할 탄)이 가운데 오게 (2026-11-30 사용자: 막사 갔다 와도 하던 탄으로)
  const target = focus && focus >= 1 && focus <= count ? focus : current
  useEffect(() => {
    const box = boxRef.current
    if (!box) return
    // 2026-11-30 사용자: 지도를 열면 바닥(1탄)에서 그 탄까지 쭉 올라가는 연출. 화면을 만지면 바로 멈춤.
    // 스크롤 위치만 바꾸는 일이라 가벼움 (지도 화면 CPU 1% 안팎), 동작 줄이기 설정이면 바로 그 자리로
    // 2026-12-20 사용자: 연출은 아래 메뉴 [스테이지]를 누를 때만 (scrollAnim 이 새로 올랐을 때). 출발점 = 일반 탄은 1탄 · 무한은 무한 1탄,
    //   단 무한 1탄과 MAX_RUN 탄 넘게 떨어지면 목표 아래 화면 3장 (그보다 멀면 한 프레임에 화면 한 장 가까이 건너뛰어 끊겨 보임)
    box.style.scrollBehavior = 'auto'
    const maxTop = box.scrollHeight - box.clientHeight
    const centerOf = (n: number) => Math.min(maxTop, Math.max(0, nodeY(pos(n)) - box.clientHeight / 2))
    const to = centerOf(target)
    const animate = scrollAnim > lastScrollAnim
    lastScrollAnim = Math.max(lastScrollAnim, scrollAnim)
    const MAX_RUN = 300
    const from =
      target <= LAST_NORMAL_STAGE ? maxTop : target - (LAST_NORMAL_STAGE + 1) <= MAX_RUN ? centerOf(LAST_NORMAL_STAGE + 1) : Math.min(maxTop, to + box.clientHeight * 3)
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (!animate || reduce || from - to < 120) {
      box.scrollTop = to
      box.style.scrollBehavior = ''
      return
    }
    box.scrollTop = from
    const dur = Math.min(2000, 800 + (from - to) * 0.45)
    const t0 = performance.now()
    let raf = 0
    const stop = () => {
      cancelAnimationFrame(raf)
      box.style.scrollBehavior = ''
      box.removeEventListener('pointerdown', stop)
      box.removeEventListener('wheel', stop)
      box.removeEventListener('touchstart', stop)
    }
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / dur)
      const e = k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2 // 천천히 출발 → 빨라졌다 → 천천히 멈춤
      box.scrollTop = from + (to - from) * e
      if (k < 1) raf = requestAnimationFrame(step)
      else stop()
    }
    box.addEventListener('pointerdown', stop, { passive: true })
    box.addEventListener('wheel', stop, { passive: true })
    box.addEventListener('touchstart', stop, { passive: true })
    raf = requestAnimationFrame(step)
    return stop
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, scrollAnim])

  // 꽃잎, 물결, 별은 화면 근처의 맵 구간에서만 움직인다.
  const chapterCount = Math.ceil(count / STAGES_PER_MAP)
  useEffect(() => {
    const stops = Array.from(boxRef.current?.querySelectorAll('.chapter.cherry, .chapter.sea, .chapter.space') ?? [], watchOnScreen)
    return () => stops.forEach((stop) => stop())
  }, [chapterCount])

  const chapters = Math.ceil(count / STAGES_PER_MAP)
  return (
    <div className="stage-map" ref={boxRef}>
      <div className="stage-map-inner" style={{ height }}>
        {/* 인접 띠만 겹쳐 칠해 테마 경계에서 부드럽게 섞는다. */}
        {THEME_BANDS.map(([theme, first], index) => {
          if (first > count) return null
          const next = THEME_BANDS[index + 1]?.[1]
          const top = next && next <= count ? nodeY(pos(next)) + STEP / 2 - FIELD_OVERLAP : 0
          const bottom = first === 1 ? height : nodeY(pos(first)) + STEP / 2 + FIELD_OVERLAP
          const field = theme === 'ice' ? ' snowfield' : theme === 'space' ? ' spacefield' : ''
          return <div key={theme} className={`theme-field ${theme}${field}`} style={{ top, height: bottom - top }} aria-hidden />
        })}

        {/* 맵(알파벳)마다 띠 */}
        {Array.from({ length: chapters }, (_, c) => {
          // 이 맵의 탄 first~last (1부터). 화면에선 last 가 위, first 가 아래
          const first = c * STAGES_PER_MAP + 1
          const last = Math.min(first + STAGES_PER_MAP - 1, count)
          const topPos = pos(last)
          const bottomPos = pos(first)
          const top = topPos ? (nodeY(topPos - 1) + nodeY(topPos)) / 2 : 0
          const bottom = bottomPos === count - 1 ? height : (nodeY(bottomPos) + nodeY(bottomPos + 1)) / 2
          const theme = chapterTheme(c)
          const startsTheme = first === THEME_START[theme]
          return (
            <div key={c} className={`chapter ${theme}`} style={{ top, height: bottom - top }}>
              {/* (얼음 맵 눈송이는 2026-12-02 뺌: 설원 디자인 뒤로 CSS 에서 늘 숨겨져 있어 DOM 만 182개 남아 있었음) */}
              {/* 우주 맵 (2026-11-30): 정적인 배경 별 사이로 큰 별 세 개가 반짝 (보일 때만, opacity·transform 만) */}
              {startsTheme && (
                <span className={`chapter-sign theme-sign ${nodeX(bottomPos) >= 0 ? 'left' : 'right'}`} style={{ top: nodeY(bottomPos) - top - 14 }}>
                  {THEME_LABEL[theme]}
                  {first > LAST_NORMAL_STAGE && <small className="inf">{stageShort(first)}</small>}
                </span>
              )}
              {(theme === 'cherry' || theme === 'sea') && (
                <svg className="chapter-drift" viewBox="0 0 100 36" aria-hidden>
                  {theme === 'cherry'
                    ? <path d="M3 5q7-4 9 0-3 6-9 0Zm66 9q6-6 10-2-3 7-10 2ZM23 27q5-5 8-2-2 6-8 2Z" fill="#fff1f5" />
                    : <path d="M3 5q5-3 10 0m55 11q5-4 12 0M25 26q7-4 14 0" fill="none" stroke="#aee9e2" strokeLinecap="round" />}
                </svg>
              )}
              {theme === 'space' && (
                <span
                  className="twinkle"
                  aria-hidden
                  style={{
                    animationDuration: `${2.4 + rand(c * 19) * 1.6}s`,
                    animationDelay: `${-rand(c * 11 + 2) * 4}s`,
                  }}
                >
                  {Array.from({ length: 3 }, (_, k) => (
                    <svg
                      viewBox="0 0 16 16"
                      key={k}
                      style={{
                        left: `${3 + rand(c * 41 + k) * 94}%`,
                        top: `${5 + rand(c * 23 + k + 4) * 90}%`,
                        width: `${11 + Math.floor(rand(c * 9 + k + 1) * 6)}px`,
                      }}
                    >
                      <path d="M8 0 Q9 7 16 8 Q9 9 8 16 Q7 9 0 8 Q7 7 8 0Z" />
                    </svg>
                  ))}
                </span>
              )}
            </div>
          )
        })}

        {/* 풀밭 장식 (꽃·풀) */}
        {Array.from({ length: Math.floor(count * 0.7) }, (_, k) => {
          // 장식이 놓인 자리의 탄 → 그 구간이 얼음이면 눈송이
          const y = rand(k + 999) * height
          const n = Math.min(count, Math.max(1, count - Math.round((y - TOP) / STEP)))
          const theme = stageTheme(n)
          const ice = theme === 'ice'
          // 발판 길은 가운데 띠를 차지 → 장식은 양옆 가장자리에만 (2026-11-29)
          const side = rand(k)
          const xPct = side < 0.5 ? 3 + side * 24 : 85 + (side - 0.5) * 24
          const left = `${xPct}%`
          // 풀밭: 가끔(약 40%) 색 있는 꽃 — 꽃잎 5장 + 노란 꽃술 (2026-11-28)
          if (theme === 'space')
            return (
              <svg key={k} className="deco space-star" aria-hidden viewBox="0 0 16 16" width="10" height="10" style={{ left, top: y }}>
                <path d="M8 0 Q9 7 16 8 Q9 9 8 16 Q7 9 0 8 Q7 7 8 0Z" fill={rand(k + 77) < 0.5 ? '#ffdf87' : '#a79aeb'} />
              </svg>
            )
          if (theme === 'cherry' || theme === 'sea' || theme === 'sand') {
            return (
              <svg key={k} className={`deco ${theme}`} viewBox="0 0 18 16" width="13" height="12" aria-hidden style={{ left, top: y }}>
                {theme === 'cherry' ? <path d="M2 12Q3 4 12 4l-1 3 4-1Q12 14 2 12Z" fill="#ffe7ef" stroke="#ca7798" />
                  : theme === 'sea' ? <path d="M1 6q4-3 8 0t8 0M5 12q4-3 8-1" fill="none" stroke="#bff2e8" strokeWidth="1.6" strokeLinecap="round" />
                  : <path d="m3 12 3-7 5 1 4 6Z" fill="#fff2d0" stroke="#ba916f" />}
              </svg>
            )
          }
          if (!ice && rand(k + 333) < 0.4) {
            const color = FLOWER_COLORS[Math.floor(rand(k + 444) * FLOWER_COLORS.length)]!
            const size = 13 + Math.floor(rand(k + 555) * 7)
            return (
              <svg key={k} className="deco flower" viewBox="-10 -10 20 20" width={size} height={size} style={{ left, top: y, transform: `translate(-50%, -50%) rotate(${Math.floor(rand(k + 666) * 72)}deg)` }}>
                {[0, 72, 144, 216, 288].map((r) => (
                  <ellipse key={r} cx="0" cy="-4.6" rx="3.2" ry="4.4" transform={`rotate(${r})`} fill={color} stroke="rgba(63,49,35,0.45)" strokeWidth="0.8" />
                ))}
                <circle r="2.6" fill="#ffd54f" stroke="rgba(63,49,35,0.45)" strokeWidth="0.8" />
              </svg>
            )
          }
          return (
            <svg key={k} className={`deco ${ice ? 'ice' : ''}`} viewBox="0 0 16 16" width="11" height="11" aria-hidden style={{ left, top: y }}>
              {ice ? (
                <path d="M8 1v14M2 4.5l12 7M2 11.5l12-7M6 3l2 2 2-2m-4 10 2-2 2 2" stroke="#fff" strokeWidth="1.4" strokeLinecap="round" fill="none" />
              ) : (
                <path d="M8 14C4 12 2 8 3 5c3 0 5 2 5 5 0-4 2-6 5-7 1 4-1 8-5 11Z" fill="#d5efb0" />
              )}
            </svg>
          )
        })}

        {EDGE_ART.filter(({ from }) => from <= count).flatMap(({ from, art }) => (
          (['left', 'right'] as const).map((side) => (
            <img key={`${from}-${side}`} src={art} alt="" className={`theme-edge ${side}`} style={{ top: nodeY(pos(from)) + (side === 'left' ? 4 : 30) }} decoding="async" />
          ))
        ))}

        {/* 설원 가장자리의 빙벽과 얼음 결정 */}
        {SNOW_ART.filter(({ stage }) => stage <= count).map(({ stage, side, art, flip, offsetY }) => (
          <img key={`${stage}-${side}`} src={art} alt="" className={`snow-art ${side}${art === snowCliff ? '' : ' inset'}${flip ? ' mirrored' : ''}`} style={{ top: nodeY(pos(stage)) + offsetY }} decoding="async" />
        ))}

        {/* 길 양옆 넓은 풍경 (2026-11-29): 길 바깥 빈 땅을 SIDE_COL 폭 칸으로 나눠, 두 탄마다 칸마다 일부에만 소품.
            화면이 넓을수록 칸이 많아져 풍경이 많아지고, 좁으면(280px) 칸이 없어 안 나옴. 위치는 탄 번호·칸 번호로 정해져 매번 같음 */}
        {(() => {
          // 길 가장자리에서 34px 넘게 떨어진 곳부터 (2026-11-29 사용자: 블럭에 붙은 것 떨어뜨리기)
          const pathHalf = ((U_MAX - U_MIN) / 2) * DX + TW / 2 + 34
          const cols = Math.max(0, Math.floor((boxW / 2 - pathHalf - 10) / SIDE_COL))
          if (!cols) return null
          const out = []
          for (let n = 1; n <= count; n += 3) {
            const pool = PROPS_OF[stageTheme(n)]
            for (let side = -1; side <= 1; side += 2) {
              for (let c = 0; c < cols; c++) {
                const r = rand(n * 101 + c * 17 + (side > 0 ? 7 : 0))
                if (r > 0.2) continue
                const x = side * (pathHalf + (c + 0.5) * SIDE_COL + (rand(n * 13 + c) - 0.5) * 24)
                const size = 40 + Math.floor(rand(n * 29 + c * 3 + side) * 20)
                out.push(
                  <Prop
                    key={`s${n}_${side}_${c}`}
                    kind={pool[Math.floor(rand(n * 7 + c * 5 + side * 3) * pool.length)]!}
                    x={`calc(50% + ${x.toFixed(1)}px)`}
                    y={nodeY(pos(n)) + Math.floor(rand(n * 3 + c) * 20)}
                    size={size}
                    z={pos(n) + 1}
                    flip={rand(n + c * 11) < 0.5}
                  />,
                )
              }
            }
          }
          return out
        })()}

        {/* 풍경 (2026-11-29): 발판 길이 한쪽 끝으로 꺾인 탄마다, 반대편 빈자리에 소품 하나 (+ 가끔 작은 것 하나 더). 얼음 맵이면 얼음 소품 */}
        {Array.from({ length: count }, (_, i) => {
          const n = i + 1
          const k = n - 1
          const u = SWING_U[k % SWING_U.length]!
          if (u !== U_MIN && u !== U_MAX) return null
          const pool = PROPS_OF[stageTheme(n)]
          const kind = pool[Math.floor(rand(n * 7 + 3) * pool.length)]!
          // 반대편 끝 자리 (가운데에서 px) — 길이 왼쪽 끝이면 오른쪽, 오른쪽 끝이면 왼쪽
          const far = (u === U_MIN ? U_MAX : U_MIN) - (U_MIN + U_MAX) / 2
          // 빈 삼각형의 가운데(그 탄 높이)에 — 위아래 발판에서 가장 먼 자리 (2026-11-29: 블럭에 붙어 보이던 것)
          const x = far * DX
          const y = nodeY(pos(n)) + 22
          const small = pool[Math.floor(rand(n * 13 + 5) * pool.length)]!
          return (
            <span key={`p${n}`} className="scenery-group">
              <Prop kind={kind} x={`calc(50% + ${x.toFixed(1)}px)`} y={y} size={48} z={pos(n) + 1} flip={rand(n * 3) < 0.5} />
              {/* 작은 것 하나 더: 길 바깥쪽으로 더 떨어진 자리, 화면 안에 들어올 때만 (좁은 화면에선 안 나옴) */}
              {rand(n * 17) < 0.45 && boxW / 2 - Math.abs(x) > 80 && <Prop kind={small} x={`calc(50% + ${(x + Math.sign(x) * 50).toFixed(1)}px)`} y={y + 14} size={32} z={pos(n) + 2} flip={rand(n * 5) < 0.5} />}
            </span>
          )
        })}

        {/* 숨은 선물 상자 (2026-11-29 사용자): 10탄 묶음을 모두 ★★★ 로 깨면 그 묶음 끝(보스 탄) 옆 빈 땅에 나타남 → 누르면 티켓. 연 상자는 사라짐 */}
        {/* 무한 묶음(∞1~∞10 …)도 똑같이 (2026-12-04 사용자) */}
        {Array.from({ length: Math.floor(count / 10) }, (_, b) => {
          const to = (b + 1) * 10
          if (claimed.includes(b) || !Array.from({ length: 10 }, (_, k) => stars[b * 10 + 1 + k] ?? 0).every((s) => s >= 3)) return null
          const u = SWING_U[(to - 1) % SWING_U.length]!
          // 보스 발판 반대쪽(길이 덜 지나는 쪽) 빈자리
          const side = u - (U_MIN + U_MAX) / 2 >= 0 ? -1 : 1
          const x = side * (((U_MAX - U_MIN) / 2) * DX + 6)
          return (
            <button key={`gift${b}`} className="gift-box" style={{ left: `calc(50% + ${x.toFixed(1)}px)`, top: nodeY(pos(to)) - 6, zIndex: count + 20 }} onClick={() => onClaim?.(b)} title={`${stageRangeName(b * 10 + 1, to)} 별 3개 선물`}>
              <Icon name="gift" />
              <small className="gift-stars" aria-hidden="true">
                {[1, 2, 3].map((k) => <Icon key={k} name="star" size="1em" />)}
              </small>
            </button>
          )
        })}

        {Array.from({ length: count }, (_, i) => {
          const n = i + 1
          const boss = n % 10 === 0
          const cleared = n <= best
          const locked = n > maxOpen
          const inf = n > LAST_NORMAL_STAGE
          const theme = stageTheme(n)
          const recentlyPlayed = n === lastPlayed && !locked
          const recentlyOpened = n === focus && !locked && !(n === current && !cleared)
          const cls = ['node', theme, (recentlyPlayed || recentlyOpened) && 'recent', inf && 'inf', cleared && `g${Math.max(1, Math.min(3, stars[n] ?? 1))}`, boss && 'boss', cleared && 'cleared', n === current && !cleared && 'current', locked && 'locked'].filter(Boolean).join(' ')
          return (
            <button
              key={n}
              className={cls}
              style={{ left: `calc(50% + ${nodeX(pos(n)).toFixed(1)}px)`, top: nodeY(pos(n)), zIndex: pos(n) + 1 /* 아래(앞) 발판일수록 위에 — 지금 탄도 같은 규칙 (2026-11-29) */ }}
              disabled={locked}
              onClick={() => onOpen(n)}
              title={`${stageName(n)}${boss ? ' · 보스' : ''}${locked ? ' · 잠김' : ''}`}
            >

              {/* 입체 발판 (2026-11-29 리뉴얼): 비스듬히 본 두께 있는 판 — 모양은 CSS(.tile) */}
              <span className="tile" aria-hidden />
              {/* 누르는 자리 = 발판 윗면 마름모 (2026-11-30 버그: 버튼 네모가 옆 발판과 겹쳐 40탄을 눌러도 앞쪽 39탄이 눌림). 이웃 마름모와 꼭짓점만 닿아 겹치지 않음 */}
              <span className="hit" data-coach={n === 1 ? 'stage-1' : undefined} style={{ width: TW, height: TH }} aria-hidden />
              {/* '도전!' 꼬리표는 뺌 (2026-11-29 사용자) — 떠 있는 발판 + 병사로 충분 */}
              {/* 지금 탄 발판 위에 우리 병사가 서서 숨 쉼 (지나간 탄엔 없음) */}
              {n === current && !cleared && !locked && hero && <StageHero body={hero.body} tool={hero.tool} />}
              {(recentlyPlayed || recentlyOpened) && (
                <span className={`recent-tag ${recentSide(n)}${recentlyPlayed ? ' played' : ''}`}>
                  {recentlyPlayed ? '최근 플레이' : '최근 열람'}
                </span>
              )}
              <span className="num">
                {/* 왕관은 숫자에 붙임 → 별이 있든 없든 숫자와 왕관 사이가 늘 같음 (2026-11-29) */}
                {boss && <span className="crown">
                  {/* 얼음 맵이면 얼음 왕관 */}
                  <Icon name={stageTheme(n) === 'ice' ? 'iceCrown' : 'crown'} />
                </span>}
                <span className="stage-number">
                  {locked && !boss && (
                    <svg className="stage-lock" viewBox="0 0 16 16" aria-hidden>
                      <path d="M5 7V5a3 3 0 0 1 6 0v2" fill="none" stroke="currentColor" strokeWidth="1.8" />
                      <rect x="3" y="6" width="10" height="8" rx="2" fill="currentColor" />
                      <path d="M8 9v2" stroke="var(--top)" strokeWidth="1.4" strokeLinecap="round" />
                    </svg>
                  )}
                  {stageShort(n)}
                </span>
              </span>
              {cleared && (
                <span className="node-stars" aria-label={`별 ${stars[n] ?? 1}개`}>
                  {[1, 2, 3].map((k) => (
                    <i key={k} className={k <= (stars[n] ?? 1) ? 'on' : ''}><Icon name="star" size="1em" /></i>
                  ))}
                </span>
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/**
 * 지도 위 병사 (2026-11-29): 스프라이트 시트의 "대기" 줄을 그대로 깔고 transform 으로 한 칸씩 넘김
 * (배경 위치를 움직이면 프레임마다 다시 칠해서 — transform 은 GPU 가 옮기기만 함, 성능 규칙)
 */
function StageHero({ body, tool }: { body: string; tool: string | null }) {
  const grid = sheetGrid(body) ?? { cols: 6, rows: 3 }
  const layer = (id: string) => {
    const url = sheetUrl(id)
    return url ? <img src={url} alt="" draggable={false} style={{ width: `${grid.cols * 100}%`, height: `${grid.rows * 100}%`, ['--cols' as string]: grid.cols }} /> : null
  }
  return (
    <span className="stage-hero" aria-hidden>
      {layer(body)}
      {tool && layer(tool)}
    </span>
  )
}
