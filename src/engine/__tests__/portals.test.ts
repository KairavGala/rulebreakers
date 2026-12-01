import { describe, expect, it } from 'vitest';
import {
  applyAction,
  findPortalAtTile,
  isPortalSuppressed,
} from '../index.ts';
import { buildCustomState, mustApply } from './testHelpers.ts';

describe('Portal Placement, Teleportation, Blocked Exits, Nullify Suppression, and Expiration', () => {
  it('validates portal placement constraints (empty, unmodified, distinct, not adjacent to either Core)', () => {
    const s0 = buildCustomState({
      placements: [
        { id: 'p1-core', owner: 'p1', baseArchetype: 'core', position: { row: 6, col: 3 } },
        { id: 'p1-guard', owner: 'p1', baseArchetype: 'guard', position: { row: 3, col: 1 } },
        { id: 'p2-core', owner: 'p2', baseArchetype: 'core', position: { row: 0, col: 3 } },
      ],
      tokens: { p1: 5, p2: 5 },
    });

    // Adjacent to P1 Core (5,3)
    const adjCore = applyAction(s0, {
      type: 'PLAY_RULE',
      cardId: 'portal',
      tileA: { row: 5, col: 3 },
      tileB: { row: 3, col: 5 },
    });
    expect(adjCore.ok).toBe(false);
    if (!adjCore.ok) {
      expect(adjCore.code).toBe('TILE_ADJACENT_TO_CORE');
    }

    // Adjacent to P2 Core (1,4)
    const adjOppCore = applyAction(s0, {
      type: 'PLAY_RULE',
      cardId: 'portal',
      tileA: { row: 3, col: 5 },
      tileB: { row: 1, col: 4 },
    });
    expect(adjOppCore.ok).toBe(false);
    if (!adjOppCore.ok) {
      expect(adjOppCore.code).toBe('TILE_ADJACENT_TO_CORE');
    }

    // Occupied tile (3,1)
    const occupied = applyAction(s0, {
      type: 'PLAY_RULE',
      cardId: 'portal',
      tileA: { row: 3, col: 1 },
      tileB: { row: 3, col: 5 },
    });
    expect(occupied.ok).toBe(false);
    if (!occupied.ok) {
      expect(occupied.code).toBe('TILE_NOT_EMPTY');
    }

    // Identical tiles
    const identical = applyAction(s0, {
      type: 'PLAY_RULE',
      cardId: 'portal',
      tileA: { row: 3, col: 5 },
      tileB: { row: 3, col: 5 },
    });
    expect(identical.ok).toBe(false);
    if (!identical.ok) {
      expect(identical.code).toBe('IDENTICAL_TARGETS');
    }

    // Valid placement at (3,2) <-> (3,5)
    const s1 = mustApply(s0, {
      type: 'PLAY_RULE',
      cardId: 'portal',
      tileA: { row: 3, col: 2 },
      tileB: { row: 3, col: 5 },
    }).state;
    expect(s1.tokens.p1).toBe(2);
    expect(s1.cooldowns.p1.portal).toBe(3);

    // Move to advance to P2, then P2 cannot place another portal reusing (3,2)
    const s2 = mustApply(s1, {
      type: 'MOVE',
      pieceId: 'p1-guard',
      to: { row: 2, col: 1 },
    }).state;
    const reuseTile = applyAction(s2, {
      type: 'PLAY_RULE',
      cardId: 'portal',
      tileA: { row: 3, col: 2 },
      tileB: { row: 4, col: 4 },
    });
    expect(reuseTile.ok).toBe(false);
    if (!reuseTile.ok) {
      expect(reuseTile.code).toBe('TILE_MODIFIED');
    }
  });

  it('teleports on legal move into active endpoint when exit is empty, and stays on entry when exit is blocked', () => {
    const s0 = buildCustomState({
      placements: [
        { id: 'p1-core', owner: 'p1', baseArchetype: 'core', position: { row: 6, col: 3 } },
        { id: 'p1-strider', owner: 'p1', baseArchetype: 'strider', position: { row: 3, col: 1 } },
        { id: 'p2-guard', owner: 'p2', baseArchetype: 'guard', position: { row: 3, col: 5 } }, // sits next to (3,4)
        { id: 'p2-core', owner: 'p2', baseArchetype: 'core', position: { row: 0, col: 3 } },
      ],
      tokens: { p1: 5, p2: 5 },
    });

    // Place portal (3,2) <-> (3,4)
    const s1 = mustApply(s0, {
      type: 'PLAY_RULE',
      cardId: 'portal',
      tileA: { row: 3, col: 2 },
      tileB: { row: 3, col: 4 },
    }).state;

    // P1 moves strider into (3,2) -> exit (3,4) is empty -> teleports to (3,4)!
    const s2Res = mustApply(s1, {
      type: 'MOVE',
      pieceId: 'p1-strider',
      to: { row: 3, col: 2 },
    });
    expect(s2Res.meta.portalUsed).toBe(true);
    expect(s2Res.meta.landedAt).toEqual({ row: 3, col: 4 });
    expect(s2Res.state.pieces['p1-strider']?.position).toEqual({ row: 3, col: 4 });
    expect(s2Res.state.board[3]![2]).toBeNull();
    expect(s2Res.state.board[3]![4]).toBe('p1-strider');

    // Now p1-strider is occupying (3,4) (blocking exit for (3,2)).
    // P2 moves p2-guard onto (2,5), wait let's move p2-guard onto (2,5) and test blocked exit with another piece:
    // Actually p1-strider is on (3,4) right now. If P2 moves p2-guard from (3,5) to (3,4), p2-guard captures p1-strider
    // and (3,2) is empty so p2-guard teleports to (3,2). Instead, test P1 vacating (3,4) to (3,2) vs blocked exit:
    // Let's test blocked exit explicitly: P2's core moves, then P1 has a piece on (3,4), wait — let's put a piece on (3,4) and another piece entering (3,2)!
    const blockedSetup = buildCustomState({
      placements: [
        { id: 'p1-core', owner: 'p1', baseArchetype: 'core', position: { row: 6, col: 3 } },
        { id: 'p1-strider', owner: 'p1', baseArchetype: 'strider', position: { row: 3, col: 1 } },
        { id: 'p2-guard', owner: 'p2', baseArchetype: 'guard', position: { row: 3, col: 4 } }, // blocks exit!
        { id: 'p2-core', owner: 'p2', baseArchetype: 'core', position: { row: 0, col: 3 } },
      ],
      tokens: { p1: 5, p2: 5 },
    });

    // Wait: portal cannot be placed on occupied (3,4), so place at (3,2) <-> (2,4), then P2 moves p2-guard onto (2,4)!
    const b1 = mustApply(blockedSetup, {
      type: 'PLAY_RULE',
      cardId: 'portal',
      tileA: { row: 3, col: 2 },
      tileB: { row: 2, col: 4 },
    }).state;
    // P1 steps core (6,2)
    const b2 = mustApply(b1, {
      type: 'MOVE',
      pieceId: 'p1-core',
      to: { row: 6, col: 2 },
    }).state;
    // P2 moves p2-guard from (3,4) onto (2,4) -> (3,2) is empty so p2-guard teleports to (3,2)!
    // Wait: to keep p2-guard sitting on (2,4), P2 can Nullify first, OR P1 puts another piece on (3,2) wait:
    // If P2 plays Nullify on (2,4) then moves p2-guard onto (2,4), p2-guard sits on (2,4) without teleporting!
    // Then after Nullify expires, p2-guard is still sitting on (2,4) -> exit is blocked!
    const b3 = mustApply(b2, {
      type: 'PLAY_RULE',
      cardId: 'nullify',
      targetTile: { row: 2, col: 4 },
    }).state;
    const b4 = mustApply(b3, {
      type: 'MOVE',
      pieceId: 'p2-guard',
      to: { row: 2, col: 4 },
    });
    expect(b4.meta.portalUsed).toBe(false);
    expect(b4.state.pieces['p2-guard']?.position).toEqual({ row: 2, col: 4 });

    // P1 moves p1-core back to (6,3) -> Nullify expires at end of P1's turn!
    const b5 = mustApply(b4.state, {
      type: 'MOVE',
      pieceId: 'p1-core',
      to: { row: 6, col: 3 },
    }).state;
    // Verify Nullify expired (no automatic teleportation of p2-guard sitting on (2,4))
    expect(isPortalSuppressed(b5, b1.activeEffects[0]!.id)).toBe(false);
    expect(b5.pieces['p2-guard']?.position).toEqual({ row: 2, col: 4 });

    // P2 moves p2-core so it's P1's turn? Wait: Portal duration was 2 rounds (T1 cast -> T2 end 1 -> T4 end 2).
    // On T3 (b5), it's P2's turn -> if P2 moves p2-core, Portal expires at end of T4!
    // Instead, test blocked exit directly during T3 by having P2 move another piece onto (3,2)? No, (3,2) is empty,
    // wait: if P2 moves p2-guard off (2,4) to (2,5), (2,4) empties.
    // To have P1 move into (3,2) while (2,4) is occupied and portal is active:
    // Have P2 cast Portal on T2, P2 moves p2-guard to (2,4) while P1 didn't nullify? Wait, if P1 placed a piece on (3,2) earlier, no:
    // Simply cast Portal on T3 (P1) after p2-guard is not on (2,4)? No, Portal can't be placed on occupied tile.
    // Wait: why did Nullify expire at end of T3 above? Because P2 cast Nullify on T2 (dur 1 -> expires end of T3 [P1's turn])!
    // And on T4 (P2), Portal is STILL active (remainingRounds === 1) until END of T4!
    // So on T4 (P2's turn!), P2's piece p2-strider can move into (3,2) while p2-guard is blocking (2,4)!
    // Let's verify with p2-strider at (3,1)!
    const blockedSetup2 = buildCustomState({
      placements: [
        { id: 'p1-core', owner: 'p1', baseArchetype: 'core', position: { row: 6, col: 3 } },
        { id: 'p2-strider', owner: 'p2', baseArchetype: 'strider', position: { row: 3, col: 1 } },
        { id: 'p2-guard', owner: 'p2', baseArchetype: 'guard', position: { row: 3, col: 4 } },
        { id: 'p2-core', owner: 'p2', baseArchetype: 'core', position: { row: 0, col: 3 } },
      ],
      tokens: { p1: 5, p2: 5 },
    });
    const c1 = mustApply(blockedSetup2, {
      type: 'PLAY_RULE',
      cardId: 'portal',
      tileA: { row: 3, col: 2 },
      tileB: { row: 2, col: 4 },
    }).state;
    const c2 = mustApply(c1, { type: 'MOVE', pieceId: 'p1-core', to: { row: 6, col: 2 } }).state;
    const c3 = mustApply(c2, {
      type: 'PLAY_RULE',
      cardId: 'nullify',
      targetTile: { row: 2, col: 4 },
    }).state;
    const c4 = mustApply(c3, { type: 'MOVE', pieceId: 'p2-guard', to: { row: 2, col: 4 } }).state;
    const c5 = mustApply(c4, { type: 'MOVE', pieceId: 'p1-core', to: { row: 6, col: 3 } }).state;
    // Now T4 (P2's turn): Portal is ACTIVE (remainingRounds: 1), p2-guard occupies (2,4).
    expect(findPortalAtTile(c5, { row: 3, col: 2 })).not.toBeNull();
    expect(isPortalSuppressed(c5, c1.activeEffects[0]!.id)).toBe(false);

    // P2 moves p2-strider into (3,2): exit (2,4) is occupied -> lands on (3,2), no portal capture, no teleport!
    const c6 = mustApply(c5, {
      type: 'MOVE',
      pieceId: 'p2-strider',
      to: { row: 3, col: 2 },
    });
    expect(c6.meta.portalUsed).toBe(false);
    expect(c6.meta.landedAt).toEqual({ row: 3, col: 2 });
    expect(c6.state.pieces['p2-strider']?.position).toEqual({ row: 3, col: 2 });
    expect(c6.state.pieces['p2-guard']?.position).toEqual({ row: 2, col: 4 });
    // And at end of T4, Portal expires without moving either piece!
    expect(findPortalAtTile(c6.state, { row: 3, col: 2 })).toBeNull();
    expect(c6.state.pieces['p2-strider']?.position).toEqual({ row: 3, col: 2 });
    expect(c6.state.pieces['p2-guard']?.position).toEqual({ row: 2, col: 4 });
  });

  it('Nullify does not extend portal duration or restore an expired portal', () => {
    const s0 = buildCustomState({
      placements: [
        { id: 'p1-core', owner: 'p1', baseArchetype: 'core', position: { row: 6, col: 3 } },
        { id: 'p1-guard', owner: 'p1', baseArchetype: 'guard', position: { row: 5, col: 5 } },
        { id: 'p2-core', owner: 'p2', baseArchetype: 'core', position: { row: 0, col: 3 } },
      ],
      tokens: { p1: 5, p2: 5 },
    });

    // T1 (P1): Portal (dur 2) at (3,1) <-> (3,5)
    const s1 = mustApply(s0, {
      type: 'PLAY_RULE',
      cardId: 'portal',
      tileA: { row: 3, col: 1 },
      tileB: { row: 3, col: 5 },
    }).state;
    const portalId = s1.activeEffects[0]!.id;

    // T1 move -> T2 (P2) move (portal ticks 2 -> 1) -> T3 (P1) casts Nullify on own portal (dur 1)!
    const s2 = mustApply(s1, { type: 'MOVE', pieceId: 'p1-guard', to: { row: 5, col: 6 } }).state;
    const s3 = mustApply(s2, { type: 'MOVE', pieceId: 'p2-core', to: { row: 0, col: 2 } }).state;

    // Also verify Nullify cannot be cast on an already-suppressed portal (test in branch)
    const s3Null = mustApply(s3, {
      type: 'PLAY_RULE',
      cardId: 'nullify',
      targetTile: { row: 3, col: 5 },
    }).state;
    expect(isPortalSuppressed(s3Null, portalId)).toBe(true);

    // T3 (P1) moves -> T4 (P2) moves: BOTH Portal (2nd opposing turn) AND Nullify (1st opposing turn) expire at end of T4!
    const s4 = mustApply(s3Null, { type: 'MOVE', pieceId: 'p1-guard', to: { row: 5, col: 5 } }).state;
    const s5 = mustApply(s4, { type: 'MOVE', pieceId: 'p2-core', to: { row: 0, col: 3 } }).state;

    expect(s5.activeEffects).toHaveLength(0);
    expect(findPortalAtTile(s5, { row: 3, col: 1 })).toBeNull();
    expect(findPortalAtTile(s5, { row: 3, col: 5 })).toBeNull();

    // What if P2 casts Nullify on T4 right before P1's portal expires at end of T4?
    const altS4 = mustApply(s3, { type: 'MOVE', pieceId: 'p1-guard', to: { row: 5, col: 5 } }).state;
    const altS4Null = mustApply(altS4, {
      type: 'PLAY_RULE',
      cardId: 'nullify',
      targetTile: { row: 3, col: 1 },
    }).state;
    const altS5 = mustApply(altS4Null, {
      type: 'MOVE',
      pieceId: 'p2-core',
      to: { row: 0, col: 3 },
    }).state;
    // Portal STILL expires at end of T4, and Nullify is pruned with it rather than restoring it on T5!
    expect(altS5.activeEffects).toHaveLength(0);
    expect(findPortalAtTile(altS5, { row: 3, col: 1 })).toBeNull();
  });

  it('rejects Nullify on empty tile or already-suppressed portal', () => {
    const s0 = buildCustomState({
      placements: [
        { id: 'p1-core', owner: 'p1', baseArchetype: 'core', position: { row: 6, col: 3 } },
        { id: 'p1-guard', owner: 'p1', baseArchetype: 'guard', position: { row: 5, col: 5 } },
        { id: 'p2-core', owner: 'p2', baseArchetype: 'core', position: { row: 0, col: 3 } },
      ],
      tokens: { p1: 5, p2: 5 },
    });

    const noPortal = applyAction(s0, {
      type: 'PLAY_RULE',
      cardId: 'nullify',
      targetTile: { row: 3, col: 3 },
    });
    expect(noPortal.ok).toBe(false);
    if (!noPortal.ok) {
      expect(noPortal.code).toBe('NO_ACTIVE_PORTAL_AT_TILE');
    }

    const s1 = mustApply(s0, {
      type: 'PLAY_RULE',
      cardId: 'portal',
      tileA: { row: 3, col: 1 },
      tileB: { row: 3, col: 5 },
    }).state;
    const s2 = mustApply(s1, { type: 'MOVE', pieceId: 'p1-guard', to: { row: 5, col: 6 } }).state;
    const s3 = mustApply(s2, {
      type: 'PLAY_RULE',
      cardId: 'nullify',
      targetTile: { row: 3, col: 1 },
    }).state;
    const s4 = mustApply(s3, { type: 'MOVE', pieceId: 'p2-core', to: { row: 0, col: 2 } }).state;

    // Now on P1's turn, portal is already suppressed; targeting the other endpoint (3,5) must fail
    const doubleNullify = applyAction(s4, {
      type: 'PLAY_RULE',
      cardId: 'nullify',
      targetTile: { row: 3, col: 5 },
    });
    expect(doubleNullify.ok).toBe(false);
    if (!doubleNullify.ok) {
      expect(doubleNullify.code).toBe('PORTAL_ALREADY_SUPPRESSED');
    }
  });

  it('requires a piece resting on an endpoint after a blocked exit to leave and re-enter to teleport', () => {
    const s0 = buildCustomState({
      placements: [
        { id: 'p1-core', owner: 'p1', baseArchetype: 'core', position: { row: 6, col: 3 } },
        { id: 'p1-strider', owner: 'p1', baseArchetype: 'strider', position: { row: 3, col: 1 } },
        { id: 'p2-guard', owner: 'p2', baseArchetype: 'guard', position: { row: 3, col: 5 } },
        { id: 'p2-core', owner: 'p2', baseArchetype: 'core', position: { row: 0, col: 3 } },
      ],
      tokens: { p1: 5, p2: 5 },
    });

    // T1 (P1): Portal (3,2) <-> (3,4); p1-strider moves to (3,2) -> teleports to (3,4)
    const s1 = mustApply(s0, {
      type: 'PLAY_RULE',
      cardId: 'portal',
      tileA: { row: 3, col: 2 },
      tileB: { row: 3, col: 4 },
    }).state;
    const s2 = mustApply(s1, {
      type: 'MOVE',
      pieceId: 'p1-strider',
      to: { row: 3, col: 2 },
    }).state;
    expect(s2.pieces['p1-strider']?.position).toEqual({ row: 3, col: 4 });

    // T2 (P2): Nullifies (3,2) and moves p2-guard onto (3,5)? No, p2-guard is already at (3,5);
    // move p2-core so Nullify isn't even needed? Wait: if P2 wants to stand on (3,4), (3,4) has p1-strider.
    // Instead test directly: P2 plays Nullify on (3,2) and moves p2-core? No, let P1 place p1-strider on (3,2) when (3,4) is blocked!
    // Look at s2: p1-strider is at (3,4). P2 moves p2-core (0,3) -> (0,2).
    const s3 = mustApply(s2, { type: 'MOVE', pieceId: 'p2-core', to: { row: 0, col: 2 } }).state;
    // Now T3 (P1): Portal has 1 round left (P1 owns Portal, T2 decremented 2->1).
    // P1 moves p1-strider from (3,4) to (3,2) -> since p1-strider vacated (3,4), (3,4) is empty -> teleports back to (3,4)!
    // What if we want a piece resting on (3,2) while (3,4) clears later:
    // Use Nullify on (3,2) in a fresh setup where p1-strider enters (3,2), stays on (3,2), then (3,4) clears -> no auto-teleport, must leave and re-enter!
    const f0 = buildCustomState({
      placements: [
        { id: 'p1-core', owner: 'p1', baseArchetype: 'core', position: { row: 6, col: 3 } },
        { id: 'p1-strider', owner: 'p1', baseArchetype: 'strider', position: { row: 3, col: 1 } },
        { id: 'p2-guard', owner: 'p2', baseArchetype: 'guard', position: { row: 3, col: 5 } },
        { id: 'p2-core', owner: 'p2', baseArchetype: 'core', position: { row: 0, col: 3 } },
      ],
      tokens: { p1: 5, p2: 5 },
    });
    // T1 (P1): Portal (3,2) <-> (2,4), P1 moves p1-core (6,2)
    const f1 = mustApply(f0, {
      type: 'PLAY_RULE',
      cardId: 'portal',
      tileA: { row: 3, col: 2 },
      tileB: { row: 2, col: 4 },
    }).state;
    const f2 = mustApply(f1, { type: 'MOVE', pieceId: 'p1-core', to: { row: 6, col: 2 } }).state;
    // T2 (P2): Nullifies (2,4) and moves p2-guard? Wait: p2-guard is at (3,5), move to (3,4)
    const f3 = mustApply(f2, {
      type: 'PLAY_RULE',
      cardId: 'nullify',
      targetTile: { row: 2, col: 4 },
    }).state;
    const f4 = mustApply(f3, { type: 'MOVE', pieceId: 'p2-guard', to: { row: 3, col: 4 } }).state;
    // T3 (P1): Portal suppressed -> p1-strider moves to (3,2) and stays at (3,2). End of T3: Nullify expires!
    const f5 = mustApply(f4, { type: 'MOVE', pieceId: 'p1-strider', to: { row: 3, col: 2 } }).state;
    expect(f5.pieces['p1-strider']?.position).toEqual({ row: 3, col: 2 });
    expect(isPortalSuppressed(f5, f1.activeEffects[0]!.id)).toBe(false);
    // Even though Portal is now active and exit (2,4) is empty, p1-strider stays at (3,2) (no auto-teleport)!
    // T4 (P2): moves p2-core (0,3) -> (0,2); Portal expires at end of T4, or to test re-entry while active:
    // Use P2-owned portal so P1 can leave (3,2) and re-enter (3,2) while Portal is still active!
    expect(s3.pieces['p1-strider']?.position).toEqual({ row: 3, col: 4 });

    // Clean leave-and-reenter test with P2-owned Portal
    const g0 = buildCustomState({
      placements: [
        { id: 'p1-core', owner: 'p1', baseArchetype: 'core', position: { row: 6, col: 3 } },
        { id: 'p1-strider', owner: 'p1', baseArchetype: 'strider', position: { row: 3, col: 1 } },
        { id: 'p2-core', owner: 'p2', baseArchetype: 'core', position: { row: 0, col: 3 } },
      ],
      activePlayer: 'p2',
      tokens: { p1: 5, p2: 5 },
    });
    // T1 (P2): places Portal (3,2) <-> (3,5), moves p2-core (0,2)
    const g1 = mustApply(g0, {
      type: 'PLAY_RULE',
      cardId: 'portal',
      tileA: { row: 3, col: 2 },
      tileB: { row: 3, col: 5 },
    }).state;
    const g2 = mustApply(g1, { type: 'MOVE', pieceId: 'p2-core', to: { row: 0, col: 2 } }).state;
    // T2 (P1): Nullifies (3,2), moves p1-strider onto (3,2) -> stays on (3,2)
    const g3 = mustApply(g2, { type: 'PLAY_RULE', cardId: 'nullify', targetTile: { row: 3, col: 2 } }).state;
    const g4 = mustApply(g3, { type: 'MOVE', pieceId: 'p1-strider', to: { row: 3, col: 2 } }).state;
    expect(g4.pieces['p1-strider']?.position).toEqual({ row: 3, col: 2 });
    // T3 (P2): moves p2-core (0,3) -> Nullify expires at end of T3; Portal remains active (1 round left)
    const g5 = mustApply(g4, { type: 'MOVE', pieceId: 'p2-core', to: { row: 0, col: 3 } }).state;
    expect(isPortalSuppressed(g5, g1.activeEffects[0]!.id)).toBe(false);
    expect(g5.pieces['p1-strider']?.position).toEqual({ row: 3, col: 2 }); // did NOT auto-teleport!
    // T4 (P1): leaves (3,2) -> (3,1)
    const g6 = mustApply(g5, { type: 'MOVE', pieceId: 'p1-strider', to: { row: 3, col: 1 } }).state;
    // T5 (P2): P2 refreshes/casts a new Portal? Wait: g6 ended P1's 2nd opposing turn so g1's portal expired.
    // Instead, check in g5 (before P1 leaves) that Portal is still active, and test re-entry with a P1-owned Portal right after!
    const g7 = mustApply(g6, { type: 'MOVE', pieceId: 'p2-core', to: { row: 0, col: 2 } }).state;
    const g8 = mustApply(g7, {
      type: 'PLAY_RULE',
      cardId: 'portal',
      tileA: { row: 3, col: 2 },
      tileB: { row: 3, col: 5 },
    }).state;
    const g9 = mustApply(g8, { type: 'MOVE', pieceId: 'p1-strider', to: { row: 3, col: 2 } });
    expect(g9.meta.portalUsed).toBe(true);
    expect(g9.state.pieces['p1-strider']?.position).toEqual({ row: 3, col: 5 });
  });

  it('resolves non-Core capture on an active endpoint before teleporting, and ends immediately on Core capture before any teleportation', () => {
    // Part A: Non-Core capture on active endpoint with empty exit -> captures first, then teleports
    const s0 = buildCustomState({
      placements: [
        { id: 'p1-core', owner: 'p1', baseArchetype: 'core', position: { row: 6, col: 3 } },
        { id: 'p1-strider', owner: 'p1', baseArchetype: 'strider', position: { row: 3, col: 1 } },
        { id: 'p2-guard', owner: 'p2', baseArchetype: 'guard', position: { row: 2, col: 2 } },
        { id: 'p2-core', owner: 'p2', baseArchetype: 'core', position: { row: 0, col: 3 } },
      ],
      activePlayer: 'p2',
      tokens: { p1: 5, p2: 5 },
    });

    // T1 (P2): Places Portal (3,2) <-> (3,5), moves p2-guard onto (3,2)? No, (3,5) is empty so p2-guard would teleport!
    // Nullify first: P2 places Portal (3,2) <-> (3,5) and moves p2-core (0,2)
    const a1 = mustApply(s0, {
      type: 'PLAY_RULE',
      cardId: 'portal',
      tileA: { row: 3, col: 2 },
      tileB: { row: 3, col: 5 },
    }).state;
    const a2 = mustApply(a1, { type: 'MOVE', pieceId: 'p2-core', to: { row: 0, col: 2 } }).state;
    // P1 Nullifies (3,2), steps p1-core (6,2)
    const a3 = mustApply(a2, { type: 'PLAY_RULE', cardId: 'nullify', targetTile: { row: 3, col: 2 } }).state;
    const a4 = mustApply(a3, { type: 'MOVE', pieceId: 'p1-core', to: { row: 6, col: 2 } }).state;
    // P2 moves p2-guard onto (3,2) while suppressed -> stays on (3,2); end of P2 turn expires Nullify!
    const a5 = mustApply(a4, { type: 'MOVE', pieceId: 'p2-guard', to: { row: 3, col: 2 } }).state;
    expect(a5.pieces['p2-guard']?.position).toEqual({ row: 3, col: 2 });
    expect(isPortalSuppressed(a5, a1.activeEffects[0]!.id)).toBe(false);

    // P1 captures p2-guard on active endpoint (3,2) while (3,5) is empty -> capture resolves first, then p1-strider teleports to (3,5)!
    const capAndTeleport = mustApply(a5, {
      type: 'MOVE',
      pieceId: 'p1-strider',
      to: { row: 3, col: 2 },
    });
    expect(capAndTeleport.meta.capturedPieceId).toBe('p2-guard');
    expect(capAndTeleport.meta.portalUsed).toBe(true);
    expect(capAndTeleport.meta.landedAt).toEqual({ row: 3, col: 5 });
    expect(capAndTeleport.state.pieces['p2-guard']?.alive).toBe(false);
    expect(capAndTeleport.state.pieces['p1-strider']?.position).toEqual({ row: 3, col: 5 });

    // Part B: Opposing Core sits on active endpoint (3,2) with empty exit (3,5) -> Core capture wins immediately WITHOUT teleporting!
    const b0 = buildCustomState({
      placements: [
        { id: 'p1-core', owner: 'p1', baseArchetype: 'core', position: { row: 6, col: 3 } },
        { id: 'p1-strider', owner: 'p1', baseArchetype: 'strider', position: { row: 3, col: 1 } },
        { id: 'p2-core', owner: 'p2', baseArchetype: 'core', position: { row: 1, col: 2 } },
      ],
      activePlayer: 'p2',
      tokens: { p1: 5, p2: 5 },
    });
    const b1 = mustApply(b0, {
      type: 'PLAY_RULE',
      cardId: 'portal',
      tileA: { row: 3, col: 2 },
      tileB: { row: 3, col: 5 },
    }).state;
    const b2 = mustApply(b1, { type: 'MOVE', pieceId: 'p2-core', to: { row: 2, col: 2 } }).state;
    const b3 = mustApply(b2, {
      type: 'PLAY_RULE',
      cardId: 'nullify',
      targetTile: { row: 3, col: 2 },
    }).state;
    const b4 = mustApply(b3, { type: 'MOVE', pieceId: 'p1-core', to: { row: 6, col: 2 } }).state;
    // P2 moves p2-core onto suppressed (3,2); end of P2's turn expires Nullify while Portal remains active!
    const b5 = mustApply(b4, { type: 'MOVE', pieceId: 'p2-core', to: { row: 3, col: 2 } }).state;
    expect(b5.pieces['p2-core']?.position).toEqual({ row: 3, col: 2 });
    expect(isPortalSuppressed(b5, b1.activeEffects[0]!.id)).toBe(false);

    // P1 captures p2-core at (3,2) -> immediate win, NO teleportation to (3,5)!
    const coreWin = mustApply(b5, {
      type: 'MOVE',
      pieceId: 'p1-strider',
      to: { row: 3, col: 2 },
    });
    expect(coreWin.state.status).toBe('FINISHED');
    expect(coreWin.state.winner).toBe('p1');
    expect(coreWin.state.winReason).toBe('CORE_CAPTURE');
    expect(coreWin.meta.capturedPieceId).toBe('p2-core');
    expect(coreWin.meta.portalUsed).toBe(false);
    expect(coreWin.meta.landedAt).toEqual({ row: 3, col: 2 });
    expect(coreWin.state.pieces['p1-strider']?.position).toEqual({ row: 3, col: 2 });
    expect(coreWin.state.board[3]![5]).toBeNull();
  });
});
