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
import { getLoadedHomusCnnModel, HomusClassName } from './homusCnn';
import {
  CalibrationSymbolId,
  classifyWithUserProfile,
  loadUserInkProfile,
} from './userInkProfile';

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

export type RecognizedInkAction = (
  | {
      kind: 'note';
      duration: DurationValue;
      dots?: number;
      diatonicOffset: number;
      extraDiatonicOffsets?: number[];
      insertIndex: number;
      chordTargetIndex?: number;
      label: string;
    }
  | {
      kind: 'rest';
      duration: DurationValue;
      dots?: number;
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
      forceDuration?: DurationValue;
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
    }
) & {
  aiConfidence?: number;
  alternatives?: RecognizedInkAction[];
  rawStrokes?: InkStroke[];
};

export function actionToCalibrationSymbolId(action: RecognizedInkAction): CalibrationSymbolId | null {
  switch (action.kind) {
    case 'note': {
      const pitchCount = 1 + (action.extraDiatonicOffsets?.length ?? 0);
      if (pitchCount >= 3) return 'chord-triple';
      if (pitchCount === 2) return 'chord-double';
      switch (action.duration) {
        case 1:
          return 'whole-note';
        case 2:
          return 'half-note';
        case 4:
          return 'quarter-note';
        case 8:
          return 'eighth-note';
        case 16:
          return 'sixteenth-note';
        default:
          return null;
      }
    }
    case 'rest':
      if (action.duration === 4) return 'quarter-rest';
      if (action.duration === 8) return 'eighth-rest';
      return null;
    case 'barline':
      return 'barline';
    case 'accidental':
      if (action.accidental === 'sharp' || action.accidental === 'flat' || action.accidental === 'natural') {
        return action.accidental;
      }
      return null;
    case 'beam':
      return action.forceDuration === 16 ? 'beamed-sixteenth' : 'beamed-eighth';
    default:
      return null;
  }
}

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
  // Forgiving of naturally tilted handwritten stems (up to ~40° slant)
  return m.height >= 11 * scale && m.height >= Math.max(1, m.width) * 1.0;
}

function isCombinedHeadStemStroke(m: StrokeMetrics, scale: number): boolean {
  return m.height >= 15 * scale && m.height >= Math.max(1, m.width) * 0.7 && m.width <= 40 * scale;
}

function isHorizontalStroke(m: StrokeMetrics, scale: number): boolean {
  return m.width >= 7 * scale && m.width >= Math.max(1, m.height) * 1.5;
}

function isCompactNotehead(m: StrokeMetrics, scale: number): boolean {
  const maxDim = Math.max(m.width, m.height);
  return maxDim >= 3.5 * scale && maxDim <= 34 * scale && m.height <= 28 * scale && m.width <= 36 * scale;
}

function isSlashNotehead(m: StrokeMetrics, scale: number): boolean {
  // Musicians often write fast quarter/8th noteheads as a short diagonal slash '/' or thick dash
  const maxDim = Math.max(m.width, m.height);
  return (
    maxDim >= 4.5 * scale &&
    maxDim <= 18 * scale &&
    m.height <= 14 * scale &&
    m.startEndDist >= m.pathLength * 0.72
  );
}

function isFilledNotehead(m: StrokeMetrics, scale: number): boolean {
  // Filled noteheads: tiny tight dot/blob, quick diagonal slash '/', OR scribbled interior
  const maxDim = Math.max(m.width, m.height);
  if (maxDim <= 8 * scale) return true;
  if (isSlashNotehead(m, scale)) return true;
  const approxPerimeter = Math.PI * ((m.width + m.height) / 2);
  return m.pathLength > approxPerimeter * 1.45 || m.xReversals >= 3 || m.yReversals >= 3;
}

function findStemSpineX(pts: InkPoint[], fallbackX: number): number {
  let sumX = 0;
  let weight = 0;
  for (let i = 1; i < pts.length; i++) {
    const dx = Math.abs(pts[i].x - pts[i - 1].x);
    const dy = Math.abs(pts[i].y - pts[i - 1].y);
    if (dy >= Math.max(2, dx * 1.4)) {
      sumX += ((pts[i].x + pts[i - 1].x) / 2) * dy;
      weight += dy;
    }
  }
  return weight > 0 ? sumX / weight : fallbackX;
}

/**
 * Checks whether a stem stroke ALSO has a built-in flag hook at its non-head tip
 * (e.g., user drew the stem + flag together in one continuous stroke).
 */
function countBuiltInFlagsOnStem(
  stemStroke: InkStroke,
  stemMetrics: StrokeMetrics,
  headAtBottom: boolean,
  scale: number
): number {
  const pts = stemStroke.points;
  if (pts.length < 3) return 0;
  const h = Math.max(1, stemMetrics.height);
  const spineX = findStemSpineX(pts, stemMetrics.cx);

  const tipPts = headAtBottom
    ? pts.filter((p) => p.y <= stemMetrics.minY + h * 0.45)
    : pts.filter((p) => p.y >= stemMetrics.maxY - h * 0.45);
  if (tipPts.length < 2) return 0;

  let tipMinX = Infinity;
  let tipMaxX = -Infinity;
  let tipLen = 0;
  for (let i = 0; i < tipPts.length; i++) {
    if (tipPts[i].x < tipMinX) tipMinX = tipPts[i].x;
    if (tipPts[i].x > tipMaxX) tipMaxX = tipPts[i].x;
    if (i > 0) tipLen += Math.hypot(tipPts[i].x - tipPts[i - 1].x, tipPts[i].y - tipPts[i - 1].y);
  }
  const tipRightExt = tipMaxX - spineX;
  const tipSpread = tipMaxX - tipMinX;

  if (tipRightExt >= 6 * scale || (tipSpread >= 9 * scale && tipLen >= 11 * scale)) {
    const tipMetrics = computeStrokeMetrics({ points: tipPts }, scale);
    if ((tipMetrics.xReversals >= 2 || tipMetrics.yReversals >= 2) && tipLen >= 22 * scale) {
      return 2;
    }
    return 1;
  }
  return 0;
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
    case 32:
      return '32nd Note';
    default:
      return 'Note';
  }
}

/**
 * Finds the true notehead anchor (x, y) across 1 or more drawn strokes so pitch placement
 * is accurate whether the user drew stem-up, stem-down, head-first, stem-first, or 1-stroke.
 */
function estimateNoteheadAnchor(
  strokes: InkStroke[],
  metrics: StrokeMetrics[],
  duration: DurationValue,
  scale: number
): { x: number; y: number } {
  const allMinX = Math.min(...metrics.map((m) => m.minX));
  const allMaxX = Math.max(...metrics.map((m) => m.maxX));
  const allMinY = Math.min(...metrics.map((m) => m.minY));
  const allMaxY = Math.max(...metrics.map((m) => m.maxY));
  const overallCx = (allMinX + allMaxX) * 0.5;
  const overallCy = (allMinY + allMaxY) * 0.5;

  if (duration === 1) {
    return { x: overallCx, y: overallCy };
  }

  // Multi-stroke: find the tallest stem stroke and pick the compact head stroke closest to its top or bottom
  if (strokes.length >= 2) {
    const stemIdx = metrics.reduce(
      (best, m, idx) => (m.height > metrics[best].height ? idx : best),
      0
    );
    const stem = metrics[stemIdx];
    let bestHeadIdx = -1;
    let bestDist = Infinity;
    for (let i = 0; i < metrics.length; i++) {
      if (i === stemIdx) continue;
      const m = metrics[i];
      if (!isCompactNotehead(m, scale)) continue;
      const isRightFlag =
        m.cx > stem.cx + 2 * scale &&
        m.last.x > m.first.x &&
        m.startEndDist >= m.pathLength * 0.8;
      if (isRightFlag) continue;
      const d = Math.min(Math.abs(m.cy - stem.minY), Math.abs(m.cy - stem.maxY));
      if (d < bestDist) {
        bestDist = d;
        bestHeadIdx = i;
      }
    }
    if (bestHeadIdx !== -1) {
      return { x: metrics[bestHeadIdx].cx, y: metrics[bestHeadIdx].cy };
    }
  }

  // Single-stroke (or combined head+stem): compare top third vs bottom third horizontal ink
  const allPts = strokes.flatMap((s) => s.points);
  const h = Math.max(1, allMaxY - allMinY);
  const topPts = allPts.filter((p) => p.y <= allMinY + h * 0.38);
  const botPts = allPts.filter((p) => p.y >= allMaxY - h * 0.38);
  const spineX = findStemSpineX(allPts, overallCx);

  const spread = (arr: InkPoint[]) =>
    arr.length > 0 ? Math.max(...arr.map((p) => p.x)) - Math.min(...arr.map((p) => p.x)) : 0;
  const topMinX = topPts.length > 0 ? Math.min(...topPts.map((p) => p.x)) : spineX;
  const topMaxX = topPts.length > 0 ? Math.max(...topPts.map((p) => p.x)) : spineX;
  const botMinX = botPts.length > 0 ? Math.min(...botPts.map((p) => p.x)) : spineX;

  const topLooksLikeRightFlag =
    topMaxX > spineX + 5 * scale &&
    topMinX >= spineX - 2.5 * scale &&
    botMinX < spineX - 2 * scale;
  const headAtBottom = topLooksLikeRightFlag || spread(botPts) >= spread(topPts);
  const headPts = headAtBottom ? botPts : topPts;
  const headX =
    headPts.length > 0 ? headPts.reduce((s, p) => s + p.x, 0) / headPts.length : overallCx;
  const headY = headAtBottom ? allMaxY - 4.5 * scale : allMinY + 4.5 * scale;
  return { x: headX, y: headY };
}

