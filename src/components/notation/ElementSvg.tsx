import React from 'react';
import { MusicElement, ClefType, TempoBaseDuration, ScoreFontsConfig, MusicNotationFont } from '../../types/score';

import {
  calculatePitchY,
  calculateLedgerLines,
  STAFF_HEIGHT,
  getEffectiveStemDirection,
  getNoteStemLength,
  KEY_SIGNATURE_OFFSETS,
  getBarlineLayout,
} from '../../engine/layout/geometry';
import {
  REST_GLYPHS,
  MUSIC_GLYPHS,
  SMUFL_GLYPHS,
  SMUFL_REST_BY_DURATION,
  toSmuflTimeDigits,
  getSmuflFontFamily,
} from '../../utils/musicGlyphs';

export { getEffectiveStemDirection };

interface Props {
  element: MusicElement;
  x?: number;
  centerY?: number;
  clef?: ClefType;
  width?: number;
  scale?: number;
  fonts?: ScoreFontsConfig;
  beamInfo?: {
    isBeamed: boolean;
    stemDirection: 'up' | 'down';
    stemTipY: number;
  };
  isSelected?: boolean;
  voice?: 'voice-1' | 'voice-2';
  noteheadShift?: number;
  hasResolvedTie?: boolean;
  isPageView?: boolean;
  isFlushRightBar?: boolean;
  textYOffset?: number;
  musicFont?: MusicNotationFont;
}

