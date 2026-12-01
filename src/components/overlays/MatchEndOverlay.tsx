import { useRef } from 'react';
import type { GameState } from '../../engine/index.ts';
import { useModalFocus } from '../../hooks/useModalFocus.ts';

interface MatchEndOverlayProps {
  readonly state: GameState;
  readonly onRematch: () => void;
  readonly onReturnToMenu: () => void;
  readonly onViewReplay?: () => void;
}

function getReasonDescription(state: GameState): string {
  switch (state.winReason) {
    case 'CORE_CAPTURE':
      return `${state.winner?.toUpperCase()} captured the opposing Core.`;
    case 'TURN_LIMIT_DRAW':
      return '80 completed turns reached without a Core capture.';
    case 'THREEFOLD_REPETITION':
      return 'Identical board, token, cooldown, and effect state occurred three times.';
    case 'NO_LEGAL_MOVES':
      return 'Active player has no legal moves available.';
    default:
      return 'Match concluded.';
  }
}

export function MatchEndOverlay({
  state,
  onRematch,
  onReturnToMenu,
  onViewReplay,
}: MatchEndOverlayProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  useModalFocus(state.status === 'FINISHED', panelRef);

  if (state.status !== 'FINISHED') {
    return null;
  }

  const heading = state.winner
    ? `${state.winner.toUpperCase()} Victory`
    : 'Match Draw';

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="match-end-title"
    >
      <div ref={panelRef} tabIndex={-1} className="surface-card modal-panel">
        <div
          className={`active-player-pill ${
            state.winner === 'p1'
              ? 'active-player-pill--p1'
              : state.winner === 'p2'
                ? 'active-player-pill--p2'
                : ''
          }`}
          style={{ alignSelf: 'flex-start' }}
        >
          {state.winReason}
        </div>
        <h2 id="match-end-title" style={{ margin: 0, fontSize: 26 }}>
          {heading}
        </h2>
        <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: 14 }}>
          {getReasonDescription(state)}
        </p>
        <div
          style={{
            display: 'flex',
            gap: 16,
            fontFamily: 'var(--font-mono)',
            fontSize: 12,
            color: 'var(--text-muted)',
          }}
        >
          <span>Completed Turns: {state.completedTurns}</span>
          <span>Total Actions: {state.actionHistory.length}</span>
        </div>
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onReturnToMenu}>
            Return to Menu
          </button>
          {onViewReplay && (
            <button type="button" className="btn" onClick={onViewReplay}>
              View Replay
            </button>
          )}
          <button type="button" className="btn btn-primary" onClick={onRematch}>
            Rematch
          </button>
        </div>
      </div>
    </div>
  );
}
