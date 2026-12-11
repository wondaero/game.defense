import { Suspense, lazy, type ReactNode } from 'react'
import {
  ABILITY_KINDS,
  BASE_SKILL_POWER,
  BOSS_TRAIT_BONUS,
  GIFT100_STAGE,
  GIFT_STAGE,
  LAST_NORMAL_STAGE,
  LETTER_RANGES,
  LETTER_SWAP_COST,
  MONSTER_BASES,
  MONSTER_UNLOCK,
  RESIST_POWER,
  SKILL_STAGE_DIV,
  START_TICKETS,
  STAT_TIERS,
  TICKET_NAMES,
  WORD_INFO,
  type DefenseConfig,
  type MonsterId,
  type MonsterTrait,
} from '@def/defense'
import { Icon } from './Icon.tsx'
import { faceUrl } from './sprites.ts'
import { COMMANDER_LEVEL_GUIDE, RARE_STAT_GUIDE, SHOP_ITEMS } from './ticketGuide.ts'
import { WORDS_BY_NAME } from './Words.tsx'

/**
 * 설정 › 정보 안내 페이지들 (2026-12-11 사용자: "초보자가 보기엔 헷갈리고 잘 안 보이고 어려워" → 다시 씀).
 * 원칙: 맨 위에 한 줄 요약 · 쉬운 말 · 표 · 예시. 계산식처럼 깊은 내용은 접어 두고 "자세히"로.
 * 숫자는 엔진 값에서 바로 가져옴 → 규칙이 바뀌면 안내도 같이 바뀜
 */

const Codex = lazy(() => import('./Codex.tsx').then((m) => ({ default: m.Codex })))

/** 한 줄 요약 상자 */
function Tip({ children }: { children: ReactNode }) {
  return <div className="guide-tip">{children}</div>
}

/** 접는 상자: 깊은 내용 (계산식 등) */
function Fold({ title, children, id }: { title: string; children: ReactNode; id?: string }) {
  return (
    <details className="guide-fold" id={id}>
      <summary>{title}</summary>
      <div className="guide-fold-body">{children}</div>
    </details>
  )
}

/** 안내 페이지 맨 위 바로 가기 (한 페이지가 길어서) */
function Toc({ items }: { items: [id: string, label: string][] }) {
  return (
    <nav className="guide-toc" aria-label="바로 가기">
      {items.map(([id, label]) => (
        <button key={id} type="button" onClick={() => document.getElementById(id)?.scrollIntoView({ block: 'start', behavior: 'smooth' })}>
          {label}
        </button>
      ))}
    </nav>
  )
}

const ticket = (k: keyof typeof TICKET_NAMES) => TICKET_NAMES[k].replace(/ /g, ' ')

/* ───────────────────────── 게임 안내 ───────────────────────── */

