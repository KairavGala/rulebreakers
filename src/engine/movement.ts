import { BOARD_SIZE, isInBounds, sameCoord } from './constants.ts';
import type {
  Coord,
  GameState,
  Piece,
  PieceArchetype,
  PortalEffect,
} from './types.ts';

const ORTHOGONAL_DIRS: readonly Coord[] = [
  { row: -1, col: 0 },
  { row: 1, col: 0 },
  { row: 0, col: -1 },
  { row: 0, col: 1 },
];

const DIAGONAL_DIRS: readonly Coord[] = [
  { row: -1, col: -1 },
  { row: -1, col: 1 },
  { row: 1, col: -1 },
  { row: 1, col: 1 },
];

const ALL_EIGHT_DIRS: readonly Coord[] = [...ORTHOGONAL_DIRS, ...DIAGONAL_DIRS];

const KNIGHT_OFFSETS: readonly Coord[] = [
  { row: -2, col: -1 },
  { row: -2, col: 1 },
  { row: -1, col: -2 },
  { row: -1, col: 2 },
  { row: 1, col: -2 },
  { row: 1, col: 2 },
  { row: 2, col: -1 },
  { row: 2, col: 1 },
];

/**
 * Resolves the effective movement archetype for a living piece, taking into account
 * active Swap and Shift effects.
 */
export function getEffectiveArchetype(state: GameState, piece: Piece): PieceArchetype {
  for (const effect of state.activeEffects) {
    if (effect.cardId === 'shift' && effect.pieceId === piece.id) {
      return effect.newArchetype;
    }
    if (effect.cardId === 'swap') {
      if (effect.pieceAId === piece.id) {
        return effect.pieceBOriginalArchetype;
      }
      if (effect.pieceBId === piece.id) {
        return effect.pieceAOriginalArchetype;
      }
    }
  }
  return piece.baseArchetype;
}

function getPieceAt(state: GameState, coord: Coord): Piece | null {
  const row = state.board[coord.row];
  if (!row) {
    return null;
  }
  const pieceId = row[coord.col];
  if (!pieceId) {
    return null;
  }
  return state.pieces[pieceId] ?? null;
}

/**
 * Generates all legal destination coordinates for a living piece based on its effective
 * movement pattern, board occupancy, and blocking rules.
 */
export function getLegalMoveTargetsForPiece(state: GameState, piece: Piece): Coord[] {
  if (!piece.alive || !piece.position) {
    return [];
  }

  const origin = piece.position;
  const archetype = getEffectiveArchetype(state, piece);
  const targets: Coord[] = [];

  switch (archetype) {
    case 'core': {
      for (const dir of ALL_EIGHT_DIRS) {
        const next: Coord = { row: origin.row + dir.row, col: origin.col + dir.col };
        if (!isInBounds(next)) {
          continue;
        }
        const occupant = getPieceAt(state, next);
        if (!occupant || occupant.owner !== piece.owner) {
          targets.push(next);
        }
      }
      break;
    }

    case 'guard': {
      for (const dir of ORTHOGONAL_DIRS) {
        const next: Coord = { row: origin.row + dir.row, col: origin.col + dir.col };
        if (!isInBounds(next)) {
          continue;
        }
        const occupant = getPieceAt(state, next);
        if (!occupant || occupant.owner !== piece.owner) {
          targets.push(next);
        }
      }
      break;
    }

    case 'strider': {
      for (const dir of ORTHOGONAL_DIRS) {
        for (let step = 1; step <= 2; step += 1) {
          const next: Coord = {
            row: origin.row + dir.row * step,
            col: origin.col + dir.col * step,
          };
          if (!isInBounds(next)) {
            break;
          }
          const occupant = getPieceAt(state, next);
          if (!occupant) {
            targets.push(next);
          } else {
            if (occupant.owner !== piece.owner) {
              targets.push(next);
            }
            // Cannot jump over any piece on step 1
            break;
          }
        }
      }
      break;
    }

    case 'lancer': {
      for (const dir of DIAGONAL_DIRS) {
        for (let step = 1; step < BOARD_SIZE; step += 1) {
          const next: Coord = {
            row: origin.row + dir.row * step,
            col: origin.col + dir.col * step,
          };
          if (!isInBounds(next)) {
            break;
          }
          const occupant = getPieceAt(state, next);
          if (!occupant) {
            targets.push(next);
          } else {
            if (occupant.owner !== piece.owner) {
              targets.push(next);
            }
            break;
          }
        }
      }
      break;
    }

    case 'jumper': {
      for (const offset of KNIGHT_OFFSETS) {
        const next: Coord = {
          row: origin.row + offset.row,
          col: origin.col + offset.col,
        };
        if (!isInBounds(next)) {
          continue;
        }
        const occupant = getPieceAt(state, next);
        if (!occupant || occupant.owner !== piece.owner) {
          targets.push(next);
        }
      }
      break;
    }
  }

  return targets;
}

export function findPortalAtTile(state: GameState, coord: Coord): PortalEffect | null {
  for (const effect of state.activeEffects) {
    if (effect.cardId === 'portal') {
      if (sameCoord(effect.tileA, coord) || sameCoord(effect.tileB, coord)) {
        return effect;
      }
    }
  }
  return null;
}

export function isPortalSuppressed(state: GameState, portalEffectId: string): boolean {
  return state.activeEffects.some(
    (effect) => effect.cardId === 'nullify' && effect.targetPortalEffectId === portalEffectId,
  );
}

export function getActivePortalExit(state: GameState, entryCoord: Coord): Coord | null {
  const portal = findPortalAtTile(state, entryCoord);
  if (!portal || isPortalSuppressed(state, portal.id)) {
    return null;
  }
  return sameCoord(portal.tileA, entryCoord) ? portal.tileB : portal.tileA;
}

export function resolvePortalDestination(
  state: GameState,
  moveTarget: Coord,
): { readonly finalCoord: Coord; readonly portalUsed: boolean } {
  const exitCoord = getActivePortalExit(state, moveTarget);
  if (!exitCoord) {
    return { finalCoord: moveTarget, portalUsed: false };
  }
  const exitRow = state.board[exitCoord.row];
  const exitOccupant = exitRow ? exitRow[exitCoord.col] : undefined;
  if (exitOccupant === null) {
    return { finalCoord: exitCoord, portalUsed: true };
  }
  return { finalCoord: moveTarget, portalUsed: false };
}
