import React, { useRef, useEffect, useState } from 'react';
import { Score, ScoreInfo, FontSetting, MusicNotationFont } from '../../types/score';
import {
  wrapScoreIntoPages,
  computeJustifiedStaffElementPositions,
  computeMultiMeasureRests,
  computeEffectiveSystemWidth,
} from '../../engine/layout/pagination';
import {
  resolvePageSetup,
  resolveScoreFonts,
  getPageDimensions,
  STAFF_HEIGHT,
  getBarlineLayout,
  computeStaffBeams,
  computeStaffLyricsLayout,
  calculatePitchY,
} from '../../engine/layout/geometry';
import { MUSIC_FONT_OPTIONS } from '../../utils/musicGlyphs';
import { StaffSvg } from './StaffSvg';
import { Printer, FileDown } from 'lucide-react';
import { exportSheetPagesToPdf } from '../../engine/export/pdfExport';

interface Props {
  score: Score;
  playbackCursor?: { staffIndex: number; elementIndex: number } | null;
  onUpdateScoreInfo?: (updates: Partial<ScoreInfo>) => void;
}

function getFontStyle(setting: FontSetting, scale = 1.0): React.CSSProperties {
  return {
    fontFamily: setting.family,
    fontSize: `${Math.round(setting.sizePt * scale * 10) / 10}pt`,
    fontWeight: setting.bold ? 'bold' : 'normal',
    fontStyle: setting.italic ? 'italic' : 'normal',
  };
}

