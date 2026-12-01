// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import {
  applyAction,
  createInitialState,
  deserializeSave,
  serializeState,
} from '../../engine/index.ts';
import type { GameAction } from '../../engine/index.ts';
import {
  ACTIVE_MATCH_STORAGE_KEY,
  CHALLENGE_COMPLETION_STORAGE_KEY,
  MATCH_HISTORY_STORAGE_KEY,
  MAX_MATCH_HISTORY,
  PERSISTENCE_SCHEMA_VERSION,
  clearActiveMatch,
  clearMatchHistory,
  loadActiveMatch,
  loadCompletedChallenges,
  loadMatchHistory,
  markChallengeCompleted,
  saveActiveMatch,
  saveCompletedMatchToHistory,
  validateStoredActiveMatch,
} from '../index.ts';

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

function stepState(actions: readonly GameAction[]) {
  let current = createInitialState();
  for (const action of actions) {
    const res = applyAction(current, action);
    if (!res.ok) {
      throw new Error(`Unexpected illegal action in test setup: ${res.code} ${res.message}`);
    }
    current = res.state;
  }
  return current;
}

describe('Rulebreakers M4 Persistence', () => {
  beforeEach(() => {
    ensureLocalStorage();
  });

  it('returns status "none" when no saved match exists', () => {
    expect(loadActiveMatch()).toEqual({ status: 'none' });
  });

  it('saves and restores a local match with rule edits, portals, tokens, cooldowns, and mid-turn state', () => {
    const midTurnState = stepState([
      { type: 'MOVE', pieceId: 'p1-strider', to: { row: 4, col: 5 } },
      { type: 'MOVE', pieceId: 'p2-guard', to: { row: 1, col: 2 } },
      {
        type: 'PLAY_RULE',
        cardId: 'portal',
        tileA: { row: 4, col: 0 },
        tileB: { row: 2, col: 6 },
      },
    ]);

    expect(midTurnState.ruleEditedThisTurn).toBe(true);
    expect(midTurnState.ruleCardPlayedThisTurn).toBe('portal');
    expect(midTurnState.tokens.p1).toBe(0);
    expect(midTurnState.cooldowns.p1.portal).toBe(3);

    const saved = saveActiveMatch(midTurnState, { mode: 'local' }, '2026-12-01T10:00:00.000Z');
    expect(saved).toBe(true);

    const loaded = loadActiveMatch();
    expect(loaded.status).toBe('valid');
    if (loaded.status === 'valid') {
      expect(loaded.match.savedAt).toBe('2026-12-01T10:00:00.000Z');
      expect(loaded.match.matchConfig).toEqual({ mode: 'local' });
      expect(loaded.match.state).toEqual(midTurnState);
      expect(loaded.match.state.activeEffects).toHaveLength(1);
      expect(loaded.match.state.ruleEditedThisTurn).toBe(true);
    }
  });

  it('saves and restores a vs-ai match with difficulty preserved', () => {
    const stateAfterP1 = stepState([
      { type: 'MOVE', pieceId: 'p1-strider', to: { row: 4, col: 5 } },
    ]);

    saveActiveMatch(
      stateAfterP1,
      { mode: 'vs-ai', difficulty: 'normal' },
      '2026-12-01T10:05:00.000Z',
    );
    const loaded = loadActiveMatch();
    expect(loaded.status).toBe('valid');
    if (loaded.status === 'valid') {
      expect(loaded.match.matchConfig).toEqual({ mode: 'vs-ai', difficulty: 'normal' });
      expect(loaded.match.state.activePlayer).toBe('p2');
      expect(loaded.match.state.actionHistory).toHaveLength(1);
    }
  });

  it('rejects corrupted JSON, wrong schemaVersion, invalid matchConfig, invalid engine snapshots, and finished active saves', () => {
    expect(validateStoredActiveMatch('{bad json').status).toBe('corrupted');

    window.localStorage.setItem(
      ACTIVE_MATCH_STORAGE_KEY,
      JSON.stringify({
        schemaVersion: 999,
        savedAt: '2026-12-01T10:00:00.000Z',
        matchConfig: { mode: 'local' },
        engineSaveJson: serializeState(createInitialState()),
      }),
    );
    expect(loadActiveMatch().status).toBe('corrupted');

    window.localStorage.setItem(
      ACTIVE_MATCH_STORAGE_KEY,
      JSON.stringify({
        schemaVersion: PERSISTENCE_SCHEMA_VERSION,
        savedAt: '2026-12-01T10:00:00.000Z',
        matchConfig: { mode: 'vs-ai', difficulty: 'impossible' },
        engineSaveJson: serializeState(createInitialState()),
      }),
    );
    expect(loadActiveMatch().status).toBe('corrupted');

    window.localStorage.setItem(
      ACTIVE_MATCH_STORAGE_KEY,
      JSON.stringify({
        schemaVersion: PERSISTENCE_SCHEMA_VERSION,
        savedAt: '2026-12-01T10:00:00.000Z',
        matchConfig: { mode: 'local' },
        engineSaveJson: '{"not":"valid-save"}',
      }),
    );
    expect(loadActiveMatch().status).toBe('corrupted');

    const finishedState = {
      ...createInitialState(),
      status: 'FINISHED' as const,
      winner: 'p1' as const,
      winReason: 'CORE_CAPTURE' as const,
    };
    window.localStorage.setItem(
      ACTIVE_MATCH_STORAGE_KEY,
      JSON.stringify({
        schemaVersion: PERSISTENCE_SCHEMA_VERSION,
        savedAt: '2026-12-01T10:00:00.000Z',
        matchConfig: { mode: 'local' },
        engineSaveJson: JSON.stringify({
          version: createInitialState().version,
          state: finishedState,
        }),
      }),
    );
    const loadedFinished = loadActiveMatch();
    expect(loadedFinished.status).toBe('corrupted');
  });

  it('clears saved active matches cleanly and validates engine round-trip serialization', () => {
    const state = stepState([
      { type: 'MOVE', pieceId: 'p1-strider', to: { row: 4, col: 5 } },
    ]);
    saveActiveMatch(state, { mode: 'local' });
    expect(loadActiveMatch().status).toBe('valid');

    const raw = window.localStorage.getItem(ACTIVE_MATCH_STORAGE_KEY);
    expect(raw).toBeTruthy();
    const parsed = JSON.parse(raw!);
    expect(deserializeSave(parsed.engineSaveJson).ok).toBe(true);

    clearActiveMatch();
    expect(loadActiveMatch()).toEqual({ status: 'none' });
  });

  it('persists bounded completed match history and filters corrupted records', () => {
    // Play a quick valid Core capture game from initial setup
    const winningActions: GameAction[] = [
      { type: 'MOVE', pieceId: 'p1-strider', to: { row: 4, col: 5 } },
      { type: 'MOVE', pieceId: 'p2-guard', to: { row: 1, col: 2 } },
      { type: 'MOVE', pieceId: 'p1-jumper', to: { row: 4, col: 1 } },
      { type: 'PLAY_RULE', cardId: 'portal', tileA: { row: 3, col: 5 }, tileB: { row: 2, col: 3 } },
      { type: 'MOVE', pieceId: 'p2-strider', to: { row: 2, col: 1 } },
      { type: 'PLAY_RULE', cardId: 'nullify', targetTile: { row: 3, col: 5 } },
      { type: 'MOVE', pieceId: 'p1-core', to: { row: 6, col: 2 } },
      { type: 'MOVE', pieceId: 'p2-jumper', to: { row: 2, col: 5 } },
      { type: 'MOVE', pieceId: 'p1-strider', to: { row: 3, col: 5 } },
      { type: 'MOVE', pieceId: 'p2-lancer', to: { row: 1, col: 6 } },
      { type: 'MOVE', pieceId: 'p1-strider', to: { row: 0, col: 3 } },
    ];
    const finished = stepState(winningActions);
    expect(finished.status).toBe('FINISHED');
    expect(finished.winner).toBe('p1');

    // Trying to save an active match into history is ignored
    expect(saveCompletedMatchToHistory(createInitialState(), { mode: 'local' })).toBeNull();

    for (let i = 0; i < MAX_MATCH_HISTORY + 3; i += 1) {
      saveCompletedMatchToHistory(
        finished,
        { mode: 'vs-ai', difficulty: 'easy' },
        `2026-12-01T12:${String(i).padStart(2, '0')}:00.000Z`,
      );
    }

    const history = loadMatchHistory();
    expect(history).toHaveLength(MAX_MATCH_HISTORY);
    expect(history[0]?.actionHistory).toHaveLength(winningActions.length);

    // Inject malformed history record and verify safe filtering
    const stored = JSON.parse(window.localStorage.getItem(MATCH_HISTORY_STORAGE_KEY)!);
    stored.unshift({ bad: true });
    window.localStorage.setItem(MATCH_HISTORY_STORAGE_KEY, JSON.stringify(stored));
    expect(loadMatchHistory().length).toBe(MAX_MATCH_HISTORY);

    clearMatchHistory();
    expect(loadMatchHistory()).toEqual([]);
  });

  it('tracks challenge completions and preserves bestTurns', () => {
    expect(loadCompletedChallenges()).toEqual({});
    markChallengeCompleted('the-opening', 2, '2026-12-01T10:00:00.000Z');
    expect(loadCompletedChallenges()['the-opening']?.bestTurns).toBe(2);

    // Better turn count updates bestTurns; worse turn count does not overwrite bestTurns
    markChallengeCompleted('the-opening', 1, '2026-12-01T10:05:00.000Z');
    expect(loadCompletedChallenges()['the-opening']?.bestTurns).toBe(1);
    markChallengeCompleted('the-opening', 3, '2026-12-01T10:10:00.000Z');
    expect(loadCompletedChallenges()['the-opening']?.bestTurns).toBe(1);
    expect(window.localStorage.getItem(CHALLENGE_COMPLETION_STORAGE_KEY)).toBeTruthy();
  });
});
