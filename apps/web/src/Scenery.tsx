/**
 * 스테이지 지도 풍경 소품 (2026-11-29): 발판 길이 한쪽 끝으로 꺾인 곳의 반대편 빈자리에 놓음.
 * 그림은 SVG 코드로 직접 (파일 없음). 64×64 칸, 발밑 = 아래 가운데. 탄 테마마다 소품을 다르게 그림
 */
const O = '#3f3123'
const SW = 1.6

export const CHERRY_PROPS = ['cherryTree', 'cottonCandy', 'petals', 'cherrySlime', 'balloonBunch'] as const
export const SAND_PROPS = ['beachBall', 'parasol', 'sandcastle', 'shell', 'sunglassesSlime'] as const
export const SEA_PROPS = ['floatSlime', 'capSlime', 'gogglesSlime', 'dolphin'] as const
type Kind = (typeof CHERRY_PROPS | typeof SAND_PROPS | typeof SEA_PROPS)[number] | 'iceberg' | 'iceBoat' | 'tree' | 'pine' | 'bush' | 'rock' | 'pond' | 'tent' | 'mushroom' | 'fence' | 'flowerSlime' | 'snowPine' | 'snowman' | 'iceRock' | 'snowHouse' | 'penguin' | 'frozenPond' | 'muffSlime' | 'planet' | 'rocket' | 'ufoSlime' | 'astroSlime' | 'crater' | 'satellite' | 'alienSlime' | 'crystal'
export const GRASS_PROPS: Kind[] = ['tree', 'pine', 'bush', 'rock', 'pond', 'tent', 'mushroom', 'fence', 'flowerSlime']
export const ICE_PROPS: Kind[] = ['snowPine', 'snowman', 'iceRock', 'snowHouse', 'penguin', 'frozenPond', 'muffSlime', 'iceberg', 'iceBoat']
/** 우주 풍경 */
export const SPACE_PROPS: Kind[] = ['planet', 'rocket', 'ufoSlime', 'astroSlime', 'crater', 'satellite', 'alienSlime', 'crystal']

/**
 * 슬라임 몸 (2026-11-29 사용자: "슬라임들이 장식품을 쓰는" 아기자기한 풍경) — 게임 속 슬라임처럼 둥근 언덕 몸 + 눈 · 웃는 입 · 볼.
 * cy = 몸 아래(땅), s = 크기 배율. 장식(모자 등)은 따로 위에 그림
 */
function slime(color: string, light: string, cy = 58, s = 1, eyes: 'open' | 'closed' = 'open') {
  const y = (v: number) => cy - v * s
  const x = (v: number) => 32 + v * s
  return (
    <>
      <path d={`M${x(-20)},${cy} Q${x(-22)},${y(20)} ${x(0)},${y(24)} Q${x(22)},${y(20)} ${x(20)},${cy} Z`} fill={color} stroke={O} strokeWidth={SW} strokeLinejoin="round" />
      <ellipse cx={x(-10)} cy={y(14)} rx={4 * s} ry={2.4 * s} fill={light} />
      {eyes === 'open' ? (
        <>
          <ellipse cx={x(-6)} cy={y(9)} rx={2.2 * s} ry={2.8 * s} fill={O} />
          <ellipse cx={x(6)} cy={y(9)} rx={2.2 * s} ry={2.8 * s} fill={O} />
          <circle cx={x(-5.2)} cy={y(10)} r={0.8 * s} fill="#fff" />
          <circle cx={x(6.8)} cy={y(10)} r={0.8 * s} fill="#fff" />
        </>
      ) : (
        <path d={`M${x(-8.5)},${y(9)} Q${x(-6)},${y(7)} ${x(-3.5)},${y(9)} M${x(3.5)},${y(9)} Q${x(6)},${y(7)} ${x(8.5)},${y(9)}`} stroke={O} strokeWidth="1.5" fill="none" strokeLinecap="round" />
      )}
      <path d={`M${x(-3)},${y(5)} Q${x(0)},${y(2.5)} ${x(3)},${y(5)}`} stroke={O} strokeWidth="1.5" fill="none" strokeLinecap="round" />
      <ellipse cx={x(-13)} cy={y(5.5)} rx={2.6 * s} ry={1.5 * s} fill="#f48fb1" opacity="0.7" />
      <ellipse cx={x(13)} cy={y(5.5)} rx={2.6 * s} ry={1.5 * s} fill="#f48fb1" opacity="0.7" />
    </>
  )
}

