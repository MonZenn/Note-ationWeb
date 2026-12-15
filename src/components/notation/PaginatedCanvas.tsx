import React, { useRef, useEffect, useState, useMemo } from 'react';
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
  const pages = useMemo(
    () =>
      wrapScoreIntoPages(score, {
        systemWidth,
        scale: pageSetup.staffScale,
        systemSpacing: pageSetup.systemSpacing,
        staffSpacing: pageSetup.staffSpacing,
      }),
    [score, systemWidth, pageSetup.staffScale, pageSetup.systemSpacing, pageSetup.staffSpacing]
  );

  // Throttled slider commit helper so dragging layout sliders never floods Redux/undo history at 60fps
  const sliderCommitTimerRef = useRef<number | null>(null);
  const pendingUpdatesRef = useRef<Partial<ScoreInfo> | null>(null);
  const flushSliderUpdate = () => {
    if (sliderCommitTimerRef.current !== null) {
      window.clearTimeout(sliderCommitTimerRef.current);
      sliderCommitTimerRef.current = null;
    }
    if (pendingUpdatesRef.current && onUpdateScoreInfo) {
      const payload = pendingUpdatesRef.current;
      pendingUpdatesRef.current = null;
      onUpdateScoreInfo(payload);
    }
  };
  const scheduleSliderUpdate = (updates: Partial<ScoreInfo>) => {
    if (!onUpdateScoreInfo) return;
    pendingUpdatesRef.current = updates;
    if (sliderCommitTimerRef.current === null) {
      sliderCommitTimerRef.current = window.setTimeout(() => {
        sliderCommitTimerRef.current = null;
        if (pendingUpdatesRef.current) {
          const payload = pendingUpdatesRef.current;
          pendingUpdatesRef.current = null;
          onUpdateScoreInfo(payload);
        }
      }, 90);
    }
  };
  useEffect(() => {
    return () => {
      if (sliderCommitTimerRef.current !== null) {
        window.clearTimeout(sliderCommitTimerRef.current);
      }
    };
  }, []);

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
      className="flex-1 overflow-y-auto bg-slate-200 p-8 flex flex-col items-center gap-6 print:block print:bg-white print:p-0 print:gap-0 print:overflow-visible"
    >
      {/* Live Page Layout Sliders Bar + Print & PDF Export Buttons */}
      <div
        className="flex flex-col gap-2 no-print print:hidden"
        style={{ width: `${pageDims.widthPx}px` }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          {onUpdateScoreInfo ? (
            <div className="flex flex-wrap items-center gap-2 text-xs">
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
                className="px-2.5 py-1.5 rounded-md border border-blue-300 bg-blue-50 text-blue-700 hover:bg-blue-100 font-semibold cursor-pointer"
                title="Shrink title & margins and tighten spacing for maximum readability"
              >
                Compact Fit
              </button>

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
                className="px-2.5 py-1.5 rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 font-semibold cursor-pointer"
                title="Flip Portrait / Landscape"
              >
                {(pageSetup.pageWidthMm ?? 215.9) > (pageSetup.pageHeightMm ?? 279.4)
                  ? 'Landscape'
                  : 'Portrait'}
              </button>

              <label className="flex items-center gap-1.5 bg-white border border-slate-300 rounded-md px-2 py-1">
                <span className="font-semibold text-slate-600">Font:</span>
                <select
                  aria-label="Music Notation Font"
                  data-testid="quick-music-font-select"
                  value={score.info.musicFont ?? 'bravura'}
                  onChange={(e) =>
                    onUpdateScoreInfo({ musicFont: e.target.value as MusicNotationFont })
                  }
                  className="bg-transparent text-slate-800 font-medium cursor-pointer focus:outline-none"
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

        {/* Draggable Slider Bars for Notes, Title, Margins, Header Gap, System Gap, Staff Gap */}
        {onUpdateScoreInfo && (
          <div
            data-testid="page-quick-layout-bar"
            className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-x-4 gap-y-2 bg-white border border-slate-300 rounded-lg px-3.5 py-2.5 shadow-sm text-[11px]"
          >
            {/* Notes Size Slider */}
            <label className="flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-700">Notes</span>
                <span className="font-mono font-bold text-blue-700">
                  {Math.round(pageSetup.staffScale * 100)}%
                </span>
              </div>
              <input
                type="range"
                aria-label="Notes Size"
                data-testid="slider-notes-scale"
                min={40}
                max={140}
                step={2}
                value={Math.round(pageSetup.staffScale * 100)}
                onChange={(e) =>
                  scheduleSliderUpdate({
                    pageSetup: { ...pageSetup, staffScale: Number(e.target.value) / 100 },
                  })
                }
                onPointerUp={flushSliderUpdate}
                className="w-full h-1.5 accent-blue-600 cursor-pointer"
              />
            </label>

            {/* Title / Header Text Size Slider */}
            <label className="flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-700">Header Size</span>
                <span className="font-mono font-bold text-blue-700">{fonts.title.sizePt}pt</span>
              </div>
              <input
                type="range"
                aria-label="Header Size"
                data-testid="slider-header-size"
                min={10}
                max={32}
                step={1}
                value={fonts.title.sizePt}
                onChange={(e) => {
                  const nextTitle = Number(e.target.value);
                  const ratio = nextTitle / Math.max(1, fonts.title.sizePt);
                  scheduleSliderUpdate({
                    fonts: {
                      ...fonts,
                      title: { ...fonts.title, sizePt: nextTitle },
                      subtitle: {
                        ...fonts.subtitle,
                        sizePt: Math.max(8, Math.min(22, Math.round(fonts.subtitle.sizePt * ratio))),
                      },
                      composer: {
                        ...fonts.composer,
                        sizePt: Math.max(8, Math.min(16, Math.round(fonts.composer.sizePt * ratio))),
                      },
                      lyricist: {
                        ...fonts.lyricist,
                        sizePt: Math.max(8, Math.min(16, Math.round(fonts.lyricist.sizePt * ratio))),
                      },
                    },
                  });
                }}
                onPointerUp={flushSliderUpdate}
                className="w-full h-1.5 accent-blue-600 cursor-pointer"
              />
            </label>

            {/* Page Margins Slider */}
            <label className="flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-700">Margins</span>
                <span className="font-mono font-bold text-blue-700">{pageSetup.margins.leftMm}mm</span>
              </div>
              <input
                type="range"
                aria-label="Page Margins"
                data-testid="slider-page-margins"
                min={3}
                max={28}
                step={1}
                value={pageSetup.margins.leftMm}
                onChange={(e) => {
                  const mm = Number(e.target.value);
                  scheduleSliderUpdate({
                    pageSetup: {
                      ...pageSetup,
                      margins: { topMm: mm, bottomMm: mm, leftMm: mm, rightMm: mm },
                    },
                  });
                }}
                onPointerUp={flushSliderUpdate}
                className="w-full h-1.5 accent-blue-600 cursor-pointer"
              />
            </label>

            {/* Header Margin / Gap Slider */}
            <label className="flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-700">Header Gap</span>
                <span className="font-mono font-bold text-blue-700">
                  {pageSetup.headerSpacing ?? 16}px
                </span>
              </div>
              <input
                type="range"
                aria-label="Header Gap"
                data-testid="slider-header-gap"
                min={0}
                max={48}
                step={2}
                value={pageSetup.headerSpacing ?? 16}
                onChange={(e) =>
                  scheduleSliderUpdate({
                    pageSetup: {
                      ...pageSetup,
                      headerCompactness: 'compact',
                      headerSpacing: Number(e.target.value),
                    },
                  })
                }
                onPointerUp={flushSliderUpdate}
                className="w-full h-1.5 accent-blue-600 cursor-pointer"
              />
            </label>

            {/* System Gap Slider (works for 1 staff or multiple staves) */}
            <label className="flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-700">System Gap</span>
                <span className="font-mono font-bold text-blue-700">{pageSetup.systemSpacing}px</span>
              </div>
              <input
                type="range"
                aria-label="System Gap"
                data-testid="slider-system-gap"
                min={4}
                max={100}
                step={2}
                value={pageSetup.systemSpacing}
                onChange={(e) =>
                  scheduleSliderUpdate({
                    pageSetup: { ...pageSetup, systemSpacing: Number(e.target.value) },
                  })
                }
                onPointerUp={flushSliderUpdate}
                className="w-full h-1.5 accent-blue-600 cursor-pointer"
              />
            </label>

            {/* Staff Gap Slider (for multi-staff spacing) */}
            <label className="flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-700">Staff Gap</span>
                <span className="font-mono font-bold text-blue-700">{pageSetup.staffSpacing}px</span>
              </div>
              <input
                type="range"
                aria-label="Staff Gap"
                data-testid="slider-staff-gap"
                min={0}
                max={90}
                step={2}
                value={pageSetup.staffSpacing}
                onChange={(e) =>
                  scheduleSliderUpdate({
                    pageSetup: { ...pageSetup, staffSpacing: Number(e.target.value) },
                  })
                }
                onPointerUp={flushSliderUpdate}
                className="w-full h-1.5 accent-blue-600 cursor-pointer"
              />
            </label>
          </div>
        )}
      </div>

      {/* Printable Sheet Pages */}
      {pages.map((page, pageIdx) => (
        <div
          key={pageIdx}
          className={`sheet-page bg-white shadow-xl flex flex-col justify-between border border-slate-300 relative box-border ${
            pageIdx < pages.length - 1 ? 'page-break' : ''
          }`}
          style={{
            width: `${pageDims.widthPx}px`,
            minHeight: `${pageDims.heightPx}px`,
            paddingTop: `${pageSetup.margins.topMm}mm`,
            paddingBottom: `${pageSetup.margins.bottomMm}mm`,
            paddingLeft: `${pageSetup.margins.leftMm}mm`,
            paddingRight: `${pageSetup.margins.rightMm}mm`,
          }}
        >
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
                  className={containerClass}
                  style={{ marginBottom: `${marginBottomPx}px` }}
                >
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
