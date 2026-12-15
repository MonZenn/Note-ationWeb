import { SplendidGrandPiano, Soundfont, CacheStorage, HttpStorage } from 'smplr';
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

const SOUNDFONT_INSTRUMENT_MAP: Partial<Record<InstrumentType, { name: string; loop: boolean }>> = {
  violin: { name: 'violin', loop: true },
  viola: { name: 'viola', loop: true },
  cello: { name: 'cello', loop: true },
  flute: { name: 'flute', loop: true },
  piccolo: { name: 'piccolo', loop: true },
  harp: { name: 'orchestral_harp', loop: false },
  'pipe-organ': { name: 'church_organ', loop: true },
  bagpipe: { name: 'bagpipe', loop: true },
  trumpet: { name: 'trumpet', loop: true },
  tuba: { name: 'tuba', loop: true },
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
      return CacheStorage('note-ation-studio-samples-v1');
    }
  } catch {
    // Fallback to HTTP storage in private browsing / restricted origins
  }
  return HttpStorage;
}

function normalizeSamplerKey(instrument: InstrumentType): string {
  if (instrument === 'piano' || instrument === 'grand-piano') return 'grand-piano';
  return instrument;
}

export function isSampledInstrumentSupported(instrument: InstrumentType): boolean {
  if (instrument === 'piano' || instrument === 'grand-piano') return true;
  return Boolean(SOUNDFONT_INSTRUMENT_MAP[instrument]);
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
): void {
  if (!ctx || !canUseNetworkSampler(ctx)) return;
  const dest = destination || ctx.destination;
  const unique = Array.from(new Set(instruments));
  for (const inst of unique) {
    if (isSampledInstrumentSupported(inst)) {
      void ensureSamplerLoaded(ctx, inst, dest);
    }
  }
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
      ? durationSec * 1.04
      : options?.isTenuto
      ? durationSec * 0.98
      : Math.max(0.08, durationSec * 0.94);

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
