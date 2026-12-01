import { describe, expect, it } from 'vitest';
import {
  BOARD_SIZE,
  MAX_TOKENS,
  TURN_LIMIT,
  applyAction,
  createInitialState,
  getLegalMoveActions,
  getRepetitionKey,
} from '../index.ts';
import type { GameState } from '../index.ts';
import type { PiecePlacement } from './testHelpers.ts';
import { buildCustomState, mustApply } from './testHelpers.ts';

describe('Game Lifecycle: Core Capture, Token Cap, Repetition, Turn Limit, and No-Legal-Moves', () => {
  it('wins immediately on opposing Core capture and rejects any subsequent actions', () => {
    const s0 = buildCustomState({
      placements: [
        { id: 'p1-core', owner: 'p1', baseArchetype: 'core', position: { row: 6, col: 3 } },
        { id: 'p1-lancer', owner: 'p1', baseArchetype: 'lancer', position: { row: 2, col: 5 } },
        { id: 'p2-core', owner: 'p2', baseArchetype: 'core', position: { row: 0, col: 3 } },
      ],
    });

    const winRes = mustApply(s0, {
      type: 'MOVE',
      pieceId: 'p1-lancer',
      to: { row: 0, col: 3 },
    });

    expect(winRes.meta.capturedPieceId).toBe('p2-core');
    expect(winRes.state.status).toBe('FINISHED');
    expect(winRes.state.winner).toBe('p1');
    expect(winRes.state.winReason).toBe('CORE_CAPTURE');
    expect(winRes.state.pieces['p2-core']?.alive).toBe(false);

    // Further moves and rules are blocked
    const afterMove = applyAction(winRes.state, {
      type: 'MOVE',
      pieceId: 'p1-core',
      to: { row: 5, col: 3 },
    });
    expect(afterMove.ok).toBe(false);
    if (!afterMove.ok) {
      expect(afterMove.code).toBe('GAME_ALREADY_OVER');
    }

    const afterRule = applyAction(winRes.state, {
      type: 'PLAY_RULE',
      cardId: 'shift',
      pieceId: 'p1-lancer',
      newArchetype: 'guard',
    });
    expect(afterRule.ok).toBe(false);
    if (!afterRule.ok) {
      expect(afterRule.code).toBe('GAME_ALREADY_OVER');
    }
  });

  it('grants +1 token to the player who just completed a non-winning turn, gives equal opening 2 tokens, and caps at 5', () => {
    let state = createInitialState();
    expect(state.tokens).toEqual({ p1: 2, p2: 2 });

    // T1 (P1): P1 moves without spending -> P1 gains +1 (2->3), P2 still has 2 before P2's first move!
    state = mustApply(state, { type: 'MOVE', pieceId: 'p1-guard', to: { row: 5, col: 4 } }).state;
    expect(state.activePlayer).toBe('p2');
    expect(state.tokens).toEqual({ p1: 3, p2: 2 });

    // T2 (P2): P2 cannot cast Portal (cost 3) on opening turn
    const p2PortalAttempt = applyAction(state, {
      type: 'PLAY_RULE',
      cardId: 'portal',
      tileA: { row: 3, col: 1 },
      tileB: { row: 3, col: 5 },
    });
    expect(p2PortalAttempt.ok).toBe(false);
    if (!p2PortalAttempt.ok) {
      expect(p2PortalAttempt.code).toBe('INSUFFICIENT_TOKENS');
    }

    // T2..T8: Complete turns to reach and verify the 5-token cap for both players
    const moves = [
      { pieceId: 'p2-guard', to: { row: 1, col: 2 } }, // T2 P2 -> p2: 3
      { pieceId: 'p1-guard', to: { row: 4, col: 4 } }, // T3 P1 -> p1: 4
      { pieceId: 'p2-guard', to: { row: 2, col: 2 } }, // T4 P2 -> p2: 4
      { pieceId: 'p1-guard', to: { row: 3, col: 4 } }, // T5 P1 -> p1: 5
      { pieceId: 'p2-guard', to: { row: 3, col: 2 } }, // T6 P2 -> p2: 5
      { pieceId: 'p1-guard', to: { row: 2, col: 4 } }, // T7 P1 -> capped at 5
      { pieceId: 'p2-guard', to: { row: 4, col: 2 } }, // T8 P2 -> capped at 5
    ];

    for (const move of moves) {
      state = mustApply(state, { type: 'MOVE', ...move }).state;
    }

    expect(state.tokens.p1).toBe(MAX_TOKENS);
    expect(state.tokens.p2).toBe(MAX_TOKENS);
    expect(state.completedTurns).toBe(8);
    expect(state.turnNumber).toBe(9);

    // Winning turn does NOT grant +1 token
    const winSetup = buildCustomState({
      placements: [
        { id: 'p1-core', owner: 'p1', baseArchetype: 'core', position: { row: 6, col: 3 } },
        { id: 'p1-lancer', owner: 'p1', baseArchetype: 'lancer', position: { row: 2, col: 5 } },
        { id: 'p2-core', owner: 'p2', baseArchetype: 'core', position: { row: 0, col: 3 } },
      ],
      tokens: { p1: 2, p2: 2 },
    });
    const winRes = mustApply(winSetup, { type: 'MOVE', pieceId: 'p1-lancer', to: { row: 0, col: 3 } });
    expect(winRes.state.tokens).toEqual({ p1: 2, p2: 2 });
  });

  it('draws by threefold repetition once tokens and state match 3 times canonically', () => {
    let state = createInitialState();
    // Advance until both players are at 5 tokens
    const setupMoves = [
      { pieceId: 'p1-guard', to: { row: 5, col: 4 } },
      { pieceId: 'p2-guard', to: { row: 1, col: 2 } },
      { pieceId: 'p1-guard', to: { row: 4, col: 4 } },
      { pieceId: 'p2-guard', to: { row: 2, col: 2 } },
      { pieceId: 'p1-guard', to: { row: 3, col: 4 } },
      { pieceId: 'p2-guard', to: { row: 3, col: 2 } },
    ];
    for (const move of setupMoves) {
      state = mustApply(state, { type: 'MOVE', ...move }).state;
    }
    expect(state.tokens).toEqual({ p1: 5, p2: 5 });

    const anchorKey = getRepetitionKey(state);
    expect(state.positionCounts[anchorKey]).toBe(1);

    // Cycle back and forth twice more to reach 3 occurrences of anchorKey
    const cycle = [
      { pieceId: 'p1-guard', to: { row: 4, col: 4 } },
      { pieceId: 'p2-guard', to: { row: 2, col: 2 } },
      { pieceId: 'p1-guard', to: { row: 3, col: 4 } },
      { pieceId: 'p2-guard', to: { row: 3, col: 2 } },
    ];

    for (const move of cycle) {
      state = mustApply(state, { type: 'MOVE', ...move }).state;
    }
    expect(state.status).toBe('IN_PROGRESS');
    expect(state.positionCounts[anchorKey]).toBe(2);

    for (const move of cycle) {
      state = mustApply(state, { type: 'MOVE', ...move }).state;
    }
    expect(state.status).toBe('FINISHED');
    expect(state.winner).toBeNull();
    expect(state.winReason).toBe('THREEFOLD_REPETITION');
    expect(state.positionCounts[anchorKey]).toBe(3);
  });

  it('draws at the 80-completed-turn limit', () => {
    // Deterministically choose legal non-Core-capture moves that avoid repeating states
    // so the game reaches the 80-completed-turn draw limit cleanly.
    let state = createInitialState();

    while (state.completedTurns < TURN_LIMIT && state.status === 'IN_PROGRESS') {
      const legalMoves = getLegalMoveActions(state);
      let chosenNext: GameState | null = null;
      let bestScore = Number.POSITIVE_INFINITY;

      for (const move of legalMoves) {
        const res = applyAction(state, move);
        if (!res.ok) {
          continue;
        }
        // Avoid premature Core capture or repetition draw before turn 80
        if (
          res.state.status === 'FINISHED' &&
          res.state.winReason !== 'TURN_LIMIT_DRAW'
        ) {
          continue;
        }
        const key = getRepetitionKey(res.state);
        const count = res.state.positionCounts[key] ?? 0;
        if (count < bestScore) {
          bestScore = count;
          chosenNext = res.state;
          if (count <= 1) {
            break;
          }
        }
      }

      expect(chosenNext).not.toBeNull();
      state = chosenNext!;
    }

    expect(state.completedTurns).toBe(TURN_LIMIT);
    expect(state.status).toBe('FINISHED');
    expect(state.winner).toBeNull();
    expect(state.winReason).toBe('TURN_LIMIT_DRAW');
  });

  it('draws with NO_LEGAL_MOVES when the active player has zero legal moves', () => {
    // Construct a full 7x7 locked board where (6,6) holds p2-core,
    // (5,6) holds p1-guard (whose ONLY legal move is capturing p2-core at (6,6)),
    // and every other square holds a p1 piece unable to reach (6,6).
    // When P1 Shifts (5,6) from guard to lancer, P1 now has 0 legal moves -> NO_LEGAL_MOVES draw!
    const placements: PiecePlacement[] = [];
    let counter = 0;

    for (let r = 0; r < BOARD_SIZE; r += 1) {
      for (let c = 0; c < BOARD_SIZE; c += 1) {
        if (r === 6 && c === 6) {
          placements.push({
            id: 'p2-core',
            owner: 'p2',
            baseArchetype: 'core',
            position: { row: 6, col: 6 },
          });
        } else if (r === 0 && c === 0) {
          placements.push({
            id: 'p1-core',
            owner: 'p1',
            baseArchetype: 'core',
            position: { row: 0, col: 0 },
          });
        } else if (r === 5 && c === 6) {
          placements.push({
            id: 'p1-guard',
            owner: 'p1',
            baseArchetype: 'guard',
            position: { row: 5, col: 6 },
          });
        } else if (r === 6 && c === 5) {
          // Lancer cannot attack orthogonally to (6,6)
          placements.push({
            id: 'p1-lancer',
            owner: 'p1',
            baseArchetype: 'lancer',
            position: { row: 6, col: 5 },
          });
        } else if (r === 5 && c === 5) {
          // Jumper cannot attack diagonally 1 step to (6,6)
          placements.push({
            id: 'p1-jumper',
            owner: 'p1',
            baseArchetype: 'jumper',
            position: { row: 5, col: 5 },
          });
        } else {
          // Guard elsewhere cannot reach (6,6)
          counter += 1;
          placements.push({
            id: `p1-block-${counter}`,
            owner: 'p1',
            baseArchetype: 'guard',
            position: { row: r, col: c },
          });
        }
      }
    }

    const lockedSetup = buildCustomState({
      placements,
      activePlayer: 'p1',
      tokens: { p1: 2, p2: 2 },
    });

    const result = mustApply(lockedSetup, {
      type: 'PLAY_RULE',
      cardId: 'shift',
      pieceId: 'p1-guard',
      newArchetype: 'lancer',
    });

    expect(result.state.status).toBe('FINISHED');
    expect(result.state.winner).toBeNull();
    expect(result.state.winReason).toBe('NO_LEGAL_MOVES');
  });
});
