import { ClefType, AccidentalType, InstrumentType, NoteheadType } from '../../types/score';
import { diatonicOffsetToMidi, midiToFrequency } from '../../utils/pitchUtils';
import {
  preloadScoreInstruments,
  tryPlaySampledNote,
  stopAllSampledNotes,
  resetSamplersForTesting,
} from './sampler';

let audioCtx: AudioContext | null = null;
let masterBusNode: AudioNode | null = null;

/**
 * Creates a cached Master Audio Bus with warmth EQ, procedural Stereo Concert Hall Reverb,
 * and a soft-knee DynamicsCompressorNode limiter to eliminate clipping and digital harshness.
 * Falls back transparently to ctx.destination in minimal/mock AudioContext environments.
 */
function getMasterBus(ctx: AudioContext): AudioNode {
  if (masterBusNode) return masterBusNode;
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
    inputGain.gain.setValueAtTime(0.88, ctx.currentTime);

    // Subtle acoustic warmth EQ: warm low-mid body + roll off digital harshness above 6kHz
    const lowShelf = ctx.createBiquadFilter();
    lowShelf.type = 'lowshelf';
    lowShelf.frequency.setValueAtTime(220, ctx.currentTime);
    lowShelf.gain.setValueAtTime(1.8, ctx.currentTime);

    const highShelf = ctx.createBiquadFilter();
    highShelf.type = 'highshelf';
    highShelf.frequency.setValueAtTime(5800, ctx.currentTime);
    highShelf.gain.setValueAtTime(-3.2, ctx.currentTime);

    // Master soft-knee limiter preventing clipping during dense chords/ensembles
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.setValueAtTime(-8, ctx.currentTime);
    limiter.knee.setValueAtTime(14, ctx.currentTime);
    limiter.ratio.setValueAtTime(6, ctx.currentTime);
    limiter.attack.setValueAtTime(0.003, ctx.currentTime);
    limiter.release.setValueAtTime(0.22, ctx.currentTime);

    // Dry bus
    const dryGain = ctx.createGain();
    dryGain.gain.setValueAtTime(0.84, ctx.currentTime);

    // Procedural Stereo Concert Hall Impulse Response (1.55s warm air-damped hall)
    const sampleRate = ctx.sampleRate || 44100;
    const irLength = Math.floor(sampleRate * 1.55);
    const irBuffer = ctx.createBuffer(2, irLength, sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const channelData = irBuffer.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < irLength; i++) {
        const t = i / irLength;
        const env = Math.pow(1 - t, 2.8);
        const white = Math.random() * 2 - 1;
        // Progressive high-frequency air absorption damping
        lp = lp * 0.65 + white * 0.35;
        channelData[i] = lp * env * 0.45;
      }
    }

    const convolver = ctx.createConvolver();
    convolver.buffer = irBuffer;

    const wetGain = ctx.createGain();
    wetGain.gain.setValueAtTime(0.22, ctx.currentTime);

    inputGain.connect(lowShelf);
    lowShelf.connect(highShelf);
    highShelf.connect(dryGain);
    dryGain.connect(limiter);

    highShelf.connect(convolver);
    convolver.connect(wetGain);
    wetGain.connect(limiter);

    limiter.connect(ctx.destination);
    masterBusNode = inputGain;
    return masterBusNode;
  } catch {
    return ctx.destination;
  }
}

export function getAudioContext(): AudioContext | null {
  try {
    if (typeof window === 'undefined') return null;
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

    if (!AudioContextClass) {
      audioCtx = null;
      return null;
    }

    if (!audioCtx) {
      audioCtx = new AudioContextClass();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume();
    }
    return audioCtx;
  } catch {
    return null;
  }
}

export function resetAudioContextForTesting(): void {
  stopAllGlissando();
  resetSamplersForTesting();
  audioCtx = null;
  masterBusNode = null;
}

export function preloadInstruments(instruments: InstrumentType[]): Promise<void> {
  try {
    const ctx = getAudioContext();
    if (!ctx) return Promise.resolve();
    return preloadScoreInstruments(ctx, instruments, getMasterBus(ctx));
  } catch {
    return Promise.resolve();
  }
}

export function stopAllAudio(): void {
  stopAllGlissando();
  stopAllSampledNotes();
}

/**
 * Synchronously unlocks the Web Audio AudioContext inside a direct user tap/click gesture.
 * Critical for iPadOS / iOS Safari & Standalone PWAs where AudioContext remains muted
 * if only resumed inside async setTimeout playback callbacks.
 */
export function unlockAudioContext(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      ctx.resume().catch(() => {});
    }
    if (typeof ctx.createBuffer === 'function' && typeof ctx.createBufferSource === 'function') {
      const buffer = ctx.createBuffer(1, 1, ctx.sampleRate || 44100);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.start(0);
    }
  } catch {
    // Ignore errors in headless/test environments
  }
}

