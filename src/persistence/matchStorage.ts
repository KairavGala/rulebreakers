import {
  deserializeSave,
  isValidActionShape,
  replayActions,
  serializeState,
} from '../engine/index.ts';
import type { GameAction, GameEndReason, GameState, PlayerId } from '../engine/index.ts';
import {
  ACTIVE_MATCH_STORAGE_KEY,
  MATCH_HISTORY_STORAGE_KEY,
  MAX_MATCH_HISTORY,
  PERSISTENCE_SCHEMA_VERSION,
} from './types.ts';
import type {
  CompletedMatchRecord,
  LoadActiveMatchResult,
  ResumableMatchConfig,
  StoredActiveMatch,
} from './types.ts';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidMatchConfig(value: unknown): value is ResumableMatchConfig {
  if (!isRecord(value)) {
    return false;
  }
  if (value.mode === 'local') {
    return true;
  }
  if (value.mode === 'vs-ai') {
    return value.difficulty === 'easy' || value.difficulty === 'normal';
  }
  return false;
}

function isValidIsoTimestamp(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && !Number.isNaN(Date.parse(value));
}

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

export function saveActiveMatch(
  state: GameState,
  matchConfig: ResumableMatchConfig,
  savedAt: string = new Date().toISOString(),
): boolean {
  if (state.status !== 'IN_PROGRESS') {
    clearActiveMatch();
    return false;
  }
  const storage = getStorage();
  if (!storage) {
    return false;
  }
  const record: StoredActiveMatch = {
    schemaVersion: PERSISTENCE_SCHEMA_VERSION,
    savedAt,
    matchConfig,
    engineSaveJson: serializeState(state),
  };
  try {
    storage.setItem(ACTIVE_MATCH_STORAGE_KEY, JSON.stringify(record));
    return true;
  } catch {
    return false;
  }
}

export function validateStoredActiveMatch(rawJson: string): LoadActiveMatchResult {
  if (!rawJson || rawJson.trim().length === 0) {
    return { status: 'none' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { status: 'corrupted', error: 'Saved match data is not valid JSON.' };
  }

  if (!isRecord(parsed)) {
    return { status: 'corrupted', error: 'Saved match payload must be an object.' };
  }

  if (parsed.schemaVersion !== PERSISTENCE_SCHEMA_VERSION) {
    return {
      status: 'corrupted',
      error: `Unsupported save schema version: ${String(parsed.schemaVersion)}.`,
    };
  }

  if (!isValidIsoTimestamp(parsed.savedAt)) {
    return { status: 'corrupted', error: 'Saved match timestamp is invalid.' };
  }

  if (!isValidMatchConfig(parsed.matchConfig)) {
    return { status: 'corrupted', error: 'Saved match configuration is invalid.' };
  }

  if (typeof parsed.engineSaveJson !== 'string') {
    return { status: 'corrupted', error: 'Saved match engine snapshot is missing.' };
  }

  const engineResult = deserializeSave(parsed.engineSaveJson);
  if (!engineResult.ok) {
    return { status: 'corrupted', error: engineResult.error };
  }

  if (engineResult.state.status !== 'IN_PROGRESS') {
    return { status: 'corrupted', error: 'Saved match is already finished.' };
  }

  return {
    status: 'valid',
    match: {
      savedAt: parsed.savedAt,
      matchConfig: parsed.matchConfig,
      state: engineResult.state,
    },
  };
}

export function loadActiveMatch(): LoadActiveMatchResult {
  const storage = getStorage();
  if (!storage) {
    return { status: 'none' };
  }
  try {
    const raw = storage.getItem(ACTIVE_MATCH_STORAGE_KEY);
    if (raw === null) {
      return { status: 'none' };
    }
    return validateStoredActiveMatch(raw);
  } catch {
    return { status: 'corrupted', error: 'Unable to read saved match from localStorage.' };
  }
}

export function clearActiveMatch(): void {
  const storage = getStorage();
  if (!storage) {
    return;
  }
  try {
    storage.removeItem(ACTIVE_MATCH_STORAGE_KEY);
  } catch {
    // Ignore storage removal errors
  }
}

const VALID_END_REASONS: readonly GameEndReason[] = [
  'CORE_CAPTURE',
  'TURN_LIMIT_DRAW',
  'THREEFOLD_REPETITION',
  'NO_LEGAL_MOVES',
];

function validateCompletedMatchRecord(item: unknown): item is CompletedMatchRecord {
  if (!isRecord(item)) {
    return false;
  }
  if (
    typeof item.id !== 'string' ||
    item.id.length === 0 ||
    item.schemaVersion !== PERSISTENCE_SCHEMA_VERSION ||
    !isValidIsoTimestamp(item.completedAt) ||
    !isValidMatchConfig(item.matchConfig) ||
    typeof item.completedTurns !== 'number' ||
    !Number.isInteger(item.completedTurns) ||
    item.completedTurns < 0 ||
    !Array.isArray(item.actionHistory) ||
    item.actionHistory.length === 0
  ) {
    return false;
  }
  if (
    item.winner !== null &&
    item.winner !== ('p1' as PlayerId) &&
    item.winner !== ('p2' as PlayerId)
  ) {
    return false;
  }
  if (
    typeof item.winReason !== 'string' ||
    !VALID_END_REASONS.includes(item.winReason as GameEndReason)
  ) {
    return false;
  }
  for (const action of item.actionHistory) {
    if (!isValidActionShape(action)) {
      return false;
    }
  }
  const replay = replayActions(item.actionHistory as readonly GameAction[]);
  return replay.ok && replay.finalState.status === 'FINISHED';
}

export function loadMatchHistory(): CompletedMatchRecord[] {
  const storage = getStorage();
  if (!storage) {
    return [];
  }
  try {
    const raw = storage.getItem(MATCH_HISTORY_STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter(validateCompletedMatchRecord).slice(0, MAX_MATCH_HISTORY);
  } catch {
    return [];
  }
}

export function saveCompletedMatchToHistory(
  state: GameState,
  matchConfig: ResumableMatchConfig,
  completedAt: string = new Date().toISOString(),
): CompletedMatchRecord | null {
  if (state.status !== 'FINISHED' || state.actionHistory.length === 0) {
    return null;
  }
  const record: CompletedMatchRecord = {
    id: `match-${Date.now()}-${state.actionHistory.length}`,
    schemaVersion: PERSISTENCE_SCHEMA_VERSION,
    completedAt,
    matchConfig,
    winner: state.winner,
    winReason: state.winReason,
    completedTurns: state.completedTurns,
    actionHistory: state.actionHistory,
  };

  const storage = getStorage();
  if (!storage) {
    return record;
  }
  try {
    const existing = loadMatchHistory();
    const updated = [record, ...existing].slice(0, MAX_MATCH_HISTORY);
    storage.setItem(MATCH_HISTORY_STORAGE_KEY, JSON.stringify(updated));
    return record;
  } catch {
    return record;
  }
}

export function clearMatchHistory(): void {
  const storage = getStorage();
  if (!storage) {
    return;
  }
  try {
    storage.removeItem(MATCH_HISTORY_STORAGE_KEY);
  } catch {
    // Ignore storage removal errors
  }
}
