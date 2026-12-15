import { SplendidGrandPiano, Sampler, Soundfont, CacheStorage, HttpStorage } from 'smplr';
import { InstrumentType } from '../../types/score';

interface PlayableSampler {
  load: Promise<unknown>;
  start: (note: {
    note: number;
    velocity?: number;
    duration?: number;
    time?: number;
  }) => unknown;
  stop: () => void;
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
  for (const n of notes) {
    out[n] = `${base}/${folder}/${n}.mp3`;
  }
  return out;
}

function buildToneJsBuffers(folder: string, map: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [note, file] of Object.entries(map)) {
    out[note] = `${TONEJS_SAMPLES_BASE}/${folder}/${file}.mp3`;
  }
  return out;
}

/**
 * Genuine studio-recorded orchestral multi-samples.
 * Solo Violin uses bundled local CC0 VSCO-2 CE Arco Vibrato (forte) recordings in public/samples/violin/
 * for instant offline loading, authentic bowed-string vibrato timbre, and 0ms on-beat attack.
 */
const STUDIO_ORCHESTRAL_SAMPLES: Partial<
  Record<
    InstrumentType,
    {
      buffers: Record<string, string>;
      decayTime: number;
      lpfCutoffHz?: number;
      volume: number;
      trimThreshold: number;
      bowedStringEq?: 'violin' | 'viola' | 'cello';
    }
  >
> = {
  violin: {
    buffers: buildLocalBuffers('violin', [
      'G3',
      'A3',
      'C4',
      'E4',
      'G4',
      'A4',
      'C5',
      'E5',
      'G5',
      'A5',
      'C6',
      'E6',
      'G6',
      'A6',
      'C7',
    ]),
    decayTime: 0.22,
    volume: 118,
    trimThreshold: 0.025,
    bowedStringEq: 'violin',
  },
  viola: {
    buffers: buildLocalBuffers('violin', ['G3', 'A3', 'C4', 'E4', 'G4', 'A4', 'C5', 'E5', 'G5', 'A5']),
    decayTime: 0.24,
    volume: 114,
    trimThreshold: 0.025,
    bowedStringEq: 'viola',
  },
  cello: {
    buffers: buildToneJsBuffers('cello', {
      F2: 'F2',
      G2: 'G2',
      'G#2': 'Gs2',
      A2: 'A2',
      C3: 'C3',
      E3: 'E3',
      F3: 'F3',
      G3: 'G3',
      A3: 'A3',
      C4: 'C4',
      E4: 'E4',
      G4: 'G4',
      A4: 'A4',
    }),
    decayTime: 0.28,
    volume: 118,
    trimThreshold: 0.04,
    bowedStringEq: 'cello',
  },
  flute: {
    buffers: buildToneJsBuffers('flute', {
      C4: 'C4',
      E4: 'E4',
      A4: 'A4',
      C5: 'C5',
      E5: 'E5',
      A5: 'A5',
      C6: 'C6',
      E6: 'E6',
      A6: 'A6',
      C7: 'C7',
    }),
    decayTime: 0.2,
    lpfCutoffHz: 7500,
    volume: 112,
    trimThreshold: 0.03,
  },
  piccolo: {
    buffers: buildToneJsBuffers('flute', {
      C5: 'C5',
      E5: 'E5',
      A5: 'A5',
      C6: 'C6',
      E6: 'E6',
      A6: 'A6',
      C7: 'C7',
    }),
    decayTime: 0.16,
    lpfCutoffHz: 9000,
    volume: 108,
    trimThreshold: 0.03,
  },
  trumpet: {
    buffers: buildToneJsBuffers('trumpet', {
      F3: 'F3',
      A3: 'A3',
      C4: 'C4',
      'D#4': 'Ds4',
      F4: 'F4',
      G4: 'G4',
      'A#4': 'As4',
      D5: 'D5',
      F5: 'F5',
      A5: 'A5',
      C6: 'C6',
    }),
    decayTime: 0.2,
    volume: 110,
    trimThreshold: 0.035,
  },
  tuba: {
    buffers: buildToneJsBuffers('tuba', {
      F1: 'F1',
      'A#1': 'As1',
      F2: 'F2',
      'A#2': 'As2',
      D3: 'D3',
      F3: 'F3',
      'A#3': 'As3',
      D4: 'D4',
    }),
    decayTime: 0.25,
    lpfCutoffHz: 3500,
    volume: 118,
    trimThreshold: 0.03,
  },
  harp: {
    buffers: buildToneJsBuffers('harp', {
      G1: 'G1',
      D2: 'D2',
      F2: 'F2',
      E3: 'E3',
      D4: 'D4',
      F4: 'F4',
      C5: 'C5',
      E5: 'E5',
      D6: 'D6',
      F6: 'F6',
      D7: 'D7',
    }),
    decayTime: 0.65,
    volume: 116,
    trimThreshold: 0.015,
  },
  'pipe-organ': {
    buffers: buildToneJsBuffers('organ', {
      'D#2': 'Ds2',
      'F#2': 'Fs2',
      C3: 'C3',
      'D#3': 'Ds3',
      'F#3': 'Fs3',
      C4: 'C4',
      'D#4': 'Ds4',
      'F#4': 'Fs4',
      C5: 'C5',
      C6: 'C6',
    }),
    decayTime: 0.3,
    volume: 110,
    trimThreshold: 0.025,
  },
};

