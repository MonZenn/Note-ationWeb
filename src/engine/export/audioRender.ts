/**
 * Faster-than-realtime offline Web Audio renderer for NoteationWeb scores.
 * Renders all PlaybackEvents through an OfflineAudioContext with warmth EQ,
 * concert-hall reverb, limiter, studio `smplr` samples (when online/cached),
 * and an automatic offline Web Audio synthesizer fallback.
 */

import { SplendidGrandPiano, Sampler, Soundfont, CacheStorage, HttpStorage } from 'smplr';
import { Score, InstrumentType } from '../../types/score';
import { generatePlaybackEvents, PlaybackEvent } from '../audio/playback';
import { midiToFrequency } from '../../utils/pitchUtils';

export interface AudioRenderOptions {
  sampleRate?: number;
  tailSec?: number;
  onProgress?: (progress: number, stage: string) => void;
  signal?: AbortSignal;
}

export interface RenderedScoreAudio {
  audioBuffer: AudioBuffer;
  events: PlaybackEvent[];
  durationSec: number;
}

interface OfflineSampler {
  load: Promise<unknown>;
  start: (note: {
    note: number;
    velocity?: number;
    duration?: number;
    time?: number;
    stopId?: string;
  }) => unknown;
}

/**
 * Synchronous scheduler for `smplr` on OfflineAudioContext.
 * `smplr`'s default Scheduler only dispatches notes within a 100ms lookahead of
 * `ctx.currentTime` (which stays 0 until `startRendering()`), dropping all later notes.
 * This scheduler dispatches every note immediately onto the offline audio graph.
 */
export function createImmediateOfflineScheduler(): {
  schedule: <T>(event: T, callback: (ev: T) => void) => () => void;
  stop: () => void;
} {
  return {
    schedule: <T>(event: T, callback: (ev: T) => void) => {
      callback(event);
      return () => {};
    },
    stop: () => {},
  };
}

const TONEJS_SAMPLES_BASE =
  'https://cdn.jsdelivr.net/gh/nbrosowsky/tonejs-instruments@master/samples';

function getLocalSamplesBase(): string {
  const base =
    typeof import.meta !== 'undefined' &&
    (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL
      ? (import.meta as unknown as { env: { BASE_URL: string } }).env.BASE_URL
      : '/';
  return `${base.endsWith('/') ? base : `${base}/`}samples`;
}

function buildLocalBuffers(folder: string, notes: string[]): Record<string, string> {
  const base = getLocalSamplesBase();
  const out: Record<string, string> = {};
  for (const n of notes) out[n] = `${base}/${folder}/${n}.mp3`;
  return out;
}

function buildToneJsBuffers(folder: string, map: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [note, file] of Object.entries(map)) {
    out[note] = `${TONEJS_SAMPLES_BASE}/${folder}/${file}.mp3`;
  }
  return out;
}

const OFFLINE_SAMPLE_CONFIGS: Partial<
  Record<InstrumentType, { buffers: Record<string, string>; decayTime: number; volume: number }>
> = {
  violin: {
    buffers: buildLocalBuffers('violin', [
      'G3', 'A3', 'C4', 'E4', 'G4', 'A4', 'C5', 'E5', 'G5', 'A5', 'C6', 'E6', 'G6', 'A6', 'C7',
    ]),
    decayTime: 0.22,
    volume: 127,
  },
  viola: {
    buffers: buildLocalBuffers('violin', ['G3', 'A3', 'C4', 'E4', 'G4', 'A4', 'C5', 'E5', 'G5', 'A5']),
    decayTime: 0.24,
    volume: 114,
  },
  cello: {
    buffers: buildToneJsBuffers('cello', {
      F2: 'F2', G2: 'G2', A2: 'A2', C3: 'C3', E3: 'E3', G3: 'G3', A3: 'A3', C4: 'C4', E4: 'E4', G4: 'G4', A4: 'A4',
    }),
    decayTime: 0.28,
    volume: 118,
  },
  flute: {
    buffers: buildToneJsBuffers('flute', {
      C4: 'C4', E4: 'E4', A4: 'A4', C5: 'C5', E5: 'E5', A5: 'A5', C6: 'C6', E6: 'E6',
    }),
    decayTime: 0.2,
    volume: 112,
  },
  trumpet: {
    buffers: buildToneJsBuffers('trumpet', {
      F3: 'F3', A3: 'A3', C4: 'C4', F4: 'F4', G4: 'G4', D5: 'D5', F5: 'F5', A5: 'A5', C6: 'C6',
    }),
    decayTime: 0.2,
    volume: 110,
  },
  harp: {
    buffers: buildToneJsBuffers('harp', {
      G1: 'G1', D2: 'D2', F2: 'F2', E3: 'E3', D4: 'D4', F4: 'F4', C5: 'C5', E5: 'E5', D6: 'D6',
    }),
    decayTime: 0.65,
    volume: 116,
  },
};

