import { useMemo } from 'react'
import {
  ABILITY_KINDS,
  BOSS_FIRST_CLEAR_GOLD,
  COMMANDER_GUARANTEED_MAX_LEVEL,
  COMMANDER_MIN_SUCCESS_BP,
  COMMANDER_UNLOCK_TICKETS,
  commanderBaseLevelCost,
  commanderLevelChanceBp,
  commanderTicketBp,
  DRAW_BONUS_BP,
  FIRST_CLEAR_TICKET_TABLE,
  GOLD_BOXES,
  GOLD_BOX_KINDS,
  GOLD_BOX_TICKET_SET,
  STRUCTURE_BIND_BP,
  goldBoxPrizeName,
  GIFT100_STAGE,
  LAST_NORMAL_STAGE,
  MERGE_COST,
  GIFT_STAGE,
  RAINBOW_MIN_SCORE,
  RAINBOW_SUPREME_BP,
  MERGE_LUCK_HIGH_BP,
  MERGE_LUCK_TOP_BP,
  REPLAY_GOLD_DIV,
  REPLAY_TICKET_DIV,
  STAR_GOLD_BP,
  STAR_TICKET_BP,
  LUCKY_GOLD_BP,
  STAT_TICKET_ABILITY_BP,
  STAT_TIERS,
  statTier,
  TICKET_BP_PER_STAGE,
  TICKET_NAMES,
  type DefenseConfig,
  type TicketKind,
} from '@def/defense'

/**
 * 확률 안내 (2026-11-29, 설정 > 정보).
 * 숫자는 모두 게임 규칙(엔진) 값에서 바로 가져옴 → 규칙을 바꾸면 이 화면도 저절로 맞춰짐.
 * 등급 확률은 능력치 조합을 전부 세서 계산 (능력치 5개가 각각 균등이라 조합마다 확률이 같음)
 */
const pct = (bp: number) => `${Number((bp / 100).toFixed(2))}%`
const plain = (s: string) => s.replace(/ /g, ' ')

