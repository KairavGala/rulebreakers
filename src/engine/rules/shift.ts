import { NON_CORE_ARCHETYPES } from '../constants.ts';
import type {
  GameState,
  ShiftEffect,
  ShiftRuleAction,
  ValidationResult,
} from '../types.ts';
import { getEligibleModifiablePieces, validateModifiableOwnedPiece } from './helpers.ts';
import type { RuleCardHandler } from './types.ts';

export const SHIFT_CARD_HANDLER: RuleCardHandler<'shift'> = {
  id: 'shift',
  name: 'Shift',
  cost: 2,
  durationRounds: 1,
  cooldownTurns: 2,

  validateTarget(state: GameState, action: ShiftRuleAction): ValidationResult {
    const check = validateModifiableOwnedPiece(state, action.pieceId);
    if (!check.ok) {
      return check.result;
    }

    if ((action.newArchetype as string) === 'core') {
      return {
        valid: false,
        code: 'CORE_CANNOT_BE_MODIFIED',
        message: 'Shift cannot grant the Core movement pattern.',
      };
    }

    if (!NON_CORE_ARCHETYPES.includes(action.newArchetype)) {
      return {
        valid: false,
        code: 'INVALID_TARGET',
        message: `Unknown target archetype "${String(action.newArchetype)}".`,
      };
    }

    if (action.newArchetype === check.piece.baseArchetype) {
      return {
        valid: false,
        code: 'SAME_ARCHETYPE',
        message: `Piece "${action.pieceId}" already has movement pattern "${action.newArchetype}".`,
      };
    }

    return { valid: true };
  },

  apply(state: GameState, action: ShiftRuleAction): GameState {
    const effect: ShiftEffect = {
      id: `eff-${state.nextEffectSeq}`,
      cardId: 'shift',
      owner: state.activePlayer,
      remainingRounds: this.durationRounds,
      pieceId: action.pieceId,
      newArchetype: action.newArchetype,
    };

    return {
      ...state,
      activeEffects: [...state.activeEffects, effect],
      nextEffectSeq: state.nextEffectSeq + 1,
    };
  },

  generateLegalActions(state: GameState): ShiftRuleAction[] {
    const eligible = getEligibleModifiablePieces(state);
    const actions: ShiftRuleAction[] = [];

    for (const piece of eligible) {
      for (const archetype of NON_CORE_ARCHETYPES) {
        if (archetype !== piece.baseArchetype) {
          actions.push({
            type: 'PLAY_RULE',
            cardId: 'shift',
            pieceId: piece.id,
            newArchetype: archetype,
          });
        }
      }
    }

    return actions;
  },
};
