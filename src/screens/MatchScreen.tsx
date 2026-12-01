import { useState } from 'react';
import { ActionLog } from '../components/ActionLog/ActionLog.tsx';
import { GameBoard } from '../components/Board/GameBoard.tsx';
import { GameHUD } from '../components/GameHUD/GameHUD.tsx';
import { RuleCardsPanel } from '../components/RuleCards/RuleCardsPanel.tsx';
import { ConfirmDialog } from '../components/overlays/ConfirmDialog.tsx';
import { MatchEndOverlay } from '../components/overlays/MatchEndOverlay.tsx';
import type { useGame } from '../hooks/useGame.ts';

interface MatchScreenProps {
  readonly game: ReturnType<typeof useGame>;
  readonly onOpenSettings: () => void;
  readonly onOpenHowToPlay: () => void;
  readonly onReturnToMenu: () => void;
}

export function MatchScreen({
  game,
  onOpenSettings,
  onOpenHowToPlay,
  onReturnToMenu,
}: MatchScreenProps) {
  const [confirmAction, setConfirmAction] = useState<'restart' | 'menu' | null>(null);

  const handleRestartClick = () => {
    if (game.state.actionHistory.length === 0 || game.state.status === 'FINISHED') {
      game.startNewMatch();
      return;
    }
    setConfirmAction('restart');
  };

  const handleMenuClick = () => {
    if (game.state.actionHistory.length === 0 || game.state.status === 'FINISHED') {
      game.cancelAiTurn();
      onReturnToMenu();
      return;
    }
    setConfirmAction('menu');
  };

  const modeBadgeLabel =
    game.matchConfig.mode === 'vs-ai'
      ? `Vs Computer (${game.matchConfig.difficulty === 'easy' ? 'Easy' : 'Normal'})`
      : 'Local Two Player';

  return (
    <div
      className="match-layout"
      data-ai-nodes={game.lastAiDiagnostics?.nodesEvaluated ?? ''}
      data-ai-depth={game.lastAiDiagnostics?.depthReached ?? ''}
      data-ai-ms={game.lastAiDiagnostics?.durationMs ?? ''}
    >
      <header className="surface-card top-bar">
        <div className="top-bar-brand">
          <span className="top-bar-title">Rulebreakers</span>
          <span
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 11,
              color: 'var(--text-muted)',
            }}
          >
            {modeBadgeLabel}
          </span>
        </div>

        <div className="top-bar-controls">
          <button type="button" className="btn btn-sm" onClick={onOpenHowToPlay}>
            Rules
          </button>
          <button type="button" className="btn btn-sm" onClick={onOpenSettings}>
            Settings
          </button>
          <button type="button" className="btn btn-sm" onClick={handleRestartClick}>
            Restart
          </button>
          <button type="button" className="btn btn-sm" onClick={handleMenuClick}>
            Menu
          </button>
        </div>
      </header>

      {game.errorMessage && (
        <div className="error-banner" role="alert">
          {game.errorMessage}
        </div>
      )}

      <div className="match-workspace">
        <div className="column-stack">
          <GameHUD
            state={game.state}
            matchConfig={game.matchConfig}
            isAiThinking={game.isAiThinking}
          />
          <ActionLog entries={game.actionLog} />
        </div>

        <GameBoard
          state={game.state}
          selectedPieceId={game.selectedPieceId}
          legalMovesForSelected={game.legalMovesForSelected}
          targeting={game.targeting}
          eligiblePieceIds={game.targetingEligibility.eligiblePieceIds}
          eligibleTileKeys={game.targetingEligibility.eligibleTileKeys}
          chosenTileKeys={game.targetingEligibility.chosenTileKeys}
          chosenPieceIds={game.targetingEligibility.chosenPieceIds}
          lastMoveCoords={game.lastMoveCoords}
          onCellActivate={game.handleBoardCellActivate}
        />

        <div className="column-stack">
          <RuleCardsPanel
            state={game.state}
            legalRuleActions={game.legal.ruleActions}
            targeting={game.targeting}
            shiftArchetypes={game.targetingEligibility.shiftArchetypes}
            pendingAction={game.targetingEligibility.pendingAction}
            disabled={game.humanInputLocked}
            onSelectCard={game.beginRuleTargeting}
            onSelectShiftArchetype={game.selectShiftArchetype}
            onConfirm={game.confirmRuleTargeting}
            onCancel={game.cancelRuleTargeting}
          />
        </div>
      </div>

      <MatchEndOverlay
        state={game.state}
        onRematch={() => game.startNewMatch()}
        onReturnToMenu={() => {
          game.cancelAiTurn();
          onReturnToMenu();
        }}
      />

      <ConfirmDialog
        isOpen={confirmAction === 'restart'}
        title="Restart Match?"
        message="This will discard the current match state and start a fresh game."
        confirmLabel="Restart Match"
        onConfirm={() => {
          setConfirmAction(null);
          game.startNewMatch();
        }}
        onCancel={() => setConfirmAction(null)}
      />

      <ConfirmDialog
        isOpen={confirmAction === 'menu'}
        title="Return to Main Menu?"
        message="This will leave the current match in progress."
        confirmLabel="Leave Match"
        onConfirm={() => {
          setConfirmAction(null);
          game.cancelAiTurn();
          onReturnToMenu();
        }}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
}
