import { Icon } from './Icon.tsx'
import { useEffect, useRef, useState } from 'react'
import { LAST_NORMAL_STAGE, STAGES_PER_MAP, stageMapId } from '@def/defense'
import { chapterTheme, ICE_FROM, SPACE_FROM, stageName, stageShort, stageTheme, type StageTheme } from './format.ts'
import { watchOnScreen } from './onScreen.ts'
import { sheetGrid, sheetUrl } from './sprites.ts'
import { GRASS_PROPS, ICE_PROPS, Prop, SPACE_PROPS } from './Scenery.tsx'

import snowCliff from './assets/snow-cliff.svg'
import snowCrystals from './assets/snow-crystals.svg'
import snowGrass from './assets/snow-grass.svg'

const SNOW_ART = [
  { stage: 100, side: 'right', art: snowCliff, flip: false, offsetY: -9 },
  { stage: 99, side: 'left', art: snowCrystals, flip: false, offsetY: -8 },
  { stage: 96, side: 'right', art: snowCrystals, flip: true, offsetY: -20 },
  { stage: 95, side: 'left', art: snowCliff, flip: true, offsetY: -18 },
  { stage: ICE_FROM + 6, side: 'right', art: snowCliff, flip: false, offsetY: -10 },
  { stage: ICE_FROM + 3, side: 'left', art: snowCrystals, flip: false, offsetY: -8 },
  { stage: ICE_FROM, side: 'right', art: snowGrass, flip: true, offsetY: -3 },
  { stage: ICE_FROM - 1, side: 'left', art: snowGrass, flip: false, offsetY: -2 },
] as const

const PROPS_OF: Record<StageTheme, typeof GRASS_PROPS> = { grass: GRASS_PROPS, ice: ICE_PROPS, space: SPACE_PROPS }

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

