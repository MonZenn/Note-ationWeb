/**
 * Pure TypeScript 16-bit PCM Stereo RIFF/WAV encoder for NoteationWeb.
 */

import { Score } from '../../types/score';
import { renderScoreToAudioBuffer, AudioRenderOptions } from './audioRender';
import { sanitizeFilename, triggerBlobDownload } from './download';

function writeAscii(view: DataView, offset: number, str: string): void {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

export function encodeAudioBufferToWav(audioBuffer: AudioBuffer): Blob {
  const numChannels = Math.min(2, Math.max(1, audioBuffer.numberOfChannels));
  const sampleRate = audioBuffer.sampleRate;
  const numFrames = audioBuffer.length;
  const bytesPerSample = 2; // 16-bit PCM
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = numFrames * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  // RIFF chunk descriptor
  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, 'WAVE');

  // fmt sub-chunk
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // AudioFormat = 1 (PCM)
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true); // ByteRate
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // BitsPerSample

  // data sub-chunk
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  const channels: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch++) {
    channels.push(audioBuffer.getChannelData(ch));
  }

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, channels[ch][i]));
      const int16 = sample < 0 ? Math.round(sample * 0x8000) : Math.round(sample * 0x7fff);
      view.setInt16(offset, int16, true);
      offset += 2;
    }
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

export async function exportScoreToWav(
  score: Score,
  options?: AudioRenderOptions
): Promise<void> {
  const { audioBuffer } = await renderScoreToAudioBuffer(score, {
    ...options,
    onProgress: (p, stage) => options?.onProgress?.(p * 0.85, stage),
  });

  if (options?.signal?.aborted) {
    throw new DOMException('Export cancelled', 'AbortError');
  }

  options?.onProgress?.(0.92, 'Encoding WAV…');
  const blob = encodeAudioBufferToWav(audioBuffer);
  const filename = `${sanitizeFilename(score.info?.title, 'Score')}.wav`;
  triggerBlobDownload(blob, filename);
  options?.onProgress?.(1.0, 'WAV ready');
}
