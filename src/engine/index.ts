export {
  ALL_RULE_CARDS,
  BOARD_SIZE,
  EXPECTED_PIECE_IDS,
  INITIAL_PIECE_SPECS,
  INITIAL_TOKENS,
  MAX_TOKENS,
  NON_CORE_ARCHETYPES,
  REPETITION_LIMIT,
  SAVE_VERSION,
  TOKEN_GAIN_PER_TURN,
  TURN_LIMIT,
  compareCoords,
  coordKey,
  getCoreId,
  getOpponent,
  isAdjacentChebyshev,
  isAdjacentToEitherCore,
  isInBounds,
  sameCoord,
} from './constants.ts';

export {
  findPortalAtTile,
  getActivePortalExit,
  getEffectiveArchetype,
  getLegalMoveTargetsForPiece,
  isPortalSuppressed,
  resolvePortalDestination,
} from './movement.ts';

export { getRuleCardHandler, RULE_REGISTRY } from './rules/registry.ts';
export type { RuleCardHandler } from './rules/types.ts';

export { validateAction, isValidActionShape, isValidCoordShape } from './validate.ts';
export { getAllLegalActions, getLegalMoveActions, getLegalRuleActions } from './legalActions.ts';
export { applyAction, createInitialState } from './reducer.ts';
export { replayActions } from './replay.ts';
export {
  deserializeSave,
  getRepetitionKey,
  serializeState,
  validateSaveData,
} from './serialization.ts';

export type {
  ActionResult,
  ActiveEffect,
  BoardGrid,
  Coord,
  CooldownMap,
  EngineErrorCode,
  GameAction,
  GameEndReason,
  GameState,
  GameStatus,
  MoveAction,
  NonCoreArchetype,
  NullifyEffect,
  NullifyRuleAction,
  Piece,
  PieceArchetype,
  PlayerCooldowns,
  PlayerId,
  PortalEffect,
  PortalRuleAction,
  ReplayResult,
  ReplayStep,
  RuleAction,
  RuleCardId,
  SaveEnvelope,
  ShiftEffect,
  ShiftRuleAction,
  SwapEffect,
  SwapRuleAction,
  TokenMap,
  TransitionMetadata,
  ValidationResult,
} from './types.ts';
