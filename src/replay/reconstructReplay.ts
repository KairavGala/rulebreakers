import { createInitialState, replayActions } from '../engine/index.ts';
import type {
  Coord,
  GameAction,
  GameState,
  PlayerId,
  TransitionMetadata,
} from '../engine/index.ts';
import { buildEntriesForTransition } from '../utils/actionFormatter.ts';

export interface ReplayFrame {
  readonly index: number;
  readonly state: GameState;
  readonly action: GameAction | null;
  readonly actor: PlayerId | null;
  readonly actionTypeLabel: 'Initial State' | 'Rule Edit' | 'Move';
  readonly summary: string;
  readonly details: readonly string[];
  readonly meta: TransitionMetadata | null;
  readonly lastMoveCoords: { readonly from: Coord; readonly to: Coord } | null;
}

export type ReconstructReplayResult =
  | {
      readonly ok: true;
      readonly frames: readonly ReplayFrame[];
      readonly finalState: GameState;
    }
  | {
      readonly ok: false;
      readonly error: string;
    };

/**
 * Reconstructs every step of a match deterministically from an initial state and
 * action history using the authoritative engine reducer (replayActions).
 * Never mutates the input state or action array.
 */
export function reconstructReplay(
  actions: readonly GameAction[],
  initialState: GameState = createInitialState(),
): ReconstructReplayResult {
  const replay = replayActions(actions, initialState);
  if (!replay.ok) {
    return {
      ok: false,
      error: `Replay failed at action #${replay.failedAtIndex + 1} (${replay.code}): ${replay.message}`,
    };
  }

  const frames: ReplayFrame[] = [
    {
      index: 0,
      state: initialState,
      action: null,
      actor: null,
      actionTypeLabel: 'Initial State',
      summary: 'Match initialized on 7×7 board.',
      details: ['Both players begin with 2 tokens. P1 to act.'],
      meta: null,
      lastMoveCoords: null,
    },
  ];

  let prevState = initialState;
  let lastMoveCoords: { readonly from: Coord; readonly to: Coord } | null = null;

  for (let i = 0; i < replay.steps.length; i += 1) {
    const step = replay.steps[i]!;
    if (step.action.type === 'MOVE') {
      const origin = prevState.pieces[step.action.pieceId]?.position ?? null;
      if (origin && step.meta.landedAt) {
        lastMoveCoords = { from: origin, to: step.meta.landedAt };
      }
    }

    const entries = buildEntriesForTransition(
      prevState,
      step.action,
      step.state,
      step.meta,
      i + 1,
    );
    const primary = entries[0]!;
    const extraEnd = entries[1];
    const details = extraEnd
      ? [...primary.details, extraEnd.summary]
      : [...primary.details];

    frames.push({
      index: i + 1,
      state: step.state,
      action: step.action,
      actor: prevState.activePlayer,
      actionTypeLabel: step.action.type === 'PLAY_RULE' ? 'Rule Edit' : 'Move',
      summary: primary.summary,
      details,
      meta: step.meta,
      lastMoveCoords,
    });

    prevState = step.state;
  }

  return {
    ok: true,
    frames,
    finalState: replay.finalState,
  };
}
