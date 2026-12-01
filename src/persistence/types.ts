import type { MatchConfig } from '../ai/index.ts';
import type { GameAction, GameEndReason, GameState, PlayerId } from '../engine/index.ts';

export const PERSISTENCE_SCHEMA_VERSION = 1;
export const ACTIVE_MATCH_STORAGE_KEY = 'rulebreakers.activeMatch.v1';
export const MATCH_HISTORY_STORAGE_KEY = 'rulebreakers.matchHistory.v1';
export const CHALLENGE_COMPLETION_STORAGE_KEY = 'rulebreakers.challenges.v1';
export const MAX_MATCH_HISTORY = 10;

export type ResumableMatchConfig = Extract<MatchConfig, { mode: 'local' | 'vs-ai' }>;

export interface StoredActiveMatch {
  readonly schemaVersion: number;
  readonly savedAt: string;
  readonly matchConfig: ResumableMatchConfig;
  readonly engineSaveJson: string;
}

export interface LoadedActiveMatch {
  readonly savedAt: string;
  readonly matchConfig: ResumableMatchConfig;
  readonly state: GameState;
}

export type LoadActiveMatchResult =
  | { readonly status: 'none' }
  | { readonly status: 'valid'; readonly match: LoadedActiveMatch }
  | { readonly status: 'corrupted'; readonly error: string };

export interface CompletedMatchRecord {
  readonly id: string;
  readonly schemaVersion: number;
  readonly completedAt: string;
  readonly matchConfig: ResumableMatchConfig;
  readonly winner: PlayerId | null;
  readonly winReason: GameEndReason | null;
  readonly completedTurns: number;
  readonly actionHistory: readonly GameAction[];
}

export interface ChallengeCompletionMap {
  readonly [challengeId: string]: {
    readonly completedAt: string;
    readonly bestTurns: number;
  };
}
