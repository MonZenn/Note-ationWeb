import React, { useState, useRef, useMemo } from 'react';
import {
  X,
  Music,
  Film,
  FileCode2,
  Image as ImageIcon,
  FileText,
  Download,
  Loader2,
  AlertCircle,
  CheckCircle2,
  FileAudio,
  Sliders,
} from 'lucide-react';
import { Score } from '../../types/score';
import { downloadScoreFile } from '../../engine/persistence/fileIo';
import { exportScoreToMidi } from '../../engine/export/midiExport';
import { serializeScoreToMusicXml, exportScoreToMusicXml } from '../../engine/export/musicXmlExport';
import { exportScoreToWav } from '../../engine/export/wavExport';
import { exportScoreToMp3, Mp3BitrateKbps } from '../../engine/export/mp3Export';
import { exportSheetPagesToPdf } from '../../engine/export/pdfExport';
import {
  exportSheetPagesToPng,
  exportSheetPagesToSvg,
  ImageDpiScale,
} from '../../engine/export/imageExport';
import {
  exportScoreToVideo,
  detectVideoExportSupport,
  VIDEO_PRESETS,
  VideoMode,
  VideoResolution,
} from '../../engine/export/videoExport';

export type ExportTab = 'audio' | 'video' | 'notation' | 'sheet';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  score: Score;
  getRibbonContainer: () => HTMLElement | null;
  getPagesContainer: () => HTMLElement | null;
}

