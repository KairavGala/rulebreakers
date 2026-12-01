export {
  clearActiveMatch,
  clearMatchHistory,
  loadActiveMatch,
  loadMatchHistory,
  saveActiveMatch,
  saveCompletedMatchToHistory,
  validateStoredActiveMatch,
} from './matchStorage.ts';

export {
  loadCompletedChallenges,
  markChallengeCompleted,
} from './challengeStorage.ts';

export {
  ACTIVE_MATCH_STORAGE_KEY,
  CHALLENGE_COMPLETION_STORAGE_KEY,
  MATCH_HISTORY_STORAGE_KEY,
  MAX_MATCH_HISTORY,
  PERSISTENCE_SCHEMA_VERSION,
} from './types.ts';

export type {
  ChallengeCompletionMap,
  CompletedMatchRecord,
  LoadActiveMatchResult,
  LoadedActiveMatch,
  ResumableMatchConfig,
  StoredActiveMatch,
} from './types.ts';
