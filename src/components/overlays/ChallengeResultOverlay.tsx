import { useRef } from 'react';
import type { ChallengeDefinition, ChallengeProgress } from '../../challenges/index.ts';
import { useModalFocus } from '../../hooks/useModalFocus.ts';

interface ChallengeResultOverlayProps {
  readonly challenge: ChallengeDefinition | null;
  readonly progress: ChallengeProgress | null;
  readonly actionCount: number;
  readonly onRetry: () => void;
  readonly onAllChallenges: () => void;
  readonly onViewReplay?: () => void;
}

export function ChallengeResultOverlay({
  challenge,
  progress,
  actionCount,
  onRetry,
  onAllChallenges,
  onViewReplay,
}: ChallengeResultOverlayProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const isOpen = Boolean(challenge && progress && progress.status !== 'IN_PROGRESS');
  useModalFocus(isOpen, panelRef);

  if (!isOpen || !challenge || !progress) {
    return null;
  }

  const won = progress.status === 'WON';

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="challenge-result-title"
    >
      <div ref={panelRef} tabIndex={-1} className="surface-card modal-panel">
        <div
          className={`active-player-pill ${
            won ? 'active-player-pill--p1' : 'active-player-pill--p2'
          }`}
          style={{ alignSelf: 'flex-start' }}
        >
          {won ? 'Challenge Complete' : 'Challenge Failed'}
        </div>
        <h2 id="challenge-result-title" style={{ margin: 0, fontSize: 24 }}>
          {won ? `${challenge.title} — Solved!` : `${challenge.title} — Try Again`}
        </h2>
        <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: 14 }}>
          {progress.reason}
        </p>
        {won && (
          <div className="challenge-explanation-box">
            <strong>Tactical Takeaway:</strong> {challenge.explanation}
          </div>
        )}
        <div
          style={{
            display: 'flex',
            gap: 16,
            fontFamily: 'var(--font-mono)',
            fontSize: 12,
            color: 'var(--text-muted)',
          }}
        >
          <span>P1 Turns Used: {progress.playerTurnsUsed}</span>
          <span>Total Actions: {actionCount}</span>
        </div>
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onAllChallenges}>
            All Challenges
          </button>
          {onViewReplay && actionCount > 0 && (
            <button type="button" className="btn" onClick={onViewReplay}>
              View Replay
            </button>
          )}
          <button type="button" className="btn btn-primary" onClick={onRetry}>
            Retry
          </button>
        </div>
      </div>
    </div>
  );
}
