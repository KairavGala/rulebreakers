import {
  ALL_RULE_CARDS,
  BOARD_SIZE,
  EXPECTED_PIECE_IDS,
  INITIAL_PIECE_SPECS,
  MAX_TOKENS,
  SAVE_VERSION,
  TURN_LIMIT,
  compareCoords,
  coordKey,
  getCoreId,
  isInBounds,
  sameCoord,
} from './constants.ts';
import { isValidActionShape, isValidCoordShape } from './validate.ts';
import { RULE_REGISTRY } from './rules/registry.ts';
import type {
  ActiveEffect,
  GameAction,
  GameEndReason,
  GameState,
  NonCoreArchetype,
  NullifyEffect,
  Piece,
  PlayerId,
  PortalEffect,
  RuleCardId,
  SaveEnvelope,
  ShiftEffect,
  SwapEffect,
} from './types.ts';

function canonicalizeJsonValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalizeJsonValue);
  }
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      sorted[key] = canonicalizeJsonValue(record[key]);
    }
    return sorted;
  }
  return value;
}

function canonicalEffectKey(effect: ActiveEffect, nullifyByPortalId: Map<string, NullifyEffect>): string {
  switch (effect.cardId) {
    case 'swap': {
      const entries = [
        `${effect.pieceAId}:${effect.pieceAOriginalArchetype}`,
        `${effect.pieceBId}:${effect.pieceBOriginalArchetype}`,
      ].sort();
      return `swap|${effect.owner}|${effect.remainingRounds}|${entries[0]}|${entries[1]}`;
    }
    case 'shift':
      return `shift|${effect.owner}|${effect.remainingRounds}|${effect.pieceId}|${effect.newArchetype}`;
    case 'portal': {
      const endpoints = [effect.tileA, effect.tileB].sort(compareCoords);
      const nullify = nullifyByPortalId.get(effect.id);
      const nullifyPart = nullify
        ? `nullified:${nullify.owner}:${nullify.remainingRounds}`
        : 'active';
      return `portal|${effect.owner}|${effect.remainingRounds}|${coordKey(endpoints[0]!)}|${coordKey(endpoints[1]!)}|${nullifyPart}`;
    }
    case 'nullify':
      return '';
  }
}

/**
 * Computes a canonical complete state identity for threefold repetition detection.
 * Excludes turn counters, action history, position count map, and ephemeral effect IDs,
 * while capturing active player, rule-edit flag, tokens, cooldowns, all pieces, and all active/suppressed effects.
 */
export function getRepetitionKey(state: GameState): string {
  const nullifyByPortalId = new Map<string, NullifyEffect>();
  for (const effect of state.activeEffects) {
    if (effect.cardId === 'nullify') {
      nullifyByPortalId.set(effect.targetPortalEffectId, effect);
    }
  }

  const piecesPart = Object.keys(state.pieces)
    .sort()
    .map((id) => {
      const piece = state.pieces[id]!;
      const posPart = piece.alive && piece.position ? coordKey(piece.position) : 'dead';
      return `${piece.id}:${piece.owner}:${piece.baseArchetype}:${posPart}`;
    })
    .join(';');

  const cooldownPart = (['p1', 'p2'] as const)
    .map((player) =>
      ALL_RULE_CARDS.map((card) => `${player}.${card}=${state.cooldowns[player][card]}`).join(','),
    )
    .join(';');

  const effectsPart = state.activeEffects
    .map((effect) => canonicalEffectKey(effect, nullifyByPortalId))
    .filter((entry) => entry.length > 0)
    .sort()
    .join(';');

  return [
    `active=${state.activePlayer}`,
    `edited=${state.ruleEditedThisTurn ? state.ruleCardPlayedThisTurn ?? '1' : '0'}`,
    `tokens=${state.tokens.p1},${state.tokens.p2}`,
    `cd=${cooldownPart}`,
    `pieces=${piecesPart}`,
    `effects=${effectsPart}`,
  ].join('#');
}