const SOUNDFONT_INSTRUMENT_MAP: Partial<Record<InstrumentType, { name: string; loop: boolean }>> = {
  bagpipe: { name: 'bagpipe', loop: true },
  timpani: { name: 'timpani', loop: false },
  xylophone: { name: 'xylophone', loop: false },
  vibraphone: { name: 'vibraphone', loop: false },
  glockenspiel: { name: 'glockenspiel', loop: false },
};

const loadedSamplers = new Map<string, PlayableSampler>();
const loadingSamplers = new Map<string, Promise<PlayableSampler | null>>();
const failedSamplers = new Set<string>();
let boundAudioCtx: AudioContext | null = null;

function canUseNetworkSampler(ctx: AudioContext): boolean {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return false;
  if (typeof ctx.decodeAudioData !== 'function') return false;
  // Never hit external CDNs inside Vitest / jsdom / happy-dom test runners
  const userAgent = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  if (/jsdom|happy-dom/i.test(userAgent)) return false;
  if (typeof import.meta !== 'undefined' && (import.meta as unknown as { env?: { MODE?: string } }).env?.MODE === 'test') {
    return false;
  }
  return true;
}

function getSampleStorage() {
  try {
    if (typeof caches !== 'undefined') {
      return CacheStorage('note-ation-studio-samples-v4');
    }
  } catch {
    // Fallback to HTTP storage in private browsing / restricted origins
  }
  return HttpStorage;
}

/**
 * Trims leading silence and slow pre-attack ramp from a decoded AudioBuffer so
 * orchestral samples speak right on the beat with zero latency relative to Piano.
 */
function trimLeadingSilence(
  ctx: AudioContext,
  buffer: AudioBuffer,
  threshold: number
): AudioBuffer {
  const numChannels = buffer.numberOfChannels;
  const length = buffer.length;
  const sampleRate = buffer.sampleRate;

  // Find peak amplitude so threshold scales cleanly with quieter/louder recordings
  let peak = 0;
  for (let ch = 0; ch < numChannels; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < length; i += 4) {
      const a = Math.abs(data[i]);
      if (a > peak) peak = a;
    }
  }
  if (peak < 1e-4) return buffer;

  const effectiveThreshold = peak * threshold;
  let firstActive = 0;
  outer: for (let i = 0; i < length; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      if (Math.abs(buffer.getChannelData(ch)[i]) >= effectiveThreshold) {
        firstActive = i;
        break outer;
      }
    }
  }

  // Keep a tiny 6ms lead-in and apply a smooth 6ms micro-fade-in to prevent clicks
  const leadInSamples = Math.floor(sampleRate * 0.006);
  const startIdx = Math.max(0, firstActive - leadInSamples);
  if (startIdx <= 64 || startIdx >= length - Math.floor(sampleRate * 0.1)) {
    return buffer;
  }

  const newLength = length - startIdx;
  const trimmed = ctx.createBuffer(numChannels, newLength, sampleRate);
  const fadeSamples = Math.min(leadInSamples, newLength);

  for (let ch = 0; ch < numChannels; ch++) {
    const src = buffer.getChannelData(ch);
    const dst = trimmed.getChannelData(ch);
    for (let i = 0; i < newLength; i++) {
      let s = src[startIdx + i];
      if (i < fadeSamples) {
        s *= i / fadeSamples;
      }
      dst[i] = s;
    }
  }
  return trimmed;
}

