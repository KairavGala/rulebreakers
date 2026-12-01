import {
  ALL_RULE_CARDS,
  BOARD_SIZE,
  coordKey,
  getCoreId,
  getEffectiveArchetype,
  getLegalMoveTargetsForPiece,
  getOpponent,
  isPortalSuppressed,
  resolvePortalDestination,
  sameCoord,
} from '../engine/index.ts';
import type {
  Coord,
  GameState,
  Piece,
  PieceArchetype,
  PlayerId,
  PortalEffect,
} from '../engine/index.ts';

/**
 * Documented evaluation weights (centipawn-like tactical scale).
 *
 * Terminal states dominate all heuristic terms:
 *   WIN  = +100,000 (+ remaining depth bonus)
 *   LOSS = -100,000 (- remaining depth penalty)
 *   DRAW = 0
 *
 * Non-terminal weights:
 * - Piece values: Lancer (420) > Jumper (360) > Strider (310) > Guard (170).
 *   Modified pieces blend 65% effective archetype + 35% base archetype so temporary
 *   upgrades reflect immediate power without treating 1-round shifts as permanent.
 * - Core safety: Immediate capture threat on own Core when opponent moves next (-12,000)
 *   or when own move can still defend (-3,500). Nearby enemy pieces, low Core escape
 *   mobility, and lack of nearby friendly defenders add continuous pressure penalties.
 * - Mobility: +12 per legal move destination.
 * - Tactical captures: +22% of threatened enemy piece value; -30% of threatened own piece value.
 * - Token economy: +45 per token, plus threshold readiness bonuses (+25 at >=3, +15 at >=2).
 * - Cooldowns: +14..+22 for ready cards, -10 per remaining cooldown turn.
 * - Active rule effects & portals: values active Swap/Shift upgrades scaled by remainingRounds,
 *   active portals (+45/round), portal threats targeting enemy Core (+650) vs own Core (-700),
 *   and Nullify suppression when blocking an opponent portal threat (+220).
 */
export const ARCHETYPE_VALUES: Record<PieceArchetype, number> = {
  core: 0,
  lancer: 420,
  jumper: 360,
  strider: 310,
  guard: 170,
};

export const TERMINAL_WIN_SCORE = 100_000;

function chebyshevDist(a: Coord, b: Coord): number {
  return Math.max(Math.abs(a.row - b.row), Math.abs(a.col - b.col));
}

function centralityScore(coord: Coord): number {
  const rowDist = Math.abs(coord.row - 3);
  const colDist = Math.abs(coord.col - 3);
  return 6 - (rowDist + colDist);
}

function evaluateSidePiecesAndThreats(
  state: GameState,
  side: PlayerId,
  enemyCorePos: Coord | null,
): {
  material: number;
  mobility: number;
  centrality: number;
  attackedTiles: Map<string, number>;
  portalAttackedTiles: Map<string, number>;
  threatensEnemyCoreDirectly: boolean;
  threatensEnemyCoreViaPortal: boolean;
  coreEscapeSquares: number;
  friendlyNearCore: number;
} {
  const ownCore = state.pieces[getCoreId(side)];
  const ownCorePos = ownCore?.alive ? ownCore.position : null;

  let material = 0;
  let mobility = 0;
  let centrality = 0;
  let threatensEnemyCoreDirectly = false;
  let threatensEnemyCoreViaPortal = false;
  let coreEscapeSquares = 0;
  let friendlyNearCore = 0;

  const attackedTiles = new Map<string, number>();
  const portalAttackedTiles = new Map<string, number>();

  for (const piece of Object.values(state.pieces)) {
    if (!piece.alive || !piece.position || piece.owner !== side) {
      continue;
    }

    const effective = getEffectiveArchetype(state, piece);
    const baseVal = ARCHETYPE_VALUES[piece.baseArchetype];
    const effVal = ARCHETYPE_VALUES[effective];
    material += effective === piece.baseArchetype ? baseVal : Math.round(effVal * 0.65 + baseVal * 0.35);

    if (piece.baseArchetype !== 'core') {
      centrality += centralityScore(piece.position) * (effective === 'guard' ? 5 : 9);
      if (ownCorePos && chebyshevDist(piece.position, ownCorePos) <= 2) {
        friendlyNearCore += 1;
      }
    } else {
      // Keep Core relatively tucked near back/edge unless forced out
      const backRow = side === 'p1' ? BOARD_SIZE - 1 : 0;
      const distFromBack = Math.abs(piece.position.row - backRow);
      centrality -= distFromBack * 12;
    }

    const targets = getLegalMoveTargetsForPiece(state, piece);
    mobility += targets.length;
    if (piece.baseArchetype === 'core') {
      coreEscapeSquares = targets.length;
    }

    for (const target of targets) {
      const targetKey = coordKey(target);
      const prevAttackerVal = attackedTiles.get(targetKey);
      if (prevAttackerVal === undefined || effVal < prevAttackerVal) {
        attackedTiles.set(targetKey, effVal);
      }

      if (enemyCorePos && sameCoord(target, enemyCorePos)) {
        threatensEnemyCoreDirectly = true;
      }

      const resolved = resolvePortalDestination(state, target);
      if (resolved.portalUsed) {
        const landedKey = coordKey(resolved.finalCoord);
        const prevPortalVal = portalAttackedTiles.get(landedKey);
        if (prevPortalVal === undefined || effVal < prevPortalVal) {
          portalAttackedTiles.set(landedKey, effVal);
        }
        if (enemyCorePos && chebyshevDist(resolved.finalCoord, enemyCorePos) <= 2) {
          threatensEnemyCoreViaPortal = true;
        }
      }
    }
  }

  return {
    material,
    mobility,
    centrality,
    attackedTiles,
    portalAttackedTiles,
    threatensEnemyCoreDirectly,
    threatensEnemyCoreViaPortal,
    coreEscapeSquares,
    friendlyNearCore,
  };
}

