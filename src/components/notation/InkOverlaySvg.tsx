import React, { useState, useRef, useEffect } from 'react';
import { ClefType, MusicElement } from '../../types/score';
import { calculatePitchY, getElementVisualCenterX } from '../../engine/layout/geometry';
import { unlockAudioContext } from '../../engine/audio/synth';
import {
  InkPoint,
  InkStroke,
  InkStaffContext,
  RecognizedInkAction,
  recognizeMusicInkBatch,
  shouldCommitImmediately,
  yToDiatonicOffset,
  diatonicOffsetToPitchLabel,
} from '../../engine/ink/musicInkRecognizer';

interface Props {
  width: number;
  height: number;
  centerY: number;
  scale: number;
  clef: ClefType;
  positionedElements: { element: MusicElement; x: number; width: number }[];
  stylusOnly?: boolean;
  drawTool?: 'ink' | 'pan' | 'lasso' | 'move';
  onRecognized: (action: RecognizedInkAction) => void;
  onUnrecognized?: () => void;
  onLassoSelect?: (range: { startIndex: number; endIndex: number } | null) => void;
  onMovePitchDrag?: (deltaSteps: number, touchedNoteIndex?: number) => void;
  onMoveHorizontalDrag?: (direction: -1 | 1, touchedElementIndex?: number) => void;
  onPanScroll?: (dx: number, dy: number) => void;
}

