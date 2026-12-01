import {
  BOARD_SIZE,
  INITIAL_PIECE_SPECS,
  SAVE_VERSION,
  createInitialState as createBaseInitialState,
  getRepetitionKey,
} from '../engine/index.ts';
import type { Coord, GameState, Piece, TokenMap } from '../engine/index.ts';
import type { ChallengeDefinition } from './types.ts';

function buildChallengeState(
  livingPositions: Readonly<Record<string, Coord>>,
  tokens: TokenMap,
): GameState {
  const base = createBaseInitialState();
  const board: (string | null)[][] = Array.from({ length: BOARD_SIZE }, () =>
    Array.from({ length: BOARD_SIZE }, () => null),
  );
  const pieces: Record<string, Piece> = {};

  for (const spec of INITIAL_PIECE_SPECS) {
    const pos = livingPositions[spec.id] ?? null;
    pieces[spec.id] = {
      id: spec.id,
      owner: spec.owner,
      baseArchetype: spec.baseArchetype,
      position: pos ? { row: pos.row, col: pos.col } : null,
      alive: pos !== null,
    };
    if (pos) {
      board[pos.row]![pos.col] = spec.id;
    }
  }

  const state: GameState = {
    ...base,
    version: SAVE_VERSION,
    status: 'IN_PROGRESS',
    winner: null,
    winReason: null,
    activePlayer: 'p1',
    turnNumber: 1,
    completedTurns: 0,
    ruleEditedThisTurn: false,
    ruleCardPlayedThisTurn: null,
    tokens,
    board,
    pieces,
    activeEffects: [],
    nextEffectSeq: 1,
    positionCounts: {},
    actionHistory: [],
  };

  return {
    ...state,
    positionCounts: {
      [getRepetitionKey(state)]: 1,
    },
  };
}

export const CHALLENGES: readonly ChallengeDefinition[] = [
  {
    id: 'the-opening',
    title: 'The Opening',
    description:
      'Remove the enemy Guard shielding the cornered Core so your flanking pieces seal every escape square.',
    difficulty: 'Easy',
    objectiveText: 'Capture the P2 Core within 2 player turns.',
    objective: {
      type: 'CAPTURE_CORE',
      maxPlayerTurns: 2,
    },
    playerSide: 'p1',
    hint: 'Capture the P2 Guard at F6 (1,5) with your Lancer at G5 (2,6). Your Jumper at E5 (2,4) and Strider at F5 (2,5) cover every escape square.',
    explanation:
      'Removing the defender at F6 (1,5) with your Lancer from G5 (2,6) clears the diagonal net toward G7 (0,6). Because your Jumper at E5 (2,4) covers both F7 (0,5) and G6 (1,6) while your Strider at F5 (2,5) protects F6 (1,5), P2 has no safe escape.',
    createInitialState: () =>
      buildChallengeState(
        {
          'p1-core': { row: 6, col: 3 },
          'p1-lancer': { row: 2, col: 6 },
          'p1-strider': { row: 2, col: 5 },
          'p1-jumper': { row: 2, col: 4 },
          'p2-core': { row: 0, col: 6 },
          'p2-guard': { row: 1, col: 5 },
        },
        { p1: 0, p2: 0 },
      ),
  },
  {
    id: 'rewrite-the-battlefield',
    title: 'Rewrite the Battlefield',
    description:
      'Enemy pieces block every orthogonal and diagonal route to the Core. Rewrite a piece’s movement to leap the wall.',
    difficulty: 'Medium',
    objectiveText: 'Capture the P2 Core within 1 player turn using a rule card.',
    objective: {
      type: 'CAPTURE_CORE',
      maxPlayerTurns: 1,
    },
    playerSide: 'p1',
    hint: 'Use Shift (or Swap with your Jumper at A1) to give your Guard at D3 (4,3) the Jumper’s L-leap onto C5 (2,2).',
    explanation:
      'A Guard at D3 (4,3) cannot cross the blockade at D4/C4, but Shifting it into a Jumper (or Swapping patterns with your distant Jumper) lets it leap directly over the defenders onto the enemy Core.',
    createInitialState: () =>
      buildChallengeState(
        {
          'p1-core': { row: 6, col: 3 },
          'p1-guard': { row: 4, col: 3 },
          'p1-jumper': { row: 6, col: 0 },
          'p2-core': { row: 2, col: 2 },
          'p2-guard': { row: 3, col: 3 },
          'p2-strider': { row: 3, col: 2 },
        },
        { p1: 2, p2: 0 },
      ),
  },
  {
    id: 'the-portal-gambit',
    title: 'The Portal Gambit',
    description:
      'Your Strider is stranded far across the board. Link space with a Portal to close the final escape net.',
    difficulty: 'Hard',
    objectiveText: 'Capture the P2 Core within 2 player turns.',
    objective: {
      type: 'CAPTURE_CORE',
      maxPlayerTurns: 2,
    },
    playerSide: 'p1',
    hint: 'Cast Portal linking A3 (4,0) and G5 (2,6), then step your Strider from A2 (5,0) into A3 (4,0) to warp behind enemy lines.',
    explanation:
      'Opening a Portal from A3 (4,0) to G5 (2,6) teleports your Strider into position to cover G6 (1,6). Combined with Lancer at D5 (2,3) covering F7 (0,5) and Jumper at D7 (0,3) covering F6 (1,5), every square around G7 (0,6) is covered.',
    createInitialState: () =>
      buildChallengeState(
        {
          'p1-core': { row: 6, col: 3 },
          'p1-strider': { row: 5, col: 0 },
          'p1-lancer': { row: 2, col: 3 },
          'p1-jumper': { row: 0, col: 3 },
          'p2-core': { row: 0, col: 6 },
        },
        { p1: 3, p2: 0 },
      ),
  },
];

export function getChallengeById(id: string): ChallengeDefinition | null {
  return CHALLENGES.find((c) => c.id === id) ?? null;
}
