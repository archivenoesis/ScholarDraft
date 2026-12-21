import { PageHeaderFooter } from './extensions/PageHeaderFooter';
import type { Editor as CellEditor } from '@tiptap/core';
import {PdfImportModal} from './components/modals/PdfImportModal';
import {PaperNote,PageBreak,runPaperAction,paperActions} from './extensions/AuthorTools';
import {versions} from './utils/versions';
import {Versions} from './components/Versions';
import {Readiness} from './components/Readiness';
import { DesktopUpdates, type UpdateControls } from './components/DesktopUpdates';
import { GapCursor } from '@tiptap/pm/gapcursor';
import { CrossReference, targets } from './extensions/CrossReference';
import { PaperAssets, afterSelectedObject, assetStorage, isInlineEdit } from './extensions/PaperAssets';
import ResearchPanel, { desktopChecks } from './components/CheckEntry';
import { resumeCheckExpiry, reviewHistory } from './research/history';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useEditor } from '@tiptap/react';
import { rememberRemovedParts, type RemovedParts } from './components/PaperPartsMenu';
import { NodeSelection, TextSelection } from '@tiptap/pm/state';
import StarterKit from '@tiptap/starter-kit';
import { ParagraphIndent } from './extensions/ParagraphIndent';
import { WritingChecks } from './components/WritingChecks';
import { WritingMarks } from './extensions/WritingMarks';
import { FindText } from './extensions/FindText';
import { ResearchHighlights } from './extensions/ResearchHighlights';
import { FindBar } from './components/FindBar';
import { SectionNumbering } from './extensions/SectionNumbering';
import { fileFingerprint, getProjectLink, setProjectLink } from './utils/projectLinks';
import Superscript from '@tiptap/extension-superscript';
import Subscript from '@tiptap/extension-subscript';
import TextAlign from '@tiptap/extension-text-align';
import { TextStyle } from '@tiptap/extension-text-style';
import FontFamily from '@tiptap/extension-font-family';
import Placeholder from '@tiptap/extension-placeholder';

import { PaperEditorProvider, RefPaginationPlan } from './context/PaperContext';
import { FontSize } from './extensions/FontSize';
import { normalizeFonts, normalizePastedFonts } from './utils/fontStyles';
import { PaperHeaderNode } from './extensions/PaperHeaderNode';
import { AbstractBlockNode } from './extensions/AbstractBlockNode';
import { AcademicFigureNode } from './extensions/AcademicFigureNode';
import { AcademicTableNode } from './extensions/AcademicTableNode';
import {
  AcademicEquationNode,
  InlineEquationNode,
} from './extensions/AcademicEquationNode';
import {Algorithm, openAlgorithm} from './extensions/Algorithm';
import { MoveBlock } from './extensions/MoveBlock';
import { fillEmptyEquation, type EquationRange } from './extensions/equationInput';
import { ToolRow } from './components/ToolRow';
import { CitationNode } from './extensions/CitationNode';
import { ReferencesBlockNode } from './extensions/ReferencesBlockNode';
import { flushPagination, PaginationExtension } from './extensions/PaginationExtension';
import { ListNumbering } from './extensions/ListNumbering';

import { TopBar } from './components/TopBar';
import { RibbonToolbar } from './components/RibbonToolbar';
import { PaperCanvas } from './components/PaperCanvas';
import { RightSidebar, type SidebarTab } from './components/RightSidebar';
import { ReferenceCheck } from './components/ReferenceCheck';
import { SelectedWordCount, StatusBar } from './components/StatusBar';
import { HomePage } from './components/HomePage';
import { LandingPage } from './landing/LandingPage';
import { FigureModal } from './components/modals/FigureModal';
import { TableModal } from './components/modals/TableModal';
import { EquationModal } from './components/modals/EquationModal';
import { LocalPapersModal } from './components/modals/LocalPapersModal';
import { LatexImportModal } from './components/modals/LatexImportModal';
import { ShortcutTooltipLayer } from './components/ShortcutTooltipLayer';
import { ParsedLatexDocument } from './utils/latexParser';
import {
  getShortcutLabel,
  insertAutoNumberedSectionHeading,
  matchesShortcut,
} from './utils/shortcuts';
import {
  ArrowLeft,
  Check,
  Printer,
  Save,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

import { buildTemplateBundle } from './data/templates';
import {
  AcademicFigureData,
  AcademicTableData,
  CitationStyle,
  DocumentStats,
  FilenameMeta,
  FigureWidthMode,
  PaperDocumentState,
  PaperSize,
  ReferenceItem,
  TemplateId,
} from './types/paper';
import {
  analyzeDocument,
  formatAcademicFilename,
  newReferenceId,
  normalizeReferenceIds,
  sanitizeFilenameForDownload,
  TEMPLATE_METADATA,
} from './utils/academicHelpers';
import {
  getDesktopBridge,
} from './utils/desktopBridge';
import {
  exportToDocx,
  exportToMarkdown,
  saveDocxToComputer,
} from './utils/exporters';
import {
  ACTIVE_PAPER_ID_KEY,
  deleteSavedPaper,
  downloadPaperFile,
  extractPaperTitle,
  loadSavedPapers,
  mergeSavedPapers,
  makeSavedPaperEntry,
  SavedPaperEntry,
  savePaperToDisk,
  upsertSavedPaper,
  validatePaperDocumentState,
  writeHandleIfLinked,
} from './utils/localLibrary';
import {
  clearCrashRecoverySnapshots,
  flushCrashRecoverySync,
  loadLatestCrashRecovery,
  saveCrashRecoverySnapshot,
} from './utils/crashRecovery';

const STORAGE_KEY = 'scholardraft_active_doc_v4';
const ChartModal = React.lazy(() => import('./components/modals/ChartModal'));
const LIBRARY_CLEARED_KEY = 'scholardraft_library_cleared_v1';
const CUSTOM_TEMPLATE_KEY = 'scholardraft_custom_template_v1';

function readCustomTemplateSafe(): PaperDocumentState | null {
  try {
    const raw = localStorage.getItem(CUSTOM_TEMPLATE_KEY);
    if (!raw) return null;
    return validatePaperDocumentState(JSON.parse(raw));
  } catch {
    return null;
  }
}

function loadInitialPaperId(): string {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    const tplParam = params.get('template') as TemplateId | null;
    if (tplParam && ['blank', 'ieee', 'imrad', 'apa', 'slr'].includes(tplParam)) {
      return `paper-${Date.now()}`;
    }
  }
  try {
    const existing = localStorage.getItem(ACTIVE_PAPER_ID_KEY);
    if (existing) return existing;
  } catch {
    // Ignore storage read failure
  }
  return `paper-${Date.now()}`;
}

function loadInitialState(): {
  docState: PaperDocumentState;
  hasActivePaper: boolean;
} {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    const tplParam = params.get('template') as TemplateId | null;
    if (tplParam && ['blank', 'ieee', 'imrad', 'apa', 'slr'].includes(tplParam)) {
      const meta = TEMPLATE_METADATA[tplParam];
      const starter = buildTemplateBundle(tplParam, 'blank');
      return {
        hasActivePaper: true,
        docState: {
          version: 1,
          templateId: tplParam,
          paperSize: meta.defaultPaperSize,
          citationStyle: meta.defaultCitationStyle,
          filenameMeta: starter.filenameMeta,
          editorJson: starter.editorJson,
          references: starter.references,
          lastSavedAt: new Date().toISOString(),
        },
      };
    }
  }
  const starterTpl: TemplateId = 'blank';
  const starter = buildTemplateBundle(starterTpl, 'blank');
  return {
    hasActivePaper: false,
    docState: {
      version: 1,
      templateId: starterTpl,
      paperSize: 'a4',
      citationStyle: 'ieee',
      filenameMeta: starter.filenameMeta,
      editorJson: starter.editorJson,
      references: starter.references,
      lastSavedAt: new Date().toISOString(),
    },
  };
}