export const ExportModal: React.FC<Props> = ({
  isOpen,
  onClose,
  score,
  getRibbonContainer,
  getPagesContainer,
}) => {
  const [activeTab, setActiveTab] = useState<ExportTab>('audio');
  const [mp3Bitrate, setMp3Bitrate] = useState<Mp3BitrateKbps>(192);
  const [videoMode, setVideoMode] = useState<VideoMode>('ribbon');
  const [videoResolution, setVideoResolution] = useState<VideoResolution>('1080p');
  const [pngScale, setPngScale] = useState<ImageDpiScale>(2);
  const [pageScope, setPageScope] = useState<'all' | 'first'>('all');

  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [progress, setProgress] = useState<number>(0);
  const [statusLabel, setStatusLabel] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  const hasPlayableNotes = useMemo(
    () =>
      score.staves.some(
        (s) => !s.muted && s.elements.some((el) => el.type === 'note')
      ),
    [score]
  );

  const videoSupport = useMemo(() => detectVideoExportSupport(), []);

  if (!isOpen) return null;

  const runAsyncExport = async (
    task: (signal: AbortSignal, onProgress: (p: number, stage: string) => void) => Promise<string>
  ) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setIsExporting(true);
    setProgress(0.02);
    setStatusLabel('Preparing export…');

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const msg = await task(controller.signal, (p, stage) => {
        setProgress(Math.min(1, Math.max(0, p)));
        setStatusLabel(stage);
      });
      setSuccessMsg(msg);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setStatusLabel('Export cancelled');
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Export failed');
      }
    } finally {
      abortRef.current = null;
      setIsExporting(false);
    }
  };

  const handleCancel = () => {
    abortRef.current?.abort();
  };

  const handleClose = () => {
    if (isExporting) {
      abortRef.current?.abort();
    }
    setErrorMsg(null);
    setSuccessMsg(null);
    onClose();
  };

  const handleExportMp3 = () =>
    runAsyncExport(async (signal, onProgress) => {
      await exportScoreToMp3(score, { bitrateKbps: mp3Bitrate, signal, onProgress });
      return `Exported MP3 (${mp3Bitrate} kbps)`;
    });

  const handleExportWav = () =>
    runAsyncExport(async (signal, onProgress) => {
      await exportScoreToWav(score, { signal, onProgress });
      return 'Exported lossless 16-bit WAV';
    });

  const handleExportVideo = () =>
    runAsyncExport(async (signal, onProgress) => {
      const result = await exportScoreToVideo(score, {
        mode: videoMode,
        resolution: videoResolution,
        ribbonContainerEl: getRibbonContainer(),
        pagesContainerEl: getPagesContainer(),
        signal,
        onProgress,
      });
      return result.usedFallback && result.format === 'webm'
        ? `Exported ${result.filename} (browser MediaRecorder WebM fallback)`
        : `Exported ${result.filename}`;
    });

  const handleExportMidi = () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      exportScoreToMidi(score);
      setSuccessMsg('Exported Standard MIDI File (.mid)');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'MIDI export failed');
    }
  };

  const handleExportMusicXml = () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      // Quick sanity check before download
      serializeScoreToMusicXml(score);
      exportScoreToMusicXml(score);
      setSuccessMsg('Exported MusicXML 4.0 (.musicxml)');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'MusicXML export failed');
    }
  };

  const handleExportNoteweb = () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    downloadScoreFile(score);
    setSuccessMsg('Saved NoteationWeb project (.noteweb)');
  };

  const handleExportPdf = () =>
    runAsyncExport(async (_signal, onProgress) => {
      const pagesEl = getPagesContainer();
      if (!pagesEl) throw new Error('Sheet music pages are not ready to render.');
      onProgress(0.3, 'Rendering PDF pages…');
      const ok = await exportSheetPagesToPdf(pagesEl, score.info?.title || 'Score');
      if (!ok) throw new Error('No sheet music pages found to export.');
      onProgress(1, 'PDF ready');
      return 'Exported PDF sheet music (.pdf)';
    });

  const handleExportPng = () =>
    runAsyncExport(async (_signal, onProgress) => {
      const pagesEl = getPagesContainer();
      if (!pagesEl) throw new Error('Sheet music pages are not ready to render.');
      const count = await exportSheetPagesToPng(pagesEl, {
        title: score.info?.title || 'Score',
        dpiScale: pngScale,
        pageScope,
        onProgress,
      });
      if (count === 0) throw new Error('No sheet music pages found to export.');
      return `Exported ${count} PNG image${count > 1 ? 's' : ''} (${pngScale}× DPI)`;
    });

  const handleExportSvg = () =>
    runAsyncExport(async (_signal, onProgress) => {
      const pagesEl = getPagesContainer();
      if (!pagesEl) throw new Error('Sheet music pages are not ready to render.');
      const count = await exportSheetPagesToSvg(pagesEl, {
        title: score.info?.title || 'Score',
        pageScope,
        onProgress,
      });
      if (count === 0) throw new Error('No sheet music pages found to export.');
      return `Exported ${count} vector SVG file${count > 1 ? 's' : ''}`;
    });

  const tabs: { id: ExportTab; label: string; icon: React.ReactNode }[] = [
    { id: 'audio', label: 'Audio', icon: <FileAudio className="w-4 h-4" /> },
    { id: 'video', label: 'Video (MP4)', icon: <Film className="w-4 h-4" /> },
    { id: 'notation', label: 'MIDI & XML', icon: <FileCode2 className="w-4 h-4" /> },
    { id: 'sheet', label: 'Sheet Music', icon: <ImageIcon className="w-4 h-4" /> },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Export Score"
      data-testid="export-modal"
    >
      <div className="bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl w-full max-w-xl overflow-hidden text-slate-100">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 bg-slate-950/60">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-600/20 border border-blue-500/40 flex items-center justify-center">
              <Download className="w-4 h-4 text-blue-400" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white leading-tight">Export Score</h2>
              <p className="text-xs text-slate-400">
                {score.info?.title || 'Untitled'} • 100% client-side in your browser
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer transition-colors"
            aria-label="Close Export Modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Category Tabs */}
        <div className="flex border-b border-slate-800 bg-slate-950/30 px-3 pt-2 gap-1" role="tablist">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={activeTab === t.id}
              disabled={isExporting}
              onClick={() => {
                setActiveTab(t.id);
                setErrorMsg(null);
                setSuccessMsg(null);
              }}
              data-testid={`export-tab-${t.id}`}
              className={`flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-t-lg border-b-2 transition-colors cursor-pointer ${
                activeTab === t.id
                  ? 'border-blue-500 text-white bg-slate-900'
                  : 'border-transparent text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>

        {/* Tab Body */}
        <div className="p-5 space-y-4">
          {!hasPlayableNotes && (activeTab === 'audio' || activeTab === 'video' || activeTab === 'notation') && (
            <div
              className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs"
              data-testid="empty-score-warning"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
              <span>
                Add at least one note on an unmuted staff to enable Audio, Video, and MIDI exports.
              </span>
            </div>
          )}

          {/* AUDIO TAB */}
          {activeTab === 'audio' && (
            <div className="space-y-3" data-testid="export-panel-audio">
              <div className="p-4 rounded-xl bg-slate-800/60 border border-slate-700/70 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-semibold text-sm text-white">MP3 Audio (.mp3)</div>
                    <div className="text-xs text-slate-400">
                      Studio samples + concert-hall reverb, ready for sharing anywhere
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Sliders className="w-3.5 h-3.5 text-slate-400" />
                    <select
                      aria-label="MP3 Bitrate"
                      value={mp3Bitrate}
                      onChange={(e) => setMp3Bitrate(Number(e.target.value) as Mp3BitrateKbps)}
                      disabled={isExporting}
                      data-testid="mp3-bitrate-select"
                      className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-xs text-slate-200"
                    >
                      <option value={128}>128 kbps</option>
                      <option value={192}>192 kbps (Recommended)</option>
                      <option value={320}>320 kbps (High)</option>
                    </select>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!hasPlayableNotes || isExporting}
                  onClick={handleExportMp3}
                  data-testid="export-mp3-button"
                  className="w-full py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:bg-slate-700 disabled:text-slate-500 text-white text-xs font-semibold cursor-pointer disabled:cursor-not-allowed transition-colors"
                >
                  Export MP3
                </button>
              </div>

              <div className="p-4 rounded-xl bg-slate-800/60 border border-slate-700/70 flex items-center justify-between gap-3">
                <div>
                  <div className="font-semibold text-sm text-white">WAV Audio (.wav)</div>
                  <div className="text-xs text-slate-400">
                    Lossless 44.1 kHz 16-bit stereo PCM for DAWs & mastering
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!hasPlayableNotes || isExporting}
                  onClick={handleExportWav}
                  data-testid="export-wav-button"
                  className="px-4 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 disabled:bg-slate-800 disabled:text-slate-600 text-white text-xs font-semibold cursor-pointer disabled:cursor-not-allowed shrink-0 transition-colors"
                >
                  Export WAV
                </button>
              </div>
            </div>
          )}

          {/* VIDEO TAB */}
          {activeTab === 'video' && (
            <div className="space-y-4" data-testid="export-panel-video">
              <div className="p-4 rounded-xl bg-slate-800/60 border border-slate-700/70 space-y-3">
                <div>
                  <div className="font-semibold text-sm text-white">Animated Score Video (.mp4)</div>
                  <div className="text-xs text-slate-400">
                    Synced studio audio with live playhead and highlighted sheet music notes
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={isExporting}
                    onClick={() => setVideoMode('ribbon')}
                    data-testid="video-mode-ribbon"
                    className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                      videoMode === 'ribbon'
                        ? 'bg-blue-600/20 border-blue-500 text-white'
                        : 'bg-slate-900/70 border-slate-700 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    <div className="text-xs font-bold">Scrolling Ribbon</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Smooth horizontal staff with glowing active noteheads
                    </div>
                  </button>
                  <button
                    type="button"
                    disabled={isExporting}
                    onClick={() => setVideoMode('page')}
                    data-testid="video-mode-page"
                    className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                      videoMode === 'page'
                        ? 'bg-blue-600/20 border-blue-500 text-white'
                        : 'bg-slate-900/70 border-slate-700 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    <div className="text-xs font-bold">Page-Turn Sheet</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Full paginated score with playhead & auto page turns
                    </div>
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <label className="text-xs text-slate-300 font-medium" htmlFor="video-res-select">
                    Resolution & Aspect Ratio
                  </label>
                  <select
                    id="video-res-select"
                    value={videoResolution}
                    onChange={(e) => setVideoResolution(e.target.value as VideoResolution)}
                    disabled={isExporting}
                    data-testid="video-resolution-select"
                    className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-200"
                  >
                    {(Object.keys(VIDEO_PRESETS) as VideoResolution[]).map((key) => (
                      <option key={key} value={key}>
                        {VIDEO_PRESETS[key].label}
                      </option>
                    ))}
                  </select>
                </div>

                {!videoSupport.webCodecs && videoSupport.mediaRecorder && (
                  <p className="text-[11px] text-slate-400">
                    Your browser will use real-time MediaRecorder ({videoSupport.preferredExtension.toUpperCase()}). Keep this tab active while exporting.
                  </p>
                )}

                <button
                  type="button"
                  disabled={!hasPlayableNotes || isExporting}
                  onClick={handleExportVideo}
                  data-testid="export-video-button"
                  className="w-full py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:bg-slate-700 disabled:text-slate-500 text-white text-xs font-semibold cursor-pointer disabled:cursor-not-allowed transition-colors"
                >
                  Export Video (.{videoSupport.preferredExtension})
                </button>
              </div>
            </div>
          )}

          {/* NOTATION (MIDI / MusicXML / .noteweb) TAB */}
          {activeTab === 'notation' && (
            <div className="space-y-2.5" data-testid="export-panel-notation">
              <div className="p-3.5 rounded-xl bg-slate-800/60 border border-slate-700/70 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <Music className="w-5 h-5 text-emerald-400 shrink-0" />
                  <div>
                    <div className="font-semibold text-sm text-white">MIDI (.mid)</div>
                    <div className="text-xs text-slate-400">
                      Multi-track SMF with GM instruments, tempo, dynamics & repeats
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!hasPlayableNotes || isExporting}
                  onClick={handleExportMidi}
                  data-testid="export-midi-button"
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-700 disabled:text-slate-500 text-white text-xs font-semibold cursor-pointer disabled:cursor-not-allowed shrink-0 transition-colors"
                >
                  Export MIDI
                </button>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-800/60 border border-slate-700/70 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <FileCode2 className="w-5 h-5 text-blue-400 shrink-0" />
                  <div>
                    <div className="font-semibold text-sm text-white">MusicXML (.musicxml)</div>
                    <div className="text-xs text-slate-400">
                      Open in MuseScore, Dorico, Sibelius, Finale, or GarageBand
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={handleExportMusicXml}
                  data-testid="export-musicxml-button"
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:bg-slate-700 text-white text-xs font-semibold cursor-pointer shrink-0 transition-colors"
                >
                  Export MusicXML
                </button>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-800/60 border border-slate-700/70 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <FileText className="w-5 h-5 text-slate-300 shrink-0" />
                  <div>
                    <div className="font-semibold text-sm text-white">NoteationWeb Project (.noteweb)</div>
                    <div className="text-xs text-slate-400">
                      Full editable project file preserving all formatting & settings
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={handleExportNoteweb}
                  data-testid="export-noteweb-button"
                  className="px-4 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-xs font-semibold cursor-pointer shrink-0 transition-colors"
                >
                  Save .noteweb
                </button>
              </div>
            </div>
          )}

          {/* SHEET MUSIC (PDF / PNG / SVG) TAB */}
          {activeTab === 'sheet' && (
            <div className="space-y-3" data-testid="export-panel-sheet">
              <div className="flex items-center justify-between gap-3 px-1 text-xs">
                <div className="flex items-center gap-2">
                  <span className="text-slate-400">Pages:</span>
                  <select
                    aria-label="Page Scope"
                    value={pageScope}
                    onChange={(e) => setPageScope(e.target.value as 'all' | 'first')}
                    disabled={isExporting}
                    className="bg-slate-800 border border-slate-700 rounded-lg px-2 py-1 text-xs text-slate-200"
                  >
                    <option value="all">All Pages</option>
                    <option value="first">First Page Only</option>
                  </select>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-slate-400">PNG Quality:</span>
                  <select
                    aria-label="PNG DPI Scale"
                    value={pngScale}
                    onChange={(e) => setPngScale(Number(e.target.value) as ImageDpiScale)}
                    disabled={isExporting}
                    className="bg-slate-800 border border-slate-700 rounded-lg px-2 py-1 text-xs text-slate-200"
                  >
                    <option value={2}>2× Print Crisp</option>
                    <option value={3}>3× Ultra HD</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={handleExportPdf}
                  data-testid="export-pdf-button"
                  className="p-3.5 rounded-xl bg-slate-800/70 hover:bg-slate-800 border border-slate-700 hover:border-blue-500/60 text-left cursor-pointer transition-colors"
                >
                  <div className="font-bold text-sm text-white">PDF</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">Print-ready multi-page score</div>
                </button>
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={handleExportPng}
                  data-testid="export-png-button"
                  className="p-3.5 rounded-xl bg-slate-800/70 hover:bg-slate-800 border border-slate-700 hover:border-blue-500/60 text-left cursor-pointer transition-colors"
                >
                  <div className="font-bold text-sm text-white">PNG</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">High-DPI images for slides</div>
                </button>
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={handleExportSvg}
                  data-testid="export-svg-button"
                  className="p-3.5 rounded-xl bg-slate-800/70 hover:bg-slate-800 border border-slate-700 hover:border-blue-500/60 text-left cursor-pointer transition-colors"
                >
                  <div className="font-bold text-sm text-white">SVG</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">Infinite-zoom vector graphics</div>
                </button>
              </div>
            </div>
          )}

          {/* Progress Bar */}
          {isExporting && (
            <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2" data-testid="export-progress">
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2 text-blue-300 font-medium">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{statusLabel}</span>
                </div>
                <button
                  type="button"
                  onClick={handleCancel}
                  className="text-xs text-rose-400 hover:text-rose-300 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
              </div>
              <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-blue-500 transition-all duration-150"
                  style={{ width: `${Math.round(progress * 100)}%` }}
                />
              </div>
            </div>
          )}

          {/* Error / Success Feedback */}
          {errorMsg && (
            <div
              className="flex items-start gap-2 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs"
              data-testid="export-error"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div
              className="flex items-center gap-2 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs"
              data-testid="export-success"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
