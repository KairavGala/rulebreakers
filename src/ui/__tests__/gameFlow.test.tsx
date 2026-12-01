// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../App.tsx';
import { buildCustomState } from '../../engine/__tests__/testHelpers.ts';
import { SETTINGS_STORAGE_KEY } from '../../hooks/useSettings.ts';

function clickCell(row: number, col: number) {
  fireEvent.click(screen.getByTestId(`cell-${row}-${col}`));
}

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

describe('Rulebreakers M2 Playable UI Flows', () => {
  beforeEach(() => {
    ensureLocalStorage();
  });

  afterEach(() => {
    cleanup();
  });

  it('1 & 2: navigates from Landing screen through Mode Selection to a fresh Local Two Player match', () => {
    render(<App />);

    expect(screen.getByRole('heading', { name: /Rulebreakers/i })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Play' }));

    expect(screen.getByRole('heading', { name: /Select Mode/i })).toBeTruthy();
    const vsEasyBtn = screen.getByTestId('vs-ai-easy') as HTMLButtonElement;
    const vsNormalBtn = screen.getByTestId('vs-ai-normal') as HTMLButtonElement;
    const challengesBtn = screen.getByRole('button', { name: /Challenges/i });
    expect(vsEasyBtn.disabled).toBe(false);
    expect(vsNormalBtn.disabled).toBe(false);
    expect((challengesBtn as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: /Local Two Player/i }));

    expect(screen.getByRole('grid', { name: /Rulebreakers 7 by 7 board/i })).toBeTruthy();
    expect(screen.getAllByRole('gridcell')).toHaveLength(49);
    expect(screen.getByTestId('active-player-indicator').textContent).toContain('P1 Turn');
    expect(screen.getByTestId('turn-counter').textContent).toContain('Turn 1');
    expect(screen.getByTestId('player-hud-p1').textContent).toContain('2/5');
    expect(screen.getByTestId('player-hud-p2').textContent).toContain('2/5');
  });

  it('3 & 4: selects a piece, highlights engine legal moves, and executes a legal move', () => {
    render(<App initialScreen="match" />);

    // Select p1-guard at (6, 4)
    clickCell(6, 4);
    expect(screen.getByTestId('cell-6-4').className).toContain('board-cell--selected');
    // (5, 4) is empty -> legal move highlight; (5, 3) is NOT legal for guard
    expect(screen.getByTestId('cell-5-4').className).toContain('board-cell--legal');
    expect(screen.getByTestId('cell-5-3').className).not.toContain('board-cell--legal');

    // Execute legal move to (5, 4)
    clickCell(5, 4);

    // P1 completed non-winning turn: P1 gains +1 token (2->3), P2 stays at opening 2 tokens
    expect(screen.getByTestId('active-player-indicator').textContent).toContain('P2 Turn');
    expect(screen.getByTestId('turn-counter').textContent).toContain('Turn 2 · 1/80');
    expect(screen.getByTestId('player-hud-p1').textContent).toContain('3/5');
    expect(screen.getByTestId('player-hud-p2').textContent).toContain('2/5');
    expect(screen.getByTestId('action-log-list').textContent).toContain('P1 moved P1 Guard');
  });

  it('5, 6, 7 & 8: supports rule card selection, cancellation, confirmation, token/cooldown updates, and Shift movement', () => {
    render(<App initialScreen="match" />);

    // Select Shift, then Cancel without spending tokens
    fireEvent.click(screen.getByTestId('rule-card-shift'));
    expect(screen.getByTestId('rule-targeting-panel')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByTestId('rule-targeting-panel')).toBeNull();
    expect(screen.getByTestId('player-hud-p1').textContent).toContain('2/5');

    // Select Swap, pick p1-guard (6,4) and p1-lancer (6,1), confirm
    fireEvent.click(screen.getByTestId('rule-card-swap'));
    expect(screen.getByTestId('cell-6-4').className).toContain('board-cell--rule-target');
    expect(screen.getByTestId('cell-6-3').className).not.toContain('board-cell--rule-target'); // Core ineligible

    clickCell(6, 4);
    clickCell(6, 1);
    expect(screen.getByTestId('rule-targeting-panel').textContent).toContain('Preview: p1-guard gains lancer');
    fireEvent.click(screen.getByRole('button', { name: /Confirm Swap/i }));

    // Tokens deducted (2->0), cooldown set (2T), rule phase committed, active effect shown
    expect(screen.getByTestId('player-hud-p1').textContent).toContain('0/5');
    expect(screen.getByTestId('cd-p1-swap').textContent).toContain('2T');
    expect(screen.getByTestId('turn-phase-label').textContent).toContain('Move Phase (Rule Used)');
    expect(screen.getByTestId('active-effects-list').textContent).toContain('Swap: p1-guard ⇄ p1-lancer');
    expect((screen.getByTestId('rule-card-shift') as HTMLButtonElement).disabled).toBe(true);

    // Move p1-guard (now lancer) diagonally from (6,4) to (4,2)
    clickCell(6, 4);
    expect(screen.getByTestId('cell-4-2').className).toContain('board-cell--legal');
    clickCell(4, 2);

    // End of T1: P1 gains +1 token (0->1), Swap cooldown did NOT decrement on creation turn (still 2T)
    expect(screen.getByTestId('player-hud-p1').textContent).toContain('1/5');
    expect(screen.getByTestId('cd-p1-swap').textContent).toContain('2T');

    // Complete T2 (P2 moves p2-guard (0,2)->(1,2)) and T3 (P1 moves p1-guard (4,2)->(3,1))
    clickCell(0, 2);
    clickCell(1, 2);
    clickCell(4, 2);
    clickCell(3, 1);
    // End of T3 (1st complete owner turn after T1): Swap cooldown ticks 2T -> 1T
    expect(screen.getByTestId('cd-p1-swap').textContent).toContain('1T');

    // Complete T4 (P2 moves p2-core (0,3)->(0,2)) and T5 (P1 moves p1-core (6,3)->(5,3))
    clickCell(0, 3);
    clickCell(0, 2);
    clickCell(6, 3);
    clickCell(5, 3);
    // End of T5 (2nd complete owner turn after T1): Swap cooldown ticks 1T -> OK
    expect(screen.getByTestId('cd-p1-swap').textContent).toContain('OK');
  });

  it('9: supports Portal targeting, renders endpoint indicators & SVG link, and teleports on entry', () => {
    render(<App initialScreen="match" />);

    // T1 (P1): move p1-strider (6,5) -> (4,5) (P1 ends with 3 tokens)
    clickCell(6, 5);
    clickCell(4, 5);
    // T2 (P2): move p2-guard (0,2) -> (1,2) (P2 ends with 3 tokens)
    clickCell(0, 2);
    clickCell(1, 2);

    // T3 (P1, 3 tokens): Select Portal, target (3,5) and (2,3) (both empty, non-Core-adjacent)
    fireEvent.click(screen.getByTestId('rule-card-portal'));
    // (5,3) is adjacent to P1 Core (6,3) -> must NOT be eligible
    expect(screen.getByTestId('cell-5-3').className).not.toContain('board-cell--rule-target');
    expect(screen.getByTestId('cell-3-5').className).toContain('board-cell--rule-target');

    clickCell(3, 5);
    clickCell(2, 3);
    fireEvent.click(screen.getByRole('button', { name: /Confirm Portal/i }));

    expect(screen.getByTestId('cell-3-5').className).toContain('board-cell--portal');
    expect(screen.getByTestId('cell-2-3').className).toContain('board-cell--portal');
    expect(document.querySelectorAll('.portal-link-line')).toHaveLength(1);

    // Move p1-strider (4,5) -> (3,5) -> teleports to (2,3)!
    clickCell(4, 5);
    clickCell(3, 5);

    expect(screen.getByTestId('cell-2-3').getAttribute('aria-label')).toContain('P1 strider');
    expect(screen.getByTestId('cell-3-5').getAttribute('aria-label')).toContain('empty');
    expect(screen.getByTestId('action-log-list').textContent).toContain('Portal warp');
  });

  it('10 & 11: displays Victory overlay on Core capture and handles Rematch and Restart confirmation', () => {
    const preWinState = buildCustomState({
      placements: [
        { id: 'p1-core', owner: 'p1', baseArchetype: 'core', position: { row: 6, col: 3 } },
        { id: 'p1-lancer', owner: 'p1', baseArchetype: 'lancer', position: { row: 2, col: 5 } },
        { id: 'p2-core', owner: 'p2', baseArchetype: 'core', position: { row: 0, col: 3 } },
      ],
    });

    render(<App initialMatchState={preWinState} />);

    // Capture opposing Core at (0,3)
    clickCell(2, 5);
    expect(screen.getByTestId('cell-0-3').className).toContain('board-cell--capture');
    clickCell(0, 3);

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('P1 Victory')).toBeTruthy();
    expect(within(dialog).getByText(/captured the opposing Core/i)).toBeTruthy();

    // Rematch resets to a fresh standard starting board
    fireEvent.click(within(dialog).getByRole('button', { name: 'Rematch' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByTestId('turn-counter').textContent).toContain('Turn 1');
    expect(screen.getByTestId('cell-6-4').getAttribute('aria-label')).toContain('P1 guard');

    // Make a move so Restart prompts confirmation
    clickCell(6, 4);
    clickCell(5, 4);
    fireEvent.click(screen.getByRole('button', { name: 'Restart' }));
    const confirmDialog = screen.getByRole('dialog');
    expect(within(confirmDialog).getByText(/Restart Match\?/i)).toBeTruthy();
    fireEvent.click(within(confirmDialog).getByRole('button', { name: 'Restart Match' }));
    expect(screen.getByTestId('turn-counter').textContent).toContain('Turn 1');
    expect(screen.getByTestId('player-hud-p1').textContent).toContain('2/5');
  });

  it('12: persists sound, volume, and reduced-motion settings to localStorage across mounts', () => {
    const first = render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));

    const soundCheckbox = screen.getByLabelText(/Sound Effects/i) as HTMLInputElement;
    const motionCheckbox = screen.getByLabelText(/Reduced Motion/i) as HTMLInputElement;
    const volumeSlider = screen.getByLabelText(/Volume/i) as HTMLInputElement;

    fireEvent.change(volumeSlider, { target: { value: '25' } });
    fireEvent.click(soundCheckbox);
    fireEvent.click(motionCheckbox);
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));

    const stored = JSON.parse(window.localStorage.getItem(SETTINGS_STORAGE_KEY) ?? '{}') as {
      soundEnabled: boolean;
      volume: number;
      reducedMotion: boolean;
    };
    expect(stored.soundEnabled).toBe(false);
    expect(stored.volume).toBe(0.25);
    expect(stored.reducedMotion).toBe(true);

    first.unmount();

    const { container } = render(<App />);
    expect(
      container.querySelector('.app-shell')?.getAttribute('data-reduced-motion'),
    ).toBe('true');

    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    expect((screen.getByLabelText(/Sound Effects/i) as HTMLInputElement).checked).toBe(false);
    expect((screen.getByLabelText(/Reduced Motion/i) as HTMLInputElement).checked).toBe(true);
  });

  it('navigates Tutorial steps and returns cleanly', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'How to Play' }));
    expect(screen.getByText('1. Board & Pieces')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('2. Movement & Captures')).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: '6' }));
    expect(screen.getByText('6. Winning & Draws')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Start Local Match' }));
    expect(screen.getByRole('grid', { name: /Rulebreakers 7 by 7 board/i })).toBeTruthy();
  });

  it('supports Shift archetype preview/confirm, Nullify portal suppression, and keyboard board navigation', () => {
    render(<App initialScreen="match" />);

    // T1 (P1): Shift p1-guard (6,4) -> jumper, confirm, then jump to (4,3)
    fireEvent.click(screen.getByTestId('rule-card-shift'));
    clickCell(6, 4);
    fireEvent.click(screen.getByTestId('shift-archetype-jumper'));
    fireEvent.click(screen.getByRole('button', { name: /Confirm Shift/i }));

    expect(screen.getByTestId('cell-6-4').getAttribute('aria-label')).toContain('modified from guard');
    clickCell(6, 4);
    expect(screen.getByTestId('cell-4-3').className).toContain('board-cell--legal');
    clickCell(4, 3);

    // T2 (P2): move p2-guard (0,2)->(1,2); T3 (P1): move p1-core (6,3)->(5,3)
    clickCell(0, 2);
    clickCell(1, 2);
    clickCell(6, 3);
    clickCell(5, 3);

    // T4 (P2, 3 tok): Place Portal (3,1)<->(3,5) and move p2-strider (0,1)->(2,1)
    fireEvent.click(screen.getByTestId('rule-card-portal'));
    clickCell(3, 1);
    clickCell(3, 5);
    fireEvent.click(screen.getByRole('button', { name: /Confirm Portal/i }));
    clickCell(0, 1);
    clickCell(2, 1);

    // T5 (P1, 2 tok): Nullify the portal at (3,5), confirm, verify suppressed badge & SVG state
    fireEvent.click(screen.getByTestId('rule-card-nullify'));
    clickCell(3, 5);
    expect(screen.getByTestId('rule-targeting-panel').textContent).toContain('P2, 2R left');
    fireEvent.click(screen.getByRole('button', { name: /Confirm Nullify/i }));

    expect(screen.getByTestId('cell-3-1').className).toContain('board-cell--portal-suppressed');
    expect(screen.getByTestId('cell-3-5').className).toContain('board-cell--portal-suppressed');
    expect(document.querySelectorAll('.portal-link-line--suppressed')).toHaveLength(1);

    // Keyboard arrow navigation across board cells
    const startCell = screen.getByTestId('cell-6-3');
    startCell.focus();
    fireEvent.keyDown(startCell, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(screen.getByTestId('cell-6-4'));
    fireEvent.keyDown(screen.getByTestId('cell-6-4'), { key: 'ArrowUp' });
    expect(document.activeElement).toBe(screen.getByTestId('cell-5-4'));
  });

  it('hardens modal focus/Escape handling, tutorial return-to-match, and rapid double-click deduplication', () => {
    render(<App initialScreen="match" />);

    // Rapid double-click on a legal move destination does not duplicate ActionLog entries
    clickCell(6, 4);
    const destCell = screen.getByTestId('cell-5-4');
    fireEvent.click(destCell);
    fireEvent.click(destCell);
    expect(screen.getByTestId('action-log-list').children).toHaveLength(1);
    expect(screen.getByTestId('turn-counter').textContent).toContain('Turn 2 · 1/80');

    // Rules from Match opens Tutorial with "Back to Match" and preserves active match
    fireEvent.click(screen.getByRole('button', { name: 'Rules' }));
    expect(screen.getByRole('button', { name: 'Back to Match' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back to Match' }));
    expect(screen.getByTestId('turn-counter').textContent).toContain('Turn 2 · 1/80');

    // Settings modal moves focus inside dialog, traps Tab, closes on Escape, and restores focus
    const settingsTrigger = screen.getByRole('button', { name: 'Settings' });
    settingsTrigger.focus();
    fireEvent.click(settingsTrigger);
    const dialog = screen.getByRole('dialog');
    expect(dialog.contains(document.activeElement)).toBe(true);

    // Escape closes Settings and restores focus to trigger
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(settingsTrigger);
  });
});