function strokeToSvgPath(points: InkPoint[]): string {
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

const MULTI_STROKE_COMMIT_MS = 950;

export const InkOverlaySvg: React.FC<Props> = ({
  width,
  height,
  centerY,
  scale,
  clef,
  positionedElements,
  stylusOnly = false,
  drawTool = 'ink',
  onRecognized,
  onUnrecognized,
  onLassoSelect,
  onMovePitchDrag,
  onMoveHorizontalDrag,
  onPanScroll,
}) => {
  const [strokes, setStrokes] = useState<InkStroke[]>([]);
  const [activeStroke, setActiveStroke] = useState<InkPoint[] | null>(null);
  const [liveSnap, setLiveSnap] = useState<{ x: number; y: number; offset: number; label: string } | null>(null);
  const [moveDragBadge, setMoveDragBadge] = useState<{ x: number; y: number; totalDeltaY: number; totalDeltaX: number } | null>(null);

  const strokesRef = useRef<InkStroke[]>([]);
  const activePointerIdRef = useRef<number | null>(null);
  const touchPointersRef = useRef<Set<number>>(new Set());
  const commitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rectRef = useRef<SVGRectElement>(null);
  const twoFingerPanRef = useRef<{ lastX: number; lastY: number } | null>(null);
  const onPanScrollRef = useRef(onPanScroll);
  onPanScrollRef.current = onPanScroll;
  const moveDragRef = useRef<{
    startClientX: number;
    startClientY: number;
    lastStepX: number;
    lastStepY: number;
    touchedIndex?: number;
    selectionLocked: boolean;
  } | null>(null);

  const clearCommitTimer = () => {
    if (commitTimerRef.current !== null) {
      clearTimeout(commitTimerRef.current);
      commitTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearCommitTimer();
  }, []);

  // Block native iPadOS / Safari single-finger scroll & rubber-band bounce while drawing,
  // AND translate 2-finger drag gestures directly into smooth container scrolling so iPad PWA
  // users can always pan horizontally/vertically without leaving Ink mode.
  useEffect(() => {
    const el = rectRef.current;
    if (!el || drawTool === 'pan') return;

    const getMidpoint = (touches: TouchList) => ({
      x: (touches[0].clientX + touches[1].clientX) * 0.5,
      y: (touches[0].clientY + touches[1].clientY) * 0.5,
    });

    const handleTouchStart = (ev: TouchEvent) => {
      if (ev.touches.length >= 2) {
        // Cancel any in-progress single-finger stroke and start 2-finger pan
        activePointerIdRef.current = null;
        setActiveStroke(null);
        setLiveSnap(null);
        twoFingerPanRef.current = {
          lastX: getMidpoint(ev.touches).x,
          lastY: getMidpoint(ev.touches).y,
        };
        ev.preventDefault();
        return;
      }
      if (stylusOnly) return;
      if (ev.touches.length === 1) {
        ev.preventDefault();
      }
    };

    const handleTouchMove = (ev: TouchEvent) => {
      if (ev.touches.length >= 2) {
        const mid = getMidpoint(ev.touches);
        if (twoFingerPanRef.current) {
          const dx = mid.x - twoFingerPanRef.current.lastX;
          const dy = mid.y - twoFingerPanRef.current.lastY;
          onPanScrollRef.current?.(-dx, -dy);
        }
        twoFingerPanRef.current = { lastX: mid.x, lastY: mid.y };
        ev.preventDefault();
        return;
      }
      if (stylusOnly) return;
      if (ev.touches.length === 1) {
        ev.preventDefault();
      }
    };

    const handleTouchEnd = (ev: TouchEvent) => {
      if (ev.touches.length < 2) {
        twoFingerPanRef.current = null;
      }
    };

    el.addEventListener('touchstart', handleTouchStart, { passive: false });
    el.addEventListener('touchmove', handleTouchMove, { passive: false });
    el.addEventListener('touchend', handleTouchEnd, { passive: true });
    el.addEventListener('touchcancel', handleTouchEnd, { passive: true });
    return () => {
      el.removeEventListener('touchstart', handleTouchStart);
      el.removeEventListener('touchmove', handleTouchMove);
      el.removeEventListener('touchend', handleTouchEnd);
      el.removeEventListener('touchcancel', handleTouchEnd);
    };
  }, [stylusOnly, drawTool]);

  const getLocalPoint = (e: React.PointerEvent<SVGRectElement>): InkPoint => {
    const rect = rectRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0, t: Date.now() };
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      t: Date.now(),
    };
  };

  const commitBatch = (batch: InkStroke[]) => {
    clearCommitTimer();
    strokesRef.current = [];
    setStrokes([]);
    setLiveSnap(null);

    if (batch.length === 0) return;
    const ctx: InkStaffContext = {
      centerY,
      scale,
      clef,
      positionedElements,
    };
    const results = recognizeMusicInkBatch(batch, ctx);
    if (results.length > 0) {
      let insertedShift = 0;
      for (const action of results) {
        if (
          (action.kind === 'note' && action.chordTargetIndex === undefined) ||
          action.kind === 'rest' ||
          action.kind === 'barline'
        ) {
          onRecognized({
            ...action,
            insertIndex: action.insertIndex + insertedShift,
          });
          insertedShift++;
        } else if (action.kind === 'beam' && insertedShift > 0) {
          const groupLen = action.endIndex - action.startIndex + 1;
          const shiftBeforeGroup = Math.max(0, insertedShift - groupLen);
          onRecognized({
            ...action,
            startIndex: action.startIndex + shiftBeforeGroup,
            endIndex: action.endIndex + shiftBeforeGroup,
          });
        } else {
          onRecognized(action);
        }
      }
    } else {
      onUnrecognized?.();
    }
  };

  const handlePointerDown = (e: React.PointerEvent<SVGRectElement>) => {
    // Optional Stylus-Only Palm Rejection mode: ignore finger touch so user can pan with 1 finger
    if (stylusOnly && e.pointerType === 'touch') {
      return;
    }

    if (e.pointerType === 'touch') {
      touchPointersRef.current.add(e.pointerId);
      // Two-finger gesture -> cancel drawing so user can pinch/pan smoothly
      if (touchPointersRef.current.size >= 2) {
        activePointerIdRef.current = null;
        setActiveStroke(null);
        setLiveSnap(null);
        return;
      }
    }

    e.stopPropagation();
    e.preventDefault();
    clearCommitTimer();
    unlockAudioContext();

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore in synthetic test environments
    }

    activePointerIdRef.current = e.pointerId;
    const pt = getLocalPoint(e);

    if (drawTool === 'move') {
      // Find touched musical element if any (skip chord/text/tempo overlays so touching a note
      // under a chord symbol always grabs the note itself!)
      let touchedIdx: number | undefined;
      let bestDist = 26 * scale;
      positionedElements.forEach((item, idx) => {
        if (item.element.type === 'text' || item.element.type === 'tempo') return;
        const cx = getElementVisualCenterX(item.element, item.x);
        const dist = Math.abs(pt.x - cx);
        if (dist < bestDist) {
          bestDist = dist;
          touchedIdx = idx;
        }
      });
      moveDragRef.current = {
        startClientX: e.clientX,
        startClientY: e.clientY,
        lastStepX: 0,
        lastStepY: 0,
        touchedIndex: touchedIdx,
        selectionLocked: false,
      };
      setMoveDragBadge({ x: pt.x, y: pt.y, totalDeltaY: 0, totalDeltaX: 0 });
      setActiveStroke(null);
      setLiveSnap(null);
      return;
    }

    setActiveStroke([pt]);

    if (drawTool === 'ink') {
      const offset = yToDiatonicOffset(pt.y, centerY, scale);
      setLiveSnap({
        x: pt.x,
        y: calculatePitchY(centerY, offset, scale),
        offset,
        label: diatonicOffsetToPitchLabel(offset, clef),
      });
    } else {
      setLiveSnap(null);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<SVGRectElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    e.preventDefault();

    const pt = getLocalPoint(e);

    if (drawTool === 'move' && moveDragRef.current) {
      // Use viewport-stable clientX/clientY so layout shifts never cause coordinate oscillation
      const dx = e.clientX - moveDragRef.current.startClientX;
      const dy = moveDragRef.current.startClientY - e.clientY;
      const stepPxY = 7 * scale;
      const stepPxX = 30 * scale;

      const totalStepY = Math.round(dy / stepPxY);
      // Require a small 14px horizontal breakaway before shifting horizontally so pitch drags stay steady
      const totalStepX = Math.abs(dx) < 14 * scale ? 0 : Math.round(dx / stepPxX);

      const initialTouch = moveDragRef.current.selectionLocked ? undefined : moveDragRef.current.touchedIndex;

      const incY = totalStepY - moveDragRef.current.lastStepY;
      if (incY !== 0) {
        moveDragRef.current.lastStepY = totalStepY;
        moveDragRef.current.selectionLocked = true;
        onMovePitchDrag?.(incY, initialTouch);
      }

      const incX = totalStepX - moveDragRef.current.lastStepX;
      if (incX !== 0) {
        moveDragRef.current.lastStepX = totalStepX;
        const touchForX = moveDragRef.current.selectionLocked ? undefined : moveDragRef.current.touchedIndex;
        moveDragRef.current.selectionLocked = true;
        const dir: -1 | 1 = incX > 0 ? 1 : -1;
        const steps = Math.abs(incX);
        for (let i = 0; i < steps; i++) {
          onMoveHorizontalDrag?.(dir, i === 0 ? touchForX : undefined);
        }
      }

      setMoveDragBadge({ x: pt.x, y: pt.y, totalDeltaY: totalStepY, totalDeltaX: totalStepX });
      return;
    }

    setActiveStroke((prev) => {
      if (!prev) return [pt];
      const last = prev[prev.length - 1];
      if (last && Math.hypot(pt.x - last.x, pt.y - last.y) < 1.5) return prev;
      return [...prev, pt];
    });

    if (drawTool === 'ink') {
      const offset = yToDiatonicOffset(pt.y, centerY, scale);
      setLiveSnap({
        x: pt.x,
        y: calculatePitchY(centerY, offset, scale),
        offset,
        label: diatonicOffsetToPitchLabel(offset, clef),
      });
    }
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<SVGRectElement>) => {
    touchPointersRef.current.delete(e.pointerId);
    if (activePointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    activePointerIdRef.current = null;

    if (drawTool === 'move') {
      moveDragRef.current = null;
      setMoveDragBadge(null);
      return;
    }

    const finishedPoints = activeStroke;
    setActiveStroke(null);
    setLiveSnap(null);

    if (!finishedPoints || finishedPoints.length === 0) return;

    // Lasso Selection Pen: select all elements enclosed horizontally by the drawn border
    if (drawTool === 'lasso') {
      let minX = Infinity;
      let maxX = -Infinity;
      for (const p of finishedPoints) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
      }
      const pad = 6 * scale;
      const matchedIndices: number[] = [];
      positionedElements.forEach((item, idx) => {
        const cx = getElementVisualCenterX(item.element, item.x);
        if (cx >= minX - pad && cx <= maxX + pad) {
          matchedIndices.push(idx);
        }
      });
      if (matchedIndices.length > 0) {
        onLassoSelect?.({
          startIndex: matchedIndices[0],
          endIndex: matchedIndices[matchedIndices.length - 1] + 1,
        });
      } else {
        onLassoSelect?.(null);
      }
      return;
    }

    const nextBatch = [...strokesRef.current, { points: finishedPoints }];
    strokesRef.current = nextBatch;
    setStrokes(nextBatch);

    const ctx: InkStaffContext = {
      centerY,
      scale,
      clef,
      positionedElements,
    };

    if (shouldCommitImmediately(nextBatch, ctx)) {
      commitBatch(nextBatch);
    } else {
      clearCommitTimer();
      commitTimerRef.current = setTimeout(() => {
        commitBatch(strokesRef.current);
      }, MULTI_STROKE_COMMIT_MS);
    }
  };

  return (
    <g data-testid="ink-overlay-layer">
      {/* Live pitch-snap & vertical insertion guide while pen is down */}
      {liveSnap && (
        <g className="pointer-events-none" data-testid="ink-pitch-snap-guide">
          <line
            x1={liveSnap.x}
            y1={Math.max(0, centerY - 26 * scale)}
            x2={liveSnap.x}
            y2={Math.min(height, centerY + 26 * scale)}
            stroke="#60a5fa"
            strokeWidth={1.2 * scale}
            strokeDasharray="2 3"
            opacity={0.65}
          />
          <line
            x1={Math.max(0, liveSnap.x - 28 * scale)}
            y1={liveSnap.y}
            x2={Math.min(width, liveSnap.x + 28 * scale)}
            y2={liveSnap.y}
            stroke="#3b82f6"
            strokeWidth={1.5 * scale}
            strokeDasharray="3 2"
            opacity={0.75}
          />
          <rect
            x={liveSnap.x + 14 * scale}
            y={liveSnap.y - 11 * scale}
            width={34 * scale}
            height={16 * scale}
            rx={4 * scale}
            fill="#1d4ed8"
            opacity={0.9}
          />
          <text
            x={liveSnap.x + 31 * scale}
            y={liveSnap.y + 0.5 * scale}
            textAnchor="middle"
            fontSize={`${9.5 * scale}px`}
            fontFamily="ui-sans-serif, system-ui, sans-serif"
            fontWeight="700"
            fill="#ffffff"
          >
            {liveSnap.label}
          </text>
        </g>
      )}

      {/* Live 4-way drag badge when Move pen is dragging */}
      {moveDragBadge && (
        <g className="pointer-events-none" data-testid="ink-move-pitch-badge">
          <rect
            x={moveDragBadge.x + 12 * scale}
            y={moveDragBadge.y - 12 * scale}
            width={76 * scale}
            height={18 * scale}
            rx={5 * scale}
            fill="#0f766e"
            opacity={0.95}
          />
          <text
            x={moveDragBadge.x + 50 * scale}
            y={moveDragBadge.y + 0.5 * scale}
            textAnchor="middle"
            fontSize={`${9.5 * scale}px`}
            fontFamily="ui-sans-serif, system-ui, sans-serif"
            fontWeight="700"
            fill="#ffffff"
          >
            {(() => {
              const parts: string[] = [];
              if (moveDragBadge.totalDeltaY > 0) parts.push(`↑+${moveDragBadge.totalDeltaY}`);
              else if (moveDragBadge.totalDeltaY < 0) parts.push(`↓${moveDragBadge.totalDeltaY}`);
              if (moveDragBadge.totalDeltaX > 0) parts.push(`→+${moveDragBadge.totalDeltaX}`);
              else if (moveDragBadge.totalDeltaX < 0) parts.push(`←${moveDragBadge.totalDeltaX}`);
              return parts.length > 0 ? parts.join(' ') : '✥ Drag';
            })()}
          </text>
        </g>
      )}

      {/* Pending multi-stroke ink paths */}
      {strokes.map((s, idx) => (
        <path
          key={`ink-stroke-${idx}`}
          d={strokeToSvgPath(s.points)}
          fill="none"
          stroke="#2563eb"
          strokeWidth={Math.max(2, 2.4 * scale)}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="pointer-events-none"
        />
      ))}

      {/* Active stroke being drawn (dashed blue fill for Lasso, solid ink for Draw) */}
      {activeStroke && (
        <path
          d={drawTool === 'lasso' ? `${strokeToSvgPath(activeStroke)} Z` : strokeToSvgPath(activeStroke)}
          fill={drawTool === 'lasso' ? 'rgba(59, 130, 246, 0.14)' : 'none'}
          stroke={drawTool === 'lasso' ? '#2563eb' : '#1d4ed8'}
          strokeWidth={Math.max(2, (drawTool === 'lasso' ? 2.0 : 2.6) * scale)}
          strokeDasharray={drawTool === 'lasso' ? '5 3' : undefined}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="pointer-events-none"
          data-testid={drawTool === 'lasso' ? 'ink-lasso-path' : 'ink-active-path'}
        />
      )}

      {/* Interactive capture surface (disabled in Pan mode so 1-finger native iPad scrolling works at 60fps) */}
      {drawTool !== 'pan' && (
        <rect
          ref={rectRef}
          x={0}
          y={0}
          width={width}
          height={height}
          fill="transparent"
          style={{
            touchAction: stylusOnly ? 'pan-x pan-y' : 'none',
            cursor: drawTool === 'move' ? 'grab' : 'crosshair',
            WebkitUserSelect: 'none',
            userSelect: 'none',
            WebkitTouchCallout: 'none',
          }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUpOrCancel}
          onPointerCancel={handlePointerUpOrCancel}
          data-testid="ink-capture-surface"
        />
      )}
    </g>
  );
};
