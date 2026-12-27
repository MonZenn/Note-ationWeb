/**
 * Pure client-side MP4 Video Exporter for NoteationWeb.
 * Renders synced audio (via OfflineAudioContext) + animated sheet music notation
 * in two selectable modes:
 *   1. Scrolling Ribbon — continuous horizontal staff with glowing playhead & active note highlights
 *   2. Page-Turn — full paginated sheet music pages with moving playhead & automatic page turns
 *
 * Primary encoder: WebCodecs (H.264 + AAC) muxed with `mp4-muxer` (fast-start .mp4).
 * Automatic fallback: MediaRecorder (video/mp4 when supported, else video/webm).
 */

import { Muxer, ArrayBufferTarget } from 'mp4-muxer';
import { Score, NoteElement } from '../../types/score';
import { PlaybackEvent } from '../audio/playback';
import { computeStaffElementPositions } from '../layout/ribbon';
import { wrapScoreIntoPages } from '../layout/pagination';
import { calculatePitchY, STAFF_HEIGHT } from '../layout/geometry';
import { renderScoreToAudioBuffer } from './audioRender';
import { cloneSvgWithInlinedStyles, getEmbeddedMusicFontsCss, renderSheetPageToCanvas } from './svgSnapshot';
import { sanitizeFilename, triggerBlobDownload } from './download';

export type VideoMode = 'ribbon' | 'page';
export type VideoResolution = '1080p' | '720p' | '1080p-vertical';

export const VIDEO_PRESETS: Record<
  VideoResolution,
  { width: number; height: number; bitrate: number; label: string }
> = {
  '1080p': { width: 1920, height: 1080, bitrate: 6_000_000, label: '1080p Landscape (16:9)' },
  '720p': { width: 1280, height: 720, bitrate: 3_500_000, label: '720p Landscape (16:9)' },
  '1080p-vertical': { width: 1080, height: 1920, bitrate: 5_000_000, label: '1080p Vertical (9:16)' },
};

export interface VideoExportOptions {
  mode: VideoMode;
  resolution: VideoResolution;
  fps?: number;
  ribbonContainerEl?: HTMLElement | null;
  pagesContainerEl?: HTMLElement | null;
  onProgress?: (progress: number, stage: string) => void;
  signal?: AbortSignal;
}

export interface VideoExportResult {
  format: 'mp4' | 'webm';
  usedFallback: boolean;
  filename: string;
}

export interface RibbonNoteMarker {
  startTimeSec: number;
  endTimeSec: number;
  staffIndex: number;
  elementIndex: number;
  measureIndex: number;
  x: number;
  width: number;
  pitchYs: number[];
}

export interface RibbonVideoTimeline {
  markers: RibbonNoteMarker[];
  totalContentWidth: number;
  staffCount: number;
}

export interface PageNoteMarker {
  startTimeSec: number;
  endTimeSec: number;
  pageIndex: number;
  systemIndex: number;
  staffIndex: number;
  measureIndex: number;
  x: number;
  width: number;
  relativeSystemIndex: number;
  systemsOnPage: number;
}

export interface PageTurnVideoTimeline {
  markers: PageNoteMarker[];
  pageCount: number;
}

export interface TileSlice {
  x: number;
  width: number;
}

export function computeRibbonTileSlices(totalWidthPx: number, maxTileWidth: number = 4096): TileSlice[] {
  const safeMax = Math.max(256, Math.floor(maxTileWidth));
  const total = Math.max(1, Math.ceil(totalWidthPx));
  const slices: TileSlice[] = [];
  for (let x = 0; x < total; x += safeMax) {
    slices.push({ x, width: Math.min(safeMax, total - x) });
  }
  return slices;
}

