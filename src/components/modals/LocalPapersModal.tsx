import React, { useRef } from 'react';
import {
  X,
  Save,
  FolderOpen,
  Download,
  Trash2,
  FilePlus2,
  CopyPlus,
  HardDrive,
  LogOut,
  CheckCircle2,
  FileCode2,
} from 'lucide-react';
import { SavedPaperEntry } from '../../utils/localLibrary';
import { TemplateId } from '../../types/paper';
import { TEMPLATE_METADATA } from '../../utils/academicHelpers';
import { getDesktopBridge, isDesktopApp } from '../../utils/desktopBridge';
import { getShortcutLabel } from '../../utils/shortcuts';

interface LocalPapersModalProps {
  isOpen: boolean;
  activePaperId: string;
  hasActivePaper: boolean;
  currentTitle: string;
  currentFilename: string;
  linkedFileName: string | null;
  savedPapers: SavedPaperEntry[];
  onClose: () => void;
  onSaveCurrent: () => void;
  onSaveAsCopy: () => void;
  onSaveAsDocx: () => void;
  onSaveToComputer: () => void;
  onOpenFromComputer: (file: File) => void;
  onOpenFromDesktop?: () => void;
  onOpenSavedPaper: (entry: SavedPaperEntry) => void;
  onDownloadSavedDocx: (entry: SavedPaperEntry) => void;
  onDownloadSavedPaper: (entry: SavedPaperEntry) => void;
  onDeleteSavedPaper: (id: string) => void;
  onStartNewPaper: (templateId: TemplateId) => void;
  onOpenLatexImport: () => void;
  onSaveAndExit: () => void;
}

