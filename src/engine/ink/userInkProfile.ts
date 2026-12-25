import type { InkStroke } from './musicInkRecognizer';
import { getLoadedHomusCnnModel, rasterizeBlurredGrid } from './homusCnn';

export type CalibrationSymbolId =
  | 'whole-note'
  | 'half-note'
  | 'quarter-note'
  | 'eighth-note'
  | 'sixteenth-note'
  | 'beamed-eighth'
  | 'beamed-sixteenth'
  | 'chord-double'
  | 'chord-triple'
  | 'multi-mixed'
  | 'quarter-rest'
  | 'eighth-rest'
  | 'barline'
  | 'sharp'
  | 'flat'
  | 'natural';

export interface CalibrationSymbolSpec {
  id: CalibrationSymbolId;
  title: string;
  glyph: string;
  category: 'Core Notes' | 'Beamed & Multi-Note' | 'Chords' | 'Rests & Symbols';
  instruction: string;
  tip: string;
}

export const CALIBRATION_SYMBOLS: CalibrationSymbolSpec[] = [
  {
    id: 'whole-note',
    title: 'Whole Note',
    glyph: '𝅝',
    category: 'Core Notes',
    instruction: 'Draw a hollow oval notehead with no stem.',
    tip: 'Draw it on any staff line or space just like you normally would.',
  },
  {
    id: 'half-note',
    title: 'Half Note',
    glyph: '𝅗𝅥',
    category: 'Core Notes',
    instruction: 'Draw a hollow oval notehead with a stem (up or down).',
    tip: 'Use your natural stroke order — head first or stem first both work.',
  },
  {
    id: 'quarter-note',
    title: 'Quarter Note',
    glyph: '♩',
    category: 'Core Notes',
    instruction: 'Draw a filled notehead (dot, oval, or quick slash) with a stem.',
    tip: 'Fast musician slashes or solid dots are both learned automatically.',
  },
  {
    id: 'eighth-note',
    title: 'Eighth Note',
    glyph: '♪',
    category: 'Core Notes',
    instruction: 'Draw a filled notehead, stem, and 1 flag.',
    tip: 'Draw the flag in one continuous stroke or as a separate flick.',
  },
  {
    id: 'sixteenth-note',
    title: 'Sixteenth Note',
    glyph: '𝅘𝅥𝅯',
    category: 'Core Notes',
    instruction: 'Draw a filled notehead, stem, and 2 flags.',
    tip: 'Draw your natural double-flag style.',
  },
  {
    id: 'beamed-eighth',
    title: 'Beamed 8th Notes',
    glyph: '♫',
    category: 'Beamed & Multi-Note',
    instruction: 'Draw 2 (or more) notes connected by 1 horizontal beam.',
    tip: 'Draw all noteheads, stems, and the connecting beam together.',
  },
  {
    id: 'beamed-sixteenth',
    title: 'Beamed 16th Notes',
    glyph: '♬',
    category: 'Beamed & Multi-Note',
    instruction: 'Draw 2 (or more) notes connected by 2 horizontal beams.',
    tip: 'Two parallel beams across the stem tips.',
  },
  {
    id: 'multi-mixed',
    title: 'Multiple Notes (Mixed Rhythm)',
    glyph: '♩ ♪',
    category: 'Beamed & Multi-Note',
    instruction: 'Draw 2 consecutive notes of different durations side-by-side (e.g. quarter + eighth).',
    tip: 'Helps calibrate how closely you space consecutive notes.',
  },
  {
    id: 'chord-double',
    title: 'Double Note (Dyad / 2-Note Chord)',
    glyph: '♫₂',
    category: 'Chords',
    instruction: 'Draw 2 noteheads stacked vertically sharing 1 stem.',
    tip: 'For example, a 3rd or 5th stacked on one stem.',
  },
  {
    id: 'chord-triple',
    title: 'Triple Note (Triad / 3-Note Chord)',
    glyph: '♫₃',
    category: 'Chords',
    instruction: 'Draw 3 noteheads stacked vertically sharing 1 stem.',
    tip: 'For example, a C–E–G triad on one stem.',
  },
  {
    id: 'quarter-rest',
    title: 'Quarter Rest',
    glyph: '𝄽',
    category: 'Rests & Symbols',
    instruction: 'Draw your usual quarter rest (zig-zag / squiggle).',
    tip: 'Any personal shorthand works once calibrated.',
  },
  {
    id: 'eighth-rest',
    title: 'Eighth Rest',
    glyph: '𝄾',
    category: 'Rests & Symbols',
    instruction: 'Draw your usual eighth rest (7-shape or dot + diagonal).',
    tip: 'Draw it at your normal size on the staff.',
  },
  {
    id: 'barline',
    title: 'Barline',
    glyph: '|',
    category: 'Rests & Symbols',
    instruction: 'Draw a vertical barline spanning the staff.',
    tip: 'Top-to-bottom or bottom-to-top.',
  },
  {
    id: 'sharp',
    title: 'Sharp',
    glyph: '♯',
    category: 'Rests & Symbols',
    instruction: 'Draw a sharp symbol (#).',
    tip: 'Draw with your usual 4 strokes (or quick shorthand).',
  },
  {
    id: 'flat',
    title: 'Flat',
    glyph: '♭',
    category: 'Rests & Symbols',
    instruction: 'Draw a flat symbol (b).',
    tip: '1-stroke or 2-stroke flat both work.',
  },
  {
    id: 'natural',
    title: 'Natural',
    glyph: '♮',
    category: 'Rests & Symbols',
    instruction: 'Draw a natural symbol (♮).',
    tip: 'Two opposing L-strokes.',
  },
];

