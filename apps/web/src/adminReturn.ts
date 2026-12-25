/** 유저 관리에서 구글 · 카카오로 로그인하러 나갔다 돌아온 것인지 (돌아오면 개발자 페이지를 바로 다시 엶) */
const KEY = 'defense.adminReturn'
export const markAdminReturn = () => sessionStorage.setItem(KEY, '1')
export function takeAdminReturn(): boolean {
  if (!sessionStorage.getItem(KEY)) return false
  sessionStorage.removeItem(KEY)
  return /[?&#](code|error)=/.test(location.search + location.hash)
}
