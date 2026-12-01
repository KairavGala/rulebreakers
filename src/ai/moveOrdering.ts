import {
  findPortalAtTile,
  getCoreId,
  getEffectiveArchetype,
  getOpponent,
  isPortalSuppressed,
  resolvePortalDestination,
  sameCoord,
} from '../engine/index.ts';
import type {
  Coord,
  GameAction,
  GameState,
  MoveAction,
  PortalEffect,
  PortalRuleAction,
  RuleAction,
} from '../engine/index.ts';
import { ARCHETYPE_VALUES } from './evaluation.ts';

function chebyshev(a: Coord, b: Coord): number {
  return Math.max(Math.abs(a.row - b.row), Math.abs(a.col - b.col));
}

function scoreMoveAction(state: GameState, action: MoveAction): number {
  const player = state.activePlayer;
  const opponent = getOpponent(player);
  const movingPiece = state.pieces[action.pieceId];
  if (!movingPiece) {
    return 0;
  }

  let score = 0;
  const targetOccupantId = state.board[action.to.row]?.[action.to.col] ?? null;
  if (targetOccupantId) {
    const targetPiece = state.pieces[targetOccupantId];
    if (targetPiece) {
      if (targetPiece.baseArchetype === 'core') {
        return 10_000_000;
      }
      const victimVal = ARCHETYPE_VALUES[getEffectiveArchetype(state, targetPiece)];
      const attackerVal = ARCHETYPE_VALUES[getEffectiveArchetype(state, movingPiece)];
      score += 5000 + victimVal * 4 - Math.round(attackerVal * 0.25);
    }
  }

  const resolved = resolvePortalDestination(state, action.to);
  const finalPos = resolved.finalCoord;
  if (resolved.portalUsed) {
    score += 320;
  }

  const oppCorePos = state.pieces[getCoreId(opponent)]?.position ?? null;
  if (oppCorePos) {
    const prevDist = movingPiece.position ? chebyshev(movingPiece.position, oppCorePos) : 6;
    const nextDist = chebyshev(finalPos, oppCorePos);
    score += (prevDist - nextDist) * 45;
    if (nextDist <= 2) {
      score += 180;
    }
  }

  const ownCorePos = state.pieces[getCoreId(player)]?.position ?? null;
  if (ownCorePos && movingPiece.baseArchetype !== 'core') {
    if (chebyshev(finalPos, ownCorePos) <= 2) {
      score += 40;
    }
  }

  // Slight centrality preference
  score += (6 - (Math.abs(finalPos.row - 3) + Math.abs(finalPos.col - 3))) * 10;

  return score;
}

function scorePortalRuleAction(state: GameState, action: PortalRuleAction): number {
  const player = state.activePlayer;
  const opponent = getOpponent(player);
  const oppCorePos = state.pieces[getCoreId(opponent)]?.position ?? null;
  const ownCorePos = state.pieces[getCoreId(player)]?.position ?? null;

  let minFriendDistA = 99;
  let minFriendDistB = 99;
  for (const piece of Object.values(state.pieces)) {
    if (!piece.alive || !piece.position || piece.owner !== player) {
      continue;
    }
    minFriendDistA = Math.min(minFriendDistA, chebyshev(piece.position, action.tileA));
    minFriendDistB = Math.min(minFriendDistB, chebyshev(piece.position, action.tileB));
  }

  // Prefer one endpoint easily reachable by our piece and the other close to opponent Core
  const reachScore = Math.max(0, 4 - Math.min(minFriendDistA, minFriendDistB)) * 120;
  let attackScore = 0;
  if (oppCorePos) {
    const oppDistA = chebyshev(action.tileA, oppCorePos);
    const oppDistB = chebyshev(action.tileB, oppCorePos);
    const closestToOppCore = Math.min(oppDistA, oppDistB);
    attackScore += Math.max(0, 5 - closestToOppCore) * 140;
  }

  // Slight penalty if portal opens a route right next to our Core when enemy is near the other tile
  let riskPenalty = 0;
  if (ownCorePos) {
    const ownDist = Math.min(chebyshev(action.tileA, ownCorePos), chebyshev(action.tileB, ownCorePos));
    if (ownDist <= 2) {
      riskPenalty += 90;
    }
  }

  return 450 + reachScore + attackScore - riskPenalty;
}

