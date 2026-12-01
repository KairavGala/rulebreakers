import type { GameState, PlayerId } from '../engine/index.ts';

export type ChallengeDifficulty = 'Easy' | 'Medium' | 'Hard';

export interface CaptureCoreObjective {
  readonly type: 'CAPTURE_CORE';
  readonly maxPlayerTurns: number;
}

export type ChallengeObjective = CaptureCoreObjective;

export interface ChallengeDefinition {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly difficulty: ChallengeDifficulty;
  readonly objectiveText: string;
  readonly objective: ChallengeObjective;
  readonly playerSide: PlayerId;
  readonly hint: string;
  readonly explanation: string;
  createInitialState(): GameState;
}

export interface ChallengeProgress {
  readonly status: 'IN_PROGRESS' | 'WON' | 'LOST';
  readonly playerTurnsUsed: number;
  readonly turnsRemaining: number;
  readonly reason: string;
}
