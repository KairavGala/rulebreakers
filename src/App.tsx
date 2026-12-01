import { useState } from 'react';
import type { AIClientHandle, MatchConfig } from './ai/index.ts';
import { SettingsModal } from './components/overlays/SettingsModal.tsx';
import type { GameState } from './engine/index.ts';
import { useGame } from './hooks/useGame.ts';
import { useSettings } from './hooks/useSettings.ts';
import { LandingScreen } from './screens/LandingScreen.tsx';
import { MatchScreen } from './screens/MatchScreen.tsx';
import { ModeSelection } from './screens/ModeSelection.tsx';
import { TutorialScreen } from './screens/TutorialScreen.tsx';

export type ScreenId = 'landing' | 'mode' | 'match' | 'tutorial';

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
  const game = useGame(settings, initialMatchState, initialMatchConfig, aiClient);

  const [screen, setScreen] = useState<ScreenId>(() => {
    if (initialMatchState) {
      return 'match';
    }
    return initialScreen;
  });
  const [returnScreenFromTutorial, setReturnScreenFromTutorial] =
    useState<ScreenId>('landing');
  const [settingsOpen, setSettingsOpen] = useState(false);

  const startLocalMatch = () => {
    game.startNewMatch(undefined, { mode: 'local' });
    setScreen('match');
  };

  const startVsComputerMatch = (difficulty: 'easy' | 'normal') => {
    game.startNewMatch(undefined, { mode: 'vs-ai', difficulty });
    setScreen('match');
  };

  return (
    <div
      className="app-shell"
      data-reduced-motion={settings.reducedMotion ? 'true' : 'false'}
    >
      {screen === 'landing' && (
        <LandingScreen
          onPlay={() => setScreen('mode')}
          onHowToPlay={() => {
            setReturnScreenFromTutorial('landing');
            setScreen('tutorial');
          }}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      )}

      {screen === 'mode' && (
        <ModeSelection
          onSelectLocalTwoPlayer={startLocalMatch}
          onSelectVsComputer={startVsComputerMatch}
          onBack={() => setScreen('landing')}
        />
      )}

      {screen === 'tutorial' && (
        <TutorialScreen
          onStartMatch={startLocalMatch}
          onBack={() => setScreen(returnScreenFromTutorial)}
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
          onReturnToMenu={() => setScreen('landing')}
        />
      )}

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
