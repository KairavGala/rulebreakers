import {
  BOARD_SIZE,
  INITIAL_PIECE_SPECS,
  INITIAL_TOKENS,
  MAX_TOKENS,
  REPETITION_LIMIT,
  SAVE_VERSION,
  TOKEN_GAIN_PER_TURN,
  TURN_LIMIT,
  getOpponent,
} from './constants.ts';
import { getLegalMoveActions, getLegalRuleActions } from './legalActions.ts';
import { resolvePortalDestination } from './movement.ts';
import { RULE_REGISTRY } from './rules/registry.ts';
import { getRepetitionKey } from './serialization.ts';
import { validateAction } from './validate.ts';
import type {
  ActionResult,
  ActiveEffect,
  Coord,
  GameAction,
  GameState,
  Piece,
  PlayerCooldowns,
  RuleCardId,
  TransitionMetadata,
} from './types.ts';

function emptyBoard(): (string | null)[][] {
  return Array.from({ length: BOARD_SIZE }, () =>
    Array.from({ length: BOARD_SIZE }, () => null),
  );
}

function emptyCooldowns(): PlayerCooldowns {
  return {
    swap: 0,
    portal: 0,
    nullify: 0,
    shift: 0,
  };
}

function decrementPlayerCooldowns(
  cd: PlayerCooldowns,
  skipCard: RuleCardId | null,
): PlayerCooldowns {
  return {
    swap: skipCard === 'swap' ? cd.swap : Math.max(0, cd.swap - 1),
    portal: skipCard === 'portal' ? cd.portal : Math.max(0, cd.portal - 1),
    nullify: skipCard === 'nullify' ? cd.nullify : Math.max(0, cd.nullify - 1),
    shift: skipCard === 'shift' ? cd.shift : Math.max(0, cd.shift - 1),
  };
}

function cloneBoard(board: GameState['board']): (string | null)[][] {
  return board.map((row) => [...row]);
}

function canPlayerMoveOrRescue(state: GameState): boolean {
  if (getLegalMoveActions(state).length > 0) {
    return true;
  }
  const ruleActions = getLegalRuleActions(state);
  for (const ruleAction of ruleActions) {
    const afterRule = applyValidatedRule(state, ruleAction);
    if (getLegalMoveActions(afterRule).length > 0) {
      return true;
    }
  }
  return false;
}

function applyValidatedRule(state: GameState, action: Extract<GameAction, { type: 'PLAY_RULE' }>): GameState {
  const player = state.activePlayer;
  let updatedState: GameState;
  let cost: number;
  let cooldownTurns: number;

  switch (action.cardId) {
    case 'swap': {
      const handler = RULE_REGISTRY.swap;
      updatedState = handler.apply(state, action);
      cost = handler.cost;
      cooldownTurns = handler.cooldownTurns;
      break;
    }
    case 'portal': {
      const handler = RULE_REGISTRY.portal;
      updatedState = handler.apply(state, action);
      cost = handler.cost;
      cooldownTurns = handler.cooldownTurns;
      break;
    }
    case 'nullify': {
      const handler = RULE_REGISTRY.nullify;
      updatedState = handler.apply(state, action);
      cost = handler.cost;
      cooldownTurns = handler.cooldownTurns;
      break;
    }
    case 'shift': {
      const handler = RULE_REGISTRY.shift;
      updatedState = handler.apply(state, action);
      cost = handler.cost;
      cooldownTurns = handler.cooldownTurns;
      break;
    }
  }

  return {
    ...updatedState,
    ruleEditedThisTurn: true,
    ruleCardPlayedThisTurn: action.cardId,
    tokens: {
      ...updatedState.tokens,
      [player]: updatedState.tokens[player] - cost,
    },
    cooldowns: {
      ...updatedState.cooldowns,
      [player]: {
        ...updatedState.cooldowns[player],
        [action.cardId]: cooldownTurns,
      },
    },
    actionHistory: [...updatedState.actionHistory, action],
  };
}

/**
 * Deterministically creates the initial Rulebreakers game state.
 */
