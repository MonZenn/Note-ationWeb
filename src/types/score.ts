export type ClefType = 'treble' | 'bass' | 'alto' | 'tenor' | 'percussion';
export type DurationValue = 1 | 2 | 4 | 8 | 16 | 32 | 64 | 128 | 256;
export type AccidentalType = 'natural' | 'flat' | 'sharp' | 'double-sharp' | 'double-flat';
export type BarType = 'single' | 'double' | 'final' | 'repeat-start' | 'repeat-end' | 'repeat-both';
export type StemDirection = 'auto' | 'up' | 'down' | 'none';
export type NoteheadType =
  | 'standard'
  | 'diamond'
  | 'x'
  | 'circle-x'
  | 'triangle'
  | 'slash'
  | 'square'
  | 'chant';

export interface PitchItem {
  diatonicOffset: number; // 0 = Center staff line
  accidental?: AccidentalType;
  notehead?: NoteheadType;
  fingering?: string;
}

export type SlurDirection = 'auto' | 'above' | 'below';
export type BeamMode = 'auto' | 'break' | 'join';

export interface SlurSpanner {
  targetNoteId: string;
  direction?: SlurDirection;
}

export type GlissandoStyle = 'wavy' | 'straight';

export interface GlissandoSpanner {
  targetNoteId: string;
  style?: GlissandoStyle;
  text?: 'gliss.' | 'port.' | 'none';
}

export type OttavaType = '8va' | '8vb' | '15ma' | '15mb';

export interface OttavaSpanner {
  type: OttavaType;
  targetNoteId: string;
}

export type TremoloStrokes = 1 | 2 | 3;

export interface TremoloSpanner {
  strokes: TremoloStrokes;
  targetNoteId?: string;
}

export type NoteArticulation =
  | 'staccato'
  | 'tenuto'
  | 'accent'
  | 'marcato'
  | 'staccatissimo'
  | 'fermata';

export type NoteOrnament = 'trill' | 'mordent' | 'turn';

export function isOrnament(expr: NoteArticulation | NoteOrnament): expr is NoteOrnament {
  return expr === 'trill' || expr === 'mordent' || expr === 'turn';
}

export type TupletDisplayMode = 'number' | 'ratio' | 'ratio-note';
export type TupletPlacement = 'auto' | 'above' | 'below';

export interface TupletConfig {
  actual: number; // e.g., 3, 5, 6, 7, etc. (N notes)
  normal: number; // e.g., 2, 4, etc. (in the time of M notes)
  bracket?: boolean;
  displayMode?: TupletDisplayMode;
  placement?: TupletPlacement;
  groupId?: string;
}

export interface NoteElement {
  id: string;
  type: 'note';
  duration: DurationValue;
  dots: number;
  pitches: PitchItem[];
  stemDirection: StemDirection;
  notehead?: NoteheadType;
  beam?: BeamMode;
  beamGroupId?: string;
  tuplet?: TupletConfig;
  tieOut?: boolean;
  slur?: SlurSpanner;
  slurOut?: boolean;
  hairpin?: HairpinSpanner;
  glissando?: GlissandoSpanner;
  glissandoOut?: boolean;
  ottava?: OttavaSpanner;
  tremolo?: TremoloSpanner;
  // Articulations & Expressions
  staccato?: boolean;
  tenuto?: boolean;
  accent?: boolean;
  marcato?: boolean;
  staccatissimo?: boolean;
  fermata?: boolean;
  ornament?: NoteOrnament;
  fingering?: string;
  lyric?: string;
  lyrics?: { [verseIndex: number]: string };
}

export interface ActiveLyricInput {
  staffIndex: number;
  noteId: string;
  verseIndex: number;
}

export type HairpinType = 'crescendo' | 'decrescendo' | 'cresc' | 'decresc';

export interface HairpinSpanner {
  type: HairpinType;
  targetNoteId: string;
}

export interface TiePair {
  sourceNote: NoteElement;
  targetNote: NoteElement;
  pitchOffset: number;
  isCrossMeasure: boolean;
}


export interface RestElement {
  id: string;
  type: 'rest';
  duration: DurationValue;
  dots: number;
  fermata?: boolean;
  lyric?: string;
  tuplet?: TupletConfig;
}

export interface BarLineElement {
  id: string;
  type: 'bar';
  barType: BarType;
}

export interface ClefElement {
  id: string;
  type: 'clef';
  clefType: ClefType;
}

export interface KeySignatureElement {
  id: string;
  type: 'key';
  key: string;
  accidentalsCount: number;
  cancelCount?: number;
  cancelType?: 'sharp' | 'flat';
  cancelIndices?: number[];
  isInherited?: boolean;
}

export interface TimeSignatureElement {
  id: string;
  type: 'time';
  numerator: number;
  denominator: number;
  symbol?: 'common' | 'cut';
}

export type TempoBaseDuration = 2 | 4 | 8 | 16;
export type TempoDisplayMode = 'text-and-metronome' | 'metronome-only' | 'text-only';