function createNoiseTransient(
  ctx: AudioContext,
  durationSec: number,
  now: number,
  peakGain: number,
  bandpassFreq?: number,
  bandpassQ: number = 1.0,
  destNode?: AudioNode
): AudioBufferSourceNode | null {
  if (!ctx.createBuffer || !ctx.createBufferSource) return null;
  try {
    const sampleRate = ctx.sampleRate || 44100;
    const frameCount = Math.max(1, Math.floor(sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, frameCount, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frameCount; i++) {
      const decay = 1 - i / frameCount;
      data[i] = (Math.random() * 2 - 1) * decay;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const gainNode = ctx.createGain();
    gainNode.gain.setValueAtTime(peakGain, now);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    if (bandpassFreq && ctx.createBiquadFilter) {
      const filterNode = ctx.createBiquadFilter();
      filterNode.type = 'bandpass';
      filterNode.frequency.setValueAtTime(bandpassFreq, now);
      filterNode.Q.setValueAtTime(bandpassQ, now);
      source.connect(filterNode);
      filterNode.connect(gainNode);
    } else {
      source.connect(gainNode);
    }

    if (destNode) {
      gainNode.connect(destNode);
    }
    source.start(now);
    source.stop(now + durationSec);
    return source;
  } catch {
    return null;
  }
}

// Tracking last pitch played by instrument for continuous legato portamento transitions
const lastPitchByInstrument: Record<string, { midi: number; time: number }> = {};

let activeGlissandoTimeouts: ReturnType<typeof setTimeout>[] = [];

export function stopAllGlissando(): void {
  activeGlissandoTimeouts.forEach((t) => clearTimeout(t));
  activeGlissandoTimeouts = [];
}

export function resetLastPitchForTesting(): void {
  for (const key of Object.keys(lastPitchByInstrument)) {
    delete lastPitchByInstrument[key];
  }
}

export function playTone(
  midi: number,
  durationSec: number = 0.3,
  instrument?: InstrumentType | string,
  volume: number = 1.0,
  isSlurred: boolean = false,
  isSlurContinuation: boolean = false,
  isTrill: boolean = false,
  prevMidi?: number,
  glissandoTargetMidi?: number,
  glissandoStyle?: 'wavy' | 'straight',
  isMordent?: boolean,
  isTurn?: boolean,
  isTenuto?: boolean,
  notehead?: NoteheadType,
  trillUpperMidi?: number
): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const totalDurationSec = durationSec;
    const isGlissandoHead =
      glissandoTargetMidi !== undefined &&
      glissandoTargetMidi !== midi &&
      Math.abs(glissandoTargetMidi - midi) > 1;

    if (isGlissandoHead) {
      durationSec = Math.min(0.14, Math.max(0.06, totalDurationSec * 0.28));
    }

    const now = ctx.currentTime;
    const vol = Math.max(0, Math.min(1, volume));
    const inst = (instrument || 'piano') as InstrumentType;

    const effectivePrevMidi = prevMidi !== undefined
      ? prevMidi
      : (lastPitchByInstrument[inst] && (now - lastPitchByInstrument[inst].time < 1.0) ? lastPitchByInstrument[inst].midi : undefined);

    lastPitchByInstrument[inst] = { midi, time: now + totalDurationSec };

    const isStringInstrument = inst === 'violin' || inst === 'viola' || inst === 'cello';
    const isDiamondHarmonic = notehead === 'diamond' && isStringInstrument;

    // Prefer genuine studio-recorded acoustic instrument samples (SplendidGrandPiano / VSCO-2 Solo Violin / Orchestra)
    // including ornaments (trills, mordents, turns) so trills never fall back to synthetic flute-like oscillators.
    if (!isGlissandoHead && !isDiamondHarmonic) {
      const bus = getMasterBus(ctx);
      if (isTrill) {
        const upperMidi = trillUpperMidi ?? (midi + 2);
        const stepSec = Math.max(0.065, Math.min(0.09, durationSec / 4));
        const steps = Math.max(2, Math.min(120, Math.floor(durationSec / stepSec)));
        if (tryPlaySampledNote(ctx, bus, midi, stepSec * 1.15, inst, vol, { isSlurred: true, startOffsetSec: 0 })) {
          for (let s = 1; s < steps; s++) {
            const p = s % 2 === 1 ? upperMidi : midi;
            const rem = Math.max(stepSec, durationSec - s * stepSec);
            tryPlaySampledNote(ctx, bus, p, s === steps - 1 ? rem : stepSec * 1.15, inst, vol * 0.94, {
              isSlurred: true,
              startOffsetSec: s * stepSec,
            });
          }
          return;
        }
      } else if (isMordent) {
        const graceSec = Math.min(0.065, durationSec * 0.22);
        if (tryPlaySampledNote(ctx, bus, midi, graceSec * 1.1, inst, vol, { isSlurred: true, startOffsetSec: 0 })) {
          tryPlaySampledNote(ctx, bus, midi - 1, graceSec * 1.1, inst, vol * 0.92, {
            isSlurred: true,
            startOffsetSec: graceSec,
          });
          tryPlaySampledNote(ctx, bus, midi, Math.max(0.08, durationSec - graceSec * 2), inst, vol, {
            isSlurred: true,
            startOffsetSec: graceSec * 2,
          });
          return;
        }
      } else if (isTurn) {
        const segSec = Math.min(0.085, durationSec / 4);
        if (tryPlaySampledNote(ctx, bus, midi + 2, segSec * 1.1, inst, vol, { isSlurred: true, startOffsetSec: 0 })) {
          tryPlaySampledNote(ctx, bus, midi, segSec * 1.1, inst, vol * 0.95, { isSlurred: true, startOffsetSec: segSec });
          tryPlaySampledNote(ctx, bus, midi - 1, segSec * 1.1, inst, vol * 0.92, { isSlurred: true, startOffsetSec: segSec * 2 });
          tryPlaySampledNote(ctx, bus, midi, Math.max(0.08, durationSec - segSec * 3), inst, vol, {
            isSlurred: true,
            startOffsetSec: segSec * 3,
          });
          return;
        }
      } else if (
        tryPlaySampledNote(ctx, bus, midi, durationSec, inst, vol, {
          isSlurred,
          isTenuto,
        })
      ) {
        return;
      }
    }

    const masterGain = ctx.createGain();
    masterGain.connect(getMasterBus(ctx));

    // Check if diamond harmonic on string instruments (violin, viola, cello)
    if (isDiamondHarmonic) {
      // Touch-4th harmonic = fundamental * 4 (2 octaves higher / 24 semitones)
      const harmonicFreq = midiToFrequency(midi) * 4;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(harmonicFreq, now);

      const hFilter = ctx.createBiquadFilter ? ctx.createBiquadFilter() : null;
      if (hFilter) {
        hFilter.type = 'bandpass';
        hFilter.frequency.setValueAtTime(harmonicFreq, now);
        hFilter.Q.setValueAtTime(4.0, now); // High Q formant filter
        osc.connect(hFilter);
        hFilter.connect(masterGain);
      } else {
        osc.connect(masterGain);
      }

      // Faint glassy 2nd harmonic partial for authentic silver flageolet sheen
      const partial2 = ctx.createOscillator();
      partial2.type = 'sine';
      partial2.frequency.setValueAtTime(harmonicFreq * 2, now);
      const partial2Gain = ctx.createGain();
      partial2Gain.gain.setValueAtTime(0.11, now);
      partial2.connect(partial2Gain);
      partial2Gain.connect(masterGain);

      // Subtle sustained bow-hair whisper noise (real bowed string flageolet airiness)
      if (ctx.createBuffer && ctx.createBufferSource) {
        try {
          const sr = ctx.sampleRate || 44100;
          const noiseDur = Math.max(0.08, durationSec + 0.04);
          const frames = Math.max(1, Math.floor(sr * noiseDur));
          const buf = ctx.createBuffer(1, frames, sr);
          const data = buf.getChannelData(0);
          for (let i = 0; i < frames; i++) {
            data[i] = Math.random() * 2 - 1;
          }
          const bowNoise = ctx.createBufferSource();
          bowNoise.buffer = buf;

          const bowGain = ctx.createGain();
          bowGain.gain.setValueAtTime(0.032 * vol, now);

          if (ctx.createBiquadFilter) {
            const bowFilter = ctx.createBiquadFilter();
            bowFilter.type = 'bandpass';
            bowFilter.frequency.setValueAtTime(Math.min(7000, Math.max(2200, harmonicFreq * 1.4)), now);
            bowFilter.Q.setValueAtTime(2.4, now);
            bowNoise.connect(bowFilter);
            bowFilter.connect(bowGain);
          } else {
            bowNoise.connect(bowGain);
          }
          bowGain.connect(masterGain);
          bowNoise.start(now);
          bowNoise.stop(now + noiseDur);
        } catch {
          // Ignore noise error in minimal AudioContext mocks
        }
      }

      // Bowed flageolet envelope: gentle bow-catch attack, sustained singing body, soft release
      const attack = isSlurred ? Math.min(0.03, durationSec * 0.2) : Math.min(0.075, durationSec * 0.28);
      const release = Math.min(0.09, durationSec * 0.25);
      const sustainEnd = Math.max(now + attack + 0.01, now + durationSec - release);
      const peakGain = 0.28 * vol;

      masterGain.gain.setValueAtTime(0.0001, now);
      masterGain.gain.linearRampToValueAtTime(peakGain, now + attack);
      masterGain.gain.setValueAtTime(peakGain * 0.92, sustainEnd);
      masterGain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec + (isSlurred ? 0.04 : 0.02));

      const stopAt = now + durationSec + 0.06;
      osc.start(now);
      osc.stop(stopAt);
      partial2.start(now);
      partial2.stop(stopAt);
      return;
    }

    // Setup filter if supported
    const filter = ctx.createBiquadFilter ? ctx.createBiquadFilter() : null;
    if (filter) {
      filter.connect(masterGain);
    }
    const dest: AudioNode = filter || masterGain;

    const fundamentalFreq = midiToFrequency(midi);
    const oscillators: OscillatorNode[] = [];
    const toneOscillators: { osc: OscillatorNode; baseFreq: number }[] = [];

    switch (inst) {
      case 'grand-piano': {
        if (filter) {
          filter.type = 'lowpass';
          // Dynamic velocity curve: soft notes darker, loud notes brighter
          const cutoff = 1600 + 2200 * vol;
          filter.frequency.setValueAtTime(cutoff, now);
          // Dynamic filter envelope: sweeps down from bright hammer attack to warm singing body
          const sustainCutoff = Math.max(900, cutoff * 0.45);
          filter.frequency.exponentialRampToValueAtTime(
            sustainCutoff,
            now + Math.min(0.35, durationSec * 0.7)
          );
          filter.Q.setValueAtTime(1.2, now);
        }

        // Two-tone hammer strike: low-mid soundboard thump + high felt impact
        createNoiseTransient(ctx, 0.008, now, 0.12 * vol, 220, 2.0, dest);
        createNoiseTransient(ctx, 0.005, now, 0.16 * vol, 3500, 1.2, dest);

        // String stiffness inharmonicity factor
        const inharmonicStretch = (harmonicNum: number) => Math.sqrt(1 + 0.00008 * harmonicNum * harmonicNum);

        // Primary fundamental oscillator
        const osc1 = ctx.createOscillator();
        osc1.type = 'triangle';
        osc1.frequency.setValueAtTime(fundamentalFreq, now);
        osc1.connect(dest);
        oscillators.push(osc1);
        toneOscillators.push({ osc: osc1, baseFreq: fundamentalFreq });

        // Detuned fundamental strings (±1.2Hz) simulating multi-string chorus
        const oscDetune1 = ctx.createOscillator();
        oscDetune1.type = 'triangle';
        oscDetune1.frequency.setValueAtTime(fundamentalFreq + 1.2, now);
        const gDetune1 = ctx.createGain();
        gDetune1.gain.setValueAtTime(0.35, now);
        oscDetune1.connect(gDetune1);
        gDetune1.connect(dest);
        oscillators.push(oscDetune1);
        toneOscillators.push({ osc: oscDetune1, baseFreq: fundamentalFreq + 1.2 });

        const oscDetune2 = ctx.createOscillator();
        oscDetune2.type = 'triangle';
        oscDetune2.frequency.setValueAtTime(fundamentalFreq - 1.2, now);
        const gDetune2 = ctx.createGain();
        gDetune2.gain.setValueAtTime(0.25, now);
        oscDetune2.connect(gDetune2);
        gDetune2.connect(dest);
        oscillators.push(oscDetune2);
        toneOscillators.push({ osc: oscDetune2, baseFreq: fundamentalFreq - 1.2 });

        // Multi-harmonic overtone bank with frequency-dependent damping (higher harmonics decay faster)
        const osc2 = ctx.createOscillator();
        osc2.type = 'sine';
        const h2Freq = fundamentalFreq * 2 * inharmonicStretch(2);
        osc2.frequency.setValueAtTime(h2Freq, now);
        const g2 = ctx.createGain();
        g2.gain.setValueAtTime(0.4, now);
        g2.gain.exponentialRampToValueAtTime(Math.max(0.0001, 0.08 * vol), now + Math.min(0.45, durationSec * 0.8));
        osc2.connect(g2);
        g2.connect(dest);
        oscillators.push(osc2);
        toneOscillators.push({ osc: osc2, baseFreq: h2Freq });

        const osc3 = ctx.createOscillator();
        osc3.type = 'sine';
        const h3Freq = fundamentalFreq * 3 * inharmonicStretch(3);
        osc3.frequency.setValueAtTime(h3Freq, now);
        const g3 = ctx.createGain();
        g3.gain.setValueAtTime(0.2, now);
        g3.gain.exponentialRampToValueAtTime(Math.max(0.0001, 0.02 * vol), now + Math.min(0.30, durationSec * 0.6));
        osc3.connect(g3);
        g3.connect(dest);
        oscillators.push(osc3);
        toneOscillators.push({ osc: osc3, baseFreq: h3Freq });

        const osc4 = ctx.createOscillator();
        osc4.type = 'sine';
        const h4Freq = fundamentalFreq * 4 * inharmonicStretch(4);
        osc4.frequency.setValueAtTime(h4Freq, now);
        const g4 = ctx.createGain();
        g4.gain.setValueAtTime(0.1, now);
        g4.gain.exponentialRampToValueAtTime(0.0001, now + Math.min(0.20, durationSec * 0.45));
        osc4.connect(g4);
        g4.connect(dest);
        oscillators.push(osc4);
        toneOscillators.push({ osc: osc4, baseFreq: h4Freq });

        const osc5 = ctx.createOscillator();
        osc5.type = 'sine';
        const h5Freq = fundamentalFreq * 5 * inharmonicStretch(5);
        osc5.frequency.setValueAtTime(h5Freq, now);
        const g5 = ctx.createGain();
        g5.gain.setValueAtTime(0.05, now);
        g5.gain.exponentialRampToValueAtTime(0.0001, now + Math.min(0.15, durationSec * 0.35));
        osc5.connect(g5);
        g5.connect(dest);
        oscillators.push(osc5);
        toneOscillators.push({ osc: osc5, baseFreq: h5Freq });

        const attack = 0.008;
        const decay = Math.min(0.45, durationSec * 0.6);
        const sustain = 0.15 * vol;
        const releaseTime = isSlurred
          ? now + durationSec
          : now + Math.max(attack + decay, durationSec - 0.05);

        masterGain.gain.setValueAtTime(0, now);
        masterGain.gain.linearRampToValueAtTime(0.28 * vol, now + attack);
        masterGain.gain.exponentialRampToValueAtTime(Math.max(0.0001, sustain), now + attack + decay);
        masterGain.gain.setValueAtTime(Math.max(0.0001, sustain), releaseTime);
        masterGain.gain.linearRampToValueAtTime(0.0001, now + (isSlurred ? durationSec + 0.03 : durationSec));
        break;
      }

      case 'violin': {
        if (filter) {
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(2500, now);
          filter.Q.setValueAtTime(0.9, now);
        }

        // Connected wooden body resonance peaking filter (480Hz top-plate warmth)
        let stringDest: AudioNode = dest;
        if (ctx.createBiquadFilter) {
          const bodyFilter = ctx.createBiquadFilter();
          bodyFilter.type = 'peaking';
          bodyFilter.frequency.setValueAtTime(480, now);
          bodyFilter.Q.setValueAtTime(1.2, now);
          if (bodyFilter.gain?.setValueAtTime) bodyFilter.gain.setValueAtTime(3.0, now);
          bodyFilter.connect(dest);
          stringDest = bodyFilter;
        }

        // Subtle bow rosin attack transient (suppressed on seamless slurred legato continuation)
        if (!isSlurContinuation) {
          createNoiseTransient(
            ctx,
            Math.min(0.035, durationSec * 0.14),
            now,
            0.045 * vol,
            2200,
            1.6,
            stringDest
          );
        }

        // Primary bowed string sawtooth oscillator (attenuated for smooth acoustic blend)
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';

        // Warm acoustic body resonance fundamental oscillator
        const oscBody = ctx.createOscillator();
        oscBody.type = 'triangle';

        if (isSlurContinuation && effectivePrevMidi !== undefined && effectivePrevMidi !== midi) {
          const prevFreq = midiToFrequency(effectivePrevMidi);
          osc.frequency.setValueAtTime(prevFreq, now);
          if (osc.frequency.exponentialRampToValueAtTime) {
            osc.frequency.exponentialRampToValueAtTime(fundamentalFreq, now + 0.028);
          }
          oscBody.frequency.setValueAtTime(prevFreq, now);
          if (oscBody.frequency.exponentialRampToValueAtTime) {
            oscBody.frequency.exponentialRampToValueAtTime(fundamentalFreq, now + 0.028);
          }
        } else {
          // Fresh note attack: fundamental pitch with organic finger-settle micro-intonation
          osc.frequency.setValueAtTime(fundamentalFreq, now);
          osc.frequency.setValueAtTime(fundamentalFreq * 0.993, now);
          if (osc.frequency.exponentialRampToValueAtTime) {
            osc.frequency.exponentialRampToValueAtTime(fundamentalFreq, now + 0.015);
          }

          oscBody.frequency.setValueAtTime(fundamentalFreq, now);
          oscBody.frequency.setValueAtTime(fundamentalFreq * 0.993, now);
          if (oscBody.frequency.exponentialRampToValueAtTime) {
            oscBody.frequency.exponentialRampToValueAtTime(fundamentalFreq, now + 0.015);
          }
        }

        const gSaw = ctx.createGain();
        gSaw.gain.setValueAtTime(0.36, now);
        osc.connect(gSaw);
        gSaw.connect(stringDest);
        oscillators.push(osc);
        toneOscillators.push({ osc, baseFreq: fundamentalFreq });

        const gBody = ctx.createGain();
        gBody.gain.setValueAtTime(0.72, now);
        oscBody.connect(gBody);
        gBody.connect(stringDest);
        oscillators.push(oscBody);
        toneOscillators.push({ osc: oscBody, baseFreq: fundamentalFreq });

        // Natural progressive vibrato: LFO onset delayed, gentle musical depth
        const lfo = ctx.createOscillator();
        lfo.frequency.setValueAtTime(5.5, now);
        const lfoGain = ctx.createGain();
        const vibDelay = isSlurContinuation ? 0.02 : Math.min(0.2, durationSec * 0.3);
        lfoGain.gain.setValueAtTime(0, now);
        lfoGain.gain.linearRampToValueAtTime(3.2, now + vibDelay);
        lfo.connect(lfoGain);
        lfoGain.connect(osc.frequency);
        lfoGain.connect(oscBody.frequency);
        oscillators.push(lfo);

        masterGain.gain.setValueAtTime(isSlurContinuation ? 0.22 * vol : 0, now);
        if (!isSlurContinuation) {
          const attack = Math.min(0.06, durationSec * 0.2);
          masterGain.gain.linearRampToValueAtTime(0.22 * vol, now + attack);
        }
        if (isSlurred) {
          masterGain.gain.setValueAtTime(0.22 * vol, now + durationSec);
          masterGain.gain.linearRampToValueAtTime(0.0001, now + durationSec + 0.03);
        } else {
          const attack = isSlurContinuation ? 0.006 : Math.min(0.06, durationSec * 0.2);
          masterGain.gain.setValueAtTime(0.22 * vol, Math.max(now + attack, now + durationSec - 0.05));
          masterGain.gain.linearRampToValueAtTime(0.0001, now + durationSec);
        }
        break;
      }

      case 'viola': {
        if (filter) {
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(1200, now);
          filter.Q.setValueAtTime(0.9, now);
        }

        // Secondary warm body resonance filter (360Hz)
        if (ctx.createBiquadFilter) {
          const bodyFilter = ctx.createBiquadFilter();
          bodyFilter.type = 'peaking';
          bodyFilter.frequency.setValueAtTime(360, now);
          bodyFilter.Q.setValueAtTime(1.2, now);
          if (bodyFilter.gain?.setValueAtTime) bodyFilter.gain.setValueAtTime(3.0, now);
          bodyFilter.connect(dest);
        }

        // Bow friction attack transient
        if (!isSlurContinuation) {
          createNoiseTransient(
            ctx,
            Math.min(0.045, durationSec * 0.18),
            now,
            0.09 * vol,
            1200,
            1.5,
            dest
          );
        }

        const osc1 = ctx.createOscillator();
        osc1.type = 'sawtooth';

        const osc2 = ctx.createOscillator();
        osc2.type = 'square';

        if (isSlurContinuation && effectivePrevMidi !== undefined && effectivePrevMidi !== midi) {
          const prevFreq = midiToFrequency(effectivePrevMidi);
          osc1.frequency.setValueAtTime(prevFreq, now);
          if (osc1.frequency.exponentialRampToValueAtTime) {
            osc1.frequency.exponentialRampToValueAtTime(fundamentalFreq, now + 0.032);
          }
          osc2.frequency.setValueAtTime(prevFreq, now);
          if (osc2.frequency.exponentialRampToValueAtTime) {
            osc2.frequency.exponentialRampToValueAtTime(fundamentalFreq, now + 0.032);
          }
        } else {
          osc1.frequency.setValueAtTime(fundamentalFreq, now);
          osc1.frequency.setValueAtTime(fundamentalFreq * 0.993, now);
          if (osc1.frequency.exponentialRampToValueAtTime) {
            osc1.frequency.exponentialRampToValueAtTime(fundamentalFreq, now + 0.016);
          }

          osc2.frequency.setValueAtTime(fundamentalFreq, now);
          osc2.frequency.setValueAtTime(fundamentalFreq * 0.993, now);
          if (osc2.frequency.exponentialRampToValueAtTime) {
            osc2.frequency.exponentialRampToValueAtTime(fundamentalFreq, now + 0.016);
          }
        }

        osc1.connect(dest);
        oscillators.push(osc1);
        toneOscillators.push({ osc: osc1, baseFreq: fundamentalFreq });

        const g2 = ctx.createGain();
        g2.gain.setValueAtTime(0.25, now);
        osc2.connect(g2);
        g2.connect(dest);
        oscillators.push(osc2);
        toneOscillators.push({ osc: osc2, baseFreq: fundamentalFreq });

        // Natural progressive vibrato (5.0Hz)
        const lfo = ctx.createOscillator();
        lfo.frequency.setValueAtTime(5.0, now);
        const lfoGain = ctx.createGain();
        const vibDelay = isSlurContinuation ? 0.02 : Math.min(0.2, durationSec * 0.3);
        lfoGain.gain.setValueAtTime(0, now);
        lfoGain.gain.linearRampToValueAtTime(5.0, now + vibDelay);
        lfo.connect(lfoGain);
        lfoGain.connect(osc1.frequency);
        lfoGain.connect(osc2.frequency);
        oscillators.push(lfo);

        masterGain.gain.setValueAtTime(isSlurContinuation ? 0.22 * vol : 0, now);
        if (!isSlurContinuation) {
          const attack = Math.min(0.08, durationSec * 0.2);
          masterGain.gain.linearRampToValueAtTime(0.22 * vol, now + attack);
        }
        if (isSlurred) {
          masterGain.gain.setValueAtTime(0.22 * vol, now + durationSec);
          masterGain.gain.linearRampToValueAtTime(0.0001, now + durationSec + 0.03);
        } else {
          const attack = isSlurContinuation ? 0.006 : Math.min(0.08, durationSec * 0.2);
          masterGain.gain.setValueAtTime(0.22 * vol, Math.max(now + attack, now + durationSec - 0.06));
          masterGain.gain.linearRampToValueAtTime(0.0001, now + durationSec);
        }
        break;
      }

      case 'cello': {
        if (filter) {
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(700, now);
          filter.Q.setValueAtTime(1.8, now);
        }

        // Secondary warm cello body resonance filter (220Hz)
        if (ctx.createBiquadFilter) {
          const bodyFilter = ctx.createBiquadFilter();
          bodyFilter.type = 'peaking';
          bodyFilter.frequency.setValueAtTime(220, now);
          bodyFilter.Q.setValueAtTime(1.2, now);
          if (bodyFilter.gain?.setValueAtTime) bodyFilter.gain.setValueAtTime(3.5, now);
          bodyFilter.connect(dest);
        }

        // Bow friction attack transient
        if (!isSlurContinuation) {
          createNoiseTransient(
            ctx,
            Math.min(0.05, durationSec * 0.2),
            now,
            0.10 * vol,
            700,
            1.8,
            dest
          );
        }

        // Primary bowed string sawtooth oscillator
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';

        // Deep woody cello body resonance oscillator
        const oscBody = ctx.createOscillator();
        oscBody.type = 'triangle';

        if (isSlurContinuation && effectivePrevMidi !== undefined && effectivePrevMidi !== midi) {
          const prevFreq = midiToFrequency(effectivePrevMidi);
          osc.frequency.setValueAtTime(prevFreq, now);
          if (osc.frequency.exponentialRampToValueAtTime) {
            osc.frequency.exponentialRampToValueAtTime(fundamentalFreq, now + 0.035);
          }
          oscBody.frequency.setValueAtTime(prevFreq, now);
          if (oscBody.frequency.exponentialRampToValueAtTime) {
            oscBody.frequency.exponentialRampToValueAtTime(fundamentalFreq, now + 0.035);
          }
        } else {
          osc.frequency.setValueAtTime(fundamentalFreq, now);
          osc.frequency.setValueAtTime(fundamentalFreq * 0.993, now);
          if (osc.frequency.exponentialRampToValueAtTime) {
            osc.frequency.exponentialRampToValueAtTime(fundamentalFreq, now + 0.018);
          }

          oscBody.frequency.setValueAtTime(fundamentalFreq, now);
          oscBody.frequency.setValueAtTime(fundamentalFreq * 0.993, now);
          if (oscBody.frequency.exponentialRampToValueAtTime) {
            oscBody.frequency.exponentialRampToValueAtTime(fundamentalFreq, now + 0.018);
          }
        }

        osc.connect(dest);
        oscillators.push(osc);
        toneOscillators.push({ osc, baseFreq: fundamentalFreq });

        const gBody = ctx.createGain();
        gBody.gain.setValueAtTime(0.26, now);
        oscBody.connect(gBody);
        gBody.connect(dest);
        oscillators.push(oscBody);
        toneOscillators.push({ osc: oscBody, baseFreq: fundamentalFreq });

        // Natural progressive vibrato (4.5Hz)
        const lfo = ctx.createOscillator();
        lfo.frequency.setValueAtTime(4.5, now);
        const lfoGain = ctx.createGain();
        const vibDelay = isSlurContinuation ? 0.02 : Math.min(0.2, durationSec * 0.3);
        lfoGain.gain.setValueAtTime(0, now);
        lfoGain.gain.linearRampToValueAtTime(4.0, now + vibDelay);
        lfo.connect(lfoGain);
        lfoGain.connect(osc.frequency);
        lfoGain.connect(oscBody.frequency);
        oscillators.push(lfo);

        const attack = isSlurContinuation ? 0.008 : Math.min(0.09, durationSec * 0.25);
        masterGain.gain.setValueAtTime(isSlurContinuation ? 0.20 * vol : 0, now);
        if (!isSlurContinuation) {
          masterGain.gain.linearRampToValueAtTime(0.24 * vol, now + attack);
        }
        if (isSlurred) {
          masterGain.gain.setValueAtTime(0.24 * vol, now + durationSec);
          masterGain.gain.linearRampToValueAtTime(0.0001, now + durationSec + 0.04);
        } else {
          masterGain.gain.setValueAtTime(0.24 * vol, Math.max(now + attack, now + durationSec - 0.07));
          masterGain.gain.linearRampToValueAtTime(0.0001, now + durationSec);
        }
        break;
      }

      case 'flute': {
        if (filter) {
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(4200, now);
        }

        // Breath turbulence noise tracking pitch range
        createNoiseTransient(
          ctx,
          Math.min(0.25, durationSec * 0.5),
          now,
          0.05 * vol,
          fundamentalFreq * 2.5,
          1.5,
          dest
        );

        const osc1 = ctx.createOscillator();
        osc1.type = 'sine';
        osc1.frequency.setValueAtTime(fundamentalFreq, now);
        osc1.connect(dest);
        oscillators.push(osc1);
        toneOscillators.push({ osc: osc1, baseFreq: fundamentalFreq });

        const osc2 = ctx.createOscillator();
        osc2.type = 'triangle';
        osc2.frequency.setValueAtTime(fundamentalFreq, now);
        const g2 = ctx.createGain();
        g2.gain.setValueAtTime(0.35, now);
        osc2.connect(g2);
        g2.connect(dest);
        oscillators.push(osc2);
        toneOscillators.push({ osc: osc2, baseFreq: fundamentalFreq });

        // 2nd harmonic overtone
        const osc3 = ctx.createOscillator();
        osc3.type = 'sine';
        osc3.frequency.setValueAtTime(fundamentalFreq * 2, now);
        const g3 = ctx.createGain();
        g3.gain.setValueAtTime(0.22, now);
        osc3.connect(g3);
        g3.connect(dest);
        oscillators.push(osc3);
        toneOscillators.push({ osc: osc3, baseFreq: fundamentalFreq * 2 });

        // 5.0Hz breath vibrato LFO
        const lfo = ctx.createOscillator();
        lfo.frequency.setValueAtTime(5.0, now);
        const lfoGain = ctx.createGain();
        lfoGain.gain.setValueAtTime(3.0, now);
        lfo.connect(lfoGain);
        lfoGain.connect(osc1.frequency);
        oscillators.push(lfo);

        const attack = isSlurContinuation ? 0.005 : Math.min(0.05, durationSec * 0.15);
        masterGain.gain.setValueAtTime(isSlurContinuation ? 0.18 * vol : 0, now);
        masterGain.gain.linearRampToValueAtTime(0.22 * vol, now + attack);
        if (isSlurred) {
          masterGain.gain.setValueAtTime(0.22 * vol, now + durationSec);
          masterGain.gain.linearRampToValueAtTime(0.0001, now + durationSec + 0.02);
        } else {
          masterGain.gain.setValueAtTime(0.22 * vol, Math.max(now + attack, now + durationSec - 0.04));
          masterGain.gain.linearRampToValueAtTime(0.0001, now + durationSec);
        }
        break;
      }

      case 'piccolo': {
        if (filter) {
          filter.type = 'highpass';
          filter.frequency.setValueAtTime(3200, now);
        }

        const piccoloFreq = fundamentalFreq * 2; // 8va (+12 semitones)

        // Breath turbulence noise
        createNoiseTransient(
          ctx,
          Math.min(0.2, durationSec * 0.4),
          now,
          0.05 * vol,
          piccoloFreq * 2,
          1.5,
          dest
        );

        const osc1 = ctx.createOscillator();
        osc1.type = 'sine';
        osc1.frequency.setValueAtTime(piccoloFreq, now);
        osc1.connect(dest);
        oscillators.push(osc1);
        toneOscillators.push({ osc: osc1, baseFreq: piccoloFreq });

        const osc2 = ctx.createOscillator();
        osc2.type = 'triangle';
        osc2.frequency.setValueAtTime(piccoloFreq, now);
        const g2 = ctx.createGain();
        g2.gain.setValueAtTime(0.3, now);
        osc2.connect(g2);
        g2.connect(dest);
        oscillators.push(osc2);
        toneOscillators.push({ osc: osc2, baseFreq: piccoloFreq });

        // 2nd harmonic overtone for piccolo
        const osc3 = ctx.createOscillator();
        osc3.type = 'sine';
        osc3.frequency.setValueAtTime(piccoloFreq * 2, now);
        const g3 = ctx.createGain();
        g3.gain.setValueAtTime(0.2, now);
        osc3.connect(g3);
        g3.connect(dest);
        oscillators.push(osc3);
        toneOscillators.push({ osc: osc3, baseFreq: piccoloFreq * 2 });

        // 6.0Hz flutter LFO
        const lfo = ctx.createOscillator();
        lfo.frequency.setValueAtTime(6.0, now);
        const lfoGain = ctx.createGain();
        lfoGain.gain.setValueAtTime(4.0, now);
        lfo.connect(lfoGain);
        lfoGain.connect(osc1.frequency);
        oscillators.push(lfo);

        const attack = isSlurContinuation ? 0.005 : Math.min(0.03, durationSec * 0.1);
        masterGain.gain.setValueAtTime(isSlurContinuation ? 0.16 * vol : 0, now);
        masterGain.gain.linearRampToValueAtTime(0.20 * vol, now + attack);
        if (isSlurred) {
          masterGain.gain.setValueAtTime(0.20 * vol, now + durationSec);
          masterGain.gain.linearRampToValueAtTime(0.0001, now + durationSec + 0.02);
        } else {
          masterGain.gain.setValueAtTime(0.20 * vol, Math.max(now + attack, now + durationSec - 0.03));
          masterGain.gain.linearRampToValueAtTime(0.0001, now + durationSec);
        }
        break;
      }

      case 'harp': {
        if (filter) {
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(4800, now);
          filter.frequency.exponentialRampToValueAtTime(900, now + Math.min(1.5, durationSec));
        }

        // Pluck impulse transient
        createNoiseTransient(ctx, 0.015, now, 0.20 * vol, 4800, 1.2, dest);

        const osc1 = ctx.createOscillator();
        osc1.type = 'triangle';
        osc1.frequency.setValueAtTime(fundamentalFreq, now);
        osc1.connect(dest);
        oscillators.push(osc1);
        toneOscillators.push({ osc: osc1, baseFreq: fundamentalFreq });

        const osc2 = ctx.createOscillator();
        osc2.type = 'sine';
        osc2.frequency.setValueAtTime(fundamentalFreq * 2, now);
        const g2 = ctx.createGain();
        g2.gain.setValueAtTime(0.35, now);
        osc2.connect(g2);
        g2.connect(dest);
        oscillators.push(osc2);
        toneOscillators.push({ osc: osc2, baseFreq: fundamentalFreq * 2 });

        const osc3 = ctx.createOscillator();
        osc3.type = 'sine';
        osc3.frequency.setValueAtTime(fundamentalFreq * 3, now);
        const g3 = ctx.createGain();
        g3.gain.setValueAtTime(0.15, now);
        osc3.connect(g3);
        g3.connect(dest);
        oscillators.push(osc3);
        toneOscillators.push({ osc: osc3, baseFreq: fundamentalFreq * 3 });

        const attack = 0.003;
        masterGain.gain.setValueAtTime(0, now);
        masterGain.gain.linearRampToValueAtTime(0.26 * vol, now + attack);
        masterGain.gain.exponentialRampToValueAtTime(0.0001, now + Math.min(1.5, durationSec));
        masterGain.gain.linearRampToValueAtTime(0.0001, now + (isSlurred ? durationSec + 0.05 : durationSec));
        break;
      }

      case 'pipe-organ': {
        if (filter) {
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(5000, now);
        }

        // Multi-rank additive harmonic drawbars:
        // 8' fundamental (1x)
        const osc1 = ctx.createOscillator();
        osc1.type = 'sine';
        osc1.frequency.setValueAtTime(fundamentalFreq, now);
        osc1.connect(dest);
        oscillators.push(osc1);
        toneOscillators.push({ osc: osc1, baseFreq: fundamentalFreq });

        // 16' sub-octave (0.5x)
        const osc16 = ctx.createOscillator();
        osc16.type = 'sine';
        osc16.frequency.setValueAtTime(fundamentalFreq * 0.5, now);
        const g16 = ctx.createGain();
        g16.gain.setValueAtTime(0.35, now);
        osc16.connect(g16);
        g16.connect(dest);
        oscillators.push(osc16);
        toneOscillators.push({ osc: osc16, baseFreq: fundamentalFreq * 0.5 });

        // 4' octave (2x)
        const osc4 = ctx.createOscillator();
        osc4.type = 'sine';
        osc4.frequency.setValueAtTime(fundamentalFreq * 2, now);
        const g4 = ctx.createGain();
        g4.gain.setValueAtTime(0.4, now);
        osc4.connect(g4);
        g4.connect(dest);
        oscillators.push(osc4);
        toneOscillators.push({ osc: osc4, baseFreq: fundamentalFreq * 2 });

        // 2⅔' fifth / twelfth (3x)
        const osc2_23 = ctx.createOscillator();
        osc2_23.type = 'sine';
        osc2_23.frequency.setValueAtTime(fundamentalFreq * 3, now);
        const g2_23 = ctx.createGain();
        g2_23.gain.setValueAtTime(0.25, now);
        osc2_23.connect(g2_23);
        g2_23.connect(dest);
        oscillators.push(osc2_23);
        toneOscillators.push({ osc: osc2_23, baseFreq: fundamentalFreq * 3 });

        // 2' fifteenth (4x)
        const osc2 = ctx.createOscillator();
        osc2.type = 'sine';
        osc2.frequency.setValueAtTime(fundamentalFreq * 4, now);
        const g2 = ctx.createGain();
        g2.gain.setValueAtTime(0.20, now);
        osc2.connect(g2);
        g2.connect(dest);
        oscillators.push(osc2);
        toneOscillators.push({ osc: osc2, baseFreq: fundamentalFreq * 4 });

        // 1⅗' seventeenth / tierce (5x)
        const osc1_35 = ctx.createOscillator();
        osc1_35.type = 'sine';
        osc1_35.frequency.setValueAtTime(fundamentalFreq * 5, now);
        const g1_35 = ctx.createGain();
        g1_35.gain.setValueAtTime(0.15, now);
        osc1_35.connect(g1_35);
        g1_35.connect(dest);
        oscillators.push(osc1_35);
        toneOscillators.push({ osc: osc1_35, baseFreq: fundamentalFreq * 5 });

        const attack = isSlurContinuation ? 0.005 : Math.min(0.04, durationSec * 0.1);
        masterGain.gain.setValueAtTime(isSlurContinuation ? 0.18 * vol : 0, now);
        masterGain.gain.linearRampToValueAtTime(0.22 * vol, now + attack);
        if (isSlurred) {
          masterGain.gain.setValueAtTime(0.22 * vol, now + durationSec);
          masterGain.gain.linearRampToValueAtTime(0.0001, now + durationSec + 0.02);
        } else {
          masterGain.gain.setValueAtTime(0.22 * vol, Math.max(now + attack, now + durationSec - 0.03));
          masterGain.gain.linearRampToValueAtTime(0.0001, now + durationSec);
        }
        break;
      }

      case 'bagpipe': {
        if (filter) {
          filter.type = 'bandpass';
          filter.frequency.setValueAtTime(1800, now);
          filter.Q.setValueAtTime(2.2, now);
        }

        const osc1 = ctx.createOscillator();
        osc1.type = 'sawtooth';
        osc1.frequency.setValueAtTime(fundamentalFreq, now);
        osc1.connect(dest);
        oscillators.push(osc1);
        toneOscillators.push({ osc: osc1, baseFreq: fundamentalFreq });

        const osc2 = ctx.createOscillator();
        osc2.type = 'square';
        osc2.frequency.setValueAtTime(fundamentalFreq, now);
        const g2 = ctx.createGain();
        g2.gain.setValueAtTime(0.35, now);
        osc2.connect(g2);
        g2.connect(dest);
        oscillators.push(osc2);
        toneOscillators.push({ osc: osc2, baseFreq: fundamentalFreq });

        const osc3 = ctx.createOscillator();
        osc3.type = 'sine';
        osc3.frequency.setValueAtTime(fundamentalFreq * 2, now);
        const g3 = ctx.createGain();
        g3.gain.setValueAtTime(0.18, now);
        osc3.connect(g3);
        g3.connect(dest);
        oscillators.push(osc3);
        toneOscillators.push({ osc: osc3, baseFreq: fundamentalFreq * 2 });

        const attack = isSlurContinuation ? 0.004 : Math.min(0.03, durationSec * 0.1);
        masterGain.gain.setValueAtTime(isSlurContinuation ? 0.18 * vol : 0, now);
        masterGain.gain.linearRampToValueAtTime(0.22 * vol, now + attack);
        if (isSlurred) {
          masterGain.gain.setValueAtTime(0.22 * vol, now + durationSec);
          masterGain.gain.linearRampToValueAtTime(0.0001, now + durationSec + 0.02);
        } else {
          masterGain.gain.setValueAtTime(0.22 * vol, Math.max(now + attack, now + durationSec - 0.03));
          masterGain.gain.linearRampToValueAtTime(0.0001, now + durationSec);
        }
        break;
      }

      case 'trumpet': {
        if (filter) {
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(2800, now);
          filter.Q.setValueAtTime(1.5, now);
        }

        const osc1 = ctx.createOscillator();
        osc1.type = 'sawtooth';
        osc1.frequency.setValueAtTime(fundamentalFreq, now);
        osc1.connect(dest);
        oscillators.push(osc1);
        toneOscillators.push({ osc: osc1, baseFreq: fundamentalFreq });

        const osc2 = ctx.createOscillator();
        osc2.type = 'triangle';
        osc2.frequency.setValueAtTime(fundamentalFreq * 2, now);
        const g2 = ctx.createGain();
        g2.gain.setValueAtTime(0.3, now);
        osc2.connect(g2);
        g2.connect(dest);
        oscillators.push(osc2);
        toneOscillators.push({ osc: osc2, baseFreq: fundamentalFreq * 2 });

        const osc3 = ctx.createOscillator();
        osc3.type = 'sine';
        osc3.frequency.setValueAtTime(fundamentalFreq * 3, now);
        const g3 = ctx.createGain();
        g3.gain.setValueAtTime(0.15, now);
        osc3.connect(g3);
        g3.connect(dest);
        oscillators.push(osc3);
        toneOscillators.push({ osc: osc3, baseFreq: fundamentalFreq * 3 });

        const attack = isSlurContinuation ? 0.005 : Math.min(0.04, durationSec * 0.15);
        masterGain.gain.setValueAtTime(isSlurContinuation ? 0.20 * vol : 0, now);
        masterGain.gain.linearRampToValueAtTime(0.24 * vol, now + attack);
        if (isSlurred) {
          masterGain.gain.setValueAtTime(0.24 * vol, now + durationSec);
          masterGain.gain.linearRampToValueAtTime(0.0001, now + durationSec + 0.02);
        } else {
          masterGain.gain.setValueAtTime(0.24 * vol, Math.max(now + attack, now + durationSec - 0.04));
          masterGain.gain.linearRampToValueAtTime(0.0001, now + durationSec);
        }
        break;
      }

      case 'tuba': {
        if (filter) {
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(850, now);
          filter.Q.setValueAtTime(1.8, now);
        }

        const osc1 = ctx.createOscillator();
        osc1.type = 'sawtooth';
        osc1.frequency.setValueAtTime(fundamentalFreq, now);
        osc1.connect(dest);
        oscillators.push(osc1);
        toneOscillators.push({ osc: osc1, baseFreq: fundamentalFreq });

        const osc2 = ctx.createOscillator();
        osc2.type = 'sine';
        osc2.frequency.setValueAtTime(fundamentalFreq, now);
        const g2 = ctx.createGain();
        g2.gain.setValueAtTime(0.5, now);
        osc2.connect(g2);
        g2.connect(dest);
        oscillators.push(osc2);
        toneOscillators.push({ osc: osc2, baseFreq: fundamentalFreq });

        const osc3 = ctx.createOscillator();
        osc3.type = 'triangle';
        osc3.frequency.setValueAtTime(fundamentalFreq * 2, now);
        const g3 = ctx.createGain();
        g3.gain.setValueAtTime(0.25, now);
        osc3.connect(g3);
        g3.connect(dest);
        oscillators.push(osc3);
        toneOscillators.push({ osc: osc3, baseFreq: fundamentalFreq * 2 });

        const attack = isSlurContinuation ? 0.008 : Math.min(0.06, durationSec * 0.2);
        masterGain.gain.setValueAtTime(isSlurContinuation ? 0.20 * vol : 0, now);
        masterGain.gain.linearRampToValueAtTime(0.26 * vol, now + attack);
        if (isSlurred) {
          masterGain.gain.setValueAtTime(0.26 * vol, now + durationSec);
          masterGain.gain.linearRampToValueAtTime(0.0001, now + durationSec + 0.03);
        } else {
          masterGain.gain.setValueAtTime(0.26 * vol, Math.max(now + attack, now + durationSec - 0.05));
          masterGain.gain.linearRampToValueAtTime(0.0001, now + durationSec);
        }
        break;
      }

      case 'drum-kit':
      case 'percussion': {
        // Percussive Arts Society (PAS) Drum Kit Synthesis Engine:
        // Connect directly to masterGain to bypass any default lowpass filters
        const drumDest: AudioNode = masterGain;

        // In PAS notation on percussion clef (and treble clef equivalent):
        // - Kick (Bass drum): D4 (offset -5, MIDI 62) or GM 35/36 (midi <= 50) with standard notehead
        // - Snare: B4 (offset 0, MIDI 71) or GM 38/40 with standard notehead
        // - Side stick / Cross stick: C5 (offset 1, MIDI 72, 'x') or GM 37
        // - Closed Hi-Hat: G5 (offset 5, MIDI 79, 'x') or GM 42
        // - Pedal Hi-Hat: D4 (offset -5, MIDI 62, 'x') or GM 44
        // - Open Hi-Hat: G5 (offset 5, MIDI 79, 'x') or GM 46
        // - Ride Cymbal: F5 (offset 4, MIDI 77, 'x') or GM 51/53
        // - Crash Cymbal: A5 (offset 6, MIDI 81, 'x') or GM 49/52/55/57
        // - High Tom: E5 (offset 3, MIDI 76) or GM 48/50
        // - Mid Tom: A4 (offset -1, MIDI 69) or GM 45/47
        // - Low / Floor Tom: F4 (offset -3, MIDI 65) or GM 41/43

        const isX = notehead === 'x';
        const isCircleX = notehead === 'circle-x';
        const isDiamond = notehead === 'diamond';
        const isTriangle = notehead === 'triangle';
        const isSpecialPerc = isX || isCircleX || isDiamond || isTriangle;

        const isPedalHat = isX && (midi === 62 || midi === 44);
        const isOpenHiHat = (isCircleX && midi < 80) || (isX && (midi === 78 || midi === 79 || midi === 46) && durationSec >= 0.25);
        const isSideStick = isX && (midi === 71 || midi === 72 || midi === 37);
        const isRideCymbal = isX && (midi === 77 || midi === 51 || midi === 53);
        const isRideBell = isDiamond;
        const isCrashCymbal = (isCircleX && midi >= 80) || (isX && (midi >= 80 || midi === 49 || midi === 52 || midi === 55 || midi === 57));

        // Standard notehead pitched drums
        const isKick = !isSpecialPerc && (midi <= 50 || midi === 62 || midi === 35 || midi === 36);
        const isSnare = !isSpecialPerc && ((midi >= 58 && midi <= 61) || midi === 71 || midi === 72 || midi === 38 || midi === 40);
        const isTom = !isSpecialPerc && (
          midi === 76 || midi === 69 || midi === 65 ||
          (midi >= 63 && midi <= 70) || (midi >= 41 && midi <= 48)
        );

        if (isTriangle) {
          // Auxiliary percussion via Triangle notehead:
          // High (>=77): Triangle ring; Mid-high (72-76): Cowbell; Mid (66-71): Woodblock; Low (<66): Tambourine
          if (midi >= 77) {
            // Concert Triangle: sparkling inharmonic metallic partials
            [2600, 3920, 5480].forEach((freq, idx) => {
              const tOsc = ctx.createOscillator();
              tOsc.type = 'sine';
              tOsc.frequency.setValueAtTime(freq, now);
              const tGain = ctx.createGain();
              tGain.gain.setValueAtTime((idx === 0 ? 0.16 : 0.08) * vol, now);
              tGain.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(0.45, durationSec));
              tOsc.connect(tGain);
              tGain.connect(drumDest);
              oscillators.push(tOsc);
            });
            masterGain.gain.setValueAtTime(0.28 * vol, now);
            masterGain.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(0.5, durationSec));
          } else if (midi >= 72) {
            // Cowbell: classic dual-square 560Hz + 845Hz resonant knock
            [560, 845].forEach((freq) => {
              const cOsc = ctx.createOscillator();
              cOsc.type = 'square';
              cOsc.frequency.setValueAtTime(freq, now);
              const cGain = ctx.createGain();
              cGain.gain.setValueAtTime(0.14 * vol, now);
              cGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
              cOsc.connect(cGain);
              cGain.connect(drumDest);
              oscillators.push(cOsc);
            });
            masterGain.gain.setValueAtTime(0.30 * vol, now);
            masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
          } else if (midi >= 66) {
            // Woodblock: crisp resonant wooden pitch burst
            const wOsc = ctx.createOscillator();
            wOsc.type = 'sine';
            wOsc.frequency.setValueAtTime(880, now);
            wOsc.frequency.exponentialRampToValueAtTime(620, now + 0.035);
            wOsc.connect(drumDest);
            oscillators.push(wOsc);
            createNoiseTransient(ctx, 0.02, now, 0.18 * vol, 1800, 2.5, drumDest);
            masterGain.gain.setValueAtTime(0.32 * vol, now);
            masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
          } else {
            // Tambourine: shimmering metallic jingle burst
            createNoiseTransient(ctx, 0.16, now, 0.28 * vol, 6500, 1.4, drumDest);
            masterGain.gain.setValueAtTime(0.26 * vol, now);
            masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
          }
        } else if (isRideBell) {
          // Ride Bell (diamond notehead): bright metallic bell ping
          [1120, 2460, 3890].forEach((freq, idx) => {
            const bOsc = ctx.createOscillator();
            bOsc.type = 'sine';
            bOsc.frequency.setValueAtTime(freq, now);
            const bGain = ctx.createGain();
            bGain.gain.setValueAtTime((idx === 0 ? 0.18 : 0.09) * vol, now);
            bGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
            bOsc.connect(bGain);
            bGain.connect(drumDest);
            oscillators.push(bOsc);
          });
          createNoiseTransient(ctx, 0.02, now, 0.16 * vol, 4800, 1.8, drumDest);
          masterGain.gain.setValueAtTime(0.30 * vol, now);
          masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.5);
        } else if (isKick) {
          // Kick: Exponential frequency sweep (160Hz -> 38Hz) + click impulse
          createNoiseTransient(ctx, 0.012, now, 0.22 * vol, 1000, 2.0, drumDest);
          const kickOsc = ctx.createOscillator();
          kickOsc.type = 'sine';
          kickOsc.frequency.setValueAtTime(160, now);
          kickOsc.frequency.exponentialRampToValueAtTime(38, now + Math.min(0.12, durationSec * 0.6));
          kickOsc.connect(drumDest);
          oscillators.push(kickOsc);

          masterGain.gain.setValueAtTime(0.40 * vol, now);
          masterGain.gain.exponentialRampToValueAtTime(0.0001, now + Math.min(0.28, durationSec));
        } else if (isSideStick) {
          // Side Stick (Cross-Stick): Wood rim knock transient (800Hz resonant burst)
          const stickOsc = ctx.createOscillator();
          stickOsc.type = 'triangle';
          stickOsc.frequency.setValueAtTime(800, now);
          stickOsc.frequency.exponentialRampToValueAtTime(300, now + 0.025);
          stickOsc.connect(drumDest);
          oscillators.push(stickOsc);

          createNoiseTransient(ctx, 0.035, now, 0.32 * vol, 2200, 2.5, drumDest);

          masterGain.gain.setValueAtTime(0.35 * vol, now);
          masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);
        } else if (isSnare) {
          // Snare: Dual layer: 180Hz membrane resonance + bandpassed noise (1kHz - 7kHz) for snare wire snap
          const snareOsc = ctx.createOscillator();
          snareOsc.type = 'triangle';
          snareOsc.frequency.setValueAtTime(180, now);
          snareOsc.frequency.exponentialRampToValueAtTime(80, now + 0.07);
          snareOsc.connect(drumDest);
          oscillators.push(snareOsc);

          // Snare wire snap (bandpassed white noise 3500Hz)
          createNoiseTransient(ctx, 0.18, now, 0.32 * vol, 3500, 1.2, drumDest);

          masterGain.gain.setValueAtTime(0.35 * vol, now);
          masterGain.gain.exponentialRampToValueAtTime(0.0001, now + Math.min(0.22, durationSec));
        } else if (isTom) {
          // Toms: Resonant frequency-dropped sine waves tuned to 90Hz (Floor), 130Hz (Mid), 175Hz (High)
          const tomPitch = (midi <= 65 || (midi >= 41 && midi <= 44))
            ? 90
            : (midi >= 45 && midi <= 47) || (midi >= 66 && midi <= 68)
            ? 130
            : 175;
          const tomOsc = ctx.createOscillator();
          tomOsc.type = 'sine';
          tomOsc.frequency.setValueAtTime(tomPitch * 1.35, now);
          tomOsc.frequency.exponentialRampToValueAtTime(tomPitch, now + 0.08);
          tomOsc.connect(drumDest);
          oscillators.push(tomOsc);

          createNoiseTransient(ctx, 0.015, now, 0.10 * vol, 400, 1.5, drumDest);

          masterGain.gain.setValueAtTime(0.32 * vol, now);
          masterGain.gain.exponentialRampToValueAtTime(0.0001, now + Math.min(0.32, durationSec));
        } else if (isCrashCymbal || isRideCymbal || isOpenHiHat) {
          // Crash / Ride / Open Hi-Hat: Metallic cluster + highpass noise with shimmering decay
          const isCrash = isCrashCymbal || (!isRideCymbal && !isOpenHiHat);
          const cymbalDur = isCrash
            ? Math.min(1.8, Math.max(0.6, durationSec * 2.5))
            : isRideCymbal
            ? Math.min(1.0, Math.max(0.4, durationSec * 1.5))
            : Math.min(0.5, Math.max(0.25, durationSec));
          createNoiseTransient(ctx, cymbalDur, now, 0.26 * vol, isRideCymbal ? 5500 : 7000, 0.8, drumDest);

          // Inharmonic metallic square-wave cluster
          const metallicPitches = isRideCymbal ? [620, 830, 1240, 1550] : [587, 845, 1175, 1680];
          metallicPitches.forEach((freq) => {
            const mOsc = ctx.createOscillator();
            mOsc.type = 'square';
            mOsc.frequency.setValueAtTime(freq, now);
            const mGain = ctx.createGain();
            mGain.gain.setValueAtTime(0.04 * vol, now);
            mGain.gain.exponentialRampToValueAtTime(0.0001, now + cymbalDur);
            mOsc.connect(mGain);
            mGain.connect(drumDest);
            oscillators.push(mOsc);
          });

          masterGain.gain.setValueAtTime(0.28 * vol, now);
          masterGain.gain.exponentialRampToValueAtTime(0.0001, now + cymbalDur);
        } else {
          // Closed Hi-Hat / Pedal Hi-Hat: Metallic cluster + highpass with steep 45ms decay
          const hatDur = isPedalHat ? 0.055 : 0.045;
          createNoiseTransient(ctx, hatDur, now, 0.24 * vol, 7500, 1.5, drumDest);

          [800, 1200, 1750].forEach((freq) => {
            const hOsc = ctx.createOscillator();
            hOsc.type = 'square';
            hOsc.frequency.setValueAtTime(freq, now);
            const hGain = ctx.createGain();
            hGain.gain.setValueAtTime(0.035 * vol, now);
            hGain.gain.exponentialRampToValueAtTime(0.0001, now + hatDur);
            hOsc.connect(hGain);
            hGain.connect(drumDest);
            oscillators.push(hOsc);
          });

          masterGain.gain.setValueAtTime(0.24 * vol, now);
          masterGain.gain.exponentialRampToValueAtTime(0.0001, now + hatDur);
        }
        break;
      }

      case 'timpani': {
        // Concert Timpani: resonant kettle membrane (fundamental + 1.50x + 1.98x modes) + felt mallet impact
        if (filter) {
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(650, now);
          filter.Q.setValueAtTime(1.1, now);
        }
        createNoiseTransient(ctx, 0.025, now, 0.18 * vol, 320, 1.5, dest);
        const kettleModes: [number, number][] = [
          [1.0, 0.85],
          [1.5, 0.28],
          [1.98, 0.14],
        ];
        kettleModes.forEach(([ratio, gainAmt]) => {
          const osc = ctx.createOscillator();
          osc.type = 'sine';
          const freq = fundamentalFreq * ratio;
          osc.frequency.setValueAtTime(freq * 1.04, now);
          if (osc.frequency.exponentialRampToValueAtTime) {
            osc.frequency.exponentialRampToValueAtTime(freq, now + 0.055);
          }
          const g = ctx.createGain();
          g.gain.setValueAtTime(gainAmt, now);
          osc.connect(g);
          g.connect(dest);
          oscillators.push(osc);
          toneOscillators.push({ osc, baseFreq: freq });
        });
        const timpDur = Math.max(0.45, durationSec * 1.3);
        masterGain.gain.setValueAtTime(0.0001, now);
        masterGain.gain.linearRampToValueAtTime(0.38 * vol, now + 0.008);
        masterGain.gain.exponentialRampToValueAtTime(0.0001, now + timpDur);
        break;
      }

      case 'xylophone': {
        // Xylophone / Marimba: warm woody bar fundamental + 3rd harmonic overtone + crisp mallet click
        if (filter) {
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(3400, now);
          filter.Q.setValueAtTime(0.8, now);
        }
        createNoiseTransient(ctx, 0.008, now, 0.14 * vol, 2400, 1.8, dest);
        const osc1 = ctx.createOscillator();
        osc1.type = 'sine';
        osc1.frequency.setValueAtTime(fundamentalFreq, now);
        osc1.connect(dest);
        oscillators.push(osc1);
        toneOscillators.push({ osc: osc1, baseFreq: fundamentalFreq });

        const osc3 = ctx.createOscillator();
        osc3.type = 'sine';
        osc3.frequency.setValueAtTime(fundamentalFreq * 3, now);
        const g3 = ctx.createGain();
        g3.gain.setValueAtTime(0.26, now);
        g3.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
        osc3.connect(g3);
        g3.connect(dest);
        oscillators.push(osc3);
        toneOscillators.push({ osc: osc3, baseFreq: fundamentalFreq * 3 });

        const xyloDur = Math.min(0.45, Math.max(0.18, durationSec));
        masterGain.gain.setValueAtTime(0.0001, now);
        masterGain.gain.linearRampToValueAtTime(0.32 * vol, now + 0.004);
        masterGain.gain.exponentialRampToValueAtTime(0.0001, now + xyloDur);
        break;
      }

      case 'vibraphone': {
        // Vibraphone: warm metallic bar fundamental + 4th harmonic shimmer + 5.2Hz motor tremolo
        if (filter) {
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(4200, now);
        }
        createNoiseTransient(ctx, 0.01, now, 0.06 * vol, 1600, 1.2, dest);
        const osc1 = ctx.createOscillator();
        osc1.type = 'sine';
        osc1.frequency.setValueAtTime(fundamentalFreq, now);
        osc1.connect(dest);
        oscillators.push(osc1);
        toneOscillators.push({ osc: osc1, baseFreq: fundamentalFreq });

        const osc4 = ctx.createOscillator();
        osc4.type = 'sine';
        osc4.frequency.setValueAtTime(fundamentalFreq * 4, now);
        const g4 = ctx.createGain();
        g4.gain.setValueAtTime(0.14, now);
        g4.gain.exponentialRampToValueAtTime(0.0001, now + Math.min(0.4, durationSec));
        osc4.connect(g4);
        g4.connect(dest);
        oscillators.push(osc4);
        toneOscillators.push({ osc: osc4, baseFreq: fundamentalFreq * 4 });

        const vibeDur = Math.max(0.65, durationSec * 1.4);
        masterGain.gain.setValueAtTime(0.0001, now);
        masterGain.gain.linearRampToValueAtTime(0.28 * vol, now + 0.008);
        masterGain.gain.exponentialRampToValueAtTime(0.0001, now + vibeDur);
        break;
      }

      case 'glockenspiel': {
        // Glockenspiel: bright steel bell fundamental + 2.76x & 5.40x metallic overtones
        if (filter) {
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(7500, now);
        }
        createNoiseTransient(ctx, 0.006, now, 0.10 * vol, 5000, 1.5, dest);
        const bellModes: [number, number, number][] = [
          [1.0, 0.85, Math.max(0.7, durationSec * 1.5)],
          [2.76, 0.25, 0.35],
          [5.4, 0.10, 0.18],
        ];
        bellModes.forEach(([ratio, amp, decaySec]) => {
          const osc = ctx.createOscillator();
          osc.type = 'sine';
          const freq = fundamentalFreq * ratio;
          osc.frequency.setValueAtTime(freq, now);
          const g = ctx.createGain();
          g.gain.setValueAtTime(amp, now);
          g.gain.exponentialRampToValueAtTime(0.0001, now + decaySec);
          osc.connect(g);
          g.connect(dest);
          oscillators.push(osc);
          toneOscillators.push({ osc, baseFreq: freq });
        });
        masterGain.gain.setValueAtTime(0.0001, now);
        masterGain.gain.linearRampToValueAtTime(0.24 * vol, now + 0.003);
        masterGain.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(0.75, durationSec * 1.5));
        break;
      }

      case 'piano':
      default: {
        if (filter) {
          filter.type = 'lowpass';
          // Dynamic velocity curve: soft notes warmer, loud notes brighter
          const cutoff = 1200 + 1200 * vol;
          filter.frequency.setValueAtTime(cutoff, now);
          // Dynamic filter decay envelope
          const sustainCutoff = Math.max(700, cutoff * 0.5);
          filter.frequency.exponentialRampToValueAtTime(
            sustainCutoff,
            now + Math.min(0.35, durationSec * 0.7)
          );
        }

        // Two-tone hammer strike: low-mid soundboard thump + high felt impact
        createNoiseTransient(ctx, 0.008, now, 0.10 * vol, 220, 2.0, dest);
        createNoiseTransient(ctx, 0.005, now, 0.15 * vol, 3000, 1.2, dest);

        // String stiffness inharmonicity factor
        const inharmonicStretch = (harmonicNum: number) => Math.sqrt(1 + 0.00008 * harmonicNum * harmonicNum);

        // Primary fundamental oscillator
        const osc1 = ctx.createOscillator();
        osc1.type = 'triangle';
        osc1.frequency.setValueAtTime(fundamentalFreq, now);
        osc1.connect(dest);
        oscillators.push(osc1);
        toneOscillators.push({ osc: osc1, baseFreq: fundamentalFreq });

        // Detuned fundamental string (+1.2Hz) for acoustic chorus
        const oscChorus = ctx.createOscillator();
        oscChorus.type = 'triangle';
        oscChorus.frequency.setValueAtTime(fundamentalFreq + 1.2, now);
        const gChorus = ctx.createGain();
        gChorus.gain.setValueAtTime(0.3, now);
        oscChorus.connect(gChorus);
        gChorus.connect(dest);
        oscillators.push(oscChorus);
        toneOscillators.push({ osc: oscChorus, baseFreq: fundamentalFreq + 1.2 });

        // Multi-harmonic overtone bank with frequency-dependent damping
        const osc2 = ctx.createOscillator();
        osc2.type = 'sine';
        const h2Freq = fundamentalFreq * 2 * inharmonicStretch(2);
        osc2.frequency.setValueAtTime(h2Freq, now);
        const g2 = ctx.createGain();
        g2.gain.setValueAtTime(0.2, now);
        g2.gain.exponentialRampToValueAtTime(Math.max(0.0001, 0.05 * vol), now + Math.min(0.40, durationSec * 0.7));
        osc2.connect(g2);
        g2.connect(dest);
        oscillators.push(osc2);
        toneOscillators.push({ osc: osc2, baseFreq: h2Freq });

        const osc3 = ctx.createOscillator();
        osc3.type = 'sine';
        const h3Freq = fundamentalFreq * 3 * inharmonicStretch(3);
        osc3.frequency.setValueAtTime(h3Freq, now);
        const g3 = ctx.createGain();
        g3.gain.setValueAtTime(0.12, now);
        g3.gain.exponentialRampToValueAtTime(Math.max(0.0001, 0.02 * vol), now + Math.min(0.25, durationSec * 0.5));
        osc3.connect(g3);
        g3.connect(dest);
        oscillators.push(osc3);
        toneOscillators.push({ osc: osc3, baseFreq: h3Freq });

        const osc4 = ctx.createOscillator();
        osc4.type = 'sine';
        const h4Freq = fundamentalFreq * 4 * inharmonicStretch(4);
        osc4.frequency.setValueAtTime(h4Freq, now);
        const g4 = ctx.createGain();
        g4.gain.setValueAtTime(0.06, now);
        g4.gain.exponentialRampToValueAtTime(0.0001, now + Math.min(0.18, durationSec * 0.4));
        osc4.connect(g4);
        g4.connect(dest);
        oscillators.push(osc4);
        toneOscillators.push({ osc: osc4, baseFreq: h4Freq });

        const osc5 = ctx.createOscillator();
        osc5.type = 'sine';
        const h5Freq = fundamentalFreq * 5 * inharmonicStretch(5);
        osc5.frequency.setValueAtTime(h5Freq, now);
        const g5 = ctx.createGain();
        g5.gain.setValueAtTime(0.03, now);
        g5.gain.exponentialRampToValueAtTime(0.0001, now + Math.min(0.12, durationSec * 0.3));
        osc5.connect(g5);
        g5.connect(dest);
        oscillators.push(osc5);
        toneOscillators.push({ osc: osc5, baseFreq: h5Freq });

        const attack = Math.min(0.01, durationSec * 0.1);
        const decay = Math.min(0.09, durationSec * 0.4);
        const sustainDuration = Math.max(0, durationSec - attack - decay - (durationSec * 0.2));
        const releaseTime = isSlurred
          ? now + durationSec
          : now + attack + decay + sustainDuration;

        masterGain.gain.setValueAtTime(0, now);
        masterGain.gain.linearRampToValueAtTime(0.25 * vol, now + attack);
        masterGain.gain.exponentialRampToValueAtTime(Math.max(0.0001, 0.12 * vol), now + attack + decay);
        masterGain.gain.setValueAtTime(Math.max(0.0001, 0.12 * vol), releaseTime);
        masterGain.gain.linearRampToValueAtTime(0.0001, now + (isSlurred ? durationSec + 0.03 : durationSec));
        break;
      }
    }

    if (isTrill) {
      const trillFreq = midiToFrequency(trillUpperMidi ?? (midi + 2));
      const ratio = trillFreq / fundamentalFreq;
      const step = 0.1;
      let stepIndex = 1;
      for (let t = step; t < durationSec - 0.01; t += step, stepIndex++) {
        const isUpper = stepIndex % 2 === 1;
        toneOscillators.forEach(({ osc, baseFreq }) => {
          osc.frequency.setValueAtTime(isUpper ? baseFreq * ratio : baseFreq, now + t);
        });
      }
    }

    if (isMordent) {
      const lowerFreq = midiToFrequency(midi - 1);
      const ratio = lowerFreq / fundamentalFreq;
      toneOscillators.forEach(({ osc, baseFreq }) => {
        osc.frequency.setValueAtTime(baseFreq, now);
        osc.frequency.setValueAtTime(baseFreq * ratio, now + 0.035);
        osc.frequency.setValueAtTime(baseFreq, now + 0.07);
      });
    }

    if (isTurn) {
      const upperFreq = midiToFrequency(midi + 2);
      const lowerFreq = midiToFrequency(midi - 1);
      const step = Math.min(0.06, durationSec / 5);
      toneOscillators.forEach(({ osc, baseFreq }) => {
        osc.frequency.setValueAtTime(baseFreq * (upperFreq / fundamentalFreq), now);
        osc.frequency.setValueAtTime(baseFreq, now + step);
        osc.frequency.setValueAtTime(baseFreq * (lowerFreq / fundamentalFreq), now + step * 2);
        osc.frequency.setValueAtTime(baseFreq, now + step * 3);
      });
    }

    if (isGlissandoHead) {
      const totalDiff = glissandoTargetMidi! - midi;
      const totalSemitones = Math.abs(totalDiff);
      const cascadeStartSec = durationSec;
      const cascadeDurationSec = Math.max(0.08, totalDurationSec - cascadeStartSec);
      const minStepSec = 0.038;
      const maxSteps = Math.max(1, Math.floor(cascadeDurationSec / minStepSec));
      const numSteps = Math.min(totalSemitones - 1, maxSteps);

      if (numSteps > 0) {
        const stepDt = cascadeDurationSec / (numSteps + 1);
        const stepDur = Math.max(0.045, stepDt * 1.25);

        for (let s = 1; s <= numSteps; s++) {
          const stepPitch = Math.round(midi + s * (totalDiff / (numSteps + 1)));
          const delayMs = (cascadeStartSec + (s - 1) * stepDt) * 1000;
          const wavyMultiplier = glissandoStyle === 'wavy' ? (s % 2 === 0 ? 1.05 : 0.95) : 1.0;
          const stepVol = Math.min(1.0, vol * 0.85 * wavyMultiplier);
          const tId = setTimeout(() => {
            playTone(stepPitch, stepDur, inst, stepVol, true, true);
          }, delayMs);
          activeGlissandoTimeouts.push(tId);
        }
      }
    }

    const stopTime = isSlurred || isTenuto ? now + durationSec + 0.05 : now + durationSec;
    oscillators.forEach((osc) => {
      osc.start(now);
      osc.stop(stopTime);
    });
  } catch (err) {
    console.warn('AudioContext playback error:', err);
  }
}

