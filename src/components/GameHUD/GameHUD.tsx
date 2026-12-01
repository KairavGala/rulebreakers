import type { MatchConfig } from '../../ai/index.ts';
import {
  ALL_RULE_CARDS,
  MAX_TOKENS,
  RULE_REGISTRY,
  TURN_LIMIT,
  isPortalSuppressed,
} from '../../engine/index.ts';
import type { ActiveEffect, GameState, PlayerId } from '../../engine/index.ts';
import { formatCoordLabel } from '../../hooks/useGame.ts';

interface GameHUDProps {
  readonly state: GameState;
  readonly matchConfig?: MatchConfig;
  readonly isAiThinking?: boolean;
}

function describeEffect(state: GameState, effect: ActiveEffect): string {
  switch (effect.cardId) {
    case 'swap':
      return `Swap: ${effect.pieceAId} ⇄ ${effect.pieceBId}`;
    case 'shift':
      return `Shift: ${effect.pieceId} → ${effect.newArchetype}`;
    case 'portal': {
      const suppressed = isPortalSuppressed(state, effect.id);
      return `Portal: ${formatCoordLabel(effect.tileA)} ↔ ${formatCoordLabel(effect.tileB)}${
        suppressed ? ' [SUPPRESSED]' : ''
      }`;
    }
    case 'nullify':
      return `Nullify: suppressing ${effect.targetPortalEffectId}`;
  }
}

export function GameHUD({
  state,
  matchConfig = { mode: 'local' },
  isAiThinking = false,
}: GameHUDProps) {
  const isVsComputer = matchConfig.mode === 'vs-ai';
  const aiLabel =
    matchConfig.mode === 'vs-ai'
      ? `Computer (${matchConfig.difficulty === 'easy' ? 'Easy' : 'Normal'})`
      : 'Player 2 (Walnut)';

  const phaseText =
    state.status === 'FINISHED'
      ? `Finished (${state.winReason})`
      : isVsComputer && state.activePlayer === 'p2'
        ? 'Computer Turn'
        : state.ruleEditedThisTurn
          ? 'Move Phase (Rule Used)'
          : 'Rule Edit (Optional) or Move';

  const renderPlayerCard = (player: PlayerId) => {
    const isActive = state.status === 'IN_PROGRESS' && state.activePlayer === player;
    const tokens = state.tokens[player];
    const cooldowns = state.cooldowns[player];

    return (
      <div
        key={player}
        data-testid={`player-hud-${player}`}
        className={`player-panel ${
          isActive ? (player === 'p1' ? 'player-panel--active-p1' : 'player-panel--active-p2') : ''
        }`}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <strong
            style={{
              color: player === 'p1' ? 'var(--p1-accent)' : 'var(--p2-accent)',
              fontSize: 13,
            }}
          >
            {player === 'p1' ? 'Player 1 (Maple)' : aiLabel}
          </strong>
          {isActive && (
            <span
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: 10,
                color: player === 'p1' ? 'var(--p1-accent)' : 'var(--p2-accent)',
              }}
            >
              ACTIVE
            </span>
          )}
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>Tokens</span>
          <div className="token-pips" aria-label={`${player.toUpperCase()} tokens: ${tokens} of ${MAX_TOKENS}`}>
            {Array.from({ length: MAX_TOKENS }, (_, i) => (
              <span
                key={i}
                className={`token-pip ${
                  i < tokens ? `token-pip--filled-${player}` : ''
                }`}
              />
            ))}
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12, marginLeft: 4 }}>
              {tokens}/{MAX_TOKENS}
            </span>
          </div>
        </div>

        <div className="cooldown-chips" aria-label={`${player.toUpperCase()} cooldowns`}>
          {ALL_RULE_CARDS.map((cardId) => {
            const cd = cooldowns[cardId];
            return (
              <span
                key={cardId}
                data-testid={`cd-${player}-${cardId}`}
                className={`cooldown-chip ${cd > 0 ? 'cooldown-chip--hot' : ''}`}
              >
                {RULE_REGISTRY[cardId].name}: {cd > 0 ? `${cd}T` : 'OK'}
              </span>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <section className="surface-card hud-banner" aria-label="Match Status">
      <div className="turn-status-row">
        <span
          data-testid="active-player-indicator"
          className={`active-player-pill ${
            state.activePlayer === 'p1' ? 'active-player-pill--p1' : 'active-player-pill--p2'
          }`}
        >
          {state.status === 'FINISHED'
            ? state.winner
              ? `${state.winner.toUpperCase()} Won`
              : 'Draw'
            : isVsComputer && state.activePlayer === 'p2'
              ? 'Computer Turn'
              : `${state.activePlayer.toUpperCase()} Turn`}
        </span>
        <span
          data-testid="turn-counter"
          style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--text-secondary)' }}
        >
          Turn {state.turnNumber} · {state.completedTurns}/{TURN_LIMIT}
        </span>
      </div>

      {isAiThinking && (
        <div
          className="ai-thinking-pill"
          data-testid="ai-thinking-indicator"
          role="status"
          aria-live="polite"
        >
          Computer thinking…
        </div>
      )}

      <div className="phase-label" data-testid="turn-phase-label">
        <strong>Phase:</strong> {phaseText}
      </div>

      <div className="player-hud-grid">
        {renderPlayerCard('p1')}
        {renderPlayerCard('p2')}
      </div>

      <div>
        <h3 className="panel-heading" style={{ marginBottom: 6 }}>
          Active Effects ({state.activeEffects.length})
        </h3>
        {state.activeEffects.length === 0 ? (
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            No temporary rule modifications active.
          </div>
        ) : (
          <div className="effects-list" data-testid="active-effects-list">
            {state.activeEffects.map((effect) => (
              <div key={effect.id} className="effect-pill">
                <span>
                  <strong
                    style={{
                      color: effect.owner === 'p1' ? 'var(--p1-accent)' : 'var(--p2-accent)',
                    }}
                  >
                    {effect.owner.toUpperCase()}
                  </strong>{' '}
                  {describeEffect(state, effect)}
                </span>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--text-muted)' }}>
                  {effect.remainingRounds}R
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
