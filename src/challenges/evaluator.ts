import type { GameState } from '../engine/index.ts';
import type { ChallengeDefinition, ChallengeProgress } from './types.ts';

/**
 * Evaluates a challenge's win/loss progress against the authoritative GameState.
 */
export function evaluateChallengeProgress(
  challenge: ChallengeDefinition,
  state: GameState,
): ChallengeProgress {
  const maxTurns = challenge.objective.maxPlayerTurns;

  if (state.status === 'FINISHED') {
    if (state.winReason === 'CORE_CAPTURE' && state.winner === challenge.playerSide) {
      // Winning move returns before incrementing completedTurns, so add 1 for P1's winning turn
      const turnsUsed = Math.floor(state.completedTurns / 2) + 1;
      if (turnsUsed <= maxTurns) {
        return {
          status: 'WON',
          playerTurnsUsed: turnsUsed,
          turnsRemaining: Math.max(0, maxTurns - turnsUsed),
          reason: challenge.explanation,
        };
      }
      return {
        status: 'LOST',
        playerTurnsUsed: turnsUsed,
        turnsRemaining: 0,
        reason: `Captured Core in ${turnsUsed} turns, exceeding the ${maxTurns}-turn limit.`,
      };
    }

    const turnsUsed = Math.ceil(state.completedTurns / 2);
    return {
      status: 'LOST',
      playerTurnsUsed: turnsUsed,
      turnsRemaining: Math.max(0, maxTurns - turnsUsed),
      reason:
        state.winner && state.winner !== challenge.playerSide
          ? `${state.winner.toUpperCase()} captured your Core.`
          : `Match ended (${state.winReason}) before completing the objective.`,
    };
  }

  // P1 completed turns so far (each P1 move increments completedTurns to an odd number)
  const p1TurnsCompleted = Math.ceil(state.completedTurns / 2);
  const turnsRemaining = Math.max(0, maxTurns - p1TurnsCompleted);

  if (p1TurnsCompleted >= maxTurns) {
    return {
      status: 'LOST',
      playerTurnsUsed: p1TurnsCompleted,
      turnsRemaining: 0,
      reason: `Turn limit of ${maxTurns} player turn${maxTurns === 1 ? '' : 's'} reached without capturing the opposing Core.`,
    };
  }

  return {
    status: 'IN_PROGRESS',
    playerTurnsUsed: p1TurnsCompleted,
    turnsRemaining,
    reason: challenge.objectiveText,
  };
}
