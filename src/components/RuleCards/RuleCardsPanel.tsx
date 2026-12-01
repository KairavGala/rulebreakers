import {
  ALL_RULE_CARDS,
  RULE_REGISTRY,
  findPortalAtTile,
} from '../../engine/index.ts';
import type {
  GameState,
  NonCoreArchetype,
  RuleAction,
  RuleCardId,
} from '../../engine/index.ts';
import type { RuleTargetingState } from '../../hooks/useGame.ts';
import { formatCoordLabel } from '../../hooks/useGame.ts';
import { PieceGlyph } from '../Pieces/PieceGlyph.tsx';

interface RuleCardsPanelProps {
  readonly state: GameState;
  readonly legalRuleActions: readonly RuleAction[];
  readonly targeting: RuleTargetingState | null;
  readonly shiftArchetypes: readonly NonCoreArchetype[];
  readonly pendingAction: RuleAction | null;
  readonly disabled?: boolean;
  readonly onSelectCard: (cardId: RuleCardId) => void;
  readonly onSelectShiftArchetype: (archetype: NonCoreArchetype) => void;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
}

const CARD_DESCRIPTIONS: Record<RuleCardId, string> = {
  swap: 'Exchange movement patterns of two owned living non-Core unmodified pieces.',
  portal: 'Link two distinct empty unmodified tiles not adjacent to either Core.',
  nullify: 'Suppress one active portal pair by targeting either endpoint.',
  shift: 'Temporarily grant one owned living non-Core unmodified piece a new pattern.',
};