function evaluateCaptureAndCoreSafety(
  state: GameState,
  side: PlayerId,
  ownStats: ReturnType<typeof evaluateSidePiecesAndThreats>,
  oppStats: ReturnType<typeof evaluateSidePiecesAndThreats>,
): number {
  const opponent = getOpponent(side);
  const isSideToMove = state.activePlayer === side;
  let score = 0;

  // Core capture threat weighting: catastrophic if opponent moves next and attacks our Core
  if (oppStats.threatensEnemyCoreDirectly) {
    score -= isSideToMove ? 3500 : 12000;
  }
  if (ownStats.threatensEnemyCoreDirectly) {
    score += isSideToMove ? 12000 : 2800;
  }

  // Portal threats toward Core
  if (oppStats.threatensEnemyCoreViaPortal) {
    score -= isSideToMove ? 450 : 750;
  }
  if (ownStats.threatensEnemyCoreViaPortal) {
    score += isSideToMove ? 700 : 400;
  }

  // Core escape mobility and nearby guards/enemies
  if (ownStats.coreEscapeSquares <= 1) {
    score -= 180;
  } else {
    score += ownStats.coreEscapeSquares * 18;
  }
  if (oppStats.coreEscapeSquares <= 1) {
    score += 180;
  } else {
    score -= oppStats.coreEscapeSquares * 18;
  }

  score += (ownStats.friendlyNearCore - oppStats.friendlyNearCore) * 32;

  const ownCorePos = state.pieces[getCoreId(side)]?.position ?? null;
  const oppCorePos = state.pieces[getCoreId(opponent)]?.position ?? null;

  for (const piece of Object.values(state.pieces)) {
    if (!piece.alive || !piece.position || piece.baseArchetype === 'core') {
      continue;
    }
    const posKey = coordKey(piece.position);
    const val = ARCHETYPE_VALUES[getEffectiveArchetype(state, piece)];

    if (piece.owner === opponent) {
      if (ownStats.attackedTiles.has(posKey)) {
        score += Math.round(val * (isSideToMove ? 0.34 : 0.18));
      }
      if (ownCorePos) {
        const d = chebyshevDist(piece.position, ownCorePos);
        if (d <= 2) {
          score -= 85;
        } else if (d === 3) {
          score -= 30;
        }
      }
    } else {
      if (oppStats.attackedTiles.has(posKey)) {
        score -= Math.round(val * (isSideToMove ? 0.2 : 0.36));
      }
      if (oppCorePos) {
        const d = chebyshevDist(piece.position, oppCorePos);
        if (d <= 2) {
          score += 85;
        } else if (d === 3) {
          score += 30;
        }
      }
    }
  }

  return score;
}