export const LocalPapersModal: React.FC<LocalPapersModalProps> = ({
  isOpen,
  activePaperId,
  hasActivePaper,
  currentTitle,
  currentFilename,
  linkedFileName,
  savedPapers,
  onClose,
  onSaveCurrent,
  onSaveAsCopy,
  onSaveAsDocx,
  onSaveToComputer,
  onOpenFromComputer,
  onOpenFromDesktop,
  onOpenSavedPaper,
  onDownloadSavedDocx,
  onDownloadSavedPaper,
  onDeleteSavedPaper,
  onStartNewPaper,
  onOpenLatexImport,
  onSaveAndExit,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[1px] p-4">
      <div className="w-full max-w-2xl bg-white rounded-xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[86vh]">
        {/* Header */}
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Local Papers &amp; Device Storage
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Save papers locally on this device or save/open portable{' '}
              <span className="font-mono-tabular">.scholardraft.json</span> files on your drive.
            </p>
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

        {/* Active Paper Actions */}
        <div className="p-4 bg-blue-50/40 border-b border-slate-200 space-y-3">
          {hasActivePaper ? (
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-blue-900">
                  Currently Open
                </div>
                <div className="text-sm font-semibold text-slate-900 truncate">
                  {currentTitle}
                </div>
                <div className="text-xs text-slate-500 truncate mt-0.5">
                  {currentFilename}
                  {linkedFileName && (
                    <span className="ml-2 inline-flex items-center gap-1 text-emerald-700 font-medium">
                      <CheckCircle2 className="w-3 h-3" /> Linked to {linkedFileName}
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={onSaveAndExit}
                className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100"
              >
                <LogOut className="w-3.5 h-3.5" />
                Save &amp; Exit
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3">
              <div className="text-xs text-slate-600">
                No active saved paper open. Start typing, choose a template below, or open a file from your computer.
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onSaveCurrent}
              data-tooltip="Save to Local Library"
              data-shortcut={getShortcutLabel('saveLocal')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium text-white bg-blue-900 hover:bg-blue-800 shadow-2xs"
            >
              <Save className="w-3.5 h-3.5" />
              Save to Local Library
            </button>

            <button
              type="button"
              onClick={onSaveAsDocx}
              data-tooltip="Save as Word (.docx)"
              data-shortcut={getShortcutLabel('exportDocx')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold text-blue-950 bg-blue-50 border border-blue-200 hover:bg-blue-100"
            >
              <Download className="w-3.5 h-3.5 text-blue-900" />
              Save as Word (.docx)
            </button>

            <button
              type="button"
              onClick={onSaveAsCopy}
              data-tooltip="Duplicate as New Saved Paper"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100"
            >
              <CopyPlus className="w-3.5 h-3.5 text-slate-500" />
              Save Copy
            </button>

            <button
              type="button"
              onClick={onSaveToComputer}
              data-tooltip="Save .scholardraft.json to Device Drive"
              data-shortcut={getShortcutLabel('saveProjectFile')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100"
            >
              <HardDrive className="w-3.5 h-3.5 text-emerald-700" />
              Save Project (.json)
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept=".json,.scholardraft.json,application/json"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  onOpenFromComputer(f);
                  onClose();
                }
                e.target.value = '';
              }}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => {
                if (isDesktopApp() && onOpenFromDesktop) {
                  onOpenFromDesktop();
                  onClose();
                } else {
                  fileInputRef.current?.click();
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100"
            >
              <FolderOpen className="w-3.5 h-3.5 text-amber-700" />
              Open File from Computer
            </button>

            {isDesktopApp() && (
              <button
                type="button"
                onClick={() => void getDesktopBridge()?.openDocsFolder()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100"
              >
                <HardDrive className="w-3.5 h-3.5 text-slate-600" />
                Open ScholarDraft Folder
              </button>
            )}
          </div>
        </div>

        {/* Saved Local Papers List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Saved Papers on This Device ({savedPapers.length})
            </h3>
          </div>

          {savedPapers.length === 0 ? (
            <div className="py-8 px-4 text-center border border-dashed border-slate-200 rounded-lg bg-slate-50/50 text-xs text-slate-500">
              No saved papers in your local library yet. Click{' '}
              <strong className="text-slate-700">Save to Local Library</strong> above to store this paper for quick reopening anytime.
            </div>
          ) : (
            <div className="space-y-2">
              {savedPapers.map((entry) => {
                const isActive = entry.id === activePaperId;
                const tplMeta = TEMPLATE_METADATA[entry.templateId];
                const formattedDate = new Date(entry.updatedAt).toLocaleString([], {
                  month: 'short',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                });

                return (
                  <div
                    key={entry.id}
                    className={`p-3 rounded-lg border flex items-center justify-between gap-3 transition-colors ${
                      isActive
                        ? 'bg-blue-50/50 border-blue-900/30'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-slate-900 truncate">
                          {entry.title}
                        </span>
                        {isActive && (
                          <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-blue-900 text-white rounded">
                            Open
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="font-medium text-slate-700">
                          {tplMeta?.shortName || entry.templateId.toUpperCase()}
                        </span>
                        <span>·</span>
                        <span>{entry.wordCount.toLocaleString()} words</span>
                        <span>·</span>
                        <span>Saved {formattedDate}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {!isActive && (
                        <button
                          type="button"
                          onClick={() => {
                            onOpenSavedPaper(entry);
                            onClose();
                          }}
                          className="px-2.5 py-1 rounded text-xs font-medium text-white bg-blue-900 hover:bg-blue-800"
                        >
                          Open
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onDownloadSavedDocx(entry)}
                        data-tooltip="Save as Word (.docx) for Word or Google Docs"
                        className="px-2 py-1 rounded text-[11px] font-medium text-blue-950 bg-blue-50 border border-blue-200 hover:bg-blue-100"
                      >
                        .docx
                      </button>
                      <button
                        type="button"
                        onClick={() => onDownloadSavedPaper(entry)}
                        data-tooltip="Download .scholardraft.json Project File"
                        aria-label="Download Project File"
                        className="p-1.5 rounded text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteSavedPaper(entry.id)}
                        data-tooltip="Delete from Local Library"
                        aria-label="Delete Paper"
                        className="p-1.5 rounded text-slate-400 hover:text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer: Start New Paper */}
        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-medium text-slate-500 inline-flex items-center gap-1 mr-1">
              <FilePlus2 className="w-3.5 h-3.5" /> New Blank:
            </span>
            {(Object.keys(TEMPLATE_METADATA) as TemplateId[]).map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  onStartNewPaper(id);
                  onClose();
                }}
                className="px-2 py-1 rounded text-[11px] font-medium bg-white border border-slate-200 text-slate-700 hover:border-blue-900/50 hover:text-blue-950"
              >
                {TEMPLATE_METADATA[id].shortName}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenLatexImport();
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium bg-blue-50 border border-blue-200 text-blue-900 hover:bg-blue-100"
            >
              <FileCode2 className="w-3 h-3" />
              Paste LaTeX
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1 rounded text-xs font-medium text-slate-600 hover:bg-slate-200/70"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
