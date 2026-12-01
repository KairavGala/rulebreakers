import type {
  Coord,
  GameState,
  NonCoreArchetype,
  PieceArchetype,
  PlayerId,
  RuleCardId,
} from './types.ts';

export const BOARD_SIZE = 7;
export const INITIAL_TOKENS = 2;
export const MAX_TOKENS = 5;
export const TOKEN_GAIN_PER_TURN = 1;
export const TURN_LIMIT = 80;
export const REPETITION_LIMIT = 3;
export const SAVE_VERSION = 1;

export const NON_CORE_ARCHETYPES: readonly NonCoreArchetype[] = [
  'strider',
  'lancer',
  'jumper',
  'guard',
];

export const ALL_RULE_CARDS: readonly RuleCardId[] = [
  'swap',
  'portal',
  'nullify',
  'shift',
];

export interface InitialPieceSpec {
  readonly id: string;
  readonly owner: PlayerId;
  readonly baseArchetype: PieceArchetype;
  readonly position: Coord;
}

/**
 * Symmetric 180-degree rotationally symmetric starting layout on the 7x7 board.
 *
 * Row 0 (P2 back row):
 *   col 1: p2-strider, col 2: p2-guard, col 3: p2-core, col 4: p2-jumper, col 5: p2-lancer
 * Row 6 (P1 back row):
 *   col 1: p1-lancer, col 2: p1-jumper, col 3: p1-core, col 4: p1-guard, col 5: p1-strider
 *
 * Each player has their Core centered at col 3, with identical relative piece placement
 * from their own perspective (p2 is 180-degree rotated: (6 - row, 6 - col)).
 */
export const INITIAL_PIECE_SPECS: readonly InitialPieceSpec[] = [
  { id: 'p1-lancer', owner: 'p1', baseArchetype: 'lancer', position: { row: 6, col: 1 } },
  { id: 'p1-jumper', owner: 'p1', baseArchetype: 'jumper', position: { row: 6, col: 2 } },
  { id: 'p1-core', owner: 'p1', baseArchetype: 'core', position: { row: 6, col: 3 } },
  { id: 'p1-guard', owner: 'p1', baseArchetype: 'guard', position: { row: 6, col: 4 } },
  { id: 'p1-strider', owner: 'p1', baseArchetype: 'strider', position: { row: 6, col: 5 } },

  { id: 'p2-strider', owner: 'p2', baseArchetype: 'strider', position: { row: 0, col: 1 } },
  { id: 'p2-guard', owner: 'p2', baseArchetype: 'guard', position: { row: 0, col: 2 } },
  { id: 'p2-core', owner: 'p2', baseArchetype: 'core', position: { row: 0, col: 3 } },
  { id: 'p2-jumper', owner: 'p2', baseArchetype: 'jumper', position: { row: 0, col: 4 } },
  { id: 'p2-lancer', owner: 'p2', baseArchetype: 'lancer', position: { row: 0, col: 5 } },
];

export const EXPECTED_PIECE_IDS: readonly string[] = INITIAL_PIECE_SPECS.map((spec) => spec.id);

export function getOpponent(player: PlayerId): PlayerId {
  return player === 'p1' ? 'p2' : 'p1';
}

export function getCoreId(player: PlayerId): string {
  return `${player}-core`;
}

export function isInBounds(coord: Coord): boolean {
  return (
    Number.isInteger(coord.row) &&
    Number.isInteger(coord.col) &&
    coord.row >= 0 &&
    coord.row < BOARD_SIZE &&
    coord.col >= 0 &&
    coord.col < BOARD_SIZE
  );
}

export function sameCoord(a: Coord, b: Coord): boolean {
  return a.row === b.row && a.col === b.col;
}

export function coordKey(coord: Coord): string {
  return `${coord.row},${coord.col}`;
}

export function compareCoords(a: Coord, b: Coord): number {
  if (a.row !== b.row) {
    return a.row - b.row;
  }
  return a.col - b.col;
}

export function isAdjacentChebyshev(a: Coord, b: Coord): boolean {
  const dr = Math.abs(a.row - b.row);
  const dc = Math.abs(a.col - b.col);
  return Math.max(dr, dc) <= 1;
}

export function isAdjacentToEitherCore(state: GameState, coord: Coord): boolean {
  for (const player of ['p1', 'p2'] as const) {
    const core = state.pieces[getCoreId(player)];
    if (core && core.alive && core.position && isAdjacentChebyshev(core.position, coord)) {
      return true;
    }
  }
  return false;
}
