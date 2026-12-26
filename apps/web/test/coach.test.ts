import { describe, expect, it } from 'vitest'
import { coachHints, type CoachState } from '../src/coach.ts'

const s = (x: Partial<CoachState> & { units?: number; draw?: number; best?: number; gold?: number }): CoachState =>
  ({ screen: 'select', tab: 'stages', placed: 0, cleared: null, ...x, account: { units: Array(x.units ?? 0).fill({}), tickets: { draw: x.draw ?? 0, statNormal: 3 }, best: x.best ?? 0, gold: x.gold ?? 0 } }) as unknown as CoachState
const first = (x: Parameters<typeof s>[0]) => coachHints(s(x))[0]?.at.replace(/.*"(.*)".*/, '$1')

describe('처음 안내', () => {
  it('지금 상황에 맞는 버튼', () => {
    expect(first({ draw: 5 })).toBe('tab-barracks')
    expect(first({ draw: 5, screen: 'prepare' })).toBe('go-barracks')
    expect(first({ draw: 4, units: 1, tab: 'barracks' })).toBe('draw-all')
    expect(first({ units: 5, tab: 'barracks' })).toBe('tab-stages')
    expect(first({ units: 5 })).toBe('stage-1')
    expect(first({ units: 5, screen: 'prepare' })).toBe('auto-ok')
    expect(first({ units: 5, screen: 'prepare', placed: 5 })).toBe('start')
    expect(first({ units: 5, screen: 'result', cleared: false, draw: 1 })).toBe('result-barracks')
    expect(first({ units: 5, screen: 'result', cleared: false, gold: 500 })).toBe('result-shop')
    expect(first({ units: 5, screen: 'result', cleared: true, best: 1 })).toBe('next')
  })
  it('싸우는 중 · 딴 화면 · 오래 한 사람에겐 없음', () => {
    expect(coachHints(s({ draw: 5, screen: 'play' }))).toEqual([])
    expect(coachHints(s({ draw: 5, tab: 'settings' }))).toEqual([])
    expect(coachHints(s({ units: 100, tab: 'barracks', best: 477 }))).toEqual([])
    expect(coachHints(s({ units: 5, screen: 'result', cleared: false, draw: 1, best: 477 }))).toEqual([])
  })
})
