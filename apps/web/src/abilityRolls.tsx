import {
  ABILITY_COOLDOWN_MS,
  AGI_COPY_MS,
  BLAST_WINDOW_MS, KNOCK_BOSS_CELLS,
  DANGER_MAX,
  FRENZY_MS,
  HYPNOSIS_CELLS,
  ICE_TILE_MS,
  LULLABY_MS,
  LULLABY_WAKE_HITS,
  ROLL_TABLE,
  SPLASH_RADIUS,
  TEAM_LEVEL_MS,
  type Ability,
  SPIKE_HIT_BP,
  SPIKE_MAX,
  SWAMP_HIT_BP,
  SWAMP_MAX,
  MINE_MAX,
  CHECKPOINT_HIT_BP,
  CHECKPOINT_MAX,
  CHECKPOINT_MS,
  CHILL_MS,
  ARMOR_BREAK_MS,
  CURSE_MS,
  SCATTER_RADIUS,
} from '@def/defense'

/**
 * 특수능력 설명을 "뽑을 수 있는 값 전부 + 이 캐릭이 뽑은 값 표시"로 (2026-11-28)
 * 예) 5 / 10 / 15% 확률로 0.5 / 1 / 1.5초 스턴 — 뽑힌 값만 굵게 + 밑줄, 나머지는 옅게
 * 값 후보는 엔진 ROLL_TABLE 그대로 (수치가 바뀌면 같이 바뀜)
 */
type Part = string | { opts: string[]; pick: number; unit?: string }
const pct = (bp: number) => `${bp / 100}`
const sec = (ms: number) => `${ms / 1000}`
const pickOf = <T,>(opts: readonly T[], v: T) => Math.max(0, opts.indexOf(v))
// 뽑기 후보에 없는 값(개발자 모드로 직접 넣은 확률 등)은 그 값만 보여 줌 (2026-11-29)
const o = <T,>(opts: readonly T[], v: T, fmt: (x: T) => string, unit?: string): Part => (opts.includes(v) ? { opts: opts.map(fmt), pick: pickOf(opts, v), unit } : { opts: [fmt(v)], pick: 0, unit })
const cd = (k: Ability['kind']) => (ABILITY_COOLDOWN_MS[k] ? [`쿨타임 ${sec(ABILITY_COOLDOWN_MS[k])}초`] : [])

