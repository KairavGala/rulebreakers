// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { searchBestAction } from '../../ai/index.ts';
import { applyAction, validateSaveData } from '../../engine/index.ts';
import { loadCompletedChallenges, markChallengeCompleted } from '../../persistence/index.ts';
import { CHALLENGES, evaluateChallengeProgress, getChallengeById } from '../index.ts';

function ensureLocalStorage() {
  if (typeof window.localStorage?.clear === 'function') {
    window.localStorage.clear();
    return;
  }
  const store = new Map<string, string>();
  const memoryStorage: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
  Object.defineProperty(window, 'localStorage', {
    value: memoryStorage,
    configurable: true,
    writable: true,
  });
}

describe('Rulebreakers M4 Challenges', () => {
  beforeEach(() => {
    ensureLocalStorage();
  });

  it('validates that every registered challenge produces a legal engine state', () => {
    expect(CHALLENGES).toHaveLength(3);
    const seenIds = new Set<string>();

    for (const challenge of CHALLENGES) {
      expect(seenIds.has(challenge.id)).toBe(false);
      seenIds.add(challenge.id);
      const state = challenge.createInitialState();
      const validation = validateSaveData({
        version: state.version,
        state,
      });
      expect(validation.ok).toBe(true);
      const progress = evaluateChallengeProgress(challenge, state);
      expect(progress.status).toBe('IN_PROGRESS');
      expect(progress.turnsRemaining).toBe(challenge.objective.maxPlayerTurns);
    }
  });

  it('verifies Challenge 1 (The Opening) solution beats Easy AI within 2 player turns', () => {
    const challenge = getChallengeById('the-opening')!;
    let state = challenge.createInitialState();

    // P1 turn 1: Lancer captures P2 Guard at (1,5)
    const p1Turn1 = applyAction(state, {
      type: 'MOVE',
      pieceId: 'p1-lancer',
      to: { row: 1, col: 5 },
    });
    expect(p1Turn1.ok).toBe(true);
    if (!p1Turn1.ok) return;
    state = p1Turn1.state;
    expect(evaluateChallengeProgress(challenge, state).status).toBe('IN_PROGRESS');

    // P2 Easy AI legal response (all escapes from (0,6) are covered, AI moves Core to one escape)
    const aiResp = searchBestAction(state, {
      difficulty: 'easy',
      maxDepth: 1,
      timeBudgetMs: 200,
      maxNodes: 1500,
    });
    const p2Turn = applyAction(state, aiResp.action);
    expect(p2Turn.ok).toBe(true);
    if (!p2Turn.ok) return;
    state = p2Turn.state;

    // At least one of our attackers can capture the P2 Core immediately on turn 2
    const p2CorePos = state.pieces['p2-core']!.position!;
    const attackers = ['p1-lancer', 'p1-strider', 'p1-jumper'];
    let solved = false;
    for (const pieceId of attackers) {
      const attempt = applyAction(state, { type: 'MOVE', pieceId, to: p2CorePos });
      if (attempt.ok && attempt.state.status === 'FINISHED' && attempt.state.winner === 'p1') {
        const progress = evaluateChallengeProgress(challenge, attempt.state);
        expect(progress.status).toBe('WON');
        expect(progress.playerTurnsUsed).toBe(2);
        solved = true;
        break;
      }
    }
    expect(solved).toBe(true);
  });

  it('verifies Challenge 2 (Rewrite the Battlefield) Shift + Core capture succeeds in 1 turn', () => {
    const challenge = getChallengeById('rewrite-the-battlefield')!;
    let state = challenge.createInitialState();

    const shiftRes = applyAction(state, {
      type: 'PLAY_RULE',
      cardId: 'shift',
      pieceId: 'p1-guard',
      newArchetype: 'jumper',
    });
    expect(shiftRes.ok).toBe(true);
    if (!shiftRes.ok) return;
    state = shiftRes.state;

    const captureRes = applyAction(state, {
      type: 'MOVE',
      pieceId: 'p1-guard',
      to: { row: 2, col: 2 },
    });
    expect(captureRes.ok).toBe(true);
    if (!captureRes.ok) return;

    const progress = evaluateChallengeProgress(challenge, captureRes.state);
    expect(progress.status).toBe('WON');
    expect(progress.playerTurnsUsed).toBe(1);
  });

  it('verifies Challenge 3 (The Portal Gambit) Portal warp + forced net solves in 2 turns', () => {
    const challenge = getChallengeById('the-portal-gambit')!;
    let state = challenge.createInitialState();

    // P1 cannot win on Turn 1 without Portal (including Shift/Swap rule edits)
    const initialP2Core = state.pieces['p2-core']!.position!;
    for (const ruleCard of ['shift'] as const) {
      for (const pieceId of ['p1-strider', 'p1-lancer', 'p1-jumper'] as const) {
        for (const arch of ['guard', 'strider', 'lancer', 'jumper'] as const) {
          const ruleRes = applyAction(state, {
            type: 'PLAY_RULE',
            cardId: ruleCard,
            pieceId,
            newArchetype: arch,
          });
          if (ruleRes.ok) {
            const capRes = applyAction(ruleRes.state, {
              type: 'MOVE',
              pieceId,
              to: initialP2Core,
            });
            expect(capRes.ok).toBe(false);
          }
        }
      }
    }

    // T1: Open Portal (4,0) <-> (2,6), then Strider steps (5,0) -> (4,0) and warps to (2,6)
    const portalRes = applyAction(state, {
      type: 'PLAY_RULE',
      cardId: 'portal',
      tileA: { row: 4, col: 0 },
      tileB: { row: 2, col: 6 },
    });
    expect(portalRes.ok).toBe(true);
    if (!portalRes.ok) return;
    state = portalRes.state;
    expect(evaluateChallengeProgress(challenge, state).status).toBe('IN_PROGRESS');

    const warpRes = applyAction(state, {
      type: 'MOVE',
      pieceId: 'p1-strider',
      to: { row: 4, col: 0 },
    });
    expect(warpRes.ok).toBe(true);
    if (!warpRes.ok) return;
    state = warpRes.state;
    expect(state.pieces['p1-strider']?.position).toEqual({ row: 2, col: 6 });
    expect(evaluateChallengeProgress(challenge, state).status).toBe('IN_PROGRESS');

    // P2 Easy AI legal response
    const aiResp = searchBestAction(state, {
      difficulty: 'easy',
      maxDepth: 1,
      timeBudgetMs: 200,
      maxNodes: 1500,
    });
    const p2Turn = applyAction(state, aiResp.action);
    expect(p2Turn.ok).toBe(true);
    if (!p2Turn.ok) return;
    state = p2Turn.state;
    expect(evaluateChallengeProgress(challenge, state).status).toBe('IN_PROGRESS');

    // P1 captures P2 Core on turn 2
    const p2CorePos = state.pieces['p2-core']!.position!;
    const attackers = ['p1-strider', 'p1-lancer', 'p1-jumper'];
    let solved = false;
    for (const pieceId of attackers) {
      const attempt = applyAction(state, { type: 'MOVE', pieceId, to: p2CorePos });
      if (attempt.ok && attempt.state.status === 'FINISHED' && attempt.state.winner === 'p1') {
        expect(evaluateChallengeProgress(challenge, attempt.state).status).toBe('WON');
        solved = true;
        break;
      }
    }
    expect(solved).toBe(true);
  });

  it('marks Challenge FAILED (LOST) when P1 exceeds the turn limit without capturing Core', () => {
    const challenge = getChallengeById('rewrite-the-battlefield')!;
    const state = challenge.createInitialState();

    // Move Guard backwards away from Core instead of solving in 1 turn
    const wrongMove = applyAction(state, {
      type: 'MOVE',
      pieceId: 'p1-guard',
      to: { row: 5, col: 3 },
    });
    expect(wrongMove.ok).toBe(true);
    if (!wrongMove.ok) return;

    const progress = evaluateChallengeProgress(challenge, wrongMove.state);
    expect(progress.status).toBe('LOST');
    expect(progress.turnsRemaining).toBe(0);
  });

  it('persists challenge completion state across loads', () => {
    markChallengeCompleted('the-opening', 2);
    markChallengeCompleted('the-portal-gambit', 2);
    const loaded = loadCompletedChallenges();
    expect(Object.keys(loaded)).toEqual(['the-opening', 'the-portal-gambit']);
  });
});