export interface InkStructuralFeatures {
  strokeCount: number;
  aspectRatio: number; // log2(width / height), clamped [-3, 3]
  fillRatio: number; // totalPathLength / bboxPerimeter, clamped [0, 6]
  closureRatio: number; // average startEndDist / pathLength
  verticalCount: number;
  horizontalCount: number;
  compactCount: number;
  xReversals: number;
  yReversals: number;
  maxStrokeGapX: number; // normalized max horizontal gap between strokes (0..2)
}

export interface UserInkSample {
  id: string;
  symbolId: CalibrationSymbolId;
  createdAt: number;
  raster16: number[]; // length 256, quantized to 3 decimal places
  embedding?: number[]; // optional L2-normalized CNN fc1 embedding
  structure: InkStructuralFeatures;
}

export interface UserInkProfile {
  version: 1;
  samples: UserInkSample[];
  updatedAt: number;
}

export interface UserProfilePrediction {
  symbolId: CalibrationSymbolId;
  confidence: number;
  similarity: number;
}

export const USER_INK_PROFILE_STORAGE_KEY = 'noteation-user-ink-profile-v1';
export const USER_INK_CALIBRATION_DISMISSED_KEY = 'noteation-ink-calibration-dismissed-v1';

const RASTER_SIZE = 16;
const MAX_SAMPLES_PER_SYMBOL = 8;

let cachedProfile: UserInkProfile | null = null;

function safeLocalStorageGet(key: string): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeLocalStorageSet(key: string, value: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore quota or privacy mode errors
  }
}

function safeLocalStorageRemove(key: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(key);
  } catch {
    // Ignore errors
  }
}

export function hasDismissedCalibration(): boolean {
  return safeLocalStorageGet(USER_INK_CALIBRATION_DISMISSED_KEY) === '1';
}

export function setDismissedCalibration(dismissed: boolean): void {
  if (dismissed) {
    safeLocalStorageSet(USER_INK_CALIBRATION_DISMISSED_KEY, '1');
  } else {
    safeLocalStorageRemove(USER_INK_CALIBRATION_DISMISSED_KEY);
  }
}

