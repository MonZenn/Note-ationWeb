import React, { useState, useRef, useEffect } from 'react';
import { Score, TextElement, TempoElement, KeySignatureElement, ClefElement, Staff, ActiveLyricInput } from '../../types/score';
import { StaffSvg } from './StaffSvg';
import { computeSynchronizedScoreLayout } from '../../engine/layout/ribbon';
import { computeScoreMeasureNumbers } from '../../engine/layout/geometry';
import { Pencil, Check } from 'lucide-react';
import { LyricAdvanceType } from './InlineLyricInput';
import { RecognizedInkAction } from '../../engine/ink/musicInkRecognizer';

interface Props {
  score: Score;
  activeStaffIndex: number;
  cursorIndex: number;
  pitchOffset: number;
  onSelectStaff: (index: number) => void;
  onStaffClick: (elementIndex: number, pitchOffset: number) => void;
  selectedRange?: { startIndex: number; endIndex: number } | null;
  onRangeSelect?: (range: { startIndex: number; endIndex: number } | null, anchorIndex?: number) => void;
  onTextClick?: (element: TextElement, staffIndex: number) => void;
  onTempoClick?: (element: TempoElement, staffIndex: number) => void;
  onKeyClick?: (element: KeySignatureElement, staffIndex: number) => void;
  onClefClick?: (element: ClefElement, staffIndex: number) => void;
  onUpdateStaff?: (index: number, updates: Partial<Staff>) => void;
  isPlaying?: boolean;
  playbackCursor?: { staffIndex: number; elementIndex: number } | null;
  activeLyricInput?: ActiveLyricInput | null;
  onCommitLyric?: (text: string, options: { trailingHyphen?: boolean; advance: LyricAdvanceType }) => void;
  onCancelLyric?: () => void;
  onLyricDoubleClick?: (staffIndex: number, noteId: string, verseIndex: number) => void;
  activeNotehead?: import('../../types/score').NoteheadType;
  staffScale?: number;
  drawMode?: boolean;
  stylusOnly?: boolean;
  drawTool?: 'ink' | 'pan' | 'lasso' | 'move';
  onInkRecognized?: (staffIndex: number, action: RecognizedInkAction) => void;
  onInkUnrecognized?: () => void;
  onLassoSelect?: (staffIndex: number, range: { startIndex: number; endIndex: number } | null) => void;
  onMovePitchDrag?: (staffIndex: number, deltaSteps: number, touchedNoteIndex?: number) => void;
  onMoveHorizontalDrag?: (staffIndex: number, direction: -1 | 1, touchedElementIndex?: number) => void;
}

