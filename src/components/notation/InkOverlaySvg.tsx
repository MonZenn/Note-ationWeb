import React, { useState, useRef, useEffect } from 'react';
import { ClefType, MusicElement } from '../../types/score';
import { calculatePitchY, getElementVisualCenterX } from '../../engine/layout/geometry';
import {
  InkPoint,
  InkStroke,
  InkStaffContext,
  RecognizedInkAction,
  recognizeMusicInk,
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
  drawTool?: 'ink' | 'lasso';
  onRecognized: (action: RecognizedInkAction) => void;
  onUnrecognized?: () => void;
  onLassoSelect?: (range: { startIndex: number; endIndex: number } | null) => void;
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

const MULTI_STROKE_COMMIT_MS = 550;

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
}) => {
  const [strokes, setStrokes] = useState<InkStroke[]>([]);
  const [activeStroke, setActiveStroke] = useState<InkPoint[] | null>(null);
  const [liveSnap, setLiveSnap] = useState<{ x: number; y: number; offset: number; label: string } | null>(null);

  const strokesRef = useRef<InkStroke[]>([]);
  const activePointerIdRef = useRef<number | null>(null);
  const touchPointersRef = useRef<Set<number>>(new Set());
  const commitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rectRef = useRef<SVGRectElement>(null);

  const clearCommitTimer = () => {
    if (commitTimerRef.current !== null) {
      clearTimeout(commitTimerRef.current);
      commitTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearCommitTimer();
  }, []);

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
    const result = recognizeMusicInk(batch, ctx);
    if (result) {
      onRecognized(result);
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

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore in synthetic test environments
    }

    activePointerIdRef.current = e.pointerId;
    const pt = getLocalPoint(e);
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
      {/* Live pitch-snap guide while pen is down */}
      {liveSnap && (
        <g className="pointer-events-none" data-testid="ink-pitch-snap-guide">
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

      {/* Interactive capture surface */}
      <rect
        ref={rectRef}
        x={0}
        y={0}
        width={width}
        height={height}
        fill="transparent"
        style={{ touchAction: stylusOnly ? 'pan-x pan-y' : 'none', cursor: 'crosshair' }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUpOrCancel}
        onPointerCancel={handlePointerUpOrCancel}
        data-testid="ink-capture-surface"
      />
    </g>
  );
};
