import { memo, useState } from 'react'
import { LETTER_RANGES, LETTER_SWAP_COST, STAT_TIERS, unitLetter, WORD_INFO, WORDS, activeWords, spareLetters, type UnitInstance } from '@def/defense'
import { showRichAlert } from './dialog.tsx'

/**
 * 사령관 알파벳 · 단어 버프 화면 조각 (2026-12-11, 엔진 규칙은 packages/defense/src/words.ts).
 * 소소한 덤이라 배치 화면에는 사령관 글자가 있을 때만 한 줄로 보임
 */

/** 단어 설명 창 (막사 · 배치 화면 공용) */
/** 단어 이름순 (2026-12-11 사용자) */
export const WORDS_BY_NAME = [...WORDS].sort()

/** 단어에 쓰이는 글자 (단어가 늘면 저절로 바뀜) */
const WORD_LETTERS = new Set(WORDS.join(''))

/**
 * 글자 바꾸기 색 구간을 글자 칸으로 나열 (2026-12-11 사용자): 색 점 · 이름 · [A][B]…
 * 칸 모양 3가지 (2026-12-11 사용자: 가진 것과 필요한 것을 나눠서 둘 다 보여 줘):
 *  - 가진 글자 = 꽉 찬 칸 (여러 개면 ×2) — 단어에 안 쓰이는 글자면 회색으로 꽉 참
 *  - 필요한 글자(단어에 쓰이는데 아직 없음) = 청록 테두리 빈칸
 *  - 안 쓰이는 글자 = 흐린 칸 (나오기는 함)
 * have 를 안 주면(설정 안내) 가진 글자 구분 없이 필요/안 쓰임만
 */
/** 한 색 구간 글자 칸 (글자 바꾸기 막대, 2026-12-11 사용자: "K~O" 대신 나열). 칸 모양은 LetterRanges 와 같음 */
export function LetterTierTiles({ tier, have }: { tier: 1 | 2 | 3 | 4 | 5; have: readonly string[] }) {
  const n = new Map<string, number>()
  for (const l of have) n.set(l, (n.get(l) ?? 0) + 1)
  return (
    <span className="lr-tiles inline">
      {[...LETTER_RANGES[tier]].map((c) => {
        const need = WORD_LETTERS.has(c)
        const cls = (n.get(c) ?? 0) > 0 ? (need ? 'own' : 'own off') : need ? 'need' : 'off'
        return (
          <span key={c} className={`letter-tile sm ${cls}`}>
            {c}
            {(n.get(c) ?? 0) > 1 && <i className="lr-count">×{n.get(c)}</i>}
          </span>
        )
      })}
    </span>
  )
}

export function LetterRanges({ count, have, haveLabel = '가진 글자' }: { /** 이름 옆에 재료 인원 (예: 20명) */ count?: number; /** 가진(출전한) 사령관 글자, 중복 포함 */ have?: readonly string[]; haveLabel?: string }) {
  const n = new Map<string, number>()
  for (const l of have ?? []) n.set(l, (n.get(l) ?? 0) + 1)
  const cls = (c: string) => {
    const need = WORD_LETTERS.has(c)
    if ((n.get(c) ?? 0) > 0) return need ? 'own' : 'own off'
    return need ? 'need' : 'off'
  }
  return (
    <div className="letter-ranges">
      <div className="lr-legend">
        {have && (
          <span>
            <span className="letter-tile sm own">A</span> {haveLabel}
          </span>
        )}
        <span>
          <span className="letter-tile sm need">A</span> {have ? '필요한데 없는 알파벳' : '단어에 쓰이는 알파벳'}
        </span>
        <span>
          <span className="letter-tile sm off">B</span> 안 쓰이는 알파벳
        </span>
      </div>
      {([1, 2, 3, 4, 5] as const).map((t) => (
        <div key={t} className="lr-row">
          <span className="lr-name">
            <b className={`tl-dot t${t}`} /> {STAT_TIERS[t - 1]!.name}
            {count ? <small> {count}명</small> : null}
          </span>
          <span className="lr-tiles">
            {[...LETTER_RANGES[t]].map((c) => (
              <span key={c} className={`letter-tile sm ${cls(c)}`}>
                {c}
                {(n.get(c) ?? 0) > 1 && <i className="lr-count">×{n.get(c)}</i>}
              </span>
            ))}
          </span>
        </div>
      ))}
      <p className="lr-note">안 쓰이는 알파벳도 바꾸기로 나오지만 지금 단어에는 안 쓰여요.</p>
    </div>
  )
}

