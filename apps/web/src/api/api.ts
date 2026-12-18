import type { Account, BarracksAction, BarracksOutcome, Placements, StageJudgement, UnitInstance } from '@def/defense'

/**
 * 화면 ↔ 계정 창구 (2026-11-27).
 * 화면은 계정(캐릭·권·기록)을 직접 고치지 않고 이 창구로 요청만 보낸다.
 * - 지금: localApi (브라우저 안에서 엔진 account.ts 를 돌리고 localStorage 에 저장)
 * - 나중: serverApi (같은 모양으로 서버에 요청 → 서버가 account.ts 를 돌림). 화면 코드는 그대로
 * 모든 함수가 Promise 인 건 서버 요청과 모양을 맞추려고
 */
export interface GameApi {
  /** 내 계정 불러오기 */
  loadAccount(): Promise<Account>
  /** 막사 요청 (뽑기 · 능력치 변경 · 특수능력 변경 · 합성). 안 되면 ApiError */
  barracks(action: BarracksAction): Promise<{ account: Account; outcome: BarracksOutcome }>
  /** 탄 시작: 판 씨앗을 받음 (서버가 정해야 조작 불가) */
  startStage(stageNo: number, mode?: 'manual' | 'auto'): Promise<{ runId: string; seed: number }>
  /** 탄 끝: 배치만 보내면 같은 엔진으로 다시 돌려 판정 + 기록 저장 */
  finishStage(req: { runId: string; stageNo: number; placements: Placements; finishedAt?: number }): Promise<{ account: Account; result: StageJudgement }>
  /** 시험판 전용 (서버엔 없음) */
  dev?: {
    grantTickets(n: number): Promise<Account>
    /** 골드 n 더하기 (2026-11-29) */
    grantGold(n: number): Promise<Account>
    /** 병사 하나를 통째로 바꿈 (2026-11-29 개발자: 능력치·특수능력 직접 편집). 같은 id 의 병사를 찾아 덮어씀 */
    setUnit(unit: UnitInstance): Promise<Account>
    /** 특수조합 시험용 (2026-12-01): 무지개 10 · 사령관 3 · 총사령관 5 를 막사에 더함 (자리가 모자라면 들어가는 만큼) */
    grantRankSet(): Promise<Account>
    resetBarracks(seed: string): Promise<Account>
    /** 스테이지 기록 지우기 (2026-11-30 사용자): 최고 기록 · 탄별 별 · 선물 상자 받은 기록 → 다시 깨면 뉴클리어. 병사 · 티켓 · 골드는 그대로 */
    resetStages(): Promise<Account>
    /** 모든 데이터 초기화: 캐릭·기록·별·골드를 비우고 첫 시작 권을 새로 받음 (= 새 계정) */
    resetAll(): Promise<Account>
    /** 지금 상태 저장 (2026-11-28 개발자): 계정(캐릭·티켓·기록·별·골드) + 화면 저장(맵별 배치)을 통째로 → 슬롯 목록 */
    snapshots(): DevSnapshot[]
    saveSnapshot(name: string): DevSnapshot[]
    /** 저장한 상태로 되돌림 (계정·배치 덮어씀) — 부른 뒤 화면을 새로 고침 */
    loadSnapshot(id: string): void
    deleteSnapshot(id: string): DevSnapshot[]
    /** JSON 파일 내용 (2026-11-30): id 를 주면 그 저장, 없으면 지금 상태 */
    exportJson(id?: string): string
    /** JSON 파일 내용으로 되돌림 (계정·배치 덮어씀, 잘못된 파일이면 ApiError) — 부른 뒤 화면을 새로 고침. 반환 = 파일 요약 */
    importJson(text: string): DevSnapshot
    /** 파일을 불러오기 전 확인용: 내용만 읽어 요약 (잘못된 파일이면 ApiError) */
    peekJson(text: string): DevSnapshot
    /** "모든 탄 열기" — 열리지 않은 탄도 판정 */
    unlockAll: boolean
  }
}

/** 개발자 상태 저장 슬롯 */
export interface DevSnapshot {
  id: string
  name: string
  /** 저장 시각 (ISO) */
  at: string
  /** 한눈에 보기용 요약 */
  summary: { units: number; best: number; gold: number; tickets: number }
}

export class ApiError extends Error {}
