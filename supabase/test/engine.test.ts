import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { bundleEngine, ID_OUT, OUT } from '../../scripts/bundle-engine.mjs'
import { ACTION_TYPES } from '../functions/_shared/clean.ts'

it('서버가 쓰는 게임 규칙 묶음이 최신 (아니면 npm run server:engine)', async () => {
  const made = await bundleEngine()
  expect(readFileSync(OUT, 'utf8') === made.engine).toBe(true)
  expect(readFileSync(ID_OUT, 'utf8')).toBe(made.id)
})

it('막사 요청 종류가 서버에도 모두 있음 (새 요청을 만들면 supabase/functions/_shared/clean.ts 에도 추가)', () => {
  const src = readFileSync(new URL('../../packages/defense/src/account.ts', import.meta.url), 'utf8')
  const union = /export type BarracksAction =([\s\S]*?)\n\n/.exec(src)![1]!
  const types = [...union.matchAll(/\{\s*type: '(\w+)'/g)].map((m) => m[1]!)
  expect(types.length).toBeGreaterThan(20)
  expect([...ACTION_TYPES].sort()).toEqual([...new Set(types)].sort())
})
