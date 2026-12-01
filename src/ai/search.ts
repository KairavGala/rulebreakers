import {
  applyAction,
  getAllLegalActions,
  getRepetitionKey,
} from '../engine/index.ts';
import type { GameAction, GameState } from '../engine/index.ts';
import { TERMINAL_WIN_SCORE, evaluateState } from './evaluation.ts';
import { orderActionsForSearch } from './moveOrdering.ts';
import type {
  AISearchDiagnostics,
  AISearchOptions,
  AISearchResult,
} from './types.ts';

class SearchAbortedError extends Error {
  readonly cancelled: boolean;
  constructor(cancelled: boolean) {
    super(cancelled ? 'AI search cancelled' : 'AI search budget exceeded');
    this.cancelled = cancelled;
  }
}

interface SearchContext {
  readonly startTime: number;
  readonly timeBudgetMs: number;
  readonly maxNodes: number;
  readonly shouldCancel?: () => boolean;
  nodesEvaluated: number;
  prunedBranches: number;
  readonly tt: Map<string, { depth: number; score: number; flag: 'exact' | 'lower' | 'upper' }>;
}

function createMulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

export function getFallbackLegalAction(state: GameState): GameAction {
  const { moveActions, ruleActions } = getAllLegalActions(state);
  const ordered = orderActionsForSearch(state, moveActions, ruleActions, { portalCap: 6 });
  if (ordered.length > 0) {
    return ordered[0]!;
  }
  if (moveActions.length > 0) {
    return moveActions[0]!;
  }
  if (ruleActions.length > 0) {
    return ruleActions[0]!;
  }
  throw new Error('Cannot select AI action: no legal actions exist for the current state.');
}

function checkBudget(ctx: SearchContext): void {
  if (ctx.shouldCancel?.()) {
    throw new SearchAbortedError(true);
  }
  if (ctx.nodesEvaluated >= ctx.maxNodes) {
    throw new SearchAbortedError(false);
  }
  if (nowMs() - ctx.startTime >= ctx.timeBudgetMs) {
    throw new SearchAbortedError(false);
  }
}

function resolvePostRuleEvaluation(state: GameState, ctx: SearchContext): number {
  const { moveActions } = getAllLegalActions(state);
  const orderedMoves = orderActionsForSearch(state, moveActions, []);
  if (orderedMoves.length === 0) {
    ctx.nodesEvaluated += 1;
    return evaluateState(state, state.activePlayer, 0);
  }

  let best = -Infinity;
  const cap = Math.min(orderedMoves.length, 10);
  for (let i = 0; i < cap; i += 1) {
    checkBudget(ctx);
    const res = applyAction(state, orderedMoves[i]!);
    if (!res.ok) {
      continue;
    }
    ctx.nodesEvaluated += 1;
    // Flip perspective because MOVE ends the active player's turn (unless game finished)
    const val =
      res.state.status === 'FINISHED'
        ? evaluateState(res.state, state.activePlayer, 0)
        : -evaluateState(res.state, res.state.activePlayer, 0);
    if (val > best) {
      best = val;
    }
  }

  return best === -Infinity ? evaluateState(state, state.activePlayer, 0) : best;
}