export function ProbabilityGuide({ cfg }: { cfg: DefenseConfig }) {
  // 등급별 확률: 모든 능력치 조합을 셈
  const tierOdds = useMemo(() => {
    const count = new Map<number, number>()
    let total = 0
    for (let atk = cfg.atk.min; atk <= cfg.atk.max; atk++)
      for (let range = cfg.range.min; range <= cfg.range.max; range++)
        for (let attackSpeed = cfg.attackSpeed.min; attackSpeed <= cfg.attackSpeed.max; attackSpeed++)
          for (let agility = cfg.agility.min; agility <= cfg.agility.max; agility++)
            for (let resist = cfg.resist.min; resist <= cfg.resist.max; resist++) {
              const t = statTier(cfg, { atk, range, attackSpeed, agility, resist }).tier
              count.set(t, (count.get(t) ?? 0) + 1)
              total++
            }
    return STAT_TIERS.map((t) => ({ ...t, bp: ((count.get(t.tier) ?? 0) * 10_000) / total }))
  }, [cfg])
  // 총사령관 = 능력치 5개 모두 최고 (각각 균등이라 범위 크기를 곱한 것 중 1)
  const commanderOdds = [cfg.atk, cfg.range, cfg.attackSpeed, cfg.agility, cfg.resist].reduce((p, r) => p / (r.max - r.min + 1), 1)
  const stars = ['실패', '★', '★★', '★★★']
  const ticketSum = FIRST_CLEAR_TICKET_TABLE.reduce((n, [, w]) => n + w, 0)

  return (
    <div className="prob-guide">
      <div className="guide-tip">
        뽑기·합성·보상에 쓰이는 확률이에요. 따로 적지 않은 것은 모두 <b>같은 확률</b>로 뽑아요.
      </div>
      {/* 한눈에 보기 (2026-12-11 개편): 가장 많이 궁금한 숫자만 먼저 */}
      <section>
        <h3>한눈에 보기</h3>
        <table className="prob-table guide-table">
          <tbody>
            <tr>
              <td>뽑을 때 특수능력이 붙을 확률</td>
              <td className="num">{pct(cfg.abilityChanceBp)}</td>
            </tr>
            <tr>
              <td>무지개(가장 좋은 등급)가 나올 확률</td>
              <td className="num">{pct(Math.round(tierOdds[tierOdds.length - 1]!.bp))}</td>
            </tr>
            <tr>
              <td>모범병사(능력치 모두 최고)가 나올 확률</td>
              <td className="num">약 {Math.round(1 / commanderOdds).toLocaleString()}명 중 1명</td>
            </tr>
            <tr>
              <td>무지개 티켓에서 사령관이 바로 나올 확률</td>
              <td className="num">{pct(RAINBOW_SUPREME_BP)}</td>
            </tr>
            <tr>
              <td>보스 탄을 처음 깨면 티켓</td>
              <td className="num">확정</td>
            </tr>
          </tbody>
        </table>
      </section>

      <section>
        <h3>병사 뽑기</h3>
        <ul className="guide-list">
          <li>
            능력치 5개는 각각 따로, 범위 안의 값이 모두 같은 확률이에요.
            <ul>
              <li>
                공격력 {cfg.atk.min}~{cfg.atk.max} · 사거리 {cfg.range.min}~{cfg.range.max}칸 · 공속 {cfg.attackSpeed.min}~{cfg.attackSpeed.max} · 명중률 {cfg.agility.min}~{cfg.agility.max} · 저항 {cfg.resist.min}~{cfg.resist.max}
              </li>
            </ul>
          </li>
          <li>특수능력이 붙을 확률: {pct(cfg.abilityChanceBp)}</li>
          <li>
            뽑기 덤: 한 명 뽑을 때마다 {pct(DRAW_BONUS_BP)} 확률로 {plain(TICKET_NAMES.statNormal)} +1
          </li>
        </ul>
        <h4 className="prob-sub">등급(헬멧 색) 확률</h4>
        <table className="prob-table">
          <tbody>
            {tierOdds.map((t) => (
              <tr key={t.tier}>
                <td>
                  <b className={`tl-dot t${t.tier}`} /> {t.name}
                </td>
                <td className="dim">{t.min}점 ~</td>
                <td className="num">{pct(Math.round(t.bp))}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="dim prob-note">
          등급은 능력치 점수로 정해져요. 점수는 실제 전투에서 강한 만큼이라 공격력 × 공속이 가장 크게 들어가요. 특수능력은 등급과 상관없어요. 능력치 5개가 모두 최고면 <b>모범병사</b> (약 {Math.round(1 / commanderOdds).toLocaleString()}명 중 1명)
        </p>
        {/* 무지개 티켓 (2026-12-04 사용자) */}
        <h4 className="prob-sub">무지개 티켓</h4>
        <ul className="guide-list">
          <li>
            {pct(RAINBOW_SUPREME_BP)} 확률로 <b>사령관</b>이 바로 나와요 (능력치 5개 모두 최고 · 특수능력은 사령관 만들기와 같아요).
          </li>
          <li>그 밖에는 능력치 점수 {RAINBOW_MIN_SCORE}점 이상(무지개)이 나올 때까지 다시 뽑아요 — 무지개 안에서는 모두 같은 확률</li>
          <li>특수능력이 붙을 확률은 보통 뽑기와 같아요: {pct(cfg.abilityChanceBp)}</li>
          <li>
            무지개 중 <b>모범병사</b>: 약 {Math.round((tierOdds.find((t) => t.min === RAINBOW_MIN_SCORE)?.bp ?? 0) / 10_000 / commanderOdds).toLocaleString()}명 중 1명
          </li>
          <li>받는 곳: {GIFT_STAGE}탄 · {GIFT100_STAGE}탄 돌파 선물 각 1장 · 탄 보상 티켓 중 {pct((FIRST_CLEAR_TICKET_TABLE.find(([k]) => k === 'rainbow')?.[1] ?? 0) * 10_000 / ticketSum)} (합성·상점엔 없음)</li>
        </ul>
      </section>

      <section>
        <h3>특수능력</h3>
        <ul className="guide-list">
          <li>
            종류 {ABILITY_KINDS.length}가지가 모두 같은 확률이에요. (각 약 {pct(Math.round(10_000 / ABILITY_KINDS.length))})
          </li>
          <li>종류가 정해지면 수치(발동 확률·시간 등)도 그 종류의 후보 중에서 같은 확률로 뽑아요. 후보는 도감에서 볼 수 있어요.</li>
          <li>특수능력 변경 티켓·특수능력 부여 티켓도 같은 방식이에요.</li>
        </ul>
      </section>

      <section>
        <h3>능력치 변경 티켓</h3>
        <ul className="guide-list">
          <li>바꾸는 능력치는 병사 뽑기와 같은 범위에서 같은 확률로 다시 뽑아요.</li>
          <li>보통은 5개 모두, B급은 1개 · A급은 2개 · S급은 3개 · SS급은 4개를 골라 그대로 두고 나머지를 다시 뽑아요.</li>
          <li>S급·SS급은 탄 보상으로만 나와요: 탄 보상 티켓 중 S급 {pct((FIRST_CLEAR_TICKET_TABLE.find(([k]) => k === 'statRare')?.[1] ?? 0) * 10_000 / ticketSum)} · SS급 {pct((FIRST_CLEAR_TICKET_TABLE.find(([k]) => k === 'statLegend')?.[1] ?? 0) * 10_000 / ticketSum)} (합성·상점엔 없음)</li>
          <li>특수능력이 없는 병사에 쓰면 {pct(STAT_TICKET_ABILITY_BP)} 확률로 특수능력이 생겨요. (모든 능력치 변경 티켓)</li>
        </ul>
      </section>

      <section>
        <h3>합성</h3>
        <ul className="guide-list">
          <li>정해진 인원을 넣으면 그 티켓이 확정으로 나와요.</li>
          <li>특수조합: 무지개 10명 → 모범병사 · 모범병사 3명 → 사령관 · 사령관 5명 → 총사령관. 새 특수능력은 뽑기와 같은 확률이고, 총사령관만 종류가 정해지면 수치가 최상급이에요.</li>
          <li>
            {plain(TICKET_NAMES.statNormal)}({MERGE_COST.statNormal}명)만 장마다 행운이 있어요.
            <ul>
              <li>A급으로 바뀜: {pct(MERGE_LUCK_TOP_BP)}</li>
              <li>B급으로 바뀜: {pct(MERGE_LUCK_HIGH_BP)}</li>
              <li>보통 그대로: {pct(10_000 - MERGE_LUCK_TOP_BP - MERGE_LUCK_HIGH_BP)}</li>
            </ul>
          </li>
        </ul>
      </section>

      {/* 10만 · 5만 상자 (2026-12-15 사용자, v183) — 엔진 GOLD_BOXES 에서 바로 */}
      <section>
        <h3>10만 · 5만 상자</h3>
        <ul className="guide-list">
          <li>상점에서 골드로 사면 바로 열려요. 병사는 티켓으로 나와서, 막사가 꽉 차도 열 수 있어요 (막사에서 티켓을 쓸 때 빈칸이 있어야 해요).</li>
          <li>알파벳 병사 = A~Z 중 한 글자가 적힌 팻말을 든 병사(글자별 확률 동일). 배치 칸에 놓으면 팻말 글자를 단어 철자에 써요 (출전 인원 밖 · 막사에서 5개 이상 합치기 가능).</li>
          <li>글자 묶기 (막사 알파벳 병사 보기) = 한 글자 병사 2명이면 {pct(STRUCTURE_BIND_BP[2]!)}, 3명이면 {pct(STRUCTURE_BIND_BP[3]!)} 확률로 글자를 모두 든 병사 1명. 실패하면 넣은 병사가 모두 사라져요.</li>
          <li>티켓 세트 1세트 = {GOLD_BOX_TICKET_SET.map((k) => plain(TICKET_NAMES[k])).join(' · ')} 각 1장</li>
        </ul>
        <table className="prob-table guide-table">
          <thead>
            <tr>
              <th />
              {GOLD_BOX_KINDS.map((b) => (
                <th key={b} className="num">
                  {GOLD_BOXES[b].name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {GOLD_BOXES.b100k.table.map(([k]) => (
              <tr key={k}>
                <td>{k.startsWith('gold') ? '골드' : k === 'ticketSet' ? '티켓 세트' : goldBoxPrizeName('b100k', k)}</td>
                {GOLD_BOX_KINDS.map((b) => {
                  const w = GOLD_BOXES[b].table.find(([x]) => x === k)?.[1] ?? 0
                  const note = k.startsWith('gold') || k === 'ticketSet' ? goldBoxPrizeName(b, k).replace('티켓 세트', '').replace(' 골드', '').trim() : ''
                  return (
                    <td key={b} className="num">
                      {pct(w)}
                      {note && <small> · {note}</small>}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section>
        <h3>총사령관 레벨업</h3>
        <ul className="guide-list">
          <li>
            Lv.2~{COMMANDER_GUARANTEED_MAX_LEVEL}: <b>100% 확정</b> (목표 레벨만큼 티켓 소모 · 2렙 2장, 3렙 3장…)
          </li>
          <li>
            Lv.{COMMANDER_GUARANTEED_MAX_LEVEL + 1}부터: 성공 확률 <b>(100 − 목표 레벨)%</b> (최소 {pct(COMMANDER_MIN_SUCCESS_BP)} · 실패해도 <b>레벨 하락 없음</b>)
          </li>
          <li>
            <b>실패 할인</b>: 같은 레벨에서 실패할 때마다 다음 도전 비용이 반값(반올림)으로 줄고, 1장에서 실패하면 다음은 <b>무료(0장 · 100% 확정)</b>예요. 성공하면 할인이 초기화돼요.
            <ul>
              <li>예) Lv.11 도전: 11 → 6 → 3 → 2 → 1 → 무료(확정)</li>
            </ul>
          </li>
        </ul>
        <h4 className="prob-sub">레벨별 성공 확률 · 기본 비용</h4>
        <table className="prob-table">
          <tbody>
            {[
              { label: `Lv.2~${COMMANDER_GUARANTEED_MAX_LEVEL}`, bp: commanderLevelChanceBp(1), cost: `2~${COMMANDER_GUARANTEED_MAX_LEVEL}장` },
              ...[11, 20, 30, 50, 99].map((target) => ({
                label: target === 99 ? 'Lv.99~' : `Lv.${target}`,
                bp: commanderLevelChanceBp(target - 1),
                cost: target === 99 ? `${commanderBaseLevelCost(target - 1)}장~` : `${commanderBaseLevelCost(target - 1)}장`,
              })),
            ].map((row) => (
              <tr key={row.label}>
                <td>{row.label}</td>
                <td className="dim">기본 {row.cost}</td>
                <td className="num">{pct(row.bp)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <h4 className="prob-sub">레벨업 티켓 얻는 확률 (일반 티켓과 별도 · 동시 획득)</h4>
        <ul className="guide-list">
          <li>{LAST_NORMAL_STAGE}탄 첫 돌파 선물 {COMMANDER_UNLOCK_TICKETS}장</li>
          <li>무한({LAST_NORMAL_STAGE + 1}탄~)을 처음 깰 때: ★★★ 탄÷10% · ★★ 절반 · ★ 그 절반 (반올림)</li>
          <li>무한 보스 탄(170·180…)을 처음 깨면 ×2 · 상한 없음 (100%마다 1장 확정 + 나머지 % 추가 획득)</li>
          <li>다시 깰 때(이미 깬 탄, 별 갱신 포함): 기본 확률의 1/{REPLAY_TICKET_DIV} (보스 ×2 미적용)</li>
        </ul>
        <table className="prob-table prob-table-compact">
          <thead>
            <tr>
              <th>탄</th>
              <th className="num">처음(★★★/★★/★)</th>
              <th className="num">다시(★★★)</th>
            </tr>
          </thead>
          <tbody>
            {[161, 170, 300, 500, 510].map((stage) => {
              const boss = stage % 10 === 0
              const f3 = commanderTicketBp(stage, 3, true) / 100
              const f2 = commanderTicketBp(stage, 2, true) / 100
              const f1 = commanderTicketBp(stage, 1, true) / 100
              const r3 = commanderTicketBp(stage, 3, false)
              return (
                <tr key={stage}>
                  <td>{boss ? `${stage}보스` : `${stage}탄`}</td>
                  <td className="num">{`${f3} / ${f2} / ${f1}%`}</td>
                  <td className="num">{pct(r3)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </section>

      <section>
        <h3>스테이지 보상</h3>
        <ul className="guide-list">
          <li>
            골드 = 기본 골드 × 별 배율
            <ul>
              <li>기본 골드 = 6 × (10 + 탄 번호), {GIFT100_STAGE + 1}~{LAST_NORMAL_STAGE}탄은 1.5배 · 무한({LAST_NORMAL_STAGE + 1}탄~)은 2배</li>
              <li>{stars.map((s, i) => `${s} ${pct(STAR_GOLD_BP[i]!)}`).reverse().join(' · ')}</li>
              <li>다시 깰 때(이미 깬 탄)는 1/{REPLAY_GOLD_DIV}</li>
              <li>보스 탄을 처음 깨면 +{BOSS_FIRST_CLEAR_GOLD}</li>
              <li>깨면 {pct(LUCKY_GOLD_BP)} 확률로 골드 2배 (보스 +{BOSS_FIRST_CLEAR_GOLD} 은 그대로)</li>
            </ul>
          </li>
          <li>
            깨면 가끔 티켓 1장
            <ul>
              <li>
                처음 깰 때 기본: {[1, 2, 3].map((k) => `${stars[k]} ${pct(STAR_TICKET_BP[k]!)}`).join(' · ')}
              </li>
              <li>탄마다 +{pct(TICKET_BP_PER_STAGE)}씩 올라요 (상한 없음, 최대 100%)</li>
              <li>다시 깰 때(이미 깬 탄)는 그 값의 1/{REPLAY_TICKET_DIV}</li>
              <li>보스 탄(10·20·30…)은 처음 깨면 티켓 확정</li>
              <li>실패하면 티켓이 없어요.</li>
            </ul>
          </li>
          <li>
            무한({LAST_NORMAL_STAGE + 1}탄~)에서는 위 일반 티켓과 별도로 <b>총사령관 레벨업 티켓</b>도 따로 판정해요 (위 표 참고)
          </li>
          <li>
            10탄 묶음(1~10, 11~20 …)을 모두 ★★★ 로 깨면 티켓 1장 더 (묶음마다 한 번)
            <ul>
              <li>종류는 아래 비율과 같아요.</li>
            </ul>
          </li>
        </ul>
        <h4 className="prob-sub">티켓이 나오면 어떤 티켓?</h4>
        <table className="prob-table">
          <tbody>
            {FIRST_CLEAR_TICKET_TABLE.map(([k, w]: readonly [TicketKind, number]) => (
              <tr key={k}>
                <td>{plain(TICKET_NAMES[k])}</td>
                <td className="num">{pct((w * 10_000) / ticketSum)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  )
}