export function GameGuide({ cfg, onGo }: { cfg: DefenseConfig; onGo: (view: 'guide' | 'slime') => void }) {
  return (
    <div className="guide-page">
      <Tip>
        <b>슬라임이 길을 따라 출구로 걸어가요.</b>
        <br />길 옆에 병사를 세워 두면 병사가 알아서 공격해요. 출구에 닿기 전에 잡으면 이겨요.
      </Tip>
      <Toc
        items={[
          ['g-flow', '한 판 하는 법'],
          ['g-win', '이기고 지는 법'],
          ['g-grow', '병사 키우기'],
          ['g-stage', '스테이지'],
          ['g-help', '막힐 때'],
          ['g-words', '용어'],
        ]}
      />

      <section id="g-flow">
        <h3>한 판 하는 법</h3>
        <ol className="guide-flow">
          <li>
            <b>탄 고르기</b>
            <span>스테이지 탭 지도에서 동그라미를 눌러요. 금색으로 반짝이는 게 다음에 할 탄이에요.</span>
          </li>
          <li>
            <b>병사 배치</b>
            <span>
              길이 아닌 빈 칸에 병사를 놓아요 (최대 {cfg.maxDeploy}명). 어디 둘지 모르겠으면 <b>[자동 배치]</b>. 시간 제한은 없어요.
            </span>
          </li>
          <li>
            <b>시작</b>
            <span>병사가 알아서 싸워요. 일시정지·빠르게 보기를 할 수 있고, 병사를 누르면 게임이 멈추고 자세히 보여요.</span>
          </li>
          <li>
            <b>결과</b>
            <span>깨면 별과 골드, 가끔 티켓을 받아요. 실패해도 배치를 바꿔 다시 하면 돼요.</span>
          </li>
        </ol>
      </section>

      <section id="g-win">
        <h3>이기고 지는 법</h3>
        <p className="guide-p">출구로 빠져나간 슬라임 수로 정해져요.</p>
        <table className="prob-table guide-table">
          <thead>
            <tr>
              <th>빠져나간 슬라임</th>
              <th className="num">결과</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>0마리</td>
              <td className="num stars">★★★</td>
            </tr>
            <tr>
              <td>1마리</td>
              <td className="num stars">★★</td>
            </tr>
            <tr>
              <td>2마리</td>
              <td className="num stars">★</td>
            </tr>
            <tr>
              <td>3마리째</td>
              <td className="num bad">그 자리에서 실패</td>
            </tr>
          </tbody>
        </table>
        <ul className="guide-bullets">
          <li>
            <b>보스는 꼭 잡아야 해요.</b> 보스가 한 마리라도 빠져나가면 바로 실패예요.
          </li>
          <li>별이 많을수록 보상이 커요. 깬 탄을 다시 해서 별을 늘릴 수 있어요.</li>
        </ul>
      </section>

      <section id="g-grow">
        <h3>병사 얻고 키우기</h3>
        <ol className="guide-flow">
          <li>
            <b>뽑기</b>
            <span>
              처음엔 막사가 비어 있고 {ticket('draw')} {START_TICKETS.draw}장을 줘요. 막사에서 <b>[뽑기]</b>로 병사를 뽑아요.
            </span>
          </li>
          <li>
            <b>모으기</b>
            <span>탄을 깨면 골드와 가끔 티켓이 나와요. 골드로 상점에서 티켓을 사요.</span>
          </li>
          <li>
            <b>바꾸기</b>
            <span>능력치 변경·특수능력 변경 티켓으로 병사를 더 좋게 만들어요.</span>
          </li>
          <li>
            <b>합성</b>
            <span>안 쓰는 병사 여러 명을 티켓으로 바꿔요. 무지개 병사 10명은 모범병사가 돼요.</span>
          </li>
        </ol>
        <button type="button" className="guide-more" onClick={() => onGo('guide')}>
          병사 안내 자세히 <i>›</i>
        </button>
      </section>

      <section id="g-stage">
        <h3>스테이지</h3>
        <ul className="guide-bullets">
          <li>
            1~{LAST_NORMAL_STAGE}탄, 그다음은 끝없는 <b>무한 탄</b>(∞1, ∞2 …)이에요.
          </li>
          <li>4탄마다 맵(길 모양)이 바뀌어요.</li>
          <li>
            <b>10탄마다 보스 탄</b> (지도에서 크고 빨간 왕관). 평소 탄에 보스가 더해져요.
          </li>
          <li>새 슬라임이 3·6·9·12탄 … 40탄까지 하나씩 처음 나와요.</li>
          <li>10탄부터 슬라임이 기술을 써요 (회복·질주·얼리기 등).</li>
          <li>
            {GIFT_STAGE}탄 · {GIFT100_STAGE}탄을 처음 넘으면 <b>{ticket('rainbow')}</b> 선물. {LAST_NORMAL_STAGE}탄을 넘으면 {ticket('commanderLevel')} 선물.
          </li>
          <li>
            한 번 깬 탄은 결과 창 맨 아래 <b>[자동 모드]</b>로 같은 배치를 여러 판 돌려 골드를 모을 수 있어요.
          </li>
        </ul>
        <button type="button" className="guide-more" onClick={() => onGo('slime')}>
          슬라임 안내 자세히 <i>›</i>
        </button>
      </section>

      <section id="g-help">
        <h3>막힐 때 해 볼 것</h3>
        <ul className="guide-bullets">
          <li>
            <b>길이 많이 지나가는 칸</b>에 세워요. 길이 꺾이는 곳 안쪽은 여러 칸이 사거리에 들어와 오래 때려요.
          </li>
          <li>
            <b>방어가 높은 슬라임</b>(단단이·철벽이)에겐 공격력 높은 병사, <b>회피가 높은 슬라임</b>(날렵이)에겐 명중률 높은 병사가 좋아요.
          </li>
          <li>
            슬라임 기술이 자꾸 터지면 <b>저항</b> 높은 병사를 넣어 봐요.
          </li>
          <li>배치 화면 아래 병사 줄에 <b>실전 공격 × 공속</b>이 나와요. 이 값이 클수록 세요.</li>
          <li>깬 탄을 다시 깨서 골드를 모으고, 뽑기·티켓으로 병사를 키워요.</li>
        </ul>
      </section>

      <section id="g-words">
        <h3>자주 나오는 말</h3>
        <dl className="guide-terms">
          <dt>탄</dt>
          <dd>스테이지 한 판</dd>
          <dt>출전</dt>
          <dd>이번 판에 세운 병사</dd>
          <dt>등급 (헬멧 색)</dt>
          <dd>능력치로 정한 병사 수준. 하양 → 노랑 → 초록 → 파랑 → 보라 → 무지개</dd>
          <dt>특수능력</dt>
          <dd>병사마다 붙을 수 있는 기술 (스턴·광역 등)</dd>
          <dt>슬라임 기술</dt>
          <dd>슬라임이 맞을 때 확률로 쓰는 기술</dd>
          <dt>처음 깸 / 다시 깸</dt>
          <dd>처음 깬 탄은 보상이 크고, 다시 깨면 보상이 줄어요</dd>
          <dt>무한 탄</dt>
          <dd>{LAST_NORMAL_STAGE}탄 다음부터 끝없이 이어지는 탄</dd>
          <dt>계급</dt>
          <dd>모범병사 → 사령관 → 총사령관. 합성으로 올려요</dd>
        </dl>
      </section>
    </div>
  )
}

