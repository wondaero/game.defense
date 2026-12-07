/**
 * 화면 성능 시험용 계정 만들기 (scripts/perf-browser.mjs 가 부름).
 * vite-node scripts/perf-state.ts <탄> <덱: heavy | mixed> <저장할 파일>
 *
 * - 병사 100명: 무지개 10명(모두 특수능력 상급) + 보통 뽑기 90명 → 목록 그리기 무게도 실제와 비슷하게
 * - 덱 heavy = 전체 공격 · 광역 · 관통 · 맹독 · 자장가 위주 (판 위 효과가 가장 많이 나오는 덱), mixed = 종류 고르게
 * - 그 탄의 맵에 10명을 자동 배치해 둠, 모든 탄 열림
 */
import { writeFileSync } from 'node:fs'
import { createRngState, DEFAULT_CONFIG, MAP_DEFS, newAccount, parseMap, rollRoster, smartPlace, stageDef, statScore, topAbility, type UnitInstance } from '../packages/defense/src/index.ts'

const cfg = { ...DEFAULT_CONFIG }
const n = Number(process.argv[2] ?? 100)
const kind = process.argv[3] === 'mixed' ? 'mixed' : 'heavy'
const out = process.argv[4]
if (!out) throw new Error('저장할 파일 이름이 필요해요')

const rainbow: UnitInstance[] = []
for (let sd = 1; rainbow.length < 10 && sd < 4000; sd++) for (const u of rollRoster(cfg, createRngState(`cal-rb-${sd}`)).units) if (rainbow.length < 10 && statScore(cfg, { ...u, ability: null }) >= 88) rainbow.push({ ...u, ability: null, id: `u${rainbow.length + 1}` })
// topAbility 번호 = ABILITY_KINDS 순서 (1 광역 · 6 전체 공격 · 16 관통 · 7 맹독 · 14 자장가 · 2 치명타)
const picks = kind === 'heavy' ? [1, 6, 16, 7, 1, 6, 16, 7, 14, 2] : [0, 3, 6, 9, 12, 15, 1, 4, 7, 14]
const deck = rainbow.map((u, i) => ({ ...u, ability: topAbility(picks[i]!) }))
const rest = rollRoster(cfg, createRngState('perf-rest')).units.slice(0, 90).map((u, i) => ({ ...u, id: `u${i + 11}` }))
const stage = stageDef(n)
const map = parseMap(MAP_DEFS.find((d) => d.id === stage.mapId)!)
const account = { ...newAccount([...deck, ...rest]), best: Math.max(n, 100), gift40: true, gift100: true } // gift40/100: 늦은 선물 창이 화면을 막지 않게
const save = { rosterSeed: '시험판-1', placementsByMap: { [map.id]: smartPlace(cfg, map, deck, {}) }, unlockAll: false }
const sound = { bgm: true, sfx: true, bgmVol: 40, sfxVol: 80, replay: true }
writeFileSync(
  out,
  JSON.stringify({
    stage: n,
    deck: kind,
    mapId: map.id,
    abilities: deck.map((u) => u.ability?.kind),
    storage: { 'defense.account.v1': JSON.stringify(account), 'defense.save.v1': JSON.stringify(save), 'defense.sound.v1': JSON.stringify(sound) },
  }),
)
