/**
 * 화면에 보이는 동안만 요소에 data-live 속성을 붙임 (2026-11-29) → CSS 에서 [data-live] 일 때만 애니메이션을 돌림.
 *
 * 끝없이 도는 CSS 애니메이션(지도의 눈 · 무지개 얼굴 틀)은 화면 밖에 있어도 브라우저가 프레임마다 스타일을 다시 계산한다
 * (화면 밖이라 칠하지 않는 요소는 GPU 에 맡기지 못하고 메인 스레드에서 돎).
 * 재 보니 지도 화면은 가만히 있어도 눈송이 182개 때문에 메인 스레드의 1/4 을 쓰고 있었음.
 */
import { useEffect, useRef } from 'react'

let io: IntersectionObserver | null = null
const observer = () =>
  (io ??= new IntersectionObserver(
    (entries) => {
      for (const e of entries) e.target.toggleAttribute('data-live', e.isIntersecting)
    },
    // 화면에 들어오기 조금 전부터 켬
    { rootMargin: '120px' },
  ))

/** el 이 화면에 보일 때만 data-live. 돌려주는 함수를 부르면 그만 지켜봄 */
export function watchOnScreen(el: Element): () => void {
  const o = observer()
  o.observe(el)
  return () => o.unobserve(el)
}

/** 이 ref 를 단 요소가 화면에 보일 때만 data-live */
export function useOnScreen<T extends Element>() {
  const ref = useRef<T>(null)
  useEffect(() => (ref.current ? watchOnScreen(ref.current) : undefined), [])
  return ref
}
