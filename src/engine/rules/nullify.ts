import { compareCoords, isInBounds } from '../constants.ts';
import { findPortalAtTile, isPortalSuppressed } from '../movement.ts';
import type {
  GameState,
  NullifyEffect,
  NullifyRuleAction,
  PortalEffect,
  ValidationResult,
} from '../types.ts';
import type { RuleCardHandler } from './types.ts';

export const NULLIFY_CARD_HANDLER: RuleCardHandler<'nullify'> = {
  id: 'nullify',
  name: 'Nullify',
  cost: 1,
  durationRounds: 1,
  cooldownTurns: 2,

  validateTarget(state: GameState, action: NullifyRuleAction): ValidationResult {
    if (!isInBounds(action.targetTile)) {
      return {
        valid: false,
        code: 'OUT_OF_BOUNDS',
        message: `Coordinate (${action.targetTile.row}, ${action.targetTile.col}) is outside the 7x7 board.`,
      };
    }

    const portal = findPortalAtTile(state, action.targetTile);
    if (!portal) {
      return {
        valid: false,
        code: 'NO_ACTIVE_PORTAL_AT_TILE',
        message: `No portal endpoint exists at (${action.targetTile.row}, ${action.targetTile.col}).`,
      };
    }

    if (isPortalSuppressed(state, portal.id)) {
      return {
        valid: false,
        code: 'PORTAL_ALREADY_SUPPRESSED',
        message: `Portal "${portal.id}" is already suppressed by Nullify.`,
      };
    }

    return { valid: true };
  },

  apply(state: GameState, action: NullifyRuleAction): GameState {
    const portal = findPortalAtTile(state, action.targetTile)!;

    const effect: NullifyEffect = {
      id: `eff-${state.nextEffectSeq}`,
      cardId: 'nullify',
      owner: state.activePlayer,
      remainingRounds: this.durationRounds,
      targetPortalEffectId: portal.id,
    };

    return {
      ...state,
      activeEffects: [...state.activeEffects, effect],
      nextEffectSeq: state.nextEffectSeq + 1,
    };
  },

  generateLegalActions(state: GameState): NullifyRuleAction[] {
    const activePortals = state.activeEffects.filter(
      (effect): effect is PortalEffect =>
        effect.cardId === 'portal' && !isPortalSuppressed(state, effect.id),
    );

    const actions: NullifyRuleAction[] = [];
    for (const portal of activePortals) {
      const endpoints = [portal.tileA, portal.tileB].sort(compareCoords);
      for (const tile of endpoints) {
        actions.push({
          type: 'PLAY_RULE',
          cardId: 'nullify',
          targetTile: { row: tile.row, col: tile.col },
        });
      }
    }

    actions.sort((a, b) => compareCoords(a.targetTile, b.targetTile));
    return actions;
  },
};
