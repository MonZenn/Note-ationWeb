import React, { useState } from 'react';
import {
  Play,
  Square,
  Info,
  Download,
  Upload,
  HelpCircle,
  LayoutGrid,
  FileText,
  Mic,
  Layers,
  Scissors,
  Copy,
  ClipboardPaste,
  SlidersHorizontal,
  Music,
  Tablet,
  Monitor,
  PenTool,
  Smartphone,
  Undo2,
  Redo2,
  Share,
} from 'lucide-react';
import { ScoreInfo } from '../../types/score';

export type DeviceMode = 'web' | 'mobile';

interface Props {
  scoreInfo: ScoreInfo;
  isPlaying: boolean;
  viewMode: 'ribbon' | 'page';
  onTogglePlay: () => void;
  onOpenInfo: () => void;
  onOpenShortcuts: () => void;
  onSaveFile: () => void;
  onOpenFile: () => void;
  onOpenExport?: () => void;
  onToggleViewMode: (mode: 'ribbon' | 'page') => void;
  onOpenLyrics?: () => void;
  onOpenStaffManager?: () => void;
  onOpenPageSetup?: () => void;
  onCopy?: () => void;
  onCut?: () => void;
  onPaste?: () => void;
  canPaste?: boolean;
  deviceMode?: DeviceMode;
  onToggleDeviceMode?: () => void;
  drawMode?: boolean;
  onToggleDrawMode?: () => void;
  canInstallPwa?: boolean;
  isStandalonePwa?: boolean;
  onInstallPwa?: () => void;
  onUndo?: () => void;
  onRedo?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  totalMeasures?: number;
  playFromMeasure?: number | 'auto';
  onChangePlayFromMeasure?: (val: number | 'auto') => void;
}