interface ExtractedLedgerResult {
  noteStrokes: InkStroke[];
  noteMetrics: StrokeMetrics[];
  ledgerLines: StrokeMetrics[];
  side: 'above' | 'below' | null;
}

/**
 * Detects short horizontal ledger-line strokes drawn above or below the 5-line staff
 * alongside a note. Stripping them before CNN classification prevents ledger lines from
 * distorting the note shape, AND counting them gives exact ledger-line pitch placement.
 */
function extractDrawnLedgerLines(
  strokes: InkStroke[],
  metrics: StrokeMetrics[],
  centerY: number,
  scale: number
): ExtractedLedgerResult {
  if (strokes.length < 2) {
    return { noteStrokes: strokes, noteMetrics: metrics, ledgerLines: [], side: null };
  }

  const topStaffY = centerY - 2 * STAFF_LINE_SPACING * scale;
  const botStaffY = centerY + 2 * STAFF_LINE_SPACING * scale;

  const isLedgerCandidate = (m: StrokeMetrics): 'above' | 'below' | null => {
    const isHorizDash =
      m.width >= 6 * scale &&
      m.width <= 34 * scale &&
      m.height <= 6.5 * scale &&
      m.width >= Math.max(1, m.height) * 1.9 &&
      m.yReversals <= 1;
    if (!isHorizDash) return null;
    if (m.cy < topStaffY - 3 * scale) return 'above';
    if (m.cy > botStaffY + 3 * scale) return 'below';
    return null;
  };

  const aboveIndices: number[] = [];
  const belowIndices: number[] = [];
  metrics.forEach((m, idx) => {
    const side = isLedgerCandidate(m);
    if (side === 'above') aboveIndices.push(idx);
    else if (side === 'below') belowIndices.push(idx);
  });

  // Require all ledger lines to be on one side and at least 1 non-ledger note stroke
  let ledgerIdxSet: Set<number> | null = null;
  let side: 'above' | 'below' | null = null;
  if (aboveIndices.length > 0 && belowIndices.length === 0 && aboveIndices.length < strokes.length) {
    ledgerIdxSet = new Set(aboveIndices);
    side = 'above';
  } else if (belowIndices.length > 0 && aboveIndices.length === 0 && belowIndices.length < strokes.length) {
    ledgerIdxSet = new Set(belowIndices);
    side = 'below';
  }

  if (!ledgerIdxSet || !side) {
    return { noteStrokes: strokes, noteMetrics: metrics, ledgerLines: [], side: null };
  }

  const noteStrokes: InkStroke[] = [];
  const noteMetrics: StrokeMetrics[] = [];
  const ledgerLines: StrokeMetrics[] = [];
  strokes.forEach((s, idx) => {
    if (ledgerIdxSet!.has(idx)) {
      ledgerLines.push(metrics[idx]);
    } else {
      noteStrokes.push(s);
      noteMetrics.push(metrics[idx]);
    }
  });

  // Ensure ledger lines are horizontally aligned with the note body
  const noteCx =
    (Math.min(...noteMetrics.map((m) => m.minX)) + Math.max(...noteMetrics.map((m) => m.maxX))) * 0.5;
  const alignedLedgers = ledgerLines.filter((l) => Math.abs(l.cx - noteCx) <= 28 * scale);
  if (alignedLedgers.length !== ledgerLines.length || alignedLedgers.length === 0) {
    return { noteStrokes: strokes, noteMetrics: metrics, ledgerLines: [], side: null };
  }

  return { noteStrokes, noteMetrics, ledgerLines: alignedLedgers, side };
}

/**
 * Computes exact diatonic offset from the number of drawn ledger lines above or below the staff
 * and whether the notehead sits on, above, or below the outermost ledger line.
 */
function computePitchFromLedgerLines(
  headY: number,
  ledgerLines: StrokeMetrics[],
  side: 'above' | 'below',
  scale: number
): number {
  const count = Math.max(1, Math.min(5, ledgerLines.length));
  const tol = 3.5 * scale;
  if (side === 'above') {
    const outerLineY = Math.min(...ledgerLines.map((l) => l.cy));
    const lineOffset = 4 + 2 * count; // 1 line = +6 (A5), 2 lines = +8 (C6), 3 lines = +10 (E6)
    if (headY < outerLineY - tol) return Math.min(14, lineOffset + 1);
    if (headY > outerLineY + tol) return Math.max(5, lineOffset - 1);
    return lineOffset;
  } else {
    const outerLineY = Math.max(...ledgerLines.map((l) => l.cy));
    const lineOffset = -4 - 2 * count; // 1 line = -6 (C4), 2 lines = -8 (A3), 3 lines = -10 (F3)
    if (headY > outerLineY + tol) return Math.max(-14, lineOffset - 1);
    if (headY < outerLineY - tol) return Math.min(-5, lineOffset + 1);
    return lineOffset;
  }
}

/**
 * Counts explicit separate flag strokes and built-in stem-tip flag hooks on a drawn note
 * to fuse with CNN probabilities and prevent 8th/16th/quarter misclassifications.
 */
function analyzeNoteFlagStructure(
  noteStrokes: InkStroke[],
  noteMetrics: StrokeMetrics[],
  scale: number
): { explicitFlags: number; builtInFlags: number; hasStem: boolean } {
  if (noteStrokes.length === 0) {
    return { explicitFlags: 0, builtInFlags: 0, hasStem: false };
  }
  const stemIdx = noteMetrics.reduce(
    (best, m, idx) => (m.height > noteMetrics[best].height ? idx : best),
    0
  );
  const stem = noteMetrics[stemIdx];
  const hasStem = stem.height >= 14 * scale;
  if (!hasStem) {
    return { explicitFlags: 0, builtInFlags: 0, hasStem: false };
  }

  if (noteStrokes.length === 1) {
    const pts = noteStrokes[0].points;
    const h = Math.max(1, stem.height);
    const topPts = pts.filter((p) => p.y <= stem.minY + h * 0.38);
    const botPts = pts.filter((p) => p.y >= stem.maxY - h * 0.38);
    const spineX = findStemSpineX(pts, stem.cx);
    const spread = (arr: InkPoint[]) =>
      arr.length > 0 ? Math.max(...arr.map((p) => p.x)) - Math.min(...arr.map((p) => p.x)) : 0;
    const topMaxX = topPts.length > 0 ? Math.max(...topPts.map((p) => p.x)) : spineX;
    const topMinX = topPts.length > 0 ? Math.min(...topPts.map((p) => p.x)) : spineX;
    const botMinX = botPts.length > 0 ? Math.min(...botPts.map((p) => p.x)) : spineX;
    const topLooksLikeRightFlag =
      topMaxX > spineX + 5 * scale &&
      topMinX >= spineX - 2.5 * scale &&
      botMinX < spineX - 2 * scale;
    const headAtBottom = topLooksLikeRightFlag || spread(botPts) >= spread(topPts);
    const builtInFlags = countBuiltInFlagsOnStem(noteStrokes[0], stem, headAtBottom, scale);
    return { explicitFlags: 0, builtInFlags, hasStem: true };
  }

  // Multi-stroke: check if there's a separate compact notehead stroke
  const stemLooksPure = stem.width <= 10 * scale && stem.xReversals <= 1;
  let headIdx = -1;
  let bestHeadDist = Infinity;
  for (let i = 0; i < noteMetrics.length; i++) {
    if (i === stemIdx) continue;
    const m = noteMetrics[i];
    if (!isCompactNotehead(m, scale)) continue;
    const isRightFlagFlick =
      m.width >= 6 * scale &&
      m.height >= 4 * scale &&
      m.startEndDist >= m.pathLength * 0.85 &&
      m.last.x > m.first.x &&
      m.cx > stem.cx + 1 * scale &&
      (!stemLooksPure || m.last.y > m.first.y);
    if (isRightFlagFlick) continue;
    const d = Math.min(Math.abs(m.cy - stem.minY), Math.abs(m.cy - stem.maxY));
    if (d < bestHeadDist) {
      bestHeadDist = d;
      headIdx = i;
    }
  }

  const headAtBottom =
    headIdx !== -1
      ? Math.abs(noteMetrics[headIdx].cy - stem.maxY) <= Math.abs(noteMetrics[headIdx].cy - stem.minY)
      : true;
  const builtInFlags = countBuiltInFlagsOnStem(noteStrokes[stemIdx], stem, headAtBottom, scale);

  let explicitFlags = 0;
  for (let i = 0; i < noteMetrics.length; i++) {
    if (i === stemIdx || i === headIdx) continue;
    const m = noteMetrics[i];
    if (Math.abs(m.cx - stem.cx) <= 34 * scale) {
      explicitFlags++;
    }
  }

  return { explicitFlags, builtInFlags, hasStem: true };
}