export function extractInkStructuralFeatures(
  strokes: InkStroke[],
  scale: number = 1.0
): InkStructuralFeatures {
  let allMinX = Infinity;
  let allMaxX = -Infinity;
  let allMinY = Infinity;
  let allMaxY = -Infinity;
  let totalPath = 0;
  let closureSum = 0;
  let verticalCount = 0;
  let horizontalCount = 0;
  let compactCount = 0;
  let totalXRev = 0;
  let totalYRev = 0;

  const strokeRanges: { minX: number; maxX: number }[] = [];

  for (const s of strokes) {
    const pts = s.points;
    if (!pts || pts.length === 0) continue;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let path = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
      if (i > 0) path += Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y);
    }

    if (minX < allMinX) allMinX = minX;
    if (maxX > allMaxX) allMaxX = maxX;
    if (minY < allMinY) allMinY = minY;
    if (maxY > allMaxY) allMaxY = maxY;
    totalPath += path;
    strokeRanges.push({ minX, maxX });

    const w = Math.max(0, maxX - minX);
    const h = Math.max(0, maxY - minY);
    const startEnd = Math.hypot(pts[pts.length - 1].x - pts[0].x, pts[pts.length - 1].y - pts[0].y);
    closureSum += path > 1e-3 ? startEnd / path : 0;

    if (h >= 12 * scale && h >= Math.max(1, w) * 1.1) {
      verticalCount++;
    } else if (w >= 12 * scale && w >= Math.max(1, h) * 1.5) {
      horizontalCount++;
    } else if (Math.max(w, h) <= 28 * scale) {
      compactCount++;
    }

    // Reversals
    const revThresh = 4 * scale;
    let lastXDir = 0;
    let anchorX = pts[0].x;
    let lastYDir = 0;
    let anchorY = pts[0].y;
    for (let i = 1; i < pts.length; i++) {
      const dx = pts[i].x - anchorX;
      if (Math.abs(dx) >= revThresh) {
        const dir = dx > 0 ? 1 : -1;
        if (lastXDir !== 0 && dir !== lastXDir) totalXRev++;
        lastXDir = dir;
        anchorX = pts[i].x;
      }
      const dy = pts[i].y - anchorY;
      if (Math.abs(dy) >= revThresh) {
        const dir = dy > 0 ? 1 : -1;
        if (lastYDir !== 0 && dir !== lastYDir) totalYRev++;
        lastYDir = dir;
        anchorY = pts[i].y;
      }
    }
  }

  const totalW = Number.isFinite(allMinX) ? Math.max(1, allMaxX - allMinX) : 1;
  const totalH = Number.isFinite(allMinY) ? Math.max(1, allMaxY - allMinY) : 1;
  const aspectRatio = Math.max(-3, Math.min(3, Math.log2(totalW / totalH)));
  const perim = Math.max(1, 2 * (totalW + totalH));
  const fillRatio = Math.max(0, Math.min(6, totalPath / perim));
  const closureRatio = strokes.length > 0 ? closureSum / strokes.length : 0;

  // Max horizontal gap between consecutive sorted stroke boxes, normalized by height
  let maxGap = 0;
  if (strokeRanges.length >= 2) {
    strokeRanges.sort((a, b) => a.minX - b.minX);
    let curMax = strokeRanges[0].maxX;
    for (let i = 1; i < strokeRanges.length; i++) {
      const gap = strokeRanges[i].minX - curMax;
      if (gap > maxGap) maxGap = gap;
      if (strokeRanges[i].maxX > curMax) curMax = strokeRanges[i].maxX;
    }
  }

  return {
    strokeCount: strokes.length,
    aspectRatio: Math.round(aspectRatio * 1000) / 1000,
    fillRatio: Math.round(fillRatio * 1000) / 1000,
    closureRatio: Math.round(closureRatio * 1000) / 1000,
    verticalCount,
    horizontalCount,
    compactCount,
    xReversals: Math.min(12, totalXRev),
    yReversals: Math.min(12, totalYRev),
    maxStrokeGapX: Math.round(Math.max(0, Math.min(2, maxGap / Math.max(10 * scale, totalH))) * 1000) / 1000,
  };
}

function quantizeArray(arr: Float32Array): number[] {
  const res: number[] = new Array(arr.length);
  for (let i = 0; i < arr.length; i++) {
    res[i] = Math.round(arr[i] * 1000) / 1000;
  }
  return res;
}

