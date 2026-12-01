import { isAdjacentToEitherCore, isInBounds } from '../constants.ts';
import { findPortalAtTile } from '../movement.ts';
import type {
  Coord,
  GameState,
  NonCoreArchetype,
  Piece,
  ValidationResult,
} from '../types.ts';

export function hasMovementEffectOnPiece(state: GameState, pieceId: string): boolean {
  return state.activeEffects.some(
    (effect) =>
      (effect.cardId === 'shift' && effect.pieceId === pieceId) ||
      (effect.cardId === 'swap' &&
        (effect.pieceAId === pieceId || effect.pieceBId === pieceId)),
  );
}

export function validateModifiableOwnedPiece(
  state: GameState,
  pieceId: string,
): { readonly ok: true; readonly piece: Piece & { readonly baseArchetype: NonCoreArchetype } } | { readonly ok: false; readonly result: ValidationResult } {
  const piece = state.pieces[pieceId];
  if (!piece) {
    return {
      ok: false,
      result: {
        valid: false,
        code: 'PIECE_NOT_FOUND',
        message: `Piece "${pieceId}" does not exist.`,
      },
    };
  }
  if (!piece.alive || !piece.position) {
    return {
      ok: false,
      result: {
        valid: false,
        code: 'PIECE_NOT_ALIVE',
        message: `Piece "${pieceId}" has been captured.`,
      },
    };
  }
  if (piece.owner !== state.activePlayer) {
    return {
      ok: false,
      result: {
        valid: false,
        code: 'PIECE_NOT_OWNED',
        message: `Piece "${pieceId}" is not owned by ${state.activePlayer}.`,
      },
    };
  }
  if (piece.baseArchetype === 'core') {
    return {
      ok: false,
      result: {
        valid: false,
        code: 'CORE_CANNOT_BE_MODIFIED',
        message: `Core piece "${pieceId}" cannot be modified by rule cards.`,
      },
    };
  }
  if (hasMovementEffectOnPiece(state, pieceId)) {
    return {
      ok: false,
      result: {
        valid: false,
        code: 'OVERLAPPING_MOVEMENT_EFFECT',
        message: `Piece "${pieceId}" already has an active movement-modifying effect.`,
      },
    };
  }
  return {
    ok: true,
    piece: piece as Piece & { readonly baseArchetype: NonCoreArchetype },
  };
}

export function getEligibleModifiablePieces(
  state: GameState,
): readonly (Piece & { readonly baseArchetype: NonCoreArchetype })[] {
  return Object.values(state.pieces)
    .filter(
      (piece): piece is Piece & { readonly baseArchetype: NonCoreArchetype } =>
        piece.alive &&
        piece.position !== null &&
        piece.owner === state.activePlayer &&
        piece.baseArchetype !== 'core' &&
        !hasMovementEffectOnPiece(state, piece.id),
    )
    .sort((a, b) => a.id.localeCompare(b.id));
}

export function validatePortalTile(state: GameState, coord: Coord): ValidationResult {
  if (!isInBounds(coord)) {
    return {
      valid: false,
      code: 'OUT_OF_BOUNDS',
      message: `Coordinate (${coord.row}, ${coord.col}) is outside the 7x7 board.`,
    };
  }
  const row = state.board[coord.row];
  if (!row || row[coord.col] !== null) {
    return {
      valid: false,
      code: 'TILE_NOT_EMPTY',
      message: `Tile (${coord.row}, ${coord.col}) is occupied.`,
    };
  }
  if (findPortalAtTile(state, coord) !== null) {
    return {
      valid: false,
      code: 'TILE_MODIFIED',
      message: `Tile (${coord.row}, ${coord.col}) already has a portal endpoint.`,
    };
  }
  if (isAdjacentToEitherCore(state, coord)) {
    return {
      valid: false,
      code: 'TILE_ADJACENT_TO_CORE',
      message: `Tile (${coord.row}, ${coord.col}) is adjacent to a Core.`,
    };
  }
  return { valid: true };
}
