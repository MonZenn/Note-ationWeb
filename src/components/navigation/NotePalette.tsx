import React, { useState, useRef, useEffect } from 'react';
import { EntryState } from '../../hooks/useKeyboardShortcuts';
import { DurationValue, AccidentalType, FlowMarkType, MusicElement, BarType, NoteheadType } from '../../types/score';
import { ScoreAction, SelectionRange } from '../../state/scoreStore';
import { MUSIC_GLYPHS } from '../../utils/musicGlyphs';
import { playPitchAudition } from '../../engine/audio/synth';

interface Props {
  entryState: EntryState;
  setEntryState: React.Dispatch<React.SetStateAction<EntryState>>;
  onInsertBar: (barType?: BarType) => void;
  onToggleAttribute?: (attribute: 'tieOut' | 'slurOut' | 'glissandoOut' | 'staccato' | 'tenuto' | 'accent') => void;
  onOpenClef?: () => void;
  onOpenKey?: () => void;
  onOpenTime?: () => void;
  onOpenText?: () => void;
  onOpenLyrics?: () => void;
  onOpenRepeat?: () => void;
  onInsertRepeatBar?: (barType: 'repeat-start' | 'repeat-end') => void;
  onOpenFlow?: () => void;
  onInsertFlowMark?: (mark: FlowMarkType) => void;
  onOpenExpression?: () => void;
  onOpenTempo?: () => void;
  onOpenTuplet?: () => void;
  isLyricToolActive?: boolean;
  onToggleLyricTool?: () => void;
  activeElement?: MusicElement | null;
  selectedRange?: SelectionRange | null;
  dispatch?: React.Dispatch<ScoreAction>;
  autoBeaming?: boolean;
}