export function buildRibbonVideoTimeline(
  score: Score,
  events: PlaybackEvent[],
  centerLineY: number = 90
): RibbonVideoTimeline {
  const staffPositions = score.staves.map((staff) =>
    computeStaffElementPositions(staff.elements, undefined, staff.lyrics, staff.verses)
  );

  let totalContentWidth = 600;
  for (const positions of staffPositions) {
    if (positions.length > 0) {
      const last = positions[positions.length - 1];
      totalContentWidth = Math.max(totalContentWidth, last.x + last.width + 80);
    }
  }

  const markers: RibbonNoteMarker[] = [];
  for (const ev of events) {
    if (ev.isChordSymbol) continue;
    const pos = staffPositions[ev.staffIndex]?.[ev.elementIndex];
    if (!pos) continue;

    const pitchYs: number[] = [];
    if (pos.element.type === 'note') {
      const noteEl = pos.element as NoteElement;
      for (const p of noteEl.pitches) {
        pitchYs.push(calculatePitchY(centerLineY, p.diatonicOffset));
      }
    } else {
      pitchYs.push(centerLineY);
    }

    markers.push({
      startTimeSec: ev.startTimeSec,
      endTimeSec: ev.startTimeSec + Math.max(0.05, ev.durationSec),
      staffIndex: ev.staffIndex,
      elementIndex: ev.elementIndex,
      measureIndex: ev.measureIndex ?? 0,
      x: pos.x + pos.width * 0.35,
      width: pos.width,
      pitchYs,
    });
  }

  markers.sort((a, b) => a.startTimeSec - b.startTimeSec || a.x - b.x);
  return { markers, totalContentWidth, staffCount: score.staves.length };
}

export function sampleRibbonAtTime(
  timeline: RibbonVideoTimeline,
  timeSec: number
): { playheadX: number; activeMarkers: RibbonNoteMarker[]; currentMeasure: number } {
  const { markers } = timeline;
  if (markers.length === 0) {
    return { playheadX: 80, activeMarkers: [], currentMeasure: 0 };
  }

  const activeMarkers = markers.filter((m) => timeSec >= m.startTimeSec && timeSec <= m.endTimeSec);

  // Deduplicate timeline waypoints by startTimeSec (taking average X of simultaneous notes)
  let prevMarker: RibbonNoteMarker | null = null;
  let nextMarker: RibbonNoteMarker | null = null;
  for (const m of markers) {
    if (m.startTimeSec <= timeSec) {
      prevMarker = m;
    } else if (!nextMarker && m.startTimeSec > timeSec) {
      nextMarker = m;
      break;
    }
  }

  let playheadX: number;
  if (!prevMarker) {
    playheadX = markers[0].x;
  } else if (!nextMarker) {
    const progress = Math.min(
      1,
      Math.max(0, (timeSec - prevMarker.startTimeSec) / Math.max(0.05, prevMarker.endTimeSec - prevMarker.startTimeSec))
    );
    playheadX = prevMarker.x + prevMarker.width * 0.5 * progress;
  } else {
    const span = Math.max(0.001, nextMarker.startTimeSec - prevMarker.startTimeSec);
    const alpha = Math.min(1, Math.max(0, (timeSec - prevMarker.startTimeSec) / span));
    // If jumping backwards on a repeat, snap cleanly instead of sliding across the whole score
    if (nextMarker.x < prevMarker.x - 120) {
      playheadX = prevMarker.x + prevMarker.width * 0.4 * alpha;
    } else {
      playheadX = prevMarker.x + (nextMarker.x - prevMarker.x) * alpha;
    }
  }

  const currentMeasure = (activeMarkers[0] ?? prevMarker ?? markers[0]).measureIndex;
  return { playheadX, activeMarkers, currentMeasure };
}

export function buildPageTurnVideoTimeline(
  score: Score,
  events: PlaybackEvent[]
): PageTurnVideoTimeline {
  const pages = wrapScoreIntoPages(score);
  const elemLookup = new Map<
    string,
    { pageIndex: number; systemIndex: number; x: number; width: number; systemsOnPage: number }
  >();

  pages.forEach((page, pageIndex) => {
    const systemsOnPage = Math.max(1, page.systems.length);
    page.systems.forEach((sys, systemIndex) => {
      sys.staves.forEach((sStaff) => {
        const positioned = sStaff.positionedElements ?? [];
        positioned.forEach((p) => {
          if (!elemLookup.has(p.element.id)) {
            elemLookup.set(p.element.id, {
              pageIndex,
              systemIndex,
              x: p.x + p.width * 0.35,
              width: p.width,
              systemsOnPage,
            });
          }
        });
      });
    });
  });

  const markers: PageNoteMarker[] = [];
  for (const ev of events) {
    if (ev.isChordSymbol) continue;
    const elem = score.staves[ev.staffIndex]?.elements[ev.elementIndex];
    if (!elem) continue;
    const loc = elemLookup.get(elem.id);
    if (!loc) continue;

    markers.push({
      startTimeSec: ev.startTimeSec,
      endTimeSec: ev.startTimeSec + Math.max(0.05, ev.durationSec),
      pageIndex: loc.pageIndex,
      systemIndex: loc.systemIndex,
      staffIndex: ev.staffIndex,
      measureIndex: ev.measureIndex ?? 0,
      x: loc.x,
      width: loc.width,
      relativeSystemIndex: loc.systemIndex,
      systemsOnPage: loc.systemsOnPage,
    });
  }

  markers.sort((a, b) => a.startTimeSec - b.startTimeSec);
  return { markers, pageCount: Math.max(1, pages.length) };
}

