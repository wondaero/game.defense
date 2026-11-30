/** 잠깐 떴다 사라지는 안내 한 줄 (2026-11-30) — 화면 아래 가운데, 하나만 */
let el: HTMLDivElement | null = null
let timer = 0
export function showToast(text: string, ms = 2200) {
  if (!el) {
    el = document.createElement('div')
    el.className = 'toast'
    el.setAttribute('role', 'status')
    document.body.appendChild(el)
  }
  el.textContent = text
  el.classList.add('on')
  clearTimeout(timer)
  timer = window.setTimeout(() => el?.classList.remove('on'), ms)
}
