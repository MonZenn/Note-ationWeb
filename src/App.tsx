import React, { useState, useReducer, useRef, useEffect } from 'react';
import { scoreReducer, createInitialScoreState } from './state/scoreStore';
import { HeaderBar, DeviceMode } from './components/navigation/HeaderBar';
import { NotePalette } from './components/navigation/NotePalette';
import { RibbonCanvas } from './components/notation/RibbonCanvas';
import { PaginatedCanvas } from './components/notation/PaginatedCanvas';
import { ScoreInfoModal } from './components/modals/ScoreInfoModal';
import { ShortcutsCheatSheet } from './components/modals/ShortcutsCheatSheet';
import { PageSetupModal } from './components/modals/PageSetupModal';
import { LyricsDrawer } from './components/modals/LyricsDrawer';
import { StaffManagerModal } from './components/modals/StaffManagerModal';
import { ClefDialog } from './components/modals/ClefDialog';
import { KeyDialog } from './components/modals/KeyDialog';
import { TimeDialog } from './components/modals/TimeDialog';
import { RepeatDialog } from './components/modals/RepeatDialog';
import { FlowDialog } from './components/modals/FlowDialog';
import { TextDialog } from './components/modals/TextDialog';
import { ExpressionDialog } from './components/modals/ExpressionDialog';
import { TempoDialog } from './components/modals/TempoDialog';
import { TupletDialog } from './components/modals/TupletDialog';
import { InkCalibrationModal } from './components/modals/InkCalibrationModal';
import { ExportModal } from './components/modals/ExportModal';
import { TextCategory, TextElement, TempoElement, KeySignatureElement, BarType, NoteElement } from './types/score';
import { useKeyboardShortcuts, EntryState } from './hooks/useKeyboardShortcuts';
import { ScorePlaybackScheduler } from './engine/audio/playback';
import { playPitchAudition, unlockAudioContext, preloadInstruments } from './engine/audio/synth';
import { getStaffContextAt } from './utils/pitchUtils';
import { getMeasureIndexAtCursor } from './engine/layout/measureUtils';
import { getActiveKeyAndClefAtMeasure } from './engine/layout/geometry';
import { downloadScoreFile, deserializeScore } from './engine/persistence/fileIo';
import {
  CLIPBOARD_STORAGE_KEY,
  parseClipboardElements,
  readSharedClipboard,
  readSystemClipboardElements,
  writeSharedClipboard,
} from './engine/persistence/clipboardIo';
import {
  RecognizedInkAction,
  actionToCalibrationSymbolId,
} from './engine/ink/musicInkRecognizer';
import { loadHomusCnnModel } from './engine/ink/homusCnn';
import {
  CALIBRATION_SYMBOLS,
  addUserInkSample,
  getTrainedSymbolCounts,
  hasDismissedCalibration,
  loadUserInkProfile,
} from './engine/ink/userInkProfile';

const playbackScheduler = new ScorePlaybackScheduler();