export function RuleCardsPanel({
  state,
  legalRuleActions,
  targeting,
  shiftArchetypes,
  pendingAction,
  disabled = false,
  onSelectCard,
  onSelectShiftArchetype,
  onConfirm,
  onCancel,
}: RuleCardsPanelProps) {
  const player = state.activePlayer;
  const tokens = state.tokens[player];
  const cooldowns = state.cooldowns[player];

  const getAvailabilityReason = (cardId: RuleCardId): { available: boolean; label: string } => {
    if (state.status !== 'IN_PROGRESS') {
      return { available: false, label: 'Match Over' };
    }
    if (disabled) {
      return { available: false, label: 'AI Turn' };
    }
    if (state.ruleEditedThisTurn) {
      return { available: false, label: 'Rule Used' };
    }
    const cd = cooldowns[cardId];
    if (cd > 0) {
      return { available: false, label: `CD ${cd}T` };
    }
    const cost = RULE_REGISTRY[cardId].cost;
    if (tokens < cost) {
      return { available: false, label: `Need ${cost} Tok` };
    }
    const hasTargets = legalRuleActions.some((a) => a.cardId === cardId);
    if (!hasTargets) {
      return { available: false, label: 'No Targets' };
    }
    return { available: true, label: 'Ready' };
  };

  const renderTargetingBox = () => {
    if (!targeting) {
      return null;
    }

    const handler = RULE_REGISTRY[targeting.cardId];

    return (
      <div className="targeting-box" data-testid="rule-targeting-panel">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <strong>Targeting: {handler.name}</strong>
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11 }}>
            -{handler.cost} tok · {handler.durationRounds}R
          </span>
        </div>

        {targeting.cardId === 'swap' && (
          <div style={{ display: 'grid', gap: 4 }}>
            <div>
              <strong>Piece 1:</strong>{' '}
              {targeting.pieceAId
                ? `${targeting.pieceAId} (${state.pieces[targeting.pieceAId]?.baseArchetype})`
                : 'Select an eligible piece on the board'}
            </div>
            <div>
              <strong>Piece 2:</strong>{' '}
              {targeting.pieceBId
                ? `${targeting.pieceBId} (${state.pieces[targeting.pieceBId]?.baseArchetype})`
                : targeting.pieceAId
                  ? 'Select a second piece to swap with'
                  : '—'}
            </div>
            {targeting.pieceAId && targeting.pieceBId && (
              <div style={{ color: 'var(--p1-accent)', fontSize: 12 }}>
                Preview: {targeting.pieceAId} gains{' '}
                {state.pieces[targeting.pieceBId]?.baseArchetype}; {targeting.pieceBId} gains{' '}
                {state.pieces[targeting.pieceAId]?.baseArchetype}.
              </div>
            )}
          </div>
        )}

        {targeting.cardId === 'portal' && (
          <div style={{ display: 'grid', gap: 4 }}>
            <div>
              <strong>Endpoint 1:</strong>{' '}
              {targeting.tileA
                ? formatCoordLabel(targeting.tileA)
                : 'Select first empty non-Core-adjacent tile'}
            </div>
            <div>
              <strong>Endpoint 2:</strong>{' '}
              {targeting.tileB
                ? formatCoordLabel(targeting.tileB)
                : targeting.tileA
                  ? 'Select second portal endpoint'
                  : '—'}
            </div>
          </div>
        )}

        {targeting.cardId === 'nullify' && (
          <div style={{ display: 'grid', gap: 4 }}>
            {(() => {
              const portal = targeting.targetTile
                ? findPortalAtTile(state, targeting.targetTile)
                : null;
              return (
                <div>
                  <strong>Target Portal:</strong>{' '}
                  {portal
                    ? `${formatCoordLabel(portal.tileA)} ↔ ${formatCoordLabel(portal.tileB)} (${portal.owner.toUpperCase()}, ${portal.remainingRounds}R left)`
                    : 'Select either endpoint of an active portal on the board'}
                </div>
              );
            })()}
          </div>
        )}

        {targeting.cardId === 'shift' && (
          <div style={{ display: 'grid', gap: 6 }}>
            <div>
              <strong>Target Piece:</strong>{' '}
              {targeting.pieceId
                ? `${targeting.pieceId} (${state.pieces[targeting.pieceId]?.baseArchetype})`
                : 'Select an eligible piece on the board'}
            </div>

            {targeting.pieceId && (
              <div>
                <div style={{ marginBottom: 4 }}>
                  <strong>Resulting Archetype:</strong>
                </div>
                <div className="archetype-choice-grid">
                  {shiftArchetypes.map((arch) => (
                    <button
                      key={arch}
                      type="button"
                      data-testid={`shift-archetype-${arch}`}
                      className={`btn btn-sm ${
                        targeting.newArchetype === arch ? 'btn-primary' : ''
                      }`}
                      onClick={() => onSelectShiftArchetype(arch)}
                    >
                      <span style={{ width: 20, height: 20, display: 'inline-flex' }}>
                        <PieceGlyph archetype={arch} tone="maple" />
                      </span>
                      <span style={{ textTransform: 'capitalize' }}>{arch}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 4 }}>
          <button type="button" className="btn btn-sm" onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={!pendingAction}
            onClick={onConfirm}
          >
            Confirm {handler.name}
          </button>
        </div>
      </div>
    );
  };

  return (
    <section className="surface-card cards-panel" aria-label="Rule Cards">
      <h2 className="panel-heading">Rule Cards (Max 1 / Turn)</h2>

      {renderTargetingBox()}

      <div className="rule-card-list">
        {ALL_RULE_CARDS.map((cardId) => {
          const handler = RULE_REGISTRY[cardId];
          const status = getAvailabilityReason(cardId);
          const isSelected = targeting?.cardId === cardId;

          return (
            <button
              key={cardId}
              type="button"
              data-testid={`rule-card-${cardId}`}
              className={`rule-card-btn ${isSelected ? 'rule-card-btn--selected' : ''}`}
              disabled={!status.available}
              onClick={() => (isSelected ? onCancel() : onSelectCard(cardId))}
            >
              <div className="rule-card-head">
                <span>{handler.name}</span>
                <span
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: 11,
                    color: status.available ? 'var(--accent-legal)' : 'var(--text-muted)',
                  }}
                >
                  {status.label}
                </span>
              </div>

              <div className="rule-card-meta">
                <span>Cost {handler.cost}</span>
                <span>Dur {handler.durationRounds}R</span>
                <span>CD {handler.cooldownTurns}T</span>
              </div>

              <p className="rule-card-desc">{CARD_DESCRIPTIONS[cardId]}</p>
            </button>
          );
        })}
      </div>
    </section>
  );
}
