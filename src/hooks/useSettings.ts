import { useCallback, useEffect, useState } from 'react';

export interface Settings {
  readonly soundEnabled: boolean;
  readonly volume: number;
  readonly reducedMotion: boolean;
}

export const SETTINGS_STORAGE_KEY = 'rulebreakers.settings.v1';

const DEFAULT_SETTINGS: Settings = {
  soundEnabled: true,
  volume: 0.6,
  reducedMotion: false,
};

function loadInitialSettings(): Settings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) {
      return DEFAULT_SETTINGS;
    }
    const parsed = JSON.parse(raw) as Partial<Settings>;
    return {
      soundEnabled:
        typeof parsed.soundEnabled === 'boolean'
          ? parsed.soundEnabled
          : DEFAULT_SETTINGS.soundEnabled,
      volume:
        typeof parsed.volume === 'number' && parsed.volume >= 0 && parsed.volume <= 1
          ? parsed.volume
          : DEFAULT_SETTINGS.volume,
      reducedMotion:
        typeof parsed.reducedMotion === 'boolean'
          ? parsed.reducedMotion
          : DEFAULT_SETTINGS.reducedMotion,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function useSettings() {
  const [settings, setSettings] = useState<Settings>(loadInitialSettings);

  useEffect(() => {
    try {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage failures in restricted contexts
    }
  }, [settings]);

  const setSoundEnabled = useCallback((soundEnabled: boolean) => {
    setSettings((prev) => ({ ...prev, soundEnabled }));
  }, []);

  const setVolume = useCallback((volume: number) => {
    const clamped = Math.min(1, Math.max(0, volume));
    setSettings((prev) => ({ ...prev, volume: clamped }));
  }, []);

  const setReducedMotion = useCallback((reducedMotion: boolean) => {
    setSettings((prev) => ({ ...prev, reducedMotion }));
  }, []);

  return {
    settings,
    setSoundEnabled,
    setVolume,
    setReducedMotion,
  };
}