/**
 * Shapes solo violin / viola / cello with real wooden body resonance and singing
 * bowed-string rosin presence (~2.8kHz–7kHz) so violin sounds unmistakably like a
 * solo concert violin instead of a muffled flute.
 */
function createBowedStringBus(
  ctx: AudioContext,
  destination: AudioNode,
  kind: 'violin' | 'viola' | 'cello'
): AudioNode {
  if (typeof ctx.createBiquadFilter !== 'function') return destination;
  try {
    const body = ctx.createBiquadFilter();
    body.type = 'peaking';
    body.frequency.setValueAtTime(kind === 'cello' ? 220 : kind === 'viola' ? 360 : 520, ctx.currentTime);
    body.Q.setValueAtTime(1.3, ctx.currentTime);
    body.gain.setValueAtTime(kind === 'cello' ? 3.0 : 2.5, ctx.currentTime);

    const presence = ctx.createBiquadFilter();
    presence.type = 'peaking';
    presence.frequency.setValueAtTime(kind === 'cello' ? 1800 : kind === 'viola' ? 2300 : 2900, ctx.currentTime);
    presence.Q.setValueAtTime(1.1, ctx.currentTime);
    presence.gain.setValueAtTime(kind === 'violin' ? 5.0 : 3.5, ctx.currentTime);

    const bowSheen = ctx.createBiquadFilter();
    bowSheen.type = 'highshelf';
    bowSheen.frequency.setValueAtTime(kind === 'cello' ? 4500 : 6200, ctx.currentTime);
    bowSheen.gain.setValueAtTime(kind === 'violin' ? 4.5 : 2.5, ctx.currentTime);

    body.connect(presence);
    presence.connect(bowSheen);
    bowSheen.connect(destination);
    return body;
  } catch {
    return destination;
  }
}

async function fetchAndTrimBuffers(
  ctx: AudioContext,
  urlMap: Record<string, string>,
  storage: { fetch: (url: string) => Promise<{ status: number; arrayBuffer: () => Promise<ArrayBuffer> }> },
  trimThreshold: number
): Promise<Record<string, AudioBuffer>> {
  const entries = Object.entries(urlMap);
  const decoded: Record<string, AudioBuffer> = {};
  await Promise.all(
    entries.map(async ([note, url]) => {
      const resp = await storage.fetch(url);
      if (resp.status >= 400) return;
      const arr = await resp.arrayBuffer();
      const rawBuf = await ctx.decodeAudioData(arr.slice(0));
      decoded[note] = trimLeadingSilence(ctx, rawBuf, trimThreshold);
    })
  );
  return decoded;
}

function normalizeSamplerKey(instrument: InstrumentType): string {
  if (instrument === 'piano' || instrument === 'grand-piano') return 'grand-piano';
  return instrument;
}

export function isSampledInstrumentSupported(instrument: InstrumentType): boolean {
  if (instrument === 'piano' || instrument === 'grand-piano') return true;
  return Boolean(STUDIO_ORCHESTRAL_SAMPLES[instrument] || SOUNDFONT_INSTRUMENT_MAP[instrument]);
}

