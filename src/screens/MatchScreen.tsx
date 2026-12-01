import { useState } from 'react';
import { ActionLog } from '../components/ActionLog/ActionLog.tsx';
import { GameBoard } from '../components/Board/GameBoard.tsx';
import { GameHUD } from '../components/GameHUD/GameHUD.tsx';
import { RuleCardsPanel } from '../components/RuleCards/RuleCardsPanel.tsx';
import { ChallengeResultOverlay } from '../components/overlays/ChallengeResultOverlay.tsx';
import { ConfirmDialog } from '../components/overlays/ConfirmDialog.tsx';
import { MatchEndOverlay } from '../components/overlays/MatchEndOverlay.tsx';
import type { useGame } from '../hooks/useGame.ts';

interface MatchScreenProps {
  readonly game: ReturnType<typeof useGame>;
  readonly onOpenSettings: () => void;
  readonly onOpenHowToPlay: () => void;
  readonly onReturnToMenu: () => void;
  readonly onViewReplay?: () => void;
  readonly onReturnToChallenges?: () => void;
}

export function MatchScreen({
  game,
  onOpenSettings,
  onOpenHowToPlay,
  onReturnToMenu,
  onViewReplay,
  onReturnToChallenges,
}: MatchScreenProps) {
  const [confirmAction, setConfirmAction] = useState<'restart' | 'menu' | null>(null);
  const [showChallengeHint, setShowChallengeHint] = useState(false);

  const isChallengeMode = game.activeChallenge !== null;
  const isFinished =
    game.state.status === 'FINISHED' ||
    (game.challengeProgress !== null && game.challengeProgress.status !== 'IN_PROGRESS');

  const performRestart = () => {
    setShowChallengeHint(false);
    if (game.activeChallenge) {
      game.startChallenge(game.activeChallenge);
    } else {
      game.startNewMatch();
    }
  };

  const performExit = () => {
    game.cancelAiTurn();
    if (isChallengeMode && onReturnToChallenges) {
      onReturnToChallenges();
    } else {
      onReturnToMenu();
    }
  };

  const handleRestartClick = () => {
    if (game.state.actionHistory.length === 0 || isFinished) {
      performRestart();
      return;
    }
    setConfirmAction('restart');
  };

  const handleMenuClick = () => {
    if (game.state.actionHistory.length === 0 || isFinished) {
      performExit();
      return;
    }
    setConfirmAction('menu');
  };

  const modeBadgeLabel = game.activeChallenge
    ? `Challenge · ${game.activeChallenge.difficulty}`
    : game.matchConfig.mode === 'vs-ai'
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

      {game.activeChallenge && game.challengeProgress && (
        <section className="surface-card challenge-banner" aria-label="Challenge Objective">
          <div className="challenge-banner-header">
            <div>
              <div className="challenge-banner-title-row">
                <span className="mode-badge">{game.activeChallenge.difficulty}</span>
                <strong>{game.activeChallenge.title}</strong>
              </div>
              <p className="challenge-banner-desc">{game.activeChallenge.description}</p>
            </div>
            <div className="challenge-banner-controls">
              <span className="turns-remaining-pill">
                Turns Left: {game.challengeProgress.turnsRemaining}
              </span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setShowChallengeHint((prev) => !prev)}
              >
                {showChallengeHint ? 'Hide Hint' : 'Show Hint'}
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setShowChallengeHint(false);
                  game.startChallenge(game.activeChallenge!);
                }}
              >
                Retry
              </button>
            </div>
          </div>
          <div className="challenge-banner-objective">
            <strong>Objective:</strong> {game.activeChallenge.objectiveText}
          </div>
          {showChallengeHint && (
            <div className="challenge-hint-box" data-testid="challenge-hint">
              <strong>Hint:</strong> {game.activeChallenge.hint}
            </div>
          )}
        </section>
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

      {isChallengeMode ? (
        <ChallengeResultOverlay
          challenge={game.activeChallenge}
          progress={game.challengeProgress}
          actionCount={game.state.actionHistory.length}
          onRetry={performRestart}
          onAllChallenges={performExit}
          onViewReplay={onViewReplay}
        />
      ) : (
        <MatchEndOverlay
          state={game.state}
          onRematch={() => game.startNewMatch()}
          onReturnToMenu={performExit}
          onViewReplay={onViewReplay}
        />
      )}

      <ConfirmDialog
        isOpen={confirmAction === 'restart'}
        title={isChallengeMode ? 'Restart Challenge?' : 'Restart Match?'}
        message={
          isChallengeMode
            ? 'This will reset the puzzle back to its starting position.'
            : 'This will discard the current match state and start a fresh game.'
        }
        confirmLabel={isChallengeMode ? 'Retry Challenge' : 'Restart Match'}
        onConfirm={() => {
          setConfirmAction(null);
          performRestart();
        }}
        onCancel={() => setConfirmAction(null)}
      />

      <ConfirmDialog
        isOpen={confirmAction === 'menu'}
        title={isChallengeMode ? 'Leave Challenge?' : 'Return to Main Menu?'}
        message={
          isChallengeMode
            ? 'This will leave the current challenge attempt.'
            : 'Your progress has been saved automatically unless you abandon it from the menu.'
        }
        confirmLabel={isChallengeMode ? 'Leave Challenge' : 'Main Menu'}
        onConfirm={() => {
          setConfirmAction(null);
          performExit();
        }}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
}
