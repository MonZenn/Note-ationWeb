import {
  AccidentalType,
  ClefType,
  DurationValue,
  MusicElement,
  NoteArticulation,
  NoteElement,
} from '../../types/score';
import { STAFF_LINE_SPACING, calculatePitchY, getElementVisualCenterX } from '../layout/geometry';
import { diatonicOffsetToMidi } from '../../utils/pitchUtils';

export interface InkPoint {
  x: number;
  y: number;
  t?: number;
}

export interface InkStroke {
  points: InkPoint[];
}

export interface InkPositionedElement {
  element: MusicElement;
  x: number;
  width: number;
}

export interface InkStaffContext {
  centerY: number;
  scale: number;
  clef: ClefType;
  positionedElements: InkPositionedElement[];
}

export type RecognizedInkAction =
  | {
      kind: 'note';
      duration: DurationValue;
      diatonicOffset: number;
      insertIndex: number;
      chordTargetIndex?: number;
      label: string;
    }
  | {
      kind: 'rest';
      duration: DurationValue;
      insertIndex: number;
      label: string;
    }
  | {
      kind: 'barline';
      insertIndex: number;
      label: string;
    }
  | {
      kind: 'accidental';
      accidental: AccidentalType;
      targetNoteIndex?: number;
      label: string;
    }
  | {
      kind: 'articulation';
      articulation: NoteArticulation;
      targetIndex: number;
      label: string;
    }
  | {
      kind: 'dot';
      targetIndex: number;
      label: string;
    }
  | {
      kind: 'slur';
      startIndex: number;
      endIndex: number;
      label: string;
    }
  | {
      kind: 'tie';
      targetIndex: number;
      label: string;
    }
  | {
      kind: 'beam';
      startIndex: number;
      endIndex: number;
      label: string;
    }
  | {
      kind: 'tuplet';
      actual: number;
      normal: number;
      startIndex: number;
      endIndex: number;
      label: string;
    }
  | {
      kind: 'upgrade-duration';
      targetIndex: number;
      duration: DurationValue;
      label: string;
    }
  | {
      kind: 'erase';
      targetIndex: number;
      label: string;
    }
  | {
      kind: 'open-lyric';
      noteId: string;
      targetIndex: number;
      label: string;
    };

interface StrokeMetrics {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  width: number;
  height: number;
  cx: number;
  cy: number;
  pathLength: number;
  startEndDist: number;
  xReversals: number;
  yReversals: number;
  first: InkPoint;
  last: InkPoint;
}

const NOTE_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

export function yToDiatonicOffset(y: number, centerY: number, scale: number = 1.0): number {
  const stepPx = (STAFF_LINE_SPACING / 2) * scale;
  const raw = Math.round((centerY - y) / stepPx);
  return Math.max(-12, Math.min(12, raw));
}

export function diatonicOffsetToPitchLabel(offset: number, clef: ClefType): string {
  if (clef === 'percussion') return `Line ${offset}`;
  const midi = diatonicOffsetToMidi(offset, clef);
  const name = NOTE_NAMES[((midi % 12) + 12) % 12];
  const octave = Math.floor(midi / 12) - 1;
  return `${name}${octave}`;
}

function computeStrokeMetrics(stroke: InkStroke, scale: number): StrokeMetrics {
  const pts = stroke.points;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let pathLength = 0;

  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
    if (i > 0) {
      pathLength += Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y);
    }
  }

  // Count significant direction reversals (debounced by 4 * scale to ignore hand jitter)
  const revThresh = 4 * scale;
  let xReversals = 0;
  let lastXDir = 0;
  let anchorX = pts[0]?.x ?? 0;

  let yReversals = 0;
  let lastYDir = 0;
  let anchorY = pts[0]?.y ?? 0;

  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i].x - anchorX;
    if (Math.abs(dx) >= revThresh) {
      const dir = dx > 0 ? 1 : -1;
      if (lastXDir !== 0 && dir !== lastXDir) {
        xReversals++;
      }
      lastXDir = dir;
      anchorX = pts[i].x;
    }

    const dy = pts[i].y - anchorY;
    if (Math.abs(dy) >= revThresh) {
      const dir = dy > 0 ? 1 : -1;
      if (lastYDir !== 0 && dir !== lastYDir) {
        yReversals++;
      }
      lastYDir = dir;
      anchorY = pts[i].y;
    }
  }

  const first = pts[0] || { x: 0, y: 0 };
  const last = pts[pts.length - 1] || first;
  const width = Math.max(0, maxX - minX);
  const height = Math.max(0, maxY - minY);

  return {
    minX,
    maxX,
    minY,
    maxY,
    width,
    height,
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
    pathLength,
    startEndDist: Math.hypot(last.x - first.x, last.y - first.y),
    xReversals,
    yReversals,
    first,
    last,
  };
}