function cosineSim(a: Float32Array | number[], b: Float32Array | number[]): number {
  const len = Math.min(a.length, b.length);
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na * nb);
  return denom > 1e-6 ? Math.max(0, Math.min(1, dot / denom)) : 0;
}

function structuralSimilarity(a: InkStructuralFeatures, b: InkStructuralFeatures): number {
  const dStroke = Math.min(1, Math.abs(a.strokeCount - b.strokeCount) / 3);
  const dAspect = Math.min(1, Math.abs(a.aspectRatio - b.aspectRatio) / 1.8);
  const dFill = Math.min(1, Math.abs(a.fillRatio - b.fillRatio) / 1.5);
  const dClosure = Math.min(1, Math.abs(a.closureRatio - b.closureRatio) / 0.8);
  const dVert = Math.min(1, Math.abs(a.verticalCount - b.verticalCount) / 2);
  const dHoriz = Math.min(1, Math.abs(a.horizontalCount - b.horizontalCount) / 2);
  const dCompact = Math.min(1, Math.abs(a.compactCount - b.compactCount) / 2.5);
  const dRev = Math.min(
    1,
    (Math.abs(a.xReversals - b.xReversals) + Math.abs(a.yReversals - b.yReversals)) / 8
  );

  const weightedDist =
    dStroke * 0.16 +
    dAspect * 0.20 +
    dFill * 0.16 +
    dClosure * 0.10 +
    dVert * 0.13 +
    dHoriz * 0.11 +
    dCompact * 0.08 +
    dRev * 0.06;

  return Math.max(0, 1 - weightedDist);
}

export function loadUserInkProfile(): UserInkProfile {
  if (cachedProfile) return cachedProfile;
  const raw = safeLocalStorageGet(USER_INK_PROFILE_STORAGE_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as UserInkProfile;
      if (parsed && parsed.version === 1 && Array.isArray(parsed.samples)) {
        cachedProfile = parsed;
        return parsed;
      }
    } catch {
      // Fall through to empty profile
    }
  }
  cachedProfile = { version: 1, samples: [], updatedAt: Date.now() };
  return cachedProfile;
}

export function saveUserInkProfile(profile: UserInkProfile): void {
  cachedProfile = { ...profile, updatedAt: Date.now() };
  safeLocalStorageSet(USER_INK_PROFILE_STORAGE_KEY, JSON.stringify(cachedProfile));
}

export function resetCachedUserInkProfile(): void {
  cachedProfile = null;
}