const OFFLINE_SOUNDFONT_MAP: Partial<Record<InstrumentType, { name: string; loop: boolean }>> = {
  bagpipe: { name: 'bagpipe', loop: true },
  timpani: { name: 'timpani', loop: false },
  xylophone: { name: 'xylophone', loop: false },
  vibraphone: { name: 'vibraphone', loop: false },
  glockenspiel: { name: 'glockenspiel', loop: false },
};

export function computeScoreAudioDurationSec(events: PlaybackEvent[], tailSec: number = 1.8): number {
  if (events.length === 0) return 0;
  let maxEnd = 0;
  for (const ev of events) {
    const end = ev.startTimeSec + Math.max(0.05, ev.durationSec);
    if (end > maxEnd) maxEnd = end;
  }
  return maxEnd + Math.max(0, tailSec);
}

function createOfflineMasterBus(ctx: BaseAudioContext): AudioNode {
  if (
    typeof ctx.createDynamicsCompressor !== 'function' ||
    typeof ctx.createConvolver !== 'function' ||
    typeof ctx.createBiquadFilter !== 'function' ||
    typeof ctx.createBuffer !== 'function'
  ) {
    return ctx.destination;
  }

  try {
    const inputGain = ctx.createGain();
    inputGain.gain.setValueAtTime(0.88, 0);

    const lowShelf = ctx.createBiquadFilter();
    lowShelf.type = 'lowshelf';
    lowShelf.frequency.setValueAtTime(220, 0);
    lowShelf.gain.setValueAtTime(1.8, 0);

    const highShelf = ctx.createBiquadFilter();
    highShelf.type = 'highshelf';
    highShelf.frequency.setValueAtTime(5800, 0);
    highShelf.gain.setValueAtTime(-3.2, 0);

    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.setValueAtTime(-8, 0);
    limiter.knee.setValueAtTime(14, 0);
    limiter.ratio.setValueAtTime(6, 0);
    limiter.attack.setValueAtTime(0.003, 0);
    limiter.release.setValueAtTime(0.22, 0);

    const dryGain = ctx.createGain();
    dryGain.gain.setValueAtTime(0.84, 0);

    const sampleRate = ctx.sampleRate || 44100;
    const irLength = Math.floor(sampleRate * 1.45);
    const irBuffer = ctx.createBuffer(2, irLength, sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const channelData = irBuffer.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < irLength; i++) {
        const t = i / irLength;
        const env = Math.pow(1 - t, 2.8);
        const white = Math.random() * 2 - 1;
        lp = lp * 0.65 + white * 0.35;
        channelData[i] = lp * env * 0.42;
      }
    }

    const convolver = ctx.createConvolver();
    convolver.buffer = irBuffer;

    const wetGain = ctx.createGain();
    wetGain.gain.setValueAtTime(0.2, 0);

    inputGain.connect(lowShelf);
    lowShelf.connect(highShelf);
    highShelf.connect(dryGain);
    dryGain.connect(limiter);

    highShelf.connect(convolver);
    convolver.connect(wetGain);
    wetGain.connect(limiter);

    limiter.connect(ctx.destination);
    return inputGain;
  } catch {
    return ctx.destination;
  }
}

function canLoadOfflineSamplers(ctx: BaseAudioContext): boolean {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return false;
  if (typeof ctx.decodeAudioData !== 'function') return false;
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  if (/jsdom|happy-dom/i.test(ua)) return false;
  if (typeof import.meta !== 'undefined' && (import.meta as unknown as { env?: { MODE?: string } }).env?.MODE === 'test') {
    return false;
  }
  return true;
}