export const ElementSvg: React.FC<Props> = ({
  element,
  x = 0,
  centerY = 50,
  clef = 'treble',
  width,
  scale = 1.0,
  fonts,
  beamInfo,
  isSelected = false,
  voice,
  noteheadShift = 0,
  hasResolvedTie = false,
  isPageView = false,
  isFlushRightBar = false,
  textYOffset = 0,
  musicFont,
}) => {
  const smuflFamily = getSmuflFontFamily(musicFont);

  if (element.type === 'note') {
    const isHollow = element.duration <= 2;
    const isWhole = element.duration === 1;
    const voiceScale = voice === 'voice-2' ? 0.7 : 1.0;
    const noteheadScale = scale * voiceScale;
    const shiftX = noteheadShift || 0;

    const offsets = element.pitches.map((p) => p.diatonicOffset);
    const minOffset = offsets.length > 0 ? Math.min(...offsets) : 0;
    const maxOffset = offsets.length > 0 ? Math.max(...offsets) : 0;
    const topPitchY = calculatePitchY(centerY, maxOffset, scale);
    const bottomPitchY = calculatePitchY(centerY, minOffset, scale);

    const isDown = beamInfo?.isBeamed
      ? beamInfo.stemDirection === 'down'
      : getEffectiveStemDirection(element, voice) === 'down';

    // Calculate vertical positions for articulations
    const articDir = isDown ? -1 : 1;
    let articOffset = isDown ? topPitchY - 10 * noteheadScale : bottomPitchY + 10 * noteheadScale;

    const staccatoY = articOffset;
    if (element.staccato) articOffset += articDir * 6 * noteheadScale;

    const tenutoY = articOffset;
    if (element.tenuto) articOffset += articDir * 6 * noteheadScale;

    const accentY = articOffset;
    if (element.accent) articOffset += articDir * 6 * noteheadScale;

    const marcatoY = articOffset;
    if (element.marcato) articOffset += articDir * 6 * noteheadScale;

    const staccatissimoY = articOffset;
    if (element.staccatissimo) articOffset += articDir * 6 * noteheadScale;

    // Staff-top elevated elements (fermata, ornaments)
    let elevatedY = Math.min(centerY - 28 * scale, (isDown ? topPitchY : topPitchY - 28 * scale) - 8 * scale);

    const ornamentY = elevatedY;
    if (element.ornament) elevatedY -= 14 * scale;

    const fermataY = elevatedY;

    // Fingering positioning (above staff, stem, articulations, ornaments/fermata)
    const pitchFingerings = [...element.pitches]
      .sort((a, b) => a.diatonicOffset - b.diatonicOffset)
      .map((p) => p.fingering?.trim())
      .filter((f): f is string => Boolean(f));
    const fingeringLines =
      pitchFingerings.length > 0
        ? pitchFingerings
        : element.fingering?.trim()
        ? [element.fingering.trim()]
        : [];
    const hasUpStem =
      !isWhole && element.stemDirection !== 'none' && !isDown && element.pitches.length > 0;
    const noteTopEdgeY = hasUpStem
      ? beamInfo?.isBeamed
        ? beamInfo.stemTipY
        : topPitchY - getNoteStemLength(element.duration, voice, noteheadScale)
      : topPitchY - 6 * noteheadScale;
    const hasAboveArtic =
      isDown &&
      Boolean(
        element.staccato ||
          element.tenuto ||
          element.accent ||
          element.marcato ||
          element.staccatissimo
      );
    const fingeringGap = hasUpStem ? Math.max(7, 8 * scale) : Math.max(9, 10 * scale);
    const fingeringBaseY = Math.min(
      centerY - 26 * scale,
      noteTopEdgeY - fingeringGap,
      hasAboveArtic ? articOffset - 6 * noteheadScale : Infinity,
      element.ornament || element.fermata ? elevatedY - 10 * scale : Infinity
    );

    // Tie & Slur coordinates
    const tieY = bottomPitchY + 8 * noteheadScale;
    const slurY = isDown ? topPitchY - 4.5 * scale : bottomPitchY + 4.5 * scale;
    const noteheadCenterX = 7 * scale + shiftX;
    const noteheadRx = (isWhole ? 7.5 : 6.2) * noteheadScale;
    const ledgerX1 = -4 * scale + shiftX;
    const ledgerX2 = 18 * scale + shiftX;
    const accidentalX = -10 * scale + shiftX;

    return (
      <g transform={`translate(${x}, 0)`} data-testid="note-element">
        {element.pitches.map((pitch, idx) => {
          const y = calculatePitchY(centerY, pitch.diatonicOffset, scale);
          const ledgers = calculateLedgerLines(pitch.diatonicOffset);

          return (
            <g key={idx}>
              {/* Ledger lines */}
              {ledgers.map((lStep) => (
                <line
                  key={lStep}
                  x1={ledgerX1}
                  y1={calculatePitchY(centerY, lStep, scale)}
                  x2={ledgerX2}
                  y2={calculatePitchY(centerY, lStep, scale)}
                  stroke="#334155"
                  strokeWidth={1.5 * voiceScale}
                />
              ))}

              {/* Accidental */}
              {pitch.accidental === 'sharp' && (
                smuflFamily ? (
                  <text
                    x={accidentalX}
                    y={y}
                    fontFamily={smuflFamily}
                    fontSize={`${Math.round(40 * noteheadScale)}px`}
                    fill="#0f172a"
                  >
                    {SMUFL_GLYPHS.sharp}
                  </text>
                ) : (
                  <text x={accidentalX} y={y + 5 * noteheadScale} fontSize={`${Math.round(14 * noteheadScale)}px`} fill="#0f172a">
                    ♯
                  </text>
                )
              )}
              {pitch.accidental === 'flat' && (
                smuflFamily ? (
                  <text
                    x={accidentalX}
                    y={y}
                    fontFamily={smuflFamily}
                    fontSize={`${Math.round(40 * noteheadScale)}px`}
                    fill="#0f172a"
                  >
                    {SMUFL_GLYPHS.flat}
                  </text>
                ) : (
                  <text x={accidentalX} y={y + 4 * noteheadScale} fontSize={`${Math.round(14 * noteheadScale)}px`} fill="#0f172a">
                    ♭
                  </text>
                )
              )}
              {pitch.accidental === 'natural' && (
                smuflFamily ? (
                  <text
                    x={accidentalX}
                    y={y}
                    fontFamily={smuflFamily}
                    fontSize={`${Math.round(40 * noteheadScale)}px`}
                    fill="#0f172a"
                  >
                    {SMUFL_GLYPHS.natural}
                  </text>
                ) : (
                  <text x={accidentalX} y={y + 5 * noteheadScale} fontSize={`${Math.round(14 * noteheadScale)}px`} fill="#0f172a">
                    ♮
                  </text>
                )
              )}
              {pitch.accidental === 'double-sharp' && (
                <text
                  x={accidentalX}
                  y={smuflFamily ? y : y + 5 * noteheadScale}
                  fontFamily={smuflFamily || undefined}
                  fontSize={`${Math.round((smuflFamily ? 40 : 14) * noteheadScale)}px`}
                  fill="#0f172a"
                >
                  {smuflFamily ? SMUFL_GLYPHS.doubleSharp : '𝄪'}
                </text>
              )}
              {pitch.accidental === 'double-flat' && (
                <text
                  x={accidentalX}
                  y={smuflFamily ? y : y + 4 * noteheadScale}
                  fontFamily={smuflFamily || undefined}
                  fontSize={`${Math.round((smuflFamily ? 40 : 14) * noteheadScale)}px`}
                  fill="#0f172a"
                >
                  {smuflFamily ? SMUFL_GLYPHS.doubleFlat : '𝄫'}
                </text>
              )}

              {/* Notehead (per-pitch override falls back to note-level notehead) */}
              {(() => {
                const effHead = pitch.notehead ?? element.notehead ?? 'standard';
                if (effHead === 'diamond') {
                  const isArtificialHarmonicDiamond =
                    element.pitches.length >= 2 &&
                    element.pitches.some((p) => (p.notehead ?? element.notehead ?? 'standard') === 'standard');
                  const renderHollowDiamond = isHollow || isArtificialHarmonicDiamond;
                  return (
                    <path
                      d={MUSIC_GLYPHS.noteheadDiamondBlack}
                      transform={`translate(${noteheadCenterX}, ${y}) scale(${voiceScale})`}
                      fill={isArtificialHarmonicDiamond ? '#ffffff' : isHollow ? 'none' : '#0f172a'}
                      stroke="#0f172a"
                      strokeWidth={renderHollowDiamond ? 1.8 * voiceScale : 1.2 * voiceScale}
                      data-testid="notehead-diamond"
                    />
                  );
                }
                if (effHead === 'x') {
                  return (
                    <path
                      d={MUSIC_GLYPHS.noteheadXBlack}
                      transform={`translate(${noteheadCenterX}, ${y}) scale(${voiceScale})`}
                      fill="none"
                      stroke="#0f172a"
                      strokeWidth={isHollow ? 1.6 * voiceScale : 2.0 * voiceScale}
                      strokeLinecap="round"
                      data-testid="notehead-x"
                    />
                  );
                }
                if (effHead === 'circle-x') {
                  return (
                    <g transform={`translate(${noteheadCenterX}, ${y}) scale(${voiceScale})`} data-testid="notehead-circle-x">
                      <circle cx={0} cy={0} r={5.4} fill="none" stroke="#0f172a" strokeWidth={1.5} />
                      <path
                        d={MUSIC_GLYPHS.noteheadCircleX}
                        fill="none"
                        stroke="#0f172a"
                        strokeWidth={1.7}
                        strokeLinecap="round"
                      />
                    </g>
                  );
                }
                if (effHead === 'triangle') {
                  return (
                    <path
                      d={MUSIC_GLYPHS.noteheadTriangle}
                      transform={`translate(${noteheadCenterX}, ${y}) scale(${voiceScale})`}
                      fill={isHollow ? 'none' : '#0f172a'}
                      stroke="#0f172a"
                      strokeWidth={isHollow ? 1.7 * voiceScale : 1.1 * voiceScale}
                      strokeLinejoin="round"
                      data-testid="notehead-triangle"
                    />
                  );
                }
                if (effHead === 'slash') {
                  return (
                    <path
                      d={MUSIC_GLYPHS.noteheadSlash}
                      transform={`translate(${noteheadCenterX}, ${y}) scale(${voiceScale})`}
                      fill={isHollow ? 'none' : '#0f172a'}
                      stroke="#0f172a"
                      strokeWidth={isHollow ? 1.6 * voiceScale : 1.0 * voiceScale}
                      strokeLinejoin="round"
                      data-testid="notehead-slash"
                    />
                  );
                }
                if (effHead === 'square') {
                  return (
                    <path
                      d={MUSIC_GLYPHS.noteheadSquare}
                      transform={`translate(${noteheadCenterX}, ${y}) scale(${voiceScale})`}
                      fill={isHollow ? 'none' : '#0f172a'}
                      stroke="#0f172a"
                      strokeWidth={isHollow ? 1.7 * voiceScale : 1.0 * voiceScale}
                      data-testid="notehead-square"
                    />
                  );
                }
                if (effHead === 'chant') {
                  return (
                    <path
                      d={MUSIC_GLYPHS.noteheadChantBlack}
                      transform={`translate(${noteheadCenterX}, ${y}) scale(${voiceScale})`}
                      fill={isHollow ? 'none' : '#0f172a'}
                      stroke="#0f172a"
                      strokeWidth={isHollow ? 1.8 * voiceScale : 1.2 * voiceScale}
                      data-testid="notehead-chant"
                    />
                  );
                }
                if (smuflFamily) {
                  const headGlyph = isWhole
                    ? SMUFL_GLYPHS.noteheadWhole
                    : isHollow
                    ? SMUFL_GLYPHS.noteheadHalf
                    : SMUFL_GLYPHS.noteheadBlack;
                  return (
                    <text
                      x={noteheadCenterX - 5.6 * noteheadScale}
                      y={y}
                      fontFamily={smuflFamily}
                      fontSize={`${40 * noteheadScale}px`}
                      fill="#0f172a"
                      data-testid="notehead-standard"
                    >
                      {headGlyph}
                    </text>
                  );
                }
                return (
                  <ellipse
                    cx={noteheadCenterX}
                    cy={y}
                    rx={noteheadRx}
                    ry={4.2 * noteheadScale}
                    transform={`rotate(-20, ${noteheadCenterX}, ${y})`}
                    fill={isHollow ? 'none' : '#0f172a'}
                    stroke="#0f172a"
                    strokeWidth={isHollow ? 1.8 * voiceScale : 0}
                    data-testid="notehead-standard"
                  />
                );
              })()}
            </g>
          );
        })}

        {/* Augmentation dots */}
        {element.dots > 0 &&
          element.pitches.map((pitch, pIdx) => {
            const y = calculatePitchY(centerY, pitch.diatonicOffset, scale);
            const dotStartX = 18 * scale + shiftX;
            return Array.from({ length: element.dots }).map((_, dotIdx) => (
              <circle
                key={`dot-${pIdx}-${dotIdx}`}
                cx={dotStartX + dotIdx * 5 * voiceScale}
                cy={y}
                r={2 * voiceScale}
                fill="#0f172a"
              />
            ));
          })}

        {/* Stem (if not whole note and stemDirection !== 'none') */}
        {!isWhole && element.stemDirection !== 'none' && element.pitches.length > 0 && (() => {
          const xPos = (isDown ? 1.5 : 12.5) * scale + shiftX;
          const y1 = isDown ? topPitchY : bottomPitchY;
          const stemLen = getNoteStemLength(element.duration, voice, noteheadScale);
          const y2 = beamInfo?.isBeamed
            ? beamInfo.stemTipY
            : isDown
            ? bottomPitchY + stemLen
            : topPitchY - stemLen;

          return (
            <line
              x1={xPos}
              y1={y1}
              x2={xPos}
              y2={y2}
              stroke="#0f172a"
              strokeWidth={1.6 * voiceScale}
            />
          );
        })()}

        {/* Flags for 8th, 16th, 32nd, 64th, 128th, 256th notes (suppressed when beamed or stemless) */}
        {!beamInfo?.isBeamed && element.stemDirection !== 'none' && element.duration >= 8 && element.pitches.length > 0 && (() => {
          const xPos = (isDown ? 1.5 : 12.5) * scale + shiftX;
          const stemLen = getNoteStemLength(element.duration, voice, noteheadScale);
          const yTip = isDown ? bottomPitchY + stemLen : topPitchY - stemLen;
          const flagCount = Math.round(Math.log2(element.duration)) - 2;

          return Array.from({ length: flagCount }).map((_, fIdx) => {
            const flagY = isDown ? yTip - fIdx * 5 * noteheadScale : yTip + fIdx * 5 * noteheadScale;
            const pathD = isDown
              ? `M ${xPos} ${flagY} C ${xPos + 6 * voiceScale} ${flagY - 4 * noteheadScale}, ${xPos + 8 * voiceScale} ${flagY - 10 * noteheadScale}, ${xPos + 9 * voiceScale} ${flagY - 14 * noteheadScale}`
              : `M ${xPos} ${flagY} C ${xPos + 6 * voiceScale} ${flagY + 4 * noteheadScale}, ${xPos + 8 * voiceScale} ${flagY + 10 * noteheadScale}, ${xPos + 9 * voiceScale} ${flagY + 14 * noteheadScale}`;

            return (
              <path
                key={`flag-${fIdx}`}
                d={pathD}
                fill="none"
                stroke="#0f172a"
                strokeWidth={1.8 * voiceScale}
                strokeLinecap="round"
                data-testid="note-flag"
              />
            );
          });
        })()}

        {/* Single-note Tremolo strokes (1, 2, or 3 angled bars across stem or above/below whole note) */}
        {element.tremolo && !element.tremolo.targetNoteId && element.pitches.length > 0 && (() => {
          const strokes = element.tremolo.strokes;
          const hasStem = !isWhole && element.stemDirection !== 'none';
          const halfW = 5.5 * noteheadScale;
          const tiltY = 2.4 * noteheadScale;
          const spacing = 4.6 * noteheadScale;

          let centerBarX: number;
          let centerBarY: number;

          if (hasStem) {
            centerBarX = (isDown ? 1.5 : 12.5) * scale + shiftX;
            const stemLen = getNoteStemLength(element.duration, voice, noteheadScale);
            const yTip = beamInfo?.isBeamed
              ? beamInfo.stemTipY
              : isDown
              ? bottomPitchY + stemLen
              : topPitchY - stemLen;
            const yAnchor = isDown ? bottomPitchY : topPitchY;
            centerBarY = (yAnchor + yTip) / 2;
          } else {
            centerBarX = noteheadCenterX;
            centerBarY = topPitchY - 12 * noteheadScale;
          }

          const startOffset = -((strokes - 1) * spacing) / 2;

          return (
            <g data-testid="tremolo-single" data-strokes={strokes}>
              {Array.from({ length: strokes }).map((_, sIdx) => {
                const barY = centerBarY + startOffset + sIdx * spacing;
                return (
                  <line
                    key={`trem-${sIdx}`}
                    x1={centerBarX - halfW}
                    y1={barY + tiltY}
                    x2={centerBarX + halfW}
                    y2={barY - tiltY}
                    stroke="#0f172a"
                    strokeWidth={2.5 * noteheadScale}
                    strokeLinecap="butt"
                    data-testid="tremolo-stroke"
                  />
                );
              })}
            </g>
          );
        })()}

        {/* Articulations: Staccato dot */}
        {element.staccato && (
          <circle cx={noteheadCenterX} cy={staccatoY} r={2 * voiceScale} fill="#0f172a" data-testid="staccato-dot" data-y={staccatoY} />
        )}

        {/* Articulations: Tenuto line */}
        {element.tenuto && (
          <line
            x1={2 * scale + shiftX}
            y1={tenutoY}
            x2={12 * scale + shiftX}
            y2={tenutoY}
            stroke="#0f172a"
            strokeWidth={1.8 * voiceScale}
            strokeLinecap="round"
            data-testid="tenuto-line"
            data-y={tenutoY}
          />
        )}

        {/* Articulations: Accent mark (>) */}
        {element.accent && (
          <path
            d={MUSIC_GLYPHS.accent}
            transform={`translate(${noteheadCenterX - 7 * noteheadScale}, ${accentY}) scale(${noteheadScale})`}
            fill="none"
            stroke="#0f172a"
            strokeWidth={1.8}
            strokeLinecap="round"
            strokeLinejoin="round"
            data-testid="accent-mark"
            data-y={accentY}
          />
        )}

        {/* Articulations: Marcato mark (^) */}
        {element.marcato && (
          <path
            d={MUSIC_GLYPHS.marcato}
            transform={`translate(${shiftX}, ${marcatoY}) scale(${voiceScale})`}
            fill="none"
            stroke="#0f172a"
            strokeWidth={1.8}
            strokeLinecap="round"
            strokeLinejoin="round"
            data-testid="marcato-mark"
            data-y={marcatoY}
          />
        )}

        {/* Articulations: Staccatissimo wedge */}
        {element.staccatissimo && (
          <path
            d={MUSIC_GLYPHS.staccatissimo}
            transform={`translate(${shiftX}, ${staccatissimoY - 3}) scale(${voiceScale})`}
            fill="#0f172a"
            data-testid="staccatissimo-mark"
            data-y={staccatissimoY}
          />
        )}

        {/* Holds & Pauses: Fermata */}
        {element.fermata && (
          <path
            d={MUSIC_GLYPHS.fermata}
            transform={`translate(0, ${fermataY})`}
            fill="none"
            stroke="#0f172a"
            strokeWidth="1.8"
            strokeLinecap="round"
            data-testid="fermata-mark"
            data-y={fermataY}
          />
        )}

        {/* Melodic Ornaments: Trill */}
        {element.ornament === 'trill' && (
          <path
            d={MUSIC_GLYPHS.trill}
            transform={`translate(0, ${ornamentY})`}
            fill="none"
            stroke="#0f172a"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            data-testid="ornament-trill"
            data-y={ornamentY}
          />
        )}

        {/* Melodic Ornaments: Mordent */}
        {element.ornament === 'mordent' && (
          <path
            d={MUSIC_GLYPHS.mordent}
            transform={`translate(0, ${ornamentY})`}
            fill="none"
            stroke="#0f172a"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            data-testid="ornament-mordent"
            data-y={ornamentY}
          />
        )}

        {/* Melodic Ornaments: Turn */}
        {element.ornament === 'turn' && (
          <path
            d={MUSIC_GLYPHS.turn}
            transform={`translate(0, ${ornamentY})`}
            fill="none"
            stroke="#0f172a"
            strokeWidth="1.8"
            strokeLinecap="round"
            data-testid="ornament-turn"
            data-y={ornamentY}
          />
        )}

        {/* Per-note / Per-pitch Fingerings */}
        {fingeringLines.map((finger, fIdx) => {
          const fY = fingeringBaseY - fIdx * 11 * noteheadScale;
          return (
            <text
              key={`fingering-${fIdx}`}
              x={noteheadCenterX}
              y={fY}
              fontSize={`${Math.round(11 * noteheadScale)}px`}
              fontWeight="700"
              fontFamily="'Times New Roman', Times, serif"
              style={{ fontVariantNumeric: 'lining-nums' }}
              textAnchor="middle"
              fill="#0f172a"
              data-testid="note-fingering"
              data-y={fY}
            >
              {finger}
            </text>
          );
        })}

        {/* Tie Out Curve (fallback when not resolved as a spanner) */}
        {element.tieOut && !hasResolvedTie && (
          <path
            d={`M 14 ${tieY} C 20 ${tieY + 7 * scale}, 30 ${tieY + 7 * scale}, 36 ${tieY}`}
            fill="none"
            stroke="#0f172a"
            strokeWidth="1.8"
            data-testid="tie-curve"
          />
        )}

        {/* Slur Out Curve (legacy single-note fallback) */}
        {element.slurOut && !element.slur && (
          <path
            d={
              isDown
                ? `M ${7 * scale + shiftX} ${slurY} C ${16 * scale + shiftX} ${slurY - 14 * scale}, ${26 * scale + shiftX} ${slurY - 14 * scale}, ${34 * scale + shiftX} ${slurY}`
                : `M ${7 * scale + shiftX} ${slurY} C ${16 * scale + shiftX} ${slurY + 14 * scale}, ${26 * scale + shiftX} ${slurY + 14 * scale}, ${34 * scale + shiftX} ${slurY}`
            }
            fill="none"
            stroke="#0f172a"
            strokeWidth="1.8"
            data-testid="slur-curve"
          />
        )}

        {/* Glissando Out Preview (single-note entry preview) */}
        {element.glissandoOut && !element.glissando && (
          <path
            d={`M ${12 * scale + shiftX} ${bottomPitchY} L ${28 * scale + shiftX} ${bottomPitchY - 10 * scale}`}
            fill="none"
            stroke="#0f172a"
            strokeWidth={1.5 * scale}
            strokeDasharray="2,2"
            data-testid="glissando-preview"
          />
        )}
      </g>
    );
  }

  if (element.type === 'rest') {
    const isWholeRest = element.duration === 1;
    const isHalfRest = element.duration === 2;
    const voiceScale = voice === 'voice-2' ? 0.7 : 1.0;
    const restScale = scale * voiceScale;

    const restPath = REST_GLYPHS[element.duration] || MUSIC_GLYPHS.quarterRest;
    const voiceOffset = voice === 'voice-1' ? -6 * scale : voice === 'voice-2' ? 6 * scale : 0;
    const yOffset = centerY - 40 + voiceOffset;

    return (
      <g transform={`translate(${x}, 0)`} data-testid="rest-element">
        {isWholeRest && (
          <rect
            x={4}
            y={centerY - 10 * scale + voiceOffset}
            width={Math.round(12 * restScale)}
            height={Math.round(6 * restScale)}
            fill="#0f172a"
          />
        )}
        {isHalfRest && (
          <rect
            x={4}
            y={centerY - 6 * scale + voiceOffset}
            width={Math.round(12 * restScale)}
            height={Math.round(6 * restScale)}
            fill="#0f172a"
          />
        )}
        {!isWholeRest && !isHalfRest && (
          smuflFamily ? (
            <text
              x={3 * scale}
              y={centerY + voiceOffset}
              fontFamily={smuflFamily}
              fontSize={`${40 * restScale}px`}
              fill="#0f172a"
              data-testid={`rest-${element.duration}`}
            >
              {SMUFL_REST_BY_DURATION[element.duration] || SMUFL_GLYPHS.restQuarter}
            </text>
          ) : (
            <path
              d={restPath}
              transform={
                voice === 'voice-2'
                  ? `translate(0, ${yOffset}) scale(0.7)`
                  : yOffset !== 0
                  ? `translate(0, ${yOffset})`
                  : undefined
              }
              fill="#0f172a"
              data-testid={`rest-${element.duration}`}
            />
          )
        )}
        {element.dots > 0 &&
          Array.from({ length: element.dots }).map((_, dotIdx) => (
            <circle
              key={`rest-dot-${dotIdx}`}
              cx={20 + dotIdx * 5 * voiceScale}
              cy={centerY - 5 * scale + voiceOffset}
              r={2 * voiceScale}
              fill="#0f172a"
            />
          ))}
        {element.fermata && (
          <path
            d={MUSIC_GLYPHS.fermata}
            transform={`translate(3, ${centerY - 28 * scale}) scale(${voiceScale})`}
            fill="none"
            stroke="#0f172a"
            strokeWidth={1.8}
            strokeLinecap="round"
            data-testid="fermata-mark"
            data-y={centerY - 28}
          />
        )}
      </g>
    );
  }

  if (element.type === 'bar') {
    const topY = centerY - (STAFF_HEIGHT * scale) / 2;
    const bottomY = centerY + (STAFF_HEIGHT * scale) / 2;
    const dotTopY = centerY - 5 * scale;
    const dotBottomY = centerY + 5 * scale;
    const barType = element.barType || 'single';
    const flushRight = barType === 'final' ? isPageView : isFlushRightBar;
    const layout = getBarlineLayout(barType, 0, width, scale, flushRight);

    const testId =
      barType === 'repeat-start'
        ? 'bar-repeat-start'
        : barType === 'repeat-end'
        ? 'bar-repeat-end'
        : barType === 'repeat-both'
        ? 'bar-repeat-both'
        : barType === 'final'
        ? 'bar-final'
        : barType === 'double'
        ? 'bar-double'
        : undefined;

    const content = (
      <>
        {layout.dots.map((dotX, dIdx) => (
          <React.Fragment key={`dot-col-${dIdx}`}>
            <circle cx={dotX} cy={dotTopY} r={layout.dotRadius} fill="#0f172a" data-testid="repeat-dot" />
            <circle cx={dotX} cy={dotBottomY} r={layout.dotRadius} fill="#0f172a" data-testid="repeat-dot" />
          </React.Fragment>
        ))}
        {layout.lines.map((ln, lIdx) => (
          <line
            key={`bar-line-${lIdx}`}
            x1={ln.x}
            y1={topY}
            x2={ln.x}
            y2={bottomY}
            stroke="#0f172a"
            strokeWidth={ln.strokeWidth}
          />
        ))}
      </>
    );

    return (
      <g transform={`translate(${x}, 0)`} data-testid="bar-element">
        {testId ? <g data-testid={testId}>{content}</g> : content}
      </g>
    );
  }

  if (element.type === 'volta') {
    const bracketWidth = width ?? 60;
    const bracketY = centerY - 28;
    const tickBottomY = centerY - 18;
    const label = element.text || (element.endings.length > 0 ? `${element.endings.join(', ')}.` : '1.');
    const isClosed = element.closed !== false;

    return (
      <g transform={`translate(${x}, 0)`} data-testid="volta-element">
        {/* Left downward tick */}
        <line
          x1={0}
          y1={bracketY}
          x2={0}
          y2={tickBottomY}
          stroke="#0f172a"
          strokeWidth="1.5"
          data-testid="volta-left-tick"
        />
        {/* Horizontal bracket line */}
        <line
          x1={0}
          y1={bracketY}
          x2={bracketWidth}
          y2={bracketY}
          stroke="#0f172a"
          strokeWidth="1.5"
          data-testid="volta-line"
        />
        {/* Label text */}
        <text
          x={5}
          y={bracketY + 9}
          fontSize="11"
          fontWeight="bold"
          fill="#0f172a"
          data-testid="volta-text"
        >
          {label}
        </text>
        {/* Right downward tick if closed */}
        {isClosed && (
          <line
            x1={bracketWidth}
            y1={bracketY}
            x2={bracketWidth}
            y2={tickBottomY}
            stroke="#0f172a"
            strokeWidth="1.5"
            data-testid="volta-right-tick"
          />
        )}
      </g>
    );
  }

  if (element.type === 'flow') {
    const markY = centerY - 24;

    if (element.mark === 'segno') {
      return (
        <g transform={`translate(${x}, 0)`} data-testid="flow-element" data-flow-mark="segno">
          <path
            d={MUSIC_GLYPHS.segno}
            stroke="#0f172a"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
            transform={`translate(4, ${markY - 14}) scale(0.9)`}
            data-testid="flow-segno"
          />
        </g>
      );
    }

    if (element.mark === 'coda') {
      return (
        <g transform={`translate(${x}, 0)`} data-testid="flow-element" data-flow-mark="coda">
          <path
            d={MUSIC_GLYPHS.coda}
            stroke="#0f172a"
            strokeWidth="1.6"
            strokeLinecap="round"
            fill="none"
            transform={`translate(4, ${markY - 13}) scale(0.9)`}
            data-testid="flow-coda"
          />
        </g>
      );
    }

    if (element.mark === 'to-coda') {
      return (
        <g transform={`translate(${x}, 0)`} data-testid="flow-element" data-flow-mark="to-coda">
          <text
            x={0}
            y={markY}
            fontSize="12"
            fontStyle="italic"
            fontWeight="bold"
            fill="#0f172a"
            data-testid="flow-text"
          >
            To Coda
          </text>
          <path
            d={MUSIC_GLYPHS.coda}
            stroke="#0f172a"
            strokeWidth="1.4"
            strokeLinecap="round"
            fill="none"
            transform={`translate(48, ${markY - 10}) scale(0.7)`}
            data-testid="flow-coda"
          />
        </g>
      );
    }

    const flowLabels: Record<string, string> = {
      'ds-al-coda': 'D.S. al Coda',
      'ds-al-fine': 'D.S. al Fine',
      'dc-al-coda': 'D.C. al Coda',
      'dc-al-fine': 'D.C. al Fine',
      fine: 'Fine',
    };

    const label = flowLabels[element.mark] || element.mark;

    return (
      <g transform={`translate(${x}, 0)`} data-testid="flow-element" data-flow-mark={element.mark}>
        <text
          x={0}
          y={markY}
          fontSize="12"
          fontStyle="italic"
          fontWeight="bold"
          fill="#0f172a"
          data-testid="flow-text"
        >
          {label}
        </text>
      </g>
    );
  }

  if (element.type === 'clef') {
    if (element.clefType === 'percussion') {
      return (
        <g transform={`translate(${x}, 0)`} data-testid="inline-clef">
          <path
            d={MUSIC_GLYPHS.percussionClef}
            transform={`translate(0, ${centerY - 20 * scale}) scale(${scale})`}
            fill="#0f172a"
            data-testid="percussion-clef"
          />
        </g>
      );
    }

    if (smuflFamily) {
      const smuflClef =
        element.clefType === 'treble'
          ? SMUFL_GLYPHS.trebleClef
          : element.clefType === 'bass'
          ? SMUFL_GLYPHS.bassClef
          : SMUFL_GLYPHS.cClef;
      const smuflClefY =
        element.clefType === 'treble'
          ? centerY + 10 * scale
          : element.clefType === 'bass' || element.clefType === 'tenor'
          ? centerY - 10 * scale
          : centerY;
      return (
        <g transform={`translate(${x}, 0)`} data-testid="inline-clef">
          <text
            x={2 * scale}
            y={smuflClefY}
            fontFamily={smuflFamily}
            fontSize={`${40 * scale}px`}
            fill="#0f172a"
          >
            {smuflClef}
          </text>
        </g>
      );
    }

    const clefGlyphs: Record<string, string> = {
      treble: '𝄞',
      bass: '𝄢',
      alto: '𝄡',
      tenor: '𝄡',
    };
    const glyph = clefGlyphs[element.clefType] || '𝄞';
    const isTreble = element.clefType === 'treble';
    const isAlto = element.clefType === 'alto';
    const isTenor = element.clefType === 'tenor';

    let clefY = centerY + 8 * scale;
    if (isTreble) {
      clefY = centerY + 18 * scale;
    } else if (isTenor) {
      clefY = centerY + 0 * scale;
    } else if (isAlto) {
      clefY = centerY + 10 * scale;
    }

    return (
      <g transform={`translate(${x}, 0)`} data-testid="inline-clef">
        <text
          x={14 * scale}
          y={clefY}
          fontSize={isTreble ? `${Math.round(52 * scale)}px` : `${Math.round(42 * scale)}px`}
          fontWeight="bold"
          fill="#0f172a"
          textAnchor="middle"
        >
          {glyph}
        </text>
      </g>
    );
  }

  if (element.type === 'key') {
    const count = Math.abs(element.accidentalsCount);
    const isFlat = element.accidentalsCount < 0 || element.key.includes('b') || element.key.includes('Flat');
    const symbol = isFlat ? '♭' : '♯';
    const activeClef = clef || 'treble';
    const offsetList = isFlat
      ? (KEY_SIGNATURE_OFFSETS[activeClef]?.flats || KEY_SIGNATURE_OFFSETS.treble.flats)
      : (KEY_SIGNATURE_OFFSETS[activeClef]?.sharps || KEY_SIGNATURE_OFFSETS.treble.sharps);

    const cancelIndices =
      element.cancelIndices && element.cancelIndices.length > 0
        ? element.cancelIndices
        : element.cancelCount && element.cancelCount > 0
        ? Array.from({ length: element.cancelCount }, (_, i) => i)
        : [];
    const effectiveCancelCount = cancelIndices.length;
    const cancelType = element.cancelType || (isFlat ? 'sharp' : 'flat');
    const cancelOffsetList = cancelType === 'flat'
      ? (KEY_SIGNATURE_OFFSETS[activeClef]?.flats || KEY_SIGNATURE_OFFSETS.treble.flats)
      : (KEY_SIGNATURE_OFFSETS[activeClef]?.sharps || KEY_SIGNATURE_OFFSETS.treble.sharps);

    return (
      <g
        transform={`translate(${x}, 0)`}
        data-testid="inline-key"
        data-key-accidentals={element.accidentalsCount}
        data-key-name={element.key}
        data-cancel-count={effectiveCancelCount}
      >
        {/* Render cancellation naturals if present */}
        {cancelIndices.map((offsetIdx, idx) => {
          const offset = cancelOffsetList[offsetIdx % cancelOffsetList.length];
          const pitchY = calculatePitchY(centerY, offset, scale);
          const yPos = smuflFamily ? pitchY : pitchY + 4 * scale;
          return (
            <text
              key={`cancel-${idx}`}
              x={2 * scale + idx * 9 * scale}
              y={yPos}
              fontFamily={smuflFamily || undefined}
              fontSize={`${Math.round((smuflFamily ? 40 : 14) * scale)}px`}
              fill="#475569"
              data-testid="cancellation-natural"
              data-cancel-pitch-index={offsetIdx}
            >
              {smuflFamily ? SMUFL_GLYPHS.natural : '♮'}
            </text>
          );
        })}

        {/* Render active key accidentals */}
        {count === 0 && effectiveCancelCount === 0 ? (
          <text
            x={8 * scale}
            y={smuflFamily ? centerY : centerY + 4 * scale}
            fontFamily={smuflFamily || undefined}
            fontSize={`${Math.round((smuflFamily ? 40 : 14) * scale)}px`}
            fill="#64748b"
          >
            {smuflFamily ? SMUFL_GLYPHS.natural : '♮'}
          </text>
        ) : (
          Array.from({ length: count }).map((_, idx) => {
            const offset = offsetList[idx % offsetList.length];
            const pitchY = calculatePitchY(centerY, offset, scale);
            const yPos = smuflFamily ? pitchY : pitchY + (isFlat ? 4 * scale : 5 * scale);
            const stepX = smuflFamily ? 8 * scale : 9 * scale;
            const startX = 2 * scale + (effectiveCancelCount * stepX);
            return (
              <text
                key={idx}
                x={startX + idx * stepX}
                y={yPos}
                fontFamily={smuflFamily || undefined}
                fontSize={`${Math.round((smuflFamily ? 40 : 14) * scale)}px`}
                fill="#0f172a"
              >
                {smuflFamily ? (isFlat ? SMUFL_GLYPHS.flat : SMUFL_GLYPHS.sharp) : symbol}
              </text>
            );
          })
        )}
      </g>
    );
  }


  if (element.type === 'time') {
    if (element.symbol === 'common') {
      return (
        <g transform={`translate(${x}, 0)`} data-testid="inline-time-common">
          <text
            x={12 * scale}
            y={smuflFamily ? centerY : centerY + 6 * scale}
            fontFamily={smuflFamily || undefined}
            fontSize={`${Math.round((smuflFamily ? 40 : 20) * scale)}px`}
            fontWeight={smuflFamily ? 'normal' : 'bold'}
            fill="#0f172a"
            textAnchor="middle"
          >
            {smuflFamily ? SMUFL_GLYPHS.timeSigCommon : 'C'}
          </text>
        </g>
      );
    }
    if (element.symbol === 'cut') {
      return (
        <g transform={`translate(${x}, 0)`} data-testid="inline-time-cut">
          <text
            x={12 * scale}
            y={smuflFamily ? centerY : centerY + 6 * scale}
            fontFamily={smuflFamily || undefined}
            fontSize={`${Math.round((smuflFamily ? 40 : 20) * scale)}px`}
            fontWeight={smuflFamily ? 'normal' : 'bold'}
            fill="#0f172a"
            textAnchor="middle"
          >
            {smuflFamily ? SMUFL_GLYPHS.timeSigCut : '₵'}
          </text>
        </g>
      );
    }
    return (
      <g transform={`translate(${x}, 0)`} data-testid="inline-time">
        <text
          x={12 * scale}
          y={smuflFamily ? centerY - 10 * scale : centerY - 3 * scale}
          fontFamily={smuflFamily || undefined}
          fontSize={`${Math.round((smuflFamily ? 40 : 14) * scale)}px`}
          fontWeight={smuflFamily ? 'normal' : 'bold'}
          fill="#0f172a"
          textAnchor="middle"
        >
          {smuflFamily ? toSmuflTimeDigits(element.numerator) : element.numerator}
        </text>
        <text
          x={12 * scale}
          y={smuflFamily ? centerY + 10 * scale : centerY + 13 * scale}
          fontFamily={smuflFamily || undefined}
          fontSize={`${Math.round((smuflFamily ? 40 : 14) * scale)}px`}
          fontWeight={smuflFamily ? 'normal' : 'bold'}
          fill="#0f172a"
          textAnchor="middle"
        >
          {smuflFamily ? toSmuflTimeDigits(element.denominator) : element.denominator}
        </text>
      </g>
    );
  }

  if (element.type === 'dynamic') {
    const mark = element.mark;
    const glyphs: { path: string; dx: number }[] = [];
    const dynScale = scale * 0.85;

    if (mark === 'p') {
      glyphs.push({ path: MUSIC_GLYPHS.dynamicPiano, dx: 0 });
    } else if (mark === 'pp') {
      glyphs.push({ path: MUSIC_GLYPHS.dynamicPiano, dx: -4.5 });
      glyphs.push({ path: MUSIC_GLYPHS.dynamicPiano, dx: 4.5 });
    } else if (mark === 'ppp') {
      glyphs.push({ path: MUSIC_GLYPHS.dynamicPiano, dx: -9 });
      glyphs.push({ path: MUSIC_GLYPHS.dynamicPiano, dx: 0 });
      glyphs.push({ path: MUSIC_GLYPHS.dynamicPiano, dx: 9 });
    } else if (mark === 'f') {
      glyphs.push({ path: MUSIC_GLYPHS.dynamicForte, dx: 0 });
    } else if (mark === 'ff') {
      glyphs.push({ path: MUSIC_GLYPHS.dynamicForte, dx: -4.5 });
      glyphs.push({ path: MUSIC_GLYPHS.dynamicForte, dx: 4.5 });
    } else if (mark === 'fff') {
      glyphs.push({ path: MUSIC_GLYPHS.dynamicForte, dx: -9 });
      glyphs.push({ path: MUSIC_GLYPHS.dynamicForte, dx: 0 });
      glyphs.push({ path: MUSIC_GLYPHS.dynamicForte, dx: 9 });
    } else if (mark === 'mp') {
      glyphs.push({ path: MUSIC_GLYPHS.dynamicMezzo, dx: -6.5 });
      glyphs.push({ path: MUSIC_GLYPHS.dynamicPiano, dx: 6.0 });
    } else if (mark === 'mf') {
      glyphs.push({ path: MUSIC_GLYPHS.dynamicMezzo, dx: -6.0 });
      glyphs.push({ path: MUSIC_GLYPHS.dynamicForte, dx: 6.0 });
    } else if (mark === 'sfz') {
      glyphs.push({ path: MUSIC_GLYPHS.dynamicSforzando, dx: -8 });
      glyphs.push({ path: MUSIC_GLYPHS.dynamicForte, dx: -0.5 });
      glyphs.push({ path: MUSIC_GLYPHS.dynamicZ, dx: 7 });
    } else if (mark === 'fz') {
      glyphs.push({ path: MUSIC_GLYPHS.dynamicForte, dx: -4.5 });
      glyphs.push({ path: MUSIC_GLYPHS.dynamicZ, dx: 4.5 });
    }

    const naturalElemWidth =
      mark === 'p' || mark === 'f'
        ? 22
        : mark === 'ppp' || mark === 'fff' || mark === 'sfz'
        ? 36
        : 28;
    const elemWidth = (width ?? naturalElemWidth) * scale;
    const centerX = elemWidth / 2;
    const yPos = centerY + 22 * scale;

    return (
      <g
        transform={`translate(${x}, 0)`}
        data-testid={`dynamic-${mark}`}
        data-mark={mark}
      >
        {glyphs.map((g, i) => (
          <path
            key={i}
            d={g.path}
            transform={`translate(${centerX + g.dx * dynScale}, ${yPos}) scale(${dynScale})`}
            fill="#0f172a"
            fillRule="evenodd"
          />
        ))}
      </g>
    );
  }

  if (element.type === 'text') {
    if (element.category === 'part') {
      const badgeWidth = Math.max(32, element.text.length * 7.5 + 16);
      const fontSize = fonts?.chordsAndText
        ? `${(fonts.chordsAndText.sizePt ?? 11) * scale}pt`
        : 11 * scale;
      const fontFamily = fonts?.chordsAndText?.family || 'sans-serif';
      const fontWeight = fonts?.chordsAndText?.bold !== undefined
        ? (fonts.chordsAndText.bold ? 'bold' : 'normal')
        : 'bold';
      const fontStyle = fonts?.chordsAndText?.italic ? 'italic' : undefined;

      return (
        <g
          transform={x ? `translate(${x}, 0)` : undefined}
          data-testid="text-element"
          data-category="part"
          className="select-none"
        >
          <rect
            x={0}
            y={centerY - 46 * scale + textYOffset}
            width={badgeWidth}
            height={18 * scale}
            rx={3}
            ry={3}
            fill="#f8fafc"
            stroke={isSelected ? '#3b82f6' : '#475569'}
            strokeWidth={1.2}
          />
          <text
            x={badgeWidth / 2}
            y={centerY - 33 * scale + textYOffset}
            textAnchor="middle"
            fill={isSelected ? '#2563eb' : '#1e293b'}
            fontSize={fontSize}
            fontWeight={fontWeight}
            fontStyle={fontStyle}
            fontFamily={fontFamily}
          >
            {element.text}
          </text>
        </g>
      );
    }

    if (element.category === 'chord') {
      const fontSize = fonts?.chordsAndText
        ? `${(fonts.chordsAndText.sizePt ?? 12) * scale}pt`
        : 13 * scale;
      const fontFamily = fonts?.chordsAndText?.family || 'sans-serif';
      const fontWeight = fonts?.chordsAndText?.bold !== undefined
        ? (fonts.chordsAndText.bold ? 'bold' : 'normal')
        : 'bold';
      const fontStyle = fonts?.chordsAndText?.italic ? 'italic' : undefined;

      return (
        <g
          transform={x ? `translate(${x}, 0)` : undefined}
          data-testid="text-element"
          data-category="chord"
          className="select-none"
        >
          <text
            x={4}
            y={centerY - Math.max(28 * scale, 22) + textYOffset}
            fill={isSelected ? '#2563eb' : '#0f172a'}
            fontSize={fontSize}
            fontWeight={fontWeight}
            fontStyle={fontStyle}
            fontFamily={fontFamily}
          >
            {element.text}
          </text>
        </g>
      );
    }

    // Performance Note
    const textY = (element.placement === 'below' ? centerY + 36 * scale : centerY - 16 * scale) + textYOffset;
    const fontSize = fonts?.chordsAndText
      ? `${(fonts.chordsAndText.sizePt ?? 12) * scale}pt`
      : 12 * scale;
    const fontFamily = fonts?.chordsAndText?.family || 'serif';
    const fontStyle = fonts?.chordsAndText?.italic !== undefined
      ? (fonts.chordsAndText.italic ? 'italic' : 'normal')
      : 'italic';
    const fontWeight = fonts?.chordsAndText?.bold ? 'bold' : undefined;

    return (
      <g
        transform={x ? `translate(${x}, 0)` : undefined}
        data-testid="text-element"
        data-category="note"
        className="select-none"
      >
        <text
          x={2}
          y={textY}
          fill={isSelected ? '#2563eb' : '#334155'}
          fontSize={fontSize}
          fontStyle={fontStyle}
          fontFamily={fontFamily}
          fontWeight={fontWeight}
        >
          {element.text}
        </text>
      </g>
    );
  }

  if (element.type === 'tempo') {
    const mode = element.displayMode || (element.text ? 'text-and-metronome' : 'metronome-only');
    const color = isSelected ? '#2563eb' : '#0f172a';
    const baseDuration = element.baseDuration || 4;
    const dotted = Boolean(element.dotted);
    const text = element.text || '';

    if (mode === 'text-only') {
      return (
        <g
          transform={x ? `translate(${x}, 0)` : undefined}
          data-testid="tempo-element"
          data-bpm={element.bpm}
          className="select-none"
        >
          <text
            x={4}
            y={centerY - 28}
            fill={color}
            fontSize={13}
            fontWeight="bold"
            fontFamily="serif"
          >
            {text}
          </text>
        </g>
      );
    }

    if (mode === 'metronome-only') {
      const glyphWidth = dotted ? (baseDuration >= 8 ? 16 : 14) : (baseDuration >= 8 ? 14 : 11);
      return (
        <g
          transform={x ? `translate(${x}, 0)` : undefined}
          data-testid="tempo-element"
          data-bpm={element.bpm}
          className="select-none"
        >
          <MetronomeGlyph
            x={2}
            centerY={centerY}
            baseDuration={baseDuration}
            dotted={dotted}
            color={color}
          />
          <text
            x={2 + glyphWidth + 2}
            y={centerY - 28}
            fill={color}
            fontSize={12}
            fontWeight="bold"
            fontFamily="sans-serif"
          >
            = {element.bpm}
          </text>
        </g>
      );
    }

    // mode === 'text-and-metronome'
    const textW = Math.max(10, text.length * 7.5);
    const parenX = 4 + textW + 3;
    const glyphX = parenX + 7;
    const glyphWidth = dotted ? (baseDuration >= 8 ? 16 : 14) : (baseDuration >= 8 ? 14 : 11);
    const bpmX = glyphX + glyphWidth + 2;

    return (
      <g
        transform={x ? `translate(${x}, 0)` : undefined}
        data-testid="tempo-element"
        data-bpm={element.bpm}
        className="select-none"
      >
        <text
          x={4}
          y={centerY - 28}
          fill={color}
          fontSize={13}
          fontWeight="bold"
          fontFamily="serif"
        >
          {text}
        </text>
        <text
          x={parenX}
          y={centerY - 28}
          fill={color}
          fontSize={12}
          fontWeight="bold"
          fontFamily="sans-serif"
        >
          (
        </text>
        <MetronomeGlyph
          x={glyphX}
          centerY={centerY}
          baseDuration={baseDuration}
          dotted={dotted}
          color={color}
        />
        <text
          x={bpmX}
          y={centerY - 28}
          fill={color}
          fontSize={12}
          fontWeight="bold"
          fontFamily="sans-serif"
        >
          = {element.bpm})
        </text>
      </g>
    );
  }

  return null;
};