function extractDrawnAugmentationDots(
  strokes: InkStroke[],
  metrics: StrokeMetrics[],
  scale: number
): { bodyStrokes: InkStroke[]; bodyMetrics: StrokeMetrics[]; dotCount: number } {
  if (strokes.length < 2) {
    return { bodyStrokes: strokes, bodyMetrics: metrics, dotCount: 0 };
  }

  // Find candidate tiny dot strokes (small tap/dot, NOT a flag or head oval)
  const tinyIndices: number[] = [];
  const mainIndices: number[] = [];
  metrics.forEach((m, idx) => {
    const maxDim = Math.max(m.width, m.height);
    if (maxDim <= 7.5 * scale && m.pathLength <= 22 * scale) {
      tinyIndices.push(idx);
    } else {
      mainIndices.push(idx);
    }
  });

  if (tinyIndices.length === 0 || mainIndices.length === 0) {
    return { bodyStrokes: strokes, bodyMetrics: metrics, dotCount: 0 };
  }

  // Reference body X/Y from the non-tiny strokes (stem/notehead/rest)
  const mainMinX = Math.min(...mainIndices.map((i) => metrics[i].minX));
  const mainMaxX = Math.max(...mainIndices.map((i) => metrics[i].maxX));
  const mainMinY = Math.min(...mainIndices.map((i) => metrics[i].minY));
  const mainMaxY = Math.max(...mainIndices.map((i) => metrics[i].maxY));
  const mainCx = (mainMinX + mainMaxX) * 0.5;

  // An augmentation dot sits strictly to the RIGHT of the notehead/stem center and within its vertical span
  const dotIdxSet = new Set<number>();
  for (const idx of tinyIndices) {
    const m = metrics[idx];
    const isRightOfBody = m.cx >= mainCx + 3.5 * scale && m.cx <= mainMaxX + 26 * scale;
    const isWithinVerticalBand = m.cy >= mainMinY - 6 * scale && m.cy <= mainMaxY + 6 * scale;
    if (isRightOfBody && isWithinVerticalBand) {
      dotIdxSet.add(idx);
    }
  }

  if (dotIdxSet.size === 0 || dotIdxSet.size >= strokes.length) {
    return { bodyStrokes: strokes, bodyMetrics: metrics, dotCount: 0 };
  }

  const bodyStrokes: InkStroke[] = [];
  const bodyMetrics: StrokeMetrics[] = [];
  strokes.forEach((s, idx) => {
    if (!dotIdxSet.has(idx)) {
      bodyStrokes.push(s);
      bodyMetrics.push(metrics[idx]);
    }
  });

  return {
    bodyStrokes,
    bodyMetrics,
    dotCount: Math.min(2, dotIdxSet.size),
  };
}

/**
 * Distinguishes Whole Rest (hangs DOWN below a line: ‾▀‾, or drawn in upper space 3 hanging from line 4)
 * from Half Rest (sits UP on a line: _▄_, or drawn in lower space 3 sitting on line 3).
 */
function isDrawnWholeRest(
  strokes: InkStroke[],
  metrics: StrokeMetrics[],
  centerY: number,
  scale: number
): boolean {
  // 1. Multi-stroke hat check: widest horizontal brim line + rectangle box above or below it
  if (strokes.length >= 2) {
    let brimIdx = -1;
    let bestWidth = 0;
    metrics.forEach((m, idx) => {
      if (m.width >= 8 * scale && m.height <= 6.5 * scale && m.width > bestWidth) {
        bestWidth = m.width;
        brimIdx = idx;
      }
    });
    if (brimIdx !== -1) {
      const brimY = metrics[brimIdx].cy;
      const otherMetrics = metrics.filter((_, idx) => idx !== brimIdx);
      const boxCy = otherMetrics.reduce((s, m) => s + m.cy, 0) / otherMetrics.length;
      if (boxCy > brimY + 1.2 * scale) return true;  // Box hangs BELOW the line -> Whole Rest
      if (boxCy < brimY - 1.2 * scale) return false; // Box sits ABOVE the line -> Half Rest
    }
  }

  // 2. Single-stroke hat check: compare horizontal spread in top half vs bottom half
  const allPts = strokes.flatMap((s) => s.points);
  if (allPts.length >= 4) {
    const minY = Math.min(...allPts.map((p) => p.y));
    const maxY = Math.max(...allPts.map((p) => p.y));
    const midY = (minY + maxY) * 0.5;
    const topPts = allPts.filter((p) => p.y <= midY);
    const botPts = allPts.filter((p) => p.y > midY);
    const spread = (arr: InkPoint[]) =>
      arr.length > 0 ? Math.max(...arr.map((p) => p.x)) - Math.min(...arr.map((p) => p.x)) : 0;
    const topW = spread(topPts);
    const botW = spread(botPts);
    if (topW > botW * 1.22 && topW >= 10 * scale) return true;  // Brim on top -> Whole Rest
    if (botW > topW * 1.22 && botW >= 10 * scale) return false; // Brim on bottom -> Half Rest
  }

  // 3. Staff-position fallback (plain box/bar without brim): upper half of space 3 (hanging from line 4)
  const overallCy =
    (Math.min(...metrics.map((m) => m.minY)) + Math.max(...metrics.map((m) => m.maxY))) * 0.5;
  return overallCy <= centerY - 5 * scale;
}

function mapHomusLabelToAction(
  label: HomusClassName,
  strokes: InkStroke[],
  metrics: StrokeMetrics[],
  ctx: InkStaffContext,
  ledgerInfo?: { ledgerLines: StrokeMetrics[]; side: 'above' | 'below' | null },
  dotCount: number = 0
): RecognizedInkAction | null {
  const { centerY, scale, clef, positionedElements } = ctx;
  const overallMinX = Math.min(...metrics.map((m) => m.minX));
  const overallMaxX = Math.max(...metrics.map((m) => m.maxX));
  const overallCx = (overallMinX + overallMaxX) * 0.5;
  const overallCy =
    (Math.min(...metrics.map((m) => m.minY)) + Math.max(...metrics.map((m) => m.maxY))) * 0.5;

  const dotPrefix = dotCount >= 2 ? 'Double-Dotted ' : dotCount === 1 ? 'Dotted ' : '';

  const makeNote = (duration: DurationValue): RecognizedInkAction => {
    const anchor = estimateNoteheadAnchor(strokes, metrics, duration, scale);
    const offset =
      ledgerInfo && ledgerInfo.side && ledgerInfo.ledgerLines.length > 0
        ? computePitchFromLedgerLines(anchor.y, ledgerInfo.ledgerLines, ledgerInfo.side, scale)
        : yToDiatonicOffset(anchor.y, centerY, scale);
    const chordHit = findNearestNote(anchor.x, positionedElements, 8 * scale);
    return {
      kind: 'note',
      duration,
      ...(dotCount > 0 ? { dots: dotCount } : {}),
      diatonicOffset: offset,
      insertIndex: findInsertIndex(anchor.x, positionedElements),
      ...(chordHit ? { chordTargetIndex: chordHit.index } : {}),
      label: `${chordHit ? 'Chord ' : ''}${dotPrefix}${durationLabel(duration)} ${diatonicOffsetToPitchLabel(offset, clef)}`,
    };
  };

  const makeAccidental = (accidental: AccidentalType, text: string): RecognizedInkAction => {
    const rightNote = positionedElements.findIndex(
      (item) => item.element.type === 'note' && item.x >= overallCx && item.x - overallCx <= 40 * scale
    );
    return {
      kind: 'accidental',
      accidental,
      ...(rightNote !== -1 ? { targetNoteIndex: rightNote } : {}),
      label: text,
    };
  };

  switch (label) {
    case 'Whole-Note':
      return makeNote(1);
    case 'Half-Note':
      return makeNote(2);
    case 'Quarter-Note':
      return makeNote(4);
    case 'Eighth-Note':
      return makeNote(8);
    case 'Sixteenth-Note':
      return makeNote(16);
    case 'Thirty-Two-Note':
      return makeNote(32);
    case 'Whole-Half-Rest': {
      const isWholeRest = isDrawnWholeRest(strokes, metrics, centerY, scale);
      return {
        kind: 'rest',
        duration: isWholeRest ? 1 : 2,
        ...(dotCount > 0 ? { dots: dotCount } : {}),
        insertIndex: findInsertIndex(overallCx, positionedElements),
        label: `${dotPrefix}${isWholeRest ? 'Whole Rest' : 'Half Rest'}`,
      };
    }
    case 'Quarter-Rest':
      return {
        kind: 'rest',
        duration: 4,
        ...(dotCount > 0 ? { dots: dotCount } : {}),
        insertIndex: findInsertIndex(overallCx, positionedElements),
        label: `${dotPrefix}Quarter Rest`,
      };
    case 'Eighth-Rest':
      return {
        kind: 'rest',
        duration: 8,
        ...(dotCount > 0 ? { dots: dotCount } : {}),
        insertIndex: findInsertIndex(overallCx, positionedElements),
        label: `${dotPrefix}Eighth Rest`,
      };
    case 'Sixteenth-Rest':
      return {
        kind: 'rest',
        duration: 16,
        ...(dotCount > 0 ? { dots: dotCount } : {}),
        insertIndex: findInsertIndex(overallCx, positionedElements),
        label: `${dotPrefix}16th Rest`,
      };
    case 'Barline':
      return {
        kind: 'barline',
        insertIndex: findInsertIndex(overallCx, positionedElements),
        label: 'Barline',
      };
    case 'Sharp':
      return makeAccidental('sharp', 'Sharp (♯)');
    case 'Flat':
      return makeAccidental('flat', 'Flat (♭)');
    case 'Natural':
      return makeAccidental('natural', 'Natural (♮)');
    case 'Dot': {
      const nearNote = findNearestNote(overallCx, positionedElements, 20 * scale);
      if (nearNote) {
        return {
          kind: 'articulation',
          articulation: 'staccato',
          targetIndex: nearNote.index,
          label: 'Staccato',
        };
      }
      const offset = yToDiatonicOffset(overallCy, centerY, scale);
      return {
        kind: 'note',
        duration: 4,
        diatonicOffset: offset,
        insertIndex: findInsertIndex(overallCx, positionedElements),
        label: `Quarter Note ${diatonicOffsetToPitchLabel(offset, clef)}`,
      };
    }
    default:
      return null;
  }
}

