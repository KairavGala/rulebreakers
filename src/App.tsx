import { useCallback, useState } from 'react';
import type { AIClientHandle, MatchConfig } from './ai/index.ts';
import { getChallengeById } from './challenges/index.ts';
import { ConfirmDialog } from './components/overlays/ConfirmDialog.tsx';
import { SettingsModal } from './components/overlays/SettingsModal.tsx';
import type { GameAction, GameState } from './engine/index.ts';
import { useGame } from './hooks/useGame.ts';
import { useSettings } from './hooks/useSettings.ts';
import {
  clearActiveMatch,
  loadActiveMatch,
  loadCompletedChallenges,
  loadMatchHistory,
} from './persistence/index.ts';
import type {
  ChallengeCompletionMap,
  CompletedMatchRecord,
  LoadActiveMatchResult,
  ResumableMatchConfig,
} from './persistence/index.ts';
import { ChallengesScreen } from './screens/ChallengesScreen.tsx';
import { LandingScreen } from './screens/LandingScreen.tsx';
import { MatchScreen } from './screens/MatchScreen.tsx';
import { ModeSelection } from './screens/ModeSelection.tsx';
import { ReplayScreen } from './screens/ReplayScreen.tsx';
import { TutorialScreen } from './screens/TutorialScreen.tsx';

export type ScreenId = 'landing' | 'mode' | 'match' | 'tutorial' | 'replay' | 'challenges';

interface ReplayViewPayload {
  readonly actions: readonly GameAction[];
  readonly initialState?: GameState;
  readonly matchConfig: MatchConfig;
  readonly titleLabel: string;
  readonly returnScreen: ScreenId;
}

interface AppProps {
  readonly initialScreen?: ScreenId;
  readonly initialMatchState?: GameState;
  readonly initialMatchConfig?: MatchConfig;
  readonly aiClient?: AIClientHandle;
}

