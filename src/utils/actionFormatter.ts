import { createInitialState, replayActions } from '../engine/index.ts';
import type {
  ActiveEffect,
  Coord,
  GameAction,
  GameState,
  PlayerId,
  TransitionMetadata,
} from '../engine/index.ts';

export interface ActionLogEntry {
  readonly id: number;
  readonly turnNumber: number;
  readonly player: PlayerId | 'SYSTEM';
  readonly summary: string;
  readonly details: readonly string[];
  readonly kind: 'rule' | 'move' | 'end';
}

export function formatCoordLabel(coord: Coord): string {
  const colLetter = String.fromCharCode(65 + coord.col);
  const rowNum = 7 - coord.row;
  return `${colLetter}${rowNum} (${coord.row},${coord.col})`;
}

export function formatArchetypeName(arch: string): string {
  return arch.charAt(0).toUpperCase() + arch.slice(1);
}

export function formatPieceLabel(state: GameState, pieceId: string): string {
  const piece = state.pieces[pieceId];
  if (!piece) {
    return pieceId;
  }
  return `${piece.owner.toUpperCase()} ${formatArchetypeName(piece.baseArchetype)}`;
}

export function formatEffectExpiration(effect: ActiveEffect): string {
  switch (effect.cardId) {
    case 'swap':
      return `Swap (${effect.pieceAId} ↔ ${effect.pieceBId})`;
    case 'shift':
      return `Shift (${effect.pieceId} → ${formatArchetypeName(effect.newArchetype)})`;
    case 'portal':
      return `Portal (${formatCoordLabel(effect.tileA)} ↔ ${formatCoordLabel(effect.tileB)})`;
    case 'nullify':
      return `Nullify (${effect.targetPortalEffectId})`;
  }
}

export function formatEndReason(state: GameState): string {
  switch (state.winReason) {
    case 'CORE_CAPTURE':
      return `${state.winner?.toUpperCase()} wins by Core Capture`;
    case 'TURN_LIMIT_DRAW':
      return 'Draw by 80-completed-turn limit';
    case 'THREEFOLD_REPETITION':
      return 'Draw by threefold repetition';
    case 'NO_LEGAL_MOVES':
      return 'Draw — active player has no legal moves';
    default:
      return 'Match finished';
  }
}

export function buildEntriesForTransition(
  prevState: GameState,
  action: GameAction,
  nextState: GameState,
  meta: TransitionMetadata,
  baseId: number,
): ActionLogEntry[] {
  const preEffectsMap = new Map<string, ActiveEffect>(
    prevState.activeEffects.map((e) => [e.id, e]),
  );
  const details: string[] = [];
  let summary = '';
  let kind: ActionLogEntry['kind'] = 'move';

  if (action.type === 'PLAY_RULE') {
    kind = 'rule';
    switch (action.cardId) {
      case 'swap':
        summary = `${prevState.activePlayer.toUpperCase()} played Swap: ${formatPieceLabel(prevState, action.pieceAId)} ⇄ ${formatPieceLabel(prevState, action.pieceBId)}`;
        break;
      case 'portal':
        summary = `${prevState.activePlayer.toUpperCase()} opened Portal: ${formatCoordLabel(action.tileA)} ↔ ${formatCoordLabel(action.tileB)}`;
        break;
      case 'nullify':
        summary = `${prevState.activePlayer.toUpperCase()} cast Nullify at ${formatCoordLabel(action.targetTile)}`;
        break;
      case 'shift':
        summary = `${prevState.activePlayer.toUpperCase()} cast Shift: ${formatPieceLabel(prevState, action.pieceId)} → ${formatArchetypeName(action.newArchetype)}`;
        break;
    }
  } else {
    const origin = prevState.pieces[action.pieceId]?.position ?? null;
    const pieceLabel = formatPieceLabel(prevState, action.pieceId);
    const fromStr = origin ? formatCoordLabel(origin) : '?';
    const toStr = formatCoordLabel(action.to);
    summary = `${prevState.activePlayer.toUpperCase()} moved ${pieceLabel}: ${fromStr} → ${toStr}`;

    if (meta.capturedPieceId) {
      details.push(`Captured ${formatPieceLabel(prevState, meta.capturedPieceId)}`);
    }
    if (meta.portalUsed && meta.landedAt) {
      details.push(`Portal warp → ${formatCoordLabel(meta.landedAt)}`);
    }
    for (const expiredId of meta.expiredEffectIds) {
      const expired = preEffectsMap.get(expiredId);
      if (expired) {
        details.push(`Expired: ${formatEffectExpiration(expired)}`);
      }
    }
    if (nextState.status === 'IN_PROGRESS') {
      details.push(
        `Turn ${nextState.turnNumber} (${nextState.activePlayer.toUpperCase()} to act)`,
      );
    }
  }

  const entries: ActionLogEntry[] = [
    {
      id: baseId,
      turnNumber: prevState.turnNumber,
      player: prevState.activePlayer,
      summary,
      details,
      kind,
    },
  ];

  if (nextState.status === 'FINISHED') {
    entries.push({
      id: baseId + 1,
      turnNumber: nextState.turnNumber,
      player: 'SYSTEM',
      summary: formatEndReason(nextState),
      details: [`Completed turns: ${nextState.completedTurns}`],
      kind: 'end',
    });
  }

  return entries;
}

export function reconstructLogFromHistory(
  actions: readonly GameAction[],
  initialState?: GameState,
): {
  readonly entries: ActionLogEntry[];
  readonly lastMoveCoords: { readonly from: Coord; readonly to: Coord } | null;
} {
  const replay = replayActions(actions, initialState);
  if (!replay.ok) {
    return { entries: [], lastMoveCoords: null };
  }

  const entries: ActionLogEntry[] = [];
  let prevState = initialState ?? createInitialState();
  let lastMoveCoords: { readonly from: Coord; readonly to: Coord } | null = null;

  for (let i = 0; i < replay.steps.length; i += 1) {
    const step = replay.steps[i]!;
    if (step.action.type === 'MOVE') {
      const origin = prevState.pieces[step.action.pieceId]?.position ?? null;
      if (origin && step.meta.landedAt) {
        lastMoveCoords = { from: origin, to: step.meta.landedAt };
      }
    }
    const built = buildEntriesForTransition(
      prevState,
      step.action,
      step.state,
      step.meta,
      i + 1,
    );
    entries.push(...built);
    prevState = step.state;
  }

  return { entries, lastMoveCoords };
}
