/**
 * Pure client-side MP3 encoder using @breezystack/lamejs.
 * Encodes in responsive async chunks with progress callbacks and AbortSignal support.
 */

import { Mp3Encoder } from '@breezystack/lamejs';
import { Score } from '../../types/score';
import { renderScoreToAudioBuffer, AudioRenderOptions } from './audioRender';
import { sanitizeFilename, triggerBlobDownload } from './download';

export type Mp3BitrateKbps = 128 | 192 | 320;

export interface Mp3EncodeOptions {
  bitrateKbps?: Mp3BitrateKbps;
  onProgress?: (progress: number) => void;
  signal?: AbortSignal;
}

function floatToInt16(floatData: Float32Array, start: number, length: number): Int16Array {
  const out = new Int16Array(length);
  for (let i = 0; i < length; i++) {
    const s = Math.max(-1, Math.min(1, floatData[start + i] || 0));
    out[i] = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff);
  }
  return out;
}

function yieldToMain(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export async function encodeAudioBufferToMp3(
  audioBuffer: AudioBuffer,
  options: Mp3EncodeOptions = {}
): Promise<Blob> {
  const { bitrateKbps = 192, onProgress, signal } = options;
  const numChannels = Math.min(2, Math.max(1, audioBuffer.numberOfChannels));
  const sampleRate = audioBuffer.sampleRate;
  const encoder = new Mp3Encoder(numChannels, sampleRate, bitrateKbps);

  const leftFloat = audioBuffer.getChannelData(0);
  const rightFloat = numChannels > 1 ? audioBuffer.getChannelData(1) : leftFloat;
  const totalSamples = audioBuffer.length;
  const blockSize = 1152;
  const blocksPerYield = 24;
  const chunks: Uint8Array[] = [];

  let blockCount = 0;
  for (let i = 0; i < totalSamples; i += blockSize) {
    if (signal?.aborted) {
      throw new DOMException('Export cancelled', 'AbortError');
    }

    const len = Math.min(blockSize, totalSamples - i);
    const leftInt16 = floatToInt16(leftFloat, i, len);
    const mp3buf =
      numChannels > 1
        ? encoder.encodeBuffer(leftInt16, floatToInt16(rightFloat, i, len))
        : encoder.encodeBuffer(leftInt16);

    if (mp3buf.length > 0) {
      chunks.push(new Uint8Array(mp3buf));
    }

    blockCount++;
    if (blockCount % blocksPerYield === 0) {
      onProgress?.(Math.min(0.98, i / Math.max(1, totalSamples)));
      await yieldToMain();
    }
  }

  const tail = encoder.flush();
  if (tail.length > 0) {
    chunks.push(new Uint8Array(tail));
  }

  onProgress?.(1.0);
  const blobParts: BlobPart[] = chunks.map((c) => c.buffer as ArrayBuffer);
  return new Blob(blobParts, { type: 'audio/mpeg' });
}

export async function exportScoreToMp3(
  score: Score,
  options?: AudioRenderOptions & { bitrateKbps?: Mp3BitrateKbps }
): Promise<void> {
  const { audioBuffer } = await renderScoreToAudioBuffer(score, {
    ...options,
    onProgress: (p, stage) => options?.onProgress?.(p * 0.55, stage),
  });

  if (options?.signal?.aborted) {
    throw new DOMException('Export cancelled', 'AbortError');
  }

  const blob = await encodeAudioBufferToMp3(audioBuffer, {
    bitrateKbps: options?.bitrateKbps ?? 192,
    signal: options?.signal,
    onProgress: (p) => options?.onProgress?.(0.55 + p * 0.45, `Encoding MP3 (${Math.round(p * 100)}%)…`),
  });

  const filename = `${sanitizeFilename(score.info?.title, 'Score')}.mp3`;
  triggerBlobDownload(blob, filename);
}
