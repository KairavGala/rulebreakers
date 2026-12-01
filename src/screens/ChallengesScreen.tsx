import { CHALLENGES } from '../challenges/index.ts';
import type { ChallengeCompletionMap } from '../persistence/index.ts';

interface ChallengesScreenProps {
  readonly completions: ChallengeCompletionMap;
  readonly onSelectChallenge: (challengeId: string) => void;
  readonly onBack: () => void;
}

export function ChallengesScreen({
  completions,
  onSelectChallenge,
  onBack,
}: ChallengesScreenProps) {
  return (
    <main className="center-screen">
      <section
        className="surface-card landing-card"
        style={{ maxWidth: 660, textAlign: 'left', alignItems: 'stretch' }}
        aria-label="Challenges"
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <div>
            <h1 className="landing-title" style={{ fontSize: 24 }}>
              Challenges
            </h1>
            <p className="landing-tagline" style={{ marginTop: 4 }}>
              Curated tactical puzzles teaching rule edits, portals, and forced Core nets.
            </p>
          </div>
          <span
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 12,
              color: 'var(--text-muted)',
              whiteSpace: 'nowrap',
            }}
          >
            {Object.keys(completions).length} / {CHALLENGES.length} Solved
          </span>
        </div>

        <div className="mode-grid">
          {CHALLENGES.map((challenge) => {
            const completion = completions[challenge.id];
            return (
              <div
                key={challenge.id}
                data-testid={`challenge-card-${challenge.id}`}
                className="mode-option mode-option--active"
                style={{ flexWrap: 'wrap', gap: 12 }}
              >
                <div style={{ flex: '1 1 260px', display: 'grid', gap: 4 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <strong>{challenge.title}</strong>
                    <span className="mode-badge">{challenge.difficulty}</span>
                    {completion && (
                      <span
                        className="mode-badge"
                        style={{
                          color: 'var(--accent-legal)',
                          borderColor: 'var(--accent-legal)',
                        }}
                      >
                        Solved ({completion.bestTurns}T)
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                    {challenge.description}
                  </div>
                  <div
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: 11,
                      color: 'var(--p1-accent)',
                    }}
                  >
                    Objective: {challenge.objectiveText}
                  </div>
                </div>

                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  data-testid={`start-challenge-${challenge.id}`}
                  style={{ minHeight: 44 }}
                  onClick={() => onSelectChallenge(challenge.id)}
                >
                  {completion ? 'Replay Puzzle' : 'Start Puzzle'}
                </button>
              </div>
            );
          })}
        </div>

        <button type="button" className="btn" onClick={onBack} style={{ alignSelf: 'flex-start' }}>
          Back
        </button>
      </section>
    </main>
  );
}
