import React, { useEffect } from 'react';
import { ScoreAction, ScoreState } from '../state/scoreStore';
import { DurationValue, AccidentalType, TextCategory, NoteElement, NoteheadType, TupletDisplayMode, TupletPlacement } from '../types/score';
import { playPitchAudition } from '../engine/audio/synth';
import { getStaffContextAt, getOttavaShiftAt } from '../utils/pitchUtils';
import { readSharedClipboard, readSystemClipboardElements } from '../engine/persistence/clipboardIo';

export interface ActiveTupletEntry {
  actual: number;
  normal: number;
  remaining: number;
  groupId: string;
  bracket?: boolean;
  displayMode?: TupletDisplayMode;
  placement?: TupletPlacement;
}

export interface EntryState {
  duration: DurationValue;
  accidental?: AccidentalType;
  dots: number;
  pitchOffset: number;
  tieOut?: boolean;
  slurOut?: boolean;
  glissandoOut?: boolean;
  staccato?: boolean;
  notehead?: NoteheadType;
  activeTuplet?: ActiveTupletEntry | null;
}

export interface ShortcutCallbacks {
  onPlayToggle?: () => void;
  onOpenClef?: () => void;
  onOpenKey?: () => void;
  onOpenTime?: () => void;
  onOpenRepeat?: () => void;
  onOpenFlow?: () => void;
  onOpenText?: (category?: TextCategory) => void;
  onOpenExpression?: () => void;
  onOpenTempo?: () => void;
  onOpenPageSetup?: () => void;
  onOpenLyrics?: () => void;
}

export type KeyboardShortcutsOptions = ShortcutCallbacks;

export type KeyActionOutput =
  | ScoreAction
  | { entryUpdate: Partial<EntryState> }
  | { modal: 'clef' | 'key' | 'time' | 'repeat' | 'flow' | 'text' | 'expression' | 'tempo' | 'lyrics' }
  | null;