export function serializeState(state: GameState): string {
  const envelope: SaveEnvelope = {
    version: SAVE_VERSION,
    state,
  };
  return JSON.stringify(canonicalizeJsonValue(envelope));
}

export type SaveValidationResult =
  | { readonly ok: true; readonly state: GameState }
  | { readonly ok: false; readonly error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isPlayerId(value: unknown): value is PlayerId {
  return value === 'p1' || value === 'p2';
}

function isNonCoreArchetype(value: unknown): value is NonCoreArchetype {
  return value === 'strider' || value === 'lancer' || value === 'jumper' || value === 'guard';
}

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function isPositiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1;
}

const VALID_END_REASONS: readonly GameEndReason[] = [
  'CORE_CAPTURE',
  'TURN_LIMIT_DRAW',
  'THREEFOLD_REPETITION',
  'NO_LEGAL_MOVES',
];

/**
 * Validates an untrusted parsed save payload and rejects malformed, tampered,
 * unsupported-version, or internally inconsistent game states.
 */
export function validateSaveData(input: unknown): SaveValidationResult {
  if (!isRecord(input)) {
    return { ok: false, error: 'Save payload must be a JSON object.' };
  }

  if (input.version !== SAVE_VERSION) {
    return {
      ok: false,
      error: `Unsupported save version: expected ${SAVE_VERSION}, got ${String(input.version)}.`,
    };
  }

  const rawState = input.state;
  if (!isRecord(rawState)) {
    return { ok: false, error: 'Save payload is missing a valid state object.' };
  }

  if (rawState.version !== SAVE_VERSION) {
    return {
      ok: false,
      error: `State version mismatch: expected ${SAVE_VERSION}, got ${String(rawState.version)}.`,
    };
  }

  if (rawState.status !== 'IN_PROGRESS' && rawState.status !== 'FINISHED') {
    return { ok: false, error: `Invalid game status: ${String(rawState.status)}.` };
  }

  const winner = rawState.winner;
  const winReason = rawState.winReason;
  if (rawState.status === 'IN_PROGRESS') {
    if (winner !== null || winReason !== null) {
      return { ok: false, error: 'In-progress state cannot have a winner or winReason.' };
    }
  } else {
    if (typeof winReason !== 'string' || !VALID_END_REASONS.includes(winReason as GameEndReason)) {
      return { ok: false, error: `Finished state has invalid winReason: ${String(winReason)}.` };
    }
    if (winReason === 'CORE_CAPTURE') {
      if (!isPlayerId(winner)) {
        return { ok: false, error: 'CORE_CAPTURE state must specify a valid winner.' };
      }
    } else {
      if (winner !== null) {
        return { ok: false, error: `Draw reason "${winReason}" must have winner === null.` };
      }
      if (winReason === 'TURN_LIMIT_DRAW' && (typeof rawState.completedTurns !== 'number' || rawState.completedTurns < TURN_LIMIT)) {
        return { ok: false, error: 'TURN_LIMIT_DRAW requires completedTurns >= TURN_LIMIT.' };
      }
    }
  }

  if (!isPlayerId(rawState.activePlayer)) {
    return { ok: false, error: `Invalid activePlayer: ${String(rawState.activePlayer)}.` };
  }

  if (!isPositiveInt(rawState.turnNumber)) {
    return { ok: false, error: 'turnNumber must be an integer >= 1.' };
  }

  if (!isNonNegativeInt(rawState.completedTurns)) {
    return { ok: false, error: 'completedTurns must be a non-negative integer.' };
  }

  if (rawState.status === 'IN_PROGRESS' && rawState.completedTurns >= TURN_LIMIT) {
    return { ok: false, error: 'In-progress state cannot have completedTurns >= TURN_LIMIT.' };
  }

  if (typeof rawState.ruleEditedThisTurn !== 'boolean') {
    return { ok: false, error: 'ruleEditedThisTurn must be a boolean.' };
  }

  const rawPlayedCard = rawState.ruleCardPlayedThisTurn;
  if (rawState.ruleEditedThisTurn) {
    if (
      typeof rawPlayedCard !== 'string' ||
      !ALL_RULE_CARDS.includes(rawPlayedCard as RuleCardId)
    ) {
      return {
        ok: false,
        error: 'ruleCardPlayedThisTurn must be a valid RuleCardId when ruleEditedThisTurn is true.',
      };
    }
  } else if (rawPlayedCard !== null) {
    return {
      ok: false,
      error: 'ruleCardPlayedThisTurn must be null when ruleEditedThisTurn is false.',
    };
  }

  if (!isPositiveInt(rawState.nextEffectSeq)) {
    return { ok: false, error: 'nextEffectSeq must be an integer >= 1.' };
  }

  // Tokens
  if (!isRecord(rawState.tokens)) {
    return { ok: false, error: 'tokens must be an object.' };
  }
  for (const player of ['p1', 'p2'] as const) {
    const val = rawState.tokens[player];
    if (!isNonNegativeInt(val) || val > MAX_TOKENS) {
      return { ok: false, error: `Invalid token count for ${player}: ${String(val)}.` };
    }
  }

  // Cooldowns
  if (!isRecord(rawState.cooldowns)) {
    return { ok: false, error: 'cooldowns must be an object.' };
  }
  for (const player of ['p1', 'p2'] as const) {
    const playerCd = rawState.cooldowns[player];
    if (!isRecord(playerCd) || Object.keys(playerCd).length !== ALL_RULE_CARDS.length) {
      return { ok: false, error: `Invalid cooldowns map for ${player}.` };
    }
    for (const card of ALL_RULE_CARDS) {
      const cdVal = playerCd[card];
      if (!isNonNegativeInt(cdVal) || cdVal > RULE_REGISTRY[card].cooldownTurns) {
        return { ok: false, error: `Invalid cooldown for ${player}.${card}.` };
      }
    }
  }

  // Board
  if (!Array.isArray(rawState.board) || rawState.board.length !== BOARD_SIZE) {
    return { ok: false, error: `board must be a ${BOARD_SIZE}x${BOARD_SIZE} array.` };
  }
  for (let r = 0; r < BOARD_SIZE; r += 1) {
    const row = rawState.board[r];
    if (!Array.isArray(row) || row.length !== BOARD_SIZE) {
      return { ok: false, error: `board row ${r} must have length ${BOARD_SIZE}.` };
    }
    for (let c = 0; c < BOARD_SIZE; c += 1) {
      const cell = row[c];
      if (cell !== null && typeof cell !== 'string') {
        return { ok: false, error: `board[${r}][${c}] must be a piece ID string or null.` };
      }
    }
  }

  // Pieces
  if (!isRecord(rawState.pieces)) {
    return { ok: false, error: 'pieces must be an object.' };
  }
  const pieceKeys = Object.keys(rawState.pieces);
  if (pieceKeys.length !== EXPECTED_PIECE_IDS.length) {
    return { ok: false, error: `Expected ${EXPECTED_PIECE_IDS.length} pieces, got ${pieceKeys.length}.` };
  }

  const pieces: Record<string, Piece> = {};
  for (const spec of INITIAL_PIECE_SPECS) {
    const rawPiece = rawState.pieces[spec.id];
    if (!isRecord(rawPiece)) {
      return { ok: false, error: `Missing piece "${spec.id}".` };
    }
    if (
      rawPiece.id !== spec.id ||
      rawPiece.owner !== spec.owner ||
      rawPiece.baseArchetype !== spec.baseArchetype ||
      typeof rawPiece.alive !== 'boolean'
    ) {
      return { ok: false, error: `Piece "${spec.id}" has invalid metadata.` };
    }

    if (rawPiece.alive) {
      if (!isValidCoordShape(rawPiece.position) || !isInBounds(rawPiece.position)) {
        return { ok: false, error: `Living piece "${spec.id}" has invalid position.` };
      }
      const boardCell = (rawState.board[rawPiece.position.row] as unknown[])[rawPiece.position.col];
      if (boardCell !== spec.id) {
        return {
          ok: false,
          error: `Board mismatch for living piece "${spec.id}" at (${rawPiece.position.row}, ${rawPiece.position.col}).`,
        };
      }
      pieces[spec.id] = {
        id: spec.id,
        owner: spec.owner,
        baseArchetype: spec.baseArchetype,
        alive: true,
        position: { row: rawPiece.position.row, col: rawPiece.position.col },
      };
    } else {
      if (rawPiece.position !== null) {
        return { ok: false, error: `Captured piece "${spec.id}" must have position === null.` };
      }
      pieces[spec.id] = {
        id: spec.id,
        owner: spec.owner,
        baseArchetype: spec.baseArchetype,
        alive: false,
        position: null,
      };
    }
  }

  // Verify no stray piece IDs or duplicates on the board
  const seenBoardPieces = new Set<string>();
  for (let r = 0; r < BOARD_SIZE; r += 1) {
    const row = rawState.board[r] as (string | null)[];
    for (let c = 0; c < BOARD_SIZE; c += 1) {
      const cell = row[c];
      if (typeof cell === 'string') {
        const piece = pieces[cell];
        if (!piece || !piece.alive || !piece.position || piece.position.row !== r || piece.position.col !== c) {
          return { ok: false, error: `Board cell (${r}, ${c}) references inconsistent piece "${cell}".` };
        }
        if (seenBoardPieces.has(cell)) {
          return { ok: false, error: `Piece "${cell}" appears multiple times on the board.` };
        }
        seenBoardPieces.add(cell);
      }
    }
  }

  // Core liveness consistency
  const p1CoreAlive = pieces[getCoreId('p1')]!.alive;
  const p2CoreAlive = pieces[getCoreId('p2')]!.alive;
  if (rawState.status === 'IN_PROGRESS' && (!p1CoreAlive || !p2CoreAlive)) {
    return { ok: false, error: 'In-progress game must have both Cores alive.' };
  }
  if (winReason === 'CORE_CAPTURE') {
    const loserCoreAlive = winner === 'p1' ? p2CoreAlive : p1CoreAlive;
    const winnerCoreAlive = winner === 'p1' ? p1CoreAlive : p2CoreAlive;
    if (loserCoreAlive || !winnerCoreAlive) {
      return { ok: false, error: 'CORE_CAPTURE requires winner Core alive and opponent Core captured.' };
    }
  }

  // Active effects
  if (!Array.isArray(rawState.activeEffects)) {
    return { ok: false, error: 'activeEffects must be an array.' };
  }
  const seenEffectIds = new Set<string>();
  const modifiedPieceIds = new Set<string>();
  const portalTiles = new Set<string>();
  const portalIds = new Set<string>();
  const nullifiedPortalIds = new Set<string>();
  const parsedEffects: ActiveEffect[] = [];

  for (const rawEffect of rawState.activeEffects) {
    if (!isRecord(rawEffect) || typeof rawEffect.id !== 'string' || rawEffect.id.length === 0) {
      return { ok: false, error: 'Each active effect must have a non-empty string id.' };
    }
    if (seenEffectIds.has(rawEffect.id)) {
      return { ok: false, error: `Duplicate active effect id "${rawEffect.id}".` };
    }
    seenEffectIds.add(rawEffect.id);

    if (!isPlayerId(rawEffect.owner) || !isPositiveInt(rawEffect.remainingRounds)) {
      return { ok: false, error: `Effect "${rawEffect.id}" has invalid owner or remainingRounds.` };
    }

    switch (rawEffect.cardId) {
      case 'swap': {
        if (
          rawEffect.remainingRounds > RULE_REGISTRY.swap.durationRounds ||
          typeof rawEffect.pieceAId !== 'string' ||
          typeof rawEffect.pieceBId !== 'string' ||
          rawEffect.pieceAId === rawEffect.pieceBId ||
          !isNonCoreArchetype(rawEffect.pieceAOriginalArchetype) ||
          !isNonCoreArchetype(rawEffect.pieceBOriginalArchetype)
        ) {
          return { ok: false, error: `Invalid swap effect "${rawEffect.id}".` };
        }
        const pieceA = pieces[rawEffect.pieceAId];
        const pieceB = pieces[rawEffect.pieceBId];
        if (
          !pieceA ||
          !pieceB ||
          (!pieceA.alive && !pieceB.alive) ||
          pieceA.owner !== rawEffect.owner ||
          pieceB.owner !== rawEffect.owner ||
          pieceA.baseArchetype !== rawEffect.pieceAOriginalArchetype ||
          pieceB.baseArchetype !== rawEffect.pieceBOriginalArchetype
        ) {
          return { ok: false, error: `Swap effect "${rawEffect.id}" references invalid pieces.` };
        }
        if (modifiedPieceIds.has(pieceA.id) || modifiedPieceIds.has(pieceB.id)) {
          return { ok: false, error: `Overlapping movement effect detected for swap "${rawEffect.id}".` };
        }
        modifiedPieceIds.add(pieceA.id);
        modifiedPieceIds.add(pieceB.id);
        const swap: SwapEffect = {
          id: rawEffect.id,
          cardId: 'swap',
          owner: rawEffect.owner,
          remainingRounds: rawEffect.remainingRounds,
          pieceAId: pieceA.id,
          pieceAOriginalArchetype: rawEffect.pieceAOriginalArchetype,
          pieceBId: pieceB.id,
          pieceBOriginalArchetype: rawEffect.pieceBOriginalArchetype,
        };
        parsedEffects.push(swap);
        break;
      }

      case 'shift': {
        if (
          rawEffect.remainingRounds > RULE_REGISTRY.shift.durationRounds ||
          typeof rawEffect.pieceId !== 'string' ||
          !isNonCoreArchetype(rawEffect.newArchetype)
        ) {
          return { ok: false, error: `Invalid shift effect "${rawEffect.id}".` };
        }
        const piece = pieces[rawEffect.pieceId];
        if (
          !piece ||
          !piece.alive ||
          piece.owner !== rawEffect.owner ||
          piece.baseArchetype === 'core' ||
          rawEffect.newArchetype === piece.baseArchetype
        ) {
          return { ok: false, error: `Shift effect "${rawEffect.id}" has invalid piece or archetype.` };
        }
        if (modifiedPieceIds.has(piece.id)) {
          return { ok: false, error: `Overlapping movement effect detected for shift "${rawEffect.id}".` };
        }
        modifiedPieceIds.add(piece.id);
        const shift: ShiftEffect = {
          id: rawEffect.id,
          cardId: 'shift',
          owner: rawEffect.owner,
          remainingRounds: rawEffect.remainingRounds,
          pieceId: piece.id,
          newArchetype: rawEffect.newArchetype,
        };
        parsedEffects.push(shift);
        break;
      }

      case 'portal': {
        if (
          rawEffect.remainingRounds > RULE_REGISTRY.portal.durationRounds ||
          !isValidCoordShape(rawEffect.tileA) ||
          !isValidCoordShape(rawEffect.tileB) ||
          !isInBounds(rawEffect.tileA) ||
          !isInBounds(rawEffect.tileB) ||
          sameCoord(rawEffect.tileA, rawEffect.tileB)
        ) {
          return { ok: false, error: `Invalid portal coordinates in "${rawEffect.id}".` };
        }
        const keyA = coordKey(rawEffect.tileA);
        const keyB = coordKey(rawEffect.tileB);
        if (portalTiles.has(keyA) || portalTiles.has(keyB)) {
          return { ok: false, error: `Overlapping portal endpoints in "${rawEffect.id}".` };
        }
        portalTiles.add(keyA);
        portalTiles.add(keyB);
        portalIds.add(rawEffect.id);
        const portal: PortalEffect = {
          id: rawEffect.id,
          cardId: 'portal',
          owner: rawEffect.owner,
          remainingRounds: rawEffect.remainingRounds,
          tileA: { row: rawEffect.tileA.row, col: rawEffect.tileA.col },
          tileB: { row: rawEffect.tileB.row, col: rawEffect.tileB.col },
        };
        parsedEffects.push(portal);
        break;
      }

      case 'nullify': {
        if (
          rawEffect.remainingRounds > RULE_REGISTRY.nullify.durationRounds ||
          typeof rawEffect.targetPortalEffectId !== 'string'
        ) {
          return { ok: false, error: `Invalid nullify effect "${rawEffect.id}".` };
        }
        const nullify: NullifyEffect = {
          id: rawEffect.id,
          cardId: 'nullify',
          owner: rawEffect.owner,
          remainingRounds: rawEffect.remainingRounds,
          targetPortalEffectId: rawEffect.targetPortalEffectId,
        };
        parsedEffects.push(nullify);
        break;
      }

      default:
        return { ok: false, error: `Unknown effect cardId: ${String(rawEffect.cardId)}.` };
    }
  }

  for (const effect of parsedEffects) {
    if (effect.cardId === 'nullify') {
      if (!portalIds.has(effect.targetPortalEffectId)) {
        return {
          ok: false,
          error: `Nullify effect "${effect.id}" targets missing portal "${effect.targetPortalEffectId}".`,
        };
      }
      if (nullifiedPortalIds.has(effect.targetPortalEffectId)) {
        return {
          ok: false,
          error: `Portal "${effect.targetPortalEffectId}" has duplicate nullify effects.`,
        };
      }
      nullifiedPortalIds.add(effect.targetPortalEffectId);
    }
  }

  // Position counts
  if (!isRecord(rawState.positionCounts)) {
    return { ok: false, error: 'positionCounts must be an object.' };
  }
  const positionCounts: Record<string, number> = {};
  for (const [k, v] of Object.entries(rawState.positionCounts)) {
    if (!isPositiveInt(v)) {
      return { ok: false, error: `positionCounts["${k}"] must be an integer >= 1.` };
    }
    positionCounts[k] = v;
  }

  // Action history
  if (!Array.isArray(rawState.actionHistory)) {
    return { ok: false, error: 'actionHistory must be an array.' };
  }
  const actionHistory: GameAction[] = [];
  for (let i = 0; i < rawState.actionHistory.length; i += 1) {
    const rawAction = rawState.actionHistory[i];
    if (!isValidActionShape(rawAction)) {
      return { ok: false, error: `Invalid action at actionHistory[${i}].` };
    }
    actionHistory.push(rawAction);
  }

  const normalizedBoard = rawState.board.map((row) => [...(row as (string | null)[])]);

  const validatedState: GameState = {
    version: SAVE_VERSION,
    status: rawState.status,
    winner: winner as PlayerId | null,
    winReason: winReason as GameEndReason | null,
    activePlayer: rawState.activePlayer,
    turnNumber: rawState.turnNumber,
    completedTurns: rawState.completedTurns,
    ruleEditedThisTurn: rawState.ruleEditedThisTurn,
    ruleCardPlayedThisTurn: (rawPlayedCard as RuleCardId | null),
    tokens: {
      p1: rawState.tokens.p1 as number,
      p2: rawState.tokens.p2 as number,
    },
    cooldowns: {
      p1: { ...(rawState.cooldowns.p1 as Record<string, number>) } as GameState['cooldowns']['p1'],
      p2: { ...(rawState.cooldowns.p2 as Record<string, number>) } as GameState['cooldowns']['p2'],
    },
    board: normalizedBoard,
    pieces,
    activeEffects: parsedEffects,
    nextEffectSeq: rawState.nextEffectSeq,
    positionCounts,
    actionHistory,
  };

  return { ok: true, state: validatedState };
}

export function deserializeSave(rawJson: string): SaveValidationResult {
  if (typeof rawJson !== 'string' || rawJson.trim().length === 0) {
    return { ok: false, error: 'Save string must be a non-empty JSON string.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch (err) {
    return {
      ok: false,
      error: `Invalid JSON: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  return validateSaveData(parsed);
}
