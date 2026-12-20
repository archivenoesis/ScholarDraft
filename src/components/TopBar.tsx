import React, { useEffect, useRef, useState } from 'react';
import logo from '../scholardraft.svg';
import {
  Printer, FileText, FilePenLine, LayoutTemplate,
  FileDown,
  FileCode2,
  ChevronDown,
  PanelRightClose,
  PanelRightOpen,
  RotateCcw,
  BookmarkPlus,
  Check,
  Eye,
  Save,
  FolderOpen,
  House,
  FilePlus2, Files, CopyPlus, SaveAll,
  MonitorDown,
  RefreshCw,
  CircleHelp,
} from 'lucide-react';
import { FilenameMeta, PaperSize, TemplateId } from '../types/paper';
import {
  formatAcademicFilename,
  TEMPLATE_METADATA,
} from '../utils/academicHelpers';
import { isDesktopApp } from '../utils/desktopBridge';
import { getShortcutLabel } from '../utils/shortcuts';
import { FaqButton, FaqDialog } from './Faq';

interface TopBarProps {
  templateId: TemplateId;
  paperSize: PaperSize;
  filenameMeta: FilenameMeta;
  sidebarOpen: boolean;
  isExportingDocx: boolean;
  hasCustomTemplate: boolean;
  saveFlash: boolean;
  onUpdateFilenameMeta: (meta: FilenameMeta) => void;
  onSwitchTemplate: (
    id: TemplateId,
    mode: 'style-only' | 'load-blank' | 'load-sample'
  ) => void;
  onSaveCustomTemplate: () => void;
  onLoadCustomTemplate: () => void;
  onTogglePaperSize: (size: PaperSize) => void;
  onOpenLocalPapers: () => void;
  onNewProject: () => void;
  onOpenFile: () => void;
  onSaveAs: () => void;
  onVersions: () => void;
  onReadiness: () => void;
  onDuplicate: () => void;
  linkedFileName: string | null;
  onEnterViewMode: () => void;
  onSaveAndExit: () => void;
  onSaveToComputer: () => void;
  onExportPdf: () => void;
  onExportDocx: () => void;
  onExportMarkdown: () => void;
  onToggleSidebar: () => void;
  onOpenDownloadsOverview: () => void;
  onImportPdf: () => void;
  onOpenLatexImport: () => void;
  onCheckForUpdates?: () => void;
  desktopVersion?: string | null;
}