function parts(a: Ability): { main: Part[]; notes: Part[][] } {
  const t = ROLL_TABLE
  const chance = (opts: readonly number[]) => o(opts, a.chanceBp, pct, '%')
  switch (a.kind) {
    case 'stun':
      return { main: [chance(t.stun.chanceBp), ' 확률로 ', o(t.stun.durationMs, a.durationMs, sec, '초'), ' 스턴'], notes: [['쿨타임 없음'], ['풀린 뒤 1초 면역 (기절·면역 중 미발동)']] }
    case 'splash':
      return { main: [chance(t.splash.chanceBp), ` 확률로 맞힌 자리 중심 ${SPLASH_RADIUS * 2 + 1}×${SPLASH_RADIUS * 2 + 1} 광역공격`], notes: [] }
    case 'crit':
      return { main: [chance(t.crit.chanceBp), ' 확률로 2배 데미지'], notes: [['피해 = 공격력×2 − 방어력']] }
    case 'obstacle': {
      const amount = a.obstacle === 'damage' ? o(t.obstacle.damageBp, a.amountBp, pct, '%') : o(t.obstacle.slowBp, a.amountBp, pct, '%')
      return {
        main: [chance(t.obstacle.chanceBp), ' 확률로 길 무작위 칸에 ', a.obstacle === 'damage' ? '철조망 ' : '공사중 구역 ', o(t.obstacle.count, a.count ?? 1, String, '개')],
        notes: a.obstacle === 'damage' ? [['슬라임이 처음 밟을 때 ', `${SPIKE_HIT_BP / 100}%`, ' 확률로 최대 체력의 ', amount], ['판 전체 최대 ', `${SPIKE_MAX}개`], ['판당 1회']] : [['공사중 칸에 들어갈 때 ', `${SWAMP_HIT_BP / 100}%`, ' 확률로 지나가는 동안 속도 −', amount], ['판 전체 최대 ', `${SWAMP_MAX}개`], ['판당 1회']],
      }
    }
    case 'mine':
      return {
        main: [chance(t.mine.chanceBp), ' 확률로 길 무작위 칸에 지뢰 ', o(t.mine.count, a.count, String, '개')],
        notes: [['슬라임이 처음 밟으면 그 자리 3×3 슬라임 모두 최대 체력의 ', o(t.mine.amountBp, a.amountBp, pct, '%')], ['방어 무시 · 지뢰마다 마리당 한 번 · 뭉칠수록 여러 번 터짐'], ['판 전체 최대 ', `${MINE_MAX}개`], ['판당 1회']],
      }
    case 'knockback':
      return {
        main: [chance(t.knockback.chanceBp), ' 확률로 때린 슬라임을 ', o(t.knockback.cells, a.cells, String, '칸'), ' 뒤로 밀어냄'],
        notes: [['왕은 ', `${KNOCK_BOSS_CELLS}칸`], ['밀리는 동안은 또 안 밀림 · 슬라임이 버틸 수 있음']],
      }
    case 'blast':
      return {
        main: ['맞힌 슬라임이 ', `${BLAST_WINDOW_MS / 1000}초`, ' 안에 죽으면 그 자리가 폭발 — ', o(t.blast.radius, a.radius, (v) => `${v * 2 + 1}×${v * 2 + 1}`, ''), ' 안 슬라임 모두 최대 체력의 ', o(t.blast.pctBp, a.pctBp, pct, '%')],
        notes: [['누가 잡아도 발동 · 방어 무시 · 왕도'], ['폭발로 죽은 슬라임은 다시 안 터짐']],
      }
    case 'construction':
      return {
        main: [chance(t.construction.chanceBp), ' 확률로 길 무작위 칸에 공사중 구역 ', o(t.construction.count, a.count, String, '개')],
        notes: [['공사중 칸에 들어갈 때 ', `${SWAMP_HIT_BP / 100}%`, ' 확률로 지나가는 동안 속도 −', o(t.construction.slowBp, a.slowBp, pct, '%')], ['판 전체 최대 ', `${SWAMP_MAX}개`], ['판당 1회']],
      }
    case 'recall':
      return {
        main: [chance(t.recall.chanceBp), ' 확률로 때린 슬라임을 출발지로'],
        notes: [['쿨타임 ', o(t.recall.cooldownMs, a.cooldownMs ?? 18_000, sec, '초')]],
      }
    case 'teamLevel':
      return {
        main: [chance(t.teamLevel.chanceBp), ` 확률로 ${sec(TEAM_LEVEL_MS)}초 동안 아군 전체 능력치 레벨 +`, o(t.teamLevel.level, a.level, String)],
        notes: [
          ['쿨타임 ', o(t.teamLevel.cooldownMs, a.cooldownMs ?? (a.stat === 'all' ? 8000 : 12_000), sec, '초')],
          ['중첩 안 됨 (높은 단계만)'],
          ['사기 충전 배수 전 선계산'],
        ],
      }
    case 'allAttack':
      return { main: [chance(t.allAttack.chanceBp), ' 확률로 맵에 있는 슬라임 전체 공격'], notes: [['피해 = 공격력 − 방어력'], ...cd(a.kind).map((x) => [x])] }
    case 'poison':
      return { main: [chance(t.poison.chanceBp), ' 확률로 죽을 때까지 1초마다 공격력의 ', o(t.poison.pctBp, a.pctBp, pct, '%')], notes: [['방어 무시'], ['슬라임당 한 번']] }
    case 'boostAll':
      return { main: ['공격력·사거리·공속·명중률·저항 모두 × ', o(t.boost.mulBp, a.mulBp, (m) => `${m / 10000}`)], notes: [['항상'], ['반올림 (사거리 2 × 1.3 = 3칸)'], ['최대를 넘을 수 있음'], ['봉인되면 원래 값']] }
    case 'frenzy':
      return { main: [chance(t.frenzy.chanceBp), ` 확률로 ${sec(FRENZY_MS)}초 동안 공속 2배 · 명중률 2배`], notes: [['쿨타임 ', o(t.frenzy.cooldownMs, a.cooldownMs, sec, '초')]] }
    case 'hawkeye':
      return { main: ['사거리 +', o(t.hawkeye.plus, a.plus, String)], notes: [['항상'], ['봉인되면 원래 사거리']] }
    case 'goldSpoon':
      return { main: ['출전해서 깨면 탄 골드 × ', o(t.goldSpoon.mulBp, a.mulBp, (m) => `${m / 10000}`)], notes: [['전투 효과 없음'], ['금수저가 여럿이면 가장 높은 것 하나'], ['우두머리 +100 은 그대로']] }
    case 'ghost':
      return { main: ['출전 인원에 안 셈 (한 명 더 출전)'], notes: [['깍두기가 여럿이면 한 명만'], ['다른 효과 없음']] }
    case 'squareRange':
      return { main: ['사거리 모양이 네모 (사거리 1 = 3×3 · 2 = 5×5 · 3 = 7×7 …)'], notes: [['항상'], ['레벨업·사기 충전으로 오른 사거리도 네모'], ['봉인되면 원래 모양']] }
    case 'hypnosis':
      return { main: [chance(t.hypnosis.chanceBp), ` 확률로 때린 슬라임이 ${HYPNOSIS_CELLS}칸 뒤로 갔다가 다시 옴`], notes: [['슬라임당 한 번']] }
    case 'instakill':
      return { main: [chance(t.instakill.chanceBp), ' 확률로 때린 슬라임 즉사'], notes: [['왕에겐 안 통함']] }
    case 'iceTile':
      return {
        main: [chance(t.iceTile.chanceBp), ` 확률로 때린 슬라임이 있는 칸의 슬라임 모두 ${sec(ICE_TILE_MS)}초 얼림`],
        notes: [['쿨타임 ', o(t.iceTile.cooldownMs, a.cooldownMs ?? 3000, sec, '초')]],
      }
    case 'lullaby':
      return { main: [chance(t.lullaby.chanceBp), ` 확률로 슬라임 모두 ${sec(LULLABY_MS)}초 잠듦`], notes: [[`${LULLABY_WAKE_HITS}대 맞으면 깸`], ...cd(a.kind).map((x) => [x])] }
    case 'agiCopy':
      return { main: [chance(t.agiCopy.chanceBp), ` 확률로 때린 슬라임의 회피를 ${sec(AGI_COPY_MS)}초 동안 내 명중률에 더함`], notes: cd(a.kind).map((x) => [x]) }
    case 'pierce':
      return { main: [chance(t.pierce.chanceBp), ' 확률로 관통: 레이저가 지나가는 칸의 슬라임 모두 피해'], notes: [['병사 → 맞은 슬라임 방향으로 판 끝까지 양쪽'], ['피해 = 공격력 − 방어력'], ['슬라임마다 명중 판정']] }
    case 'multishot':
      return { main: [chance(t.multishot.chanceBp), ' 확률로 사거리 안 슬라임 최대 ', o(t.multishot.count, a.count, String, '마리'), ' 함께 공격'], notes: [['맞힌 대상 포함'], ['출구에 가까운 순'], ['슬라임마다 명중 판정'], ['피해 = 공격력 − 방어력']] }
    case 'mark':
      return {
        main: [chance(t.mark.chanceBp), ' 확률로 때린 슬라임에 표적 (공격력 × ', o(t.mark.mulBp, a.mulBp ?? 10_000, (m) => `${m / 10000}`), '배)'],
        notes: [['죽거나 통과할 때까지 사거리와 상관없이 그것만 공격'], ['표적이 있는 동안 다시 안 걸림']],
      }
    case 'danger':
      return { main: [chance(t.danger.chanceBp), ' 확률로 길 무작위 빈칸에 위험지역 1칸: 그 칸의 슬라임은 모든 병사의 공격이 무조건 명중'], notes: [['판 끝까지'], ['판당 1회'], [`판 전체 최대 ${DANGER_MAX}칸`], ['특수능력 저항은 그대로']] }
    case 'checkpoint':
      return {
        main: [chance(t.checkpoint.chanceBp), ' 확률로 길 무작위 빈칸에 검문 차단기 ', o(t.checkpoint.count, a.count, String, '개'), `: 지나가는 슬라임마다 ${CHECKPOINT_HIT_BP / 100}% 확률로 ${CHECKPOINT_MS / 1000}초 멈추고 그동안 방어·회피·속도 절반`],
        notes: [['판당 1회'], [`판 전체 최대 ${CHECKPOINT_MAX}개`], ['보스도 걸림']],
      }
    case 'chill':
      return { main: [chance(t.chill.chanceBp), ' 확률로 때린 슬라임 이동 속도 −', o(t.chill.slowBp, a.slowBp, pct, '%'), `, ${sec(CHILL_MS)}초 동안`], notes: [['슬라임의 얼림에 안 걸림'], ['여러 번 걸리면 센 쪽 하나'], ['공사중과 겹치면 센 쪽 하나'], ...cd(a.kind).map((x) => [x])] }
    case 'scatter': {
      const w = SCATTER_RADIUS * 2 + 1
      return { main: ['평타 공격력 ', o(t.scatter.mainBp, a.mainBp, pct, '%'), ` · 맞힌 슬라임 둘레 ${w}×${w} 슬라임 모두 공격력 `, o(t.scatter.splashBp, a.splashBp, pct, '%'), ' 피해'], notes: [['피해 = 공격력×% − 방어력'], ['명중할 때만 둘레 피해'], ['항상'], ['봉인되면 원래 평타']] }
    }
    case 'shock':
      return { main: [chance(t.shock.chanceBp), ' 확률로 벼락 발동: 평타와 따로 때린 슬라임 지금 체력의 ', o(t.shock.pctBp, a.pctBp, pct, '%'), '를 더 깎음'], notes: [['방어 무시'], ['왕도 깎임'], ['빗나가도 발동']] }
    case 'armorBreak':
      return { main: [chance(t.armorBreak.chanceBp), ' 확률로 때린 슬라임 방어력 −', o(t.armorBreak.amountBp, a.amountBp, pct, '%'), `, ${sec(ARMOR_BREAK_MS)}초 동안`], notes: [['여러 번 걸리면 센 쪽 하나'], ['왕도 걸림'], ['빗나가도 발동'], ['슬라임 회피로 저항']] }
    case 'heavyStrike':
      return {
        main: ['사거리 1칸 · 공속 1 · 평타 공격력 ×', o(t.heavyStrike.multiplier, a.multiplier, String)],
        notes: [['항상 적용 · 공속 1은 초당 한 번 공격'], ['명중하면 배율을 곱한 뒤 슬라임 방어 뺌'], ['호크아이(+1/+2/+3칸)와 함께면 사거리 2/3/4칸 · 슬롯 순서 상관없음'], ['봉인되면 원래 사거리·공속·평타']],
      }
    case 'curse':
      return { main: [chance(t.curse.chanceBp), ` 확률로 약점 노출: ${sec(CURSE_MS)}초 동안 때린 슬라임이 받는 피해 ×`, o(t.curse.mulBp, a.mulBp, (v) => String(v / 10000))], notes: [['방어를 뺀 뒤 피해에 곱함'], ['여러 번 걸리면 센 쪽 하나'], ['왕도 걸림'], ['빗나가도 발동'], ['슬라임 회피로 저항']] }
    case 'random':
      return { main: [chance(t.random.chanceBp), ' 확률로 흉내내기: 광역·2배 데미지·맹독·최면·즉사·관통·멀티샷 중 하나'], notes: [['나온 능력은 가장 낮은 수치'], ['쿨타임 없는 능력만']] }
  }
}