export function samplePageTurnAtTime(
  timeline: PageTurnVideoTimeline,
  timeSec: number
): { pageIndex: number; activeMarkers: PageNoteMarker[]; currentMeasure: number } {
  if (timeline.markers.length === 0) {
    return { pageIndex: 0, activeMarkers: [], currentMeasure: 0 };
  }

  const activeMarkers = timeline.markers.filter(
    (m) => timeSec >= m.startTimeSec && timeSec <= m.endTimeSec
  );

  let latest: PageNoteMarker = timeline.markers[0];
  for (const m of timeline.markers) {
    if (m.startTimeSec <= timeSec) {
      latest = m;
    } else {
      break;
    }
  }

  const ref = activeMarkers[0] ?? latest;
  return {
    pageIndex: Math.min(timeline.pageCount - 1, Math.max(0, ref.pageIndex)),
    activeMarkers,
    currentMeasure: ref.measureIndex,
  };
}

export interface VideoSupportInfo {
  webCodecs: boolean;
  mediaRecorder: boolean;
  preferredExtension: 'mp4' | 'webm';
}

export function detectVideoExportSupport(): VideoSupportInfo {
  const webCodecs =
    typeof VideoEncoder !== 'undefined' &&
    typeof AudioEncoder !== 'undefined' &&
    typeof VideoFrame !== 'undefined' &&
    typeof AudioData !== 'undefined';

  const mediaRecorder = typeof MediaRecorder !== 'undefined';
  const mrSupportsMp4 =
    mediaRecorder &&
    typeof MediaRecorder.isTypeSupported === 'function' &&
    (MediaRecorder.isTypeSupported('video/mp4;codecs=avc1.42E01E,mp4a.40.2') ||
      MediaRecorder.isTypeSupported('video/mp4'));

  return {
    webCodecs,
    mediaRecorder,
    preferredExtension: webCodecs || mrSupportsMp4 ? 'mp4' : 'webm',
  };
}

function formatClock(sec: number): string {
  const clamped = Math.max(0, Math.floor(sec));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

async function rasterizeSvgSliceToCanvas(
  svgEl: SVGSVGElement,
  sliceX: number,
  sliceWidth: number,
  height: number,
  dpiScale: number,
  embeddedFontCss: string
): Promise<HTMLCanvasElement> {
  const clone = cloneSvgWithInlinedStyles(svgEl, sliceWidth, height, embeddedFontCss);
  clone.setAttribute('width', String(sliceWidth));
  clone.setAttribute('height', String(height));
  clone.setAttribute('viewBox', `${sliceX} 0 ${sliceWidth} ${height}`);

  const xml = new XMLSerializer().serializeToString(clone);
  const blob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = reject;
      image.src = url;
    });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(sliceWidth * dpiScale));
    canvas.height = Math.max(1, Math.round(height * dpiScale));
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.scale(dpiScale, dpiScale);
      ctx.drawImage(img, 0, 0, sliceWidth, height);
    }
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

interface RibbonRasterAsset {
  staffHeight: number;
  totalWidth: number;
  staves: { slices: { x: number; width: number; canvas: HTMLCanvasElement }[] }[];
}