export const RibbonCanvas: React.FC<Props> = ({
  score,
  activeStaffIndex,
  cursorIndex,
  pitchOffset,
  onSelectStaff,
  onStaffClick,
  selectedRange,
  onRangeSelect,
  onTextClick,
  onTempoClick,
  onKeyClick,
  onClefClick,
  onUpdateStaff,
  isPlaying = false,
  playbackCursor = null,
  activeLyricInput,
  onCommitLyric,
  onCancelLyric,
  onLyricDoubleClick,
  activeNotehead,
  staffScale = 1.0,
  drawMode = false,
  stylusOnly = false,
  drawTool = 'ink',
  onInkRecognized,
  onInkUnrecognized,
  onLassoSelect,
  onMovePitchDrag,
  onMoveHorizontalDrag,
}) => {
  const [editingStaffIndex, setEditingStaffIndex] = useState<number | null>(null);
  const [editNameValue, setEditNameValue] = useState<string>('');
  const [extraCanvasWidth, setExtraCanvasWidth] = useState<number>(0);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const staffRowRefs = useRef<(HTMLDivElement | null)[]>([]);
  const mousePanRef = useRef<{ startX: number; startY: number; scrollLeft: number; scrollTop: number } | null>(null);

  const handlePanScroll = (dx: number, dy: number) => {
    const container = scrollContainerRef.current;
    if (!container) return;
    container.scrollLeft += dx;
    container.scrollTop += dy;
    // Auto-extend trailing blank staff space whenever user scrolls near the right edge
    if (container.scrollLeft + container.clientWidth >= container.scrollWidth - 260) {
      setExtraCanvasWidth((w) => w + 600);
    }
  };

  const handleQuickScroll = (deltaX: number) => {
    const container = scrollContainerRef.current;
    if (!container) return;
    if (deltaX > 0 && container.scrollLeft + container.clientWidth + deltaX >= container.scrollWidth - 220) {
      setExtraCanvasWidth((w) => w + 700);
    }
    container.scrollBy({ left: deltaX, behavior: 'smooth' });
  };

  const handleStartRename = (idx: number, currentName: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingStaffIndex(idx);
    setEditNameValue(currentName);
  };

  const handleSaveRename = (idx: number) => {
    if (onUpdateStaff && editNameValue.trim()) {
      onUpdateStaff(idx, { name: editNameValue.trim() });
    }
    setEditingStaffIndex(null);
  };

  const synchronizedPositions = computeSynchronizedScoreLayout(score);
  const measureInfos = computeScoreMeasureNumbers(score);
  const maxElements = Math.max(0, ...score.staves.map((s) => s.elements.length));
  const maxStaffWidth = Math.max(
    0,
    ...synchronizedPositions.map((positions) =>
      positions.length > 0 ? positions[positions.length - 1].x + positions[positions.length - 1].width : 0
    )
  );
  const baseCanvasWidth = Math.max(1600, maxElements * 40 + 400, maxStaffWidth + 200);
  const canvasWidth = drawMode
    ? Math.max(baseCanvasWidth, Math.round(maxStaffWidth * staffScale) + 800) + extraCanvasWidth
    : baseCanvasWidth;

  // Auto-scroll on staff editing (cursor navigation, note entry, selection)
  // Disabled in drawMode so the canvas never jerks or scrolls underneath the user's pen/finger
  useEffect(() => {
    if (isPlaying || playbackCursor || drawMode) return;
    const container = scrollContainerRef.current;
    if (!container) return;

    const activeStaffPositions = synchronizedPositions[activeStaffIndex] || [];
    const cursorX = cursorIndex === 0
      ? 75
      : (activeStaffPositions[cursorIndex - 1]?.x || 75) + (activeStaffPositions[cursorIndex - 1]?.width || 36);

    const leftVisible = container.scrollLeft;
    const rightVisible = leftVisible + container.clientWidth;
    const padding = 140;

    if (cursorX > rightVisible - padding) {
      container.scrollTo({
        left: cursorX - container.clientWidth + padding + 60,
        behavior: 'smooth',
      });
    } else if (cursorX < leftVisible + padding) {
      container.scrollTo({
        left: Math.max(0, cursorX - padding),
        behavior: 'smooth',
      });
    }

    // Auto-scroll vertical to active staff if needed
    const activeRow = staffRowRefs.current[activeStaffIndex];
    if (activeRow) {
      const rowTop = activeRow.offsetTop;
      const rowBottom = rowTop + activeRow.offsetHeight;
      const scrollTop = container.scrollTop;
      const scrollBottom = scrollTop + container.clientHeight;
      if (rowTop < scrollTop + 10) {
        container.scrollTo({ top: Math.max(0, rowTop - 10), behavior: 'smooth' });
      } else if (rowBottom > scrollBottom - 10) {
        container.scrollTo({ top: rowBottom - container.clientHeight + 10, behavior: 'smooth' });
      }
    }
  }, [cursorIndex, activeStaffIndex, score, selectedRange, isPlaying, playbackCursor, synchronizedPositions]);

  // Auto-scroll on audio playback
  useEffect(() => {
    if (!playbackCursor) return;
    const container = scrollContainerRef.current;
    if (!container) return;

    const staffPos = synchronizedPositions[playbackCursor.staffIndex] || [];
    const currentElem = staffPos[playbackCursor.elementIndex];
    if (currentElem) {
      const playX = currentElem.x + currentElem.width / 2;
      const leftVisible = container.scrollLeft;
      const rightVisible = leftVisible + container.clientWidth;
      const margin = 160;

      if (playX > rightVisible - margin || playX < leftVisible + margin) {
        container.scrollTo({
          left: Math.max(0, playX - container.clientWidth / 3),
          behavior: 'smooth',
        });
      }

      // Vertical visibility of the staff being played (anchors to parent staff if playing on a substaff)
      const playingStaff = score.staves[playbackCursor.staffIndex];
      const targetStaffIndex = playingStaff?.substaffOf
        ? score.staves.findIndex((s) => s.id === playingStaff.substaffOf)
        : playbackCursor.staffIndex;
      const effectiveIndex = targetStaffIndex !== -1 ? targetStaffIndex : playbackCursor.staffIndex;
      const playingRow = staffRowRefs.current[effectiveIndex];
      if (playingRow) {
        const rowTop = playingRow.offsetTop;
        const rowBottom = rowTop + playingRow.offsetHeight;
        const scrollTop = container.scrollTop;
        const scrollBottom = scrollTop + container.clientHeight;
        if (rowTop < scrollTop + 10) {
          container.scrollTo({ top: Math.max(0, rowTop - 10), behavior: 'smooth' });
        } else if (rowBottom > scrollBottom - 10) {
          container.scrollTo({ top: rowBottom - container.clientHeight + 10, behavior: 'smooth' });
        }
      }
    }
  }, [playbackCursor, synchronizedPositions]);

  // Playhead coordinate calculation
  let playheadX: number | null = null;
  if (playbackCursor) {
    const staffPos = synchronizedPositions[playbackCursor.staffIndex];
    const elemPos = staffPos?.[playbackCursor.elementIndex];
    if (elemPos) {
      playheadX = elemPos.x + elemPos.width / 2;
    }
  }

  return (
    <div className="relative flex-1 flex flex-col min-h-0">
      <div
        ref={scrollContainerRef}
        data-testid="ribbon-scroll-container"
        className={`flex-1 overflow-x-auto overflow-y-auto bg-slate-200 p-6 ${drawMode ? 'overscroll-none' : ''} ${
          drawMode && drawTool === 'pan' ? 'cursor-grab active:cursor-grabbing' : ''
        }`}
        style={{
          ...(drawMode ? { overscrollBehavior: 'none', WebkitOverflowScrolling: 'touch' } : {}),
          ...(drawMode && drawTool === 'pan' ? { touchAction: 'pan-x pan-y' } : {}),
        }}
        onPointerDown={(e) => {
          if (drawMode && drawTool === 'pan' && e.pointerType === 'mouse') {
            const c = scrollContainerRef.current;
            if (!c) return;
            mousePanRef.current = {
              startX: e.clientX,
              startY: e.clientY,
              scrollLeft: c.scrollLeft,
              scrollTop: c.scrollTop,
            };
          }
        }}
        onPointerMove={(e) => {
          if (mousePanRef.current && scrollContainerRef.current) {
            const dx = e.clientX - mousePanRef.current.startX;
            const dy = e.clientY - mousePanRef.current.startY;
            scrollContainerRef.current.scrollLeft = mousePanRef.current.scrollLeft - dx;
            scrollContainerRef.current.scrollTop = mousePanRef.current.scrollTop - dy;
          }
        }}
        onPointerUp={() => {
          mousePanRef.current = null;
        }}
        onPointerCancel={() => {
          mousePanRef.current = null;
        }}
      >
      <div className="relative flex items-stretch bg-white shadow-md p-6 rounded-lg min-w-max">
        {/* Playback Playhead Indicator */}
        {playheadX !== null && (
          <div
            data-testid="playback-playhead"
            className="absolute top-6 bottom-6 pointer-events-none z-20 transition-all duration-75 ease-out"
            style={{ left: `${playheadX + 24}px` }}
          >
            <div className="w-0.5 h-full bg-blue-500 shadow-[0_0_8px_rgba(59,130,246,0.9)] relative">
              <div className="absolute -top-1 -left-1 w-2.5 h-2.5 bg-blue-600 rounded-full animate-ping" />
              <div className="absolute -top-1 -left-1 w-2.5 h-2.5 bg-blue-600 rounded-full" />
            </div>
          </div>
        )}

        <div className={`flex-1 flex flex-col gap-6 ${score.staves.length > 1 ? 'border-l-2 border-slate-700 pl-3' : ''}`}>
          {score.staves.map((staff, idx) => (
            <div
              key={staff.id}
              ref={(el) => {
                staffRowRefs.current[idx] = el;
              }}
              onClick={() => onSelectStaff(idx)}
              className="flex flex-col rounded overflow-hidden"
            >
              <div className="text-xs font-semibold text-slate-500 px-2 py-1 bg-slate-100 flex justify-between items-center group">
                <div className="flex items-center gap-2">
                  {editingStaffIndex === idx ? (
                    <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="text"
                        value={editNameValue}
                        onChange={(e) => setEditNameValue(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleSaveRename(idx);
                          if (e.key === 'Escape') setEditingStaffIndex(null);
                        }}
                        autoFocus
                        className="px-2 py-0.5 bg-white border border-blue-500 rounded text-xs font-bold text-slate-800 focus:outline-none shadow-2xs"
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveRename(idx)}
                        className="p-1 bg-blue-600 hover:bg-blue-700 text-white rounded cursor-pointer"
                        title="Save name"
                      >
                        <Check className="w-3 h-3" />
                      </button>
                    </div>
                  ) : (
                    <span
                      className="flex items-center gap-1 cursor-pointer hover:text-blue-700 font-bold text-slate-700"
                      title="Click pencil to rename staff"
                      onDoubleClick={(e) => handleStartRename(idx, staff.name, e)}
                    >
                      {staff.name} ({staff.initialClef})
                      {onUpdateStaff && (
                        <button
                          type="button"
                          onClick={(e) => handleStartRename(idx, staff.name, e)}
                          className="opacity-0 group-hover:opacity-100 p-0.5 hover:bg-slate-200 rounded text-slate-500 hover:text-slate-800 transition-opacity ml-1"
                          title="Rename Staff"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                      )}
                    </span>
                  )}
                  {staff.substaffOf && (
                    <span className="text-[10px] text-indigo-600 bg-indigo-50 border border-indigo-200 px-1 rounded ml-1">
                      Voice 2
                    </span>
                  )}
                </div>
                {idx === activeStaffIndex && <span className="text-blue-600 font-bold">Active Staff</span>}
              </div>
              <StaffSvg
                staff={staff}
                isActive={idx === activeStaffIndex}
                centerY={Math.round(50 * staffScale)}
                scale={staffScale}
                musicFont={score.info.musicFont ?? 'bravura'}
                width={canvasWidth}
                cursorIndex={idx === activeStaffIndex ? cursorIndex : 0}
                pitchOffset={pitchOffset}
                selectedRange={idx === activeStaffIndex ? selectedRange : null}
                onRangeSelect={idx === activeStaffIndex ? onRangeSelect : undefined}
                onStaffClick={(elemIdx, pOffset) => {
                  onSelectStaff(idx);
                  onStaffClick(elemIdx, pOffset);
                }}
                positionedElements={synchronizedPositions[idx]}
                measureNumbers={idx === 0 && score.info.measureNumbering !== 'none' ? measureInfos : undefined}
                measureNumberingMode={score.info.measureNumbering}
                onTextClick={(el) => onTextClick?.(el, idx)}
                onTempoClick={(el) => onTempoClick?.(el, idx)}
                onKeyClick={(el) => onKeyClick?.(el, idx)}
                onClefClick={(el) => onClefClick?.(el, idx)}
                autoBeaming={score.info.autoBeaming === true}
                activeLyricInput={idx === activeStaffIndex ? activeLyricInput : null}
                onCommitLyric={onCommitLyric}
                onCancelLyric={onCancelLyric}
                onLyricDoubleClick={(noteId, verseIndex) => onLyricDoubleClick?.(idx, noteId, verseIndex)}
                activeNotehead={idx === activeStaffIndex ? activeNotehead : undefined}
                drawMode={drawMode}
                stylusOnly={stylusOnly}
                drawTool={drawTool}
                onInkRecognized={(action) => {
                  onSelectStaff(idx);
                  onInkRecognized?.(idx, action);
                }}
                onInkUnrecognized={onInkUnrecognized}
                onLassoSelect={(range) => {
                  onSelectStaff(idx);
                  onLassoSelect?.(idx, range);
                }}
                onMovePitchDrag={(deltaSteps, touchedNoteIndex) => {
                  onSelectStaff(idx);
                  onMovePitchDrag?.(idx, deltaSteps, touchedNoteIndex);
                }}
                onMoveHorizontalDrag={(direction, touchedElementIndex) => {
                  onSelectStaff(idx);
                  onMoveHorizontalDrag?.(idx, direction, touchedElementIndex);
                }}
                onPanScroll={handlePanScroll}
              />
            </div>
          ))}
        </div>
      </div>
      </div>

      {/* Floating iPad / Draw-Mode Horizontal Scroll & Extend Controls (zero layout shift) */}
      {drawMode && (
        <div
          className="fixed bottom-4 right-4 z-40 flex items-center gap-1.5 bg-slate-900/90 text-white backdrop-blur-xs px-2 py-1.5 rounded-full shadow-lg border border-slate-700/80 no-print print:hidden"
          data-testid="ribbon-scroll-controls"
        >
          <button
            type="button"
            onClick={() => handleQuickScroll(-360)}
            className="px-2.5 py-1 rounded-full bg-slate-800 hover:bg-slate-700 text-xs font-bold cursor-pointer transition-colors"
            title="Scroll staff left"
            data-testid="ribbon-scroll-left-btn"
          >
            ◀ Left
          </button>
          <button
            type="button"
            onClick={() => handleQuickScroll(360)}
            className="px-2.5 py-1 rounded-full bg-indigo-600 hover:bg-indigo-500 text-xs font-bold cursor-pointer transition-colors"
            title="Scroll staff right to add more notes & measures"
            data-testid="ribbon-scroll-right-btn"
          >
            Right ▶
          </button>
          <button
            type="button"
            onClick={() => {
              setExtraCanvasWidth((w) => w + 800);
              setTimeout(() => handleQuickScroll(420), 40);
            }}
            className="px-2.5 py-1 rounded-full bg-emerald-600 hover:bg-emerald-500 text-xs font-bold cursor-pointer transition-colors"
            title="Extend blank staff space to write more measures"
            data-testid="ribbon-extend-space-btn"
          >
            + Space
          </button>
        </div>
      )}
    </div>
  );
};

