import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createAIClient,
  getDefaultDepthForDifficulty,
  isComputerTurn,
} from '../ai/index.ts';
import type {
  AIClientHandle,
  AISearchDiagnostics,
  MatchConfig,
} from '../ai/index.ts';
import {
  applyAction,
  coordKey,
  createInitialState,
  findPortalAtTile,
  getAllLegalActions,
  sameCoord,
  validateAction,
} from '../engine/index.ts';
import type {
  ActiveEffect,
  Coord,
  GameAction,
  GameState,
  MoveAction,
  NonCoreArchetype,
  NullifyRuleAction,
  PlayerId,
  PortalRuleAction,
  RuleAction,
  RuleCardId,
  ShiftRuleAction,
  SwapRuleAction,
} from '../engine/index.ts';
import { playSoundCue } from '../utils/sound.ts';
import type { Settings } from './useSettings.ts';

export type RuleTargetingState =
  | { readonly cardId: 'swap'; readonly pieceAId: string | null; readonly pieceBId: string | null }
  | { readonly cardId: 'portal'; readonly tileA: Coord | null; readonly tileB: Coord | null }
  | { readonly cardId: 'nullify'; readonly targetTile: Coord | null }
  | {
      readonly cardId: 'shift';
      readonly pieceId: string | null;
      readonly newArchetype: NonCoreArchetype | null;
    };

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

function formatArchetypeName(arch: string): string {
  return arch.charAt(0).toUpperCase() + arch.slice(1);
}

function formatPieceLabel(state: GameState, pieceId: string): string {
  const piece = state.pieces[pieceId];
  if (!piece) {
    return pieceId;
  }
  return `${piece.owner.toUpperCase()} ${formatArchetypeName(piece.baseArchetype)}`;
}