export function createUserInkSample(
  symbolId: CalibrationSymbolId,
  strokes: InkStroke[],
  scale: number = 1.0
): UserInkSample {
  const raster = rasterizeBlurredGrid(strokes, RASTER_SIZE);
  const model = getLoadedHomusCnnModel();
  const emb = model ? model.extractEmbedding(strokes) : null;
  const structure = extractInkStructuralFeatures(strokes, scale);

  return {
    id: `sample-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    symbolId,
    createdAt: Date.now(),
    raster16: quantizeArray(raster),
    ...(emb ? { embedding: quantizeArray(emb) } : {}),
    structure,
  };
}

export function addUserInkSample(
  symbolId: CalibrationSymbolId,
  strokes: InkStroke[],
  scale: number = 1.0
): UserInkProfile {
  const profile = loadUserInkProfile();
  const sample = createUserInkSample(symbolId, strokes, scale);

  const existingForSymbol = profile.samples.filter((s) => s.symbolId === symbolId);
  const others = profile.samples.filter((s) => s.symbolId !== symbolId);
  const trimmed = [...existingForSymbol, sample].slice(-MAX_SAMPLES_PER_SYMBOL);

  const next: UserInkProfile = {
    version: 1,
    samples: [...others, ...trimmed],
    updatedAt: Date.now(),
  };
  saveUserInkProfile(next);
  return next;
}

export function removeUserInkSamplesForSymbol(symbolId: CalibrationSymbolId): UserInkProfile {
  const profile = loadUserInkProfile();
  const next: UserInkProfile = {
    version: 1,
    samples: profile.samples.filter((s) => s.symbolId !== symbolId),
    updatedAt: Date.now(),
  };
  saveUserInkProfile(next);
  return next;
}

export function clearUserInkProfile(): UserInkProfile {
  const next: UserInkProfile = { version: 1, samples: [], updatedAt: Date.now() };
  saveUserInkProfile(next);
  return next;
}

export function getTrainedSymbolCounts(profile?: UserInkProfile): Record<CalibrationSymbolId, number> {
  const p = profile ?? loadUserInkProfile();
  const counts = {} as Record<CalibrationSymbolId, number>;
  for (const spec of CALIBRATION_SYMBOLS) {
    counts[spec.id] = 0;
  }
  for (const s of p.samples) {
    if (s.symbolId in counts) {
      counts[s.symbolId]++;
    }
  }
  return counts;
}

/**
 * Classifies a drawn stroke group against the user's personal calibrated handwriting profile
 * using multi-modal similarity (blurred raster + CNN embedding + structural geometry).
 */
export function classifyWithUserProfile(
  strokes: InkStroke[],
  scale: number = 1.0,
  allowedSymbols?: CalibrationSymbolId[],
  topK: number = 3
): UserProfilePrediction[] {
  const profile = loadUserInkProfile();
  if (profile.samples.length === 0) return [];

  const validStrokes = strokes.filter((s) => s.points && s.points.length > 0);
  if (validStrokes.length === 0) return [];

  const queryRaster = rasterizeBlurredGrid(validStrokes, RASTER_SIZE);
  const model = getLoadedHomusCnnModel();
  const queryEmb = model ? model.extractEmbedding(validStrokes) : null;
  const queryStruct = extractInkStructuralFeatures(validStrokes, scale);

  const allowSet = allowedSymbols ? new Set(allowedSymbols) : null;
  const classScores = new Map<CalibrationSymbolId, number[]>();

  for (const sample of profile.samples) {
    if (allowSet && !allowSet.has(sample.symbolId)) continue;

    const rSim = cosineSim(queryRaster, sample.raster16);
    const sSim = structuralSimilarity(queryStruct, sample.structure);
    let combined: number;

    if (queryEmb && sample.embedding && sample.embedding.length === queryEmb.length) {
      const eSim = cosineSim(queryEmb, sample.embedding);
      combined = rSim * 0.45 + eSim * 0.30 + sSim * 0.25;
    } else {
      combined = rSim * 0.65 + sSim * 0.35;
    }

    const list = classScores.get(sample.symbolId) || [];
    list.push(combined);
    classScores.set(sample.symbolId, list);
  }

  if (classScores.size === 0) return [];

  // Score each symbol by blending its best matching sample (75%) and mean of top-2 (25%)
  const ranked: { symbolId: CalibrationSymbolId; similarity: number }[] = [];
  for (const [symbolId, scores] of classScores.entries()) {
    scores.sort((a, b) => b - a);
    const best = scores[0];
    const second = scores.length > 1 ? scores[1] : best;
    const score = best * 0.75 + ((best + second) * 0.5) * 0.25;
    ranked.push({ symbolId, similarity: score });
  }

  ranked.sort((a, b) => b.similarity - a.similarity);

  // Convert similarity + margin over #2 into calibrated confidence (0..1)
  const top1 = ranked[0].similarity;
  const top2 = ranked.length > 1 ? ranked[1].similarity : Math.max(0, top1 - 0.15);
  const margin = Math.max(0, top1 - top2);

  return ranked.slice(0, topK).map((entry, idx) => {
    const baseConf = Math.max(0, Math.min(1, (entry.similarity - 0.45) / 0.50));
    const marginBoost = idx === 0 ? Math.min(0.15, margin * 1.2) : 0;
    return {
      symbolId: entry.symbolId,
      similarity: entry.similarity,
      confidence: Math.max(0, Math.min(0.99, baseConf + marginBoost)),
    };
  });
}
