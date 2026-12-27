/**
 * Pure client-side MusicXML 4.0 (<score-partwise>) exporter for NoteationWeb.
 * Preserves metadata, multi-staff parts, clefs, keys, time signatures, pitches, chords,
 * durations, dots, tuplets, ties, slurs, articulations, ornaments, dynamics, tempos,
 * lyrics, chord symbols, repeats, and voltas.
 */

import {
  Score,
  ClefType,
  DurationValue,
  MusicElement,
  NoteElement,
  AccidentalType,
} from '../../types/score';
import { getKeySignatureAccidental } from '../../utils/pitchUtils';
import { getGeneralMidiProgram } from './midiExport';
import { sanitizeFilename, triggerBlobDownload } from './download';

const DIVISIONS = 480; // Divisible by 2, 3, 4, 5, 6, 8, 12, 16, 32

const STEP_NAMES = ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const;

const CLEF_BASE: Record<ClefType, { baseDiatonic: number; baseOctave: number; sign: string; line: number }> = {
  treble: { baseDiatonic: 6, baseOctave: 4, sign: 'G', line: 2 },
  bass: { baseDiatonic: 1, baseOctave: 3, sign: 'F', line: 4 },
  alto: { baseDiatonic: 0, baseOctave: 4, sign: 'C', line: 3 },
  tenor: { baseDiatonic: 5, baseOctave: 3, sign: 'C', line: 4 },
  percussion: { baseDiatonic: 6, baseOctave: 4, sign: 'percussion', line: 2 },
};

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function durationToMusicXmlType(dur: DurationValue): string {
  switch (dur) {
    case 1: return 'whole';
    case 2: return 'half';
    case 4: return 'quarter';
    case 8: return 'eighth';
    case 16: return '16th';
    case 32: return '32nd';
    case 64: return '64th';
    case 128: return '128th';
    case 256: return '256th';
  }
}

function computeXmlDuration(
  dur: DurationValue,
  dots: number,
  tuplet?: { actual: number; normal: number }
): number {
  let d = (4 / dur) * DIVISIONS;
  if (dots === 1) d *= 1.5;
  else if (dots === 2) d *= 1.75;
  if (tuplet && tuplet.actual > 0 && tuplet.normal > 0) {
    d *= tuplet.normal / tuplet.actual;
  }
  return Math.max(1, Math.round(d));
}

function resolvePitchXml(
  diatonicOffset: number,
  clef: ClefType,
  accidental: AccidentalType | undefined,
  keyFifths: number,
  measureAccidentals: Map<number, AccidentalType>
): { step: string; alter: number; octave: number; accidentalText?: string } {
  const base = CLEF_BASE[clef] ?? CLEF_BASE.treble;
  const totalDiatonic = base.baseDiatonic + diatonicOffset;
  const octaveShift = Math.floor(totalDiatonic / 7);
  const diatonicInOctave = ((totalDiatonic % 7) + 7) % 7;
  const octave = base.baseOctave + octaveShift;
  const step = STEP_NAMES[diatonicInOctave];

  const effectiveAcc = accidental ?? measureAccidentals.get(diatonicOffset);
  let alter = 0;
  let accidentalText: string | undefined;

  if (effectiveAcc === 'sharp') {
    alter = 1;
    if (accidental) accidentalText = 'sharp';
  } else if (effectiveAcc === 'double-sharp') {
    alter = 2;
    if (accidental) accidentalText = 'double-sharp';
  } else if (effectiveAcc === 'flat') {
    alter = -1;
    if (accidental) accidentalText = 'flat';
  } else if (effectiveAcc === 'double-flat') {
    alter = -2;
    if (accidental) accidentalText = 'flat-flat';
  } else if (effectiveAcc === 'natural') {
    alter = 0;
    if (accidental) accidentalText = 'natural';
  } else {
    const keyAcc = getKeySignatureAccidental(diatonicInOctave, keyFifths);
    if (keyAcc === 'sharp') alter = 1;
    else if (keyAcc === 'flat') alter = -1;
  }

  return { step, alter, octave, accidentalText };
}

