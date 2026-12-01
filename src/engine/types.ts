export type PlayerId = 'p1' | 'p2';

export type PieceArchetype = 'core' | 'strider' | 'lancer' | 'jumper' | 'guard';
export type NonCoreArchetype = Exclude<PieceArchetype, 'core'>;

export type RuleCardId = 'swap' | 'portal' | 'nullify' | 'shift';

export interface Coord {
  readonly row: number;
  readonly col: number;
}

export interface Piece {
  readonly id: string;
  readonly owner: PlayerId;
  readonly baseArchetype: PieceArchetype;
  readonly position: Coord | null;
  readonly alive: boolean;
}

export type BoardGrid = readonly (readonly (string | null)[])[];

export interface SwapEffect {
  readonly id: string;
  readonly cardId: 'swap';
  readonly owner: PlayerId;
  readonly remainingRounds: number;
  readonly pieceAId: string;
  readonly pieceAOriginalArchetype: NonCoreArchetype;
  readonly pieceBId: string;
  readonly pieceBOriginalArchetype: NonCoreArchetype;
}

export interface PortalEffect {
  readonly id: string;
  readonly cardId: 'portal';
  readonly owner: PlayerId;
  readonly remainingRounds: number;
  readonly tileA: Coord;
  readonly tileB: Coord;
}

export interface NullifyEffect {
  readonly id: string;
  readonly cardId: 'nullify';
  readonly owner: PlayerId;
  readonly remainingRounds: number;
  readonly targetPortalEffectId: string;
}

export interface ShiftEffect {
  readonly id: string;
  readonly cardId: 'shift';
  readonly owner: PlayerId;
  readonly remainingRounds: number;
  readonly pieceId: string;
  readonly newArchetype: NonCoreArchetype;
}

export type ActiveEffect = SwapEffect | PortalEffect | NullifyEffect | ShiftEffect;

export type PlayerCooldowns = Readonly<Record<RuleCardId, number>>;
export type CooldownMap = Readonly<Record<PlayerId, PlayerCooldowns>>;
export type TokenMap = Readonly<Record<PlayerId, number>>;

export type GameStatus = 'IN_PROGRESS' | 'FINISHED';
export type GameEndReason =
  | 'CORE_CAPTURE'
  | 'TURN_LIMIT_DRAW'
  | 'THREEFOLD_REPETITION'
  | 'NO_LEGAL_MOVES';

export interface SwapRuleAction {
  readonly type: 'PLAY_RULE';
  readonly cardId: 'swap';
  readonly pieceAId: string;
  readonly pieceBId: string;
}

export interface PortalRuleAction {
  readonly type: 'PLAY_RULE';
  readonly cardId: 'portal';
  readonly tileA: Coord;
  readonly tileB: Coord;
}

export interface NullifyRuleAction {
  readonly type: 'PLAY_RULE';
  readonly cardId: 'nullify';
  readonly targetTile: Coord;
}

export interface ShiftRuleAction {
  readonly type: 'PLAY_RULE';
  readonly cardId: 'shift';
  readonly pieceId: string;
  readonly newArchetype: NonCoreArchetype;
}

export type RuleAction =
  | SwapRuleAction
  | PortalRuleAction
  | NullifyRuleAction
  | ShiftRuleAction;

export interface MoveAction {
  readonly type: 'MOVE';
  readonly pieceId: string;
  readonly to: Coord;
}

export type GameAction = RuleAction | MoveAction;

export type EngineErrorCode =
  | 'GAME_ALREADY_OVER'
  | 'INVALID_ACTION_SHAPE'
  | 'RULE_ALREADY_EDITED_THIS_TURN'
  | 'INSUFFICIENT_TOKENS'
  | 'CARD_ON_COOLDOWN'
  | 'INVALID_TARGET'
  | 'PIECE_NOT_FOUND'
  | 'PIECE_NOT_ALIVE'
  | 'PIECE_NOT_OWNED'
  | 'CORE_CANNOT_BE_MODIFIED'
  | 'OVERLAPPING_MOVEMENT_EFFECT'
  | 'IDENTICAL_TARGETS'
  | 'SAME_ARCHETYPE'
  | 'OUT_OF_BOUNDS'
  | 'TILE_NOT_EMPTY'
  | 'TILE_MODIFIED'
  | 'TILE_ADJACENT_TO_CORE'
  | 'NO_ACTIVE_PORTAL_AT_TILE'
  | 'PORTAL_ALREADY_SUPPRESSED'
  | 'ILLEGAL_MOVE';

export type ValidationResult =
  | { readonly valid: true }
  | { readonly valid: false; readonly code: EngineErrorCode; readonly message: string };

export interface TransitionMetadata {
  readonly capturedPieceId: string | null;
  readonly portalUsed: boolean;
  readonly landedAt: Coord | null;
  readonly expiredEffectIds: readonly string[];
}

export type ActionResult =
  | {
      readonly ok: true;
      readonly state: GameState;
      readonly meta: TransitionMetadata;
    }
  | {
      readonly ok: false;
      readonly code: EngineErrorCode;
      readonly message: string;
    };

export interface GameState {
  readonly version: number;
  readonly status: GameStatus;
  readonly winner: PlayerId | null;
  readonly winReason: GameEndReason | null;
  readonly activePlayer: PlayerId;
  readonly turnNumber: number;
  readonly completedTurns: number;
  readonly ruleEditedThisTurn: boolean;
  readonly ruleCardPlayedThisTurn: RuleCardId | null;
  readonly tokens: TokenMap;
  readonly cooldowns: CooldownMap;
  readonly board: BoardGrid;
  readonly pieces: Readonly<Record<string, Piece>>;
  readonly activeEffects: readonly ActiveEffect[];
  readonly nextEffectSeq: number;
  readonly positionCounts: Readonly<Record<string, number>>;
  readonly actionHistory: readonly GameAction[];
}

export interface SaveEnvelope {
  readonly version: number;
  readonly state: GameState;
}

export interface ReplayStep {
  readonly actionIndex: number;
  readonly action: GameAction;
  readonly state: GameState;
  readonly meta: TransitionMetadata;
}

export type ReplayResult =
  | {
      readonly ok: true;
      readonly finalState: GameState;
      readonly steps: readonly ReplayStep[];
    }
  | {
      readonly ok: false;
      readonly failedAtIndex: number;
      readonly code: EngineErrorCode;
      readonly message: string;
      readonly stateBeforeFailure: GameState;
    };
