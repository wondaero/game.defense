import type { Rng } from './rng.ts'

/**
 * 닉네임 = 형용사 + 명사 (2026-12-26 사용자: 직접 입력 대신 고르게 → 욕설 걸러낼 필요 없음).
 * 어느 둘을 붙여도 놀림 · 야한 뜻이 안 되는 단어만. 단어를 빼도 이미 정한 닉네임은 그대로 남음
 */
export const NICK_ADJECTIVES: readonly string[] = [
  '용감한', '씩씩한', '당당한', '대담한', '든든한', '튼튼한', '날쌘', '재빠른',
  '부지런한', '꼼꼼한', '침착한', '똑똑한', '슬기로운', '느긋한', '여유로운', '조용한',
  '졸린', '배고픈', '하품하는', '궁금한', '엉뚱한', '수줍은', '춤추는', '노래하는',
  '꿈꾸는', '웃는', '달리는', '산책하는', '여행하는', '행복한', '신나는', '유쾌한',
  '명랑한', '활기찬', '다정한', '상냥한', '귀여운', '멋진', '빛나는', '신비한',
]
export const NICK_NOUNS: readonly string[] = [
  '슬라임', '사령관', '장군', '대장', '병사', '기사', '궁수', '파수꾼',
  '헬멧', '방패', '깃발', '나침반', '망원경', '종이배', '로켓', '풍선',
  '마법사', '탐험가', '모험가', '발명가', '요리사', '연주가', '정원사', '선장',
  '고양이', '강아지', '토끼', '여우', '너구리', '다람쥐', '수달', '펭귄',
  '고슴도치', '부엉이', '거북이', '판다', '눈사람', '감자', '만두', '도넛',
]

/** 목록에 있는 두 단어면 닉네임, 아니면 null. 같은 이름이 있을 때 붙는 숫자는 서버가 정함 */
export const makeNickname = (adjective: unknown, noun: unknown): string | null =>
  NICK_ADJECTIVES.includes(adjective as string) && NICK_NOUNS.includes(noun as string) ? `${adjective} ${noun}` : null
export const randomNickname = (rng: Rng) => `${NICK_ADJECTIVES[rng.int(NICK_ADJECTIVES.length)]} ${NICK_NOUNS[rng.int(NICK_NOUNS.length)]}`
