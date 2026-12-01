import type {
  GameState,
  NonCoreArchetype,
  SwapEffect,
  SwapRuleAction,
  ValidationResult,
} from '../types.ts';
import { getEligibleModifiablePieces, validateModifiableOwnedPiece } from './helpers.ts';
import type { RuleCardHandler } from './types.ts';

export const SWAP_CARD_HANDLER: RuleCardHandler<'swap'> = {
  id: 'swap',
  name: 'Swap',
  cost: 2,
  durationRounds: 2,
  cooldownTurns: 2,

  validateTarget(state: GameState, action: SwapRuleAction): ValidationResult {
    if (action.pieceAId === action.pieceBId) {
      return {
        valid: false,
        code: 'IDENTICAL_TARGETS',
        message: 'Swap requires two distinct pieces.',
      };
    }

    const checkA = validateModifiableOwnedPiece(state, action.pieceAId);
    if (!checkA.ok) {
      return checkA.result;
    }

    const checkB = validateModifiableOwnedPiece(state, action.pieceBId);
    if (!checkB.ok) {
      return checkB.result;
    }

    return { valid: true };
  },

  apply(state: GameState, action: SwapRuleAction): GameState {
    const pieceA = state.pieces[action.pieceAId]!;
    const pieceB = state.pieces[action.pieceBId]!;

    const effect: SwapEffect = {
      id: `eff-${state.nextEffectSeq}`,
      cardId: 'swap',
      owner: state.activePlayer,
      remainingRounds: this.durationRounds,
      pieceAId: pieceA.id,
      pieceAOriginalArchetype: pieceA.baseArchetype as NonCoreArchetype,
      pieceBId: pieceB.id,
      pieceBOriginalArchetype: pieceB.baseArchetype as NonCoreArchetype,
    };

    return {
      ...state,
      activeEffects: [...state.activeEffects, effect],
      nextEffectSeq: state.nextEffectSeq + 1,
    };
  },

  generateLegalActions(state: GameState): SwapRuleAction[] {
    const eligible = getEligibleModifiablePieces(state);
    const actions: SwapRuleAction[] = [];

    for (let i = 0; i < eligible.length; i += 1) {
      for (let j = i + 1; j < eligible.length; j += 1) {
        actions.push({
          type: 'PLAY_RULE',
          cardId: 'swap',
          pieceAId: eligible[i]!.id,
          pieceBId: eligible[j]!.id,
        });
      }
    }

    return actions;
  },
};
