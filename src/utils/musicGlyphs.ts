export const MUSIC_GLYPHS = {
  // Clean SVG paths scaled for 40px staff height
  trebleClef: 'M 14 38 C 14 39 12 42 9 42 C 6 42 4 40 4 37 C 4 33 8 30 11 27 C 14 24 16 20 16 16 C 16 8 11 0 11 0 C 11 0 7 13 7 21 C 7 27 10 32 10 32 C 10 32 8 34 6 36 C 4 38 2 41 2 44 C 2 49 6 53 11 53 C 17 53 21 47 21 41 C 21 35 17 31 14 38 Z',
  bassClef: 'M 3 13 C 3 9 6 6 10 6 C 14 6 17 9 17 13 C 17 18 13 23 8 26 C 5 28 3 32 3 32 M 20 9 A 2 2 0 1 1 20 9.01 M 20 17 A 2 2 0 1 1 20 17.01',
  cClef:
    'M 1 -19.5 L 8.5 -19.5 L 8.5 -18 L 5.5 -18 L 5.5 18 L 8.5 18 L 8.5 19.5 L 1 19.5 L 1 18 L 2.8 18 L 2.8 -18 L 1 -18 Z ' +
    'M 7.2 -18 L 8.5 -18 L 8.5 18 L 7.2 18 Z ' +
    'M 8.5 -18.5 C 13 -19 18 -17.5 21 -14 C 23.5 -11 23.5 -6 21 -3 C 18.5 -0.8 16 -0.3 14.5 0 C 16 0.3 18.5 0.8 21 3 C 23.5 6 23.5 11 21 14 C 18 17.5 13 19 8.5 18.5 L 8.5 16 C 12 16.5 15.5 15 17.5 12.5 C 19 10 18.8 6.5 17 4 C 15 1.8 12.8 1 11.5 0 C 12.8 -1 15 -1.8 17 -4 C 18.8 -6.5 19 -10 17.5 -12.5 C 15.5 -15 12 -16.5 8.5 -16 Z',
  percussionClef: 'M 7 10 L 11 10 L 11 30 L 7 30 Z M 15 10 L 19 10 L 19 30 L 15 30 Z',
  sharp: 'M 3 2 L 3 22 M 7 0 L 7 20 M 1 7 L 9 5 M 1 15 L 9 13',
  flat: 'M 3 0 L 3 18 C 3 18 4 14 7 14 C 10 14 11 17 11 19 C 11 22 8 24 3 21',
  natural: 'M 3 0 L 3 16 M 7 4 L 7 20 M 3 6 L 7 4 M 3 16 L 7 14',
  quarterRest:
    'M 8.8 24 C 8.5 24.2 6 29.5 4.5 32.5 C 4 33.3 4.2 34 5.2 34.2 L 12.2 39.2 C 12.8 39.6 12.6 40.4 11.8 40.8 L 5.5 45.8 C 4.2 46.8 3.8 48.5 4.2 50.5 C 4.8 53.5 7.8 56 11 55.2 C 11.8 55 11.8 53.8 11 53 C 9 51.5 7.2 49.5 7.5 48 C 7.8 46.8 9.5 45.2 11 44 L 14.5 39.5 C 15 38.8 14.8 37.8 13.8 37.2 L 8.5 32.8 C 9 29.5 9.8 26.5 10.2 24 Z',
  eighthRest:
    'M 14.2 29 L 9.2 50.5 L 7.4 50.5 L 12.4 29 Z M 13.6 29.2 C 10.9 29.8 8.4 31.5 6.8 33.6 C 5.5 33.8 4.4 34.8 4.4 36.2 C 4.4 37.6 5.5 38.6 6.8 38.6 C 8.2 38.6 9.2 37.6 9.2 36.2 C 9.2 35.2 10.2 33.5 12.6 31.5 Z',
  sixteenthRest:
    'M 15.0 25.5 L 8.0 57 L 6.2 57 L 13.2 25.5 Z M 14.0 29.5 C 11.3 30.1 8.8 31.8 7.2 33.9 C 5.9 34.1 4.8 35.1 4.8 36.5 C 4.8 37.9 5.9 38.9 7.2 38.9 C 8.6 38.9 9.6 37.9 9.6 36.5 C 9.6 35.5 10.6 33.8 13.0 31.8 Z M 11.6 39.5 C 8.9 40.1 6.4 41.8 4.8 43.9 C 3.5 44.1 2.4 45.1 2.4 46.5 C 2.4 47.9 3.5 48.9 4.8 48.9 C 6.2 48.9 7.2 47.9 7.2 46.5 C 7.2 45.5 8.2 43.8 10.6 41.8 Z',
  thirtySecondRest:
    'M 15.8 22.5 L 6.8 63.5 L 5.0 63.5 L 14.0 22.5 Z M 14.3 29.5 C 11.6 30.1 9.1 31.8 7.5 33.9 C 6.2 34.1 5.1 35.1 5.1 36.5 C 5.1 37.9 6.2 38.9 7.5 38.9 C 8.9 38.9 9.9 37.9 9.9 36.5 C 9.9 35.5 10.9 33.8 13.3 31.8 Z M 11.9 39.5 C 9.2 40.1 6.7 41.8 5.1 43.9 C 3.8 44.1 2.7 45.1 2.7 46.5 C 2.7 47.9 3.8 48.9 5.1 48.9 C 6.5 48.9 7.5 47.9 7.5 46.5 C 7.5 45.5 8.5 43.8 10.9 41.8 Z M 9.5 49.5 C 6.8 50.1 4.3 51.8 2.7 53.9 C 1.4 54.1 0.3 55.1 0.3 56.5 C 0.3 57.9 1.4 58.9 2.7 58.9 C 4.1 58.9 5.1 57.9 5.1 56.5 C 5.1 55.5 6.1 53.8 8.5 51.8 Z',
  sixtyFourthRest:
    'M 16.6 19.5 L 4.4 70.0 L 2.6 70.0 L 14.8 19.5 Z M 14.3 29.5 C 11.6 30.1 9.1 31.8 7.5 33.9 C 6.2 34.1 5.1 35.1 5.1 36.5 C 5.1 37.9 6.2 38.9 7.5 38.9 C 8.9 38.9 9.9 37.9 9.9 36.5 C 9.9 35.5 10.9 33.8 13.3 31.8 Z M 11.9 39.5 C 9.2 40.1 6.7 41.8 5.1 43.9 C 3.8 44.1 2.7 45.1 2.7 46.5 C 2.7 47.9 3.8 48.9 5.1 48.9 C 6.5 48.9 7.5 47.9 7.5 46.5 C 7.5 45.5 8.5 43.8 10.9 41.8 Z M 9.5 49.5 C 6.8 50.1 4.3 51.8 2.7 53.9 C 1.4 54.1 0.3 55.1 0.3 56.5 C 0.3 57.9 1.4 58.9 2.7 58.9 C 4.1 58.9 5.1 57.9 5.1 56.5 C 5.1 55.5 6.1 53.8 8.5 51.8 Z M 7.1 59.5 C 4.4 60.1 1.9 61.8 0.3 63.9 C -1.0 64.1 -2.1 65.1 -2.1 66.5 C -2.1 67.9 -1.0 68.9 0.3 68.9 C 1.7 68.9 2.7 67.9 2.7 66.5 C 2.7 65.5 3.7 63.8 6.1 61.8 Z',
  oneHundredTwentyEighthRest:
    'M 17.4 16.5 L 2.0 77.0 L 0.2 77.0 L 15.6 16.5 Z M 14.3 29.5 C 11.6 30.1 9.1 31.8 7.5 33.9 C 6.2 34.1 5.1 35.1 5.1 36.5 C 5.1 37.9 6.2 38.9 7.5 38.9 C 8.9 38.9 9.9 37.9 9.9 36.5 C 9.9 35.5 10.9 33.8 13.3 31.8 Z M 11.9 39.5 C 9.2 40.1 6.7 41.8 5.1 43.9 C 3.8 44.1 2.7 45.1 2.7 46.5 C 2.7 47.9 3.8 48.9 5.1 48.9 C 6.5 48.9 7.5 47.9 7.5 46.5 C 7.5 45.5 8.5 43.8 10.9 41.8 Z M 9.5 49.5 C 6.8 50.1 4.3 51.8 2.7 53.9 C 1.4 54.1 0.3 55.1 0.3 56.5 C 0.3 57.9 1.4 58.9 2.7 58.9 C 4.1 58.9 5.1 57.9 5.1 56.5 C 5.1 55.5 6.1 53.8 8.5 51.8 Z M 7.1 59.5 C 4.4 60.1 1.9 61.8 0.3 63.9 C -1.0 64.1 -2.1 65.1 -2.1 66.5 C -2.1 67.9 -1.0 68.9 0.3 68.9 C 1.7 68.9 2.7 67.9 2.7 66.5 C 2.7 65.5 3.7 63.8 6.1 61.8 Z M 4.7 69.5 C 2.0 70.1 -0.5 71.8 -2.1 73.9 C -3.4 74.1 -4.5 75.1 -4.5 76.5 C -4.5 77.9 -3.4 78.9 -2.1 78.9 C -0.7 78.9 0.3 77.9 0.3 76.5 C 0.3 75.5 1.3 73.8 3.7 71.8 Z',
  twoHundredFiftySixthRest:
    'M 18.2 13.5 L -0.4 84.0 L -2.2 84.0 L 16.4 13.5 Z M 14.3 29.5 C 11.6 30.1 9.1 31.8 7.5 33.9 C 6.2 34.1 5.1 35.1 5.1 36.5 C 5.1 37.9 6.2 38.9 7.5 38.9 C 8.9 38.9 9.9 37.9 9.9 36.5 C 9.9 35.5 10.9 33.8 13.3 31.8 Z M 11.9 39.5 C 9.2 40.1 6.7 41.8 5.1 43.9 C 3.8 44.1 2.7 45.1 2.7 46.5 C 2.7 47.9 3.8 48.9 5.1 48.9 C 6.5 48.9 7.5 47.9 7.5 46.5 C 7.5 45.5 8.5 43.8 10.9 41.8 Z M 9.5 49.5 C 6.8 50.1 4.3 51.8 2.7 53.9 C 1.4 54.1 0.3 55.1 0.3 56.5 C 0.3 57.9 1.4 58.9 2.7 58.9 C 4.1 58.9 5.1 57.9 5.1 56.5 C 5.1 55.5 6.1 53.8 8.5 51.8 Z M 7.1 59.5 C 4.4 60.1 1.9 61.8 0.3 63.9 C -1.0 64.1 -2.1 65.1 -2.1 66.5 C -2.1 67.9 -1.0 68.9 0.3 68.9 C 1.7 68.9 2.7 67.9 2.7 66.5 C 2.7 65.5 3.7 63.8 6.1 61.8 Z M 4.7 69.5 C 2.0 70.1 -0.5 71.8 -2.1 73.9 C -3.4 74.1 -4.5 75.1 -4.5 76.5 C -4.5 77.9 -3.4 78.9 -2.1 78.9 C -0.7 78.9 0.3 77.9 0.3 76.5 C 0.3 75.5 1.3 73.8 3.7 71.8 Z M 2.3 79.5 C -0.4 80.1 -2.9 81.8 -4.5 83.9 C -5.8 84.1 -6.9 85.1 -6.9 86.5 C -6.9 87.9 -5.8 88.9 -4.5 88.9 C -3.1 88.9 -2.1 87.9 -2.1 86.5 C -2.1 85.5 -1.1 83.8 1.3 81.8 Z',
  segno:
    'M 5 21 L 19 3 M 4.5 7.5 C 4.5 4 8 2 12 2 C 16 2 19.5 4 19.5 7.5 C 19.5 12 4.5 12 4.5 16.5 C 4.5 20 8 22 12 22 C 16 22 19.5 20 19.5 16.5 M 7.5 10 A 1.2 1.2 0 1 1 7.5 10.01 M 16.5 14 A 1.2 1.2 0 1 1 16.5 14.01',
  coda:
    'M 20 12 A 8 8 0 1 1 4 12 A 8 8 0 1 1 20 12 Z M 12 1 L 12 23 M 1 12 L 23 12',
  dynamicPiano:
    'M 2.4 2.8 C 2.8 1.4 3.8 0.6 5.0 0.6 C 7.6 0.6 10.2 1.8 11.4 4.0 C 12.5 6.0 12.0 8.4 10.4 9.8 C 8.8 11.2 6.0 11.4 4.0 10.6 L 2.6 15.4 C 2.3 16.2 1.5 16.6 0.7 16.3 C -0.1 16.0 -0.3 15.2 0.1 14.4 L 2.4 4.2 C 1.8 4.2 1.2 3.8 1.4 3.1 C 1.6 2.6 2.0 2.6 2.4 2.8 Z M 3.3 8.6 L 3.8 2.4 C 6.0 1.8 8.2 2.2 9.0 3.6 C 9.8 5.0 9.4 6.8 8.2 8.0 C 6.8 9.2 4.6 9.2 3.3 8.6 Z',
  dynamicForte:
    'M 7.8 0.2 C 6.5 -0.2 5.2 0.4 4.8 1.6 L 3.6 6.5 L 1.4 6.5 L 1.2 7.8 L 3.3 7.8 L 1.8 13.5 C 1.4 15.0 0.6 15.8 -0.2 15.8 C -0.6 15.8 -0.6 16.6 -0.1 16.6 C 1.4 16.6 2.6 15.2 3.1 13.5 L 4.4 7.8 L 6.8 7.8 L 7.0 6.5 L 4.7 6.5 L 5.8 2.2 C 6.0 1.2 6.7 0.8 7.4 1.0 C 8.0 1.1 8.2 0.8 8.0 0.4 C 7.9 0.3 7.9 0.2 7.8 0.2 Z',
  dynamicMezzo:
    'M 1.2 4.8 L 0.2 11.2 C 0.0 12.0 0.4 12.4 1.2 12.4 C 1.8 12.4 2.1 11.9 2.3 11.2 L 3.1 6.6 C 3.7 5.4 4.8 4.8 5.8 5.1 C 6.5 5.3 6.8 5.8 6.7 6.6 L 5.9 11.2 C 5.8 12.0 6.2 12.4 7.0 12.4 C 7.6 12.4 7.9 11.9 8.1 11.2 L 8.9 6.6 C 9.5 5.4 10.6 4.8 11.6 5.1 C 12.3 5.4 12.6 6.0 12.4 6.8 L 11.6 11.2 C 11.5 12.0 11.9 12.4 12.7 12.4 C 13.4 12.4 13.8 11.8 14.0 11.0 L 14.8 6.2 C 15.2 4.6 14.2 3.5 12.6 3.2 C 11.4 3.0 10.2 3.5 9.5 4.6 C 8.9 3.7 7.8 3.2 6.6 3.2 C 5.3 3.2 4.3 3.8 3.6 5.0 L 3.9 3.5 L 2.6 3.5 L 1.2 4.8 Z',
  dynamicSforzando:
    'M 6.2 4.5 C 5.9 3.8 5.1 3.2 4.1 3.2 C 2.6 3.2 1.5 4.2 1.6 5.5 C 1.8 6.6 2.9 7.2 4.2 7.7 C 5.8 8.3 6.6 9.2 6.4 10.5 C 6.2 12.1 4.6 13.3 2.8 13.3 C 1.4 13.3 0.5 12.5 0.2 11.5 C 0.0 10.9 0.4 10.5 1.0 10.5 C 1.5 10.5 1.8 10.9 2.0 11.5 C 2.2 12.1 2.8 12.4 3.5 12.4 C 4.6 12.4 5.4 11.7 5.5 10.7 C 5.7 9.7 4.8 9.0 3.5 8.5 C 2.0 7.9 0.8 7.1 1.0 5.5 C 1.1 3.9 2.7 2.4 4.7 2.4 C 6.0 2.4 7.1 3.2 7.3 4.2 C 7.4 4.8 6.9 5.2 6.3 5.2 C 5.9 5.2 5.7 4.8 6.2 4.5 Z',
  dynamicZ:
    'M 0.8 4.0 L 6.0 4.0 C 6.6 4.0 6.8 3.6 6.6 3.2 L 6.2 2.6 L 1.4 2.6 L 1.6 1.6 L 6.8 1.6 C 7.4 1.6 7.7 2.1 7.5 2.7 L 3.4 10.8 L 7.0 10.8 C 7.6 10.8 7.8 11.0 7.7 11.7 L 7.5 12.4 L 1.2 12.4 C 0.6 12.4 0.4 11.8 0.6 11.2 L 4.9 3.6 L 0.9 3.6 Z',
  // Articulations & Expressions (SMuFL)
  accent: 'M 2 -3 L 12 0 L 2 3',
  marcato: 'M 2 4 L 7 -4 L 12 4',
  staccatissimo: 'M 5 0 L 9 0 L 7 6 Z',
  fermata: 'M 2 0 C 2 -6 12 -6 12 0 M 7 -1.2 A 0.8 0.8 0 1 1 7 -1.19',
  // Melodic Ornaments (SMuFL)
  trill: 'M 1 -4 L 7 -4 M 4 -7 L 4 1 C 4 3 6 3 7 2 M 8 -3 L 8 2 M 8 -1 C 9 -4 13 -4 13 -2',
  mordent: 'M 1 0 C 2.5 -4 4 -4 5.5 0 C 7 4 8.5 4 10 0 C 11.5 -4 12.5 -4 13.5 0 M 7 -5 L 7 5',
  turn: 'M 2 2 C 2 -4 6 -4 7 0 C 8 4 12 4 12 -2',
  // Alternative Noteheads (SMuFL compliant scaled for centered pitch)
  noteheadDiamondBlack: 'M 0 -4.5 L 6.5 0 L 0 4.5 L -6.5 0 Z',
  noteheadDiamondHalf: 'M 0 -4.5 L 6.5 0 L 0 4.5 L -6.5 0 Z',
  noteheadXBlack: 'M -4.5 -4.5 L 4.5 4.5 M 4.5 -4.5 L -4.5 4.5',
  noteheadXHalf: 'M -4.5 -4.5 L 4.5 4.5 M 4.5 -4.5 L -4.5 4.5',
  noteheadCircleX: 'M -4 -4 L 4 4 M 4 -4 L -4 4',
  noteheadTriangle: 'M 0 -5 L 5.8 4.2 L -5.8 4.2 Z',
  noteheadSlash: 'M -5.5 4.5 L 1.5 -4.5 L 5.5 -4.5 L -1.5 4.5 Z',
  noteheadSquare: 'M -5 -4 L 5 -4 L 5 4 L -5 4 Z',
  // Chant arrowhead / chevron glyphs
  noteheadChantBlack: 'M -5.5 4.5 L 0 -5 L 5.5 4.5 L 0 1.5 Z',
  noteheadChantHalf: 'M -5.5 4.5 L 0 -5 L 5.5 4.5 L 0 1.5 Z',
};

