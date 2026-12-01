import type { GameAction, GameState, PlayerId } from '../engine/index.ts';

export type AIDifficulty = 'easy' | 'normal';

export type MatchConfig =
  | { readonly mode: 'local' }
  | { readonly mode: 'vs-ai'; readonly difficulty: AIDifficulty };

export interface AISearchOptions {
  readonly difficulty: AIDifficulty;
  readonly maxDepth?: number;
  readonly timeBudgetMs?: number;
  readonly maxNodes?: number;
  readonly seed?: number;
  readonly shouldCancel?: () => boolean;
}

export interface AISearchDiagnostics {
  readonly difficulty: AIDifficulty;
  readonly nodesEvaluated: number;
  readonly depthReached: number;
  readonly durationMs: number;
  readonly usedFallback: boolean;
  readonly cancelled: boolean;
  readonly score: number;
  readonly prunedBranches: number;
}

export interface AISearchResult {
  readonly action: GameAction;
  readonly diagnostics: AISearchDiagnostics;
}

export interface AIWorkerSearchRequest {
  readonly type: 'SEARCH';
  readonly requestId: number;
  readonly state: GameState;
  readonly options: Omit<AISearchOptions, 'shouldCancel'>;
}

export interface AIWorkerCancelRequest {
  readonly type: 'CANCEL';
  readonly requestId: number;
}

export type AIWorkerRequest = AIWorkerSearchRequest | AIWorkerCancelRequest;

export type AIWorkerResponse =
  | {
      readonly requestId: number;
      readonly ok: true;
      readonly result: AISearchResult;
    }
  | {
      readonly requestId: number;
      readonly ok: false;
      readonly error: string;
    };

export interface AIClientHandle {
  searchBestMove(
    state: GameState,
    options: Omit<AISearchOptions, 'shouldCancel'>,
  ): Promise<AISearchResult>;
  cancel(): void;
  dispose(): void;
}

export function getDefaultDepthForDifficulty(difficulty: AIDifficulty): number {
  return difficulty === 'easy' ? 1 : 3;
}

export function isComputerTurn(state: GameState, matchConfig: MatchConfig): boolean {
  return (
    matchConfig.mode === 'vs-ai' &&
    state.status === 'IN_PROGRESS' &&
    state.activePlayer === ('p2' as PlayerId)
  );
}