export const PaginatedCanvas: React.FC<Props> = ({ score, playbackCursor, onUpdateScoreInfo }) => {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const fonts = resolveScoreFonts(score.info?.fonts);
  const pageSetup = resolvePageSetup(score.info?.pageSetup);
  const pageDims = getPageDimensions(pageSetup);
  const systemWidth = computeEffectiveSystemWidth(
    pageDims.widthPx,
    pageSetup.margins.leftMm,
    pageSetup.margins.rightMm
  );
  const pages = wrapScoreIntoPages(score, {
    systemWidth,
    scale: pageSetup.staffScale,
    systemSpacing: pageSetup.systemSpacing,
    staffSpacing: pageSetup.staffSpacing,
  });

  const centerY = Math.round(STAFF_HEIGHT * pageSetup.staffScale);

  // Auto-scroll to active system during playback
  useEffect(() => {
    if (!playbackCursor) return;
    const playingStaff = score.staves[playbackCursor.staffIndex];
    const playingElem = playingStaff?.elements[playbackCursor.elementIndex];
    if (!playingElem) return;

    // Find the system containing the playing element
    for (let pageIdx = 0; pageIdx < pages.length; pageIdx++) {
      for (let sysIdx = 0; sysIdx < pages[pageIdx].systems.length; sysIdx++) {
        const sys = pages[pageIdx].systems[sysIdx];
        const staffObj = sys.staves.find(
          (s) => s.staffId === playingStaff.id || (playingStaff.substaffOf && s.staffId === playingStaff.substaffOf)
        );
        if (
          staffObj &&
          (staffObj.elements.some((e) => e.id === playingElem.id) ||
            (staffObj.substaffElements && staffObj.substaffElements.some((e) => e.id === playingElem.id)))
        ) {
          const el = document.getElementById(`page-system-${pageIdx}-${sysIdx}`);
          if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          }
          return;
        }
      }
    }
  }, [playbackCursor, pages, score.staves]);

  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [showDragGuides, setShowDragGuides] = useState(true);
  const [dragHudLabel, setDragHudLabel] = useState<string | null>(null);

  type DragKind =
    | 'margin-top'
    | 'margin-bottom'
    | 'margin-left'
    | 'margin-right'
    | 'header-gap'
    | 'header-size'
    | 'system-gap'
    | 'staff-gap'
    | 'note-scale';

  const startLayoutDrag = (kind: DragKind) => (e: React.PointerEvent) => {
    if (!onUpdateScoreInfo) return;
    e.preventDefault();
    e.stopPropagation();

    const startX = e.clientX;
    const startY = e.clientY;
    const initialSetup = {
      ...pageSetup,
      margins: { ...pageSetup.margins },
    };
    const initialFonts = {
      ...fonts,
      title: { ...fonts.title },
      subtitle: { ...fonts.subtitle },
      composer: { ...fonts.composer },
      lyricist: { ...fonts.lyricist },
    };
    const MM_PX = 96 / 25.4;

    const handleMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;

      if (kind === 'margin-top') {
        const nextMm = Math.max(3, Math.min(40, Math.round(initialSetup.margins.topMm + dy / MM_PX)));
        setDragHudLabel(`Top Margin: ${nextMm} mm`);
        onUpdateScoreInfo({
          pageSetup: { ...initialSetup, margins: { ...initialSetup.margins, topMm: nextMm } },
        });
      } else if (kind === 'margin-bottom') {
        const nextMm = Math.max(3, Math.min(40, Math.round(initialSetup.margins.bottomMm - dy / MM_PX)));
        setDragHudLabel(`Bottom Margin: ${nextMm} mm`);
        onUpdateScoreInfo({
          pageSetup: { ...initialSetup, margins: { ...initialSetup.margins, bottomMm: nextMm } },
        });
      } else if (kind === 'margin-left') {
        const nextMm = Math.max(3, Math.min(40, Math.round(initialSetup.margins.leftMm + dx / MM_PX)));
        setDragHudLabel(`Left/Right Margins: ${nextMm} mm`);
        onUpdateScoreInfo({
          pageSetup: {
            ...initialSetup,
            margins: { ...initialSetup.margins, leftMm: nextMm, rightMm: nextMm },
          },
        });
      } else if (kind === 'margin-right') {
        const nextMm = Math.max(3, Math.min(40, Math.round(initialSetup.margins.rightMm - dx / MM_PX)));
        setDragHudLabel(`Left/Right Margins: ${nextMm} mm`);
        onUpdateScoreInfo({
          pageSetup: {
            ...initialSetup,
            margins: { ...initialSetup.margins, leftMm: nextMm, rightMm: nextMm },
          },
        });
      } else if (kind === 'header-gap') {
        const nextGap = Math.max(0, Math.min(80, Math.round((initialSetup.headerSpacing ?? 24) + dy)));
        setDragHudLabel(`Header Gap: ${nextGap} px`);
        onUpdateScoreInfo({
          pageSetup: { ...initialSetup, headerCompactness: 'compact', headerSpacing: nextGap },
        });
      } else if (kind === 'header-size') {
        const deltaPt = Math.round((dx + dy) / 14);
        const nextTitle = Math.max(10, Math.min(36, initialFonts.title.sizePt + deltaPt));
        const ratio = nextTitle / Math.max(1, initialFonts.title.sizePt);
        const nextSub = Math.max(8, Math.min(24, Math.round(initialFonts.subtitle.sizePt * ratio)));
        const nextComp = Math.max(8, Math.min(18, Math.round(initialFonts.composer.sizePt * ratio)));
        const nextLyr = Math.max(8, Math.min(18, Math.round(initialFonts.lyricist.sizePt * ratio)));
        setDragHudLabel(`Title Size: ${nextTitle} pt`);
        onUpdateScoreInfo({
          fonts: {
            ...initialFonts,
            title: { ...initialFonts.title, sizePt: nextTitle },
            subtitle: { ...initialFonts.subtitle, sizePt: nextSub },
            composer: { ...initialFonts.composer, sizePt: nextComp },
            lyricist: { ...initialFonts.lyricist, sizePt: nextLyr },
          },
        });
      } else if (kind === 'system-gap') {
        const nextSysGap = Math.max(4, Math.min(140, Math.round(initialSetup.systemSpacing + dy)));
        setDragHudLabel(`System Gap: ${nextSysGap} px`);
        onUpdateScoreInfo({
          pageSetup: { ...initialSetup, systemSpacing: nextSysGap },
        });
      } else if (kind === 'staff-gap') {
        const nextStaffGap = Math.max(0, Math.min(120, Math.round(initialSetup.staffSpacing + dy)));
        setDragHudLabel(`Staff Gap: ${nextStaffGap} px`);
        onUpdateScoreInfo({
          pageSetup: { ...initialSetup, staffSpacing: nextStaffGap },
        });
      } else if (kind === 'note-scale') {
        const nextScale = Math.max(
          0.4,
          Math.min(1.5, Math.round((initialSetup.staffScale + dx / 220) * 20) / 20)
        );
        setDragHudLabel(`Note Scale: ${Math.round(nextScale * 100)}%`);
        onUpdateScoreInfo({
          pageSetup: { ...initialSetup, staffScale: nextScale },
        });
      }
    };

    const handleUp = () => {
      setDragHudLabel(null);
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
  };

  const isStandalonePwa =
    typeof window !== 'undefined' &&
    ((navigator as unknown as { standalone?: boolean }).standalone === true ||
      (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches));

  const handleExportPdf = async () => {
    if (!scrollContainerRef.current || isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      await exportSheetPagesToPdf(scrollContainerRef.current, score.info.title || 'Untitled_Score');
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handlePrint = () => {
    // On iPadOS / iOS Standalone PWA, window.print() is a silent no-op in WebKit's webapp shell.
    // Generate a real PDF and open the native Share Sheet (AirPrint / Save to Files) instead!
    if (isStandalonePwa) {
      void handleExportPdf();
      return;
    }
    window.print();
  };

  return (
    <div
      ref={scrollContainerRef}
      data-testid="paginated-scroll-container"
      className="flex-1 overflow-y-auto bg-slate-200 p-8 flex flex-col items-center gap-6 print:bg-white print:p-0 print:overflow-visible"
    >
      {/* Live Page Layout Quick Bar + Print & PDF Export Buttons */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 no-print print:hidden"
        style={{ width: `${pageDims.widthPx}px` }}
      >
        {onUpdateScoreInfo ? (
          <div
            className="flex flex-wrap items-center gap-2 bg-white/95 border border-slate-300 rounded-lg px-2.5 py-1.5 shadow-sm text-xs"
            data-testid="page-quick-layout-bar"
          >
            {/* Note Scale +/- */}
            <div className="flex items-center gap-1 pr-2 border-r border-slate-200">
              <span className="font-semibold text-slate-600">Notes:</span>
              <button
                type="button"
                aria-label="Decrease note size"
                onClick={() =>
                  onUpdateScoreInfo({
                    pageSetup: {
                      ...pageSetup,
                      staffScale: Math.max(0.4, Math.round((pageSetup.staffScale - 0.1) * 100) / 100),
                    },
                  })
                }
                className="px-1.5 py-0.5 rounded border border-slate-300 bg-slate-50 hover:bg-slate-200 font-bold text-slate-700 cursor-pointer"
              >
                −
              </button>
              <span className="font-mono font-bold text-slate-800 w-10 text-center">
                {Math.round(pageSetup.staffScale * 100)}%
              </span>
              <button
                type="button"
                aria-label="Increase note size"
                onClick={() =>
                  onUpdateScoreInfo({
                    pageSetup: {
                      ...pageSetup,
                      staffScale: Math.min(1.6, Math.round((pageSetup.staffScale + 0.1) * 100) / 100),
                    },
                  })
                }
                className="px-1.5 py-0.5 rounded border border-slate-300 bg-slate-50 hover:bg-slate-200 font-bold text-slate-700 cursor-pointer"
              >
                +
              </button>
            </div>

            {/* Title Size -/+ */}
            <div className="flex items-center gap-1 pr-2 border-r border-slate-200">
              <span className="font-semibold text-slate-600">Title:</span>
              <button
                type="button"
                aria-label="Decrease title size"
                data-testid="quick-title-decrease"
                onClick={() =>
                  onUpdateScoreInfo({
                    fonts: {
                      ...fonts,
                      title: { ...fonts.title, sizePt: Math.max(10, Math.round(fonts.title.sizePt - 2)) },
                      subtitle: { ...fonts.subtitle, sizePt: Math.max(8, Math.round(fonts.subtitle.sizePt - 1)) },
                      composer: { ...fonts.composer, sizePt: Math.max(8, Math.round(fonts.composer.sizePt - 1)) },
                      lyricist: { ...fonts.lyricist, sizePt: Math.max(8, Math.round(fonts.lyricist.sizePt - 1)) },
                    },
                    pageSetup: {
                      ...pageSetup,
                      headerCompactness: 'compact',
                      headerSpacing: Math.max(4, (pageSetup.headerSpacing ?? 24) - 4),
                    },
                  })
                }
                className="px-1.5 py-0.5 rounded border border-slate-300 bg-slate-50 hover:bg-slate-200 font-bold text-slate-700 cursor-pointer"
                title="Shrink title, subtitle, composer, and header gap"
              >
                −
              </button>
              <button
                type="button"
                aria-label="Increase title size"
                data-testid="quick-title-increase"
                onClick={() =>
                  onUpdateScoreInfo({
                    fonts: {
                      ...fonts,
                      title: { ...fonts.title, sizePt: Math.min(36, Math.round(fonts.title.sizePt + 2)) },
                      subtitle: { ...fonts.subtitle, sizePt: Math.min(24, Math.round(fonts.subtitle.sizePt + 1)) },
                      composer: { ...fonts.composer, sizePt: Math.min(18, Math.round(fonts.composer.sizePt + 1)) },
                      lyricist: { ...fonts.lyricist, sizePt: Math.min(18, Math.round(fonts.lyricist.sizePt + 1)) },
                    },
                  })
                }
                className="px-1.5 py-0.5 rounded border border-slate-300 bg-slate-50 hover:bg-slate-200 font-bold text-slate-700 cursor-pointer"
                title="Enlarge title, subtitle, and composer text"
              >
                +
              </button>
            </div>

            {/* Staff / System Gap -/+ (works for both 1 staff and multi-staff scores) */}
            <div className="flex items-center gap-1 pr-2 border-r border-slate-200">
              <span className="font-semibold text-slate-600">Gap:</span>
              <button
                type="button"
                aria-label="Decrease staff gap"
                data-testid="quick-gap-decrease"
                onClick={() =>
                  onUpdateScoreInfo({
                    pageSetup: {
                      ...pageSetup,
                      staffSpacing: Math.max(4, pageSetup.staffSpacing - 8),
                      systemSpacing: Math.max(6, pageSetup.systemSpacing - 8),
                    },
                  })
                }
                className="px-1.5 py-0.5 rounded border border-slate-300 bg-slate-50 hover:bg-slate-200 font-bold text-slate-700 cursor-pointer"
                title="Close vertical gap between staves and systems"
              >
                −
              </button>
              <span className="font-mono font-bold text-slate-800 w-7 text-center">
                {pageSetup.systemSpacing}
              </span>
              <button
                type="button"
                aria-label="Increase staff gap"
                data-testid="quick-gap-increase"
                onClick={() =>
                  onUpdateScoreInfo({
                    pageSetup: {
                      ...pageSetup,
                      staffSpacing: Math.min(160, pageSetup.staffSpacing + 8),
                      systemSpacing: Math.min(180, pageSetup.systemSpacing + 8),
                    },
                  })
                }
                className="px-1.5 py-0.5 rounded border border-slate-300 bg-slate-50 hover:bg-slate-200 font-bold text-slate-700 cursor-pointer"
                title="Increase vertical gap between staves and systems"
              >
                +
              </button>
            </div>

            {/* Margins quick toggle (reclaims page space immediately) */}
            <button
              type="button"
              data-testid="quick-margins-toggle"
              onClick={() => {
                const isNarrow = pageSetup.margins.leftMm <= 6;
                const nextMm = isNarrow ? 12 : 5;
                onUpdateScoreInfo({
                  pageSetup: {
                    ...pageSetup,
                    margins: { topMm: nextMm, bottomMm: nextMm, leftMm: nextMm, rightMm: nextMm },
                  },
                });
              }}
              className={`px-2 py-1 rounded border font-semibold cursor-pointer ${
                pageSetup.margins.leftMm <= 6
                  ? 'border-blue-400 bg-blue-50 text-blue-700'
                  : 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-200'
              }`}
              title="Toggle Narrow (5mm) vs Standard (12mm) page margins"
            >
              Margins: {pageSetup.margins.leftMm}mm
            </button>

            {/* Compact Fit Preset */}
            <button
              type="button"
              data-testid="quick-compact-fit"
              onClick={() =>
                onUpdateScoreInfo({
                  pageSetup: {
                    ...pageSetup,
                    staffScale: 0.85,
                    systemSpacing: 18,
                    staffSpacing: 12,
                    headerCompactness: 'compact',
                    headerSpacing: 6,
                    margins: { topMm: 5, bottomMm: 5, leftMm: 5, rightMm: 5 },
                  },
                  fonts: {
                    ...fonts,
                    title: { ...fonts.title, sizePt: 14 },
                    subtitle: { ...fonts.subtitle, sizePt: 10 },
                    composer: { ...fonts.composer, sizePt: 9 },
                    lyricist: { ...fonts.lyricist, sizePt: 9 },
                  },
                })
              }
              className="px-2 py-1 rounded border border-blue-300 bg-blue-50 text-blue-700 hover:bg-blue-100 font-semibold cursor-pointer"
              title="Shrink title & margins and enlarge notes to 100%"
            >
              Compact Fit
            </button>

            {/* Drag Guides Toggle */}
            <button
              type="button"
              data-testid="toggle-drag-guides"
              onClick={() => setShowDragGuides((prev) => !prev)}
              className={`px-2 py-1 rounded border font-semibold cursor-pointer ${
                showDragGuides
                  ? 'border-indigo-400 bg-indigo-50 text-indigo-700'
                  : 'border-slate-300 bg-slate-50 text-slate-600 hover:bg-slate-200'
              }`}
              title="Show/hide draggable handles on the page for margins, header, gaps, and note size"
            >
              Drag Guides: {showDragGuides ? 'ON' : 'OFF'}
            </button>

            {/* Orientation toggle */}
            <button
              type="button"
              onClick={() =>
                onUpdateScoreInfo({
                  pageSetup: {
                    ...pageSetup,
                    pageWidthMm: pageSetup.pageHeightMm ?? 279.4,
                    pageHeightMm: pageSetup.pageWidthMm ?? 215.9,
                  },
                })
              }
              className="px-2 py-1 rounded border border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-200 font-semibold cursor-pointer"
              title="Flip Portrait / Landscape"
            >
              {(pageSetup.pageWidthMm ?? 215.9) > (pageSetup.pageHeightMm ?? 279.4)
                ? 'Landscape'
                : 'Portrait'}
            </button>

            {/* Music Notation Font selector */}
            <label className="flex items-center gap-1 pl-1 border-l border-slate-200">
              <span className="font-semibold text-slate-600">Font:</span>
              <select
                aria-label="Music Notation Font"
                data-testid="quick-music-font-select"
                value={score.info.musicFont ?? 'bravura'}
                onChange={(e) =>
                  onUpdateScoreInfo({ musicFont: e.target.value as MusicNotationFont })
                }
                className="border border-slate-300 rounded px-1.5 py-0.5 bg-white text-slate-800 font-medium cursor-pointer"
              >
                {MUSIC_FONT_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        ) : (
          <div />
        )}

        <div className="flex items-center gap-2 no-print print:hidden">
          <button
            type="button"
            onClick={handleExportPdf}
            disabled={isExportingPdf}
            data-testid="export-pdf-button"
            className="flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded shadow hover:bg-blue-700 disabled:opacity-60 font-medium text-sm cursor-pointer transition-colors"
          >
            <FileDown className="w-4 h-4" />
            <span>{isExportingPdf ? 'Generating PDF...' : 'Save / Share PDF'}</span>
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="flex items-center gap-2 bg-slate-900 text-white px-4 py-2 rounded shadow hover:bg-slate-800 font-medium text-sm cursor-pointer transition-colors"
          >
            <Printer className="w-4 h-4 text-blue-400" />
            <span>Print to PDF</span>
          </button>
        </div>
      </div>

      {/* Live Drag HUD Tooltip */}
      {dragHudLabel && (
        <div
          data-testid="layout-drag-hud"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-3.5 py-1.5 rounded-full bg-slate-900 text-white text-xs font-mono font-bold shadow-lg pointer-events-none no-print print:hidden"
        >
          {dragHudLabel}
        </div>
      )}

      {/* Printable Sheet Pages */}
      {pages.map((page, pageIdx) => (
        <div
          key={pageIdx}
          className="sheet-page bg-white shadow-xl flex flex-col justify-between border border-slate-300 page-break relative box-border"
          style={{
            width: `${pageDims.widthPx}px`,
            minHeight: `${pageDims.heightPx}px`,
            paddingTop: `${pageSetup.margins.topMm}mm`,
            paddingBottom: `${pageSetup.margins.bottomMm}mm`,
            paddingLeft: `${pageSetup.margins.leftMm}mm`,
            paddingRight: `${pageSetup.margins.rightMm}mm`,
          }}
        >
          {/* Interactive Draggable Margin Guides (never printed/exported) */}
          {onUpdateScoreInfo && showDragGuides && (
            <div className="no-print print:hidden pointer-events-none absolute inset-0 z-20">
              {/* Top Margin Drag Line */}
              <div
                data-testid="drag-handle-margin-top"
                onPointerDown={startLayoutDrag('margin-top')}
                style={{ top: `${pageSetup.margins.topMm}mm` }}
                className="pointer-events-auto touch-none absolute left-0 right-0 -translate-y-1/2 h-3 cursor-ns-resize group flex items-center justify-center"
                title="Drag to adjust Top Margin"
              >
                <div className="w-full border-t border-dashed border-indigo-400/50 group-hover:border-indigo-600 transition-colors" />
                <span className="absolute right-2 -top-2.5 text-[9px] font-bold px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 opacity-75 group-hover:opacity-100 select-none">
                  ↕ Top {pageSetup.margins.topMm}mm
                </span>
              </div>

              {/* Bottom Margin Drag Line */}
              <div
                data-testid="drag-handle-margin-bottom"
                onPointerDown={startLayoutDrag('margin-bottom')}
                style={{ bottom: `${pageSetup.margins.bottomMm}mm` }}
                className="pointer-events-auto touch-none absolute left-0 right-0 translate-y-1/2 h-3 cursor-ns-resize group flex items-center justify-center"
                title="Drag to adjust Bottom Margin"
              >
                <div className="w-full border-t border-dashed border-indigo-400/50 group-hover:border-indigo-600 transition-colors" />
                <span className="absolute right-2 top-0.5 text-[9px] font-bold px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 opacity-75 group-hover:opacity-100 select-none">
                  ↕ Bottom {pageSetup.margins.bottomMm}mm
                </span>
              </div>

              {/* Left Margin Drag Line */}
              <div
                data-testid="drag-handle-margin-left"
                onPointerDown={startLayoutDrag('margin-left')}
                style={{ left: `${pageSetup.margins.leftMm}mm` }}
                className="pointer-events-auto touch-none absolute top-0 bottom-0 -translate-x-1/2 w-3 cursor-ew-resize group flex items-center justify-center"
                title="Drag to adjust Left & Right Margins"
              >
                <div className="h-full border-l border-dashed border-indigo-400/50 group-hover:border-indigo-600 transition-colors" />
              </div>

              {/* Right Margin Drag Line */}
              <div
                data-testid="drag-handle-margin-right"
                onPointerDown={startLayoutDrag('margin-right')}
                style={{ right: `${pageSetup.margins.rightMm}mm` }}
                className="pointer-events-auto touch-none absolute top-0 bottom-0 translate-x-1/2 w-3 cursor-ew-resize group flex items-center justify-center"
                title="Drag to adjust Left & Right Margins"
              >
                <div className="h-full border-l border-dashed border-indigo-400/50 group-hover:border-indigo-600 transition-colors" />
              </div>
            </div>
          )}

          <div className="flex-1 flex flex-col">
            {/* Page 1 Score Header */}
            {pageIdx === 0 && (() => {
              const compactness = pageSetup.headerCompactness || 'standard';
              const customSpacing = pageSetup.headerSpacing;
              const containerClass =
                compactness === 'compact'
                  ? 'border-b border-slate-300 pb-2'
                  : compactness === 'spacious'
                  ? 'border-b border-slate-300 pb-4'
                  : 'border-b border-slate-300 pb-3';

              const defaultMb = compactness === 'compact' ? 12 : compactness === 'spacious' ? 24 : 16;
              // Always keep at least 14px clearance below the header rule so System 1's staff label and tempo never collide with it
              const marginBottomPx = Math.max(14, customSpacing !== undefined ? customSpacing : defaultMb);

              const subtitleMarginClass =
                compactness === 'compact' ? 'mt-0' : compactness === 'spacious' ? 'mt-1.5' : 'mt-0.5';

              const metaMarginClass =
                compactness === 'compact' ? 'mt-1' : compactness === 'spacious' ? 'mt-4' : 'mt-2';

              const headerTextScale =
                pageSetup.staffScale < 0.85
                  ? Math.max(0.65, 0.58 + (pageSetup.staffScale / 0.85) * 0.42)
                  : 1.0;

              return (
                <div
                  data-testid="paginated-score-header"
                  className={`${containerClass} relative`}
                  style={{ marginBottom: `${marginBottomPx}px` }}
                >
                  {/* Draggable Header Size & Header Gap Handles */}
                  {onUpdateScoreInfo && showDragGuides && (
                    <>
                      <button
                        type="button"
                        data-testid="drag-handle-header-size"
                        onPointerDown={startLayoutDrag('header-size')}
                        className="no-print print:hidden touch-none absolute -top-1 right-0 z-30 px-1.5 py-0.5 rounded bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-800 text-[9px] font-bold cursor-nwse-resize select-none"
                        title="Drag to resize Title & Header text"
                      >
                        ⤢ Title {fonts.title.sizePt}pt
                      </button>
                      <div
                        data-testid="drag-handle-header-gap"
                        onPointerDown={startLayoutDrag('header-gap')}
                        className="no-print print:hidden touch-none absolute left-1/2 -translate-x-1/2 -bottom-2.5 z-30 px-2 py-0.5 rounded-full bg-blue-50 hover:bg-blue-100 border border-blue-300 text-blue-700 text-[9px] font-bold cursor-ns-resize select-none"
                        title="Drag up/down to adjust Header Gap"
                      >
                        ↕ Header Gap
                      </div>
                    </>
                  )}
                  <div className="text-center">
                    <h1 className="text-slate-900" style={getFontStyle(fonts.title, headerTextScale)}>
                      {score.info.title || 'Untitled Score'}
                    </h1>
                    {score.info.subtitle && (
                      <p className={`text-slate-600 ${subtitleMarginClass}`} style={getFontStyle(fonts.subtitle, headerTextScale)}>
                        {score.info.subtitle}
                      </p>
                    )}
                  </div>
                  <div className={`flex justify-between items-end ${metaMarginClass} text-xs font-serif text-slate-700`}>
                  <div>
                    {score.info.lyricist && (
                      <div style={getFontStyle(fonts.lyricist, headerTextScale)}>Words: {score.info.lyricist}</div>
                    )}
                    <div>Tempo: ♩ = {score.info.tempo}</div>
                  </div>
                  <div className="text-right">
                    {score.info.composer && (
                      <div style={getFontStyle(fonts.composer, headerTextScale)}>Music: {score.info.composer}</div>
                    )}
                    {score.info.arranger && (
                      <div style={getFontStyle(fonts.composer, headerTextScale)}>Arr.: {score.info.arranger}</div>
                    )}
                    {score.info.dateText && (
                      <div style={getFontStyle(fonts.composer, headerTextScale)} data-testid="score-header-date">
                        {score.info.dateType === 'composed'
                          ? `Comp.: ${score.info.dateText}`
                          : score.info.dateType === 'arranged'
                          ? `Arr.: ${score.info.dateText}`
                          : score.info.dateType === 'transcribed'
                          ? `Transcr.: ${score.info.dateText}`
                          : score.info.dateText}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })()}

            {/* Systems */}
            <div className="flex flex-col" style={{ gap: `${pageSetup.systemSpacing}px` }}>
              {page.systems.map((system, sysIdx) => {
                const scale = pageSetup.staffScale;
                const staffSpacing = pageSetup.staffSpacing;

                // Pre-compute exact rendered SVG height & top Y offset for every staff in this system
                // so connecting barlines between staves always align to the exact pixel (even with lyrics/substaff beams)
                const preparedStaves = system.staves.map((staffObj) => {
                  const fullStaff =
                    score.staves.find((s) => s.id === staffObj.staffId) || score.staves[0];
                  const childSubstaff = score.staves.find((s) => s.substaffOf === fullStaff.id);
                  const positionedElements =
                    staffObj.positionedElements ||
                    computeJustifiedStaffElementPositions(
                      staffObj.elements,
                      systemWidth,
                      system.isLastSystem,
                      undefined,
                      undefined,
                      scale
                    );
                  const multiMeasureRests =
                    staffObj.multiMeasureRests ||
                    (score.info.multiMeasureRests
                      ? computeMultiMeasureRests(positionedElements)
                      : undefined);
                  const subElems = childSubstaff ? (staffObj.substaffElements ?? []) : undefined;
                  const subPos = staffObj.substaffPositionedElements ?? [];

                  // Match StaffSvg's exact downward beam/stem clearance and lyric height math
                  const activeTimeSig = staffObj.elements.find((e) => e.type === 'time') as
                    | import('../../types/score').TimeSignatureElement
                    | undefined;
                  const pBeams = computeStaffBeams(
                    positionedElements,
                    centerY,
                    activeTimeSig,
                    scale,
                    childSubstaff ? 'voice-1' : undefined,
                    score.info.autoBeaming === true
                  );
                  const sBeams =
                    subElems && subElems.length > 0 && subPos.length > 0
                      ? computeStaffBeams(subPos, centerY, activeTimeSig, scale, 'voice-2', score.info.autoBeaming === true)
                      : [];
                  let lowestDownY = -Infinity;
                  for (const bg of [...pBeams, ...sBeams]) {
                    if (bg.stemDirection === 'down') {
                      for (const bn of bg.notes) {
                        if (bn.stemTipY > lowestDownY) lowestDownY = bn.stemTipY;
                      }
                    }
                  }
                  if (subElems && subElems.length > 0) {
                    const sBeamedIds = new Set(sBeams.flatMap((bg) => bg.notes.map((bn) => bn.note.id)));
                    for (const el of subElems) {
                      if (el.type === 'note' && !sBeamedIds.has(el.id) && el.duration > 1 && el.stemDirection !== 'none') {
                        const ys = (el.pitches || []).map((p) => calculatePitchY(centerY, p.diatonicOffset, scale));
                        if (ys.length > 0) {
                          const stemBot = Math.max(...ys) + 26 * scale;
                          if (stemBot > lowestDownY) lowestDownY = stemBot;
                        }
                      }
                    }
                  }

                  const pLyrics = computeStaffLyricsLayout(
                    staffObj.elements,
                    fullStaff.lyrics,
                    positionedElements,
                    centerY,
                    fullStaff.verses,
                    fullStaff.elements,
                    scale,
                    lowestDownY !== -Infinity ? { baselineOffsetY: lowestDownY + 15 * scale } : undefined
                  );
                  const maxPrimaryY =
                    pLyrics.syllables.length > 0
                      ? Math.max(...pLyrics.syllables.map((s) => s.y)) + 16 * scale
                      : 0;
                  const subPlacement = childSubstaff?.lyricPlacement ?? 'above';
                  const sLyrics =
                    subElems && subElems.length > 0 && subPos.length > 0 && subPlacement === 'below'
                      ? computeStaffLyricsLayout(
                          subElems,
                          childSubstaff?.lyrics || [],
                          subPos,
                          centerY,
                          childSubstaff?.verses,
                          undefined,
                          scale,
                          {
                            placement: 'below',
                            baselineOffsetY:
                              pLyrics.syllables.length > 0
                                ? Math.max(...pLyrics.syllables.map((s) => s.y)) + 18 * scale
                                : centerY + 38 * scale,
                          }
                        )
                      : { syllables: [] };
                  const maxSubY =
                    sLyrics.syllables.length > 0
                      ? Math.max(...sLyrics.syllables.map((s) => s.y)) + 16 * scale
                      : 0;
                  const renderedHeight = Math.max(centerY * 2, Math.max(maxPrimaryY, maxSubY) + 8 * scale);

                  return {
                    staffObj,
                    fullStaff,
                    childSubstaff,
                    positionedElements,
                    multiMeasureRests,
                    renderedHeight,
                  };
                });

                const staffTopOffsets: number[] = [];
                let accY = 0;
                for (let i = 0; i < preparedStaves.length; i++) {
                  staffTopOffsets.push(accY);
                  accY += preparedStaves[i].renderedHeight + staffSpacing;
                }

                return (
                <div
                  key={sysIdx}
                  id={`page-system-${pageIdx}-${sysIdx}`}
                  data-testid="paginated-system"
                  className="relative flex items-stretch"
                >
                  {/* Draggable Note Scale Handle on System 1 */}
                  {onUpdateScoreInfo && showDragGuides && pageIdx === 0 && sysIdx === 0 && (
                    <button
                      type="button"
                      data-testid="drag-handle-note-scale"
                      onPointerDown={startLayoutDrag('note-scale')}
                      className="no-print print:hidden touch-none absolute -right-2 top-1/2 -translate-y-1/2 z-30 px-1.5 py-1 rounded bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 text-emerald-800 text-[9px] font-bold cursor-ew-resize select-none shadow-xs"
                      title="Drag left/right to resize Notes"
                    >
                      ↔ {Math.round(pageSetup.staffScale * 100)}%
                    </button>
                  )}

                  {/* Draggable System Gap Handle between System 1 and System 2 */}
                  {onUpdateScoreInfo && showDragGuides && sysIdx === 0 && page.systems.length > 1 && (
                    <div
                      data-testid="drag-handle-system-gap"
                      onPointerDown={startLayoutDrag('system-gap')}
                      style={{ bottom: `-${Math.max(8, Math.round(pageSetup.systemSpacing / 2) + 6)}px` }}
                      className="no-print print:hidden touch-none absolute left-1/2 -translate-x-1/2 z-30 px-2 py-0.5 rounded-full bg-indigo-50 hover:bg-indigo-100 border border-indigo-300 text-indigo-700 text-[9px] font-bold cursor-ns-resize select-none"
                      title="Drag up/down to close or open System Gap"
                    >
                      ↕ System Gap ({pageSetup.systemSpacing}px)
                    </div>
                  )}

                  {/* Draggable Staff Gap Handle between Staff 1 and Staff 2 in Multi-Staff Systems */}
                  {onUpdateScoreInfo && showDragGuides && sysIdx === 0 && preparedStaves.length > 1 && (
                    <div
                      data-testid="drag-handle-staff-gap"
                      onPointerDown={startLayoutDrag('staff-gap')}
                      style={{
                        top: `${Math.round(preparedStaves[0].renderedHeight + staffSpacing / 2 - 8)}px`,
                      }}
                      className="no-print print:hidden touch-none absolute right-6 z-30 px-2 py-0.5 rounded-full bg-teal-50 hover:bg-teal-100 border border-teal-300 text-teal-700 text-[9px] font-bold cursor-ns-resize select-none"
                      title="Drag up/down to close or open Staff Gap"
                    >
                      ↕ Staff Gap ({pageSetup.staffSpacing}px)
                    </div>
                  )}
                  {/* System staves */}
                  <div
                    data-testid="multi-staff-container"
                    className="flex-1 flex flex-col pl-2 relative"
                    style={{ gap: `${pageSetup.staffSpacing}px` }}
                  >
                    {/* System Measure Number Badge (omitting Measure 1 on System 1 of Page 1) */}
                    {!(pageIdx === 0 && sysIdx === 0) &&
                      score.info.measureNumbering !== 'none' &&
                      system.startMeasureNumber !== undefined &&
                      (score.info.measureNumbering !== 'interval-5' || system.startMeasureNumber % 5 === 0) && (
                        <div
                          data-testid="system-measure-number"
                          className="absolute -top-3.5 left-2 bg-white border border-slate-400 rounded px-1 py-0.5 leading-none select-none z-10"
                          style={getFontStyle(fonts.measureNumbers)}
                        >
                          {system.startMeasureNumber}
                        </div>
                      )}
                    {preparedStaves.map(({ staffObj, fullStaff, childSubstaff, positionedElements, multiMeasureRests, renderedHeight }) => {
                      return (
                        <div key={staffObj.staffId} className="relative">
                          {pageIdx === 0 && sysIdx === 0 && fullStaff.name && (
                            <div
                              data-testid="staff-label"
                              className="absolute -top-3.5 left-1 text-slate-700 select-none z-10 pointer-events-none font-semibold"
                              style={getFontStyle(fonts.staffLabels, pageSetup.staffScale)}
                            >
                              {fullStaff.name}
                            </div>
                          )}
                          <StaffSvg
                            staff={{ ...fullStaff, elements: staffObj.elements }}
                            isActive={false}
                            centerY={centerY}
                            width={systemWidth}
                            cursorIndex={0}
                            pitchOffset={0}
                            onStaffClick={() => {}}
                            positionedElements={positionedElements}
                            isMergedSubstaff={Boolean(childSubstaff)}
                            substaffElements={childSubstaff ? (staffObj.substaffElements ?? []) : undefined}
                            substaffPositionedElements={staffObj.substaffPositionedElements}
                            substaffLyrics={childSubstaff?.lyrics}
                            substaffVerses={childSubstaff?.verses}
                            substaffLyricPlacement={childSubstaff?.lyricPlacement ?? 'above'}
                            multiMeasureRests={multiMeasureRests}
                            fullStaffElements={fullStaff.elements}
                            scale={pageSetup.staffScale}
                            fonts={fonts}
                            musicFont={score.info.musicFont ?? 'bravura'}
                            autoBeaming={score.info.autoBeaming === true}
                            isPageView={true}
                            svgHeightOverride={renderedHeight}
                          />
                        </div>
                      );
                    })}

                    {/* Continuous system barlines connecting grouped staves */}
                    {system.staves.length > 1 && score.info.connectStaves !== false && (() => {
                      const topStaffPos = preparedStaves[0].positionedElements;
                      const topStaffMm = preparedStaves[0].multiMeasureRests;
                      const hiddenBarIds = new Set(topStaffMm?.flatMap((mm) => mm.hiddenElementIds) || []);
                      const barPositions = topStaffPos.filter(
                        (p) => p.element.type === 'bar' && !hiddenBarIds.has(p.element.id)
                      );

                      const isBeamedWithNext = (staffIdx: number) => {
                        const s = score.staves.find((st) => st.id === system.staves[staffIdx]?.staffId);
                        return s?.beamWithNext ?? true;
                      };

                      return (
                        <svg
                          className="absolute inset-0 left-2 pointer-events-none w-full h-full overflow-visible"
                          aria-hidden="true"
                        >
                          {/* Single clean start barline for each staff */}
                          {system.staves.map((_, sIdx) => {
                            const yTop = Math.round(staffTopOffsets[sIdx] + centerY - 20 * scale);
                            const yBottom = Math.round(staffTopOffsets[sIdx] + centerY + 20 * scale);
                            return (
                              <line
                                key={`start-staff-${sIdx}`}
                                x1={0}
                                y1={yTop}
                                x2={0}
                                y2={yBottom}
                                stroke="#0f172a"
                                strokeWidth="1.2"
                              />
                            );
                          })}

                          {/* Connected start barline between beamed staves */}
                          {Array.from({ length: system.staves.length - 1 }).map((_, gapIdx) => {
                            if (!isBeamedWithNext(gapIdx)) return null;
                            const y1 = Math.round(staffTopOffsets[gapIdx] + centerY + 20 * scale);
                            const y2 = Math.round(staffTopOffsets[gapIdx + 1] + centerY - 20 * scale);
                            return (
                              <line
                                key={`start-conn-gap-${gapIdx}`}
                                x1={0}
                                y1={y1}
                                x2={0}
                                y2={y2}
                                stroke="#0f172a"
                                strokeWidth="1.2"
                                data-testid="system-bracket"
                              />
                            );
                          })}

                          {barPositions.map((bp) => {
                            const barEl = bp.element as import('../../types/score').BarLineElement;
                            const barType = barEl.barType || 'single';

                            return Array.from({ length: system.staves.length - 1 }).map((_, gapIdx) => {
                              if (!isBeamedWithNext(gapIdx)) return null;
                              const y1 = Math.round(staffTopOffsets[gapIdx] + centerY + 20 * scale);
                              const y2 = Math.round(staffTopOffsets[gapIdx + 1] + centerY - 20 * scale);

                              const isFlushRight =
                                barType === 'final'
                                  ? true
                                  : Math.round(bp.x + bp.width) >= Math.round(systemWidth) - 2;
                              const barLayout = getBarlineLayout(barType, bp.x, bp.width, scale, isFlushRight);

                              return (
                                <g key={`conn-${bp.element.id}-gap-${gapIdx}`}>
                                  {barLayout.lines.map((ln, lIdx) => (
                                    <line
                                      key={`conn-line-${lIdx}`}
                                      x1={ln.x}
                                      y1={y1}
                                      x2={ln.x}
                                      y2={y2}
                                      stroke="#0f172a"
                                      strokeWidth={ln.strokeWidth}
                                      data-testid="system-barline-connector"
                                    />
                                  ))}
                                </g>
                              );
                            });
                          })}
                        </svg>
                      );
                    })()}
                  </div>
                </div>
                );
              })}
            </div>
          </div>

          {/* Footer — compact & always anchored cleanly inside bottom margin */}
          <div className="page-footer shrink-0 text-center text-slate-500 pt-1.5 border-t border-slate-200 mt-1 flex items-center justify-between gap-2 text-[10px]">
            <div className="font-serif truncate">
              {score.info.copyright || `© ${new Date().getFullYear()} Note-ation`}
            </div>
            <div style={getFontStyle(fonts.pageNumbers)} className="shrink-0">
              — {pageIdx + 1} —
            </div>
          </div>
        </div>
      ))}
    </div>
  );
};
