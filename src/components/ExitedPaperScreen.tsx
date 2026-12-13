import React, { useRef } from 'react';
import {
  CheckCircle2,
  FileText,
  Eye,
  Download,
  FolderOpen,
  Trash2,
  ArrowRight,
  FilePlus2,
} from 'lucide-react';
import { SavedPaperEntry } from '../utils/localLibrary';
import { TemplateId } from '../types/paper';
import { TEMPLATE_METADATA } from '../utils/academicHelpers';

interface ExitedPaperScreenProps {
  lastSavedTitle: string;
  lastSavedFilename: string;
  lastSavedAt: string;
  wordCount: number;
  savedPapers: SavedPaperEntry[];
  onResumeEditing: () => void;
  onViewPaper: () => void;
  onDownloadCurrentDocx: () => void;
  onDownloadCurrentFile: () => void;
  onOpenFromComputer: (file: File) => void;
  onOpenSavedPaper: (entry: SavedPaperEntry) => void;
  onDownloadSavedDocx: (entry: SavedPaperEntry) => void;
  onDownloadSavedPaper: (entry: SavedPaperEntry) => void;
  onDeleteSavedPaper: (id: string) => void;
  onStartNewPaper: (templateId: TemplateId) => void;
}

export const ExitedPaperScreen: React.FC<ExitedPaperScreenProps> = ({
  lastSavedTitle,
  lastSavedFilename,
  lastSavedAt,
  wordCount,
  savedPapers,
  onResumeEditing,
  onViewPaper,
  onDownloadCurrentDocx,
  onDownloadCurrentFile,
  onOpenFromComputer,
  onOpenSavedPaper,
  onDownloadSavedDocx,
  onDownloadSavedPaper,
  onDeleteSavedPaper,
  onStartNewPaper,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const savedTime = lastSavedAt
    ? new Date(lastSavedAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'Just now';

  return (
    <div className="min-h-screen w-screen bg-[#e6ebf2] flex flex-col items-center justify-start py-10 px-4 overflow-y-auto">
      <div className="w-full max-w-3xl space-y-6">
        {/* Saved & Safe to Exit Banner */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
                  Saved Locally · {savedTime}
                </div>
                <h1 className="text-lg font-bold text-slate-900 mt-0.5">
                  {lastSavedTitle}
                </h1>
                <p className="text-xs text-slate-500 mt-1">
                  <span className="font-mono-tabular text-slate-700">
                    {lastSavedFilename}
                  </span>{' '}
                  · {wordCount.toLocaleString()} words. Your paper is saved in this browser. Download as <strong className="text-slate-700">.docx</strong> to continue editing in Microsoft Word or Google Docs.
                </p>
              </div>
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-slate-100 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onResumeEditing}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 shadow-2xs"
            >
              <ArrowRight className="w-3.5 h-3.5" />
              Resume Editing
            </button>

            <button
              type="button"
              onClick={onDownloadCurrentDocx}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold text-blue-950 bg-blue-50 border border-blue-200 hover:bg-blue-100"
            >
              <Download className="w-3.5 h-3.5 text-blue-900" />
              Download Word (.docx)
            </button>

            <button
              type="button"
              onClick={onViewPaper}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200"
            >
              <Eye className="w-3.5 h-3.5 text-blue-900" />
              View Paper
            </button>

            <button
              type="button"
              onClick={onDownloadCurrentFile}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50"
            >
              <Download className="w-3.5 h-3.5 text-slate-500" />
              Project Backup (.json)
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept=".json,.scholardraft.json,application/json"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onOpenFromComputer(f);
                e.target.value = '';
              }}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50"
            >
              <FolderOpen className="w-3.5 h-3.5 text-amber-700" />
              Open File from Computer
            </button>
          </div>
        </div>

        {/* Saved Local Papers */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-blue-900" />
              <h2 className="text-xs font-bold uppercase tracking-wide text-slate-700">
                Your Saved Local Papers ({savedPapers.length})
              </h2>
            </div>
          </div>

          <div className="divide-y divide-slate-100">
            {savedPapers.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No additional saved papers yet.
              </div>
            ) : (
              savedPapers.map((entry) => {
                const tpl = TEMPLATE_METADATA[entry.templateId];
                const updated = new Date(entry.updatedAt).toLocaleString([], {
                  month: 'short',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                });
                return (
                  <div
                    key={entry.id}
                    className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/80 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 truncate">
                        {entry.title}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {tpl?.shortName || entry.templateId.toUpperCase()} ·{' '}
                        {entry.wordCount.toLocaleString()} words · Saved {updated}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onOpenSavedPaper(entry)}
                        className="px-3 py-1 rounded text-xs font-medium text-white bg-blue-900 hover:bg-blue-800"
                      >
                        Open
                      </button>
                      <button
                        type="button"
                        onClick={() => onDownloadSavedDocx(entry)}
                        title="Download Word (.docx) to edit in Microsoft Word or Google Docs"
                        className="px-2.5 py-1 rounded text-[11px] font-medium text-blue-950 bg-blue-50 border border-blue-200 hover:bg-blue-100"
                      >
                        .docx
                      </button>
                      <button
                        type="button"
                        onClick={() => onDownloadSavedPaper(entry)}
                        title="Download .scholardraft.json project file"
                        className="p-1.5 rounded text-slate-500 hover:text-slate-900 hover:bg-slate-200/60"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteSavedPaper(entry.id)}
                        title="Delete from local library"
                        className="p-1.5 rounded text-slate-400 hover:text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-medium text-slate-500 inline-flex items-center gap-1 mr-1">
              <FilePlus2 className="w-3.5 h-3.5" /> Start New Paper:
            </span>
            {(Object.keys(TEMPLATE_METADATA) as TemplateId[]).map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => onStartNewPaper(id)}
                className="px-2.5 py-1 rounded text-[11px] font-medium bg-white border border-slate-200 text-slate-700 hover:border-blue-900/50 hover:text-blue-950"
              >
                {TEMPLATE_METADATA[id].shortName}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