async function prepareRibbonRasterAssets(
  ribbonContainerEl: HTMLElement | null | undefined,
  timeline: RibbonVideoTimeline
): Promise<RibbonRasterAsset> {
  const svgs = ribbonContainerEl
    ? (Array.from(ribbonContainerEl.querySelectorAll('svg')) as SVGSVGElement[]).filter(
        (s) => !s.closest('.no-print') && (Number(s.getAttribute('width')) || s.getBoundingClientRect().width) > 100
      )
    : [];

  const totalWidth = Math.max(
    timeline.totalContentWidth,
    ...svgs.map((s) => Number(s.getAttribute('width')) || Math.round(s.getBoundingClientRect().width) || 0)
  );
  const staffHeight =
    svgs.length > 0
      ? Math.max(STAFF_HEIGHT, Number(svgs[0].getAttribute('height')) || Math.round(svgs[0].getBoundingClientRect().height) || STAFF_HEIGHT)
      : STAFF_HEIGHT;

  const slices = computeRibbonTileSlices(totalWidth, 3072);
  const dpiScale = 2;
  const embeddedFontCss = await getEmbeddedMusicFontsCss();
  const staves: RibbonRasterAsset['staves'] = [];

  for (const svg of svgs) {
    const staffSlices: { x: number; width: number; canvas: HTMLCanvasElement }[] = [];
    for (const slice of slices) {
      try {
        const canvas = await rasterizeSvgSliceToCanvas(
          svg,
          slice.x,
          slice.width,
          staffHeight,
          dpiScale,
          embeddedFontCss
        );
        staffSlices.push({ x: slice.x, width: slice.width, canvas });
      } catch {
        // Skip failed tile gracefully
      }
    }
    staves.push({ slices: staffSlices });
  }

  return { staffHeight, totalWidth, staves };
}

function drawHeaderAndFooter(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  score: Score,
  timeSec: number,
  durationSec: number,
  currentMeasure: number,
  subtitleBadge: string
): { headerH: number; footerH: number } {
  const isVertical = height > width;
  const headerH = isVertical ? 140 : 88;
  const footerH = isVertical ? 100 : 68;

  // Header bar
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, width, headerH);

  ctx.fillStyle = '#ffffff';
  ctx.font = `700 ${isVertical ? 38 : 30}px system-ui, -apple-system, sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(score.info?.title || 'Untitled Score', 36, headerH * 0.38);

  ctx.fillStyle = '#94a3b8';
  ctx.font = `500 ${isVertical ? 24 : 18}px system-ui, -apple-system, sans-serif`;
  const composerLine = [score.info?.composer, `♩ = ${score.info?.tempo || 120}`]
    .filter(Boolean)
    .join('  •  ');
  ctx.fillText(composerLine, 36, headerH * 0.74);

  // Right badge (Measure + Mode/Page)
  ctx.fillStyle = '#1e293b';
  const badgeW = isVertical ? 260 : 230;
  const badgeH = isVertical ? 56 : 42;
  const badgeX = width - badgeW - 32;
  const badgeY = (headerH - badgeH) / 2;
  ctx.beginPath();
  ctx.roundRect(badgeX, badgeY, badgeW, badgeH, 10);
  ctx.fill();

  ctx.fillStyle = '#60a5fa';
  ctx.font = `700 ${isVertical ? 24 : 19}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(`M${currentMeasure + 1}  •  ${subtitleBadge}`, badgeX + badgeW / 2, badgeY + badgeH / 2);
  ctx.textAlign = 'left';

  // Footer bar with progress bar
  const footerY = height - footerH;
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, footerY, width, footerH);

  const barX = 36;
  const barW = width - 220;
  const barH = 8;
  const barY = footerY + (footerH - barH) / 2;
  const ratio = Math.min(1, Math.max(0, timeSec / Math.max(0.01, durationSec)));

  ctx.fillStyle = '#334155';
  ctx.beginPath();
  ctx.roundRect(barX, barY, barW, barH, 4);
  ctx.fill();

  ctx.fillStyle = '#3b82f6';
  ctx.beginPath();
  ctx.roundRect(barX, barY, Math.max(8, barW * ratio), barH, 4);
  ctx.fill();

  ctx.fillStyle = '#cbd5e1';
  ctx.font = `600 ${isVertical ? 22 : 18}px ui-monospace, monospace`;
  ctx.textAlign = 'right';
  ctx.fillText(`${formatClock(timeSec)} / ${formatClock(durationSec)}`, width - 36, footerY + footerH / 2);
  ctx.textAlign = 'left';

  return { headerH, footerH };
}

function drawRibbonFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  score: Score,
  timeline: RibbonVideoTimeline,
  assets: RibbonRasterAsset,
  timeSec: number,
  durationSec: number
): void {
  const { playheadX, activeMarkers, currentMeasure } = sampleRibbonAtTime(timeline, timeSec);

  // Clean paper background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  const { headerH, footerH } = drawHeaderAndFooter(
    ctx,
    width,
    height,
    score,
    timeSec,
    durationSec,
    currentMeasure,
    'Ribbon'
  );

  const viewportTop = headerH + 24;
  const viewportH = height - headerH - footerH - 48;
  const staffCount = Math.max(1, assets.staves.length || timeline.staffCount);
  const staffGap = 18;
  const totalUnscaledH = staffCount * assets.staffHeight + (staffCount - 1) * staffGap;
  const zoom = Math.min(2.1, Math.max(0.85, (viewportH * 0.88) / Math.max(1, totalUnscaledH)));

  const scaledTotalH = totalUnscaledH * zoom;
  const startY = viewportTop + Math.max(0, (viewportH - scaledTotalH) / 2);

  // Keep playhead anchored at 30% from the left edge
  const playheadScreenX = width * 0.30;
  const scrollOffsetX = playheadX * zoom - playheadScreenX;

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, headerH, width, height - headerH - footerH);
  ctx.clip();

  // Draw staff tiles
  assets.staves.forEach((staffAsset, sIdx) => {
    const sy = startY + sIdx * (assets.staffHeight + staffGap) * zoom;
    const sh = assets.staffHeight * zoom;

    for (const slice of staffAsset.slices) {
      const dx = slice.x * zoom - scrollOffsetX;
      const dw = slice.width * zoom;
      if (dx + dw < -20 || dx > width + 20) continue;
      ctx.drawImage(slice.canvas, dx, sy, dw, sh);
    }
  });

  // Glowing vertical playhead line
  ctx.save();
  ctx.fillStyle = 'rgba(37, 99, 235, 0.14)';
  ctx.fillRect(playheadScreenX - 10, startY - 12, 20, scaledTotalH + 24);
  ctx.strokeStyle = '#2563eb';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(playheadScreenX, startY - 14);
  ctx.lineTo(playheadScreenX, startY + scaledTotalH + 14);
  ctx.stroke();
  ctx.restore();

  // Highlight active sounding notes with soft blue halos
  for (const m of activeMarkers) {
    const sy = startY + m.staffIndex * (assets.staffHeight + staffGap) * zoom;
    const nx = m.x * zoom - scrollOffsetX;
    for (const py of m.pitchYs) {
      const ny = sy + py * zoom;
      ctx.save();
      ctx.fillStyle = 'rgba(37, 99, 235, 0.28)';
      ctx.beginPath();
      ctx.arc(nx, ny, 14 * zoom, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#2563eb';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(nx, ny, 9 * zoom, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  ctx.restore();
}

function drawPageTurnFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  score: Score,
  timeline: PageTurnVideoTimeline,
  pageCanvases: HTMLCanvasElement[],
  timeSec: number,
  durationSec: number
): void {
  const { pageIndex, activeMarkers, currentMeasure } = samplePageTurnAtTime(timeline, timeSec);

  // Soft studio backdrop
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(0, 0, width, height);

  const totalPages = Math.max(1, pageCanvases.length);
  const { headerH, footerH } = drawHeaderAndFooter(
    ctx,
    width,
    height,
    score,
    timeSec,
    durationSec,
    currentMeasure,
    `Pg ${pageIndex + 1}/${totalPages}`
  );

  const pageCanvas = pageCanvases[Math.min(pageIndex, pageCanvases.length - 1)];
  if (!pageCanvas) return;

  const pad = 28;
  const availW = width - pad * 2;
  const availH = height - headerH - footerH - pad * 2;
  const scale = Math.min(availW / pageCanvas.width, availH / pageCanvas.height);
  const drawW = pageCanvas.width * scale;
  const drawH = pageCanvas.height * scale;
  const drawX = (width - drawW) / 2;
  const drawY = headerH + pad + (availH - drawH) / 2;

  // Paper shadow & sheet page
  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.22)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(drawX, drawY, drawW, drawH);
  ctx.restore();

  ctx.drawImage(pageCanvas, drawX, drawY, drawW, drawH);

  // Overlay active note highlight on current system
  if (activeMarkers.length > 0) {
    const m = activeMarkers[0];
    // Approximate vertical band for the active system on the page
    const headerRatio = pageIndex === 0 ? 0.16 : 0.08;
    const bodyRatio = 0.88 - headerRatio;
    const sysBandH = (drawH * bodyRatio) / Math.max(1, m.systemsOnPage);
    const sysTop = drawY + drawH * headerRatio + m.relativeSystemIndex * sysBandH;
    const normX = Math.min(0.95, Math.max(0.06, m.x / 780));
    const markerX = drawX + drawW * normX;

    ctx.save();
    ctx.fillStyle = 'rgba(37, 99, 235, 0.18)';
    ctx.fillRect(markerX - 10, sysTop, 20, Math.max(36, sysBandH * 0.72));
    ctx.strokeStyle = '#2563eb';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(markerX, sysTop);
    ctx.lineTo(markerX, sysTop + Math.max(36, sysBandH * 0.72));
    ctx.stroke();
    ctx.restore();
  }
}

