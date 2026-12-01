// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../App.tsx';
import type { AIClientHandle, AISearchResult } from '../../ai/index.ts';
import { searchBestAction } from '../../ai/index.ts';
import { buildCustomState } from '../../engine/__tests__/testHelpers.ts';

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

describe('Versus Computer UI Integration', () => {
  beforeEach(() => {
    ensureLocalStorage();
  });

  afterEach(() => {
    cleanup();
  });

  it('navigates Mode Selection -> Versus Computer (Normal), locks human input while AI thinks, and executes AI turn', async () => {
    const deferredQueue: Array<() => void> = [];
    let searchCount = 0;

    const controlledClient: AIClientHandle = {
      searchBestMove(state, options) {
        searchCount += 1;
        const computed = searchBestAction(state, {
          ...options,
          maxDepth: 2,
          timeBudgetMs: 200,
        });
        return new Promise((resolve) => {
          deferredQueue.push(() => resolve(computed));
        });
      },
      cancel() {},
      dispose() {},
    };

    render(<App aiClient={controlledClient} />);

    fireEvent.click(screen.getByRole('button', { name: 'Play' }));
    fireEvent.click(screen.getByTestId('vs-ai-normal'));

    expect(screen.getByText('Vs Computer (Normal)')).toBeTruthy();
    expect(screen.getByTestId('active-player-indicator').textContent).toContain('P1 Turn');

    // Human makes move on Turn 1: p1-guard (6,4) -> (5,4)
    clickCell(6, 4);
    clickCell(5, 4);

    // Computer's turn: thinking indicator visible, human rule cards disabled, human board clicks ignored
    expect(screen.getByTestId('ai-thinking-indicator')).toBeTruthy();
    expect((screen.getByTestId('rule-card-shift') as HTMLButtonElement).disabled).toBe(true);
    clickCell(6, 3);
    expect(screen.getByTestId('cell-6-3').className).not.toContain('board-cell--selected');
    expect(searchCount).toBe(1);

    // Resolve AI actions (handles 1 move, or 1 rule edit + 1 mandatory move)
    while (deferredQueue.length > 0) {
      const flush = deferredQueue.shift()!;
      await act(async () => {
        flush();
      });
    }

    await waitFor(() => {
      expect(screen.getByTestId('active-player-indicator').textContent).toContain('P1 Turn');
    });
    expect(screen.getByTestId('turn-counter').textContent).toContain('Turn 3 · 2/80');
    expect(screen.queryByTestId('ai-thinking-indicator')).toBeNull();
  });

  it('supports AI executing a PLAY_RULE followed by its mandatory MOVE cleanly', async () => {
    const setupState = buildCustomState({
      placements: [
        { id: 'p1-core', owner: 'p1', baseArchetype: 'core', position: { row: 6, col: 3 } },
        { id: 'p1-guard', owner: 'p1', baseArchetype: 'guard', position: { row: 5, col: 4 } },
        { id: 'p2-guard', owner: 'p2', baseArchetype: 'guard', position: { row: 4, col: 3 } },
        { id: 'p2-core', owner: 'p2', baseArchetype: 'core', position: { row: 0, col: 3 } },
      ],
      activePlayer: 'p1',
      tokens: { p1: 0, p2: 2 },
    });

    render(
      <App
        initialMatchState={setupState}
        initialMatchConfig={{ mode: 'vs-ai', difficulty: 'normal' }}
      />,
    );

    // P1 moves guard (5,4)->(5,5) leaving P2 Shift->Strider->Core Capture open!
    clickCell(5, 4);
    clickCell(5, 5);

    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeTruthy();
    });
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('P2 Victory')).toBeTruthy();
    expect(screen.getByTestId('action-log-list').textContent).toContain('P2 cast Shift');
  });

  it('cancels pending AI search on Restart and ignores stale resolution', async () => {
    let cancelledCalls = 0;
    let resolveStale: ((res: AISearchResult) => void) | null = null;
    let staleRes: AISearchResult | null = null;

    const cancellableClient: AIClientHandle = {
      searchBestMove(state, options) {
        staleRes = searchBestAction(state, { ...options, maxDepth: 1 });
        return new Promise((resolve) => {
          resolveStale = resolve;
        });
      },
      cancel() {
        cancelledCalls += 1;
      },
      dispose() {},
    };

    render(
      <App
        initialScreen="match"
        initialMatchConfig={{ mode: 'vs-ai', difficulty: 'easy' }}
        aiClient={cancellableClient}
      />,
    );

    // P1 moves -> AI starts thinking
    clickCell(6, 4);
    clickCell(5, 4);
    expect(screen.getByTestId('ai-thinking-indicator')).toBeTruthy();

    // User clicks Restart and confirms while AI is still thinking
    fireEvent.click(screen.getByRole('button', { name: 'Restart' }));
    const confirmDialog = screen.getByRole('dialog');
    fireEvent.click(within(confirmDialog).getByRole('button', { name: 'Restart Match' }));

    expect(cancelledCalls).toBeGreaterThanOrEqual(1);
    expect(screen.getByTestId('turn-counter').textContent).toContain('Turn 1 · 0/80');
    expect(screen.queryByTestId('ai-thinking-indicator')).toBeNull();

    // Even if the stale promise resolves late, the restarted match stays at Turn 1 P1
    await act(async () => {
      if (staleRes) {
        resolveStale?.(staleRes);
      }
    });
    expect(screen.getByTestId('turn-counter').textContent).toContain('Turn 1 · 0/80');
    expect(screen.getByTestId('active-player-indicator').textContent).toContain('P1 Turn');
  });

  it('never invokes AI after match completion', () => {
    let searchCalls = 0;
    const spyClient: AIClientHandle = {
      searchBestMove(state, options) {
        searchCalls += 1;
        return Promise.resolve(searchBestAction(state, options));
      },
      cancel() {},
      dispose() {},
    };

    const preWin = buildCustomState({
      placements: [
        { id: 'p1-core', owner: 'p1', baseArchetype: 'core', position: { row: 6, col: 3 } },
        { id: 'p1-lancer', owner: 'p1', baseArchetype: 'lancer', position: { row: 2, col: 5 } },
        { id: 'p2-core', owner: 'p2', baseArchetype: 'core', position: { row: 0, col: 3 } },
      ],
    });

    render(
      <App
        initialMatchState={preWin}
        initialMatchConfig={{ mode: 'vs-ai', difficulty: 'normal' }}
        aiClient={spyClient}
      />,
    );

    clickCell(2, 5);
    clickCell(0, 3);
    expect(within(screen.getByRole('dialog')).getByText('P1 Victory')).toBeTruthy();
    expect(searchCalls).toBe(0);
  });
});
