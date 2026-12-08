import { useEffect, useRef } from 'react'

/**
 * 뒤로 가기로 팝업·하위 화면 닫기 (2026-11-30 사용자, 2026-12-08 다단계·타이틀 모달 보강).
 * 열린 팝업을 차례로 기억해 두고, 뒤로 가기(popstate)가 오면 화면 이동 대신 맨 위 항목만 닫은 뒤
 * 방금 빠진 기록을 그대로 다시 채워 둠 (= 화면은 제자리). 팝업마다 기록을 따로 쌓지 않아서
 * 버튼·바깥 누르기로 닫거나 화면이 바뀌며 닫혀도 브라우저 기록이 꼬이지 않음.
 * App 의 popstate 처리 맨 앞에서 handleBackClose() 를 불러, true 면 거기서 끝냄.
 */
type Entry = { close: () => void; state: unknown; restore: boolean }
const stack: Entry[] = []

/** popstate 가 왔을 때: 팝업 닫기로 처리했으면 true */
export function handleBackClose(): boolean {
  const top = stack.pop()
  if (!top) return false
  // 빠진 기록(팝업을 연 화면의 기록)을 다시 채워 둠 → 화면은 그대로 (타이틀 모달처럼 자체 push 한 경우엔 restore=false)
  if (top.restore) history.pushState(top.state, '')
  top.close()
  return true
}

/**
 * 팝업·하위 화면이 열린 동안 뒤로 가기 = close().
 * open 은 boolean 뿐 아니라 단계 문자열(예: 'statPick' → 'unit')도 받을 수 있어,
 * 뒤로 가기로 한 단계 내려갈 때 새 단계가 자동으로 스택에 다시 등록됨.
 */
export function useBackClose(open: unknown, close: () => void, opts?: { restore?: boolean }) {
  const closeRef = useRef(close)
  closeRef.current = close
  const restore = opts?.restore ?? true
  useEffect(() => {
    if (!open) return
    const entry: Entry = { close: () => closeRef.current(), state: history.state, restore }
    stack.push(entry)
    return () => {
      const i = stack.indexOf(entry)
      if (i >= 0) stack.splice(i, 1)
    }
  }, [open, restore])
}