export default function App() {
  useEffect(()=>{ if(desktopChecks) void resumeCheckExpiry().catch(()=>{}); },[]);
  const [initialBoot] = useState(() => loadInitialState());
  const initialState = initialBoot.docState;


  const [hasActivePaper, setHasActivePaper] = useState<boolean>(
    initialBoot.hasActivePaper
  );
  const hasActivePaperRef = useRef<boolean>(initialBoot.hasActivePaper);
  hasActivePaperRef.current = hasActivePaper;


  const [templateId, setTemplateId] = useState<TemplateId>(initialState.templateId);
  const templateRef = useRef(templateId);
  templateRef.current = templateId;
  const [paperSize, setPaperSize] = useState<PaperSize>(initialState.paperSize);
  const [citationStyle, setCitationStyle] = useState<CitationStyle>(
    initialState.citationStyle
  );
  const [filenameMeta, setFilenameMeta] = useState<FilenameMeta>(
    initialState.filenameMeta
  );
  const [references, setReferences] = React.useReducer(
    (prev: ReferenceItem[], update: React.SetStateAction<ReferenceItem[]>) =>
      normalizeReferenceIds(typeof update === 'function' ? update(prev) : update),
    initialState.references,
    normalizeReferenceIds
  );
  const [editorJson, setEditorJson] = useState<Record<string, unknown>>(
    initialState.editorJson
  );
  const [lastSavedAt, setLastSavedAt] = useState<string>(initialState.lastSavedAt);

  const [activePaperId, setActivePaperId] = useState<string>(() =>
    initialBoot.hasActivePaper ? loadInitialPaperId() : ''
  );
  const [savedPapers, setSavedPapers] = useState<SavedPaperEntry[]>(() =>
    loadSavedPapers()
  );
  const [linkedFileHandle, setLinkedFileHandle] =
    useState<FileSystemFileHandle | null>(null);
  const [linkedDesktopPath, setLinkedDesktopPath] = useState<string | null>(null);
  const [linkedFileName, setLinkedFileName] = useState<string | null>(null);
  const [savedFingerprint, setSavedFingerprint] = useState<string | null>(null);
  const [pendingEdits, setPendingEdits] = useState(false);
  const fileDirty = useMemo(() => pendingEdits || !savedFingerprint || savedFingerprint !== fileFingerprint({
    templateId, paperSize, citationStyle, filenameMeta, editorJson, references,
  }), [pendingEdits, savedFingerprint, templateId, paperSize, citationStyle, filenameMeta, editorJson, references]);
  const [isViewMode, setIsViewMode] = useState<boolean>(false);
  const [findRequest, setFindRequest] = useState<{ replace: boolean } | null>(null);
  const isViewModeRef = useRef<boolean>(false);
  isViewModeRef.current = isViewMode;
  const isHome = !hasActivePaper;
  const [showOverviewPage, setShowOverviewPage] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('view') === 'overview';
  });
  const [projectDialog, setProjectDialog] = useState<'new' | 'recent' | null>(null);
  useEffect(() => { setFindRequest(null); }, [activePaperId, isViewMode, showOverviewPage]);
  const localPapersOpen = Boolean(projectDialog);
  const projectInput = useRef<HTMLInputElement>(null);
  const activeIdRef = useRef(activePaperId);
  activeIdRef.current = activePaperId;
  const bootId = useRef<string | null>(activePaperId);
  // Explicit template links start a project once. A refresh returns Home.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (initialBoot.hasActivePaper && url.searchParams.get('template') === initialState.templateId) {
      url.searchParams.delete('template');
      window.history.replaceState(window.history.state, '', url);
    }
  }, [initialState.templateId]);
  const removedByProject = useRef(new Map<string, RemovedParts>());
  if (!removedByProject.current.has(activePaperId)) removedByProject.current.set(activePaperId, new Map());
  const removedParts = removedByProject.current.get(activePaperId)!;
  const [pdfOpen,setPdfOpen] = useState(false);
  const [latexModalOpen, setLatexModalOpen] = useState<boolean>(false);
  const [desktopVersion, setDesktopVersion] = useState<string | null>(null);
  const updateControls = useRef<UpdateControls>(null);
  useEffect(() => {
    void getDesktopBridge()?.getAppInfo().then(info => setDesktopVersion(info.version)).catch(() => {});
  }, []);
  const [saveFlash, setSaveFlash] = useState<boolean>(false);

  const [fitZoom,setFitZoom]=useState(100);
  const [customZoom,setCustomZoom]=useState<number|null>(null);
  const zoom=customZoom??fitZoom;
  const setZoom=useCallback((next:React.SetStateAction<number>)=>{
    setCustomZoom(previous=>typeof next==='function'?next(previous??fitZoom):next);
  },[fitZoom]);
  const [compact,setCompact]=useState(()=>window.matchMedia('(max-width: 1119px)').matches);
  const workspace=useRef<HTMLDivElement>(null);
  const [sidebarOpen,setSidebarOpen]=useState(!compact);
  useEffect(()=>{
    const query=window.matchMedia('(max-width: 1119px)');
    const change=()=>{setCompact(query.matches);setSidebarOpen(!query.matches);};
    query.addEventListener('change',change);
    return ()=>query.removeEventListener('change',change);
  },[]);
  const [pageCount, setPageCount] = useState<number>(1);

  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('outline');
  const [highlightedRefId, setHighlightedRefId] = useState<string | null>(null);
  const [highlightTick, setHighlightTick] = useState<number>(0);
  const highlightTimerRef = useRef<number | null>(null);
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [refPaginationBreaks, setRefPaginationBreaks] = useState<
    Record<number, RefPaginationPlan>
  >({});
  const [isExportingDocx, setIsExportingDocx] = useState<boolean>(false);
  const [hasCustomTemplate, setHasCustomTemplate] = useState(() => Boolean(readCustomTemplateSafe()));

  // Modals state
  const [figureModal, setFigureModal] = useState<{
    open: boolean;
    editPos?: number;
    chartMode?: boolean;
    tablePos?: number;
    initial?: Omit<AcademicFigureData, 'id'>;
    files?: File[];
  }>({ open: false });

  const [tableModal, setTableModal] = useState<{
    open: boolean;
    editPos?: number;
    initial?: Partial<AcademicTableData>;
  }>({ open: false });

  const [cellEditor,setCellEditor] = useState<CellEditor|null>(null);
  const [equationModal, setEquationModal] = useState<{
    open: boolean;
    editPos?: number;
    initialLatex?: string;
    initialIsInline?: boolean;
    cell?: CellEditor;
    fence?: EquationRange;
  }>({ open: false });

  // ProseMirror commits every edit immediately. Batch only the React snapshot
  // used by statistics, file fingerprints and background persistence.
  const snapshotTimer = useRef<number | null>(null);
  React.useLayoutEffect(() => {
    setPendingEdits(false);
    return () => {
      if (snapshotTimer.current !== null) window.clearTimeout(snapshotTimer.current);
      snapshotTimer.current = null;
    };
  }, [activePaperId]);

  const openingPaper = useRef<string | null>(null);
  const editor = useEditor({
    // The editor styles in index.css scope hidden selections to editable
    // text instead of invalidating every KaTeX glyph and table cell.
    injectCSS: false,
    extensions: [
      PaperNote,PageBreak,PageHeaderFooter,ParagraphIndent,
      PaperAssets,
      FindText,
      WritingMarks,
      ResearchHighlights,
      SectionNumbering.configure({ template: () => templateRef.current }),
      StarterKit.configure({
        heading: {
          levels: [1, 2, 3, 4],
        },
      }),
      Superscript,
      Subscript,
      TextAlign.configure({
        types: ['heading', 'paragraph'],
      }),
      TextStyle,
      FontFamily,
      FontSize,
      Placeholder.configure({
        placeholder: 'Begin writing or click Paste LaTeX to import a manuscript...',
      }),
      PaperHeaderNode,
      AbstractBlockNode,
      AcademicFigureNode,
      AcademicTableNode,
      Algorithm,
      AcademicEquationNode,
      InlineEquationNode,
      CitationNode,
      CrossReference.configure({ template: () => templateRef.current }),
      ReferencesBlockNode,
      PaginationExtension,
      ListNumbering,
    ],
    content: editorJson,
    editorProps: {
      transformPasted: normalizePastedFonts,
      attributes: {
        class: 'paper-prose focus:outline-none',
        spellcheck: 'true',
      },
    },
    onUpdate: ({ editor: ed, transaction }) => {
      if (!hasActivePaperRef.current || (!transaction.docChanged && !transaction.getMeta(assetStorage))) return;
      if (transaction.docChanged && (transaction.before.childCount !== ed.state.doc.childCount || !isInlineEdit(transaction))) {
        rememberRemovedParts(transaction.before, ed.state.doc, removedParts);
      }
      if (snapshotTimer.current !== null) window.clearTimeout(snapshotTimer.current);
      else if (savedFingerprint) setPendingEdits(true);
      snapshotTimer.current = window.setTimeout(() => {
        snapshotTimer.current = null;
        if (ed.isDestroyed || activeIdRef.current !== activePaperId || !hasActivePaperRef.current) return;
        setEditorJson(ed.getJSON());
        setPendingEdits(false);
      }, 500);
    },
    onSelectionUpdate: ({ editor: ed }) => {
      const sel = ed.state.selection;
      if (isViewModeRef.current) {
        setSelectedBlockId(null);
        if (sel instanceof NodeSelection) {
          const safePos = Math.min(sel.from, ed.state.doc.content.size);
          ed.view.dispatch(
            ed.state.tr.setSelection(
              TextSelection.near(ed.state.doc.resolve(safePos))
            )
          );
        }
        return;
      }
      if (sel instanceof NodeSelection) {
        const { node, from } = sel;
        if (node.type.name === 'academicFigure') {
          setSelectedBlockId(`figure-${from}`);
        } else if (node.type.name === 'academicTable') {
          setSelectedBlockId(`table-${from}`);
        } else if (node.type.name === 'academicEquation') {
          setSelectedBlockId(`eq-${from}`);
        } else if (node.type.name === 'inlineEquation') {
          setSelectedBlockId(`inline-eq-${from}`);
        } else if (['academicAlgorithm', 'manualBreak', 'horizontalRule'].includes(node.type.name)) {
          setSelectedBlockId(`insert-${from}`);
        } else if (node.type.name === 'paperHeader') {
          setSelectedBlockId('paper-header');
        } else if (node.type.name === 'abstractBlock') {
          setSelectedBlockId('abstract-block');
        } else if (node.type.name === 'referencesBlock') {
          setSelectedBlockId('references-block');
        } else {
          setSelectedBlockId(null);
        }
      } else {
        setSelectedBlockId(null);
      }
    },
  }, [activePaperId]); // New project, new editor and undo stack.

  const handleSelectBlock = useCallback((id: string | null) => {
    setSelectedBlockId(id);
  }, []);

  const clearAllSelections = useCallback(() => {
    setSelectedBlockId(null);
    const active = document.activeElement;
    if(active instanceof HTMLTextAreaElement || (active instanceof HTMLInputElement && active.selectionEnd!=null)){
      active.setSelectionRange(active.selectionEnd,active.selectionEnd);
    }
    if(active instanceof HTMLElement)active.blur();
    if (editor && !editor.isDestroyed) {
      // A nearby block may itself be selectable. Seek an actual caret, not another block.
      const {selection,doc,tr}=editor.state;
      if(!selection.empty){
        const head=doc.resolve(selection.head);
        const caret=TextSelection.findFrom(head,1,true)??TextSelection.findFrom(head,-1,true)??new GapCursor(head);
        editor.view.dispatch(tr.setSelection(caret).setMeta('addToHistory',false));
      }
    }
    window.getSelection()?.removeAllRanges();
  }, [editor]);

  useEffect(() => {
    if (editor && !editor.isDestroyed) {
      editor.setEditable(!isViewMode);
      if (isViewMode) {
        clearAllSelections();
      }
    }
  }, [editor, isViewMode, clearAllSelections]);

  // The first node can be a non-editable cover or abstract. Start with a
  // text selection instead of letting that block hide the native caret.
  useEffect(() => {
    if (!editor || openingPaper.current !== activePaperId || isViewMode) return;
    const frame = requestAnimationFrame(() => {
      if (editor.isDestroyed || openingPaper.current !== activePaperId) return;
      openingPaper.current = null;
      const { view, state } = editor;
      if (!view.dom.isConnected || document.activeElement !== document.body) return;
      const caret = TextSelection.findFrom(state.doc.resolve(0), 1, true);
      if (!caret) return;
      view.dispatch(state.tr.setSelection(caret).setMeta('addToHistory', false));
      view.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [editor, activePaperId, isViewMode]);

  useEffect(() => {
    if (editor && !editor.isDestroyed) {
      const citationStorage = (
        editor.storage as unknown as Record<string, { references?: ReferenceItem[] } | undefined>
      ).citationNode;
      if (citationStorage) {
        citationStorage.references = references;
      }
    }
  }, [editor, references]);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!hasActivePaper) return;
    try {
      localStorage.setItem(ACTIVE_PAPER_ID_KEY, activePaperId);
    } catch {
      // Ignore
    }
  }, [activePaperId, hasActivePaper]);

  // Keep browser document.title and @page print dimensions synced for clean PDF export
  useEffect(() => {
    document.title = isHome ? 'Home — ScholarDraft' : `${formatAcademicFilename(filenameMeta)} — ScholarDraft`;
  }, [filenameMeta, isHome]);

  useEffect(() => {
    const pageMargin =
      templateId === 'ieee'
        ? '19mm 14.3mm 25mm 14.3mm'
        : templateId === 'slr'
          ? '22mm'
          : '25.4mm';
    const pageSizeCss = paperSize === 'letter' ? 'letter' : 'A4';
    const styleId = 'scholardraft-print-page';
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = styleId;
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = `@page { size: ${pageSizeCss}; margin: ${pageMargin}; }`;
  }, [paperSize, templateId]);

  const analysis = useMemo(
    () => analyzeDocument(editorJson, references, templateId),
    [editorJson, references, templateId]
  );

  // Reset on the live edit event, independent of React's statistics snapshots.
  // Serialize the library and recovery copy only after five quiet seconds.
  // Manual saves, switching projects and closing still read the live document.
  useEffect(() => {
    if (!hasActivePaper || !editor || editor.isDestroyed) return;
    let timer: number | undefined;
    const persist = () => {
      if (editor.isDestroyed || !hasActivePaperRef.current || activeIdRef.current !== activePaperId) return;
      if (editor.view.composing) return schedule();
      const now = new Date().toISOString();
      const liveJson = editor.getJSON();
      const state: PaperDocumentState = {
        version: 1, templateId, paperSize, citationStyle, filenameMeta,
        editorJson: liveJson, references, lastSavedAt: now,
      };
      try {
        localStorage.removeItem(LIBRARY_CLEARED_KEY);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        setLastSavedAt(now);
      } catch {
        // Large images can exceed localStorage. Still attempt IndexedDB and desktop recovery.
      }
      const words = analyzeDocument(liveJson, references, templateId).wordCount;
      const nextLibrary = upsertSavedPaper(activePaperId, state, words);
      setSavedPapers(nextLibrary);
      void saveCrashRecoverySnapshot({
        activePaperId, activeDoc: state, savedPapers: nextLibrary,
        customTemplate: readCustomTemplateSafe(), updatedAt: now,
      });
    };
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(persist, 5000);
    };
    schedule();
    editor.on('update', schedule);
    return () => {
      editor.off('update', schedule);
      window.clearTimeout(timer);
    };
  }, [hasActivePaper, editor, activePaperId, templateId, paperSize, citationStyle, filenameMeta, references]);

  const flushActivePaperSync = useCallback(() => {
    if (!hasActivePaperRef.current) return;
    const now = new Date().toISOString();
    const liveJson =
      editor && !editor.isDestroyed
        ? (editor.getJSON() as Record<string, unknown>)
        : editorJson;
    const liveState: PaperDocumentState = {
      version: 1,
      templateId,
      paperSize,
      citationStyle,
      filenameMeta,
      editorJson: liveJson,
      references,
      lastSavedAt: now,
    };
    try {
      localStorage.removeItem(LIBRARY_CLEARED_KEY);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(liveState));
      localStorage.setItem(ACTIVE_PAPER_ID_KEY, activePaperId);
    } catch {
      // Ignore quota
    }
    const nextLibrary = upsertSavedPaper(
      activePaperId,
      liveState,
      analysis.wordCount
    );
    flushCrashRecoverySync({
      activePaperId,
      activeDoc: liveState,
      savedPapers: nextLibrary,
      customTemplate: readCustomTemplateSafe(),
      updatedAt: now,
    });
  }, [
    editor,
    activePaperId,
    templateId,
    paperSize,
    citationStyle,
    filenameMeta,
    editorJson,
    references,
    analysis.wordCount,
  ]);

  // Switching tabs only needs to publish pending edits. Avoid synchronous
  // library serialization and desktop IPC unless the page actually closes.
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden' && snapshotTimer.current !== null &&
          hasActivePaperRef.current && editor && !editor.isDestroyed) {
        window.clearTimeout(snapshotTimer.current);
        snapshotTimer.current = null;
        setEditorJson(editor.getJSON());
        setPendingEdits(false);
      }
    };

    window.addEventListener('beforeunload', flushActivePaperSync);
    window.addEventListener('pagehide', flushActivePaperSync);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('beforeunload', flushActivePaperSync);
      window.removeEventListener('pagehide', flushActivePaperSync);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [flushActivePaperSync, editor]);

  // Recover newer crash-safe disk/IndexedDB snapshot on startup (survives power loss, updates, and reinstalls)
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    let cancelled = false;
    if (activePaperId !== bootId.current) return;
    // A crash may leave the fast autosave newer than the debounced library.
    const recoverDraft = (id: string, doc: PaperDocumentState, time: string) => {
      const words = analyzeDocument(doc.editorJson, doc.references, doc.templateId).wordCount;
      return makeSavedPaperEntry(id, doc, words, time);
    };
    if (!initialBoot.hasActivePaper) {
      try {
        const previous = validatePaperDocumentState(JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null'));
        if (previous) {
          const id = loadInitialPaperId();
          const entries = loadSavedPapers();
          const match = entries.find(entry => entry.id === id);
          if (!match || Date.parse(previous.lastSavedAt) > Date.parse(match.updatedAt)) {
            setSavedPapers(mergeSavedPapers(entries, [recoverDraft(id, previous, previous.lastSavedAt)]));
            localStorage.setItem(ACTIVE_PAPER_ID_KEY, id);
          }
        }
      } catch { /* The library and IndexedDB may still contain valid drafts. */ }
    }
    void loadLatestCrashRecovery().then((recovery) => {
      if (cancelled || !recovery || activeIdRef.current !== bootId.current) return;
      let cleared = false;
      try {
        cleared =
          localStorage.getItem(LIBRARY_CLEARED_KEY) === '1' &&
          loadSavedPapers().length === 0;
      } catch {
        // Ignore
      }
      if (cleared) return;

      const recovered = [...recovery.savedPapers];
      if (recovery.activeDoc && recovery.activePaperId) {
        recovered.push(recoverDraft(recovery.activePaperId, recovery.activeDoc, recovery.updatedAt));
      }
      if (recovered.length) setSavedPapers(mergeSavedPapers(loadSavedPapers(), recovered));

      if (recovery.customTemplate && !readCustomTemplateSafe()) {
        try {
          localStorage.setItem(
            CUSTOM_TEMPLATE_KEY,
            JSON.stringify(recovery.customTemplate)
          );
          setHasCustomTemplate(true);
        } catch {
          // Ignore quota
        }
      }

    });
    return () => {
      cancelled = true;
    };
  }, [editor, initialState.lastSavedAt]);

  const stats: DocumentStats = {
    pageCount,
    wordCount: analysis.wordCount,
    abstractWordCount: analysis.abstractWordCount,
    figureCount: analysis.figureCount,
    tableCount: analysis.tableCount,
    equationCount: analysis.equationCount,
    referenceCount: references.length,
  };

  // Context handlers for TipTap NodeViews
  const handleEditFigureFromNode = useCallback(
    (pos: number, attrs: Record<string, unknown>) => {
      setFigureModal({
        open: true,
        editPos: pos,
        chartMode: Boolean(attrs.chart),
        initial: {
          chart: attrs.chart as AcademicFigureData['chart'],
          panels: attrs.panels as AcademicFigureData['panels'],
          originalSrc: attrs.originalSrc as string|null,
          adjustment: attrs.adjustment as AcademicFigureData['adjustment'],
          src: String(attrs.src || ''),
          caption: String(attrs.caption || ''),
          widthMode: (attrs.widthMode || '100%') as FigureWidthMode,
          alt: String(attrs.alt || 'Research figure'),
        },
      });
    },
    []
  );

  const handleEditTableFromNode = useCallback(
    (pos: number, attrs: Record<string, unknown>) => {
      setTableModal({
        open: true,
        editPos: pos,
        initial: attrs as unknown as Partial<AcademicTableData>,
      });
    },
    []
  );

  const handleEditEquationFromNode = useCallback(
    (pos: number, latex: string, isInline: boolean) => {
      setEquationModal({
        open: true,
        editPos: pos,
        initialLatex: latex,
        initialIsInline: isInline,
      });
    },
    []
  );

  const handleOpenReferences = useCallback((highlightId?: string) => {
    setSidebarOpen(true);
    setSidebarTab('references');
    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
      highlightTimerRef.current = null;
    }
    if (highlightId) {
      setHighlightedRefId(highlightId);
      setHighlightTick((t) => t + 1);
      highlightTimerRef.current = window.setTimeout(() => {
        highlightTimerRef.current = null;
        setHighlightedRefId(null);
      }, 3000);
    }
  }, []);

  // Template Switching
  const handleSwitchTemplate = (
    nextId: TemplateId,
    mode: 'style-only' | 'load-blank' | 'load-sample'
  ) => {
    const meta = TEMPLATE_METADATA[nextId];
    if (mode !== 'style-only') {
      const bundle = buildTemplateBundle(nextId, mode === 'load-sample' ? 'sample' : 'blank');
      loadParsedPaperState({ ...bundle, version: 1, paperSize: meta.defaultPaperSize,
        citationStyle: meta.defaultCitationStyle, lastSavedAt: new Date().toISOString() });
      return;
    }
    setHasActivePaper(true);
    hasActivePaperRef.current = true;
    setTemplateId(nextId);
    setCitationStyle(meta.defaultCitationStyle);
    setPaperSize(meta.defaultPaperSize);
  };

  const handleSaveCustomTemplate = () => {
    const customState: PaperDocumentState = {
      version: 1,
      templateId,
      paperSize,
      citationStyle,
      filenameMeta,
      editorJson: editor?.getJSON() ?? editorJson,
      references,
      lastSavedAt: new Date().toISOString(),
    };
    localStorage.setItem(CUSTOM_TEMPLATE_KEY, JSON.stringify(customState));
    setHasCustomTemplate(true);
    void saveCrashRecoverySnapshot({
      activePaperId,
      activeDoc: hasActivePaperRef.current ? readCurrentDoc() : null,
      savedPapers,
      customTemplate: customState,
      updatedAt: customState.lastSavedAt,
    });
  };

  const handleLoadCustomTemplate = () => {
    const raw = localStorage.getItem(CUSTOM_TEMPLATE_KEY);
    if (!raw) return;
    try {
      const parsed = validatePaperDocumentState(JSON.parse(raw));
      if (parsed) loadParsedPaperState(parsed);
    } catch {
      // Ignore malformed custom template
    }
  };

  // Drag-and-drop image directly onto paper canvas
  const handleDropImageFile = (files:File[]) => setFigureModal({open:true,files});

  const handleChartTable = useCallback((tablePos: number) => {
    setFigureModal({ open: true, chartMode: true, tablePos });
  }, []);

  // On opening a paper, ProseMirror can select the entire title block.
  // Inserting at that selection would replace it, or another selected object.
  const insertPaperBlock = (block: { type: string; attrs: Record<string, unknown> }, afterTable?: number) => {
    if (!editor) return;
    const { doc } = editor.state;
    const chain = editor.chain().focus();
    if (afterTable !== undefined) {
      const table = doc.nodeAt(afterTable);
      if (table?.type.name === 'academicTable') {
        chain.insertContentAt(afterTable + table.nodeSize, block).run();
        return;
      }
    }
    const after=afterSelectedObject(editor.state);
    if(after!=null)chain.insertContentAt(after,block).run();
    else chain.insertContent(block).run();
  };

  function previewNumber(kind: 'academicTable' | 'academicFigure' | 'academicEquation', editPos?: number) {
    if (!editor) return 1;
    const { doc, selection } = editor.state;
    const pos = editPos ?? (selection instanceof NodeSelection ? selection.to : selection.from);
    return 1 + targets(doc).filter(item => item.kind === kind && item.pos < pos).length;
  }

  const handleConfirmFigure = (data: Omit<AcademicFigureData, 'id'>) => {
    if (!editor) return;
    if (typeof figureModal.editPos === 'number') {
      const figure = editor.state.doc.nodeAt(figureModal.editPos);
      if (figure?.type.name !== 'academicFigure') return;
      const tr = editor.state.tr.setNodeMarkup(figureModal.editPos, undefined, {
        ...(figure.attrs.src===data.src ? {adjustment:figure.attrs.adjustment,originalSrc:figure.attrs.originalSrc} : {}),
        ...data,
        id: figure.attrs.id || `fig-${Date.now()}`,
      });
      editor.view.dispatch(tr);
    } else {
      const figure = { type: 'academicFigure', attrs: { id: `fig-${Date.now()}`, ...data } };
      insertPaperBlock(figure, figureModal.tablePos);
    }
  };

  // Insert or Update Table
  const handleConfirmTable = (data: Omit<AcademicTableData, 'id'>) => {
    if (!editor) return;
    if (typeof tableModal.editPos === 'number') {
      const tr = editor.state.tr.setNodeMarkup(tableModal.editPos, undefined, {
        ...data,
        cellAlignments: data.cellAlign === (tableModal.initial?.cellAlign ?? 'auto')
          ? tableModal.initial?.cellAlignments : {},
        cellContent: tableModal.initial?.cellContent,
        cellImages: tableModal.initial?.cellImages,
        id: tableModal.initial?.id || `tbl-${Date.now()}`,
      });
      editor.view.dispatch(tr);
    } else {
      insertPaperBlock({ type: 'academicTable', attrs: { id: `tbl-${Date.now()}`, ...data } });
    }
  };

  useEffect(()=>{
    if(!editor || editor.isDestroyed)return;
    const root=editor.view.dom;
    const active=(event:Event)=>setCellEditor((event as CustomEvent).detail);
    const equation=(event:Event)=>setEquationModal({open:true,initialIsInline:true,...(event as CustomEvent).detail});
    const emptyEquation=(event:Event)=>setEquationModal({open:true,fence:(event as CustomEvent<EquationRange>).detail});
    root.addEventListener('cell-editor',active);
    root.addEventListener('cell-equation',equation);
    root.addEventListener('empty-equation',emptyEquation);
    return ()=>{
      root.removeEventListener('cell-editor',active);
      root.removeEventListener('cell-equation',equation);
      root.removeEventListener('empty-equation',emptyEquation);
    };
  },[editor]);

  // Insert or Update Equation
  const handleConfirmEquation = (latex: string, isInline: boolean) => {
    if (!editor) return;
    const {cell,editPos,fence}=equationModal;
    if (fence) {
      fillEmptyEquation(editor.view, fence, latex);
      editor.view.focus();
      return;
    }
    if(cell){
      if(cell.isDestroyed)return;
      if(editPos!==undefined){
        cell.view.dispatch(cell.state.tr.setNodeMarkup(editPos,undefined,{latex}));
        cell.commands.focus();
      }else cell.chain().focus().insertContent({type:'inlineEquation',attrs:{latex}}).run();
      return;
    }
    if (typeof equationModal.editPos === 'number') {
      const tr = editor.state.tr.setNodeMarkup(equationModal.editPos, undefined, {
        ...editor.state.doc.nodeAt(equationModal.editPos)?.attrs,
        latex,
      });
      editor.view.dispatch(tr);
    } else if (isInline) {
      const after=afterSelectedObject(editor.state);
      const node={type:'inlineEquation',attrs:{latex}};
      const chain=editor.chain().focus();
      if(after==null)chain.insertContent(node).run();
      else if(editor.state.doc.resolve(after).parent.inlineContent)chain.insertContentAt(after,node).run();
      else if(editor.state.doc.nodeAt(after)?.type.name==='paragraph')chain.insertContentAt(after+1,node).run();
      else chain.insertContentAt(after,{type:'paragraph',content:[node]}).run();
    } else {
      insertPaperBlock({type:'academicEquation',attrs:{latex}});
    }
  };

  // Reference Manager Handlers
  const handleAddReference = (ref: Omit<ReferenceItem, 'id'>) => {
    const newRef: ReferenceItem = {
      ...ref,
      id: newReferenceId(),
    };
    setReferences((prev) => [...prev, newRef]);
  };

  const handleAddReferencesBatch = (refs: Omit<ReferenceItem, 'id'>[]) => {
    const newRefs: ReferenceItem[] = refs.map((r) => ({
      ...r,
      id: newReferenceId(),
    }));
    setReferences((prev) => [...prev, ...newRefs]);
  };

  const handleUpdateReference = (id: string, patch: Partial<ReferenceItem>) => {
    setReferences((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const handleDeleteReference = (id: string) => {
    setHighlightedRefId(current => current === id ? null : current);
    setReferences((prev) => prev.filter((r) => r.id !== id));
  };

  const handleMoveReference = (id: string, direction: 'up' | 'down') => {
    setReferences((prev) => {
      const idx = prev.findIndex((r) => r.id === id);
      if (idx < 0) return prev;
      const target = direction === 'up' ? idx - 1 : idx + 1;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const handleCiteReference = (refId: string) => {
    if(compact)setSidebarOpen(false);
    if (!editor) return;
    editor
      .chain()
      .focus()
      .insertContent({
        type: 'citationNode',
        attrs: { refIds: [refId] },
      })
      .run();
  };

  const handleJumpToHeading = (headingText: string) => {
    if(compact)setSidebarOpen(false);
    const headings = document.querySelectorAll('.paper-prose h1, .paper-prose h2, .paper-prose h3, .paper-prose h4');
    for (const h of Array.from(headings)) {
      if (h.textContent?.trim() === headingText.trim()) {
        h.scrollIntoView({ behavior: 'smooth', block: 'center' });
        break;
      }
    }
  };

  // Exports
  // Never export or switch projects using a snapshot that is still waiting
  // for the typing burst to finish.
  const readCurrentDoc = useCallback((): PaperDocumentState => ({
    version: 1,
    templateId,
    paperSize,
    citationStyle,
    filenameMeta,
    editorJson: editor && !editor.isDestroyed ? editor.getJSON() : editorJson,
    references,
    lastSavedAt,
  }), [editor, templateId, paperSize, citationStyle, filenameMeta, editorJson, references, lastSavedAt]);

  const [reviewTool,setReviewTool]=useState<'Version History'|'Manuscript Readiness'>();
  const latestDraft=useRef(readCurrentDoc);
  latestDraft.current=readCurrentDoc;
  useEffect(()=>{
    if(!editor||!hasActivePaper||!activePaperId)return;
    // A version may come due mid-sentence. Wait for the same pause that
    // publishes the editor snapshot instead of reading the whole draft then.
    let timer = window.setTimeout(capture, 2000);
    function capture(){
      if(!editor || editor.isDestroyed || activeIdRef.current!==activePaperId || !hasActivePaperRef.current)return;
      if (openingPaper.current || snapshotTimer.current !== null || editor.view.composing) {
        timer = window.setTimeout(capture, 1000);
        return;
      }
      void versions(activePaperId,{paper:latestDraft.current(),name:''}).catch(()=>console.warn('Automatic version unavailable'));
      timer = window.setTimeout(capture, 300000);
    }
    return () => window.clearTimeout(timer);
  },[activePaperId,hasActivePaper,editor]);

  const handleExportPdf = useCallback(async () => {
    clearAllSelections();
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => setTimeout(resolve, 80));
    });

    flushPagination(editor);
    const desktop = getDesktopBridge();
    if (desktop) {
      const baseName = sanitizeFilenameForDownload(
        formatAcademicFilename(filenameMeta)
      );
      const res = await desktop.exportPdf({
        suggestedName: `${baseName}.pdf`,
        pageSize: paperSize,
      });
      if (!res.cancelled && !res.error) return;
    }
    window.print();
  }, [clearAllSelections, editor, filenameMeta, paperSize]);

  const handleExportDocx = useCallback(async () => {
    setIsExportingDocx(true);
    try {
      await exportToDocx(readCurrentDoc());
    } finally {
      setIsExportingDocx(false);
    }
  }, [readCurrentDoc]);

  const handleExportMarkdown = useCallback(() => {
    exportToMarkdown(readCurrentDoc());
  }, [readCurrentDoc]);

  // All project changes pass through the same checkpoint, including template
  // loads. Keep the previous draft even when the 350 ms autosave is pending.
  const loadParsedPaperState = useCallback((
    parsed: PaperDocumentState,
    fileName?: string | null,
    desktopPath?: string | null,
    existingId?: string,
    handle?: FileSystemFileHandle,
    previousFingerprint?: string,
  ) => {
    if (!editor || editor.isDestroyed) return;
    let doc;
    try {
      doc = editor.schema.nodeFromJSON(parsed.editorJson);
      doc.check();
    } catch {
      window.alert('This project contains unsupported or invalid paper content.');
      return;
    }
    if (activePaperId === existingId) {
      setProjectDialog(null);
      return;
    }
    if (hasActivePaperRef.current) {
      const previous = { ...readCurrentDoc(), lastSavedAt: new Date().toISOString() };
      try {
        upsertSavedPaper(activePaperId, previous, analysis.wordCount, true);
        void versions(activePaperId,{paper:previous,name:''}).catch(()=>console.warn('Automatic version unavailable'));
      } catch {
        if (!window.confirm('This device could not store the current draft. Continue only if you already saved a project file. Switch projects anyway?')) return;
      }
    }
    const id = existingId ?? `paper-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    const state = { ...parsed, references: normalizeReferenceIds(parsed.references), lastSavedAt: new Date().toISOString() };
    state.editorJson = doc.copy(normalizeFonts(doc.content)).toJSON();
    const fingerprint = existingId ? previousFingerprint : fileName ? fileFingerprint(state) : undefined;
    setSavedFingerprint(fingerprint ?? null);
    const count = analyzeDocument(state.editorJson, state.references, state.templateId).wordCount;
    const library = upsertSavedPaper(id, state, count);
    setSavedPapers(library);
    setHasActivePaper(true);
    hasActivePaperRef.current = true;
    bootId.current = null;
    activeIdRef.current = id;
    openingPaper.current = id;
    setActivePaperId(id);
    setLinkedFileHandle(handle ?? null);
    setLinkedDesktopPath(desktopPath ?? null);
    setLinkedFileName(fileName ?? null);
    if (!existingId && fileName && (handle || desktopPath)) {
      void setProjectLink(id, { fileName, handle, desktopPath, fingerprint });
    }
    setTemplateId(state.templateId);
    setPaperSize(state.paperSize);
    setCitationStyle(state.citationStyle);
    setFilenameMeta(state.filenameMeta);
    setReferences(state.references);
    setEditorJson(state.editorJson);
    setLastSavedAt(state.lastSavedAt);
    setSelectedBlockId(null);
    setHighlightedRefId(null);
    setRefPaginationBreaks({});
    setSaveFlash(false);
    setProjectDialog(null);
    setIsViewMode(false);

    setShowOverviewPage(false);
    setFigureModal({ open: false });
    setTableModal({ open: false });
    setEquationModal({ open: false });
    setLatexModalOpen(false);
    setPdfOpen(false);
    try { localStorage.removeItem(LIBRARY_CLEARED_KEY); } catch { /* Storage unavailable */ }
    void saveCrashRecoverySnapshot({ activePaperId: id, activeDoc: state, savedPapers: library,
      customTemplate: readCustomTemplateSafe(), updatedAt: state.lastSavedAt });
  }, [editor, activePaperId, readCurrentDoc, analysis.wordCount]);

  const openProjectContent = (text: string, name?: string, path?: string, handle?: FileSystemFileHandle) => {
    try {
      const parsed = validatePaperDocumentState(JSON.parse(text));
      if (parsed) {
        loadParsedPaperState(parsed, name, path, undefined, handle);
        return;
      }
    } catch { /* Show one error for malformed and unrelated files. */ }
    window.alert('Choose a valid ScholarDraft project (.scholardraft.json). Your current project is still open.');
  };

  const handleImportJsonBackup = async (file: File, handle?: FileSystemFileHandle) => {
    try { openProjectContent(await file.text(), file.name, undefined, handle); }
    catch { window.alert('Could not read that file. Your current project is still open.'); }
  };

  const handleOpenFile = async () => {
    const desktop = getDesktopBridge();
    if (desktop) {
      const res = await desktop.openPaper();
      if (res.cancelled) return;
      if (res.error) return window.alert(res.error);
      openProjectContent(res.content || '', res.fileName, res.filePath);
      return;
    }
    const browser = window as Window & { showOpenFilePicker?: (options: object) => Promise<FileSystemFileHandle[]> };
    if (window.self === window.top && browser.showOpenFilePicker) {
      try {
        const [file] = await browser.showOpenFilePicker({ types: [
          { description: 'ScholarDraft project', accept: { 'application/json': ['.json'] } },
        ] });
        if (file) await handleImportJsonBackup(await file.getFile(), file);
        return;
      } catch (error) {
        if ((error as Error).name === 'AbortError') return;
      }
    }
    projectInput.current?.click();
  };

  const triggerSaveFlash = useCallback(() => {
    setSaveFlash(true);
    setTimeout(() => setSaveFlash(false), 1800);
  }, []);

  const handleQuickSaveLocal = useCallback(async () => {
    const now = new Date().toISOString();
    const liveJson =
      editor && !editor.isDestroyed
        ? (editor.getJSON() as Record<string, unknown>)
        : editorJson;
    const stateToSave: PaperDocumentState = {
      version: 1,
      templateId,
      paperSize,
      citationStyle,
      filenameMeta,
      editorJson: liveJson,
      references,
      lastSavedAt: now,
    };
    setHasActivePaper(true);
    hasActivePaperRef.current = true;
    try {
      localStorage.removeItem(LIBRARY_CLEARED_KEY);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(stateToSave));
    } catch {
      // Ignore quota
    }
    setLastSavedAt(now);
    const nextLibrary = upsertSavedPaper(
      activePaperId,
      stateToSave,
      analysis.wordCount,
      true
    );
    setSavedPapers(nextLibrary);
    await saveCrashRecoverySnapshot({
      activePaperId,
      activeDoc: stateToSave,
      savedPapers: nextLibrary,
      customTemplate: readCustomTemplateSafe(),
      updatedAt: now,
    });
    if (linkedFileHandle || linkedDesktopPath) {
      if (!await writeHandleIfLinked(stateToSave, linkedFileHandle, linkedDesktopPath)) {
        throw new Error('The linked file could not be written.');
      }
      if (linkedFileName) void setProjectLink(activePaperId, {
        fileName: linkedFileName, handle: linkedFileHandle, desktopPath: linkedDesktopPath,
        fingerprint: fileFingerprint(stateToSave),
      });
    }
    triggerSaveFlash();
  }, [
    editor,
    activePaperId,
    analysis.wordCount,
    citationStyle,
    editorJson,
    filenameMeta,
    linkedDesktopPath,
    linkedFileHandle,
    linkedFileName,
    paperSize,
    references,
    templateId,
    triggerSaveFlash,
  ]);

  const handleSaveAsCopy = () => {
    const name = formatAcademicFilename(filenameMeta) + ' - Copy';
    loadParsedPaperState({ ...readCurrentDoc(),
      filenameMeta: { ...filenameMeta, customTitle: name, useAutoConvention: false } });
  };

  const handleSaveToComputer = useCallback(async (forceDialog = false) => {
    const state = { ...readCurrentDoc(), lastSavedAt: new Date().toISOString() };
    try {
      const result = await savePaperToDisk(state, linkedFileHandle, linkedDesktopPath, forceDialog);
      if (result.cancelled || activeIdRef.current !== activePaperId) return;
      setHasActivePaper(true);
      hasActivePaperRef.current = true;
      setLinkedFileHandle(result.handle);
      setLinkedDesktopPath(result.desktopPath ?? null);
      setLinkedFileName(result.fileName);
      const fingerprint = fileFingerprint(state);
      setSavedFingerprint(fingerprint);
      if (result.handle || result.desktopPath) {
        void setProjectLink(activePaperId, {
          fileName: result.fileName, handle: result.handle, desktopPath: result.desktopPath, fingerprint,
        });
      } else if (forceDialog) {
        void setProjectLink(activePaperId);
      }
      triggerSaveFlash();
    } catch (error) {
      window.alert('Save failed. ' + (error as Error).message);
    }
  }, [activePaperId, readCurrentDoc, linkedDesktopPath, linkedFileHandle, triggerSaveFlash]);

  const handleSaveAsDocx = useCallback(async () => {
    setIsExportingDocx(true);
    try {
      const result = await saveDocxToComputer(readCurrentDoc());
      if (!result.cancelled) {
        triggerSaveFlash();
      }
    } finally {
      setIsExportingDocx(false);
    }
  }, [readCurrentDoc, triggerSaveFlash]);

  // Listen to native Electron Desktop Menu commands & external file launches
  useEffect(() => {
    const desktop = getDesktopBridge();
    if (!desktop) return;
    const unsubs = [
      ...(['new', 'recent'] as const).map(mode =>
        desktop.onMenuCommand(mode === 'new' ? 'scholardraft:menu-new' : 'scholardraft:menu-recent', () => {

          setShowOverviewPage(false);
          setIsViewMode(false);
          setProjectDialog(mode);
        })),
      desktop.onMenuCommand('scholardraft:menu-open', () => {
        void handleOpenFile();
      }),
      desktop.onMenuCommand('scholardraft:menu-save', () => {
        if (!hasActivePaperRef.current) return;
        void handleSaveToComputer(false);
      }),
      desktop.onMenuCommand('scholardraft:menu-save-as', () => {
        if (!hasActivePaperRef.current) return;
        void handleSaveToComputer(true);
      }),
      desktop.onMenuCommand('scholardraft:menu-export-docx', () => {
        if (!hasActivePaperRef.current) return;
        void handleSaveAsDocx();
      }),
      desktop.onMenuCommand('scholardraft:menu-export-pdf', () => {
        if (!hasActivePaperRef.current) return;
        void handleExportPdf();
      }),
      desktop.onMenuCommand('scholardraft:menu-zoom-in', () => {
        setZoom((z) => Math.min(200, z + 10));
      }),
      desktop.onMenuCommand('scholardraft:menu-zoom-out', () => {
        setZoom((z) => Math.max(25, z - 10));
      }),
      desktop.onMenuCommand('scholardraft:menu-zoom-reset', () => {
        setZoom(100);
      }),
      desktop.onMenuCommand('scholardraft:menu-view-mode', () => {
        if (!hasActivePaperRef.current) return;
        setIsViewMode((prev) => {
          if (!prev) clearAllSelections();
          return !prev;
        });
      }),
      desktop.onMenuCommand('scholardraft:menu-toggle-sidebar', () => {
        setSidebarOpen((v) => !v);
      }),
      desktop.onMenuCommand('scholardraft:opened-external-file', (data) => {
        const payload = data as
          | { filePath?: string; fileName?: string; content?: string }
          | undefined;
        if (!payload?.content) return;
        try {
          const parsed = validatePaperDocumentState(JSON.parse(payload.content));
          if (parsed) {
            loadParsedPaperState(
              parsed,
              payload.fileName || null,
              payload.filePath || null
            );
          }
        } catch {
          // Ignore malformed file
        }
      }),
    ];

    return () => unsubs.forEach((fn) => fn());
  }, [
    clearAllSelections,setZoom,
    handleExportPdf,
    handleOpenFile,
    handleSaveAsDocx,
    handleSaveToComputer,
    linkedDesktopPath,
    loadParsedPaperState,
  ]);

  const handleOpenSavedPaper = async (entry: SavedPaperEntry) => {
    const link = await getProjectLink(entry.id);
    if (activeIdRef.current !== activePaperId) return;
    loadParsedPaperState(entry.docState, link?.fileName, link?.desktopPath, entry.id, link?.handle ?? undefined, link?.fingerprint);
  };

  const handleDeleteSavedPaper = (id: string) => {
    bootId.current = null;
    removedByProject.current.delete(id);
    void setProjectLink(id);
    const next = deleteSavedPaper(id);
    void versions(id,'clear').catch(()=>console.warn('Could not clear version history'));
    void reviewHistory(id,'clear').catch(()=>{});
    setSavedPapers(next);

    try {
      if (localStorage.getItem(ACTIVE_PAPER_ID_KEY) === id) {
        localStorage.removeItem(STORAGE_KEY);
        localStorage.removeItem(ACTIVE_PAPER_ID_KEY);
      }
    } catch { /* Storage unavailable */ }
    if (id === activePaperId || next.length === 0) {
      setHasActivePaper(false);
      hasActivePaperRef.current = false;
      try {
        localStorage.removeItem(STORAGE_KEY);
        localStorage.removeItem(ACTIVE_PAPER_ID_KEY);
        if (next.length === 0) {
          localStorage.setItem(LIBRARY_CLEARED_KEY, '1');
        }
      } catch {
        // Ignore
      }

      if (next.length === 0) {
        void clearCrashRecoverySnapshots();
      } else {
        void saveCrashRecoverySnapshot({
          activePaperId: '',
          activeDoc: null,
          savedPapers: next,
          customTemplate: readCustomTemplateSafe(),
          updatedAt: new Date().toISOString(),
        });
      }

      const blankBundle = buildTemplateBundle('blank', 'blank');
      const freshId = `paper-${Date.now()}`;
      setActivePaperId(freshId);
      setLinkedFileHandle(null);
      setLinkedDesktopPath(null);
      setLinkedFileName(null);
      setTemplateId('blank');
      setPaperSize('a4');
      setCitationStyle('ieee');
      setFilenameMeta(blankBundle.filenameMeta);
      setReferences(blankBundle.references);
      setEditorJson(blankBundle.editorJson);

    } else {
      void saveCrashRecoverySnapshot({
        activePaperId,
        activeDoc: hasActivePaper ? readCurrentDoc() : null,
        savedPapers: next,
        customTemplate: readCustomTemplateSafe(),
        updatedAt: new Date().toISOString(),
      });
    }
  };

  const handleStartNewPaper = (nextTemplateId: TemplateId, name = '') => {
    const meta = TEMPLATE_METADATA[nextTemplateId];
    const bundle = buildTemplateBundle(nextTemplateId, 'blank');
    const taken = new Set(savedPapers.map(entry => entry.filename));
    const base = name || 'Untitled project';
    let title = base;
    for (let i = 2; taken.has(title); i++) title = base + ' ' + i;
    loadParsedPaperState({
      ...bundle, version: 1, paperSize: meta.defaultPaperSize,
      citationStyle: meta.defaultCitationStyle, lastSavedAt: new Date().toISOString(),
      filenameMeta: { ...bundle.filenameMeta, useAutoConvention: false, customTitle: title },
    });
  };

  const handleEnterViewMode = useCallback(() => {
    clearAllSelections();

    setIsViewMode(true);
  }, [clearAllSelections]);

  const handleSaveAndExit = useCallback(async () => {
    clearAllSelections();
    try {
      await handleQuickSaveLocal();
    } catch (error) {
      window.alert('Unable to save and exit. Use Save As to keep a copy. ' + (error as Error).message);
      return;
    }
    if (activeIdRef.current !== activePaperId) return;
    void versions(activePaperId,{paper:latestDraft.current(),name:''}).catch(()=>console.warn('Automatic version unavailable'));
    setIsViewMode(false);
    setProjectDialog(null);
    bootId.current = null;
    hasActivePaperRef.current = false;
    setHasActivePaper(false);
    setActivePaperId('');
    setLinkedFileHandle(null);
    setLinkedDesktopPath(null);
    setLinkedFileName(null);
    setEditorJson({ type: 'doc', content: [{ type: 'paragraph' }] });
    setReferences([]);
  }, [activePaperId, clearAllSelections, handleQuickSaveLocal]);

  // Unified OS-aware keyboard shortcuts (Mac vs Windows/Linux)
  useEffect(() => {
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      // Printable characters without shortcut modifiers belong to the focused field.
      if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) return;
      if (e.target instanceof Element && e.target.closest('dialog[open]')) return;
      if (e.key === 'Escape' && document.querySelector('.block-tools-dock :popover-open')) return;
      if (e.target instanceof Element && e.target.matches('[data-cell-range]') &&
          ['Delete','Backspace'].includes(e.key)) return;
      const anyModalOpen =
        localPapersOpen ||
        latexModalOpen ||
        figureModal.open ||
        tableModal.open ||
        equationModal.open;

      if (!anyModalOpen && !showOverviewPage && !isHome && !isViewMode && !e.altKey && !e.shiftKey &&
        (e.ctrlKey || e.metaKey) && (e.code === 'KeyF' || e.code === 'KeyH')) {
        e.preventDefault();
        e.stopPropagation();
        setFindRequest({ replace: e.code === 'KeyH' });
        return;
      }
      if (!anyModalOpen && findRequest && e.key === 'Escape') {
        e.preventDefault();
        setFindRequest(null);
        editor?.view.focus();
        return;
      }

      if (e.key === 'Escape') {
        if (latexModalOpen) {
          e.preventDefault();
          setLatexModalOpen(false);
          return;
        }
        if (figureModal.open) {
          e.preventDefault();
          setFigureModal({ open: false });
          return;
        }
        if (tableModal.open) {
          e.preventDefault();
          setTableModal({ open: false });
          return;
        }
        if (equationModal.open) {
          e.preventDefault();
          setEquationModal({ open: false });
          return;
        }
        if (localPapersOpen) {
          e.preventDefault();
          setProjectDialog(null);
          return;
        }
        if (isViewMode) {
          e.preventDefault();
          setIsViewMode(false);
          return;
        }
        if(compact&&sidebarOpen){setSidebarOpen(false);return;}
        clearAllSelections();
        return;
      }

      if (!anyModalOpen && !showOverviewPage && matchesShortcut(e, 'openPapers')) {
        e.preventDefault();
        void handleOpenFile();
        return;
      }
      if (anyModalOpen || showOverviewPage || isHome) {
        return;
      }

      if (isViewMode) {
        if (matchesShortcut(e, 'viewMode')) {
          e.preventDefault();
          setIsViewMode(false);
          return;
        }
        if (matchesShortcut(e, 'saveLocal')) {
          e.preventDefault();
          void handleSaveToComputer(false);
          return;
        }
        if (matchesShortcut(e, 'exportPdf')) {
          e.preventDefault();
          void handleExportPdf();
          return;
        }
        if (matchesShortcut(e, 'zoomIn')) {
          e.preventDefault();
          setZoom((z) => Math.min(200, z + 10));
          return;
        }
        if (matchesShortcut(e, 'zoomOut')) {
          e.preventDefault();
          setZoom((z) => Math.max(25, z - 10));
          return;
        }
        if (matchesShortcut(e, 'zoomReset')) {
          e.preventDefault();
          setZoom(100);
          return;
        }
        return;
      }

      // File, Export & Workspace shortcuts
      if (matchesShortcut(e, 'saveProjectFile')) {
        e.preventDefault();
        void handleSaveToComputer(true);
        return;
      }
      if (matchesShortcut(e, 'saveLocal')) {
        e.preventDefault();
        void handleSaveToComputer(false);
        return;
      }

      if (matchesShortcut(e, 'exportPdf')) {
        e.preventDefault();
        void handleExportPdf();
        return;
      }
      if (matchesShortcut(e, 'exportDocx')) {
        e.preventDefault();
        void handleExportDocx();
        return;
      }
      if (matchesShortcut(e, 'exportMarkdown')) {
        e.preventDefault();
        handleExportMarkdown();
        return;
      }
      if (matchesShortcut(e, 'viewMode')) {
        e.preventDefault();
        handleEnterViewMode();
        return;
      }
      if (matchesShortcut(e, 'saveAndExit')) {
        e.preventDefault();
        void handleSaveAndExit();
        return;
      }
      if (matchesShortcut(e, 'toggleSidebar')) {
        e.preventDefault();
        setSidebarOpen((v) => !v);
        return;
      }
      if (matchesShortcut(e, 'sidebarOutline')) {
        e.preventDefault();
        setSidebarOpen(true);
        setSidebarTab('outline');
        return;
      }
      if (matchesShortcut(e, 'sidebarReferences')) {
        e.preventDefault();
        handleOpenReferences();
        return;
      }
      if (matchesShortcut(e, 'zoomIn')) {
        e.preventDefault();
        setZoom((z) => Math.min(200, z + 10));
        return;
      }
      if (matchesShortcut(e, 'zoomOut')) {
        e.preventDefault();
        setZoom((z) => Math.max(25, z - 10));
        return;
      }
      if (matchesShortcut(e, 'zoomReset')) {
        e.preventDefault();
        setZoom(100);
        return;
      }

      // Academic Inserts
      if (matchesShortcut(e, 'insertChart')) {
        e.preventDefault();
        setFigureModal({ open: true, chartMode: true });
        return;
      }
      if (matchesShortcut(e, 'insertAlgorithm')) {
        e.preventDefault();
        if (editor && !e.repeat) void openAlgorithm(editor);
        return;
      }
      if (matchesShortcut(e, 'insertFigure')) {
        e.preventDefault();
        setFigureModal({ open: true });
        return;
      }
      if (matchesShortcut(e, 'insertTable')) {
        e.preventDefault();
        setTableModal({ open: true });
        return;
      }
      const inlineMath = matchesShortcut(e, 'insertInlineEquation');
      if (inlineMath || matchesShortcut(e, 'insertEquation')) {
        e.preventDefault();
        e.stopPropagation();
        if (e.repeat) return;
        setEquationModal({ open: true, initialIsInline: inlineMath || !!cellEditor, cell:cellEditor??undefined });
        return;
      }
      if (matchesShortcut(e, 'pasteLatex')) {
        e.preventDefault();
        setLatexModalOpen(true);
        return;
      }
      if (matchesShortcut(e, 'insertCitation')) {
        e.preventDefault();
        handleOpenReferences();
        return;
      }

      const activeEl = document.activeElement as HTMLElement | null;
      const isExternalInput = Boolean(
        activeEl &&
          (activeEl.tagName === 'INPUT' ||
            activeEl.tagName === 'TEXTAREA' ||
            activeEl.tagName === 'SELECT' ||
            (activeEl.isContentEditable &&
              !activeEl.classList.contains('paper-prose')))
      );

      if (!isExternalInput && editor && !editor.isDestroyed) {
        if (e.target === editor.view.dom) {
          const action = paperActions.find(id => matchesShortcut(e, id));
          if (action && (e.repeat || runPaperAction(editor, templateId, action))) {
            e.preventDefault();
            e.stopPropagation();
            return;
          }
        }
        if (matchesShortcut(e, 'insertSection')) {
          e.preventDefault();
          e.stopPropagation();
          insertAutoNumberedSectionHeading(editor, templateId, false);
          return;
        }
        if (matchesShortcut(e, 'insertSubsection')) {
          e.preventDefault();
          e.stopPropagation();
          insertAutoNumberedSectionHeading(editor, templateId, true);
          return;
        }

        // Delete / Edit selected academic block when not typing in an input
        if (
          selectedBlockId &&
          !e.metaKey &&
          !e.ctrlKey &&
          !e.altKey &&
          !e.shiftKey
        ) {
          const isDel = e.key === 'Delete' || e.key === 'Backspace';
          const isEnter = e.key === 'Enter' && activeEl?.tagName !== 'BUTTON';

          const extractPos = (prefix: string): number | null => {
            if (!selectedBlockId.startsWith(prefix)) return null;
            const n = Number(selectedBlockId.slice(prefix.length));
            return Number.isFinite(n) ? n : null;
          };

          const figPos = extractPos('figure-');
          const tblPos = extractPos('table-');
          const eqPos = extractPos('eq-');
          const inlineEqPos = extractPos('inline-eq-');

          if (isDel && tblPos !== null) {
            const nodeAtPos = editor.state.doc.nodeAt(tblPos);
            if (nodeAtPos && nodeAtPos.type.name === 'academicTable') {
              e.preventDefault();
              editor.view.dispatch(
                editor.state.tr.delete(tblPos, tblPos + nodeAtPos.nodeSize)
              );
              setSelectedBlockId(null);
              return;
            }
          }

          if (isEnter) {
            if (figPos !== null) {
              const nodeAtPos = editor.state.doc.nodeAt(figPos);
              if (nodeAtPos?.type.name === 'academicFigure') {
                e.preventDefault();
                handleEditFigureFromNode(figPos, nodeAtPos.attrs);
                return;
              }
            }
            if (tblPos !== null) {
              const nodeAtPos = editor.state.doc.nodeAt(tblPos);
              if (nodeAtPos?.type.name === 'academicTable') {
                e.preventDefault();
                handleEditTableFromNode(tblPos, nodeAtPos.attrs);
                return;
              }
            }
            if (eqPos !== null) {
              const nodeAtPos = editor.state.doc.nodeAt(eqPos);
              if (nodeAtPos?.type.name === 'academicEquation') {
                e.preventDefault();
                handleEditEquationFromNode(
                  eqPos,
                  String(nodeAtPos.attrs.latex || ''),
                  false
                );
                return;
              }
            }
            if (inlineEqPos !== null) {
              const nodeAtPos = editor.state.doc.nodeAt(inlineEqPos);
              if (nodeAtPos?.type.name === 'inlineEquation') {
                e.preventDefault();
                handleEditEquationFromNode(
                  inlineEqPos,
                  String(nodeAtPos.attrs.latex || ''),
                  true
                );
                return;
              }
            }
          }
        }
      }
    };

    window.addEventListener('keydown', onGlobalKeyDown, true);
    return () => window.removeEventListener('keydown', onGlobalKeyDown, true);
  }, [
    findRequest,compact,sidebarOpen,setZoom,
    clearAllSelections,
    editor,
    cellEditor, equationModal.open,
    figureModal.open,
    handleEditEquationFromNode,
    handleEditFigureFromNode,
    handleEditTableFromNode,
    handleEnterViewMode,
    handleExportDocx,
    handleExportMarkdown,
    handleExportPdf,
    handleOpenReferences,
    handleOpenFile,
    handleSaveAndExit,
    handleSaveToComputer,
    isHome,
    isViewMode,
    latexModalOpen,
    localPapersOpen,
    selectedBlockId,
    showOverviewPage,
    tableModal.open,
    templateId,
  ]);

  const handleImportLatexBlankPaper = (parsed: ParsedLatexDocument) => {
    const now = new Date().toISOString();
    const nextJson = {
      type: 'doc',
      content: parsed.bodyNodes,
    };
    const nextFilenameMeta: FilenameMeta = {
      conferenceTrack: 'Manuscript',
      lastName: 'AUTHOR',
      firstName: 'First',
      useAutoConvention: false,
      customTitle: parsed.title
        ? sanitizeFilenameForDownload(parsed.title).slice(0, 60)
        : 'LaTeX_Manuscript',
    };
    const freshState: PaperDocumentState = {
      version: 1,
      templateId: 'blank',
      paperSize: 'a4',
      citationStyle: 'ieee',
      filenameMeta: nextFilenameMeta,
      editorJson: nextJson,
      references: parsed.references,
      lastSavedAt: now,
    };

    loadParsedPaperState(freshState);
  };

  const handleInsertLatexIntoCurrent = (parsed: ParsedLatexDocument) => {
    setHasActivePaper(true);
    hasActivePaperRef.current = true;
    try {
      localStorage.removeItem(LIBRARY_CLEARED_KEY);
    } catch {
      // Ignore
    }
    if (parsed.references.length > 0) {
      setReferences((prev) => [...prev, ...parsed.references]);
    }
    const liveContent = readCurrentDoc().editorJson.content;
    const existingContent = Array.isArray(liveContent)
      ? (liveContent as Array<Record<string, unknown>>)
      : [];
    const alreadyHasRefsBlock = existingContent.some(
      (n) => n.type === 'referencesBlock'
    );
    const nodesToInsert = parsed.bodyNodes.filter(
      (n) =>
        n.type !== 'paperHeader' &&
        n.type !== 'abstractBlock' &&
        (!alreadyHasRefsBlock || n.type !== 'referencesBlock')
    );
    if (editor && nodesToInsert.length > 0) {
      editor.chain().focus().insertContent(nodesToInsert).run();
    }

  };

  const handleCheckForUpdates = () => updateControls.current?.check();

  const currentFilename = formatAcademicFilename(filenameMeta);
  const currentTitle = extractPaperTitle(editorJson, currentFilename);

  const paperContextValue = useMemo(
    () => ({
      templateId,
      citationStyle,
      references,
      selectedBlockId,
      isViewMode,
      refPaginationBreaks,
      setSelectedBlockId: handleSelectBlock,
      onEditFigure: handleEditFigureFromNode,
      onEditTable: handleEditTableFromNode,
      onChartTable: handleChartTable,
      onEditEquation: handleEditEquationFromNode,
      onOpenReferences: handleOpenReferences,
    }),
    [
      templateId,
      citationStyle,
      references,
      selectedBlockId,
      isViewMode,
      refPaginationBreaks,
      handleSelectBlock,
      handleEditFigureFromNode,
      handleEditTableFromNode,
      handleChartTable,
      handleEditEquationFromNode,
      handleOpenReferences,
    ]
  );

  return (
    <PaperEditorProvider value={paperContextValue}>
      <input hidden type="file" accept=".json,application/json" ref={projectInput}
        onChange={event => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void handleImportJsonBackup(file);
        }} />
      {showOverviewPage ? (
        <LandingPage
          onOpenEditor={(tpl) => {
            if (tpl) {
              handleStartNewPaper(tpl);
            }
            setShowOverviewPage(false);
          }}
        />
      ) : isHome ? (
        <HomePage
          desktopVersion={desktopVersion}
          onCheckForUpdates={getDesktopBridge() ? handleCheckForUpdates : undefined}
          savedPapers={savedPapers}
          onOpenFile={() => void handleOpenFile()}
          onOpenSavedPaper={handleOpenSavedPaper}
          onDownloadSavedDocx={(entry) => void exportToDocx(entry.docState)}
          onDownloadSavedPaper={(entry) => downloadPaperFile(entry.docState)}
          onDeleteSavedPaper={handleDeleteSavedPaper}
          onStartNewPaper={() => setProjectDialog('new')}
          onImportPdf={() => setPdfOpen(true)}
          onOpenLatexImport={() => setLatexModalOpen(true)}
        />
      ) : (
        <div className="editor-shell h-dvh w-full flex flex-col bg-slate-100 overflow-hidden print-reset-layout"
          onPointerDownCapture={e=>{
            const target=e.target as Element;
            // Commands such as Bold, Insert Citation and the word counter need the active range.
            if(!e.isPrimary||e.button!==0||!e.currentTarget.contains(target)||
               target.closest('.paper-viewport,button,a,label,input,select,textarea,dialog,[role="dialog"],[role="menu"],.fixed,.block-tools-dock'))return;
            clearAllSelections();
          }}>
          {isViewMode ? (
            /* Distraction-Free View Paper Floating Bar */
            <div className="reading-bar no-print fixed top-3 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 bg-white/95 backdrop-blur-sm border border-slate-200/90 rounded-full shadow-lg px-3.5 py-1.5 text-xs select-none max-w-[95vw]">
              <span className="font-semibold text-slate-900 truncate max-w-[200px]">
                {currentTitle}
              </span>
              <span className="hidden sm:inline text-slate-300">|</span>
              <span className="hidden sm:inline text-[11px] font-mono-tabular text-slate-500 whitespace-nowrap">
                {TEMPLATE_METADATA[templateId].shortName} · {stats.pageCount}{' '}
                {stats.pageCount === 1 ? 'page' : 'pages'}
              </span>
              <SelectedWordCount key={activePaperId} />

              <span className="h-4 w-px bg-slate-200 mx-0.5" />

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(25, z - 10))}
                  className="p-1 rounded-full text-slate-600 hover:bg-slate-100"
                  data-tooltip="Zoom Out"
                  data-shortcut={getShortcutLabel('zoomOut')}
                  data-tooltip-pos="bottom"
                  aria-label="Zoom Out"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoom(100)}
                  className="px-1.5 py-0.5 rounded font-mono-tabular text-[11px] text-slate-700 hover:bg-slate-100"
                  data-tooltip="Reset Zoom to 100%"
                  data-shortcut={getShortcutLabel('zoomReset')}
                  data-tooltip-pos="bottom"
                  aria-label="Reset Zoom"
                >
                  {zoom}%
                </button>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(200, z + 10))}
                  className="p-1 rounded-full text-slate-600 hover:bg-slate-100"
                  data-tooltip="Zoom In"
                  data-shortcut={getShortcutLabel('zoomIn')}
                  data-tooltip-pos="bottom"
                  aria-label="Zoom In"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>

              <span className="h-4 w-px bg-slate-200 mx-0.5" />

              <button
                type="button"
                onClick={() => void handleSaveToComputer(false)}
                data-tooltip="Save project file"
                data-shortcut={getShortcutLabel('saveLocal')}
                data-tooltip-pos="bottom"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
              >
                {saveFlash ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-700" />
                    <span className="text-emerald-700">Saved</span>
                  </>
                ) : (
                  <>
                    <Save className="w-3.5 h-3.5 text-blue-900" />
                    <span className="hidden md:inline">Save</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => void handleExportPdf()}
                data-tooltip="Print / Export PDF"
                data-shortcut={getShortcutLabel('exportPdf')}
                data-tooltip-pos="bottom"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5 text-blue-900" />
                <span className="hidden md:inline">PDF</span>
              </button>

              <button
                type="button"
                onClick={() => setIsViewMode(false)}
                data-tooltip="Return to Editor"
                data-shortcut={getShortcutLabel('escape')}
                data-tooltip-pos="bottom"
                className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 whitespace-nowrap shadow-2xs"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Edit Paper</span>
              </button>
            </div>
          ) : (
            <>
              {/* Zone 1: Top Menu & Action Bar */}
              {reviewTool&&editor&&<dialog ref={node=>{if(node&&!node.open)node.showModal()}}
                aria-label={reviewTool} onClose={()=>setReviewTool(undefined)}
                className="m-auto rounded-xl shadow-xl w-[min(720px,94vw)] max-h-[86vh] text-sm text-slate-800 backdrop:bg-slate-950/40">
                <header className="sticky top-0 bg-white border-b flex justify-between p-4">
                  <h2 className="font-semibold text-lg">{reviewTool}</h2>
                  <button onClick={()=>setReviewTool(undefined)}>Close</button>
                </header>
                <div className="p-5">
                  {reviewTool==='Version History'?<Versions key={activePaperId} project={activePaperId} current={readCurrentDoc()}
                    restore={paper=>{
                      setReviewTool(undefined);
                      loadParsedPaperState({...paper,filenameMeta:{...paper.filenameMeta,useAutoConvention:false,
                        customTitle:(paper.filenameMeta.customTitle||'Paper')+' (restored)'}});
                    }}/>:
                    <Readiness editor={editor} project={activePaperId} paper={{templateId,references,citationStyle}} stats={stats}
                      references={handleOpenReferences} close={()=>setReviewTool(undefined)}/>}
                </div>
              </dialog>}
              <TopBar
                onVersions={()=>setReviewTool('Version History')}
                onReadiness={()=>setReviewTool('Manuscript Readiness')}
                templateId={templateId}
                paperSize={paperSize}
                filenameMeta={filenameMeta}
                sidebarOpen={sidebarOpen}
                isExportingDocx={isExportingDocx}
                hasCustomTemplate={hasCustomTemplate}
                saveFlash={saveFlash && !fileDirty}
                onUpdateFilenameMeta={setFilenameMeta}
                onSwitchTemplate={handleSwitchTemplate}
                onSaveCustomTemplate={handleSaveCustomTemplate}
                onLoadCustomTemplate={handleLoadCustomTemplate}
                onTogglePaperSize={setPaperSize}
                onOpenLocalPapers={() => setProjectDialog('recent')}
                onNewProject={() => setProjectDialog('new')}
                onOpenFile={() => void handleOpenFile()}
                onSaveAs={() => void handleSaveToComputer(true)}
                onDuplicate={handleSaveAsCopy}
                linkedFileName={linkedFileName}
                onEnterViewMode={handleEnterViewMode}
                onSaveAndExit={() => void handleSaveAndExit()}
                onSaveToComputer={() => void handleSaveToComputer(false)}
                onExportPdf={() => void handleExportPdf()}
                onExportDocx={() => void handleExportDocx()}
                onExportMarkdown={handleExportMarkdown}
                onToggleSidebar={() => setSidebarOpen((v) => !v)}
                onOpenDownloadsOverview={() => setShowOverviewPage(true)}
                onImportPdf={() => setPdfOpen(true)}
                onOpenLatexImport={() => setLatexModalOpen(true)}
                onCheckForUpdates={handleCheckForUpdates}
                desktopVersion={desktopVersion}
              />

              {/* Zone 2: Formatting Ribbon Toolbar */}
              <RibbonToolbar cellEditor={cellEditor}
                key={activePaperId}
                onFind={() => setFindRequest({ replace: true })}
                removedParts={removedParts}
                editor={editor}
                templateId={templateId}
                onInsertFigure={() => setFigureModal({ open: true })}
                onInsertChart={() => setFigureModal({ open: true, chartMode: true })}
                onInsertTable={() => setTableModal({ open: true })}
                onInsertEquation={() => setEquationModal({ open: true, initialIsInline:!!cellEditor, cell:cellEditor??undefined })}
                onInsertCitation={() => handleOpenReferences()}
              />
              {findRequest && editor && !editor.isDestroyed && <FindBar
                editor={editor} template={templateId} request={findRequest}
                close={() => { setFindRequest(null); editor.view.focus(); }}
              />}
            </>
          )}

          {/* Zone 3 & 4: Center Paper Canvas + Collapsible Right Sidebar */}
          <div ref={workspace} className="editor-workspace relative flex-1 min-w-0 min-h-0 flex overflow-hidden print-reset-layout">
            <PaperCanvas
              editor={editor}
              templateId={templateId}
              paperSize={paperSize}
              zoom={zoom}
              onFitZoom={setFitZoom}
              onChangeZoom={setZoom}
              isViewMode={isViewMode}
              onPageCountChange={setPageCount}
              onRefPaginationChange={setRefPaginationBreaks}
              onDropImageFile={handleDropImageFile}
              onClearSelection={clearAllSelections}
              onClearBlockSelection={() => setSelectedBlockId(null)}
            />

            {!isViewMode && compact && sidebarOpen && <button type="button" aria-label="Dismiss sidebar"
              className="absolute inset-0 z-20 bg-slate-950/25" onClick={()=>{setSidebarOpen(false);clearAllSelections();}}/>}
            {!isViewMode && (
              <RightSidebar
                referenceCheck={editor && sidebarOpen && (
                  <ReferenceCheck key={activePaperId} editor={editor} refs={references} style={citationStyle} onOpen={handleOpenReferences} />
                )}
                isOpen={sidebarOpen}
                activeTab={sidebarTab}
                onChangeTab={setSidebarTab}
                researchPanel={editor && (
                  <React.Suspense fallback={<p className="p-4 text-xs">Loading AI Check…</p>}>
                    <ResearchPanel project={activePaperId} key={activePaperId + templateId} editor={editor} template={templateId} />
                  </React.Suspense>
                )}
                outline={analysis.outline}
                onReadiness={()=>setReviewTool("Manuscript Readiness")}
                readinessChecks={analysis.readinessChecks}
                references={references}
                citationStyle={citationStyle}
                highlightedRefId={highlightedRefId}
                highlightTick={highlightTick}
                onJumpToHeading={handleJumpToHeading}
                onChangeCitationStyle={setCitationStyle}
                onAddReference={handleAddReference}
                onAddReferencesBatch={handleAddReferencesBatch}
                onUpdateReference={handleUpdateReference}
                onDeleteReference={handleDeleteReference}
                onMoveReference={handleMoveReference}
                onCiteReference={handleCiteReference}
              />
            )}
          </div>

          <div className="block-tools-dock no-print">
            {!isViewMode && editor && selectedBlockId?.startsWith('insert-') && (
              <ToolRow label="selection tools">
                <MoveBlock editor={editor} getPos={() => {
                  const {selection} = editor.state;
                  return selection instanceof NodeSelection && selectedBlockId === `insert-${selection.from}`
                    ? selection.from : undefined;
                }}/>
              </ToolRow>
            )}
          </div>
          {/* Bottom Status Bar */}
          {!isViewMode && (
            <StatusBar
              key={activePaperId}
              writingChecks={editor && <WritingChecks key={activePaperId+templateId} project={activePaperId}
                template={templateId} editor={editor} workspace={workspace} compact={compact}
                rightOpen={sidebarOpen} closeRight={()=>setSidebarOpen(false)}/>}
              countedText={analysis.countedText}
              paragraphCount={analysis.paragraphCount}
              fileDirty={fileDirty}
              fileName={linkedFileName}
              stats={stats}
              zoom={zoom}
              onFit={()=>setCustomZoom(null)}
              lastSavedAt={lastSavedAt}
              hasActivePaper={hasActivePaper}
              templateId={templateId}
              onChangeZoom={setZoom}
              onOpenReferencesTab={() => handleOpenReferences()}
            />
          )}

          {/* Modals */}


          {figureModal.open && figureModal.chartMode && (
            <React.Suspense fallback={<div className="fixed inset-0 z-50 grid place-items-center bg-white/75">Loading chart editor…</div>}>
              <ChartModal
                initial={figureModal.initial}
                table={figureModal.tablePos === undefined ? undefined :
                  editor?.state.doc.nodeAt(figureModal.tablePos)?.attrs as AcademicTableData}
                onClose={() => setFigureModal({ open: false })}
                onConfirm={handleConfirmFigure}
              />
            </React.Suspense>
          )}
          <FigureModal
            templateId={templateId}
            isOpen={figureModal.open && !figureModal.chartMode}
            nextFigureNumber={figureModal.open ? previewNumber('academicFigure', figureModal.editPos) : 1}
            initialData={figureModal.initial}
            files={figureModal.files}
            isEditing={typeof figureModal.editPos === 'number'}
            onClose={() => setFigureModal({ open: false })}
            onConfirm={handleConfirmFigure}
          />

          <TableModal
            isOpen={tableModal.open}
            templateId={templateId}
            nextTableNumber={tableModal.open ? previewNumber('academicTable', tableModal.editPos) : 1}
            initialData={tableModal.initial}
            isEditing={typeof tableModal.editPos === 'number'}
            onClose={() => setTableModal({ open: false })}
            onConfirm={handleConfirmTable}
          />

          <EquationModal
            isOpen={equationModal.open} inlineOnly={!!equationModal.cell} displayOnly={!!equationModal.fence}
            nextEquationNumber={equationModal.open?previewNumber('academicEquation',equationModal.editPos):1}
            initialLatex={equationModal.initialLatex}
            initialIsInline={equationModal.initialIsInline}
            isEditing={typeof equationModal.editPos === 'number'}
            onClose={() => setEquationModal({ open: false })}
            onConfirm={handleConfirmEquation}
          />
        </div>
      )}

      {projectDialog && (
        <LocalPapersModal
          mode={projectDialog}
          activePaperId={activePaperId}
          savedPapers={savedPapers}
          onClose={() => setProjectDialog(null)}
          onOpenSavedPaper={handleOpenSavedPaper}
          onDeleteSavedPaper={handleDeleteSavedPaper}
          onStartNewPaper={handleStartNewPaper}
          onOpenFile={() => void handleOpenFile()}
        />
      )}
      {pdfOpen && <PdfImportModal onClose={() => setPdfOpen(false)}
        onImport={paper => loadParsedPaperState(paper)} />}
      <LatexImportModal
        isOpen={latexModalOpen}
        onClose={() => setLatexModalOpen(false)}
        onImportBlankPaper={handleImportLatexBlankPaper}
        onInsertIntoCurrent={isHome ? undefined : handleInsertLatexIntoCurrent}
      />

      <DesktopUpdates ref={updateControls} beforeInstall={flushActivePaperSync} />
      <ShortcutTooltipLayer />
    </PaperEditorProvider>
  );
}
