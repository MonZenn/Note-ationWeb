import {
  MusicElement,
  NoteElement,
  RestElement,
  TimeSignatureElement,
  ClefType,
  PageSetupConfig,
  HeaderCompactness,
  ScoreInfo,
  ScoreFontsConfig,
  FontSetting,
  DurationValue,
  TiePair,
  OttavaType,
  TupletDisplayMode,
} from '../../types/score';

export const KEY_SIGNATURE_OFFSETS: Record<ClefType, { sharps: number[]; flats: number[] }> = {
  treble: {
    // Sharps: F5, C5, G5, D5, A4, E5, B4
    sharps: [4, 1, 5, 2, -1, 3, 0],
    // Flats:  B4, E5, A4, D5, G4, C5, F4
    flats:  [0, 3, -1, 2, -2, 1, -3],
  },
  bass: {
    // Sharps: F4, C4, G4, D4, A3, E4, B3
    sharps: [2, -1, 3, 0, -3, 1, -2],
    // Flats:  B3, E4, A3, D4, G3, C4, F3
    flats:  [-2, 1, -3, 0, -4, -1, -5],
  },
  alto: {
    // Sharps: F5, C5, G5, D5, A4, E4, B4
    sharps: [3, 0, 4, 1, -2, 2, -1],
    // Flats:  B4, E4, A4, D4, G4, C4, F4
    flats:  [-1, 2, -2, 1, -3, 0, -4],
  },
  tenor: {
    // Sharps: F4, C4, G4, D4, A3, E4, B3
    sharps: [1, 5, 2, 6, 3, 0, 4],
    // Flats:  B3, E4, A3, D4, G3, C4, F3
    flats:  [1, 4, 0, 3, -1, 2, -2],
  },
  percussion: {
    sharps: [],
    flats: [],
  },
};

export const DEFAULT_PAGE_SETUP: PageSetupConfig = {
  staffScale: 0.75,
  staffSpacing: 45,
  systemSpacing: 55,
  headerSpacing: 24,
  headerCompactness: 'standard',
  pageWidthMm: 215.9,
  pageHeightMm: 279.4,
  margins: {
    topMm: 12,
    bottomMm: 12,
    leftMm: 12,
    rightMm: 12,
  },
};

export const DEFAULT_SCORE_FONTS: ScoreFontsConfig = {
  title: { family: 'Georgia', sizePt: 24, bold: true },
  subtitle: { family: 'Georgia', sizePt: 14, italic: true },
  composer: { family: 'Georgia', sizePt: 12, bold: true },
  lyricist: { family: 'Georgia', sizePt: 11, italic: true },
  staffLyrics: { family: 'Times New Roman', sizePt: 11 },
  measureNumbers: { family: 'Georgia', sizePt: 10, bold: true },
  pageNumbers: { family: 'Georgia', sizePt: 10 },
  chordsAndText: { family: 'Arial', sizePt: 12, bold: true },
  staffLabels: { family: 'Georgia', sizePt: 11, bold: true },
};

export function resolvePageSetup(
  pageSetup?: Partial<PageSetupConfig> | {
    staffScale?: number;
    staffSpacing?: number;
    systemSpacing?: number;
    headerSpacing?: number;
    headerCompactness?: HeaderCompactness;
    pageWidthMm?: number;
    pageHeightMm?: number;
    margins?: Partial<PageSetupConfig['margins']>;
  }
): PageSetupConfig {
  const p = pageSetup || {};
  const rawScale = p.staffScale ?? DEFAULT_PAGE_SETUP.staffScale;
  const staffScale = Number.isFinite(rawScale)
    ? Math.max(0.25, Math.min(3.0, rawScale))
    : DEFAULT_PAGE_SETUP.staffScale;

  const validatePositive = (val: unknown, defaultVal: number, min = 50, max = 2000): number => {
    return typeof val === 'number' && Number.isFinite(val) && val > 0 ? Math.max(min, Math.min(max, val)) : defaultVal;
  };

  const validateNonNegative = (val: unknown, defaultVal: number): number => {
    return typeof val === 'number' && Number.isFinite(val) && val >= 0 ? val : defaultVal;
  };

  const staffSpacing = validateNonNegative(p.staffSpacing, DEFAULT_PAGE_SETUP.staffSpacing);
  const systemSpacing = validateNonNegative(p.systemSpacing, DEFAULT_PAGE_SETUP.systemSpacing);
  const pageWidthMm = validatePositive(p.pageWidthMm, DEFAULT_PAGE_SETUP.pageWidthMm ?? 215.9);
  const pageHeightMm = validatePositive(p.pageHeightMm, DEFAULT_PAGE_SETUP.pageHeightMm ?? 279.4);

  const m = p.margins || {};
  const margins = {
    topMm: validateNonNegative(m.topMm, DEFAULT_PAGE_SETUP.margins.topMm),
    bottomMm: validateNonNegative(m.bottomMm, DEFAULT_PAGE_SETUP.margins.bottomMm),
    leftMm: validateNonNegative(m.leftMm, DEFAULT_PAGE_SETUP.margins.leftMm),
    rightMm: validateNonNegative(m.rightMm, DEFAULT_PAGE_SETUP.margins.rightMm),
  };

  const headerSpacing = validateNonNegative(p.headerSpacing, DEFAULT_PAGE_SETUP.headerSpacing ?? 24);
  const headerCompactness: HeaderCompactness =
    p.headerCompactness === 'compact' || p.headerCompactness === 'spacious' || p.headerCompactness === 'standard'
      ? p.headerCompactness
      : 'standard';

  return {
    staffScale,
    staffSpacing,
    systemSpacing,
    headerSpacing,
    headerCompactness,
    pageWidthMm,
    pageHeightMm,
    margins,
  };
}

export interface PageDimensions {
  widthMm: number;
  heightMm: number;
  widthPx: number;
  heightPx: number;
}

export function getPageDimensions(pageSetup?: Partial<PageSetupConfig>): PageDimensions {
  const resolved = resolvePageSetup(pageSetup);
  const widthMm = resolved.pageWidthMm ?? 215.9;
  const heightMm = resolved.pageHeightMm ?? 279.4;

  return {
    widthMm,
    heightMm,
    widthPx: Math.round(widthMm * MM_TO_PX),
    heightPx: Math.round(heightMm * MM_TO_PX),
  };
}

export function resolveScoreFonts(
  fonts?: Partial<ScoreFontsConfig> | { [K in keyof ScoreFontsConfig]?: Partial<FontSetting> }
): ScoreFontsConfig {
  const f = fonts || {};
  return {
    title: { ...DEFAULT_SCORE_FONTS.title, ...(f.title || {}) },
    subtitle: { ...DEFAULT_SCORE_FONTS.subtitle, ...(f.subtitle || {}) },
    composer: { ...DEFAULT_SCORE_FONTS.composer, ...(f.composer || {}) },
    lyricist: { ...DEFAULT_SCORE_FONTS.lyricist, ...(f.lyricist || {}) },
    staffLyrics: { ...DEFAULT_SCORE_FONTS.staffLyrics, ...(f.staffLyrics || {}) },
    measureNumbers: { ...DEFAULT_SCORE_FONTS.measureNumbers, ...(f.measureNumbers || {}) },
    pageNumbers: { ...DEFAULT_SCORE_FONTS.pageNumbers, ...(f.pageNumbers || {}) },
    chordsAndText: { ...DEFAULT_SCORE_FONTS.chordsAndText, ...(f.chordsAndText || {}) },
    staffLabels: { ...DEFAULT_SCORE_FONTS.staffLabels, ...(f.staffLabels || {}) },
  };
}

/**
 * Computes dynamic header height for Page 1 based on metadata present, typography, and compactness.
 * Bounds:
 * - 'compact': ~70px - 95px
 * - 'standard': ~140px - 165px
 * - 'spacious': ~180px - 210px
 */
export function computeScoreHeaderHeight(
  scoreInfo?: ScoreInfo,
  pageSetupConfig?: Partial<PageSetupConfig>,
  scoreFonts?: Partial<ScoreFontsConfig>
): number {
  const info = scoreInfo || {
    title: '',
    subtitle: '',
    composer: '',
    lyricist: '',
    arranger: '',
    tempo: 120,
    copyright: '',
  };
  const ps = resolvePageSetup(pageSetupConfig);
  const fonts = resolveScoreFonts(scoreFonts);

  const ptToPx = 96 / 72; // 1.3333 px per pt
  const compactness = ps.headerCompactness || 'standard';

  // Density configurations
  const config = {
    compact: {
      titleLineHeight: 1.15,
      subtitleLineHeight: 1.15,
      metadataLineHeight: 1.15,
      titleSubtitleGap: 2, // mt-0.5
      titleMetaGap: 8,     // mt-2
      bottomPadding: 8,    // pb-2
      defaultSpacing: 16,  // mb-4
      minHeight: 70,
      maxHeight: 105,
    },
    standard: {
      titleLineHeight: 1.25,
      subtitleLineHeight: 1.25,
      metadataLineHeight: 1.25,
      titleSubtitleGap: 4,  // mt-1
      titleMetaGap: 16,     // mt-4
      bottomPadding: 12,    // pb-3
      defaultSpacing: 24,   // mb-6
      minHeight: 130,
      maxHeight: 175,
    },
    spacious: {
      titleLineHeight: 1.35,
      subtitleLineHeight: 1.35,
      metadataLineHeight: 1.35,
      titleSubtitleGap: 8,  // mt-2
      titleMetaGap: 24,     // mt-6
      bottomPadding: 16,    // pb-4
      defaultSpacing: 32,   // mb-8
      minHeight: 175,
      maxHeight: 220,
    },
  }[compactness];

  // Match PaginatedCanvas headerTextScale so shrinking Notes also reclaims vertical space on Page 1
  const headerTextScale =
    ps.staffScale < 0.85
      ? Math.max(0.65, 0.58 + (ps.staffScale / 0.85) * 0.42)
      : 1.0;

  // 1. Title height
  const titlePt = (fonts.title.sizePt || 24) * headerTextScale;
  const titleHeight = titlePt * ptToPx * config.titleLineHeight;

  // 2. Subtitle height (if present)
  let subtitleHeight = 0;
  if (info.subtitle && info.subtitle.trim().length > 0) {
    const subtitlePt = (fonts.subtitle.sizePt || 14) * headerTextScale;
    subtitleHeight = config.titleSubtitleGap + subtitlePt * ptToPx * config.subtitleLineHeight;
  }

  // 3. Metadata row (composer, lyricist, arranger, tempo, dateText)
  const hasLeftMeta = Boolean(info.lyricist || info.tempo);
  const hasRightMeta = Boolean(info.composer || info.arranger || info.dateText);
  const hasMeta = hasLeftMeta || hasRightMeta;

  let metaHeight = 0;
  if (hasMeta) {
    const composerPt = fonts.composer.sizePt || 12;
    const lyricistPt = fonts.lyricist.sizePt || 11;
    const maxMetaPt = Math.max(composerPt, lyricistPt, 11) * headerTextScale;
    // Left has at most 2 lines (words, tempo)
    // Right has composer, arranger, dateText (up to 3 lines)
    const rightLines = (info.composer ? 1 : 0) + (info.arranger ? 1 : 0) + (info.dateText ? 1 : 0);
    const leftLines = (info.lyricist ? 1 : 0) + (info.tempo ? 1 : 0);
    const numMetaLines = Math.max(1, Math.min(3, Math.max(leftLines, rightLines)));

    metaHeight = config.titleMetaGap + numMetaLines * (maxMetaPt * ptToPx * config.metadataLineHeight);
  }

  // 4. Border line & bottom margin
  const borderLine = 1;
  const userSpacing = ps.headerSpacing !== undefined ? ps.headerSpacing : config.defaultSpacing;

  const totalRaw = titleHeight + subtitleHeight + metaHeight + config.bottomPadding + borderLine + userSpacing;

  // Bound to density min/max (scaled down when staffScale < 0.85 or user shrinks header font)
  const spacingDelta = userSpacing - config.defaultSpacing;
  const fontScaleRatio = Math.min(1.0, (fonts.title.sizePt || 24) / 24) * headerTextScale;
  const effectiveMin = Math.max(44, Math.round(config.minHeight * fontScaleRatio) + spacingDelta);
  const effectiveMax = Math.max(effectiveMin, config.maxHeight + spacingDelta);

  return Math.round(Math.max(effectiveMin, Math.min(effectiveMax, totalRaw)));
}

export const MM_TO_PX = 96 / 25.4;
export const STAFF_LINE_SPACING = 10;
export const STAFF_HALF_SPACING = STAFF_LINE_SPACING / 2; // 5px
export const STAFF_HEIGHT = STAFF_LINE_SPACING * 4; // 40px
export const STAFF_START_X = 80;

