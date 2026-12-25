import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Staff,
  NoteElement,
  MusicElement,
  TimeSignatureElement,
  KeySignatureElement,
  ClefElement,
  MeasureNumberingMode,
  TextElement,
  TempoElement,
  ScoreFontsConfig,
  ClefType,
  BarLineElement,
  ActiveLyricInput,
} from '../../types/score';
import {
  STAFF_LINE_SPACING,
  STAFF_START_X,
  computeSlurGeometry,
  computeTupletGroups,
  computeStaffBeams,
  computeStaffLyricsLayout,
  calculatePitchY,
  MeasureNumberInfo,
  resolveStaffTies,
  computeTieGeometry,
  computeGlissandoGeometry,
  computeTremoloGeometry,
  getTwoNoteTremoloStemDirection,
  resolveStaffOttavas,
  computeOttavaGeometry,
  getFinalBarlineLayout,
  getElementVisualCenterX,
} from '../../engine/layout/geometry';

import { computeStaffElementPositions, PositionedElement } from '../../engine/layout/ribbon';
import { MultiMeasureRest } from '../../engine/layout/pagination';
import { ElementSvg } from './ElementSvg';
import { CursorSvg } from './CursorSvg';
import { GhostNoteSvg } from './GhostNoteSvg';
import { InlineLyricInput, LyricAdvanceType } from './InlineLyricInput';
import { InkOverlaySvg } from './InkOverlaySvg';
import { RecognizedInkAction } from '../../engine/ink/musicInkRecognizer';
import { MUSIC_GLYPHS, SMUFL_GLYPHS, getSmuflFontFamily } from '../../utils/musicGlyphs';

interface Props {
  staff?: Staff;
  elements?: MusicElement[];
  substaffElements?: MusicElement[];
  substaffPositionedElements?: PositionedElement[];
  substaffLyrics?: string[];
  substaffVerses?: string[][];
  substaffLyricPlacement?: 'above' | 'below';
  clef?: ClefType;
  isMergedSubstaff?: boolean;
  isActive?: boolean;
  centerY?: number;
  width?: number;
  cursorIndex?: number;
  pitchOffset?: number;
  onStaffClick?: (elementIndex: number, pitchOffset: number) => void;
  selectedRange?: { startIndex: number; endIndex: number } | null;
  onRangeSelect?: (range: { startIndex: number; endIndex: number } | null, anchorIndex?: number) => void;
  positionedElements?: PositionedElement[];
  measureNumbers?: MeasureNumberInfo[];
  measureNumberingMode?: MeasureNumberingMode;
  onTextClick?: (element: TextElement, index: number) => void;
  onTempoClick?: (element: TempoElement, index: number) => void;
  onKeyClick?: (element: KeySignatureElement, index: number) => void;
  onClefClick?: (element: ClefElement, index: number) => void;
  multiMeasureRests?: MultiMeasureRest[];
  fullStaffElements?: MusicElement[];
  scale?: number;
  fonts?: ScoreFontsConfig;
  musicFont?: import('../../types/score').MusicNotationFont;
  autoBeaming?: boolean;
  isPageView?: boolean;
  activeLyricInput?: ActiveLyricInput | null;
  onCommitLyric?: (text: string, options: { trailingHyphen?: boolean; advance: LyricAdvanceType }) => void;
  onCancelLyric?: () => void;
  onLyricDoubleClick?: (noteId: string, verseIndex: number) => void;
  activeNotehead?: import('../../types/score').NoteheadType;
  svgHeightOverride?: number;
  drawMode?: boolean;
  stylusOnly?: boolean;
  drawTool?: 'ink' | 'pan' | 'lasso' | 'move';
  onInkRecognized?: (action: RecognizedInkAction) => void;
  onInkUnrecognized?: () => void;
  onLassoSelect?: (range: { startIndex: number; endIndex: number } | null) => void;
  onMovePitchDrag?: (deltaSteps: number, touchedNoteIndex?: number) => void;
  onMoveHorizontalDrag?: (direction: -1 | 1, touchedElementIndex?: number) => void;
  onPanScroll?: (dx: number, dy: number) => void;
}

