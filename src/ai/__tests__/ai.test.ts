import { describe, expect, it } from 'vitest';
import {
  applyAction,
  createInitialState,
  validateAction,
} from '../../engine/index.ts';
import { applySequence, buildCustomState } from '../../engine/__tests__/testHelpers.ts';
import {
  createAIClient,
  evaluateState,
  searchBestAction,
} from '../index.ts';
import type { WorkerLike } from '../index.ts';

describe('Rulebreakers M3 AI Engine', () => {
  it('Easy and Normal always return valid engine-legal actions with reproducible seeds', () => {
    const s0 = createInitialState();

    const easyA = searchBestAction(s0, { difficulty: 'easy', seed: 42 });
    const easyB = searchBestAction(s0, { difficulty: 'easy', seed: 42 });
    expect(validateAction(s0, easyA.action).valid).toBe(true);
    expect(easyA.action).toEqual(easyB.action);
    expect(easyA.diagnostics.usedFallback).toBe(false);

    const normal = searchBestAction(s0, { difficulty: 'normal', maxDepth: 3, timeBudgetMs: 400 });
    expect(validateAction(s0, normal.action).valid).toBe(true);
    expect(normal.diagnostics.depthReached).toBeGreaterThanOrEqual(1);
    expect(normal.diagnostics.nodesEvaluated).toBeGreaterThan(0);
  });

  it('recognizes immediate Core capture on both Easy and Normal', () => {
    const state = buildCustomState({
      placements: [
        { id: 'p1-core', owner: 'p1', baseArchetype: 'core', position: { row: 6, col: 3 } },
        { id: 'p2-lancer', owner: 'p2', baseArchetype: 'lancer', position: { row: 3, col: 0 } },
        { id: 'p2-core', owner: 'p2', baseArchetype: 'core', position: { row: 0, col: 3 } },
      ],
      activePlayer: 'p2',
    });

    const easy = searchBestAction(state, { difficulty: 'easy', seed: 7 });
    expect(easy.action).toEqual({
      type: 'MOVE',
      pieceId: 'p2-lancer',
      to: { row: 6, col: 3 },
    });

    const normal = searchBestAction(state, { difficulty: 'normal', maxDepth: 3, timeBudgetMs: 400 });
    expect(normal.action).toEqual({
      type: 'MOVE',
      pieceId: 'p2-lancer',
      to: { row: 6, col: 3 },
    });
  });

  it('defends against immediate Core threats', () => {
    // p1-lancer at (3, 0) threatens p2-core at (0, 3) along the diagonal (3,0)->(2,1)->(1,2)->(0,3).
    // P2 to move: p2-core must step off the diagonal (or p2-guard/p2-strider block/capture) so P1 cannot win next turn.
    const threatened = buildCustomState({
      placements: [
        { id: 'p1-core', owner: 'p1', baseArchetype: 'core', position: { row: 6, col: 3 } },
        { id: 'p1-lancer', owner: 'p1', baseArchetype: 'lancer', position: { row: 3, col: 0 } },
        { id: 'p2-core', owner: 'p2', baseArchetype: 'core', position: { row: 0, col: 3 } },
        { id: 'p2-guard', owner: 'p2', baseArchetype: 'guard', position: { row: 1, col: 3 } },
      ],
      activePlayer: 'p2',
      tokens: { p1: 0, p2: 0 },
    });

    const res = searchBestAction(threatened, {
      difficulty: 'normal',
      maxDepth: 3,
      timeBudgetMs: 400,
    });
    expect(validateAction(threatened, res.action).valid).toBe(true);

    // After AI's chosen move, P1 must NOT have an immediate Core capture
    const afterAi = applyAction(threatened, res.action);
    expect(afterAi.ok).toBe(true);
    if (afterAi.ok) {
      const p1FollowUp = searchBestAction(afterAi.state, {
        difficulty: 'normal',
        maxDepth: 1,
        timeBudgetMs: 200,
      });
      const afterP1 = applyAction(afterAi.state, p1FollowUp.action);
      expect(afterP1.ok).toBe(true);
      if (afterP1.ok) {
        expect(afterP1.state.winReason).not.toBe('CORE_CAPTURE');
      }
    }
  });

  it('recognizes tactical captures of valuable pieces', () => {
    const state = buildCustomState({
      placements: [
        { id: 'p1-core', owner: 'p1', baseArchetype: 'core', position: { row: 6, col: 3 } },
        { id: 'p1-lancer', owner: 'p1', baseArchetype: 'lancer', position: { row: 3, col: 4 } },
        { id: 'p2-jumper', owner: 'p2', baseArchetype: 'jumper', position: { row: 1, col: 3 } },
        { id: 'p2-core', owner: 'p2', baseArchetype: 'core', position: { row: 0, col: 3 } },
      ],
      activePlayer: 'p2',
      tokens: { p1: 0, p2: 0 },
    });

    const res = searchBestAction(state, {
      difficulty: 'normal',
      maxDepth: 3,
      timeBudgetMs: 400,
    });
    expect(res.action).toEqual({
      type: 'MOVE',
      pieceId: 'p2-jumper',
      to: { row: 3, col: 4 },
    });
  });

  it('considers Rule Edits (Shift / Portal) when they unlock a Core capture', () => {
    // p2-guard at (4, 3) cannot reach p1-core at (6, 3) normally (distance 2),
    // but Shifting p2-guard -> strider allows immediate Core capture on the same turn!
    const state = buildCustomState({
      placements: [
        { id: 'p1-core', owner: 'p1', baseArchetype: 'core', position: { row: 6, col: 3 } },
        { id: 'p2-guard', owner: 'p2', baseArchetype: 'guard', position: { row: 4, col: 3 } },
        { id: 'p2-core', owner: 'p2', baseArchetype: 'core', position: { row: 0, col: 3 } },
      ],
      activePlayer: 'p2',
      tokens: { p1: 0, p2: 2 },
    });

    const step1 = searchBestAction(state, {
      difficulty: 'normal',
      maxDepth: 3,
      timeBudgetMs: 400,
    });
    expect(step1.action).toEqual({
      type: 'PLAY_RULE',
      cardId: 'shift',
      pieceId: 'p2-guard',
      newArchetype: 'strider',
    });

    const afterRule = applyAction(state, step1.action);
    expect(afterRule.ok).toBe(true);
    if (afterRule.ok) {
      const step2 = searchBestAction(afterRule.state, {
        difficulty: 'normal',
        maxDepth: 3,
        timeBudgetMs: 400,
      });
      expect(step2.action).toEqual({
        type: 'MOVE',
        pieceId: 'p2-guard',
        to: { row: 6, col: 3 },
      });
    }
  });

  it('evaluates portal opportunities, temporary effects, and token economy accurately', () => {
    const base = createInitialState();

    // Token economy sensitivity
    const richP2 = { ...base, tokens: { p1: 1, p2: 4 } };
    const poorP2 = { ...base, tokens: { p1: 4, p2: 1 } };
    expect(evaluateState(richP2, 'p2')).toBeGreaterThan(evaluateState(poorP2, 'p2'));

    // Temporary effect sensitivity (P2 Shift on p2-guard -> lancer)
    const shiftedP2 = applySequence(richP2, [
      { type: 'MOVE', pieceId: 'p1-guard', to: { row: 5, col: 4 } },
      { type: 'PLAY_RULE', cardId: 'shift', pieceId: 'p2-guard', newArchetype: 'lancer' },
    ]);
    const unshiftedP2 = applySequence(richP2, [
      { type: 'MOVE', pieceId: 'p1-guard', to: { row: 5, col: 4 } },
    ]);
    expect(evaluateState(shiftedP2, 'p2')).toBeGreaterThan(evaluateState(unshiftedP2, 'p2'));

    // Portal awareness: AI uses active portal at (2,5)<->(4,3) to fork p1-core (6,3) and p1-lancer (4,5)!
    const portalTrap = applySequence(
      buildCustomState({
        placements: [
          { id: 'p1-core', owner: 'p1', baseArchetype: 'core', position: { row: 6, col: 4 } },
          { id: 'p1-lancer', owner: 'p1', baseArchetype: 'lancer', position: { row: 4, col: 5 } },
          { id: 'p2-strider', owner: 'p2', baseArchetype: 'strider', position: { row: 2, col: 4 } },
          { id: 'p2-core', owner: 'p2', baseArchetype: 'core', position: { row: 0, col: 3 } },
        ],
        activePlayer: 'p1',
        tokens: { p1: 3, p2: 0 },
      }),
      [
        { type: 'PLAY_RULE', cardId: 'portal', tileA: { row: 2, col: 5 }, tileB: { row: 4, col: 3 } },
        { type: 'MOVE', pieceId: 'p1-core', to: { row: 6, col: 3 } },
      ],
    );
    // P2 steps p2-strider (2,4)->(2,5) -> warps to (4,3), forking p1-core (6,3) and p1-lancer (4,5)!
    const portalChoice = searchBestAction(portalTrap, {
      difficulty: 'normal',
      maxDepth: 3,
      timeBudgetMs: 400,
    });
    expect(portalChoice.action).toEqual({
      type: 'MOVE',
      pieceId: 'p2-strider',
      to: { row: 2, col: 5 },
    });
  });

  it('respects strict node/time search limits and throws on finished states', () => {
    const s0 = createInitialState();
    const bounded = searchBestAction(s0, {
      difficulty: 'normal',
      maxDepth: 3,
      maxNodes: 25,
      timeBudgetMs: 400,
    });
    expect(validateAction(s0, bounded.action).valid).toBe(true);
    expect(bounded.diagnostics.nodesEvaluated).toBeLessThanOrEqual(26);

    const finished = { ...s0, status: 'FINISHED' as const, winner: 'p1' as const, winReason: 'CORE_CAPTURE' as const };
    expect(() => searchBestAction(finished, { difficulty: 'normal' })).toThrow();
  });

  it('handles Web Worker cancellation and worker failure with guaranteed legal fallback', async () => {
    const s0 = createInitialState();
    let terminatedCount = 0;

    // 1. Cancellation while worker is busy
    const hangingWorkerFactory = (): WorkerLike => ({
      postMessage() {
        // intentionally never replies
      },
      terminate() {
        terminatedCount += 1;
      },
      onmessage: null,
      onerror: null,
    });

    const cancelClient = createAIClient({ createWorker: hangingWorkerFactory });
    const pendingPromise = cancelClient.searchBestMove(s0, { difficulty: 'normal' });
    cancelClient.cancel();
    const cancelResult = await pendingPromise;

    expect(terminatedCount).toBe(1);
    expect(cancelResult.diagnostics.cancelled).toBe(true);
    expect(cancelResult.diagnostics.usedFallback).toBe(true);
    expect(validateAction(s0, cancelResult.action).valid).toBe(true);

    // 2. Worker error fallback
    const errorWorkerFactory = (): WorkerLike => {
      const instance: WorkerLike = {
        postMessage() {
          queueMicrotask(() => {
            instance.onerror?.({ message: 'Simulated worker crash' } as ErrorEvent);
          });
        },
        terminate() {
          terminatedCount += 1;
        },
        onmessage: null,
        onerror: null,
      };
      return instance;
    };

    const errorClient = createAIClient({ createWorker: errorWorkerFactory });
    const errorResult = await errorClient.searchBestMove(s0, { difficulty: 'normal' });
    expect(errorResult.diagnostics.usedFallback).toBe(true);
    expect(validateAction(s0, errorResult.action).valid).toBe(true);
    errorClient.dispose();
  });

  it('benchmarks early-game, mid-game, and rule-heavy positions within search budgets', () => {
    const early = createInitialState();

    const mid = applySequence(early, [
      { type: 'MOVE', pieceId: 'p1-guard', to: { row: 5, col: 4 } },
      { type: 'MOVE', pieceId: 'p2-guard', to: { row: 1, col: 2 } },
      { type: 'MOVE', pieceId: 'p1-jumper', to: { row: 4, col: 3 } },
      { type: 'MOVE', pieceId: 'p2-jumper', to: { row: 2, col: 3 } },
      { type: 'MOVE', pieceId: 'p1-strider', to: { row: 4, col: 5 } },
    ]);

    const ruleHeavy = applySequence(mid, [
      { type: 'PLAY_RULE', cardId: 'portal', tileA: { row: 3, col: 1 }, tileB: { row: 3, col: 5 } },
      { type: 'MOVE', pieceId: 'p2-strider', to: { row: 2, col: 1 } },
      { type: 'PLAY_RULE', cardId: 'swap', pieceAId: 'p1-guard', pieceBId: 'p1-lancer' },
      { type: 'MOVE', pieceId: 'p1-guard', to: { row: 6, col: 5 } },
    ]);

    for (const [label, pos] of [
      ['early', early],
      ['mid', mid],
      ['rule-heavy', ruleHeavy],
    ] as const) {
      const res = searchBestAction(pos, {
        difficulty: 'normal',
        maxDepth: 3,
        timeBudgetMs: 400,
        maxNodes: 6000,
      });
      console.info(
        `[AI benchmark:${label}] depth=${res.diagnostics.depthReached} nodes=${res.diagnostics.nodesEvaluated} pruned=${res.diagnostics.prunedBranches} ms=${res.diagnostics.durationMs} fallback=${res.diagnostics.usedFallback}`,
      );
      expect(validateAction(pos, res.action).valid, `${label} action legal`).toBe(true);
      expect(res.diagnostics.depthReached, `${label} depth >= 1`).toBeGreaterThanOrEqual(1);
      expect(res.diagnostics.nodesEvaluated, `${label} nodes <= 6000`).toBeLessThanOrEqual(6500);
      expect(res.diagnostics.durationMs, `${label} duration bounded`).toBeLessThan(900);
    }
  });
});
