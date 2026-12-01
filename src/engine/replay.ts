import { applyAction, createInitialState } from './reducer.ts';
import type { GameAction, GameState, ReplayResult, ReplayStep } from './types.ts';

/**
 * Replays a sequence of GameActions deterministically from initialState (defaults to createInitialState()).
 */
export function replayActions(
  actions: readonly GameAction[],
  initialState: GameState = createInitialState(),
): ReplayResult {
  let current = initialState;
  const steps: ReplayStep[] = [];

  for (let i = 0; i < actions.length; i += 1) {
    const action = actions[i]!;
    const result = applyAction(current, action);
    if (!result.ok) {
      return {
        ok: false,
        failedAtIndex: i,
        code: result.code,
        message: result.message,
        stateBeforeFailure: current,
      };
    }
    current = result.state;
    steps.push({
      actionIndex: i,
      action,
      state: current,
      meta: result.meta,
    });
  }

  return {
    ok: true,
    finalState: current,
    steps,
  };
}