export function mapKeyToScoreAction(
  key: string,
  ctrlKey: boolean,
  shiftKey: boolean,
  entry: EntryState,
  metaKey: boolean = false,
  altKey: boolean = false
): KeyActionOutput {
  const isCtrl = ctrlKey || metaKey;

  // Single-key shortcuts without Ctrl/Cmd
  if (!isCtrl) {
    // Triplet shortcut: Shift + 3 (or Shift + #)
    if (shiftKey && (key === '3' || key === '#')) return { type: 'BATCH_TOGGLE_TUPLET', actual: 3, normal: 2 };

    // Fingering Shortcuts: Alt+0..5 (toggle fingering 0-5)
    if (altKey && !shiftKey && ['0', '1', '2', '3', '4', '5'].includes(key)) {
      return { type: 'SET_NOTE_FINGERING', fingering: key, toggle: true };
    }

    // Duration keys: 1-6
    if (!altKey) {
      if (key === '1') return { entryUpdate: { duration: 1 } };
      if (key === '2') return { entryUpdate: { duration: 2 } };
      if (key === '3' && !shiftKey) return { entryUpdate: { duration: 4 } };
      if (key === '4') return { entryUpdate: { duration: 8 } };
      if (key === '5') return { entryUpdate: { duration: 16 } };
      if (key === '6') return { entryUpdate: { duration: 32 } };
    }

    // Hairpin Spanners: < / Shift+, (crescendo), > / Shift+. (decrescendo)
    if (key === '<' || (shiftKey && key === ',')) {
      return { type: 'TOGGLE_HAIRPIN_RANGE', hairpinType: 'crescendo' };
    }
    if (key === '>' || (shiftKey && key === '.')) {
      return { type: 'TOGGLE_HAIRPIN_RANGE', hairpinType: 'decrescendo' };
    }

    // Dot: .
    if (key === '.') {
      const nextDots = (entry.dots + 1) % 3;
      return { entryUpdate: { dots: nextDots } };
    }

    // Ottava Spanners: Alt+8 / Option+8 for 8va, Alt+9 / Alt+Shift+8 for 8vb
    // Fingering Shortcuts: Alt+0..5 (toggle fingering 0-5)
    if (altKey) {
      if (!shiftKey && ['0', '1', '2', '3', '4', '5'].includes(key)) {
        return { type: 'SET_NOTE_FINGERING', fingering: key, toggle: true };
      }
      if ((key === '8' || key === '•') && !shiftKey) {
        return { type: 'TOGGLE_OTTAVA_RANGE', ottavaType: '8va' };
      }
      if (key === '9' || ((key === '8' || key === '•') && shiftKey)) {
        return { type: 'TOGGLE_OTTAVA_RANGE', ottavaType: '8vb' };
      }
    }

    // Accidentals: 7=natural, 8=flat, 9=sharp (toggle on and off)
    if (!altKey) {
      if (key === '7') return { entryUpdate: { accidental: entry.accidental === 'natural' ? undefined : 'natural' } };
      if (key === '8') return { entryUpdate: { accidental: entry.accidental === 'flat' ? undefined : 'flat' } };
      if (key === '9') return { entryUpdate: { accidental: entry.accidental === 'sharp' ? undefined : 'sharp' } };
    }


    // Articulations & Slurs
    if (shiftKey && (key === '/' || key === '?')) return { type: 'CYCLE_SLUR_DIRECTION' };
    if (key === 'v' || key === 'V') return { type: 'CYCLE_SLUR_DIRECTION' };
    if (key === '/') return { type: 'TOGGLE_SLUR_RANGE' };
    if (key === ';') return { type: 'TOGGLE_NOTE_ATTRIBUTE', attribute: 'tieOut' };
    if (key === ',') return { type: 'TOGGLE_NOTE_EXPRESSION', expression: 'staccato' };
    if (key === '_' || (shiftKey && key === '-')) return { type: 'TOGGLE_NOTE_ATTRIBUTE', attribute: 'tenuto' };
    if (key === 'g' || key === 'G') return { type: 'TOGGLE_GLISSANDO_RANGE' };


    // Structural & Expression Dialog Shortcuts
    if (altKey && (key === 't' || key === 'T')) return { modal: 'tempo' };
    if (key === 'c' || key === 'C') return { modal: 'clef' };
    if (key === 'k' || key === 'K') return { modal: 'key' };
    // Time Signature modal: Shift + T (and capital T without Shift / CapsLock)
    if ((key === 'T' || (shiftKey && (key === 't' || key === 'T'))) && !altKey) return { modal: 'time' };
    // Text dialog: lowercase 't'
    if (key === 't' && !shiftKey && !altKey) return { modal: 'text' };
    if (key === 'l' || key === 'L') return { modal: 'lyrics' };
    if (key === 'r' || key === 'R') return { modal: 'repeat' };
    if (key === 'f' || key === 'F') return { modal: 'flow' };
    if (shiftKey && (key === 'x' || key === 'X')) return { type: 'CYCLE_NOTEHEAD' };
    if (!shiftKey && (key === 'x' || key === 'X')) return { modal: 'expression' };
    if (shiftKey && (key === 'e' || key === 'E')) return { modal: 'expression' };

    // Navigation Shortcuts
    if (key === 'Home') return { type: 'SET_CURSOR_INDEX', index: 0 };
    if (key === 'End') return { type: 'SET_CURSOR_INDEX', index: Infinity };

    // Stem Direction toggle ('d' / 'D' or Shift + Arrow keys)
    if (key === 'd' || key === 'D') return { type: 'TOGGLE_STEM_DIRECTION' };
    if (shiftKey && (key === 'ArrowUp' || key === 'ArrowDown')) {
      return { type: 'TOGGLE_STEM_DIRECTION' };
    }

    // Beam toggle ('b' / 'B')
    if (key === 'b' || key === 'B') return { type: 'TOGGLE_BEAM' };

    // Tab: Insert standard single bar line
    if (key === 'Tab') {
      return {
        type: 'INSERT_ELEMENT',
        element: {
          id: `bar-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          type: 'bar',
          barType: 'single',
        },
      };
    }

    // Space: Insert rest
    if (key === ' ') {
      const tupletCfg = entry.activeTuplet
        ? {
            actual: entry.activeTuplet.actual,
            normal: entry.activeTuplet.normal,
            groupId: entry.activeTuplet.groupId,
            ...(entry.activeTuplet.bracket !== undefined ? { bracket: entry.activeTuplet.bracket } : {}),
            ...(entry.activeTuplet.displayMode !== undefined ? { displayMode: entry.activeTuplet.displayMode } : {}),
            ...(entry.activeTuplet.placement !== undefined ? { placement: entry.activeTuplet.placement } : {}),
          }
        : undefined;
      return {
        type: 'INSERT_ELEMENT',
        element: {
          id: `rest-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          type: 'rest',
          duration: entry.duration,
          dots: entry.dots,
          ...(tupletCfg ? { tuplet: tupletCfg } : {}),
        },
      };
    }

    // Deletions
    if (key === 'Backspace') return { type: 'DELETE_PRECEDING' };
    if (key === 'Delete') return { type: 'DELETE_FOLLOWING' };
  }

  // Enter: Insert note / Ctrl+Enter: Add chord note
  if (key === 'Enter') {
    if (isCtrl) {
      return {
        type: 'ADD_CHORD_PITCH',
        pitch: {
          diatonicOffset: entry.pitchOffset,
          accidental: entry.accidental,
          ...(entry.notehead ? { notehead: entry.notehead } : {}),
        },
      };
    }
    const tupletCfg = entry.activeTuplet
      ? {
          actual: entry.activeTuplet.actual,
          normal: entry.activeTuplet.normal,
          groupId: entry.activeTuplet.groupId,
          ...(entry.activeTuplet.bracket !== undefined ? { bracket: entry.activeTuplet.bracket } : {}),
          ...(entry.activeTuplet.displayMode !== undefined ? { displayMode: entry.activeTuplet.displayMode } : {}),
          ...(entry.activeTuplet.placement !== undefined ? { placement: entry.activeTuplet.placement } : {}),
        }
      : undefined;
    return {
      type: 'INSERT_ELEMENT',
      element: {
        id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        type: 'note',
        duration: entry.duration,
        dots: entry.dots,
        pitches: [{ diatonicOffset: entry.pitchOffset, accidental: entry.accidental }],
        stemDirection: 'auto',
        notehead: entry.notehead,
        tieOut: entry.tieOut,
        slurOut: entry.slurOut,
        glissandoOut: entry.glissandoOut,
        staccato: entry.staccato ? true : undefined,
        ...(tupletCfg ? { tuplet: tupletCfg } : {}),
      },
    };
  }

  // Undo / Redo
  if (isCtrl && (key === 'z' || key === 'Z')) {
    return shiftKey ? { type: 'REDO' } : { type: 'UNDO' };
  }
  if (isCtrl && (key === 'y' || key === 'Y')) {
    return { type: 'REDO' };
  }

  // Clipboard shortcuts
  if (isCtrl && (key === 'c' || key === 'C')) {
    return { type: 'COPY_SELECTION' };
  }
  if (isCtrl && (key === 'x' || key === 'X')) {
    return { type: 'CUT_SELECTION' };
  }
  if (isCtrl && (key === 'v' || key === 'V')) {
    return { type: 'PASTE_CLIPBOARD' };
  }

  return null;
}

