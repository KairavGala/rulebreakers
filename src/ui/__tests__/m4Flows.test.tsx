// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../App.tsx';
import { searchBestAction } from '../../ai/index.ts';
import type { AIClientHandle, AISearchResult } from '../../ai/index.ts';
import { applyAction, createInitialState, serializeState } from '../../engine/index.ts';
import {
  ACTIVE_MATCH_STORAGE_KEY,
  loadActiveMatch,
  loadCompletedChallenges,
  loadMatchHistory,
  saveActiveMatch,
  saveCompletedMatchToHistory,
} from '../../persistence/index.ts';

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

function clickCell(row: number, col: number) {
  fireEvent.click(screen.getByTestId(`cell-${row}-${col}`));
}

function createImmediateAiClient(): AIClientHandle {
  return {
    searchBestMove(state, options) {
      return Promise.resolve(searchBestAction(state, options));
    },
    cancel() {},
    dispose() {},
  };
}

describe('Rulebreakers M4 UI Flows: Persistence, Replay & Challenges', () => {
  beforeEach(() => {
    ensureLocalStorage();
  });

  afterEach(() => {
    cleanup();
  });

  it('auto-saves a local match, shows Continue Match after remount, and resumes with full state and Action Log', () => {
    const firstRender = render(<App />);

    fireEvent.click(screen.getByRole('button', { name: 'Play' }));
    fireEvent.click(screen.getByRole('button', { name: /Local Two Player/i }));

    // P1 moves p1-strider (6,5) -> (4,5)
    clickCell(6, 5);
    clickCell(4, 5);

    expect(screen.getByTestId('turn-counter').textContent).toContain('Turn 2');
    expect(loadActiveMatch().status).toBe('valid');

    firstRender.unmount();

    // Simulate page reload
    render(<App />);
    const banner = screen.getByTestId('saved-match-banner');
    expect(banner.textContent).toContain('Unfinished Match Available');
    expect(banner.textContent).toContain('Local Two Player');
    expect(banner.textContent).toContain('Turn 2');

    fireEvent.click(screen.getByRole('button', { name: 'Continue Match' }));

    expect(screen.getByTestId('turn-counter').textContent).toContain('Turn 2');
    expect(screen.getByTestId('active-player-indicator').textContent).toContain('P2 Turn');
    expect(screen.getByTestId('cell-4-5').getAttribute('aria-label')).toContain('P1 strider');
    expect(screen.getByTestId('action-log-list').textContent).toContain('P1 moved P1 Strider');
  });

  it('resumes a saved vs-ai match on P2 turn cleanly and triggers AI move without corruption', async () => {
    const afterP1 = applyAction(createInitialState(), {
      type: 'MOVE',
      pieceId: 'p1-strider',
      to: { row: 4, col: 5 },
    });
    if (!afterP1.ok) throw new Error('Setup failed');

    saveActiveMatch(afterP1.state, { mode: 'vs-ai', difficulty: 'easy' });

    const aiClient = createImmediateAiClient();
    render(<App aiClient={aiClient} />);

    expect(screen.getByTestId('saved-match-banner').textContent).toContain('Vs Computer (Easy)');
    fireEvent.click(screen.getByRole('button', { name: 'Continue Match' }));

    await waitFor(() => {
      expect(screen.getByTestId('turn-counter').textContent).toContain('Turn 3');
    });
    expect(screen.getByTestId('active-player-indicator').textContent).toContain('P1 Turn');
  });

  it('confirms before abandoning a saved match and clears corrupted saves safely', () => {
    const afterP1 = applyAction(createInitialState(), {
      type: 'MOVE',
      pieceId: 'p1-strider',
      to: { row: 4, col: 5 },
    });
    if (!afterP1.ok) throw new Error('Setup failed');
    saveActiveMatch(afterP1.state, { mode: 'local' });

    const { unmount } = render(<App />);

    // Cancel abandon keeps saved match
    fireEvent.click(screen.getByRole('button', { name: 'Abandon' }));
    const cancelDialog = screen.getByRole('dialog');
    fireEvent.click(within(cancelDialog).getByRole('button', { name: 'Keep Playing' }));
    expect(loadActiveMatch().status).toBe('valid');

    // Confirm abandon clears saved match
    fireEvent.click(screen.getByRole('button', { name: 'Abandon' }));
    const confirmDialog = screen.getByRole('dialog');
    fireEvent.click(within(confirmDialog).getByRole('button', { name: 'Abandon Match' }));
    expect(loadActiveMatch().status).toBe('none');
    expect(screen.queryByTestId('saved-match-banner')).toBeNull();
    unmount();

    // Corrupted save handling
    window.localStorage.setItem(ACTIVE_MATCH_STORAGE_KEY, '{corrupt-save');
    render(<App />);
    expect(screen.getByTestId('corrupted-save-banner')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Clear Corrupt Save' }));
    expect(screen.queryByTestId('corrupted-save-banner')).toBeNull();
    expect(loadActiveMatch().status).toBe('none');
  });

  it('asks for confirmation before starting a fresh match when an unfinished match is saved', () => {
    const afterP1 = applyAction(createInitialState(), {
      type: 'MOVE',
      pieceId: 'p1-strider',
      to: { row: 4, col: 5 },
    });
    if (!afterP1.ok) throw new Error('Setup failed');
    saveActiveMatch(afterP1.state, { mode: 'local' });

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'New Match' }));
    fireEvent.click(screen.getByRole('button', { name: /Local Two Player/i }));

    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('Replace Saved Match?');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Start New Match' }));

    expect(screen.getByTestId('turn-counter').textContent).toContain('Turn 1');
    expect(loadActiveMatch().status).toBe('none');
  });

  it('records completed match into Recent Replays and supports full interactive Replay timeline controls', () => {
    // Prepare a real completed game via engine actions
    const actions = [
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
    ] as const;

    let current = createInitialState();
    for (const action of actions) {
      const res = applyAction(current, action);
      if (!res.ok) throw new Error('Replay fixture step failed');
      current = res.state;
    }
    saveCompletedMatchToHistory(current, { mode: 'local' }, '2026-12-01T11:00:00.000Z');
    expect(loadMatchHistory()).toHaveLength(1);

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'View Replay' }));

    const counter = screen.getByTestId('replay-action-counter');
    expect(counter.textContent).toContain(`Action 0 / ${actions.length}`);
    expect(screen.getByTestId('replay-step-summary').textContent).toBe(
      'Match initialized on 7×7 board.',
    );

    // Step Next twice
    fireEvent.click(screen.getByRole('button', { name: 'Next action' }));
    expect(counter.textContent).toContain(`Action 1 / ${actions.length}`);
    expect(screen.getByTestId('cell-4-5').getAttribute('aria-label')).toContain('P1 strider');

    // Jump to Portal action (#4) via timeline list / slider
    const slider = screen.getByRole('slider');
    fireEvent.change(slider, { target: { value: '4' } });
    expect(counter.textContent).toContain(`Action 4 / ${actions.length}`);
    expect(screen.getByTestId('replay-step-summary').textContent).toContain('opened Portal');

    // Jump to End
    fireEvent.click(screen.getByRole('button', { name: 'End of match' }));
    expect(counter.textContent).toContain(`Action ${actions.length} / ${actions.length}`);
    expect(screen.getByTestId('replay-step-summary').textContent).toContain('D5 (2,3) → D7 (0,3)');
    expect(screen.getByTestId('replay-step-details').textContent).toContain(
      'P1 wins by Core Capture',
    );

    // Step Prev and Keyboard ArrowLeft
    fireEvent.click(screen.getByRole('button', { name: 'Previous action' }));
    expect(counter.textContent).toContain(`Action ${actions.length - 1} / ${actions.length}`);
    fireEvent.keyDown(window, { key: 'Home' });
    expect(counter.textContent).toContain(`Action 0 / ${actions.length}`);
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(counter.textContent).toContain(`Action 1 / ${actions.length}`);

    // Back to Menu
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('heading', { name: 'Rulebreakers' })).toBeTruthy();
  });

  it('supports Challenges end-to-end: solve Challenge 2 with Shift, persist completion, and preserve saved matches', async () => {
    // Also place an active saved match in storage to verify Challenges never clobber it!
    const savedBefore = applyAction(createInitialState(), {
      type: 'MOVE',
      pieceId: 'p1-strider',
      to: { row: 4, col: 5 },
    });
    if (!savedBefore.ok) throw new Error('Setup failed');
    saveActiveMatch(savedBefore.state, { mode: 'local' });

    const aiClient = createImmediateAiClient();
    render(<App aiClient={aiClient} />);

    fireEvent.click(screen.getByRole('button', { name: 'Challenges' }));
    expect(screen.getByText('0 / 3 Solved')).toBeTruthy();

    fireEvent.click(screen.getByTestId('start-challenge-rewrite-the-battlefield'));
    expect(screen.getByText('Rewrite the Battlefield')).toBeTruthy();
    expect(screen.getByText('Turns Left: 1')).toBeTruthy();

    // Toggle Hint
    fireEvent.click(screen.getByRole('button', { name: 'Show Hint' }));
    expect(screen.getByTestId('challenge-hint').textContent).toContain('Shift');

    // Cast Shift on p1-guard (4,3) -> jumper, then leap onto p2-core (2,2)
    fireEvent.click(screen.getByTestId('rule-card-shift'));
    clickCell(4, 3);
    fireEvent.click(screen.getByTestId('shift-archetype-jumper'));
    fireEvent.click(screen.getByRole('button', { name: /Confirm Shift/i }));

    clickCell(4, 3);
    clickCell(2, 2);

    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('Rewrite the Battlefield — Solved!');
    expect(loadCompletedChallenges()['rewrite-the-battlefield']?.bestTurns).toBe(1);

    // Saved unfinished local match must remain intact!
    expect(loadActiveMatch().status).toBe('valid');

    // Return to All Challenges and verify solved badge
    fireEvent.click(within(dialog).getByRole('button', { name: 'All Challenges' }));
    expect(screen.getByText('1 / 3 Solved')).toBeTruthy();
    expect(screen.getByTestId('challenge-card-rewrite-the-battlefield').textContent).toContain(
      'Solved (1T)',
    );
  });

  it('verifies Challenge 3 (The Portal Gambit) end-to-end: Portal warp, Core capture, failure & Retry', async () => {
    const aiClient = createImmediateAiClient();
    render(<App aiClient={aiClient} />);

    fireEvent.click(screen.getByRole('button', { name: 'Challenges' }));
    fireEvent.click(screen.getByTestId('start-challenge-the-portal-gambit'));
    expect(screen.getByText('The Portal Gambit')).toBeTruthy();
    expect(screen.getByText('Turns Left: 2')).toBeTruthy();

    // First verify failure & Retry reset: waste 2 turns moving Core back and forth
    clickCell(6, 3);
    clickCell(5, 3);
    await waitFor(() => {
      expect(screen.getByText('Turns Left: 1')).toBeTruthy();
    });
    clickCell(5, 3);
    clickCell(6, 3);

    const failDialog = await screen.findByRole('dialog');
    expect(failDialog.textContent).toContain('The Portal Gambit — Try Again');
    fireEvent.click(within(failDialog).getByRole('button', { name: 'Retry' }));
    expect(screen.getByText('Turns Left: 2')).toBeTruthy();
    expect(screen.getByTestId('cell-5-0').getAttribute('aria-label')).toContain('P1 strider');

    // Now execute the intended Portal Gambit solution
    fireEvent.click(screen.getByTestId('rule-card-portal'));
    clickCell(4, 0);
    clickCell(2, 6);
    fireEvent.click(screen.getByRole('button', { name: /Confirm Portal/i }));

    // Step Strider from (5,0) into (4,0) -> teleports to (2,6)
    clickCell(5, 0);
    clickCell(4, 0);

    await waitFor(() => {
      expect(screen.getByTestId('cell-2-6').getAttribute('aria-label')).toContain('P1 strider');
      expect(screen.getByTestId('turn-counter').textContent).toContain('Turn 3');
    });

    // Capture P2 Core using whichever attacker threatens its chosen escape square
    const candidateAttackers = [
      { from: [2, 6] as const },
      { from: [2, 3] as const },
      { from: [0, 3] as const },
    ];
    for (const { from } of candidateAttackers) {
      clickCell(from[0], from[1]);
      for (const target of [
        [0, 5],
        [1, 5],
        [1, 6],
      ] as const) {
        const cell = screen.getByTestId(`cell-${target[0]}-${target[1]}`);
        if (cell.getAttribute('aria-label')?.includes('P2 core')) {
          fireEvent.click(cell);
        }
      }
    }

    const winDialog = await screen.findByRole('dialog');
    expect(winDialog.textContent).toContain('The Portal Gambit — Solved!');
    expect(loadCompletedChallenges()['the-portal-gambit']?.bestTurns).toBe(2);
  });

  it('verifies AI-turn restoration executes exactly once on Continue, ignores stale worker resolves on Leave/Abandon, and executes zero AI calls in Replay', async () => {
    let searchCalls = 0;
    let cancelCalls = 0;
    const pendingResolvers: Array<(res: AISearchResult) => void> = [];

    const countingDeferredClient: AIClientHandle = {
      searchBestMove(_state, _options) {
        searchCalls += 1;
        return new Promise<AISearchResult>((resolve) => {
          pendingResolvers.push(resolve);
        });
      },
      cancel() {
        cancelCalls += 1;
      },
      dispose() {},
    };

    const afterP1 = applyAction(createInitialState(), {
      type: 'MOVE',
      pieceId: 'p1-strider',
      to: { row: 4, col: 5 },
    });
    if (!afterP1.ok) throw new Error('Setup failed');
    saveActiveMatch(afterP1.state, { mode: 'vs-ai', difficulty: 'normal' });

    const firstMount = render(<App aiClient={countingDeferredClient} />);

    // Toggling Settings while still on Landing must NOT trigger AI search in the background
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    const settingsModal = screen.getByRole('dialog');
    fireEvent.click(within(settingsModal).getByRole('button', { name: 'Done' }));
    expect(searchCalls).toBe(0);

    // Click Continue Match -> AI starts thinking once
    fireEvent.click(screen.getByRole('button', { name: 'Continue Match' }));
    expect(searchCalls).toBe(1);
    expect(screen.getByTestId('active-player-indicator').textContent).toContain('Computer Turn');
    expect(screen.getByTestId('turn-phase-label').textContent).toContain('Phase: Computer Turn');

    // Leave to Main Menu while AI worker request is still in-flight
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    const leaveDialog = screen.getByRole('dialog');
    fireEvent.click(within(leaveDialog).getByRole('button', { name: 'Main Menu' }));
    expect(cancelCalls).toBeGreaterThanOrEqual(1);

    // Stale worker resolves after leaving -> must NOT mutate state or turn counter!
    const staleAction = searchBestAction(afterP1.state, {
      difficulty: 'normal',
      maxDepth: 2,
      timeBudgetMs: 200,
      maxNodes: 1500,
    });
    await act(async () => {
      pendingResolvers[0]?.(staleAction);
    });
    expect(loadActiveMatch().status).toBe('valid');
    if (loadActiveMatch().status === 'valid') {
      const saved = loadActiveMatch();
      if (saved.status === 'valid') {
        expect(saved.match.state.turnNumber).toBe(2);
        expect(saved.match.state.actionHistory).toHaveLength(1);
      }
    }

    firstMount.unmount();

    // Fresh reload with immediate AI client: Continue resumes P2 turn cleanly with 1 search per AI phase (never duplicate)
    let secondCalls = 0;
    const searchedHistoryLengths: number[] = [];
    const immediateSpyClient: AIClientHandle = {
      searchBestMove(state, options) {
        secondCalls += 1;
        searchedHistoryLengths.push(state.actionHistory.length);
        return Promise.resolve(searchBestAction(state, options));
      },
      cancel() {},
      dispose() {},
    };
    render(<App aiClient={immediateSpyClient} />);
    fireEvent.click(screen.getByRole('button', { name: 'Continue Match' }));

    await waitFor(() => {
      expect(screen.getByTestId('turn-counter').textContent).toContain('Turn 3');
    });
    expect(new Set(searchedHistoryLengths).size).toBe(secondCalls);
    const resumedSaved = loadActiveMatch();
    expect(resumedSaved.status).toBe('valid');
    if (resumedSaved.status === 'valid') {
      expect(resumedSaved.match.state.actionHistory.length).toBe(1 + secondCalls);
    }
    expect(screen.getByTestId('active-player-indicator').textContent).toContain('P1 Turn');

    // Also save a finished vs-ai match into history and open Replay -> verify ZERO AI calls during Replay
    const winningActions = [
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
    ] as const;
    let finishedState = createInitialState();
    for (const actItem of winningActions) {
      const r = applyAction(finishedState, actItem);
      if (!r.ok) throw new Error('Replay seed failed');
      finishedState = r.state;
    }
    const serializedBefore = serializeState(finishedState);
    saveCompletedMatchToHistory(finishedState, { mode: 'vs-ai', difficulty: 'normal' });

    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    const menuConfirm = screen.getByRole('dialog');
    fireEvent.click(within(menuConfirm).getByRole('button', { name: 'Main Menu' }));

    const aiCallsBeforeReplay = secondCalls;
    fireEvent.click(screen.getByRole('button', { name: 'View Replay' }));
    fireEvent.click(screen.getByRole('button', { name: 'End of match' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start of match' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next action' }));
    expect(secondCalls).toBe(aiCallsBeforeReplay);
    expect(loadMatchHistory()[0]?.actionHistory).toHaveLength(winningActions.length);
    expect(serializeState(finishedState)).toBe(serializedBefore);
  });
});