export function createInitialState(): GameState {
  const board = emptyBoard();
  const pieces: Record<string, Piece> = {};

  for (const spec of INITIAL_PIECE_SPECS) {
    pieces[spec.id] = {
      id: spec.id,
      owner: spec.owner,
      baseArchetype: spec.baseArchetype,
      position: { row: spec.position.row, col: spec.position.col },
      alive: true,
    };
    board[spec.position.row]![spec.position.col] = spec.id;
  }

  const initialState: GameState = {
    version: SAVE_VERSION,
    status: 'IN_PROGRESS',
    winner: null,
    winReason: null,
    activePlayer: 'p1',
    turnNumber: 1,
    completedTurns: 0,
    ruleEditedThisTurn: false,
    ruleCardPlayedThisTurn: null,
    tokens: {
      p1: INITIAL_TOKENS,
      p2: INITIAL_TOKENS,
    },
    cooldowns: {
      p1: emptyCooldowns(),
      p2: emptyCooldowns(),
    },
    board,
    pieces,
    activeEffects: [],
    nextEffectSeq: 1,
    positionCounts: {},
    actionHistory: [],
  };

  const initialKey = getRepetitionKey(initialState);
  return {
    ...initialState,
    positionCounts: {
      [initialKey]: 1,
    },
  };
}

const EMPTY_META: TransitionMetadata = {
  capturedPieceId: null,
  portalUsed: false,
  landedAt: null,
  expiredEffectIds: [],
};

/**
 * Deterministic state reducer. Validates the action and either returns a typed error
 * or the immutable next GameState with transition metadata.
 *
 * End-of-turn tick ordering after a non-winning MOVE:
 *   1. Move piece (and resolve capture + active portal teleport if exit is empty).
 *   2. Increment completedTurns.
 *   3. Decrement remainingRounds by 1 on all effects NOT owned by the moving player;
 *      expire effects reaching 0 (and prune any Nullify targeting an expired Portal).
 *   4. Decrement cooldowns by 1 for the moving player, skipping any card created on this turn.
 *   5. Grant +1 token (capped at 5) to the player who just completed the non-winning turn.
 *   6. Check 80-completed-turn draw limit.
 *   7. Switch activePlayer, increment turnNumber, and reset turn rule-edit flags.
 *   8. Record canonical position identity and check threefold repetition (>= 3).
 *   9. Check no-legal-moves draw for the new activePlayer.
 */