export const DurationIcon: React.FC<{ duration: DurationValue; className?: string }> = ({
  duration,
  className = 'w-3.5 h-3.5 inline-block shrink-0',
}) => {
  switch (duration) {
    case 1:
      return (
        <svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" data-testid="duration-icon-1">
          <ellipse cx="8" cy="8" rx="6" ry="3.5" transform="rotate(-22 8 8)" strokeWidth="1.8" />
        </svg>
      );
    case 2:
      return (
        <svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" data-testid="duration-icon-2">
          <ellipse cx="6" cy="11" rx="4.8" ry="3" transform="rotate(-22 6 11)" strokeWidth="1.6" />
          <line x1="9.8" y1="10" x2="9.8" y2="2" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );
    case 4:
      return (
        <svg viewBox="0 0 16 16" className={className} fill="currentColor" stroke="currentColor" data-testid="duration-icon-4">
          <ellipse cx="6" cy="11" rx="4.8" ry="3.2" transform="rotate(-22 6 11)" stroke="none" />
          <line x1="9.8" y1="10" x2="9.8" y2="2" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );
    case 8:
      return (
        <svg viewBox="0 0 16 16" className={className} fill="currentColor" stroke="currentColor" data-testid="duration-icon-8">
          <ellipse cx="5.5" cy="11" rx="4.5" ry="3" transform="rotate(-22 5.5 11)" stroke="none" />
          <line x1="9" y1="10" x2="9" y2="2" strokeWidth="1.6" strokeLinecap="round" />
          <path d="M 9 2 C 12 3.5, 13 6, 11.5 8.5" fill="none" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );
    case 16:
      return (
        <svg viewBox="0 0 16 16" className={className} fill="currentColor" stroke="currentColor" data-testid="duration-icon-16">
          <ellipse cx="5.5" cy="11.5" rx="4.5" ry="3" transform="rotate(-22 5.5 11.5)" stroke="none" />
          <line x1="9" y1="10.5" x2="9" y2="1.5" strokeWidth="1.6" strokeLinecap="round" />
          <path d="M 9 1.5 C 12 3, 13 5, 11.5 7" fill="none" strokeWidth="1.5" strokeLinecap="round" />
          <path d="M 9 4.5 C 12 6, 13 8, 11.5 10" fill="none" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case 32:
      return (
        <svg viewBox="0 0 16 16" className={className} fill="currentColor" stroke="currentColor" data-testid="duration-icon-32">
          <ellipse cx="5.5" cy="12" rx="4.5" ry="3" transform="rotate(-22 5.5 12)" stroke="none" />
          <line x1="9" y1="11" x2="9" y2="1" strokeWidth="1.6" strokeLinecap="round" />
          <path d="M 9 1 C 12 2.2, 13 3.8, 11.5 5.5" fill="none" strokeWidth="1.3" strokeLinecap="round" />
          <path d="M 9 3.8 C 12 5, 13 6.6, 11.5 8.3" fill="none" strokeWidth="1.3" strokeLinecap="round" />
          <path d="M 9 6.6 C 12 7.8, 13 9.4, 11.5 11.1" fill="none" strokeWidth="1.3" strokeLinecap="round" />
        </svg>
      );
    case 64:
      return (
        <svg viewBox="0 0 16 16" className={className} fill="currentColor" stroke="currentColor" data-testid="duration-icon-64">
          <ellipse cx="5.5" cy="12.5" rx="4.2" ry="2.8" transform="rotate(-22 5.5 12.5)" stroke="none" />
          <line x1="9" y1="12" x2="9" y2="0.8" strokeWidth="1.5" strokeLinecap="round" />
          <path d="M 9 0.8 C 12 1.8, 13 3.0, 11.5 4.5" fill="none" strokeWidth="1.2" strokeLinecap="round" />
          <path d="M 9 3.0 C 12 4.0, 13 5.2, 11.5 6.7" fill="none" strokeWidth="1.2" strokeLinecap="round" />
          <path d="M 9 5.2 C 12 6.2, 13 7.4, 11.5 8.9" fill="none" strokeWidth="1.2" strokeLinecap="round" />
          <path d="M 9 7.4 C 12 8.4, 13 9.6, 11.5 11.1" fill="none" strokeWidth="1.2" strokeLinecap="round" />
        </svg>
      );
    case 128:
      return (
        <svg viewBox="0 0 16 16" className={className} fill="currentColor" stroke="currentColor" data-testid="duration-icon-128">
          <ellipse cx="5.5" cy="13" rx="4.0" ry="2.6" transform="rotate(-22 5.5 13)" stroke="none" />
          <line x1="9" y1="12.5" x2="9" y2="0.5" strokeWidth="1.5" strokeLinecap="round" />
          <path d="M 9 0.5 C 12 1.4, 13 2.4, 11.5 3.7" fill="none" strokeWidth="1.1" strokeLinecap="round" />
          <path d="M 9 2.4 C 12 3.3, 13 4.3, 11.5 5.6" fill="none" strokeWidth="1.1" strokeLinecap="round" />
          <path d="M 9 4.3 C 12 5.2, 13 6.2, 11.5 7.5" fill="none" strokeWidth="1.1" strokeLinecap="round" />
          <path d="M 9 6.2 C 12 7.1, 13 8.1, 11.5 9.4" fill="none" strokeWidth="1.1" strokeLinecap="round" />
          <path d="M 9 8.1 C 12 9.0, 13 10.0, 11.5 11.3" fill="none" strokeWidth="1.1" strokeLinecap="round" />
        </svg>
      );
    case 256:
      return (
        <svg viewBox="0 0 16 16" className={className} fill="currentColor" stroke="currentColor" data-testid="duration-icon-256">
          <ellipse cx="5.5" cy="13.5" rx="3.8" ry="2.4" transform="rotate(-22 5.5 13.5)" stroke="none" />
          <line x1="9" y1="13" x2="9" y2="0.3" strokeWidth="1.5" strokeLinecap="round" />
          <path d="M 9 0.3 C 12 1.1, 13 1.9, 11.5 3.0" fill="none" strokeWidth="1.0" strokeLinecap="round" />
          <path d="M 9 1.9 C 12 2.7, 13 3.5, 11.5 4.6" fill="none" strokeWidth="1.0" strokeLinecap="round" />
          <path d="M 9 3.5 C 12 4.3, 13 5.1, 11.5 6.2" fill="none" strokeWidth="1.0" strokeLinecap="round" />
          <path d="M 9 5.1 C 12 5.9, 13 6.7, 11.5 7.8" fill="none" strokeWidth="1.0" strokeLinecap="round" />
          <path d="M 9 6.7 C 12 7.5, 13 8.3, 11.5 9.4" fill="none" strokeWidth="1.0" strokeLinecap="round" />
          <path d="M 9 8.3 C 12 9.1, 13 9.9, 11.5 11.0" fill="none" strokeWidth="1.0" strokeLinecap="round" />
        </svg>
      );
    default:
      return null;
  }
};

type PopoverKey =
  | 'micro-durations'
  | 'noteheads'
  | 'ottava'
  | 'tuplets'
  | 'expressions'
  | 'fingering'
  | 'dynamics'
  | 'barlines'
  | 'drums'
  | null;

const NOTEHEAD_ITEMS: { id: NoteheadType; label: string; glyph: string }[] = [
  { id: 'standard', label: 'Standard', glyph: '●' },
  { id: 'diamond', label: 'Diamond (Harmonic)', glyph: '◇' },
  { id: 'x', label: 'X (Cross)', glyph: '✕' },
  { id: 'circle-x', label: 'Circle-X (Open HH)', glyph: '⊗' },
  { id: 'triangle', label: 'Triangle (Perc)', glyph: '△' },
  { id: 'slash', label: 'Slash (Rhythm)', glyph: '⟋' },
  { id: 'square', label: 'Square (Neume)', glyph: '▪' },
  { id: 'chant', label: 'Chant (Arrowhead)', glyph: '▲' },
];

const DRUM_PIECES: {
  name: string;
  offset: number;
  stem: 'up' | 'down';
  nh: NoteheadType;
  desc: string;
}[] = [
  { name: 'Kick (Bass Drum)', offset: -5, stem: 'down', nh: 'standard', desc: 'D4 / Bottom Space' },
  { name: 'Snare Drum', offset: 0, stem: 'up', nh: 'standard', desc: 'B4 / 3rd Line' },
  { name: 'Side Stick (Cross)', offset: 1, stem: 'up', nh: 'x', desc: 'C5 / 3rd Line (X)' },
  { name: 'Closed Hi-Hat', offset: 5, stem: 'up', nh: 'x', desc: 'G5 / Top Space (X)' },
  { name: 'Open Hi-Hat', offset: 5, stem: 'up', nh: 'circle-x', desc: 'G5 / Top Space (⊗)' },
  { name: 'Pedal Hi-Hat', offset: -5, stem: 'down', nh: 'x', desc: 'D4 / Bottom Space (X)' },
  { name: 'Ride Cymbal', offset: 4, stem: 'up', nh: 'x', desc: 'F5 / Top Line (X)' },
  { name: 'Ride Bell', offset: 4, stem: 'up', nh: 'diamond', desc: 'F5 / Top Line (◇)' },
  { name: 'Crash Cymbal', offset: 6, stem: 'up', nh: 'circle-x', desc: 'A5 / 1st Ledger (⊗)' },
  { name: 'High Tom', offset: 3, stem: 'up', nh: 'standard', desc: 'E5 / 4th Space' },
  { name: 'Mid Tom', offset: -1, stem: 'up', nh: 'standard', desc: 'A4 / 2nd Space' },
  { name: 'Low / Floor Tom', offset: -3, stem: 'down', nh: 'standard', desc: 'F4 / 1st Space' },
  { name: 'Cowbell', offset: 2, stem: 'up', nh: 'triangle', desc: 'D5 / 4th Line (△)' },
  { name: 'Triangle', offset: 5, stem: 'up', nh: 'triangle', desc: 'G5 / Top Space (△)' },
  { name: 'Woodblock', offset: 0, stem: 'up', nh: 'triangle', desc: 'B4 / 3rd Line (△)' },
  { name: 'Tambourine', offset: -3, stem: 'down', nh: 'triangle', desc: 'F4 / 1st Space (△)' },
];

export const NotePalette: React.FC<Props> = ({
  entryState,
  setEntryState,
  onInsertBar,
  onToggleAttribute,
  onOpenClef,
  onOpenKey,
  onOpenTime,
  onOpenText,
  onOpenLyrics,
  onOpenTempo,
  onOpenRepeat,
  onInsertRepeatBar,
  onOpenFlow,
  onInsertFlowMark,
  onOpenExpression,
  onOpenTuplet,
  isLyricToolActive = false,
  onToggleLyricTool,
  activeElement,
  selectedRange,
  dispatch,
  autoBeaming,
}) => {
  const hasActiveSelection = Boolean(selectedRange && selectedRange.startIndex !== selectedRange.endIndex);
  const [openPopover, setOpenPopover] = useState<PopoverKey>(null);
  const [customFingering, setCustomFingering] = useState('');
  const paletteRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (paletteRef.current && !paletteRef.current.contains(e.target as Node)) {
        setOpenPopover(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const isStaccatoActive = Boolean(entryState.staccato) || (activeElement?.type === 'note' && Boolean(activeElement.staccato));
  const isTenutoActive = activeElement?.type === 'note' && Boolean(activeElement.tenuto);
  const isAccentActive = activeElement?.type === 'note' && Boolean(activeElement.accent);
  const activeFingering = activeElement?.type === 'note' ? activeElement.fingering : undefined;
  const isOttava8vaActive = activeElement?.type === 'note' && activeElement.ottava?.type === '8va';
  const isOttava8vbActive = activeElement?.type === 'note' && activeElement.ottava?.type === '8vb';
  const isOttava15maActive = activeElement?.type === 'note' && activeElement.ottava?.type === '15ma';
  const isOttava15mbActive = activeElement?.type === 'note' && activeElement.ottava?.type === '15mb';

  const mainDurations: { duration: DurationValue; label: string; shortcut: string }[] = [
    { duration: 1, label: 'Whole', shortcut: '1' },
    { duration: 2, label: 'Half', shortcut: '2' },
    { duration: 4, label: 'Quarter', shortcut: '3' },
    { duration: 8, label: 'Eighth', shortcut: '4' },
    { duration: 16, label: '16th', shortcut: '5' },
    { duration: 32, label: '32nd', shortcut: '6' },
  ];

  const microDurations: { duration: DurationValue; label: string }[] = [
    { duration: 64, label: '64th' },
    { duration: 128, label: '128th' },
    { duration: 256, label: '256th' },
  ];

  const activeNoteheadObj =
    NOTEHEAD_ITEMS.find((n) => n.id === (entryState.notehead || 'standard')) || NOTEHEAD_ITEMS[0];

  const handleInsertBarType = (barType: BarType = 'single') => {
    if ((barType === 'repeat-start' || barType === 'repeat-end') && onInsertRepeatBar) {
      onInsertRepeatBar(barType);
      return;
    }
    if (onInsertBar) {
      onInsertBar(barType);
      return;
    }
    dispatch?.({
      type: 'INSERT_ELEMENT',
      element: {
        id: `bar-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        type: 'bar',
        barType,
      },
    });
  };

  const handleDurationClick = (val: DurationValue) => {
    if (hasActiveSelection) {
      dispatch?.({ type: 'BATCH_SET_DURATION', duration: val });
    }
    setEntryState((prev) => ({ ...prev, duration: val }));
  };

  const handleDotClick = () => {
    if (hasActiveSelection) {
      dispatch?.({ type: 'BATCH_TOGGLE_DOT' });
    }
    setEntryState((prev) => ({ ...prev, dots: (prev.dots + 1) % 3 }));
  };

  const handleAccidentalClick = (acc: AccidentalType) => {
    if (hasActiveSelection) {
      dispatch?.({ type: 'BATCH_SET_ACCIDENTAL', accidental: acc });
    }
    setEntryState((prev) => ({
      ...prev,
      accidental: prev.accidental === acc ? undefined : acc,
    }));
  };

  const handleNoteheadClick = (nh: NoteheadType) => {
    if (hasActiveSelection) {
      dispatch?.({ type: 'BATCH_SET_NOTEHEAD', notehead: nh });
    }
    setEntryState((prev) => ({
      ...prev,
      notehead: nh === 'standard' ? undefined : prev.notehead === nh ? undefined : nh,
    }));
  };

  const handleSetFingering = (fingering?: string, toggle: boolean = false) => {
    if (hasActiveSelection) {
      dispatch?.({ type: 'BATCH_SET_FINGERING', fingering, toggle });
    } else {
      dispatch?.({ type: 'SET_NOTE_FINGERING', fingering, toggle });
    }
  };

  const handleQuickTuplet = (actual: number, normal: number) => {
    if (hasActiveSelection) {
      dispatch?.({ type: 'BATCH_TOGGLE_TUPLET', actual, normal });
    } else {
      dispatch?.({ type: 'BATCH_TOGGLE_TUPLET', actual, normal });
      setEntryState((prev) => ({
        ...prev,
        activeTuplet:
          prev.activeTuplet && prev.activeTuplet.actual === actual && prev.activeTuplet.normal === normal
            ? null
            : {
                actual,
                normal,
                remaining: actual,
                groupId: `tup-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              },
      }));
    }
    setOpenPopover(null);
  };

  const handleToggleAttribute = (attribute: 'tieOut' | 'slurOut' | 'glissandoOut' | 'staccato' | 'tenuto' | 'accent') => {
    if (hasActiveSelection) {
      if (attribute === 'slurOut') {
        dispatch?.({ type: 'TOGGLE_SLUR_RANGE' });
      } else if (attribute === 'glissandoOut') {
        dispatch?.({ type: 'TOGGLE_GLISSANDO_RANGE' });
      } else if (attribute === 'staccato' || attribute === 'tenuto' || attribute === 'accent') {
        dispatch?.({ type: 'BATCH_TOGGLE_NOTE_EXPRESSION', expression: attribute });
      } else {
        dispatch?.({ type: 'BATCH_TOGGLE_ATTRIBUTE', attribute });
      }
    } else {
      if (attribute === 'staccato') {
        setEntryState((prev) => ({ ...prev, staccato: !prev.staccato }));
        return;
      }
      if (attribute === 'glissandoOut') {
        dispatch?.({ type: 'TOGGLE_GLISSANDO_RANGE' });
      } else if (onToggleAttribute) {
        onToggleAttribute(attribute);
      } else if (attribute === 'tenuto' || attribute === 'accent') {
        dispatch?.({ type: 'TOGGLE_NOTE_EXPRESSION', expression: attribute });
      }
    }
    if (attribute === 'slurOut') {
      setEntryState((prev) => ({ ...prev, slurOut: !prev.slurOut }));
    } else if (attribute === 'tieOut') {
      setEntryState((prev) => ({ ...prev, tieOut: !prev.tieOut }));
    } else if (attribute === 'glissandoOut') {
      setEntryState((prev) => ({ ...prev, glissandoOut: !prev.glissandoOut }));
    }
  };

  const pillGroupClass = 'flex items-center gap-0.5 bg-slate-50 border border-slate-200/90 rounded-lg p-0.5';
  const btnBase = 'px-2 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors flex items-center gap-1';
  const btnIdle = 'text-slate-700 hover:bg-white hover:text-slate-950 hover:shadow-2xs';
  const btnActive = 'bg-blue-600 text-white font-semibold shadow-xs';

  return (
    <div
      ref={paletteRef}
      className="bg-slate-100 border-b border-slate-200 px-4 py-1.5 flex flex-col gap-1.5 text-xs select-none no-print print:hidden shadow-2xs"
    >
      {/* Row 1: Rhythm, Accidentals, Noteheads, Phrasing & Tuplets */}
      <div className="flex flex-wrap items-center gap-1.5">
        {/* Main Durations (1-32) + Micro Durations Popover + Dot */}
        <div className={pillGroupClass}>
          {mainDurations.map((d) => (
            <button
              key={d.duration}
              type="button"
              onClick={() => handleDurationClick(d.duration)}
              className={`${btnBase} ${entryState.duration === d.duration ? btnActive : btnIdle}`}
              title={`${d.label} Note (${d.shortcut})`}
              data-testid={`duration-${d.duration}`}
            >
              <DurationIcon duration={d.duration} />
              <span className="hidden md:inline">{d.label} ({d.shortcut})</span>
            </button>
          ))}

          {/* Micro-Durations Popover (64th, 128th, 256th) */}
          <div className="relative inline-block">
            <button
              type="button"
              onClick={() => setOpenPopover(openPopover === 'micro-durations' ? null : 'micro-durations')}
              className={`${btnBase} ${
                entryState.duration >= 64 || openPopover === 'micro-durations' ? btnActive : btnIdle
              }`}
              title="Micro Durations (64th, 128th, 256th)"
              data-testid="btn-micro-durations-popover"
            >
              <span>{entryState.duration >= 64 ? `${entryState.duration}th` : '64+'}</span>
              <span className="text-[10px] opacity-70">▾</span>
            </button>
            <div
              className={`absolute left-0 top-full mt-1.5 z-30 bg-white border border-slate-200 rounded-xl shadow-xl p-1.5 min-w-[130px] flex flex-col gap-0.5 ${
                openPopover === 'micro-durations' ? 'block' : 'hidden'
              }`}
            >
              {microDurations.map((d) => (
                <button
                  key={d.duration}
                  type="button"
                  onClick={() => {
                    handleDurationClick(d.duration);
                    setOpenPopover(null);
                  }}
                  className={`${btnBase} w-full justify-between ${
                    entryState.duration === d.duration ? btnActive : 'text-slate-700 hover:bg-slate-100'
                  }`}
                  data-testid={`duration-${d.duration}`}
                >
                  <span className="flex items-center gap-1.5">
                    <DurationIcon duration={d.duration} />
                    <span>{d.label}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="h-4 w-px bg-slate-200 mx-0.5" />

          <button
            type="button"
            onClick={handleDotClick}
            className={`${btnBase} ${entryState.dots > 0 ? btnActive : btnIdle}`}
            title="Augmentation Dot (.)"
            data-testid="dot-button"
          >
            Dot (.) {entryState.dots > 0 ? `(${entryState.dots})` : ''}
          </button>
        </div>

        {/* Accidentals */}
        <div className={pillGroupClass}>
          {(['natural', 'flat', 'sharp'] as const).map((acc) => (
            <button
              key={acc}
              type="button"
              onClick={() => handleAccidentalClick(acc)}
              className={`${btnBase} ${entryState.accidental === acc ? btnActive : btnIdle}`}
              title={`${acc.charAt(0).toUpperCase() + acc.slice(1)} (${acc === 'natural' ? '7' : acc === 'flat' ? '8' : '9'})`}
              data-testid={`accidental-${acc}`}
            >
              {acc === 'natural' ? '♮ (7)' : acc === 'flat' ? '♭ (8)' : '♯ (9)'}
            </button>
          ))}
        </div>

        {/* 8-Shape Noteheads Popover */}
        <div className="relative inline-block" data-testid="notehead-selector">
          <button
            type="button"
            onClick={() => setOpenPopover(openPopover === 'noteheads' ? null : 'noteheads')}
            className={`${btnBase} border ${
              (entryState.notehead && entryState.notehead !== 'standard') || openPopover === 'noteheads'
                ? 'bg-blue-600 text-white border-blue-600 font-semibold shadow-xs'
                : 'bg-slate-50 text-slate-700 border-slate-200/90 hover:bg-white hover:text-slate-950'
            }`}
            title="Notehead Shapes (Shift+X to cycle)"
            data-testid="btn-noteheads-popover"
          >
            <span className="text-sm leading-none">{activeNoteheadObj.glyph}</span>
            <span>Head</span>
            <span className="text-[10px] opacity-70">▾</span>
          </button>
          <div
            className={`absolute left-0 top-full mt-1.5 z-30 bg-white border border-slate-200 rounded-xl shadow-xl p-2 min-w-[270px] ${
              openPopover === 'noteheads' ? 'block' : 'hidden'
            }`}
          >
            <div className="text-[10px] uppercase font-bold text-slate-400 mb-1.5 px-1 tracking-wider">
              Notehead Shapes (Per-Pitch Supported)
            </div>
            <div className="grid grid-cols-2 gap-1">
              {NOTEHEAD_ITEMS.map((nh) => {
                const isSelected = (entryState.notehead || 'standard') === nh.id;
                return (
                  <button
                    key={nh.id}
                    type="button"
                    onClick={() => {
                      handleNoteheadClick(nh.id);
                      setOpenPopover(null);
                    }}
                    className={`px-2 py-1.5 rounded-lg text-left text-xs flex items-center gap-2 cursor-pointer transition-colors border ${
                      isSelected
                        ? 'bg-blue-50 border-blue-500 text-blue-700 font-semibold'
                        : 'bg-slate-50/70 border-slate-200/80 text-slate-700 hover:bg-slate-100'
                    }`}
                    title={`Notehead: ${nh.label}`}
                    data-testid={`notehead-btn-${nh.id}`}
                  >
                    <span className="text-sm w-4 text-center">{nh.glyph}</span>
                    <span className="truncate">{nh.label}</span>
                  </button>
                );
              })}
            </div>
            <div className="h-px bg-slate-200 my-1.5" />
            <button
              type="button"
              onClick={() => {
                dispatch?.({ type: 'TOGGLE_ARTIFICIAL_HARMONIC', intervalSteps: 3 });
                setOpenPopover(null);
              }}
              className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-semibold flex items-center justify-between cursor-pointer bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200 transition-colors"
              title="Add/remove Violin artificial harmonic (base standard note + hollow diamond touch-4th above)"
              data-testid="btn-artificial-harmonic"
            >
              <span>◇ Artificial Harmonic (+4th)</span>
              <span className="text-[10px] opacity-75">Violin</span>
            </button>
          </div>
        </div>

        {/* Phrasing, Spanners & Beaming */}
        <div className={pillGroupClass}>
          <button
            type="button"
            onClick={() => handleToggleAttribute('slurOut')}
            className={`${btnBase} ${entryState.slurOut ? btnActive : btnIdle}`}
            title="Slur (/)"
            data-testid="btn-slur"
          >
            Slur (/)
          </button>
          <button
            type="button"
            onClick={() => handleToggleAttribute('tieOut')}
            className={`${btnBase} ${entryState.tieOut ? btnActive : btnIdle}`}
            title="Tie (;)"
            data-testid="btn-tie"
          >
            Tie (;)
          </button>
          <button
            type="button"
            onClick={() => handleToggleAttribute('glissandoOut')}
            className={`${btnBase} ${entryState.glissandoOut ? btnActive : btnIdle}`}
            title="Glissando (G)"
            data-testid="btn-glissando"
          >
            Gliss
          </button>
          <button
            type="button"
            onClick={() => dispatch?.({ type: 'TOGGLE_TREMOLO', strokes: 3, mode: 'auto' })}
            className={`${btnBase} ${
              activeElement?.type === 'note' && activeElement.tremolo ? btnActive : btnIdle
            }`}
            title="Tremolo (Select 2 notes for alternating tremolo, or 1 note for single-note tremolo)"
            data-testid="btn-tremolo"
          >
            Trem
          </button>

          {/* Ottava Popover */}
          <div className="relative inline-block">
            <button
              type="button"
              onClick={() => setOpenPopover(openPopover === 'ottava' ? null : 'ottava')}
              className={`${btnBase} ${
                isOttava8vaActive || isOttava8vbActive || isOttava15maActive || isOttava15mbActive || openPopover === 'ottava'
                  ? btnActive
                  : btnIdle
              }`}
              title="Ottava Spanners (8va, 8vb, 15ma, 15mb)"
              data-testid="btn-ottava-popover"
            >
              <span className="italic font-serif font-bold">8va</span>
              <span className="text-[10px] opacity-70">▾</span>
            </button>
            <div
              className={`absolute left-0 top-full mt-1.5 z-30 bg-white border border-slate-200 rounded-xl shadow-xl p-1.5 min-w-[140px] flex flex-col gap-0.5 ${
                openPopover === 'ottava' ? 'block' : 'hidden'
              }`}
            >
              {(
                [
                  { type: '8va', label: '8va (Octave Up)', active: isOttava8vaActive },
                  { type: '8vb', label: '8vb (Octave Down)', active: isOttava8vbActive },
                  { type: '15ma', label: '15ma (2 Oct Up)', active: isOttava15maActive },
                  { type: '15mb', label: '15mb (2 Oct Down)', active: isOttava15mbActive },
                ] as const
              ).map((o) => (
                <button
                  key={o.type}
                  type="button"
                  onClick={() => {
                    dispatch?.({ type: 'TOGGLE_OTTAVA_RANGE', ottavaType: o.type });
                    setOpenPopover(null);
                  }}
                  className={`${btnBase} w-full justify-between ${
                    o.active ? btnActive : 'text-slate-700 hover:bg-slate-100'
                  }`}
                  data-testid={`btn-ottava-${o.type}`}
                >
                  <span className="italic font-serif font-semibold">{o.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="h-4 w-px bg-slate-200 mx-0.5" />

          <button
            type="button"
            onClick={() =>
              dispatch?.({ type: hasActiveSelection ? 'BATCH_TOGGLE_BEAM' : 'TOGGLE_BEAM' })
            }
            className={`${btnBase} ${btnIdle}`}
            title="Join / Break Beam (B)"
            data-testid="btn-beam"
          >
            Beam (B)
          </button>
          <button
            type="button"
            onClick={() => dispatch?.({ type: 'UPDATE_SCORE_INFO', info: { autoBeaming: !autoBeaming } })}
            className={`${btnBase} ${autoBeaming ? btnActive : btnIdle}`}
            title="Toggle Auto-Beaming"
            data-testid="btn-auto-beam"
          >
            Auto Beam
          </button>
        </div>

        {/* Tuplets Popover (with Live Entry Badge) */}
        <div className="relative inline-block">
          <button
            type="button"
            onClick={() => setOpenPopover(openPopover === 'tuplets' ? null : 'tuplets')}
            className={`${btnBase} border ${
              entryState.activeTuplet || openPopover === 'tuplets'
                ? 'bg-indigo-600 text-white border-indigo-600 font-semibold shadow-xs'
                : 'bg-slate-50 text-slate-700 border-slate-200/90 hover:bg-white hover:text-slate-950'
            }`}
            title="Tuplets (Shift+3 / 5 / 6 / 7)"
            data-testid="btn-tuplets-popover"
          >
            <span className="font-serif italic font-bold">
              {entryState.activeTuplet
                ? `${entryState.activeTuplet.actual}:${entryState.activeTuplet.normal} (${entryState.activeTuplet.remaining})`
                : '3:2'}
            </span>
            <span>Tuplets</span>
            <span className="text-[10px] opacity-70">▾</span>
          </button>
          <div
            className={`absolute left-0 top-full mt-1.5 z-30 bg-white border border-slate-200 rounded-xl shadow-xl p-2 min-w-[200px] ${
              openPopover === 'tuplets' ? 'block' : 'hidden'
            }`}
          >
            <div className="text-[10px] uppercase font-bold text-slate-400 mb-1.5 px-1 tracking-wider">
              Quick Tuplets (Live or Selection)
            </div>
            <div className="grid grid-cols-2 gap-1 mb-1.5">
              <button
                type="button"
                onClick={() => handleQuickTuplet(3, 2)}
                className="px-2 py-1.5 rounded-lg text-xs font-semibold bg-slate-50 hover:bg-blue-50 border border-slate-200 text-slate-800 cursor-pointer"
                title="Toggle Triplet 3:2 (Shift+3)"
                data-testid="btn-triplet"
              >
                3:2 Triplet
              </button>
              <button
                type="button"
                onClick={() => handleQuickTuplet(5, 4)}
                className="px-2 py-1.5 rounded-lg text-xs font-semibold bg-slate-50 hover:bg-blue-50 border border-slate-200 text-slate-800 cursor-pointer"
                title="Toggle Quintuplet 5:4 (Shift+5)"
                data-testid="btn-quintuplet"
              >
                5:4 Quintuplet
              </button>
              <button
                type="button"
                onClick={() => handleQuickTuplet(6, 4)}
                className="px-2 py-1.5 rounded-lg text-xs font-semibold bg-slate-50 hover:bg-blue-50 border border-slate-200 text-slate-800 cursor-pointer"
                title="Toggle Sextuplet 6:4 (Shift+6)"
                data-testid="btn-sextuplet"
              >
                6:4 Sextuplet
              </button>
              <button
                type="button"
                onClick={() => handleQuickTuplet(7, 4)}
                className="px-2 py-1.5 rounded-lg text-xs font-semibold bg-slate-50 hover:bg-blue-50 border border-slate-200 text-slate-800 cursor-pointer"
                title="Toggle Septuplet 7:4 (Shift+7)"
                data-testid="btn-septuplet"
              >
                7:4 Septuplet
              </button>
            </div>
            {onOpenTuplet && (
              <button
                type="button"
                onClick={() => {
                  onOpenTuplet();
                  setOpenPopover(null);
                }}
                className="w-full py-1.5 rounded-lg text-xs font-semibold bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 cursor-pointer"
                title="Advanced Tuplet Dialog (Custom N:M)"
                data-testid="btn-open-tuplet"
              >
                Custom N:M...
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Row 2: Expressions, Dynamics, Drums, Barlines & Structural Markings */}
      <div className="flex flex-wrap items-center gap-1.5">
        {/* Expressions Popover */}
        <div className="relative inline-block">
          <button
            type="button"
            onClick={() => setOpenPopover(openPopover === 'expressions' ? null : 'expressions')}
            className={`${btnBase} border ${
              openPopover === 'expressions' || isStaccatoActive || isTenutoActive || isAccentActive
                ? 'bg-blue-600 text-white border-blue-600 font-semibold shadow-xs'
                : 'bg-slate-50 text-slate-700 border-slate-200/90 hover:bg-white hover:text-slate-950'
            }`}
            title="Articulations & Ornaments (X)"
            data-testid="btn-expressions-popover"
          >
            <span>Expressions</span>
            <span className="text-[10px] opacity-70">▾</span>
          </button>
          <div
            className={`absolute left-0 top-full mt-1.5 z-30 bg-white border border-slate-200 rounded-xl shadow-xl p-2 min-w-[200px] ${
              openPopover === 'expressions' ? 'block' : 'hidden'
            }`}
          >
            <div className="text-[10px] uppercase font-bold text-slate-400 mb-1.5 px-1 tracking-wider">
              Quick Articulations
            </div>
            <div className="flex flex-col gap-1">
              <button
                type="button"
                onClick={() => {
                  handleToggleAttribute('staccato');
                  setOpenPopover(null);
                }}
                className={`${btnBase} w-full justify-between ${
                  isStaccatoActive ? btnActive : 'text-slate-700 hover:bg-slate-100'
                }`}
                data-testid="btn-staccato"
              >
                <span>Staccato (•)</span>
                <span className="text-[10px] opacity-65 font-mono">S</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  handleToggleAttribute('tenuto');
                  setOpenPopover(null);
                }}
                className={`${btnBase} w-full justify-between ${
                  isTenutoActive ? btnActive : 'text-slate-700 hover:bg-slate-100'
                }`}
                data-testid="btn-tenuto"
              >
                <span>Tenuto (—)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  handleToggleAttribute('accent');
                  setOpenPopover(null);
                }}
                className={`${btnBase} w-full justify-between ${
                  isAccentActive ? btnActive : 'text-slate-700 hover:bg-slate-100'
                }`}
                data-testid="btn-accent"
              >
                <span>Accent (&gt;)</span>
              </button>
              {onOpenExpression && (
                <>
                  <div className="h-px bg-slate-200 my-1" />
                  <button
                    type="button"
                    onClick={() => {
                      onOpenExpression();
                      setOpenPopover(null);
                    }}
                    className="w-full py-1.5 rounded-lg text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 cursor-pointer"
                    data-testid="btn-expression"
                  >
                    All Expressions &amp; Ornaments (X)...
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Fingering Popover */}
        <div className="relative inline-block">
          <button
            type="button"
            onClick={() => {
              if (openPopover !== 'fingering') {
                setCustomFingering(activeFingering || '');
              }
              setOpenPopover(openPopover === 'fingering' ? null : 'fingering');
            }}
            className={`${btnBase} border ${
              openPopover === 'fingering' || Boolean(activeFingering)
                ? 'bg-blue-600 text-white border-blue-600 font-semibold shadow-xs'
                : 'bg-slate-50 text-slate-700 border-slate-200/90 hover:bg-white hover:text-slate-950'
            }`}
            title="Per-Note Fingering (Alt+0 to Alt+5)"
            data-testid="btn-fingering-popover"
          >
            <span className="font-serif font-bold text-xs leading-none">
              {activeFingering || '1'}
            </span>
            <span>Fingering</span>
            <span className="text-[10px] opacity-70">▾</span>
          </button>
          {openPopover === 'fingering' && (
            <div className="absolute left-0 top-full mt-1.5 z-30 bg-white border border-slate-200 rounded-xl shadow-xl p-2.5 min-w-[230px]">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
                  Fingerings
                </span>
                <span className="text-[10px] font-mono text-slate-400">Alt + 0–5</span>
              </div>
              <div className="grid grid-cols-6 gap-1 mb-2">
                {(['0', '1', '2', '3', '4', '5'] as const).map((digit) => {
                  const isSelected = activeFingering === digit;
                  return (
                    <button
                      key={digit}
                      type="button"
                      onClick={() => {
                        handleSetFingering(digit, true);
                        setOpenPopover(null);
                      }}
                      className={`py-1.5 rounded-md border font-serif font-bold text-xs cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                          : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-blue-50 hover:border-blue-400'
                      }`}
                      title={digit === '0' ? 'Open String (0)' : `Finger ${digit}`}
                      data-testid={`btn-fingering-${digit}`}
                    >
                      {digit}
                    </button>
                  );
                })}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSetFingering(customFingering, false);
                  setOpenPopover(null);
                }}
                className="flex items-center gap-1 mb-2"
              >
                <input
                  type="text"
                  value={customFingering}
                  onChange={(e) => setCustomFingering(e.target.value)}
                  placeholder="Custom (e.g. 1-2, T, 4(0))"
                  maxLength={12}
                  className="flex-1 min-w-0 px-2 py-1 text-xs border border-slate-300 rounded-md bg-white text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  data-testid="input-custom-fingering"
                />
                <button
                  type="submit"
                  className="px-2 py-1 rounded-md text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
                  data-testid="btn-apply-custom-fingering"
                >
                  Set
                </button>
              </form>
              <button
                type="button"
                onClick={() => {
                  handleSetFingering(undefined, false);
                  setCustomFingering('');
                  setOpenPopover(null);
                }}
                className="w-full py-1 rounded-md text-xs font-medium text-slate-600 hover:text-red-700 bg-slate-50 hover:bg-red-50 border border-slate-200 hover:border-red-200 cursor-pointer transition-colors"
                data-testid="btn-clear-fingering"
              >
                Clear Fingering
              </button>
            </div>
          )}
        </div>

        {/* Dynamics Popover */}
        <div className="relative inline-block">
          <button
            type="button"
            onClick={() => setOpenPopover(openPopover === 'dynamics' ? null : 'dynamics')}
            className={`${btnBase} border ${
              openPopover === 'dynamics'
                ? 'bg-blue-600 text-white border-blue-600 font-semibold shadow-xs'
                : 'bg-slate-50 text-slate-700 border-slate-200/90 hover:bg-white hover:text-slate-950'
            }`}
            title="Dynamics & Hairpins"
            data-testid="btn-dynamics-popover"
          >
            <span className="font-serif italic font-bold text-sm leading-none">mf</span>
            <span>Dynamics</span>
            <span className="text-[10px] opacity-70">▾</span>
          </button>
          <div
            className={`absolute left-0 top-full mt-1.5 z-30 bg-white border border-slate-200 rounded-xl shadow-xl p-2.5 min-w-[230px] ${
              openPopover === 'dynamics' ? 'block' : 'hidden'
            }`}
          >
            <div className="text-[10px] uppercase font-bold text-slate-400 mb-1.5 tracking-wider">
              Dynamic Markings
            </div>
            <div className="grid grid-cols-5 gap-1 mb-2.5">
              {(['ppp', 'pp', 'p', 'mp', 'mf', 'f', 'ff', 'fff', 'sfz', 'fz'] as const).map((mark) => (
                <button
                  key={mark}
                  type="button"
                  onClick={() => {
                    dispatch?.({
                      type: 'INSERT_ELEMENT',
                      element: {
                        id: `dyn-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                        type: 'dynamic',
                        mark,
                      },
                    });
                    setOpenPopover(null);
                  }}
                  className="py-1 px-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-400 font-serif italic font-bold text-[13px] text-slate-900 cursor-pointer"
                  data-testid={`btn-dynamic-${mark}`}
                >
                  {mark}
                </button>
              ))}
            </div>
            <div className="text-[10px] uppercase font-bold text-slate-400 mb-1.5 tracking-wider">
              Hairpins &amp; Gradual
            </div>
            <div className="grid grid-cols-2 gap-1">
              <button
                type="button"
                onClick={() => {
                  dispatch?.({ type: 'TOGGLE_HAIRPIN_RANGE', hairpinType: 'crescendo' });
                  setOpenPopover(null);
                }}
                className="px-2 py-1.5 rounded-lg text-xs font-semibold bg-slate-50 hover:bg-blue-50 border border-slate-200 text-slate-800 cursor-pointer"
                data-testid="btn-hairpin-crescendo"
              >
                &lt; Cresc.
              </button>
              <button
                type="button"
                onClick={() => {
                  dispatch?.({ type: 'TOGGLE_HAIRPIN_RANGE', hairpinType: 'decrescendo' });
                  setOpenPopover(null);
                }}
                className="px-2 py-1.5 rounded-lg text-xs font-semibold bg-slate-50 hover:bg-blue-50 border border-slate-200 text-slate-800 cursor-pointer"
                data-testid="btn-hairpin-decrescendo"
              >
                &gt; Decresc.
              </button>
              <button
                type="button"
                onClick={() => {
                  dispatch?.({ type: 'TOGGLE_HAIRPIN_RANGE', hairpinType: 'cresc' });
                  setOpenPopover(null);
                }}
                className="px-2 py-1.5 rounded-lg text-xs font-serif italic font-semibold bg-slate-50 hover:bg-blue-50 border border-slate-200 text-slate-800 cursor-pointer"
                data-testid="btn-text-cresc"
              >
                cresc.
              </button>
              <button
                type="button"
                onClick={() => {
                  dispatch?.({ type: 'TOGGLE_HAIRPIN_RANGE', hairpinType: 'decresc' });
                  setOpenPopover(null);
                }}
                className="px-2 py-1.5 rounded-lg text-xs font-serif italic font-semibold bg-slate-50 hover:bg-blue-50 border border-slate-200 text-slate-800 cursor-pointer"
                data-testid="btn-text-decresc"
              >
                decresc.
              </button>
            </div>
          </div>
        </div>

        {/* Drums & Percussion Kit Popover */}
        <div className="relative inline-block">
          <button
            type="button"
            onClick={() => setOpenPopover(openPopover === 'drums' ? null : 'drums')}
            className={`${btnBase} border ${
              openPopover === 'drums'
                ? 'bg-blue-600 text-white border-blue-600 font-semibold shadow-xs'
                : 'bg-slate-50 text-slate-700 border-slate-200/90 hover:bg-white hover:text-slate-950'
            }`}
            title="Drum Kit & Auxiliary Percussion (PAS Mapping)"
            data-testid="btn-drums-popover"
          >
            <span>🥁</span>
            <span>Drums</span>
            <span className="text-[10px] opacity-70">▾</span>
          </button>
          <div
            className={`absolute left-0 top-full mt-1.5 z-30 bg-white border border-slate-200 rounded-xl shadow-xl p-2.5 min-w-[300px] ${
              openPopover === 'drums' ? 'block' : 'hidden'
            }`}
          >
            <div className="text-[10px] uppercase font-bold text-slate-400 mb-1.5 tracking-wider">
              PAS Drum Kit &amp; Percussion Pieces
            </div>
            <div className="grid grid-cols-2 gap-1.5 max-h-[300px] overflow-y-auto">
              {DRUM_PIECES.map((drum) => (
                <button
                  key={drum.name}
                  type="button"
                  onClick={() => {
                    setEntryState((prev) => ({
                      ...prev,
                      pitchOffset: drum.offset,
                      notehead: drum.nh,
                    }));
                    playPitchAudition(
                      drum.offset,
                      'percussion',
                      undefined,
                      0,
                      'drum-kit',
                      drum.name.includes('Crash') ? 0.8 : drum.name.includes('Ride') ? 0.6 : 0.35,
                      1.0,
                      0,
                      drum.nh
                    );
                    setOpenPopover(null);
                  }}
                  className="p-1.5 text-left rounded-lg border border-slate-200/90 bg-slate-50/70 hover:bg-blue-50 hover:border-blue-400 cursor-pointer transition-all text-xs"
                  data-testid={`drum-piece-${drum.name.toLowerCase().replace(/[^a-z0-9]/g, '-')}`}
                  title={drum.desc}
                >
                  <div className="font-semibold text-slate-800 text-[11px] leading-tight">{drum.name}</div>
                  <div className="text-[9px] text-slate-500 font-mono mt-0.5">{drum.desc}</div>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Barlines & Repeats Popover */}
        <div className="relative inline-block">
          <button
            type="button"
            onClick={() => setOpenPopover(openPopover === 'barlines' ? null : 'barlines')}
            className={`${btnBase} border ${
              openPopover === 'barlines'
                ? 'bg-blue-600 text-white border-blue-600 font-semibold shadow-xs'
                : 'bg-slate-50 text-slate-700 border-slate-200/90 hover:bg-white hover:text-slate-950'
            }`}
            title="Barlines & Repeats"
            data-testid="btn-barlines-popover"
          >
            <span className="font-mono font-bold">|</span>
            <span>Bar Lines</span>
            <span className="text-[10px] opacity-70">▾</span>
          </button>
          <div
            className={`absolute left-0 top-full mt-1.5 z-30 bg-white border border-slate-200 rounded-xl shadow-xl p-2 min-w-[200px] flex flex-col gap-1 ${
              openPopover === 'barlines' ? 'block' : 'hidden'
            }`}
          >
            <button
              type="button"
              onClick={() => {
                handleInsertBarType('single');
                setOpenPopover(null);
              }}
              className={`${btnBase} w-full justify-between text-slate-700 hover:bg-slate-100`}
              data-testid="btn-barline"
            >
              <span>Bar Line (Tab)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                handleInsertBarType('double');
                setOpenPopover(null);
              }}
              className={`${btnBase} w-full justify-between text-slate-700 hover:bg-slate-100`}
              data-testid="btn-bar-double"
            >
              <span>Double Barline (||)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                handleInsertBarType('final');
                setOpenPopover(null);
              }}
              className={`${btnBase} w-full justify-between text-slate-700 hover:bg-slate-100`}
              data-testid="btn-bar-final"
            >
              <span>Final Barline (|▌)</span>
            </button>
            <div className="h-px bg-slate-200 my-0.5" />
            <button
              type="button"
              onClick={() => {
                handleInsertBarType('repeat-start');
                setOpenPopover(null);
              }}
              className={`${btnBase} w-full justify-between text-slate-700 hover:bg-slate-100`}
              data-testid="btn-repeat-start"
            >
              <span>Repeat Start (|:)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                handleInsertBarType('repeat-end');
                setOpenPopover(null);
              }}
              className={`${btnBase} w-full justify-between text-slate-700 hover:bg-slate-100`}
              data-testid="btn-repeat-end"
            >
              <span>Repeat End (:|)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                handleInsertBarType('repeat-both');
                setOpenPopover(null);
              }}
              className={`${btnBase} w-full justify-between text-slate-700 hover:bg-slate-100`}
              data-testid="btn-bar-repeat-both"
            >
              <span>Repeat Both (:|:)</span>
            </button>
            {onOpenRepeat && (
              <>
                <div className="h-px bg-slate-200 my-0.5" />
                <button
                  type="button"
                  onClick={() => {
                    onOpenRepeat();
                    setOpenPopover(null);
                  }}
                  className="w-full py-1.5 rounded-lg text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 cursor-pointer"
                  data-testid="btn-repeat"
                >
                  Endings &amp; Voltas (R)...
                </button>
              </>
            )}
          </div>
        </div>

        {/* Structural Notation Inserts */}
        <div className={pillGroupClass}>
          {onOpenClef && (
            <button type="button" onClick={onOpenClef} className={`${btnBase} ${btnIdle}`} title="Clef (C)" data-testid="btn-clef">
              <span>𝄞</span>
              <span>Clef</span>
            </button>
          )}
          {onOpenKey && (
            <button type="button" onClick={onOpenKey} className={`${btnBase} ${btnIdle}`} title="Key Signature (K)" data-testid="btn-key">
              <span>♯♭</span>
              <span>Key</span>
            </button>
          )}
          {onOpenTime && (
            <button type="button" onClick={onOpenTime} className={`${btnBase} ${btnIdle}`} title="Time Signature (Shift+T)" data-testid="btn-time">
              <span className="font-serif font-bold">4/4</span>
              <span>Time</span>
            </button>
          )}
          {onOpenTempo && (
            <button type="button" onClick={onOpenTempo} className={`${btnBase} ${btnIdle}`} title="Tempo (Alt+T)" data-testid="btn-tempo">
              <span>♩=</span>
              <span>Tempo</span>
            </button>
          )}
        </div>

        {/* Text, Lyrics & Flow */}
        <div className={pillGroupClass}>
          {onOpenText && (
            <button type="button" onClick={onOpenText} className={`${btnBase} ${btnIdle}`} title="Text / Chord (T)" data-testid="palette-text">
              <span className="font-serif font-bold">Aa</span>
              <span>Text</span>
            </button>
          )}
          {onToggleLyricTool && (
            <button
              type="button"
              onClick={onToggleLyricTool}
              className={`${btnBase} ${isLyricToolActive ? btnActive : btnIdle}`}
              title="Lyric Click-to-Edit Tool (Click any note to type lyrics directly)"
              data-testid="palette-lyric-tool"
            >
              <span className="font-serif italic font-bold">L</span>
              <span>Lyric Tool</span>
            </button>
          )}
          {onOpenLyrics && (
            <button type="button" onClick={onOpenLyrics} className={`${btnBase} ${btnIdle}`} title="Lyrics Drawer (L)" data-testid="palette-lyrics">
              <span className="font-serif italic font-bold text-blue-600">♪</span>
              <span>Lyrics</span>
            </button>
          )}
          {onInsertFlowMark && (
            <>
              <div className="h-4 w-px bg-slate-200 mx-0.5" />
              <button
                type="button"
                onClick={() => onInsertFlowMark('segno')}
                className="w-7 h-6 rounded-md text-slate-700 hover:bg-white hover:shadow-2xs flex items-center justify-center cursor-pointer transition-colors"
                title="Insert Segno"
                data-testid="btn-flow-segno"
                aria-label="Insert Segno"
              >
                <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d={MUSIC_GLYPHS.segno} />
                </svg>
              </button>
              <button
                type="button"
                onClick={() => onInsertFlowMark('coda')}
                className="w-7 h-6 rounded-md text-slate-700 hover:bg-white hover:shadow-2xs flex items-center justify-center cursor-pointer transition-colors"
                title="Insert Coda"
                data-testid="btn-flow-coda"
                aria-label="Insert Coda"
              >
                <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d={MUSIC_GLYPHS.coda} />
                </svg>
              </button>
            </>
          )}
          {onOpenFlow && (
            <button type="button" onClick={onOpenFlow} className={`${btnBase} ${btnIdle}`} title="Musical Flow Navigation Dialog (F)" data-testid="btn-flow">
              Flow (F)
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
