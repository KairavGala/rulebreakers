import { describe, expect, it } from 'vitest';
import {
  BOARD_SIZE,
  applyAction,
  createInitialState,
  getLegalMoveTargetsForPiece,
  validateAction,
} from '../index.ts';
import { buildCustomState, mustApply } from './testHelpers.ts';

describe('Initial Layout & Piece Movement Rules', () => {
  it('initializes a symmetric 7x7 board with Core centered on each back row and 2 tokens per player', () => {
    const state = createInitialState();
    expect(state.board.length).toBe(BOARD_SIZE);
    expect(state.board.every((row) => row.length === BOARD_SIZE)).toBe(true);
    expect(state.activePlayer).toBe('p1');
    expect(state.tokens).toEqual({ p1: 2, p2: 2 });
    expect(state.turnNumber).toBe(1);
    expect(state.completedTurns).toBe(0);

    // Core centered on each back row
    expect(state.pieces['p1-core']?.position).toEqual({ row: 6, col: 3 });
    expect(state.pieces['p2-core']?.position).toEqual({ row: 0, col: 3 });

    // Verify 180-degree rotational symmetry for all 5 pieces per side
    const p1Pieces = Object.values(state.pieces).filter((p) => p.owner === 'p1');
    const p2Pieces = Object.values(state.pieces).filter((p) => p.owner === 'p2');
    expect(p1Pieces).toHaveLength(5);
    expect(p2Pieces).toHaveLength(5);

    for (const p1Piece of p1Pieces) {
      const counterpart = p2Pieces.find((p) => p.baseArchetype === p1Piece.baseArchetype);
      expect(counterpart).toBeDefined();
      expect(counterpart!.position).toEqual({
        row: BOARD_SIZE - 1 - p1Piece.position!.row,
        col: BOARD_SIZE - 1 - p1Piece.position!.col,
      });
    }
  });

  it('Core moves 1 square in any direction, cannot land on friendly, can capture opposing', () => {
    const state = buildCustomState({
      placements: [
        { id: 'p1-core', owner: 'p1', baseArchetype: 'core', position: { row: 3, col: 3 } },
        { id: 'p1-guard', owner: 'p1', baseArchetype: 'guard', position: { row: 2, col: 3 } },
        { id: 'p2-guard', owner: 'p2', baseArchetype: 'guard', position: { row: 4, col: 4 } },
        { id: 'p2-core', owner: 'p2', baseArchetype: 'core', position: { row: 0, col: 3 } },
      ],
    });

    const targets = getLegalMoveTargetsForPiece(state, state.pieces['p1-core']!);
    expect(targets).toHaveLength(7); // 8 neighbors minus friendly at (2,3)
    expect(targets).not.toContainEqual({ row: 2, col: 3 });
    expect(targets).toContainEqual({ row: 4, col: 4 }); // enemy capture allowed

    // Illegal 2-square move
    const illegal = validateAction(state, {
      type: 'MOVE',
      pieceId: 'p1-core',
      to: { row: 5, col: 3 },
    });
    expect(illegal.valid).toBe(false);
    if (!illegal.valid) {
      expect(illegal.code).toBe('ILLEGAL_MOVE');
    }

    // Legal capture
    const after = mustApply(state, {
      type: 'MOVE',
      pieceId: 'p1-core',
      to: { row: 4, col: 4 },
    });
    expect(after.meta.capturedPieceId).toBe('p2-guard');
    expect(after.state.pieces['p2-guard']?.alive).toBe(false);
    expect(after.state.pieces['p1-core']?.position).toEqual({ row: 4, col: 4 });
  });

  it('Strider moves 1 or 2 squares orthogonally without jumping, blocked by friendly and stops at enemy capture', () => {
    const state = buildCustomState({
      placements: [
        { id: 'p1-core', owner: 'p1', baseArchetype: 'core', position: { row: 6, col: 3 } },
        { id: 'p1-strider', owner: 'p1', baseArchetype: 'strider', position: { row: 3, col: 3 } },
        { id: 'p1-guard', owner: 'p1', baseArchetype: 'guard', position: { row: 2, col: 3 } }, // blocks up
        { id: 'p2-guard', owner: 'p2', baseArchetype: 'guard', position: { row: 3, col: 4 } }, // capturable right, blocks (3,5)
        { id: 'p2-core', owner: 'p2', baseArchetype: 'core', position: { row: 0, col: 3 } },
      ],
    });

    const targets = getLegalMoveTargetsForPiece(state, state.pieces['p1-strider']!);
    expect(targets).toContainEqual({ row: 4, col: 3 });
    expect(targets).toContainEqual({ row: 5, col: 3 });
    expect(targets).toContainEqual({ row: 3, col: 2 });
    expect(targets).toContainEqual({ row: 3, col: 1 });
    expect(targets).toContainEqual({ row: 3, col: 4 }); // capture enemy at step 1
    // Cannot jump over friendly (2,3) to (1,3) or enemy (3,4) to (3,5)
    expect(targets).not.toContainEqual({ row: 1, col: 3 });
    expect(targets).not.toContainEqual({ row: 3, col: 5 });
    // Cannot move diagonally or 3 squares
    expect(targets).not.toContainEqual({ row: 4, col: 4 });
    expect(targets).not.toContainEqual({ row: 3, col: 0 });
  });

  it('Lancer slides any distance diagonally without jumping, stops before friendly and on enemy capture', () => {
    const state = buildCustomState({
      placements: [
        { id: 'p1-core', owner: 'p1', baseArchetype: 'core', position: { row: 6, col: 0 } },
        { id: 'p1-lancer', owner: 'p1', baseArchetype: 'lancer', position: { row: 3, col: 3 } },
        { id: 'p1-guard', owner: 'p1', baseArchetype: 'guard', position: { row: 1, col: 1 } }, // blocks (0,0)
        { id: 'p2-guard', owner: 'p2', baseArchetype: 'guard', position: { row: 2, col: 4 } }, // capturable, blocks (1,5) and (0,6)
        { id: 'p2-core', owner: 'p2', baseArchetype: 'core', position: { row: 0, col: 3 } },
      ],
    });

    const targets = getLegalMoveTargetsForPiece(state, state.pieces['p1-lancer']!);
    expect(targets).toContainEqual({ row: 2, col: 2 });
    expect(targets).not.toContainEqual({ row: 1, col: 1 });
    expect(targets).not.toContainEqual({ row: 0, col: 0 });

    expect(targets).toContainEqual({ row: 2, col: 4 }); // enemy capture
    expect(targets).not.toContainEqual({ row: 1, col: 5 }); // blocked behind enemy

    expect(targets).toContainEqual({ row: 4, col: 4 });
    expect(targets).toContainEqual({ row: 5, col: 5 });
    expect(targets).toContainEqual({ row: 6, col: 6 });
    expect(targets).not.toContainEqual({ row: 3, col: 4 }); // orthogonal illegal
  });

  it('Jumper uses knight movement and jumps over intervening pieces', () => {
    const state = buildCustomState({
      placements: [
        { id: 'p1-core', owner: 'p1', baseArchetype: 'core', position: { row: 6, col: 3 } },
        { id: 'p1-jumper', owner: 'p1', baseArchetype: 'jumper', position: { row: 3, col: 3 } },
        // Surround jumper completely on all 8 adjacent squares
        { id: 'p1-guard', owner: 'p1', baseArchetype: 'guard', position: { row: 2, col: 3 } },
        { id: 'p1-strider', owner: 'p1', baseArchetype: 'strider', position: { row: 3, col: 4 } },
        { id: 'p2-guard', owner: 'p2', baseArchetype: 'guard', position: { row: 2, col: 4 } },
        // Occupy one knight destination with friendly and one with enemy
        { id: 'p1-lancer', owner: 'p1', baseArchetype: 'lancer', position: { row: 1, col: 2 } },
        { id: 'p2-lancer', owner: 'p2', baseArchetype: 'lancer', position: { row: 1, col: 4 } },
        { id: 'p2-core', owner: 'p2', baseArchetype: 'core', position: { row: 0, col: 3 } },
      ],
    });

    const targets = getLegalMoveTargetsForPiece(state, state.pieces['p1-jumper']!);
    expect(targets).toHaveLength(7); // 8 knight moves minus friendly at (1,2)
    expect(targets).not.toContainEqual({ row: 1, col: 2 });
    expect(targets).toContainEqual({ row: 1, col: 4 }); // enemy capture by jumping

    const res = mustApply(state, {
      type: 'MOVE',
      pieceId: 'p1-jumper',
      to: { row: 1, col: 4 },
    });
    expect(res.meta.capturedPieceId).toBe('p2-lancer');
  });

  it('Guard moves exactly 1 square orthogonally and cannot move diagonally or 2 squares', () => {
    const state = buildCustomState({
      placements: [
        { id: 'p1-core', owner: 'p1', baseArchetype: 'core', position: { row: 6, col: 3 } },
        { id: 'p1-guard', owner: 'p1', baseArchetype: 'guard', position: { row: 3, col: 3 } },
        { id: 'p2-guard', owner: 'p2', baseArchetype: 'guard', position: { row: 3, col: 2 } },
        { id: 'p2-core', owner: 'p2', baseArchetype: 'core', position: { row: 0, col: 3 } },
      ],
    });

    const targets = getLegalMoveTargetsForPiece(state, state.pieces['p1-guard']!);
    expect(targets).toHaveLength(4);
    expect(targets).toContainEqual({ row: 2, col: 3 });
    expect(targets).toContainEqual({ row: 4, col: 3 });
    expect(targets).toContainEqual({ row: 3, col: 2 });
    expect(targets).toContainEqual({ row: 3, col: 4 });

    const diagAttempt = applyAction(state, {
      type: 'MOVE',
      pieceId: 'p1-guard',
      to: { row: 2, col: 2 },
    });
    expect(diagAttempt.ok).toBe(false);
    if (!diagAttempt.ok) {
      expect(diagAttempt.code).toBe('ILLEGAL_MOVE');
    }
  });
});
