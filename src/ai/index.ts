export { ARCHETYPE_VALUES, TERMINAL_WIN_SCORE, evaluateState } from './evaluation.ts';
export { orderActionsForSearch } from './moveOrdering.ts';
export { getFallbackLegalAction, searchBestAction } from './search.ts';
export { createAIClient } from './client.ts';
export type { AIClientConfig, WorkerLike } from './client.ts';
export { getDefaultDepthForDifficulty, isComputerTurn } from './types.ts';
export type {
  AIClientHandle,
  AIDifficulty,
  AISearchDiagnostics,
  AISearchOptions,
  AISearchResult,
  AIWorkerCancelRequest,
  AIWorkerRequest,
  AIWorkerResponse,
  AIWorkerSearchRequest,
  MatchConfig,
} from './types.ts';
