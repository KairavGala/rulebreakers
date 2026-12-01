import { useId } from 'react';
import type { PieceArchetype, PlayerId } from '../../engine/index.ts';

export type PieceWoodTone = 'maple' | 'walnut' | 'monochrome';

interface PieceGlyphProps {
  readonly archetype: PieceArchetype;
  readonly tone?: PieceWoodTone;
  readonly className?: string;
}

export function PieceGlyph({
  archetype,
  tone = 'monochrome',
  className = 'piece-svg',
}: PieceGlyphProps) {
  const uid = useId().replace(/:/g, '');
  const gradId = `wood-${tone}-${uid}`;
  const bandGradId = `band-${tone}-${uid}`;

  const isWood = tone !== 'monochrome';
  const fillBody = isWood ? `url(#${gradId})` : 'currentColor';
  const fillBand =
    tone === 'maple'
      ? `url(#${bandGradId})`
      : tone === 'walnut'
        ? '#8b5e3b'
        : 'rgba(19, 14, 10, 0.35)';
  const strokeOuter =
    tone === 'maple' ? '#3d2310' : tone === 'walnut' ? '#170b04' : 'currentColor';
  const detailStroke =
    tone === 'maple' ? '#4a2c16' : tone === 'walnut' ? '#d4a678' : '#1b130d';
  const highlightStroke =
    tone === 'maple'
      ? 'rgba(255, 250, 236, 0.6)'
      : tone === 'walnut'
        ? 'rgba(222, 182, 136, 0.42)'
        : 'none';
  const grainStroke =
    tone === 'maple' ? 'rgba(148, 102, 48, 0.28)' : 'rgba(182, 132, 82, 0.24)';

  const renderDefs = () => {
    if (!isWood) {
      return null;
    }
    if (tone === 'maple') {
      return (
        <defs>
          <linearGradient id={gradId} x1="18%" y1="8%" x2="86%" y2="96%">
            <stop offset="0%" stopColor="#fbf0d9" />
            <stop offset="46%" stopColor="#e3c58e" />
            <stop offset="100%" stopColor="#be9453" />
          </linearGradient>
          <linearGradient id={bandGradId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#b08244" />
            <stop offset="50%" stopColor="#d7b377" />
            <stop offset="100%" stopColor="#9c6f35" />
          </linearGradient>
        </defs>
      );
    }
    return (
      <defs>
        <linearGradient id={gradId} x1="16%" y1="8%" x2="88%" y2="96%">
          <stop offset="0%" stopColor="#7c5132" />
          <stop offset="48%" stopColor="#4c2e1b" />
          <stop offset="100%" stopColor="#261409" />
        </linearGradient>
      </defs>
    );
  };

  const renderBase = () => (
    <g>
      <ellipse cx="32" cy="57.5" rx="19" ry="3" fill="rgba(12, 6, 2, 0.34)" />
      <path
        d="M15 55.5 C15 51 18.5 49 21 47.5 H43 C45.5 49 49 51 49 55.5 Z"
        fill={fillBody}
        stroke={strokeOuter}
        strokeWidth="1.9"
        strokeLinejoin="round"
      />
      <rect
        x="20"
        y="44.5"
        width="24"
        height="3.2"
        rx="1.5"
        fill={fillBand}
        stroke={strokeOuter}
        strokeWidth="1.5"
      />
      {isWood && (
        <line
          x1="17.5"
          y1="53.5"
          x2="46.5"
          y2="53.5"
          stroke={detailStroke}
          strokeWidth="1.2"
          opacity="0.7"
        />
      )}
    </g>
  );

  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      {renderDefs()}

      {archetype === 'core' && (
        <g>
          {/* Staunton King Cross Finial */}
          <path
            d="M30 4.5 H34 V7.5 H37.5 V11 H34 V14.5 H30 V11 H26.5 V7.5 H30 Z"
            fill={fillBody}
            stroke={strokeOuter}
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
          <circle
            cx="32"
            cy="15.8"
            r="2.4"
            fill={fillBand}
            stroke={strokeOuter}
            strokeWidth="1.5"
          />
          {/* Imperial Crown Dome & Pedestal */}
          <path
            d="M21.5 27 C19.5 21 23 16.8 32 16.8 C41 16.8 44.5 21 42.5 27 L40 31.5 L42.5 44.5 H21.5 L24 31.5 Z"
            fill={fillBody}
            stroke={strokeOuter}
            strokeWidth="2"
            strokeLinejoin="round"
          />
          {/* Carved Crown Ribs & Collar Ring */}
          <path
            d="M28.5 18.2 C27.2 21.5 27.2 24.5 28 27 M35.5 18.2 C36.8 21.5 36.8 24.5 36 27"
            fill="none"
            stroke={detailStroke}
            strokeWidth="1.4"
            strokeLinecap="round"
          />
          <rect
            x="22"
            y="27"
            width="20"
            height="3.2"
            rx="1.5"
            fill={fillBand}
            stroke={strokeOuter}
            strokeWidth="1.5"
          />
          {isWood && (
            <>
              <path
                d="M27 34.5 Q32 36 37 34.5 M25.5 40 Q32 41.5 38.5 40"
                fill="none"
                stroke={grainStroke}
                strokeWidth="1.3"
                strokeLinecap="round"
              />
              <path
                d="M23 23.5 C23 19.5 26 18 30 17.8"
                fill="none"
                stroke={highlightStroke}
                strokeWidth="1.4"
                strokeLinecap="round"
              />
            </>
          )}
          {renderBase()}
        </g>
      )}

      {archetype === 'lancer' && (
        <g>
          {/* Staunton Bishop Finial Ball */}
          <circle
            cx="32"
            cy="9"
            r="3"
            fill={fillBody}
            stroke={strokeOuter}
            strokeWidth="1.7"
          />
          {/* Slender Sculpted Mitre & Waist */}
          <path
            d="M32 12 C24.5 16.5 22.5 23.5 25.5 29.5 L24.5 32.5 L22.5 44.5 H41.5 L39.5 32.5 L38.5 29.5 C41.5 23.5 39.5 16.5 32 12 Z"
            fill={fillBody}
            stroke={strokeOuter}
            strokeWidth="2"
            strokeLinejoin="round"
          />
          {/* Iconic Diagonal Mitre Cut */}
          <path
            d="M37.2 17.8 L28.2 25.4"
            fill="none"
            stroke={detailStroke}
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          {/* Collar Band */}
          <rect
            x="23.5"
            y="29.5"
            width="17"
            height="3"
            rx="1.4"
            fill={fillBand}
            stroke={strokeOuter}
            strokeWidth="1.5"
          />
          {isWood && (
            <>
              <path
                d="M27 36.5 Q32 38 37 36.5 M25.5 41 Q32 42.2 38.5 41"
                fill="none"
                stroke={grainStroke}
                strokeWidth="1.25"
                strokeLinecap="round"
              />
              <path
                d="M26.5 21 C26.5 17.5 28.5 15.2 31 13.8"
                fill="none"
                stroke={highlightStroke}
                strokeWidth="1.35"
                strokeLinecap="round"
              />
            </>
          )}
          {renderBase()}
        </g>
      )}

      {archetype === 'jumper' && (
        <g>
          {/* Traditional Staunton Horse-Head Profile (Facing Left) */}
          <path
            d="M26.5 11.5 L29.5 7.5 L32 11.2 L35.5 8.5 L36.5 13 C42.5 15.5 46.5 23 45.5 33.5 L42.5 44.5 H22 L23.5 38.5 C25 34.5 27.5 32 29 29.5 C26.5 29 22 30.5 19.5 32.5 L15.5 30.2 L14.5 26.8 L20.8 18.8 C22.5 16.5 24 13.8 26.5 11.5 Z"
            fill={fillBody}
            stroke={strokeOuter}
            strokeWidth="2"
            strokeLinejoin="round"
          />
          {/* Carved Horse Eye, Nostril Cut & Bridle Spine Details */}
          <circle cx="24.2" cy="19.8" r="1.65" fill={detailStroke} />
          <path
            d="M17.2 27.8 L20 26.2"
            fill="none"
            stroke={detailStroke}
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          {/* Carved Stepped Mane Crest Ridges */}
          <path
            d="M36.5 15.5 L41.2 17.2 L38.5 20 L43 22 L39.8 25 L43.8 27.5 L40.5 30.5 L43.5 33.5 L39.5 36.5"
            fill="none"
            stroke={detailStroke}
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {isWood && (
            <>
              <path
                d="M26.5 38.5 Q33 40 39.5 38.5 M28.5 33 Q33.5 34.5 38 33"
                fill="none"
                stroke={grainStroke}
                strokeWidth="1.25"
                strokeLinecap="round"
              />
              <path
                d="M17.5 25 L23 18.5"
                fill="none"
                stroke={highlightStroke}
                strokeWidth="1.3"
                strokeLinecap="round"
              />
            </>
          )}
          {renderBase()}
        </g>
      )}

      {archetype === 'guard' && (
        <g>
          {/* Compact Single-Tower Rook Sentinel */}
          <path
            d="M18.5 20 H24.5 V23.5 H29 V20 H35 V23.5 H39.5 V20 H45.5 V28.5 L42.5 31 V44.5 H21.5 V31 L18.5 28.5 Z"
            fill={fillBody}
            stroke={strokeOuter}
            strokeWidth="2"
            strokeLinejoin="round"
          />
          {/* Rampart Collar Molding & Vertical Sentinel Embrasure */}
          <line
            x1="19.5"
            y1="28.5"
            x2="44.5"
            y2="28.5"
            stroke={detailStroke}
            strokeWidth="1.6"
          />
          <rect
            x="30.2"
            y="33.5"
            width="3.6"
            height="8"
            rx="1.2"
            fill={detailStroke}
            opacity="0.82"
          />
          {isWood && (
            <>
              <path
                d="M23.5 35.5 H28 M36 35.5 H40.5 M23.5 40.5 H28 M36 40.5 H40.5"
                fill="none"
                stroke={grainStroke}
                strokeWidth="1.25"
                strokeLinecap="round"
              />
              <line
                x1="21"
                y1="21.5"
                x2="23"
                y2="21.5"
                stroke={highlightStroke}
                strokeWidth="1.3"
                strokeLinecap="round"
              />
            </>
          )}
          {renderBase()}
        </g>
      )}

      {archetype === 'strider' && (
        <g>
          {/* Tall Twin-Tower Architectural Rook (Communicates 1-2 Square Stride) */}
          {/* Left & Right Upper Watch-Turrets with Deep Embrasure Valley */}
          <path
            d="M16 10.5 H21.5 V13.5 H24 V10.5 H27.5 V19.5 H36.5 V10.5 H40 V13.5 H42.5 V10.5 H48 V21 L44 24.5 V44.5 H20 V24.5 L16 21 Z"
            fill={fillBody}
            stroke={strokeOuter}
            strokeWidth="2"
            strokeLinejoin="round"
          />
          {/* Upper Twin-Tower Gallery Lip */}
          <line
            x1="17"
            y1="21"
            x2="47"
            y2="21"
            stroke={detailStroke}
            strokeWidth="1.5"
          />
          {/* Two Prominent Horizontal Carved Bands Encircling the Body */}
          <rect
            x="19"
            y="28.5"
            width="26"
            height="3.4"
            rx="1"
            fill={fillBand}
            stroke={strokeOuter}
            strokeWidth="1.5"
          />
          <rect
            x="19"
            y="36.5"
            width="26"
            height="3.4"
            rx="1"
            fill={fillBand}
            stroke={strokeOuter}
            strokeWidth="1.5"
          />
          {/* Twin Turret Slits Reinforcing Dual-Step Motif */}
          <line
            x1="22"
            y1="15.2"
            x2="22"
            y2="18.2"
            stroke={detailStroke}
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <line
            x1="42"
            y1="15.2"
            x2="42"
            y2="18.2"
            stroke={detailStroke}
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          {isWood && (
            <path
              d="M22.5 26 H41.5 M22.5 34.2 H41.5 M22.5 42.2 H41.5"
              fill="none"
              stroke={grainStroke}
              strokeWidth="1.2"
              strokeLinecap="round"
            />
          )}
          {renderBase()}
        </g>
      )}
    </svg>
  );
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
  const tone: PieceWoodTone = owner === 'p1' ? 'maple' : 'walnut';

  return (
    <div className="piece-token" aria-hidden="true">
      <PieceGlyph archetype={effectiveArchetype} tone={tone} />
      {isModified && (
        <span
          className="piece-mod-seal"
          title={`Rule Modified (Base: ${baseArchetype} → ${effectiveArchetype})`}
        />
      )}
    </div>
  );
}
