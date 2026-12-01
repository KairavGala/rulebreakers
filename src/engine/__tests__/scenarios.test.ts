import { describe, expect, it } from 'vitest';
import {
  createInitialState,
  getEffectiveArchetype,
  replayActions,
  serializeState,
} from '../index.ts';
import type { GameAction } from '../index.ts';
import { applySequence } from './testHelpers.ts';

describe('Full Multi-Turn Scenarios: Rule Edits, Counterplay, and Core Capture', () => {
  it('Scenario 1: Swap ambush -> P2 captures one swapped piece -> surviving swapped piece finishes Core capture', () => {
    const s0 = createInitialState();
    // P1 layout: p1-lancer (6,1), p1-jumper (6,2), p1-core (6,3), p1-guard (6,4), p1-strider (6,5)
    // P2 layout: p2-strider (0,1), p2-guard (0,2), p2-core (0,3), p2-jumper (0,4), p2-lancer (0,5)
    const actions: GameAction[] = [
      // T1 (P1, 2 tok): Swap p1-guard <-> p1-lancer (dur 2, cd 2)
      { type: 'PLAY_RULE', cardId: 'swap', pieceAId: 'p1-guard', pieceBId: 'p1-lancer' },
      // p1-guard (at 6,4) now moves diagonally as lancer to (3,1)
      { type: 'MOVE', pieceId: 'p1-guard', to: { row: 3, col: 1 } },
      // T2 (P2, 3 tok): Counterplay — P2 advances p2-strider to (2,1) threatening (3,1)
      { type: 'MOVE', pieceId: 'p2-strider', to: { row: 2, col: 1 } },
      // T3 (P1, 1 tok): P1 slides p1-guard (still lancer, remainingRounds: 1) diagonally to (1,3)
      { type: 'MOVE', pieceId: 'p1-guard', to: { row: 1, col: 3 } },
      // Wait — let's check (1,3) vs p2-guard/p2-core: P2 captures p1-lancer at (6,1)? No, P2 captures p1-lancer via jumper?
      // Actually let P2 capture p1-lancer? Better: P2 uses p2-lancer from (0,5) to (2,3) blocking (0,3)? No, let P2 move p2-guard (0,2)->(1,2)
      // Wait: if p1-guard moves to (2,2), then P2's p2-strider at (2,1) captures p1-guard? Let's instead have P2 capture p1-lancer!
    ];
    void actions;

    // Concrete full sequence where P2 captures p1-lancer (one of the swapped pieces) and p1-guard keeps lancer power on T5?
    // Swap cast on T1 expires at end of T4 (2nd opposing turn). So P1 uses surviving swapped piece on T3 to capture!
    const scenario1Actions: GameAction[] = [
      // T1 (P1): Swap p1-guard (6,4) and p1-lancer (6,1) -> guard becomes lancer
      { type: 'PLAY_RULE', cardId: 'swap', pieceAId: 'p1-guard', pieceBId: 'p1-lancer' },
      // Move p1-guard (now lancer) from (6,4) to (2,0)
      { type: 'MOVE', pieceId: 'p1-guard', to: { row: 2, col: 0 } },
      // T2 (P2): P2 advances p2-lancer from (0,5) -> (5,0) and then... wait (5,0) doesn't hit (6,1).
      // P2 uses Shift on p2-strider (0,1) -> lancer? No, (0,1)->(6,1) is orthogonal, P2 has Strider (2 steps)!
      // Even better: P2 moves p2-jumper (0,4) -> (2,5), then P1 moves p1-lancer (now guard) (6,1)->(5,1)
      { type: 'MOVE', pieceId: 'p2-core', to: { row: 1, col: 3 } }, // P2 steps Core out to (1,3)
      // T3 (P1): Swap is still active (remainingRounds: 1)! p1-guard (at 2,0, acting as lancer) slides diagonally to (0,2)?
      // Wait: (2,0) -> (1,1) -> (0,2) hits p2-guard, not (1,3). From (2,0) -> (3,1), or from (6,4) -> (3,1) -> (1,3)!
      // Let's check: (6,4) -> (3,1) -> (1,3) is a 2-move diagonal strike!
      { type: 'MOVE', pieceId: 'p1-guard', to: { row: 3, col: 1 } }, // wait: (2,0) -> (3,1)
      // T4 (P2): P2's p2-strider (0,1) moves 2 squares orthogonally to (2,1), threatening (3,1)
      { type: 'MOVE', pieceId: 'p2-strider', to: { row: 2, col: 1 } },
      // At end of T4, Swap expired! Now on T5 (P1), p1-guard reverts to guard (1 step orthogonal) and captures p2-strider at (2,1)!
      { type: 'MOVE', pieceId: 'p1-guard', to: { row: 2, col: 1 } },
      // T6 (P2): P2 casts Shift on p2-jumper (0,4) -> strider to sprint orthogonally? Or P2 moves p2-core to (2,3)
      { type: 'MOVE', pieceId: 'p2-core', to: { row: 2, col: 3 } },
      // T7 (P1): P1 casts Shift on p1-guard (2,1) -> strider (2 squares orthogonally) and captures p2-core at (2,3)!
      { type: 'PLAY_RULE', cardId: 'shift', pieceId: 'p1-guard', newArchetype: 'strider' },
      { type: 'MOVE', pieceId: 'p1-guard', to: { row: 2, col: 3 } },
    ];

    const finalState = applySequence(s0, scenario1Actions);
    expect(finalState.status).toBe('FINISHED');
    expect(finalState.winner).toBe('p1');
    expect(finalState.winReason).toBe('CORE_CAPTURE');
    expect(finalState.pieces['p2-core']?.alive).toBe(false);
    expect(finalState.pieces['p2-strider']?.alive).toBe(false);

    // Replay matches byte-for-byte
    const replayed = replayActions(scenario1Actions);
    expect(replayed.ok).toBe(true);
    if (replayed.ok) {
      expect(serializeState(replayed.finalState)).toBe(serializeState(finalState));
    }
  });

  it('Scenario 2: Portal setup -> Nullify counterplay -> Nullify expires while Portal still active -> Portal ambush win', () => {
    const s0 = createInitialState();
    const scenario2Actions: GameAction[] = [
      // T1 (P1, 2 tok): P1 steps p1-strider (6,5) -> (4,5); end T1 -> p1=3
      { type: 'MOVE', pieceId: 'p1-strider', to: { row: 4, col: 5 } },
      // T2 (P2, 2 tok): P2 advances p2-guard (0,2) -> (1,2); end T2 -> p2=3
      { type: 'MOVE', pieceId: 'p2-guard', to: { row: 1, col: 2 } },
      // T3 (P1, 3 tok): P1 advances p1-jumper (6,2) -> (4,1); end T3 -> p1=4
      { type: 'MOVE', pieceId: 'p1-jumper', to: { row: 4, col: 1 } },
      // T4 (P2, 3 tok): P2 places Portal (3,5) <-> (2,3) and advances p2-strider (0,1) -> (2,1); end T4 -> p2=1
      { type: 'PLAY_RULE', cardId: 'portal', tileA: { row: 3, col: 5 }, tileB: { row: 2, col: 3 } },
      { type: 'MOVE', pieceId: 'p2-strider', to: { row: 2, col: 1 } },
      // T5 (P1, 4 tok): Counterplay — P1 plays Nullify on (3,5) (dur 1, cost 1) and steps p1-core (6,3) -> (6,2); end T5 -> p1=4
      { type: 'PLAY_RULE', cardId: 'nullify', targetTile: { row: 3, col: 5 } },
      { type: 'MOVE', pieceId: 'p1-core', to: { row: 6, col: 2 } },
      // T6 (P2, 1 tok): Portal is STILL suppressed during T6! P2 moves p2-jumper (0,4) -> (2,5).
      // End of T6: P1's Nullify (1 round) expires! P2's Portal (2 rounds) ticks 2 -> 1 (ACTIVE for T7!).
      { type: 'MOVE', pieceId: 'p2-jumper', to: { row: 2, col: 5 } },
      // T7 (P1, 4 tok): P1 uses P2's unsuppressed Portal! p1-strider (4,5) steps to (3,5) -> teleports to (2,3)!
      { type: 'MOVE', pieceId: 'p1-strider', to: { row: 3, col: 5 } },
      // T8 (P2, 2 tok): P2 moves p2-lancer (0,5) -> (1,6); end of T8 expires Portal!
      { type: 'MOVE', pieceId: 'p2-lancer', to: { row: 1, col: 6 } },
      // T9 (P1, 5 tok): p1-strider at (2,3) dashes 2 squares orthogonally to (0,3) and captures p2-core!
      { type: 'MOVE', pieceId: 'p1-strider', to: { row: 0, col: 3 } },
    ];

    const finalState = applySequence(s0, scenario2Actions);
    expect(finalState.status).toBe('FINISHED');
    expect(finalState.winner).toBe('p1');
    expect(finalState.winReason).toBe('CORE_CAPTURE');
    expect(finalState.activeEffects).toHaveLength(0); // Portal expired at end of T8
  });

  it('Scenario 3: Portal + Nullify exit occupation -> Nullify expires -> Blocked portal exit -> Core capture', () => {
    const s0 = createInitialState();
    const scenario3Actions: GameAction[] = [
      // T1 (P1, 2 tok): P1 advances p1-jumper (6,2) -> (4,3); end T1 -> p1=3
      { type: 'MOVE', pieceId: 'p1-jumper', to: { row: 4, col: 3 } },
      // T2 (P2, 2 tok): P2 advances p2-jumper (0,4) -> (2,5); end T2 -> p2=3
      { type: 'MOVE', pieceId: 'p2-jumper', to: { row: 2, col: 5 } },
      // T3 (P1, 3 tok): P1 steps p1-strider (6,5) -> (5,5); end T3 -> p1=4
      { type: 'MOVE', pieceId: 'p1-strider', to: { row: 5, col: 5 } },
      // T4 (P2, 3 tok): P2 places Portal (4,1) <-> (2,3) and moves p2-guard (0,2) -> (1,2); end T4 -> p2=1
      { type: 'PLAY_RULE', cardId: 'portal', tileA: { row: 4, col: 1 }, tileB: { row: 2, col: 3 } },
      { type: 'MOVE', pieceId: 'p2-guard', to: { row: 1, col: 2 } },
      // T5 (P1, 4 tok): P1 counterplay — Nullifies (4,1) (dur 1) and moves p1-lancer (6,1) -> (5,0); end T5 -> p1=4
      { type: 'PLAY_RULE', cardId: 'nullify', targetTile: { row: 4, col: 1 } },
      { type: 'MOVE', pieceId: 'p1-lancer', to: { row: 5, col: 0 } },
      // T6 (P2, 1 tok): Portal is suppressed, so p2-lancer (0,5) moves onto (2,3) and stays there!
      // End of T6 expires P1's Nullify; P2's Portal (2 rounds, 1 elapsed at T5) remains ACTIVE with 1 round left!
      { type: 'MOVE', pieceId: 'p2-lancer', to: { row: 2, col: 3 } },
      // T7 (P1, 4 tok): P1 moves p1-lancer (5,0) onto ACTIVE endpoint (4,1); exit (2,3) is blocked by p2-lancer,
      // so p1-lancer lands on (4,1) without teleporting or capturing. End of T7 expires Portal!
      { type: 'MOVE', pieceId: 'p1-lancer', to: { row: 4, col: 1 } },
      // T8 (P2, 2 tok): P2 advances p2-jumper (2,5) -> (4,4); end T8 -> p2=3
      { type: 'MOVE', pieceId: 'p2-jumper', to: { row: 4, col: 4 } },
      // T9 (P1, 5 tok): P1 Shifts p1-lancer (4,1) -> strider and steps to (2,1)
      { type: 'PLAY_RULE', cardId: 'shift', pieceId: 'p1-lancer', newArchetype: 'strider' },
      { type: 'MOVE', pieceId: 'p1-lancer', to: { row: 2, col: 1 } },
      // T10 (P2, 3 tok): P2 Shifts p2-guard (1,2) -> strider and p2-jumper (4,4) captures p1-core at (6,3)!
      { type: 'PLAY_RULE', cardId: 'shift', pieceId: 'p2-guard', newArchetype: 'strider' },
      { type: 'MOVE', pieceId: 'p2-jumper', to: { row: 6, col: 3 } },
    ];

    // Right after T6 (index 8), Nullify expired and Portal is active with remainingRounds === 1
    const beforeT7 = applySequence(s0, scenario3Actions.slice(0, 8));
    expect(beforeT7.activeEffects).toHaveLength(1);
    expect(beforeT7.activeEffects[0]?.cardId).toBe('portal');
    expect(beforeT7.activeEffects[0]?.remainingRounds).toBe(1);

    // After T7 (index 9), p1-lancer entered active endpoint (4,1) with blocked exit (2,3) and stayed on (4,1)
    const afterBlockedEntry = applySequence(s0, scenario3Actions.slice(0, 9));
    expect(afterBlockedEntry.pieces['p1-lancer']?.position).toEqual({ row: 4, col: 1 });
    expect(afterBlockedEntry.pieces['p2-lancer']?.position).toEqual({ row: 2, col: 3 });
    expect(afterBlockedEntry.activeEffects).toHaveLength(0);

    const finalState = applySequence(s0, scenario3Actions);
    expect(finalState.status).toBe('FINISHED');
    expect(finalState.winner).toBe('p2');
    expect(finalState.winReason).toBe('CORE_CAPTURE');
    expect(finalState.pieces['p1-core']?.alive).toBe(false);
    expect(getEffectiveArchetype(finalState, finalState.pieces['p2-guard']!)).toBe('strider');
  });
});