function Render({ ps, all }: { ps: Part[]; all?: boolean }) {
  return (
    <>
      {ps.map((p, i) =>
        typeof p === 'string' ? (
          <span key={i}>{p}</span>
        ) : p.opts.length === 1 ? (
          <span key={i}>
            {p.opts[0]}
            {p.unit}
          </span>
        ) : (
          <span key={i} className="roll">
            {p.opts.map((x, j) => (
              <span key={j}>
                {/* 5개 이상 후보는 공백 없는 '/' 압축으로 280px에서도 한 줄 그루핑 유지 */}
                {j > 0 && <span className="roll-sep">{p.opts.length >= 5 ? '/' : ' / '}</span>}
                <span className={all ? 'roll-any' : j === p.pick ? 'roll-pick' : 'roll-other'}>{x}</span>
              </span>
            ))}
            {p.unit}
          </span>
        ),
      )}
    </>
  )
}

/** 캐릭 자세히 창용 특수능력 설명 (뽑을 수 있는 값 전부, 뽑힌 값 강조) */
export function AbilityRolls({ ability, all }: { ability: Ability; /** 도감: 강조 없이 후보만 */ all?: boolean }) {
  const { main, notes } = parts(ability)
  return (
    <>
      <span className="ab-desc rolls">
        <Render ps={main} all={all} />
      </span>
      {notes.length > 0 && (
        <span className="ab-note">
          {notes.map((n, i) => (
            <span key={i}>
              {i > 0 && ' · '}
              <Render ps={n} all={all} />
            </span>
          ))}
        </span>
      )}
    </>
  )
}