function evaluateEconomyAndRules(state: GameState, side: PlayerId): number {
  const opponent = getOpponent(side);
  let score = 0;

  // Token economy
  const ownTokens = state.tokens[side];
  const oppTokens = state.tokens[opponent];
  score += (ownTokens - oppTokens) * 45;
  if (ownTokens >= 3) {
    score += 25;
  } else if (ownTokens >= 2) {
    score += 14;
  }
  if (oppTokens >= 3) {
    score -= 25;
  } else if (oppTokens >= 2) {
    score -= 14;
  }

  // Cooldown availability
  const cardReadyWeights: Record<(typeof ALL_RULE_CARDS)[number], number> = {
    portal: 22,
    swap: 16,
    shift: 16,
    nullify: 10,
  };
  for (const card of ALL_RULE_CARDS) {
    const ownCd = state.cooldowns[side][card];
    const oppCd = state.cooldowns[opponent][card];
    score += ownCd === 0 ? cardReadyWeights[card] : -ownCd * 10;
    score -= oppCd === 0 ? cardReadyWeights[card] : -oppCd * 10;
  }

  // Active effects & portal opportunities
  const ownCorePos = state.pieces[getCoreId(side)]?.position ?? null;
  const oppCorePos = state.pieces[getCoreId(opponent)]?.position ?? null;

  for (const effect of state.activeEffects) {
    const sign = effect.owner === side ? 1 : -1;

    switch (effect.cardId) {
      case 'shift': {
        const piece = state.pieces[effect.pieceId];
        if (piece?.alive) {
          const delta = ARCHETYPE_VALUES[effect.newArchetype] - ARCHETYPE_VALUES[piece.baseArchetype];
          score += sign * (35 + Math.round(delta * 0.25)) * effect.remainingRounds;
        }
        break;
      }

      case 'swap': {
        score += sign * 28 * effect.remainingRounds;
        break;
      }

      case 'portal': {
        const suppressed = isPortalSuppressed(state, effect.id);
        if (!suppressed) {
          score += sign * 45 * effect.remainingRounds;
          score += evaluatePortalPositioning(state, effect, side, ownCorePos, oppCorePos);
        } else {
          // Suppression slightly reduces portal owner's advantage
          score -= sign * 20;
        }
        break;
      }

      case 'nullify': {
        // Reward suppressing an opponent's portal
        const targetPortal = state.activeEffects.find(
          (e): e is PortalEffect => e.cardId === 'portal' && e.id === effect.targetPortalEffectId,
        );
        if (targetPortal && targetPortal.owner !== effect.owner) {
          score += sign * 65 * effect.remainingRounds;
        }
        break;
      }
    }
  }

  return score;
}

function evaluatePortalPositioning(
  state: GameState,
  portal: PortalEffect,
  side: PlayerId,
  ownCorePos: Coord | null,
  oppCorePos: Coord | null,
): number {
  let score = 0;
  const endpoints: readonly [Coord, Coord] = [portal.tileA, portal.tileB];

  for (let i = 0; i < 2; i += 1) {
    const entry = endpoints[i]!;
    const exit = endpoints[1 - i]!;
    const exitOccupied = state.board[exit.row]?.[exit.col] !== null;

    if (!exitOccupied && oppCorePos && chebyshevDist(exit, oppCorePos) <= 2) {
      // Check if side has any living non-Core piece near entry
      for (const piece of Object.values(state.pieces)) {
        if (piece.alive && piece.position && piece.owner === side && chebyshevDist(piece.position, entry) <= 2) {
          score += 90;
          break;
        }
      }
    }

    if (!exitOccupied && ownCorePos && chebyshevDist(exit, ownCorePos) <= 2) {
      const opponent = getOpponent(side);
      for (const piece of Object.values(state.pieces)) {
        if (piece.alive && piece.position && piece.owner === opponent && chebyshevDist(piece.position, entry) <= 2) {
          score -= 95;
          break;
        }
      }
    }
  }

  return score;
}

/**
 * Evaluates a GameState strictly from `perspective`'s point of view.
 * Positive values favor `perspective`; negative values favor the opponent.
 */
export function evaluateState(
  state: GameState,
  perspective: PlayerId,
  remainingDepth = 0,
): number {
  if (state.status === 'FINISHED') {
    if (state.winner === perspective) {
      return TERMINAL_WIN_SCORE + remainingDepth * 100;
    }
    if (state.winner === null) {
      return 0;
    }
    return -TERMINAL_WIN_SCORE - remainingDepth * 100;
  }

  const opponent = getOpponent(perspective);
  const ownCorePos = state.pieces[getCoreId(perspective)]?.position ?? null;
  const oppCorePos = state.pieces[getCoreId(opponent)]?.position ?? null;

  const ownStats = evaluateSidePiecesAndThreats(state, perspective, oppCorePos);
  const oppStats = evaluateSidePiecesAndThreats(state, opponent, ownCorePos);

  let score = 0;
  score += ownStats.material - oppStats.material;
  score += (ownStats.mobility - oppStats.mobility) * 12;
  score += ownStats.centrality - oppStats.centrality;
  score += evaluateCaptureAndCoreSafety(state, perspective, ownStats, oppStats);
  score += evaluateEconomyAndRules(state, perspective);

  return score;
}

export function describePieceThreatTarget(piece: Piece, state: GameState): number {
  return ARCHETYPE_VALUES[getEffectiveArchetype(state, piece)];
}
