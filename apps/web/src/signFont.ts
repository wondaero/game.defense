/** 글자 폭 (글자 크기 = 1 일 때, 굵은 글씨 어림값) */
const width = (c: string) => ('MW'.includes(c) ? 0.95 : c === 'I' ? 0.34 : 0.72)

/** 팻말 안에 들어가는 글자 크기 (글자 묶기 2~3자, 2026-12-23): 한 글자 크기 base, 팻말 안쪽 폭 inner 를 넘으면 줄임 */
export const signFont = (letters: string, base: number, inner: number) =>
  Math.min(base, Math.floor((inner / [...letters].reduce((n, c) => n + width(c), 0)) * 10) / 10)