function findInsertIndex(x: number, positioned: InkPositionedElement[]): number {
  for (let i = 0; i < positioned.length; i++) {
    const item = positioned[i];
    const center = getElementVisualCenterX(item.element, item.x);
    if (x < center) {
      return i;
    }
  }
  return positioned.length;
}

function findNearestNote(
  x: number,
  positioned: InkPositionedElement[],
  maxDist: number
): { index: number; item: InkPositionedElement; dist: number } | null {
  let best: { index: number; item: InkPositionedElement; dist: number } | null = null;
  for (let i = 0; i < positioned.length; i++) {
    const item = positioned[i];
    if (item.element.type !== 'note') continue;
    const cx = getElementVisualCenterX(item.element, item.x);
    const dist = Math.abs(x - cx);
    if (dist <= maxDist && (!best || dist < best.dist)) {
      best = { index: i, item, dist };
    }
  }
  return best;
}

function findNearestElement(
  x: number,
  positioned: InkPositionedElement[],
  maxDist: number
): { index: number; item: InkPositionedElement; dist: number } | null {
  let best: { index: number; item: InkPositionedElement; dist: number } | null = null;
  for (let i = 0; i < positioned.length; i++) {
    const item = positioned[i];
    const cx = getElementVisualCenterX(item.element, item.x);
    const dist = Math.abs(x - cx);
    if (dist <= maxDist && (!best || dist < best.dist)) {
      best = { index: i, item, dist };
    }
  }
  return best;
}

function isVerticalStroke(m: StrokeMetrics, scale: number): boolean {
  return m.height >= 12 * scale && m.height >= Math.max(1, m.width) * 1.15;
}

function isCombinedHeadStemStroke(m: StrokeMetrics, scale: number): boolean {
  return m.height >= 16 * scale && m.height >= Math.max(1, m.width) * 0.75 && m.width <= 34 * scale;
}

function isHorizontalStroke(m: StrokeMetrics, scale: number): boolean {
  return m.width >= 7 * scale && m.width >= Math.max(1, m.height) * 1.5;
}

function isCompactNotehead(m: StrokeMetrics, scale: number): boolean {
  const maxDim = Math.max(m.width, m.height);
  return maxDim >= 3.5 * scale && maxDim <= 34 * scale && m.height <= 28 * scale && m.width <= 36 * scale;
}

function isFilledNotehead(m: StrokeMetrics, scale: number): boolean {
  // Filled noteheads either have a tiny tight dot/blob OR scribbled interior path length >> oval perimeter
  const maxDim = Math.max(m.width, m.height);
  if (maxDim <= 8 * scale) return true;
  const approxPerimeter = Math.PI * ((m.width + m.height) / 2);
  return m.pathLength > approxPerimeter * 1.45 || m.xReversals >= 3 || m.yReversals >= 3;
}

function durationLabel(d: DurationValue): string {
  switch (d) {
    case 1:
      return 'Whole Note';
    case 2:
      return 'Half Note';
    case 4:
      return 'Quarter Note';
    case 8:
      return 'Eighth Note';
    case 16:
      return '16th Note';
    default:
      return 'Note';
  }
}

/**
 * Returns true if a single completed stroke is an unambiguous instant gesture
 * (barline, scribble-to-erase, beam, slur/tie, staccato/dot/lyric tap, tenuto, accent)
 * so the UI can commit immediately with zero delay.
 */
export function shouldCommitImmediately(strokes: InkStroke[], ctx: InkStaffContext): boolean {
  if (strokes.length !== 1) return false;
  const action = recognizeMusicInk(strokes, ctx);
  if (!action) return false;
  return (
    action.kind === 'erase' ||
    action.kind === 'barline' ||
    action.kind === 'beam' ||
    action.kind === 'slur' ||
    action.kind === 'tie' ||
    action.kind === 'tuplet' ||
    action.kind === 'dot' ||
    action.kind === 'articulation' ||
    action.kind === 'open-lyric'
  );
}