function scoreRuleAction(state: GameState, action: RuleAction): number {
  const player = state.activePlayer;

  switch (action.cardId) {
    case 'nullify': {
      const portal = findPortalAtTile(state, action.targetTile);
      if (!portal || isPortalSuppressed(state, portal.id)) {
        return -100;
      }
      // Prioritize nullifying opponent-owned portals with high remaining duration
      return portal.owner !== player ? 1200 + portal.remainingRounds * 120 : 120;
    }

    case 'shift': {
      const piece = state.pieces[action.pieceId];
      if (!piece) {
        return 0;
      }
      const gain =
        ARCHETYPE_VALUES[action.newArchetype] - ARCHETYPE_VALUES[piece.baseArchetype];
      return 700 + gain * 2;
    }

    case 'swap': {
      const pieceA = state.pieces[action.pieceAId];
      const pieceB = state.pieces[action.pieceBId];
      if (!pieceA || !pieceB || !pieceA.position || !pieceB.position) {
        return 0;
      }
      const oppCorePos = state.pieces[getCoreId(getOpponent(player))]?.position ?? null;
      let bonus = 550;
      if (oppCorePos) {
        // Reward giving a forward piece higher-mobility archetype
        const distA = chebyshev(pieceA.position, oppCorePos);
        const distB = chebyshev(pieceB.position, oppCorePos);
        const valA = ARCHETYPE_VALUES[pieceA.baseArchetype];
        const valB = ARCHETYPE_VALUES[pieceB.baseArchetype];
        if ((distA < distB && valB > valA) || (distB < distA && valA > valB)) {
          bonus += 320;
        }
      }
      return bonus;
    }

    case 'portal':
      return scorePortalRuleAction(state, action);
  }
}

export interface OrderOptions {
  readonly portalCap?: number;
  readonly preferredAction?: GameAction | null;
}

function sameGameAction(a: GameAction, b: GameAction): boolean {
  if (a.type !== b.type) {
    return false;
  }
  if (a.type === 'MOVE' && b.type === 'MOVE') {
    return a.pieceId === b.pieceId && sameCoord(a.to, b.to);
  }
  if (a.type === 'PLAY_RULE' && b.type === 'PLAY_RULE') {
    if (a.cardId !== b.cardId) {
      return false;
    }
    switch (a.cardId) {
      case 'swap':
        return b.cardId === 'swap' && a.pieceAId === b.pieceAId && a.pieceBId === b.pieceBId;
      case 'portal':
        return (
          b.cardId === 'portal' &&
          sameCoord(a.tileA, b.tileA) &&
          sameCoord(a.tileB, b.tileB)
        );
      case 'nullify':
        return b.cardId === 'nullify' && sameCoord(a.targetTile, b.targetTile);
      case 'shift':
        return (
          b.cardId === 'shift' &&
          a.pieceId === b.pieceId &&
          a.newArchetype === b.newArchetype
        );
    }
  }
  return false;
}

/**
 * Orders engine-legal actions for alpha-beta pruning, deduplicates equivalent Nullify
 * endpoint targets (targeting either endpoint suppresses the same portal), and caps
 * low-priority Portal pairs to keep search bounded inside real-time budgets.
 */
export function orderActionsForSearch(
  state: GameState,
  moveActions: readonly MoveAction[],
  ruleActions: readonly RuleAction[],
  options: OrderOptions = {},
): GameAction[] {
  const portalCap = options.portalCap ?? 14;
  const preferred = options.preferredAction ?? null;

  const scoredMoves = moveActions.map((action) => ({
    action,
    score: scoreMoveAction(state, action),
  }));

  // Deduplicate Nullify targeting two endpoints of the exact same portal
  const seenNullifyPortals = new Set<string>();
  const nonPortalRules: { action: RuleAction; score: number }[] = [];
  const portalRules: { action: PortalRuleAction; score: number }[] = [];

  for (const action of ruleActions) {
    if (action.cardId === 'nullify') {
      const portal: PortalEffect | null = findPortalAtTile(state, action.targetTile);
      if (portal) {
        if (seenNullifyPortals.has(portal.id)) {
          continue;
        }
        seenNullifyPortals.add(portal.id);
      }
      nonPortalRules.push({ action, score: scoreRuleAction(state, action) });
    } else if (action.cardId === 'portal') {
      portalRules.push({ action, score: scorePortalRuleAction(state, action) });
    } else {
      nonPortalRules.push({ action, score: scoreRuleAction(state, action) });
    }
  }

  portalRules.sort((a, b) => b.score - a.score);
  const keptPortals = portalRules.slice(0, portalCap);

  const combined: { action: GameAction; score: number }[] = [
    ...scoredMoves,
    ...nonPortalRules,
    ...keptPortals,
  ];

  combined.sort((a, b) => {
    if (preferred) {
      const aPref = sameGameAction(a.action, preferred);
      const bPref = sameGameAction(b.action, preferred);
      if (aPref !== bPref) {
        return aPref ? -1 : 1;
      }
    }
    return b.score - a.score;
  });

  return combined.map((entry) => entry.action);
}
