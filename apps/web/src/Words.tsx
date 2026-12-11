import { memo } from 'react'
import { LETTER_RANGES, LETTER_SWAP_COST, unitLetter, WORD_INFO, WORDS, activeWords, type UnitInstance } from '@def/defense'
import { showRichAlert } from './dialog.tsx'

/**
 * 사령관 알파벳 · 단어 버프 화면 조각 (2026-12-11, 엔진 규칙은 packages/defense/src/words.ts).
 * 소소한 덤이라 배치 화면에는 사령관 글자가 있을 때만 한 줄로 보임
 */

/** 단어 설명 창 (막사 · 배치 화면 공용) */
/** 단어 이름순 (2026-12-11 사용자) */
export const WORDS_BY_NAME = [...WORDS].sort()

/** 단어 철자 칸: 모인 글자만 채움 — S·W 만 있으면 [S]LO[W] (같은 글자가 두 번이면 모인 수만큼만) */
function WordSpell({ word, letters }: { word: string; letters: readonly string[] }) {
  const have = new Map<string, number>()
  for (const l of letters) have.set(l, (have.get(l) ?? 0) + 1)
  return (
    <span className="wg-spell" aria-label={word}>
      {[...word].map((c, i) => {
        const n = have.get(c) ?? 0
        if (n > 0) have.set(c, n - 1)
        return (
          <b key={i} className={n > 0 ? 'on' : ''}>
            {c}
          </b>
        )
      })}
    </span>
  )
}

/**
 * 단어 설명 창: 단어 이름순 · 모인 글자 표시 · 버프 설명. 닫히면 끝나는 약속을 돌려줌 (진행 중이면 그동안 일시정지, 2026-12-11 사용자).
 * mode 'owned' = 막사 사령관 상세에서 엶: 보유 사령관 글자 칸에 불만 켜고 ✓ 완성 표시는 안 함 (2026-12-11 사용자)
 */
export function showWordGuide(letters: readonly string[] = [], mode: 'deployed' | 'owned' = 'deployed'): Promise<unknown> {
  const on = new Set(mode === 'owned' ? [] : activeWords(letters))
  const ranges = ([1, 2, 3, 4, 5] as const).map((t) => `${['', '흰', '노랑', '초록', '파랑', '보라'][t]} ${LETTER_RANGES[t][0]}~${LETTER_RANGES[t].at(-1)}`).join(' · ')
  return showRichAlert(
    <div className="word-guide">
      <ul>
        {WORDS_BY_NAME.map((w) => (
          <li key={w} className={on.has(w) ? 'done' : ''}>
            <div className="wg-head">
              <WordSpell word={w} letters={letters} />
              <span className="wg-name">{WORD_INFO[w].name}</span>
              {on.has(w) && <span className="wg-done">✓ 완성</span>}
            </div>
            <p className="wg-desc">{WORD_INFO[w].desc}</p>
          </li>
        ))}
      </ul>
      <p className="wg-note">
        {mode === 'owned' && (
          <>
            불이 켜진 칸 = 막사에 있는 사령관 글자예요.
            <br />
          </>
        )}
        출전한 사령관 글자로 단어 철자가 모두 있으면(순서·자리 상관없음) 완성. 완성 단어는 출전 병사 모두의 공격이 맞을 때마다 단어별로 10% 확률로 터져요. 단어끼리는 같은 글자를 같이 써요.
        <br />
        글자 바꾸기: 같은 색 병사 {LETTER_SWAP_COST}명 → 그 색 구간 안 무작위 글자 ({ranges})
      </p>
    </div>,
    '사령관 알파벳 · 단어',
  )
}

/** 출전 사령관 글자 → 모인 글자 · 완성 단어 (배치 · 진행 화면, 2026-12-11 사용자). 사령관 글자가 하나도 없으면 안 그림 */
export const WordBar = memo(function WordBar({ units, onOpen }: { units: readonly UnitInstance[]; /** 설명 창 열기 (진행 화면은 일시정지를 감싸서 줌) */ onOpen?: (letters: string[]) => void }) {
  const letters = units.map(unitLetter).filter((l): l is string => !!l).sort()
  if (!letters.length) return null
  const on = activeWords(letters)
  return (
    <button className="word-bar" onClick={() => (onOpen ? onOpen(letters) : void showWordGuide(letters))} aria-label="사령관 단어 설명">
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
        ) : (
          <span className="wb-words none">없음</span>
        )}
      </span>
      <span className="wb-q">?</span>
    </button>
  )
})
