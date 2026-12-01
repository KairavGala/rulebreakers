import { describe, expect, it } from 'vitest';
import {
  applyAction,
  createInitialState,
  getEffectiveArchetype,
  getLegalMoveTargetsForPiece,
} from '../index.ts';
import { applySequence, buildCustomState, mustApply } from './testHelpers.ts';

describe('Rule Cards, Target Validation, Cooldowns, Durations, and Overlap Prevention', () => {
  it('enforces single rule edit per turn and deducts token cost', () => {
    const s0 = createInitialState();
    // P1 starts with 2 tokens; plays Nullify? No portals yet. Plays Shift (cost 2).
    const s1 = mustApply(s0, {
      type: 'PLAY_RULE',
      cardId: 'shift',
      pieceId: 'p1-guard',
      newArchetype: 'jumper',
    }).state;

    expect(s1.tokens.p1).toBe(0);
    expect(s1.ruleEditedThisTurn).toBe(true);
    expect(s1.cooldowns.p1.shift).toBe(2);

    // Second rule edit in the same turn is rejected even if another rule would be affordable
    const sWithTokens = { ...s1, tokens: { p1: 5, p2: 2 } };
    const secondRule = applyAction(sWithTokens, {
      type: 'PLAY_RULE',
      cardId: 'swap',
      pieceAId: 'p1-strider',
      pieceBId: 'p1-lancer',
    });
    expect(secondRule.ok).toBe(false);
    if (!secondRule.ok) {
      expect(secondRule.code).toBe('RULE_ALREADY_EDITED_THIS_TURN');
    }
  });

  it('rejects rule cards when tokens are insufficient', () => {
    const s0 = createInitialState(); // P1 has 2 tokens, Portal costs 3
    const portalRes = applyAction(s0, {
      type: 'PLAY_RULE',
      cardId: 'portal',
      tileA: { row: 3, col: 1 },
      tileB: { row: 3, col: 5 },
    });
    expect(portalRes.ok).toBe(false);
    if (!portalRes.ok) {
      expect(portalRes.code).toBe('INSUFFICIENT_TOKENS');
    }
  });

  it('validates Swap targets and prevents overlapping movement effects', () => {
    const s0 = createInitialState();

    // Cannot swap Core
    const coreSwap = applyAction(s0, {
      type: 'PLAY_RULE',
      cardId: 'swap',
      pieceAId: 'p1-core',
      pieceBId: 'p1-guard',
    });
    expect(coreSwap.ok).toBe(false);
    if (!coreSwap.ok) {
      expect(coreSwap.code).toBe('CORE_CANNOT_BE_MODIFIED');
    }

    // Cannot swap opponent piece
    const oppSwap = applyAction(s0, {
      type: 'PLAY_RULE',
      cardId: 'swap',
      pieceAId: 'p1-guard',
      pieceBId: 'p2-guard',
    });
    expect(oppSwap.ok).toBe(false);
    if (!oppSwap.ok) {
      expect(oppSwap.code).toBe('PIECE_NOT_OWNED');
    }

    // Cannot swap same piece with itself
    const sameSwap = applyAction(s0, {
      type: 'PLAY_RULE',
      cardId: 'swap',
      pieceAId: 'p1-guard',
      pieceBId: 'p1-guard',
    });
    expect(sameSwap.ok).toBe(false);
    if (!sameSwap.ok) {
      expect(sameSwap.code).toBe('IDENTICAL_TARGETS');
    }

    // Valid swap: p1-guard <-> p1-lancer
    const s1 = mustApply(s0, {
      type: 'PLAY_RULE',
      cardId: 'swap',
      pieceAId: 'p1-guard',
      pieceBId: 'p1-lancer',
    }).state;

    expect(getEffectiveArchetype(s1, s1.pieces['p1-guard']!)).toBe('lancer');
    expect(getEffectiveArchetype(s1, s1.pieces['p1-lancer']!)).toBe('guard');

    // p1-guard (at 6,4) now moves diagonally as lancer!
    const lancerTargets = getLegalMoveTargetsForPiece(s1, s1.pieces['p1-guard']!);
    expect(lancerTargets).toContainEqual({ row: 5, col: 3 });
    expect(lancerTargets).toContainEqual({ row: 2, col: 0 });

    // Advance P1 move, P2 move, then on P1's next turn (Swap still active for 1 more round),
    // try to Shift p1-guard (already modified by Swap -> reject overlap!)
    const s3 = applySequence(s1, [
      { type: 'MOVE', pieceId: 'p1-guard', to: { row: 5, col: 5 } }, // T1 P1 move
      { type: 'MOVE', pieceId: 'p2-guard', to: { row: 1, col: 2 } }, // T2 P2 move -> Swap remainingRounds: 2 -> 1
    ]);

    // Give P1 extra tokens to test overlap specifically (and test shift on already-swapped piece)
    const s3Rich = { ...s3, tokens: { ...s3.tokens, p1: 5 } };
    const overlapShift = applyAction(s3Rich, {
      type: 'PLAY_RULE',
      cardId: 'shift',
      pieceId: 'p1-guard',
      newArchetype: 'jumper',
    });
    expect(overlapShift.ok).toBe(false);
    if (!overlapShift.ok) {
      expect(overlapShift.code).toBe('OVERLAPPING_MOVEMENT_EFFECT');
    }
  });

  it('tracks Shift duration (1 opposing round) and cooldown (2 complete owner turns) accurately', () => {
    const s0 = createInitialState();

    // T1 (P1, 2 tok): Cast Shift (dur 1, cd 2) on p1-guard -> jumper, then move p1-guard as jumper to (4,3)
    const s1 = mustApply(s0, {
      type: 'PLAY_RULE',
      cardId: 'shift',
      pieceId: 'p1-guard',
      newArchetype: 'jumper',
    }).state;
    expect(s1.activeEffects).toHaveLength(1);
    expect(s1.cooldowns.p1.shift).toBe(2);
    expect(s1.ruleCardPlayedThisTurn).toBe('shift');

    const s2 = mustApply(s1, {
      type: 'MOVE',
      pieceId: 'p1-guard',
      to: { row: 4, col: 3 }, // knight jump from (6,4)
    }).state;
    // End of T1 (creation turn): duration stays 1, cooldown MUST NOT decrement on creation turn (stays 2),
    // and P1 gains +1 token (0 -> 1) while P2 stays at opening 2 tokens.
    expect(s2.activePlayer).toBe('p2');
    expect(s2.activeEffects).toHaveLength(1);
    expect(s2.activeEffects[0]?.remainingRounds).toBe(1);
    expect(s2.cooldowns.p1.shift).toBe(2);
    expect(s2.ruleCardPlayedThisTurn).toBeNull();
    expect(s2.tokens).toEqual({ p1: 1, p2: 2 });

    // T2 (P2): moves p2-guard -> end of opposing turn expires P1's Shift; P2 gains +1 token (2 -> 3)
    const s3 = mustApply(s2, {
      type: 'MOVE',
      pieceId: 'p2-guard',
      to: { row: 1, col: 2 },
    }).state;
    expect(s3.activePlayer).toBe('p1');
    expect(s3.activeEffects).toHaveLength(0);
    expect(getEffectiveArchetype(s3, s3.pieces['p1-guard']!)).toBe('guard');
    expect(s3.cooldowns.p1.shift).toBe(2); // still on cooldown on Turn 3!

    // Confirm cooldown blocks Shift on Turn 3 (even with sufficient tokens)
    const s3WithTokens = { ...s3, tokens: { ...s3.tokens, p1: 5 } };
    const blockedT3 = applyAction(s3WithTokens, {
      type: 'PLAY_RULE',
      cardId: 'shift',
      pieceId: 'p1-guard',
      newArchetype: 'strider',
    });
    expect(blockedT3.ok).toBe(false);
    if (!blockedT3.ok) {
      expect(blockedT3.code).toBe('CARD_ON_COOLDOWN');
    }

    // Complete T3 (P1, 1st complete owner turn after T1: cd 2 -> 1) and T4 (P2)
    const s5 = applySequence(s3, [
      { type: 'MOVE', pieceId: 'p1-guard', to: { row: 3, col: 3 } },
      { type: 'MOVE', pieceId: 'p2-guard', to: { row: 0, col: 2 } },
    ]);
    expect(s5.activePlayer).toBe('p1');
    expect(s5.turnNumber).toBe(5);
    expect(s5.cooldowns.p1.shift).toBe(1); // still on cooldown on Turn 5!
    expect(s5.tokens.p1).toBe(2); // T1: 0->1, T3: 1->2

    const blockedT5 = applyAction(s5, {
      type: 'PLAY_RULE',
      cardId: 'shift',
      pieceId: 'p1-guard',
      newArchetype: 'strider',
    });
    expect(blockedT5.ok).toBe(false);
    if (!blockedT5.ok) {
      expect(blockedT5.code).toBe('CARD_ON_COOLDOWN');
    }

    // Complete T5 (P1, 2nd complete owner turn after T1: cd 1 -> 0) and T6 (P2)
    const s7 = applySequence(s5, [
      { type: 'MOVE', pieceId: 'p1-guard', to: { row: 2, col: 3 } },
      { type: 'MOVE', pieceId: 'p2-guard', to: { row: 1, col: 2 } },
    ]);
    expect(s7.activePlayer).toBe('p1');
    expect(s7.turnNumber).toBe(7);
    expect(s7.cooldowns.p1.shift).toBe(0);
    expect(s7.tokens.p1).toBe(3);

    // Turn 7: P1 can cast Shift again!
    const s8 = mustApply(s7, {
      type: 'PLAY_RULE',
      cardId: 'shift',
      pieceId: 'p1-guard',
      newArchetype: 'strider',
    }).state;
    expect(getEffectiveArchetype(s8, s8.pieces['p1-guard']!)).toBe('strider');
  });

  it('tracks Swap cooldown independently per player and card (used turn 1, unavailable turns 3 & 5, available turn 7)', () => {
    const s0 = createInitialState();

    // T1 (P1): Use Swap (cd 2) and move
    const s2 = applySequence(s0, [
      { type: 'PLAY_RULE', cardId: 'swap', pieceAId: 'p1-guard', pieceBId: 'p1-strider' },
      { type: 'MOVE', pieceId: 'p1-core', to: { row: 5, col: 3 } },
    ]);
    expect(s2.cooldowns.p1).toEqual({ swap: 2, portal: 0, nullify: 0, shift: 0 });
    expect(s2.cooldowns.p2).toEqual({ swap: 0, portal: 0, nullify: 0, shift: 0 });

    // T2 (P2): P2 can use Swap independently even though P1's Swap is on cooldown!
    const s3 = applySequence(s2, [
      { type: 'PLAY_RULE', cardId: 'swap', pieceAId: 'p2-guard', pieceBId: 'p2-strider' },
      { type: 'MOVE', pieceId: 'p2-core', to: { row: 1, col: 3 } },
    ]);
    expect(s3.turnNumber).toBe(3);
    expect(s3.cooldowns.p1.swap).toBe(2);
    expect(s3.cooldowns.p2.swap).toBe(2);

    // T3 (P1): Swap unavailable; P1 advances tokens/plays a different card on T5
    const t3Rich = { ...s3, tokens: { ...s3.tokens, p1: 5 } };
    const t3Swap = applyAction(t3Rich, {
      type: 'PLAY_RULE',
      cardId: 'swap',
      pieceAId: 'p1-guard',
      pieceBId: 'p1-strider',
    });
    expect(t3Swap.ok).toBe(false);
    if (!t3Swap.ok) {
      expect(t3Swap.code).toBe('CARD_ON_COOLDOWN');
    }

    // Complete T3 (P1) and T4 (P2): Swap ticks 2 -> 1 for both players
    const s5 = applySequence(s3, [
      { type: 'MOVE', pieceId: 'p1-core', to: { row: 6, col: 3 } },
      { type: 'MOVE', pieceId: 'p2-core', to: { row: 0, col: 3 } },
    ]);
    expect(s5.turnNumber).toBe(5);
    expect(s5.cooldowns.p1.swap).toBe(1);
    expect(s5.cooldowns.p2.swap).toBe(1);

    // T5 (P1): Swap still unavailable; P1 casts Shift (cd 2) while Swap is at 1!
    const t5Swap = applyAction(s5, {
      type: 'PLAY_RULE',
      cardId: 'swap',
      pieceAId: 'p1-guard',
      pieceBId: 'p1-strider',
    });
    expect(t5Swap.ok).toBe(false);
    if (!t5Swap.ok) {
      expect(t5Swap.code).toBe('CARD_ON_COOLDOWN');
    }

    const s7 = applySequence(s5, [
      { type: 'PLAY_RULE', cardId: 'shift', pieceId: 'p1-jumper', newArchetype: 'guard' },
      { type: 'MOVE', pieceId: 'p1-core', to: { row: 5, col: 3 } },
      { type: 'MOVE', pieceId: 'p2-core', to: { row: 1, col: 3 } },
    ]);
    expect(s7.turnNumber).toBe(7);
    // At end of T5: Swap decremented 1 -> 0, while newly played Shift did NOT decrement (stays 2)!
    expect(s7.cooldowns.p1).toEqual({ swap: 0, portal: 0, nullify: 0, shift: 2 });

    // T7 (P1): Swap is available again (with enough tokens), while Shift is now on cooldown!
    const s7Rich = { ...s7, tokens: { ...s7.tokens, p1: 5 } };
    const t7Swap = applyAction(s7Rich, {
      type: 'PLAY_RULE',
      cardId: 'swap',
      pieceAId: 'p1-guard',
      pieceBId: 'p1-strider',
    });
    expect(t7Swap.ok).toBe(true);
  });

  it('tracks Swap duration (2 opposing rounds) and handles captured Swap targets without invalid references', () => {
    const s0 = buildCustomState({
      placements: [
        { id: 'p1-core', owner: 'p1', baseArchetype: 'core', position: { row: 6, col: 3 } },
        { id: 'p1-guard', owner: 'p1', baseArchetype: 'guard', position: { row: 5, col: 3 } },
        { id: 'p1-strider', owner: 'p1', baseArchetype: 'strider', position: { row: 4, col: 3 } },
        { id: 'p2-lancer', owner: 'p2', baseArchetype: 'lancer', position: { row: 2, col: 5 } },
        { id: 'p2-core', owner: 'p2', baseArchetype: 'core', position: { row: 0, col: 3 } },
      ],
      tokens: { p1: 2, p2: 2 },
    });

    // T1 (P1): Swap p1-guard and p1-strider (dur 2, cd 2), then move p1-guard (now strider) to (5,5)
    const s1 = mustApply(s0, {
      type: 'PLAY_RULE',
      cardId: 'swap',
      pieceAId: 'p1-guard',
      pieceBId: 'p1-strider',
    }).state;
    const s2 = mustApply(s1, {
      type: 'MOVE',
      pieceId: 'p1-guard',
      to: { row: 5, col: 5 },
    }).state;

    // T2 (P2): p2-lancer captures p1-strider at (4,3)
    const s3Res = mustApply(s2, {
      type: 'MOVE',
      pieceId: 'p2-lancer',
      to: { row: 4, col: 3 },
    });
    expect(s3Res.meta.capturedPieceId).toBe('p1-strider');
    const s3 = s3Res.state;
    expect(s3.pieces['p1-strider']?.alive).toBe(false);
    // Swap remains active (remainingRounds 2 -> 1) and surviving p1-guard retains strider movement!
    expect(s3.activeEffects).toHaveLength(1);
    expect(s3.activeEffects[0]?.remainingRounds).toBe(1);
    expect(getEffectiveArchetype(s3, s3.pieces['p1-guard']!)).toBe('strider');
    // Dead p1-strider produces no legal moves and does not throw
    expect(getLegalMoveTargetsForPiece(s3, s3.pieces['p1-strider']!)).toEqual([]);

    // T3 (P1): moves p1-guard 2 squares orthogonally as strider to (3,5)
    const s4 = mustApply(s3, {
      type: 'MOVE',
      pieceId: 'p1-guard',
      to: { row: 3, col: 5 },
    }).state;
    expect(s4.activeEffects).toHaveLength(1);

    // T4 (P2): moves p2-core -> 2nd opposing turn ends -> Swap expires cleanly without crashing on dead p1-strider
    const s5 = mustApply(s4, {
      type: 'MOVE',
      pieceId: 'p2-core',
      to: { row: 0, col: 2 },
    }).state;
    expect(s5.activeEffects).toHaveLength(0);
    expect(getEffectiveArchetype(s5, s5.pieces['p1-guard']!)).toBe('guard');
  });

  it('rejects Shift targeting own archetype or Core', () => {
    const s0 = createInitialState();

    const sameArch = applyAction(s0, {
      type: 'PLAY_RULE',
      cardId: 'shift',
      pieceId: 'p1-guard',
      newArchetype: 'guard',
    });
    expect(sameArch.ok).toBe(false);
    if (!sameArch.ok) {
      expect(sameArch.code).toBe('SAME_ARCHETYPE');
    }

    const coreTarget = applyAction(s0, {
      type: 'PLAY_RULE',
      cardId: 'shift',
      pieceId: 'p1-core',
      newArchetype: 'jumper',
    });
    expect(coreTarget.ok).toBe(false);
    if (!coreTarget.ok) {
      expect(coreTarget.code).toBe('CORE_CANNOT_BE_MODIFIED');
    }
  });
});
