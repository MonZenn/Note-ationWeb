import React, { useState } from 'react';
import { X } from 'lucide-react';
import { TupletDisplayMode, TupletPlacement } from '../../types/score';

export interface TupletDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onApplyTuplet: (actual: number, normal: number, bracket?: boolean, displayMode?: TupletDisplayMode, placement?: TupletPlacement) => void;
  initialActual?: number;
  initialNormal?: number;
}

interface Preset {
  label: string;
  actual: number;
  normal: number;
  desc: string;
}

const PRESETS: Preset[] = [
  { label: '2:3 (Duplet)', actual: 2, normal: 3, desc: '2 notes in time of 3' },
  { label: '3:2 (Triplet)', actual: 3, normal: 2, desc: '3 notes in time of 2' },
  { label: '4:3 (Quadruplet)', actual: 4, normal: 3, desc: '4 notes in time of 3' },
  { label: '5:4 (Quintuplet)', actual: 5, normal: 4, desc: '5 notes in time of 4' },
  { label: '5:2 (Quintuplet)', actual: 5, normal: 2, desc: '5 notes in time of 2' },
  { label: '6:4 (Sextuplet)', actual: 6, normal: 4, desc: '6 notes in time of 4' },
  { label: '7:4 (Septuplet)', actual: 7, normal: 4, desc: '7 notes in time of 4' },
  { label: '9:8 (Nonuplet)', actual: 9, normal: 8, desc: '9 notes in time of 8' },
];

