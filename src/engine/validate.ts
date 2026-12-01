import { isInBounds, sameCoord } from './constants.ts';
import { getLegalMoveTargetsForPiece } from './movement.ts';
import { RULE_REGISTRY } from './rules/registry.ts';
import type {
  Coord,
  GameAction,
  GameState,
  RuleCardId,
  ValidationResult,
} from './types.ts';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isValidCoordShape(value: unknown): value is Coord {
  return (
    isRecord(value) &&
    typeof value.row === 'number' &&
    typeof value.col === 'number' &&
    Number.isInteger(value.row) &&
    Number.isInteger(value.col)
  );
}

export function isValidActionShape(action: unknown): action is GameAction {
  if (!isRecord(action) || typeof action.type !== 'string') {
    return false;
  }

  if (action.type === 'MOVE') {
    return typeof action.pieceId === 'string' && isValidCoordShape(action.to);
  }

  if (action.type === 'PLAY_RULE') {
    switch (action.cardId as RuleCardId) {
      case 'swap':
        return typeof action.pieceAId === 'string' && typeof action.pieceBId === 'string';
      case 'portal':
        return isValidCoordShape(action.tileA) && isValidCoordShape(action.tileB);
      case 'nullify':
        return isValidCoordShape(action.targetTile);
      case 'shift':
        return typeof action.pieceId === 'string' && typeof action.newArchetype === 'string';
      default:
        return false;
    }
  }

  return false;
}

/**
 * Authoritative action validator for both rule edits and piece moves.
 */
export function validateAction(state: GameState, action: GameAction): ValidationResult {
  if (state.status !== 'IN_PROGRESS') {
    return {
      valid: false,
      code: 'GAME_ALREADY_OVER',
      message: 'Cannot perform actions after the game has finished.',
    };
  }

  if (!isValidActionShape(action)) {
    return {
      valid: false,
      code: 'INVALID_ACTION_SHAPE',
      message: 'Malformed action payload.',
    };
  }

  if (action.type === 'PLAY_RULE') {
    if (state.ruleEditedThisTurn) {
      return {
        valid: false,
        code: 'RULE_ALREADY_EDITED_THIS_TURN',
        message: 'Only one rule edit may be committed per turn.',
      };
    }

    const activeTokens = state.tokens[state.activePlayer];
    const cooldown = state.cooldowns[state.activePlayer][action.cardId];

    switch (action.cardId) {
      case 'swap': {
        const handler = RULE_REGISTRY.swap;
        if (activeTokens < handler.cost) {
          return {
            valid: false,
            code: 'INSUFFICIENT_TOKENS',
            message: `${handler.name} requires ${handler.cost} tokens (have ${activeTokens}).`,
          };
        }
        if (cooldown > 0) {
          return {
            valid: false,
            code: 'CARD_ON_COOLDOWN',
            message: `${handler.name} is on cooldown for ${cooldown} more owner turn(s).`,
          };
        }
        return handler.validateTarget(state, action);
      }
      case 'portal': {
        const handler = RULE_REGISTRY.portal;
        if (activeTokens < handler.cost) {
          return {
            valid: false,
            code: 'INSUFFICIENT_TOKENS',
            message: `${handler.name} requires ${handler.cost} tokens (have ${activeTokens}).`,
          };
        }
        if (cooldown > 0) {
          return {
            valid: false,
            code: 'CARD_ON_COOLDOWN',
            message: `${handler.name} is on cooldown for ${cooldown} more owner turn(s).`,
          };
        }
        return handler.validateTarget(state, action);
      }
      case 'nullify': {
        const handler = RULE_REGISTRY.nullify;
        if (activeTokens < handler.cost) {
          return {
            valid: false,
            code: 'INSUFFICIENT_TOKENS',
            message: `${handler.name} requires ${handler.cost} tokens (have ${activeTokens}).`,
          };
        }
        if (cooldown > 0) {
          return {
            valid: false,
            code: 'CARD_ON_COOLDOWN',
            message: `${handler.name} is on cooldown for ${cooldown} more owner turn(s).`,
          };
        }
        return handler.validateTarget(state, action);
      }
      case 'shift': {
        const handler = RULE_REGISTRY.shift;
        if (activeTokens < handler.cost) {
          return {
            valid: false,
            code: 'INSUFFICIENT_TOKENS',
            message: `${handler.name} requires ${handler.cost} tokens (have ${activeTokens}).`,
          };
        }
        if (cooldown > 0) {
          return {
            valid: false,
            code: 'CARD_ON_COOLDOWN',
            message: `${handler.name} is on cooldown for ${cooldown} more owner turn(s).`,
          };
        }
        return handler.validateTarget(state, action);
      }
    }
  }

  // MOVE validation
  const piece = state.pieces[action.pieceId];
  if (!piece) {
    return {
      valid: false,
      code: 'PIECE_NOT_FOUND',
      message: `Piece "${action.pieceId}" does not exist.`,
    };
  }
  if (!piece.alive || !piece.position) {
    return {
      valid: false,
      code: 'PIECE_NOT_ALIVE',
      message: `Piece "${action.pieceId}" has been captured.`,
    };
  }
  if (piece.owner !== state.activePlayer) {
    return {
      valid: false,
      code: 'PIECE_NOT_OWNED',
      message: `Piece "${action.pieceId}" does not belong to ${state.activePlayer}.`,
    };
  }
  if (!isInBounds(action.to)) {
    return {
      valid: false,
      code: 'OUT_OF_BOUNDS',
      message: `Destination (${action.to.row}, ${action.to.col}) is outside the 7x7 board.`,
    };
  }

  const legalTargets = getLegalMoveTargetsForPiece(state, piece);
  const isLegalTarget = legalTargets.some((coord) => sameCoord(coord, action.to));
  if (!isLegalTarget) {
    return {
      valid: false,
      code: 'ILLEGAL_MOVE',
      message: `Piece "${action.pieceId}" cannot legally move to (${action.to.row}, ${action.to.col}).`,
    };
  }

  return { valid: true };
}
