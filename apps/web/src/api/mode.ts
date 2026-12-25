/**
 * 이 기기가 어디에 저장하나 (2026-12-25). 로그인하기 전엔 지금까지처럼 이 기기(local) — 로그인 코드는 그때 받지 않음
 */
const MODE = 'defense.mode.v1'
const FLOW = 'defense.flow.v1'
export const isServerMode = () => localStorage.getItem(MODE) === 'server'
export const setServerMode = (on: boolean) => (on ? localStorage.setItem(MODE, 'server') : localStorage.removeItem(MODE))

/** 구글 · 카카오 화면에 다녀오는 동안 하던 일 */
export type Flow = { kind: 'login' } | { kind: 'link'; code: string }
export const saveFlow = (f: Flow) => sessionStorage.setItem(FLOW, JSON.stringify(f))
export function takeFlow(): Flow | null {
  const raw = sessionStorage.getItem(FLOW)
  sessionStorage.removeItem(FLOW)
  // 다녀온 흔적이 주소에 없으면(중간에 뒤로 가기) 하던 일을 잊음
  if (!raw || !/[?&#](code|error)=/.test(location.search + location.hash)) return null
  return JSON.parse(raw) as Flow
}