const shadow = (w = 22) => <ellipse cx="32" cy="60" rx={w} ry="3.5" fill="rgba(0,0,0,0.18)" />

const flower = (x: number, y: number, size: number) => (
  <g transform={`translate(${x} ${y}) scale(${size})`}>
    {[0, 72, 144, 216, 288].map((angle) => <ellipse key={angle} transform={`rotate(${angle})`} cy="-4" rx="3.3" ry="4.2" fill="#ffe0ea" stroke="#a95476" strokeWidth="0.8" />)}
    <circle r="2" fill="#ebad49" />
  </g>
)

function art(kind: Kind) {
  switch (kind) {
    case 'cherryTree':
      return <>{shadow()}<path d="M27 59l3-24-8-9 4-3 9 9 8-8 3 4-10 13 2 18Z" fill="#a27059" stroke={O} strokeWidth={SW} /><path d="M10 39Q2 29 13 23Q12 13 24 13Q36 3 44 15Q56 14 55 27Q65 35 53 42Q45 48 35 42Q24 49 15 42Z" fill="#ec9bb5" stroke={O} strokeWidth={SW} /><path d="M12 27Q17 18 25 20Q35 10 45 19Q52 18 54 27Q43 23 34 29Q23 24 12 27Z" fill="#ffc9dc" />{flower(21,29,.65)}{flower(41,24,.7)}{flower(40,38,.53)}</>
    case 'petals':
      return <>{shadow(23)}<path d="M9 58q7-15 23-12 15-7 24 12Z" fill="#ef9bb6" stroke="#985478" strokeWidth={SW} />{flower(21,51,.75)}{flower(37,49,.8)}{flower(48,55,.57)}<path d="M13 31q9-6 12 0-2 6-12 0m30 4q7-8 11-3-2 7-11 3" fill="#ffdae7" stroke="#b36c8e" /></>
    case 'cottonCandy':
      return (
        <>
          {shadow(16)}
          <path d="M26 35L40 60M47 37L31 60" fill="none" stroke={O} strokeWidth="5" strokeLinecap="round" />
          <path d="M26 35L40 60M47 37L31 60" fill="none" stroke="#fff5e5" strokeWidth="2.8" strokeLinecap="round" />
          <path d="M34 38q-4-5 1-9 1-6 7-6 3-6 10-3 7 0 8 7 5 5 0 10-1 6-8 7-7 4-12-1-5 0-6-5Z" fill="#f393b7" stroke={O} strokeWidth={SW} strokeLinejoin="round" />
          <path d="M42 28q4-5 10-4" fill="none" stroke="#ffe0ec" strokeWidth="2.8" strokeLinecap="round" />
          <path d="M9 31q-6-5-2-12-1-7 6-10 3-7 11-5 7-3 13 3 7 1 8 8 5 5 1 10 0 8-8 11-4 7-13 5-7 2-11-4-4-1-5-6Z" fill="#9cdef5" stroke={O} strokeWidth={SW} strokeLinejoin="round" />
          <path d="M13 17q2-6 9-6m-8 11 1-1" fill="none" stroke="#e9faff" strokeWidth="3" strokeLinecap="round" />
          <path d="M23 34q7 2 12-3" fill="none" stroke="#69bddb" strokeWidth="2" strokeLinecap="round" />
        </>
      )
    case 'balloonBunch': {
      const balloons = [
        [19, 13, '#f4a3c1'],
        [49, 10, '#a3dff2'],
        [10, 29, '#f8d17c'],
        [34, 22, '#a8dfb7'],
        [54, 31, '#f6ad91'],
        [25, 39, '#b8a1e6'],
        [43, 44, '#9cdaef'],
      ] as const
      const strings = balloons.map(([x, y]) => `M${x} ${y + 11}L32 63`).join(' ')
      return (
        <>
          <path d={`${strings} M32 63v12`} fill="none" stroke={O} strokeWidth="1.25" strokeLinecap="round" />
          {balloons.map(([x, y, color]) => (
            <g key={x} transform={`translate(${x} ${y})`}>
              <path d="M0 7l-2.4 4h4.8Z" fill={color} stroke={O} strokeWidth="1.1" strokeLinejoin="round" />
              <ellipse rx="8.8" ry="9.6" fill={color} stroke={O} strokeWidth={SW} />
              <ellipse cx="-3" cy="-4" rx="1.9" ry="2.8" transform="rotate(24 -3 -4)" fill="#fff" opacity=".72" />
            </g>
          ))}
        </>
      )
    }
    case 'cherrySlime':
      return <>{shadow()}{slime('#ecabbf','#ffe4ef')}{flower(44,37,1.02)}</>
    case 'beachBall':
      return <>{shadow(17)}<circle cx="32" cy="41" r="17" fill="#fff1cc" stroke={O} strokeWidth={SW} /><path d="M24 26q-16 12-5 25 0-13 18-17Q33 27 24 26Z" fill="#ef806d" /><path d="M37 34q16 4 11 15-7 10-20 8 13-9 9-23Z" fill="#52afb7" /><circle cx="37" cy="34" r="3" fill="#fff" stroke={O} /></>
    case 'parasol':
      return <>{shadow(21)}<path d="m34 29-5 29" stroke={O} strokeWidth="3" strokeLinecap="round" /><path d="M7 35q8-23 28-21 18 3 23 25-9-6-17-1-9-8-17-3-7-5-17 0Z" fill="#ef8772" stroke={O} strokeWidth={SW} /><path d="M24 35q2-15 11-21 6 8 6 24-9-8-17-3Z" fill="#fff1cb" stroke={O} /></>
    case 'sandcastle':
      return <>{shadow(25)}<path d="M9 58V35h5v5h5v-5h5v8h4V27h5v5h5v-5h5v16h4v-8h5v5h5v-5h5v23Z" fill="#e9bc75" stroke={O} strokeWidth={SW} strokeLinejoin="round" /><path d="M29 58v-8a6 6 0 0 1 12 0v8" fill="#b8824b" /><path d="M35 27V13l13 4-13 4" fill="#ef8474" stroke={O} strokeWidth="1.2" /></>
    case 'shell':
      return <>{shadow(20)}<path d="M11 51q-7-13 4-19 9-10 18 0 8 4 5 16l-11 10Z" fill="#ffe0c7" stroke={O} strokeWidth={SW} /><path d="m26 55-9-21m10 21-1-24m3 22 6-15" stroke="#d78f83" strokeWidth="1.6" /><path d="m47 38 3 6 8 1-6 5 2 8-7-4-7 4 2-8-6-5 8-1Z" fill="#f39b6d" stroke={O} strokeWidth="1.2" /></>
    case 'sunglassesSlime':
      return <>{shadow()}{slime('#efba71','#fff1be')}<path d="M19 46h26m-24 0h10v4q-5 6-10 0Zm12 0h10v4q-5 6-10 0Z" fill="#53455f" stroke={O} strokeWidth={SW} strokeLinejoin="round" /><path d="m23 48 4-1m9 1 4-1" stroke="#cbe9ed" /></>
    case 'floatSlime':
      return <>{shadow(25)}<ellipse cx="32" cy="52" rx="25" ry="9" fill="#ed8d7a" stroke={O} strokeWidth={SW} />{slime('#8ad8c7','#defff5',52,.82)}<path d="M8 53q24 10 48 0-5 12-24 10Q13 64 8 53Z" fill="#ef927a" stroke={O} strokeWidth={SW} /><path d="M21 57l-1 4m25-4 1 4" stroke="#fff1cf" strokeWidth="5" /></>
    case 'capSlime':
      return <>{shadow()}{slime('#a2e0d0','#def8f3')}<path d="M13 49q-1-19 18-19 17 0 21 16-9 0-15-6-8 9-24 9Z" fill="#e889aa" stroke={O} strokeWidth={SW} /><path d="M24 43q0-8 7-12" stroke="#ffd7eb" strokeWidth="2.6" fill="none" /></>
    case 'gogglesSlime':
      return <>{shadow()}{slime('#83cadb','#dcf6fd')}<path d="M16 46h32" stroke={O} strokeWidth="2.4" /><ellipse cx="25" cy="47" rx="6.5" ry="5.4" fill="#afe7f5" fillOpacity=".55" stroke={O} strokeWidth={SW} /><ellipse cx="39" cy="47" rx="6.5" ry="5.4" fill="#afe7f5" fillOpacity=".55" stroke={O} strokeWidth={SW} /><path d="m21 46 4-2m9 2 4-2" stroke="#fff" strokeWidth="1.5" /></>
    case 'dolphin':
      return <><path d="M8 57q8-6 17 0t17 0 15 0" stroke="#baf5ed" strokeWidth="3" fill="none" strokeLinecap="round"/><path d="M13 48q-5-24 17-25 6-11 16-10l-4 9q12 3 12 10l7 3-9 3-10-2q-14 2-20 16 3 4 2 7l-8-4-8 1Z" fill="#8bcada" stroke={O} strokeWidth={SW} strokeLinejoin="round" /><path d="M27 46q5-13 15-10l-5 8Z" fill="#63a9c1" stroke={O} strokeWidth={SW}/><circle cx="47" cy="30" r="1.6" fill={O}/></>
    case 'iceberg':
      return <>{shadow(25)}<path d="m7 48 10-17 10 1L38 13l13 15 7 23-16 9-26-3Z" fill="#9bd5ea" stroke="#386783" strokeWidth={SW} /><path d="m17 31 10 1L38 13l13 15 7 23-16-9-13 6-7-8-15 8Z" fill="#e6f9ff" /><path d="m38 18 3 12-4 6 5 6m-15-8-5 6" fill="none" stroke="#8cc7df" strokeWidth="1.5" /></>
    case 'iceBoat':
      return <>{shadow(23)}<path d="M17 45h32l-6 11H23Z" fill="#b28164" stroke={O} strokeWidth={SW} /><path d="M31 44V23m1 2 12 16H32" fill="#ffe9cd" stroke={O} strokeWidth={SW} /><path d="m8 50 9-22 25-8 12 15 3 21-14 5-28-2Z" fill="#99d9ed" fillOpacity=".55" stroke="#589dbb" strokeWidth={SW} /><path d="m15 49 7-15 15-5m6 25 9-3" stroke="#eaffff" strokeWidth="2.5" fill="none" strokeLinecap="round" /></>
    case 'tree':
      return (
        <>
          {shadow(16)}
          <rect x="28.5" y="40" width="7" height="20" rx="2" fill="#8d5a3b" stroke={O} strokeWidth={SW} />
          <circle cx="32" cy="28" r="16" fill="#4caf50" stroke={O} strokeWidth={SW} />
          <circle cx="22" cy="34" r="9" fill="#43a047" stroke={O} strokeWidth={SW} />
          <circle cx="42" cy="34" r="9" fill="#43a047" stroke={O} strokeWidth={SW} />
          <circle cx="26" cy="22" r="4" fill="#81c784" />
          <circle cx="38" cy="30" r="2" fill="#e53935" />
          <circle cx="27" cy="36" r="2" fill="#e53935" />
        </>
      )
    case 'pine':
      return (
        <>
          {shadow(13)}
          <rect x="29" y="50" width="6" height="10" fill="#8d5a3b" stroke={O} strokeWidth={SW} />
          <path d="M32,4 L48,30 L40,30 L52,50 L12,50 L24,30 L16,30 Z" fill="#2e7d32" stroke={O} strokeWidth={SW} strokeLinejoin="round" />
          <path d="M32,10 L40,24" stroke="#66bb6a" strokeWidth="2.5" strokeLinecap="round" />
        </>
      )
    case 'bush':
      return (
        <>
          {shadow(20)}
          <path d="M12,58 Q8,44 20,42 Q22,32 32,34 Q42,30 46,40 Q58,42 54,58 Z" fill="#66bb6a" stroke={O} strokeWidth={SW} strokeLinejoin="round" />
          <circle cx="24" cy="48" r="2.2" fill="#fff59d" />
          <circle cx="40" cy="45" r="2.2" fill="#f8bbd0" />
          <circle cx="34" cy="52" r="2.2" fill="#fff" />
        </>
      )
    case 'rock':
      return (
        <>
          {shadow(18)}
          <path d="M14,58 L18,42 L30,34 L44,38 L52,50 L50,58 Z" fill="#b0bec5" stroke={O} strokeWidth={SW} strokeLinejoin="round" />
          <path d="M22,44 L30,38" stroke="#eceff1" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M40,50 Q46,52 48,56" stroke="#78909c" strokeWidth="1.6" fill="none" />
        </>
      )
    case 'pond':
      return (
        <>
          <ellipse cx="32" cy="50" rx="27" ry="11" fill="#4fc3f7" stroke={O} strokeWidth={SW} />
          <ellipse cx="26" cy="47" rx="10" ry="3" fill="#b3e5fc" />
          <ellipse cx="42" cy="53" rx="5" ry="2.4" fill="#66bb6a" stroke={O} strokeWidth="1.2" />
          <path d="M12,40 L13,30 M15,41 L18,32 M50,42 L52,33" stroke="#558b2f" strokeWidth="2" strokeLinecap="round" />
        </>
      )
    case 'tent':
      return (
        <>
          {shadow(22)}
          <path d="M32,12 L56,58 L8,58 Z" fill="#ef9a9a" stroke={O} strokeWidth={SW} strokeLinejoin="round" />
          <path d="M32,12 L40,58 L24,58 Z" fill="#c62828" stroke={O} strokeWidth={SW} strokeLinejoin="round" />
          <path d="M32,12 L32,4 L42,7 L32,10" fill="#fdd835" stroke={O} strokeWidth="1.2" />
        </>
      )
    case 'mushroom':
      // 버섯 갓을 쓴 슬라임
      return (
        <>
          {shadow(17)}
          {slime('#a5d6a7', '#d7f0d8')}
          <path d="M10,40 Q10,16 32,15 Q54,16 54,40 Q32,44 10,40 Z" fill="#e53935" stroke={O} strokeWidth={SW} strokeLinejoin="round" />
          <circle cx="22" cy="27" r="3.6" fill="#fff" />
          <circle cx="36" cy="22" r="3" fill="#fff" />
          <circle cx="45" cy="32" r="2.4" fill="#fff" />
          <circle cx="29" cy="35" r="2" fill="#fff" />
        </>
      )
    case 'fence':
      return (
        <>
          {shadow(24)}
          {[10, 24, 38, 52].map((x) => (
            <path key={x} d={`M${x - 4},58 L${x - 4},40 L${x},35 L${x + 4},40 L${x + 4},58 Z`} fill="#d7a86e" stroke={O} strokeWidth={SW} strokeLinejoin="round" />
          ))}
          <rect x="6" y="44" width="52" height="5" fill="#c08a4e" stroke={O} strokeWidth="1.2" />
        </>
      )
    case 'flowerSlime':
      // 꽃 화관을 쓴 슬라임 (눈 감고 흐뭇)
      return (
        <>
          {shadow(17)}
          {slime('#f8bbd0', '#fde4ec', 58, 1, 'closed')}
          {[
            [14, 37, '#fff59d'],
            [22, 34, '#ffffff'],
            [32, 33, '#ff8a80'],
            [42, 34, '#b39ddb'],
            [50, 37, '#fff59d'],
          ].map(([cx, cy, c]) => (
            <g key={String(cx)}>
              <circle cx={Number(cx)} cy={Number(cy)} r="4.2" fill={String(c)} stroke={O} strokeWidth="1.2" />
              <circle cx={Number(cx)} cy={Number(cy)} r="1.5" fill="#ffb300" />
            </g>
          ))}
        </>
      )
    case 'snowPine':
      return (
        <>
          {shadow(13)}
          <rect x="29" y="50" width="6" height="10" fill="#8d5a3b" stroke={O} strokeWidth={SW} />
          <path d="M32,4 L48,30 L40,30 L52,50 L12,50 L24,30 L16,30 Z" fill="#2e7d5b" stroke={O} strokeWidth={SW} strokeLinejoin="round" />
          <path d="M32,4 L40,17 Q32,20 24,17 Z M22,31 Q32,35 42,31 L40,30 L24,30 Z M14,50 Q32,44 50,50 L44,40 Q32,44 20,40 Z" fill="#fff" stroke={O} strokeWidth="1.2" strokeLinejoin="round" />
        </>
      )
    case 'snowman':
      // 눈사람 슬라임: 흰 슬라임이 눈사람 차림 — 당근 코 · 실크햇 · 빨간 목도리 (얼굴은 하나)
      return (
        <>
          {shadow(18)}
          {slime('#ffffff', '#e3f2fd')}
          <path d="M31,50.2 L37.5,51.4 L31,52.4 Z" fill="#ff9800" stroke={O} strokeWidth="0.9" strokeLinejoin="round" />
          <path d="M14,56.5 Q32,61 50,56.5" stroke="#e53935" strokeWidth="4" fill="none" strokeLinecap="round" />
          <path d="M43,58 L45,63" stroke="#e53935" strokeWidth="4" strokeLinecap="round" />
          <path d="M20,36 L44,36 L41,33.5 L41,20 L23,20 L23,33.5 Z" fill="#37474f" stroke={O} strokeWidth="1.4" strokeLinejoin="round" />
          <path d="M23,30 L41,30" stroke="#e53935" strokeWidth="2.4" />
        </>
      )
    case 'iceRock':
      return (
        <>
          {shadow(18)}
          <path d="M14,58 L16,38 L26,26 L36,30 L46,22 L52,40 L50,58 Z" fill="#b3e5fc" stroke={O} strokeWidth={SW} strokeLinejoin="round" />
          <path d="M26,26 L30,44 L16,58 M46,22 L40,42 L50,58 M30,44 L40,42" stroke="#81d4fa" strokeWidth="1.4" fill="none" />
          <path d="M22,36 L26,30 M44,30 L46,26" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
        </>
      )
    case 'snowHouse':
      return (
        <>
          {shadow(24)}
          <path d="M10,58 Q10,22 32,22 Q54,22 54,58 Z" fill="#f5fbff" stroke={O} strokeWidth={SW} />
          <path d="M14,46 L50,46 M12,36 L52,36 M20,28 L44,28 M24,36 L24,46 M40,36 L40,46 M32,22 L32,28 M32,46 L32,58" stroke="#b3d4e6" strokeWidth="1.3" fill="none" />
          <path d="M24,58 Q24,46 32,46 Q40,46 40,58 Z" fill="#455a64" stroke={O} strokeWidth={SW} />
        </>
      )
    case 'penguin':
      // 펭귄 모자 쓴 슬라임 (2026-11-29 사용자: 펭귄 대신) — 우리 슬라임 몸 + 펭귄 머리 모양 털모자
      return (
        <>
          {shadow(17)}
          <path d="M12,58 Q10,38 32,34 Q54,38 52,58 Z" fill="#9ad66f" stroke={O} strokeWidth={SW} strokeLinejoin="round" />
          <ellipse cx="22" cy="44" rx="4" ry="2.4" fill="#c5e9a8" />
          <ellipse cx="26" cy="49" rx="2.2" ry="2.8" fill={O} />
          <ellipse cx="38" cy="49" rx="2.2" ry="2.8" fill={O} />
          <circle cx="26.8" cy="48" r="0.8" fill="#fff" />
          <circle cx="38.8" cy="48" r="0.8" fill="#fff" />
          <path d="M29,53 Q32,55.5 35,53" stroke={O} strokeWidth="1.5" fill="none" strokeLinecap="round" />
          <ellipse cx="19" cy="52.5" rx="2.6" ry="1.5" fill="#f48fb1" opacity="0.7" />
          <ellipse cx="45" cy="52.5" rx="2.6" ry="1.5" fill="#f48fb1" opacity="0.7" />
          {/* 펭귄 모자: 검은 머리 + 흰 얼굴 + 주황 부리 + 눈, 아래 흰 털 테 */}
          <path d="M14,40 Q14,14 32,13 Q50,14 50,40 Z" fill="#263238" stroke={O} strokeWidth={SW} strokeLinejoin="round" />
          <path d="M22,38 Q21,22 32,21 Q43,22 42,38 Z" fill="#fff" />
          <circle cx="28" cy="27" r="1.6" fill={O} />
          <circle cx="36" cy="27" r="1.6" fill={O} />
          <path d="M29.5,30 L34.5,30 L32,33.6 Z" fill="#ffa000" stroke={O} strokeWidth="0.9" strokeLinejoin="round" />
          <rect x="12" y="37" width="40" height="6" rx="3" fill="#eceff1" stroke={O} strokeWidth="1.3" />
        </>
      )
    case 'muffSlime':
      // 털 귀마개 + 목도리 한 하늘색 슬라임
      return (
        <>
          {shadow(17)}
          {slime('#90caf9', '#d6ecfd')}
          <path d="M12,40 Q14,24 32,22 Q50,24 52,40" stroke="#5d4037" strokeWidth="3" fill="none" strokeLinecap="round" />
          <circle cx="12" cy="42" r="6.5" fill="#ff8a80" stroke={O} strokeWidth={SW} />
          <circle cx="52" cy="42" r="6.5" fill="#ff8a80" stroke={O} strokeWidth={SW} />
          <circle cx="10.5" cy="40" r="2" fill="#ffccbc" />
          <circle cx="50.5" cy="40" r="2" fill="#ffccbc" />
        </>
      )
    case 'planet':
      // 고리 행성 (떠 있음 — 그림자 없음)
      return (
        <>
          <path d="M6,40 Q32,26 58,34" stroke="#ffcc80" strokeWidth="4" fill="none" strokeLinecap="round" opacity="0.55" />
          <circle cx="32" cy="34" r="15" fill="#ff8a65" stroke={O} strokeWidth={SW} />
          <path d="M19,28 Q32,32 45,27 M18,37 Q32,41 46,36" stroke="#e64a19" strokeWidth="2.4" fill="none" opacity="0.6" />
          <circle cx="26" cy="27" r="3.6" fill="#ffccbc" opacity="0.8" />
          <path d="M6,40 Q32,48 58,34" stroke="#ffcc80" strokeWidth="4" fill="none" strokeLinecap="round" />
          <path d="M6,40 Q32,48 58,34" stroke={O} strokeWidth="1" fill="none" opacity="0.5" />
          <circle cx="54" cy="14" r="1.6" fill="#fff" />
          <circle cx="10" cy="20" r="1.2" fill="#fff" />
        </>
      )
    case 'rocket':
      return (
        <>
          {shadow(14)}
          <path d="M26,50 Q22,58 30,62 L34,62 Q42,58 38,50 Z" fill="#ffb300" opacity="0.9" />
          <path d="M28,50 Q27,56 32,59 Q37,56 36,50 Z" fill="#fff59d" />
          <path d="M22,48 L14,56 L16,44 L24,38 Z M42,48 L50,56 L48,44 L40,38 Z" fill="#e53935" stroke={O} strokeWidth={SW} strokeLinejoin="round" />
          <path d="M32,4 Q44,16 42,50 L22,50 Q20,16 32,4 Z" fill="#eceff1" stroke={O} strokeWidth={SW} strokeLinejoin="round" />
          <path d="M32,4 Q38,9 40,15 L24,15 Q26,9 32,4 Z" fill="#e53935" stroke={O} strokeWidth="1.2" strokeLinejoin="round" />
          <circle cx="32" cy="27" r="6" fill="#4fc3f7" stroke={O} strokeWidth={SW} />
          <circle cx="30" cy="25" r="2" fill="#e1f5fe" />
        </>
      )
    case 'ufoSlime':
      // UFO 를 탄 슬라임 (유리 뚜껑 안에 초록 슬라임, 아래로 빛)
      return (
        <>
          <path d="M22,44 L14,62 L50,62 L42,44 Z" fill="#b2ff59" opacity="0.28" />
          <path d="M18,34 Q18,12 32,12 Q46,12 46,34 Z" fill="#b3e5fc" opacity="0.55" stroke={O} strokeWidth={SW} />
          <path d="M22,34 Q22,22 32,21 Q42,22 42,34 Z" fill="#76d275" stroke={O} strokeWidth="1.2" />
          <ellipse cx="28.5" cy="28" rx="1.4" ry="1.8" fill={O} />
          <ellipse cx="35.5" cy="28" rx="1.4" ry="1.8" fill={O} />
          <path d="M30,31.5 Q32,33 34,31.5" stroke={O} strokeWidth="1.1" fill="none" strokeLinecap="round" />
          <path d="M23,17 Q26,14 29,15" stroke="#fff" strokeWidth="1.8" fill="none" strokeLinecap="round" />
          <ellipse cx="32" cy="38" rx="27" ry="8" fill="#90a4ae" stroke={O} strokeWidth={SW} />
          <ellipse cx="32" cy="36" rx="22" ry="4" fill="#cfd8dc" />
          {[14, 25, 39, 50].map((x) => (
            <circle key={x} cx={x} cy="40" r="2" fill={x % 2 ? '#ffeb3b' : '#ff80ab'} stroke={O} strokeWidth="0.8" />
          ))}
        </>
      )
    case 'astroSlime':
      // 우주복 헬멧(유리 공)을 쓴 슬라임
      return (
        <>
          {shadow(18)}
          {slime('#ce93d8', '#f3e5f5')}
          <circle cx="32" cy="44" r="21" fill="#e1f5fe" opacity="0.3" stroke="#eceff1" strokeWidth="2.4" />
          <path d="M18,36 Q20,28 28,25" stroke="#fff" strokeWidth="2.4" fill="none" strokeLinecap="round" opacity="0.9" />
          <path d="M32,23 L32,14" stroke="#eceff1" strokeWidth="2" />
          <circle cx="32" cy="13" r="3" fill="#ff5252" stroke={O} strokeWidth="1.2" />
        </>
      )
    case 'crater':
      return (
        <>
          <ellipse cx="32" cy="50" rx="26" ry="10" fill="#c5c1ec" stroke={O} strokeWidth={SW} />
          <ellipse cx="32" cy="51" rx="17" ry="6" fill="#7470ad" />
          <path d="M17,53 Q32,59 47,53" stroke="#e8e6ff" strokeWidth="2" fill="none" />
          <circle cx="52" cy="44" r="3" fill="#c5c1ec" stroke={O} strokeWidth="1" />
          <circle cx="12" cy="42" r="2" fill="#c5c1ec" stroke={O} strokeWidth="1" />
        </>
      )
    case 'satellite':
      return (
        <>
          <rect x="4" y="24" width="18" height="12" fill="#1e88e5" stroke={O} strokeWidth={SW} />
          <rect x="42" y="24" width="18" height="12" fill="#1e88e5" stroke={O} strokeWidth={SW} />
          <path d="M10,24 L10,36 M16,24 L16,36 M48,24 L48,36 M54,24 L54,36 M4,30 L22,30 M42,30 L60,30" stroke="#90caf9" strokeWidth="1" />
          <path d="M22,30 L42,30" stroke={O} strokeWidth="2" />
          <rect x="25" y="22" width="14" height="16" rx="3" fill="#ffd54f" stroke={O} strokeWidth={SW} />
          <path d="M32,22 L32,14" stroke={O} strokeWidth="1.6" />
          <path d="M26,14 Q32,8 38,14" stroke={O} strokeWidth="1.6" fill="#eceff1" />
        </>
      )
    case 'alienSlime':
      // 더듬이 달린 외계 슬라임 (눈 셋)
      return (
        <>
          {shadow(17)}
          <path d="M12,58 Q10,36 32,32 Q54,36 52,58 Z" fill="#69f0ae" stroke={O} strokeWidth={SW} strokeLinejoin="round" />
          <path d="M24,34 Q20,24 16,20 M40,34 Q44,24 48,20" stroke={O} strokeWidth="1.8" fill="none" strokeLinecap="round" />
          <circle cx="16" cy="19" r="3.4" fill="#ff80ab" stroke={O} strokeWidth="1.2" />
          <circle cx="48" cy="19" r="3.4" fill="#ff80ab" stroke={O} strokeWidth="1.2" />
          <ellipse cx="22" cy="42" rx="4" ry="2.4" fill="#b9f6ca" />
          {[24, 32, 40].map((x, i) => (
            <g key={x}>
              <circle cx={x} cy={i === 1 ? 44 : 47} r="3.2" fill="#fff" stroke={O} strokeWidth="1" />
              <circle cx={x + 0.6} cy={i === 1 ? 44.4 : 47.4} r="1.5" fill={O} />
            </g>
          ))}
          <path d="M28,53 Q32,56 36,53" stroke={O} strokeWidth="1.5" fill="none" strokeLinecap="round" />
        </>
      )
    case 'crystal':
      return (
        <>
          {shadow(16)}
          <path d="M20,58 L16,38 L22,30 L28,40 L26,58 Z" fill="#b388ff" stroke={O} strokeWidth={SW} strokeLinejoin="round" />
          <path d="M40,58 L42,34 L48,28 L52,40 L48,58 Z" fill="#80deea" stroke={O} strokeWidth={SW} strokeLinejoin="round" />
          <path d="M26,58 L28,22 L34,12 L40,22 L40,58 Z" fill="#ea80fc" stroke={O} strokeWidth={SW} strokeLinejoin="round" />
          <path d="M31,22 L34,16 L34,50" stroke="#fff" strokeWidth="2" fill="none" strokeLinecap="round" opacity="0.8" />
          <path d="M44,34 L47,30" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
        </>
      )
    case 'frozenPond':
      return (
        <>
          <ellipse cx="32" cy="50" rx="27" ry="11" fill="#d6efff" stroke={O} strokeWidth={SW} />
          <path d="M14,48 L26,52 L34,46 L48,51" stroke="#9fd3f2" strokeWidth="1.4" fill="none" />
          <path d="M20,46 L28,44 M38,54 L46,53" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
        </>
      )
  }
}

/** 풍경 소품 하나 (x·y = 발밑 가운데, 지도 좌표 px) */
export function Prop({ kind, x, y, size, z, flip }: { kind: Kind; x: string; y: number; size: number; z: number; flip?: boolean }) {
  return (
    <svg className="scenery" viewBox="0 0 64 64" width={size} height={size} style={{ left: x, top: y - size * 0.94, zIndex: z, transform: `translateX(-50%)${flip ? ' scaleX(-1)' : ''}` }} aria-hidden>
      {art(kind)}
    </svg>
  )
}
