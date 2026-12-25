import React, { useState, useRef, useEffect } from 'react';
import { X, RotateCcw, Check, ChevronRight, Trash2, Sparkles } from 'lucide-react';
import { InkPoint, InkStroke } from '../../engine/ink/musicInkRecognizer';
import {
  CALIBRATION_SYMBOLS,
  CalibrationSymbolId,
  addUserInkSample,
  clearUserInkProfile,
  getTrainedSymbolCounts,
  loadUserInkProfile,
  removeUserInkSamplesForSymbol,
  setDismissedCalibration,
} from '../../engine/ink/userInkProfile';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onProfileChanged?: (totalSamples: number, trainedCount: number) => void;
}

function strokeToPath(points: InkPoint[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) {
    const p = points[0];
    return `M ${p.x.toFixed(1)} ${p.y.toFixed(1)} L ${(p.x + 0.5).toFixed(1)} ${(p.y + 0.5).toFixed(1)}`;
  }
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 1; i < points.length - 1; i++) {
    const xc = (points[i].x + points[i + 1].x) / 2;
    const yc = (points[i].y + points[i + 1].y) / 2;
    d += ` Q ${points[i].x.toFixed(1)} ${points[i].y.toFixed(1)}, ${xc.toFixed(1)} ${yc.toFixed(1)}`;
  }
  const last = points[points.length - 1];
  d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
  return d;
}

const PAD_WIDTH = 440;
const PAD_HEIGHT = 200;
const STAFF_CENTER_Y = 100;
const STAFF_LINE_GAP = 16; // Matches ~1.6x comfortable drawing scale

