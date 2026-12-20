import React, { useState } from 'react';
import logo from '../scholardraft.svg';
import { ArrowLeft, ArrowRight, ScanText, UploadCloud, Clock3, Download, FileCode2, FilePlus2, FileText, FolderOpen, MoreHorizontal, Pin, RefreshCw, Search, Trash2 } from 'lucide-react';
import type { SavedPaperEntry } from '../utils/localLibrary';
import { TEMPLATE_METADATA } from '../utils/academicHelpers';

import ResearchPanel, { desktopChecks, DesktopNotice } from './CheckEntry';
import { FaqButton } from './Faq';

interface HomePageProps {
  desktopVersion: string | null;
  onCheckForUpdates?: () => void;
  savedPapers: SavedPaperEntry[];
  onStartNewPaper: () => void;
  onOpenFile: () => void;
  onImportPdf: () => void;
  onOpenLatexImport: () => void;
  onOpenSavedPaper: (entry: SavedPaperEntry) => void;
  onDownloadSavedDocx: (entry: SavedPaperEntry) => void;
  onDownloadSavedPaper: (entry: SavedPaperEntry) => void;
  onDeleteSavedPaper: (id: string) => void;
}

const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const pinKey = 'scholardraft_pinned_projects_v1';

export function HomePage(props: HomePageProps) {
  const [checker,setChecker]=useState<true|File>();
  const [dragging,setDragging]=useState(false);
  const [query, setQuery] = useState('');
  const [menu, setMenu] = useState<string | null>(null);
  const [pins, setPins] = useState<string[]>(() => {
    try {
      const ids = JSON.parse(localStorage.getItem(pinKey) || '[]');
      return Array.isArray(ids) ? ids : [];
    } catch { return []; }
  });
  const togglePin = (id: string) => {
    const next = pins.includes(id) ? pins.filter(p => p !== id) : [...pins, id];
    setPins(next);
    try { localStorage.setItem(pinKey, JSON.stringify(next)); }
    catch { window.alert('Pins are available for this session only. Local storage is unavailable.'); }
  };
  const papers = [...props.savedPapers].sort((a, b) =>
    Number(pins.includes(b.id)) - Number(pins.includes(a.id)) || Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    .filter(p => [p.filename, p.title, p.templateId].join(' ').toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <main className="h-dvh overflow-y-auto bg-slate-50 text-slate-900"
      onDragOver={e=>e.preventDefault()} onDrop={e=>e.preventDefault()}
      onClick={() => setMenu(null)} onKeyDown={e => { if (e.key === 'Escape') setMenu(null); }}>
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-5xl mx-auto px-3 sm:px-6 py-4 flex flex-wrap items-center gap-2 sm:gap-3">
          <img src={logo} alt="" width={36} height={36} />
          <span className="font-display text-lg font-bold tracking-tight">ScholarDraft</span>
          <span className="border-l border-slate-200 pl-3 text-sm text-slate-500">{checker?'AI Check':'Home'}</span>
          <FaqButton className="ml-auto"/>
          {props.onCheckForUpdates && !checker && <div className="ml-auto flex items-center gap-3">
            {props.desktopVersion && <span className="text-xs text-slate-500">v{props.desktopVersion}</span>}
            <button type="button" onClick={props.onCheckForUpdates}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-blue-900 hover:bg-blue-50">
              <RefreshCw size={14}/> Check for Updates
            </button>
          </div>}
          {checker&&<button className="ml-auto flex items-center gap-2 text-sm font-medium text-blue-900 hover:underline" onClick={()=>setChecker(undefined)}>
            <ArrowLeft size={16}/> Back to projects
          </button>}
        </div>
      </header>
      {checker?<React.Suspense fallback={<p role="status" className="p-10 text-center">Opening AI Check…</p>}>
        <ResearchPanel home initialFile={checker===true?undefined:checker}/>
      </React.Suspense>:<div className="max-w-5xl mx-auto px-4 sm:px-6 pt-10 sm:pt-16 pb-40">
        <h1 className="font-display text-3xl font-semibold tracking-tight">Your projects</h1>
        <div className="flex flex-wrap gap-3 mt-6 mb-7 text-sm font-medium">
          <button onClick={props.onStartNewPaper} className="flex gap-2 items-center rounded-lg px-5 py-3 bg-blue-900 text-white hover:bg-blue-800 shadow-sm">
            <FilePlus2 size={18}/> New Project
          </button>
          <button onClick={props.onOpenFile} className="flex gap-2 items-center rounded-lg px-5 py-3 bg-white border border-slate-300 hover:bg-blue-50 shadow-sm">
            <FolderOpen size={18} className="text-blue-900"/> Open File
          </button>
          <button onClick={props.onImportPdf} className="flex gap-2 items-center rounded-lg px-3 py-3 text-slate-600 hover:bg-slate-100">
            <FileText size={17}/> Import PDF
          </button>
          <button onClick={props.onOpenLatexImport} className="flex gap-2 items-center rounded-lg px-3 py-3 text-slate-600 hover:bg-slate-100">
            <FileCode2 size={17}/> Import LaTeX
          </button>
        </div>
        {desktopChecks ? <button type="button" aria-label="AI Check" onClick={()=>setChecker(true)}
          onDragOver={e=>{e.preventDefault();setDragging(true);}}
          onDragLeave={e=>{if(!(e.relatedTarget instanceof Node)||!e.currentTarget.contains(e.relatedTarget))setDragging(false);}}
          onDrop={e=>{e.preventDefault();setDragging(false);if(e.dataTransfer.files.length)setChecker(e.dataTransfer.files[0]);}}
          className={'mb-10 w-full rounded-xl border px-5 py-4 text-left flex items-center gap-4 transition-colors '+(dragging?'bg-blue-100 border-blue-700':'border-blue-200 bg-blue-50 hover:bg-blue-100')}>
          <span className="rounded-lg bg-blue-950 text-white p-3">{dragging?<UploadCloud/>:<ScanText/>}</span>
          <span className="flex-1"><strong className="block text-blue-950">AI Check</strong>
            <span className="text-sm text-slate-600">Drop a PDF here or open the checker to choose a file.</span></span>
          <ArrowRight size={20} className="text-blue-900"/>
        </button> : <DesktopNotice home />}
        <section aria-label="Recent Projects">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <h2 className="flex items-center gap-2 font-semibold"><Clock3 size={17} className="text-slate-500"/> Recent Projects</h2>
            {props.savedPapers.length > 0 && <label className="flex gap-2 items-center bg-white rounded-lg border border-slate-200 px-3 py-2 focus-within:ring-2 ring-blue-700">
              <Search size={16} className="text-slate-400"/>
              <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search projects" aria-label="Search projects" className="bg-transparent text-sm outline-none"/>
            </label>}
          </div>
          <div className="rounded-xl border border-slate-200 bg-white shadow-sm divide-y divide-slate-100">
            {!papers.length && <div className="text-center py-14 px-5">
              <FileText size={32} className="mx-auto mb-4 text-slate-400"/>
              <p className="font-medium">{props.savedPapers.length ? 'No matching projects' : 'No recent projects yet'}</p>
              <p className="text-sm text-slate-500 mt-1">{props.savedPapers.length ? 'Try another name or template.' : 'Create a project or open a file to see it here.'}</p>
            </div>}
            {papers.map(entry => {
              const name = entry.docState.filenameMeta?.useAutoConvention ? entry.title : entry.filename || entry.title;
              const time = Date.parse(entry.updatedAt);
              const updated = Number.isFinite(time) ? date.format(time) : 'Date unavailable';
              return <div key={entry.id} className="relative flex items-center pr-3 rounded-lg hover:bg-blue-50/60">
                <button data-recent-project aria-label={'Open ' + name} onClick={() => props.onOpenSavedPaper(entry)}
                  className="flex flex-1 min-w-0 items-center text-left gap-4 px-4 sm:px-5 py-4">
                  <span className="p-2.5 bg-blue-50 text-blue-900 rounded-lg"><FileText size={20}/></span>
                  <span className="flex-1 min-w-0">
                    <span className="block truncate text-sm font-semibold" title={name}>{name}</span>
                    <span className="block truncate text-xs text-slate-500 mt-1">
                      {TEMPLATE_METADATA[entry.templateId]?.shortName} · {(entry.wordCount ?? 0).toLocaleString()} words
                      {entry.title !== name && ' · ' + entry.title}
                    </span>
                    <span className="sm:hidden block text-xs text-slate-500 mt-1">{updated}</span>
                  </span>
                  <time dateTime={entry.updatedAt} className="hidden sm:block text-xs text-slate-500">{updated}</time>
                </button>
                <button type="button" aria-label={'Pin ' + name} aria-pressed={pins.includes(entry.id)}
                  title={pins.includes(entry.id) ? 'Unpin project' : 'Pin to top'}
                  onClick={() => togglePin(entry.id)}
                  className="p-2 rounded-md text-slate-400 hover:bg-blue-100 hover:text-blue-900 aria-pressed:text-blue-900 aria-pressed:bg-blue-50">
                  <Pin size={16} fill={pins.includes(entry.id) ? 'currentColor' : 'none'}/>
                </button>
                <button aria-label={'More options for ' + name} aria-expanded={menu === entry.id}
                  onClick={e => { e.stopPropagation(); setMenu(menu === entry.id ? null : entry.id); }}
                  className="p-2 rounded-md text-slate-500 hover:bg-slate-200"><MoreHorizontal size={18}/></button>
                {menu === entry.id && <div className="absolute top-14 right-3 z-10 w-52 bg-white rounded-lg shadow-lg border border-slate-200 p-1.5 text-xs font-medium">
                  <button className="flex w-full items-center gap-2 p-2.5 rounded hover:bg-slate-100" onClick={() => props.onDownloadSavedPaper(entry)}><Download size={15}/> Download project</button>
                  <button className="flex w-full items-center gap-2 p-2.5 rounded hover:bg-slate-100" onClick={() => props.onDownloadSavedDocx(entry)}><FileText size={15}/> Export Word</button>
                  <button className="flex w-full items-center gap-2 p-2.5 rounded text-red-700 hover:bg-red-50" onClick={() => {
                    if (window.confirm('Delete the local draft “' + name + '”? Files saved separately will be kept.')) {
                      if (pins.includes(entry.id)) togglePin(entry.id);
                      props.onDeleteSavedPaper(entry.id);
                    }
                  }}><Trash2 size={15}/> Delete local draft</button>
                </div>}
              </div>;
            })}
          </div>
        </section>
      </div>}
    </main>
  );
}
