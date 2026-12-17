import React from 'react';
import { Check, CheckCircle2, ZoomIn, ZoomOut } from 'lucide-react';
import { DocumentStats, TemplateId } from '../types/paper';
import { getShortcutLabel } from '../utils/shortcuts';
import { countWords } from '../utils/academicHelpers';
import { WordDetails } from './WordDetails';

// Native selection also covers the title, abstract and read-only paper view.
function selectedPaperText() {
  const field = document.activeElement;
  if (field instanceof HTMLTextAreaElement || field instanceof HTMLInputElement) {
    if (!field.closest('.paper-prose')) return '';
    return field.value.slice(field.selectionStart ?? 0, field.selectionEnd ?? 0);
  }
  const selection = document.getSelection();
  if (!selection?.rangeCount || selection.isCollapsed) return '';
  const node = selection.getRangeAt(0).commonAncestorContainer;
  const container = node instanceof Element ? node : node.parentElement;
  return container?.closest('.paper-prose') ? selection.toString() : '';
}

export function SelectedWordCount() {
  const [words, setWords] = React.useState(0);
  React.useEffect(() => {
    let frame = 0;
    const update = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        setWords(countWords(selectedPaperText()));
      });
    };
    update();
    document.addEventListener('selectionchange', update);
    document.addEventListener('select', update);
    document.addEventListener('focusin', update);
    document.addEventListener('focusout', update);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('selectionchange', update);
      document.removeEventListener('select', update);
      document.removeEventListener('focusin', update);
      document.removeEventListener('focusout', update);
    };
  }, []);

  if (!words) return null;
  return (
    <span role="status" className="whitespace-nowrap rounded bg-blue-100 px-2 py-0.5 text-xs font-medium text-blue-900 tabular-nums">
      {words.toLocaleString()} {words === 1 ? 'word' : 'words'} selected
    </span>
  );
}

interface StatusBarProps {
  writingChecks:React.ReactNode;
  countedText: string;
  paragraphCount: number;
  fileDirty: boolean;
  fileName: string | null;
  stats: DocumentStats;
  zoom: number;
  lastSavedAt: string;
  hasActivePaper?: boolean;
  templateId?: TemplateId;
  onFit:()=>void;
  onChangeZoom: (z: number) => void;
  onOpenReferencesTab: () => void;
}

export const StatusBar: React.FC<StatusBarProps> = ({
  writingChecks, countedText, paragraphCount, fileDirty, fileName,
  stats,
  zoom,
  lastSavedAt,
  hasActivePaper = true,
  templateId = 'ieee',
  onFit, onChangeZoom,
  onOpenReferencesTab,
}) => {
  const isBlankTemplate = templateId === 'blank';
  const meetsRefMinimum = stats.referenceCount >= 15;
  const savedTime = lastSavedAt
    ? new Date(lastSavedAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'Just now';

  return (
    <footer className="editor-status no-print h-8 bg-slate-50 border-t border-slate-200 px-3 flex items-center justify-between text-xs text-slate-600 shrink-0 select-none z-20">
      {/* Left: Document Metrics */}
      <div className="flex items-center gap-3 font-mono-tabular whitespace-nowrap overflow-x-auto">
        <span className="page-total">Pages: {stats.pageCount}</span>
        <span className="text-slate-300" aria-hidden="true">
          ·
        </span>
        <WordDetails total={stats.wordCount} text={countedText} paragraphs={paragraphCount} selection={selectedPaperText}/>
        <SelectedWordCount />
        {writingChecks}
        <span className="text-slate-300" aria-hidden="true">
          ·
        </span>
        <span className="extra-stat">
          Figures: {stats.figureCount} · Tables: {stats.tableCount}
        </span>
        <span className="text-slate-300" aria-hidden="true">
          ·
        </span>
        <button
          type="button"
          onClick={onOpenReferencesTab}
          className={`extra-stat inline-flex items-center gap-1 font-medium transition-colors ${
            isBlankTemplate
              ? 'text-slate-600 hover:text-slate-900'
              : meetsRefMinimum
                ? 'text-emerald-700 hover:text-emerald-800'
                : 'text-amber-700 hover:text-amber-800'
          }`}
          data-tooltip={
            isBlankTemplate
              ? 'Open References Manager'
              : 'Manage References (15+ Recommended)'
          }
          data-shortcut={getShortcutLabel('sidebarReferences')}
          data-tooltip-pos="top"
        >
          {!isBlankTemplate && meetsRefMinimum && (
            <CheckCircle2 className="w-3.5 h-3.5" />
          )}
          <span>
            References: {stats.referenceCount}
            {!isBlankTemplate && (meetsRefMinimum ? ' (Target met)' : ' / 15 suggested')}
          </span>
        </button>
      </div>

      {/* Right: Auto-Saved Status & Zoom Slider (75% - 150%) */}
      <div className="flex items-center gap-4 shrink-0">
        <div className="flex items-center gap-1 text-slate-500" title={`Local draft saved at ${savedTime}. ${fileName || 'Use Save to create a project file.'}`}>
          {hasActivePaper ? (
            fileDirty ? <span className="inline-flex items-center gap-1.5 font-medium text-amber-800">
              <span className="w-2 h-2 bg-amber-500 rounded-full"/>{fileName ? 'Unsaved changes' : 'Draft only'}
            </span> : <><Check className="w-3.5 h-3.5 text-emerald-700" /><span>File saved</span></>
          ) : (
            <span>Unsaved draft · Start typing to save</span>
          )}
        </div>

        <div className="flex items-center gap-1.5 border-l border-slate-200 pl-3">
          <button type="button" aria-label="Fit page width" onClick={onFit} className="rounded px-1 py-0.5 font-medium text-blue-900 hover:bg-blue-100">Fit</button>
          <button
            type="button"
            onClick={() => onChangeZoom(Math.max(25, zoom - 10))}
            className="p-0.5 text-slate-500 hover:text-slate-900"
            data-tooltip="Zoom Out"
            data-shortcut={getShortcutLabel('zoomOut')}
            data-tooltip-pos="top"
            aria-label="Zoom Out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <input
            type="range"
            min={25}
            max={200}
            step={1}
            value={zoom}
            onChange={(e) => onChangeZoom(Number(e.target.value))}
            aria-label="Paper Zoom Percentage"
            className="w-24 accent-blue-900 cursor-pointer"
          />
          <button
            type="button"
            onClick={() => onChangeZoom(Math.min(200, zoom + 10))}
            className="p-0.5 text-slate-500 hover:text-slate-900"
            data-tooltip="Zoom In"
            data-shortcut={getShortcutLabel('zoomIn')}
            data-tooltip-pos="top"
            aria-label="Zoom In"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onChangeZoom(100)}
            className="w-10 text-right font-mono-tabular text-slate-700 hover:text-blue-900 font-medium"
            data-tooltip="Reset Zoom to 100%"
            data-shortcut={getShortcutLabel('zoomReset')}
            data-tooltip-pos="top"
            aria-label="Reset Zoom to 100%"
          >
            {zoom}%
          </button>
        </div>
      </div>
    </footer>
  );
};
