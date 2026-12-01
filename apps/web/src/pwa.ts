/**
 * PWA (2026-11-28): 서비스 워커 등록 · 새 버전 알림 · 앱 설치.
 * - 새 버전: 바로 바꾸지 않고 needRefresh 를 켬 → 화면의 "새 버전" 띠에서 사용자가 누르면 적용 (게임 도중 끊기지 않게)
 * - 새 버전 확인 (2026-11-30 사용자): 브라우저는 앱을 열 때만 확인해서, 켜 둔 채면 늦게 앎 → 아무 버튼이나 누를 때 · 앱으로 돌아왔을 때 확인 (최소 UPDATE_CHECK_GAP_MS 간격, 작은 sw.js 하나만 받음)
 * - 판이 진행 중이면 "새 버전" 띠를 숨겼다가 끝나면 보여 줌 (setPlaying)
 * - 설치: 안드로이드·PC 크롬은 beforeinstallprompt 를 받아 두었다가 설치 버튼에서 띄움. 아이폰은 이 기능이 없어 "공유 → 홈 화면에 추가" 안내
 */
import { useEffect, useState } from 'react'
import { registerSW } from 'virtual:pwa-register'

type Listener = () => void
const listeners = new Set<Listener>()
const emit = () => listeners.forEach((f) => f())

let needRefresh = false
/** 개발자 미리 보기 (2026-12-01): 새 버전 안내 창을 그냥 띄움 — 업데이트를 누르면 새로고침만 */
let preview = false
export function previewUpdate() {
  preview = true
  needRefresh = true
  emit()
}
/** 판 진행 중 (이때는 새 버전 띠를 숨김) */
let playing = false
/** 새 버전 확인 최소 간격 (*임시* 2분) */
const UPDATE_CHECK_GAP_MS = 2 * 60 * 1000
let swReg: ServiceWorkerRegistration | null = null
let lastCheck = 0
/** 새 버전이 있나 확인 (간격 안이면 건너뜀) */
export function checkForUpdate() {
  if (!swReg || needRefresh || !navigator.onLine) return
  const now = Date.now()
  if (now - lastCheck < UPDATE_CHECK_GAP_MS) return
  lastCheck = now
  void swReg.update().catch(() => {})
}
/** 화면이 판 진행 중인지 알려 줌 (App) */
export function setPlaying(on: boolean) {
  if (playing === on) return
  playing = on
  emit()
}
let applyUpdate: ((reload?: boolean) => Promise<void>) | null = null
interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}
let installEvent: InstallPromptEvent | null = null

/** 이미 홈 화면 앱으로 열렸는지 */
export const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true
export const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

export function setupPwa() {
  // 개발 서버에선 서비스 워커 안 씀 (plugin 기본값) → registerSW 는 그냥 아무 일 없음
  applyUpdate = registerSW({
    onNeedRefresh() {
      needRefresh = true
      emit()
    },
    onRegisteredSW(_url, reg) {
      swReg = reg ?? null
      lastCheck = Date.now() // 방금 열면서 확인했음
    },
  })
  // 아무 버튼이나 누르면 · 앱으로 돌아오면 확인 (간격은 checkForUpdate 가 지킴)
  document.addEventListener(
    'click',
    (e) => {
      if ((e.target as Element | null)?.closest?.('button, a, [role="button"]')) checkForUpdate()
    },
    { capture: true, passive: true },
  )
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkForUpdate()
  })
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    installEvent = e as InstallPromptEvent
    emit()
  })
  window.addEventListener('appinstalled', () => {
    installEvent = null
    emit()
  })
}

/** 화면에서 PWA 상태 쓰기 */
export function usePwa() {
  const [, tick] = useState(0)
  useEffect(() => {
    const f = () => tick((n) => n + 1)
    listeners.add(f)
    return () => void listeners.delete(f)
  }, [])
  return {
    needRefresh,
    /** 띠를 지금 보여도 되나 (판 진행 중이면 숨김) */
    showBanner: needRefresh && !playing,
    /** 미리 보기면 모든 업데이트 내용을 보여 줌 */
    preview,
    update: () => (preview ? location.reload() : void applyUpdate?.(true)),
    later: () => {
      needRefresh = false
      preview = false
      emit()
    },
    canInstall: !!installEvent,
    install: async () => {
      if (!installEvent) return
      await installEvent.prompt()
      await installEvent.userChoice
      installEvent = null
      emit()
    },
    standalone: isStandalone(),
    ios: isIOS(),
  }
}
