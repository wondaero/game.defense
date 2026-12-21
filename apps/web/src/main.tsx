import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { UpdateBanner } from './UpdateBanner.tsx'
import { DialogHost } from './dialog.tsx'
import { SoundAsk } from './SoundAsk.tsx'
// 글꼴 Pretendard (2026-11-28): 가변 굵기 · 필요한 글자만 나눠 받는 방식(dynamic subset) → 첫 화면에 쓰는 글자 조각만 받음
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css'
import './styles.css'
import './themes.css'
import { setupPwa } from './pwa.ts'
import { sfx } from './sound.ts'

// UI 시안 미리보기 전용 (?theme=1 / ?theme=2 / ?theme=3, 별칭 a/b/c, 또는 개발자 탭 선택값): 일반 유저는 영향 0%
const rawTheme = new URLSearchParams(location.search).get('theme')?.toLowerCase()
const mappedTheme = rawTheme === 'a' ? '1' : rawTheme === 'b' ? '2' : rawTheme === 'c' ? '3' : rawTheme
const savedTheme = (() => {
  try {
    return localStorage.getItem('defense.uiTheme.v1') ?? ''
  } catch {
    return ''
  }
})()
const uiTheme = mappedTheme === '0' ? '' : mappedTheme === '1' || mappedTheme === '2' || mappedTheme === '3' ? mappedTheme : savedTheme
if (uiTheme === '1' || uiTheme === '2' || uiTheme === '3') document.documentElement.dataset.uiTheme = uiTheme

setupPwa()

// 손가락 확대(핀치 줌)·두 번 탭 확대 막기 (2026-11-29). 아이폰 Safari 는 viewport 설정을 무시해서 제스처 이벤트도 막음
for (const t of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(t, (e) => e.preventDefault(), { passive: false })
document.addEventListener(
  'touchmove',
  (e) => {
    if (e.touches.length > 1) e.preventDefault()
  },
  { passive: false },
)
// 버튼 누름 소리 (2026-11-29): 화면의 모든 버튼(눌리는 것) — 효과음이 꺼져 있으면 sfx 가 알아서 안 냄. 판(canvas)·끌기 막대(range)는 제외
document.addEventListener(
  'pointerdown',
  (e) => {
    const b = (e.target as Element | null)?.closest?.('button, select, [role="switch"]')
    if (b && !(b as HTMLButtonElement).disabled) sfx.tap()
  },
  { capture: true, passive: true },
)
// 두 번 탭 확대는 CSS touch-action: manipulation 으로 막음 (빠른 연속 탭을 막으면 '정보 7번 누르기' 같은 빠른 터치가 안 먹어서 JS 로는 안 막음)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    <UpdateBanner />
    <DialogHost />
    <SoundAsk />
  </StrictMode>,
)
