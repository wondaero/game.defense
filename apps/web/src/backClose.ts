import { useEffect, useRef } from 'react'

/**
 * 뒤로 가기로 팝업 닫기 (2026-11-30 사용자).
 * 열린 팝업을 차례로 기억해 두고, 뒤로 가기(popstate)가 오면 화면 이동 대신 맨 위 팝업만 닫은 뒤
 * 방금 빠진 기록을 그대로 다시 채워 둠 (= 화면은 제자리). 팝업마다 기록을 따로 쌓지 않아서
 * 버튼·바깥 누르기로 닫거나 화면이 바뀌며 닫혀도 브라우저 기록이 꼬이지 않음.
 * App 의 popstate 처리 맨 앞에서 handleBackClose() 를 불러, true 면 거기서 끝냄.
 */
type Entry = { close: () => void; state: unknown }
const stack: Entry[] = []

/** popstate 가 왔을 때: 팝업 닫기로 처리했으면 true */
export function handleBackClose(): boolean {
  const top = stack.pop()
  if (!top) return false
  // 빠진 기록(팝업을 연 화면의 기록)을 다시 채워 둠 → 화면은 그대로
  history.pushState(top.state, '')
  top.close()
  return true
}

/** 팝업이 열린 동안 뒤로 가기 = close() */
export function useBackClose(open: boolean, close: () => void) {
  const closeRef = useRef(close)
  closeRef.current = close
  useEffect(() => {
    if (!open) return
    const entry: Entry = { close: () => closeRef.current(), state: history.state }
    stack.push(entry)
    return () => {
      const i = stack.indexOf(entry)
      if (i >= 0) stack.splice(i, 1)
    }
  }, [open])
}