// Final Barline Engraving Constants (TASK-36)
export const FINAL_BARLINE_THIN_WIDTH = 1.5;
export const FINAL_BARLINE_GAP = 4;
export const FINAL_BARLINE_THICK_WIDTH = 3.5;
export const FINAL_BARLINE_RIBBON_EXTENSION = 12;

export interface FinalBarlineLayout {
  thinX: number;
  thickX: number;
  thinStrokeWidth: number;
  thickStrokeWidth: number;
  gap: number;
  outerEdge: number;
  ribbonStaffLineEnd: number;
}

/**
 * Computes the geometry and layout coordinates for a final barline (thin stroke + 4px gap + thick stroke)
 * and its staff line termination / extension.
 *
 * Gould / standard music engraving dimensions:
 * - Thin line: strokeWidth = 1.5 * scale, x = barX
 * - Inter-line gap: 4px * scale
 * - Thick line: strokeWidth = 3.5 * scale, x = barX + (4 + 3.5 / 2) * scale
 * - Outer edge of thick line: x = barX + (4 + 3.5) * scale
 * - Ribbon View staff lines extend 12px * scale past the outer edge of the thick stroke.
 */
export function getFinalBarlineLayout(
  x: number = 0,
  width?: number,
  scale: number = 1.0,
  isFlushRight: boolean = false
): FinalBarlineLayout {
  const thinStrokeWidth = FINAL_BARLINE_THIN_WIDTH * scale;
  const thickStrokeWidth = FINAL_BARLINE_THICK_WIDTH * scale;
  const gap = FINAL_BARLINE_GAP * scale;

  let thinX: number;
  let thickX: number;
  let outerEdge: number;

  if (isFlushRight && width !== undefined) {
    outerEdge = x + width;
    thickX = outerEdge - thickStrokeWidth / 2;
    thinX = thickX - thickStrokeWidth / 2 - gap;
  } else {
    thinX = x + 8 * scale;
    thickX = thinX + gap + thickStrokeWidth / 2;
    outerEdge = thickX + thickStrokeWidth / 2;
  }

  const ribbonStaffLineEnd = Math.round(outerEdge + FINAL_BARLINE_RIBBON_EXTENSION * scale);

  return {
    thinX,
    thickX,
    thinStrokeWidth,
    thickStrokeWidth,
    gap,
    outerEdge,
    ribbonStaffLineEnd,
  };
}

export interface BarlineLayout {
  lines: Array<{ x: number; strokeWidth: number }>;
  dots: number[];
  dotRadius: number;
}

/**
 * Single source of truth for barline horizontal geometry across ElementSvg and PaginatedCanvas.
 * When `isFlushRight` is true and `width` is provided (system-ending barlines in Page View),
 * the outermost right edge of the barline aligns flush with `x + width` so staff lines never
 * trail past the closing barline.
 */
export function getBarlineLayout(
  barType: import('../../types/score').BarLineElement['barType'] = 'single',
  x: number = 0,
  width?: number,
  scale: number = 1.0,
  isFlushRight: boolean = false
): BarlineLayout {
  const heavyStroke = 3.5 * scale;
  const lightStroke = 1.5 * scale;
  const dotRadius = 2 * scale;

  if (barType === 'final') {
    const finalLayout = getFinalBarlineLayout(x, width, scale, isFlushRight);
    return {
      lines: [
        { x: finalLayout.thinX, strokeWidth: finalLayout.thinStrokeWidth },
        { x: finalLayout.thickX, strokeWidth: finalLayout.thickStrokeWidth },
      ],
      dots: [],
      dotRadius,
    };
  }

  if (barType === 'repeat-start') {
    return {
      lines: [
        { x: x + 5 * scale, strokeWidth: heavyStroke },
        { x: x + 10 * scale, strokeWidth: lightStroke },
      ],
      dots: [x + 15 * scale],
      dotRadius,
    };
  }

  if (barType === 'repeat-end') {
    if (isFlushRight && width !== undefined) {
      const thickX = x + width - heavyStroke / 2;
      const thinX = thickX - 4 * scale;
      const dotX = thinX - 5 * scale;
      return {
        lines: [
          { x: thinX, strokeWidth: lightStroke },
          { x: thickX, strokeWidth: heavyStroke },
        ],
        dots: [dotX],
        dotRadius,
      };
    }
    return {
      lines: [
        { x: x + 10 * scale, strokeWidth: lightStroke },
        { x: x + 14 * scale, strokeWidth: heavyStroke },
      ],
      dots: [x + 5 * scale],
      dotRadius,
    };
  }

  if (barType === 'repeat-both') {
    if (isFlushRight && width !== undefined) {
      const rightDotX = x + width - dotRadius;
      const rightThinX = rightDotX - 4 * scale;
      const thickX = rightThinX - 4 * scale;
      const leftThinX = thickX - 4 * scale;
      const leftDotX = leftThinX - 4 * scale;
      return {
        lines: [
          { x: leftThinX, strokeWidth: lightStroke },
          { x: thickX, strokeWidth: heavyStroke },
          { x: rightThinX, strokeWidth: lightStroke },
        ],
        dots: [leftDotX, rightDotX],
        dotRadius,
      };
    }
    return {
      lines: [
        { x: x + 8 * scale, strokeWidth: lightStroke },
        { x: x + 12 * scale, strokeWidth: heavyStroke },
        { x: x + 16 * scale, strokeWidth: lightStroke },
      ],
      dots: [x + 4 * scale, x + 20 * scale],
      dotRadius,
    };
  }

  if (barType === 'double') {
    if (isFlushRight && width !== undefined) {
      const rightX = x + width - lightStroke / 2;
      const leftX = rightX - 5 * scale;
      return {
        lines: [
          { x: leftX, strokeWidth: lightStroke },
          { x: rightX, strokeWidth: lightStroke },
        ],
        dots: [],
        dotRadius,
      };
    }
    return {
      lines: [
        { x: x + 8 * scale, strokeWidth: lightStroke },
        { x: x + 13 * scale, strokeWidth: lightStroke },
      ],
      dots: [],
      dotRadius,
    };
  }

  // 'single'
  const lineX = isFlushRight && width !== undefined ? x + width - lightStroke / 2 : x + 10 * scale;
  return {
    lines: [{ x: lineX, strokeWidth: lightStroke }],
    dots: [],
    dotRadius,
  };
}

export function calculatePitchY(centerLineY: number, diatonicOffset: number, scale: number = 1.0): number {
  return centerLineY - (diatonicOffset * (STAFF_HALF_SPACING * scale));
}

export function calculateLedgerLines(diatonicOffset: number): number[] {
  const ledgers: number[] = [];
  if (diatonicOffset >= 6) {
    const maxEven = diatonicOffset % 2 === 0 ? diatonicOffset : diatonicOffset - 1;
    for (let step = 6; step <= maxEven; step += 2) {
      ledgers.push(step);
    }
  } else if (diatonicOffset <= -6) {
    const minEven = diatonicOffset % 2 === 0 ? diatonicOffset : diatonicOffset + 1;
    for (let step = -6; step >= minEven; step -= 2) {
      ledgers.push(step);
    }
  }
  return ledgers;
}

export function getElementWidth(element: MusicElement, lyricToken?: string, scale: number = 1.0): number {
  let baseWidth = 36;
  switch (element.type) {
    case 'bar':
      if (element.barType === 'repeat-both') {
        baseWidth = 34;
      } else if (element.barType === 'repeat-start') {
        baseWidth = 30;
      } else {
        baseWidth = 24;
      }
      break;
    case 'volta':
      baseWidth = 24;
      break;
    case 'flow':
      if (element.mark === 'segno' || element.mark === 'coda') baseWidth = 24;
      else if (element.mark === 'fine') baseWidth = 32;
      else if (element.mark === 'to-coda') baseWidth = 60;
      else baseWidth = 65;
      break;
    case 'dynamic':
      if (element.mark === 'p' || element.mark === 'f') baseWidth = 24;
      else if (element.mark === 'pp' || element.mark === 'ff' || element.mark === 'mp' || element.mark === 'mf' || element.mark === 'fz') baseWidth = 30;
      else baseWidth = 36;
      break;
    case 'clef':
      baseWidth = 40;
      break;
    case 'time':
      baseWidth = 36;
      break;
    case 'key': {
      const activeCount = Math.abs(element.accidentalsCount);
      const cancelCount =
        element.cancelIndices && element.cancelIndices.length > 0
          ? element.cancelIndices.length
          : element.cancelCount || 0;
      const totalSymbols = activeCount + cancelCount;
      if (totalSymbols === 0) {
        baseWidth = 28;
      } else {
        baseWidth = Math.max(30, totalSymbols * 10 + 10);
      }
      break;
    }
    case 'note':
    case 'rest':
      baseWidth = 36 + (element.dots > 0 ? 12 : 0);
      break;
    case 'text':
      if (element.category === 'chord') {
        baseWidth = Math.max(28, element.text.length * 9 + 8);
      } else if (element.category === 'part') {
        baseWidth = Math.max(36, element.text.length * 8 + 16);
      } else {
        baseWidth = Math.max(28, element.text.length * 8 + 8);
      }
      break;
    case 'tempo': {
      const mode = element.displayMode || (element.text ? 'text-and-metronome' : 'metronome-only');
      const textLen = (element.text || '').length;
      if (mode === 'text-only') {
        baseWidth = Math.max(36, textLen * 8 + 12);
      } else if (mode === 'metronome-only') {
        baseWidth = 50;
      } else {
        baseWidth = Math.max(60, textLen * 8 + 58);
      }
      break;
    }
    default:
      baseWidth = 36;
      break;
  }

  // Dynamic layout width expansion for lyrics on notes (rests never have lyrics)
  // Checks staff-level lyricToken, legacy element.lyric, and multi-verse note-attached element.lyrics
  if (element.type === 'note') {
    const candidates: string[] = [];
    if (lyricToken !== undefined) candidates.push(lyricToken);
    if (element.lyric) candidates.push(element.lyric);
    if (element.lyrics) {
      for (const val of Object.values(element.lyrics)) {
        if (val) candidates.push(val);
      }
    }
    let maxNeeded = baseWidth;
    for (const candidate of candidates) {
      if (candidate && candidate !== '_') {
        const textOnly = candidate === '-' ? '-' : candidate.endsWith('-') ? candidate.slice(0, -1) : candidate;
        const neededWidth = Math.ceil(textOnly.length * 7.5 + 14);
        if (neededWidth > maxNeeded) {
          maxNeeded = neededWidth;
        }
      }
    }
    baseWidth = maxNeeded;
  }

  return Math.round(baseWidth * scale);
}

/**
 * Identifies note IDs belonging to contiguous two-note tremolo pairs in an element sequence.
 * In standard music notation, a two-note tremolo (e.g., two quarter notes connected by tremolo beams)
 * occupies the duration of ONE written note (1 beat total = 0.5 beat per note).
 */
export function getTwoNoteTremoloHalvedIds(elements: MusicElement[]): Set<string> {
  const halved = new Set<string>();
  for (let i = 0; i < elements.length; i++) {
    const el = elements[i];
    if (el.type === 'note' && el.tremolo?.targetNoteId) {
      for (let j = i + 1; j < elements.length; j++) {
        const candidate = elements[j];
        if (candidate.type === 'note') {
          if (candidate.id === el.tremolo.targetNoteId) {
            halved.add(el.id);
            halved.add(candidate.id);
          }
          break;
        }
        if (candidate.type === 'rest' || candidate.type === 'bar') {
          break;
        }
      }
    }
  }
  return halved;
}

export function computeElementBeatDuration(
  element: MusicElement,
  tremoloHalvedIds?: Set<string>
): number {
  if (element.type === 'text') {
    return 0;
  }
  if (element.type === 'note' || element.type === 'rest') {
    const baseBeats = 4 / element.duration;
    let dotMultiplier = 1;
    if (element.dots === 1) dotMultiplier = 1.5;
    else if (element.dots === 2) dotMultiplier = 1.75;
    else if (element.dots > 2) dotMultiplier = 2 - Math.pow(0.5, element.dots);

    let totalBeats = baseBeats * dotMultiplier;
    if (element.tuplet && element.tuplet.actual > 0 && element.tuplet.normal > 0) {
      totalBeats *= element.tuplet.normal / element.tuplet.actual;
    }
    if (element.type === 'note' && tremoloHalvedIds?.has(element.id)) {
      totalBeats *= 0.5;
    }
    return totalBeats;
  }
  return 0;
}

