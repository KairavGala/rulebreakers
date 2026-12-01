interface LandingScreenProps {
  readonly onPlay: () => void;
  readonly onHowToPlay: () => void;
  readonly onOpenSettings: () => void;
}

export function LandingScreen({
  onPlay,
  onHowToPlay,
  onOpenSettings,
}: LandingScreenProps) {
  return (
    <main className="center-screen">
      <section className="surface-card landing-card" aria-label="Rulebreakers Main Menu">
        <svg viewBox="0 0 64 64" className="brand-mark" aria-hidden="true">
          <rect
            x="8"
            y="8"
            width="48"
            height="48"
            rx="10"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
          />
          <polygon
            points="32,14 38,26 50,32 38,38 32,50 26,38 14,32 26,26"
            fill="none"
            stroke="#a78bfa"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          <circle cx="32" cy="32" r="5" fill="currentColor" />
        </svg>

        <div>
          <h1 className="landing-title">Rulebreakers</h1>
          <p className="landing-tagline">
            A deterministic 7×7 tactical board game where players spend tokens to rewrite piece
            movement and link space mid-match.
          </p>
        </div>

        <div className="landing-actions">
          <button type="button" className="btn btn-primary" onClick={onPlay}>
            Play
          </button>
          <button type="button" className="btn" onClick={onHowToPlay}>
            How to Play
          </button>
          <button type="button" className="btn" onClick={onOpenSettings}>
            Settings
          </button>
        </div>
      </section>
    </main>
  );
}
