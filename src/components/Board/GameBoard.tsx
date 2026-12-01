import { useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import {
  BOARD_SIZE,
  coordKey,
  findPortalAtTile,
  getEffectiveArchetype,
  isPortalSuppressed,
  sameCoord,
} from '../../engine/index.ts';
import type {
  Coord,
  GameState,
  MoveAction,
  PortalEffect,
} from '../../engine/index.ts';
import type { RuleTargetingState } from '../../hooks/useGame.ts';
import { formatCoordLabel } from '../../hooks/useGame.ts';
import { PieceToken } from '../Pieces/PieceGlyph.tsx';

interface GameBoardProps {
  readonly state: GameState;
  readonly selectedPieceId: string | null;
  readonly legalMovesForSelected: readonly MoveAction[];
  readonly targeting: RuleTargetingState | null;
  readonly eligiblePieceIds: ReadonlySet<string>;
  readonly eligibleTileKeys: ReadonlySet<string>;
  readonly chosenTileKeys: ReadonlySet<string>;
  readonly chosenPieceIds: ReadonlySet<string>;
  readonly lastMoveCoords: { readonly from: Coord; readonly to: Coord } | null;
  readonly onCellActivate: (coord: Coord) => void;
}

const COL_LABELS = ['A', 'B', 'C', 'D', 'E', 'F', 'G'] as const;
const ROW_LABELS = ['7', '6', '5', '4', '3', '2', '1'] as const;

export function GameBoard({
  state,
  selectedPieceId,
  legalMovesForSelected,
  targeting,
  eligiblePieceIds,
  eligibleTileKeys,
  chosenTileKeys,
  chosenPieceIds,
  lastMoveCoords,
  onCellActivate,
}: GameBoardProps) {
  const cellRefs = useRef<(HTMLButtonElement | null)[][]>(
    Array.from({ length: BOARD_SIZE }, () => Array.from({ length: BOARD_SIZE }, () => null)),
  );
  const [focusedCoord, setFocusedCoord] = useState<Coord>({ row: 6, col: 3 });

  const portals = state.activeEffects.filter(
    (e): e is PortalEffect => e.cardId === 'portal',
  );

  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>, row: number, col: number) => {
    let nextRow = row;
    let nextCol = col;
    switch (e.key) {
      case 'ArrowUp':
        nextRow = Math.max(0, row - 1);
        break;
      case 'ArrowDown':
        nextRow = Math.min(BOARD_SIZE - 1, row + 1);
        break;
      case 'ArrowLeft':
        nextCol = Math.max(0, col - 1);
        break;
      case 'ArrowRight':
        nextCol = Math.min(BOARD_SIZE - 1, col + 1);
        break;
      default:
        return;
    }
    e.preventDefault();
    setFocusedCoord({ row: nextRow, col: nextCol });
    cellRefs.current[nextRow]?.[nextCol]?.focus();
  };

  // Optional SVG preview connection for Portal or Swap targeting
  let previewSwapCoords: readonly [Coord, Coord] | null = null;
  if (targeting?.cardId === 'swap' && targeting.pieceAId && targeting.pieceBId) {
    const posA = state.pieces[targeting.pieceAId]?.position;
    const posB = state.pieces[targeting.pieceBId]?.position;
    if (posA && posB) {
      previewSwapCoords = [posA, posB];
    }
  }

  let previewPortalCoords: readonly [Coord, Coord] | null = null;
  if (targeting?.cardId === 'portal' && targeting.tileA && targeting.tileB) {
    previewPortalCoords = [targeting.tileA, targeting.tileB];
  }

  return (
    <div className="board-shell">
      <div className="board-frame">
        <div className="board-with-axes">
          <div className="axis-rows" aria-hidden="true">
            {ROW_LABELS.map((label) => (
              <span key={label}>{label}</span>
            ))}
          </div>

          <div className="board-grid-wrap">
            <svg
              viewBox="0 0 700 700"
              className="board-overlay-svg"
              aria-hidden="true"
            >
              {portals.map((portal) => {
                const suppressed = isPortalSuppressed(state, portal.id);
                return (
                  <line
                    key={portal.id}
                    x1={(portal.tileA.col + 0.5) * 100}
                    y1={(portal.tileA.row + 0.5) * 100}
                    x2={(portal.tileB.col + 0.5) * 100}
                    y2={(portal.tileB.row + 0.5) * 100}
                    className={
                      suppressed
                        ? 'portal-link-line portal-link-line--suppressed'
                        : 'portal-link-line'
                    }
                  />
                );
              })}

              {previewPortalCoords && (
                <line
                  x1={(previewPortalCoords[0].col + 0.5) * 100}
                  y1={(previewPortalCoords[0].row + 0.5) * 100}
                  x2={(previewPortalCoords[1].col + 0.5) * 100}
                  y2={(previewPortalCoords[1].row + 0.5) * 100}
                  className="portal-link-line portal-link-line--preview"
                />
              )}

              {previewSwapCoords && (
                <line
                  x1={(previewSwapCoords[0].col + 0.5) * 100}
                  y1={(previewSwapCoords[0].row + 0.5) * 100}
                  x2={(previewSwapCoords[1].col + 0.5) * 100}
                  y2={(previewSwapCoords[1].row + 0.5) * 100}
                  className="swap-link-line"
                />
              )}
            </svg>

            <div className="board-grid" role="grid" aria-label="Rulebreakers 7 by 7 board">
              {state.board.map((rowArr, row) =>
                rowArr.map((pieceId, col) => {
                  const coord: Coord = { row, col };
                  const key = coordKey(coord);
                  const piece = pieceId ? state.pieces[pieceId] ?? null : null;
                  const effectiveArchetype = piece
                    ? getEffectiveArchetype(state, piece)
                    : null;
                  const isModified =
                    piece !== null &&
                    effectiveArchetype !== null &&
                    effectiveArchetype !== piece.baseArchetype;

                  const isSelected = piece !== null && piece.id === selectedPieceId;
                  const isLegalDest = legalMovesForSelected.some((m) =>
                    sameCoord(m.to, coord),
                  );
                  const isCaptureDest = isLegalDest && piece !== null;

                  const portal = findPortalAtTile(state, coord);
                  const portalSuppressed = portal
                    ? isPortalSuppressed(state, portal.id)
                    : false;

                  const isRuleEligible =
                    eligibleTileKeys.has(key) ||
                    (piece !== null && eligiblePieceIds.has(piece.id));
                  const isRuleChosen =
                    chosenTileKeys.has(key) ||
                    (piece !== null && chosenPieceIds.has(piece.id));

                  const isLastMove =
                    lastMoveCoords !== null &&
                    (sameCoord(lastMoveCoords.from, coord) ||
                      sameCoord(lastMoveCoords.to, coord));

                  const cellClasses = [
                    'board-cell',
                    (row + col) % 2 === 1 ? 'board-cell--dark' : '',
                    isLastMove ? 'board-cell--last-move' : '',
                    isSelected ? 'board-cell--selected' : '',
                    isLegalDest && !isCaptureDest ? 'board-cell--legal' : '',
                    isCaptureDest ? 'board-cell--capture' : '',
                    portal && !portalSuppressed ? 'board-cell--portal' : '',
                    portal && portalSuppressed ? 'board-cell--portal-suppressed' : '',
                    isRuleEligible ? 'board-cell--rule-target' : '',
                    isRuleChosen ? 'board-cell--rule-chosen' : '',
                  ]
                    .filter(Boolean)
                    .join(' ');

                  const labelParts = [formatCoordLabel(coord)];
                  if (piece && effectiveArchetype) {
                    labelParts.push(
                      `${piece.owner.toUpperCase()} ${effectiveArchetype}${
                        isModified ? ` (modified from ${piece.baseArchetype})` : ''
                      }`,
                    );
                  } else {
                    labelParts.push('empty');
                  }
                  if (portal) {
                    labelParts.push(
                      portalSuppressed
                        ? `nullified portal (${portal.remainingRounds}R)`
                        : `active portal (${portal.remainingRounds}R)`,
                    );
                  }
                  if (isCaptureDest) {
                    labelParts.push('legal capture');
                  } else if (isLegalDest) {
                    labelParts.push('legal move');
                  }
                  if (isRuleEligible) {
                    labelParts.push('eligible rule target');
                  }
                  if (isRuleChosen) {
                    labelParts.push('selected rule target');
                  }

                  return (
                    <button
                      key={key}
                      ref={(el) => {
                        cellRefs.current[row]![col] = el;
                      }}
                      type="button"
                      role="gridcell"
                      tabIndex={sameCoord(focusedCoord, coord) ? 0 : -1}
                      data-testid={`cell-${row}-${col}`}
                      aria-label={labelParts.join(', ')}
                      aria-pressed={isSelected || isRuleChosen}
                      className={cellClasses}
                      onFocus={() => setFocusedCoord(coord)}
                      onClick={() => onCellActivate(coord)}
                      onKeyDown={(e) => handleKeyDown(e, row, col)}
                    >
                      {portal && (
                        <>
                          <span
                            className={
                              portalSuppressed
                                ? 'portal-marker portal-marker--suppressed'
                                : 'portal-marker'
                            }
                            aria-hidden="true"
                          />
                          <span
                            className={
                              portalSuppressed
                                ? 'portal-badge portal-badge--suppressed'
                                : 'portal-badge'
                            }
                            aria-hidden="true"
                          >
                            {portalSuppressed ? 'NULL' : `${portal.remainingRounds}R`}
                          </span>
                        </>
                      )}

                      {piece && effectiveArchetype && (
                        <PieceToken
                          owner={piece.owner}
                          baseArchetype={piece.baseArchetype}
                          effectiveArchetype={effectiveArchetype}
                          isModified={isModified}
                        />
                      )}

                      {isLegalDest && !isCaptureDest && (
                        <span className="legal-dot" aria-hidden="true" />
                      )}
                      {isCaptureDest && (
                        <span className="capture-reticle" aria-hidden="true" />
                      )}
                    </button>
                  );
                }),
              )}
            </div>
          </div>

          <div className="axis-cols" aria-hidden="true">
            {COL_LABELS.map((label) => (
              <span key={label}>{label}</span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
