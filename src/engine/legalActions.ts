import { ALL_RULE_CARDS, compareCoords } from './constants.ts';
import { getLegalMoveTargetsForPiece } from './movement.ts';
import { RULE_REGISTRY } from './rules/registry.ts';
import type { GameState, MoveAction, RuleAction } from './types.ts';

export function getLegalMoveActions(state: GameState): MoveAction[] {
  if (state.status !== 'IN_PROGRESS') {
    return [];
  }

  const ownedLivingPieces = Object.values(state.pieces)
    .filter((piece) => piece.alive && piece.position !== null && piece.owner === state.activePlayer)
    .sort((a, b) => a.id.localeCompare(b.id));

  const actions: MoveAction[] = [];
  for (const piece of ownedLivingPieces) {
    const targets = getLegalMoveTargetsForPiece(state, piece).sort(compareCoords);
    for (const to of targets) {
      actions.push({
        type: 'MOVE',
        pieceId: piece.id,
        to,
      });
    }
  }

  return actions;
}

export function getLegalRuleActions(state: GameState): RuleAction[] {
  if (state.status !== 'IN_PROGRESS' || state.ruleEditedThisTurn) {
    return [];
  }

  const activeTokens = state.tokens[state.activePlayer];
  const activeCooldowns = state.cooldowns[state.activePlayer];
  const actions: RuleAction[] = [];

  for (const cardId of ALL_RULE_CARDS) {
    const handler = RULE_REGISTRY[cardId];
    if (activeTokens < handler.cost || activeCooldowns[cardId] > 0) {
      continue;
    }
    actions.push(...handler.generateLegalActions(state));
  }

  return actions;
}

export function getAllLegalActions(state: GameState): {
  readonly ruleActions: readonly RuleAction[];
  readonly moveActions: readonly MoveAction[];
} {
  return {
    ruleActions: getLegalRuleActions(state),
    moveActions: getLegalMoveActions(state),
  };
}