function negamax(
  state: GameState,
  depth: number,
  alpha: number,
  beta: number,
  ctx: SearchContext,
): number {
  checkBudget(ctx);

  if (state.status === 'FINISHED') {
    ctx.nodesEvaluated += 1;
    return evaluateState(state, state.activePlayer, depth);
  }

  if (depth <= 0) {
    if (state.ruleEditedThisTurn) {
      return resolvePostRuleEvaluation(state, ctx);
    }
    ctx.nodesEvaluated += 1;
    return evaluateState(state, state.activePlayer, 0);
  }

  const ttKey = `${getRepetitionKey(state)}|${state.completedTurns >= 77 ? state.completedTurns : 'n'}`;
  const cached = ctx.tt.get(ttKey);
  const origAlpha = alpha;
  if (cached && cached.depth >= depth) {
    if (cached.flag === 'exact') {
      return cached.score;
    }
    if (cached.flag === 'lower') {
      alpha = Math.max(alpha, cached.score);
    } else {
      beta = Math.min(beta, cached.score);
    }
    if (alpha >= beta) {
      ctx.prunedBranches += 1;
      return cached.score;
    }
  }

  const { moveActions, ruleActions } = getAllLegalActions(state);
  const ordered = orderActionsForSearch(state, moveActions, ruleActions, {
    portalCap: depth >= 2 ? 8 : 4,
  });

  if (ordered.length === 0) {
    ctx.nodesEvaluated += 1;
    return evaluateState(state, state.activePlayer, depth);
  }

  let bestScore = -Infinity;

  for (let i = 0; i < ordered.length; i += 1) {
    checkBudget(ctx);
    const action = ordered[i]!;
    const res = applyAction(state, action);
    if (!res.ok) {
      continue;
    }

    const nextState = res.state;
    let score: number;

    if (nextState.status === 'FINISHED') {
      ctx.nodesEvaluated += 1;
      score = evaluateState(nextState, state.activePlayer, depth - 1);
    } else if (action.type === 'PLAY_RULE') {
      // PLAY_RULE keeps activePlayer unchanged, so do not negate score
      score = negamax(nextState, depth - 1, alpha, beta, ctx);
    } else {
      // MOVE switches activePlayer, so negate and invert alpha-beta window
      score = -negamax(nextState, depth - 1, -beta, -alpha, ctx);
    }

    if (score > bestScore) {
      bestScore = score;
    }
    if (score > alpha) {
      alpha = score;
    }
    if (alpha >= beta) {
      ctx.prunedBranches += ordered.length - 1 - i;
      break;
    }
  }

  if (bestScore !== -Infinity) {
    const flag: 'exact' | 'lower' | 'upper' =
      bestScore <= origAlpha ? 'upper' : bestScore >= beta ? 'lower' : 'exact';
    ctx.tt.set(ttKey, { depth, score: bestScore, flag });
  }

  return bestScore;
}

function chooseEasyAction(state: GameState, options: AISearchOptions): AISearchResult {
  const startTime = nowMs();
  const maxNodes = options.maxNodes ?? 1500;
  const timeBudgetMs = options.timeBudgetMs ?? 200;
  const { moveActions, ruleActions } = getAllLegalActions(state);
  const candidates = orderActionsForSearch(state, moveActions, ruleActions, { portalCap: 10 });

  if (candidates.length === 0) {
    throw new Error('Cannot select Easy AI action: no legal actions available.');
  }

  const perspective = state.activePlayer;
  const scored: { action: GameAction; score: number }[] = [];
  let nodesEvaluated = 0;
  let cancelled = false;

  for (const action of candidates) {
    if (options.shouldCancel?.()) {
      cancelled = true;
      break;
    }
    if (nodesEvaluated >= maxNodes || nowMs() - startTime >= timeBudgetMs) {
      break;
    }

    const res = applyAction(state, action);
    if (!res.ok) {
      continue;
    }
    nodesEvaluated += 1;

    if (res.state.status === 'FINISHED' && res.state.winner === perspective) {
      return {
        action,
        diagnostics: {
          difficulty: 'easy',
          nodesEvaluated,
          depthReached: 1,
          durationMs: Math.round(nowMs() - startTime),
          usedFallback: false,
          cancelled: false,
          score: TERMINAL_WIN_SCORE,
          prunedBranches: 0,
        },
      };
    }

    let score: number;
    if (res.state.ruleEditedThisTurn) {
      // Evaluate best immediate move following this rule edit
      const followMoves = orderActionsForSearch(
        res.state,
        getAllLegalActions(res.state).moveActions,
        [],
      );
      let bestFollow = -Infinity;
      for (const m of followMoves.slice(0, 8)) {
        const mRes = applyAction(res.state, m);
        if (mRes.ok) {
          nodesEvaluated += 1;
          const mScore = evaluateState(mRes.state, perspective, 0);
          if (mScore > bestFollow) {
            bestFollow = mScore;
          }
        }
      }
      score = bestFollow === -Infinity ? evaluateState(res.state, perspective, 0) : bestFollow;
    } else {
      score = evaluateState(res.state, perspective, 0);
    }

    scored.push({ action, score });
  }

  if (scored.length === 0 || cancelled) {
    return {
      action: candidates[0]!,
      diagnostics: {
        difficulty: 'easy',
        nodesEvaluated,
        depthReached: 0,
        durationMs: Math.round(nowMs() - startTime),
        usedFallback: true,
        cancelled,
        score: 0,
        prunedBranches: 0,
      },
    };
  }

  scored.sort((a, b) => b.score - a.score);
  const bestScore = scored[0]!.score;

  // Controlled randomness among competitive moves, avoiding major blunders
  const band = bestScore > -1000 ? 75 : 25;
  const topPool = scored.filter((entry) => entry.score >= bestScore - band);
  const rng = options.seed !== undefined ? createMulberry32(options.seed) : Math.random;
  const picked = topPool[Math.floor(rng() * topPool.length)] ?? scored[0]!;

  return {
    action: picked.action,
    diagnostics: {
      difficulty: 'easy',
      nodesEvaluated,
      depthReached: 1,
      durationMs: Math.round(nowMs() - startTime),
      usedFallback: false,
      cancelled: false,
      score: picked.score,
      prunedBranches: 0,
    },
  };
}