export function App({
  initialScreen = 'landing',
  initialMatchState,
  initialMatchConfig = { mode: 'local' },
  aiClient,
}: AppProps) {
  const { settings, setSoundEnabled, setVolume, setReducedMotion } = useSettings();
  const [screen, setScreen] = useState<ScreenId>(() => {
    if (initialMatchState) {
      return 'match';
    }
    return initialScreen;
  });
  const game = useGame(
    settings,
    initialMatchState,
    initialMatchConfig,
    aiClient,
    screen === 'match',
  );
  const [returnScreenFromTutorial, setReturnScreenFromTutorial] =
    useState<ScreenId>('landing');
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [savedMatchResult, setSavedMatchResult] = useState<LoadActiveMatchResult>(() =>
    loadActiveMatch(),
  );
  const [matchHistory, setMatchHistory] = useState<readonly CompletedMatchRecord[]>(() =>
    loadMatchHistory(),
  );
  const [challengeCompletions, setChallengeCompletions] = useState<ChallengeCompletionMap>(() =>
    loadCompletedChallenges(),
  );
  const [pendingNewMatchConfig, setPendingNewMatchConfig] =
    useState<ResumableMatchConfig | null>(null);
  const [replayPayload, setReplayPayload] = useState<ReplayViewPayload | null>(null);

  const refreshPersistenceViews = useCallback(() => {
    setSavedMatchResult(loadActiveMatch());
    setMatchHistory(loadMatchHistory());
    setChallengeCompletions(loadCompletedChallenges());
  }, []);

  const launchFreshMatch = useCallback(
    (config: ResumableMatchConfig) => {
      game.startNewMatch(undefined, config);
      setSavedMatchResult({ status: 'none' });
      setScreen('match');
    },
    [game],
  );

  const requestStartFreshMatch = useCallback(
    (config: ResumableMatchConfig) => {
      const latest = loadActiveMatch();
      if (latest.status === 'valid') {
        setSavedMatchResult(latest);
        setPendingNewMatchConfig(config);
        return;
      }
      launchFreshMatch(config);
    },
    [launchFreshMatch],
  );

  const startLocalMatch = () => requestStartFreshMatch({ mode: 'local' });
  const startVsComputerMatch = (difficulty: 'easy' | 'normal') =>
    requestStartFreshMatch({ mode: 'vs-ai', difficulty });

  const handleContinueSavedMatch = () => {
    if (savedMatchResult.status !== 'valid') {
      return;
    }
    game.resumeSavedMatch(savedMatchResult.match);
    setScreen('match');
  };

  const handleAbandonSavedMatch = () => {
    clearActiveMatch();
    refreshPersistenceViews();
  };

  const handleSelectChallenge = (challengeId: string) => {
    const challenge = getChallengeById(challengeId);
    if (!challenge) {
      return;
    }
    game.startChallenge(challenge);
    setScreen('match');
  };

  const handleViewHistoryReplay = (record: CompletedMatchRecord) => {
    setReplayPayload({
      actions: record.actionHistory,
      matchConfig: record.matchConfig,
      titleLabel: 'Match Replay',
      returnScreen: 'landing',
    });
    setScreen('replay');
  };

  const handleViewCurrentReplay = () => {
    setReplayPayload({
      actions: game.state.actionHistory,
      initialState: game.activeChallenge ? game.activeChallenge.createInitialState() : undefined,
      matchConfig: game.matchConfig,
      titleLabel: game.activeChallenge
        ? `Challenge Replay · ${game.activeChallenge.title}`
        : 'Match Replay',
      returnScreen: 'match',
    });
    setScreen('replay');
  };

  return (
    <div
      className="app-shell"
      data-reduced-motion={settings.reducedMotion ? 'true' : 'false'}
    >
      {screen === 'landing' && (
        <LandingScreen
          savedMatchResult={savedMatchResult}
          matchHistory={matchHistory}
          onPlay={() => {
            refreshPersistenceViews();
            setScreen('mode');
          }}
          onContinueMatch={handleContinueSavedMatch}
          onAbandonSavedMatch={handleAbandonSavedMatch}
          onDismissCorruptedSave={handleAbandonSavedMatch}
          onChallenges={() => {
            refreshPersistenceViews();
            setScreen('challenges');
          }}
          onViewReplay={handleViewHistoryReplay}
          onHowToPlay={() => {
            setReturnScreenFromTutorial('landing');
            setScreen('tutorial');
          }}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      )}

      {screen === 'mode' && (
        <ModeSelection
          hasSavedMatch={savedMatchResult.status === 'valid'}
          onSelectLocalTwoPlayer={startLocalMatch}
          onSelectVsComputer={startVsComputerMatch}
          onSelectChallenges={() => {
            refreshPersistenceViews();
            setScreen('challenges');
          }}
          onBack={() => {
            refreshPersistenceViews();
            setScreen('landing');
          }}
        />
      )}

      {screen === 'challenges' && (
        <ChallengesScreen
          completions={challengeCompletions}
          onSelectChallenge={handleSelectChallenge}
          onBack={() => {
            refreshPersistenceViews();
            setScreen('landing');
          }}
        />
      )}

      {screen === 'tutorial' && (
        <TutorialScreen
          onStartMatch={startLocalMatch}
          onBack={() => {
            refreshPersistenceViews();
            setScreen(returnScreenFromTutorial);
          }}
          backLabel={returnScreenFromTutorial === 'match' ? 'Back to Match' : 'Back to Menu'}
        />
      )}

      {screen === 'match' && (
        <MatchScreen
          game={game}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenHowToPlay={() => {
            setReturnScreenFromTutorial('match');
            setScreen('tutorial');
          }}
          onViewReplay={handleViewCurrentReplay}
          onReturnToChallenges={() => {
            refreshPersistenceViews();
            setScreen('challenges');
          }}
          onReturnToMenu={() => {
            refreshPersistenceViews();
            setScreen('landing');
          }}
        />
      )}

      {screen === 'replay' && replayPayload && (
        <ReplayScreen
          actions={replayPayload.actions}
          initialState={replayPayload.initialState}
          matchConfig={replayPayload.matchConfig}
          titleLabel={replayPayload.titleLabel}
          onBack={() => {
            refreshPersistenceViews();
            setScreen(replayPayload.returnScreen);
          }}
        />
      )}

      <ConfirmDialog
        isOpen={pendingNewMatchConfig !== null}
        title="Replace Saved Match?"
        message="You have an unfinished saved match. Starting a new match will discard that saved progress."
        confirmLabel="Start New Match"
        onConfirm={() => {
          const next = pendingNewMatchConfig;
          setPendingNewMatchConfig(null);
          if (next) {
            launchFreshMatch(next);
          }
        }}
        onCancel={() => setPendingNewMatchConfig(null)}
      />

      <SettingsModal
        isOpen={settingsOpen}
        settings={settings}
        onToggleSound={setSoundEnabled}
        onChangeVolume={setVolume}
        onToggleReducedMotion={setReducedMotion}
        onClose={() => setSettingsOpen(false)}
      />
    </div>
  );
}