export function applyAction(state: GameState, action: GameAction): ActionResult {
  const validation = validateAction(state, action);
  if (!validation.valid) {
    return {
      ok: false,
      code: validation.code,
      message: validation.message,
    };
  }

  if (action.type === 'PLAY_RULE') {
    const nextAfterRule = applyValidatedRule(state, action);
    if (getLegalMoveActions(nextAfterRule).length === 0) {
      return {
        ok: true,
        state: {
          ...nextAfterRule,
          status: 'FINISHED',
          winner: null,
          winReason: 'NO_LEGAL_MOVES',
        },
        meta: EMPTY_META,
      };
    }
    return {
      ok: true,
      state: nextAfterRule,
      meta: EMPTY_META,
    };
  }

  // MOVE transition
  const movingPlayer = state.activePlayer;
  const movingPiece = state.pieces[action.pieceId]!;
  const origin = movingPiece.position!;
  const targetCoord: Coord = { row: action.to.row, col: action.to.col };

  const board = cloneBoard(state.board);
  const pieces: Record<string, Piece> = { ...state.pieces };

  const capturedPieceId = board[targetCoord.row]![targetCoord.col] ?? null;
  let capturedCore = false;

  if (capturedPieceId !== null) {
    const capturedPiece = pieces[capturedPieceId]!;
    capturedCore = capturedPiece.baseArchetype === 'core';
    pieces[capturedPieceId] = {
      ...capturedPiece,
      alive: false,
      position: null,
    };
  }

  // Place piece onto targetCoord first (vacating origin)
  board[origin.row]![origin.col] = null;
  board[targetCoord.row]![targetCoord.col] = movingPiece.id;
  pieces[movingPiece.id] = {
    ...movingPiece,
    position: targetCoord,
  };

  const nextHistory = [...state.actionHistory, action];

  // Immediate win on Core capture
  if (capturedCore) {
    const finalState: GameState = {
      ...state,
      status: 'FINISHED',
      winner: movingPlayer,
      winReason: 'CORE_CAPTURE',
      board,
      pieces,
      actionHistory: nextHistory,
    };
    return {
      ok: true,
      state: finalState,
      meta: {
        capturedPieceId,
        portalUsed: false,
        landedAt: targetCoord,
        expiredEffectIds: [],
      },
    };
  }

  // Resolve portal teleportation using post-vacate board occupancy
  const boardStateForPortal: GameState = {
    ...state,
    board,
    pieces,
  };
  const portalResult = resolvePortalDestination(boardStateForPortal, targetCoord);
  const landedAt = portalResult.finalCoord;

  if (portalResult.portalUsed) {
    board[targetCoord.row]![targetCoord.col] = null;
    board[landedAt.row]![landedAt.col] = movingPiece.id;
    pieces[movingPiece.id] = {
      ...movingPiece,
      position: landedAt,
    };
  }

  // Step 2: Increment completedTurns
  const completedTurns = state.completedTurns + 1;

  // Step 3: Tick opposing effects (owner !== movingPlayer) and expire
  const expiredEffectIds: string[] = [];
  const tickedEffects: ActiveEffect[] = [];

  for (const effect of state.activeEffects) {
    if (effect.owner !== movingPlayer) {
      const nextRounds = effect.remainingRounds - 1;
      if (nextRounds <= 0) {
        expiredEffectIds.push(effect.id);
      } else {
        tickedEffects.push({ ...effect, remainingRounds: nextRounds });
      }
    } else {
      tickedEffects.push(effect);
    }
  }

  // Prune any Nullify targeting a portal that expired on this tick
  const survivingPortalIds = new Set(
    tickedEffects
      .filter((effect) => effect.cardId === 'portal')
      .map((effect) => effect.id),
  );
  const remainingEffects: ActiveEffect[] = [];
  for (const effect of tickedEffects) {
    if (effect.cardId === 'nullify' && !survivingPortalIds.has(effect.targetPortalEffectId)) {
      expiredEffectIds.push(effect.id);
    } else {
      remainingEffects.push(effect);
    }
  }

  // Step 4: Decrement moving player's cooldowns (excluding a card played on this same turn)
  const nextCooldowns = {
    ...state.cooldowns,
    [movingPlayer]: decrementPlayerCooldowns(
      state.cooldowns[movingPlayer],
      state.ruleCardPlayedThisTurn,
    ),
  };

  // Step 5: Grant +1 token (capped at 5) to the player who just completed this non-winning turn
  const nextTokens = {
    ...state.tokens,
    [movingPlayer]: Math.min(MAX_TOKENS, state.tokens[movingPlayer] + TOKEN_GAIN_PER_TURN),
  };

  // Step 6: Check 80-completed-turn draw limit
  if (completedTurns >= TURN_LIMIT) {
    const drawState: GameState = {
      ...state,
      status: 'FINISHED',
      winner: null,
      winReason: 'TURN_LIMIT_DRAW',
      completedTurns,
      ruleEditedThisTurn: false,
      ruleCardPlayedThisTurn: null,
      tokens: nextTokens,
      cooldowns: nextCooldowns,
      board,
      pieces,
      activeEffects: remainingEffects,
      actionHistory: nextHistory,
    };
    return {
      ok: true,
      state: drawState,
      meta: {
        capturedPieceId,
        portalUsed: portalResult.portalUsed,
        landedAt,
        expiredEffectIds,
      },
    };
  }

  // Step 7: Advance to next player's turn
  const nextPlayer = getOpponent(movingPlayer);

  const nextTurnState: GameState = {
    ...state,
    status: 'IN_PROGRESS',
    winner: null,
    winReason: null,
    activePlayer: nextPlayer,
    turnNumber: state.turnNumber + 1,
    completedTurns,
    ruleEditedThisTurn: false,
    ruleCardPlayedThisTurn: null,
    tokens: nextTokens,
    cooldowns: nextCooldowns,
    board,
    pieces,
    activeEffects: remainingEffects,
    actionHistory: nextHistory,
  };

  // Step 7: Threefold repetition check
  const repKey = getRepetitionKey(nextTurnState);
  const updatedCount = (state.positionCounts[repKey] ?? 0) + 1;
  const nextPositionCounts = {
    ...state.positionCounts,
    [repKey]: updatedCount,
  };

  if (updatedCount >= REPETITION_LIMIT) {
    return {
      ok: true,
      state: {
        ...nextTurnState,
        status: 'FINISHED',
        winner: null,
        winReason: 'THREEFOLD_REPETITION',
        positionCounts: nextPositionCounts,
      },
      meta: {
        capturedPieceId,
        portalUsed: portalResult.portalUsed,
        landedAt,
        expiredEffectIds,
      },
    };
  }

  const stateWithCounts: GameState = {
    ...nextTurnState,
    positionCounts: nextPositionCounts,
  };

  // Step 8: No-legal-moves draw check
  if (!canPlayerMoveOrRescue(stateWithCounts)) {
    return {
      ok: true,
      state: {
        ...stateWithCounts,
        status: 'FINISHED',
        winner: null,
        winReason: 'NO_LEGAL_MOVES',
      },
      meta: {
        capturedPieceId,
        portalUsed: portalResult.portalUsed,
        landedAt,
        expiredEffectIds,
      },
    };
  }

  return {
    ok: true,
    state: stateWithCounts,
    meta: {
      capturedPieceId,
      portalUsed: portalResult.portalUsed,
      landedAt,
      expiredEffectIds,
    },
  };
}