async function loadOfflineSamplers(
  ctx: OfflineAudioContext,
  instruments: InstrumentType[],
  destination: AudioNode
): Promise<Map<string, OfflineSampler>> {
  const result = new Map<string, OfflineSampler>();
  if (!canLoadOfflineSamplers(ctx)) return result;

  const storage = (() => {
    try {
      if (typeof caches !== 'undefined') return CacheStorage('note-ation-studio-samples-v5');
    } catch {
      // Fallback to HTTP storage
    }
    return HttpStorage;
  })();

  const uniqueKeys = Array.from(
    new Set(instruments.map((i) => (i === 'piano' || i === 'grand-piano' ? 'grand-piano' : i)))
  );

  const offlineScheduler = createImmediateOfflineScheduler();

  await Promise.allSettled(
    uniqueKeys.map(async (key) => {
      try {
        let sampler: OfflineSampler | null = null;
        if (key === 'grand-piano') {
          sampler = SplendidGrandPiano(ctx as unknown as AudioContext, {
            destination,
            storage,
            decayTime: 0.45,
            volume: 112,
            scheduler: offlineScheduler,
            maxVoices: 0,
          } as Record<string, unknown>);
        } else if (OFFLINE_SAMPLE_CONFIGS[key as InstrumentType]) {
          const cfg = OFFLINE_SAMPLE_CONFIGS[key as InstrumentType]!;
          sampler = Sampler(ctx as unknown as AudioContext, {
            buffers: cfg.buffers,
            decayTime: cfg.decayTime,
            destination,
            storage,
            volume: cfg.volume,
            scheduler: offlineScheduler,
            maxVoices: 0,
          } as Record<string, unknown>);
        } else if (OFFLINE_SOUNDFONT_MAP[key as InstrumentType]) {
          const sf = OFFLINE_SOUNDFONT_MAP[key as InstrumentType]!;
          sampler = Soundfont(ctx as unknown as AudioContext, {
            instrument: sf.name,
            kit: 'MusyngKite',
            loadLoopData: sf.loop,
            destination,
            storage,
            volume: 110,
            scheduler: offlineScheduler,
            maxVoices: 0,
          } as Record<string, unknown>);
        }

        if (sampler) {
          await sampler.load;
          result.set(key, sampler);
        }
      } catch {
        // Gracefully fall back to offline synth for this instrument
      }
    })
  );

  return result;
}

function scheduleOfflineSynthNote(
  ctx: BaseAudioContext,
  destination: AudioNode,
  midi: number,
  startTime: number,
  durationSec: number,
  instrument: InstrumentType,
  volume: number,
  isSlurred: boolean
): void {
  const freq = midiToFrequency(midi);
  const vol = Math.max(0.05, Math.min(1, volume));
  const dur = Math.max(0.04, durationSec);

  const gain = ctx.createGain();
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';

  const osc1 = ctx.createOscillator();
  const osc2 = ctx.createOscillator();
  const g2 = ctx.createGain();

  const isString = instrument === 'violin' || instrument === 'viola' || instrument === 'cello';
  const isWind = instrument === 'flute' || instrument === 'piccolo';
  const isBrass = instrument === 'trumpet' || instrument === 'tuba';

  if (isString) {
    osc1.type = 'sawtooth';
    osc2.type = 'triangle';
    filter.frequency.setValueAtTime(instrument === 'cello' ? 950 : 2400, startTime);
    g2.gain.setValueAtTime(0.65, startTime);
  } else if (isWind) {
    osc1.type = 'sine';
    osc2.type = 'triangle';
    filter.frequency.setValueAtTime(3600, startTime);
    g2.gain.setValueAtTime(0.25, startTime);
  } else if (isBrass) {
    osc1.type = 'sawtooth';
    osc2.type = 'square';
    filter.frequency.setValueAtTime(instrument === 'tuba' ? 800 : 2200, startTime);
    g2.gain.setValueAtTime(0.2, startTime);
  } else {
    // Piano / Harp / Mallet default
    osc1.type = 'triangle';
    osc2.type = 'sine';
    filter.frequency.setValueAtTime(2200 + 1800 * vol, startTime);
    filter.frequency.exponentialRampToValueAtTime(1000, startTime + Math.min(0.4, dur));
    g2.gain.setValueAtTime(0.35, startTime);
  }

  osc1.frequency.setValueAtTime(freq, startTime);
  osc2.frequency.setValueAtTime(isString || isWind || isBrass ? freq : freq * 2, startTime);

  const attack = isString ? Math.min(0.05, dur * 0.2) : 0.008;
  const peak = (isString ? 0.2 : 0.24) * vol;
  const releaseTail = isSlurred ? 0.03 : 0.05;

  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.linearRampToValueAtTime(peak, startTime + attack);
  if (!isString && !isWind) {
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak * 0.45), startTime + Math.min(0.35, dur * 0.7));
  }
  gain.gain.setValueAtTime(Math.max(0.0001, peak * (isString || isWind ? 0.85 : 0.35)), startTime + dur);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + dur + releaseTail);

  osc1.connect(filter);
  osc2.connect(g2);
  g2.connect(filter);
  filter.connect(gain);
  gain.connect(destination);

  osc1.start(startTime);
  osc2.start(startTime);
  osc1.stop(startTime + dur + releaseTail + 0.02);
  osc2.stop(startTime + dur + releaseTail + 0.02);
}

let offlineNoteUid = 0;

