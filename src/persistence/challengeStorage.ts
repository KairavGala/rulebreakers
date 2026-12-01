import { CHALLENGE_COMPLETION_STORAGE_KEY } from './types.ts';
import type { ChallengeCompletionMap } from './types.ts';

function getStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || typeof window.localStorage?.getItem !== 'function') {
      return null;
    }
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadCompletedChallenges(): ChallengeCompletionMap {
  const storage = getStorage();
  if (!storage) {
    return {};
  }
  try {
    const raw = storage.getItem(CHALLENGE_COMPLETION_STORAGE_KEY);
    if (!raw) {
      return {};
    }
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const result: Record<string, { completedAt: string; bestTurns: number }> = {};
    for (const [id, entry] of Object.entries(parsed as Record<string, unknown>)) {
      if (
        entry &&
        typeof entry === 'object' &&
        !Array.isArray(entry) &&
        typeof (entry as { completedAt?: unknown }).completedAt === 'string' &&
        typeof (entry as { bestTurns?: unknown }).bestTurns === 'number' &&
        Number.isInteger((entry as { bestTurns: number }).bestTurns) &&
        (entry as { bestTurns: number }).bestTurns >= 1
      ) {
        result[id] = {
          completedAt: (entry as { completedAt: string }).completedAt,
          bestTurns: (entry as { bestTurns: number }).bestTurns,
        };
      }
    }
    return result;
  } catch {
    return {};
  }
}

export function markChallengeCompleted(
  challengeId: string,
  turnsUsed: number,
  completedAt: string = new Date().toISOString(),
): ChallengeCompletionMap {
  const existing = loadCompletedChallenges();
  const prevBest = existing[challengeId]?.bestTurns;
  const bestTurns = prevBest !== undefined ? Math.min(prevBest, turnsUsed) : turnsUsed;

  const updated: ChallengeCompletionMap = {
    ...existing,
    [challengeId]: {
      completedAt,
      bestTurns,
    },
  };

  const storage = getStorage();
  if (storage) {
    try {
      storage.setItem(CHALLENGE_COMPLETION_STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // Ignore storage errors
    }
  }
  return updated;
}