/**
 * 가진 글자를 한 글자 한 칸으로 (2026-12-25 사용자가 고른 1번 시안): ×2 = 가진 수, 주황 = 넘침, 빨강 = 안 씀.
 * extraOnly = 넘치는 글자만 (막사 목록 — 안 쓰는 글자는 줄마다 꼬리표가 이미 있음)
 */
export function SpareTiles({ letters, extraOnly }: { letters: readonly string[]; extraOnly?: boolean }) {
  const { unused, extra } = spareLetters(letters)
  const over = new Set(extra.map(([l]) => l))
  const off = new Set(unused.map(([l]) => l))
  const n = new Map<string, number>()
  for (const l of letters) n.set(l, (n.get(l) ?? 0) + 1)
  const list = [...n].filter(([l]) => !extraOnly || over.has(l)).sort(([a], [b]) => (a < b ? -1 : 1))
  if (!list.length) return null
  return (
    <span className="spare-tiles">
      {list.map(([l, c]) => (
        <span key={l} className={`letter-tile sm sign${over.has(l) ? ' over' : off.has(l) ? ' unused' : ''}`}>
          {l}
          {c > 1 && <i>×{c}</i>}
        </span>
      ))}
    </span>
  )
}

/** 단어 철자 칸: 모인 글자만 채움 — S·W 만 있으면 [S]LO[W] (같은 글자가 두 번이면 모인 수만큼만) */
function WordSpell({ word, letters, items = [] }: { word: string; letters: readonly string[]; /** 황금 상자 알파벳 (2026-12-15) — 사령관 글자를 먼저 쓰고 모자란 칸을 팻말 칸으로 */ items?: readonly string[] }) {
  const have = new Map<string, number>()
  for (const l of letters) have.set(l, (have.get(l) ?? 0) + 1)
  const item = new Map<string, number>()
  for (const l of items) item.set(l, (item.get(l) ?? 0) + 1)
  return (
    <span className="wg-spell" aria-label={word}>
      {[...word].map((c, i) => {
        const n = have.get(c) ?? 0
        if (n > 0) have.set(c, n - 1)
        const k = n > 0 ? 0 : (item.get(c) ?? 0)
        if (k > 0) item.set(c, k - 1)
        return (
          <b key={i} className={n > 0 ? 'on' : k > 0 ? 'on item' : ''}>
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
export function showWordGuide(letters: readonly string[] = [], mode: 'deployed' | 'owned' = 'deployed', selectedLetter?: string, /** 황금 상자 알파벳 (2026-12-15 사용자: 병사 알파벳과 구분) — owned 면 가진 것, deployed 면 판에 놓인 것 */ items: readonly string[] = []): Promise<unknown> {
  const on = new Set(mode === 'owned' ? [] : activeWords([...letters, ...items]))
  const boxLetters = mode === 'owned' ? items : [...letters, ...items]
  const spare = spareLetters(boxLetters)
  return showRichAlert(
    <div className="word-guide">
      <div className="wg-items">
        <div className="wg-items-head">
          {mode === 'owned' ? '가진 알파벳 병사' : '모인 알파벳'} <small>{mode === 'owned' ? '(상점 상자 · 사령관 알파벳과 따로)' : '(출전한 사령관 + 놓은 알파벳 병사)'}</small>
        </div>
        {/* 막사 = 알파벳 병사만 (사령관 글자는 누구를 내보내느냐에 따라 달라짐) · 배치 · 진행 = 나간 사령관까지 합쳐서 */}
        {boxLetters.length ? <SpareTiles letters={boxLetters} /> : <span className="wg-items-none">{mode === 'owned' ? '없음 · 상점 10만·5만 상자에서 나와요.' : '없음'}</span>}
        {(spare.extra.length > 0 || spare.unused.length > 0) && (
          <span className="spare-legend">
            {spare.extra.length > 0 && (
              <span>
                <i className="over" /> 넘치는 글자
              </span>
            )}
            {spare.unused.length > 0 && (
              <span>
                <i className="unused" /> 안 쓰는 글자
              </span>
            )}
          </span>
        )}
      </div>
      <ul>
        {WORDS_BY_NAME.map((w) => (
          <li key={w} className={on.has(w) ? 'done' : ''}>
            <div className="wg-head">
              <WordSpell word={w} letters={letters} items={items} />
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
            청록 네모 = 막사에 있는 사령관 알파벳 · 크림색 팻말 = 상점 상자에서 얻은 알파벳 병사예요.
            <br />
          </>
        )}
        출전한 사령관 알파벳과 판에 놓은 팻말의 글자로 단어 철자를 모두 모으면 단어가 완성돼요. 순서와 자리는 상관없어요. 팻말을 든 병사는 배치 칸을 써요. 공격하지 않고 출전 인원에도 안 세요. 완성 단어는 출전 병사 모두의 공격이 맞을 때마다 단어별로 10% 확률로 터져요. 단어끼리는 같은 알파벳을 같이 써요.
      </p>
      <p className="wg-note wg-swap">알파벳 바꾸기: 같은 색 병사 {LETTER_SWAP_COST}명 → 그 색 알파벳 중 하나 · 섞인 {LETTER_SWAP_COST}명 → A~Z 중 하나 (무작위)</p>
      <LetterRanges have={letters} haveLabel={mode === 'owned' ? '가진 알파벳' : '출전한 알파벳'} />
    </div>,
    '사령관 알파벳 · 단어',
    { header: selectedLetter && <p className="wg-selected-letter">이 병사의 알파벳 <span className="letter-tile">{selectedLetter}</span></p> },
  )
}

/** 출전 사령관 글자 → 모인 글자 · 완성 단어 (배치 · 진행 화면, 2026-12-11 사용자). 사령관 글자가 하나도 없으면 안 그림 */
export const WordBar = memo(function WordBar({ units, extraLetters, onOpen, foldable }: { units: readonly UnitInstance[]; /** 판에 놓인 황금 상자 알파벳 (2026-12-15) */ extraLetters?: readonly string[]; /** 설명 창 열기 (진행 화면은 일시정지를 감싸서 줌) */ onOpen?: (letters: string[], items: string[]) => void; /** 접기 (배치 화면 고정 머리, 2026-12-17 사용자): 처음엔 한 줄 요약, 눌러서 펼침 */ foldable?: boolean }) {
  const [open, setOpen] = useState(false)
  const unitLetters = units.map(unitLetter).filter((l): l is string => !!l).sort()
  const items = [...(extraLetters ?? [])].sort()
  if (!unitLetters.length && !items.length) return null
  const letters = [...unitLetters, ...items]
  const on = activeWords(letters)
  const guide = () => (onOpen ? onOpen(unitLetters, items) : void showWordGuide(unitLetters, 'deployed', undefined, items))
  if (foldable && !open) {
    // 알파벳이 많아져도 고정 머리 높이가 늘지 않게 한 줄만 (2026-12-18 사용자: 단어 수 + 완성 단어 이름, 넘치면 … · 오른쪽 큰 화살표 · 줄 전체가 펼치기)
    return (
      <div className="word-bar fold">
        <button className="wb-toggle" aria-expanded={false} aria-label={`알파벳 ${letters.length}개 · 완성 단어 ${on.length}개 펼치기`} onClick={() => setOpen(true)}>
          <span className="wb-count">
            단어 <b>{on.length}</b>
          </span>
          <span className={on.length ? 'wb-line' : 'wb-line none'}>{on.length ? on.join(' · ') : '완성 단어 없음'}</span>
          <span className="wb-caret" aria-hidden="true">▾</span>
        </button>
      </div>
    )
  }
  if (foldable) {
    // 펼침: 알파벳 전부 · 완성 단어 + 맨 아래 [더보기] → 설명 창 (2026-12-18 사용자: 작은 ? 대신)
    return (
      <div className="word-bar fold open">
        <button className="wb-toggle" aria-expanded aria-label="알파벳 접기" onClick={() => setOpen(false)}>
          <WordRows unitLetters={unitLetters} items={items} on={on} />
          <span className="wb-caret" aria-hidden="true">▴</span>
        </button>
        <button className="wb-more" onClick={guide}>
          더보기 ›
        </button>
      </div>
    )
  }
  return (
    <button className="word-bar" onClick={guide} aria-label="사령관 단어 설명">
      <WordRows unitLetters={unitLetters} items={items} on={on} />
      <span className="wb-q">?</span>
    </button>
  )
})

function WordRows({ unitLetters, items, on }: { unitLetters: string[]; items: string[]; on: ReturnType<typeof activeWords> }) {
  return (
    <>
      <span className="wb-row">
        <span className="wb-k">모인 알파벳</span>
        <span className="wb-letters">
          {unitLetters.map((l, i) => (
            <b key={i}>{l}</b>
          ))}
          {items.map((l, i) => (
            <b key={`i${i}`} className="item">
              {l}
            </b>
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
    </>
  )
}
