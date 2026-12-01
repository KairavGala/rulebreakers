import { useState } from 'react';
import { PieceGlyph } from '../components/Pieces/PieceGlyph.tsx';
import type { PieceArchetype } from '../engine/index.ts';

interface TutorialScreenProps {
  readonly onStartMatch: () => void;
  readonly onBack: () => void;
  readonly backLabel?: string;
}

const ARCHETYPE_INFO: readonly {
  readonly type: PieceArchetype;
  readonly name: string;
  readonly chessForm: string;
  readonly move: string;
}[] = [
  {
    type: 'core',
    name: 'Core',
    chessForm: 'King',
    move: '1 square in any direction. Cannot be modified.',
  },
  {
    type: 'strider',
    name: 'Strider',
    chessForm: 'Twin-Tower Rook',
    move: '1 or 2 squares orthogonally (no jumping).',
  },
  {
    type: 'lancer',
    name: 'Lancer',
    chessForm: 'Bishop',
    move: 'Any distance diagonally (no jumping).',
  },
  {
    type: 'jumper',
    name: 'Jumper',
    chessForm: 'Knight',
    move: 'Knight L-jump; leaps over intervening pieces.',
  },
  {
    type: 'guard',
    name: 'Guard',
    chessForm: 'Sentinel Rook',
    move: '1 square orthogonally.',
  },
];

const STEPS = [
  {
    title: '1. Board & Pieces',
    summary:
      'Matches are played on a 7×7 grid. Each player commands five pieces arranged symmetrically with their Core centered on their back row (P1 at row 6, P2 at row 0).',
  },
  {
    title: '2. Movement & Captures',
    summary:
      'Each turn requires exactly one legal piece move. Capture opposing pieces by landing on their square. Friendly pieces block movement paths (except Jumper, which leaps).',
  },
  {
    title: '3. Token Economy',
    summary:
      'Both players begin with 2 tokens. Neither player gains a bonus before their first move. After every completed, non-winning turn, the player who just acted gains +1 token (capped at 5).',
  },
  {
    title: '4. Rule Editing',
    summary:
      'Before moving, you may commit at most one Rule Card from the shared pool (Swap: 2, Portal: 3, Nullify: 1, Shift: 2). A card cooldown of N means N complete owner turns must pass before reuse.',
  },
  {
    title: '5. Temporary Effects & Portals',
    summary:
      'Effect duration 1 round equals 1 opposing player turn (expiring at the end of that opposing turn). Swap and Shift cannot stack on one piece. Portals pair two empty non-Core-adjacent tiles; moving onto an active endpoint teleports only if the paired exit is empty.',
  },
  {
    title: '6. Winning & Draws',
    summary:
      'Capturing the opposing Core immediately wins the match. No check/checkmate applies. A match draws at 80 completed turns, threefold canonical state repetition, or if the active player has no legal moves.',
  },
] as const;

export function TutorialScreen({
  onStartMatch,
  onBack,
  backLabel = 'Back to Menu',
}: TutorialScreenProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const step = STEPS[stepIndex]!;

  return (
    <main className="center-screen">
      <section className="surface-card tutorial-card" aria-label="How to Play Rulebreakers">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h1 style={{ margin: 0, fontSize: 22 }}>How to Play</h1>
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--text-muted)' }}>
            Step {stepIndex + 1} / {STEPS.length}
          </span>
        </div>

        <div className="tutorial-steps-bar" role="tablist" aria-label="Tutorial steps">
          {STEPS.map((item, idx) => (
            <button
              key={item.title}
              type="button"
              role="tab"
              aria-selected={idx === stepIndex}
              className={`tutorial-step-tab ${idx === stepIndex ? 'tutorial-step-tab--active' : ''}`}
              onClick={() => setStepIndex(idx)}
            >
              {idx + 1}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h2 style={{ margin: 0, fontSize: 18, color: 'var(--p1-accent)' }}>{step.title}</h2>
          <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: 14 }}>{step.summary}</p>

          {(stepIndex === 0 || stepIndex === 1) && (
            <div style={{ display: 'grid', gap: 8, marginTop: 4 }}>
              {ARCHETYPE_INFO.map((item) => (
                <div key={item.type} className="effect-pill">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ width: 28, height: 28, display: 'inline-flex' }}>
                      <PieceGlyph archetype={item.type} tone="maple" />
                    </span>
                    <div>
                      <strong>{item.name}</strong>{' '}
                      <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        ({item.chessForm})
                      </span>
                    </div>
                  </div>
                  <span style={{ color: 'var(--text-secondary)', textAlign: 'right' }}>{item.move}</span>
                </div>
              ))}
            </div>
          )}

          {stepIndex === 3 && (
            <div style={{ display: 'grid', gap: 6, marginTop: 4 }}>
              <div className="effect-pill">
                <strong>Swap (2 tok | 2R | CD 2T)</strong>
                <span>Exchange base patterns of two owned living non-Core unmodified pieces.</span>
              </div>
              <div className="effect-pill">
                <strong>Portal (3 tok | 2R | CD 3T)</strong>
                <span>Pair two empty unmodified tiles not adjacent to either Core.</span>
              </div>
              <div className="effect-pill">
                <strong>Nullify (1 tok | 1R | CD 2T)</strong>
                <span>Suppress one active portal pair by targeting either endpoint.</span>
              </div>
              <div className="effect-pill">
                <strong>Shift (2 tok | 1R | CD 2T)</strong>
                <span>Temporarily give one owned living non-Core unmodified piece another pattern.</span>
              </div>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
          <button type="button" className="btn" onClick={onBack}>
            {backLabel}
          </button>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="btn"
              disabled={stepIndex === 0}
              onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
            >
              Previous
            </button>
            {stepIndex < STEPS.length - 1 ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setStepIndex((i) => Math.min(STEPS.length - 1, i + 1))}
              >
                Next
              </button>
            ) : (
              <button type="button" className="btn btn-primary" onClick={onStartMatch}>
                Start Local Match
              </button>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}
