import type { GameState, RuleAction, RuleCardId, ValidationResult } from '../types.ts';

export interface RuleCardHandler<TCard extends RuleCardId> {
  readonly id: TCard;
  readonly name: string;
  readonly cost: number;
  readonly durationRounds: number;
  readonly cooldownTurns: number;
  validateTarget(state: GameState, action: Extract<RuleAction, { cardId: TCard }>): ValidationResult;
  apply(state: GameState, action: Extract<RuleAction, { cardId: TCard }>): GameState;
  generateLegalActions(state: GameState): Extract<RuleAction, { cardId: TCard }>[];
}