function detectInitialDeviceMode(): DeviceMode {
  if (typeof window === 'undefined') return 'web';
  try {
    const saved = window.localStorage?.getItem('noteation-device-mode');
    if (saved === 'mobile' || saved === 'web') return saved;
  } catch {
    // Ignore storage errors
  }
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const isTouchDevice =
    (typeof navigator !== 'undefined' && (navigator.maxTouchPoints || 0) > 1) ||
    /iPad|iPhone|iPod|Android/i.test(ua);
  return isTouchDevice ? 'mobile' : 'web';
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export default function App() {
  const [state, dispatch] = useReducer(scoreReducer, undefined, () => createInitialScoreState());

  const [entryState, setEntryState] = useState<EntryState>({
    duration: 4,
    accidental: undefined,
    dots: 0,
    pitchOffset: 0,
    staccato: false,
  });


  const [viewMode, setViewMode] = useState<'ribbon' | 'page'>('ribbon');
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playFromMeasure, setPlayFromMeasure] = useState<number | 'auto'>('auto');
  const [playbackCursor, setPlaybackCursor] = useState<{ staffIndex: number; elementIndex: number } | null>(null);
  const [isInfoOpen, setIsInfoOpen] = useState<boolean>(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState<boolean>(false);
  const [isLyricsOpen, setIsLyricsOpen] = useState<boolean>(false);
  const appliedLyricsBatchRef = useRef<boolean>(false);
  const [isStaffManagerOpen, setIsStaffManagerOpen] = useState<boolean>(false);
  const [isClefOpen, setIsClefOpen] = useState<boolean>(false);
  const [isKeyOpen, setIsKeyOpen] = useState<boolean>(false);
  const [isTimeOpen, setIsTimeOpen] = useState<boolean>(false);
  const [isRepeatOpen, setIsRepeatOpen] = useState<boolean>(false);
  const [isFlowOpen, setIsFlowOpen] = useState<boolean>(false);
  const [isExpressionOpen, setIsExpressionOpen] = useState<boolean>(false);
  const [isPageSetupOpen, setIsPageSetupOpen] = useState<boolean>(false);
  const [isExportOpen, setIsExportOpen] = useState<boolean>(false);
  const ribbonContainerRef = useRef<HTMLDivElement | null>(null);
  const pagesContainerRef = useRef<HTMLDivElement | null>(null);
  const offscreenRibbonRef = useRef<HTMLDivElement | null>(null);
  const offscreenPagesRef = useRef<HTMLDivElement | null>(null);
  const [isTupletOpen, setIsTupletOpen] = useState<boolean>(false);
  const [isLyricToolActive, setIsLyricToolActive] = useState<boolean>(false);
  const [deviceMode, setDeviceMode] = useState<DeviceMode>(() => detectInitialDeviceMode());
  const [drawMode, setDrawMode] = useState<boolean>(() => detectInitialDeviceMode() === 'mobile');
  const [drawTool, setDrawTool] = useState<'ink' | 'pan' | 'lasso' | 'move'>('ink');
  const [stylusOnly, setStylusOnly] = useState<boolean>(false);
  const [showDrawGuide, setShowDrawGuide] = useState<boolean>(false);
  const [isCalibrationOpen, setIsCalibrationOpen] = useState<boolean>(false);
  const [trainedSymbolsCount, setTrainedSymbolsCount] = useState<number>(() => {
    const counts = getTrainedSymbolCounts(loadUserInkProfile());
    return CALIBRATION_SYMBOLS.filter((s) => (counts[s.id] ?? 0) > 0).length;
  });
  const [isInkAiReady, setIsInkAiReady] = useState<boolean>(false);
  const [inkToast, setInkToast] = useState<{
    label: string;
    isError?: boolean;
    staffIndex?: number;
    alternatives?: RecognizedInkAction[];
    rawStrokes?: import('./engine/ink/musicInkRecognizer').InkStroke[];
  } | null>(null);
  const inkToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalonePwa, setIsStandalonePwa] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const navStandalone = (navigator as unknown as { standalone?: boolean }).standalone === true;
    const mediaStandalone = typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches;
    return navStandalone || mediaStandalone;
  });

  // Cross-tab clipboard synchronization via localStorage + system clipboard
  const skipClipboardBroadcastRef = useRef<boolean>(true);
  useEffect(() => {
    const syncFromShared = (elements: ReturnType<typeof readSharedClipboard>) => {
      if (elements && elements.length > 0) {
        skipClipboardBroadcastRef.current = true;
        dispatch({ type: 'SET_CLIPBOARD', elements });
      }
    };

    syncFromShared(readSharedClipboard());

    const handleStorage = (e: StorageEvent) => {
      if (e.key === CLIPBOARD_STORAGE_KEY) {
        syncFromShared(parseClipboardElements(e.newValue));
      }
    };
    const handleFocus = () => {
      syncFromShared(readSharedClipboard());
    };
    window.addEventListener('storage', handleStorage);
    window.addEventListener('focus', handleFocus);
    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('focus', handleFocus);
    };
  }, []);

  useEffect(() => {
    if (skipClipboardBroadcastRef.current) {
      skipClipboardBroadcastRef.current = false;
      return;
    }
    if (state.clipboard && state.clipboard.length > 0) {
      writeSharedClipboard(state.clipboard);
    }
  }, [state.clipboard]);

  const handlePasteClipboard = () => {
    const freshLocal = readSharedClipboard();
    if (freshLocal && freshLocal.length > 0) {
      dispatch({ type: 'PASTE_CLIPBOARD', elements: freshLocal });
      return;
    }
    if (state.clipboard && state.clipboard.length > 0) {
      dispatch({ type: 'PASTE_CLIPBOARD' });
      return;
    }
    readSystemClipboardElements().then((sysElems) => {
      if (sysElems && sysElems.length > 0) {
        dispatch({ type: 'PASTE_CLIPBOARD', elements: sysElems });
      }
    });
  };

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setIsStandalonePwa(true);
      setDeferredInstallPrompt(null);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  useEffect(() => {
    if (!drawMode && deviceMode !== 'mobile') return;
    let cancelled = false;
    loadHomusCnnModel().then((model) => {
      if (!cancelled && model) setIsInkAiReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [drawMode, deviceMode]);

  // First-time handwriting calibration onboarding when entering Draw Mode on iPad/touch
  const hasAutoPromptedCalibrationRef = useRef<boolean>(false);
  useEffect(() => {
    if (!drawMode || deviceMode !== 'mobile') return;
    if (hasAutoPromptedCalibrationRef.current) return;
    hasAutoPromptedCalibrationRef.current = true;
    const profile = loadUserInkProfile();
    if (profile.samples.length === 0 && !hasDismissedCalibration()) {
      setIsCalibrationOpen(true);
    }
  }, [drawMode, deviceMode]);

  const showInkFeedback = (
    label: string,
    isError = false,
    meta?: {
      staffIndex?: number;
      alternatives?: RecognizedInkAction[];
      rawStrokes?: import('./engine/ink/musicInkRecognizer').InkStroke[];
    }
  ) => {
    setInkToast({
      label,
      isError,
      staffIndex: meta?.staffIndex,
      alternatives: meta?.alternatives,
      rawStrokes: meta?.rawStrokes,
    });
    if (inkToastTimerRef.current) clearTimeout(inkToastTimerRef.current);
    inkToastTimerRef.current = setTimeout(() => setInkToast(null), meta?.alternatives?.length ? 5500 : 2800);
  };

  const handleToggleDeviceMode = () => {
    setDeviceMode((prev) => {
      const next: DeviceMode = prev === 'web' ? 'mobile' : 'web';
      try {
        window.localStorage?.setItem('noteation-device-mode', next);
      } catch {
        // Ignore storage errors
      }
      if (next === 'mobile') {
        setDrawMode(true);
      }
      return next;
    });
  };

  const handleInstallPwa = async () => {
    if (!deferredInstallPrompt) return;
    await deferredInstallPrompt.prompt();
    const choice = await deferredInstallPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setIsStandalonePwa(true);
    }
    setDeferredInstallPrompt(null);
  };

  const handleInkRecognized = (staffIndex: number, action: RecognizedInkAction) => {
    const staff = state.present.staves[staffIndex];
    if (!staff) return;

    dispatch({ type: 'SET_ACTIVE_STAFF', index: staffIndex });

    switch (action.kind) {
      case 'note': {
        const ctx = getStaffContextAt(staff, action.insertIndex);
        const allOffsets = [
          action.diatonicOffset,
          ...(action.extraDiatonicOffsets ?? []),
        ].sort((a, b) => a - b);

        if (action.chordTargetIndex !== undefined && allOffsets.length === 1) {
          dispatch({ type: 'SET_CURSOR_INDEX', index: action.chordTargetIndex + 1 });
          dispatch({
            type: 'ADD_CHORD_PITCH',
            pitch: {
              diatonicOffset: action.diatonicOffset,
              accidental: entryState.accidental,
              ...(entryState.notehead ? { notehead: entryState.notehead } : {}),
            },
          });
        } else {
          dispatch({ type: 'SET_CURSOR_INDEX', index: action.insertIndex });
          dispatch({
            type: 'INSERT_ELEMENT',
            element: {
              id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              type: 'note',
              duration: action.duration,
              dots: action.dots ?? 0,
              pitches: allOffsets.map((off) => ({
                diatonicOffset: off,
                accidental: entryState.accidental,
              })),
              stemDirection: 'auto',
              ...(entryState.notehead ? { notehead: entryState.notehead } : {}),
            },
          });
        }
        allOffsets.forEach((off) => {
          playPitchAudition(
            off,
            ctx.clef,
            entryState.accidental,
            ctx.keyAccidentalsCount,
            ctx.instrument,
            0.3,
            1.0,
            0,
            entryState.notehead
          );
        });
        showInkFeedback(action.label, false, {
          staffIndex,
          alternatives: action.alternatives,
          rawStrokes: action.rawStrokes,
        });
        break;
      }
      case 'rest': {
        dispatch({ type: 'SET_CURSOR_INDEX', index: action.insertIndex });
        dispatch({
          type: 'INSERT_ELEMENT',
          element: {
            id: `rest-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            type: 'rest',
            duration: action.duration,
            dots: action.dots ?? 0,
          },
        });
        showInkFeedback(action.label, false, { staffIndex, alternatives: action.alternatives });
        break;
      }
      case 'barline': {
        dispatch({ type: 'SET_CURSOR_INDEX', index: action.insertIndex });
        dispatch({
          type: 'INSERT_ELEMENT',
          element: {
            id: `bar-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            type: 'bar',
            barType: 'single',
          },
        });
        showInkFeedback(action.label, false, { staffIndex, alternatives: action.alternatives });
        break;
      }
      case 'accidental': {
        if (action.targetNoteIndex !== undefined) {
          dispatch({
            type: 'SET_SELECTION_RANGE',
            range: { startIndex: action.targetNoteIndex, endIndex: action.targetNoteIndex + 1 },
          });
          dispatch({ type: 'BATCH_SET_ACCIDENTAL', accidental: action.accidental });
          dispatch({ type: 'CLEAR_SELECTION' });
        } else {
          setEntryState((prev) => ({ ...prev, accidental: action.accidental }));
        }
        showInkFeedback(action.label, false, { staffIndex, alternatives: action.alternatives });
        break;
      }
      case 'articulation': {
        dispatch({
          type: 'SET_SELECTION_RANGE',
          range: { startIndex: action.targetIndex, endIndex: action.targetIndex + 1 },
        });
        dispatch({ type: 'BATCH_TOGGLE_NOTE_EXPRESSION', expression: action.articulation });
        dispatch({ type: 'CLEAR_SELECTION' });
        showInkFeedback(action.label);
        break;
      }
      case 'dot': {
        dispatch({
          type: 'SET_SELECTION_RANGE',
          range: { startIndex: action.targetIndex, endIndex: action.targetIndex + 1 },
        });
        dispatch({ type: 'BATCH_TOGGLE_DOT' });
        dispatch({ type: 'CLEAR_SELECTION' });
        showInkFeedback(action.label);
        break;
      }
      case 'slur': {
        dispatch({
          type: 'SET_SELECTION_RANGE',
          range: { startIndex: action.startIndex, endIndex: action.endIndex + 1 },
        });
        dispatch({ type: 'TOGGLE_SLUR_RANGE' });
        dispatch({ type: 'CLEAR_SELECTION' });
        showInkFeedback(action.label);
        break;
      }
      case 'tie': {
        dispatch({ type: 'CLEAR_SELECTION' });
        dispatch({ type: 'SET_CURSOR_INDEX', index: action.targetIndex });
        dispatch({ type: 'TOGGLE_NOTE_ATTRIBUTE', attribute: 'tieOut' });
        showInkFeedback(action.label);
        break;
      }
      case 'beam': {
        dispatch({
          type: 'SET_SELECTION_RANGE',
          range: { startIndex: action.startIndex, endIndex: action.endIndex + 1 },
        });
        const spannedSlice = staff.elements.slice(action.startIndex, action.endIndex + 1);
        if (action.forceDuration) {
          dispatch({ type: 'BATCH_SET_DURATION', duration: action.forceDuration });
        } else {
          const hasQuarter = spannedSlice.some((el) => el.type === 'note' && el.duration < 8);
          if (hasQuarter) {
            dispatch({ type: 'BATCH_SET_DURATION', duration: 8 });
          }
        }
        dispatch({ type: 'BATCH_TOGGLE_BEAM' });
        dispatch({ type: 'CLEAR_SELECTION' });
        showInkFeedback(action.label);
        break;
      }
      case 'tuplet': {
        dispatch({
          type: 'SET_SELECTION_RANGE',
          range: { startIndex: action.startIndex, endIndex: action.endIndex + 1 },
        });
        dispatch({ type: 'BATCH_TOGGLE_TUPLET', actual: action.actual, normal: action.normal });
        dispatch({ type: 'CLEAR_SELECTION' });
        showInkFeedback(action.label);
        break;
      }
      case 'upgrade-duration': {
        dispatch({
          type: 'SET_SELECTION_RANGE',
          range: { startIndex: action.targetIndex, endIndex: action.targetIndex + 1 },
        });
        dispatch({ type: 'BATCH_SET_DURATION', duration: action.duration });
        dispatch({ type: 'CLEAR_SELECTION' });
        showInkFeedback(action.label);
        break;
      }
      case 'erase': {
        dispatch({ type: 'SET_CURSOR_INDEX', index: action.targetIndex });
        dispatch({ type: 'DELETE_FOLLOWING' });
        showInkFeedback(action.label);
        break;
      }
      case 'open-lyric': {
        dispatch({
          type: 'SET_ACTIVE_LYRIC_INPUT',
          input: { staffIndex, noteId: action.noteId, verseIndex: 0 },
        });
        showInkFeedback('Inline Lyric (Type or Scribble)');
        break;
      }
    }
  };
  const [textModalState, setTextModalState] = useState<{
    isOpen: boolean;
    initialCategory?: TextCategory;
    editElement?: TextElement;
  }>({
    isOpen: false,
  });
  const [keyModalState, setKeyModalState] = useState<{
    isOpen: boolean;
    initialAccidentals?: number;
    editElement?: KeySignatureElement;
  }>({
    isOpen: false,
  });
  const [tempoModalState, setTempoModalState] = useState<{
    isOpen: boolean;
    editElement?: TempoElement;
  }>({
    isOpen: false,
  });

  const fileInputRef = useRef<HTMLInputElement>(null);

  const activeStaff = state.present.staves[state.activeStaffIndex];
  const activeCursorMeasure = activeStaff
    ? getMeasureIndexAtCursor(activeStaff.elements, state.cursorIndex)
    : 0;
  const activeStaffContext = activeStaff
    ? getActiveKeyAndClefAtMeasure(activeStaff.elements, activeStaff.initialClef, activeCursorMeasure)
    : { clef: 'treble' as const, key: { key: 'C Major', accidentalsCount: 0 } };

  const totalMeasures = Math.max(
    1,
    ...state.present.staves.map((st) => {
      let bars = 0;
      let hasElementsAfterLastBar = false;
      for (const el of st.elements) {
        if (el.type === 'bar') {
          bars++;
          hasElementsAfterLastBar = false;
        } else {
          hasElementsAfterLastBar = true;
        }
      }
      return Math.max(1, bars + (hasElementsAfterLastBar ? 1 : 0));
    })
  );

  const scoreInstrumentKey = state.present.staves.map((s) => s.instrument || 'piano').join(',');
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void preloadInstruments(state.present.staves.map((s) => s.instrument || 'piano'));
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [scoreInstrumentKey]);

  const handlePlayToggle = () => {
    unlockAudioContext();
    preloadInstruments(state.present.staves.map((s) => s.instrument || 'piano'));
    if (isPlaying) {
      playbackScheduler.stop();
      setIsPlaying(false);
      setPlaybackCursor(null);
    } else {
      const currentStaff = state.present.staves[state.activeStaffIndex];
      let startMeasureIndex = 0;
      if (playFromMeasure !== 'auto') {
        startMeasureIndex = Math.max(0, Math.min(playFromMeasure, totalMeasures - 1));
      } else if (currentStaff) {
        const idx =
          state.selectedRange && state.selectedRange.startIndex !== state.selectedRange.endIndex
            ? Math.min(state.selectedRange.startIndex, state.selectedRange.endIndex)
            : state.cursorIndex;
        startMeasureIndex = getMeasureIndexAtCursor(currentStaff.elements, idx);
      }
      setIsPlaying(true);
      playbackScheduler.play(state.present, {
        startMeasureIndex,
        onTick: (staffIndex, elementIndex) => {
          setPlaybackCursor({ staffIndex, elementIndex });
        },
        onEnd: () => {
          setIsPlaying(false);
          setPlaybackCursor(null);
        },
      });
    }
  };

  const isModalOpen =
    isInfoOpen ||
    isShortcutsOpen ||
    isLyricsOpen ||
    isStaffManagerOpen ||
    isClefOpen ||
    isKeyOpen ||
    keyModalState.isOpen ||
    isTimeOpen ||
    isRepeatOpen ||
    isFlowOpen ||
    isExpressionOpen ||
    isPageSetupOpen ||
    isExportOpen ||
    isTupletOpen ||
    isCalibrationOpen ||
    textModalState.isOpen ||
    tempoModalState.isOpen;

  useKeyboardShortcuts(
    state,
    dispatch,
    entryState,
    setEntryState,
    isModalOpen,
    handlePlayToggle,
    {
      onOpenClef: () => setIsClefOpen(true),
      onOpenKey: () => setIsKeyOpen(true),
      onOpenTime: () => setIsTimeOpen(true),
      onOpenRepeat: () => setIsRepeatOpen(true),
      onOpenFlow: () => setIsFlowOpen(true),
      onOpenExpression: () => setIsExpressionOpen(true),
      onOpenText: (category?: TextCategory) =>
        setTextModalState({ isOpen: true, initialCategory: category }),
      onOpenTempo: () => setTempoModalState({ isOpen: true }),
      onOpenPageSetup: () => setIsPageSetupOpen(true),
      onOpenLyrics: () => setIsLyricsOpen(true),
    }
  );

  const handleCommitLyric = (
    text: string,
    options: { trailingHyphen?: boolean; advance: 'next' | 'prev' | 'stay' | 'exit' | 'nextVerse' | 'prevVerse' }
  ) => {
    if (!state.activeLyricInput) return;
    const { staffIndex, noteId, verseIndex } = state.activeLyricInput;
    const staff = state.present.staves[staffIndex];
    if (!staff) return;

    // Dispatch SET_NOTE_LYRIC
    dispatch({
      type: 'SET_NOTE_LYRIC',
      staffIndex,
      noteId,
      verseIndex,
      text,
      trailingHyphen: options.trailingHyphen,
    });

    if (options.advance === 'exit') {
      dispatch({ type: 'SET_ACTIVE_LYRIC_INPUT', input: null });
      return;
    }

    if (options.advance === 'stay') {
      return;
    }

    if (options.advance === 'nextVerse') {
      dispatch({
        type: 'SET_ACTIVE_LYRIC_INPUT',
        input: {
          staffIndex,
          noteId,
          verseIndex: verseIndex + 1,
        },
      });
      return;
    }

    if (options.advance === 'prevVerse') {
      dispatch({
        type: 'SET_ACTIVE_LYRIC_INPUT',
        input: {
          staffIndex,
          noteId,
          verseIndex: Math.max(0, verseIndex - 1),
        },
      });
      return;
    }

    const noteElements = staff.elements.filter((e): e is NoteElement => e.type === 'note');
    const currentIdx = noteElements.findIndex((n) => n.id === noteId);
    if (currentIdx === -1) {
      dispatch({ type: 'SET_ACTIVE_LYRIC_INPUT', input: null });
      return;
    }

    if (options.advance === 'next') {
      // Auto-skip tied continuation notes (Fender Notion behavior)
      let nextIdx = currentIdx + 1;
      while (nextIdx < noteElements.length && noteElements[nextIdx - 1]?.tieOut) {
        nextIdx++;
      }
      if (nextIdx < noteElements.length) {
        const nextNote = noteElements[nextIdx];
        dispatch({
          type: 'SET_ACTIVE_LYRIC_INPUT',
          input: {
            staffIndex,
            noteId: nextNote.id,
            verseIndex,
          },
        });
        const elemIdx = staff.elements.findIndex((e) => e.id === nextNote.id);
        if (elemIdx !== -1) {
          dispatch({ type: 'SET_CURSOR_INDEX', index: elemIdx });
        }
      } else {
        dispatch({ type: 'SET_ACTIVE_LYRIC_INPUT', input: null });
      }
    } else if (options.advance === 'prev') {
      if (currentIdx - 1 >= 0) {
        const prevNote = noteElements[currentIdx - 1];
        dispatch({
          type: 'SET_ACTIVE_LYRIC_INPUT',
          input: {
            staffIndex,
            noteId: prevNote.id,
            verseIndex,
          },
        });
        const elemIdx = staff.elements.findIndex((e) => e.id === prevNote.id);
        if (elemIdx !== -1) {
          dispatch({ type: 'SET_CURSOR_INDEX', index: elemIdx });
        }
      }
    }
  };

  const handleCancelLyric = () => {
    dispatch({ type: 'SET_ACTIVE_LYRIC_INPUT', input: null });
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      const res = deserializeScore(text);
      if (res.success) {
        dispatch({ type: 'LOAD_SCORE', score: res.score });
      } else {
        alert(res.error);
      }
    };
    reader.readAsText(file);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const activeElement =
    activeStaff?.elements[state.cursorIndex] ??
    (state.cursorIndex > 0 ? activeStaff?.elements[state.cursorIndex - 1] : undefined);

  return (
    <div className="h-screen h-[100dvh] flex flex-col bg-slate-100 select-none overflow-hidden print:h-auto print:overflow-visible print:bg-white">
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileUpload}
        accept=".noteweb,.json"
        data-testid="file-upload-input"
        className="hidden no-print print:hidden"
      />

      <HeaderBar
        scoreInfo={state.present.info}
        isPlaying={isPlaying}
        viewMode={viewMode}
        onTogglePlay={handlePlayToggle}
        onOpenInfo={() => setIsInfoOpen(true)}
        onOpenShortcuts={() => setIsShortcutsOpen(true)}
        onSaveFile={() => downloadScoreFile(state.present)}
        onOpenExport={() => setIsExportOpen(true)}
        onOpenFile={() => fileInputRef.current?.click()}
        onToggleViewMode={setViewMode}
        onOpenLyrics={() => setIsLyricsOpen(true)}
        onOpenStaffManager={() => setIsStaffManagerOpen(true)}
        onOpenPageSetup={() => setIsPageSetupOpen(true)}
        onCopy={() => dispatch({ type: 'COPY_SELECTION' })}
        onCut={() => dispatch({ type: 'CUT_SELECTION' })}
        onPaste={handlePasteClipboard}
        canPaste={Boolean(state.clipboard && state.clipboard.length > 0)}
        deviceMode={deviceMode}
        onToggleDeviceMode={handleToggleDeviceMode}
        drawMode={drawMode}
        onToggleDrawMode={() => setDrawMode((v) => !v)}
        canInstallPwa={Boolean(deferredInstallPrompt)}
        isStandalonePwa={isStandalonePwa}
        onInstallPwa={handleInstallPwa}
        onUndo={() => dispatch({ type: 'UNDO' })}
        onRedo={() => dispatch({ type: 'REDO' })}
        canUndo={state.past.length > 0}
        canRedo={state.future.length > 0}
        totalMeasures={totalMeasures}
        playFromMeasure={playFromMeasure}
        onChangePlayFromMeasure={setPlayFromMeasure}
      />

      {/* iPad / Stylus Freehand Draw Mode Bar (strictly single-row, fixed height -> ZERO screen jump while writing) */}
      {viewMode === 'ribbon' && (drawMode || deviceMode === 'mobile') && (
        <div
          className="bg-indigo-50/95 border-b border-indigo-200 px-3 py-1.5 flex items-center justify-between gap-2 text-xs no-print print:hidden relative shrink-0"
          data-testid="draw-mode-bar"
        >
          <div className="flex items-center gap-1.5 flex-nowrap overflow-x-auto no-scrollbar min-w-0">
            <button
              type="button"
              onClick={() => setDrawMode((v) => !v)}
              className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer transition-colors shrink-0 ${
                drawMode
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-white text-indigo-700 border border-indigo-300 hover:bg-indigo-100'
              }`}
              data-testid="toggle-draw-mode"
            >
              {drawMode ? '✏️ Draw: ON' : '✏️ Draw: OFF'}
            </button>

            {/* Ink Pen, Pan/Scroll, Lasso & Move */}
            {drawMode && (
              <div className="flex items-center bg-white border border-indigo-200 rounded-md p-0.5 shadow-2xs shrink-0">
                <button
                  type="button"
                  onClick={() => setDrawTool('ink')}
                  className={`px-2 py-0.5 rounded text-xs font-semibold cursor-pointer transition-colors ${
                    drawTool === 'ink'
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-700 hover:bg-indigo-50'
                  }`}
                  data-testid="toggle-ink-tool"
                >
                  Ink Pen
                </button>
                <button
                  type="button"
                  onClick={() => setDrawTool('pan')}
                  className={`px-2 py-0.5 rounded text-xs font-semibold cursor-pointer transition-colors ${
                    drawTool === 'pan'
                      ? 'bg-amber-600 text-white'
                      : 'text-slate-700 hover:bg-amber-50'
                  }`}
                  title="Scroll / pan the staff freely with 1 finger or mouse (2 fingers also scroll anytime)"
                  data-testid="toggle-pan-tool"
                >
                  ✋ Pan / Scroll
                </button>
                <button
                  type="button"
                  onClick={() => setDrawTool('lasso')}
                  className={`px-2 py-0.5 rounded text-xs font-semibold cursor-pointer transition-colors ${
                    drawTool === 'lasso'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-700 hover:bg-blue-50'
                  }`}
                  title="Draw a border around notes/elements to select them all at once"
                  data-testid="toggle-lasso-tool"
                >
                  ✂️ Lasso
                </button>
                <button
                  type="button"
                  onClick={() => setDrawTool('move')}
                  className={`px-2 py-0.5 rounded text-xs font-semibold cursor-pointer transition-colors ${
                    drawTool === 'move'
                      ? 'bg-teal-600 text-white'
                      : 'text-slate-700 hover:bg-teal-50'
                  }`}
                  title="Drag selected or touched notes up/down to change pitch, or left/right to move them between elements"
                  data-testid="toggle-move-tool"
                >
                  ✥ Move
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => dispatch({ type: 'UNDO' })}
              disabled={state.past.length === 0}
              className={`px-2.5 py-1 rounded-md font-semibold border transition-colors shrink-0 ${
                state.past.length > 0
                  ? 'bg-white text-slate-800 border-indigo-200 hover:bg-indigo-100 cursor-pointer'
                  : 'bg-white/60 text-slate-400 border-slate-200 cursor-not-allowed'
              }`}
              title="Undo last action"
              data-testid="draw-bar-undo"
            >
              ↶ Undo
            </button>

            <button
              type="button"
              onClick={() => dispatch({ type: 'REDO' })}
              disabled={state.future.length === 0}
              className={`px-2 py-1 rounded-md font-semibold border transition-colors shrink-0 ${
                state.future.length > 0
                  ? 'bg-white text-slate-800 border-indigo-200 hover:bg-indigo-100 cursor-pointer'
                  : 'bg-white/60 text-slate-400 border-slate-200 cursor-not-allowed'
              }`}
              title="Redo"
              data-testid="draw-bar-redo"
            >
              ↷
            </button>

            <button
              type="button"
              onClick={() => setStylusOnly((v) => !v)}
              className={`px-2.5 py-1 rounded-md font-medium cursor-pointer transition-colors border shrink-0 ${
                stylusOnly
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}
              title="When OFF: works with Apple Pencil, any third-party stylus, finger touch, and mouse (2 fingers scroll). When ON: ignores finger touch so 1 finger scrolls."
              data-testid="toggle-stylus-only"
            >
              {stylusOnly ? 'Stylus-Only (1-Finger Scroll)' : 'All Pens & Touch'}
            </button>

            <button
              type="button"
              onClick={() => setIsCalibrationOpen(true)}
              className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer transition-colors border shrink-0 ${
                trainedSymbolsCount > 0
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                  : 'bg-indigo-600 text-white border-indigo-600 hover:bg-indigo-700'
              }`}
              title="Draw sample notes so the recognizer learns your personal handwriting style"
              data-testid="open-ink-calibration-btn"
            >
              {trainedSymbolsCount > 0
                ? `🎓 Trained (${trainedSymbolsCount}/${CALIBRATION_SYMBOLS.length})`
                : '🎓 Train Handwriting'}
            </button>

            <button
              type="button"
              onClick={() => setShowDrawGuide((v) => !v)}
              className="px-2.5 py-1 rounded-md font-medium bg-white text-indigo-700 border border-indigo-200 hover:bg-indigo-100 cursor-pointer transition-colors shrink-0"
              data-testid="draw-stroke-guide-btn"
            >
              Stroke Guide ▾
            </button>

            {isInkAiReady && (
              <span
                className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 text-[10px] font-bold shrink-0"
                title="Embedded HOMUS Deep-Learning CNN + Personal Handwriting Calibration (100% offline)"
                data-testid="ink-ai-ready-badge"
              >
                AI Ready
              </span>
            )}
          </div>

          {showDrawGuide && (
            <div
              className="absolute left-4 top-full mt-1.5 z-40 bg-white border border-slate-200 rounded-xl shadow-2xl p-3 w-[340px] max-w-[92vw] text-xs text-slate-700"
              data-testid="draw-stroke-guide-popover"
            >
              <div className="flex items-center justify-between mb-2">
                <span className="font-bold text-slate-900">Freehand Drawing Stroke Guide</span>
                <button
                  type="button"
                  onClick={() => setShowDrawGuide(false)}
                  className="text-slate-400 hover:text-slate-700 font-bold cursor-pointer"
                >
                  ✕
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                <div className="p-1.5 rounded bg-slate-50 border border-slate-100"><strong>Whole Note:</strong> Draw oval ○</div>
                <div className="p-1.5 rounded bg-slate-50 border border-slate-100"><strong>Half Note:</strong> Oval + stem</div>
                <div className="p-1.5 rounded bg-slate-50 border border-slate-100"><strong>Quarter:</strong> Filled dot + stem</div>
                <div className="p-1.5 rounded bg-slate-50 border border-slate-100"><strong>8th / 16th:</strong> Add 1 or 2 flags</div>
                <div className="p-1.5 rounded bg-slate-50 border border-slate-100"><strong>Double / Triple:</strong> 2–3 heads on 1 stem</div>
                <div className="p-1.5 rounded bg-slate-50 border border-slate-100"><strong>Beam:</strong> Line across stem tips</div>
                <div className="p-1.5 rounded bg-slate-50 border border-slate-100"><strong>Barline:</strong> Vertical line |</div>
                <div className="p-1.5 rounded bg-slate-50 border border-slate-100"><strong>Slur / Tie:</strong> Arc over 2+ notes</div>
                <div className="p-1.5 rounded bg-slate-50 border border-slate-100"><strong>Staccato / Dot:</strong> Tap above / right</div>
                <div className="p-1.5 rounded bg-slate-50 border border-slate-100"><strong>Scroll on iPad:</strong> 2 fingers or ✋ Pan</div>
                <div className="p-1.5 rounded bg-slate-50 border border-slate-100"><strong>♯ / ♭ / ♮:</strong> Draw left of note</div>
                <div className="p-1.5 rounded bg-slate-50 border border-slate-100"><strong>Erase / Lyric:</strong> Scribble / tap below</div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Floating Lasso Quick-Actions Pill (fixed overlay -> zero layout shift) */}
      {viewMode === 'ribbon' &&
        (drawMode || deviceMode === 'mobile') &&
        state.selectedRange &&
        state.selectedRange.startIndex !== state.selectedRange.endIndex && (
          <div
            className="fixed bottom-16 left-1/2 -translate-x-1/2 z-50 flex flex-wrap items-center gap-1 bg-blue-100/95 backdrop-blur-xs border border-blue-300 rounded-full px-3 py-1.5 shadow-lg text-xs no-print print:hidden max-w-[95vw]"
            data-testid="lasso-quick-actions"
          >
            <span className="text-[11px] font-bold text-blue-900 mr-1">
              {Math.abs(state.selectedRange.endIndex - state.selectedRange.startIndex)} selected:
            </span>
            <button type="button" onClick={() => dispatch({ type: 'BATCH_SET_DURATION', duration: 8 })} className="px-2 py-0.5 rounded-full bg-white hover:bg-blue-600 hover:text-white text-slate-800 font-semibold border border-blue-200 cursor-pointer">8th</button>
            <button type="button" onClick={() => dispatch({ type: 'BATCH_SET_DURATION', duration: 16 })} className="px-2 py-0.5 rounded-full bg-white hover:bg-blue-600 hover:text-white text-slate-800 font-semibold border border-blue-200 cursor-pointer">16th</button>
            <button type="button" onClick={() => dispatch({ type: 'BATCH_TOGGLE_BEAM' })} className="px-2 py-0.5 rounded-full bg-white hover:bg-blue-600 hover:text-white text-slate-800 font-semibold border border-blue-200 cursor-pointer">Beam</button>
            <button type="button" onClick={() => dispatch({ type: 'BATCH_TOGGLE_TUPLET', actual: 3, normal: 2 })} className="px-2 py-0.5 rounded-full bg-white hover:bg-blue-600 hover:text-white text-slate-800 font-semibold border border-blue-200 cursor-pointer">3:2</button>
            <button type="button" onClick={() => dispatch({ type: 'TOGGLE_SLUR_RANGE' })} className="px-2 py-0.5 rounded-full bg-white hover:bg-blue-600 hover:text-white text-slate-800 font-semibold border border-blue-200 cursor-pointer">Slur</button>
            <button type="button" onClick={() => dispatch({ type: 'BATCH_TOGGLE_NOTE_EXPRESSION', expression: 'staccato' })} className="px-2 py-0.5 rounded-full bg-white hover:bg-blue-600 hover:text-white text-slate-800 font-semibold border border-blue-200 cursor-pointer">Stacc.</button>
            <button type="button" onClick={() => dispatch({ type: 'BATCH_TOGGLE_NOTE_EXPRESSION', expression: 'accent' })} className="px-2 py-0.5 rounded-full bg-white hover:bg-blue-600 hover:text-white text-slate-800 font-semibold border border-blue-200 cursor-pointer">Accent</button>
            <button type="button" onClick={() => dispatch({ type: 'BATCH_DELETE' })} className="px-2 py-0.5 rounded-full bg-red-50 hover:bg-red-600 hover:text-white text-red-700 font-semibold border border-red-200 cursor-pointer">Delete</button>
            <button type="button" onClick={() => dispatch({ type: 'CLEAR_SELECTION' })} className="px-2 py-0.5 rounded-full bg-white/80 hover:bg-slate-200 text-slate-600 font-semibold cursor-pointer">✕</button>
          </div>
        )}

      {/* Floating Ink Recognition Feedback Toast (fixed bottom-left overlay -> ZERO vertical jump when writing!) */}
      {inkToast && (
        <div
          className={`fixed bottom-4 left-4 z-50 flex flex-wrap items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold shadow-lg backdrop-blur-xs max-w-[calc(100vw-240px)] no-print print:hidden ${
            inkToast.isError
              ? 'bg-amber-100/95 text-amber-900 border border-amber-300'
              : 'bg-emerald-100/95 text-emerald-900 border border-emerald-300'
          }`}
          data-testid="ink-recognition-toast"
        >
          <span>{inkToast.isError ? '⚠' : '✓'} {inkToast.label}</span>
          {!inkToast.isError && (
            <button
              type="button"
              onClick={() => {
                dispatch({ type: 'UNDO' });
                setInkToast(null);
              }}
              className="px-2 py-0.5 rounded-full bg-white/90 hover:bg-white text-slate-800 border border-slate-300 text-[10px] font-bold cursor-pointer"
              data-testid="ink-toast-undo"
            >
              Undo
            </button>
          )}
          {!inkToast.isError &&
            inkToast.staffIndex !== undefined &&
            inkToast.alternatives &&
            inkToast.alternatives.length > 0 && (
              <div className="flex items-center gap-1 pl-1.5 border-l border-emerald-300">
                <span className="text-[10px] text-emerald-800 font-medium">Or:</span>
                {inkToast.alternatives.slice(0, 2).map((alt, i) => (
                  <button
                    key={`alt-${i}-${alt.label}`}
                    type="button"
                    onClick={() => {
                      // Teach the user's personal handwriting profile from this correction!
                      const correctedSym = actionToCalibrationSymbolId(alt);
                      const sampleStrokes = alt.rawStrokes ?? inkToast.rawStrokes;
                      if (correctedSym && sampleStrokes && sampleStrokes.length > 0) {
                        const updated = addUserInkSample(
                          correctedSym,
                          sampleStrokes,
                          deviceMode === 'mobile' ? 1.3 : 1.0
                        );
                        const counts = getTrainedSymbolCounts(updated);
                        setTrainedSymbolsCount(
                          CALIBRATION_SYMBOLS.filter((s) => (counts[s.id] ?? 0) > 0).length
                        );
                      }
                      dispatch({ type: 'UNDO' });
                      handleInkRecognized(inkToast.staffIndex!, {
                        ...alt,
                        alternatives: undefined,
                      });
                    }}
                    className="px-2 py-0.5 rounded-full bg-white hover:bg-indigo-600 hover:text-white text-indigo-800 border border-indigo-200 text-[10px] font-bold cursor-pointer transition-colors"
                    data-testid={`ink-alt-chip-${i}`}
                  >
                    {alt.label}
                  </button>
                ))}
              </div>
            )}
        </div>
      )}

      {viewMode === 'ribbon' && (
        <NotePalette
          entryState={entryState}
          setEntryState={setEntryState}
          selectedRange={state.selectedRange}
          activeElement={activeElement}
          dispatch={dispatch}
          autoBeaming={state.present.info.autoBeaming === true}
          onInsertBar={(barType: BarType = 'single') =>
            dispatch({
              type: 'INSERT_ELEMENT',
              element: { id: `bar-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, type: 'bar', barType },
            })
          }
          onToggleAttribute={(attribute) =>
            dispatch({ type: 'TOGGLE_NOTE_ATTRIBUTE', attribute })
          }
          onOpenClef={() => setIsClefOpen(true)}
          onOpenKey={() => setIsKeyOpen(true)}
          onOpenTime={() => setIsTimeOpen(true)}
          onOpenText={() => setTextModalState({ isOpen: true })}
          onOpenLyrics={() => setIsLyricsOpen(true)}
          onOpenTempo={() => setTempoModalState({ isOpen: true })}
          onOpenRepeat={() => setIsRepeatOpen(true)}
          onInsertRepeatBar={(barType) =>
            dispatch({
              type: 'INSERT_ELEMENT',
              element: {
                id: `bar-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                type: 'bar',
                barType,
              },
            })
          }
          onOpenFlow={() => setIsFlowOpen(true)}
          onInsertFlowMark={(mark) =>
            dispatch({
              type: 'INSERT_ELEMENT',
              element: {
                id: `flow-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                type: 'flow',
                mark,
              },
            })
          }
          onOpenExpression={() => setIsExpressionOpen(true)}
          onOpenTuplet={() => setIsTupletOpen(true)}
          isLyricToolActive={isLyricToolActive}
          onToggleLyricTool={() => setIsLyricToolActive((v) => !v)}
        />
      )}

      {viewMode === 'ribbon' ? (
        <div ref={ribbonContainerRef} className="flex-1 min-h-0 flex flex-col">
        <RibbonCanvas
          score={state.present}
          activeStaffIndex={state.activeStaffIndex}
          cursorIndex={state.cursorIndex}
          pitchOffset={entryState.pitchOffset}
          activeNotehead={entryState.notehead}
          selectedRange={state.selectedRange}
          isPlaying={isPlaying}
          playbackCursor={playbackCursor}
          onRangeSelect={(range, anchorIndex) =>
            dispatch({ type: 'SET_SELECTION_RANGE', range, anchorIndex })
          }
          onSelectStaff={(idx) => dispatch({ type: 'SET_ACTIVE_STAFF', index: idx })}
          onStaffClick={(elemIdx, pOffset) => {
            const staff = state.present.staves[state.activeStaffIndex];
            const clickedElement = staff?.elements[elemIdx];
            const nextElement = staff?.elements[elemIdx + 1];
            const isOverlayBeforeNote =
              (clickedElement?.type === 'text' || clickedElement?.type === 'tempo') &&
              (nextElement?.type === 'note' || nextElement?.type === 'rest');
            if (clickedElement && clickedElement.type === 'text' && !isOverlayBeforeNote) {
              setTextModalState({
                isOpen: true,
                initialCategory: clickedElement.category,
                editElement: clickedElement,
              });
              return;
            }
            if (clickedElement && clickedElement.type === 'tempo' && !isOverlayBeforeNote) {
              setTempoModalState({
                isOpen: true,
                editElement: clickedElement,
              });
              return;
            }
            dispatch({ type: 'CLEAR_SELECTION' });
            dispatch({ type: 'SET_CURSOR_INDEX', index: elemIdx });
            setEntryState((prev) => ({ ...prev, pitchOffset: pOffset }));
            if (isLyricToolActive && clickedElement && clickedElement.type === 'note') {
              dispatch({
                type: 'SET_ACTIVE_LYRIC_INPUT',
                input: {
                  staffIndex: state.activeStaffIndex,
                  noteId: clickedElement.id,
                  verseIndex: 0,
                },
              });
            }
          }}
          onTextClick={(element, staffIdx) => {
            dispatch({ type: 'SET_ACTIVE_STAFF', index: staffIdx });
            setTextModalState({
              isOpen: true,
              initialCategory: element.category,
              editElement: element,
            });
          }}
          onTempoClick={(element, staffIdx) => {
            dispatch({ type: 'SET_ACTIVE_STAFF', index: staffIdx });
            setTempoModalState({
              isOpen: true,
              editElement: element,
            });
          }}
          onKeyClick={(element, staffIdx) => {
            dispatch({ type: 'SET_ACTIVE_STAFF', index: staffIdx });
            setKeyModalState({
              isOpen: true,
              initialAccidentals: element.accidentalsCount,
              editElement: element,
            });
          }}
          onUpdateStaff={(idx, updates) =>
            dispatch({ type: 'UPDATE_STAFF', staffIndex: idx, updates })
          }
          activeLyricInput={state.activeLyricInput}
          onCommitLyric={handleCommitLyric}
          onCancelLyric={handleCancelLyric}
          onLyricDoubleClick={(staffIndex, noteId, verseIndex) => {
            dispatch({ type: 'SET_ACTIVE_STAFF', index: staffIndex });
            dispatch({
              type: 'SET_ACTIVE_LYRIC_INPUT',
              input: { staffIndex, noteId, verseIndex },
            });
          }}
          staffScale={deviceMode === 'mobile' ? 1.3 : 1.0}
          drawMode={drawMode}
          stylusOnly={stylusOnly}
          drawTool={drawTool}
          onInkRecognized={handleInkRecognized}
          onInkUnrecognized={() => showInkFeedback('Stroke not recognized — try Stroke Guide', true)}
          onLassoSelect={(staffIdx, range) => {
            dispatch({ type: 'SET_ACTIVE_STAFF', index: staffIdx });
            dispatch({ type: 'SET_SELECTION_RANGE', range });
            if (range) {
              const count = Math.abs(range.endIndex - range.startIndex);
              showInkFeedback(`Selected ${count} element${count === 1 ? '' : 's'}`);
            }
          }}
          onMovePitchDrag={(staffIdx, deltaSteps, touchedNoteIndex) => {
            dispatch({ type: 'SET_ACTIVE_STAFF', index: staffIdx });
            if (
              (!state.selectedRange || state.selectedRange.startIndex === state.selectedRange.endIndex) &&
              touchedNoteIndex !== undefined
            ) {
              dispatch({
                type: 'SET_SELECTION_RANGE',
                range: { startIndex: touchedNoteIndex, endIndex: touchedNoteIndex + 1 },
              });
            }
            dispatch({ type: 'BATCH_TRANSPOSE', delta: deltaSteps });
          }}
          onMoveHorizontalDrag={(staffIdx, direction, touchedElementIndex) => {
            dispatch({ type: 'SET_ACTIVE_STAFF', index: staffIdx });
            if (
              (!state.selectedRange || state.selectedRange.startIndex === state.selectedRange.endIndex) &&
              touchedElementIndex !== undefined
            ) {
              dispatch({
                type: 'SET_SELECTION_RANGE',
                range: { startIndex: touchedElementIndex, endIndex: touchedElementIndex + 1 },
              });
            }
            dispatch({ type: 'MOVE_SELECTION_HORIZONTAL', direction });
          }}
        />
        </div>
      ) : (
        <div ref={pagesContainerRef} className="flex-1 min-h-0 flex flex-col">
        <PaginatedCanvas
          score={state.present}
          playbackCursor={playbackCursor}
          onUpdateScoreInfo={(updates) =>
            dispatch({
              type: 'UPDATE_SCORE_INFO',
              info: { ...state.present.info, ...updates },
            })
          }
        />
        </div>
      )}

      {/* Offscreen capture surface mounted only while ExportModal is open so every export format works from any view */}
      {isExportOpen && (
        <div
          aria-hidden="true"
          className="fixed top-0 pointer-events-none opacity-0 overflow-hidden"
          style={{ left: '-20000px', width: '1200px' }}
        >
          {viewMode !== 'page' && (
            <div ref={offscreenPagesRef}>
              <PaginatedCanvas score={state.present} playbackCursor={null} />
            </div>
          )}
          {viewMode !== 'ribbon' && (
            <div ref={offscreenRibbonRef}>
              <RibbonCanvas
                score={state.present}
                activeStaffIndex={0}
                cursorIndex={0}
                pitchOffset={0}
                isPlaying={false}
                playbackCursor={null}
                onSelectStaff={() => {}}
                onStaffClick={() => {}}
                staffScale={1.0}
              />
            </div>
          )}
        </div>
      )}

      <ExportModal
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        score={state.present}
        getRibbonContainer={() =>
          viewMode === 'ribbon' ? ribbonContainerRef.current : offscreenRibbonRef.current
        }
        getPagesContainer={() =>
          viewMode === 'page' ? pagesContainerRef.current : offscreenPagesRef.current
        }
      />

      <ScoreInfoModal
        isOpen={isInfoOpen}
        onClose={() => setIsInfoOpen(false)}
        scoreInfo={state.present.info}
        onSave={(info) => dispatch({ type: 'SET_SCORE_INFO', info })}
      />

      <PageSetupModal
        isOpen={isPageSetupOpen}
        onClose={() => setIsPageSetupOpen(false)}
        scoreInfo={state.present.info}
        onSave={(pageSetup, fonts, musicFont) =>
          dispatch({
            type: 'UPDATE_SCORE_INFO',
            info: {
              ...state.present.info,
              pageSetup,
              fonts,
              ...(musicFont ? { musicFont } : {}),
            },
          })
        }
      />

      <ShortcutsCheatSheet
        isOpen={isShortcutsOpen}
        onClose={() => setIsShortcutsOpen(false)}
      />

      {(() => {
        const currentStaff = state.present.staves[state.activeStaffIndex];
        const isCurrentSubstaff = Boolean(currentStaff?.substaffOf);
        const parentStaff = isCurrentSubstaff
          ? state.present.staves.find((s) => s.id === currentStaff?.substaffOf)
          : currentStaff;
        const substaff = parentStaff
          ? state.present.staves.find((s) => s.substaffOf === parentStaff.id)
          : undefined;

        const effectiveDrawerStaff = isCurrentSubstaff && currentStaff ? currentStaff : parentStaff || currentStaff;
        const targetStaffIndex = state.present.staves.findIndex((s) => s.id === effectiveDrawerStaff?.id);
        const effectiveIndex = targetStaffIndex !== -1 ? targetStaffIndex : state.activeStaffIndex;

        const voiceTabs = substaff && parentStaff
          ? [
              { voice: 'voice-1' as const, title: `${parentStaff.name} (Voice 1)` },
              { voice: 'voice-2' as const, title: `${substaff.name}` },
            ]
          : undefined;

        const activeVoice = isCurrentSubstaff ? ('voice-2' as const) : ('voice-1' as const);

        return (
          <LyricsDrawer
            isOpen={isLyricsOpen}
            onClose={() => setIsLyricsOpen(false)}
            voiceTabs={voiceTabs}
            activeVoice={activeVoice}
            onSelectVoice={(v) => {
              if (v === 'voice-1' && parentStaff) {
                const pIdx = state.present.staves.findIndex((s) => s.id === parentStaff.id);
                if (pIdx !== -1) dispatch({ type: 'SET_ACTIVE_STAFF', index: pIdx });
              } else if (v === 'voice-2' && substaff) {
                const sIdx = state.present.staves.findIndex((s) => s.id === substaff.id);
                if (sIdx !== -1) dispatch({ type: 'SET_ACTIVE_STAFF', index: sIdx });
              }
            }}
            initialLyrics={effectiveDrawerStaff?.lyrics || []}
            initialVerses={
              effectiveDrawerStaff?.verses ||
              (effectiveDrawerStaff?.lyrics
                ? [effectiveDrawerStaff.lyrics]
                : [[]])
            }
            initialLyricParts={effectiveDrawerStaff?.lyricParts}
            totalRhythmSlots={
              effectiveDrawerStaff?.elements.filter(
                (e) => e.type === 'note'
              ).length || 0
            }
            onSave={(syllables) => {
              if (appliedLyricsBatchRef.current) return;
              dispatch({
                type: 'SET_STAFF_LYRICS',
                staffIndex: effectiveIndex,
                lyrics: syllables,
              });
            }}
            onSaveVerses={(verses) => {
              if (appliedLyricsBatchRef.current) return;
              appliedLyricsBatchRef.current = true;
              dispatch({
                type: 'SET_STAFF_VERSES',
                staffIndex: effectiveIndex,
                verses,
              });
              queueMicrotask(() => {
                appliedLyricsBatchRef.current = false;
              });
            }}
            onSaveLyricParts={(parts) => {
              appliedLyricsBatchRef.current = true;
              dispatch({
                type: 'SET_STAFF_LYRIC_PARTS',
                staffIndex: effectiveIndex,
                parts,
              });
              queueMicrotask(() => {
                appliedLyricsBatchRef.current = false;
              });
            }}
          />
        );
      })()}

      <StaffManagerModal
        isOpen={isStaffManagerOpen}
        onClose={() => setIsStaffManagerOpen(false)}
        staves={state.present.staves}
        activeStaffIndex={state.activeStaffIndex}
        onSelectStaff={(idx) => dispatch({ type: 'SET_ACTIVE_STAFF', index: idx })}
        onAddStaff={(name, clef, instrument) => dispatch({ type: 'ADD_STAFF', name, clef, instrument })}
        onAddSubstaff={(parentId) => dispatch({ type: 'ADD_SUBSTAFF', parentStaffId: parentId })}
        onRemoveStaff={(staffIndex) => dispatch({ type: 'REMOVE_STAFF', staffIndex })}
        onUpdateStaff={(staffIndex, updates) =>
          dispatch({ type: 'UPDATE_STAFF', staffIndex, updates })
        }
        onReorderStaves={(fromIndex, toIndex) =>
          dispatch({ type: 'REORDER_STAVES', fromIndex, toIndex })
        }
      />

      <ClefDialog
        isOpen={isClefOpen}
        onClose={() => setIsClefOpen(false)}
        onInsertClef={(clefType) =>
          dispatch({
            type: 'INSERT_ELEMENT',
            element: {
              id: `clef-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              type: 'clef',
              clefType,
            },
          })
        }
      />

      <KeyDialog
        isOpen={isKeyOpen || keyModalState.isOpen}
        initialAccidentals={
          keyModalState.isOpen
            ? (keyModalState.initialAccidentals ?? activeStaffContext.key.accidentalsCount)
            : activeStaffContext.key.accidentalsCount
        }
        onClose={() => {
          setIsKeyOpen(false);
          setKeyModalState({ isOpen: false });
        }}
        onInsertKey={(key, accidentalsCount, cancelCount, cancelType, cancelIndices) => {
          if (keyModalState.editElement) {
            dispatch({
              type: 'UPDATE_KEY',
              elementId: keyModalState.editElement.id,
              key,
              accidentalsCount,
              cancelCount,
              cancelType,
              cancelIndices,
            });
          } else {
            dispatch({
              type: 'INSERT_ELEMENT',
              element: {
                id: `key-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                type: 'key',
                key,
                accidentalsCount,
                cancelCount,
                cancelType,
                cancelIndices,
              },
            });
          }
          setIsKeyOpen(false);
          setKeyModalState({ isOpen: false });
        }}
      />

      <TimeDialog
        isOpen={isTimeOpen}
        onClose={() => setIsTimeOpen(false)}
        onInsertTime={(numerator, denominator, symbol) =>
          dispatch({
            type: 'INSERT_ELEMENT',
            element: {
              id: `time-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              type: 'time',
              numerator,
              denominator,
              symbol,
            },
          })
        }
      />

      <TupletDialog
        isOpen={isTupletOpen}
        onClose={() => setIsTupletOpen(false)}
        onApplyTuplet={(actual, normal, bracket, displayMode, placement) => {
          if (state.selectedRange) {
            dispatch({
              type: 'BATCH_TOGGLE_TUPLET',
              actual,
              normal,
              bracket,
              displayMode,
              placement,
            });
          } else {
            setEntryState((prev) => ({
              ...prev,
              activeTuplet: {
                actual,
                normal,
                remaining: actual,
                groupId: `tup-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                bracket,
                displayMode,
                placement,
              },
            }));
          }
        }}
      />

      <RepeatDialog
        isOpen={isRepeatOpen}
        onClose={() => setIsRepeatOpen(false)}
        onInsertBar={(barType) =>
          dispatch({
            type: 'INSERT_ELEMENT',
            element: {
              id: `bar-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              type: 'bar',
              barType,
            },
          })
        }
        onInsertVolta={(endings, text, closed) =>
          dispatch({
            type: 'INSERT_ELEMENT',
            element: {
              id: `volta-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              type: 'volta',
              endings,
              text,
              closed,
            },
          })
        }
      />

      <FlowDialog
        isOpen={isFlowOpen}
        onClose={() => setIsFlowOpen(false)}
        onInsertFlow={(mark) =>
          dispatch({
            type: 'INSERT_ELEMENT',
            element: {
              id: `flow-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              type: 'flow',
              mark,
            },
          })
        }
      />

      <TextDialog
        isOpen={textModalState.isOpen}
        initialCategory={textModalState.initialCategory || textModalState.editElement?.category}
        initialText={textModalState.editElement?.text}
        initialPlacement={textModalState.editElement?.placement}
        isEditing={Boolean(textModalState.editElement)}
        onSubmit={(data) => {
          if (textModalState.editElement) {
            dispatch({
              type: 'UPDATE_TEXT',
              elementId: textModalState.editElement.id,
              text: data.text,
              category: data.category,
              placement: data.placement,
            });
          } else {
            dispatch({
              type: 'INSERT_TEXT',
              category: data.category,
              text: data.text,
              placement: data.placement,
            });
          }
          setTextModalState({ isOpen: false });
        }}
        onDelete={
          textModalState.editElement
            ? () => {
                const elemId = textModalState.editElement!.id;
                const staff = state.present.staves[state.activeStaffIndex];
                const idx = staff?.elements.findIndex((e) => e.id === elemId);
                if (staff && idx !== undefined && idx >= 0) {
                  dispatch({
                    type: 'SET_SELECTION_RANGE',
                    range: { startIndex: idx, endIndex: idx + 1 },
                  });
                  dispatch({ type: 'BATCH_DELETE' });
                }
                setTextModalState({ isOpen: false });
              }
            : undefined
        }
        onClose={() => setTextModalState({ isOpen: false })}
      />

      <ExpressionDialog
        isOpen={isExpressionOpen}
        onClose={() => setIsExpressionOpen(false)}
        activeElement={activeElement}
        hasMultiNoteSelection={Boolean(
          state.selectedRange && state.selectedRange.startIndex !== state.selectedRange.endIndex
        )}
        onToggleExpression={(expr) => {
          const hasActiveSelection = Boolean(
            state.selectedRange && state.selectedRange.startIndex !== state.selectedRange.endIndex
          );
          if (hasActiveSelection) {
            dispatch({ type: 'BATCH_TOGGLE_NOTE_EXPRESSION', expression: expr });
          } else {
            dispatch({ type: 'TOGGLE_NOTE_EXPRESSION', expression: expr });
          }
        }}
        onToggleTremolo={(strokes, mode) => {
          dispatch({ type: 'TOGGLE_TREMOLO', strokes, mode });
        }}
      />

      <TempoDialog
        isOpen={tempoModalState.isOpen}
        initialBpm={tempoModalState.editElement?.bpm}
        initialBaseDuration={tempoModalState.editElement?.baseDuration}
        initialDotted={tempoModalState.editElement?.dotted}
        initialText={tempoModalState.editElement?.text}
        initialDisplayMode={tempoModalState.editElement?.displayMode}
        isEditing={Boolean(tempoModalState.editElement)}
        onSubmit={(data) => {
          if (tempoModalState.editElement) {
            dispatch({
              type: 'UPDATE_TEMPO',
              elementId: tempoModalState.editElement.id,
              bpm: data.bpm,
              baseDuration: data.baseDuration,
              dotted: data.dotted,
              text: data.text,
              displayMode: data.displayMode,
            });
          } else {
            dispatch({
              type: 'INSERT_TEMPO',
              bpm: data.bpm,
              baseDuration: data.baseDuration,
              dotted: data.dotted,
              text: data.text,
              displayMode: data.displayMode,
            });
          }
          setTempoModalState({ isOpen: false });
        }}
        onDelete={
          tempoModalState.editElement
            ? () => {
                const elemId = tempoModalState.editElement!.id;
                const staff = state.present.staves[state.activeStaffIndex];
                const idx = staff?.elements.findIndex((e) => e.id === elemId);
                if (staff && idx !== undefined && idx >= 0) {
                  dispatch({
                    type: 'SET_SELECTION_RANGE',
                    range: { startIndex: idx, endIndex: idx + 1 },
                  });
                  dispatch({ type: 'BATCH_DELETE' });
                }
                setTempoModalState({ isOpen: false });
              }
            : undefined
        }
        onClose={() => setTempoModalState({ isOpen: false })}
      />
      <InkCalibrationModal
        isOpen={isCalibrationOpen}
        onClose={() => setIsCalibrationOpen(false)}
        onProfileChanged={(_totalSamples, trainedCount) => setTrainedSymbolsCount(trainedCount)}
      />
    </div>
  );
}