export const StaffSvg: React.FC<Props> = ({
  staff,
  elements,
  substaffElements,
  substaffPositionedElements,
  substaffLyrics,
  substaffVerses,
  substaffLyricPlacement = 'above',
  clef,
  isMergedSubstaff,
  isActive = false,
  centerY = 40,
  width = 800,
  cursorIndex = 0,
  pitchOffset = 0,
  onStaffClick = () => {},
  selectedRange,
  onRangeSelect,
  positionedElements: propPositionedElements,
  measureNumbers,
  measureNumberingMode,
  onTextClick,
  onTempoClick,
  onKeyClick,
  onClefClick,
  multiMeasureRests,
  fullStaffElements,
  scale = 1.0,
  fonts,
  musicFont,
  autoBeaming = false,
  isPageView = false,
  activeLyricInput,
  onCommitLyric,
  onCancelLyric,
  onLyricDoubleClick,
  activeNotehead,
  svgHeightOverride,
  drawMode = false,
  stylusOnly = false,
  drawTool = 'ink',
  onInkRecognized,
  onInkUnrecognized,
  onLassoSelect,
  onMovePitchDrag,
  onMoveHorizontalDrag,
  onPanScroll,
}) => {
  const effectiveStaff: Staff = staff
    ? {
        ...staff,
        elements: elements || staff.elements,
        initialClef: clef || staff.initialClef,
      }
    : {
        id: 'staff-default',
        name: 'Staff',
        initialClef: clef || 'treble',
        muted: false,
        volume: 1.0,
        lyrics: [],
        elements: elements || [],
      };

  const lines = effectiveStaff.linesCount === 1 ? [0] : [-2, -1, 0, 1, 2]; // 1-line or standard 5-line staff
  const positionedElements =
    propPositionedElements ||
    computeStaffElementPositions(
      effectiveStaff.elements,
      Math.round(STAFF_START_X * scale),
      effectiveStaff.lyrics,
      effectiveStaff.verses,
      scale
    );

  const substaffPositioned =
    substaffPositionedElements ||
    (substaffElements
      ? computeStaffElementPositions(
          substaffElements,
          Math.round(STAFF_START_X * scale),
          undefined,
          undefined,
          scale
        )
      : []);

  const hasSubstaff = Boolean(substaffElements && substaffElements.length > 0) || Boolean(isMergedSubstaff);

  const svgRef = useRef<SVGSVGElement>(null);
  const [isMouseDown, setIsMouseDown] = useState(false);
  const [dragStartIdx, setDragStartIdx] = useState<number | null>(null);
  const [hasDragged, setHasDragged] = useState(false);
  const hasDraggedRef = useRef(false);

  const cursorX = cursorIndex === 0
    ? 75
    : (positionedElements[cursorIndex - 1]?.x || 75) + (positionedElements[cursorIndex - 1]?.width || 36);

  const getElementIndexAtX = useCallback((clickX: number) => {
    let targetIdx = 0;
    for (let i = 0; i < positionedElements.length; i++) {
      const elem = positionedElements[i];
      // Skip zero-width chord/text/tempo overlays so clicking or drag-selecting
      // never traps the cursor or selection box on an overlay instead of the note underneath.
      if (elem.width === 0 && (elem.element.type === 'text' || elem.element.type === 'tempo')) {
        continue;
      }
      if (clickX >= elem.x + elem.width / 2) {
        targetIdx = i + 1;
      }
    }
    return targetIdx;
  }, [positionedElements]);

  const handleMouseDown = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const targetIdx = getElementIndexAtX(clickX);

    if (e.shiftKey) {
      if (targetIdx === cursorIndex) {
        onRangeSelect?.(null, cursorIndex);
      } else {
        const startIndex = Math.min(cursorIndex, targetIdx);
        const endIndex = Math.max(cursorIndex, targetIdx);
        onRangeSelect?.({ startIndex, endIndex }, cursorIndex);
      }
      return;
    }

    setIsMouseDown(true);
    setDragStartIdx(targetIdx);
    setHasDragged(false);
    hasDraggedRef.current = false;
  };

  useEffect(() => {
    if (!isMouseDown) return;

    const handleWindowMouseMove = (e: MouseEvent) => {
      if (dragStartIdx === null) return;
      let clickX = e.clientX;
      if (svgRef.current) {
        const rect = svgRef.current.getBoundingClientRect();
        clickX = e.clientX - rect.left;
      }
      const curIdx = getElementIndexAtX(clickX);

      if (curIdx !== dragStartIdx) {
        hasDraggedRef.current = true;
        setHasDragged(true);
        const startIndex = Math.min(dragStartIdx, curIdx);
        const endIndex = Math.max(dragStartIdx, curIdx);
        onRangeSelect?.({ startIndex, endIndex }, dragStartIdx);
      } else if (hasDraggedRef.current) {
        onRangeSelect?.(null, dragStartIdx);
      }
    };

    const handleWindowMouseUp = () => {
      setIsMouseDown(false);
      setDragStartIdx(null);
    };

    window.addEventListener('mousemove', handleWindowMouseMove);
    window.addEventListener('mouseup', handleWindowMouseUp);

    return () => {
      window.removeEventListener('mousemove', handleWindowMouseMove);
      window.removeEventListener('mouseup', handleWindowMouseUp);
    };
  }, [isMouseDown, dragStartIdx, getElementIndexAtX, onRangeSelect]);

  const handleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (hasDragged || hasDraggedRef.current) {
      setHasDragged(false);
      hasDraggedRef.current = false;
      return;
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;
    const targetIdx = getElementIndexAtX(clickX);

    if (e.shiftKey) {
      if (targetIdx === cursorIndex) {
        onRangeSelect?.(null, cursorIndex);
      } else {
        const startIndex = Math.min(cursorIndex, targetIdx);
        const endIndex = Math.max(cursorIndex, targetIdx);
        onRangeSelect?.({ startIndex, endIndex }, cursorIndex);
      }
      return;
    }

    // Calculate nearest diatonic offset
    const relativeY = centerY - clickY;
    const rawOffset = Math.round(relativeY / ((STAFF_LINE_SPACING * scale) / 2));
    onStaffClick(targetIdx, Math.max(-14, Math.min(14, rawOffset)));
  };

  let selectionBox: React.ReactNode = null;
  if (isActive && selectedRange && selectedRange.startIndex !== selectedRange.endIndex) {
    const sIdx = Math.min(selectedRange.startIndex, selectedRange.endIndex);
    const eIdx = Math.max(selectedRange.startIndex, selectedRange.endIndex);
    const startElem = positionedElements[sIdx];
    const endElem = positionedElements[eIdx - 1];

    const startX = startElem ? startElem.x : 75;
    const endX = endElem ? endElem.x + endElem.width : startX + 36;
    const boxX = Math.min(startX, endX) - 4;
    const boxWidth = Math.max(16, Math.abs(endX - startX) + 8);

    selectionBox = (
      <rect
        x={boxX}
        y={centerY - 35}
        width={boxWidth}
        height={70}
        rx={4}
        fill="rgba(59, 130, 246, 0.18)"
        stroke="#3b82f6"
        strokeWidth="1.5"
        strokeDasharray="3 3"
        pointerEvents="none"
        data-testid="selection-box"
      />
    );
  }

  // Metric Note Beams
  const activeTimeSig = effectiveStaff.elements.find((e): e is TimeSignatureElement => e.type === 'time');
  const beamedGroups = computeStaffBeams(
    positionedElements,
    centerY,
    activeTimeSig,
    scale,
    hasSubstaff ? 'voice-1' : undefined,
    autoBeaming
  );
  const beamedNoteMap = new Map<string, { stemDirection: 'up' | 'down'; stemTipY: number }>();
  for (const bg of beamedGroups) {
    for (const item of bg.notes) {
      beamedNoteMap.set(item.note.id, {
        stemDirection: bg.stemDirection,
        stemTipY: item.stemTipY,
      });
    }
  }

  const shiftedSubstaffPositioned = substaffPositioned.map(({ element, x, width }) => {
    let shift = 0;
    if (element.type === 'note') {
      const v2Offsets = element.pitches.map((p) => p.diatonicOffset);
      const coincidingV1 = positionedElements.find(
        (p) =>
          p.element.type === 'note' &&
          Math.abs(p.x - x) < 14 * scale &&
          (p.element as NoteElement).pitches.some((p1) =>
            v2Offsets.some((p2) => Math.abs(p1.diatonicOffset - p2) <= 1)
          )
      );
      if (coincidingV1) {
        shift = 9 * scale;
      }
    }
    return { element, x: x + shift, width };
  });

  const subBeamedGroups = shiftedSubstaffPositioned.length > 0
    ? computeStaffBeams(shiftedSubstaffPositioned, centerY, activeTimeSig, scale, 'voice-2', autoBeaming)
    : [];
  const subBeamedNoteMap = new Map<string, { stemDirection: 'up' | 'down'; stemTipY: number }>();
  for (const bg of subBeamedGroups) {
    for (const item of bg.notes) {
      subBeamedNoteMap.set(item.note.id, {
        stemDirection: bg.stemDirection,
        stemTipY: item.stemTipY,
      });
    }
  }

  // Multi-Note Phrase Slurs
  const slurPaths: React.ReactNode[] = [];
  positionedElements.forEach(({ element }) => {
    if (element.type === 'note' && element.slur) {
      const targetNoteElem = positionedElements.find(
        (p) => p.element.id === element.slur?.targetNoteId && p.element.type === 'note'
      )?.element as NoteElement | undefined;

      if (targetNoteElem) {
        const slurGeom = computeSlurGeometry(
          element,
          targetNoteElem,
          positionedElements,
          centerY,
          scale,
          hasSubstaff ? 'voice-1' : undefined,
          beamedGroups
        );
        if (slurGeom) {
          slurPaths.push(
            <path
              key={`slur-${element.id}-${element.slur.targetNoteId}`}
              d={slurGeom.path}
              fill="none"
              stroke="#0f172a"
              strokeWidth="1.8"
              data-testid="multi-note-slur"
            />
          );
        }
      }
    }
  });

  // Hairpin Spanners (TASK-12)
  const hairpinPaths: React.ReactNode[] = [];
  positionedElements.forEach(({ element }) => {
    if (element.type === 'note' && element.hairpin) {
      const startPos = positionedElements.find((p) => p.element.id === element.id);
      const targetPos = positionedElements.find(
        (p) => p.element.id === element.hairpin?.targetNoteId && p.element.type === 'note'
      );

      if (startPos && targetPos) {
        const x1 = Math.min(startPos.x, targetPos.x) + 8;
        const x2 = Math.max(startPos.x + startPos.width, targetPos.x + targetPos.width) - 8;
        const yMid = centerY + 40;
        const spread = 6;
        const isTextDynamic = element.hairpin.type === 'cresc' || element.hairpin.type === 'decresc';

        if (isTextDynamic) {
          const textLabel = element.hairpin.type === 'cresc' ? 'cresc.' : 'decresc.';
          const textWidth = textLabel.length * 6.5 + 4;
          const lineStartX = Math.min(x2 - 10, x1 + textWidth);

          hairpinPaths.push(
            <g
              key={`hairpin-${element.id}-${element.hairpin.targetNoteId}`}
              data-testid="hairpin-spanner"
              data-hairpin-type={element.hairpin.type}
            >
              <text
                x={x1}
                y={yMid + 4}
                className="font-serif italic font-semibold text-[13px] fill-slate-900 select-none"
              >
                {textLabel}
              </text>
              {lineStartX < x2 && (
                <line
                  x1={lineStartX}
                  y1={yMid}
                  x2={x2}
                  y2={yMid}
                  stroke="#0f172a"
                  strokeWidth="1.5"
                  strokeDasharray="4 3"
                />
              )}
            </g>
          );
        } else {
          const isCrescendo = element.hairpin.type === 'crescendo';
          const d = isCrescendo
            ? `M ${x2} ${yMid - spread} L ${x1} ${yMid} L ${x2} ${yMid + spread}`
            : `M ${x1} ${yMid - spread} L ${x2} ${yMid} L ${x1} ${yMid + spread}`;

          hairpinPaths.push(
            <path
              key={`hairpin-${element.id}-${element.hairpin.targetNoteId}`}
              d={d}
              fill="none"
              stroke="#0f172a"
              strokeWidth="1.5"
              data-testid="hairpin-spanner"
              data-hairpin-type={element.hairpin.type}
            />
          );
        }
      }
    }
  });

  // Glissando Spanners (TASK-30)
  const glissandoPaths: React.ReactNode[] = [];
  positionedElements.forEach(({ element, x: elemX }) => {
    if (element.type === 'note' && element.glissando) {
      const targetPosItem = positionedElements.find(
        (p) => p.element.id === element.glissando?.targetNoteId && p.element.type === 'note'
      );
      const targetNoteElem = targetPosItem?.element as NoteElement | undefined;

      if (targetNoteElem && targetPosItem) {
        const glissGeom = computeGlissandoGeometry(
          element,
          targetNoteElem,
          { x: elemX },
          { x: targetPosItem.x },
          centerY,
          scale
        );
        if (glissGeom) {
          glissandoPaths.push(
            <g
              key={`gliss-${element.id}-${element.glissando.targetNoteId}`}
              className="glissando-spanner"
              data-testid="glissando-spanner"
            >
              <path
                d={glissGeom.path}
                fill="none"
                stroke="#0f172a"
                strokeWidth={1.5 * scale}
                strokeLinecap="round"
                strokeLinejoin="round"
                data-testid="glissando-line"
              />
              {glissGeom.text !== 'none' && (
                <text
                  x={glissGeom.midX}
                  y={glissGeom.midY}
                  textAnchor="middle"
                  dominantBaseline="central"
                  transform={`rotate(${glissGeom.angleDeg}, ${glissGeom.midX}, ${glissGeom.midY})`}
                  fontStyle="italic"
                  fontFamily="serif"
                  fontSize={11 * scale}
                  fill="#0f172a"
                  stroke="#ffffff"
                  strokeWidth={3 * scale}
                  paintOrder="stroke fill"
                  data-testid="glissando-text"
                >
                  {glissGeom.text}
                </text>
              )}
            </g>
          );
        }
      }
    }
  });

  // Two-Note Tremolo Spanners
  const tremoloPaths: React.ReactNode[] = [];
  const tremoloStemDirectionMap = new Map<string, 'up' | 'down'>();
  positionedElements.forEach(({ element, x: elemX }) => {
    if (element.type === 'note' && element.tremolo?.targetNoteId) {
      const targetPosItem = positionedElements.find(
        (p) => p.element.id === element.tremolo?.targetNoteId && p.element.type === 'note'
      );
      const targetNoteElem = targetPosItem?.element as NoteElement | undefined;

      if (targetNoteElem && targetPosItem) {
        const sharedDir = getTwoNoteTremoloStemDirection(
          element,
          targetNoteElem,
          hasSubstaff ? 'voice-1' : undefined
        );
        tremoloStemDirectionMap.set(element.id, sharedDir);
        tremoloStemDirectionMap.set(targetNoteElem.id, sharedDir);

        const tremGeom = computeTremoloGeometry(
          element,
          targetNoteElem,
          { x: elemX },
          { x: targetPosItem.x },
          centerY,
          scale,
          hasSubstaff ? 'voice-1' : undefined
        );
        if (tremGeom) {
          tremoloPaths.push(
            <g
              key={`tremolo-${element.id}-${element.tremolo.targetNoteId}`}
              className="tremolo-spanner"
              data-testid="tremolo-spanner"
              data-strokes={tremGeom.strokes}
            >
              {tremGeom.beams.map((beam, bIdx) => (
                <line
                  key={`trem-beam-${bIdx}`}
                  x1={beam.x1}
                  y1={beam.y1}
                  x2={beam.x2}
                  y2={beam.y2}
                  stroke="#0f172a"
                  strokeWidth={tremGeom.strokeWidth}
                  strokeLinecap="butt"
                  data-testid="tremolo-beam"
                />
              ))}
            </g>
          );
        }
      }
    }
  });

  // Ottava Spanners (TASK-31)
  const ottavaPaths: React.ReactNode[] = [];
  const elementsForOttavas = fullStaffElements || effectiveStaff.elements;
  const staffOttavas = resolveStaffOttavas(elementsForOttavas);

  staffOttavas.forEach((ottava) => {
    const geom = computeOttavaGeometry(ottava, positionedElements, centerY, scale, {
      systemWidth: width,
      systemStartX: STAFF_START_X * scale,
      fullStaffElements,
    });

    if (geom) {
      ottavaPaths.push(
        <g
          key={`ottava-${ottava.sourceNote.id}-${ottava.targetNoteId}-${geom.spannerType}`}
          data-testid="ottava-spanner"
          data-ottava-type={geom.type}
          data-spanner-type={geom.spannerType}
        >
          <text
            x={geom.labelX}
            y={geom.labelY}
            className="font-serif italic font-semibold text-[13px] fill-slate-900 select-none"
            style={{ fontSize: `${13 * scale}px` }}
            data-testid="ottava-label"
          >
            {geom.label}
          </text>
          {geom.dashedLinePath && (
            <path
              d={geom.dashedLinePath}
              fill="none"
              stroke="#0f172a"
              strokeWidth={1.4 * scale}
              strokeDasharray="5 4"
              data-testid="ottava-line"
            />
          )}
          {geom.hasHook && geom.hookPath && (
            <path
              d={geom.hookPath}
              fill="none"
              stroke="#0f172a"
              strokeWidth={1.4 * scale}
              data-testid="ottava-hook"
            />
          )}
        </g>
      );
    }
  });

  // Substaff Multi-Note Phrase Slurs & Hairpins (Voice 2)
  const substaffSlurPaths: React.ReactNode[] = [];
  const substaffHairpinPaths: React.ReactNode[] = [];
  const substaffGlissandoPaths: React.ReactNode[] = [];
  const substaffTremoloPaths: React.ReactNode[] = [];
  const substaffOttavaPaths: React.ReactNode[] = [];
  if (substaffElements && substaffPositioned.length > 0) {
    substaffPositioned.forEach(({ element }) => {
      if (element.type === 'note' && element.slur) {
        const targetNoteElem = substaffPositioned.find(
          (p) => p.element.id === element.slur?.targetNoteId && p.element.type === 'note'
        )?.element as NoteElement | undefined;

        if (targetNoteElem) {
          const slurGeom = computeSlurGeometry(
            element,
            targetNoteElem,
            substaffPositioned,
            centerY,
            scale,
            'voice-2',
            subBeamedGroups
          );
          if (slurGeom) {
            substaffSlurPaths.push(
              <path
                key={`sub-slur-${element.id}-${element.slur.targetNoteId}`}
                d={slurGeom.path}
                fill="none"
                stroke="#0f172a"
                strokeWidth="1.8"
                data-testid="multi-note-slur"
              />
            );
          }
        }
      }

      if (element.type === 'note' && element.hairpin) {
        const startPos = substaffPositioned.find((p) => p.element.id === element.id);
        const targetPos = substaffPositioned.find(
          (p) => p.element.id === element.hairpin?.targetNoteId && p.element.type === 'note'
        );

        if (startPos && targetPos) {
          const x1 = Math.min(startPos.x, targetPos.x) + 8;
          const x2 = Math.max(startPos.x + startPos.width, targetPos.x + targetPos.width) - 8;
          const yMid = centerY + 40;
          const spread = 6;
          const isTextDynamic = element.hairpin.type === 'cresc' || element.hairpin.type === 'decresc';

          if (isTextDynamic) {
            const textLabel = element.hairpin.type === 'cresc' ? 'cresc.' : 'decresc.';
            const textWidth = textLabel.length * 6.5 + 4;
            const lineStartX = Math.min(x2 - 10, x1 + textWidth);

            substaffHairpinPaths.push(
              <g
                key={`sub-hairpin-${element.id}-${element.hairpin.targetNoteId}`}
                data-testid="hairpin-spanner"
                data-hairpin-type={element.hairpin.type}
              >
                <text
                  x={x1}
                  y={yMid + 4}
                  className="font-serif italic font-semibold text-[13px] fill-slate-900 select-none"
                >
                  {textLabel}
                </text>
                {lineStartX < x2 && (
                  <line
                    x1={lineStartX}
                    y1={yMid}
                    x2={x2}
                    y2={yMid}
                    stroke="#0f172a"
                    strokeWidth="1.5"
                    strokeDasharray="4 3"
                  />
                )}
              </g>
            );
          } else {
            const isCrescendo = element.hairpin.type === 'crescendo';
            const d = isCrescendo
              ? `M ${x2} ${yMid - spread} L ${x1} ${yMid} L ${x2} ${yMid + spread}`
              : `M ${x1} ${yMid - spread} L ${x2} ${yMid} L ${x1} ${yMid + spread}`;

            substaffHairpinPaths.push(
              <path
                key={`sub-hairpin-${element.id}-${element.hairpin.targetNoteId}`}
                d={d}
                fill="none"
                stroke="#0f172a"
                strokeWidth="1.5"
                data-testid="hairpin-spanner"
                data-hairpin-type={element.hairpin.type}
              />
            );
          }
        }
      }
    });

    substaffPositioned.forEach(({ element, x: elemX }) => {
      if (element.type === 'note' && element.glissando) {
        const targetPosItem = substaffPositioned.find(
          (p) => p.element.id === element.glissando?.targetNoteId && p.element.type === 'note'
        );
        const targetNoteElem = targetPosItem?.element as NoteElement | undefined;

        if (targetNoteElem && targetPosItem) {
          const glissGeom = computeGlissandoGeometry(
            element,
            targetNoteElem,
            { x: elemX },
            { x: targetPosItem.x },
            centerY,
            scale * 0.8
          );
          if (glissGeom) {
            substaffGlissandoPaths.push(
              <g
                key={`sub-gliss-${element.id}-${element.glissando.targetNoteId}`}
                className="glissando-spanner"
                data-testid="glissando-spanner"
              >
                <path
                  d={glissGeom.path}
                  fill="none"
                  stroke="#0f172a"
                  strokeWidth={1.5 * scale * 0.8}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  data-testid="glissando-line"
                />
                {glissGeom.text !== 'none' && (
                  <text
                    x={glissGeom.midX}
                    y={glissGeom.midY}
                    textAnchor="middle"
                    dominantBaseline="central"
                    transform={`rotate(${glissGeom.angleDeg}, ${glissGeom.midX}, ${glissGeom.midY})`}
                    fontStyle="italic"
                    fontFamily="serif"
                    fontSize={10 * scale * 0.8}
                    fill="#0f172a"
                    stroke="#ffffff"
                    strokeWidth={3 * scale}
                    paintOrder="stroke fill"
                    data-testid="glissando-text"
                  >
                    {glissGeom.text}
                  </text>
                )}
              </g>
            );
          }
        }
      }
    });

    substaffPositioned.forEach(({ element, x: elemX }) => {
      if (element.type === 'note' && element.tremolo?.targetNoteId) {
        const targetPosItem = substaffPositioned.find(
          (p) => p.element.id === element.tremolo?.targetNoteId && p.element.type === 'note'
        );
        const targetNoteElem = targetPosItem?.element as NoteElement | undefined;

        if (targetNoteElem && targetPosItem) {
          const tremGeom = computeTremoloGeometry(
            element,
            targetNoteElem,
            { x: elemX },
            { x: targetPosItem.x },
            centerY,
            scale * 0.8,
            'voice-2'
          );
          if (tremGeom) {
            substaffTremoloPaths.push(
              <g
                key={`sub-tremolo-${element.id}-${element.tremolo.targetNoteId}`}
                className="tremolo-spanner"
                data-testid="tremolo-spanner"
                data-strokes={tremGeom.strokes}
              >
                {tremGeom.beams.map((beam, bIdx) => (
                  <line
                    key={`sub-trem-beam-${bIdx}`}
                    x1={beam.x1}
                    y1={beam.y1}
                    x2={beam.x2}
                    y2={beam.y2}
                    stroke="#0f172a"
                    strokeWidth={tremGeom.strokeWidth}
                    strokeLinecap="butt"
                    data-testid="tremolo-beam"
                  />
                ))}
              </g>
            );
          }
        }
      }
    });

    const subOttavas = resolveStaffOttavas(substaffElements);
    subOttavas.forEach((ottava) => {
      const geom = computeOttavaGeometry(ottava, substaffPositioned, centerY, scale, {
        systemWidth: width,
        systemStartX: STAFF_START_X * scale,
      });
      if (geom) {
        substaffOttavaPaths.push(
          <g
            key={`sub-ottava-${ottava.sourceNote.id}-${ottava.targetNoteId}-${geom.spannerType}`}
            data-testid="ottava-spanner"
            data-ottava-type={geom.type}
            data-spanner-type={geom.spannerType}
          >
            <text
              x={geom.labelX}
              y={geom.labelY}
              className="font-serif italic font-semibold text-[13px] fill-slate-900 select-none"
              style={{ fontSize: `${13 * scale}px` }}
              data-testid="ottava-label"
            >
              {geom.label}
            </text>
            {geom.dashedLinePath && (
              <path
                d={geom.dashedLinePath}
                fill="none"
                stroke="#0f172a"
                strokeWidth={1.4 * scale}
                strokeDasharray="5 4"
                data-testid="ottava-line"
              />
            )}
            {geom.hasHook && geom.hookPath && (
              <path
                d={geom.hookPath}
                fill="none"
                stroke="#0f172a"
                strokeWidth={1.4 * scale}
                data-testid="ottava-hook"
              />
            )}
          </g>
        );
      }
    });
  }


  // Cross-Measure & Intra-Measure Tie Spanners (TASK-25)
  const tiePaths: React.ReactNode[] = [];
  const resolvedTieNoteIds = new Set<string>();

  const elementsForTies = fullStaffElements || effectiveStaff.elements;
  const staffTies = resolveStaffTies(elementsForTies);

  staffTies.forEach((tie) => {
    const geom = computeTieGeometry(tie, positionedElements, centerY, scale, {
      systemWidth: width,
      systemStartX: STAFF_START_X * scale,
      voice: hasSubstaff ? 'voice-1' : undefined,
    });
    if (geom) {
      resolvedTieNoteIds.add(tie.sourceNote.id);
      tiePaths.push(
        <path
          key={`tie-${tie.sourceNote.id}-${tie.targetNote.id}-${tie.pitchOffset}`}
          d={geom.path}
          fill="none"
          stroke="#0f172a"
          strokeWidth={1.8 * scale}
          data-testid="tie-spanner"
          data-tie-type={geom.type}
          data-is-cross-measure={tie.isCrossMeasure ? 'true' : 'false'}
        />
      );
    }
  });

  // Substaff Ties (Voice 2)
  const substaffTiePaths: React.ReactNode[] = [];
  if (substaffElements && substaffPositioned.length > 0) {
    const subTies = resolveStaffTies(substaffElements);
    subTies.forEach((tie) => {
      const geom = computeTieGeometry(tie, substaffPositioned, centerY, scale, {
        systemWidth: width,
        systemStartX: STAFF_START_X * scale,
        voice: 'voice-2',
      });
      if (geom) {
        resolvedTieNoteIds.add(tie.sourceNote.id);
        substaffTiePaths.push(
          <path
            key={`sub-tie-${tie.sourceNote.id}-${tie.targetNote.id}-${tie.pitchOffset}`}
            d={geom.path}
            fill="none"
            stroke="#0f172a"
            strokeWidth={1.8 * scale}
            data-testid="tie-spanner"
            data-tie-type={geom.type}
            data-is-cross-measure={tie.isCrossMeasure ? 'true' : 'false'}
          />
        );
      }
    });
  }

  // Tuplet Brackets and Numbers
  const tupletGroups = computeTupletGroups(
    positionedElements,
    centerY,
    scale,
    hasSubstaff ? 'voice-1' : undefined,
    beamedNoteMap
  );
  const tupletElements: React.ReactNode[] = tupletGroups.map((tg, idx) => {
    const textWidthEstimate = tg.displayText.length * 8 * scale;
    const halfGap = (Math.max(9, textWidthEstimate / 2 + 4)) * scale;
    const gapLeft = tg.numberX - halfGap;
    const gapRight = tg.numberX + halfGap;
    const bracketPath = tg.hasBracket
      ? `M ${tg.startX} ${tg.tickY} L ${tg.startX} ${tg.bracketY} L ${gapLeft} ${tg.bracketY} M ${gapRight} ${tg.bracketY} L ${tg.endX} ${tg.bracketY} L ${tg.endX} ${tg.tickY}`
      : undefined;

    return (
      <g key={`tuplet-${idx}-${tg.elementIds.join('-')}`} data-testid="tuplet-group">
        {bracketPath && (
          <path
            d={bracketPath}
            fill="none"
            stroke="#0f172a"
            strokeWidth={1.4 * scale}
            strokeLinecap="round"
            strokeLinejoin="round"
            data-testid="tuplet-bracket"
          />
        )}
        <text
          x={tg.numberX}
          y={tg.numberY}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize={13 * scale}
          fontFamily="serif"
          fontWeight="bold"
          fontStyle="italic"
          fill="#0f172a"
          data-testid="tuplet-number"
        >
          {tg.displayText}
        </text>
      </g>
    );
  });

  const substaffTupletGroups =
    substaffElements && substaffPositioned.length > 0
      ? computeTupletGroups(substaffPositioned, centerY, scale, 'voice-2', subBeamedNoteMap)
      : [];
  const substaffTupletElements: React.ReactNode[] = substaffTupletGroups.map((tg, idx) => {
    const textWidthEstimate = tg.displayText.length * 8 * scale;
    const halfGap = (Math.max(9, textWidthEstimate / 2 + 4)) * scale;
    const gapLeft = tg.numberX - halfGap;
    const gapRight = tg.numberX + halfGap;
    const bracketPath = tg.hasBracket
      ? `M ${tg.startX} ${tg.tickY} L ${tg.startX} ${tg.bracketY} L ${gapLeft} ${tg.bracketY} M ${gapRight} ${tg.bracketY} L ${tg.endX} ${tg.bracketY} L ${tg.endX} ${tg.tickY}`
      : undefined;

    return (
      <g key={`sub-tuplet-${idx}-${tg.elementIds.join('-')}`} data-testid="tuplet-group">
        {bracketPath && (
          <path
            d={bracketPath}
            fill="none"
            stroke="#0f172a"
            strokeWidth={1.4 * scale}
            strokeLinecap="round"
            strokeLinejoin="round"
            data-testid="tuplet-bracket"
          />
        )}
        <text
          x={tg.numberX}
          y={tg.numberY}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize={13 * scale}
          fontFamily="serif"
          fontWeight="bold"
          fontStyle="italic"
          fill="#0f172a"
          data-testid="tuplet-number"
        >
          {tg.displayText}
        </text>
      </g>
    );
  });

  const hiddenIdsSet = new Set(multiMeasureRests?.flatMap((mm) => mm.hiddenElementIds) || []);

  // Measure numbers above barlines (if enabled)
  const barlineMeasureNodes: React.ReactNode[] = [];
  if (measureNumbers && measureNumbers.length > 0 && measureNumberingMode !== 'none') {
    let barCount = 0;
    for (let i = 0; i < positionedElements.length; i++) {
      const { element, x } = positionedElements[i];
      if (element.type === 'bar' && !hiddenIdsSet.has(element.id)) {
        const nextMeasureIndex = barCount + 1;
        barCount++;
        const info = measureNumbers.find((m) => m.measureIndex === nextMeasureIndex);
        if (info) {
          if (measureNumberingMode === 'interval-5' && info.measureNumber % 5 !== 0) {
            continue;
          }

          let measureY = centerY - 26;

          // Collision clearance: voltas or tempo markings nearby
          const hasVoltaOrTempoNearby = positionedElements.some(
            (p) =>
              (p.element.type === 'volta' || p.element.type === 'tempo') &&
              Math.abs(p.x - x) < 60
          );
          if (hasVoltaOrTempoNearby) {
            measureY = Math.min(measureY, centerY - 38);
          }

          // Collision clearance: high ledger lines / notes nearby
          for (let j = Math.max(0, i - 3); j <= Math.min(positionedElements.length - 1, i + 3); j++) {
            const nearbyEl = positionedElements[j].element;
            if (nearbyEl.type === 'note' && nearbyEl.pitches) {
              for (const p of nearbyEl.pitches) {
                if (p.diatonicOffset >= 6) {
                  const noteY = calculatePitchY(centerY, p.diatonicOffset);
                  measureY = Math.min(measureY, noteY - 12);
                }
              }
            }
          }

          const barX = x + 10;
          barlineMeasureNodes.push(
            <text
              key={`bar-meas-${element.id}-${info.measureNumber}`}
              data-testid="barline-measure-number"
              x={barX}
              y={measureY}
              textAnchor="middle"
              className="text-[10px] font-mono font-medium fill-slate-400 select-none"
            >
              {info.measureNumber}
            </text>
          );
        }
      }
    }
  }

  // Smart downward beam/stem clearance so lyrics never collide with substaff or low downward beams
  let lowestDownwardBeamOrStemY = -Infinity;
  for (const bg of [...beamedGroups, ...subBeamedGroups]) {
    if (bg.stemDirection === 'down') {
      for (const bn of bg.notes) {
        if (bn.stemTipY > lowestDownwardBeamOrStemY) {
          lowestDownwardBeamOrStemY = bn.stemTipY;
        }
      }
    }
  }
  if (substaffElements && substaffElements.length > 0) {
    for (const el of substaffElements) {
      if (el.type === 'note' && !subBeamedNoteMap.has(el.id) && el.duration > 1 && el.stemDirection !== 'none') {
        const ys = (el.pitches || []).map((p) => calculatePitchY(centerY, p.diatonicOffset, scale));
        if (ys.length > 0) {
          const stemBottomY = Math.max(...ys) + 26 * scale;
          if (stemBottomY > lowestDownwardBeamOrStemY) {
            lowestDownwardBeamOrStemY = stemBottomY;
          }
        }
      }
    }
  }

  // Staff Lyrics Layout (TASK-18 + Smart Downward Beam Clearance)
  const lyricsLayout = computeStaffLyricsLayout(
    effectiveStaff.elements,
    effectiveStaff.lyrics,
    positionedElements,
    centerY,
    effectiveStaff.verses,
    fullStaffElements,
    scale,
    lowestDownwardBeamOrStemY !== -Infinity
      ? { baselineOffsetY: lowestDownwardBeamOrStemY + 15 * scale }
      : undefined
  );

  // Substaff (Voice 2) Lyrics Layout (TASK-39 / TASK-42A)
  const primaryLowestLyricY =
    lyricsLayout.syllables.length > 0
      ? Math.max(...lyricsLayout.syllables.map((s) => s.y))
      : -Infinity;

  const substaffLyricsLayout =
    substaffElements && substaffElements.length > 0 && substaffPositioned.length > 0
      ? computeStaffLyricsLayout(
          substaffElements,
          substaffLyrics || [],
          substaffPositioned,
          centerY,
          substaffVerses,
          undefined,
          scale,
          substaffLyricPlacement === 'below'
            ? {
                placement: 'below',
                baselineOffsetY:
                  primaryLowestLyricY !== -Infinity
                    ? primaryLowestLyricY + 18 * scale
                    : centerY + 38 * scale,
              }
            : {
                placement: 'above',
              }
        )
      : { syllables: [], hyphens: [], verseNumbers: [], extenders: [] };

  // Calculate staff line ending width (TASK-36).
  // - In Page View: the final system terminates flush with the system width (matching the thick stroke outer boundary).
  // - In Ribbon View: extends cleanly 12px * scale past the outer edge of the thick stroke for balanced visual breathing room.
  let staffLineWidth = width;
  if (positionedElements && positionedElements.length > 0) {
    const lastElem = positionedElements[positionedElements.length - 1];
    if (lastElem.element.type === 'bar' && (lastElem.element as BarLineElement).barType === 'final') {
      if (isPageView) {
        staffLineWidth = width;
      } else {
        const finalLayout = getFinalBarlineLayout(lastElem.x, lastElem.width, scale, false);
        const finalBarEnd = finalLayout.ribbonStaffLineEnd;
        staffLineWidth = isActive && cursorIndex >= positionedElements.length ? Math.max(finalBarEnd, width) : finalBarEnd;
      }
    }
  }

  // Calculate dynamic SVG bounding box height to accommodate all verse layers
  const maxPrimaryLyricY =
    lyricsLayout.syllables.length > 0
      ? Math.max(...lyricsLayout.syllables.map((s) => s.y)) + 16 * scale
      : 0;
  const maxSubstaffLyricY =
    substaffLyricsLayout.syllables.length > 0
      ? Math.max(...substaffLyricsLayout.syllables.map((s) => s.y)) + 16 * scale
      : 0;
  const maxLyricY = Math.max(maxPrimaryLyricY, maxSubstaffLyricY);
  const staffSvgHeight = svgHeightOverride !== undefined
    ? Math.max(svgHeightOverride, centerY * 2, maxLyricY + 8 * scale)
    : Math.max(centerY * 2, maxLyricY + 8 * scale);

  return (
    <svg
      ref={svgRef}
      width={width}
      height={staffSvgHeight}
      className={`block cursor-crosshair overflow-visible select-none ${isActive ? 'bg-blue-50/40 border-l-4 border-blue-600' : 'bg-white'}`}
      style={
        drawMode
          ? {
              touchAction: stylusOnly ? 'pan-x pan-y' : 'none',
              WebkitUserSelect: 'none',
              userSelect: 'none',
              WebkitTouchCallout: 'none',
            }
          : undefined
      }
      onMouseDown={drawMode ? undefined : handleMouseDown}
      onClick={drawMode ? undefined : handleClick}
    >
      {/* Staff Lines */}
      {lines.map((l) => (
        <line
          key={l}
          x1={0}
          y1={centerY + l * (STAFF_LINE_SPACING * scale)}
          x2={staffLineWidth}
          y2={centerY + l * (STAFF_LINE_SPACING * scale)}
          stroke="#64748b"
          strokeWidth="1.2"
        />
      ))}

      {/* Initial Clef Label */}
      {(() => {
        const smuflFamily = getSmuflFontFamily(musicFont);
        if (effectiveStaff.initialClef === 'percussion') {
          return (
            <path
              d={MUSIC_GLYPHS.percussionClef}
              transform={`translate(8, ${centerY - 20 * scale}) scale(${scale})`}
              fill="#334155"
              data-testid="initial-clef"
            />
          );
        }
        if (smuflFamily) {
          const glyph =
            effectiveStaff.initialClef === 'treble'
              ? SMUFL_GLYPHS.trebleClef
              : effectiveStaff.initialClef === 'bass'
              ? SMUFL_GLYPHS.bassClef
              : SMUFL_GLYPHS.cClef;
          const clefY =
            effectiveStaff.initialClef === 'treble'
              ? centerY + 10 * scale
              : effectiveStaff.initialClef === 'bass' || effectiveStaff.initialClef === 'tenor'
              ? centerY - 10 * scale
              : centerY;
          return (
            <text
              x={12}
              y={clefY}
              fontFamily={smuflFamily}
              fontSize={`${40 * scale}px`}
              fill="#334155"
              data-testid="initial-clef"
            >
              {glyph}
            </text>
          );
        }
        return (
          <text
            x={12}
            y={
              effectiveStaff.initialClef === 'treble'
                ? centerY + 25 * scale
                : effectiveStaff.initialClef === 'bass'
                ? centerY + 12 * scale
                : effectiveStaff.initialClef === 'tenor'
                ? centerY + 5 * scale
                : centerY + 15 * scale
            }
            fontSize={scale === 1 ? (effectiveStaff.initialClef === 'treble' ? '78' : '62') : `${(effectiveStaff.initialClef === 'treble' ? 78 : 62) * scale}px`}
            fontWeight="bold"
            fill="#334155"
            data-testid="initial-clef"
          >
            {effectiveStaff.initialClef === 'treble' ? '𝄞' : effectiveStaff.initialClef === 'bass' ? '𝄢' : '𝄡'}
          </text>
        );
      })()}

      {/* Render Musical Elements (Voice 1 / Primary) */}
      {positionedElements.map(({ element, x, width: itemWidth }, idx) => {
        if (hiddenIdsSet.has(element.id)) {
          return null;
        }

        let elemWidth: number | undefined = itemWidth;
        if (element.type === 'volta') {
          for (let j = idx + 1; j < positionedElements.length; j++) {
            const nextElem = positionedElements[j];
            if (nextElem.element.type === 'bar' || nextElem.element.type === 'volta') {
              elemWidth = (nextElem.x + (nextElem.element.type === 'bar' ? nextElem.width : 0)) - x;
              break;
            }
          }
          if (elemWidth === undefined) {
            elemWidth = Math.max(60, width - x - 20);
          }
        }

        const beamInfo = element.type === 'note' ? beamedNoteMap.get(element.id) : undefined;

        const isText = element.type === 'text';
        const isTempo = element.type === 'tempo';
        const isKey = element.type === 'key';
        const isClef = element.type === 'clef';
        const isClickable =
          (isText && Boolean(onTextClick)) ||
          (isTempo && Boolean(onTempoClick)) ||
          (isKey && Boolean(onKeyClick)) ||
          (isClef && Boolean(onClefClick));

        const testId = isText
          ? 'text-element-wrapper'
          : isTempo
          ? 'tempo-element-wrapper'
          : isKey
          ? 'key-element-wrapper'
          : isClef
          ? 'clef-element-wrapper'
          : undefined;

        // Smart vertical collision avoidance for above-staff TextElements (part boxes, chords, performance notes)
        let smartTextYOffset = 0;
        if (isText) {
          const textEl = element as TextElement;
          if (textEl.placement !== 'below') {
            const textSpanWidth =
              textEl.category === 'part'
                ? Math.max(32, textEl.text.length * 7.5 + 16)
                : Math.max(24, textEl.text.length * 8 + 8);
            const xMin = x - 8 * scale;
            const xMax = x + textSpanWidth + 10 * scale;

            let highestNoteOrStemY = centerY - 20 * scale;
            const scanCandidates = [
              ...positionedElements.map((p) => ({ pos: p, isSub: false })),
              ...shiftedSubstaffPositioned.map((p) => ({ pos: p, isSub: true })),
            ];
            for (const { pos, isSub } of scanCandidates) {
              if (pos.element.type !== 'note') continue;
              if (pos.x < xMin || pos.x > xMax) continue;
              const nEl = pos.element as NoteElement;
              const pitchYs = (nEl.pitches || []).map((pt) => calculatePitchY(centerY, pt.diatonicOffset, scale));
              if (pitchYs.length === 0) continue;
              const topPitchY = Math.min(...pitchYs);
              highestNoteOrStemY = Math.min(highestNoteOrStemY, topPitchY - 5 * scale);

              const bInfo = isSub ? subBeamedNoteMap.get(nEl.id) : beamedNoteMap.get(nEl.id);
              if (bInfo && bInfo.stemDirection === 'up') {
                highestNoteOrStemY = Math.min(highestNoteOrStemY, bInfo.stemTipY);
              } else if (nEl.duration > 1 && nEl.stemDirection !== 'none') {
                const effDir = bInfo
                  ? bInfo.stemDirection
                  : hasSubstaff
                  ? (isSub ? 'down' : 'up')
                  : nEl.stemDirection === 'auto'
                  ? (nEl.pitches[0].diatonicOffset >= 0 ? 'down' : 'up')
                  : nEl.stemDirection;
                if (effDir === 'up') {
                  const stemLen = (isSub ? 24 : 32) * scale;
                  highestNoteOrStemY = Math.min(highestNoteOrStemY, topPitchY - stemLen);
                }
              }
            }

            const defaultBottomY =
              textEl.category === 'part'
                ? centerY - 28 * scale
                : textEl.category === 'chord'
                ? centerY - 28 * scale
                : centerY - 16 * scale;
            const desiredBottomY = highestNoteOrStemY - 8 * scale;
            if (desiredBottomY < defaultBottomY) {
              smartTextYOffset = desiredBottomY - defaultBottomY;
            }
          }
        }

        return (
          <g
            key={element.id}
            data-testid={testId}
            onMouseDown={
              isClickable
                ? (e) => {
                    e.stopPropagation();
                  }
                : undefined
            }
            onClick={
              isClickable
                ? (e) => {
                    e.stopPropagation();
                    if (isText && onTextClick) onTextClick(element as TextElement, idx);
                    if (isTempo && onTempoClick) onTempoClick(element as TempoElement, idx);
                    if (isKey && onKeyClick) onKeyClick(element as KeySignatureElement, idx);
                    if (isClef && onClefClick) onClefClick(element as ClefElement, idx);
                  }
                : undefined
            }
            className={isClickable ? 'cursor-pointer' : undefined}
          >
            <ElementSvg
              element={
                element.type === 'note' &&
                element.stemDirection === 'auto' &&
                tremoloStemDirectionMap.has(element.id)
                  ? { ...element, stemDirection: tremoloStemDirectionMap.get(element.id)! }
                  : element
              }
              x={x}
              centerY={centerY}
              clef={effectiveStaff.initialClef}
              width={elemWidth}
              scale={scale}
              fonts={fonts}
              beamInfo={
                beamInfo
                  ? {
                      isBeamed: true,
                      stemDirection: beamInfo.stemDirection,
                      stemTipY: beamInfo.stemTipY,
                    }
                  : undefined
              }
              voice={hasSubstaff ? 'voice-1' : undefined}
              hasResolvedTie={resolvedTieNoteIds.has(element.id)}
              isPageView={isPageView}
              isFlushRightBar={
                isPageView &&
                idx === positionedElements.length - 1 &&
                element.type === 'bar' &&
                Math.round(x + (elemWidth ?? 0)) >= Math.round(width) - 2
              }
              textYOffset={smartTextYOffset}
              musicFont={musicFont}
            />
          </g>
        );
      })}

      {/* Render Substaff Elements (Voice 2) */}
      {substaffElements && (
        <g data-testid="substaff-elements">
          {substaffPositioned.map(({ element, x }, idx) => {
            if (hiddenIdsSet.has(element.id)) {
              return null;
            }

            if (element.type === 'bar' || element.type === 'clef' || element.type === 'key' || element.type === 'time') {
              return null;
            }

            let elemWidth: number | undefined;
            if (element.type === 'volta') {
              for (let j = idx + 1; j < substaffPositioned.length; j++) {
                const nextElem = substaffPositioned[j];
                if (nextElem.element.type === 'bar' || nextElem.element.type === 'volta') {
                  elemWidth = (nextElem.x + (nextElem.element.type === 'bar' ? nextElem.width : 0)) - x;
                  break;
                }
              }
              if (elemWidth === undefined) {
                elemWidth = Math.max(60, width - x - 20);
              }
            }

            const beamInfo = element.type === 'note' ? subBeamedNoteMap.get(element.id) : undefined;

            // Check coincidence with Voice 1 noteheads
            let noteheadShift = 0;
            if (element.type === 'note') {
              const v2Offsets = element.pitches.map((p) => p.diatonicOffset);
              const coincidingV1 = positionedElements.find(
                (p) =>
                  p.element.type === 'note' &&
                  Math.abs(p.x - x) < 14 * scale &&
                  (p.element as NoteElement).pitches.some((p1) =>
                    v2Offsets.some((p2) => Math.abs(p1.diatonicOffset - p2) <= 1)
                  )
              );
              if (coincidingV1) {
                noteheadShift = 9 * scale;
              }
            }

            return (
              <g key={`sub-${element.id}`}>
                <ElementSvg
                  element={element}
                  x={x}
                  centerY={centerY}
                  clef={effectiveStaff.initialClef}
                  width={elemWidth}
                  scale={scale}
                  fonts={fonts}
                  musicFont={musicFont}
                  beamInfo={
                    beamInfo
                      ? {
                          isBeamed: true,
                          stemDirection: beamInfo.stemDirection,
                          stemTipY: beamInfo.stemTipY,
                        }
                      : undefined
                  }
                  voice="voice-2"
                  noteheadShift={noteheadShift}
                  hasResolvedTie={resolvedTieNoteIds.has(element.id)}
                />
              </g>
            );
          })}
        </g>
      )}

      {/* Multi-Measure Rests */}
      {multiMeasureRests &&
        multiMeasureRests.map((mm, mmIdx) => {
          const availWidth = Math.max(0, mm.endX - mm.startX);
          const midX = (mm.startX + mm.endX) / 2;
          const hBarWidth = Math.min(availWidth - 20, Math.max(36, availWidth * 0.6));
          const barStartX = midX - hBarWidth / 2;
          const barEndX = midX + hBarWidth / 2;

          return (
            <g
              key={`mm-rest-${mmIdx}-${mm.startX}`}
              data-testid="multi-measure-rest"
              data-count={mm.count}
            >
              {/* Horizontal thick H-bar line */}
              <line
                x1={barStartX}
                y1={centerY}
                x2={barEndX}
                y2={centerY}
                stroke="#0f172a"
                strokeWidth="6"
                strokeLinecap="square"
              />
              {/* Left vertical serif bookend */}
              <line
                x1={barStartX}
                y1={centerY - 10 * scale}
                x2={barStartX}
                y2={centerY + 10 * scale}
                stroke="#0f172a"
                strokeWidth={2.5 * scale}
              />
              {/* Right vertical serif bookend */}
              <line
                x1={barEndX}
                y1={centerY - 10 * scale}
                x2={barEndX}
                y2={centerY + 10 * scale}
                stroke="#0f172a"
                strokeWidth={2.5 * scale}
              />
              {/* Measure count text centered above H-bar */}
              <text
                x={midX}
                y={centerY - 14}
                textAnchor="middle"
                className="font-serif font-bold text-base fill-slate-900 select-none"
              >
                {mm.count}
              </text>
            </g>
          );
        })}

      {/* Metric Beams */}
      {beamedGroups.map((bg, gIdx) => (
        <g key={`beam-group-${gIdx}`} data-testid="beam-group">
          {bg.polygons.map((p, pIdx) => (
            <polygon
              key={`beam-polygon-${gIdx}-${pIdx}`}
              points={p.points}
              fill="#0f172a"
              data-testid="beam-polygon"
            />
          ))}
        </g>
      ))}

      {/* Metric Beams for Substaff */}
      {subBeamedGroups.map((bg, gIdx) => (
        <g key={`sub-beam-group-${gIdx}`} data-testid="beam-group">
          {bg.polygons.map((p, pIdx) => (
            <polygon
              key={`sub-beam-polygon-${gIdx}-${pIdx}`}
              points={p.points}
              fill="#0f172a"
              data-testid="beam-polygon"
            />
          ))}
        </g>
      ))}

      {/* Multi-Note Phrase Slurs */}
      {slurPaths}
      {substaffSlurPaths}

      {/* Tie Spanners (TASK-25) */}
      {tiePaths}
      {substaffTiePaths}

      {/* Hairpin Spanners */}
      {hairpinPaths}
      {substaffHairpinPaths}

      {/* Glissando Spanners (TASK-30) */}
      {glissandoPaths}
      {substaffGlissandoPaths}

      {/* Two-Note Tremolo Spanners */}
      {tremoloPaths}
      {substaffTremoloPaths}

      {/* Ottava Spanners (TASK-31) */}
      {ottavaPaths}
      {substaffOttavaPaths}

      {/* Tuplet Brackets and Numbers */}
      {tupletElements}
      {substaffTupletElements}

      {/* Barline Measure Numbers */}
      {barlineMeasureNodes}

      {/* Visual Selection Box */}
      {selectionBox}

      {/* Staff Lyrics (TASK-18 / TASK-42A) */}
      {lyricsLayout.syllables.map((syl, sIdx) => (
        <text
          key={`lyric-syl-${syl.verseIndex}-${syl.elementId}-${sIdx}`}
          data-testid="staff-lyric-syllable"
          data-verse={syl.verseIndex}
          x={syl.x}
          y={syl.y}
          textAnchor="middle"
          fontFamily={fonts?.staffLyrics?.family || 'Times New Roman'}
          fontSize={`${(fonts?.staffLyrics?.sizePt ?? 11) * scale}pt`}
          fontWeight={fonts?.staffLyrics?.bold ? 'bold' : 'normal'}
          fontStyle={fonts?.staffLyrics?.italic ? 'italic' : 'normal'}
          className="fill-slate-800 select-none cursor-text"
          onDoubleClick={(e) => {
            e.stopPropagation();
            onLyricDoubleClick?.(syl.elementId, syl.verseIndex);
          }}
        >
          {syl.text}
        </text>
      ))}

      {/* Staff Lyric Melisma Extenders (TASK-42A) */}
      {lyricsLayout.extenders?.map((ext, eIdx) => (
        <line
          key={`lyric-ext-${ext.verseIndex}-${eIdx}`}
          data-testid="lyric-extender"
          data-verse={ext.verseIndex}
          x1={ext.x1}
          y1={ext.y}
          x2={ext.x2}
          y2={ext.y}
          stroke="#1e293b"
          strokeWidth={Math.max(1, 1.1 * scale)}
        />
      ))}

      {lyricsLayout.hyphens.map((hyp, hIdx) => (
        <text
          key={`lyric-hyp-${hyp.verseIndex}-${hIdx}`}
          data-testid="staff-lyric-hyphen"
          data-verse={hyp.verseIndex}
          x={hyp.x}
          y={hyp.y}
          textAnchor="middle"
          fontFamily={fonts?.staffLyrics?.family || 'Times New Roman'}
          fontSize={`${(fonts?.staffLyrics?.sizePt ?? 11) * scale}pt`}
          fontWeight={fonts?.staffLyrics?.bold ? 'bold' : 'normal'}
          fontStyle={fonts?.staffLyrics?.italic ? 'italic' : 'normal'}
          className="fill-slate-800 select-none"
        >
          -
        </text>
      ))}

      {/* Staff Lyrics Verse Numbers (TASK-34) */}
      {lyricsLayout.verseNumbers?.map((vn, vnIdx) => (
        <text
          key={`lyric-vn-${vn.verseIndex}-${vnIdx}`}
          data-testid="staff-lyric-verse-number"
          data-verse={vn.verseIndex}
          x={vn.x}
          y={vn.y}
          textAnchor="end"
          fontFamily={fonts?.staffLyrics?.family || 'Times New Roman'}
          fontSize={`${(fonts?.staffLyrics?.sizePt ?? 11) * scale}pt`}
          fontWeight="bold"
          fontStyle="normal"
          className="fill-slate-800 select-none font-bold"
        >
          {vn.text}
        </text>
      ))}

      {/* Substaff (Voice 2) Lyrics (TASK-39 / TASK-42A) */}
      {substaffLyricsLayout.syllables.map((syl, sIdx) => (
        <text
          key={`substaff-lyric-syl-${syl.verseIndex}-${syl.elementId}-${sIdx}`}
          data-testid="substaff-lyric-syllable"
          data-verse={syl.verseIndex}
          data-placement={substaffLyricPlacement}
          x={syl.x}
          y={syl.y}
          textAnchor="middle"
          fontFamily={fonts?.staffLyrics?.family || 'Times New Roman'}
          fontSize={`${(fonts?.staffLyrics?.sizePt ?? 11) * 0.85 * scale}pt`}
          fontWeight={fonts?.staffLyrics?.bold ? 'bold' : 'normal'}
          fontStyle="italic"
          className="fill-indigo-900 select-none"
        >
          {syl.text}
        </text>
      ))}

      {substaffLyricsLayout.extenders?.map((ext, eIdx) => (
        <line
          key={`substaff-lyric-ext-${ext.verseIndex}-${eIdx}`}
          data-testid="substaff-lyric-extender"
          data-verse={ext.verseIndex}
          x1={ext.x1}
          y1={ext.y}
          x2={ext.x2}
          y2={ext.y}
          stroke="#312e81"
          strokeWidth={Math.max(0.9, 1.0 * scale)}
        />
      ))}

      {substaffLyricsLayout.hyphens.map((hyp, hIdx) => (
        <text
          key={`substaff-lyric-hyp-${hyp.verseIndex}-${hIdx}`}
          data-testid="substaff-lyric-hyphen"
          data-verse={hyp.verseIndex}
          x={hyp.x}
          y={hyp.y}
          textAnchor="middle"
          fontFamily={fonts?.staffLyrics?.family || 'Times New Roman'}
          fontSize={`${(fonts?.staffLyrics?.sizePt ?? 11) * 0.85 * scale}pt`}
          fontWeight={fonts?.staffLyrics?.bold ? 'bold' : 'normal'}
          fontStyle="italic"
          className="fill-indigo-900 select-none"
        >
          -
        </text>
      ))}

      {substaffLyricsLayout.verseNumbers?.map((vn, vnIdx) => (
        <text
          key={`substaff-lyric-vn-${vn.verseIndex}-${vnIdx}`}
          data-testid="substaff-lyric-verse-number"
          data-verse={vn.verseIndex}
          x={vn.x}
          y={vn.y}
          textAnchor="end"
          fontFamily={fonts?.staffLyrics?.family || 'Times New Roman'}
          fontSize={`${(fonts?.staffLyrics?.sizePt ?? 11) * scale}pt`}
          fontWeight="bold"
          fontStyle="normal"
          className="fill-indigo-900 select-none font-bold"
        >
          {vn.text}
        </text>
      ))}

      {/* Inline Lyric Input Editor (TASK-39) */}
      {isActive && activeLyricInput && (() => {
        const targetPos = positionedElements.find((p) => p.element.id === activeLyricInput.noteId);
        if (!targetPos || targetPos.element.type !== 'note') return null;
        const targetNote = targetPos.element as NoteElement;
        const targetNoteX = getElementVisualCenterX(targetNote, targetPos.x);

        // Find baseline Y for active verse
        const activeVerse = activeLyricInput.verseIndex || 0;
        const existingSyl = lyricsLayout.syllables.find(
          (s) => s.elementId === activeLyricInput.noteId && s.verseIndex === activeVerse
        );
        const baselineY = existingSyl
          ? existingSyl.y
          : centerY + 38 * scale + activeVerse * (16 * scale);

        const currentVal =
          targetNote.lyrics?.[activeVerse] ?? (activeVerse === 0 ? targetNote.lyric ?? '' : '');

        return (
          <InlineLyricInput
            key={`inline-lyric-${activeLyricInput.noteId}-${activeVerse}`}
            x={targetNoteX}
            y={baselineY}
            verseIndex={activeVerse}
            initialValue={currentVal}
            onCommit={(val, options) => onCommitLyric?.(val, options)}
            onCancel={() => onCancelLyric?.()}
          />
        );
      })()}

      {/* Active Cursor and Ghost Note */}
      {isActive && !drawMode && (
        <>
          <CursorSvg x={cursorX} centerY={centerY} scale={scale} />
          <GhostNoteSvg
            x={cursorX + 6 * scale}
            centerY={centerY}
            diatonicOffset={pitchOffset}
            scale={scale}
            notehead={activeNotehead}
            isPercussion={
              effectiveStaff.initialClef === 'percussion' ||
              effectiveStaff.instrument === 'drum-kit' ||
              effectiveStaff.instrument === 'percussion'
            }
          />
        </>
      )}

      {/* Freehand Ink Drawing & Lasso Selection Overlay (iPad / Stylus / Touch / Mouse) */}
      {drawMode && onInkRecognized && (
        <InkOverlaySvg
          width={width}
          height={staffSvgHeight}
          centerY={centerY}
          scale={scale}
          clef={effectiveStaff.initialClef}
          positionedElements={positionedElements}
          stylusOnly={stylusOnly}
          drawTool={drawTool}
          onRecognized={onInkRecognized}
          onUnrecognized={onInkUnrecognized}
          onLassoSelect={onLassoSelect}
          onMovePitchDrag={onMovePitchDrag}
          onMoveHorizontalDrag={onMoveHorizontalDrag}
          onPanScroll={onPanScroll}
        />
      )}
    </svg>
  );
};