export function ensureSamplerLoaded(
  ctx: AudioContext,
  instrument: InstrumentType,
  destination: AudioNode
): Promise<PlayableSampler | null> {
  if (!canUseNetworkSampler(ctx) || !isSampledInstrumentSupported(instrument)) {
    return Promise.resolve(null);
  }

  if (boundAudioCtx !== ctx) {
    loadedSamplers.clear();
    loadingSamplers.clear();
    failedSamplers.clear();
    boundAudioCtx = ctx;
  }

  const key = normalizeSamplerKey(instrument);
  const existing = loadedSamplers.get(key);
  if (existing) return Promise.resolve(existing);
  if (failedSamplers.has(key)) return Promise.resolve(null);

  const inFlight = loadingSamplers.get(key);
  if (inFlight) return inFlight;

  const storage = getSampleStorage();
  const promise = (async (): Promise<PlayableSampler | null> => {
    try {
      let instance: PlayableSampler;
      if (key === 'grand-piano') {
        instance = SplendidGrandPiano(ctx, {
          destination,
          storage,
          decayTime: 0.45,
          volume: 112,
        });
      } else if (STUDIO_ORCHESTRAL_SAMPLES[instrument]) {
        const cfg = STUDIO_ORCHESTRAL_SAMPLES[instrument]!;
        const trimmedBuffers = await fetchAndTrimBuffers(ctx, cfg.buffers, storage, cfg.trimThreshold);
        if (Object.keys(trimmedBuffers).length === 0) {
          throw new Error(`No samples decoded for ${instrument}`);
        }
        const targetDest = cfg.bowedStringEq
          ? createBowedStringBus(ctx, destination, cfg.bowedStringEq)
          : destination;
        instance = Sampler(ctx, {
          buffers: trimmedBuffers,
          decayTime: cfg.decayTime,
          lpfCutoffHz: cfg.lpfCutoffHz,
          destination: targetDest,
          volume: cfg.volume,
        });
      } else {
        const sf = SOUNDFONT_INSTRUMENT_MAP[instrument];
        if (!sf) return null;
        instance = Soundfont(ctx, {
          instrument: sf.name,
          kit: 'MusyngKite',
          loadLoopData: sf.loop,
          destination,
          storage,
          volume: 110,
        });
      }

      await instance.load;
      loadedSamplers.set(key, instance);
      return instance;
    } catch {
      failedSamplers.add(key);
      return null;
    } finally {
      loadingSamplers.delete(key);
    }
  })();

  loadingSamplers.set(key, promise);
  return promise;
}

export function preloadScoreInstruments(
  ctx: AudioContext | null,
  instruments: InstrumentType[],
  destination?: AudioNode
): Promise<void> {
  if (!ctx || !canUseNetworkSampler(ctx)) return Promise.resolve();
  const dest = destination || ctx.destination;
  const unique = Array.from(new Set(instruments));
  const promises = unique
    .filter((inst) => isSampledInstrumentSupported(inst))
    .map((inst) => ensureSamplerLoaded(ctx, inst, dest));
  return Promise.allSettled(promises).then(() => undefined);
}

export function tryPlaySampledNote(
  ctx: AudioContext,
  destination: AudioNode,
  midi: number,
  durationSec: number,
  instrument: InstrumentType,
  volume: number,
  options?: {
    isSlurred?: boolean;
    isTenuto?: boolean;
  }
): boolean {
  if (!canUseNetworkSampler(ctx) || !isSampledInstrumentSupported(instrument)) {
    return false;
  }

  if (boundAudioCtx !== ctx) {
    loadedSamplers.clear();
    loadingSamplers.clear();
    failedSamplers.clear();
    boundAudioCtx = ctx;
  }

  const key = normalizeSamplerKey(instrument);
  const sampler = loadedSamplers.get(key);
  if (!sampler) {
    // Trigger background download so subsequent notes use the real studio sample
    void ensureSamplerLoaded(ctx, instrument, destination);
    return false;
  }

  try {
    const velocity = Math.max(12, Math.min(127, Math.round(volume * 108)));
    const effectiveDuration = options?.isSlurred
      ? durationSec * 1.06
      : options?.isTenuto
      ? durationSec * 1.0
      : Math.max(0.1, durationSec * 0.96);

    sampler.start({
      note: Math.max(21, Math.min(108, Math.round(midi))),
      velocity,
      duration: effectiveDuration,
    });
    return true;
  } catch {
    return false;
  }
}

export function stopAllSampledNotes(): void {
  for (const sampler of loadedSamplers.values()) {
    try {
      sampler.stop();
    } catch {
      // Ignore stop errors
    }
  }
}

export function resetSamplersForTesting(): void {
  stopAllSampledNotes();
  loadedSamplers.clear();
  loadingSamplers.clear();
  failedSamplers.clear();
  boundAudioCtx = null;
}
