import {
  BOARD_SIZE,
  SAVE_VERSION,
  applyAction,
  createInitialState,
  getRepetitionKey,
} from '../index.ts';
import type {
  ActionResult,
  Coord,
  GameAction,
  GameState,
  Piece,
  PieceArchetype,
  PlayerId,
  TransitionMetadata,
} from '../index.ts';

export function mustApply(
  state: GameState,
  action: GameAction,
): { state: GameState; meta: TransitionMetadata } {
  const result: ActionResult = applyAction(state, action);
  if (!result.ok) {
    throw new Error(`Expected action to succeed, got ${result.code}: ${result.message}`);
  }
  return { state: result.state, meta: result.meta };
}

export function applySequence(
  initial: GameState,
  actions: readonly GameAction[],
): GameState {
  let current = initial;
  for (const action of actions) {
    current = mustApply(current, action).state;
  }
  return current;
}

export interface PiecePlacement {
  readonly id: string;
  readonly owner: PlayerId;
  readonly baseArchetype: PieceArchetype;
  readonly position: Coord | null;
}

/**
 * Builds a clean custom GameState starting from a list of explicit piece placements
 * (preserving fixed 10-piece structure when desired or allowing custom fixtures for edge tests).
 */
export function buildCustomState(options: {
  placements: readonly PiecePlacement[];
  activePlayer?: PlayerId;
  tokens?: { p1: number; p2: number };
}): GameState {
  const base = createInitialState();
  const board: (string | null)[][] = Array.from({ length: BOARD_SIZE }, () =>
    Array.from({ length: BOARD_SIZE }, () => null),
  );
  const pieces: Record<string, Piece> = {};

  for (const spec of options.placements) {
    const alive = spec.position !== null;
    pieces[spec.id] = {
      id: spec.id,
      owner: spec.owner,
      baseArchetype: spec.baseArchetype,
      position: spec.position ? { ...spec.position } : null,
      alive,
    };
    if (spec.position) {
      board[spec.position.row]![spec.position.col] = spec.id;
    }
  }

  const state: GameState = {
    ...base,
    version: SAVE_VERSION,
    activePlayer: options.activePlayer ?? 'p1',
    tokens: options.tokens ?? { p1: 2, p2: 2 },
    board,
    pieces,
    positionCounts: {},
  };

  return {
    ...state,
    positionCounts: { [getRepetitionKey(state)]: 1 },
  };
}
