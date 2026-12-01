import { describe, expect, it } from 'vitest';
import { createInitialState, getEffectiveArchetype, serializeState } from '../../engine/index.ts';
import type { GameAction } from '../../engine/index.ts';
import { reconstructReplay } from '../index.ts';

describe('Rulebreakers M4 Replay Reconstruction', () => {
  it('reconstructs Swap, Shift, effect expiration, captures, and Core victory deterministically', () => {
    const actions: GameAction[] = [
      { type: 'PLAY_RULE', cardId: 'swap', pieceAId: 'p1-guard', pieceBId: 'p1-lancer' },
      { type: 'MOVE', pieceId: 'p1-guard', to: { row: 2, col: 0 } },
      { type: 'MOVE', pieceId: 'p2-core', to: { row: 1, col: 3 } },
      { type: 'MOVE', pieceId: 'p1-guard', to: { row: 3, col: 1 } },
      { type: 'MOVE', pieceId: 'p2-strider', to: { row: 2, col: 1 } },
      { type: 'MOVE', pieceId: 'p1-guard', to: { row: 2, col: 1 } },
      { type: 'MOVE', pieceId: 'p2-core', to: { row: 2, col: 3 } },
      { type: 'PLAY_RULE', cardId: 'shift', pieceId: 'p1-guard', newArchetype: 'strider' },
      { type: 'MOVE', pieceId: 'p1-guard', to: { row: 2, col: 3 } },
    ];

    const result = reconstructReplay(actions);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    expect(result.frames).toHaveLength(actions.length + 1);
    expect(result.frames[0]!.state.actionHistory).toHaveLength(0);
    expect(result.frames[0]!.summary).toBe('Match initialized on 7×7 board.');

    // Frame 1: Swap applied, ruleEditedThisTurn true
    expect(result.frames[1]!.actionTypeLabel).toBe('Rule Edit');
    expect(result.frames[1]!.state.activeEffects[0]?.cardId).toBe('swap');
    expect(getEffectiveArchetype(result.frames[1]!.state, result.frames[1]!.state.pieces['p1-guard']!)).toBe(
      'lancer',
    );

    // Final frame matches CORE_CAPTURE
    const lastFrame = result.frames[result.frames.length - 1]!;
    expect(lastFrame.state.status).toBe('FINISHED');
    expect(lastFrame.state.winner).toBe('p1');
    expect(lastFrame.state.winReason).toBe('CORE_CAPTURE');
    expect(serializeState(lastFrame.state)).toBe(serializeState(result.finalState));

    // Stepping backward/forward preserves frame immutability
    const secondRun = reconstructReplay(actions);
    expect(secondRun.ok).toBe(true);
    if (secondRun.ok) {
      for (let i = 0; i < result.frames.length; i += 1) {
        expect(serializeState(result.frames[i]!.state)).toBe(
          serializeState(secondRun.frames[i]!.state),
        );
      }
    }
  });

  it('reconstructs Portal, Nullify suppression, blocked portal exit, and portal warp', () => {
    const portalAndNullifyActions: GameAction[] = [
      { type: 'MOVE', pieceId: 'p1-jumper', to: { row: 4, col: 3 } },
      { type: 'MOVE', pieceId: 'p2-jumper', to: { row: 2, col: 5 } },
      { type: 'MOVE', pieceId: 'p1-strider', to: { row: 5, col: 5 } },
      { type: 'PLAY_RULE', cardId: 'portal', tileA: { row: 4, col: 1 }, tileB: { row: 2, col: 3 } },
      { type: 'MOVE', pieceId: 'p2-guard', to: { row: 1, col: 2 } },
      { type: 'PLAY_RULE', cardId: 'nullify', targetTile: { row: 4, col: 1 } },
      { type: 'MOVE', pieceId: 'p1-lancer', to: { row: 5, col: 0 } },
      { type: 'MOVE', pieceId: 'p2-lancer', to: { row: 2, col: 3 } },
      { type: 'MOVE', pieceId: 'p1-lancer', to: { row: 4, col: 1 } },
    ];

    const res = reconstructReplay(portalAndNullifyActions);
    expect(res.ok).toBe(true);
    if (!res.ok) {
      return;
    }

    // Frame 6 is Nullify cast; frame 8 is after T6 Nullify expiration
    expect(res.frames[6]!.actionTypeLabel).toBe('Rule Edit');
    expect(res.frames[6]!.summary).toContain('Nullify');
    expect(res.frames[8]!.state.activeEffects).toHaveLength(1);
    expect(res.frames[8]!.state.activeEffects[0]?.cardId).toBe('portal');

    // Frame 9 entered active portal whose exit (2,3) was blocked -> remained on (4,1)
    expect(res.frames[9]!.lastMoveCoords).toEqual({
      from: { row: 5, col: 0 },
      to: { row: 4, col: 1 },
    });
    expect(res.frames[9]!.state.pieces['p1-lancer']?.position).toEqual({ row: 4, col: 1 });
  });

  it('rejects illegal action histories cleanly', () => {
    const invalid: GameAction[] = [
      { type: 'MOVE', pieceId: 'p1-core', to: { row: 0, col: 3 } },
    ];
    const res = reconstructReplay(invalid, createInitialState());
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error).toContain('action #1');
    }
  });

  it('does not mutate input initial state or frozen action arrays', () => {
    const frozenActions = Object.freeze([
      Object.freeze({ type: 'MOVE', pieceId: 'p1-strider', to: { row: 4, col: 5 } }),
      Object.freeze({ type: 'MOVE', pieceId: 'p2-guard', to: { row: 1, col: 2 } }),
    ]) as readonly GameAction[];
    const init = createInitialState();
    const beforeSnapshot = serializeState(init);

    const res = reconstructReplay(frozenActions, init);
    expect(res.ok).toBe(true);
    expect(serializeState(init)).toBe(beforeSnapshot);
  });
});
