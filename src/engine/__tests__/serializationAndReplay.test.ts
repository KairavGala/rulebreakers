import { describe, expect, it } from 'vitest';
import {
  applyAction,
  createInitialState,
  deserializeSave,
  getAllLegalActions,
  getRepetitionKey,
  replayActions,
  serializeState,
  validateAction,
  validateSaveData,
} from '../index.ts';
import { applySequence } from './testHelpers.ts';

describe('Serialization, Save Validation, Legal Action Generation, and Deterministic Replay', () => {
  it('replays action history deterministically to the exact canonical state', () => {
    const s0 = createInitialState();
    const sEnd = applySequence(s0, [
      { type: 'PLAY_RULE', cardId: 'shift', pieceId: 'p1-guard', newArchetype: 'jumper' },
      { type: 'MOVE', pieceId: 'p1-guard', to: { row: 4, col: 3 } },
      { type: 'MOVE', pieceId: 'p2-guard', to: { row: 1, col: 2 } }, // T2 ends -> p2=3
      { type: 'MOVE', pieceId: 'p1-core', to: { row: 5, col: 3 } }, // T3 ends -> p1=2
      { type: 'PLAY_RULE', cardId: 'portal', tileA: { row: 3, col: 1 }, tileB: { row: 3, col: 5 } },
      { type: 'MOVE', pieceId: 'p2-strider', to: { row: 2, col: 1 } },
      { type: 'PLAY_RULE', cardId: 'nullify', targetTile: { row: 3, col: 1 } },
      { type: 'MOVE', pieceId: 'p1-strider', to: { row: 4, col: 5 } },
    ]);

    const replay = replayActions(sEnd.actionHistory);
    expect(replay.ok).toBe(true);
    if (replay.ok) {
      expect(serializeState(replay.finalState)).toBe(serializeState(sEnd));
      expect(replay.steps).toHaveLength(8);
    }
  });

  it('reports exact index and error code when replay encounters an invalid action', () => {
    const replay = replayActions([
      { type: 'MOVE', pieceId: 'p1-guard', to: { row: 5, col: 4 } },
      { type: 'MOVE', pieceId: 'p2-guard', to: { row: 4, col: 4 } }, // illegal jump for guard
    ]);
    expect(replay.ok).toBe(false);
    if (!replay.ok) {
      expect(replay.failedAtIndex).toBe(1);
      expect(replay.code).toBe('ILLEGAL_MOVE');
      expect(replay.stateBeforeFailure.activePlayer).toBe('p2');
    }
  });

  it('round-trips serialized state cleanly and produces identical subsequent transitions', () => {
    const s0 = createInitialState();
    const sMid = applySequence(s0, [
      { type: 'PLAY_RULE', cardId: 'swap', pieceAId: 'p1-guard', pieceBId: 'p1-lancer' },
      { type: 'MOVE', pieceId: 'p1-guard', to: { row: 5, col: 5 } },
      { type: 'MOVE', pieceId: 'p2-strider', to: { row: 2, col: 1 } }, // T2 ends -> p2=3
      { type: 'MOVE', pieceId: 'p1-core', to: { row: 5, col: 3 } }, // T3 ends -> p1=2
      { type: 'PLAY_RULE', cardId: 'portal', tileA: { row: 3, col: 1 }, tileB: { row: 3, col: 5 } },
      { type: 'MOVE', pieceId: 'p2-guard', to: { row: 1, col: 2 } },
    ]);

    const json = serializeState(sMid);
    const loaded = deserializeSave(json);
    expect(loaded.ok).toBe(true);
    if (loaded.ok) {
      expect(serializeState(loaded.state)).toBe(json);

      // Next move works identically on original and deserialized state
      const nextAction = { type: 'MOVE' as const, pieceId: 'p1-guard', to: { row: 4, col: 5 } };
      const r1 = applyAction(sMid, nextAction);
      const r2 = applyAction(loaded.state, nextAction);
      expect(r1.ok).toBe(true);
      expect(r2.ok).toBe(true);
      if (r1.ok && r2.ok) {
        expect(serializeState(r1.state)).toBe(serializeState(r2.state));
      }
    }
  });

  it('rejects malformed, tampered, and unsupported-version saves', () => {
    const validRaw = serializeState(createInitialState());
    const validObj = JSON.parse(validRaw) as { version: number; state: Record<string, unknown> };

    expect(deserializeSave('').ok).toBe(false);
    expect(deserializeSave('{not json').ok).toBe(false);

    // Unsupported version
    expect(
      validateSaveData({ ...validObj, version: 99 }).ok,
    ).toBe(false);

    // Token overflow
    const badTokens = structuredClone(validObj);
    (badTokens.state.tokens as Record<string, number>).p1 = 9;
    expect(validateSaveData(badTokens).ok).toBe(false);

    // Board / piece position desync
    const desyncBoard = structuredClone(validObj);
    ((desyncBoard.state.board as (string | null)[][])[6]!)[3] = null;
    expect(validateSaveData(desyncBoard).ok).toBe(false);

    // Dead Core while IN_PROGRESS
    const deadCoreActive = structuredClone(validObj);
    const pieces = deadCoreActive.state.pieces as Record<string, { alive: boolean; position: unknown }>;
    pieces['p2-core']!.alive = false;
    pieces['p2-core']!.position = null;
    ((deadCoreActive.state.board as (string | null)[][])[0]!)[3] = null;
    expect(validateSaveData(deadCoreActive).ok).toBe(false);

    // Overlapping movement effects in activeEffects
    const overlappingEffects = structuredClone(validObj);
    overlappingEffects.state.activeEffects = [
      {
        id: 'eff-1',
        cardId: 'shift',
        owner: 'p1',
        remainingRounds: 1,
        pieceId: 'p1-guard',
        newArchetype: 'jumper',
      },
      {
        id: 'eff-2',
        cardId: 'shift',
        owner: 'p1',
        remainingRounds: 1,
        pieceId: 'p1-guard',
        newArchetype: 'strider',
      },
    ];
    expect(validateSaveData(overlappingEffects).ok).toBe(false);

    // Nullify pointing to missing portal
    const danglingNullify = structuredClone(validObj);
    danglingNullify.state.activeEffects = [
      {
        id: 'eff-1',
        cardId: 'nullify',
        owner: 'p1',
        remainingRounds: 1,
        targetPortalEffectId: 'eff-999',
      },
    ];
    expect(validateSaveData(danglingNullify).ok).toBe(false);

    // Duplicate piece IDs on board
    const duplicateBoardPiece = structuredClone(validObj);
    ((duplicateBoardPiece.state.board as (string | null)[][])[3]!)[3] = 'p1-core';
    expect(validateSaveData(duplicateBoardPiece).ok).toBe(false);

    // Swap targeting opponent piece or forged original archetype
    const forgedSwap = structuredClone(validObj);
    forgedSwap.state.activeEffects = [
      {
        id: 'eff-1',
        cardId: 'swap',
        owner: 'p1',
        remainingRounds: 2,
        pieceAId: 'p1-guard',
        pieceAOriginalArchetype: 'lancer', // forged! p1-guard is guard
        pieceBId: 'p1-strider',
        pieceBOriginalArchetype: 'strider',
      },
    ];
    expect(validateSaveData(forgedSwap).ok).toBe(false);

    // Shift targeting opponent piece or exceeding max duration
    const oppShift = structuredClone(validObj);
    oppShift.state.activeEffects = [
      {
        id: 'eff-1',
        cardId: 'shift',
        owner: 'p1',
        remainingRounds: 1,
        pieceId: 'p2-guard',
        newArchetype: 'jumper',
      },
    ];
    expect(validateSaveData(oppShift).ok).toBe(false);

    const excessiveShiftDuration = structuredClone(validObj);
    excessiveShiftDuration.state.activeEffects = [
      {
        id: 'eff-1',
        cardId: 'shift',
        owner: 'p1',
        remainingRounds: 5,
        pieceId: 'p1-guard',
        newArchetype: 'jumper',
      },
    ];
    expect(validateSaveData(excessiveShiftDuration).ok).toBe(false);

    // Cooldown exceeding card max cooldown
    const badCooldown = structuredClone(validObj);
    (badCooldown.state.cooldowns as Record<string, Record<string, number>>).p1!.shift = 9;
    expect(validateSaveData(badCooldown).ok).toBe(false);

    // ruleEditedThisTurn / ruleCardPlayedThisTurn mismatch
    const badRuleFlag = structuredClone(validObj);
    badRuleFlag.state.ruleEditedThisTurn = true;
    badRuleFlag.state.ruleCardPlayedThisTurn = null;
    expect(validateSaveData(badRuleFlag).ok).toBe(false);

    // Premature TURN_LIMIT_DRAW
    const prematureTurnLimit = structuredClone(validObj);
    prematureTurnLimit.state.status = 'FINISHED';
    prematureTurnLimit.state.winner = null;
    prematureTurnLimit.state.winReason = 'TURN_LIMIT_DRAW';
    prematureTurnLimit.state.completedTurns = 10;
    expect(validateSaveData(prematureTurnLimit).ok).toBe(false);
  });

  it('rejects all 10 save corruption conditions (pieces, board sync, effects, tokens/cooldowns/durations, status/winner)', () => {
    const validRaw = serializeState(createInitialState());
    const makeBase = () =>
      JSON.parse(validRaw) as { version: number; state: Record<string, unknown> };

    // 1. Duplicate piece IDs (extra piece entry with duplicate id, or duplicate metadata id)
    const dupPieceKey = makeBase();
    (dupPieceKey.state.pieces as Record<string, unknown>)['p1-guard-dup'] = {
      id: 'p1-guard',
      owner: 'p1',
      baseArchetype: 'guard',
      position: { row: 3, col: 3 },
      alive: true,
    };
    expect(validateSaveData(dupPieceKey).ok).toBe(false);

    const swappedIdInPieces = makeBase();
    ((swappedIdInPieces.state.pieces as Record<string, Record<string, unknown>>)['p1-guard']!).id =
      'p1-core';
    expect(validateSaveData(swappedIdInPieces).ok).toBe(false);

    // 2. Piece whose stored position disagrees with board occupancy
    const posMismatch = makeBase();
    ((posMismatch.state.pieces as Record<string, Record<string, unknown>>)['p1-guard']!).position =
      { row: 5, col: 4 };
    expect(validateSaveData(posMismatch).ok).toBe(false);

    // 3. Board cell referencing a nonexistent piece
    const nonexistentBoardCell = makeBase();
    ((nonexistentBoardCell.state.board as (string | null)[][])[3]!)[3] = 'p1-phantom';
    expect(validateSaveData(nonexistentBoardCell).ok).toBe(false);

    // 4. Piece appearing in multiple board cells
    const multiBoardCell = makeBase();
    ((multiBoardCell.state.board as (string | null)[][])[3]!)[3] = 'p1-lancer';
    expect(validateSaveData(multiBoardCell).ok).toBe(false);

    // 5. Active effects referencing nonexistent pieces (Swap and Shift)
    const swapGhostPiece = makeBase();
    swapGhostPiece.state.activeEffects = [
      {
        id: 'eff-1',
        cardId: 'swap',
        owner: 'p1',
        remainingRounds: 2,
        pieceAId: 'p1-ghost',
        pieceAOriginalArchetype: 'guard',
        pieceBId: 'p1-strider',
        pieceBOriginalArchetype: 'strider',
      },
    ];
    expect(validateSaveData(swapGhostPiece).ok).toBe(false);

    const shiftGhostPiece = makeBase();
    shiftGhostPiece.state.activeEffects = [
      {
        id: 'eff-1',
        cardId: 'shift',
        owner: 'p1',
        remainingRounds: 1,
        pieceId: 'p1-ghost',
        newArchetype: 'jumper',
      },
    ];
    expect(validateSaveData(shiftGhostPiece).ok).toBe(false);

    // 6. Swap and Shift referencing captured (all-dead) or opponent-owned pieces
    const shiftDeadPiece = makeBase();
    const sPieces = shiftDeadPiece.state.pieces as Record<string, Record<string, unknown>>;
    sPieces['p1-guard']!.alive = false;
    sPieces['p1-guard']!.position = null;
    ((shiftDeadPiece.state.board as (string | null)[][])[6]!)[4] = null;
    shiftDeadPiece.state.activeEffects = [
      {
        id: 'eff-1',
        cardId: 'shift',
        owner: 'p1',
        remainingRounds: 1,
        pieceId: 'p1-guard',
        newArchetype: 'jumper',
      },
    ];
    expect(validateSaveData(shiftDeadPiece).ok).toBe(false);

    const swapAllDead = makeBase();
    const wPieces = swapAllDead.state.pieces as Record<string, Record<string, unknown>>;
    wPieces['p1-guard']!.alive = false;
    wPieces['p1-guard']!.position = null;
    wPieces['p1-strider']!.alive = false;
    wPieces['p1-strider']!.position = null;
    ((swapAllDead.state.board as (string | null)[][])[6]!)[4] = null;
    ((swapAllDead.state.board as (string | null)[][])[6]!)[5] = null;
    swapAllDead.state.activeEffects = [
      {
        id: 'eff-1',
        cardId: 'swap',
        owner: 'p1',
        remainingRounds: 1,
        pieceAId: 'p1-guard',
        pieceAOriginalArchetype: 'guard',
        pieceBId: 'p1-strider',
        pieceBOriginalArchetype: 'strider',
      },
    ];
    expect(validateSaveData(swapAllDead).ok).toBe(false);

    const swapOpponentPiece = makeBase();
    swapOpponentPiece.state.activeEffects = [
      {
        id: 'eff-1',
        cardId: 'swap',
        owner: 'p1',
        remainingRounds: 2,
        pieceAId: 'p1-guard',
        pieceAOriginalArchetype: 'guard',
        pieceBId: 'p2-strider',
        pieceBOriginalArchetype: 'strider',
      },
    ];
    expect(validateSaveData(swapOpponentPiece).ok).toBe(false);

    // 7. Portal effects with identical endpoints, out-of-bounds endpoints, or overlapping endpoints
    const identicalPortal = makeBase();
    identicalPortal.state.activeEffects = [
      {
        id: 'eff-1',
        cardId: 'portal',
        owner: 'p1',
        remainingRounds: 2,
        tileA: { row: 3, col: 3 },
        tileB: { row: 3, col: 3 },
      },
    ];
    expect(validateSaveData(identicalPortal).ok).toBe(false);

    const oobPortal = makeBase();
    oobPortal.state.activeEffects = [
      {
        id: 'eff-1',
        cardId: 'portal',
        owner: 'p1',
        remainingRounds: 2,
        tileA: { row: -1, col: 3 },
        tileB: { row: 3, col: 5 },
      },
    ];
    expect(validateSaveData(oobPortal).ok).toBe(false);

    const overlappingPortals = makeBase();
    overlappingPortals.state.activeEffects = [
      {
        id: 'eff-1',
        cardId: 'portal',
        owner: 'p1',
        remainingRounds: 2,
        tileA: { row: 3, col: 1 },
        tileB: { row: 3, col: 5 },
      },
      {
        id: 'eff-2',
        cardId: 'portal',
        owner: 'p2',
        remainingRounds: 2,
        tileA: { row: 3, col: 5 },
        tileB: { row: 4, col: 4 },
      },
    ];
    expect(validateSaveData(overlappingPortals).ok).toBe(false);

    // 8. Nullify referencing nonexistent portal or duplicate nullify on same portal
    const missingPortalNullify = makeBase();
    missingPortalNullify.state.activeEffects = [
      {
        id: 'eff-1',
        cardId: 'nullify',
        owner: 'p1',
        remainingRounds: 1,
        targetPortalEffectId: 'eff-missing',
      },
    ];
    expect(validateSaveData(missingPortalNullify).ok).toBe(false);

    const dupNullify = makeBase();
    dupNullify.state.activeEffects = [
      {
        id: 'eff-1',
        cardId: 'portal',
        owner: 'p1',
        remainingRounds: 2,
        tileA: { row: 3, col: 1 },
        tileB: { row: 3, col: 5 },
      },
      {
        id: 'eff-2',
        cardId: 'nullify',
        owner: 'p2',
        remainingRounds: 1,
        targetPortalEffectId: 'eff-1',
      },
      {
        id: 'eff-3',
        cardId: 'nullify',
        owner: 'p1',
        remainingRounds: 1,
        targetPortalEffectId: 'eff-1',
      },
    ];
    expect(validateSaveData(dupNullify).ok).toBe(false);

    // 9. Invalid token values, cooldown values, and effect durations
    const negToken = makeBase();
    (negToken.state.tokens as Record<string, number>).p2 = -1;
    expect(validateSaveData(negToken).ok).toBe(false);

    const floatToken = makeBase();
    (floatToken.state.tokens as Record<string, number>).p1 = 2.5;
    expect(validateSaveData(floatToken).ok).toBe(false);

    const negCooldown = makeBase();
    (negCooldown.state.cooldowns as Record<string, Record<string, number>>).p2!.portal = -1;
    expect(validateSaveData(negCooldown).ok).toBe(false);

    const zeroDurationPortal = makeBase();
    zeroDurationPortal.state.activeEffects = [
      {
        id: 'eff-1',
        cardId: 'portal',
        owner: 'p1',
        remainingRounds: 0,
        tileA: { row: 3, col: 1 },
        tileB: { row: 3, col: 5 },
      },
    ];
    expect(validateSaveData(zeroDurationPortal).ok).toBe(false);

    const excessivePortalDuration = makeBase();
    excessivePortalDuration.state.activeEffects = [
      {
        id: 'eff-1',
        cardId: 'portal',
        owner: 'p1',
        remainingRounds: 3,
        tileA: { row: 3, col: 1 },
        tileB: { row: 3, col: 5 },
      },
    ];
    expect(validateSaveData(excessivePortalDuration).ok).toBe(false);

    // 10. Invalid winner/status combinations
    const inProgressWithWinner = makeBase();
    inProgressWithWinner.state.winner = 'p1';
    expect(validateSaveData(inProgressWithWinner).ok).toBe(false);

    const coreCaptureNoWinner = makeBase();
    coreCaptureNoWinner.state.status = 'FINISHED';
    coreCaptureNoWinner.state.winner = null;
    coreCaptureNoWinner.state.winReason = 'CORE_CAPTURE';
    expect(validateSaveData(coreCaptureNoWinner).ok).toBe(false);

    const coreCaptureCoreStillAlive = makeBase();
    coreCaptureCoreStillAlive.state.status = 'FINISHED';
    coreCaptureCoreStillAlive.state.winner = 'p1';
    coreCaptureCoreStillAlive.state.winReason = 'CORE_CAPTURE';
    expect(validateSaveData(coreCaptureCoreStillAlive).ok).toBe(false);

    const drawWithWinner = makeBase();
    drawWithWinner.state.status = 'FINISHED';
    drawWithWinner.state.winner = 'p2';
    drawWithWinner.state.winReason = 'THREEFOLD_REPETITION';
    expect(validateSaveData(drawWithWinner).ok).toBe(false);
  });

  it('accepts and round-trips valid mid-game saves containing captured pieces, active Swap/Portal/Nullify effects, and occupied portal endpoints', () => {
    const s0 = createInitialState();
    // Play a real sequence producing:
    // - a captured piece (p2-guard captured by p1-lancer)
    // - an active Swap (where one piece survives)
    // - an active Portal with an active Nullify and a piece standing on an endpoint
    const sMid = applySequence(s0, [
      // T1 (P1, 2 tok): Swap p1-lancer <-> p1-strider (dur 2), move p1-strider (as lancer) (6,5)->(3,2)
      { type: 'PLAY_RULE', cardId: 'swap', pieceAId: 'p1-lancer', pieceBId: 'p1-strider' },
      { type: 'MOVE', pieceId: 'p1-strider', to: { row: 3, col: 2 } },
      // T2 (P2, 2 tok): move p2-lancer (0,5)->(2,3)
      { type: 'MOVE', pieceId: 'p2-lancer', to: { row: 2, col: 3 } },
      // T3 (P1, 1 tok): capture p2-lancer at (2,3) with swapped p1-strider (acting as lancer)!
      { type: 'MOVE', pieceId: 'p1-strider', to: { row: 2, col: 3 } },
      // T4 (P2, 3 tok): place Portal (3,4)<->(4,2), move p2-strider (0,1)->(2,1)
      { type: 'PLAY_RULE', cardId: 'portal', tileA: { row: 3, col: 4 }, tileB: { row: 4, col: 2 } },
      { type: 'MOVE', pieceId: 'p2-strider', to: { row: 2, col: 1 } },
      // T5 (P1, 2 tok): Nullify (3,4), move p1-guard (6,4)->(5,4)
      { type: 'PLAY_RULE', cardId: 'nullify', targetTile: { row: 3, col: 4 } },
      { type: 'MOVE', pieceId: 'p1-guard', to: { row: 5, col: 4 } },
    ]);

    expect(sMid.pieces['p2-lancer']?.alive).toBe(false);
    expect(sMid.activeEffects.some((e) => e.cardId === 'portal')).toBe(true);
    expect(sMid.activeEffects.some((e) => e.cardId === 'nullify')).toBe(true);

    const saved = serializeState(sMid);
    const loaded = deserializeSave(saved);
    expect(loaded.ok).toBe(true);
    if (loaded.ok) {
      expect(serializeState(loaded.state)).toBe(saved);
      const replayed = replayActions(loaded.state.actionHistory);
      expect(replayed.ok).toBe(true);
      if (replayed.ok) {
        expect(serializeState(replayed.finalState)).toBe(saved);
      }
    }
  });

  it('repetition key distinguishes tokens, per-card cooldowns, effect remainingRounds, and portal suppression while ignoring turnNumber and effect IDs', () => {
    const s0 = createInitialState();
    const baseKey = getRepetitionKey(s0);

    // Ignoring turnNumber / completedTurns / nextEffectSeq
    expect(
      getRepetitionKey({ ...s0, turnNumber: 19, completedTurns: 18, nextEffectSeq: 42 }),
    ).toBe(baseKey);

    // Sensitive to activePlayer
    expect(getRepetitionKey({ ...s0, activePlayer: 'p2' })).not.toBe(baseKey);

    // Sensitive to tokens
    expect(getRepetitionKey({ ...s0, tokens: { p1: 3, p2: 2 } })).not.toBe(baseKey);

    // Sensitive to per-player, per-card cooldowns
    expect(
      getRepetitionKey({
        ...s0,
        cooldowns: { ...s0.cooldowns, p2: { ...s0.cooldowns.p2, portal: 1 } },
      }),
    ).not.toBe(baseKey);

    // Sensitive to remainingRounds and suppression on portals, but ignores ephemeral effect.id
    const withPortalA = {
      ...s0,
      activeEffects: [
        {
          id: 'eff-1',
          cardId: 'portal' as const,
          owner: 'p1' as const,
          remainingRounds: 2,
          tileA: { row: 3, col: 1 },
          tileB: { row: 3, col: 5 },
        },
      ],
    };
    const withPortalB = {
      ...s0,
      activeEffects: [
        {
          id: 'eff-99',
          cardId: 'portal' as const,
          owner: 'p1' as const,
          remainingRounds: 2,
          tileA: { row: 3, col: 5 }, // reversed order should canonicalize identically!
          tileB: { row: 3, col: 1 },
        },
      ],
    };
    expect(getRepetitionKey(withPortalA)).toBe(getRepetitionKey(withPortalB));

    const withPortalDur1 = {
      ...withPortalA,
      activeEffects: [{ ...withPortalA.activeEffects[0]!, remainingRounds: 1 }],
    };
    expect(getRepetitionKey(withPortalDur1)).not.toBe(getRepetitionKey(withPortalA));

    const withSuppressedPortal = {
      ...withPortalA,
      activeEffects: [
        ...withPortalA.activeEffects,
        {
          id: 'eff-2',
          cardId: 'nullify' as const,
          owner: 'p2' as const,
          remainingRounds: 1,
          targetPortalEffectId: 'eff-1',
        },
      ],
    };
    expect(getRepetitionKey(withSuppressedPortal)).not.toBe(getRepetitionKey(withPortalA));
  });

  it('guarantees every generated legal rule and move action passes validateAction', () => {
    const s0 = createInitialState();
    const s1 = applySequence(s0, [
      { type: 'MOVE', pieceId: 'p1-guard', to: { row: 5, col: 4 } },
      { type: 'MOVE', pieceId: 'p2-guard', to: { row: 1, col: 2 } },
      { type: 'MOVE', pieceId: 'p1-core', to: { row: 5, col: 3 } },
      { type: 'PLAY_RULE', cardId: 'portal', tileA: { row: 3, col: 1 }, tileB: { row: 3, col: 5 } },
      { type: 'MOVE', pieceId: 'p2-strider', to: { row: 2, col: 1 } },
    ]);

    const { ruleActions, moveActions } = getAllLegalActions(s1);
    expect(ruleActions.length).toBeGreaterThan(0);
    expect(moveActions.length).toBeGreaterThan(0);

    for (const action of [...ruleActions, ...moveActions]) {
      const validation = validateAction(s1, action);
      expect(validation.valid).toBe(true);
    }
  });
});