export const TupletDialog: React.FC<TupletDialogProps> = ({
  isOpen,
  onClose,
  onApplyTuplet,
  initialActual = 3,
  initialNormal = 2,
}) => {
  const [actual, setActual] = useState<number>(initialActual);
  const [normal, setNormal] = useState<number>(initialNormal);
  const [bracketMode, setBracketMode] = useState<'auto' | 'bracket' | 'no-bracket'>('auto');
  const [displayMode, setDisplayMode] = useState<TupletDisplayMode>('number');
  const [placement, setPlacement] = useState<TupletPlacement>('auto');

  if (!isOpen) return null;

  const handleApplyPreset = (p: Preset) => {
    setActual(p.actual);
    setNormal(p.normal);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const bracket = bracketMode === 'auto' ? undefined : bracketMode === 'bracket';
    onApplyTuplet(actual, normal, bracket, displayMode, placement);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 no-print print:hidden backdrop-blur-xs"
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
      data-testid="tuplet-dialog"
    >
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden border border-slate-200">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-slate-900 text-white">
          <div className="flex items-center gap-3">
            <span className="font-serif italic font-bold text-xl px-2 py-0.5 bg-blue-500/30 rounded text-blue-300">
              3:2
            </span>
            <div>
              <h2 className="font-bold text-lg leading-tight">Tuplet & Metric Ratio</h2>
              <p className="text-xs text-slate-400">Configure arbitrary tuplets (Quintuplet, Sextuplet, N:M)</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1 hover:bg-slate-800 rounded-lg cursor-pointer text-slate-300 hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {/* Presets */}
          <div>
            <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
              Common Presets
            </label>
            <div className="grid grid-cols-3 gap-2">
              {PRESETS.map((p) => {
                const isSelected = actual === p.actual && normal === p.normal;
                return (
                  <button
                    key={`${p.actual}:${p.normal}-${p.desc}`}
                    type="button"
                    onClick={() => handleApplyPreset(p)}
                    data-testid={`preset-tuplet-${p.actual}-${p.normal}`}
                    className={`py-2 px-2 rounded-lg text-xs font-semibold border transition-all text-center flex flex-col items-center justify-center ${
                      isSelected
                        ? 'bg-blue-50 border-blue-600 text-blue-700 shadow-xs'
                        : 'border-slate-200 hover:border-slate-300 bg-white text-slate-700'
                    }`}
                  >
                    <span className="font-bold">{p.label}</span>
                    <span className="text-[10px] text-slate-400 mt-0.5">{p.desc}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Custom Ratio: N in the time of M */}
          <div>
            <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
              Custom Metric Ratio (N : M)
            </label>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Actual Notes (N)
                </label>
                <input
                  type="number"
                  min="2"
                  max="128"
                  value={actual}
                  onChange={(e) => setActual(Math.max(2, parseInt(e.target.value) || 2))}
                  data-testid="input-tuplet-actual"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-base font-semibold text-center focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Normal In Time Of (M)
                </label>
                <input
                  type="number"
                  min="1"
                  max="128"
                  value={normal}
                  onChange={(e) => setNormal(Math.max(1, parseInt(e.target.value) || 1))}
                  data-testid="input-tuplet-normal"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-base font-semibold text-center focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                />
              </div>
            </div>
            <p className="text-[11px] text-slate-500 mt-1.5 italic">
              Plays {actual} notes in the metric span of {normal} notes of the same nominal duration.
            </p>
          </div>

          {/* Display Mode */}
          <div>
            <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
              Display Format
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setDisplayMode('number')}
                data-testid="btn-tuplet-display-number"
                className={`py-2 px-3 rounded-lg text-xs font-semibold border transition-all text-center ${
                  displayMode === 'number'
                    ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                Number Only (e.g. {actual})
              </button>
              <button
                type="button"
                onClick={() => setDisplayMode('ratio')}
                data-testid="btn-tuplet-display-ratio"
                className={`py-2 px-3 rounded-lg text-xs font-semibold border transition-all text-center ${
                  displayMode === 'ratio'
                    ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                Ratio (e.g. {actual}:{normal})
              </button>
            </div>
          </div>

          {/* Bracket Style */}
          <div>
            <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
              Bracket Engraving
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setBracketMode('auto')}
                data-testid="btn-tuplet-bracket-auto"
                className={`py-1.5 px-2 rounded-lg text-xs font-medium border transition-all text-center ${
                  bracketMode === 'auto'
                    ? 'bg-blue-600 text-white border-blue-600 font-semibold'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                Auto (Gould)
              </button>
              <button
                type="button"
                onClick={() => setBracketMode('bracket')}
                data-testid="btn-tuplet-bracket-force"
                className={`py-1.5 px-2 rounded-lg text-xs font-medium border transition-all text-center ${
                  bracketMode === 'bracket'
                    ? 'bg-blue-600 text-white border-blue-600 font-semibold'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                Always Bracket
              </button>
              <button
                type="button"
                onClick={() => setBracketMode('no-bracket')}
                data-testid="btn-tuplet-bracket-none"
                className={`py-1.5 px-2 rounded-lg text-xs font-medium border transition-all text-center ${
                  bracketMode === 'no-bracket'
                    ? 'bg-blue-600 text-white border-blue-600 font-semibold'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                No Bracket
              </button>
            </div>
            <p className="text-[10px] text-slate-400 mt-1">
              {bracketMode === 'auto'
                ? 'Omits bracket when notes are continuously beamed; shows bracket otherwise.'
                : bracketMode === 'bracket'
                ? 'Always draws the horizontal bracket with downward/upward end ticks.'
                : 'Only renders the tuplet ratio number.'}
            </p>
          </div>

          {/* Placement */}
          <div>
            <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
              Placement Position
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setPlacement('auto')}
                data-testid="btn-tuplet-placement-auto"
                className={`py-1.5 px-2 rounded-lg text-xs font-medium border transition-all text-center ${
                  placement === 'auto'
                    ? 'bg-blue-600 text-white border-blue-600 font-semibold'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                Auto (Beam Side)
              </button>
              <button
                type="button"
                onClick={() => setPlacement('above')}
                data-testid="btn-tuplet-placement-above"
                className={`py-1.5 px-2 rounded-lg text-xs font-medium border transition-all text-center ${
                  placement === 'above'
                    ? 'bg-blue-600 text-white border-blue-600 font-semibold'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                Above
              </button>
              <button
                type="button"
                onClick={() => setPlacement('below')}
                data-testid="btn-tuplet-placement-below"
                className={`py-1.5 px-2 rounded-lg text-xs font-medium border transition-all text-center ${
                  placement === 'below'
                    ? 'bg-blue-600 text-white border-blue-600 font-semibold'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                Below
              </button>
            </div>
            <p className="text-[10px] text-slate-400 mt-1">
              {placement === 'auto'
                ? 'Automatically positions above/below following beam and stem direction (Gould standard).'
                : placement === 'above'
                ? 'Forces tuplet number and bracket above the staff/notes.'
                : 'Forces tuplet number and bracket below the staff/notes.'}
            </p>
          </div>

          {/* Action buttons */}
          <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-slate-300 rounded-lg text-sm text-slate-700 hover:bg-slate-50 font-medium transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              data-testid="btn-tuplet-apply"
              className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-semibold shadow-xs transition-colors"
            >
              Apply Tuplet ({actual}:{normal})
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