export const HeaderBar: React.FC<Props> = ({
  scoreInfo,
  isPlaying,
  viewMode,
  onTogglePlay,
  onOpenInfo,
  onOpenShortcuts,
  onSaveFile,
  onOpenFile,
  onOpenExport,
  onToggleViewMode,
  onOpenLyrics,
  onOpenStaffManager,
  onOpenPageSetup,
  onCopy,
  onCut,
  onPaste,
  canPaste,
  deviceMode = 'web',
  onToggleDeviceMode,
  drawMode = false,
  onToggleDrawMode,
  canInstallPwa = false,
  isStandalonePwa = false,
  onInstallPwa,
  onUndo,
  onRedo,
  canUndo = false,
  canRedo = false,
  totalMeasures = 1,
  playFromMeasure = 'auto',
  onChangePlayFromMeasure,
}) => {
  const [showIosInstallTip, setShowIosInstallTip] = useState(false);

  return (
    <header
      className="bg-slate-950 text-slate-100 px-4 min-h-12 py-1.5 flex items-center justify-between gap-3 border-b border-slate-800/90 select-none no-print print:hidden shadow-sm"
      style={{
        paddingTop: isStandalonePwa
          ? 'max(calc(env(safe-area-inset-top, 0px) + 28px), 58px)'
          : deviceMode === 'mobile'
          ? 'max(env(safe-area-inset-top, 0px), 24px)'
          : 'max(env(safe-area-inset-top, 0px), 6px)',
      }}
    >
      {/* Left: Brand & Score Title */}
      <div className="flex items-center gap-3 min-w-0">
        <div className="flex items-center gap-2 shrink-0">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center shadow-xs">
            <Music className="w-4 h-4 text-white" />
          </div>
          <span className="font-bold text-sm tracking-tight text-white">Note-ation</span>
        </div>
        <div className="h-4 w-px bg-slate-800 shrink-0" />
        <button
          type="button"
          onClick={onOpenInfo}
          className="text-xs px-2.5 py-1 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white font-medium truncate max-w-[180px] cursor-pointer transition-colors"
          title="Edit Score Info"
        >
          {scoreInfo.title || 'Untitled'}
        </button>
      </div>

      {/* Center: Transport, View Switcher, Score Controls & Clipboard */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
        {/* Transport */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={onTogglePlay}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-all shadow-xs shrink-0 ${
              isPlaying
                ? 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                : 'bg-emerald-600 hover:bg-emerald-500 text-white'
            }`}
          >
            {isPlaying ? <Square className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
            <span>{isPlaying ? 'Stop (F6)' : 'Play (F5)'}</span>
          </button>

          {onChangePlayFromMeasure && (
            <select
              aria-label="Play from measure"
              title="Choose which measure to start playback from (Auto uses cursor or selection)"
              value={playFromMeasure === 'auto' ? 'auto' : String(playFromMeasure)}
              onChange={(e) => {
                const v = e.target.value;
                onChangePlayFromMeasure(v === 'auto' ? 'auto' : Number(v));
              }}
              data-testid="play-from-measure-select"
              className="bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 rounded-lg px-2 py-1.5 text-xs font-semibold cursor-pointer focus:outline-none focus:ring-1 focus:ring-emerald-500"
            >
              <option value="auto">Auto</option>
              {Array.from({ length: Math.max(1, totalMeasures) }, (_, m) => (
                <option key={m} value={m}>
                  M{m + 1}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* View Mode Segmented Switcher */}
        <div className="flex bg-slate-900 border border-slate-800 rounded-lg p-0.5 text-xs font-medium shrink-0">
          <button
            onClick={() => onToggleViewMode('ribbon')}
            className={`px-2.5 py-1 rounded-md flex items-center gap-1.5 cursor-pointer transition-colors ${
              viewMode === 'ribbon'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>Ribbon</span>
          </button>
          <button
            onClick={() => onToggleViewMode('page')}
            className={`px-2.5 py-1 rounded-md flex items-center gap-1.5 cursor-pointer transition-colors ${
              viewMode === 'page'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Page View</span>
          </button>
        </div>

        <div className="h-4 w-px bg-slate-800 shrink-0 hidden md:block" />

        {/* Score Configuration Pill Group */}
        <div className="flex items-center bg-slate-900 border border-slate-800 rounded-lg p-0.5 text-xs font-medium shrink-0">
          {onOpenPageSetup && (
            <button
              onClick={onOpenPageSetup}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-md hover:bg-slate-800 text-slate-300 hover:text-white cursor-pointer transition-colors"
              title="Page Setup & Typography (Ctrl+Shift+P)"
              data-testid="page-setup-button"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-blue-400" />
              <span className="hidden lg:inline">Page Setup</span>
            </button>
          )}
          {onOpenStaffManager && (
            <button
              onClick={onOpenStaffManager}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-md hover:bg-slate-800 text-slate-300 hover:text-white cursor-pointer transition-colors"
              title="Manage Staves"
              data-testid="manage-staves-button"
            >
              <Layers className="w-3.5 h-3.5 text-blue-400" />
              <span className="hidden lg:inline">Manage Staves</span>
            </button>
          )}
          <button
            onClick={onOpenInfo}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-md hover:bg-slate-800 text-slate-300 hover:text-white cursor-pointer transition-colors"
            title="Score Info"
          >
            <Info className="w-3.5 h-3.5 text-blue-400" />
            <span className="hidden lg:inline">Score Info</span>
          </button>
          {onOpenLyrics && (
            <button
              onClick={onOpenLyrics}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-md hover:bg-slate-800 text-slate-300 hover:text-white cursor-pointer transition-colors"
              title="Edit Lyrics"
            >
              <Mic className="w-3.5 h-3.5 text-blue-400" />
              <span className="hidden lg:inline">Lyrics</span>
            </button>
          )}
        </div>

        {/* Clipboard Group */}
        {(onCut || onCopy || onPaste) && (
          <div
            className="flex bg-slate-900 border border-slate-800 rounded-lg p-0.5 text-xs font-medium items-center shrink-0"
            data-testid="header-clipboard-group"
          >
            {onCut && (
              <button
                type="button"
                onClick={onCut}
                className="px-2 py-1 rounded-md flex items-center gap-1 hover:bg-slate-800 text-slate-300 hover:text-white cursor-pointer transition-colors"
                title="Cut (Ctrl+X)"
                data-testid="header-cut-button"
              >
                <Scissors className="w-3.5 h-3.5 text-amber-400" />
                <span className="hidden xl:inline">Cut</span>
              </button>
            )}
            {onCopy && (
              <button
                type="button"
                onClick={onCopy}
                className="px-2 py-1 rounded-md flex items-center gap-1 hover:bg-slate-800 text-slate-300 hover:text-white cursor-pointer transition-colors"
                title="Copy (Ctrl+C)"
                data-testid="header-copy-button"
              >
                <Copy className="w-3.5 h-3.5 text-blue-400" />
                <span className="hidden xl:inline">Copy</span>
              </button>
            )}
            {onPaste && (
              <button
                type="button"
                onClick={onPaste}
                disabled={canPaste === false}
                className={`px-2 py-1 rounded-md flex items-center gap-1 transition-colors ${
                  canPaste === false
                    ? 'text-slate-600 cursor-not-allowed'
                    : 'hover:bg-slate-800 text-slate-300 hover:text-white cursor-pointer'
                }`}
                title="Paste (Ctrl+V)"
                data-testid="header-paste-button"
              >
                <ClipboardPaste className="w-3.5 h-3.5 text-emerald-400" />
                <span className="hidden xl:inline">Paste</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Right: Undo/Redo, Device Mode, Draw Mode, PWA Install, File I/O & Help */}
      <div className="flex items-center gap-1.5 shrink-0 relative">
        {(onUndo || onRedo) && (
          <div className="flex items-center bg-slate-900 border border-slate-800 rounded-lg p-0.5">
            {onUndo && (
              <button
                type="button"
                onClick={onUndo}
                disabled={!canUndo}
                className={`p-1.5 rounded-md transition-colors ${
                  canUndo
                    ? 'hover:bg-slate-800 text-slate-200 hover:text-white cursor-pointer'
                    : 'text-slate-600 cursor-not-allowed'
                }`}
                title="Undo (Cmd/Ctrl+Z)"
                data-testid="header-undo-button"
              >
                <Undo2 className="w-3.5 h-3.5" />
              </button>
            )}
            {onRedo && (
              <button
                type="button"
                onClick={onRedo}
                disabled={!canRedo}
                className={`p-1.5 rounded-md transition-colors ${
                  canRedo
                    ? 'hover:bg-slate-800 text-slate-200 hover:text-white cursor-pointer'
                    : 'text-slate-600 cursor-not-allowed'
                }`}
                title="Redo (Cmd/Ctrl+Shift+Z)"
                data-testid="header-redo-button"
              >
                <Redo2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        {onToggleDrawMode && (
          <button
            type="button"
            onClick={onToggleDrawMode}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 border cursor-pointer transition-colors ${
              drawMode
                ? 'bg-indigo-600 hover:bg-indigo-500 border-indigo-500 text-white shadow-xs'
                : 'bg-slate-900 hover:bg-slate-800 border-slate-800 text-slate-300 hover:text-white'
            }`}
            title="Toggle Freehand Stylus / Touch Ink Drawing"
            data-testid="header-draw-toggle"
          >
            <PenTool className="w-3.5 h-3.5" />
            <span className="hidden md:inline">{drawMode ? 'Drawing' : 'Draw'}</span>
          </button>
        )}

        {onToggleDeviceMode && (
          <button
            type="button"
            onClick={onToggleDeviceMode}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 border cursor-pointer transition-colors ${
              deviceMode === 'mobile'
                ? 'bg-blue-600/20 border-blue-500/50 text-blue-300 hover:bg-blue-600/30'
                : 'bg-slate-900 hover:bg-slate-800 border-slate-800 text-slate-300 hover:text-white'
            }`}
            title={`Switch between Web and iPad / Touch mode (Current: ${deviceMode === 'mobile' ? 'iPad / Touch' : 'Web'})`}
            data-testid="device-mode-toggle"
          >
            {deviceMode === 'mobile' ? <Tablet className="w-3.5 h-3.5" /> : <Monitor className="w-3.5 h-3.5" />}
            <span className="hidden lg:inline">{deviceMode === 'mobile' ? 'iPad' : 'Web'}</span>
          </button>
        )}

        {!isStandalonePwa && (
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                if (canInstallPwa && onInstallPwa) {
                  onInstallPwa();
                } else {
                  setShowIosInstallTip((v) => !v);
                }
              }}
              className="p-1.5 bg-slate-900 hover:bg-slate-800 border border-slate-800 rounded-lg text-slate-300 hover:text-white cursor-pointer transition-colors"
              title="Install App / Add to iPad Home Screen"
              data-testid="pwa-install-button"
            >
              <Smartphone className="w-4 h-4 text-emerald-400" />
            </button>
            {showIosInstallTip && (
              <div
                className="absolute right-0 top-full mt-2 z-50 w-64 bg-slate-900 border border-slate-700 rounded-xl shadow-2xl p-3 text-left text-xs text-slate-200"
                data-testid="pwa-install-popover"
              >
                <div className="font-bold text-white mb-1">Add Note-ation to Home Screen</div>
                <p className="text-slate-400 leading-relaxed mb-2">
                  On iPad or iPhone Safari: tap the <strong className="text-slate-200">Share</strong> icon in the toolbar, then tap{' '}
                  <strong className="text-slate-200">Add to Home Screen</strong> for full-screen offline use.
                </p>
                <button
                  type="button"
                  onClick={() => setShowIosInstallTip(false)}
                  className="w-full py-1 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold cursor-pointer"
                >
                  Got it
                </button>
              </div>
            )}
          </div>
        )}

        <button
          onClick={onOpenFile}
          className="p-1.5 bg-slate-900 hover:bg-slate-800 border border-slate-800 rounded-lg text-slate-300 hover:text-white cursor-pointer transition-colors"
          title="Open .noteweb file"
        >
          <Upload className="w-4 h-4" />
        </button>
        <button
          onClick={onSaveFile}
          className="p-1.5 bg-slate-900 hover:bg-slate-800 border border-slate-800 rounded-lg text-slate-300 hover:text-white cursor-pointer transition-colors"
          title="Save .noteweb file"
        >
          <Download className="w-4 h-4" />
        </button>
        {onOpenExport && (
          <button
            type="button"
            onClick={onOpenExport}
            className="px-2.5 py-1.5 bg-blue-600 hover:bg-blue-500 border border-blue-500 rounded-lg text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors shadow-xs"
            title="Export as MP3, WAV, MP4 Video, MIDI, MusicXML, PDF, PNG, or SVG"
            data-testid="header-export-button"
          >
            <Share className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Export</span>
          </button>
        )}
        <button
          onClick={onOpenShortcuts}
          className="p-1.5 bg-slate-900 hover:bg-slate-800 border border-slate-800 rounded-lg text-slate-300 hover:text-white cursor-pointer transition-colors"
          title="Keyboard Shortcuts (?)"
        >
          <HelpCircle className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
};