export const REST_GLYPHS: Record<number, string> = {
  4: MUSIC_GLYPHS.quarterRest,
  8: MUSIC_GLYPHS.eighthRest,
  16: MUSIC_GLYPHS.sixteenthRest,
  32: MUSIC_GLYPHS.thirtySecondRest,
  64: MUSIC_GLYPHS.sixtyFourthRest,
  128: MUSIC_GLYPHS.oneHundredTwentyEighthRest,
  256: MUSIC_GLYPHS.twoHundredFiftySixthRest,
};

export const SVG_GLYPHS = MUSIC_GLYPHS;

export const SMUFL_GLYPHS = {
  // Clefs
  trebleClef: '\uE050',
  bassClef: '\uE062',
  cClef: '\uE05C',
  // Noteheads
  noteheadWhole: '\uE0A2',
  noteheadHalf: '\uE0A3',
  noteheadBlack: '\uE0A4',
  // Accidentals
  flat: '\uE260',
  natural: '\uE261',
  sharp: '\uE262',
  doubleSharp: '\uE263',
  doubleFlat: '\uE264',
  // Time signatures
  timeSigCommon: '\uE08A',
  timeSigCut: '\uE08B',
  // Rests
  restWhole: '\uE4E3',
  restHalf: '\uE4E4',
  restQuarter: '\uE4E5',
  rest8th: '\uE4E6',
  rest16th: '\uE4E7',
  rest32nd: '\uE4E8',
  rest64th: '\uE4E9',
  rest128th: '\uE4EA',
  rest256th: '\uE4EB',
} as const;