export function getEffectiveStemDirection(
  note: NoteElement,
  voice?: 'voice-1' | 'voice-2'
): 'up' | 'down' | 'none' {
  if (note.stemDirection === 'none') {
    return 'none';
  }
  if (note.stemDirection && note.stemDirection !== 'auto') {
    return note.stemDirection;
  }
  if (voice === 'voice-1') return 'up';
  if (voice === 'voice-2') return 'down';

  if (!note.pitches || note.pitches.length === 0) {
    return 'up';
  }
  if (note.pitches.length === 1) {
    return note.pitches[0].diatonicOffset >= 0 ? 'down' : 'up';
  }
  const offsets = note.pitches.map((p) => p.diatonicOffset);
  const minOffset = Math.min(...offsets);
  const maxOffset = Math.max(...offsets);
  const maxAbs = Math.abs(maxOffset);
  const minAbs = Math.abs(minOffset);
  if (maxAbs === minAbs) {
    if (maxOffset === minOffset) {
      return maxOffset >= 0 ? 'down' : 'up';
    }
    return 'down';
  }
  const furthestOffset = maxAbs > minAbs ? maxOffset : minOffset;
  return furthestOffset >= 0 ? 'down' : 'up';
}

export interface SlurGeometry {
  path: string;
  direction: 'above' | 'below';
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  apexY: number;
}

export function computeSlurEndpoint(
  note: NoteElement,
  elemPos: { element: MusicElement; x: number; width?: number },
  isStart: boolean,
  effectiveDir: 'above' | 'below',
  centerY: number,
  scale: number = 1.0,
  voice?: 'voice-1' | 'voice-2',
  beamedGroups?: BeamedGroupGeometry[]
): { x: number; y: number } {
  const stemDir = getEffectiveStemDirection(note, voice);
  const isWhole = note.duration === 1;
  const offsets = note.pitches && note.pitches.length > 0
    ? note.pitches.map((p) => p.diatonicOffset)
    : [0];
  const topPitchY = calculatePitchY(centerY, Math.max(...offsets), scale);
  const bottomPitchY = calculatePitchY(centerY, Math.min(...offsets), scale);

  // If whole note (or no pitches), always anchor at notehead center
  if (isWhole || !note.pitches || note.pitches.length === 0) {
    const x = Number((elemPos.x + 7 * scale).toFixed(2));
    const y = effectiveDir === 'above'
      ? Number((topPitchY - 4.5 * scale).toFixed(2))
      : Number((bottomPitchY + 4.5 * scale).toFixed(2));
    return { x, y };
  }

  // Determine stemTipY and whether note is in a beamed group
  const stemLen = (voice === 'voice-2' ? 28 : 32) * scale;
  let stemTipY = stemDir === 'up'
    ? topPitchY - stemLen
    : bottomPitchY + stemLen;
  let beamedItem: { stemTipY: number; beamY: number } | undefined;

  if (beamedGroups) {
    for (const bg of beamedGroups) {
      const match = bg.notes.find((n) => n.note.id === note.id);
      if (match) {
        beamedItem = match;
        stemTipY = match.stemTipY;
        break;
      }
    }
  }

  let x: number;
  let y: number;

  if (effectiveDir === 'above') {
    if (stemDir === 'up') {
      // Anchor at stem tip (start gets 12.5, end gets 12.0)
      const xOffset = isStart ? 12.5 : 12.0;
      x = elemPos.x + xOffset * scale;
      y = stemTipY - 3 * scale;
      if (beamedItem) {
        y = Math.min(y, beamedItem.beamY - 6 * scale);
      }
    } else {
      // Stem down: anchor above notehead
      x = elemPos.x + 7 * scale;
      y = topPitchY - 4.5 * scale;
    }
  } else {
    // effectiveDir === 'below'
    if (stemDir === 'down') {
      // Anchor at stem tip (start gets 1.5, end gets 2.0)
      const xOffset = isStart ? 1.5 : 2.0;
      x = elemPos.x + xOffset * scale;
      y = stemTipY + 3 * scale;
      if (beamedItem) {
        y = Math.max(y, beamedItem.beamY + 6 * scale);
      }
    } else {
      // Stem up: anchor below notehead
      x = elemPos.x + 7 * scale;
      y = bottomPitchY + 4.5 * scale;
    }
  }

  return {
    x: Number(x.toFixed(2)),
    y: Number(y.toFixed(2)),
  };
}

export interface TieGeometry {
  path: string;
  direction: 'above' | 'below';
  type: 'full' | 'outgoing' | 'incoming';
  isCrossMeasure: boolean;
}

export function resolveStaffTies(elements: MusicElement[]): TiePair[] {
  const ties: TiePair[] = [];
  for (let i = 0; i < elements.length; i++) {
    const elem = elements[i];
    if (elem.type !== 'note' || !elem.tieOut) continue;

    const sourceNote = elem;
    let isCrossMeasure = false;
    let targetNote: NoteElement | null = null;

    for (let j = i + 1; j < elements.length; j++) {
      const next = elements[j];
      if (next.type === 'bar') {
        isCrossMeasure = true;
        continue;
      }
      if (next.type === 'rest') {
        // Ties cannot bridge rests
        break;
      }
      if (next.type === 'note') {
        targetNote = next;
        break;
      }
      // Skip clefs, keys, time signatures, dynamics, tempo, annotations, etc.
    }

    if (!targetNote) continue;

    for (const p1 of sourceNote.pitches) {
      const match = targetNote.pitches.find(
        (p2) => p2.diatonicOffset === p1.diatonicOffset && (p2.accidental ?? null) === (p1.accidental ?? null)
      );
      if (match) {
        ties.push({
          sourceNote,
          targetNote,
          pitchOffset: p1.diatonicOffset,
          isCrossMeasure,
        });
      }
    }
  }
  return ties;
}

