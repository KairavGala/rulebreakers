import { BOARD_SIZE, sameCoord } from '../constants.ts';
import type {
  Coord,
  GameState,
  PortalEffect,
  PortalRuleAction,
  ValidationResult,
} from '../types.ts';
import { validatePortalTile } from './helpers.ts';
import type { RuleCardHandler } from './types.ts';

export const PORTAL_CARD_HANDLER: RuleCardHandler<'portal'> = {
  id: 'portal',
  name: 'Portal',
  cost: 3,
  durationRounds: 2,
  cooldownTurns: 3,

  validateTarget(state: GameState, action: PortalRuleAction): ValidationResult {
    const checkA = validatePortalTile(state, action.tileA);
    if (!checkA.valid) {
      return checkA;
    }

    const checkB = validatePortalTile(state, action.tileB);
    if (!checkB.valid) {
      return checkB;
    }

    if (sameCoord(action.tileA, action.tileB)) {
      return {
        valid: false,
        code: 'IDENTICAL_TARGETS',
        message: 'Portal requires two distinct tiles.',
      };
    }

    return { valid: true };
  },

  apply(state: GameState, action: PortalRuleAction): GameState {
    const effect: PortalEffect = {
      id: `eff-${state.nextEffectSeq}`,
      cardId: 'portal',
      owner: state.activePlayer,
      remainingRounds: this.durationRounds,
      tileA: { row: action.tileA.row, col: action.tileA.col },
      tileB: { row: action.tileB.row, col: action.tileB.col },
    };

    return {
      ...state,
      activeEffects: [...state.activeEffects, effect],
      nextEffectSeq: state.nextEffectSeq + 1,
    };
  },

  generateLegalActions(state: GameState): PortalRuleAction[] {
    const eligibleTiles: Coord[] = [];
    for (let row = 0; row < BOARD_SIZE; row += 1) {
      for (let col = 0; col < BOARD_SIZE; col += 1) {
        const coord: Coord = { row, col };
        if (validatePortalTile(state, coord).valid) {
          eligibleTiles.push(coord);
        }
      }
    }

    const actions: PortalRuleAction[] = [];
    for (let i = 0; i < eligibleTiles.length; i += 1) {
      for (let j = i + 1; j < eligibleTiles.length; j += 1) {
        actions.push({
          type: 'PLAY_RULE',
          cardId: 'portal',
          tileA: eligibleTiles[i]!,
          tileB: eligibleTiles[j]!,
        });
      }
    }

    return actions;
  },
};
