/**
 * Pure client-side Standard MIDI File (Format 1, 480 PPQ) serializer for NoteationWeb.
 * Uses `generatePlaybackEvents(score)` so repeats, voltas, D.S./D.C., dynamics,
 * ties, ornaments, and ottavas match live playback 1-to-1.
 */

import { Score, InstrumentType, TimeSignatureElement, KeySignatureElement } from '../../types/score';
import { generatePlaybackEvents, PlaybackEvent } from '../audio/playback';
import { sanitizeFilename, triggerBlobDownload } from './download';

const TICKS_PER_QUARTER = 480;

const GM_PROGRAM_MAP: Record<InstrumentType, number> = {
  piano: 0,
  'grand-piano': 0,
  violin: 40,
  viola: 41,
  cello: 42,
  flute: 73,
  piccolo: 72,
  harp: 46,
  'pipe-organ': 19,
  bagpipe: 109,
  trumpet: 56,
  tuba: 58,
  'drum-kit': 0,
  percussion: 0,
  timpani: 47,
  xylophone: 13,
  vibraphone: 11,
  glockenspiel: 9,
};

export function getGeneralMidiProgram(instrument?: InstrumentType): number {
  if (!instrument) return 0;
  return GM_PROGRAM_MAP[instrument] ?? 0;
}

export function encodeVariableLengthQuantity(value: number): number[] {
  let v = Math.max(0, Math.floor(value));
  const bytes: number[] = [v & 0x7f];
  v >>>= 7;
  while (v > 0) {
    bytes.unshift((v & 0x7f) | 0x80);
    v >>>= 7;
  }
  return bytes;
}

function writeUint16BE(val: number): number[] {
  return [(val >>> 8) & 0xff, val & 0xff];
}

function writeUint32BE(val: number): number[] {
  return [(val >>> 24) & 0xff, (val >>> 16) & 0xff, (val >>> 8) & 0xff, val & 0xff];
}

function encodeAscii(str: string): number[] {
  const bytes: number[] = [];
  for (let i = 0; i < str.length; i++) {
    bytes.push(str.charCodeAt(i) & 0x7f);
  }
  return bytes;
}

function wrapChunk(tag: string, data: number[]): number[] {
  return [...encodeAscii(tag), ...writeUint32BE(data.length), ...data];
}

interface RawMidiEvent {
  tick: number;
  order: number; // Lower runs first at identical ticks (0=meta, 1=noteOff, 2=program, 3=noteOn)
  bytes: number[];
}

function buildTrackBytes(events: RawMidiEvent[]): number[] {
  const sorted = [...events].sort((a, b) => a.tick - b.tick || a.order - b.order);
  const out: number[] = [];
  let lastTick = 0;
  for (const ev of sorted) {
    const delta = Math.max(0, ev.tick - lastTick);
    lastTick = ev.tick;
    out.push(...encodeVariableLengthQuantity(delta), ...ev.bytes);
  }
  // End of Track meta-event
  out.push(0x00, 0xff, 0x2f, 0x00);
  return wrapChunk('MTrk', out);
}

function buildMetaText(type: number, text: string): number[] {
  const encoded = Array.from(new TextEncoder().encode(text));
  return [0xff, type, ...encodeVariableLengthQuantity(encoded.length), ...encoded];
}