export function computeTieGeometry(
  tie: TiePair,
  positionedElements: { element: MusicElement; x: number; width?: number }[],
  centerY: number,
  scale: number = 1.0,
  options?: { systemWidth?: number; systemStartX?: number; voice?: 'voice-1' | 'voice-2' }
): TieGeometry | null {
  const sourcePos = positionedElements.find((p) => p.element.id === tie.sourceNote.id);
  const targetPos = positionedElements.find((p) => p.element.id === tie.targetNote.id);

  if (!sourcePos && !targetPos) {
    return null;
  }

  const noteY = calculatePitchY(centerY, tie.pitchOffset, scale);

  // Determine curvature direction: opposite to stem direction
  const sourceStem = getEffectiveStemDirection(tie.sourceNote, options?.voice);
  let direction: 'above' | 'below' = sourceStem === 'up' ? 'below' : 'above';

  if (tie.sourceNote.pitches.length > 1) {
    const offsets = tie.sourceNote.pitches.map((p) => p.diatonicOffset);
    const minOffset = Math.min(...offsets);
    const maxOffset = Math.max(...offsets);
    if (tie.pitchOffset === minOffset) {
      direction = 'below';
    } else if (tie.pitchOffset === maxOffset) {
      direction = 'above';
    }
  }

  const clearance = 3.5 * scale;
  const bowDepth = 6 * scale;

  if (sourcePos && targetPos) {
    // Full tie within the same system
    const x1 = sourcePos.x + 13 * scale;
    const x2 = Math.max(x1 + 8 * scale, targetPos.x + 3 * scale);
    const y1 = direction === 'below' ? noteY + clearance : noteY - clearance;
    const y2 = y1;
    const cy = direction === 'below' ? y1 + bowDepth : y1 - bowDepth;

    const dx = x2 - x1;
    const c1x = x1 + dx * 0.28;
    const c2x = x2 - dx * 0.28;

    const path = `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${c1x.toFixed(1)} ${cy.toFixed(1)}, ${c2x.toFixed(1)} ${cy.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
    return {
      path,
      direction,
      type: 'full',
      isCrossMeasure: tie.isCrossMeasure,
    };
  }

  if (sourcePos && !targetPos) {
    // Outgoing tie stub
    const x1 = sourcePos.x + 13 * scale;
    const rightLimit = options?.systemWidth ?? (sourcePos.x + 40 * scale);
    const x2 = Math.min(rightLimit, sourcePos.x + (sourcePos.width ?? 36) + 16 * scale);
    const y1 = direction === 'below' ? noteY + clearance : noteY - clearance;
    const y2 = y1;
    const cy = direction === 'below' ? y1 + bowDepth * 0.8 : y1 - bowDepth * 0.8;

    const dx = Math.max(8 * scale, x2 - x1);
    const c1x = x1 + dx * 0.35;
    const c2x = x2;

    const path = `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${c1x.toFixed(1)} ${cy.toFixed(1)}, ${c2x.toFixed(1)} ${cy.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
    return {
      path,
      direction,
      type: 'outgoing',
      isCrossMeasure: true,
    };
  }

  if (!sourcePos && targetPos) {
    // Incoming tie stub
    const x2 = targetPos.x + 3 * scale;
    const leftLimit = options?.systemStartX ?? Math.max(0, targetPos.x - 24 * scale);
    const x1 = Math.max(leftLimit, targetPos.x - 20 * scale);
    const y2 = direction === 'below' ? noteY + clearance : noteY - clearance;
    const y1 = y2;
    const cy = direction === 'below' ? y2 + bowDepth * 0.8 : y2 - bowDepth * 0.8;

    const dx = Math.max(8 * scale, x2 - x1);
    const c1x = x1;
    const c2x = x1 + dx * 0.65;

    const path = `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${c1x.toFixed(1)} ${cy.toFixed(1)}, ${c2x.toFixed(1)} ${cy.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
    return {
      path,
      direction,
      type: 'incoming',
      isCrossMeasure: true,
    };
  }

  return null;
}

export interface GlissandoGeometry {
  path: string;
  straightPath: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  midX: number;
  midY: number;
  angleDeg: number;
  text: string;
}

export function computeGlissandoGeometry(
  sourceNote: NoteElement,
  targetNote: NoteElement,
  sourcePos: { x: number } | number,
  targetPos: { x: number } | number,
  centerY: number = 40,
  scale: number = 1.0
): GlissandoGeometry | null {
  if (!sourceNote.pitches || sourceNote.pitches.length === 0) return null;
  if (!targetNote.pitches || targetNote.pitches.length === 0) return null;

  const sX = typeof sourcePos === 'number' ? sourcePos : sourcePos.x;
  const tX = typeof targetPos === 'number' ? targetPos : targetPos.x;

  const sourcePitch = sourceNote.pitches[0];
  const targetPitch = targetNote.pitches[0];

  const y1 = calculatePitchY(centerY, sourcePitch.diatonicOffset, scale);
  const y2 = calculatePitchY(centerY, targetPitch.diatonicOffset, scale);

  const dotOffset = (sourceNote.dots || 0) * 8 * scale;
  const x1 = sX + (12 * scale) + dotOffset;

  const hasAccidental = Boolean(targetPitch.accidental);
  const accOffset = hasAccidental ? 14 * scale : 4 * scale;
  let x2 = tX - accOffset;

  if (x2 <= x1) {
    x2 = x1 + 10 * scale;
  }

  const dx = x2 - x1;
  const dy = y2 - y1;
  const angleRad = Math.atan2(dy, dx);
  const angleDeg = (angleRad * 180) / Math.PI;

  const midX = (x1 + x2) / 2;
  const midY = (y1 + y2) / 2;

  const straightPath = `M ${x1.toFixed(1)} ${y1.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}`;

  const spanner = sourceNote.glissando;
  const style = spanner?.style || 'wavy';
  const text = spanner?.text || 'gliss.';

  let path = straightPath;

  if (style === 'wavy') {
    const dist = Math.hypot(dx, dy);
    const waveLength = Math.max(6 * scale, 8 * scale);
    const numCycles = Math.max(2, Math.floor(dist / waveLength));
    const stepDist = dist / (numCycles * 2);
    const amp = 2.8 * scale;

    const ux = dx / dist;
    const uy = dy / dist;
    const nx = -uy;
    const ny = ux;

    let wavyD = `M ${x1.toFixed(1)} ${y1.toFixed(1)}`;
    const totalHalfSteps = numCycles * 2;
    for (let i = 1; i <= totalHalfSteps; i++) {
      if (i === totalHalfSteps) {
        wavyD += ` L ${x2.toFixed(1)} ${y2.toFixed(1)}`;
      } else {
        const curDist = i * stepDist;
        const sign = i % 2 === 1 ? 1 : -1;
        const px = x1 + curDist * ux + sign * amp * nx;
        const py = y1 + curDist * uy + sign * amp * ny;
        wavyD += ` L ${px.toFixed(1)} ${py.toFixed(1)}`;
      }
    }
    path = wavyD;
  }

  return {
    path,
    straightPath,
    x1,
    y1,
    x2,
    y2,
    midX,
    midY,
    angleDeg,
    text,
  };
}

export interface TremoloBeamLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface TremoloSpannerGeometry {
  strokes: 1 | 2 | 3;
  beams: TremoloBeamLine[];
  strokeWidth: number;
}

export function getTwoNoteTremoloStemDirection(
  sourceNote: NoteElement,
  targetNote: NoteElement,
  voice?: 'voice-1' | 'voice-2'
): 'up' | 'down' {
  if (voice === 'voice-1') return 'up';
  if (voice === 'voice-2') return 'down';
  if (sourceNote.stemDirection === 'up' || sourceNote.stemDirection === 'down') {
    return sourceNote.stemDirection;
  }
  if (targetNote.stemDirection === 'up' || targetNote.stemDirection === 'down') {
    return targetNote.stemDirection;
  }
  const allOffsets = [
    ...sourceNote.pitches.map((p) => p.diatonicOffset),
    ...targetNote.pitches.map((p) => p.diatonicOffset),
  ];
  const avg = allOffsets.length > 0 ? allOffsets.reduce((a, b) => a + b, 0) / allOffsets.length : 0;
  return avg >= 0 ? 'down' : 'up';
}

export function computeTremoloGeometry(
  sourceNote: NoteElement,
  targetNote: NoteElement,
  sourcePos: { x: number } | number,
  targetPos: { x: number } | number,
  centerY: number = 40,
  scale: number = 1.0,
  voice?: 'voice-1' | 'voice-2'
): TremoloSpannerGeometry | null {
  if (!sourceNote.pitches || sourceNote.pitches.length === 0) return null;
  if (!targetNote.pitches || targetNote.pitches.length === 0) return null;

  const strokes = sourceNote.tremolo?.strokes ?? 3;
  const sX = typeof sourcePos === 'number' ? sourcePos : sourcePos.x;
  const tX = typeof targetPos === 'number' ? targetPos : targetPos.x;

  const sOffsets = sourceNote.pitches.map((p) => p.diatonicOffset);
  const tOffsets = targetNote.pitches.map((p) => p.diatonicOffset);
  const sTopY = calculatePitchY(centerY, Math.max(...sOffsets), scale);
  const sBottomY = calculatePitchY(centerY, Math.min(...sOffsets), scale);
  const tTopY = calculatePitchY(centerY, Math.max(...tOffsets), scale);
  const tBottomY = calculatePitchY(centerY, Math.min(...tOffsets), scale);

  const sIsWhole = sourceNote.duration === 1 || sourceNote.stemDirection === 'none';
  const tIsWhole = targetNote.duration === 1 || targetNote.stemDirection === 'none';

  const sharedDir = getTwoNoteTremoloStemDirection(sourceNote, targetNote, voice);
  const sDown = sharedDir === 'down';
  const tDown = sharedDir === 'down';

  const sStemX = sX + (sIsWhole ? 14 : sDown ? 1.5 : 12.5) * scale;
  const tStemX = tX + (tIsWhole ? 0 : tDown ? 1.5 : 12.5) * scale;

  const sStemLen = getNoteStemLength(sourceNote.duration, voice, scale);
  const tStemLen = getNoteStemLength(targetNote.duration, voice, scale);

  let baseY1: number;
  let baseY2: number;
  let stackDir: 1 | -1;

  if (sIsWhole && tIsWhole) {
    baseY1 = (sTopY + sBottomY) / 2 - ((strokes - 1) * 5.2 * scale) / 2;
    baseY2 = (tTopY + tBottomY) / 2 - ((strokes - 1) * 5.2 * scale) / 2;
    stackDir = 1;
  } else {
    baseY1 = sIsWhole
      ? (sTopY + sBottomY) / 2
      : sDown
      ? sBottomY + sStemLen - 4 * scale
      : sTopY - sStemLen + 4 * scale;
    baseY2 = tIsWhole
      ? (tTopY + tBottomY) / 2
      : tDown
      ? tBottomY + tStemLen - 4 * scale
      : tTopY - tStemLen + 4 * scale;
    // Stack beams inward toward the noteheads
    stackDir = (!sIsWhole && sDown) || (sIsWhole && tDown) ? -1 : 1;
  }

  const rawDx = tStemX - sStemX;
  const inset = Math.min(6 * scale, Math.max(2 * scale, rawDx * 0.14));
  const x1 = sStemX + inset;
  const x2 = Math.max(x1 + 8 * scale, tStemX - inset);

  const beamSpacing = 5.2 * scale;
  const beams: TremoloBeamLine[] = [];
  for (let i = 0; i < strokes; i++) {
    const dy = i * beamSpacing * stackDir;
    beams.push({
      x1,
      y1: baseY1 + dy,
      x2,
      y2: baseY2 + dy,
    });
  }

  return {
    strokes,
    beams,
    strokeWidth: 3.2 * scale,
  };
}

export function computeSlurGeometry(
  startNote: NoteElement,
  endNote: NoteElement,
  elementsWithPositions: { element: MusicElement; x: number; width?: number }[],
  centerY: number,
  scale: number = 1.0,
  voice?: 'voice-1' | 'voice-2',
  beamedGroups?: BeamedGroupGeometry[]
): SlurGeometry | null {
  const startIdx = elementsWithPositions.findIndex((e) => e.element.id === startNote.id);
  const endIdx = elementsWithPositions.findIndex((e) => e.element.id === endNote.id);
  if (startIdx === -1 || endIdx === -1 || startIdx >= endIdx) {
    return null;
  }

  const startElemPos = elementsWithPositions[startIdx];
  const endElemPos = elementsWithPositions[endIdx];
  const span = elementsWithPositions.slice(startIdx, endIdx + 1);

  // Direction determination
  let effectiveDir: 'above' | 'below' = 'above';
  if (startNote.slur?.direction === 'above' || startNote.slur?.direction === 'below') {
    effectiveDir = startNote.slur.direction;
  } else if (voice === 'voice-2') {
    effectiveDir = 'below';
  } else if (voice === 'voice-1') {
    effectiveDir = 'above';
  } else {
    const notesInSpan = span
      .map((s) => s.element)
      .filter((e): e is NoteElement => e.type === 'note');
    const allStemsUp = notesInSpan.length > 0 && notesInSpan.every((n) => getEffectiveStemDirection(n, voice) === 'up');
    if (allStemsUp) {
      effectiveDir = 'below';
    } else {
      // All stems down or mixed stems default to 'above' per Gould / Read engraving rules
      effectiveDir = 'above';
    }
  }

  if (!beamedGroups) {
    const elements = elementsWithPositions.map((e) => e.element);
    const activeTimeSig = elements.find((e): e is TimeSignatureElement => e.type === 'time');
    beamedGroups = computeStaffBeams(
      elementsWithPositions,
      centerY,
      activeTimeSig,
      scale,
      voice,
      true
    );
  }

  const startAnchor = computeSlurEndpoint(
    startNote,
    startElemPos,
    true,
    effectiveDir,
    centerY,
    scale,
    voice,
    beamedGroups
  );
  const endAnchor = computeSlurEndpoint(
    endNote,
    endElemPos,
    false,
    effectiveDir,
    centerY,
    scale,
    voice,
    beamedGroups
  );

  const startAnchorX = startAnchor.x;
  const startAnchorY = startAnchor.y;
  const endAnchorX = endAnchor.x;
  const endAnchorY = endAnchor.y;

  let apexY: number;
  const dx = endAnchorX - startAnchorX;
  const naturalBow = Math.max(12, Math.min(28, dx * 0.15));

  const getNotePitchBounds = (note: NoteElement) => {
    if (!note.pitches || note.pitches.length === 0) {
      return { topY: centerY, bottomY: centerY };
    }
    const ys = note.pitches.map((p) => calculatePitchY(centerY, p.diatonicOffset, scale));
    return {
      topY: Math.min(...ys),
      bottomY: Math.max(...ys),
    };
  };

  const stemLen = (voice === 'voice-2' ? 28 : 32) * scale;

  const hasTieInSpan = span.some(
    (item) => item.element.type === 'note' && (item.element as NoteElement).tieOut
  );
  const tiePadding = hasTieInSpan ? 18 * scale : 12 * scale;

  if (effectiveDir === 'below') {
    let maxY = Math.max(startAnchorY, endAnchorY);
    for (const item of span) {
      if (item.element.type === 'note') {
        const note = item.element;
        const bounds = getNotePitchBounds(note);
        const stemDir = getEffectiveStemDirection(note, voice);
        let noteBottom = bounds.bottomY;

        if (note.pitches && note.pitches.length > 0) {
          const minOffset = Math.min(...note.pitches.map((p) => p.diatonicOffset));
          if (minOffset < -4) {
            noteBottom = Math.max(noteBottom, calculatePitchY(centerY, minOffset, scale) + 2 * scale);
          }
        }

        if (note.duration !== 1 && stemDir === 'down') {
          let tipY = bounds.bottomY + stemLen;
          if (beamedGroups) {
            for (const bg of beamedGroups) {
              const match = bg.notes.find((n) => n.note.id === note.id);
              if (match) {
                tipY = Math.max(match.stemTipY, match.beamY);
                break;
              }
            }
          }
          noteBottom = Math.max(noteBottom, tipY);
        }
        maxY = Math.max(maxY, noteBottom);
      }
    }
    apexY = Number(Math.max(maxY + tiePadding, Math.max(startAnchorY, endAnchorY) + naturalBow).toFixed(2));
  } else {
    let minY = Math.min(startAnchorY, endAnchorY);
    for (const item of span) {
      if (item.element.type === 'note') {
        const note = item.element;
        const bounds = getNotePitchBounds(note);
        const stemDir = getEffectiveStemDirection(note, voice);
        let noteTop = bounds.topY;

        if (note.pitches && note.pitches.length > 0) {
          const maxOffset = Math.max(...note.pitches.map((p) => p.diatonicOffset));
          if (maxOffset > 4) {
            noteTop = Math.min(noteTop, calculatePitchY(centerY, maxOffset, scale) - 2 * scale);
          }
        }

        if (note.duration !== 1 && stemDir === 'up') {
          let tipY = bounds.topY - stemLen;
          if (beamedGroups) {
            for (const bg of beamedGroups) {
              const match = bg.notes.find((n) => n.note.id === note.id);
              if (match) {
                tipY = Math.min(match.stemTipY, match.beamY);
                break;
              }
            }
          }
          noteTop = Math.min(noteTop, tipY);
        }
        minY = Math.min(minY, noteTop);
      }
    }
    apexY = Number(Math.min(minY - tiePadding, Math.min(startAnchorY, endAnchorY) - naturalBow).toFixed(2));
  }

  const cp1X = Number((startAnchorX + dx * 0.32).toFixed(2));
  const cp2X = Number((endAnchorX - dx * 0.32).toFixed(2));
  const path = `M ${startAnchorX} ${startAnchorY} C ${cp1X} ${apexY}, ${cp2X} ${apexY}, ${endAnchorX} ${endAnchorY}`;

  return {
    path,
    direction: effectiveDir,
    startX: startAnchorX,
    startY: startAnchorY,
    endX: endAnchorX,
    endY: endAnchorY,
    apexY,
  };
}

export interface BeamedGroup {
  notes: NoteElement[];
  noteIndices: number[];
  stemDirection: 'up' | 'down';
}

export function getNoteStemLength(
  duration: DurationValue,
  voice?: 'voice-1' | 'voice-2',
  scale: number = 1.0
): number {
  const baseLen = voice === 'voice-2' ? 28 : 32;
  const flagCount = duration >= 8 ? Math.round(Math.log2(duration)) - 2 : 0;
  const extraLen = flagCount > 3 ? (flagCount - 3) * 5 : 0;
  return (baseLen + extraLen) * scale;
}

export interface BeamPolygon {
  points: string;
  type: 'primary' | 'secondary' | 'tertiary' | 'quaternary' | 'quinary' | 'senary';
  isStub?: boolean;
}

export interface BeamedGroupGeometry {
  stemDirection: 'up' | 'down';
  notes: {
    note: NoteElement;
    elementIndex: number;
    stemX: number;
    stemTipY: number;
    beamY: number;
  }[];
  polygons: BeamPolygon[];
}

function getElementQuarterDuration(elem: MusicElement): number {
  if (elem.type === 'note' || elem.type === 'rest') {
    const base = 4 / elem.duration;
    let dur = base;
    if (elem.dots === 1) dur = base * 1.5;
    else if (elem.dots === 2) dur = base * 1.75;
    if (elem.tuplet && elem.tuplet.actual > 0 && elem.tuplet.normal > 0) {
      dur *= elem.tuplet.normal / elem.tuplet.actual;
    }
    return dur;
  }
  return 0;
}

function determineGroupStemDirection(notes: NoteElement[], voice?: 'voice-1' | 'voice-2'): 'up' | 'down' {
  // If any note has explicit stem direction, check if an explicit preference exists
  const explicit = notes.find((n) => n.stemDirection === 'up' || n.stemDirection === 'down');
  if (explicit && (explicit.stemDirection === 'up' || explicit.stemDirection === 'down')) {
    return explicit.stemDirection;
  }

  if (voice === 'voice-1') return 'up';
  if (voice === 'voice-2') return 'down';

  let maxAbs = -1;
  let furthestOffset = 0;

  for (const note of notes) {
    if (!note.pitches || note.pitches.length === 0) continue;
    for (const p of note.pitches) {
      const abs = Math.abs(p.diatonicOffset);
      if (abs > maxAbs) {
        maxAbs = abs;
        furthestOffset = p.diatonicOffset;
      } else if (abs === maxAbs) {
        // In case of tie, favor downward stemming (convention)
        if (p.diatonicOffset >= 0) {
          furthestOffset = p.diatonicOffset;
        }
      }
    }
  }

  return furthestOffset >= 0 ? 'down' : 'up';
}

export function computeBeamedGroups(
  elements: MusicElement[],
  timeSig?: TimeSignatureElement,
  voice?: 'voice-1' | 'voice-2',
  autoBeaming: boolean = true
): BeamedGroup[] {
  let curNum = 4;
  let curDen = 4;

  if (timeSig) {
    if (timeSig.symbol === 'cut') {
      curNum = 2;
      curDen = 2;
    } else if (timeSig.symbol === 'common') {
      curNum = 4;
      curDen = 4;
    } else {
      curNum = timeSig.numerator;
      curDen = timeSig.denominator;
    }
  }

  const isCompound = curDen === 8 && curNum % 3 === 0;
  const pulseDuration = isCompound ? 1.5 : curDen === 2 ? 2.0 : curDen === 8 ? 0.5 : 1.0;

  let currentMeasureTime = 0;
  let activeGroup: { note: NoteElement; index: number; startTime: number; endTime: number }[] = [];
  const resultGroups: BeamedGroup[] = [];

  const flushActiveGroup = () => {
    if (activeGroup.length >= 2) {
      const notes = activeGroup.map((g) => g.note);
      const noteIndices = activeGroup.map((g) => g.index);
      const stemDirection = determineGroupStemDirection(notes, voice);
      resultGroups.push({ notes, noteIndices, stemDirection });
    }
    activeGroup = [];
  };

  for (let elemIdx = 0; elemIdx < elements.length; elemIdx++) {
    const elem = elements[elemIdx];

    if (elem.type === 'time') {
      flushActiveGroup();
      if (elem.symbol === 'cut') {
        curNum = 2;
        curDen = 2;
      } else if (elem.symbol === 'common') {
        curNum = 4;
        curDen = 4;
      } else {
        curNum = elem.numerator;
        curDen = elem.denominator;
      }
      continue;
    }

    if (elem.type === 'bar') {
      flushActiveGroup();
      currentMeasureTime = 0;
      continue;
    }

    if (elem.type === 'rest') {
      flushActiveGroup();
      currentMeasureTime += getElementQuarterDuration(elem);
      continue;
    }

    if (elem.type !== 'note') {
      flushActiveGroup();
      continue;
    }

    // Now elem is a NoteElement
    const dur = getElementQuarterDuration(elem);
    const noteStartTime = currentMeasureTime;
    const noteEndTime = currentMeasureTime + dur;
    currentMeasureTime = noteEndTime;

    // Durations larger than eighth notes (> 8 means quarter, half, whole) or stemless notes cannot be beamed
    if (elem.duration < 8 || elem.stemDirection === 'none') {
      flushActiveGroup();
      continue;
    }

    if (activeGroup.length === 0) {
      activeGroup.push({ note: elem, index: elemIdx, startTime: noteStartTime, endTime: noteEndTime });
      continue;
    }

    // Checking whether elem can join activeGroup
    const prev = activeGroup[activeGroup.length - 1];

    if (elem.beam === 'break') {
      flushActiveGroup();
      activeGroup = [{ note: elem, index: elemIdx, startTime: noteStartTime, endTime: noteEndTime }];
      continue;
    }

    if (elem.beam === 'join') {
      if (
        (prev.note.beamGroupId || elem.beamGroupId) &&
        prev.note.beamGroupId !== elem.beamGroupId
      ) {
        flushActiveGroup();
        activeGroup = [{ note: elem, index: elemIdx, startTime: noteStartTime, endTime: noteEndTime }];
        continue;
      }
      activeGroup.push({ note: elem, index: elemIdx, startTime: noteStartTime, endTime: noteEndTime });
      continue;
    }

    // If previous note was explicitly joined but current note is not, the joined group ends
    if (prev.note.beam === 'join') {
      flushActiveGroup();
      activeGroup = [{ note: elem, index: elemIdx, startTime: noteStartTime, endTime: noteEndTime }];
      continue;
    }

    if (!autoBeaming) {
      flushActiveGroup();
      activeGroup = [{ note: elem, index: elemIdx, startTime: noteStartTime, endTime: noteEndTime }];
      continue;
    }

    const groupStart = activeGroup[0].startTime;

    if (isCompound) {
      const pulseStart = Math.floor(groupStart / pulseDuration + 1e-6);
      const pulseCur = Math.floor(noteStartTime / pulseDuration + 1e-6);
      if (pulseStart === pulseCur) {
        activeGroup.push({ note: elem, index: elemIdx, startTime: noteStartTime, endTime: noteEndTime });
      } else {
        flushActiveGroup();
        activeGroup = [{ note: elem, index: elemIdx, startTime: noteStartTime, endTime: noteEndTime }];
      }
    } else if (curNum === 4 && curDen === 4) {
      // 4/4 meter: cannot cross half-measure divide at beat 2.0
      const crossesHalf = groupStart < 2.0 - 1e-5 && noteStartTime >= 2.0 - 1e-5;
      if (crossesHalf) {
        flushActiveGroup();
        activeGroup = [{ note: elem, index: elemIdx, startTime: noteStartTime, endTime: noteEndTime }];
        continue;
      }

      // If any note has duration >= 16 (16th or 32nd), beam by quarter beat
      const hasSub16th = activeGroup.some((g) => g.note.duration >= 16) || elem.duration >= 16;
      if (hasSub16th) {
        const beatStart = Math.floor(groupStart + 1e-6);
        const beatCur = Math.floor(noteStartTime + 1e-6);
        if (beatStart !== beatCur) {
          flushActiveGroup();
          activeGroup = [{ note: elem, index: elemIdx, startTime: noteStartTime, endTime: noteEndTime }];
          continue;
        }
      }

      activeGroup.push({ note: elem, index: elemIdx, startTime: noteStartTime, endTime: noteEndTime });
    } else if (curNum === 3 && curDen === 4) {
      // 3/4 meter: beam by individual quarter-note beat
      const beatStart = Math.floor(groupStart + 1e-6);
      const beatCur = Math.floor(noteStartTime + 1e-6);
      if (beatStart === beatCur) {
        activeGroup.push({ note: elem, index: elemIdx, startTime: noteStartTime, endTime: noteEndTime });
      } else {
        flushActiveGroup();
        activeGroup = [{ note: elem, index: elemIdx, startTime: noteStartTime, endTime: noteEndTime }];
      }
    } else {
      // 2/4 and other meters:
      const hasSub16th = activeGroup.some((g) => g.note.duration >= 16) || elem.duration >= 16;
      if (hasSub16th) {
        const beatStart = Math.floor(groupStart / pulseDuration + 1e-6);
        const beatCur = Math.floor(noteStartTime / pulseDuration + 1e-6);
        if (beatStart !== beatCur) {
          flushActiveGroup();
          activeGroup = [{ note: elem, index: elemIdx, startTime: noteStartTime, endTime: noteEndTime }];
          continue;
        }
      }
      activeGroup.push({ note: elem, index: elemIdx, startTime: noteStartTime, endTime: noteEndTime });
    }
  }

  flushActiveGroup();
  return resultGroups;
}

export function computeStaffBeams(
  elementsWithPositions: { element: MusicElement; x: number; width?: number }[],
  centerY: number,
  timeSig?: TimeSignatureElement,
  scale: number = 1.0,
  voice?: 'voice-1' | 'voice-2',
  autoBeaming: boolean = true
): BeamedGroupGeometry[] {
  const elements = elementsWithPositions.map((e) => e.element);
  const groups = computeBeamedGroups(elements, timeSig, voice, autoBeaming);
  const beamedGeometries: BeamedGroupGeometry[] = [];

  for (const group of groups) {
    const groupNotesData: {
      note: NoteElement;
      elementIndex: number;
      stemX: number;
      defaultTipY: number;
      noteheadY: number;
    }[] = [];

    for (let i = 0; i < group.notes.length; i++) {
      const note = group.notes[i];
      const elemIdx = group.noteIndices[i];
      const pos = elementsWithPositions[elemIdx];
      if (!pos) continue;

      const stemOffset = (group.stemDirection === 'up' ? 12.5 : 1.5) * scale;
      const stemX = Number((pos.x + stemOffset).toFixed(2));
      const offsets = note.pitches && note.pitches.length > 0
        ? note.pitches.map((p) => p.diatonicOffset)
        : [0];
      const topPitchY = calculatePitchY(centerY, Math.max(...offsets), scale);
      const bottomPitchY = calculatePitchY(centerY, Math.min(...offsets), scale);

      const stemLen = getNoteStemLength(note.duration, voice, scale);
      const minDownTipY = centerY + (voice === 'voice-2' ? 16 : 8) * scale;
      const maxUpTipY = centerY - (voice === 'voice-2' ? 16 : 8) * scale;

      const defaultTipY = group.stemDirection === 'up'
        ? Math.min(topPitchY - stemLen, maxUpTipY)
        : Math.max(bottomPitchY + stemLen, minDownTipY);
      const noteheadY = group.stemDirection === 'up' ? bottomPitchY : topPitchY;

      groupNotesData.push({
        note,
        elementIndex: elemIdx,
        stemX,
        defaultTipY,
        noteheadY,
      });
    }

    if (groupNotesData.length < 2) continue;

    const first = groupNotesData[0];
    const last = groupNotesData[groupNotesData.length - 1];
    const dx = last.stemX - first.stemX;
    const rawSlope = dx !== 0 ? (last.defaultTipY - first.defaultTipY) / dx : 0;
    const clampedSlope = Math.max(-0.15, Math.min(0.15, rawSlope));

    // Linear equation: y(x) = first.defaultTipY + clampedSlope * (x - first.stemX)
    const lineY = (x: number) => first.defaultTipY + clampedSlope * (x - first.stemX);

    // Clearance adjustment: intermediate stems must not be truncated below minimum length
    let minGroupStemLen = Infinity;
    for (let i = 0; i < groupNotesData.length; i++) {
      const d = groupNotesData[i];
      const yBeam = lineY(d.stemX);
      const actualStemLen = group.stemDirection === 'up'
        ? d.noteheadY - yBeam
        : yBeam - d.noteheadY;
      if (actualStemLen < minGroupStemLen) {
        minGroupStemLen = actualStemLen;
      }
    }

    const minRequiredStemLen = (voice === 'voice-2' ? 20 : 24) * scale;
    const clearanceShift = minGroupStemLen < minRequiredStemLen
      ? (minRequiredStemLen - minGroupStemLen) * (group.stemDirection === 'up' ? -1 : 1)
      : 0;

    const beamYAt = (x: number) => Number((lineY(x) + clearanceShift).toFixed(2));

    const notesWithBeam = groupNotesData.map((d) => ({
      note: d.note,
      elementIndex: d.elementIndex,
      stemX: d.stemX,
      stemTipY: beamYAt(d.stemX),
      beamY: beamYAt(d.stemX),
    }));

    // Generate beam polygons
    const polygons: BeamPolygon[] = [];
    const dirSign = group.stemDirection === 'up' ? 1 : -1;
    const beamThickness = 2.0 * scale;
    const beamSpacing = 2.0 * scale;
    const step = beamThickness + beamSpacing; // 4.0 * scale px

    // 1. Primary Beam (connects all notes in group)
    const x0 = notesWithBeam[0].stemX;
    const y0 = beamYAt(x0);
    const xN = notesWithBeam[notesWithBeam.length - 1].stemX;
    const yN = beamYAt(xN);

    const p1Points = `${x0},${y0} ${xN},${yN} ${xN},${Number((yN + dirSign * beamThickness).toFixed(2))} ${x0},${Number((y0 + dirSign * beamThickness).toFixed(2))}`;
    polygons.push({ type: 'primary', points: p1Points });

    // Multi-level beams: secondary (16th), tertiary (32nd), quaternary (64th), quinary (128th), senary (256th)
    const beamLevels: { minDuration: DurationValue; type: BeamPolygon['type']; multiplier: number }[] = [
      { minDuration: 16, type: 'secondary', multiplier: 1 },
      { minDuration: 32, type: 'tertiary', multiplier: 2 },
      { minDuration: 64, type: 'quaternary', multiplier: 3 },
      { minDuration: 128, type: 'quinary', multiplier: 4 },
      { minDuration: 256, type: 'senary', multiplier: 5 },
    ];

    for (const level of beamLevels) {
      const offset = dirSign * (step * level.multiplier);
      let runStart: number | null = null;
      for (let i = 0; i < notesWithBeam.length; i++) {
        const matches = notesWithBeam[i].note.duration >= level.minDuration;
        if (matches) {
          if (runStart === null) runStart = i;
        } else {
          if (runStart !== null) {
            addSpan(runStart, i - 1, level.type, offset);
            runStart = null;
          }
        }
      }
      if (runStart !== null) {
        addSpan(runStart, notesWithBeam.length - 1, level.type, offset);
      }
    }

    function addSpan(
      startIdx: number,
      endIdx: number,
      type: BeamPolygon['type'],
      offsetY: number
    ) {
      if (startIdx < endIdx) {
        // Continuous beam across multiple notes
        const startX = notesWithBeam[startIdx].stemX;
        const endX = notesWithBeam[endIdx].stemX;
        const startY = beamYAt(startX) + offsetY;
        const endY = beamYAt(endX) + offsetY;
        const pts = `${startX},${startY} ${endX},${endY} ${endX},${Number((endY + dirSign * beamThickness).toFixed(2))} ${startX},${Number((startY + dirSign * beamThickness).toFixed(2))}`;
        polygons.push({ type, points: pts });
      } else {
        // Isolated single note -> bounded fractional stub
        const curX = notesWithBeam[startIdx].stemX;
        const maxStub = 8 * scale;
        let stubStartX: number;
        let stubEndX: number;

        if (startIdx === 0) {
          // At start of group: point right towards next note
          const distNext = notesWithBeam.length > 1 ? notesWithBeam[1].stemX - curX : maxStub;
          const stubLen = Math.min(maxStub, Math.max(4, distNext * 0.4));
          stubStartX = curX;
          stubEndX = curX + stubLen;
        } else if (startIdx === notesWithBeam.length - 1) {
          // At end of group: point left towards previous note
          const distPrev = startIdx > 0 ? curX - notesWithBeam[startIdx - 1].stemX : maxStub;
          const stubLen = Math.min(maxStub, Math.max(4, distPrev * 0.4));
          stubStartX = curX - stubLen;
          stubEndX = curX;
        } else {
          // Middle of group: if preceding note is dotted, point left; else right
          const prevDotted = notesWithBeam[startIdx - 1].note.dots > 0;
          if (prevDotted) {
            const distPrev = curX - notesWithBeam[startIdx - 1].stemX;
            const stubLen = Math.min(maxStub, Math.max(4, distPrev * 0.4));
            stubStartX = curX - stubLen;
            stubEndX = curX;
          } else {
            const distNext = notesWithBeam[startIdx + 1].stemX - curX;
            const stubLen = Math.min(maxStub, Math.max(4, distNext * 0.4));
            stubStartX = curX;
            stubEndX = curX + stubLen;
          }
        }

        const startY = beamYAt(stubStartX) + offsetY;
        const endY = beamYAt(stubEndX) + offsetY;
        const pts = `${stubStartX},${startY} ${stubEndX},${endY} ${stubEndX},${Number((endY + dirSign * beamThickness).toFixed(2))} ${stubStartX},${Number((startY + dirSign * beamThickness).toFixed(2))}`;
        polygons.push({ type, points: pts, isStub: true });
      }
    }

    beamedGeometries.push({
      stemDirection: group.stemDirection,
      notes: notesWithBeam,
      polygons,
    });
  }

  return beamedGeometries;
}

export interface LyricSyllableLayout {
  verseIndex: number;
  elementId: string;
  text: string;
  x: number;
  y: number;
  verseNumber?: string;
}

export interface LyricHyphenLayout {
  verseIndex: number;
  x: number;
  y: number;
}

export interface LyricVerseNumberLayout {
  verseIndex: number;
  text: string;
  x: number;
  y: number;
}

export interface LyricExtenderLayout {
  verseIndex: number;
  x1: number;
  x2: number;
  y: number;
}

export interface StaffLyricsLayout {
  syllables: LyricSyllableLayout[];
  hyphens: LyricHyphenLayout[];
  verseNumbers?: LyricVerseNumberLayout[];
  extenders?: LyricExtenderLayout[];
}

export function getElementVisualCenterX(element: MusicElement, elemX: number): number {
  if (element.type === 'note') {
    return elemX + 7;
  }
  if (element.type === 'rest') {
    return elemX + (element.duration <= 2 ? 10 : 9);
  }
  return elemX + 7;
}

export function computeStaffLyricsLayout(
  elements: MusicElement[],
  lyrics: string[],
  elemPositions: { element: MusicElement; x: number; width?: number }[],
  centerY: number,
  verses?: string[][],
  fullStaffElements?: MusicElement[],
  scale: number = 1.0,
  options?: { baselineOffsetY?: number; placement?: 'above' | 'below' }
): StaffLyricsLayout {
  const versesToProcess: string[][] =
    verses && verses.length > 0 ? verses : lyrics && lyrics.length > 0 ? [lyrics] : [];

  const noteElementsForLyrics = elements.filter(
    (e): e is NoteElement => e.type === 'note'
  );

  // If no staff-level verses were provided, check if individual notes have lyrics
  if (versesToProcess.length === 0) {
    const hasNoteLyrics = noteElementsForLyrics.some(
      (n) => (n.lyrics && Object.keys(n.lyrics).length > 0) || Boolean(n.lyric)
    );
    if (!hasNoteLyrics || elements.length === 0) {
      return { syllables: [], hyphens: [], verseNumbers: [], extenders: [] };
    }
    // Determine max verse index present on notes
    let maxV = 0;
    for (const n of noteElementsForLyrics) {
      if (n.lyrics) {
        for (const k of Object.keys(n.lyrics)) {
          const num = Number(k);
          if (!isNaN(num) && num > maxV) maxV = num;
        }
      }
    }
    for (let v = 0; v <= maxV; v++) {
      versesToProcess.push([]);
    }
  }

  if (elements.length === 0) {
    return { syllables: [], hyphens: [], verseNumbers: [], extenders: [] };
  }

  const placement = options?.placement || 'below';

  // Calculate dynamic vertical baseline
  const noteElements = elements.filter((e): e is NoteElement => e.type === 'note');
  const allPitchYs = noteElements.flatMap((n) =>
    (n.pitches || []).map((p) => calculatePitchY(centerY, p.diatonicOffset, scale))
  );
  const lowestPitchY = allPitchYs.length > 0 ? Math.max(...allPitchYs) : -Infinity;
  const highestPitchY = allPitchYs.length > 0 ? Math.min(...allPitchYs) : Infinity;

  const hasDynamics = elements.some((e) => e.type === 'dynamic');
  const lowestDynamicY = hasDynamics ? centerY + 34 * scale : -Infinity;

  let baseBaselineY: number;
  if (placement === 'above') {
    const hasTopMarks = elements.some(
      (e) => e.type === 'tempo' || e.type === 'volta' || (e.type === 'text' && e.category === 'chord')
    );
    const defaultAboveY = Math.min(
      centerY - (hasTopMarks ? 44 : 32) * scale,
      highestPitchY !== Infinity ? highestPitchY - 16 * scale : Infinity
    );
    baseBaselineY =
      options?.baselineOffsetY !== undefined
        ? Math.min(options.baselineOffsetY, defaultAboveY)
        : defaultAboveY;
  } else {
    const defaultBaseBaselineY = Math.max(
      centerY + 38 * scale,
      lowestPitchY !== -Infinity ? lowestPitchY + 18 * scale : -Infinity,
      lowestDynamicY !== -Infinity ? lowestDynamicY + 16 * scale : -Infinity
    );
    baseBaselineY =
      options?.baselineOffsetY !== undefined
        ? Math.max(options.baselineOffsetY, defaultBaseBaselineY)
        : defaultBaseBaselineY;
  }

  const globalNoteElements = (fullStaffElements || elements).filter(
    (e): e is NoteElement => e.type === 'note'
  );

  const syllables: LyricSyllableLayout[] = [];
  const hyphens: LyricHyphenLayout[] = [];
  const verseNumbers: LyricVerseNumberLayout[] = [];
  const extenders: LyricExtenderLayout[] = [];

  for (let vIdx = 0; vIdx < versesToProcess.length; vIdx++) {
    const verseBaselineY =
      placement === 'above'
        ? baseBaselineY - vIdx * (14 * scale)
        : baseBaselineY + vIdx * (16 * scale);
    const tokens = versesToProcess[vIdx] || [];
    let pendingHyphen: { midX: number; verseIndex: number; nextExpectedId?: string } | null = null;
    let activeMelisma: { startX: number; lastHeldX: number; count: number } | null = null;

    const flushMelisma = () => {
      if (activeMelisma && activeMelisma.count > 0 && activeMelisma.lastHeldX > activeMelisma.startX + 4 * scale) {
        extenders.push({
          verseIndex: vIdx,
          x1: activeMelisma.startX,
          x2: activeMelisma.lastHeldX,
          y: verseBaselineY + 1.5 * scale,
        });
      }
      activeMelisma = null;
    };

    for (let i = 0; i < noteElementsForLyrics.length; i++) {
      const elem = noteElementsForLyrics[i];
      const prevElem = i > 0 ? noteElementsForLyrics[i - 1] : undefined;
      const globalIdx = globalNoteElements.findIndex((ge) => ge.id === elem.id);
      const tokenIdx = globalIdx !== -1 ? globalIdx : i;
      const rawToken = tokenIdx < tokens.length ? tokens[tokenIdx] : undefined;
      const noteSpecificToken = elem.lyrics?.[vIdx] ?? (vIdx === 0 ? elem.lyric : undefined);
      const token = rawToken !== undefined && rawToken !== '' ? rawToken : noteSpecificToken;

      const pos = elemPositions.find((p) => p.element.id === elem.id);
      const elemX = pos ? pos.x : 0;
      const midX = getElementVisualCenterX(elem, elemX);

      // Check if this note continues a melisma via '_' or via an incoming tie from previous note
      const isTiedContinuation = Boolean(prevElem?.tieOut) && (!token || token === '_');
      if ((token === '_' || isTiedContinuation) && activeMelisma) {
        activeMelisma.lastHeldX = midX + 7 * scale;
        activeMelisma.count += 1;
        continue;
      }

      if (token === '-') {
        flushMelisma();
        pendingHyphen = null;
      } else if (pendingHyphen) {
        if (!pendingHyphen.nextExpectedId || pendingHyphen.nextExpectedId === elem.id) {
          const dist = midX - pendingHyphen.midX;
          if (dist >= 24 * scale) {
            hyphens.push({
              verseIndex: pendingHyphen.verseIndex,
              x: (pendingHyphen.midX + midX) / 2,
              y: verseBaselineY,
            });
          }
        }
        pendingHyphen = null;
      }

      if (!token || token === '_') {
        flushMelisma();
        continue;
      }

      flushMelisma();

      let text = token;
      let endsWithHyphen = false;
      if (token === '-') {
        text = '-';
      } else if (token.endsWith('-')) {
        text = token.slice(0, -1);
        endsWithHyphen = true;
        const nextGlobalElem =
          globalIdx !== -1 && globalIdx + 1 < globalNoteElements.length
            ? globalNoteElements[globalIdx + 1]
            : undefined;
        pendingHyphen = {
          midX,
          verseIndex: vIdx,
          nextExpectedId: nextGlobalElem?.id,
        };
      }

      if (text.length > 0) {
        syllables.push({
          verseIndex: vIdx,
          elementId: elem.id,
          text,
          x: midX,
          y: verseBaselineY,
        });
        if (!endsWithHyphen) {
          const textHalfWidth = Math.max(5 * scale, (text.length * 3.3 + 2) * scale);
          activeMelisma = {
            startX: midX + textHalfWidth + 2 * scale,
            lastHeldX: midX + textHalfWidth + 2 * scale,
            count: 0,
          };
        }
      }
    }
    flushMelisma();
  }

  // Generate verse number callouts placed before the first syllable of each verse per system
  if (versesToProcess.length > 1) {
    for (let vIdx = 0; vIdx < versesToProcess.length; vIdx++) {
      const firstSyl = syllables.find((s) => s.verseIndex === vIdx);
      if (firstSyl) {
        const numText = `${vIdx + 1}.`;
        firstSyl.verseNumber = numText;
        const textHalfWidth = Math.max(8 * scale, (firstSyl.text.length * 3.5 + 4) * scale);
        const vnX = firstSyl.x - textHalfWidth - 4 * scale;
        verseNumbers.push({
          verseIndex: vIdx,
          text: numText,
          x: vnX,
          y: firstSyl.y,
        });
      }
    }
  }

  return { syllables, hyphens, verseNumbers, extenders };
}

export function getActiveKeyAndClefAtMeasure(
  elements: MusicElement[],
  initialClef: ClefType = 'treble',
  targetMeasureIndex: number = 0
): { clef: ClefType; key: { key: string; accidentalsCount: number } } {
  let activeClef: ClefType = initialClef;
  let activeKey = { key: 'C Major', accidentalsCount: 0 };
  let currentMeasureIndex = 0;

  for (let i = 0; i < elements.length; i++) {
    const el = elements[i];
    if (el.type === 'bar') {
      currentMeasureIndex++;
      if (currentMeasureIndex > targetMeasureIndex) {
        break;
      }
    } else if (currentMeasureIndex < targetMeasureIndex) {
      if (el.type === 'clef') {
        activeClef = el.clefType;
      } else if (el.type === 'key') {
        activeKey = { key: el.key, accidentalsCount: el.accidentalsCount };
      }
    }
  }

  // Also check leading elements if targetMeasureIndex === 0
  if (targetMeasureIndex === 0) {
    for (const el of elements) {
      if (el.type === 'clef') activeClef = el.clefType;
      else if (el.type === 'key') activeKey = { key: el.key, accidentalsCount: el.accidentalsCount };
      else if (el.type === 'bar' || el.type === 'note' || el.type === 'rest') break;
    }
  }

  return { clef: activeClef, key: activeKey };
}

export const SHARP_ORDER = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
export const FLAT_ORDER = ['B', 'E', 'A', 'D', 'G', 'C', 'F'];

export interface KeyChangeAnalysis {
  cancelledNotes: { pitch: string; offsetIndex: number; wasType: 'sharp' | 'flat' }[];
  newNotes: { pitch: string; offsetIndex: number; newType: 'sharp' | 'flat' }[];
  retainedNotes: { pitch: string; type: 'sharp' | 'flat' }[];
  cancelCount: number;
  cancelType?: 'sharp' | 'flat';
  cancelIndices: number[];
}

export function analyzeKeySignatureChange(
  fromAccidentals: number = 0,
  toAccidentals: number = 0
): KeyChangeAnalysis {
  if (fromAccidentals === toAccidentals) {
    const isSharp = toAccidentals > 0;
    const isFlat = toAccidentals < 0;
    const count = Math.abs(toAccidentals);
    const order = isSharp ? SHARP_ORDER : isFlat ? FLAT_ORDER : [];
    return {
      cancelledNotes: [],
      newNotes: [],
      retainedNotes: order.slice(0, count).map((p) => ({ pitch: p, type: isSharp ? 'sharp' : 'flat' })),
      cancelCount: 0,
      cancelIndices: [],
    };
  }

  // Old key had sharps
  if (fromAccidentals > 0) {
    const oldSharps = SHARP_ORDER.slice(0, fromAccidentals);
    if (toAccidentals > 0) {
      if (toAccidentals < fromAccidentals) {
        // Going from more sharps to fewer sharps (e.g. 3 sharps to 1 sharp):
        // Cancel the extra sharps (indices toAccidentals .. fromAccidentals - 1)
        const cancelled = SHARP_ORDER.slice(toAccidentals, fromAccidentals).map((pitch, idx) => ({
          pitch,
          offsetIndex: toAccidentals + idx,
          wasType: 'sharp' as const,
        }));
        const retained = SHARP_ORDER.slice(0, toAccidentals).map((pitch) => ({ pitch, type: 'sharp' as const }));
        return {
          cancelledNotes: cancelled,
          newNotes: [],
          retainedNotes: retained,
          cancelCount: cancelled.length,
          cancelType: 'sharp',
          cancelIndices: cancelled.map((c) => c.offsetIndex),
        };
      } else {
        // Going to more sharps: no cancellation
        const newNotes = SHARP_ORDER.slice(fromAccidentals, toAccidentals).map((pitch, idx) => ({
          pitch,
          offsetIndex: fromAccidentals + idx,
          newType: 'sharp' as const,
        }));
        const retained = SHARP_ORDER.slice(0, fromAccidentals).map((pitch) => ({ pitch, type: 'sharp' as const }));
        return {
          cancelledNotes: [],
          newNotes,
          retainedNotes: retained,
          cancelCount: 0,
          cancelIndices: [],
        };
      }
    } else if (toAccidentals < 0) {
      // Going from sharps to flats: cancel all previous sharps, add all new flats
      const cancelled = oldSharps.map((pitch, idx) => ({ pitch, offsetIndex: idx, wasType: 'sharp' as const }));
      const newFlats = FLAT_ORDER.slice(0, Math.abs(toAccidentals)).map((pitch, idx) => ({
        pitch,
        offsetIndex: idx,
        newType: 'flat' as const,
      }));
      return {
        cancelledNotes: cancelled,
        newNotes: newFlats,
        retainedNotes: [],
        cancelCount: cancelled.length,
        cancelType: 'sharp',
        cancelIndices: cancelled.map((c) => c.offsetIndex),
      };
    } else {
      // Going to C Major (0): cancel all previous sharps
      const cancelled = oldSharps.map((pitch, idx) => ({ pitch, offsetIndex: idx, wasType: 'sharp' as const }));
      return {
        cancelledNotes: cancelled,
        newNotes: [],
        retainedNotes: [],
        cancelCount: cancelled.length,
        cancelType: 'sharp',
        cancelIndices: cancelled.map((c) => c.offsetIndex),
      };
    }
  }

  // Old key had flats
  if (fromAccidentals < 0) {
    const oldFlatCount = Math.abs(fromAccidentals);
    const oldFlats = FLAT_ORDER.slice(0, oldFlatCount);
    if (toAccidentals < 0) {
      const newFlatCount = Math.abs(toAccidentals);
      if (newFlatCount < oldFlatCount) {
        // Going from more flats to fewer flats: cancel extra flats
        const cancelled = FLAT_ORDER.slice(newFlatCount, oldFlatCount).map((pitch, idx) => ({
          pitch,
          offsetIndex: newFlatCount + idx,
          wasType: 'flat' as const,
        }));
        const retained = FLAT_ORDER.slice(0, newFlatCount).map((pitch) => ({ pitch, type: 'flat' as const }));
        return {
          cancelledNotes: cancelled,
          newNotes: [],
          retainedNotes: retained,
          cancelCount: cancelled.length,
          cancelType: 'flat',
          cancelIndices: cancelled.map((c) => c.offsetIndex),
        };
      } else {
        // Going to more flats: no cancellation
        const newNotes = FLAT_ORDER.slice(oldFlatCount, newFlatCount).map((pitch, idx) => ({
          pitch,
          offsetIndex: oldFlatCount + idx,
          newType: 'flat' as const,
        }));
        const retained = FLAT_ORDER.slice(0, oldFlatCount).map((pitch) => ({ pitch, type: 'flat' as const }));
        return {
          cancelledNotes: [],
          newNotes,
          retainedNotes: retained,
          cancelCount: 0,
          cancelIndices: [],
        };
      }
    } else if (toAccidentals > 0) {
      // Going from flats to sharps: cancel all previous flats, add all new sharps
      const cancelled = oldFlats.map((pitch, idx) => ({ pitch, offsetIndex: idx, wasType: 'flat' as const }));
      const newSharps = SHARP_ORDER.slice(0, toAccidentals).map((pitch, idx) => ({
        pitch,
        offsetIndex: idx,
        newType: 'sharp' as const,
      }));
      return {
        cancelledNotes: cancelled,
        newNotes: newSharps,
        retainedNotes: [],
        cancelCount: cancelled.length,
        cancelType: 'flat',
        cancelIndices: cancelled.map((c) => c.offsetIndex),
      };
    } else {
      // Going to C Major (0): cancel all previous flats
      const cancelled = oldFlats.map((pitch, idx) => ({ pitch, offsetIndex: idx, wasType: 'flat' as const }));
      return {
        cancelledNotes: cancelled,
        newNotes: [],
        retainedNotes: [],
        cancelCount: cancelled.length,
        cancelType: 'flat',
        cancelIndices: cancelled.map((c) => c.offsetIndex),
      };
    }
  }

  // Old key was C Major (0): no cancellations, only new notes
  const isSharp = toAccidentals > 0;
  const count = Math.abs(toAccidentals);
  const order = isSharp ? SHARP_ORDER : FLAT_ORDER;
  const newNotes = order.slice(0, count).map((pitch, idx) => ({
    pitch,
    offsetIndex: idx,
    newType: isSharp ? ('sharp' as const) : ('flat' as const),
  }));

  return {
    cancelledNotes: [],
    newNotes,
    retainedNotes: [],
    cancelCount: 0,
    cancelIndices: [],
  };
}

export interface TupletLayoutGroup {
  elementIds: string[];
  actual: number;
  normal: number;
  startX: number;
  endX: number;
  bracketY: number;
  numberX: number;
  numberY: number;
  placement: 'above' | 'below';
  hasBracket: boolean;
  tickY: number;
  displayMode: TupletDisplayMode;
  displayText: string;
  isAllBeamed: boolean;
}

export function computeTupletGroups(
  elementsWithPositions: { element: MusicElement; x: number; width?: number }[],
  centerY: number,
  scale: number = 1.0,
  voice?: 'voice-1' | 'voice-2',
  beamedNoteIdsOrMap?: Set<string> | Map<string, { stemDirection: 'up' | 'down'; stemTipY?: number } | 'up' | 'down'>
): TupletLayoutGroup[] {
  const groups: TupletLayoutGroup[] = [];
  let currentGroup: { element: NoteElement | RestElement; x: number; index: number }[] = [];

  // Helper to extract beamed note IDs and map
  const beamedNoteIds = beamedNoteIdsOrMap instanceof Map
    ? new Set(beamedNoteIdsOrMap.keys())
    : beamedNoteIdsOrMap;
  const beamedNoteMap = beamedNoteIdsOrMap instanceof Map
    ? beamedNoteIdsOrMap
    : undefined;

  const flushGroup = () => {
    if (currentGroup.length === 0) return;
    const first = currentGroup[0].element;
    const actual = first.tuplet?.actual ?? currentGroup.length;
    const normal = first.tuplet?.normal ?? (actual === 3 ? 2 : actual <= 4 ? 2 : 4);
    const displayMode: TupletDisplayMode = first.tuplet?.displayMode ?? 'number';

    let displayText = `${actual}`;
    if (displayMode === 'ratio' || displayMode === 'ratio-note') {
      displayText = `${actual}:${normal}`;
    }

    const startX = currentGroup[0].x + 2 * scale;
    const endX = currentGroup[currentGroup.length - 1].x + 16 * scale;
    const numberX = Number(((startX + endX) / 2).toFixed(1));

    // Determine if all elements in group are notes (no rests) and are beamed
    const isAllBeamed = Boolean(
      beamedNoteIds &&
      currentGroup.length >= 2 &&
      currentGroup.every(
        (item) => item.element.type === 'note' && beamedNoteIds.has(item.element.id)
      )
    );

    // If notes share a single continuous beam, standard Gould engraving omits the bracket
    let hasBracket = first.tuplet?.bracket !== false;
    if (first.tuplet?.bracket === undefined && isAllBeamed) {
      hasBracket = false;
    }

    // Determine placement:
    // 1. Honor explicit user placement if defined ('above' | 'below')
    // 2. If voice is explicitly voice-1 -> above, voice-2 -> below
    // 3. Follow beam/stem direction (Elaine Gould standard):
    //    - If notes are beamed or all share stem direction:
    //      - Stems down (beam below) -> 'below'
    //      - Stems up (beam above) -> 'above'
    //    - If mixed stems or rests, default according to majority stem direction or above
    const userPlacement = first.tuplet?.placement;
    let placement: 'above' | 'below' = 'above';

    if (userPlacement === 'above' || userPlacement === 'below') {
      placement = userPlacement;
    } else if (voice === 'voice-2') {
      placement = 'below';
    } else if (voice === 'voice-1') {
      placement = 'above';
    } else {
      // Auto placement: follow stem/beam direction
      let downStemsCount = 0;
      let upStemsCount = 0;

      for (const item of currentGroup) {
        if (item.element.type === 'note') {
          let dir: 'up' | 'down' | 'none' = 'up';
          // Check beamedNoteMap first if available
          if (beamedNoteMap && beamedNoteMap.has(item.element.id)) {
            const entry = beamedNoteMap.get(item.element.id);
            dir = typeof entry === 'string' ? entry : (entry?.stemDirection ?? 'up');
          } else {
            dir = getEffectiveStemDirection(item.element, voice);
          }
          if (dir === 'down') downStemsCount++;
          else if (dir === 'up') upStemsCount++;
        }
      }

      if (downStemsCount > upStemsCount) {
        placement = 'below';
      } else {
        placement = 'above';
      }
    }

    let bracketY: number;
    let tickY: number;
    let numberY: number;

    if (placement === 'above') {
      let minY = centerY - 20 * scale;
      for (const item of currentGroup) {
        if (item.element.type === 'note') {
          const ys = item.element.pitches?.map((p) => calculatePitchY(centerY, p.diatonicOffset, scale)) ?? [centerY];
          const topY = Math.min(...ys);
          let stemDir = getEffectiveStemDirection(item.element, voice);
          if (beamedNoteMap && beamedNoteMap.has(item.element.id)) {
            const entry = beamedNoteMap.get(item.element.id);
            stemDir = typeof entry === 'string' ? entry : (entry?.stemDirection ?? stemDir);
          }
          if (stemDir === 'up') {
            minY = Math.min(minY, topY - 32 * scale);
          } else {
            minY = Math.min(minY, topY);
          }
        } else {
          minY = Math.min(minY, centerY - 10 * scale);
        }
      }
      bracketY = Number((minY - 12 * scale).toFixed(1));
      tickY = Number((bracketY + 4 * scale).toFixed(1));
      numberY = Number((bracketY - 2 * scale).toFixed(1));
    } else {
      let maxY = centerY + 20 * scale;
      for (const item of currentGroup) {
        if (item.element.type === 'note') {
          const ys = item.element.pitches?.map((p) => calculatePitchY(centerY, p.diatonicOffset, scale)) ?? [centerY];
          const bottomY = Math.max(...ys);
          let stemDir = getEffectiveStemDirection(item.element, voice);
          if (beamedNoteMap && beamedNoteMap.has(item.element.id)) {
            const entry = beamedNoteMap.get(item.element.id);
            stemDir = typeof entry === 'string' ? entry : (entry?.stemDirection ?? stemDir);
          }
          if (stemDir === 'down') {
            maxY = Math.max(maxY, bottomY + 32 * scale);
          } else {
            maxY = Math.max(maxY, bottomY);
          }
        } else {
          maxY = Math.max(maxY, centerY + 10 * scale);
        }
      }
      bracketY = Number((maxY + 14 * scale).toFixed(1));
      tickY = Number((bracketY - 4 * scale).toFixed(1));
      numberY = Number((bracketY + 12 * scale).toFixed(1));
    }

    // If bracket is omitted (beamed tuplet), adjust number position slightly closer
    if (!hasBracket) {
      if (placement === 'above') {
        numberY = Number((bracketY + 4 * scale).toFixed(1));
      } else {
        numberY = Number((bracketY - 4 * scale).toFixed(1));
      }
    }

    groups.push({
      elementIds: currentGroup.map((g) => g.element.id),
      actual,
      normal,
      startX,
      endX,
      bracketY,
      numberX,
      numberY,
      placement,
      hasBracket,
      tickY,
      displayMode,
      displayText,
      isAllBeamed,
    });

    currentGroup = [];
  };

  for (let i = 0; i < elementsWithPositions.length; i++) {
    const item = elementsWithPositions[i];
    if ((item.element.type === 'note' || item.element.type === 'rest') && item.element.tuplet) {
      if (currentGroup.length > 0) {
        const first = currentGroup[0].element;
        const targetActual = first.tuplet?.actual ?? 3;
        if (
          currentGroup.length >= targetActual ||
          item.element.tuplet.actual !== first.tuplet?.actual ||
          item.element.tuplet.normal !== first.tuplet?.normal ||
          (item.element.tuplet.groupId !== undefined &&
            first.tuplet?.groupId !== undefined &&
            item.element.tuplet.groupId !== first.tuplet.groupId)
        ) {
          flushGroup();
        }
      }
      currentGroup.push({ element: item.element, x: item.x, index: i });
    } else {
      flushGroup();
    }
  }
  flushGroup();

  return groups;
}

export { computeScoreMeasureNumbers, type MeasureNumberInfo } from './measureUtils';

export interface OttavaSpannerEntry {
  sourceNote: NoteElement;
  targetNoteId: string;
  type: OttavaType;
}

export interface OttavaGeometry {
  type: OttavaType;
  label: string;
  labelX: number;
  labelY: number;
  lineStartX: number;
  lineEndX: number;
  lineY: number;
  hasHook: boolean;
  hookStartX: number;
  hookStartY: number;
  hookEndX: number;
  hookEndY: number;
  dashedLinePath?: string;
  hookPath?: string;
  isContinuation: boolean;
  spannerType: 'full' | 'outgoing' | 'incoming' | 'mid-system';
}

export function resolveStaffOttavas(elements: MusicElement[]): OttavaSpannerEntry[] {
  const list: OttavaSpannerEntry[] = [];
  elements.forEach((elem) => {
    if (elem.type === 'note' && elem.ottava && elem.ottava.targetNoteId) {
      list.push({
        sourceNote: elem,
        targetNoteId: elem.ottava.targetNoteId,
        type: elem.ottava.type,
      });
    }
  });
  return list;
}

export function computeOttavaGeometry(
  ottava: OttavaSpannerEntry,
  positionedElements: { element: MusicElement; x: number; width?: number }[],
  centerY: number,
  scale: number = 1.0,
  options?: {
    systemWidth?: number;
    systemStartX?: number;
    fullStaffElements?: MusicElement[];
  }
): OttavaGeometry | null {
  if (!positionedElements || positionedElements.length === 0) return null;

  const sourcePos = positionedElements.find((p) => p.element.id === ottava.sourceNote.id);
  const targetPos = positionedElements.find((p) => p.element.id === ottava.targetNoteId);

  let spannerType: 'full' | 'outgoing' | 'incoming' | 'mid-system' | null = null;
  let isContinuation = false;
  let hasHook = true;

  const fullElements = options?.fullStaffElements;

  if (sourcePos && targetPos) {
    spannerType = 'full';
    isContinuation = false;
    hasHook = true;
  } else if (sourcePos && !targetPos) {
    spannerType = 'outgoing';
    isContinuation = false;
    hasHook = false;
  } else if (!sourcePos && targetPos) {
    if (fullElements) {
      const sourceIdx = fullElements.findIndex((e) => e.id === ottava.sourceNote.id);
      const firstSysIdx = fullElements.findIndex((e) => e.id === positionedElements[0].element.id);
      if (sourceIdx !== -1 && firstSysIdx !== -1 && sourceIdx < firstSysIdx) {
        spannerType = 'incoming';
        isContinuation = true;
        hasHook = true;
      }
    } else {
      spannerType = 'incoming';
      isContinuation = true;
      hasHook = true;
    }
  } else if (!sourcePos && !targetPos) {
    if (fullElements) {
      const sourceIdx = fullElements.findIndex((e) => e.id === ottava.sourceNote.id);
      const targetIdx = fullElements.findIndex((e) => e.id === ottava.targetNoteId);
      const firstSysIdx = fullElements.findIndex((e) => e.id === positionedElements[0].element.id);
      const lastSysIdx = fullElements.findIndex((e) => e.id === positionedElements[positionedElements.length - 1].element.id);

      if (sourceIdx !== -1 && targetIdx !== -1 && firstSysIdx !== -1 && lastSysIdx !== -1) {
        if (sourceIdx < firstSysIdx && targetIdx > lastSysIdx) {
          spannerType = 'mid-system';
          isContinuation = true;
          hasHook = false;
        }
      }
    }
  }

  if (!spannerType) {
    return null;
  }

  const defaultStartX = options?.systemStartX ?? (STAFF_START_X * scale);
  const defaultSystemWidth = options?.systemWidth ?? 500;

  let startX: number;
  let endX: number;

  if (spannerType === 'full') {
    startX = sourcePos!.x;
    endX = targetPos!.x + (targetPos!.width ?? 16 * scale);
  } else if (spannerType === 'outgoing') {
    startX = sourcePos!.x;
    endX = (options?.systemWidth ?? (sourcePos!.x + 100 * scale)) - 4 * scale;
  } else if (spannerType === 'incoming') {
    startX = defaultStartX;
    endX = targetPos!.x + (targetPos!.width ?? 16 * scale);
  } else {
    startX = defaultStartX;
    endX = defaultSystemWidth - 4 * scale;
  }

  let rangeNotes: NoteElement[] = [];
  if (spannerType === 'full') {
    const sIdx = positionedElements.indexOf(sourcePos!);
    const tIdx = positionedElements.indexOf(targetPos!);
    const from = Math.min(sIdx, tIdx);
    const to = Math.max(sIdx, tIdx);
    rangeNotes = positionedElements
      .slice(from, to + 1)
      .filter((p): p is { element: NoteElement; x: number; width?: number } => p.element.type === 'note')
      .map((p) => p.element);
  } else if (spannerType === 'outgoing') {
    const sIdx = positionedElements.indexOf(sourcePos!);
    rangeNotes = positionedElements
      .slice(sIdx)
      .filter((p): p is { element: NoteElement; x: number; width?: number } => p.element.type === 'note')
      .map((p) => p.element);
  } else if (spannerType === 'incoming') {
    const tIdx = positionedElements.indexOf(targetPos!);
    rangeNotes = positionedElements
      .slice(0, tIdx + 1)
      .filter((p): p is { element: NoteElement; x: number; width?: number } => p.element.type === 'note')
      .map((p) => p.element);
  } else {
    rangeNotes = positionedElements
      .filter((p): p is { element: NoteElement; x: number; width?: number } => p.element.type === 'note')
      .map((p) => p.element);
  }

  const isAbove = ottava.type === '8va' || ottava.type === '15ma';
  const staffTopY = centerY - 20 * scale;
  const staffBottomY = centerY + 20 * scale;

  let lineY: number;
  if (isAbove) {
    let highestY = staffTopY;
    rangeNotes.forEach((note) => {
      note.pitches.forEach((p) => {
        const py = calculatePitchY(centerY, p.diatonicOffset, scale);
        highestY = Math.min(highestY, py);
        if (p.diatonicOffset >= 6) {
          const highestLedger = Math.floor(p.diatonicOffset / 2) * 2;
          highestY = Math.min(highestY, calculatePitchY(centerY, highestLedger, scale));
        }
      });
      const stemDir = getEffectiveStemDirection(note);
      if (stemDir === 'up') {
        const lowestOffset = Math.min(...note.pitches.map((p) => p.diatonicOffset));
        const rootY = calculatePitchY(centerY, lowestOffset, scale);
        const stemLen = getNoteStemLength(note.duration, undefined, scale);
        highestY = Math.min(highestY, rootY - stemLen);
      }
    });
    lineY = highestY - 14 * scale;
  } else {
    let lowestY = staffBottomY;
    rangeNotes.forEach((note) => {
      note.pitches.forEach((p) => {
        const py = calculatePitchY(centerY, p.diatonicOffset, scale);
        lowestY = Math.max(lowestY, py);
        if (p.diatonicOffset <= -6) {
          const lowestLedger = Math.ceil(p.diatonicOffset / 2) * 2;
          lowestY = Math.max(lowestY, calculatePitchY(centerY, lowestLedger, scale));
        }
      });
      const stemDir = getEffectiveStemDirection(note);
      if (stemDir === 'down') {
        const highestOffset = Math.max(...note.pitches.map((p) => p.diatonicOffset));
        const rootY = calculatePitchY(centerY, highestOffset, scale);
        const stemLen = getNoteStemLength(note.duration, undefined, scale);
        lowestY = Math.max(lowestY, rootY + stemLen);
      }
    });
    lineY = lowestY + 14 * scale;
  }

  const rawLabel = ottava.type;
  const label = isContinuation ? `(${rawLabel})` : rawLabel;
  const labelX = startX;
  const labelY = lineY + 4 * scale;

  const approxTextWidth = (label.length * 6.5 + 4) * scale;
  const lineStartX = Math.min(endX, labelX + approxTextWidth + 4 * scale);
  const lineEndX = endX;

  const hookLength = 7 * scale;
  const hookStartX = lineEndX;
  const hookStartY = lineY;
  const hookEndX = lineEndX;
  const hookEndY = isAbove ? lineY + hookLength : lineY - hookLength;

  let dashedLinePath: string | undefined;
  if (lineStartX < lineEndX) {
    dashedLinePath = `M ${lineStartX.toFixed(1)} ${lineY.toFixed(1)} L ${lineEndX.toFixed(1)} ${lineY.toFixed(1)}`;
  }

  let hookPath: string | undefined;
  if (hasHook) {
    hookPath = `M ${hookStartX.toFixed(1)} ${hookStartY.toFixed(1)} L ${hookEndX.toFixed(1)} ${hookEndY.toFixed(1)}`;
  }

  return {
    type: ottava.type,
    label,
    labelX,
    labelY,
    lineStartX,
    lineEndX,
    lineY,
    hasHook,
    hookStartX,
    hookStartY,
    hookEndX,
    hookEndY,
    dashedLinePath,
    hookPath,
    isContinuation,
    spannerType,
  };
}




