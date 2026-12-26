import { expect, it } from 'vitest'
import { createRngState, makeNickname, NICK_ADJECTIVES, NICK_NOUNS, randomNickname, Rng } from '../src/index.ts'

it('닉네임: 40 × 40, 겹치거나 띄어쓰기가 든 단어 없음', () => {
  for (const list of [NICK_ADJECTIVES, NICK_NOUNS]) {
    expect(new Set(list).size).toBe(40)
    for (const w of list) expect(w).toMatch(/^[가-힣]{2,5}$/)
  }
})
it('닉네임: 목록에 있는 단어만', () => {
  expect(makeNickname('용감한', '슬라임')).toBe('용감한 슬라임')
  for (const [a, n] of [['나쁜말', '슬라임'], ['용감한', '용감한'], ['용감한', undefined], [['용감한'], '슬라임']]) expect(makeNickname(a, n)).toBeNull()
  const [a, n] = randomNickname(new Rng(createRngState(7))).split(' ')
  expect(makeNickname(a, n)).not.toBeNull()
})