/** 도감용: 종류마다 대표 능력 하나 (값은 후보 전부 보여 주므로 아무거나) */
export function sampleAbility(kind: Ability['kind']): Ability {
  const t = ROLL_TABLE
  switch (kind) {
    case 'stun':
      return { kind, chanceBp: t.stun.chanceBp[0], durationMs: t.stun.durationMs[0] }
    case 'obstacle':
      return { kind, chanceBp: t.obstacle.chanceBp[0], obstacle: 'damage', amountBp: t.obstacle.damageBp[0], count: t.obstacle.count[0] }
    case 'mine':
      return { kind, chanceBp: t.mine.chanceBp[0], amountBp: t.mine.amountBp[0], count: t.mine.count[0] }
    case 'knockback':
      return { kind, chanceBp: t.knockback.chanceBp[0], cells: t.knockback.cells[0] }
    case 'blast':
      return { kind, chanceBp: 0, pctBp: t.blast.pctBp[0], radius: t.blast.radius[0] }
    case 'construction':
      return { kind, chanceBp: t.construction.chanceBp[0], slowBp: t.construction.slowBp[0], count: t.construction.count[0] }
    case 'recall':
      return { kind, chanceBp: t.recall.chanceBp[0], cooldownMs: t.recall.cooldownMs[0] }
    case 'teamLevel':
      return { kind, chanceBp: t.teamLevel.chanceBp[0], stat: 'all', level: t.teamLevel.level[0], cooldownMs: t.teamLevel.cooldownMs[0] }
    case 'poison':
      return { kind, chanceBp: t.poison.chanceBp[0], pctBp: t.poison.pctBp[0] }
    case 'boostAll':
      return { kind, chanceBp: 0, mulBp: t.boost.mulBp[0] }
    case 'frenzy':
      return { kind, chanceBp: t.frenzy.chanceBp[0], cooldownMs: t.frenzy.cooldownMs[0] }
    case 'hawkeye':
      return { kind, chanceBp: 0, plus: t.hawkeye.plus[0] }
    case 'iceTile':
      return { kind, chanceBp: t.iceTile.chanceBp[0], cooldownMs: t.iceTile.cooldownMs[0] }
    case 'squareRange':
    case 'ghost':
      return { kind, chanceBp: 0 }
    case 'goldSpoon':
      return { kind, chanceBp: 0, mulBp: t.goldSpoon.mulBp[0] }
    case 'multishot':
      return { kind, chanceBp: t.multishot.chanceBp[0], count: t.multishot.count[0] }
    case 'mark':
      return { kind, chanceBp: t.mark.chanceBp[0], mulBp: t.mark.mulBp[0] }
    case 'checkpoint':
      return { kind, chanceBp: t.checkpoint.chanceBp[0], count: t.checkpoint.count[0] }
    case 'chill':
      return { kind, chanceBp: t.chill.chanceBp[0], slowBp: t.chill.slowBp[0] }
    case 'scatter':
      return { kind, chanceBp: 0, mainBp: t.scatter.mainBp[0], splashBp: t.scatter.splashBp[0] }
    case 'shock':
      return { kind, chanceBp: t.shock.chanceBp[0], pctBp: t.shock.pctBp[0] }
    case 'armorBreak':
      return { kind, chanceBp: t.armorBreak.chanceBp[0], amountBp: t.armorBreak.amountBp[0] }
    case 'heavyStrike':
      return { kind, chanceBp: 0, multiplier: t.heavyStrike.multiplier[0] }
    case 'curse':
      return { kind, chanceBp: t.curse.chanceBp[0], mulBp: t.curse.mulBp[0] }
    default:
      return { kind, chanceBp: (t[kind] as { chanceBp: readonly number[] }).chanceBp[0]! } as Ability
  }
}