function parseHarmonyXml(chordText: string): string | null {
  const trimmed = chordText.trim();
  const match = trimmed.match(/^([A-Ga-g])([#b]?)(.*)$/);
  if (!match) return null;
  const rootStep = match[1].toUpperCase();
  const rootAlter = match[2] === '#' ? 1 : match[2] === 'b' ? -1 : 0;
  const suffix = match[3].trim();

  let kind = 'major';
  if (/^m7b5|ø/i.test(suffix)) kind = 'half-diminished';
  else if (/^dim7|°7/i.test(suffix)) kind = 'diminished-seventh';
  else if (/^dim|°/i.test(suffix)) kind = 'diminished';
  else if (/^aug|\+/i.test(suffix)) kind = 'augmented';
  else if (/^maj7|M7|Δ/i.test(suffix)) kind = 'major-seventh';
  else if (/^m7|min7|-7/.test(suffix)) kind = 'minor-seventh';
  else if (/^m(?!aj)|min|-/.test(suffix)) kind = 'minor';
  else if (/^7/.test(suffix)) kind = 'dominant';
  else if (/^sus4/.test(suffix)) kind = 'suspended-fourth';
  else if (/^sus2/.test(suffix)) kind = 'suspended-second';

  const alterTag = rootAlter !== 0 ? `<root-alter>${rootAlter}</root-alter>` : '';
  return `      <harmony><root><root-step>${rootStep}</root-step>${alterTag}</root><kind text="${escapeXml(suffix)}">${kind}</kind></harmony>`;
}

export function serializeScoreToMusicXml(score: Score): string {
  const lines: string[] = [];
  lines.push('<?xml version="1.0" encoding="UTF-8"?>');
  lines.push(
    '<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">'
  );
  lines.push('<score-partwise version="4.0">');

  if (score.info?.title) {
    lines.push(`  <work><work-title>${escapeXml(score.info.title)}</work-title></work>`);
  }

  lines.push('  <identification>');
  if (score.info?.composer) {
    lines.push(`    <creator type="composer">${escapeXml(score.info.composer)}</creator>`);
  }
  if (score.info?.lyricist) {
    lines.push(`    <creator type="lyricist">${escapeXml(score.info.lyricist)}</creator>`);
  }
  if (score.info?.copyright) {
    lines.push(`    <rights>${escapeXml(score.info.copyright)}</rights>`);
  }
  lines.push('    <encoding><software>NoteationWeb</software></encoding>');
  lines.push('  </identification>');

  // Part list
  lines.push('  <part-list>');
  score.staves.forEach((staff, idx) => {
    const partId = `P${idx + 1}`;
    const isPerc =
      staff.initialClef === 'percussion' ||
      staff.instrument === 'drum-kit' ||
      staff.instrument === 'percussion';
    const midiCh = isPerc ? 10 : ((idx >= 9 ? idx + 2 : idx + 1) % 16) || 1;
    const midiProgram = getGeneralMidiProgram(staff.instrument) + 1; // MusicXML midi-program is 1-indexed
    lines.push(`    <score-part id="${partId}">`);
    lines.push(`      <part-name>${escapeXml(staff.name || `Staff ${idx + 1}`)}</part-name>`);
    lines.push(`      <score-instrument id="${partId}-I1"><instrument-name>${escapeXml(staff.instrument || 'piano')}</instrument-name></score-instrument>`);
    lines.push(`      <midi-instrument id="${partId}-I1"><midi-channel>${midiCh}</midi-channel><midi-program>${midiProgram}</midi-program><volume>${Math.round((staff.volume ?? 1) * 100)}</volume></midi-instrument>`);
    lines.push('    </score-part>');
  });
  lines.push('  </part-list>');

  // Parts
  score.staves.forEach((staff, staffIdx) => {
    const partId = `P${staffIdx + 1}`;
    lines.push(`  <part id="${partId}">`);

    // Split elements into measures by 'bar'
    const measures: { elements: MusicElement[]; endBarType?: string }[] = [];
    let currentElems: MusicElement[] = [];
    for (const el of staff.elements) {
      if (el.type === 'bar') {
        measures.push({ elements: currentElems, endBarType: el.barType });
        currentElems = [];
      } else {
        currentElems.push(el);
      }
    }
    if (currentElems.length > 0 || measures.length === 0) {
      measures.push({ elements: currentElems });
    }

    let currentClef: ClefType = staff.initialClef || 'treble';
    let currentKeyFifths = 0;
    let currentTimeNum = 4;
    let currentTimeDen = 4;
    let prevNoteTieOut = false;
    const activeSlurTargets = new Map<string, number>();
    let nextSlurNumber = 1;
    let activeVoltaText: string | null = null;

    measures.forEach((measure, mIdx) => {
      const mNum = mIdx + 1;
      lines.push(`    <measure number="${mNum}">`);

      const measureAccidentals = new Map<number, AccidentalType>();

      // Left barline (repeat-start or volta start)
      const voltaEl = measure.elements.find((e) => e.type === 'volta');
      if (voltaEl && voltaEl.type === 'volta') {
        activeVoltaText = voltaEl.endings.join(',');
        lines.push(`      <barline location="left"><ending number="${escapeXml(activeVoltaText)}" type="start"/></barline>`);
      }

      // First measure always emits initial attributes
      if (mIdx === 0) {
        for (const el of measure.elements) {
          if (el.type === 'key') currentKeyFifths = el.accidentalsCount;
          if (el.type === 'time') {
            currentTimeNum = el.numerator;
            currentTimeDen = el.denominator;
          }
          if (el.type === 'clef') currentClef = el.clefType;
          if (el.type === 'note' || el.type === 'rest') break;
        }
        const clefInfo = CLEF_BASE[currentClef] ?? CLEF_BASE.treble;
        lines.push('      <attributes>');
        lines.push(`        <divisions>${DIVISIONS}</divisions>`);
        lines.push(`        <key><fifths>${currentKeyFifths}</fifths></key>`);
        lines.push(`        <time><beats>${currentTimeNum}</beats><beat-type>${currentTimeDen}</beat-type></time>`);
        lines.push(`        <clef><sign>${clefInfo.sign}</sign><line>${clefInfo.line}</line></clef>`);
        lines.push('      </attributes>');

        if (staffIdx === 0 && score.info?.tempo) {
          lines.push(`      <direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${score.info.tempo}</per-minute></metronome></direction-type><sound tempo="${score.info.tempo}"/></direction>`);
        }
      }

      let seenRhythmInMeasure = false;

      for (const el of measure.elements) {
        if (el.type === 'clef') {
          currentClef = el.clefType;
          if (mIdx > 0 || seenRhythmInMeasure) {
            const clefInfo = CLEF_BASE[currentClef] ?? CLEF_BASE.treble;
            lines.push(`      <attributes><clef><sign>${clefInfo.sign}</sign><line>${clefInfo.line}</line></clef></attributes>`);
          }
        } else if (el.type === 'key') {
          currentKeyFifths = el.accidentalsCount;
          measureAccidentals.clear();
          if (mIdx > 0 || seenRhythmInMeasure) {
            lines.push(`      <attributes><key><fifths>${currentKeyFifths}</fifths></key></attributes>`);
          }
        } else if (el.type === 'time') {
          currentTimeNum = el.numerator;
          currentTimeDen = el.denominator;
          if (mIdx > 0 || seenRhythmInMeasure) {
            lines.push(`      <attributes><time><beats>${currentTimeNum}</beats><beat-type>${currentTimeDen}</beat-type></time></attributes>`);
          }
        } else if (el.type === 'tempo') {
          const beatUnit = durationToMusicXmlType((el.baseDuration || 4) as DurationValue);
          lines.push(
            `      <direction placement="above"><direction-type><metronome><beat-unit>${beatUnit}</beat-unit>${el.dotted ? '<beat-unit-dot/>' : ''}<per-minute>${el.bpm}</per-minute></metronome></direction-type><sound tempo="${el.bpm}"/></direction>`
          );
        } else if (el.type === 'dynamic') {
          lines.push(`      <direction placement="below"><direction-type><dynamics><${el.mark}/></dynamics></direction-type></direction>`);
        } else if (el.type === 'text') {
          if (el.category === 'chord') {
            const harmony = parseHarmonyXml(el.text);
            if (harmony) lines.push(harmony);
          } else {
            const placement = el.placement === 'below' ? 'below' : 'above';
            lines.push(`      <direction placement="${placement}"><direction-type><words>${escapeXml(el.text)}</words></direction-type></direction>`);
          }
        } else if (el.type === 'rest') {
          seenRhythmInMeasure = true;
          const xmlDur = computeXmlDuration(el.duration, el.dots, el.tuplet);
          lines.push('      <note>');
          lines.push('        <rest/>');
          lines.push(`        <duration>${xmlDur}</duration>`);
          lines.push(`        <type>${durationToMusicXmlType(el.duration)}</type>`);
          for (let d = 0; d < (el.dots || 0); d++) lines.push('        <dot/>');
          if (el.tuplet) {
            lines.push(`        <time-modification><actual-notes>${el.tuplet.actual}</actual-notes><normal-notes>${el.tuplet.normal}</normal-notes></time-modification>`);
          }
          if (el.fermata) {
            lines.push('        <notations><fermata/></notations>');
          }
          lines.push('      </note>');
        } else if (el.type === 'note') {
          seenRhythmInMeasure = true;
          const noteEl = el as NoteElement;
          const xmlDur = computeXmlDuration(noteEl.duration, noteEl.dots, noteEl.tuplet);
          const xmlType = durationToMusicXmlType(noteEl.duration);

          const tieStop = prevNoteTieOut;
          const tieStart = Boolean(noteEl.tieOut);
          prevNoteTieOut = tieStart;

          const slurStops: number[] = [];
          if (activeSlurTargets.has(noteEl.id)) {
            slurStops.push(activeSlurTargets.get(noteEl.id)!);
            activeSlurTargets.delete(noteEl.id);
          }
          let slurStartNum: number | null = null;
          if (noteEl.slur?.targetNoteId) {
            slurStartNum = nextSlurNumber;
            nextSlurNumber = (nextSlurNumber % 6) + 1;
            activeSlurTargets.set(noteEl.slur.targetNoteId, slurStartNum);
          }

          noteEl.pitches.forEach((pitch, pIdx) => {
            if (pitch.accidental) {
              measureAccidentals.set(pitch.diatonicOffset, pitch.accidental);
            }
            const resolved = resolvePitchXml(
              pitch.diatonicOffset,
              currentClef,
              pitch.accidental,
              currentKeyFifths,
              measureAccidentals
            );

            lines.push('      <note>');
            if (pIdx > 0) lines.push('        <chord/>');
            lines.push(
              `        <pitch><step>${resolved.step}</step>${resolved.alter !== 0 ? `<alter>${resolved.alter}</alter>` : ''}<octave>${resolved.octave}</octave></pitch>`
            );
            lines.push(`        <duration>${xmlDur}</duration>`);
            if (tieStop) lines.push('        <tie type="stop"/>');
            if (tieStart) lines.push('        <tie type="start"/>');
            lines.push(`        <type>${xmlType}</type>`);
            for (let d = 0; d < (noteEl.dots || 0); d++) lines.push('        <dot/>');
            if (resolved.accidentalText) {
              lines.push(`        <accidental>${resolved.accidentalText}</accidental>`);
            }
            if (noteEl.tuplet) {
              lines.push(`        <time-modification><actual-notes>${noteEl.tuplet.actual}</actual-notes><normal-notes>${noteEl.tuplet.normal}</normal-notes></time-modification>`);
            }
            if (noteEl.stemDirection && noteEl.stemDirection !== 'auto') {
              lines.push(`        <stem>${noteEl.stemDirection}</stem>`);
            }

            // Notations on primary pitch of chord
            if (pIdx === 0) {
              const notationTags: string[] = [];
              if (tieStop) notationTags.push('<tied type="stop"/>');
              if (tieStart) notationTags.push('<tied type="start"/>');
              for (const sNum of slurStops) notationTags.push(`<slur type="stop" number="${sNum}"/>`);
              if (slurStartNum !== null) {
                const placementAttr =
                  noteEl.slur?.direction && noteEl.slur.direction !== 'auto'
                    ? ` placement="${noteEl.slur.direction}"`
                    : '';
                notationTags.push(`<slur type="start" number="${slurStartNum}"${placementAttr}/>`);
              }

              const articulations: string[] = [];
              if (noteEl.staccato) articulations.push('<staccato/>');
              if (noteEl.tenuto) articulations.push('<tenuto/>');
              if (noteEl.accent) articulations.push('<accent/>');
              if (noteEl.marcato) articulations.push('<strong-accent/>');
              if (noteEl.staccatissimo) articulations.push('<staccatissimo/>');
              if (articulations.length > 0) {
                notationTags.push(`<articulations>${articulations.join('')}</articulations>`);
              }

              if (noteEl.ornament === 'trill') notationTags.push('<ornaments><trill-mark/></ornaments>');
              else if (noteEl.ornament === 'mordent') notationTags.push('<ornaments><mordent/></ornaments>');
              else if (noteEl.ornament === 'turn') notationTags.push('<ornaments><turn/></ornaments>');

              if (noteEl.fermata) notationTags.push('<fermata/>');

              if (notationTags.length > 0) {
                lines.push(`        <notations>${notationTags.join('')}</notations>`);
              }

              // Lyrics (supports multi-verse `lyrics` map or legacy `lyric`)
              const lyricEntries: [number, string][] = noteEl.lyrics
                ? Object.entries(noteEl.lyrics)
                    .map(([k, v]) => [Number(k), v] as [number, string])
                    .filter(([, v]) => v.trim().length > 0)
                    .sort((a, b) => a[0] - b[0])
                : noteEl.lyric && noteEl.lyric.trim().length > 0
                ? [[0, noteEl.lyric]]
                : [];

              for (const [vIdx, rawText] of lyricEntries) {
                const trimmed = rawText.trim();
                const endsHyphen = trimmed.endsWith('-');
                const startsHyphen = trimmed.startsWith('-');
                const cleanText = trimmed.replace(/^-+|-+$/g, '');
                const syllabic =
                  startsHyphen && endsHyphen
                    ? 'middle'
                    : endsHyphen
                    ? 'begin'
                    : startsHyphen
                    ? 'end'
                    : 'single';
                lines.push(
                  `        <lyric number="${vIdx + 1}"><syllabic>${syllabic}</syllabic><text>${escapeXml(cleanText)}</text></lyric>`
                );
              }
            }

            lines.push('      </note>');
          });
        }
      }

      // Right barline
      if (measure.endBarType && measure.endBarType !== 'single') {
        const barParts: string[] = [];
        if (measure.endBarType === 'final') {
          barParts.push('<bar-style>light-heavy</bar-style>');
        } else if (measure.endBarType === 'double') {
          barParts.push('<bar-style>light-light</bar-style>');
        } else if (measure.endBarType === 'repeat-end' || measure.endBarType === 'repeat-both') {
          barParts.push('<bar-style>light-heavy</bar-style>');
          barParts.push('<repeat direction="backward"/>');
        }
        if (activeVoltaText) {
          barParts.push(`<ending number="${escapeXml(activeVoltaText)}" type="stop"/>`);
          activeVoltaText = null;
        }
        if (barParts.length > 0) {
          lines.push(`      <barline location="right">${barParts.join('')}</barline>`);
        }
      }

      lines.push('    </measure>');
    });

    lines.push('  </part>');
  });

  lines.push('</score-partwise>');
  return lines.join('\n');
}

export function exportScoreToMusicXml(score: Score): void {
  const xml = serializeScoreToMusicXml(score);
  const blob = new Blob([xml], { type: 'application/vnd.recordare.musicxml+xml;charset=utf-8' });
  const filename = `${sanitizeFilename(score.info?.title, 'Score')}.musicxml`;
  triggerBlobDownload(blob, filename);
}
