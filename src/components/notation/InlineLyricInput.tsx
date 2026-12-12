import React, { useState, useEffect, useRef } from 'react';

export type LyricAdvanceType = 'next' | 'prev' | 'stay' | 'exit' | 'nextVerse' | 'prevVerse';

interface Props {
  x: number;
  y: number;
  verseIndex?: number;
  initialValue?: string;
  onCommit: (text: string, options: { trailingHyphen?: boolean; advance: LyricAdvanceType }) => void;
  onCancel: () => void;
}

export const InlineLyricInput: React.FC<Props> = ({
  x,
  y,
  verseIndex = 0,
  initialValue = '',
  onCommit,
  onCancel,
}) => {
  const [value, setValue] = useState(initialValue);
  const inputRef = useRef<HTMLInputElement>(null);
  const committedRef = useRef(false);

  useEffect(() => {
    setValue(initialValue);
    committedRef.current = false;
    if (inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [initialValue, x, y, verseIndex]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    // Stop propagation so score keyboard shortcuts do not fire
    e.stopPropagation();

    if (e.key === ' ') {
      e.preventDefault();
      committedRef.current = true;
      onCommit(value, { trailingHyphen: false, advance: 'next' });
    } else if (e.key === '-') {
      e.preventDefault();
      committedRef.current = true;
      onCommit(value, { trailingHyphen: true, advance: 'next' });
    } else if (e.key === '_') {
      e.preventDefault();
      committedRef.current = true;
      onCommit(value.trim() ? value : '_', { trailingHyphen: false, advance: 'next' });
    } else if (e.key === 'Backspace' && value === '') {
      e.preventDefault();
      committedRef.current = true;
      onCommit('', { advance: 'prev' });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      committedRef.current = true;
      onCommit(value, { advance: 'next' });
    } else if (e.key === 'Escape') {
      e.preventDefault();
      committedRef.current = true;
      onCancel();
    } else if (e.key === 'Tab') {
      e.preventDefault();
      committedRef.current = true;
      onCommit(value, { advance: e.shiftKey ? 'prev' : 'next' });
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      committedRef.current = true;
      onCommit(value, { advance: 'nextVerse' });
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      committedRef.current = true;
      onCommit(value, { advance: 'prevVerse' });
    }
  };

  const handleBlur = () => {
    if (!committedRef.current) {
      committedRef.current = true;
      onCommit(value, { advance: 'exit' });
    }
  };

  return (
    <foreignObject
      x={x - 45}
      y={y - 14}
      width={90}
      height={32}
      className="overflow-visible pointer-events-auto z-40"
    >
      <div className="relative flex items-center justify-center w-full h-full">
        {verseIndex > 0 && (
          <span
            data-testid="inline-lyric-verse-badge"
            className="absolute -top-3 left-0 bg-blue-600 text-white font-mono text-[9px] font-bold px-1 rounded-sm shadow-xs leading-tight"
          >
            L{verseIndex + 1}
          </span>
        )}
        <input
          ref={inputRef}
          type="text"
          data-testid="inline-lyric-input"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={handleKeyDown}
          onBlur={handleBlur}
          className="w-20 px-1 py-0.5 text-center text-xs font-serif bg-white text-slate-900 border-2 border-blue-500 rounded shadow-md outline-none focus:ring-1 focus:ring-blue-400 select-all"
        />
      </div>
    </foreignObject>
  );
};