const STEMMED_NOTE_LABELS = new Set<HomusClassName>([
  'Half-Note',
  'Quarter-Note',
  'Eighth-Note',
  'Sixteenth-Note',
]);

const PERSONAL_SINGLE_SYMBOLS: CalibrationSymbolId[] = [
  'whole-note',
  'half-note',
  'quarter-note',
  'eighth-note',
  'sixteenth-note',
  'chord-double',
  'chord-triple',
  'quarter-rest',
  'eighth-rest',
  'barline',
  'sharp',
  'flat',
  'natural',
];

function extractChordHeadOffsets(
  _strokes: InkStroke[],
  metrics: StrokeMetrics[],
  expectedCount: number,
  centerY: number,
  scale: number
): { x: number; offsets: number[]; filled: boolean } {
  const stemIdx = metrics.reduce((best, m, idx) => (m.height > metrics[best].height ? idx : best), 0);
  const stem = metrics[stemIdx];

  const compactHeads: StrokeMetrics[] = [];
  for (let i = 0; i < metrics.length; i++) {
    if (metrics.length > expectedCount && i === stemIdx && stem.height >= 15 * scale) continue;
    const m = metrics[i];
    if (isCompactNotehead(m, scale)) {
      compactHeads.push(m);
    }
  }

  // Deduplicate heads that sit at almost the same Y (e.g., filled scribble in 2 strokes)
  compactHeads.sort((a, b) => b.cy - a.cy); // bottom to top (low pitch to high pitch)
  const distinct: StrokeMetrics[] = [];
  for (const h of compactHeads) {
    if (distinct.every((prev) => Math.abs(prev.cy - h.cy) >= 4.5 * scale)) {
      distinct.push(h);
    }
  }

  if (distinct.length >= 2) {
    const offsets = distinct
      .slice(0, Math.max(2, expectedCount))
      .map((h) => yToDiatonicOffset(h.cy, centerY, scale));
    const uniqueOffsets = Array.from(new Set(offsets)).sort((a, b) => a - b);
    const avgX = distinct.reduce((s, h) => s + h.cx, 0) / distinct.length;
    const filled = distinct.some((h) => isFilledNotehead(h, scale));
    if (uniqueOffsets.length >= 2) {
      return { x: avgX, offsets: uniqueOffsets, filled };
    }
  }

  // Fallback for single-stroke or merged chord drawing: sample evenly across the head zone
  const allMinY = Math.min(...metrics.map((m) => m.minY));
  const allMaxY = Math.max(...metrics.map((m) => m.maxY));
  const avgX =
    (Math.min(...metrics.map((m) => m.minX)) + Math.max(...metrics.map((m) => m.maxX))) * 0.5;
  const baseOffset = yToDiatonicOffset(allMaxY - 4 * scale, centerY, scale);
  const topOffset = yToDiatonicOffset(allMinY + 4 * scale, centerY, scale);
  const span = Math.max(2, Math.min(8, topOffset - baseOffset));
  const offsets: number[] = [];
  for (let i = 0; i < expectedCount; i++) {
    const t = expectedCount === 1 ? 0 : i / (expectedCount - 1);
    offsets.push(Math.round(baseOffset + span * t));
  }
  const uniqueOffsets = Array.from(new Set(offsets)).sort((a, b) => a - b);
  return { x: avgX, offsets: uniqueOffsets.length >= 2 ? uniqueOffsets : [baseOffset, baseOffset + 2], filled: true };
}

function isChordNoteheadCandidate(m: StrokeMetrics, scale: number): boolean {
  // Exclude thin horizontal dashes (ledger lines, rest bars) and wide open flag flicks
  if (m.height <= 6.5 * scale && m.width >= Math.max(1, m.height) * 1.85) return false;
  if (m.height < 4.5 * scale || m.width < 4.5 * scale) return false;
  if (m.width > 20 * scale || m.height > 16 * scale) return false;
  // Open straight line segments (like 16th-rest flags) have high startEndDist / pathLength and low reversals
  if (m.startEndDist >= m.pathLength * 0.78 && m.xReversals === 0 && m.yReversals === 0) return false;
  return true;
}

/**
 * Recognizes a vertically stacked double or triple note (dyad / triad chord) drawn in one batch:
 * either 1 stem + 2..3 vertically stacked compact noteheads, OR 2..3 vertically stacked hollow whole-note ovals.
 */
function recognizeStackedChord(
  strokes: InkStroke[],
  metrics: StrokeMetrics[],
  ctx: InkStaffContext
): RecognizedInkAction | null {
  const { centerY, scale, clef, positionedElements } = ctx;
  if (strokes.length < 2 || strokes.length > 6) return null;

  // Strip drawn ledger lines first so ledger dashes above/below the staff are never mistaken for noteheads
  const { noteStrokes: cleanStrokes, noteMetrics: cleanMetrics } = extractDrawnLedgerLines(
    strokes,
    metrics,
    centerY,
    scale
  );
  if (cleanStrokes.length < 2) return null;

  const verticalIndices = cleanMetrics
    .map((m, idx) => ({ m, idx }))
    .filter(({ m }) => isVerticalStroke(m, scale));

  // Case A: Exactly 1 vertical stem + 2 or 3 compact noteheads stacked vertically along it
  if (verticalIndices.length === 1 && cleanStrokes.length >= 3) {
    const stem = verticalIndices[0].m;
    const stemIdx = verticalIndices[0].idx;
    const heads: StrokeMetrics[] = [];
    const flagCandidates: StrokeMetrics[] = [];

    for (let i = 0; i < cleanMetrics.length; i++) {
      if (i === stemIdx) continue;
      const m = cleanMetrics[i];
      const isRightFlagFlick =
        m.width >= 6 * scale &&
        m.height >= 4 * scale &&
        m.startEndDist >= m.pathLength * 0.85 &&
        m.last.x > m.first.x &&
        m.cx > stem.cx + 2 * scale &&
        Math.abs(m.cy - stem.minY) <= 14 * scale;
      if (isRightFlagFlick) {
        flagCandidates.push(m);
        continue;
      }
      if (isChordNoteheadCandidate(m, scale) && Math.abs(m.cx - stem.cx) <= 22 * scale) {
        heads.push(m);
      }
    }

    // Deduplicate vertically overlapping strokes
    heads.sort((a, b) => b.cy - a.cy);
    const distinctHeads: StrokeMetrics[] = [];
    for (const h of heads) {
      if (distinctHeads.every((prev) => Math.abs(prev.cy - h.cy) >= 4.5 * scale)) {
        distinctHeads.push(h);
      }
    }

    if (distinctHeads.length >= 2 && distinctHeads.length <= 4) {
      const offsets = Array.from(
        new Set(distinctHeads.map((h) => yToDiatonicOffset(h.cy, centerY, scale)))
      ).sort((a, b) => a - b);

      if (offsets.length >= 2) {
        const filled = distinctHeads.some((h) => isFilledNotehead(h, scale));
        const duration: DurationValue =
          flagCandidates.length >= 2 ? 16 : flagCandidates.length === 1 ? 8 : filled ? 4 : 2;
        const avgX = distinctHeads.reduce((s, h) => s + h.cx, 0) / distinctHeads.length;
        const pitchNames = offsets.map((o) => diatonicOffsetToPitchLabel(o, clef)).join('+');
        const chordWord = offsets.length === 2 ? 'Double Note' : offsets.length === 3 ? 'Triple Note' : `${offsets.length}-Note Chord`;
        return {
          kind: 'note',
          duration,
          diatonicOffset: offsets[0],
          extraDiatonicOffsets: offsets.slice(1),
          insertIndex: findInsertIndex(avgX, positionedElements),
          label: `${chordWord} (${durationLabel(duration)}) ${pitchNames}`,
          rawStrokes: strokes,
        };
      }
    }
  }

  // Case B: 2 or 3 vertically stacked compact hollow ovals with NO stem -> Whole-Note Chord
  if (verticalIndices.length === 0 && cleanStrokes.length >= 2 && cleanStrokes.length <= 3) {
    const allCompactHollow = cleanMetrics.every(
      (m) =>
        isChordNoteheadCandidate(m, scale) &&
        !isFilledNotehead(m, scale) &&
        m.width >= 6 * scale &&
        m.height >= 5 * scale
    );
    if (allCompactHollow) {
      const avgX = cleanMetrics.reduce((s, m) => s + m.cx, 0) / cleanMetrics.length;
      const alignedX = cleanMetrics.every((m) => Math.abs(m.cx - avgX) <= 14 * scale);
      const sorted = [...cleanMetrics].sort((a, b) => b.cy - a.cy);
      let wellSeparatedY = true;
      for (let i = 1; i < sorted.length; i++) {
        if (Math.abs(sorted[i - 1].cy - sorted[i].cy) < 5 * scale) {
          wellSeparatedY = false;
        }
      }
      if (alignedX && wellSeparatedY) {
        const offsets = Array.from(
          new Set(sorted.map((h) => yToDiatonicOffset(h.cy, centerY, scale)))
        ).sort((a, b) => a - b);
        if (offsets.length >= 2) {
          const pitchNames = offsets.map((o) => diatonicOffsetToPitchLabel(o, clef)).join('+');
          return {
            kind: 'note',
            duration: 1,
            diatonicOffset: offsets[0],
            extraDiatonicOffsets: offsets.slice(1),
            insertIndex: findInsertIndex(avgX, positionedElements),
            label: `${offsets.length === 2 ? 'Double' : 'Triple'} Whole Note ${pitchNames}`,
            rawStrokes: strokes,
          };
        }
      }
    }
  }

  return null;
}

