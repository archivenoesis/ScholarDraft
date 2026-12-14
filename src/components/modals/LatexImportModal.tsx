import React, { useMemo, useRef, useState } from 'react';
import {
  X,
  FileCode2,
  Upload,
  FilePlus2,
  CornerDownLeft,
  Sparkles,
} from 'lucide-react';
import {
  ParsedLatexDocument,
  parseLatexDocument,
} from '../../utils/latexParser';
import { getShortcutLabel } from '../../utils/shortcuts';

interface LatexImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImportBlankPaper: (parsed: ParsedLatexDocument) => void;
  onInsertIntoCurrent?: (parsed: ParsedLatexDocument) => void;
}

const SAMPLE_LATEX_SNIPPET = `\\documentclass[10pt]{article}
\\usepackage{amsmath,amssymb,booktabs}
\\newcommand{\\R}{\\mathbb{R}}
\\DeclareMathOperator*{\\argmin}{arg\\,min}
\\newtheorem{theorem}{Theorem}

\\title{Neural Signal Denoising in Portable EEG Monitors}
\\author[1]{A. Rahman}
\\author[2]{M. Takahashi}
\\affil[1]{Dept. of Biomedical Engineering, MIT}
\\affil[2]{Center for Neural Systems, Tokyo Institute}

\\begin{document}
\\maketitle

\\begin{abstract}
Portable electroencephalography (EEG) enables continuous monitoring outside laboratories, yet motion artifacts degrade signal-to-noise ratio. We introduce a lightweight wavelet filter running in under $4\\text{ ms}$ per frame \\cite{rahman2024}.
\\end{abstract}

\\section{Introduction}
Real-time artifact rejection balances spectral selectivity with latency (see Table~\\ref{tab:snr} and Equation~\\ref{eq:loss}). For an input $x(t) \\in \\R^T$, we solve:

\\begin{equation}\\label{eq:loss}
\\hat{\\theta} = \\argmin_{\\theta} \\| \\hat{x}_\\theta(t) - x_{\\text{clean}}(t) \\|_2^2 + \\lambda \\sum_{k=1}^{K} |w_k|
\\end{equation}

\\begin{theorem}[Stability Bound]
For bounded step size $\\eta < 2/L$, gradient updates converge monotonically.
\\end{theorem}

\\begin{itemize}
  \\item \\textbf{Low Latency:} Executes in $\\approx 3.7\\text{ ms}$ on embedded ARM cores.
  \\item \\textbf{High Fidelity:} Preserves alpha and beta spectral bands.
\\end{itemize}

\\begin{table}[h]
\\caption{Denoising SNR and Latency Comparison}\\label{tab:snr}
\\begin{tabular}{lcc}
\\toprule
Method & SNR Gain (dB) & Latency (ms) \\\\
\\midrule
Bandpass FIR & $4.2 \\pm 0.3$ & 0.8 \\\\
Wavelet Shrinkage & $7.9 \\pm 0.2$ & 2.6 \\\\
Proposed Conv-Wavelet & $11.4 \\pm 0.1$ & 3.7 \\\\
\\bottomrule
\\end{tabular}
\\end{table}

\\begin{thebibliography}{9}
\\bibitem{rahman2024} A. Rahman and M. Takahashi, "Adaptive Wavelet Filtering for Wearable EEG," \\emph{IEEE Trans. Biomed. Eng.}, vol. 71, no. 4, pp. 112--124, 2024.
\\end{thebibliography}

\\end{document}`;

