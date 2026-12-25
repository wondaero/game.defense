import { describe, expect, it } from 'vitest'
import { ABILITY_KINDS, ABILITY_NAMES, MONSTER_ABILITIES, MONSTER_ABILITY_KINDS } from '@def/defense'
import { ABILITY_ADDED_AT, CODEX_NEW_DAYS, hasNewCodexEntry, isCodexNew, MONSTER_ABILITY_ADDED_AT, sortCodexKinds } from '../src/codexMeta.ts'

describe('codexMeta: 7일 NEW 배지 & 정렬', () => {
  it('추가일 포함 7일 동안만 NEW 표시, 7일이 지나면 자동 소멸', () => {
    const added = '2026-12-07'
    // 0일차 ~ 6일차 (총 7일): NEW
    expect(isCodexNew(added, new Date(2026, 11, 7))).toBe(true)
    expect(isCodexNew(added, new Date(2026, 11, 13))).toBe(true)
    // 7일 경과 (2026-12-14): NEW 소멸
    expect(isCodexNew(added, new Date(2026, 11, 14))).toBe(false)
    // 시간대 오차 1일 허용, 2일 이상 미래 날짜는 false
    expect(isCodexNew(added, new Date(2026, 11, 6))).toBe(true)
    expect(isCodexNew(added, new Date(2026, 11, 5))).toBe(false)
    // 날짜 없는 예전 능력은 항상 false
    expect(isCodexNew(undefined, new Date(2026, 11, 7))).toBe(false)
    expect(CODEX_NEW_DAYS).toBe(7)
  })

  it('현재 최신 능력들의 NEW 상태가 일주일 기준으로 정확히 전환됨', () => {
    const dec8 = new Date(2026, 11, 8)
    expect(isCodexNew(ABILITY_ADDED_AT.scatter, dec8)).toBe(true)
    expect(isCodexNew(ABILITY_ADDED_AT.chill, dec8)).toBe(true)
    expect(isCodexNew(ABILITY_ADDED_AT.checkpoint, dec8)).toBe(true)
    expect(isCodexNew(ABILITY_ADDED_AT.ghost, dec8)).toBe(false)
    expect(isCodexNew(ABILITY_ADDED_AT.construction, dec8)).toBe(true)
    expect(isCodexNew(MONSTER_ABILITY_ADDED_AT.giant, dec8)).toBe(true)
    expect(hasNewCodexEntry(dec8)).toBe(true)

    // 2026-12-14에는 12-07(scatter)은 소멸, 12-08(construction)은 유지 → 2026-12-15에 모두 소멸
    const dec14 = new Date(2026, 11, 14)
    expect(isCodexNew(ABILITY_ADDED_AT.scatter, dec14)).toBe(false)
    expect(isCodexNew(ABILITY_ADDED_AT.construction, dec14)).toBe(true)
    expect(hasNewCodexEntry(dec14)).toBe(true)

    // 2026-12-15: 12-08(construction)은 소멸, 12-11(감전·미끼)은 유지 → 2026-12-18에 모두 소멸
    const dec15 = new Date(2026, 11, 15)
    expect(isCodexNew(ABILITY_ADDED_AT.construction, dec15)).toBe(false)
    expect(isCodexNew(ABILITY_ADDED_AT.shock, dec15)).toBe(true)
    expect(isCodexNew(MONSTER_ABILITY_ADDED_AT.decoy, dec15)).toBe(true)
    expect(hasNewCodexEntry(dec15)).toBe(true)
    // 2026-12-18: 12-11(감전·미끼)은 소멸, 12-15(갑옷 부수기·약점 노출·부활·강한 부활·반사)는 유지 → 2026-12-22에 이 묶음 소멸
    const dec18 = new Date(2026, 11, 18)
    expect(isCodexNew(ABILITY_ADDED_AT.shock, dec18)).toBe(false)
    expect(isCodexNew(ABILITY_ADDED_AT.armorBreak, dec18)).toBe(true)
    expect(isCodexNew(MONSTER_ABILITY_ADDED_AT.reflect, dec18)).toBe(true)
    expect(hasNewCodexEntry(dec18)).toBe(true)
    const dec22 = new Date(2026, 11, 22)
    expect(isCodexNew(ABILITY_ADDED_AT.armorBreak, dec22)).toBe(false)
    expect(isCodexNew(ABILITY_ADDED_AT.heavyStrike, dec22)).toBe(true)
    expect(hasNewCodexEntry(dec22)).toBe(true)
    // 2026-12-23: 12-16(몰빵) 소멸, 12-19(지뢰)는 2026-12-25까지 유지 → 2026-12-26에 모두 소멸
    const dec23 = new Date(2026, 11, 23)
    expect(isCodexNew(ABILITY_ADDED_AT.heavyStrike, dec23)).toBe(false)
    expect(isCodexNew(ABILITY_ADDED_AT.mine, new Date(2026, 11, 25))).toBe(true)
    // 2026-12-20 더 날려 보내기 · 글자 끄기 → 2026-12-26 까지 NEW
    expect(isCodexNew(MONSTER_ABILITY_ADDED_AT.letterOff, new Date(2026, 11, 26))).toBe(true)
    expect(isCodexNew(MONSTER_ABILITY_ADDED_AT.letterOff, new Date(2026, 11, 27))).toBe(false)
    // 2026-12-23 확인사살 · 하얗게 만들기 · 구조물 점거 · 단체 순간이동 → 2026-12-29 까지 NEW
    expect(isCodexNew(ABILITY_ADDED_AT.blast, new Date(2026, 11, 29))).toBe(true)
    expect(isCodexNew(ABILITY_ADDED_AT.blast, new Date(2026, 11, 30))).toBe(false)
    // 2026-12-24 넉백 → 2026-12-30 까지 NEW, 2026-12-31 에 모두 소멸
    expect(isCodexNew(ABILITY_ADDED_AT.knockback, new Date(2026, 11, 30))).toBe(true)
    expect(hasNewCodexEntry(new Date(2026, 11, 31))).toBe(false)
  })

  it('기본 최신순(내림차순), 등록순(오름차순), 가나다순 정렬이 정확히 동작함', () => {
    const newest = sortCodexKinds(ABILITY_KINDS, ABILITY_NAMES, 'newest')
    expect(newest[0]).toBe(ABILITY_KINDS[ABILITY_KINDS.length - 1])
    expect(newest[newest.length - 1]).toBe(ABILITY_KINDS[0])

    const oldest = sortCodexKinds(ABILITY_KINDS, ABILITY_NAMES, 'oldest')
    expect(oldest).toEqual([...ABILITY_KINDS])

    const byName = sortCodexKinds(ABILITY_KINDS, ABILITY_NAMES, 'name')
    for (let i = 1; i < byName.length; i++) {
      expect(ABILITY_NAMES[byName[i - 1]!].localeCompare(ABILITY_NAMES[byName[i]!], 'ko')).toBeLessThanOrEqual(0)
    }

    const monsterNames = Object.fromEntries(MONSTER_ABILITY_KINDS.map((k) => [k, MONSTER_ABILITIES[k].name])) as Record<(typeof MONSTER_ABILITY_KINDS)[number], string>
    const monsterNewest = sortCodexKinds(MONSTER_ABILITY_KINDS, monsterNames, 'newest')
    expect(monsterNewest[0]).toBe('groupBlink')
  })
})