function mapPersonalSymbolToAction(
  symbolId: CalibrationSymbolId,
  strokes: InkStroke[],
  metrics: StrokeMetrics[],
  ctx: InkStaffContext,
  ledgerInfo?: { ledgerLines: StrokeMetrics[]; side: 'above' | 'below' | null },
  dotCount: number = 0
): RecognizedInkAction | null {
  const { centerY, scale, clef, positionedElements } = ctx;
  const dotPrefix = dotCount >= 2 ? 'Double-Dotted ' : dotCount === 1 ? 'Dotted ' : '';

  switch (symbolId) {
    case 'whole-note':
      return mapHomusLabelToAction('Whole-Note', strokes, metrics, ctx, ledgerInfo, dotCount);
    case 'half-note':
      return mapHomusLabelToAction('Half-Note', strokes, metrics, ctx, ledgerInfo, dotCount);
    case 'quarter-note':
      return mapHomusLabelToAction('Quarter-Note', strokes, metrics, ctx, ledgerInfo, dotCount);
    case 'eighth-note':
      return mapHomusLabelToAction('Eighth-Note', strokes, metrics, ctx, ledgerInfo, dotCount);
    case 'sixteenth-note':
      return mapHomusLabelToAction('Sixteenth-Note', strokes, metrics, ctx, ledgerInfo, dotCount);
    case 'chord-double':
    case 'chord-triple': {
      const expected = symbolId === 'chord-triple' ? 3 : 2;
      const extracted = extractChordHeadOffsets(strokes, metrics, expected, centerY, scale);
      const duration: DurationValue = extracted.filled ? 4 : 2;
      const pitchNames = extracted.offsets.map((o) => diatonicOffsetToPitchLabel(o, clef)).join('+');
      return {
        kind: 'note',
        duration,
        ...(dotCount > 0 ? { dots: dotCount } : {}),
        diatonicOffset: extracted.offsets[0],
        extraDiatonicOffsets: extracted.offsets.slice(1),
        insertIndex: findInsertIndex(extracted.x, positionedElements),
        label: `${dotPrefix}${expected === 3 ? 'Triple' : 'Double'} Note ${pitchNames}`,
      };
    }
    case 'quarter-rest':
      return mapHomusLabelToAction('Quarter-Rest', strokes, metrics, ctx, ledgerInfo, dotCount);
    case 'eighth-rest':
      return mapHomusLabelToAction('Eighth-Rest', strokes, metrics, ctx, ledgerInfo, dotCount);
    case 'barline':
      return mapHomusLabelToAction('Barline', strokes, metrics, ctx, ledgerInfo, dotCount);
    case 'sharp':
      return mapHomusLabelToAction('Sharp', strokes, metrics, ctx, ledgerInfo, dotCount);
    case 'flat':
      return mapHomusLabelToAction('Flat', strokes, metrics, ctx, ledgerInfo, dotCount);
    case 'natural':
      return mapHomusLabelToAction('Natural', strokes, metrics, ctx, ledgerInfo, dotCount);
    default:
      return null;
  }
}

function classifyWithPersonalProfile(
  strokes: InkStroke[],
  metrics: StrokeMetrics[],
  ctx: InkStaffContext
): RecognizedInkAction | null {
  const profile = loadUserInkProfile();
  if (profile.samples.length === 0) return null;

  const {
    noteStrokes: afterLedgers,
    noteMetrics: afterLedgerMetrics,
    ledgerLines,
    side,
  } = extractDrawnLedgerLines(strokes, metrics, ctx.centerY, ctx.scale);
  const {
    bodyStrokes: noteStrokes,
    bodyMetrics: noteMetrics,
    dotCount,
  } = extractDrawnAugmentationDots(afterLedgers, afterLedgerMetrics, ctx.scale);
  const ledgerInfo = side && ledgerLines.length > 0 ? { ledgerLines, side } : undefined;

  const preds = classifyWithUserProfile(noteStrokes, ctx.scale, PERSONAL_SINGLE_SYMBOLS, 3);
  if (preds.length === 0 || preds[0].similarity < 0.72) return null;

  const primary = mapPersonalSymbolToAction(
    preds[0].symbolId,
    noteStrokes,
    noteMetrics,
    ctx,
    ledgerInfo,
    dotCount
  );
  if (!primary) return null;

  const alternatives: RecognizedInkAction[] = [];
  for (let i = 1; i < preds.length && alternatives.length < 2; i++) {
    if (preds[i].similarity < 0.55) continue;
    const alt = mapPersonalSymbolToAction(
      preds[i].symbolId,
      noteStrokes,
      noteMetrics,
      ctx,
      ledgerInfo,
      dotCount
    );
    if (alt && alt.label !== primary.label) {
      alternatives.push({ ...alt, aiConfidence: preds[i].confidence, rawStrokes: noteStrokes });
    }
  }

  return {
    ...primary,
    aiConfidence: preds[0].confidence,
    rawStrokes: noteStrokes,
    ...(alternatives.length > 0 ? { alternatives } : {}),
  };
}