function yieldToMain(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

async function encodeWithWebCodecs(
  canvas: HTMLCanvasElement,
  audioBuffer: AudioBuffer,
  durationSec: number,
  fps: number,
  bitrate: number,
  renderFrame: (timeSec: number) => void,
  onProgress?: (p: number, stage: string) => void,
  signal?: AbortSignal
): Promise<Blob> {
  const width = canvas.width;
  const height = canvas.height;
  const sampleRate = audioBuffer.sampleRate;
  const numChannels = Math.min(2, Math.max(1, audioBuffer.numberOfChannels));

  // Probe H.264 profile support
  let videoCodec = 'avc1.640028';
  const highCheck = await VideoEncoder.isConfigSupported({
    codec: videoCodec,
    width,
    height,
    bitrate,
    framerate: fps,
  });
  if (!highCheck.supported) {
    videoCodec = 'avc1.42001f';
    const baseCheck = await VideoEncoder.isConfigSupported({
      codec: videoCodec,
      width,
      height,
      bitrate,
      framerate: fps,
    });
    if (!baseCheck.supported) {
      throw new Error('H.264 VideoEncoder not supported');
    }
  }

  // Probe AAC audio codec support
  let audioCodecString = 'mp4a.40.2';
  let muxerAudioCodec: 'aac' | 'opus' = 'aac';
  const aacCheck = await AudioEncoder.isConfigSupported({
    codec: audioCodecString,
    sampleRate,
    numberOfChannels: numChannels,
    bitrate: 192_000,
  });
  if (!aacCheck.supported) {
    audioCodecString = 'opus';
    muxerAudioCodec = 'opus';
    const opusCheck = await AudioEncoder.isConfigSupported({
      codec: audioCodecString,
      sampleRate,
      numberOfChannels: numChannels,
      bitrate: 128_000,
    });
    if (!opusCheck.supported) {
      throw new Error('AudioEncoder not supported');
    }
  }

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: { codec: 'avc', width, height, frameRate: fps },
    audio: { codec: muxerAudioCodec, numberOfChannels: numChannels, sampleRate },
    fastStart: 'in-memory',
  });

  let encoderError: Error | null = null;
  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (err) => {
      encoderError = err instanceof Error ? err : new Error(String(err));
    },
  });
  videoEncoder.configure({
    codec: videoCodec,
    width,
    height,
    bitrate,
    framerate: fps,
  });

  const audioEncoder = new AudioEncoder({
    output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
    error: (err) => {
      encoderError = err instanceof Error ? err : new Error(String(err));
    },
  });
  audioEncoder.configure({
    codec: audioCodecString,
    sampleRate,
    numberOfChannels: numChannels,
    bitrate: muxerAudioCodec === 'aac' ? 192_000 : 128_000,
  });

  try {
    // 1. Encode audio chunks (f32-planar)
    onProgress?.(0.32, 'Encoding audio track…');
    const chunkSize = 4096;
    const totalSamples = audioBuffer.length;
    const ch0 = audioBuffer.getChannelData(0);
    const ch1 = numChannels > 1 ? audioBuffer.getChannelData(1) : ch0;

    for (let offset = 0; offset < totalSamples; offset += chunkSize) {
      if (signal?.aborted) throw new DOMException('Export cancelled', 'AbortError');
      if (encoderError) throw encoderError;

      const frames = Math.min(chunkSize, totalSamples - offset);
      const planar = new Float32Array(frames * numChannels);
      planar.set(ch0.subarray(offset, offset + frames), 0);
      if (numChannels > 1) {
        planar.set(ch1.subarray(offset, offset + frames), frames);
      }

      const audioData = new AudioData({
        format: 'f32-planar',
        sampleRate,
        numberOfFrames: frames,
        numberOfChannels: numChannels,
        timestamp: Math.round((offset / sampleRate) * 1_000_000),
        data: planar,
      });
      audioEncoder.encode(audioData);
      audioData.close();
    }

    // 2. Encode video frames
    const totalFrames = Math.max(1, Math.ceil(durationSec * fps));
    const frameDurationUs = Math.round(1_000_000 / fps);

    for (let f = 0; f < totalFrames; f++) {
      if (signal?.aborted) throw new DOMException('Export cancelled', 'AbortError');
      if (encoderError) throw encoderError;

      const timeSec = f / fps;
      renderFrame(timeSec);

      const frame = new VideoFrame(canvas, {
        timestamp: f * frameDurationUs,
        duration: frameDurationUs,
      });
      videoEncoder.encode(frame, { keyFrame: f % (fps * 2) === 0 });
      frame.close();

      // Backpressure guard & UI yield
      while (videoEncoder.encodeQueueSize > 12) {
        await yieldToMain();
      }
      if (f % 6 === 0) {
        onProgress?.(0.38 + (f / totalFrames) * 0.54, `Rendering frame ${f + 1} / ${totalFrames}…`);
        await yieldToMain();
      }
    }

    onProgress?.(0.94, 'Finalizing MP4…');
    await videoEncoder.flush();
    await audioEncoder.flush();
    if (encoderError) throw encoderError;

    muxer.finalize();
    return new Blob([target.buffer], { type: 'video/mp4' });
  } finally {
    try { videoEncoder.close(); } catch { /* ignore */ }
    try { audioEncoder.close(); } catch { /* ignore */ }
  }
}