function scheduleEventOffline(
  ctx: BaseAudioContext,
  destination: AudioNode,
  samplers: Map<string, OfflineSampler>,
  ev: PlaybackEvent
): void {
  const inst = (ev.instrument || 'piano') as InstrumentType;
  const samplerKey = inst === 'piano' || inst === 'grand-piano' ? 'grand-piano' : inst;
  const sampler = samplers.get(samplerKey);
  const vol = Math.max(0.05, Math.min(1, ev.volume ?? 0.8));
  const velocity = Math.max(18, Math.min(127, Math.round(vol * 116)));

  const playOne = (midi: number, startSec: number, durSec: number, vScale: number = 1) => {
    const clampedMidi = Math.max(21, Math.min(108, Math.round(midi)));
    const effectiveDur = ev.isSlurred ? durSec * 1.05 : Math.max(0.05, durSec * 0.96);
    if (sampler) {
      try {
        offlineNoteUid++;
        sampler.start({
          note: clampedMidi,
          velocity: Math.max(18, Math.min(127, Math.round(velocity * vScale))),
          duration: effectiveDur,
          time: startSec,
          stopId: `offline-${offlineNoteUid}`,
        });
        return;
      } catch {
        // Fall through to synth
      }
    }
    scheduleOfflineSynthNote(
      ctx,
      destination,
      clampedMidi,
      startSec,
      effectiveDur,
      inst,
      vol * vScale,
      Boolean(ev.isSlurred)
    );
  };

  ev.midiPitches.forEach((midi, idx) => {
    if (ev.isTrill) {
      const upper = ev.trillUpperMidis?.[idx] ?? midi + 2;
      const stepSec = Math.max(0.065, Math.min(0.09, ev.durationSec / 4));
      const steps = Math.max(2, Math.min(120, Math.floor(ev.durationSec / stepSec)));
      for (let s = 0; s < steps; s++) {
        const p = s % 2 === 1 ? upper : midi;
        const rem = Math.max(stepSec, ev.durationSec - s * stepSec);
        playOne(p, ev.startTimeSec + s * stepSec, s === steps - 1 ? rem : stepSec * 1.1, s === 0 ? 1 : 0.94);
      }
    } else if (ev.isMordent) {
      const graceSec = Math.min(0.065, ev.durationSec * 0.22);
      playOne(midi, ev.startTimeSec, graceSec * 1.1, 1);
      playOne(midi - 1, ev.startTimeSec + graceSec, graceSec * 1.1, 0.92);
      playOne(midi, ev.startTimeSec + graceSec * 2, Math.max(0.06, ev.durationSec - graceSec * 2), 1);
    } else if (ev.isTurn) {
      const segSec = Math.min(0.085, ev.durationSec / 4);
      playOne(midi + 2, ev.startTimeSec, segSec * 1.1, 1);
      playOne(midi, ev.startTimeSec + segSec, segSec * 1.1, 0.95);
      playOne(midi - 1, ev.startTimeSec + segSec * 2, segSec * 1.1, 0.92);
      playOne(midi, ev.startTimeSec + segSec * 3, Math.max(0.06, ev.durationSec - segSec * 3), 1);
    } else {
      playOne(midi, ev.startTimeSec, ev.durationSec, 1);
    }
  });
}

export async function renderScoreToAudioBuffer(
  score: Score,
  options: AudioRenderOptions = {}
): Promise<RenderedScoreAudio> {
  const { sampleRate = 44100, tailSec = 1.8, onProgress, signal } = options;

  if (signal?.aborted) {
    throw new DOMException('Export cancelled', 'AbortError');
  }

  const events = generatePlaybackEvents(score);
  if (events.length === 0) {
    throw new Error('Cannot render audio: score has no playable notes.');
  }

  const durationSec = computeScoreAudioDurationSec(events, tailSec);
  const totalFrames = Math.max(1, Math.ceil(durationSec * sampleRate));

  const OfflineCtx =
    typeof OfflineAudioContext !== 'undefined'
      ? OfflineAudioContext
      : (typeof window !== 'undefined'
          ? (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext
          : undefined);

  if (!OfflineCtx) {
    throw new Error('OfflineAudioContext is not supported in this browser.');
  }

  onProgress?.(0.05, 'Loading studio instruments…');
  const offlineCtx = new OfflineCtx(2, totalFrames, sampleRate);
  const masterBus = createOfflineMasterBus(offlineCtx);

  const instruments = Array.from(
    new Set(
      events
        .map((e) => e.instrument || 'piano')
        .filter((i): i is InstrumentType => Boolean(i))
    )
  );
  const samplers = await loadOfflineSamplers(offlineCtx, instruments, masterBus);

  if (signal?.aborted) {
    throw new DOMException('Export cancelled', 'AbortError');
  }

  onProgress?.(0.35, 'Scheduling score events…');
  for (const ev of events) {
    scheduleEventOffline(offlineCtx, masterBus, samplers, ev);
  }

  onProgress?.(0.55, 'Rendering audio…');
  const audioBuffer = await offlineCtx.startRendering();

  if (signal?.aborted) {
    throw new DOMException('Export cancelled', 'AbortError');
  }

  onProgress?.(1.0, 'Audio rendered');
  return { audioBuffer, events, durationSec };
}