/* ───────────────────────── 병사 안내 ───────────────────────── */

export function SoldierGuide({ cfg, onCodex, onProb }: { cfg: DefenseConfig; onCodex: () => void; onProb: () => void }) {
  const stats = [
    { k: '공격력', r: `${cfg.atk.min}~${cfg.atk.max}`, d: '한 번 때리는 힘. 슬라임 방어만큼 깎여요' },
    { k: '공속', r: `${cfg.attackSpeed.min}~${cfg.attackSpeed.max}`, d: '1초에 몇 번 때리나' },
    { k: '사거리', r: `${cfg.range.min}~${cfg.range.max}칸`, d: '몇 칸 떨어진 슬라임까지 닿나' },
    { k: '명중률', r: `${cfg.agility.min}~${cfg.agility.max}`, d: '공격이 잘 맞나 (슬라임 회피와 겨룸)' },
    { k: '저항', r: `${cfg.resist.min}~${cfg.resist.max}`, d: '슬라임 기술을 막나' },
  ]
  const hit = (a: number, b: number) => Math.round((a * 100) / (a + b))
  return (
    <div className="guide-page">
      <Tip>
        병사 = <b>능력치 5개</b> + <b>특수능력</b>(없을 수도 있음). 능력치가 좋을수록 헬멧 색(등급)이 올라가요.
      </Tip>
      <Toc
        items={[
          ['s-stats', '능력치'],
          ['s-tier', '등급'],
          ['s-ability', '특수능력'],
          ['s-rank', '계급'],
          ['s-letter', '알파벳·단어'],
          ['guide-tickets', '티켓'],
        ]}
      />

      <section id="s-stats">
        <h3>능력치 5개</h3>
        <table className="prob-table guide-table">
          <thead>
            <tr>
              <th>이름</th>
              <th>뜻</th>
              <th className="num">범위</th>
            </tr>
          </thead>
          <tbody>
            {stats.map((s) => (
              <tr key={s.k}>
                <td className="nowrap">
                  <b>{s.k}</b>
                </td>
                <td>{s.d}</td>
                <td className="num nowrap">{s.r}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="guide-p">
          <b>가장 중요한 건 공격력 × 공속</b> (1초에 주는 힘)이에요. 그다음이 사거리·명중률, 저항은 조금.
        </p>
        <Fold title="계산 자세히 보기">
          <ul className="guide-bullets">
            <li>
              <b>피해</b> = 공격력 − 슬라임 방어 (최소 1). 2배 데미지가 터지면 공격력 × 2 − 방어.
              <br />
              <span className="dim">예) 공격력 10 · 방어 4 → 6</span>
            </li>
            <li>
              <b>사거리</b>: {cfg.rangeShape === 'diamond' ? '가로 칸 + 세로 칸 수로 셈 (마름모 모양)' : '대각선도 1칸 (네모 모양)'}. 여러 마리가 있으면 출구에 가장 가까운 슬라임부터 때려요.
            </li>
            <li>
              <b>맞힐 확률</b> = 명중률 ÷ (명중률 + 슬라임 회피)
              <br />
              <span className="dim">
                예) 명중률 10 · 회피 8 → {hit(10, 8)}% · 명중률 15 · 회피 8 → {hit(15, 8)}%
              </span>
            </li>
            <li>
              <b>스턴 같은 특수능력</b>은 슬라임이 버틸 수 있어요: 걸릴 확률 = {RESIST_POWER} ÷ ({RESIST_POWER} + 슬라임 회피). 못 걸면 "버팀!"
            </li>
            <li>
              <b>저항</b>: 슬라임 기술을 막을 확률 = 저항 ÷ (저항 + {BASE_SKILL_POWER})
              <br />
              <span className="dim">
                예) 저항 10 → {hit(10, BASE_SKILL_POWER)}% · 15 → {hit(15, BASE_SKILL_POWER)}% · 20 → {hit(20, BASE_SKILL_POWER)}% 막음 (100%는 안 됨). 막으면 "저항!"
              </span>
              <br />
              <span className="dim">그 슬라임을 때린 병사의 저항으로 따져요. 무한 탄({LAST_NORMAL_STAGE + 1}탄~)은 슬라임 쪽 힘({BASE_SKILL_POWER})도 탄마다 2.5%씩 커져요.</span>
            </li>
            <li>특수능력으로 오른 능력치는 등급 점수에 들어가지 않아요.</li>
          </ul>
        </Fold>
      </section>

      <section id="s-tier">
        <h3>등급 (헬멧 색)</h3>
        <p className="guide-p">능력치 점수(0~100점)로 정해요. 공격력 × 공속이 점수에 가장 크게 들어가요.</p>
        <ul className="guide-tiers">
          {STAT_TIERS.map((t) => (
            <li key={t.tier}>
              <b className={`tl-dot t${t.tier}`} /> {t.name} <span className="dim">{t.min}점~</span>
            </li>
          ))}
        </ul>
        <p className="guide-p">
          <b>100점</b>(능력치 5개 모두 최고)은 <b>모범병사</b>가 돼요. 등급별로 나올 확률은{' '}
          <button type="button" className="link" onClick={onProb}>
            확률 안내
          </button>
          에 있어요.
        </p>
      </section>

      <section id="s-ability">
        <h3>특수능력</h3>
        <ul className="guide-bullets">
          <li>
            병사를 뽑을 때 <b>{cfg.abilityChanceBp / 100}%</b> 확률로 하나 붙어요. 종류는 {ABILITY_KINDS.length}가지예요.
          </li>
          <li>같은 종류라도 수치(발동 확률·시간)가 다르게 나와요.</li>
          <li>없는 병사는 {ticket('abilityGrant')}로 붙이고, 마음에 안 들면 {ticket('ability')}로 바꿔요.</li>
          <li>병사 위에 기술 소품(도구)이 보이면 특수능력이 있는 병사예요.</li>
        </ul>
        <button type="button" className="guide-more" onClick={onCodex}>
          특수능력 도감 보기 <i>›</i>
        </button>
      </section>

      <section id="s-rank">
        <h3>계급 (특수조합)</h3>
        <p className="guide-p">특별한 병사를 모아 합성하면 더 높은 계급이 돼요. 넣은 병사는 사라져요.</p>
        <table className="prob-table guide-table">
          <thead>
            <tr>
              <th>계급</th>
              <th>만드는 법</th>
              <th>특징</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="nowrap">
                <b>모범병사</b>
              </td>
              <td>무지개 10명 (또는 100점으로 뽑힘)</td>
              <td>능력치 모두 최고 · 사기 충전</td>
            </tr>
            <tr>
              <td className="nowrap">
                <b>사령관</b>
              </td>
              <td>모범병사 3명</td>
              <td>능력치 1.5배 · 알파벳 1개</td>
            </tr>
            <tr>
              <td className="nowrap">
                <b>총사령관</b>
              </td>
              <td>사령관 5명</td>
              <td>능력치 2배 · 레벨업 · 한 판에 1명만</td>
            </tr>
          </tbody>
        </table>
        <ol className="guide-steps">
          <li>
            막사에서 <b>[합성]</b> → 창 아래 <b>특수조합</b>에서 만들 계급을 골라요
          </li>
          <li>재료 병사를 정해진 수만큼 눌러요 (재료가 아니면 흐리게 보여요)</li>
          <li>
            <b>[합성하기]</b> → 확인하면 새 병사가 나와요
          </li>
        </ol>
        <Fold title="사기 충전이란?">
          <ul className="guide-bullets">
            <li>모범병사 이상만 가진 고유 능력이에요. 자신과 둘레 8칸 아군의 공격력·사거리·공속·명중률·저항이 모두 올라요.</li>
            <li>모범병사·사령관: 모두 +1 (자신 포함 3×3).</li>
            <li>총사령관은 레벨에 따라 커져요: 범위 1~4렙 5×5 · 5렙부터 판 전체. 먼저 배율(1렙 ×1.01, 렙마다 커져 최대 ×1.30)을 곱하고 +레벨(최소 +2)을 더해요.</li>
            <li>사기 충전이 여럿 겹치면 가장 센 것 하나만 받아요.</li>
          </ul>
        </Fold>
        <Fold title="계급별 자세히">
          <ul className="guide-bullets">
            <li>
              <b>모범병사</b>: 빨간 테 선글라스 · 특수능력 무작위
            </li>
            <li>
              <b>사령관</b>: 능력치 × 1.5 (반올림) · 사거리 +1 · 공속 최대 10 · 금테 선글라스와 빨간 망토 · 특수능력 무작위 · 알파벳 하나
            </li>
            <li>
              <b>총사령관</b>: 능력치 = 모범병사 × 2 · 사거리 +2 · 공속 최대 10 · 하얀 진주 헬멧 · 판 위에서 1.2배
              <ul>
                <li>특수능력 종류는 무작위, 수치는 늘 최상급. 10렙이 되면 두 번째 특수능력이 열려요.</li>
                <li>
                  한 판에 <b>1명만</b> 출전할 수 있어요 (사령관은 제한 없음).
                </li>
                <li>필요 없으면 상세창 맨 아래 [분해]로 사령관 4명이 돼요 (레벨·레벨업 티켓은 돌려받지 못해요 · 막사 자리 3칸 필요).</li>
              </ul>
            </li>
            <li>사령관·총사령관은 능력치 변경 티켓을 못 써요 (특수능력 변경은 돼요).</li>
          </ul>
        </Fold>
      </section>

      <section id="s-letter">
        <h3>사령관 알파벳 · 단어</h3>
        <p className="guide-p">
          <b>사령관</b>은 알파벳 하나를 가져요. 출전한 사령관들의 글자로 아래 단어를 완성하면, 판의 모든 병사 공격에 <b>10%</b> 확률로 단어 효과가 붙어요. 같은 단어를 두 벌 모으면 두 번 굴려요.
        </p>
        <ul className="guide-words">
          {WORDS_BY_NAME.map((w) => (
            <li key={w}>
              <b className="gw-word">{w}</b>
              <span>
                <b>{WORD_INFO[w].name}</b> — {WORD_INFO[w].desc}
              </span>
            </li>
          ))}
        </ul>
        <Fold title="글자 바꾸기">
          <ul className="guide-bullets">
            <li>
              막사에서 사령관을 누르고 <b>[글자 바꾸기]</b>: 같은 색 병사 {LETTER_SWAP_COST}명을 넣으면 그 색 구간에서 다른 글자가 나와요.
            </li>
          </ul>
          <table className="prob-table guide-table">
            <tbody>
              {([1, 2, 3, 4, 5] as const).map((t) => (
                <tr key={t}>
                  <td>
                    <b className={`tl-dot t${t}`} /> {STAT_TIERS[t - 1]!.name} {LETTER_SWAP_COST}명
                  </td>
                  <td className="num nowrap">{[...LETTER_RANGES[t]].join(' ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="guide-p dim">총사령관은 글자가 없어서 단어에 들어가지 않아요.</p>
        </Fold>
      </section>

      {/* 티켓 설명 (2026-11-30): 병사 창 변경 버튼 아래 "자세히" 링크가 여기로 옴 */}
      <section id="guide-tickets">
        <h3>티켓으로 병사 바꾸기</h3>
        <p className="guide-p">
          막사에서 병사를 누르고 티켓 버튼을 누르면 바로 바뀌어요. <b>되돌릴 수 없어요.</b> 티켓은 상점·합성·탄 보상으로 얻어요.
        </p>
        <table className="prob-table guide-table">
          <thead>
            <tr>
              <th>능력치 변경</th>
              <th>그대로 두는 것</th>
            </tr>
          </thead>
          <tbody>
            {(
              [
                ['statNormal', '없음 (5개 모두 다시)'],
                ['statHigh', '1개 골라 유지'],
                ['statTop', '2개 골라 유지'],
                ['statRare', '3개 골라 유지'],
                ['statLegend', '4개 골라 유지'],
              ] as const
            ).map(([k, d]) => (
              <tr key={k}>
                <td>{ticket(k)}</td>
                <td>{d}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <ul className="guide-bullets">
          <li>다시 뽑는 능력치는 전과 똑같이 나오지 않아요. 최소 하나는 바뀌어요.</li>
          <li>특수능력은 그대로예요. 특수능력이 없던 병사는 5% 확률로 새로 생겨요.</li>
        </ul>
        <Fold title="티켓별 자세히">
          <ul className="guide-list">
            {[...(['statNormal', 'statHigh', 'statTop'] as const).map((k) => SHOP_ITEMS.find((it) => it.kind === k)!), ...RARE_STAT_GUIDE, ...(['ability', 'abilityGrant'] as const).map((k) => SHOP_ITEMS.find((it) => it.kind === k)!), COMMANDER_LEVEL_GUIDE].map((it) => (
              <li key={it.kind}>
                <b>
                  <Icon name={it.icon} /> {TICKET_NAMES[it.kind]}
                </b>
                <ul>
                  {it.detail.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </Fold>
      </section>
    </div>
  )
}

/* ───────────────────────── 슬라임 안내 ───────────────────────── */

const TRAIT_INFO: Record<MonsterTrait, { name: string; d: string; counter: string }> = {
  hp: { name: '체력', d: '오래 버텨요', counter: '공격력 × 공속' },
  armor: { name: '방어', d: '피해를 깎아요', counter: '공격력 높은 병사' },
  agi: { name: '회피', d: '공격을 잘 피해요', counter: '명중률 높은 병사' },
  spd: { name: '속도', d: '빨리 지나가요', counter: '길에 많이 닿는 자리' },
}
const TRAIT_ORDER: readonly MonsterTrait[] = ['hp', 'armor', 'agi', 'spd']

function MonsterFace({ id }: { id: MonsterId }) {
  const url = faceUrl(`mon_${id}`)
  return (
    <span className="face sprite guide-mon-face">
      <span className="face-art" style={{ backgroundImage: url ? `url(${url})` : undefined, backgroundSize: '100% 100%' }} />
    </span>
  )
}

export function SlimeGuide() {
  const unlockAt = new Map(MONSTER_UNLOCK)
  const kinds = MONSTER_UNLOCK.map(([id]) => id)
  return (
    <div className="guide-page">
      <Tip>
        슬라임은 입구(블랙홀)에서 나와 길을 따라 출구로 가요. <b>병사를 공격하지는 않지만</b>, 맞을 때 기술을 써서 방해해요.
      </Tip>
      <Toc
        items={[
          ['m-trait', '특징 4가지'],
          ['m-kinds', '슬라임 종류'],
          ['m-boss', '보스'],
          ['m-grow', '탄이 오르면'],
          ['m-skill', '슬라임 기술'],
        ]}
      />

      <section id="m-trait">
        <h3>슬라임 특징 4가지</h3>
        <table className="prob-table guide-table">
          <thead>
            <tr>
              <th>특징</th>
              <th>뜻</th>
              <th>이렇게 상대해요</th>
            </tr>
          </thead>
          <tbody>
            {TRAIT_ORDER.map((t) => (
              <tr key={t}>
                <td className="nowrap">
                  <b>{TRAIT_INFO[t].name}</b>
                </td>
                <td>{TRAIT_INFO[t].d}</td>
                <td>{TRAIT_INFO[t].counter}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section id="m-kinds">
        <h3>슬라임 종류 ({kinds.length + 1}종)</h3>
        <p className="guide-p">이름 옆 꼬리표가 그 슬라임의 특징이에요. 배치 화면에서 이번 탄에 나오는 슬라임을 미리 볼 수 있어요.</p>
        <ul className="guide-mons">
          {kinds.map((id) => {
            const b = MONSTER_BASES[id]
            return (
              <li key={id}>
                <MonsterFace id={id} />
                <div>
                  <div className="gm-head">
                    <b>{b.name}</b>
                    {b.traits.length === 0 ? <i className="gm-tag plain">기본</i> : b.traits.map((t) => <i key={t} className={`gm-tag ${t}`}>{TRAIT_INFO[t].name}</i>)}
                  </div>
                  <small className="dim">
                    {unlockAt.get(id)}탄부터 · 체력 {b.hp} · 방어 {b.armor} · 회피 {b.agility} · 속도 {b.speed / 1000}
                  </small>
                </div>
              </li>
            )
          })}
        </ul>
        <p className="guide-p dim">숫자는 처음 나올 때 기준이에요. 체력은 탄마다 크게 늘어나요.</p>
      </section>

      <section id="m-boss">
        <h3>보스</h3>
        <div className="guide-mons boss">
          <MonsterFace id="boss" />
          <ul className="guide-bullets">
            <li>
              <b>10탄마다</b> 나와요 (10·20·30탄 …).
            </li>
            <li>특징 4가지 중 3개를 섞어 가져요 (50탄부터 4개 모두). 이번 보스의 특징은 배치 화면에서 볼 수 있어요.</li>
            <li>
              <b>빠져나가면 바로 실패</b>예요. 보스가 지나가는 길목에 센 병사를 모아 두세요.
            </li>
          </ul>
        </div>
        <Fold title="보스 숫자 자세히">
          <ul className="guide-bullets">
            <li>기본 체력 {MONSTER_BASES.boss.hp} (보통 슬라임의 {Math.round(MONSTER_BASES.boss.hp / MONSTER_BASES.normal.hp)}배쯤)</li>
            <li>
              섞인 특징마다: 체력 ×{BOSS_TRAIT_BONUS.hpBp / 10_000} · 방어 +{BOSS_TRAIT_BONUS.armor} · 회피 +{BOSS_TRAIT_BONUS.agility} · 속도 ×{BOSS_TRAIT_BONUS.speedBp / 10_000}
            </li>
          </ul>
        </Fold>
      </section>

      <section id="m-grow">
        <h3>탄이 오를수록</h3>
        <ul className="guide-bullets">
          <li>체력이 늘어요 (가장 크게 바뀌는 것).</li>
          <li>방어 10탄마다 +1 · 회피 25탄마다 +1.</li>
          <li>조금씩 빨라져요 (100탄이면 1.4배까지).</li>
          <li>나오는 슬라임 종류가 많아지고, 슬라임 기술이 더 많이·더 자주 붙어요.</li>
        </ul>
      </section>

      <section id="m-skill">
        <h3>슬라임 기술</h3>
        <p className="guide-p">
          병사에게 <b>맞을 때마다</b>(빗나가도) 확률로 터져요. 배치 화면에서 이번 탄 슬라임이 어떤 기술을 가졌는지 볼 수 있어요.
        </p>
        <table className="prob-table guide-table">
          <thead>
            <tr>
              <th>탄</th>
              <th>기술을 가진 슬라임</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="nowrap">1~9탄</td>
              <td>없음</td>
            </tr>
            <tr>
              <td className="nowrap">10~29탄</td>
              <td>한 종류가 1개</td>
            </tr>
            <tr>
              <td className="nowrap">30~49탄</td>
              <td>두 종류가 1개씩</td>
            </tr>
            <tr>
              <td className="nowrap">50~69탄</td>
              <td>모든 종류가 1개씩</td>
            </tr>
            <tr>
              <td className="nowrap">70탄~</td>
              <td>모든 종류가 2개씩</td>
            </tr>
          </tbody>
        </table>
        <ul className="guide-bullets">
          <li>
            탄이 오를수록 더 자주 터져요: 기본 확률 × (1 + 탄 ÷ {SKILL_STAGE_DIV}). <span className="dim">예) 기본 30% → 100탄 45%</span>
          </li>
          <li>
            병사의 <b>저항</b>이 높으면 막을 수 있어요 (저항 10이면 약 {Math.round((10 * 100) / (10 + BASE_SKILL_POWER))}%). 막으면 병사 위에 "저항!"
          </li>
        </ul>
      </section>

      <Suspense fallback={<p className="dim">불러오는 중…</p>}>
        <Codex part="monster" />
      </Suspense>
    </div>
  )
}

/* ───────────────────────── 최적화 모드 ───────────────────────── */

/** 최적화 모드 설명 (2026-11-30 사용자: 설정엔 짧게, 여기에 자세히. 2026-12-11 설정 › 화면 › 최적화 모드 "자세히"에서 엶) */
export function LiteGuide() {
  return (
    <div className="guide-page">
      <Tip>폰이 뜨거워지거나 화면이 버벅일 때 켜 보세요. 게임 규칙과 결과는 똑같고, 보이는 꾸밈만 줄어요.</Tip>
      <section>
        <h3>켜면 줄어드는 것</h3>
        <ul className="guide-bullets">
          <li>
            <b>명장면 다시 보기</b> — 마지막 순간 확대·슬로우 없이 바로 결과
          </li>
          <li>
            <b>화면 흔들림</b> — 2배 데미지 때 판이 흔들리지 않음
          </li>
          <li>
            <b>맞을 때 꾸밈</b> — 불똥 · 특수능력 고리 · 자장가 음표를 안 그림
          </li>
          <li>
            <b>맹독 방울</b> — 보라 방울 없이 몸 색으로만 표시
          </li>
          <li>
            <b>결과 색종이</b> — 클리어 때 색종이가 안 떨어짐
          </li>
          <li>
            <b>흐르는 무지개</b> — 무지개 병사 틀이 멈춘 무지개로
          </li>
          <li>
            <b>그리는 횟수</b> — 게임 중 1초에 60번 → 30번
          </li>
        </ul>
      </section>
      <section>
        <h3>그대로인 것</h3>
        <ul className="guide-bullets">
          <li>체력 막대 · 피해 숫자 · 빗나감 · 기술 이름 · 슬라임 기술 표시</li>
          <li>사거리 · 얼음 · 스턴 · 최면 · 잠 같은 상태 표시</li>
          <li>경광등 · 기술 소품 · 바나나 · 장애물 같은 판 위 물건</li>
          <li>소리 (소리 설정에서 따로)</li>
        </ul>
      </section>
    </div>
  )
}