export const LatexImportModal: React.FC<LatexImportModalProps> = ({
  isOpen,
  onClose,
  onImportBlankPaper,
  onInsertIntoCurrent,
}) => {
  const [latexSource, setLatexSource] = useState('');
  const [includeHeader, setIncludeHeader] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const preview = useMemo(() => {
    if (!latexSource.trim()) return null;
    return parseLatexDocument(latexSource, { includeHeader });
  }, [latexSource, includeHeader]);

  if (!isOpen) return null;

  const handleLoadTexFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setLatexSource(reader.result);
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[1px] p-4">
      <div className="w-full max-w-3xl bg-white rounded-xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[88vh]">
        {/* Header */}
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-900/10 text-blue-900 flex items-center justify-center">
              <FileCode2 className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Paste Entire LaTeX Code
              </h2>
              <p className="text-xs text-slate-500">
                Paste a full <span className="font-mono-tabular">.tex</span>{' '}
                document or open a file into an empty, template-free paper.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-200/60"
            data-tooltip="Close"
            data-shortcut={getShortcutLabel('escape')}
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-3.5 overflow-y-auto flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".tex,.latex,.txt"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleLoadTexFile(f);
                  e.target.value = '';
                }}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
              >
                <Upload className="w-3.5 h-3.5 text-blue-900" />
                Load .tex File
              </button>
              <button
                type="button"
                onClick={() => setLatexSource(SAMPLE_LATEX_SNIPPET)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-slate-100 text-slate-700 hover:bg-slate-200"
              >
                <Sparkles className="w-3.5 h-3.5 text-blue-900" />
                Load Example LaTeX
              </button>
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeHeader}
                onChange={(e) => setIncludeHeader(e.target.checked)}
                className="rounded border-slate-300 text-blue-900"
              />
              <span>Use structured Header &amp; Abstract card (when detected)</span>
            </label>
          </div>

          <textarea
            value={latexSource}
            onChange={(e) => setLatexSource(e.target.value)}
            placeholder="Paste your entire LaTeX manuscript here (\documentclass, \title, \section, $...$, \begin{equation}, \begin{tabular}, \bibitem...)"
            rows={13}
            spellCheck={false}
            className="w-full p-3.5 font-mono-tabular text-xs leading-relaxed text-slate-900 bg-slate-50 border border-slate-200 rounded-lg outline-none focus:border-blue-900 focus:bg-white resize-y"
          />

          {preview ? (
            <div className="p-3 rounded-lg bg-blue-50/60 border border-blue-200/80 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <span className="font-semibold text-blue-950">
                  Detected:
                </span>
                <span>{preview.stats.sections} sections</span>
                <span>·</span>
                <span>{preview.stats.paragraphs} paragraphs</span>
                <span>·</span>
                <span>{preview.stats.equations} equations</span>
                <span>·</span>
                <span>{preview.stats.tables} tables</span>
                {preview.stats.figures > 0 && (
                  <>
                    <span>·</span>
                    <span>{preview.stats.figures} figures</span>
                  </>
                )}
                <span>·</span>
                <span>{preview.stats.lists} lists</span>
                {preview.stats.blocks > 0 && (
                  <>
                    <span>·</span>
                    <span>{preview.stats.blocks} code/theorems</span>
                  </>
                )}
                <span>·</span>
                <span>{preview.stats.references} references</span>
              </div>
              {preview.title && (
                <span className="text-[11px] text-slate-500 truncate max-w-[260px]">
                  Title: {preview.title}
                </span>
              )}
            </div>
          ) : (
            <div className="text-[11px] text-slate-500">
              Supports Overleaf manuscripts: custom{' '}
              <span className="font-mono-tabular">\newcommand</span> macros,{' '}
              <span className="font-mono-tabular">authblk / IEEEtran</span> authors,{' '}
              <span className="font-mono-tabular">\label / \ref / \eqref</span>,{' '}
              inline <span className="font-mono-tabular">$...$</span> &amp;{' '}
              <span className="font-mono-tabular">align / equation</span>,{' '}
              <span className="font-mono-tabular">tabularx / longtable</span>,{' '}
              figures, algorithms, theorems, nested lists,{' '}
              <span className="font-mono-tabular">\bibitem</span> &amp; BibTeX.
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-md text-xs font-medium text-slate-600 hover:bg-slate-200/70"
          >
            Cancel
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {onInsertIntoCurrent && <button
              type="button"
              disabled={!preview}
              onClick={() => {
                if (!preview) return;
                onInsertIntoCurrent(preview);
                onClose();
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-45"
            >
              <CornerDownLeft className="w-3.5 h-3.5 text-slate-600" />
              Insert into Current Paper
            </button>}

            <button
              type="button"
              disabled={!preview}
              onClick={() => {
                if (!preview) return;
                onImportBlankPaper(preview);
                onClose();
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 shadow-2xs disabled:opacity-45"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              Open in Empty Paper (No Template)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
