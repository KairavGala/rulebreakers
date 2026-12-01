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
import { evaluateChallengeProgress } from '../challenges/index.ts';
import type { ChallengeDefinition } from '../challenges/index.ts';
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
  Coord,
  GameAction,
  GameState,
  MoveAction,
  NonCoreArchetype,
  NullifyRuleAction,
  PortalRuleAction,
  RuleAction,
  RuleCardId,
  ShiftRuleAction,
  SwapRuleAction,
} from '../engine/index.ts';
import {
  clearActiveMatch,
  markChallengeCompleted,
  saveActiveMatch,
  saveCompletedMatchToHistory,
} from '../persistence/index.ts';
import type { LoadedActiveMatch } from '../persistence/index.ts';
import {
  buildEntriesForTransition,
  formatCoordLabel,
  reconstructLogFromHistory,
} from '../utils/actionFormatter.ts';
import type { ActionLogEntry } from '../utils/actionFormatter.ts';
import { playSoundCue } from '../utils/sound.ts';
import type { Settings } from './useSettings.ts';

export { formatCoordLabel };
export type { ActionLogEntry };

export type RuleTargetingState =
  | { readonly cardId: 'swap'; readonly pieceAId: string | null; readonly pieceBId: string | null }
  | { readonly cardId: 'portal'; readonly tileA: Coord | null; readonly tileB: Coord | null }
  | { readonly cardId: 'nullify'; readonly targetTile: Coord | null }
  | {
      readonly cardId: 'shift';
      readonly pieceId: string | null;
      readonly newArchetype: NonCoreArchetype | null;
    };

export function useGame(
  settings: Settings,
  initialMatchState?: GameState,
  initialMatchConfig: MatchConfig = { mode: 'local' },
  injectedAiClient?: AIClientHandle,
  isMatchActive: boolean = true,
) {
  const [state, setState] = useState<GameState>(() => initialMatchState ?? createInitialState());
  const [matchConfig, setMatchConfig] = useState<MatchConfig>(initialMatchConfig);
  const [activeChallenge, setActiveChallenge] = useState<ChallengeDefinition | null>(null);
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

  const challengeProgress = useMemo(
    () => (activeChallenge ? evaluateChallengeProgress(activeChallenge, state) : null),
    [activeChallenge, state],
  );

  const humanInputLocked =
    isComputerTurn(state, matchConfig) ||
    isAiThinking ||
    (challengeProgress !== null && challengeProgress.status !== 'IN_PROGRESS');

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

      const preMovingOrigin =
        action.type === 'MOVE' ? state.pieces[action.pieceId]?.position ?? null : null;

      const result = applyAction(state, action);
      if (!result.ok) {
        setErrorMessage(`${result.code}: ${result.message}`);
        return false;
      }
      lastDispatchedHistoryLenRef.current = state.actionHistory.length;

      const nextState = result.state;
      const newEntries = buildEntriesForTransition(
        state,
        action,
        nextState,
        result.meta,
        state.actionHistory.length + 1,
      );

      if (action.type === 'PLAY_RULE') {
        playSoundCue('rule', settings);
      } else {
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

      if (activeChallenge) {
        const nextChallengeProgress = evaluateChallengeProgress(activeChallenge, nextState);
        if (nextChallengeProgress.status === 'WON') {
          markChallengeCompleted(activeChallenge.id, nextChallengeProgress.playerTurnsUsed);
          if (action.type === 'PLAY_RULE') {
            playSoundCue('end', settings);
          }
        } else if (nextChallengeProgress.status === 'LOST') {
          playSoundCue('end', settings);
        }
      } else if (nextState.status === 'IN_PROGRESS') {
        saveActiveMatch(nextState, matchConfig);
      } else {
        clearActiveMatch();
        saveCompletedMatchToHistory(nextState, matchConfig);
      }

      setState(nextState);
      setActionLog((prev) => [...prev, ...newEntries]);
      setSelectedPieceId(null);
      setTargeting(null);
      return true;
    },
    [state, settings, activeChallenge, matchConfig],
  );

  const startNewMatch = useCallback(
    (customInitialState?: GameState, nextConfig?: MatchConfig) => {
      aiEpochRef.current += 1;
      aiClientRef.current?.cancel();
      lastDispatchedHistoryLenRef.current = null;
      setIsAiThinking(false);
      setLastAiDiagnostics(null);
      setActiveChallenge(null);
      if (nextConfig) {
        setMatchConfig(nextConfig);
      }
      clearActiveMatch();
      setState(customInitialState ?? createInitialState());
      setSelectedPieceId(null);
      setTargeting(null);
      setActionLog([]);
      setLastMoveCoords(null);
      setErrorMessage(null);
    },
    [],
  );

  const resumeSavedMatch = useCallback((loaded: LoadedActiveMatch) => {
    aiEpochRef.current += 1;
    aiClientRef.current?.cancel();
    lastDispatchedHistoryLenRef.current = null;
    setIsAiThinking(false);
    setLastAiDiagnostics(null);
    setActiveChallenge(null);
    setMatchConfig(loaded.matchConfig);
    const rebuilt = reconstructLogFromHistory(loaded.state.actionHistory);
    setState(loaded.state);
    setActionLog(rebuilt.entries);
    setLastMoveCoords(rebuilt.lastMoveCoords);
    setSelectedPieceId(null);
    setTargeting(null);
    setErrorMessage(null);
  }, []);

  const startChallenge = useCallback((challenge: ChallengeDefinition) => {
    aiEpochRef.current += 1;
    aiClientRef.current?.cancel();
    lastDispatchedHistoryLenRef.current = null;
    setIsAiThinking(false);
    setLastAiDiagnostics(null);
    setActiveChallenge(challenge);
    setMatchConfig({ mode: 'vs-ai', difficulty: 'easy' });
    setState(challenge.createInitialState());
    setSelectedPieceId(null);
    setTargeting(null);
    setActionLog([]);
    setLastMoveCoords(null);
    setErrorMessage(null);
  }, []);

  const cancelAiTurn = useCallback(() => {
    aiEpochRef.current += 1;
    aiClientRef.current?.cancel();
    setIsAiThinking(false);
  }, []);

  useEffect(() => {
    if (!isMatchActive || !isComputerTurn(state, matchConfig)) {
      setIsAiThinking(false);
      return;
    }
    if (challengeProgress && challengeProgress.status !== 'IN_PROGRESS') {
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
  }, [state, matchConfig, challengeProgress, dispatchEngineAction, isMatchActive]);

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
    activeChallenge,
    challengeProgress,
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
    resumeSavedMatch,
    startChallenge,
    cancelAiTurn,
    beginRuleTargeting,
    cancelRuleTargeting,
    selectShiftArchetype,
    confirmRuleTargeting,
    handleBoardCellActivate,
  };
}
