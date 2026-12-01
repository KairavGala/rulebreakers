import { useEffect, useMemo, useState } from 'react';
import type { MatchConfig } from '../ai/index.ts';
import { GameBoard } from '../components/Board/GameBoard.tsx';
import { GameHUD } from '../components/GameHUD/GameHUD.tsx';
import type { GameAction, GameState } from '../engine/index.ts';
import { reconstructReplay } from '../replay/index.ts';

interface ReplayScreenProps {
  readonly actions: readonly GameAction[];
  readonly initialState?: GameState;
  readonly matchConfig?: MatchConfig;
  readonly titleLabel?: string;
  readonly onBack: () => void;
}

const EMPTY_SET = new Set<string>();
const NO_MOVES = [] as const;

export function ReplayScreen({
  actions,
  initialState,
  matchConfig = { mode: 'local' },
  titleLabel = 'Match Replay',
  onBack,
}: ReplayScreenProps) {
  const reconstruction = useMemo(
    () => reconstructReplay(actions, initialState),
    [actions, initialState],
  );

  const [frameIndex, setFrameIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  const frames = reconstruction.ok ? reconstruction.frames : [];
  const maxIndex = Math.max(0, frames.length - 1);
  const clampedIndex = Math.min(frameIndex, maxIndex);
  const currentFrame = frames[clampedIndex] ?? null;

  useEffect(() => {
    if (!isPlaying || !reconstruction.ok) {
      return;
    }
    if (clampedIndex >= maxIndex) {
      setIsPlaying(false);
      return;
    }
    const timer = window.setInterval(() => {
      setFrameIndex((prev) => {
        if (prev >= maxIndex) {
          setIsPlaying(false);
          return maxIndex;
        }
        return prev + 1;
      });
    }, 900);

    return () => window.clearInterval(timer);
  }, [isPlaying, clampedIndex, maxIndex, reconstruction.ok]);

  useEffect(() => {
    if (!reconstruction.ok) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isControl =
        target?.tagName === 'BUTTON' ||
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA';

      if (event.key === 'ArrowLeft') {
        if (target?.tagName === 'INPUT') {
          return;
        }
        event.preventDefault();
        setIsPlaying(false);
        setFrameIndex((prev) => Math.max(0, prev - 1));
      } else if (event.key === 'ArrowRight') {
        if (target?.tagName === 'INPUT') {
          return;
        }
        event.preventDefault();
        setIsPlaying(false);
        setFrameIndex((prev) => Math.min(maxIndex, prev + 1));
      } else if (event.key === 'Home') {
        event.preventDefault();
        setIsPlaying(false);
        setFrameIndex(0);
      } else if (event.key === 'End') {
        event.preventDefault();
        setIsPlaying(false);
        setFrameIndex(maxIndex);
      } else if (event.key === ' ' && !isControl) {
        event.preventDefault();
        setIsPlaying((prev) => {
          if (!prev && clampedIndex >= maxIndex) {
            setFrameIndex(0);
          }
          return !prev;
        });
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [reconstruction.ok, maxIndex, clampedIndex]);

  if (!reconstruction.ok || !currentFrame) {
    return (
      <main className="center-screen">
        <section className="surface-card landing-card" aria-label="Replay Error">
          <h1 style={{ margin: 0, fontSize: 22 }}>Unable to Reconstruct Replay</h1>
          <div className="error-banner" role="alert">
            {!reconstruction.ok ? reconstruction.error : 'No replay frames available.'}
          </div>
          <button type="button" className="btn btn-primary" onClick={onBack}>
            Back
          </button>
        </section>
      </main>
    );
  }

  const finalState = reconstruction.finalState;

  return (
    <div className="match-layout">
      <header className="surface-card top-bar">
        <div className="top-bar-brand">
          <span className="top-bar-title">{titleLabel}</span>
          <span
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 11,
              color: 'var(--text-muted)',
            }}
            data-testid="replay-action-counter"
          >
            Action {clampedIndex} / {maxIndex}
          </span>
        </div>

        <div className="top-bar-controls">
          <button type="button" className="btn btn-sm" onClick={onBack}>
            Back
          </button>
        </div>
      </header>

      <div className="match-workspace">
        <div className="column-stack">
          <GameHUD
            state={currentFrame.state}
            matchConfig={matchConfig}
            isAiThinking={false}
          />

          <section className="surface-card cards-panel" aria-label="Replay Step Details">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 className="panel-heading">Step Details</h2>
              <span
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: 11,
                  color: 'var(--p1-accent)',
                }}
              >
                {currentFrame.actionTypeLabel}
              </span>
            </div>
            <div data-testid="replay-step-summary" style={{ fontSize: 13, fontWeight: 600 }}>
              {currentFrame.summary}
            </div>
            {currentFrame.details.length > 0 && (
              <div
                data-testid="replay-step-details"
                style={{ fontSize: 12, color: 'var(--text-secondary)' }}
              >
                {currentFrame.details.join(' · ')}
              </div>
            )}
            <div
              style={{
                fontSize: 11,
                fontFamily: 'var(--font-mono)',
                color: 'var(--text-muted)',
                borderTop: '1px solid var(--border-subtle)',
                paddingTop: 8,
              }}
            >
              Final Outcome:{' '}
              {finalState.winner
                ? `${finalState.winner.toUpperCase()} Victory (${finalState.winReason})`
                : `Draw (${finalState.winReason})`}
            </div>
          </section>
        </div>

        <GameBoard
          state={currentFrame.state}
          selectedPieceId={null}
          legalMovesForSelected={NO_MOVES}
          targeting={null}
          eligiblePieceIds={EMPTY_SET}
          eligibleTileKeys={EMPTY_SET}
          chosenTileKeys={EMPTY_SET}
          chosenPieceIds={EMPTY_SET}
          lastMoveCoords={currentFrame.lastMoveCoords}
          onCellActivate={() => {}}
        />

        <div className="column-stack">
          <section className="surface-card cards-panel" aria-label="Replay Controls">
            <h2 className="panel-heading">Playback Controls</h2>

            <div className="replay-controls-row">
              <button
                type="button"
                className="btn btn-sm"
                aria-label="Start of match"
                disabled={clampedIndex === 0}
                onClick={() => {
                  setIsPlaying(false);
                  setFrameIndex(0);
                }}
              >
                Start
              </button>
              <button
                type="button"
                className="btn btn-sm"
                aria-label="Previous action"
                disabled={clampedIndex === 0}
                onClick={() => {
                  setIsPlaying(false);
                  setFrameIndex((i) => Math.max(0, i - 1));
                }}
              >
                Prev
              </button>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                aria-label={isPlaying ? 'Pause replay' : 'Play replay'}
                disabled={maxIndex === 0}
                onClick={() => {
                  setIsPlaying((prev) => {
                    if (!prev && clampedIndex >= maxIndex) {
                      setFrameIndex(0);
                    }
                    return !prev;
                  });
                }}
              >
                {isPlaying ? 'Pause' : 'Play'}
              </button>
              <button
                type="button"
                className="btn btn-sm"
                aria-label="Next action"
                disabled={clampedIndex >= maxIndex}
                onClick={() => {
                  setIsPlaying(false);
                  setFrameIndex((i) => Math.min(maxIndex, i + 1));
                }}
              >
                Next
              </button>
              <button
                type="button"
                className="btn btn-sm"
                aria-label="End of match"
                disabled={clampedIndex >= maxIndex}
                onClick={() => {
                  setIsPlaying(false);
                  setFrameIndex(maxIndex);
                }}
              >
                End
              </button>
            </div>

            <div style={{ display: 'grid', gap: 4 }}>
              <label
                htmlFor="replay-timeline-slider"
                style={{ fontSize: 12, color: 'var(--text-secondary)' }}
              >
                Timeline Position ({clampedIndex} / {maxIndex})
              </label>
              <input
                id="replay-timeline-slider"
                type="range"
                min={0}
                max={maxIndex}
                value={clampedIndex}
                onChange={(e) => {
                  setIsPlaying(false);
                  setFrameIndex(Number(e.target.value));
                }}
              />
            </div>

            <h3 className="panel-heading" style={{ marginTop: 6 }}>
              Timeline ({maxIndex} Actions)
            </h3>
            <div className="action-log-list" data-testid="replay-timeline-list">
              {frames.map((frame) => {
                const isCurrent = frame.index === clampedIndex;
                return (
                  <button
                    key={frame.index}
                    type="button"
                    className={`replay-step-btn ${isCurrent ? 'replay-step-btn--active' : ''}`}
                    onClick={() => {
                      setIsPlaying(false);
                      setFrameIndex(frame.index);
                    }}
                  >
                    <span
                      style={{
                        fontFamily: 'var(--font-mono)',
                        fontSize: 10,
                        color: 'var(--text-muted)',
                        marginRight: 6,
                      }}
                    >
                      #{frame.index}
                    </span>
                    <span>{frame.summary}</span>
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
