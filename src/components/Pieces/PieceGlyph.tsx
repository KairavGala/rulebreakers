import type { PieceArchetype, PlayerId } from '../../engine/index.ts';

interface PieceGlyphProps {
  readonly archetype: PieceArchetype;
  readonly className?: string;
}

export function PieceGlyph({ archetype, className = 'piece-svg' }: PieceGlyphProps) {
  switch (archetype) {
    case 'core':
      return (
        <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
          <polygon
            points="16,2 20,10 28,8 22,16 28,24 20,22 16,30 12,22 4,24 10,16 4,8 12,10"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <circle cx="16" cy="16" r="4" fill="currentColor" />
        </svg>
      );

    case 'strider':
      return (
        <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
          <path
            d="M16 4 L22 11 H18 V21 H22 L16 28 L10 21 H14 V11 H10 Z"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <line x1="6" y1="16" x2="26" y2="16" stroke="currentColor" strokeWidth="2" />
        </svg>
      );

    case 'lancer':
      return (
        <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
          <polygon
            points="16,3 20,12 29,16 20,20 16,29 12,20 3,16 12,12"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <line x1="7" y1="7" x2="25" y2="25" stroke="currentColor" strokeWidth="1.8" />
          <line x1="25" y1="7" x2="7" y2="25" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      );

    case 'jumper':
      return (
        <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
          <path
            d="M9 26 V13 L19 6 L24 12 L16 17 V26 Z"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <circle cx="19" cy="10" r="1.8" fill="currentColor" />
        </svg>
      );

    case 'guard':
      return (
        <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
          <rect
            x="6"
            y="6"
            width="20"
            height="20"
            rx="3"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          />
          <path
            d="M16 10 V22 M10 16 H22"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </svg>
      );
  }
}

interface PieceTokenProps {
  readonly owner: PlayerId;
  readonly baseArchetype: PieceArchetype;
  readonly effectiveArchetype: PieceArchetype;
  readonly isModified: boolean;
}

export function PieceToken({
  owner,
  baseArchetype,
  effectiveArchetype,
  isModified,
}: PieceTokenProps) {
  const frameClasses = [
    'piece-frame',
    owner === 'p1' ? 'piece-frame--p1' : 'piece-frame--p2',
    isModified ? 'piece-frame--modified' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="piece-token" aria-hidden="true">
      <div className={frameClasses}>
        <PieceGlyph archetype={effectiveArchetype} />
      </div>
      <span
        className={`piece-owner-pip ${owner === 'p1' ? 'piece-owner-pip--p1' : 'piece-owner-pip--p2'}`}
      >
        {owner.toUpperCase()}
      </span>
      {isModified && (
        <span className="piece-mod-badge" title={`Base: ${baseArchetype}`}>
          {effectiveArchetype.slice(0, 3).toUpperCase()}
        </span>
      )}
    </div>
  );
}
