import React from 'react';
import { calculatePitchY, calculateLedgerLines } from '../../engine/layout/geometry';
import { NoteheadType } from '../../types/score';
import { MUSIC_GLYPHS } from '../../utils/musicGlyphs';

interface Props {
  x: number;
  centerY: number;
  diatonicOffset: number;
  scale?: number;
  notehead?: NoteheadType;
  isPercussion?: boolean;
}

export function getPercussionPieceLabel(diatonicOffset: number, notehead?: NoteheadType): string {
  const nh = notehead || 'standard';
  if (nh === 'triangle') {
    if (diatonicOffset >= 4) return 'Triangle';
    if (diatonicOffset >= 1) return 'Cowbell';
    if (diatonicOffset >= -2) return 'Woodblock';
    return 'Tambourine';
  }
  if (nh === 'diamond') {
    if (diatonicOffset >= 3) return 'Ride Bell';
    return 'Cymbal Bell';
  }
  if (nh === 'circle-x') {
    if (diatonicOffset >= 6) return 'Crash Cymbal';
    return 'Open Hi-Hat';
  }
  if (nh === 'x') {
    if (diatonicOffset <= -4) return 'Pedal Hi-Hat';
    if (diatonicOffset === 0 || diatonicOffset === 1) return 'Side Stick';
    if (diatonicOffset === 4) return 'Ride Cymbal';
    if (diatonicOffset >= 6) return 'Crash Cymbal';
    return 'Closed Hi-Hat';
  }
  if (diatonicOffset <= -4) return 'Kick (Bass)';
  if (diatonicOffset === -3 || diatonicOffset === -2) return 'Floor Tom';
  if (diatonicOffset === -1) return 'Mid Tom';
  if (diatonicOffset === 0 || diatonicOffset === 1) return 'Snare';
  if (diatonicOffset >= 2) return 'High Tom';
  return 'Percussion';
}

export const GhostNoteSvg: React.FC<Props> = ({
  x,
  centerY,
  diatonicOffset,
  scale = 1.0,
  notehead = 'standard',
  isPercussion = false,
}) => {
  const y = calculatePitchY(centerY, diatonicOffset, scale);
  const ledgers = calculateLedgerLines(diatonicOffset);
  const noteheadCenterX = 7 * scale;
  const drumLabel = isPercussion ? getPercussionPieceLabel(diatonicOffset, notehead) : null;

  return (
    <g transform={`translate(${x}, 0)`} className="pointer-events-none opacity-65">
      {ledgers.map((lStep) => (
        <line
          key={lStep}
          x1={noteheadCenterX - 11 * scale}
          y1={calculatePitchY(centerY, lStep, scale)}
          x2={noteheadCenterX + 11 * scale}
          y2={calculatePitchY(centerY, lStep, scale)}
          stroke="#2563eb"
          strokeWidth={1.4 * scale}
        />
      ))}
      {notehead === 'diamond' ? (
        <path
          d={MUSIC_GLYPHS.noteheadDiamondBlack}
          transform={`translate(${noteheadCenterX}, ${y}) scale(${scale})`}
          fill="#2563eb"
        />
      ) : notehead === 'x' ? (
        <path
          d={MUSIC_GLYPHS.noteheadXBlack}
          transform={`translate(${noteheadCenterX}, ${y}) scale(${scale})`}
          fill="none"
          stroke="#2563eb"
          strokeWidth={2.0}
          strokeLinecap="round"
        />
      ) : notehead === 'circle-x' ? (
        <g transform={`translate(${noteheadCenterX}, ${y}) scale(${scale})`}>
          <circle cx={0} cy={0} r={5.4} fill="none" stroke="#2563eb" strokeWidth={1.5} />
          <path d={MUSIC_GLYPHS.noteheadCircleX} fill="none" stroke="#2563eb" strokeWidth={1.7} strokeLinecap="round" />
        </g>
      ) : notehead === 'triangle' ? (
        <path
          d={MUSIC_GLYPHS.noteheadTriangle}
          transform={`translate(${noteheadCenterX}, ${y}) scale(${scale})`}
          fill="#2563eb"
        />
      ) : notehead === 'slash' ? (
        <path
          d={MUSIC_GLYPHS.noteheadSlash}
          transform={`translate(${noteheadCenterX}, ${y}) scale(${scale})`}
          fill="#2563eb"
        />
      ) : notehead === 'square' ? (
        <path
          d={MUSIC_GLYPHS.noteheadSquare}
          transform={`translate(${noteheadCenterX}, ${y}) scale(${scale})`}
          fill="#2563eb"
        />
      ) : notehead === 'chant' ? (
        <path
          d={MUSIC_GLYPHS.noteheadChantBlack}
          transform={`translate(${noteheadCenterX}, ${y}) scale(${scale})`}
          fill="#2563eb"
        />
      ) : (
        <ellipse
          cx={noteheadCenterX}
          cy={y}
          rx={6.2 * scale}
          ry={4.2 * scale}
          transform={`rotate(-20, ${noteheadCenterX}, ${y})`}
          fill="#2563eb"
        />
      )}
      {drumLabel && (
        <g transform={`translate(${noteheadCenterX + 12 * scale}, ${y - 6 * scale})`} data-testid="percussion-ghost-label">
          <rect
            x={0}
            y={-9 * scale}
            width={Math.max(46, drumLabel.length * 6.2 + 10) * scale}
            height={16 * scale}
            rx={4 * scale}
            fill="#1e3a8a"
            fillOpacity={0.9}
          />
          <text
            x={5 * scale}
            y={2.5 * scale}
            fontSize={`${9.5 * scale}px`}
            fontFamily="ui-sans-serif, system-ui, sans-serif"
            fontWeight="600"
            fill="#ffffff"
          >
            {drumLabel}
          </text>
        </g>
      )}
    </g>
  );
};
