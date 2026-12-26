import { isLite } from './sound.ts'
import { Icon } from './Icon.tsx'
import { stageName } from './format.ts'

/**
 * 탄이 끝났을 때 판 위에 크게 띄우는 결과 (2026-11-27)
 * - 성공: "클리어!" 띠가 떨어지고 → 별이 하나씩 튀어나오고 → 카드 뒤에서 금빛 빛줄기가 퍼짐 (2026-12-05: 색종이 24조각 → 빛 한 장, 성능)
 * - 실패: 판이 회색으로 어두워지고 "실패…"
 */
export function ResultOverlay(props: {
  cleared: boolean
  stars: number
  stage: number
  detail: string
  failureReason?: string
  /** 받은 보상 (2026-11-27): 화폐 + 처음 깬 탄이면 가끔 권 */
  reward?: { gold: number; bossBonus?: number; luckyGold?: boolean; moneyGold?: boolean; spoonBp?: number; ticket: string | null; ticketCount?: number; ticketReason?: 'luck' | 'boss' | null; firstClear: boolean; gift?: string; giftStage?: number; commanderLevelTicket?: 'unlock' | 'clear'; commanderLevelCount?: number } | null
  onNext: () => void
  onRetry: () => void
  /** 전설 혜택 (2026-12-03 사용자): 배치 화면을 건너뛰고 같은 배치로 바로 다시. 없으면 버튼 안 보임 */
  onQuickRetry?: () => void
  /** 자동 모드 (2026-12-07 사용자): 한 번 깬 탄이면 맨 아래 한 줄. 없으면 안 보임 */
  onAuto?: () => void
  onSelect: () => void
  /** 막사·상점 탭으로 바로 (2026-11-29) */
  onBarracks: () => void
  onShop: () => void
}) {
  const { cleared, stars, stage, detail } = props
  return (
    <div className={`result-overlay ${cleared ? 'win' : 'lose'}`}>
      {/* 빛 퍼짐 (2026-12-05 사용자 A안): 움직이는 층 하나(transform·opacity 만), 1.2초 뒤 끝. 예전 색종이 24조각은 깬 뒤 4초 동안 화면 합성이 무거웠음 */}
      {cleared && !isLite() && <div className="ro-burst" aria-hidden />}
      <div className="result-card">
        <div className="result-banner">{cleared ? `${stageName(stage)} 클리어!` : '실패…'}</div>
        {cleared ? (
          <>
            <div className="result-big-stars">
              {[1, 2, 3].map((k) => (
                <span key={k} className={k <= stars ? 'on' : 'off'} style={{ animationDelay: `${0.35 + k * 0.28}s` }}>
                  ★
                </span>
              ))}
            </div>
            <div className="result-sub">{stars === 3 ? '완벽 방어! 한 마리도 안 놓쳤어요!' : stars === 2 ? '1마리 놓쳤어요' : '아슬아슬! 2마리 놓쳤어요'}</div>
          </>
        ) : (
          <div className="result-sub">{props.failureReason ?? '방어에 실패했어요'}</div>
        )}
        {props.reward && props.reward.gold > 0 && (
          <div className="result-reward">
            {/* 골드 한 줄 + 아래에 출처 뱃지 (2026-11-29 사용자): 뉴클리어(처음 깸) · 리클리어 · 도전 보상 · 보스 */}
            <span className="reward-gold">
              <span className="rg-amount">
                <Icon name="coin" /> +{props.reward.gold} 골드
              </span>
              <span className="rg-badges">
                <i className={props.reward.firstClear ? 'first' : cleared ? 'replay' : 'try'}>{props.reward.firstClear ? '뉴클리어' : cleared ? '리클리어' : '도전 보상'}</i>
                {props.reward.luckyGold ? <i className="lucky-gold">골드 2배!</i> : null}
                {/* 단어 MONEY (2026-12-14) */}
                {props.reward.moneyGold ? <i className="money-gold">MONEY 2배!</i> : null}
                {/* 금수저 출전 (2026-11-30) */}
                {props.reward.spoonBp ? <i className="spoon">금수저 ×{props.reward.spoonBp / 10000}</i> : null}
                {props.reward.bossBonus ? <i className="boss">보스 +{props.reward.bossBonus}</i> : null}
              </span>
            </span>
            {props.reward.commanderLevelTicket && (
              <span className="reward-gold reward-ticket">
                <span className="rg-amount" style={{ whiteSpace: 'normal' }}><Icon name="crown" /> 총사령관 레벨업 티켓 +{props.reward.commanderLevelCount ?? 1}</span>
                <span className="rg-badges"><i className="bonus">{props.reward.commanderLevelTicket === 'unlock' ? '무한 진입 선물' : '보너스'}</i></span>
              </span>
            )}
            {/* 티켓 덤: 획득 문구 + 아래 "보너스" 뱃지 (2026-11-29) */}
            {props.reward.ticket && (
              <span className="reward-gold reward-ticket">
                <span className="rg-amount">
                  <Icon name="party" /> {props.reward.ticket} +{props.reward.ticketCount ?? 1}
                </span>
                <span className="rg-badges">
                  {/* 보스 탄 첫 클리어 확정이면 "보스 보너스", 별 확률로 나왔으면 "보너스" (2026-11-29) */}
                  <i className={props.reward.ticketReason === 'boss' ? 'boss' : 'bonus'}>{props.reward.ticketReason === 'boss' ? '보스 보너스' : '보너스'}</i>
                </span>
              </span>
            )}
          </div>
        )}
        {/* 40탄·100탄 돌파 선물: 무지개 티켓 1장 확정 */}
        {props.reward?.gift && (
          <div className="result-gift">
            <div className="rgf-title">{props.reward.giftStage ?? 40}탄 돌파 축하해요!</div>
            <div className="rgf-body">
              <Icon name="rainbow" /> {props.reward.gift} +1
            </div>
            <div className="rgf-sub">무지개 병사와 함께 해 보세요!</div>
            <button className="rgf-btn" onClick={props.onBarracks}>
              <Icon name="tent" /> 막사에서 뽑기
            </button>
          </div>
        )}
        <div className="result-detail">{detail}</div>
        {/* 버튼 줄 (2026-11-29 사용자): [다음 탄] / [다시 하기 · 스테이지로] / [막사로 · 상점으로] — 줄마다 칸을 똑같이 나눔 */}
        {cleared && (
          <div className="result-buttons result-row">
            <button className="primary inline" data-coach="next" onClick={props.onNext}>
              <Icon name="swords" /> 다음 탄 ({stageName(stage + 1)}) →
            </button>
          </div>
        )}
        <div className="result-buttons result-row">
          {/* 2026-11-29 사용자: 이름에서 '~로' 뺌, 스테이지를 왼쪽으로. '다시 하기' → '재도전' (리플레이는 명장면 다시 보기와 헷갈려서) */}
          <button onClick={props.onSelect}>
            <Icon name="road" /> 스테이지
          </button>
          <button className={cleared ? '' : 'primary inline'} onClick={props.onRetry}>
            <Icon name="reroll" /> {cleared ? (
                '재도전'
              ) : (
                // 2026-12-03 사용자: 원래 문구 그대로, 좁아서 넘치는 화면에서만 짧게
                <>
                  <span className="lbl-long">배치 바꿔서 다시</span>
                  <span className="lbl-short">배치 바꾸기</span>
                </>
              )}
          </button>
        </div>
        {props.onQuickRetry && (
          <div className="result-buttons result-row">
            <button className="quick-retry" onClick={props.onQuickRetry}>
              <Icon name="crown" /> <span>바로 다시</span>
              <i className="legend-perk">총사령관 혜택</i>
            </button>
          </div>
        )}
        <div className="result-buttons result-row">
          <button data-coach="result-barracks" onClick={props.onBarracks}>
            <Icon name="tent" /> 막사
          </button>
          <button data-coach="result-shop" onClick={props.onShop}>
            <Icon name="cart" /> 상점
          </button>
        </div>
        {props.onAuto && (
          <div className="result-buttons result-row">
            <button className="auto-mode-btn" onClick={props.onAuto}>
              <Icon name="timer" /> 자동 모드
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
