import type { Settings } from '../hooks/useSettings.ts';

export type SoundCue = 'select' | 'move' | 'capture' | 'rule' | 'portal' | 'end';

const CUE_CONFIG: Record<SoundCue, { freq: number; duration: number; type: OscillatorType }> = {
  select: { freq: 520, duration: 0.045, type: 'sine' },
  move: { freq: 340, duration: 0.07, type: 'triangle' },
  capture: { freq: 210, duration: 0.12, type: 'sawtooth' },
  rule: { freq: 640, duration: 0.11, type: 'sine' },
  portal: { freq: 780, duration: 0.15, type: 'sine' },
  end: { freq: 440, duration: 0.22, type: 'triangle' },
};

let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const AudioCtor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtor) {
    return null;
  }
  if (!sharedCtx) {
    sharedCtx = new AudioCtor();
  }
  return sharedCtx;
}

export function playSoundCue(cue: SoundCue, settings: Settings): void {
  if (!settings.soundEnabled || settings.volume <= 0) {
    return;
  }
  try {
    const ctx = getAudioContext();
    if (!ctx) {
      return;
    }
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    const spec = CUE_CONFIG[cue];
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = spec.type;
    osc.frequency.setValueAtTime(spec.freq, ctx.currentTime);
    const level = Math.min(1, Math.max(0, settings.volume)) * 0.08;
    gain.gain.setValueAtTime(level, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + spec.duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + spec.duration);
  } catch {
    // Gracefully ignore audio errors in restricted or headless environments
  }
}