function chooseNormalAction(state: GameState, options: AISearchOptions): AISearchResult {
  const startTime = nowMs();
  const maxDepth = Math.max(1, options.maxDepth ?? 3);
  const timeBudgetMs = Math.max(20, options.timeBudgetMs ?? 400);
  const maxNodes = Math.max(1, options.maxNodes ?? 6000);

  const { moveActions, ruleActions } = getAllLegalActions(state);
  const baseOrdered = orderActionsForSearch(state, moveActions, ruleActions, {
    portalCap: 14,
  });

  if (baseOrdered.length === 0) {
    throw new Error('Cannot select Normal AI action: no legal actions available.');
  }

  const ctx: SearchContext = {
    startTime,
    timeBudgetMs,
    maxNodes,
    shouldCancel: options.shouldCancel,
    nodesEvaluated: 0,
    prunedBranches: 0,
    tt: new Map(),
  };

  let bestAction: GameAction = baseOrdered[0]!;
  let bestScore = 0;
  let depthReached = 0;
  let usedFallback = false;
  let cancelled = false;

  for (let depth = 1; depth <= maxDepth; depth += 1) {
    try {
      const rootOrdered = orderActionsForSearch(state, moveActions, ruleActions, {
        portalCap: depth === 1 ? 16 : 12,
        preferredAction: depth > 1 ? bestAction : null,
      });

      let alpha = -Infinity;
      const beta = Infinity;
      let iterBestAction = rootOrdered[0]!;
      let iterBestScore = -Infinity;

      for (let i = 0; i < rootOrdered.length; i += 1) {
        checkBudget(ctx);
        const action = rootOrdered[i]!;
        const res = applyAction(state, action);
        if (!res.ok) {
          continue;
        }

        const nextState = res.state;
        let score: number;
        if (nextState.status === 'FINISHED') {
          ctx.nodesEvaluated += 1;
          score = evaluateState(nextState, state.activePlayer, depth - 1);
        } else if (action.type === 'PLAY_RULE') {
          score = negamax(nextState, depth - 1, alpha, beta, ctx);
        } else {
          score = -negamax(nextState, depth - 1, -beta, -alpha, ctx);
        }

        if (score > iterBestScore) {
          iterBestScore = score;
          iterBestAction = action;
        }
        if (score > alpha) {
          alpha = score;
        }

        // Immediate winning capture found
        if (score >= TERMINAL_WIN_SCORE) {
          break;
        }
      }

      bestAction = iterBestAction;
      bestScore = iterBestScore;
      depthReached = depth;

      if (bestScore >= TERMINAL_WIN_SCORE) {
        break;
      }
    } catch (err) {
      if (err instanceof SearchAbortedError) {
        cancelled = err.cancelled;
        if (depthReached === 0) {
          usedFallback = true;
          bestAction = getFallbackLegalAction(state);
        }
        break;
      }
      throw err;
    }
  }

  const diagnostics: AISearchDiagnostics = {
    difficulty: 'normal',
    nodesEvaluated: ctx.nodesEvaluated,
    depthReached,
    durationMs: Math.round(nowMs() - startTime),
    usedFallback,
    cancelled,
    score: bestScore,
    prunedBranches: ctx.prunedBranches,
  };

  return { action: bestAction, diagnostics };
}

/**
 * Computes the AI's chosen legal GameAction and diagnostics for the active player.
 */
export function searchBestAction(
  state: GameState,
  options: AISearchOptions,
): AISearchResult {
  if (state.status !== 'IN_PROGRESS') {
    throw new Error('AI search cannot run on a finished game.');
  }

  if (options.difficulty === 'easy') {
    return chooseEasyAction(state, options);
  }
  return chooseNormalAction(state, options);
}
