import type { AIDifficulty } from '../ai/index.ts';

interface ModeSelectionProps {
  readonly hasSavedMatch?: boolean;
  readonly onSelectLocalTwoPlayer: () => void;
  readonly onSelectVsComputer: (difficulty: AIDifficulty) => void;
  readonly onSelectChallenges: () => void;
  readonly onBack: () => void;
}

export function ModeSelection({
  hasSavedMatch = false,
  onSelectLocalTwoPlayer,
  onSelectVsComputer,
  onSelectChallenges,
  onBack,
}: ModeSelectionProps) {
  return (
    <main className="center-screen">
      <section className="surface-card landing-card" aria-label="Mode Selection">
        <div>
          <h1 className="landing-title" style={{ fontSize: 24 }}>
            Select Mode
          </h1>
          <p className="landing-tagline">
            Choose how you want to take the strategy table.
          </p>
        </div>

        <div className="mode-grid">
          <button
            type="button"
            className="mode-option mode-option--active"
            onClick={onSelectLocalTwoPlayer}
          >
            <div>
              <strong>Local Two Player</strong>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                Pass-and-play on one table with full rule editing and deterministic validation.
              </div>
            </div>
            <span
              className="mode-badge"
              style={{ color: 'var(--brass-bright)', borderColor: 'var(--brass-accent)' }}
            >
              Play Now
            </span>
          </button>

          <div
            className="mode-option mode-option--active"
            style={{ flexWrap: 'wrap', gap: 12 }}
          >
            <div style={{ flex: '1 1 200px' }}>
              <strong>Versus Computer</strong>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                Play as P1 (Maple) against a deterministic rule-aware AI playing P2 (Walnut).
              </div>
            </div>
            <div className="mode-difficulty-group" role="group" aria-label="Computer Difficulty">
              <button
                type="button"
                className="btn btn-sm"
                data-testid="vs-ai-easy"
                onClick={() => onSelectVsComputer('easy')}
              >
                Easy
              </button>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                data-testid="vs-ai-normal"
                onClick={() => onSelectVsComputer('normal')}
              >
                Normal
              </button>
            </div>
          </div>

          <button
            type="button"
            className="mode-option mode-option--active"
            onClick={onSelectChallenges}
          >
            <div>
              <strong>Challenges</strong>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                Curated puzzle scenarios and tactical studies against Easy AI.
              </div>
            </div>
            <span
              className="mode-badge"
              style={{ color: 'var(--brass-bright)', borderColor: 'var(--brass-accent)' }}
            >
              3 Puzzles
            </span>
          </button>
        </div>

        {hasSavedMatch && (
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            Note: Starting a new Local or Vs Computer match will ask before replacing your saved match. Challenges do not overwrite your saved match.
          </div>
        )}

        <button type="button" className="btn" onClick={onBack} style={{ alignSelf: 'flex-start' }}>
          Back
        </button>
      </section>
    </main>
  );
}