async function encodeWithMediaRecorderFallback(
  canvas: HTMLCanvasElement,
  audioBuffer: AudioBuffer,
  durationSec: number,
  fps: number,
  renderFrame: (timeSec: number) => void,
  onProgress?: (p: number, stage: string) => void,
  signal?: AbortSignal
): Promise<{ blob: Blob; format: 'mp4' | 'webm' }> {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  const dest = ctx.createMediaStreamDestination();
  const source = ctx.createBufferSource();
  source.buffer = audioBuffer;
  source.connect(dest);

  const videoStream = canvas.captureStream(fps);
  const combined = new MediaStream([
    ...videoStream.getVideoTracks(),
    ...dest.stream.getAudioTracks(),
  ]);

  const mp4Mime = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4'].find(
    (m) => typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(m)
  );
  const webmMime = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find(
    (m) => typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(m)
  );
  const mimeType = mp4Mime || webmMime || '';
  const format: 'mp4' | 'webm' = mp4Mime ? 'mp4' : 'webm';

  const recorder = new MediaRecorder(combined, mimeType ? { mimeType } : undefined);
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  return new Promise<{ blob: Blob; format: 'mp4' | 'webm' }>((resolve, reject) => {
    let rafId = 0;
    const cleanup = () => {
      cancelAnimationFrame(rafId);
      try { source.stop(); } catch { /* ignore */ }
      try { void ctx.close(); } catch { /* ignore */ }
    };

    const onAbort = () => {
      cleanup();
      try { recorder.stop(); } catch { /* ignore */ }
      reject(new DOMException('Export cancelled', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });

    recorder.onstop = () => {
      signal?.removeEventListener('abort', onAbort);
      cleanup();
      if (signal?.aborted) return;
      resolve({ blob: new Blob(chunks, { type: mimeType || `video/${format}` }), format });
    };
    recorder.onerror = () => {
      signal?.removeEventListener('abort', onAbort);
      cleanup();
      reject(new Error('MediaRecorder video encoding failed'));
    };

    renderFrame(0);
    recorder.start(250);
    const startWall = performance.now();
    source.start();

    const tick = () => {
      if (signal?.aborted) return;
      const elapsed = (performance.now() - startWall) / 1000;
      renderFrame(Math.min(durationSec, elapsed));
      onProgress?.(
        0.38 + Math.min(0.56, (elapsed / Math.max(0.1, durationSec)) * 0.56),
        `Recording video (${Math.min(100, Math.round((elapsed / Math.max(0.1, durationSec)) * 100))}%)…`
      );
      if (elapsed >= durationSec) {
        recorder.stop();
        return;
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
  });
}

export async function exportScoreToVideo(
  score: Score,
  options: VideoExportOptions
): Promise<VideoExportResult> {
  const { mode, resolution, fps = 30, ribbonContainerEl, pagesContainerEl, onProgress, signal } = options;
  const preset = VIDEO_PRESETS[resolution];

  // Step 1: Render offline audio once for exact sync
  const { audioBuffer, events, durationSec } = await renderScoreToAudioBuffer(score, {
    signal,
    onProgress: (p, stage) => onProgress?.(p * 0.25, stage),
  });

  if (signal?.aborted) throw new DOMException('Export cancelled', 'AbortError');

  // Step 2: Prepare notation visuals
  onProgress?.(0.28, 'Preparing notation frames…');
  const canvas = document.createElement('canvas');
  canvas.width = preset.width;
  canvas.height = preset.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  let renderFrame: (timeSec: number) => void;

  if (mode === 'page') {
    const pageTimeline = buildPageTurnVideoTimeline(score, events);
    const pageEls = pagesContainerEl
      ? (Array.from(pagesContainerEl.querySelectorAll('.sheet-page')) as HTMLElement[])
      : [];
    const pageCanvases: HTMLCanvasElement[] = [];
    for (const el of pageEls) {
      const rendered = await renderSheetPageToCanvas(el, 2);
      pageCanvases.push(rendered.canvas);
    }
    renderFrame = (t: number) =>
      drawPageTurnFrame(ctx, preset.width, preset.height, score, pageTimeline, pageCanvases, t, durationSec);
  } else {
    const ribbonTimeline = buildRibbonVideoTimeline(score, events);
    const ribbonAssets = await prepareRibbonRasterAssets(ribbonContainerEl, ribbonTimeline);
    renderFrame = (t: number) =>
      drawRibbonFrame(ctx, preset.width, preset.height, score, ribbonTimeline, ribbonAssets, t, durationSec);
  }

  if (signal?.aborted) throw new DOMException('Export cancelled', 'AbortError');

  // Step 3: Encode (WebCodecs primary, MediaRecorder fallback)
  const support = detectVideoExportSupport();
  let blob: Blob;
  let format: 'mp4' | 'webm' = 'mp4';
  let usedFallback = false;

  if (support.webCodecs) {
    try {
      blob = await encodeWithWebCodecs(
        canvas,
        audioBuffer,
        durationSec,
        fps,
        preset.bitrate,
        renderFrame,
        onProgress,
        signal
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
      if (!support.mediaRecorder) throw err;
      usedFallback = true;
      const fallback = await encodeWithMediaRecorderFallback(
        canvas,
        audioBuffer,
        durationSec,
        fps,
        renderFrame,
        onProgress,
        signal
      );
      blob = fallback.blob;
      format = fallback.format;
    }
  } else if (support.mediaRecorder) {
    usedFallback = true;
    const fallback = await encodeWithMediaRecorderFallback(
      canvas,
      audioBuffer,
      durationSec,
      fps,
      renderFrame,
      onProgress,
      signal
    );
    blob = fallback.blob;
    format = fallback.format;
  } else {
    throw new Error('Video export is not supported in this browser (neither WebCodecs nor MediaRecorder available).');
  }

  const filename = `${sanitizeFilename(score.info?.title, 'Score')}.${format}`;
  triggerBlobDownload(blob, filename);
  onProgress?.(1.0, `${format.toUpperCase()} ready`);
  return { format, usedFallback, filename };
}
