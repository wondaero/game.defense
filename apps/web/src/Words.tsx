import { memo } from 'react'
import { LETTER_RANGES, LETTER_SWAP_COST, missingLetters, unitLetter, WORD_INFO, WORDS, activeWords, type UnitInstance } from '@def/defense'
import { showAlert } from './dialog.tsx'

/**
 * 사령관 알파벳 · 단어 버프 화면 조각 (2026-12-11, 엔진 규칙은 packages/defense/src/words.ts).
 * 소소한 덤이라 배치 화면에는 사령관 글자가 있을 때만 한 줄로 보임
 */

/** 단어 설명 창 (막사 · 배치 화면 공용) */
export function showWordGuide(letters: readonly string[] = []) {
  const on = new Set(activeWords(letters))
  const lines = WORDS.map((w) => {
    const miss = missingLetters(w, letters)
    const state = on.has(w) ? '✓ 켜짐' : letters.length ? `모자란 글자 ${miss.join('')}` : ''
    return `${w} (${WORD_INFO[w].name})${state ? ` · ${state}` : ''}\n  ${WORD_INFO[w].desc}`
  })
  const ranges = ([1, 2, 3, 4, 5] as const).map((t) => `${['', '흰', '노랑', '초록', '파랑', '보라'][t]} ${LETTER_RANGES[t][0]}~${LETTER_RANGES[t].at(-1)}`).join(' · ')
  void showAlert(
    `사령관마다 알파벳이 하나 있어요. 출전한 사령관 글자로 아래 단어 철자가 모두 있으면(순서·자리 상관없음) 그 단어가 켜져요.\n` +
      `켜진 단어는 출전 병사 모두의 공격이 맞을 때마다 10% 확률로 터져요. 단어끼리는 같은 글자를 같이 써요 (단어 안에 같은 글자가 두 번이면 사령관 2명).\n\n` +
      `${lines.join('\n')}\n\n` +
      `글자 바꾸기: 같은 색 병사 ${LETTER_SWAP_COST}명 → 그 색 구간 안 무작위 글자\n${ranges} (무지개·계급 병사는 재료 안 됨)`,
    '사령관 알파벳 · 단어',
  )
}

/** 출전 사령관 글자 → 모인 글자 · 완성 단어 (배치 · 진행 화면, 2026-12-11 사용자). 사령관 글자가 하나도 없으면 안 그림 */
export const WordBar = memo(function WordBar({ units }: { units: readonly UnitInstance[] }) {
  const letters = units.map(unitLetter).filter((l): l is string => !!l).sort()
  if (!letters.length) return null
  const on = activeWords(letters)
  // 완성 단어가 없으면 가장 적게 모자란 단어 하나 안내
  const near = on.length ? null : WORDS.map((w) => ({ w, miss: missingLetters(w, letters) })).sort((a, b) => a.miss.length - b.miss.length)[0]!
  return (
    <button className="word-bar" onClick={() => showWordGuide(letters)} aria-label="사령관 단어 설명">
      <span className="wb-row">
        <span className="wb-k">모인 글자</span>
        <span className="wb-letters">
          {letters.map((l, i) => (
            <b key={i}>{l}</b>
          ))}
        </span>
      </span>
      <span className="wb-row">
        <span className="wb-k">완성 단어</span>
        {on.length ? (
          <span className="wb-words">
            {on.map((w) => (
              <span key={w} className="wb-word">
                {w}
                <small>{WORD_INFO[w].name}</small>
              </span>
            ))}
          </span>
        ) : near && (
          <span className="wb-words none">
            없음 · {near.w} 까지 {near.miss.join('')} 필요
          </span>
        )}
      </span>
      <span className="wb-q">?</span>
    </button>
  )
})