const MetronomeGlyph: React.FC<{
  baseDuration?: TempoBaseDuration;
  dotted?: boolean;
  color: string;
  x: number;
  centerY: number;
}> = ({
  baseDuration = 4,
  dotted = false,
  color,
  x,
  centerY,
}) => {
  const isHollow = baseDuration <= 2;
  const noteheadY = centerY - 32;
  const stemY1 = noteheadY;
  const stemY2 = noteheadY - 11;
  const stemX = x + 7;

  return (
    <g className="select-none pointer-events-none" data-testid="metronome-glyph">
      {/* Notehead */}
      <ellipse
        cx={x + 3.8}
        cy={noteheadY}
        rx={3.5}
        ry={2.5}
        transform={`rotate(-20, ${x + 3.8}, ${noteheadY})`}
        fill={isHollow ? 'none' : color}
        stroke={color}
        strokeWidth={isHollow ? 1.2 : 0}
      />
      {/* Stem */}
      <line
        x1={stemX}
        y1={stemY1}
        x2={stemX}
        y2={stemY2}
        stroke={color}
        strokeWidth="1.2"
      />
      {/* Flag for 8th or 16th */}
      {baseDuration >= 8 && (
        <path
          d={`M ${stemX} ${stemY2} C ${stemX + 3.5} ${stemY2 + 2}, ${stemX + 4.5} ${stemY2 + 5}, ${stemX + 5} ${stemY2 + 7}`}
          fill="none"
          stroke={color}
          strokeWidth="1.2"
          strokeLinecap="round"
        />
      )}
      {baseDuration >= 16 && (
        <path
          d={`M ${stemX} ${stemY2 + 3} C ${stemX + 3.5} ${stemY2 + 5}, ${stemX + 4.5} ${stemY2 + 8}, ${stemX + 5} ${stemY2 + 10}`}
          fill="none"
          stroke={color}
          strokeWidth="1.2"
          strokeLinecap="round"
        />
      )}
      {/* Augmentation dot */}
      {dotted && (
        <circle
          cx={stemX + (baseDuration >= 8 ? 6.5 : 4)}
          cy={noteheadY}
          r={1.3}
          fill={color}
        />
      )}
    </g>
  );
};

