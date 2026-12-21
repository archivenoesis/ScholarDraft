import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import katex from 'katex';
import { FittedEquation } from '../FittedEquation';
import { X, Sigma } from 'lucide-react';
import { getShortcutLabel, matchesShortcut } from '../../utils/shortcuts';

interface EquationModalProps {
  isOpen: boolean;
  nextEquationNumber: number;
  initialLatex?: string;
  initialIsInline?: boolean;
  inlineOnly?: boolean;
  displayOnly?: boolean;
  isEditing?: boolean;
  onClose: () => void;
  onConfirm: (latex: string, isInline: boolean) => void;
}

const SNIPPETS: Array<{ label: string; tex: string }> = [
  { label: 'Fraction', tex: '\\frac{a}{b}' },
  { label: 'Summation', tex: '\\sum_{i=1}^{N} x_i' },
  { label: 'Integral', tex: '\\int_{0}^{\\infty} f(t)\\,dt' },
  { label: 'Expectation', tex: '\\mathbb{E}_{x \\sim p}[\\mathcal{L}(x)]' },
  { label: 'Partial', tex: '\\frac{\\partial L}{\\partial \\theta}' },
  { label: 'Matrix', tex: '\\begin{bmatrix} a & b \\\\ c & d \\end{bmatrix}' },
  { label: 'Norm', tex: '\\| x - \\hat{x} \\|_2^2' },
  { label: 'Greek', tex: '\\alpha, \\beta, \\gamma, \\theta' },
];

export const EquationModal: React.FC<EquationModalProps> = ({
  isOpen,
  nextEquationNumber,
  initialLatex = '',
  initialIsInline = false,
  inlineOnly, displayOnly, isEditing = false,
  onClose,
  onConfirm,
}) => {
  const [latex, setLatex] = useState(initialLatex);
  const [isInline, setIsInline] = useState(initialIsInline);
  const dialog = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    if (isOpen) {
      setLatex(initialLatex);
      setIsInline(initialIsInline);
    }
  }, [isOpen, initialLatex, initialIsInline]);

  useLayoutEffect(() => {
    const modal = dialog.current;
    if (!isOpen || !modal) return;
    // Tiptap can still have a focus request queued for the next frame.
    // A modal dialog keeps that request from stealing LaTeX keystrokes.
    modal.showModal();
    modal.querySelector('textarea')?.focus();
    return () => modal.close();
  }, [isOpen]);

  const previewHtml = useMemo(() => {
    if (!latex.trim()) return '';
    try {
      return katex.renderToString(latex, {
        displayMode: !isInline,
        throwOnError: false,
        strict: false,
      });
    } catch {
      return '<span style="color:#dc2626">Invalid LaTeX syntax</span>';
    }
  }, [latex, isInline]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!latex.trim()) return;
    dialog.current?.close();
    onConfirm(latex.trim(), isInline);
    onClose();
  };

  return (
    <dialog ref={dialog} onCancel={onClose} aria-labelledby="equation-title"
      className="no-print m-auto w-[calc(100%-2rem)] max-w-lg max-h-[calc(100dvh-2rem)] rounded-lg shadow-xl p-0 backdrop:bg-slate-950/45 backdrop:backdrop-blur-[1px]">
      <div className="bg-white border border-slate-200 rounded-lg">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50">
          <h2 id="equation-title" className="font-display text-sm font-semibold text-slate-900">
            {isEditing ? 'Edit LaTeX Equation' : 'Insert Academic Equation'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            data-tooltip="Close"
            data-shortcut={getShortcutLabel('escape')}
            aria-label="Close"
            className="text-slate-400 hover:text-slate-700 p-1 rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4" onKeyDown={e => {
          if (!matchesShortcut(e.nativeEvent, 'insertEquation')) return;
          e.preventDefault();
          e.stopPropagation();
          if (!e.repeat) e.currentTarget.requestSubmit();
        }}>
          {!isEditing && !inlineOnly && !displayOnly && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={!isInline} onClick={() => setIsInline(false)}
                className={`py-2 px-3 rounded border text-xs font-medium ${
                  !isInline
                    ? 'bg-blue-900 text-white border-blue-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                Display Equation ({nextEquationNumber})
                <kbd className="block mt-1 text-[11px] opacity-80">{getShortcutLabel('insertEquation')}</kbd>
              </button>
              <button
                type="button"
                aria-pressed={isInline} onClick={() => setIsInline(true)}
                className={`py-2 px-3 rounded border text-xs font-medium ${
                  isInline
                    ? 'bg-blue-900 text-white border-blue-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                Inline Math ($$...$$)
                <kbd className="block mt-1 text-[11px] opacity-80">{getShortcutLabel('insertInlineEquation')}</kbd>
              </button>
            </div>
          )}

          {/* Quick Snippets */}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Quick LaTeX Snippets
            </label>
            <div className="flex flex-wrap gap-1.5">
              {SNIPPETS.map((s) => (
                <button
                  key={s.label}
                  type="button"
                  onClick={() => setLatex((prev) => (prev ? `${prev} ${s.tex}` : s.tex))}
                  className="px-2 py-1 text-[11px] font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 rounded border border-slate-200"
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          {/* LaTeX Editor */}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              LaTeX Expression
            </label>
            <textarea
              rows={3}
              value={latex}
              onChange={(e) => setLatex(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono-tabular border border-slate-200 rounded-md outline-none focus:border-blue-900 bg-slate-50"
              aria-label="LaTeX Expression"
            />
          </div>

          {/* Live KaTeX Preview */}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Live KaTeX Preview
            </label>
            <div className="border border-slate-200 rounded-md p-4 bg-white flex items-center justify-between min-h-[72px]">
              <FittedEquation html={previewHtml} />
              {!isInline && latex.trim() && (
                <span className="text-sm font-serif text-slate-800 tabular-nums pl-3">
                  ({nextEquationNumber})
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded border border-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!latex.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-900 hover:bg-blue-800 rounded disabled:opacity-50"
            >
              <Sigma className="w-3.5 h-3.5" />
              {isEditing ? 'Update Equation' : 'Insert Equation'}
              <kbd aria-hidden="true" className="text-[11px] opacity-80">{getShortcutLabel('insertEquation')}</kbd>
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
};