export function encodeScoreToMidi(score: Score): Uint8Array {
  const baseBpm = score.info && score.info.tempo > 0 ? score.info.tempo : 120;
  const baseMicrosPerQuarter = Math.round(60_000_000 / baseBpm);
  const secToTick = (sec: number): number => Math.max(0, Math.round((sec * baseBpm / 60) * TICKS_PER_QUARTER));

  // Track 0: Conductor track (Title, Tempo, Initial Time Signature, Initial Key Signature)
  const conductorEvents: RawMidiEvent[] = [];
  if (score.info?.title) {
    conductorEvents.push({ tick: 0, order: 0, bytes: buildMetaText(0x03, score.info.title) });
  }

  // Set Tempo (FF 51 03 tt tt tt)
  conductorEvents.push({
    tick: 0,
    order: 0,
    bytes: [
      0xff,
      0x51,
      0x03,
      (baseMicrosPerQuarter >>> 16) & 0xff,
      (baseMicrosPerQuarter >>> 8) & 0xff,
      baseMicrosPerQuarter & 0xff,
    ],
  });

  // Initial Time Signature from first staff containing one (default 4/4)
  let timeNum = 4;
  let timeDen = 4;
  for (const staff of score.staves) {
    const timeEl = staff.elements.find((e): e is TimeSignatureElement => e.type === 'time');
    if (timeEl) {
      timeNum = Math.max(1, timeEl.numerator);
      timeDen = Math.max(1, timeEl.denominator);
      break;
    }
  }
  const denPower = Math.max(0, Math.round(Math.log2(timeDen)));
  conductorEvents.push({
    tick: 0,
    order: 0,
    bytes: [0xff, 0x58, 0x04, timeNum & 0xff, denPower & 0xff, 24, 8],
  });

  // Initial Key Signature from first staff containing one (default C major = 0)
  let keyFifths = 0;
  for (const staff of score.staves) {
    const keyEl = staff.elements.find((e): e is KeySignatureElement => e.type === 'key');
    if (keyEl) {
      keyFifths = Math.max(-7, Math.min(7, keyEl.accidentalsCount));
      break;
    }
  }
  conductorEvents.push({
    tick: 0,
    order: 0,
    bytes: [0xff, 0x59, 0x02, keyFifths & 0xff, 0x00],
  });

  // Group PlaybackEvents by staffIndex
  const playbackEvents = generatePlaybackEvents(score);
  const eventsByStaff = new Map<number, PlaybackEvent[]>();
  for (const ev of playbackEvents) {
    if (ev.isChordSymbol) continue; // Keep MIDI tracks clean to written staff notes
    const list = eventsByStaff.get(ev.staffIndex) ?? [];
    list.push(ev);
    eventsByStaff.set(ev.staffIndex, list);
  }

  const tracks: number[][] = [buildTrackBytes(conductorEvents)];
  let nextMelodicChannel = 0;

  score.staves.forEach((staff, staffIndex) => {
    if (staff.muted) return;

    const isPercussion =
      staff.initialClef === 'percussion' ||
      staff.instrument === 'drum-kit' ||
      staff.instrument === 'percussion';

    let channel: number;
    if (isPercussion) {
      channel = 9; // MIDI Channel 10 (0-indexed 9)
    } else {
      if (nextMelodicChannel === 9) nextMelodicChannel++;
      channel = nextMelodicChannel % 16;
      nextMelodicChannel++;
      if (nextMelodicChannel === 9) nextMelodicChannel++;
    }

    const trackEvents: RawMidiEvent[] = [];
    trackEvents.push({ tick: 0, order: 0, bytes: buildMetaText(0x03, staff.name || `Staff ${staffIndex + 1}`) });

    if (!isPercussion) {
      const program = getGeneralMidiProgram(staff.instrument);
      trackEvents.push({ tick: 0, order: 2, bytes: [0xc0 | channel, program & 0x7f] });
    }

    // Channel volume (CC 7)
    const staffVolCc = Math.max(0, Math.min(127, Math.round((staff.volume ?? 1.0) * 127)));
    trackEvents.push({ tick: 0, order: 2, bytes: [0xb0 | channel, 7, staffVolCc] });

    const staffPlayback = eventsByStaff.get(staffIndex) ?? [];
    for (const ev of staffPlayback) {
      const startTick = secToTick(ev.startTimeSec);
      const endTick = Math.max(startTick + 1, secToTick(ev.startTimeSec + ev.durationSec));
      const velocity = Math.max(20, Math.min(127, Math.round((ev.volume ?? 0.8) * 116)));

      for (const rawMidi of ev.midiPitches) {
        const midi = Math.max(0, Math.min(127, Math.round(rawMidi)));
        trackEvents.push({ tick: startTick, order: 3, bytes: [0x90 | channel, midi, velocity] });
        trackEvents.push({ tick: endTick, order: 1, bytes: [0x80 | channel, midi, 0] });
      }
    }

    tracks.push(buildTrackBytes(trackEvents));
  });

  const headerData = [
    ...writeUint16BE(1), // Format 1 (multi-track)
    ...writeUint16BE(tracks.length),
    ...writeUint16BE(TICKS_PER_QUARTER),
  ];
  const headerChunk = wrapChunk('MThd', headerData);

  const totalLen = headerChunk.length + tracks.reduce((sum, t) => sum + t.length, 0);
  const out = new Uint8Array(totalLen);
  let offset = 0;
  out.set(headerChunk, offset);
  offset += headerChunk.length;
  for (const t of tracks) {
    out.set(t, offset);
    offset += t.length;
  }
  return out;
}

export function exportScoreToMidi(score: Score): void {
  const midiBytes = encodeScoreToMidi(score);
  const blob = new Blob([midiBytes.buffer as ArrayBuffer], { type: 'audio/midi' });
  const filename = `${sanitizeFilename(score.info?.title, 'Score')}.mid`;
  triggerBlobDownload(blob, filename);
}