export const TopBar: React.FC<TopBarProps> = ({
  templateId,
  paperSize,
  filenameMeta,
  sidebarOpen,
  isExportingDocx,
  hasCustomTemplate,
  saveFlash,
  onUpdateFilenameMeta,
  onSwitchTemplate,
  onSaveCustomTemplate,
  onLoadCustomTemplate,
  onTogglePaperSize,
  onOpenLocalPapers,
  onNewProject,
  onOpenFile,
  onSaveAs,
  onVersions, onReadiness, onDuplicate,
  linkedFileName,
  onEnterViewMode,
  onSaveAndExit,
  onSaveToComputer,
  onExportPdf,
  onExportDocx,
  onExportMarkdown,
  onToggleSidebar,
  onOpenDownloadsOverview,
  onImportPdf,
  onOpenLatexImport,
  onCheckForUpdates,
  desktopVersion,
}) => {
  const [showFilenameMenu, setShowFilenameMenu] = useState(false);
  const [showTemplateMenu, setShowTemplateMenu] = useState(false);
  const [showFileMenu, setShowFileMenu] = useState(false);
  const [showFaq, setShowFaq] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [savedTemplateFlash, setSavedTemplateFlash] = useState(false);
  const headerRef = useRef<HTMLElement>(null);

  const anyMenuOpen =
    showFilenameMenu || showTemplateMenu || showFileMenu || showExportMenu;

  useEffect(() => {
    if (!anyMenuOpen) return;
    const closeAll = () => {
      setShowFilenameMenu(false);
      setShowTemplateMenu(false);
      setShowFileMenu(false);
      setShowExportMenu(false);
    };
    const onMouseDown = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        closeAll();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeAll();
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [anyMenuOpen]);

  const displayFilename = formatAcademicFilename(filenameMeta);
  const activeMeta = TEMPLATE_METADATA[templateId];
  const actions = [
    { label: 'New Project', Icon: FilePlus2, run: onNewProject },
    { label: 'Open File…', Icon: FolderOpen, run: onOpenFile, shortcut: getShortcutLabel('openPapers') },
    { label: 'Import PDF', Icon: FileText, run: onImportPdf },
    { label: 'Recent Projects', Icon: Files, run: onOpenLocalPapers },
    { label: 'Save', Icon: Save, run: onSaveToComputer, shortcut: getShortcutLabel('saveLocal'), divider: true },
    { label: 'Save As…', Icon: SaveAll, run: onSaveAs, shortcut: getShortcutLabel('saveProjectFile') },
    { label: 'Version History', Icon: Files, run: onVersions },
    { label: 'Manuscript Readiness', Icon: Check, run: onReadiness },
    { label: 'Duplicate Project', Icon: CopyPlus, run: onDuplicate },
    { label: 'Save & Exit', Icon: House, run: onSaveAndExit, divider: true, shortcut: getShortcutLabel('saveAndExit') },
    ...(isDesktopApp() && onCheckForUpdates ? [{ label: 'Check for Updates', Icon: RefreshCw, run: onCheckForUpdates, shortcut: desktopVersion || '' }] : []),
    { label: 'Desktop App & Releases', Icon: MonitorDown, run: onOpenDownloadsOverview },
    { label: 'FAQ', Icon: CircleHelp, run: () => setShowFaq(true) },
  ];

  return (
    <header
      ref={headerRef}
      className="editor-header no-print h-12 bg-slate-50 border-b border-slate-200 px-2.5 flex items-center justify-between gap-2 shrink-0 select-none z-30"
    >
      {/* Left: Brand & Document Title / Academic Filename Convention */}
      <div className="flex items-center gap-2 min-w-0">
        <button type="button" aria-label="Home" data-tooltip="Save draft and return Home" onClick={onSaveAndExit}
          className="flex items-center gap-1.5 shrink-0 rounded-md hover:bg-blue-100 px-1 py-0.5">
          <img src={logo} alt="" width={28} height={28} />
          <span className="hidden md:inline font-display font-bold text-sm tracking-tight text-slate-900 whitespace-nowrap">
            ScholarDraft
          </span>
        </button>

        <span className="h-5 w-px bg-slate-200 shrink-0" />

        <div className="relative shrink-0">
          <button type="button" aria-expanded={showFileMenu}
            onClick={() => {
              setShowFileMenu(v => !v);
              setShowFilenameMenu(false);
              setShowTemplateMenu(false);
              setShowExportMenu(false);
            }}
            className="flex items-center gap-1 px-2 py-1.5 rounded text-xs font-semibold hover:bg-slate-200 aria-expanded:bg-blue-100">
            File <ChevronDown size={13} />
          </button>
          {showFileMenu && (
            <div className="header-menu absolute top-full mt-2 left-0 w-60 max-h-[calc(100dvh-64px)] overflow-y-auto bg-white border border-slate-200 shadow-xl rounded-xl p-1.5 z-50 text-xs">
              {actions.map(({ label, Icon, run, shortcut, divider }) => (
                <React.Fragment key={label}>
                  {divider && <hr className="my-1 border-slate-200" />}
                  <button type="button" aria-label={label} className="flex items-center w-full px-3 py-2 gap-2.5 text-slate-800 rounded-md hover:bg-blue-50 hover:text-blue-900"
                    onClick={() => { setShowFileMenu(false); run(); }}>
                    <Icon size={15} className="text-blue-900" />{label}
                    {shortcut && <span className="ml-auto text-[10px] text-slate-500">{shortcut}</span>}
                  </button>
                </React.Fragment>
              ))}
              <div className="truncate px-3 pt-2 pb-1 mt-1 border-t border-slate-200 text-[11px] text-slate-500" title={linkedFileName || undefined}>
                {linkedFileName || 'Drafts autosave in Recent Projects'}
              </div>
            </div>
          )}
        </div>

        {/* Document Title / Academic Filename Popover */}
        <div className="relative min-w-0">
          <button
            type="button"
            onClick={() => {
              setShowFilenameMenu((v) => !v);
              setShowTemplateMenu(false);
              setShowFileMenu(false);
              setShowExportMenu(false);
            }}
            className="flex items-center gap-1.5 px-2 py-1 rounded bg-white border border-slate-200 hover:border-slate-300 text-xs font-medium text-slate-800 w-full max-w-[165px] xl:max-w-[220px] transition-colors"
            aria-label={"Edit filename, "+displayFilename} data-tooltip="Edit Academic Filename Convention"
          >
            <FilePenLine className="hidden compact-icon" size={16}/>
            <span className="truncate compact-label">{displayFilename}</span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          </button>

          {showFilenameMenu && (
            <div className="header-menu absolute left-0 top-full mt-1.5 w-80 bg-white border border-slate-200 rounded-lg shadow-xl p-3.5 z-50 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-900">
                  Academic Filename Convention
                </span>
                <label className="flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={filenameMeta.useAutoConvention}
                    onChange={(e) =>
                      onUpdateFilenameMeta({
                        ...filenameMeta,
                        useAutoConvention: e.target.checked,
                      })
                    }
                    className="rounded border-slate-300 text-blue-900"
                  />
                  Auto-format
                </label>
              </div>

              {filenameMeta.useAutoConvention ? (
                <div className="space-y-2">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
                      Conference / Track
                    </label>
                    <input
                      type="text"
                      value={filenameMeta.conferenceTrack}
                      onChange={(e) =>
                        onUpdateFilenameMeta({
                          ...filenameMeta,
                          conferenceTrack: e.target.value,
                        })
                      }
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded outline-none focus:border-blue-900"
                      placeholder="IEEE_IIoT_Track"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
                        First Author Last
                      </label>
                      <input
                        type="text"
                        value={filenameMeta.lastName}
                        onChange={(e) =>
                          onUpdateFilenameMeta({
                            ...filenameMeta,
                            lastName: e.target.value,
                          })
                        }
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded outline-none focus:border-blue-900"
                        placeholder="VANCE"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
                        First Name
                      </label>
                      <input
                        type="text"
                        value={filenameMeta.firstName}
                        onChange={(e) =>
                          onUpdateFilenameMeta({
                            ...filenameMeta,
                            firstName: e.target.value,
                          })
                        }
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded outline-none focus:border-blue-900"
                        placeholder="Elena"
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
                    Custom Document Filename
                  </label>
                  <input
                    type="text"
                    value={filenameMeta.customTitle}
                    onChange={(e) =>
                      onUpdateFilenameMeta({
                        ...filenameMeta,
                        customTitle: e.target.value,
                      })
                    }
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded outline-none focus:border-blue-900"
                    placeholder="My_Research_Paper"
                  />
                </div>
              )}

              <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                <span className="truncate max-w-[200px]">
                  Output: <strong className="text-slate-800">{displayFilename}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => setShowFilenameMenu(false)}
                  className="px-2.5 py-1 bg-blue-900 text-white rounded text-xs font-medium"
                >
                  Done
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Center: Template Switcher & Paper Size */}
      <div className="flex items-center gap-2 shrink-0">
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setShowTemplateMenu((v) => !v);
              setShowFilenameMenu(false);
              setShowFileMenu(false);
              setShowExportMenu(false);
            }}
            aria-label={"Switch template, "+activeMeta.shortName} data-tooltip="Switch Academic Paper Template"
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-white border border-slate-200 hover:border-blue-900/50 text-xs font-medium text-slate-800 whitespace-nowrap transition-colors"
          >
            <span className="hidden xl:inline text-slate-500 font-normal">Template:</span>
            <LayoutTemplate className="hidden compact-icon" size={16}/><span className="compact-label font-semibold text-blue-950">{activeMeta.shortName}</span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          </button>

          {showTemplateMenu && (
            <div className="header-menu absolute left-1/2 -translate-x-1/2 top-full mt-1.5 w-[400px] max-h-[82vh] overflow-y-auto bg-white border border-slate-200 rounded-lg shadow-xl p-2 z-50 space-y-1">
              <div className="lg:hidden flex items-center gap-2 px-2 py-2 text-xs">Paper size
                {(['a4','letter'] as const).map(size=><button type="button" key={size} aria-pressed={paperSize===size}
                  className="rounded border px-3 py-1.5 aria-pressed:bg-blue-900 aria-pressed:text-white"
                  onClick={()=>onTogglePaperSize(size)}>{size==='a4'?'A4':'Letter'}</button>)}
              </div>
              <div className="px-2.5 py-1.5 flex items-center justify-between border-b border-slate-100">
                <span className="text-[11px] font-semibold text-slate-500">
                  Academic Paper Templates
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setShowTemplateMenu(false);
                    onOpenLatexImport();
                  }}
                  data-tooltip="Paste Entire LaTeX"
                  data-shortcut={getShortcutLabel('pasteLatex')}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium text-blue-900 bg-blue-50 hover:bg-blue-100"
                >
                  <FileCode2 className="w-3 h-3" />
                  Paste LaTeX
                </button>
              </div>
              {(Object.keys(TEMPLATE_METADATA) as TemplateId[]).map((id) => {
                const meta = TEMPLATE_METADATA[id];
                const isActive = id === templateId;
                return (
                  <div
                    key={id}
                    className={`p-2.5 rounded-md border transition-colors ${
                      isActive
                        ? 'bg-blue-50/70 border-blue-900/30'
                        : 'border-transparent hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                          {meta.name}
                        </div>
                        <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                          {meta.description}
                        </p>
                      </div>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onSwitchTemplate(id, 'load-blank');
                          setShowTemplateMenu(false);
                        }}
                        className={`px-2.5 py-1 rounded text-[11px] font-medium border ${
                          isActive
                            ? 'bg-blue-900 text-white border-blue-900'
                            : 'bg-white text-slate-800 border-slate-300 hover:border-blue-900'
                        }`}
                      >
                        New Project
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onSwitchTemplate(id, 'style-only');
                          setShowTemplateMenu(false);
                        }}
                        className="px-2.5 py-1 rounded text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200"
                      >
                        {isActive ? 'Active Style' : 'Apply Style Only'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onSwitchTemplate(id, 'load-sample');
                          setShowTemplateMenu(false);
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium text-slate-600 hover:text-blue-900 hover:bg-blue-50"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Sample Paper
                      </button>
                    </div>
                  </div>
                );
              })}

              <div className="pt-2 mt-1 border-t border-slate-100 px-1.5 pb-1 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onSaveCustomTemplate();
                    setSavedTemplateFlash(true);
                    setTimeout(() => setSavedTemplateFlash(false), 1800);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium bg-slate-100 hover:bg-slate-200 text-slate-800"
                >
                  {savedTemplateFlash ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-700" /> Saved Custom
                    </>
                  ) : (
                    <>
                      <BookmarkPlus className="w-3 h-3" /> Save as Custom Template
                    </>
                  )}
                </button>
                {hasCustomTemplate && (
                  <button
                    type="button"
                    onClick={() => {
                      onLoadCustomTemplate();
                      setShowTemplateMenu(false);
                    }}
                    className="px-2.5 py-1 rounded text-[11px] font-medium text-blue-900 bg-blue-50 hover:bg-blue-100"
                  >
                    Load Custom
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Paper Size Segmented Switch */}
        <div className="hidden lg:flex items-center bg-slate-200/70 p-0.5 rounded border border-slate-200 text-[11px] font-medium">
          <button
            type="button"
            onClick={() => onTogglePaperSize('a4')}
            data-tooltip="A4 Paper Size (210 × 297 mm)"
            className={`px-2 py-0.5 rounded transition-colors ${
              paperSize === 'a4'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            A4
          </button>
          <button
            type="button"
            onClick={() => onTogglePaperSize('letter')}
            data-tooltip="US Letter Paper Size (8.5 × 11 in)"
            className={`px-2 py-0.5 rounded transition-colors ${
              paperSize === 'letter'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Letter
          </button>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button type="button" aria-label={saveFlash?'Saved':'Save'} onClick={onSaveToComputer} data-tooltip="Save project file" data-shortcut={getShortcutLabel('saveLocal')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium text-white bg-blue-900 hover:bg-blue-800">
          {saveFlash ? <Check size={14} /> : <Save size={14} />}
          <span className="compact-label">{saveFlash ? 'Saved' : 'Save'}</span>
        </button>

        {/* Export Dropdown (DOCX, Markdown, Computer File) */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setShowExportMenu((v) => !v);
              setShowFilenameMenu(false);
              setShowTemplateMenu(false);
              setShowFileMenu(false);
            }}
            aria-label="Export" data-tooltip="Export Paper (PDF, Word, Markdown)"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 whitespace-nowrap shrink-0"
          >
            <FileDown className="w-3.5 h-3.5 text-blue-900" />
            <span className="compact-label">{isExportingDocx ? 'Building...' : 'Export'}</span>
            <ChevronDown className="w-3 h-3 text-slate-400" />
          </button>

          {showExportMenu && (
            <div className="header-menu absolute right-0 top-full mt-1.5 w-64 bg-white border border-slate-200 rounded-lg shadow-xl p-1.5 z-50 space-y-0.5">
              <button
                type="button"
                onClick={() => {
                  setShowExportMenu(false);
                  onExportPdf();
                }}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded text-xs text-slate-800 hover:bg-slate-100 text-left"
              >
                <span className="inline-flex items-center gap-2">
                  <Printer className="w-3.5 h-3.5 text-blue-900" />
                  <span>Print / Export PDF</span>
                </span>
                <kbd className="px-1 py-0.5 text-[10px] font-mono-tabular bg-slate-100 border border-slate-200 rounded text-slate-600">
                  {getShortcutLabel('exportPdf')}
                </kbd>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowExportMenu(false);
                  onExportDocx();
                }}
                disabled={isExportingDocx}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded text-xs text-slate-800 hover:bg-slate-100 disabled:opacity-50 text-left"
              >
                <span className="inline-flex items-center gap-2">
                  <FileDown className="w-3.5 h-3.5 text-blue-900" />
                  <span>Export Word (.docx)</span>
                </span>
                <kbd className="px-1 py-0.5 text-[10px] font-mono-tabular bg-slate-100 border border-slate-200 rounded text-slate-600">
                  {getShortcutLabel('exportDocx')}
                </kbd>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowExportMenu(false);
                  onExportMarkdown();
                }}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded text-xs text-slate-800 hover:bg-slate-100 text-left"
              >
                <span className="inline-flex items-center gap-2">
                  <FileCode2 className="w-3.5 h-3.5 text-slate-500" />
                  <span>Export Markdown (.md)</span>
                </span>
                <kbd className="px-1 py-0.5 text-[10px] font-mono-tabular bg-slate-100 border border-slate-200 rounded text-slate-600">
                  {getShortcutLabel('exportMarkdown')}
                </kbd>
              </button>
            </div>
          )}
        </div>


        <span className="h-4 w-px bg-slate-200 mx-0.5" />

        <button
          type="button"
          aria-label="View Paper" onClick={onEnterViewMode}
          data-tooltip="Distraction-Free View Mode"
          data-shortcut={getShortcutLabel('viewMode')}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-blue-900/40 hover:bg-blue-50/40 whitespace-nowrap shrink-0"
        >
          <Eye className="w-3.5 h-3.5 text-blue-900" />
          <span className="hidden sm:inline">View Paper</span>
        </button>

        {showFaq&&<FaqDialog close={()=>setShowFaq(false)}/>}
        {!showFileMenu&&<FaqButton className="hidden xl:inline-flex"/>}
        <button
          type="button"
          onClick={onToggleSidebar}
          data-tooltip={sidebarOpen ? 'Collapse Sidebar' : 'Expand Sidebar'}
          data-shortcut={getShortcutLabel('toggleSidebar')}
          aria-label={sidebarOpen ? 'Collapse Sidebar' : 'Expand Sidebar'}
          className="p-1.5 rounded text-slate-600 hover:text-slate-900 hover:bg-slate-200/70"
        >
          {sidebarOpen ? (
            <PanelRightClose className="w-4 h-4" />
          ) : (
            <PanelRightOpen className="w-4 h-4" />
          )}
        </button>
      </div>
    </header>
  );
};
