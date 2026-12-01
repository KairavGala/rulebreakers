import { useRef } from 'react';
import { useModalFocus } from '../../hooks/useModalFocus.ts';
import type { Settings } from '../../hooks/useSettings.ts';

interface SettingsModalProps {
  readonly isOpen: boolean;
  readonly settings: Settings;
  readonly onToggleSound: (enabled: boolean) => void;
  readonly onChangeVolume: (volume: number) => void;
  readonly onToggleReducedMotion: (reduced: boolean) => void;
  readonly onClose: () => void;
}

export function SettingsModal({
  isOpen,
  settings,
  onToggleSound,
  onChangeVolume,
  onToggleReducedMotion,
  onClose,
}: SettingsModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  useModalFocus(isOpen, panelRef, onClose);

  if (!isOpen) {
    return null;
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
    >
      <div ref={panelRef} tabIndex={-1} className="surface-card modal-panel">
        <h2 id="settings-modal-title" style={{ margin: 0 }}>
          Settings
        </h2>

        <div className="settings-row">
          <label htmlFor="setting-sound-toggle">
            <strong>Sound Effects</strong>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Subtle synthesized audio cues for moves and rules
            </div>
          </label>
          <input
            id="setting-sound-toggle"
            type="checkbox"
            checked={settings.soundEnabled}
            onChange={(e) => onToggleSound(e.target.checked)}
          />
        </div>

        <div className="settings-row">
          <label htmlFor="setting-volume-range">
            <strong>Volume ({Math.round(settings.volume * 100)}%)</strong>
          </label>
          <input
            id="setting-volume-range"
            type="range"
            min={0}
            max={100}
            value={Math.round(settings.volume * 100)}
            disabled={!settings.soundEnabled}
            onChange={(e) => onChangeVolume(Number(e.target.value) / 100)}
          />
        </div>

        <div className="settings-row" style={{ borderBottom: 'none' }}>
          <label htmlFor="setting-motion-toggle">
            <strong>Reduced Motion</strong>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Minimize animations and board transition effects
            </div>
          </label>
          <input
            id="setting-motion-toggle"
            type="checkbox"
            checked={settings.reducedMotion}
            onChange={(e) => onToggleReducedMotion(e.target.checked)}
          />
        </div>

        <div className="modal-actions">
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