export function handleKeyDown(
  e: KeyboardEvent,
  state: ScoreState,
  dispatch: React.Dispatch<ScoreAction> | ((action: ScoreAction) => void),
  entryState: EntryState,
  setEntryState: React.Dispatch<React.SetStateAction<EntryState>> | ((update: React.SetStateAction<EntryState>) => void),
  isModalOpen: boolean,
  onPlayToggle?: (() => void) | ShortcutCallbacks,
  dialogCallbacks?: ShortcutCallbacks
): void {
  // Strictly suspend notation shortcuts when typing in form fields or modals
  const target = e.target as HTMLElement | null;
  if (
    isModalOpen ||
    target?.tagName === 'INPUT' ||
    target?.tagName === 'TEXTAREA' ||
    target?.tagName === 'SELECT' ||
    Boolean(target?.isContentEditable)
  ) {
    return;
  }

  const playToggleFn =
    typeof onPlayToggle === 'function' ? onPlayToggle : onPlayToggle?.onPlayToggle;
  const openClefFn =
    dialogCallbacks?.onOpenClef ||
    (typeof onPlayToggle === 'object' ? onPlayToggle?.onOpenClef : undefined);
  const openKeyFn =
    dialogCallbacks?.onOpenKey ||
    (typeof onPlayToggle === 'object' ? onPlayToggle?.onOpenKey : undefined);
  const openTimeFn =
    dialogCallbacks?.onOpenTime ||
    (typeof onPlayToggle === 'object' ? onPlayToggle?.onOpenTime : undefined);
  const openRepeatFn =
    dialogCallbacks?.onOpenRepeat ||
    (typeof onPlayToggle === 'object' ? onPlayToggle?.onOpenRepeat : undefined);
  const openFlowFn =
    dialogCallbacks?.onOpenFlow ||
    (typeof onPlayToggle === 'object' ? onPlayToggle?.onOpenFlow : undefined);
  const openTextFn =
    dialogCallbacks?.onOpenText ||
    (typeof onPlayToggle === 'object' ? onPlayToggle?.onOpenText : undefined);
  const openExpressionFn =
    dialogCallbacks?.onOpenExpression ||
    (typeof onPlayToggle === 'object' ? onPlayToggle?.onOpenExpression : undefined);
  const openTempoFn =
    dialogCallbacks?.onOpenTempo ||
    (typeof onPlayToggle === 'object' ? onPlayToggle?.onOpenTempo : undefined);
  const openPageSetupFn =
    dialogCallbacks?.onOpenPageSetup ||
    (typeof onPlayToggle === 'object' ? onPlayToggle?.onOpenPageSetup : undefined);
  const openLyricsFn =
    dialogCallbacks?.onOpenLyrics ||
    (typeof onPlayToggle === 'object' ? onPlayToggle?.onOpenLyrics : undefined);

  const isCtrl = e.ctrlKey || e.metaKey;

  // Direct Tempo Shortcut: Alt / Option + T
  if (e.altKey && (e.key === 't' || e.key === 'T')) {
    e.preventDefault();
    openTempoFn?.();
    return;
  }

  // Ottava Shortcuts: Alt + 8 (8va) / Alt + 9 or Alt + Shift + 8 (8vb)
  // Fingering Shortcuts: Alt + 0..5 (toggle fingering 0-5 on note or selection)
  if (e.altKey && !isCtrl) {
    if (!e.shiftKey) {
      const fingerFromCode =
        e.code === 'Digit0' ? '0' :
        e.code === 'Digit1' ? '1' :
        e.code === 'Digit2' ? '2' :
        e.code === 'Digit3' ? '3' :
        e.code === 'Digit4' ? '4' :
        e.code === 'Digit5' ? '5' :
        ['0', '1', '2', '3', '4', '5'].includes(e.key) ? e.key : null;
      if (fingerFromCode !== null) {
        e.preventDefault();
        if (state.selectedRange && state.selectedRange.startIndex !== state.selectedRange.endIndex) {
          dispatch({ type: 'BATCH_SET_FINGERING', fingering: fingerFromCode, toggle: true });
        } else {
          dispatch({ type: 'SET_NOTE_FINGERING', fingering: fingerFromCode, toggle: true });
        }
        return;
      }
    }
    if ((e.key === '8' || e.key === '•' || e.code === 'Digit8') && !e.shiftKey) {
      e.preventDefault();
      dispatch({ type: 'TOGGLE_OTTAVA_RANGE', ottavaType: '8va' });
      return;
    }
    if (e.key === '9' || e.code === 'Digit9' || ((e.key === '8' || e.key === '•' || e.code === 'Digit8') && e.shiftKey)) {
      e.preventDefault();
      dispatch({ type: 'TOGGLE_OTTAVA_RANGE', ottavaType: '8vb' });
      return;
    }
  }

  // Triplet Shortcut: Shift + 3 (and Shift + # on international keyboards)
  if (e.shiftKey && (e.key === '3' || e.key === '#') && !isCtrl && !e.altKey) {
    e.preventDefault();
    dispatch({ type: 'BATCH_TOGGLE_TUPLET', actual: 3, normal: 2 });
    return;
  }

  // Quick Tuplet Shortcuts: Shift + 5 (5:4), Shift + 6 (6:4), Shift + 7 (7:4)
  if (e.shiftKey && !isCtrl && !e.altKey) {
    const quickTuplet =
      e.key === '5' || e.key === '%'
        ? { actual: 5, normal: 4 }
        : e.key === '6' || e.key === '^'
        ? { actual: 6, normal: 4 }
        : e.key === '7' || e.key === '&'
        ? { actual: 7, normal: 4 }
        : null;
    if (quickTuplet) {
      e.preventDefault();
      if (state.selectedRange) {
        dispatch({ type: 'BATCH_TOGGLE_TUPLET', actual: quickTuplet.actual, normal: quickTuplet.normal });
      } else {
        setEntryState((prev) => ({
          ...prev,
          activeTuplet:
            prev.activeTuplet && prev.activeTuplet.actual === quickTuplet.actual
              ? null
              : {
                  actual: quickTuplet.actual,
                  normal: quickTuplet.normal,
                  remaining: quickTuplet.actual,
                  groupId: `tup-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                },
        }));
      }
      return;
    }
  }

  // Time Signature Shortcut: Shift + T (and capital T)
  if ((e.key === 'T' || (e.shiftKey && (e.key === 't' || e.key === 'T'))) && !isCtrl && !e.altKey) {
    e.preventDefault();
    openTimeFn?.();
    return;
  }

  // Page Setup Shortcut: Ctrl/Cmd + Shift + P
  if (isCtrl && e.shiftKey && (e.key === 'p' || e.key === 'P')) {
    e.preventDefault();
    openPageSetupFn?.();
    return;
  }

  // Direct Text Category Shortcuts: Ctrl/Cmd + K (chord), Ctrl/Cmd + M (part)
  if (isCtrl && (e.key === 'k' || e.key === 'K')) {
    e.preventDefault();
    openTextFn?.('chord');
    return;
  }
  if (isCtrl && (e.key === 'm' || e.key === 'M')) {
    e.preventDefault();
    openTextFn?.('part');
    return;
  }

  if (e.key === 'F5' || e.key === 'F6') {
    e.preventDefault();
    playToggleFn?.();
    return;
  }

  // Shift + Arrow navigation for range selection
  if (e.shiftKey && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
    e.preventDefault();
    const currentStaff = state.present.staves[state.activeStaffIndex];
    const maxIdx = currentStaff ? currentStaff.elements.length : 0;
    const anchor = state.selectionAnchorIndex ?? state.cursorIndex;

    let nextCursor = e.key === 'ArrowRight' ? state.cursorIndex + 1 : state.cursorIndex - 1;
    nextCursor = Math.max(0, Math.min(maxIdx, nextCursor));

    // When Shift+Arrow steps across a zero-width chord/text/tempo overlay sitting above a note,
    // step past consecutive overlays so the note underneath is immediately included in the selection.
    if (currentStaff) {
      if (e.key === 'ArrowRight') {
        while (
          nextCursor < maxIdx &&
          (currentStaff.elements[nextCursor - 1]?.type === 'text' ||
            currentStaff.elements[nextCursor - 1]?.type === 'tempo')
        ) {
          nextCursor++;
        }
      } else {
        while (
          nextCursor > 0 &&
          (currentStaff.elements[nextCursor]?.type === 'text' ||
            currentStaff.elements[nextCursor]?.type === 'tempo')
        ) {
          nextCursor--;
        }
      }
    }

    if (nextCursor === anchor) {
      dispatch({ type: 'CLEAR_SELECTION' });
      dispatch({ type: 'SET_CURSOR_INDEX', index: nextCursor });
    } else {
      const start = Math.min(anchor, nextCursor);
      const end = Math.max(anchor, nextCursor);
      dispatch({
        type: 'SET_SELECTION_RANGE',
        range: { startIndex: start, endIndex: end },
        anchorIndex: anchor,
      });
      dispatch({ type: 'SET_CURSOR_INDEX', index: nextCursor });
    }
    return;
  }

  if (e.key === 'ArrowLeft') {
    e.preventDefault();
    dispatch({ type: 'CLEAR_SELECTION' });
    dispatch({ type: 'SET_CURSOR_INDEX', index: state.cursorIndex - 1 });
    return;
  }

  if (e.key === 'ArrowRight') {
    e.preventDefault();
    dispatch({ type: 'CLEAR_SELECTION' });
    dispatch({ type: 'SET_CURSOR_INDEX', index: state.cursorIndex + 1 });
    return;
  }

  if (e.key === 'ArrowUp') {
    e.preventDefault();
    if (e.shiftKey) {
      dispatch({ type: 'TOGGLE_STEM_DIRECTION' });
    } else if (isCtrl) {
      dispatch({ type: 'SET_ACTIVE_STAFF', index: state.activeStaffIndex - 1 });
    } else if (state.selectedRange) {
      dispatch({ type: 'BATCH_TRANSPOSE', delta: 1 });
    } else {
      setEntryState((prev) => ({ ...prev, pitchOffset: Math.min(14, prev.pitchOffset + 1) }));
    }
    return;
  }

  if (e.key === 'ArrowDown') {
    e.preventDefault();
    if (e.shiftKey) {
      dispatch({ type: 'TOGGLE_STEM_DIRECTION' });
    } else if (isCtrl) {
      dispatch({ type: 'SET_ACTIVE_STAFF', index: state.activeStaffIndex + 1 });
    } else if (state.selectedRange) {
      dispatch({ type: 'BATCH_TRANSPOSE', delta: -1 });
    } else {
      setEntryState((prev) => ({ ...prev, pitchOffset: Math.max(-14, prev.pitchOffset - 1) }));
    }
    return;
  }

  if (e.key === 'Home') {
    e.preventDefault();
    dispatch({ type: 'CLEAR_SELECTION' });
    dispatch({ type: 'SET_CURSOR_INDEX', index: 0 });
    return;
  }

  if (e.key === 'End') {
    e.preventDefault();
    dispatch({ type: 'CLEAR_SELECTION' });
    const currentStaff = state.present.staves[state.activeStaffIndex];
    dispatch({ type: 'SET_CURSOR_INDEX', index: currentStaff ? currentStaff.elements.length : 0 });
    return;
  }

  // Batch actions when selection is active
  if (state.selectedRange) {
    if (!isCtrl) {
      // Duration keys: 1-6
      if (e.key === '1') {
        e.preventDefault();
        dispatch({ type: 'BATCH_SET_DURATION', duration: 1 });
        return;
      }
      if (e.key === '2') {
        e.preventDefault();
        dispatch({ type: 'BATCH_SET_DURATION', duration: 2 });
        return;
      }
      if (e.key === '3' && !e.shiftKey) {
        e.preventDefault();
        dispatch({ type: 'BATCH_SET_DURATION', duration: 4 });
        return;
      }
      if (e.key === '4') {
        e.preventDefault();
        dispatch({ type: 'BATCH_SET_DURATION', duration: 8 });
        return;
      }
      if (e.key === '5') {
        e.preventDefault();
        dispatch({ type: 'BATCH_SET_DURATION', duration: 16 });
        return;
      }
      if (e.key === '6') {
        e.preventDefault();
        dispatch({ type: 'BATCH_SET_DURATION', duration: 32 });
        return;
      }

      // Accidentals: 7=natural, 8=flat, 9=sharp
      if (e.key === '7') {
        e.preventDefault();
        dispatch({ type: 'BATCH_SET_ACCIDENTAL', accidental: 'natural' });
        return;
      }
      if (e.key === '8') {
        e.preventDefault();
        dispatch({ type: 'BATCH_SET_ACCIDENTAL', accidental: 'flat' });
        return;
      }
      if (e.key === '9') {
        e.preventDefault();
        dispatch({ type: 'BATCH_SET_ACCIDENTAL', accidental: 'sharp' });
        return;
      }

      // Dot: .
      if (e.key === '.') {
        e.preventDefault();
        dispatch({ type: 'BATCH_TOGGLE_DOT' });
        return;
      }

      // Space: Convert to rest
      if (e.key === ' ') {
        e.preventDefault();
        dispatch({ type: 'BATCH_CONVERT_TO_REST' });
        return;
      }

      // Enter: Convert to note with current pitchOffset
      if (e.key === 'Enter') {
        e.preventDefault();
        dispatch({ type: 'BATCH_CONVERT_TO_NOTE', pitchOffset: entryState.pitchOffset });
        return;
      }

      // Deletions: Backspace / Delete
      if (e.key === 'Backspace' || e.key === 'Delete') {
        e.preventDefault();
        dispatch({ type: 'BATCH_DELETE' });
        return;
      }

      // Slurs: / and v / Shift + /
      if (e.key === '/') {
        if (e.shiftKey) {
          e.preventDefault();
          dispatch({ type: 'CYCLE_SLUR_DIRECTION' });
          return;
        }
        e.preventDefault();
        dispatch({ type: 'TOGGLE_SLUR_RANGE' });
        return;
      }
      if (e.key === '?' && e.shiftKey) {
        e.preventDefault();
        dispatch({ type: 'CYCLE_SLUR_DIRECTION' });
        return;
      }
      if (e.key === 'v' || e.key === 'V') {
        e.preventDefault();
        dispatch({ type: 'CYCLE_SLUR_DIRECTION' });
        return;
      }
      if (e.key === ';') {
        e.preventDefault();
        dispatch({ type: 'BATCH_TOGGLE_ATTRIBUTE', attribute: 'tieOut' });
        return;
      }

      // Hairpins: < (crescendo) and > (decrescendo)
      if (e.key === '<' || (e.shiftKey && e.key === ',')) {
        e.preventDefault();
        dispatch({ type: 'TOGGLE_HAIRPIN_RANGE', hairpinType: 'crescendo' });
        return;
      }
      if (e.key === '>' || (e.shiftKey && e.key === '.')) {
        e.preventDefault();
        dispatch({ type: 'TOGGLE_HAIRPIN_RANGE', hairpinType: 'decrescendo' });
        return;
      }

      if (e.key === ',' && !e.shiftKey) {
        e.preventDefault();
        dispatch({ type: 'BATCH_TOGGLE_NOTE_EXPRESSION', expression: 'staccato' });
        return;
      }
      if (e.key === '_' || (e.shiftKey && e.key === '-')) {
        e.preventDefault();
        dispatch({ type: 'BATCH_TOGGLE_ATTRIBUTE', attribute: 'tenuto' });
        return;
      }

      // Stem Direction: 'd' / 'D'
      if (e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        dispatch({ type: 'BATCH_CYCLE_STEM_DIRECTION' });
        return;
      }

      // Beam: 'b' / 'B'
      if (e.key === 'b' || e.key === 'B') {
        e.preventDefault();
        dispatch({ type: 'BATCH_TOGGLE_BEAM' });
        return;
      }

      // Notehead: Shift + X
      if (e.shiftKey && (e.key === 'x' || e.key === 'X')) {
        e.preventDefault();
        dispatch({ type: 'BATCH_CYCLE_NOTEHEAD' });
        return;
      }
    }
  }

  if (e.key === 'PageUp') {
    e.preventDefault();
    const currentStaff = state.present.staves[state.activeStaffIndex];
    if (!currentStaff) return;
    let targetIdx = 0;
    for (let i = state.cursorIndex - 1; i >= 0; i--) {
      if (currentStaff.elements[i].type === 'bar') {
        targetIdx = i;
        break;
      }
    }
    dispatch({ type: 'SET_CURSOR_INDEX', index: targetIdx });
    return;
  }

  if (e.key === 'PageDown') {
    e.preventDefault();
    const currentStaff = state.present.staves[state.activeStaffIndex];
    if (!currentStaff) return;
    let targetIdx = currentStaff.elements.length;
    for (let i = state.cursorIndex + 1; i < currentStaff.elements.length; i++) {
      if (currentStaff.elements[i].type === 'bar') {
        targetIdx = i;
        break;
      }
    }
    dispatch({ type: 'SET_CURSOR_INDEX', index: targetIdx });
    return;
  }

  const mapped = mapKeyToScoreAction(e.key, e.ctrlKey, e.shiftKey, entryState, e.metaKey, e.altKey);
  if (mapped) {
    e.preventDefault();
    if ('entryUpdate' in mapped) {
      setEntryState((prev) => ({ ...prev, ...mapped.entryUpdate }));
    } else if ('modal' in mapped) {
      if (mapped.modal === 'clef') openClefFn?.();
      if (mapped.modal === 'key') openKeyFn?.();
      if (mapped.modal === 'time') openTimeFn?.();
      if (mapped.modal === 'repeat') openRepeatFn?.();
      if (mapped.modal === 'flow') openFlowFn?.();
      if (mapped.modal === 'text') openTextFn?.(undefined);
      if (mapped.modal === 'expression') openExpressionFn?.();
      if (mapped.modal === 'lyrics') {
        const staff = state.present.staves[state.activeStaffIndex];
        if (staff) {
          // If a note is selected or at cursor, trigger inline lyric input
          let targetNote: NoteElement | undefined;
          if (state.selectedRange) {
            const selIdx = Math.min(state.selectedRange.startIndex, state.selectedRange.endIndex);
            const elem = staff.elements[selIdx];
            if (elem && elem.type === 'note') targetNote = elem;
          }
          if (!targetNote && state.cursorIndex < staff.elements.length) {
            const elem = staff.elements[state.cursorIndex];
            if (elem && elem.type === 'note') targetNote = elem;
          }
          if (!targetNote && state.cursorIndex > 0) {
            const elem = staff.elements[state.cursorIndex - 1];
            if (elem && elem.type === 'note') targetNote = elem;
          }

          if (targetNote) {
            dispatch({
              type: 'SET_ACTIVE_LYRIC_INPUT',
              input: {
                staffIndex: state.activeStaffIndex,
                noteId: targetNote.id,
                verseIndex: 0,
              },
            });
            return;
          }
        }
        openLyricsFn?.();
      }
    } else {
      if (mapped.type === 'TOGGLE_NOTE_ATTRIBUTE') {
        if (mapped.attribute === 'slurOut') {
          setEntryState((prev) => ({ ...prev, slurOut: !prev.slurOut }));
        } else if (mapped.attribute === 'tieOut') {
          setEntryState((prev) => ({ ...prev, tieOut: !prev.tieOut }));
        } else if (mapped.attribute === 'glissandoOut') {
          setEntryState((prev) => ({ ...prev, glissandoOut: !prev.glissandoOut }));
        }
      } else if (mapped.type === 'TOGGLE_SLUR_RANGE') {
        setEntryState((prev) => ({ ...prev, slurOut: !prev.slurOut }));
      } else if (mapped.type === 'TOGGLE_GLISSANDO_RANGE') {
        setEntryState((prev) => ({ ...prev, glissandoOut: !prev.glissandoOut }));
      } else if (mapped.type === 'TOGGLE_NOTE_EXPRESSION' && mapped.expression === 'staccato') {
        setEntryState((prev) => ({ ...prev, staccato: !prev.staccato }));
      } else if (mapped.type === 'INSERT_ELEMENT' && mapped.element.type === 'note') {

        const staff = state.present.staves[state.activeStaffIndex];
        const context = getStaffContextAt(staff, state.cursorIndex);
        const ottavaShift = getOttavaShiftAt(staff, state.cursorIndex);
        const pitch = mapped.element.pitches[0];
        if (pitch) {
          if (ottavaShift !== 0 || mapped.element.notehead) {
            playPitchAudition(
              pitch.diatonicOffset,
              context.clef,
              pitch.accidental,
              context.keyAccidentalsCount,
              context.instrument,
              0.3,
              1.0,
              ottavaShift,
              mapped.element.notehead
            );
          } else {
            playPitchAudition(
              pitch.diatonicOffset,
              context.clef,
              pitch.accidental,
              context.keyAccidentalsCount,
              context.instrument,
              0.3
            );
          }
        }
        // Both Dot and Staccato reset to none after entering note; decrement active live tuplet
        setEntryState((prev) => {
          const nextTuplet = prev.activeTuplet
            ? prev.activeTuplet.remaining > 1
              ? { ...prev.activeTuplet, remaining: prev.activeTuplet.remaining - 1 }
              : null
            : prev.activeTuplet;
          return { ...prev, dots: 0, staccato: false, activeTuplet: nextTuplet };
        });
      } else if (mapped.type === 'INSERT_ELEMENT' && mapped.element.type === 'rest') {
        setEntryState((prev) => {
          const nextTuplet = prev.activeTuplet
            ? prev.activeTuplet.remaining > 1
              ? { ...prev.activeTuplet, remaining: prev.activeTuplet.remaining - 1 }
              : null
            : prev.activeTuplet;
          return { ...prev, dots: 0, staccato: false, activeTuplet: nextTuplet };
        });
      } else if (mapped.type === 'ADD_CHORD_PITCH') {
        const staff = state.present.staves[state.activeStaffIndex];
        const context = getStaffContextAt(staff, state.cursorIndex);
        const ottavaShift = getOttavaShiftAt(staff, state.cursorIndex);
        if (ottavaShift !== 0 || entryState.notehead) {
          playPitchAudition(
            mapped.pitch.diatonicOffset,
            context.clef,
            mapped.pitch.accidental,
            context.keyAccidentalsCount,
            context.instrument,
            0.3,
            1.0,
            ottavaShift,
            entryState.notehead
          );
        } else {
          playPitchAudition(
            mapped.pitch.diatonicOffset,
            context.clef,
            mapped.pitch.accidental,
            context.keyAccidentalsCount,
            context.instrument,
            0.3
          );
        }
      }
      if (mapped.type === 'PASTE_CLIPBOARD') {
        const freshLocal = readSharedClipboard();
        if (freshLocal && freshLocal.length > 0) {
          dispatch({ type: 'PASTE_CLIPBOARD', elements: freshLocal });
          return;
        }
        dispatch(mapped);
        if (!state.clipboard || state.clipboard.length === 0) {
          readSystemClipboardElements().then((sysElems) => {
            if (sysElems && sysElems.length > 0) {
              dispatch({ type: 'PASTE_CLIPBOARD', elements: sysElems });
            }
          });
        }
        return;
      }
      dispatch(mapped);
    }
  }
}

export interface KeyboardShortcutProps extends ShortcutCallbacks {
  state: ScoreState;
  dispatch: React.Dispatch<ScoreAction> | ((action: ScoreAction) => void);
  entryState: EntryState;
  setEntryState: React.Dispatch<React.SetStateAction<EntryState>> | ((update: React.SetStateAction<EntryState>) => void);
  isModalOpen: boolean;
}

export function useKeyboardShortcuts(props: KeyboardShortcutProps): void;
export function useKeyboardShortcuts(
  state: ScoreState,
  dispatch: React.Dispatch<ScoreAction>,
  entryState: EntryState,
  setEntryState: React.Dispatch<React.SetStateAction<EntryState>>,
  isModalOpen: boolean,
  onPlayToggle?: (() => void) | ShortcutCallbacks,
  dialogCallbacks?: ShortcutCallbacks
): void;
export function useKeyboardShortcuts(
  stateOrProps: ScoreState | KeyboardShortcutProps,
  dispatch?: React.Dispatch<ScoreAction>,
  entryState?: EntryState,
  setEntryState?: React.Dispatch<React.SetStateAction<EntryState>>,
  isModalOpen?: boolean,
  onPlayToggle?: (() => void) | ShortcutCallbacks,
  dialogCallbacks?: ShortcutCallbacks
): void {
  const isPropsObject =
    stateOrProps &&
    typeof stateOrProps === 'object' &&
    'state' in stateOrProps &&
    'dispatch' in stateOrProps;

  const actualState = isPropsObject ? stateOrProps.state : (stateOrProps as ScoreState);
  const actualDispatch = isPropsObject ? stateOrProps.dispatch : dispatch!;
  const actualEntryState = isPropsObject ? stateOrProps.entryState : entryState!;
  const actualSetEntryState = isPropsObject ? stateOrProps.setEntryState : setEntryState!;
  const actualIsModalOpen = isPropsObject ? stateOrProps.isModalOpen : (isModalOpen ?? false);
  const actualOnPlayToggle = isPropsObject ? stateOrProps.onPlayToggle : onPlayToggle;
  const actualDialogCallbacks: ShortcutCallbacks | undefined = isPropsObject
    ? stateOrProps
    : dialogCallbacks;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      handleKeyDown(
        e,
        actualState,
        actualDispatch,
        actualEntryState,
        actualSetEntryState,
        actualIsModalOpen,
        actualOnPlayToggle,
        actualDialogCallbacks
      );
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    actualState,
    actualDispatch,
    actualEntryState,
    actualSetEntryState,
    actualIsModalOpen,
    actualOnPlayToggle,
    actualDialogCallbacks,
  ]);
}