function formatEffectExpiration(effect: ActiveEffect): string {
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

function formatEndReason(state: GameState): string {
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

export function useGame(
  settings: Settings,
  initialMatchState?: GameState,
  initialMatchConfig: MatchConfig = { mode: 'local' },
  injectedAiClient?: AIClientHandle,
) {
  const [state, setState] = useState<GameState>(() => initialMatchState ?? createInitialState());
  const [matchConfig, setMatchConfig] = useState<MatchConfig>(initialMatchConfig);
  const [selectedPieceId, setSelectedPieceId] = useState<string | null>(null);
  const [targeting, setTargeting] = useState<RuleTargetingState | null>(null);
  const [actionLog, setActionLog] = useState<readonly ActionLogEntry[]>([]);
  const [lastMoveCoords, setLastMoveCoords] = useState<{
    readonly from: Coord;
    readonly to: Coord;
  } | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isAiThinking, setIsAiThinking] = useState(false);
  const [lastAiDiagnostics, setLastAiDiagnostics] = useState<AISearchDiagnostics | null>(null);
  const lastDispatchedHistoryLenRef = useRef<number | null>(null);
  const aiEpochRef = useRef(0);
  const aiClientRef = useRef<AIClientHandle | null>(null);

  if (!aiClientRef.current) {
    aiClientRef.current = injectedAiClient ?? createAIClient();
  }

  useEffect(() => {
    return () => {
      if (!injectedAiClient) {
        aiClientRef.current?.dispose();
      } else {
        aiClientRef.current?.cancel();
      }
    };
  }, [injectedAiClient]);

  const humanInputLocked = isComputerTurn(state, matchConfig) || isAiThinking;

  const legal = useMemo(() => getAllLegalActions(state), [state]);

  const legalMovesForSelected = useMemo<readonly MoveAction[]>(() => {
    if (!selectedPieceId || targeting !== null) {
      return [];
    }
    return legal.moveActions.filter((action) => action.pieceId === selectedPieceId);
  }, [legal.moveActions, selectedPieceId, targeting]);

  // Derived legal rule-action subsets directly from engine getLegalRuleActions()
  const legalSwapActions = useMemo(
    () => legal.ruleActions.filter((a): a is SwapRuleAction => a.cardId === 'swap'),
    [legal.ruleActions],
  );
  const legalPortalActions = useMemo(
    () => legal.ruleActions.filter((a): a is PortalRuleAction => a.cardId === 'portal'),
    [legal.ruleActions],
  );
  const legalNullifyActions = useMemo(
    () => legal.ruleActions.filter((a): a is NullifyRuleAction => a.cardId === 'nullify'),
    [legal.ruleActions],
  );
  const legalShiftActions = useMemo(
    () => legal.ruleActions.filter((a): a is ShiftRuleAction => a.cardId === 'shift'),
    [legal.ruleActions],
  );

  // Compute eligible board target cells/pieces for the active targeting mode
  const targetingEligibility = useMemo(() => {
    if (!targeting) {
      return {
        eligiblePieceIds: new Set<string>(),
        eligibleTileKeys: new Set<string>(),
        chosenTileKeys: new Set<string>(),
        chosenPieceIds: new Set<string>(),
        shiftArchetypes: [] as NonCoreArchetype[],
        pendingAction: null as RuleAction | null,
      };
    }

    const eligiblePieceIds = new Set<string>();
    const eligibleTileKeys = new Set<string>();
    const chosenTileKeys = new Set<string>();
    const chosenPieceIds = new Set<string>();
    let shiftArchetypes: NonCoreArchetype[] = [];
    let pendingAction: RuleAction | null = null;

    switch (targeting.cardId) {
      case 'swap': {
        if (targeting.pieceAId) {
          chosenPieceIds.add(targeting.pieceAId);
        }
        if (targeting.pieceBId) {
          chosenPieceIds.add(targeting.pieceBId);
        }
        if (!targeting.pieceAId) {
          for (const action of legalSwapActions) {
            eligiblePieceIds.add(action.pieceAId);
            eligiblePieceIds.add(action.pieceBId);
          }
        } else if (!targeting.pieceBId) {
          for (const action of legalSwapActions) {
            if (action.pieceAId === targeting.pieceAId) {
              eligiblePieceIds.add(action.pieceBId);
            } else if (action.pieceBId === targeting.pieceAId) {
              eligiblePieceIds.add(action.pieceAId);
            }
          }
        } else {
          pendingAction =
            legalSwapActions.find(
              (a) =>
                (a.pieceAId === targeting.pieceAId && a.pieceBId === targeting.pieceBId) ||
                (a.pieceAId === targeting.pieceBId && a.pieceBId === targeting.pieceAId),
            ) ?? null;
        }
        break;
      }

      case 'portal': {
        if (targeting.tileA) {
          chosenTileKeys.add(coordKey(targeting.tileA));
        }
        if (targeting.tileB) {
          chosenTileKeys.add(coordKey(targeting.tileB));
        }
        if (!targeting.tileA) {
          for (const action of legalPortalActions) {
            eligibleTileKeys.add(coordKey(action.tileA));
            eligibleTileKeys.add(coordKey(action.tileB));
          }
        } else if (!targeting.tileB) {
          for (const action of legalPortalActions) {
            if (sameCoord(action.tileA, targeting.tileA)) {
              eligibleTileKeys.add(coordKey(action.tileB));
            } else if (sameCoord(action.tileB, targeting.tileA)) {
              eligibleTileKeys.add(coordKey(action.tileA));
            }
          }
        } else {
          pendingAction =
            legalPortalActions.find(
              (a) =>
                (sameCoord(a.tileA, targeting.tileA!) && sameCoord(a.tileB, targeting.tileB!)) ||
                (sameCoord(a.tileA, targeting.tileB!) && sameCoord(a.tileB, targeting.tileA!)),
            ) ?? null;
        }
        break;
      }

      case 'nullify': {
        for (const action of legalNullifyActions) {
          eligibleTileKeys.add(coordKey(action.targetTile));
        }
        if (targeting.targetTile) {
          const portal = findPortalAtTile(state, targeting.targetTile);
          if (portal) {
            chosenTileKeys.add(coordKey(portal.tileA));
            chosenTileKeys.add(coordKey(portal.tileB));
          } else {
            chosenTileKeys.add(coordKey(targeting.targetTile));
          }
          pendingAction =
            legalNullifyActions.find((a) => sameCoord(a.targetTile, targeting.targetTile!)) ?? null;
        }
        break;
      }

      case 'shift': {
        if (targeting.pieceId) {
          chosenPieceIds.add(targeting.pieceId);
          shiftArchetypes = legalShiftActions
            .filter((a) => a.pieceId === targeting.pieceId)
            .map((a) => a.newArchetype);
        } else {
          for (const action of legalShiftActions) {
            eligiblePieceIds.add(action.pieceId);
          }
        }
        if (targeting.pieceId && targeting.newArchetype) {
          pendingAction =
            legalShiftActions.find(
              (a) =>
                a.pieceId === targeting.pieceId && a.newArchetype === targeting.newArchetype,
            ) ?? null;
        }
        break;
      }
    }

    return {
      eligiblePieceIds,
      eligibleTileKeys,
      chosenTileKeys,
      chosenPieceIds,
      shiftArchetypes,
      pendingAction,
    };
  }, [
    targeting,
    legalSwapActions,
    legalPortalActions,
    legalNullifyActions,
    legalShiftActions,
    state,
  ]);

  const dispatchEngineAction = useCallback(
    (action: GameAction) => {
      // Prevent duplicate same-frame dispatches on rapid double clicks before React commits state
      if (lastDispatchedHistoryLenRef.current === state.actionHistory.length) {
        return false;
      }
      setErrorMessage(null);
      const validation = validateAction(state, action);
      if (!validation.valid) {
        setErrorMessage(`${validation.code}: ${validation.message}`);
        return false;
      }

      const preEffectsMap = new Map<string, ActiveEffect>(
        state.activeEffects.map((e) => [e.id, e]),
      );
      const preMovingOrigin =
        action.type === 'MOVE' ? state.pieces[action.pieceId]?.position ?? null : null;

      const result = applyAction(state, action);
      if (!result.ok) {
        setErrorMessage(`${result.code}: ${result.message}`);
        return false;
      }
      lastDispatchedHistoryLenRef.current = state.actionHistory.length;

      const nextState = result.state;
      const details: string[] = [];
      let summary = '';
      let kind: ActionLogEntry['kind'] = 'move';

      if (action.type === 'PLAY_RULE') {
        kind = 'rule';
        switch (action.cardId) {
          case 'swap':
            summary = `${state.activePlayer.toUpperCase()} played Swap: ${formatPieceLabel(state, action.pieceAId)} ⇄ ${formatPieceLabel(state, action.pieceBId)}`;
            break;
          case 'portal':
            summary = `${state.activePlayer.toUpperCase()} opened Portal: ${formatCoordLabel(action.tileA)} ↔ ${formatCoordLabel(action.tileB)}`;
            break;
          case 'nullify':
            summary = `${state.activePlayer.toUpperCase()} cast Nullify at ${formatCoordLabel(action.targetTile)}`;
            break;
          case 'shift':
            summary = `${state.activePlayer.toUpperCase()} cast Shift: ${formatPieceLabel(state, action.pieceId)} → ${formatArchetypeName(action.newArchetype)}`;
            break;
        }
        playSoundCue('rule', settings);
      } else {
        const pieceLabel = formatPieceLabel(state, action.pieceId);
        const fromStr = preMovingOrigin ? formatCoordLabel(preMovingOrigin) : '?';
        const toStr = formatCoordLabel(action.to);
        summary = `${state.activePlayer.toUpperCase()} moved ${pieceLabel}: ${fromStr} → ${toStr}`;

        if (result.meta.capturedPieceId) {
          details.push(`Captured ${formatPieceLabel(state, result.meta.capturedPieceId)}`);
        }
        if (result.meta.portalUsed && result.meta.landedAt) {
          details.push(`Portal warp → ${formatCoordLabel(result.meta.landedAt)}`);
        }
        for (const expiredId of result.meta.expiredEffectIds) {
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

        if (preMovingOrigin && result.meta.landedAt) {
          setLastMoveCoords({ from: preMovingOrigin, to: result.meta.landedAt });
        }

        if (nextState.status === 'FINISHED') {
          playSoundCue('end', settings);
        } else if (result.meta.portalUsed) {
          playSoundCue('portal', settings);
        } else if (result.meta.capturedPieceId) {
          playSoundCue('capture', settings);
        } else {
          playSoundCue('move', settings);
        }
      }

      const newEntries: ActionLogEntry[] = [
        {
          id: state.actionHistory.length + 1,
          turnNumber: state.turnNumber,
          player: state.activePlayer,
          summary,
          details,
          kind,
        },
      ];

      if (nextState.status === 'FINISHED') {
        newEntries.push({
          id: state.actionHistory.length + 2,
          turnNumber: nextState.turnNumber,
          player: 'SYSTEM',
          summary: formatEndReason(nextState),
          details: [`Completed turns: ${nextState.completedTurns}`],
          kind: 'end',
        });
      }

      setState(nextState);
      setActionLog((prev) => [...prev, ...newEntries]);
      setSelectedPieceId(null);
      setTargeting(null);
      return true;
    },
    [state, settings],
  );

  const startNewMatch = useCallback(
    (customInitialState?: GameState, nextConfig?: MatchConfig) => {
      aiEpochRef.current += 1;
      aiClientRef.current?.cancel();
      lastDispatchedHistoryLenRef.current = null;
      setIsAiThinking(false);
      setLastAiDiagnostics(null);
      if (nextConfig) {
        setMatchConfig(nextConfig);
      }
      setState(customInitialState ?? createInitialState());
      setSelectedPieceId(null);
      setTargeting(null);
      setActionLog([]);
      setLastMoveCoords(null);
      setErrorMessage(null);
    },
    [],
  );

  const cancelAiTurn = useCallback(() => {
    aiEpochRef.current += 1;
    aiClientRef.current?.cancel();
    setIsAiThinking(false);
  }, []);

  useEffect(() => {
    if (!isComputerTurn(state, matchConfig)) {
      setIsAiThinking(false);
      return;
    }

    const client = aiClientRef.current;
    if (!client) {
      return;
    }

    const epoch = aiEpochRef.current;
    let cancelled = false;
    setIsAiThinking(true);
    setSelectedPieceId(null);
    setTargeting(null);

    const difficulty = matchConfig.mode === 'vs-ai' ? matchConfig.difficulty : 'normal';
    void client
      .searchBestMove(state, {
        difficulty,
        maxDepth: getDefaultDepthForDifficulty(difficulty),
        timeBudgetMs: difficulty === 'easy' ? 200 : 400,
        maxNodes: difficulty === 'easy' ? 1500 : 6000,
      })
      .then((result) => {
        if (cancelled || aiEpochRef.current !== epoch) {
          return;
        }
        setLastAiDiagnostics(result.diagnostics);
        setIsAiThinking(false);
        dispatchEngineAction(result.action);
      })
      .catch(() => {
        if (cancelled || aiEpochRef.current !== epoch) {
          return;
        }
        setIsAiThinking(false);
      });

    return () => {
      cancelled = true;
      client.cancel();
    };
  }, [state, matchConfig, dispatchEngineAction]);

  const beginRuleTargeting = useCallback(
    (cardId: RuleCardId) => {
      if (humanInputLocked) {
        return;
      }
      setErrorMessage(null);
      setSelectedPieceId(null);
      switch (cardId) {
        case 'swap':
          setTargeting({ cardId: 'swap', pieceAId: null, pieceBId: null });
          break;
        case 'portal':
          setTargeting({ cardId: 'portal', tileA: null, tileB: null });
          break;
        case 'nullify':
          setTargeting({ cardId: 'nullify', targetTile: null });
          break;
        case 'shift':
          setTargeting({ cardId: 'shift', pieceId: null, newArchetype: null });
          break;
      }
      playSoundCue('select', settings);
    },
    [settings, humanInputLocked],
  );

  const cancelRuleTargeting = useCallback(() => {
    setTargeting(null);
    setErrorMessage(null);
  }, []);

  const selectShiftArchetype = useCallback((archetype: NonCoreArchetype) => {
    setTargeting((prev) =>
      prev && prev.cardId === 'shift' ? { ...prev, newArchetype: archetype } : prev,
    );
  }, []);

  const confirmRuleTargeting = useCallback(() => {
    if (humanInputLocked || !targetingEligibility.pendingAction) {
      return false;
    }
    return dispatchEngineAction(targetingEligibility.pendingAction);
  }, [humanInputLocked, targetingEligibility.pendingAction, dispatchEngineAction]);

  const handleBoardCellActivate = useCallback(
    (coord: Coord) => {
      if (state.status !== 'IN_PROGRESS' || humanInputLocked) {
        return;
      }
      setErrorMessage(null);
      const occupantId = state.board[coord.row]?.[coord.col] ?? null;

      if (targeting) {
        switch (targeting.cardId) {
          case 'swap': {
            if (!occupantId || !targetingEligibility.eligiblePieceIds.has(occupantId)) {
              if (occupantId && occupantId === targeting.pieceAId) {
                setTargeting({ cardId: 'swap', pieceAId: null, pieceBId: null });
              }
              return;
            }
            if (!targeting.pieceAId) {
              setTargeting({ cardId: 'swap', pieceAId: occupantId, pieceBId: null });
              playSoundCue('select', settings);
            } else if (!targeting.pieceBId && occupantId !== targeting.pieceAId) {
              setTargeting({ cardId: 'swap', pieceAId: targeting.pieceAId, pieceBId: occupantId });
              playSoundCue('select', settings);
            }
            return;
          }

          case 'portal': {
            const key = coordKey(coord);
            if (targeting.tileA && sameCoord(targeting.tileA, coord) && !targeting.tileB) {
              setTargeting({ cardId: 'portal', tileA: null, tileB: null });
              return;
            }
            if (!targetingEligibility.eligibleTileKeys.has(key)) {
              return;
            }
            if (!targeting.tileA) {
              setTargeting({ cardId: 'portal', tileA: coord, tileB: null });
              playSoundCue('select', settings);
            } else if (!targeting.tileB && !sameCoord(targeting.tileA, coord)) {
              setTargeting({ cardId: 'portal', tileA: targeting.tileA, tileB: coord });
              playSoundCue('select', settings);
            }
            return;
          }

          case 'nullify': {
            if (!targetingEligibility.eligibleTileKeys.has(coordKey(coord))) {
              return;
            }
            setTargeting({ cardId: 'nullify', targetTile: coord });
            playSoundCue('select', settings);
            return;
          }

          case 'shift': {
            if (occupantId && occupantId === targeting.pieceId) {
              setTargeting({ cardId: 'shift', pieceId: null, newArchetype: null });
              return;
            }
            if (!occupantId || !targetingEligibility.eligiblePieceIds.has(occupantId)) {
              return;
            }
            setTargeting({ cardId: 'shift', pieceId: occupantId, newArchetype: null });
            playSoundCue('select', settings);
            return;
          }
        }
      }

      // Normal movement mode
      if (selectedPieceId) {
        const moveAction = legalMovesForSelected.find((m) => sameCoord(m.to, coord));
        if (moveAction) {
          dispatchEngineAction(moveAction);
          return;
        }
      }

      if (occupantId && state.pieces[occupantId]?.owner === state.activePlayer) {
        setSelectedPieceId((prev) => (prev === occupantId ? null : occupantId));
        playSoundCue('select', settings);
      } else {
        setSelectedPieceId(null);
      }
    },
    [
      state,
      targeting,
      targetingEligibility,
      selectedPieceId,
      legalMovesForSelected,
      dispatchEngineAction,
      settings,
      humanInputLocked,
    ],
  );

  return {
    state,
    matchConfig,
    isAiThinking,
    humanInputLocked,
    lastAiDiagnostics,
    legal,
    selectedPieceId,
    legalMovesForSelected,
    targeting,
    targetingEligibility,
    actionLog,
    lastMoveCoords,
    errorMessage,
    startNewMatch,
    cancelAiTurn,
    beginRuleTargeting,
    cancelRuleTargeting,
    selectShiftArchetype,
    confirmRuleTargeting,
    handleBoardCellActivate,
  };
}
