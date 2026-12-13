import React from 'react';
import { Check, CheckCircle2, ZoomIn, ZoomOut } from 'lucide-react';
import { DocumentStats, TemplateId } from '../types/paper';
import { getShortcutLabel } from '../utils/shortcuts';

interface StatusBarProps {
  stats: DocumentStats;
  zoom: number;
  lastSavedAt: string;
  hasActivePaper?: boolean;
  templateId?: TemplateId;
  onChangeZoom: (z: number) => void;
  onOpenReferencesTab: () => void;
}

export const StatusBar: React.FC<StatusBarProps> = ({
  stats,
  zoom,
  lastSavedAt,
  hasActivePaper = true,
  templateId = 'ieee',
  onChangeZoom,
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
    <footer className="no-print h-8 bg-slate-50 border-t border-slate-200 px-3 flex items-center justify-between text-xs text-slate-600 shrink-0 select-none z-20">
      {/* Left: Document Metrics */}
      <div className="flex items-center gap-3 font-mono-tabular whitespace-nowrap overflow-x-auto">
        <span>Pages: {stats.pageCount}</span>
        <span className="text-slate-300" aria-hidden="true">
          ·
        </span>
        <span>Words: {stats.wordCount.toLocaleString()}</span>
        <span className="text-slate-300" aria-hidden="true">
          ·
        </span>
        <span>
          Figures: {stats.figureCount} · Tables: {stats.tableCount}
        </span>
        <span className="text-slate-300" aria-hidden="true">
          ·
        </span>
        <button
          type="button"
          onClick={onOpenReferencesTab}
          className={`inline-flex items-center gap-1 font-medium transition-colors ${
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
            {!isBlankTemplate && (meetsRefMinimum ? ' (Ready)' : ' / 15 min')}
          </span>
        </button>
      </div>

      {/* Right: Auto-Saved Status & Zoom Slider (75% - 150%) */}
      <div className="flex items-center gap-4 shrink-0">
        <div className="hidden sm:flex items-center gap-1 text-slate-500">
          {hasActivePaper ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-700" />
              <span>Auto-Saved · {savedTime}</span>
            </>
          ) : (
            <span>Unsaved draft · Start typing to save</span>
          )}
        </div>

        <div className="flex items-center gap-1.5 border-l border-slate-200 pl-3">
          <button
            type="button"
            onClick={() => onChangeZoom(Math.max(75, zoom - 10))}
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
            min={75}
            max={150}
            step={5}
            value={zoom}
            onChange={(e) => onChangeZoom(Number(e.target.value))}
            aria-label="Paper Zoom Percentage"
            className="w-24 accent-blue-900 cursor-pointer"
          />
          <button
            type="button"
            onClick={() => onChangeZoom(Math.min(150, zoom + 10))}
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