export interface TempoElement {
  id: string;
  type: 'tempo';
  bpm: number;
  baseDuration?: TempoBaseDuration;
  dotted?: boolean;
  text?: string;
  displayMode?: TempoDisplayMode;
}

export interface VoltaElement {
  id: string;
  type: 'volta';
  endings: number[]; // e.g. [1], [2], [1, 2]
  text?: string;     // e.g. "1.", "2.", "1, 2."
  closed?: boolean;  // true for downward hook at right edge
}

export type FlowMarkType =
  | 'segno'
  | 'coda'
  | 'to-coda'
  | 'ds-al-coda'
  | 'ds-al-fine'
  | 'dc-al-coda'
  | 'dc-al-fine'
  | 'fine';

export interface FlowElement {
  id: string;
  type: 'flow';
  mark: FlowMarkType;
}

export type DynamicMark =
  | 'ppp'
  | 'pp'
  | 'p'
  | 'mp'
  | 'mf'
  | 'f'
  | 'ff'
  | 'fff'
  | 'sfz'
  | 'fz';

export interface DynamicElement {
  id: string;
  type: 'dynamic';
  mark: DynamicMark;
}

export type TextCategory = 'chord' | 'part' | 'note';
export type TextPlacement = 'above' | 'below';

export interface TextElement {
  id: string;
  type: 'text';
  category: TextCategory;
  text: string;
  placement?: TextPlacement;
}

export type MusicElement =
  | NoteElement
  | RestElement
  | BarLineElement
  | ClefElement
  | KeySignatureElement
  | TimeSignatureElement
  | TempoElement
  | VoltaElement
  | FlowElement
  | DynamicElement
  | TextElement;

export type InstrumentType =
  | 'piano'
  | 'grand-piano'
  | 'violin'
  | 'viola'
  | 'cello'
  | 'flute'
  | 'piccolo'
  | 'harp'
  | 'pipe-organ'
  | 'bagpipe'
  | 'trumpet'
  | 'tuba'
  | 'drum-kit'
  | 'percussion'
  | 'timpani'
  | 'xylophone'
  | 'vibraphone'
  | 'glockenspiel';

export interface LyricPart {
  id: string;
  name: string;
  layers: string[];
}

export type LyricPlacement = 'above' | 'below';

export interface Staff {
  id: string;
  name: string;
  initialClef: ClefType;
  linesCount?: number;
  elements: MusicElement[];
  lyrics: string[];
  verses?: string[][];
  lyricParts?: LyricPart[];
  lyricPlacement?: LyricPlacement;
  muted: boolean;
  volume: number;
  instrument?: InstrumentType;
  substaffOf?: string;
  beamWithNext?: boolean;
}

export type MeasureNumberingMode = 'system-start' | 'all-measures' | 'interval-5' | 'none';

export interface FontSetting {
  family: string;
  sizePt: number;
  bold?: boolean;
  italic?: boolean;
}

export type ScoreFontCategory =
  | 'title'
  | 'subtitle'
  | 'composer'
  | 'lyricist'
  | 'staffLyrics'
  | 'measureNumbers'
  | 'pageNumbers'
  | 'chordsAndText'
  | 'staffLabels';

export interface ScoreFontsConfig {
  title: FontSetting;
  subtitle: FontSetting;
  composer: FontSetting;
  lyricist: FontSetting;
  staffLyrics: FontSetting;
  measureNumbers: FontSetting;
  pageNumbers: FontSetting;
  chordsAndText: FontSetting;
  staffLabels: FontSetting;
}

export type HeaderCompactness = 'compact' | 'standard' | 'spacious';
export type MusicNotationFont = 'bravura' | 'leland' | 'petaluma' | 'classic';

export interface PageSetupConfig {
  staffScale: number;
  staffSpacing: number;
  systemSpacing: number;
  headerSpacing?: number;
  headerCompactness?: HeaderCompactness;
  pageWidthMm?: number;
  pageHeightMm?: number;
  margins: {
    topMm: number;
    bottomMm: number;
    leftMm: number;
    rightMm: number;
  };
}

export type DateType = 'composed' | 'arranged' | 'transcribed' | 'custom';

export interface ScoreInfo {
  title: string;
  subtitle: string;
  composer: string;
  lyricist: string;
  arranger: string;
  tempo: number;
  copyright: string;
  dateType?: DateType;
  dateText?: string;
  measureNumbering?: MeasureNumberingMode;
  hideEmptyStaves?: boolean;
  multiMeasureRests?: boolean;
  autoBeaming?: boolean;
  connectStaves?: boolean;
  fonts?: Partial<ScoreFontsConfig>;
  musicFont?: MusicNotationFont;
  pageSetup?: Partial<PageSetupConfig>;
}

export interface Score {
  id: string;
  format: 'noteweb';
  version: '1.0';
  info: ScoreInfo;
  staves: Staff[];
}
