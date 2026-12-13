import React, { useEffect, useRef, useState } from 'react';
import {
  FileText,
  Printer,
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
  LogOut,
  HardDrive,
  MonitorDown,
  RefreshCw,
} from 'lucide-react';
import { FilenameMeta, PaperSize, TemplateId } from '../types/paper';
import {
  formatAcademicFilename,
  TEMPLATE_METADATA,
} from '../utils/academicHelpers';
import { isDesktopApp } from '../utils/desktopBridge';
import { getShortcutLabel } from '../utils/shortcuts';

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
  onQuickSaveLocal: () => void;
  onSaveAsDocx: () => void;
  onEnterViewMode: () => void;
  onSaveAndExit: () => void;
  onSaveToComputer: () => void;
  onExportPdf: () => void;
  onExportDocx: () => void;
  onExportMarkdown: () => void;
  onToggleSidebar: () => void;
  onOpenDownloadsOverview: () => void;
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
  onQuickSaveLocal,
  onSaveAsDocx,
  onEnterViewMode,
  onSaveAndExit,
  onSaveToComputer,
  onExportPdf,
  onExportDocx,
  onExportMarkdown,
  onToggleSidebar,
  onOpenDownloadsOverview,
  onOpenLatexImport,
  onCheckForUpdates,
  desktopVersion,
}) => {
  const [showFilenameMenu, setShowFilenameMenu] = useState(false);
  const [showTemplateMenu, setShowTemplateMenu] = useState(false);
  const [showSaveMenu, setShowSaveMenu] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [savedTemplateFlash, setSavedTemplateFlash] = useState(false);
  const headerRef = useRef<HTMLElement>(null);

  const anyMenuOpen =
    showFilenameMenu || showTemplateMenu || showSaveMenu || showExportMenu;

  useEffect(() => {
    if (!anyMenuOpen) return;
    const closeAll = () => {
      setShowFilenameMenu(false);
      setShowTemplateMenu(false);
      setShowSaveMenu(false);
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

  return (
    <header
      ref={headerRef}
      className="no-print h-12 bg-slate-50 border-b border-slate-200 px-2.5 flex items-center justify-between gap-2 shrink-0 select-none z-30"
    >
      {/* Left: Brand & Document Title / Academic Filename Convention */}
      <div className="flex items-center gap-2 min-w-0">
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="w-7 h-7 rounded bg-blue-900 text-white flex items-center justify-center shadow-xs">
            <FileText className="w-4 h-4" />
          </div>
          <span className="hidden md:inline font-display font-bold text-sm tracking-tight text-slate-900 whitespace-nowrap">
            ScholarDraft
          </span>
        </div>

        <span className="h-5 w-px bg-slate-200 shrink-0" />

        {/* Document Title / Academic Filename Popover */}
        <div className="relative min-w-0">
          <button
            type="button"
            onClick={() => {
              setShowFilenameMenu((v) => !v);
              setShowTemplateMenu(false);
              setShowSaveMenu(false);
              setShowExportMenu(false);
            }}
            className="flex items-center gap-1.5 px-2 py-1 rounded bg-white border border-slate-200 hover:border-slate-300 text-xs font-medium text-slate-800 max-w-[165px] xl:max-w-[220px] transition-colors"
            data-tooltip="Edit Academic Filename Convention"
          >
            <span className="truncate">{displayFilename}</span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          </button>

          {showFilenameMenu && (
            <div className="absolute left-0 top-full mt-1.5 w-80 bg-white border border-slate-200 rounded-lg shadow-xl p-3.5 z-50 space-y-3">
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
              setShowSaveMenu(false);
              setShowExportMenu(false);
            }}
            data-tooltip="Switch Academic Paper Template"
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-white border border-slate-200 hover:border-blue-900/50 text-xs font-medium text-slate-800 whitespace-nowrap transition-colors"
          >
            <span className="hidden xl:inline text-slate-500 font-normal">Template:</span>
            <span className="font-semibold text-blue-950">{activeMeta.shortName}</span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          </button>

          {showTemplateMenu && (
            <div className="absolute left-1/2 -translate-x-1/2 top-full mt-1.5 w-[400px] max-h-[82vh] overflow-y-auto bg-white border border-slate-200 rounded-lg shadow-xl p-2 z-50 space-y-1">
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
                        {isActive ? 'Reset Blank Template' : 'Use Blank Template'}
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

      {/* Right: Local Save/Open, View Paper, Export & Save/Exit Controls */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onOpenLocalPapers}
          data-tooltip="Open Saved Papers & Files"
          data-shortcut={getShortcutLabel('openPapers')}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 whitespace-nowrap shrink-0"
        >
          <FolderOpen className="w-3.5 h-3.5 text-amber-700" />
          <span className="hidden md:inline">Open</span>
        </button>

        {/* Split Save Button: Browser Save + Word/Google Docs (.docx) */}
        <div className="relative inline-flex rounded border border-slate-200 bg-white">
          <button
            type="button"
            onClick={onQuickSaveLocal}
            data-tooltip="Save Paper Locally"
            data-shortcut={getShortcutLabel('saveLocal')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-l text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              saveFlash
                ? 'bg-emerald-50 text-emerald-800'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            {saveFlash ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-700" />
                <span>Saved</span>
              </>
            ) : (
              <>
                <Save className="w-3.5 h-3.5 text-blue-900" />
                <span>Save</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              setShowSaveMenu((v) => !v);
              setShowFilenameMenu(false);
              setShowTemplateMenu(false);
              setShowExportMenu(false);
            }}
            data-tooltip="More Save Options (.docx / Project File)"
            aria-label="More Save Options"
            className="px-1.5 py-1.5 rounded-r border-l border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-100"
          >
            <ChevronDown className="w-3 h-3" />
          </button>

          {showSaveMenu && (
            <div className="absolute right-0 top-full mt-1.5 w-72 bg-white border border-slate-200 rounded-lg shadow-xl p-1.5 z-50 space-y-0.5">
              <button
                type="button"
                onClick={() => {
                  setShowSaveMenu(false);
                  onQuickSaveLocal();
                }}
                className="w-full flex items-start gap-2.5 px-2.5 py-2 rounded text-left hover:bg-slate-100"
              >
                <Save className="w-3.5 h-3.5 text-blue-900 mt-0.5 shrink-0" />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-900">
                    <span>Save Locally</span>
                    <kbd className="px-1 py-0.5 text-[10px] font-mono-tabular bg-slate-100 border border-slate-200 rounded text-slate-600">
                      {getShortcutLabel('saveLocal')}
                    </kbd>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Instant auto-reopen on this device
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowSaveMenu(false);
                  onSaveAsDocx();
                }}
                disabled={isExportingDocx}
                className="w-full flex items-start gap-2.5 px-2.5 py-2 rounded text-left hover:bg-blue-50/70 disabled:opacity-50"
              >
                <FileDown className="w-3.5 h-3.5 text-blue-900 mt-0.5 shrink-0" />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2 text-xs font-semibold text-blue-950">
                    <span>Save as Word (.docx)</span>
                    <kbd className="px-1 py-0.5 text-[10px] font-mono-tabular bg-slate-100 border border-slate-200 rounded text-slate-600">
                      {getShortcutLabel('exportDocx')}
                    </kbd>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Edit in Microsoft Word or Google Docs
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowSaveMenu(false);
                  onSaveToComputer();
                }}
                className="w-full flex items-start gap-2.5 px-2.5 py-2 rounded text-left hover:bg-slate-100"
              >
                <HardDrive className="w-3.5 h-3.5 text-emerald-700 mt-0.5 shrink-0" />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-900">
                    <span>Save Project (.scholardraft.json)</span>
                    <kbd className="px-1 py-0.5 text-[10px] font-mono-tabular bg-slate-100 border border-slate-200 rounded text-slate-600">
                      {getShortcutLabel('saveProjectFile')}
                    </kbd>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Save directly to your device drive
                  </div>
                </div>
              </button>

              <div className="my-1 border-t border-slate-100" />

              {isDesktopApp() && onCheckForUpdates && (
                <button
                  type="button"
                  onClick={() => {
                    setShowSaveMenu(false);
                    onCheckForUpdates();
                  }}
                  className="w-full flex items-start gap-2.5 px-2.5 py-2 rounded text-left hover:bg-slate-100"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-blue-900 mt-0.5 shrink-0" />
                  <div>
                    <div className="text-xs font-medium text-slate-900">
                      Check for Updates...
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {desktopVersion ? `Installed v${desktopVersion}` : 'Auto-update via GitHub Releases'}
                    </div>
                  </div>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setShowSaveMenu(false);
                  onOpenDownloadsOverview();
                }}
                className="w-full flex items-start gap-2.5 px-2.5 py-2 rounded text-left hover:bg-slate-100"
              >
                <MonitorDown className="w-3.5 h-3.5 text-slate-700 mt-0.5 shrink-0" />
                <div>
                  <div className="text-xs font-medium text-slate-900">
                    Desktop App &amp; Release Info
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Windows, macOS &amp; Linux installers
                  </div>
                </div>
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onEnterViewMode}
          data-tooltip="Distraction-Free View Mode"
          data-shortcut={getShortcutLabel('viewMode')}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-blue-900/40 hover:bg-blue-50/40 whitespace-nowrap shrink-0"
        >
          <Eye className="w-3.5 h-3.5 text-blue-900" />
          <span className="hidden sm:inline">View Paper</span>
        </button>

        <span className="h-4 w-px bg-slate-200 mx-0.5" />

        {/* Export Dropdown (DOCX, Markdown, Computer File) */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setShowExportMenu((v) => !v);
              setShowFilenameMenu(false);
              setShowTemplateMenu(false);
              setShowSaveMenu(false);
            }}
            data-tooltip="Export Paper (PDF, Word, Markdown)"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 whitespace-nowrap shrink-0"
          >
            <FileDown className="w-3.5 h-3.5 text-blue-900" />
            <span>{isExportingDocx ? 'Building...' : 'Export'}</span>
            <ChevronDown className="w-3 h-3 text-slate-400" />
          </button>

          {showExportMenu && (
            <div className="absolute right-0 top-full mt-1.5 w-64 bg-white border border-slate-200 rounded-lg shadow-xl p-1.5 z-50 space-y-0.5">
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
              <div className="my-1 border-t border-slate-100" />
              <button
                type="button"
                onClick={() => {
                  setShowExportMenu(false);
                  onSaveToComputer();
                }}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded text-xs text-slate-800 hover:bg-slate-100 text-left"
              >
                <span className="inline-flex items-center gap-2">
                  <HardDrive className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Save Project (.json)</span>
                </span>
                <kbd className="px-1 py-0.5 text-[10px] font-mono-tabular bg-slate-100 border border-slate-200 rounded text-slate-600">
                  {getShortcutLabel('saveProjectFile')}
                </kbd>
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onExportPdf}
          data-tooltip="Print / Export PDF"
          data-shortcut={getShortcutLabel('exportPdf')}
          className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium text-white bg-blue-900 hover:bg-blue-800 whitespace-nowrap shrink-0 shadow-2xs"
        >
          <Printer className="w-3.5 h-3.5" />
          <span>PDF</span>
        </button>

        <button
          type="button"
          onClick={onSaveAndExit}
          data-tooltip="Save & Exit Paper"
          data-shortcut={getShortcutLabel('saveAndExit')}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded text-xs font-medium text-slate-700 bg-slate-200/70 hover:bg-slate-200 whitespace-nowrap shrink-0"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span className="hidden xl:inline">Save &amp; Exit</span>
        </button>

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