export const SMUFL_REST_BY_DURATION: Record<number, string> = {
  1: SMUFL_GLYPHS.restWhole,
  2: SMUFL_GLYPHS.restHalf,
  4: SMUFL_GLYPHS.restQuarter,
  8: SMUFL_GLYPHS.rest8th,
  16: SMUFL_GLYPHS.rest16th,
  32: SMUFL_GLYPHS.rest32nd,
  64: SMUFL_GLYPHS.rest64th,
  128: SMUFL_GLYPHS.rest128th,
  256: SMUFL_GLYPHS.rest256th,
};

export function toSmuflTimeDigits(value: number): string {
  return String(value)
    .split('')
    .map((ch) => {
      const d = Number(ch);
      return Number.isInteger(d) && d >= 0 && d <= 9 ? String.fromCharCode(0xe080 + d) : ch;
    })
    .join('');
}

export const MUSIC_FONT_OPTIONS: Array<{
  id: import('../types/score').MusicNotationFont;
  label: string;
  description: string;
}> = [
  { id: 'bravura', label: 'Bravura', description: 'Standard classical engraving (Dorico / Steinberg SMuFL)' },
  { id: 'leland', label: 'Leland', description: 'Clean modern publishing engraving (MuseScore 4 SMuFL)' },
  { id: 'petaluma', label: 'Petaluma', description: 'Handwritten jazz & lead-sheet calligraphy (SMuFL)' },
  { id: 'classic', label: 'Classic Vector', description: 'Built-in offline geometric vector glyphs' },
];

export function getSmuflFontFamily(
  musicFont?: import('../types/score').MusicNotationFont
): string | null {
  if (musicFont === 'bravura') return 'Bravura, serif';
  if (musicFont === 'leland') return 'Leland, serif';
  if (musicFont === 'petaluma') return 'Petaluma, serif';
  return null;
}

