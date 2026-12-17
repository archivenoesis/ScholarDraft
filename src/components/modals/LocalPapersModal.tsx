import React, { useState } from 'react';
import { X, Trash2, FilePlus2, FolderOpen, FileText, Check } from 'lucide-react';
import { SavedPaperEntry } from '../../utils/localLibrary';
import { TemplateId } from '../../types/paper';
import { TEMPLATE_METADATA } from '../../utils/academicHelpers';

interface LocalPapersModalProps {
  mode: 'new' | 'recent';
  activePaperId: string;
  savedPapers: SavedPaperEntry[];
  onClose: () => void;
  onOpenSavedPaper: (entry: SavedPaperEntry) => void;
  onDeleteSavedPaper: (id: string) => void;
  onStartNewPaper: (templateId: TemplateId, name: string) => void;
  onOpenFile: () => void;
}

export function LocalPapersModal({
  mode, activePaperId, savedPapers, onClose, onOpenSavedPaper, onDeleteSavedPaper, onStartNewPaper, onOpenFile,
}: LocalPapersModalProps) {
  const [template, setTemplate] = useState<TemplateId>('blank');
  const [name, setName] = useState('');
  const creating = mode === 'new';
  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="project-title" className="w-full max-w-lg max-h-[88vh] flex flex-col bg-white rounded-xl shadow-xl overflow-hidden text-slate-900">
        <header className="flex items-center gap-2 px-5 py-4 border-b border-slate-200">
          {creating ? <FilePlus2 size={18} /> : <FolderOpen size={18} />}
          <h2 id="project-title" className="font-semibold text-sm">{creating ? 'New Project' : 'Recent Projects'}</h2>
          <button className="ml-auto text-slate-500" aria-label="Close" onClick={onClose}><X size={17}/></button>
        </header>
        {creating ? (
          <form className="project-create p-5 space-y-4 text-xs overflow-y-auto" onSubmit={e => {
            e.preventDefault();
            onStartNewPaper(template, name.trim());
          }}>
            <label className="block font-medium">Project name
              <input autoFocus placeholder="Untitled project" value={name} onChange={e => setName(e.target.value)}
                className="block w-full rounded-md border border-slate-300 mt-2 px-3 py-2 text-sm outline-blue-800"/>
            </label>
            <fieldset>
              <legend className="font-medium mb-2">Start with</legend>
              <div className="grid grid-cols-2 gap-2">
                {(Object.keys(TEMPLATE_METADATA) as TemplateId[]).map(id => (
                  <button key={id} type="button" aria-pressed={id === template} onClick={() => setTemplate(id)}
                    className="flex items-center text-left gap-2 border border-slate-200 rounded-md px-3 py-3 hover:bg-slate-50 aria-pressed:bg-blue-50 aria-pressed:border-blue-800 aria-pressed:text-blue-900">
                    <FileText size={15} />{TEMPLATE_METADATA[id].shortName}
                    {template === id && <Check size={14} className="ml-auto" />}
                  </button>
                ))}
              </div>
            </fieldset>
            <p className="text-slate-600 leading-5">Your current draft stays in Recent Projects. The new project starts with its own file and undo history.</p>
            <div className="sticky bottom-0 bg-white flex justify-end gap-2 py-1">
              <button type="button" className="px-4 py-2 border rounded-md border-slate-200" onClick={onClose}>Cancel</button>
              <button className="rounded-md bg-blue-900 text-white px-4 py-2 font-medium">Create Project</button>
            </div>
          </form>
        ) : (
        <div className="overflow-y-auto p-4">
          {savedPapers.length === 0 ? (
            <p className="text-xs text-slate-600 text-center py-8">No recent projects on this device.</p>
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
                          {entry.docState.filenameMeta.useAutoConvention ? entry.title : entry.filename}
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
                      {!isActive && <button
                        type="button"
                        onClick={() => {
                          if (window.confirm(`Remove “${entry.title}” from Recent Projects? This deletes the local draft.`)) onDeleteSavedPaper(entry.id);
                        }}
                        data-tooltip="Delete from Local Library"
                        aria-label="Delete Paper"
                        className="p-1.5 rounded text-slate-400 hover:text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        )}
        {!creating && <div className="flex justify-end px-5 py-3 border-t border-slate-200">
          <button className="inline-flex items-center gap-2 text-blue-900 text-xs font-medium" onClick={() => { onClose(); onOpenFile(); }}>
            <FolderOpen size={15}/> Open File…
          </button>
        </div>}
      </div>
    </div>
  );
}