function classifyWithHomusCnn(
  strokes: InkStroke[],
  metrics: StrokeMetrics[],
  ctx: InkStaffContext
): RecognizedInkAction | null {
  const model = getLoadedHomusCnnModel();
  if (!model) return null;

  // Strip drawn ledger lines above/below the staff AND trailing augmentation dots before CNN classification
  const {
    noteStrokes: afterLedgers,
    noteMetrics: afterLedgerMetrics,
    ledgerLines,
    side,
  } = extractDrawnLedgerLines(strokes, metrics, ctx.centerY, ctx.scale);
  const {
    bodyStrokes: noteStrokes,
    bodyMetrics: noteMetrics,
    dotCount,
  } = extractDrawnAugmentationDots(afterLedgers, afterLedgerMetrics, ctx.scale);
  const ledgerInfo = side && ledgerLines.length > 0 ? { ledgerLines, side } : undefined;

  const preds = model.predict(noteStrokes, 4);
  if (preds.length === 0 || preds[0].probability < 0.30) return null;

  // Flag-count fusion: combine CNN visual prediction with explicit drawn flag count
  // so 1 flag reliably -> 8th, 2 flags reliably -> 16th, and 0 flags -> Quarter/Half.
  const orderedLabels: { label: HomusClassName; probability: number }[] = preds.map((p) => ({
    label: p.label,
    probability: p.probability,
  }));

  // Only apply note flag-count fusion when the CNN's #1 prediction is already a stemmed note
  // (never let a #2 note candidate hijack a #1 Rest or Accidental prediction!)
  const isStemmedCandidate = STEMMED_NOTE_LABELS.has(orderedLabels[0].label);

  if (isStemmedCandidate) {
    const { explicitFlags, builtInFlags, hasStem } = analyzeNoteFlagStructure(
      noteStrokes,
      noteMetrics,
      ctx.scale
    );
    if (hasStem) {
      let desiredLabel: HomusClassName | null = null;
      if (explicitFlags >= 2 || (explicitFlags === 1 && builtInFlags >= 1)) {
        desiredLabel = 'Sixteenth-Note';
      } else if (explicitFlags === 1) {
        desiredLabel = 'Eighth-Note';
      } else if (
        explicitFlags === 0 &&
        builtInFlags === 0 &&
        (orderedLabels[0].label === 'Eighth-Note' || orderedLabels[0].label === 'Sixteenth-Note') &&
        orderedLabels[0].probability < 0.85
      ) {
        const halfAlt = orderedLabels.find((p) => p.label === 'Half-Note' && p.probability >= 0.15);
        desiredLabel = halfAlt ? 'Half-Note' : 'Quarter-Note';
      }

      if (desiredLabel && orderedLabels[0].label !== desiredLabel) {
        const existingIdx = orderedLabels.findIndex((p) => p.label === desiredLabel);
        const boostedProb = Math.max(
          orderedLabels[0].probability,
          existingIdx !== -1 ? orderedLabels[existingIdx].probability : 0.75
        );
        if (existingIdx !== -1) orderedLabels.splice(existingIdx, 1);
        orderedLabels.unshift({ label: desiredLabel, probability: boostedProb });
      }
    }
  }

  const primary = mapHomusLabelToAction(
    orderedLabels[0].label,
    noteStrokes,
    noteMetrics,
    ctx,
    ledgerInfo,
    dotCount
  );
  if (!primary) return null;

  const alternatives: RecognizedInkAction[] = [];
  for (let i = 1; i < orderedLabels.length && alternatives.length < 2; i++) {
    if (orderedLabels[i].probability < 0.06) continue;
    const alt = mapHomusLabelToAction(
      orderedLabels[i].label,
      noteStrokes,
      noteMetrics,
      ctx,
      ledgerInfo,
      dotCount
    );
    if (alt && alt.label !== primary.label) {
      alternatives.push({ ...alt, aiConfidence: orderedLabels[i].probability });
    }
  }

  return {
    ...primary,
    aiConfidence: orderedLabels[0].probability,
    ...(alternatives.length > 0 ? { alternatives } : {}),
  };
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
        const isWholeRest = m.cy <= centerY - 5 * scale;
        return {
          kind: 'rest',
          duration: isWholeRest ? 1 : 2,
          insertIndex: findInsertIndex(m.cx, positionedElements),
          label: isWholeRest ? 'Whole Rest' : 'Half Rest',
        };
      }
    }

    // 1F2. Short diagonal flag flick directly next to an existing note's stem -> upgrade duration (4 -> 8 -> 16)
    if (
      m.width >= 5 * scale &&
      m.width <= 24 * scale &&
      m.height >= 4 * scale &&
      m.height <= 24 * scale &&
      m.last.x > m.first.x + 3 * scale &&
      m.startEndDist >= m.pathLength * 0.72
    ) {
      const nearNote = findNearestNote(m.first.x, positionedElements, 18 * scale);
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

    // 1-PERSONAL. User-calibrated handwriting profile (highest priority when calibrated)
    const personalSingle = classifyWithPersonalProfile(validStrokes, metrics, ctx);
    if (personalSingle) {
      return personalSingle;
    }

    // 1-AI. Embedded HOMUS Deep-Learning CNN (classifies any single-stroke note, rest, barline, accidental)
    const aiSingle = classifyWithHomusCnn(validStrokes, metrics, ctx);
    if (aiSingle) {
      return { ...aiSingle, rawStrokes: validStrokes };
    }

    // 1G. Quarter Rest (fallback heuristic when CNN is not loaded)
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

    // 1H. Whole Note (fallback heuristic when CNN is not loaded)
    if (
      isCompactNotehead(m, scale) &&
      m.startEndDist <= Math.max(m.width, m.height) * 0.72 &&
      m.pathLength >= 14 * scale &&
      !isFilledNotehead(m, scale)
    ) {
      const offset = yToDiatonicOffset(m.cy, centerY, scale);
      const chordHit = findNearestNote(m.cx, positionedElements, 8 * scale);
      return {
        kind: 'note',
        duration: 1,
        diatonicOffset: offset,
        insertIndex: findInsertIndex(m.cx, positionedElements),
        ...(chordHit ? { chordTargetIndex: chordHit.index } : {}),
        label: `${chordHit ? 'Chord ' : ''}Whole Note ${diatonicOffsetToPitchLabel(offset, clef)}`,
      };
    }

    // 1I2. Eighth Rest ('7' or 'y' shape inside staff: top-left -> top-right hook -> diagonal down-left)
    if (
      m.height >= 12 * scale &&
      m.height <= 36 * scale &&
      m.width >= 6 * scale &&
      m.width <= 22 * scale &&
      Math.abs(m.cy - centerY) <= 18 * scale &&
      m.first.y <= m.minY + m.height * 0.35 &&
      m.last.y >= m.maxY - m.height * 0.25 &&
      m.first.x < m.maxX - 4 * scale &&
      m.last.x < m.maxX - 4 * scale &&
      m.xReversals === 1 &&
      m.yReversals === 0 &&
      !findNearestNote(m.cx, positionedElements, 10 * scale)
    ) {
      return {
        kind: 'rest',
        duration: 8,
        insertIndex: findInsertIndex(m.cx, positionedElements),
        label: 'Eighth Rest',
      };
    }

    // 1J. Single-Stroke Flat (b): straight vertical spine strictly on the LEFT + lower-right belly loop
    // Guarded so 'd' (head on left of stem) and 'p'/'q' (head at top) notes are NEVER misclassified as Flat!
    if (
      m.height >= 20 * scale &&
      m.width >= 7 * scale &&
      m.width <= 20 * scale &&
      m.first.y < m.cy - 4 * scale &&
      m.first.x <= m.minX + 4.5 * scale &&
      m.last.y >= m.cy - 2 * scale &&
      m.maxX > m.first.x + 6 * scale
    ) {
      const topPts = pts.filter((p) => p.y < m.minY + m.height * 0.35);
      const topSpread =
        topPts.length > 0 ? Math.max(...topPts.map((p) => p.x)) - Math.min(...topPts.map((p) => p.x)) : 0;
      const rightNote = positionedElements.findIndex(
        (item) => item.element.type === 'note' && item.x >= m.cx && item.x - m.cx <= 38 * scale
      );
      if (topSpread < 5.5 * scale && (rightNote !== -1 || m.last.x <= m.first.x + 6 * scale)) {
        return {
          kind: 'accidental',
          accidental: 'flat',
          ...(rightNote !== -1 ? { targetNoteIndex: rightNote } : {}),
          label: 'Flat (♭)',
        };
      }
    }

    // 1K. Single-Stroke Stemmed Note (supports 'd', 'p', 'q', slash+stem, hollow loop+stem, and 1-stroke 8th/16th!)
    if (m.height >= 15 * scale && m.width <= 42 * scale) {
      const h = Math.max(1, m.height);
      const topPts = pts.filter((p) => p.y <= m.minY + h * 0.38);
      const midPts = pts.filter((p) => p.y > m.minY + h * 0.3 && p.y < m.maxY - h * 0.3);
      const botPts = pts.filter((p) => p.y >= m.maxY - h * 0.38);

      const spreadOf = (arr: InkPoint[]) =>
        arr.length > 0 ? Math.max(...arr.map((p) => p.x)) - Math.min(...arr.map((p) => p.x)) : 0;
      const lenOf = (arr: InkPoint[]) => {
        let len = 0;
        for (let i = 1; i < arr.length; i++) {
          len += Math.hypot(arr[i].x - arr[i - 1].x, arr[i].y - arr[i - 1].y);
        }
        return len;
      };

      const topSpreadX = spreadOf(topPts);
      const botSpreadX = spreadOf(botPts);
      const topLen = lenOf(topPts);
      const botLen = lenOf(botPts);

      const spineX = findStemSpineX(pts, m.cx);
      const topMinX = topPts.length > 0 ? Math.min(...topPts.map((p) => p.x)) : spineX;
      const topMaxX = topPts.length > 0 ? Math.max(...topPts.map((p) => p.x)) : spineX;
      const botMinX = botPts.length > 0 ? Math.min(...botPts.map((p) => p.x)) : spineX;

      // Detect classic stem-up 8th/16th where bottom has head on/left of stem and top has rightward flag hook
      const topLooksLikeRightFlag =
        topMaxX > spineX + 5 * scale &&
        topMinX >= spineX - 2.5 * scale &&
        botMinX < spineX - 2 * scale;

      // Whichever end has more horizontal ink/spread is the notehead (unless top is clearly a rightward flag)
      const headAtBottom =
        topLooksLikeRightFlag || botSpreadX + botLen * 0.15 >= topSpreadX + topLen * 0.15;
      const headPts = headAtBottom ? botPts : topPts;
      const headY = headAtBottom ? m.maxY - 4.5 * scale : m.minY + 4.5 * scale;
      const offset = yToDiatonicOffset(headY, centerY, scale);
      const headCx =
        headPts.length > 0 ? headPts.reduce((s, p) => s + p.x, 0) / headPts.length : m.cx;

      // Count built-in flag hooks ONLY at the stem tip (opposite end from the notehead)
      const builtInFlags = countBuiltInFlagsOnStem(validStrokes[0], m, headAtBottom, scale);

      let duration: DurationValue;
      if (builtInFlags >= 2) {
        duration = 16;
      } else if (builtInFlags === 1) {
        duration = 8;
      } else {
        // Distinguish hollow half-note loop ('d'/'p' with clean open oval) vs filled/slash quarter note
        const headMetrics = headPts.length >= 4 ? computeStrokeMetrics({ points: headPts }, scale) : null;
        const headApproxPerim = headMetrics
          ? Math.PI * ((headMetrics.width + headMetrics.height) / 2)
          : 0;
        const isHollowSingleStrokeHead =
          headMetrics !== null &&
          headMetrics.width >= 7.5 * scale &&
          headMetrics.height >= 5.5 * scale &&
          headMetrics.pathLength >= 15 * scale &&
          headMetrics.pathLength <= headApproxPerim * 1.45 &&
          headMetrics.xReversals <= 2 &&
          headMetrics.yReversals <= 3 &&
          headMetrics.startEndDist <= Math.max(headMetrics.width, headMetrics.height) * 0.85 &&
          (midPts.length > 0 ? headMetrics.width > spreadOf(midPts) * 1.3 : true);
        duration = isHollowSingleStrokeHead ? 2 : 4;
      }

      const chordHit = findNearestNote(headCx, positionedElements, 8 * scale);
      return {
        kind: 'note',
        duration,
        diatonicOffset: offset,
        insertIndex: findInsertIndex(headCx, positionedElements),
        ...(chordHit ? { chordTargetIndex: chordHit.index } : {}),
        label: `${chordHit ? 'Chord ' : ''}${durationLabel(duration)} ${diatonicOffsetToPitchLabel(offset, clef)}`,
      };
    }

    // 1L. Forgiving Fallback: compact filled dot/blob drawn on the staff -> Quarter Note at that pitch
    if (isCompactNotehead(m, scale) && Math.abs(m.cy - centerY) <= 45 * scale) {
      const offset = yToDiatonicOffset(m.cy, centerY, scale);
      const chordHit = findNearestNote(m.cx, positionedElements, 8 * scale);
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

  // 2A0. Double Beam (2 horizontal strokes across 2+ notes -> 16th-note beam)
  if (validStrokes.length === 2 && horizontalIndices.length === 2) {
    const m0 = metrics[0];
    const m1 = metrics[1];
    if (m0.width >= 24 * scale && m1.width >= 24 * scale) {
      const spanMinX = Math.min(m0.minX, m1.minX);
      const spanMaxX = Math.max(m0.maxX, m1.maxX);
      const spannedNotes = positionedElements
        .map((item, idx) => ({ item, idx, cx: getElementVisualCenterX(item.element, item.x) }))
        .filter(
          (entry) =>
            entry.item.element.type === 'note' &&
            entry.cx >= spanMinX - 14 * scale &&
            entry.cx <= spanMaxX + 14 * scale
        );
      if (spannedNotes.length >= 2) {
        return {
          kind: 'beam',
          startIndex: spannedNotes[0].idx,
          endIndex: spannedNotes[spannedNotes.length - 1].idx,
          forceDuration: 16,
          label: 'Double Beam (16th)',
        };
      }
    }
  }

  // 2A1. Stacked Double/Triple Note (Chord on 1 stem or stacked whole-note ovals)
  const stackedChord = recognizeStackedChord(validStrokes, metrics, ctx);
  if (stackedChord) {
    return stackedChord;
  }

  // 2-PERSONAL. User-calibrated handwriting profile (highest priority when calibrated)
  const personalMulti = classifyWithPersonalProfile(validStrokes, metrics, ctx);
  if (personalMulti) {
    return personalMulti;
  }

  // 2-AI. Embedded HOMUS Deep-Learning CNN (classifies any multi-stroke note, rest, sharp, flat, natural)
  const aiMulti = classifyWithHomusCnn(validStrokes, metrics, ctx);
  if (aiMulti) {
    return { ...aiMulti, rawStrokes: validStrokes };
  }

  // 2-Dot Fallback (when CNN is not loaded): strip drawn augmentation dot(s) to the right of a note/rest
  const dotExtracted = extractDrawnAugmentationDots(validStrokes, metrics, scale);
  if (dotExtracted.dotCount > 0) {
    const inner = recognizeMusicInk(dotExtracted.bodyStrokes, ctx);
    if (inner && (inner.kind === 'note' || inner.kind === 'rest')) {
      const dotPrefix = dotExtracted.dotCount >= 2 ? 'Double-Dotted ' : 'Dotted ';
      return {
        ...inner,
        dots: dotExtracted.dotCount,
        label: inner.label.startsWith('Dotted ') || inner.label.startsWith('Double-Dotted ')
          ? inner.label
          : `${dotPrefix}${inner.label}`,
      };
    }
  }

  // 2-Ledger Fallback (when CNN is not loaded): strip drawn ledger lines, classify note, and snap pitch to ledger count
  const ledgerExtracted = extractDrawnLedgerLines(validStrokes, metrics, centerY, scale);
  if (ledgerExtracted.side && ledgerExtracted.ledgerLines.length > 0) {
    const inner = recognizeMusicInk(ledgerExtracted.noteStrokes, ctx);
    if (inner && inner.kind === 'note') {
      const anchor = estimateNoteheadAnchor(
        ledgerExtracted.noteStrokes,
        ledgerExtracted.noteMetrics,
        inner.duration,
        scale
      );
      const exactOffset = computePitchFromLedgerLines(
        anchor.y,
        ledgerExtracted.ledgerLines,
        ledgerExtracted.side,
        scale
      );
      return {
        ...inner,
        diatonicOffset: exactOffset,
        label: `${inner.chordTargetIndex !== undefined ? 'Chord ' : ''}${durationLabel(inner.duration)} ${diatonicOffsetToPitchLabel(exactOffset, clef)}`,
      };
    }
  }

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

    // Find notehead candidate among remaining strokes (compact closed/curved head OR quick diagonal slash '/'
    // near top or bottom of a clean stem; exclude flag flicks when the vertical stroke already has a combined head)
    const stemLooksPure = stem.width <= 10 * scale && stem.xReversals <= 1;
    let headIdx = -1;
    let bestHeadScore = Infinity;
    for (const idx of otherIndices) {
      const m = metrics[idx];
      if (!isCompactNotehead(m, scale)) continue;
      const isRightwardFlagFlick =
        m.width >= 6 * scale &&
        m.height >= 4 * scale &&
        m.startEndDist >= m.pathLength * 0.85 &&
        m.last.x > m.first.x &&
        m.cx > stem.cx + 1 * scale &&
        (!stemLooksPure || m.last.y > m.first.y);
      if (isRightwardFlagFlick) continue;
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

      // Count separate flag strokes + any built-in flag drawn continuously at the stem tip
      const headAtBottom = Math.abs(head.cy - stem.maxY) <= Math.abs(head.cy - stem.minY);
      const builtInFlags = countBuiltInFlagsOnStem(validStrokes[stemIdx], stem, headAtBottom, scale);
      const flagIndices = otherIndices.filter((idx) => {
        if (idx === headIdx) return false;
        const m = metrics[idx];
        return Math.abs(m.cx - stem.cx) <= 32 * scale;
      });
      const totalFlags = flagIndices.length + builtInFlags;

      let duration: DurationValue;
      if (totalFlags >= 2) {
        duration = 16;
      } else if (totalFlags === 1) {
        duration = 8;
      } else {
        duration = isFilledNotehead(head, scale) ? 4 : 2;
      }

      const offset = yToDiatonicOffset(head.cy, centerY, scale);
      const chordHit = findNearestNote(head.cx, positionedElements, 8 * scale);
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
      const chordHit = findNearestNote(main.m.cx, positionedElements, 8 * scale);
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

/**
 * Detects an all-in-one drawn beamed note group (2..6 noteheads/stems + 1 or 2 horizontal
 * beam lines connecting their stem tips) and returns [note1, note2, ..., beamAction].
 */
function recognizeBeamedGroupInBatch(
  strokes: InkStroke[],
  metrics: StrokeMetrics[],
  ctx: InkStaffContext
): RecognizedInkAction[] | null {
  const { centerY, scale, clef, positionedElements } = ctx;
  if (strokes.length < 3) return null;

  // Identify wide horizontal beam strokes (width >= 22*scale, mostly horizontal/slanted)
  const beamIndices: number[] = [];
  metrics.forEach((m, idx) => {
    const slope = Math.abs(m.last.y - m.first.y) / Math.max(1, m.width);
    if (
      m.width >= 22 * scale &&
      m.width >= Math.max(1, m.height) * 1.6 &&
      slope <= 0.65 &&
      m.xReversals <= 1 &&
      m.yReversals <= 1
    ) {
      beamIndices.push(idx);
    }
  });

  if (beamIndices.length === 0 || beamIndices.length > 2) return null;

  const beamSet = new Set(beamIndices);
  const beamMinX = Math.min(...beamIndices.map((i) => metrics[i].minX));
  const beamMaxX = Math.max(...beamIndices.map((i) => metrics[i].maxX));
  const beamAvgY = beamIndices.reduce((s, i) => s + metrics[i].cy, 0) / beamIndices.length;

  const nonBeamIndices = strokes.map((_, i) => i).filter((i) => !beamSet.has(i));
  if (nonBeamIndices.length < 2) return null;

  // Ensure the non-beam strokes lie horizontally under/above the beam span
  const inSpan = nonBeamIndices.filter(
    (i) => metrics[i].cx >= beamMinX - 16 * scale && metrics[i].cx <= beamMaxX + 16 * scale
  );
  if (inSpan.length < 2) return null;

  // Find tall stem/combined-head+stem strokes inside the beam span
  const stemIndices = inSpan
    .filter((i) => metrics[i].height >= 14 * scale && metrics[i].height >= Math.max(1, metrics[i].width) * 0.7)
    .sort((a, b) => metrics[a].cx - metrics[b].cx);

  if (stemIndices.length < 2) return null;

  // Avoid confusing a Sharp (#) with a beamed group (Sharp's 2 verticals are < 11*scale apart)
  const stemSpanX = metrics[stemIndices[stemIndices.length - 1]].cx - metrics[stemIndices[0]].cx;
  if (stemSpanX < 14 * scale) return null;

  // Assign any separate compact notehead strokes to their nearest stem
  const stemSet = new Set(stemIndices);
  const stemBuckets: number[][] = stemIndices.map((sIdx) => [sIdx]);
  for (const idx of inSpan) {
    if (stemSet.has(idx)) continue;
    const m = metrics[idx];
    let bestBucket = 0;
    let bestDist = Infinity;
    stemIndices.forEach((sIdx, bIdx) => {
      const d = Math.abs(m.cx - metrics[sIdx].cx);
      if (d < bestDist) {
        bestDist = d;
        bestBucket = bIdx;
      }
    });
    if (bestDist <= 18 * scale) {
      stemBuckets[bestBucket].push(idx);
    }
  }

  const duration: DurationValue = beamIndices.length >= 2 ? 16 : 8;
  const noteActions: RecognizedInkAction[] = [];

  for (const bucket of stemBuckets) {
    const stemM = metrics[bucket[0]];
    // The beam is at the stem tips, so the notehead is ALWAYS at the opposite end from beamAvgY!
    const beamIsAtTop = Math.abs(beamAvgY - stemM.minY) <= Math.abs(beamAvgY - stemM.maxY);

    // Check if there is a separate notehead stroke in this bucket
    const headCandidateIdx = bucket.slice(1).find((idx) => isCompactNotehead(metrics[idx], scale));
    const headX = headCandidateIdx !== undefined ? metrics[headCandidateIdx].cx : stemM.cx;
    const headY =
      headCandidateIdx !== undefined
        ? metrics[headCandidateIdx].cy
        : beamIsAtTop
        ? stemM.maxY - 4.5 * scale
        : stemM.minY + 4.5 * scale;

    const offset = yToDiatonicOffset(headY, centerY, scale);
    noteActions.push({
      kind: 'note',
      duration,
      diatonicOffset: offset,
      insertIndex: findInsertIndex(headX, positionedElements),
      label: `${durationLabel(duration)} ${diatonicOffsetToPitchLabel(offset, clef)}`,
    });
  }

  if (noteActions.length < 2) return null;

  const firstInsertIndex =
    noteActions[0].kind === 'note' ? noteActions[0].insertIndex : positionedElements.length;
  const beamAction: RecognizedInkAction = {
    kind: 'beam',
    startIndex: firstInsertIndex,
    endIndex: firstInsertIndex + noteActions.length - 1,
    forceDuration: duration,
    label: `Beamed ${noteActions.length} ${duration === 16 ? '16th' : '8th'} Notes`,
  };

  return [...noteActions, beamAction];
}

/**
 * If a horizontal cluster accidentally contains 2+ tall vertical stems spaced >= 13*scale apart
 * (e.g., two notes drawn closely side-by-side) and is NOT a Sharp (#), splits it into
 * separate per-note clusters around each stem.
 */
function splitClusterByMultipleStems(cluster: InkStroke[], scale: number): InkStroke[][] {
  if (cluster.length < 2) return [cluster];
  const mList = cluster.map((s) => computeStrokeMetrics(s, scale));

  // If it looks like a Sharp (#) (2+ verticals very close + 1+ horizontal bars), keep intact
  const horizCount = mList.filter((m) => isHorizontalStroke(m, scale)).length;
  const stemIndices = mList
    .map((m, idx) => ({ m, idx }))
    .filter(({ m }) => m.height >= 15 * scale && m.height >= Math.max(1, m.width) * 0.85)
    .sort((a, b) => a.m.cx - b.m.cx);

  if (stemIndices.length < 2) return [cluster];

  // Check if consecutive stems are separated by >= 13*scale (real separate notes, not a Sharp)
  const splitStems = [stemIndices[0]];
  for (let i = 1; i < stemIndices.length; i++) {
    const prev = splitStems[splitStems.length - 1];
    if (stemIndices[i].m.cx - prev.m.cx >= 13 * scale) {
      splitStems.push(stemIndices[i]);
    }
  }
  if (splitStems.length < 2) return [cluster];
  if (horizCount >= 2 && splitStems[splitStems.length - 1].m.cx - splitStems[0].m.cx <= 16 * scale) {
    return [cluster];
  }

  // Assign every stroke in the cluster to its nearest stem X
  const buckets: InkStroke[][] = splitStems.map(() => []);
  cluster.forEach((stroke, idx) => {
    const cx = mList[idx].cx;
    let best = 0;
    let bestDist = Infinity;
    splitStems.forEach((st, bIdx) => {
      const d = Math.abs(cx - st.m.cx);
      if (d < bestDist) {
        bestDist = d;
        best = bIdx;
      }
    });
    buckets[best].push(stroke);
  });

  return buckets.filter((b) => b.length > 0);
}

/**
 * Splits a multi-element batch of strokes horizontally into independent left-to-right symbol
 * clusters (so the user can draw several notes/rests/barlines rapidly in one continuous flow),
 * while also recognizing all-in-one beamed note groups (♫ / ♬) and double beams.
 */
export function recognizeMusicInkBatch(
  strokes: InkStroke[],
  ctx: InkStaffContext
): RecognizedInkAction[] {
  const validStrokes = strokes.filter((s) => s.points && s.points.length > 0);
  if (validStrokes.length === 0) return [];
  if (validStrokes.length === 1) {
    const single = recognizeMusicInk(validStrokes, ctx);
    return single ? [single] : [];
  }

  const { scale } = ctx;
  const metrics = validStrokes.map((s) => computeStrokeMetrics(s, scale));

  // 1. Double beam across 2+ existing notes
  if (
    validStrokes.length === 2 &&
    metrics.every((m) => isHorizontalStroke(m, scale) && m.width >= 24 * scale)
  ) {
    const beam = recognizeMusicInk(validStrokes, ctx);
    if (beam && beam.kind === 'beam') return [beam];
  }

  // 2. All-in-one Beamed Note Group (2..6 notes + 1 or 2 connecting beam lines drawn together!)
  const beamedGroup = recognizeBeamedGroupInBatch(validStrokes, metrics, ctx);
  if (beamedGroup) {
    return beamedGroup;
  }

  // 2B. Stacked Double/Triple Note Chord drawn as a single multi-stroke batch
  const wholeBatchChord = recognizeStackedChord(validStrokes, metrics, ctx);
  if (wholeBatchChord) {
    return [wholeBatchChord];
  }

  // 2C. Personal profile check for custom beamed-8th / beamed-16th shorthand (e.g. fast 2-stroke beamed notes)
  const personalBeamedPreds = classifyWithUserProfile(
    validStrokes,
    scale,
    ['beamed-eighth', 'beamed-sixteenth'],
    1
  );
  if (
    personalBeamedPreds.length > 0 &&
    personalBeamedPreds[0].similarity >= 0.80 &&
    validStrokes.length >= 2
  ) {
    const beamDuration: DurationValue =
      personalBeamedPreds[0].symbolId === 'beamed-sixteenth' ? 16 : 8;
    const overallMinX = Math.min(...metrics.map((m) => m.minX));
    const overallMaxX = Math.max(...metrics.map((m) => m.maxX));
    if (overallMaxX - overallMinX >= 18 * scale) {
      const midX = (overallMinX + overallMaxX) * 0.5;
      const allPts = validStrokes.flatMap((s) => s.points);
      const leftPts = allPts.filter((p) => p.x <= midX);
      const rightPts = allPts.filter((p) => p.x > midX);
      if (leftPts.length > 0 && rightPts.length > 0) {
        const leftY = leftPts.reduce((s, p) => s + p.y, 0) / leftPts.length;
        const rightY = rightPts.reduce((s, p) => s + p.y, 0) / rightPts.length;
        const leftOff = yToDiatonicOffset(leftY, ctx.centerY, scale);
        const rightOff = yToDiatonicOffset(rightY, ctx.centerY, scale);
        const firstIdx = findInsertIndex(overallMinX, ctx.positionedElements);
        return [
          {
            kind: 'note',
            duration: beamDuration,
            diatonicOffset: leftOff,
            insertIndex: firstIdx,
            label: `${durationLabel(beamDuration)} ${diatonicOffsetToPitchLabel(leftOff, ctx.clef)}`,
          },
          {
            kind: 'note',
            duration: beamDuration,
            diatonicOffset: rightOff,
            insertIndex: firstIdx,
            label: `${durationLabel(beamDuration)} ${diatonicOffsetToPitchLabel(rightOff, ctx.clef)}`,
          },
          {
            kind: 'beam',
            startIndex: firstIdx,
            endIndex: firstIdx + 1,
            forceDuration: beamDuration,
            label: `Beamed 2 ${beamDuration === 16 ? '16th' : '8th'} Notes`,
          },
        ];
      }
    }
  }

  // 3. Sort strokes left-to-right by minX and cluster horizontally overlapping/adjacent strokes
  const order = validStrokes.map((_, idx) => idx).sort((a, b) => metrics[a].minX - metrics[b].minX);
  const gapThreshold = 8 * scale;

  const rawClusters: InkStroke[][] = [];
  let currentCluster: InkStroke[] = [validStrokes[order[0]]];
  let clusterMaxX = metrics[order[0]].maxX;

  for (let i = 1; i < order.length; i++) {
    const idx = order[i];
    const m = metrics[idx];
    if (m.minX <= clusterMaxX + gapThreshold) {
      currentCluster.push(validStrokes[idx]);
      if (m.maxX > clusterMaxX) clusterMaxX = m.maxX;
    } else {
      rawClusters.push(currentCluster);
      currentCluster = [validStrokes[idx]];
      clusterMaxX = m.maxX;
    }
  }
  rawClusters.push(currentCluster);

  // 4. Split any cluster that still contains 2+ separate stems (closely-drawn consecutive notes)
  const finalClusters: InkStroke[][] = [];
  for (const c of rawClusters) {
    // First check if this sub-cluster itself is an all-in-one beamed group
    if (c.length >= 3) {
      const subMetrics = c.map((s) => computeStrokeMetrics(s, scale));
      const subBeam = recognizeBeamedGroupInBatch(c, subMetrics, ctx);
      if (subBeam) {
        finalClusters.push(c);
        continue;
      }
    }
    finalClusters.push(...splitClusterByMultipleStems(c, scale));
  }

  if (finalClusters.length === 1) {
    const res = recognizeMusicInk(finalClusters[0], ctx);
    return res ? [res] : [];
  }

  const actions: RecognizedInkAction[] = [];
  for (const cluster of finalClusters) {
    if (cluster.length >= 3) {
      const subMetrics = cluster.map((s) => computeStrokeMetrics(s, scale));
      const subBeam = recognizeBeamedGroupInBatch(cluster, subMetrics, ctx);
      if (subBeam) {
        actions.push(...subBeam);
        continue;
      }
    }
    const res = recognizeMusicInk(cluster, ctx);
    if (res) actions.push(res);
  }
  return actions;
}
