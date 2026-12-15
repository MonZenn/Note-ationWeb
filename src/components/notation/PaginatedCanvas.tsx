import React, { useRef, useEffect, useState } from 'react';
import { Score, FontSetting } from '../../types/score';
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
  getFinalBarlineLayout,
  computeStaffBeams,
  computeStaffLyricsLayout,
  calculatePitchY,
} from '../../engine/layout/geometry';
import { StaffSvg } from './StaffSvg';
import { Printer, FileDown } from 'lucide-react';
import { exportSheetPagesToPdf } from '../../engine/export/pdfExport';

interface Props {
  score: Score;
  playbackCursor?: { staffIndex: number; elementIndex: number } | null;
}

function getFontStyle(setting: FontSetting, scale = 1.0): React.CSSProperties {
  return {
    fontFamily: setting.family,
    fontSize: `${Math.round(setting.sizePt * scale * 10) / 10}pt`,
    fontWeight: setting.bold ? 'bold' : 'normal',
    fontStyle: setting.italic ? 'italic' : 'normal',
  };
}

export const PaginatedCanvas: React.FC<Props> = ({ score, playbackCursor }) => {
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
      {/* Print & Direct PDF Export Buttons */}
      <div className="flex justify-end gap-2 no-print print:hidden" style={{ width: `${pageDims.widthPx}px` }}>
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

      {/* Printable Sheet Pages */}
      {pages.map((page, pageIdx) => (
        <div
          key={pageIdx}
          className="sheet-page bg-white shadow-xl flex flex-col justify-between border border-slate-300 page-break relative"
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
                  ? 'border-b pb-2'
                  : compactness === 'spacious'
                  ? 'border-b pb-4'
                  : 'border-b pb-3';

              const defaultMb = compactness === 'compact' ? 16 : compactness === 'spacious' ? 32 : 24;
              const marginBottomPx = customSpacing !== undefined ? customSpacing : defaultMb;

              const subtitleMarginClass =
                compactness === 'compact' ? 'mt-0.5' : compactness === 'spacious' ? 'mt-2' : 'mt-1';

              const metaMarginClass =
                compactness === 'compact' ? 'mt-2' : compactness === 'spacious' ? 'mt-6' : 'mt-4';

              return (
                <div
                  data-testid="paginated-score-header"
                  className={containerClass}
                  style={{ marginBottom: `${marginBottomPx}px` }}
                >
                  <div className="text-center">
                    <h1 className="text-slate-900" style={getFontStyle(fonts.title)}>
                      {score.info.title || 'Untitled Score'}
                    </h1>
                    {score.info.subtitle && (
                      <p className={`text-slate-600 ${subtitleMarginClass}`} style={getFontStyle(fonts.subtitle)}>
                        {score.info.subtitle}
                      </p>
                    )}
                  </div>
                  <div className={`flex justify-between items-end ${metaMarginClass} text-xs font-serif text-slate-700`}>
                  <div>
                    {score.info.lyricist && (
                      <div style={getFontStyle(fonts.lyricist)}>Words: {score.info.lyricist}</div>
                    )}
                    <div>Tempo: ♩ = {score.info.tempo}</div>
                  </div>
                  <div className="text-right">
                    {score.info.composer && (
                      <div style={getFontStyle(fonts.composer)}>Music: {score.info.composer}</div>
                    )}
                    {score.info.arranger && (
                      <div style={getFontStyle(fonts.composer)}>Arr.: {score.info.arranger}</div>
                    )}
                    {score.info.dateText && (
                      <div style={getFontStyle(fonts.composer)} data-testid="score-header-date">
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

                              const heavyStroke = 3.5 * scale;
                              const lightStroke = 1.5 * scale;

                              if (barType === 'double') {
                                return (
                                  <g key={`conn-${bp.element.id}-gap-${gapIdx}`}>
                                    <line x1={bp.x + 8 * scale} y1={y1} x2={bp.x + 8 * scale} y2={y2} stroke="#0f172a" strokeWidth={lightStroke} data-testid="system-barline-connector" />
                                    <line x1={bp.x + 13 * scale} y1={y1} x2={bp.x + 13 * scale} y2={y2} stroke="#0f172a" strokeWidth={lightStroke} data-testid="system-barline-connector" />
                                  </g>
                                );
                              }
                              if (barType === 'final') {
                                const finalLayout = getFinalBarlineLayout(bp.x, bp.width, scale, true);
                                return (
                                  <g key={`conn-${bp.element.id}-gap-${gapIdx}`}>
                                    <line
                                      x1={finalLayout.thinX}
                                      y1={y1}
                                      x2={finalLayout.thinX}
                                      y2={y2}
                                      stroke="#0f172a"
                                      strokeWidth={finalLayout.thinStrokeWidth}
                                      data-testid="system-barline-connector"
                                    />
                                    <line
                                      x1={finalLayout.thickX}
                                      y1={y1}
                                      x2={finalLayout.thickX}
                                      y2={y2}
                                      stroke="#0f172a"
                                      strokeWidth={finalLayout.thickStrokeWidth}
                                      data-testid="system-barline-connector"
                                    />
                                  </g>
                                );
                              }
                              if (barType === 'repeat-start') {
                                return (
                                  <g key={`conn-${bp.element.id}-gap-${gapIdx}`}>
                                    <line x1={bp.x + 5 * scale} y1={y1} x2={bp.x + 5 * scale} y2={y2} stroke="#0f172a" strokeWidth={heavyStroke} data-testid="system-barline-connector" />
                                    <line x1={bp.x + 10 * scale} y1={y1} x2={bp.x + 10 * scale} y2={y2} stroke="#0f172a" strokeWidth={lightStroke} data-testid="system-barline-connector" />
                                  </g>
                                );
                              }
                              if (barType === 'repeat-end') {
                                return (
                                  <g key={`conn-${bp.element.id}-gap-${gapIdx}`}>
                                    <line x1={bp.x + 10 * scale} y1={y1} x2={bp.x + 10 * scale} y2={y2} stroke="#0f172a" strokeWidth={lightStroke} data-testid="system-barline-connector" />
                                    <line x1={bp.x + 14 * scale} y1={y1} x2={bp.x + 14 * scale} y2={y2} stroke="#0f172a" strokeWidth={heavyStroke} data-testid="system-barline-connector" />
                                  </g>
                                );
                              }
                              if (barType === 'repeat-both') {
                                return (
                                  <g key={`conn-${bp.element.id}-gap-${gapIdx}`}>
                                    <line x1={bp.x + 8 * scale} y1={y1} x2={bp.x + 8 * scale} y2={y2} stroke="#0f172a" strokeWidth={lightStroke} data-testid="system-barline-connector" />
                                    <line x1={bp.x + 12 * scale} y1={y1} x2={bp.x + 12 * scale} y2={y2} stroke="#0f172a" strokeWidth={heavyStroke} data-testid="system-barline-connector" />
                                    <line x1={bp.x + 16 * scale} y1={y1} x2={bp.x + 16 * scale} y2={y2} stroke="#0f172a" strokeWidth={lightStroke} data-testid="system-barline-connector" />
                                  </g>
                                );
                              }

                              return (
                                <line
                                  key={`conn-${bp.element.id}-gap-${gapIdx}`}
                                  x1={bp.x + 10 * scale}
                                  y1={y1}
                                  x2={bp.x + 10 * scale}
                                  y2={y2}
                                  stroke="#0f172a"
                                  strokeWidth={lightStroke}
                                  data-testid="system-barline-connector"
                                />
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

          {/* Footer */}
          <div className="page-footer shrink-0 text-center text-slate-500 pt-2 border-t mt-2 flex flex-col items-center gap-1">
            <div style={getFontStyle(fonts.pageNumbers)}>— {pageIdx + 1} —</div>
            <div className="text-xs font-serif">
              {score.info.copyright || `© ${new Date().getFullYear()} Note-ation`}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
};