export function playTremolo(
  midiPitches: number[],
  durationSec: number,
  stepSec: number,
  instrument?: InstrumentType | string,
  volume: number = 1.0,
  targetMidiPitches?: number[]
): void {
  if (midiPitches.length === 0 || durationSec <= 0) return;
  const safeStepSec = Math.max(0.045, Math.min(stepSec, durationSec));
  const steps = Math.max(2, Math.min(160, Math.round(durationSec / safeStepSec)));
  const actualStepSec = durationSec / steps;
  const inst = (instrument || 'piano') as InstrumentType;
  const vol = Math.max(0, Math.min(1, volume));
  const hasTwoNotes = Boolean(targetMidiPitches && targetMidiPitches.length > 0);

  try {
    const ctx = getAudioContext();
    if (ctx) {
      const bus = getMasterBus(ctx);
      if (tryPlaySampledNote(ctx, bus, midiPitches[0], actualStepSec * 1.08, inst, vol, { isSlurred: true, startOffsetSec: 0 })) {
        for (let pIdx = 1; pIdx < midiPitches.length; pIdx++) {
          tryPlaySampledNote(ctx, bus, midiPitches[pIdx], actualStepSec * 1.08, inst, vol, { isSlurred: true, startOffsetSec: 0 });
        }
        for (let s = 1; s < steps; s++) {
          const pitches = hasTwoNotes && s % 2 === 1 ? targetMidiPitches! : midiPitches;
          const rem = Math.max(actualStepSec, durationSec - s * actualStepSec);
          const stepDur = s === steps - 1 ? rem : actualStepSec * 1.08;
          const stepVol = s % 2 === 1 ? vol * 0.94 : vol;
          for (const p of pitches) {
            tryPlaySampledNote(ctx, bus, p, stepDur, inst, stepVol, {
              isSlurred: true,
              startOffsetSec: s * actualStepSec,
            });
          }
        }
        return;
      }
    }
  } catch {
    // Fall back to synthesized strokes below
  }

  for (let s = 0; s < steps; s++) {
    const pitches = hasTwoNotes && s % 2 === 1 ? targetMidiPitches! : midiPitches;
    const stepDur = s === steps - 1 ? Math.max(actualStepSec, durationSec - s * actualStepSec) : actualStepSec * 1.05;
    const stepVol = s % 2 === 1 ? vol * 0.94 : vol;
    const delayMs = s * actualStepSec * 1000;
    if (s === 0) {
      pitches.forEach((p) => playTone(p, stepDur, inst, stepVol, true, false));
    } else {
      const tId = setTimeout(() => {
        pitches.forEach((p) => playTone(p, stepDur, inst, stepVol, true, true));
      }, delayMs);
      activeGlissandoTimeouts.push(tId);
    }
  }
}

export function playPitchAudition(
  diatonicOffset: number,
  clef: ClefType,
  accidental?: AccidentalType,
  keyAccidentalsCount: number = 0,
  instrument?: InstrumentType | string,
  durationSec: number = 0.3,
  volume: number = 1.0,
  semitoneShift: number = 0,
  notehead?: NoteheadType
): void {
  const midi = diatonicOffsetToMidi(diatonicOffset, clef, accidental, keyAccidentalsCount) + semitoneShift;
  playTone(
    midi,
    durationSec,
    instrument,
    volume,
    false,
    false,
    false,
    undefined,
    undefined,
    undefined,
    false,
    false,
    false,
    notehead
  );
}