/**
 * Recognizes one or more freehand ink strokes drawn on a staff into a concrete notation action.
 */
export function recognizeMusicInk(
  strokes: InkStroke[],
  ctx: InkStaffContext
): RecognizedInkAction | null {
  const validStrokes = strokes.filter((s) => s.points && s.points.length > 0);
  if (validStrokes.length === 0) return null;

  const { centerY, scale, clef, positionedElements } = ctx;
  const metrics = validStrokes.map((s) => computeStrokeMetrics(s, scale));

  // 1. SINGLE-STROKE GESTURES
  if (validStrokes.length === 1) {
    const m = metrics[0];
    const pts = validStrokes[0].points;
    const diag = Math.hypot(m.width, m.height);

    // 1A. Scribble-to-Erase (rapid back-and-forth zig-zag over an existing element)
    if (
      (m.xReversals >= 3 || m.yReversals >= 3) &&
      diag >= 14 * scale &&
      m.pathLength >= diag * 2.8
    ) {
      const target = findNearestElement(m.cx, positionedElements, Math.max(20 * scale, m.width * 0.6));
      if (target) {
        return {
          kind: 'erase',
          targetIndex: target.index,
          label: `Erased ${target.item.element.type}`,
        };
      }
    }

    // 1B. Tiny Tap / Dot (staccato, augmentation dot, or lyric tap below staff)
    if (Math.max(m.width, m.height) <= 8.5 * scale) {
      // Tap in lyric zone below staff -> open inline lyric input for note above
      if (m.cy >= centerY + 28 * scale) {
        const noteTarget = findNearestNote(m.cx, positionedElements, 24 * scale);
        if (noteTarget) {
          return {
            kind: 'open-lyric',
            noteId: noteTarget.item.element.id,
            targetIndex: noteTarget.index,
            label: 'Edit Lyric',
          };
        }
      }

      // Check for augmentation dot (to the right of an existing notehead)
      for (let i = 0; i < positionedElements.length; i++) {
        const item = positionedElements[i];
        if (item.element.type !== 'note') continue;
        const noteCx = getElementVisualCenterX(item.element, item.x);
        const dx = m.cx - noteCx;
        if (dx >= 5 * scale && dx <= 24 * scale) {
          const noteEl = item.element as NoteElement;
          const nearPitch = noteEl.pitches.some(
            (p) => Math.abs(m.cy - calculatePitchY(centerY, p.diatonicOffset, scale)) <= 11 * scale
          );
          if (nearPitch) {
            return {
              kind: 'dot',
              targetIndex: i,
              label: 'Augmentation Dot',
            };
          }
        }
      }

      // Check for staccato dot (directly above or below an existing notehead)
      const nearNote = findNearestNote(m.cx, positionedElements, 18 * scale);
      if (nearNote) {
        return {
          kind: 'articulation',
          articulation: 'staccato',
          targetIndex: nearNote.index,
          label: 'Staccato',
        };
      }

      // Otherwise treat tiny tap directly on the staff as a quick quarter note
      const offset = yToDiatonicOffset(m.cy, centerY, scale);
      const insertIndex = findInsertIndex(m.cx, positionedElements);
      return {
        kind: 'note',
        duration: 4,
        diatonicOffset: offset,
        insertIndex,
        label: `Quarter Note ${diatonicOffsetToPitchLabel(offset, clef)}`,
      };
    }

    // 1C. Tall Vertical Barline spanning staff lines
    if (
      m.height >= 28 * scale &&
      m.width <= 12 * scale &&
      m.height / Math.max(1, m.width) >= 2.8 &&
      m.minY <= centerY - 10 * scale &&
      m.maxY >= centerY + 10 * scale &&
      m.xReversals <= 1 &&
      m.yReversals === 0
    ) {
      return {
        kind: 'barline',
        insertIndex: findInsertIndex(m.cx, positionedElements),
        label: 'Barline',
      };
    }

    // 1D. Wide Horizontal Stroke Across 2+ Notes: Beam OR Slur/Tie
    if (m.width >= 24 * scale) {
      const spannedNotes = positionedElements
        .map((item, idx) => ({ item, idx, cx: getElementVisualCenterX(item.element, item.x) }))
        .filter(
          (entry) =>
            entry.item.element.type === 'note' &&
            entry.cx >= m.minX - 14 * scale &&
            entry.cx <= m.maxX + 14 * scale
        );

      if (spannedNotes.length >= 2) {
        // Measure curvature: compare midpoint Y against straight line between first & last points
        const midPt = pts[Math.floor(pts.length / 2)];
        const expectedMidY = (m.first.y + m.last.y) / 2;
        const archHeight = Math.abs(midPt.y - expectedMidY);
        const slope = Math.abs(m.last.y - m.first.y) / Math.max(1, m.width);

        if (archHeight >= 4.5 * scale && m.width >= 26 * scale) {
          const firstIdx = spannedNotes[0].idx;
          const lastIdx = spannedNotes[spannedNotes.length - 1].idx;
          // If exactly 2 adjacent notes share a pitch, it's a Tie; otherwise Slur
          if (spannedNotes.length === 2) {
            const n1 = spannedNotes[0].item.element as NoteElement;
            const n2 = spannedNotes[1].item.element as NoteElement;
            const sharesPitch = n1.pitches.some((p1) =>
              n2.pitches.some((p2) => p1.diatonicOffset === p2.diatonicOffset)
            );
            if (sharesPitch) {
              return { kind: 'tie', targetIndex: firstIdx, label: 'Tie' };
            }
          }
          return {
            kind: 'slur',
            startIndex: firstIdx,
            endIndex: lastIdx,
            label: 'Slur',
          };
        }

        // Straightish line across stem tips -> Beam
        if (archHeight < 5.5 * scale && slope <= 0.55) {
          return {
            kind: 'beam',
            startIndex: spannedNotes[0].idx,
            endIndex: spannedNotes[spannedNotes.length - 1].idx,
            label: 'Beam Notes',
          };
        }
      }
    }

    // 1D2. Hand-drawn Triplet "3" above or below a group of 3 notes
    if (
      (m.cy < centerY - 14 * scale || m.cy > centerY + 14 * scale) &&
      m.height >= 10 * scale &&
      m.height <= 30 * scale &&
      m.width >= 5 * scale &&
      m.width <= 22 * scale &&
      m.xReversals >= 2
    ) {
      const noteEntries = positionedElements
        .map((item, idx) => ({ item, idx, cx: getElementVisualCenterX(item.element, item.x) }))
        .filter((e) => e.item.element.type === 'note');
      if (noteEntries.length >= 3) {
        // Find the 3-note window whose horizontal center is closest to the drawn '3'
        let bestWin: { startIdx: number; endIdx: number; dist: number } | null = null;
        for (let i = 0; i <= noteEntries.length - 3; i++) {
          const wStart = noteEntries[i];
          const wEnd = noteEntries[i + 2];
          const wMidX = (wStart.cx + wEnd.cx) / 2;
          const dist = Math.abs(m.cx - wMidX);
          if (dist <= 45 * scale && (!bestWin || dist < bestWin.dist)) {
            bestWin = { startIdx: wStart.idx, endIdx: wEnd.idx, dist };
          }
        }
        if (bestWin) {
          return {
            kind: 'tuplet',
            actual: 3,
            normal: 2,
            startIndex: bestWin.startIdx,
            endIndex: bestWin.endIdx,
            label: 'Triplet (3:2)',
          };
        }
      }
    }

    // 1E. Accent (>) directly above/below a notehead
    if (
      m.width >= 8 * scale &&
      m.width <= 24 * scale &&
      m.height >= 6 * scale &&
      m.height <= 18 * scale &&
      m.xReversals === 1 &&
      m.first.x < m.cx &&
      m.last.x < m.cx
    ) {
      const nearNote = findNearestNote(m.cx, positionedElements, 18 * scale);
      if (nearNote) {
        return {
          kind: 'articulation',
          articulation: 'accent',
          targetIndex: nearNote.index,
          label: 'Accent',
        };
      }
    }

    // 1F. Short Horizontal Dash: Tenuto (above/below note) OR Half Rest (inside staff)
    if (m.width >= 8 * scale && m.width <= 24 * scale && m.height <= 6 * scale) {
      const nearNote = findNearestNote(m.cx, positionedElements, 16 * scale);
      if (nearNote) {
        return {
          kind: 'articulation',
          articulation: 'tenuto',
          targetIndex: nearNote.index,
          label: 'Tenuto',
        };
      }
      if (Math.abs(m.cy - centerY) <= 14 * scale) {
        return {
          kind: 'rest',
          duration: 2,
          insertIndex: findInsertIndex(m.cx, positionedElements),
          label: 'Half Rest',
        };
      }
    }

    // 1G. Quarter Rest (vertical zig-zag inside staff with >=2 X-reversals)
    if (
      m.height >= 18 * scale &&
      m.height <= 48 * scale &&
      m.width >= 6 * scale &&
      m.width <= 22 * scale &&
      m.xReversals >= 2 &&
      m.startEndDist >= 12 * scale
    ) {
      return {
        kind: 'rest',
        duration: 4,
        insertIndex: findInsertIndex(m.cx, positionedElements),
        label: 'Quarter Rest',
      };
    }

    // 1H. Whole Note (closed or nearly-closed compact oval, no stem)
    if (
      isCompactNotehead(m, scale) &&
      m.startEndDist <= Math.max(m.width, m.height) * 0.72 &&
      m.pathLength >= 14 * scale &&
      !isFilledNotehead(m, scale)
    ) {
      const offset = yToDiatonicOffset(m.cy, centerY, scale);
      const chordHit = findNearestNote(m.cx, positionedElements, 16 * scale);
      return {
        kind: 'note',
        duration: 1,
        diatonicOffset: offset,
        insertIndex: findInsertIndex(m.cx, positionedElements),
        ...(chordHit ? { chordTargetIndex: chordHit.index } : {}),
        label: `${chordHit ? 'Chord ' : ''}Whole Note ${diatonicOffsetToPitchLabel(offset, clef)}`,
      };
    }

    // 1I. Single-Stroke Flat (b): tall vertical downstroke followed by small loop on lower-right
    if (
      m.height >= 20 * scale &&
      m.width >= 7 * scale &&
      m.width <= 20 * scale &&
      m.first.y < m.cy - 4 * scale &&
      m.last.y >= m.cy - 2 * scale &&
      m.maxX > m.first.x + 5 * scale
    ) {
      const rightNote = positionedElements.findIndex(
        (item) => item.element.type === 'note' && item.x >= m.cx && item.x - m.cx <= 36 * scale
      );
      return {
        kind: 'accidental',
        accidental: 'flat',
        ...(rightNote !== -1 ? { targetNoteIndex: rightNote } : {}),
        label: 'Flat (♭)',
      };
    }

    // 1J. Single-Stroke Stemmed Note (head + stem in one continuous stroke, forgiving on iPad glass)
    if (m.height >= 16 * scale && m.width <= 38 * scale) {
      // Determine whether the notehead cluster is at the bottom (stem up) or top (stem down)
      const midY = m.cy;
      const topPts = pts.filter((p) => p.y < midY);
      const botPts = pts.filter((p) => p.y >= midY);
      const topSpreadX =
        topPts.length > 0 ? Math.max(...topPts.map((p) => p.x)) - Math.min(...topPts.map((p) => p.x)) : 0;
      const botSpreadX =
        botPts.length > 0 ? Math.max(...botPts.map((p) => p.x)) - Math.min(...botPts.map((p) => p.x)) : 0;

      const headY =
        botSpreadX >= topSpreadX
          ? m.maxY - 4 * scale
          : m.minY + 4 * scale;
      const offset = yToDiatonicOffset(headY, centerY, scale);
      const chordHit = findNearestNote(m.cx, positionedElements, 16 * scale);
      const hasFlag = Math.min(topSpreadX, botSpreadX) >= 5 * scale || m.yReversals >= 1;
      const duration: DurationValue = hasFlag ? 8 : 4;
      return {
        kind: 'note',
        duration,
        diatonicOffset: offset,
        insertIndex: findInsertIndex(m.cx, positionedElements),
        ...(chordHit ? { chordTargetIndex: chordHit.index } : {}),
        label: `${chordHit ? 'Chord ' : ''}${durationLabel(duration)} ${diatonicOffsetToPitchLabel(offset, clef)}`,
      };
    }

    // 1K. Short diagonal flag flick directly next to an existing note's stem -> upgrade duration (4 -> 8 -> 16)
    if (
      m.width >= 5 * scale &&
      m.width <= 24 * scale &&
      m.height >= 4 * scale &&
      m.height <= 24 * scale &&
      m.last.x > m.first.x
    ) {
      const nearNote = findNearestNote(m.first.x, positionedElements, 20 * scale);
      if (nearNote && nearNote.item.element.type === 'note') {
        const curDur = (nearNote.item.element as NoteElement).duration;
        const nextDur: DurationValue = curDur <= 4 ? 8 : curDur === 8 ? 16 : 32;
        return {
          kind: 'upgrade-duration',
          targetIndex: nearNote.index,
          duration: nextDur,
          label: `Flag -> ${durationLabel(nextDur)}`,
        };
      }
    }

    // 1L. Forgiving Fallback: compact filled dot/blob drawn on the staff -> Quarter Note at that pitch
    if (isCompactNotehead(m, scale) && Math.abs(m.cy - centerY) <= 45 * scale) {
      const offset = yToDiatonicOffset(m.cy, centerY, scale);
      const chordHit = findNearestNote(m.cx, positionedElements, 16 * scale);
      return {
        kind: 'note',
        duration: 4,
        diatonicOffset: offset,
        insertIndex: findInsertIndex(m.cx, positionedElements),
        ...(chordHit ? { chordTargetIndex: chordHit.index } : {}),
        label: `${chordHit ? 'Chord ' : ''}Quarter Note ${diatonicOffsetToPitchLabel(offset, clef)}`,
      };
    }

    return null;
  }

  // 2. MULTI-STROKE SYMBOLS (2+ strokes)
  const overallMinX = Math.min(...metrics.map((m) => m.minX));
  const overallMaxX = Math.max(...metrics.map((m) => m.maxX));
  const overallCx = (overallMinX + overallMaxX) / 2;

  const verticalIndices: number[] = [];
  const horizontalIndices: number[] = [];
  metrics.forEach((m, idx) => {
    if (isVerticalStroke(m, scale)) verticalIndices.push(idx);
    else if (isHorizontalStroke(m, scale)) horizontalIndices.push(idx);
  });

  // 2A. Sharp (#): >=2 vertical strokes + >=1 horizontal/slanted strokes
  if (validStrokes.length >= 3 && verticalIndices.length >= 2 && horizontalIndices.length >= 1) {
    const rightNote = positionedElements.findIndex(
      (item) => item.element.type === 'note' && item.x >= overallCx && item.x - overallCx <= 38 * scale
    );
    return {
      kind: 'accidental',
      accidental: 'sharp',
      ...(rightNote !== -1 ? { targetNoteIndex: rightNote } : {}),
      label: 'Sharp (♯)',
    };
  }

  // 2B. Natural (♮): 2 strokes both having L-like bends (both width & height moderate, no tiny compact oval)
  if (
    validStrokes.length === 2 &&
    metrics.every((m) => m.height >= 12 * scale && m.width >= 5 * scale && m.startEndDist >= 10 * scale) &&
    verticalIndices.length === 0
  ) {
    const rightNote = positionedElements.findIndex(
      (item) => item.element.type === 'note' && item.x >= overallCx && item.x - overallCx <= 38 * scale
    );
    return {
      kind: 'accidental',
      accidental: 'natural',
      ...(rightNote !== -1 ? { targetNoteIndex: rightNote } : {}),
      label: 'Natural (♮)',
    };
  }

  // 2C. Multi-Stroke Note (Head + Stem + optional 1 or 2 Flags) OR 2-stroke Flat (b)
  if (verticalIndices.length >= 1) {
    // Pick the tallest vertical stroke as the stem
    const stemIdx = verticalIndices.reduce((best, idx) =>
      metrics[idx].height > metrics[best].height ? idx : best
    );
    const stem = metrics[stemIdx];
    const otherIndices = metrics.map((_, i) => i).filter((i) => i !== stemIdx);

    // Find notehead candidate among remaining strokes (compact closed/curved head near top or bottom of stem;
    // exclude straight diagonal flag flicks so combined head+stem + flag(s) falls through to 2D)
    let headIdx = -1;
    let bestHeadScore = Infinity;
    for (const idx of otherIndices) {
      const m = metrics[idx];
      if (!isCompactNotehead(m, scale)) continue;
      const isStraightDiagonalFlag =
        m.width >= 6 * scale &&
        m.height >= 4 * scale &&
        m.startEndDist >= m.pathLength * 0.85 &&
        m.last.x > m.first.x;
      if (isStraightDiagonalFlag) continue;
      const distToTop = Math.abs(m.cy - stem.minY);
      const distToBot = Math.abs(m.cy - stem.maxY);
      const endDist = Math.min(distToTop, distToBot);
      if (endDist < bestHeadScore) {
        bestHeadScore = endDist;
        headIdx = idx;
      }
    }

    if (headIdx !== -1) {
      const head = metrics[headIdx];
      // Check if this is actually a 2-stroke Flat (b): loop strictly to the RIGHT of the stem near bottom, open curve
      if (
        validStrokes.length === 2 &&
        head.cx > stem.cx + 3 * scale &&
        head.cy > stem.cy &&
        head.startEndDist > head.height * 0.45 &&
        !isFilledNotehead(head, scale)
      ) {
        const rightNote = positionedElements.findIndex(
          (item) => item.element.type === 'note' && item.x >= overallCx && item.x - overallCx <= 38 * scale
        );
        return {
          kind: 'accidental',
          accidental: 'flat',
          ...(rightNote !== -1 ? { targetNoteIndex: rightNote } : {}),
          label: 'Flat (♭)',
        };
      }

      // Count flag strokes anywhere near the stem (very forgiving for hand-drawn 8th/16th flags)
      const flagIndices = otherIndices.filter((idx) => {
        if (idx === headIdx) return false;
        const m = metrics[idx];
        return Math.abs(m.cx - stem.cx) <= 32 * scale;
      });

      let duration: DurationValue;
      if (flagIndices.length >= 2) {
        duration = 16;
      } else if (flagIndices.length === 1) {
        duration = 8;
      } else {
        duration = isFilledNotehead(head, scale) ? 4 : 2;
      }

      const offset = yToDiatonicOffset(head.cy, centerY, scale);
      const chordHit = findNearestNote(head.cx, positionedElements, 16 * scale);
      return {
        kind: 'note',
        duration,
        diatonicOffset: offset,
        insertIndex: findInsertIndex(head.cx, positionedElements),
        ...(chordHit ? { chordTargetIndex: chordHit.index } : {}),
        label: `${chordHit ? 'Chord ' : ''}${durationLabel(duration)} ${diatonicOffsetToPitchLabel(offset, clef)}`,
      };
    }
  }

  // 2D. Combined Head+Stem Stroke (drawn in 1 stroke) + 1 or 2 Flag Strokes -> 8th or 16th Note!
  const combinedCandidates = metrics
    .map((m, idx) => ({ m, idx }))
    .filter(({ m }) => isCombinedHeadStemStroke(m, scale));

  if (combinedCandidates.length >= 1 && validStrokes.length >= 2) {
    const main = combinedCandidates.reduce((best, cur) => (cur.m.height > best.m.height ? cur : best));
    const mainPts = validStrokes[main.idx].points;
    const midY = main.m.cy;
    const topPts = mainPts.filter((p) => p.y < midY);
    const botPts = mainPts.filter((p) => p.y >= midY);
    const topSpread =
      topPts.length > 0 ? Math.max(...topPts.map((p) => p.x)) - Math.min(...topPts.map((p) => p.x)) : 0;
    const botSpread =
      botPts.length > 0 ? Math.max(...botPts.map((p) => p.x)) - Math.min(...botPts.map((p) => p.x)) : 0;

    const headAtBottom = botSpread >= topSpread;
    const headY = headAtBottom ? main.m.maxY - 4 * scale : main.m.minY + 4 * scale;
    const flagEndY = headAtBottom ? main.m.minY : main.m.maxY;

    const flagStrokes = metrics
      .map((m, idx) => ({ m, idx }))
      .filter(
        ({ m, idx }) =>
          idx !== main.idx &&
          Math.abs(m.cy - flagEndY) <= Math.max(18 * scale, main.m.height * 0.8) &&
          Math.max(m.width, m.height) <= 26 * scale
      );

    if (flagStrokes.length >= 1) {
      const duration: DurationValue = flagStrokes.length >= 2 ? 16 : 8;
      const offset = yToDiatonicOffset(headY, centerY, scale);
      const chordHit = findNearestNote(main.m.cx, positionedElements, 16 * scale);
      return {
        kind: 'note',
        duration,
        diatonicOffset: offset,
        insertIndex: findInsertIndex(main.m.cx, positionedElements),
        ...(chordHit ? { chordTargetIndex: chordHit.index } : {}),
        label: `${chordHit ? 'Chord ' : ''}${durationLabel(duration)} ${diatonicOffsetToPitchLabel(offset, clef)}`,
      };
    }
  }

  return null;
}