export const InkCalibrationModal: React.FC<Props> = ({ isOpen, onClose, onProfileChanged }) => {
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [strokes, setStrokes] = useState<InkStroke[]>([]);
  const [activeStroke, setActiveStroke] = useState<InkPoint[] | null>(null);
  const [counts, setCounts] = useState<Record<CalibrationSymbolId, number>>(() =>
    getTrainedSymbolCounts()
  );
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const activePointerIdRef = useRef<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    if (isOpen) {
      const freshCounts = getTrainedSymbolCounts(loadUserInkProfile());
      setCounts(freshCounts);
      setStrokes([]);
      setActiveStroke(null);
      setStatusMessage(null);
      // Start on the first untrained symbol if any
      const firstUntrained = CALIBRATION_SYMBOLS.findIndex((s) => (freshCounts[s.id] ?? 0) === 0);
      setActiveIndex(firstUntrained !== -1 ? firstUntrained : 0);
    }
  }, [isOpen]);

  // Block native Safari/iPadOS touch scroll inside the drawing pad
  useEffect(() => {
    if (!isOpen) return;
    const el = svgRef.current;
    if (!el) return;
    const prevent = (ev: TouchEvent) => {
      ev.preventDefault();
    };
    el.addEventListener('touchstart', prevent, { passive: false });
    el.addEventListener('touchmove', prevent, { passive: false });
    return () => {
      el.removeEventListener('touchstart', prevent);
      el.removeEventListener('touchmove', prevent);
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const currentSpec = CALIBRATION_SYMBOLS[activeIndex] ?? CALIBRATION_SYMBOLS[0];
  const trainedSymbolsCount = CALIBRATION_SYMBOLS.filter((s) => (counts[s.id] ?? 0) > 0).length;
  const totalSamples = Object.values(counts).reduce((a, b) => a + b, 0);

  const notifyParent = (nextCounts: Record<CalibrationSymbolId, number>) => {
    const tCount = CALIBRATION_SYMBOLS.filter((s) => (nextCounts[s.id] ?? 0) > 0).length;
    const sCount = Object.values(nextCounts).reduce((a, b) => a + b, 0);
    onProfileChanged?.(sCount, tCount);
  };

  const getLocalPoint = (e: React.PointerEvent<SVGSVGElement>): InkPoint => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0, t: Date.now() };
    const rect = svg.getBoundingClientRect();
    const scaleX = PAD_WIDTH / Math.max(1, rect.width);
    const scaleY = PAD_HEIGHT / Math.max(1, rect.height);
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
      t: Date.now(),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore in test environments
    }
    activePointerIdRef.current = e.pointerId;
    setActiveStroke([getLocalPoint(e)]);
    setStatusMessage(null);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    const pt = getLocalPoint(e);
    setActiveStroke((prev) => {
      if (!prev) return [pt];
      const last = prev[prev.length - 1];
      if (last && Math.hypot(pt.x - last.x, pt.y - last.y) < 1.5) return prev;
      return [...prev, pt];
    });
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    activePointerIdRef.current = null;
    if (activeStroke && activeStroke.length > 0) {
      setStrokes((prev) => [...prev, { points: activeStroke }]);
    }
    setActiveStroke(null);
  };

  const handleClearPad = () => {
    setStrokes([]);
    setActiveStroke(null);
    setStatusMessage(null);
  };

  const handleSaveSample = (advance: boolean) => {
    if (strokes.length === 0) {
      setStatusMessage('Draw the symbol on the staff above first.');
      return;
    }
    const nextProfile = addUserInkSample(currentSpec.id, strokes, 1.6);
    const nextCounts = getTrainedSymbolCounts(nextProfile);
    setCounts(nextCounts);
    notifyParent(nextCounts);
    setStrokes([]);
    setActiveStroke(null);

    if (advance && activeIndex < CALIBRATION_SYMBOLS.length - 1) {
      setActiveIndex(activeIndex + 1);
      setStatusMessage(`Saved ${currentSpec.title}! Now draw ${CALIBRATION_SYMBOLS[activeIndex + 1].title}.`);
    } else {
      setStatusMessage(
        `Saved ${currentSpec.title} (${nextCounts[currentSpec.id]} sample${nextCounts[currentSpec.id] === 1 ? '' : 's'}). Draw another variation or tap Next.`
      );
    }
  };

  const handleSkip = () => {
    setStrokes([]);
    setActiveStroke(null);
    setStatusMessage(null);
    if (activeIndex < CALIBRATION_SYMBOLS.length - 1) {
      setActiveIndex(activeIndex + 1);
    }
  };

  const handleClearSymbol = () => {
    const nextProfile = removeUserInkSamplesForSymbol(currentSpec.id);
    const nextCounts = getTrainedSymbolCounts(nextProfile);
    setCounts(nextCounts);
    notifyParent(nextCounts);
    setStrokes([]);
    setStatusMessage(`Cleared saved samples for ${currentSpec.title}.`);
  };

  const handleResetAll = () => {
    const nextProfile = clearUserInkProfile();
    const nextCounts = getTrainedSymbolCounts(nextProfile);
    setCounts(nextCounts);
    notifyParent(nextCounts);
    setStrokes([]);
    setActiveIndex(0);
    setStatusMessage('Cleared all personal handwriting samples.');
  };

  const handleDone = () => {
    setDismissedCalibration(true);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4"
      data-testid="ink-calibration-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Train Your Handwriting"
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[92dvh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-indigo-500 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4 text-white" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold leading-tight truncate">
                Train Your Handwriting
              </h2>
              <p className="text-[11px] text-slate-300 truncate">
                Draw how you write each note so recognition adapts to your exact style (saved locally)
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span
              className="px-2.5 py-1 rounded-full bg-indigo-500/25 border border-indigo-400/40 text-indigo-100 text-xs font-semibold"
              data-testid="calibration-progress-badge"
            >
              {trainedSymbolsCount}/{CALIBRATION_SYMBOLS.length} trained
            </span>
            <button
              type="button"
              onClick={handleDone}
              className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
              aria-label="Close calibration"
              data-testid="calibration-close-btn"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 flex flex-col gap-4">
          {/* Symbol Selector Grid */}
          <div className="flex flex-wrap gap-1.5" data-testid="calibration-symbol-list">
            {CALIBRATION_SYMBOLS.map((spec, idx) => {
              const count = counts[spec.id] ?? 0;
              const isActive = idx === activeIndex;
              return (
                <button
                  key={spec.id}
                  type="button"
                  onClick={() => {
                    setActiveIndex(idx);
                    setStrokes([]);
                    setActiveStroke(null);
                    setStatusMessage(null);
                  }}
                  data-testid={`calibration-chip-${spec.id}`}
                  className={`px-2 py-1 rounded-lg text-[11px] font-semibold border transition-colors flex items-center gap-1 cursor-pointer ${
                    isActive
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                      : count > 0
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <span>{spec.title}</span>
                  {count > 0 && (
                    <span
                      className={`inline-flex items-center gap-0.5 text-[10px] px-1 rounded ${
                        isActive ? 'bg-indigo-500 text-white' : 'bg-emerald-200/80 text-emerald-900'
                      }`}
                    >
                      <Check className="w-2.5 h-2.5" />
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Active Prompt Card */}
          <div className="bg-indigo-50/70 border border-indigo-200 rounded-xl px-4 py-3 flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-indigo-600">
                  {currentSpec.category} · Step {activeIndex + 1} of {CALIBRATION_SYMBOLS.length}
                </span>
              </div>
              <h3 className="text-base font-bold text-slate-900 mt-0.5" data-testid="calibration-active-title">
                {currentSpec.title}
              </h3>
              <p className="text-xs text-slate-700 mt-0.5">{currentSpec.instruction}</p>
              <p className="text-[11px] text-slate-500 mt-0.5 italic">{currentSpec.tip}</p>
            </div>
            {(counts[currentSpec.id] ?? 0) > 0 && (
              <button
                type="button"
                onClick={handleClearSymbol}
                className="px-2 py-1 rounded-md text-[11px] font-semibold bg-white text-slate-600 hover:text-red-600 border border-slate-200 hover:border-red-200 flex items-center gap-1 shrink-0 cursor-pointer"
                title="Clear samples for this symbol"
              >
                <Trash2 className="w-3 h-3" />
                <span>Clear ({counts[currentSpec.id]})</span>
              </button>
            )}
          </div>

          {/* Drawing Staff Pad */}
          <div className="flex flex-col items-center gap-2">
            <div className="w-full max-w-[480px] rounded-xl border-2 border-dashed border-indigo-300 bg-slate-50 overflow-hidden shadow-inner">
              <svg
                ref={svgRef}
                viewBox={`0 0 ${PAD_WIDTH} ${PAD_HEIGHT}`}
                className="w-full h-[200px] block select-none"
                style={{
                  touchAction: 'none',
                  cursor: 'crosshair',
                  WebkitUserSelect: 'none',
                  userSelect: 'none',
                  WebkitTouchCallout: 'none',
                }}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                data-testid="calibration-pad-svg"
              >
                {/* 5-Line Reference Staff */}
                {[-2, -1, 0, 1, 2].map((lineIdx) => (
                  <line
                    key={lineIdx}
                    x1={24}
                    y1={STAFF_CENTER_Y + lineIdx * STAFF_LINE_GAP}
                    x2={PAD_WIDTH - 24}
                    y2={STAFF_CENTER_Y + lineIdx * STAFF_LINE_GAP}
                    stroke="#94a3b8"
                    strokeWidth={1.2}
                  />
                ))}

                {/* Watermark prompt when pad is empty */}
                {strokes.length === 0 && !activeStroke && (
                  <text
                    x={PAD_WIDTH / 2}
                    y={PAD_HEIGHT - 16}
                    textAnchor="middle"
                    fontSize="12"
                    fill="#94a3b8"
                    className="pointer-events-none select-none"
                  >
                    Draw “{currentSpec.title}” here with Apple Pencil, stylus, finger, or mouse
                  </text>
                )}

                {/* Completed strokes */}
                {strokes.map((s, idx) => (
                  <path
                    key={`cal-stroke-${idx}`}
                    d={strokeToPath(s.points)}
                    fill="none"
                    stroke="#1d4ed8"
                    strokeWidth={3.2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="pointer-events-none"
                  />
                ))}

                {/* Active stroke */}
                {activeStroke && (
                  <path
                    d={strokeToPath(activeStroke)}
                    fill="none"
                    stroke="#2563eb"
                    strokeWidth={3.4}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="pointer-events-none"
                  />
                )}
              </svg>
            </div>

            {statusMessage && (
              <div
                className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full"
                data-testid="calibration-status-msg"
              >
                {statusMessage}
              </div>
            )}

            {/* Pad Action Buttons */}
            <div className="flex flex-wrap items-center justify-center gap-2 mt-1">
              <button
                type="button"
                onClick={handleClearPad}
                disabled={strokes.length === 0}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border flex items-center gap-1.5 transition-colors ${
                  strokes.length > 0
                    ? 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100 cursor-pointer'
                    : 'bg-slate-50 text-slate-400 border-slate-200 cursor-not-allowed'
                }`}
                data-testid="calibration-clear-btn"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Clear Pad
              </button>

              <button
                type="button"
                onClick={() => handleSaveSample(false)}
                disabled={strokes.length === 0}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  strokes.length > 0
                    ? 'bg-indigo-50 text-indigo-700 border-indigo-300 hover:bg-indigo-100 cursor-pointer'
                    : 'bg-slate-50 text-slate-400 border-slate-200 cursor-not-allowed'
                }`}
                data-testid="calibration-save-another-btn"
              >
                + Save Sample
              </button>

              <button
                type="button"
                onClick={() => handleSaveSample(true)}
                disabled={strokes.length === 0}
                className={`px-4 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 shadow-xs transition-colors ${
                  strokes.length > 0
                    ? 'bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer'
                    : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                }`}
                data-testid="calibration-save-next-btn"
              >
                <span>Save &amp; Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={handleSkip}
                disabled={activeIndex >= CALIBRATION_SYMBOLS.length - 1}
                className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                data-testid="calibration-skip-btn"
              >
                Skip →
              </button>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={handleResetAll}
            disabled={totalSamples === 0}
            className="text-xs font-semibold text-red-600 hover:text-red-700 disabled:opacity-40 cursor-pointer"
            data-testid="calibration-reset-all-btn"
          >
            Reset All ({totalSamples})
          </button>

          <button
            type="button"
            onClick={handleDone}
            className="px-4 py-2 rounded-lg text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white shadow-xs cursor-pointer"
            data-testid="calibration-done-btn"
          >
            Done — Start Writing
          </button>
        </div>
      </div>
    </div>
  );
};