export function StageMap(props: { count: number; best: number; stars: Record<number, number>; maxOpen: number; onOpen: (n: number) => void; /** 아래 메뉴에 가리는 높이 — 1탄 아래로 길·풀밭이 이만큼 더 이어짐 */ bottomSpace?: number; /** 지금 탄 발판 위에 서는 병사 그림 (몸 · 도구, 2026-11-29) */ hero?: { body: string; tool: string | null } | null; /** 이미 연 10탄 묶음 선물 상자 */ claimed?: readonly number[]; onClaim?: (block: number) => void; /** 최근에 연 탄 — 지도를 열면 이 탄이 가운데 (없으면 다음 할 탄) */ focus?: number | null; lastPlayed?: number | null }) {
  const { count, best, stars, maxOpen, onOpen, bottomSpace = 0, hero, claimed = [], onClaim, focus, lastPlayed } = props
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
    box.style.scrollBehavior = 'auto'
    const to = Math.max(0, nodeY(pos(target)) - box.clientHeight / 2)
    const from = box.scrollHeight - box.clientHeight
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (reduce || from - to < 120) {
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
  }, [target])

  // 얼음 맵의 눈 · 표지판 반짝임은 그 맵이 화면에 보일 때만 돌림 (2026-11-29, styles.css 의 [data-live])
  // — 지도엔 얼음 맵이 13개(눈송이 182개)인데 화면엔 한두 개만 보임. 안 보이는 것까지 돌면 가만히 있어도 CPU 를 씀
  const chapterCount = Math.ceil(count / STAGES_PER_MAP)
  useEffect(() => {
    const stops = Array.from(boxRef.current?.querySelectorAll('.chapter.ice, .chapter.space') ?? [], watchOnScreen)
    return () => stops.forEach((stop) => stop())
  }, [chapterCount])

  const chapters = Math.ceil(count / STAGES_PER_MAP)
  return (
    <div className="stage-map" ref={boxRef}>
      <div className="stage-map-inner" style={{ height }}>
        {/* 맵(알파벳)마다 띠 */}
        {Array.from({ length: chapters }, (_, c) => {
          // 이 맵의 탄 first~last (1부터). 화면에선 last 가 위, first 가 아래
          const first = c * STAGES_PER_MAP + 1
          const last = Math.min(first + STAGES_PER_MAP - 1, count)
          const topPos = pos(last)
          const bottomPos = pos(first)
          const top = topPos ? (nodeY(topPos - 1) + nodeY(topPos)) / 2 : 0
          const bottom = bottomPos === count - 1 ? height : (nodeY(bottomPos) + nodeY(bottomPos + 1)) / 2
          const id = stageMapId(first)
          const left = nodeX(topPos) > 0
          return (
            <div key={c} className={`chapter ${chapterTheme(c)}`} style={{ top, height: bottom - top }}>
              {/* 얼음 맵: 눈송이가 천천히 내림 (2026-11-28, CSS 애니메이션 · 위치·속도는 매번 같게) */}
              {chapterTheme(c) === 'ice' && (
                <span className="snow" aria-hidden>
                  {Array.from({ length: 14 }, (_, k) => (
                    <i
                      key={k}
                      style={{
                        left: `${4 + rand(c * 31 + k) * 92}%`,
                        animationDuration: `${5 + rand(c * 17 + k + 5) * 5}s`,
                        animationDelay: `${-rand(c * 13 + k + 9) * 10}s`,
                        fontSize: `${9 + Math.floor(rand(c * 7 + k + 3) * 9)}px`,
                        ['--sway' as string]: `${(rand(c * 5 + k) - 0.5) * 40}px`,
                      }}
                    >
                      {k % 3 === 0 ? '❄' : '•'}
                    </i>
                  ))}
                </span>
              )}
              {/* 우주 맵 (2026-11-30): 정적인 배경 별 사이로 큰 별 세 개가 반짝 (보일 때만, opacity·transform 만) */}
              {chapterTheme(c) === 'space' && (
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

        {/* 설원 (2026-11-29): 51탄부터 위는 화면 폭 전체 눈밭 — 풀밭에서 120px 에 걸쳐 서서히 바뀜 */}
        {count >= ICE_FROM && <div className="snowfield" style={{ top: 0, height: nodeY(pos(ICE_FROM)) + 40 }} aria-hidden />}
        {/* 우주 (101탄~ 무한, 2026-11-30): 눈밭 위로 깜깜한 밤하늘 + 별 · 성운 — 눈밭에서 160px 에 걸쳐 어두워짐 */}
        {count >= SPACE_FROM && <div className="spacefield" style={{ top: 0, height: nodeY(pos(SPACE_FROM)) + 60 }} aria-hidden />}

        {/* 설원 가장자리의 빙벽과 얼음 결정 */}
        {SNOW_ART.filter(({ stage }) => count >= ICE_FROM && stage <= count).map(({ stage, side, art, flip, offsetY }) => (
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
        {Array.from({ length: Math.floor(Math.min(count, LAST_NORMAL_STAGE) / 10) }, (_, b) => {
          const to = (b + 1) * 10
          if (claimed.includes(b) || !Array.from({ length: 10 }, (_, k) => stars[b * 10 + 1 + k] ?? 0).every((s) => s >= 3)) return null
          const u = SWING_U[(to - 1) % SWING_U.length]!
          // 보스 발판 반대쪽(길이 덜 지나는 쪽) 빈자리
          const side = u - (U_MIN + U_MAX) / 2 >= 0 ? -1 : 1
          const x = side * (((U_MAX - U_MIN) / 2) * DX + 6)
          return (
            <button key={`gift${b}`} className="gift-box" style={{ left: `calc(50% + ${x.toFixed(1)}px)`, top: nodeY(pos(to)) - 6, zIndex: count + 20 }} onClick={() => onClaim?.(b)} title={`${b * 10 + 1}~${to}탄 별 3개 선물`}>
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
          const cls = ['node', theme !== 'grass' && theme, (recentlyPlayed || recentlyOpened) && 'recent', inf && 'inf', cleared && `g${Math.max(1, Math.min(3, stars[n] ?? 1))}`, boss && 'boss', cleared && 'cleared', n === current && !cleared && 'current', locked && 'locked'].filter(Boolean).join(' ')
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
              <span className="hit" style={{ width: TW, height: TH }} aria-hidden />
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
