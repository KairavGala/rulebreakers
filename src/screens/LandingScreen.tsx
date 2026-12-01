import { useState } from 'react';
import { ConfirmDialog } from '../components/overlays/ConfirmDialog.tsx';
import type {
  CompletedMatchRecord,
  LoadActiveMatchResult,
  ResumableMatchConfig,
} from '../persistence/index.ts';

interface LandingScreenProps {
  readonly savedMatchResult: LoadActiveMatchResult;
  readonly matchHistory: readonly CompletedMatchRecord[];
  readonly onPlay: () => void;
  readonly onContinueMatch: () => void;
  readonly onAbandonSavedMatch: () => void;
  readonly onDismissCorruptedSave: () => void;
  readonly onChallenges: () => void;
  readonly onViewReplay: (record: CompletedMatchRecord) => void;
  readonly onHowToPlay: () => void;
  readonly onOpenSettings: () => void;
}

function formatModeLabel(config: ResumableMatchConfig): string {
  return config.mode === 'vs-ai'
    ? `Vs Computer (${config.difficulty === 'easy' ? 'Easy' : 'Normal'})`
    : 'Local Two Player';
}

function formatTimestamp(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return iso;
  }
  return parsed.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatOutcomeLabel(record: CompletedMatchRecord): string {
  if (record.winner) {
    return `${record.winner.toUpperCase()} Win`;
  }
  return 'Draw';
}

export function LandingScreen({
  savedMatchResult,
  matchHistory,
  onPlay,
  onContinueMatch,
  onAbandonSavedMatch,
  onDismissCorruptedSave,
  onChallenges,
  onViewReplay,
  onHowToPlay,
  onOpenSettings,
}: LandingScreenProps) {
  const [confirmAbandonOpen, setConfirmAbandonOpen] = useState(false);

  return (
    <main className="center-screen">
      <section className="surface-card landing-card" aria-label="Rulebreakers Main Menu">
        <svg viewBox="0 0 64 64" className="brand-mark" aria-hidden="true">
          <rect
            x="6"
            y="6"
            width="52"
            height="52"
            rx="12"
            fill="#241911"
            stroke="#c59b52"
            strokeWidth="2"
          />
          <rect
            x="10"
            y="10"
            width="44"
            height="44"
            rx="8"
            fill="none"
            stroke="rgba(223, 184, 111, 0.32)"
            strokeWidth="1"
          />
          {/* Subtle 2x2 chess inlay background */}
          <rect x="14" y="14" width="18" height="18" fill="rgba(232, 216, 188, 0.08)" />
          <rect x="32" y="32" width="18" height="18" fill="rgba(232, 216, 188, 0.08)" />
          {/* Handcrafted King Crest */}
          <path
            d="M30 14 H34 V17 H37.5 V20.5 H34 V23.5 H30 V20.5 H26.5 V17 H30 Z"
            fill="#dfb86f"
          />
          <path
            d="M23 33 C21.5 28 24.5 24.5 32 24.5 C39.5 24.5 42.5 28 41 33 L39.5 42.5 H24.5 Z"
            fill="#e9d6b2"
            stroke="#5b3b22"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path
            d="M19.5 49 C19.5 45.5 22 44 24.5 43 H39.5 C42 44 44.5 45.5 44.5 49 Z"
            fill="#c59b52"
            stroke="#5b3b22"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        </svg>

        <div>
          <h1 className="landing-title">Rulebreakers</h1>
          <p className="landing-tagline">
            A handcrafted 7×7 strategy chess game where players spend brass tokens to rewrite piece
            movement and link space mid-match.
          </p>
        </div>

        {savedMatchResult.status === 'valid' && (
          <div className="saved-match-banner" data-testid="saved-match-banner">
            <div className="saved-match-info">
              <div className="saved-match-heading">Unfinished Match Available</div>
              <div className="saved-match-meta">
                <span>{formatModeLabel(savedMatchResult.match.matchConfig)}</span>
                <span>Turn {savedMatchResult.match.state.turnNumber}</span>
                <span>{savedMatchResult.match.state.activePlayer.toUpperCase()} to act</span>
                <span>Saved {formatTimestamp(savedMatchResult.match.savedAt)}</span>
              </div>
            </div>
            <div className="saved-match-actions">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={onContinueMatch}
              >
                Continue Match
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setConfirmAbandonOpen(true)}
              >
                Abandon
              </button>
            </div>
          </div>
        )}

        {savedMatchResult.status === 'corrupted' && (
          <div className="error-banner corrupted-save-banner" role="alert" data-testid="corrupted-save-banner">
            <div>
              <strong>Saved match data could not be loaded.</strong>{' '}
              <span>{savedMatchResult.error}</span>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={onDismissCorruptedSave}
            >
              Clear Corrupt Save
            </button>
          </div>
        )}

        <div className="landing-actions">
          <button type="button" className="btn btn-primary" onClick={onPlay}>
            {savedMatchResult.status === 'valid' ? 'New Match' : 'Play'}
          </button>
          <button type="button" className="btn" onClick={onChallenges}>
            Challenges
          </button>
          <button type="button" className="btn" onClick={onHowToPlay}>
            How to Play
          </button>
          <button type="button" className="btn" onClick={onOpenSettings}>
            Settings
          </button>
        </div>

        {matchHistory.length > 0 && (
          <section className="recent-replays-section" aria-label="Recent Replays">
            <div className="panel-title">Recent Replays</div>
            <div className="recent-replays-list">
              {matchHistory.slice(0, 5).map((record) => (
                <div key={record.id} className="recent-replay-item">
                  <div className="recent-replay-meta">
                    <strong>{formatOutcomeLabel(record)}</strong>
                    <span>
                      {formatModeLabel(record.matchConfig)} · {record.completedTurns} turns ·{' '}
                      {record.actionHistory.length} actions · {formatTimestamp(record.completedAt)}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onViewReplay(record)}
                  >
                    View Replay
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}
      </section>

      <ConfirmDialog
        isOpen={confirmAbandonOpen}
        title="Abandon Saved Match?"
        message="This will permanently delete the saved unfinished match from this browser."
        confirmLabel="Abandon Match"
        onConfirm={() => {
          setConfirmAbandonOpen(false);
          onAbandonSavedMatch();
        }}
        onCancel={() => setConfirmAbandonOpen(false)}
      />
    </main>
  );
}
