import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useEditor } from '@tiptap/react';
import { NodeSelection, TextSelection } from '@tiptap/pm/state';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import Superscript from '@tiptap/extension-superscript';
import Subscript from '@tiptap/extension-subscript';
import TextAlign from '@tiptap/extension-text-align';
import { TextStyle } from '@tiptap/extension-text-style';
import FontFamily from '@tiptap/extension-font-family';
import Placeholder from '@tiptap/extension-placeholder';

import { PaperEditorProvider } from './context/PaperContext';
import { FontSize } from './extensions/FontSize';
import { PaperHeaderNode } from './extensions/PaperHeaderNode';
import { AbstractBlockNode } from './extensions/AbstractBlockNode';
import { AcademicFigureNode } from './extensions/AcademicFigureNode';
import { AcademicTableNode } from './extensions/AcademicTableNode';
import {
  AcademicEquationNode,
  InlineEquationNode,
} from './extensions/AcademicEquationNode';
import { CitationNode } from './extensions/CitationNode';
import { ReferencesBlockNode } from './extensions/ReferencesBlockNode';

import { TopBar } from './components/TopBar';
import { RibbonToolbar } from './components/RibbonToolbar';
import { PaperCanvas } from './components/PaperCanvas';
import { RightSidebar } from './components/RightSidebar';
import { StatusBar } from './components/StatusBar';
import { ExitedPaperScreen } from './components/ExitedPaperScreen';
import { LandingPage } from './landing/LandingPage';
import { FigureModal } from './components/modals/FigureModal';
import { TableModal } from './components/modals/TableModal';
import { EquationModal } from './components/modals/EquationModal';
import { LocalPapersModal } from './components/modals/LocalPapersModal';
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
  sanitizeFilenameForDownload,
  TEMPLATE_METADATA,
} from './utils/academicHelpers';
import { getDesktopBridge } from './utils/desktopBridge';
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
  SavedPaperEntry,
  savePaperToDisk,
  upsertSavedPaper,
  validatePaperDocumentState,
  writeHandleIfLinked,
} from './utils/localLibrary';

const STORAGE_KEY = 'scholardraft_active_doc_v4';
const CUSTOM_TEMPLATE_KEY = 'scholardraft_custom_template_v1';

function loadInitialPaperId(): string {
  try {
    const existing = localStorage.getItem(ACTIVE_PAPER_ID_KEY);
    if (existing) return existing;
  } catch {
    // Ignore storage read failure
  }
  const fresh = `paper-${Date.now()}`;
  try {
    localStorage.setItem(ACTIVE_PAPER_ID_KEY, fresh);
  } catch {
    // Ignore
  }
  return fresh;
}

function loadInitialState(): PaperDocumentState {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    const tplParam = params.get('template') as TemplateId | null;
    if (tplParam && ['ieee', 'imrad', 'apa', 'slr'].includes(tplParam)) {
      const meta = TEMPLATE_METADATA[tplParam];
      const starter = buildTemplateBundle(tplParam, 'blank');
      return {
        version: 1,
        templateId: tplParam,
        paperSize: meta.defaultPaperSize,
        citationStyle: meta.defaultCitationStyle,
        filenameMeta: starter.filenameMeta,
        editorJson: starter.editorJson,
        references: starter.references,
        lastSavedAt: new Date().toISOString(),
      };
    }
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PaperDocumentState;
      if (parsed && parsed.editorJson && parsed.templateId) {
        return parsed;
      }
    }
  } catch {
    // Fallback to clean IEEE template
  }
  const starter = buildTemplateBundle('ieee', 'blank');
  return {
    version: 1,
    templateId: 'ieee',
    paperSize: 'a4',
    citationStyle: 'ieee',
    filenameMeta: starter.filenameMeta,
    editorJson: starter.editorJson,
    references: starter.references,
    lastSavedAt: new Date().toISOString(),
  };
}

export default function App() {
  const [initialState] = useState<PaperDocumentState>(() => loadInitialState());

  const [templateId, setTemplateId] = useState<TemplateId>(initialState.templateId);
  const [paperSize, setPaperSize] = useState<PaperSize>(initialState.paperSize);
  const [citationStyle, setCitationStyle] = useState<CitationStyle>(
    initialState.citationStyle
  );
  const [filenameMeta, setFilenameMeta] = useState<FilenameMeta>(
    initialState.filenameMeta
  );
  const [references, setReferences] = useState<ReferenceItem[]>(
    initialState.references
  );
  const [editorJson, setEditorJson] = useState<Record<string, unknown>>(
    initialState.editorJson
  );
  const [lastSavedAt, setLastSavedAt] = useState<string>(initialState.lastSavedAt);

  const [activePaperId, setActivePaperId] = useState<string>(() =>
    loadInitialPaperId()
  );
  const [savedPapers, setSavedPapers] = useState<SavedPaperEntry[]>(() =>
    loadSavedPapers()
  );
  const [linkedFileHandle, setLinkedFileHandle] =
    useState<FileSystemFileHandle | null>(null);
  const [linkedDesktopPath, setLinkedDesktopPath] = useState<string | null>(null);
  const [linkedFileName, setLinkedFileName] = useState<string | null>(null);
  const [isViewMode, setIsViewMode] = useState<boolean>(false);
  const isViewModeRef = useRef<boolean>(false);
  isViewModeRef.current = isViewMode;
  const [isExitedScreen, setIsExitedScreen] = useState<boolean>(false);
  const [showOverviewPage, setShowOverviewPage] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('view') === 'overview';
  });
  const [localPapersOpen, setLocalPapersOpen] = useState<boolean>(false);
  const [saveFlash, setSaveFlash] = useState<boolean>(false);

  const [zoom, setZoom] = useState<number>(100);
  const [pageCount, setPageCount] = useState<number>(1);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(true);
  const [sidebarTab, setSidebarTab] = useState<'outline' | 'references'>('outline');
  const [highlightedRefId, setHighlightedRefId] = useState<string | null>(null);
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [isExportingDocx, setIsExportingDocx] = useState<boolean>(false);
  const [hasCustomTemplate, setHasCustomTemplate] = useState<boolean>(() => {
    return Boolean(localStorage.getItem(CUSTOM_TEMPLATE_KEY));
  });

  // Modals state
  const [figureModal, setFigureModal] = useState<{
    open: boolean;
    editPos?: number;
    initial?: {
      src: string;
      caption: string;
      widthMode: FigureWidthMode;
      alt: string;
    };
  }>({ open: false });

  const [tableModal, setTableModal] = useState<{
    open: boolean;
    editPos?: number;
    initial?: Partial<AcademicTableData>;
  }>({ open: false });

  const [equationModal, setEquationModal] = useState<{
    open: boolean;
    editPos?: number;
    initialLatex?: string;
    initialIsInline?: boolean;
  }>({ open: false });

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: {
          levels: [1, 2, 3],
        },
      }),
      Underline,
      Superscript,
      Subscript,
      TextAlign.configure({
        types: ['heading', 'paragraph'],
      }),
      TextStyle,
      FontFamily,
      FontSize,
      Placeholder.configure({
        placeholder: 'Begin writing your academic manuscript...',
      }),
      PaperHeaderNode,
      AbstractBlockNode,
      AcademicFigureNode,
      AcademicTableNode,
      AcademicEquationNode,
      InlineEquationNode,
      CitationNode,
      ReferencesBlockNode,
    ],
    content: initialState.editorJson,
    editorProps: {
      attributes: {
        class: 'paper-prose focus:outline-none',
      },
    },
    onUpdate: ({ editor: ed }) => {
      setEditorJson(ed.getJSON() as Record<string, unknown>);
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
  });

  const handleSelectBlock = useCallback(
    (id: string | null) => {
      setSelectedBlockId(id);
      if (
        editor &&
        !editor.isDestroyed &&
        id !== null &&
        !id.startsWith('figure-') &&
        !id.startsWith('eq-') &&
        !id.startsWith('inline-eq-') &&
        editor.state.selection instanceof NodeSelection
      ) {
        const { from } = editor.state.selection;
        const safePos = Math.min(from, editor.state.doc.content.size);
        editor.view.dispatch(
          editor.state.tr.setSelection(
            TextSelection.near(editor.state.doc.resolve(safePos))
          )
        );
      }
    },
    [editor]
  );

  const clearAllSelections = useCallback(() => {
    setSelectedBlockId(null);
    if (editor && !editor.isDestroyed) {
      if (editor.state.selection instanceof NodeSelection) {
        const { from } = editor.state.selection;
        const safePos = Math.min(from, editor.state.doc.content.size);
        editor.view.dispatch(
          editor.state.tr.setSelection(
            TextSelection.near(editor.state.doc.resolve(safePos))
          )
        );
      }
      editor.commands.blur();
    }
    window.getSelection()?.removeAllRanges();
    const activeEl = document.activeElement as HTMLElement | null;
    if (activeEl && typeof activeEl.blur === 'function') {
      activeEl.blur();
    }
  }, [editor]);

  useEffect(() => {
    if (editor && !editor.isDestroyed) {
      editor.setEditable(!isViewMode);
      if (isViewMode) {
        clearAllSelections();
      }
    }
  }, [editor, isViewMode, clearAllSelections]);

  useEffect(() => {
    try {
      localStorage.setItem(ACTIVE_PAPER_ID_KEY, activePaperId);
    } catch {
      // Ignore
    }
  }, [activePaperId]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isViewMode) {
          setIsViewMode(false);
        } else {
          clearAllSelections();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [clearAllSelections, isViewMode]);

  // Auto-save document to localStorage whenever state updates
  useEffect(() => {
    const now = new Date().toISOString();
    const docState: PaperDocumentState = {
      version: 1,
      templateId,
      paperSize,
      citationStyle,
      filenameMeta,
      editorJson,
      references,
      lastSavedAt: now,
    };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(docState));
      setLastSavedAt(now);
    } catch {
      // Ignore quota errors if very large base64 images exceed storage
    }
  }, [templateId, paperSize, citationStyle, filenameMeta, editorJson, references]);

  // Keep browser document.title synced for clean PDF print header
  useEffect(() => {
    document.title = `${formatAcademicFilename(filenameMeta)} — ScholarDraft`;
  }, [filenameMeta]);

  const analysis = useMemo(
    () => analyzeDocument(editorJson, references, templateId),
    [editorJson, references, templateId]
  );

  // Keep local library copy updated in background
  useEffect(() => {
    const timer = setTimeout(() => {
      const stateForLibrary: PaperDocumentState = {
        version: 1,
        templateId,
        paperSize,
        citationStyle,
        filenameMeta,
        editorJson,
        references,
        lastSavedAt: new Date().toISOString(),
      };
      setSavedPapers(
        upsertSavedPaper(activePaperId, stateForLibrary, analysis.wordCount)
      );
    }, 1200);
    return () => clearTimeout(timer);
  }, [
    activePaperId,
    templateId,
    paperSize,
    citationStyle,
    filenameMeta,
    editorJson,
    references,
    analysis.wordCount,
  ]);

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
        initial: {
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
    if (highlightId) {
      setHighlightedRefId(highlightId);
      setTimeout(() => setHighlightedRefId(null), 2600);
    }
  }, []);

  // Template Switching
  const handleSwitchTemplate = (
    nextId: TemplateId,
    mode: 'style-only' | 'load-blank' | 'load-sample'
  ) => {
    const meta = TEMPLATE_METADATA[nextId];
    setTemplateId(nextId);
    setCitationStyle(meta.defaultCitationStyle);
    setPaperSize(meta.defaultPaperSize);

    if (mode === 'load-blank' || mode === 'load-sample') {
      const bundle = buildTemplateBundle(
        nextId,
        mode === 'load-sample' ? 'sample' : 'blank'
      );
      setFilenameMeta(bundle.filenameMeta);
      setReferences(bundle.references);
      setEditorJson(bundle.editorJson);
      editor?.commands.setContent(bundle.editorJson);
    }
  };

  const handleSaveCustomTemplate = () => {
    const customState: PaperDocumentState = {
      version: 1,
      templateId,
      paperSize,
      citationStyle,
      filenameMeta,
      editorJson,
      references,
      lastSavedAt: new Date().toISOString(),
    };
    localStorage.setItem(CUSTOM_TEMPLATE_KEY, JSON.stringify(customState));
    setHasCustomTemplate(true);
  };

  const handleLoadCustomTemplate = () => {
    const raw = localStorage.getItem(CUSTOM_TEMPLATE_KEY);
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as PaperDocumentState;
      setTemplateId(parsed.templateId);
      setPaperSize(parsed.paperSize);
      setCitationStyle(parsed.citationStyle);
      setFilenameMeta(parsed.filenameMeta);
      setReferences(parsed.references);
      setEditorJson(parsed.editorJson);
      editor?.commands.setContent(parsed.editorJson);
    } catch {
      // Ignore malformed custom template
    }
  };

  // Drag-and-drop image directly onto paper canvas
  const handleDropImageFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setFigureModal({
          open: true,
          initial: {
            src: reader.result,
            caption: '',
            widthMode: '100%',
            alt: file.name.replace(/\.[^.]+$/, ''),
          },
        });
      }
    };
    reader.readAsDataURL(file);
  };

  // Insert or Update Figure
  const handleConfirmFigure = (data: {
    src: string;
    caption: string;
    widthMode: FigureWidthMode;
    alt: string;
  }) => {
    if (!editor) return;
    if (typeof figureModal.editPos === 'number') {
      const tr = editor.state.tr.setNodeMarkup(figureModal.editPos, undefined, {
        ...data,
        id: `fig-${Date.now()}`,
      });
      editor.view.dispatch(tr);
    } else {
      editor
        .chain()
        .focus()
        .insertContent({
          type: 'academicFigure',
          attrs: {
            id: `fig-${Date.now()}`,
            ...data,
          },
        })
        .run();
    }
  };

  // Insert or Update Table
  const handleConfirmTable = (data: Omit<AcademicTableData, 'id'>) => {
    if (!editor) return;
    if (typeof tableModal.editPos === 'number') {
      const tr = editor.state.tr.setNodeMarkup(tableModal.editPos, undefined, {
        ...data,
        id: tableModal.initial?.id || `tbl-${Date.now()}`,
      });
      editor.view.dispatch(tr);
    } else {
      editor
        .chain()
        .focus()
        .insertContent({
          type: 'academicTable',
          attrs: {
            id: `tbl-${Date.now()}`,
            ...data,
          },
        })
        .run();
    }
  };

  // Insert or Update Equation
  const handleConfirmEquation = (latex: string, isInline: boolean) => {
    if (!editor) return;
    if (typeof equationModal.editPos === 'number') {
      const tr = editor.state.tr.setNodeMarkup(equationModal.editPos, undefined, {
        latex,
      });
      editor.view.dispatch(tr);
    } else if (isInline) {
      editor
        .chain()
        .focus()
        .insertContent({
          type: 'inlineEquation',
          attrs: { latex },
        })
        .run();
    } else {
      editor
        .chain()
        .focus()
        .insertContent({
          type: 'academicEquation',
          attrs: { latex },
        })
        .run();
    }
  };

  // Reference Manager Handlers
  const handleAddReference = (ref: Omit<ReferenceItem, 'id'>) => {
    const newRef: ReferenceItem = {
      ...ref,
      id: `ref-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    };
    setReferences((prev) => [...prev, newRef]);
  };

  const handleAddReferencesBatch = (refs: Omit<ReferenceItem, 'id'>[]) => {
    const newRefs: ReferenceItem[] = refs.map((r, idx) => ({
      ...r,
      id: `ref-${Date.now()}-${idx}`,
    }));
    setReferences((prev) => [...prev, ...newRefs]);
  };

  const handleUpdateReference = (id: string, patch: Partial<ReferenceItem>) => {
    setReferences((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const handleDeleteReference = (id: string) => {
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
    const headings = document.querySelectorAll('.paper-prose h1, .paper-prose h2, .paper-prose h3');
    for (const h of Array.from(headings)) {
      if (h.textContent?.trim() === headingText.trim()) {
        h.scrollIntoView({ behavior: 'smooth', block: 'center' });
        break;
      }
    }
  };

  // Exports
  const currentDocState: PaperDocumentState = {
    version: 1,
    templateId,
    paperSize,
    citationStyle,
    filenameMeta,
    editorJson,
    references,
    lastSavedAt,
  };

  const handleExportPdf = useCallback(async () => {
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
  }, [filenameMeta, paperSize]);

  const handleExportDocx = useCallback(async () => {
    setIsExportingDocx(true);
    try {
      await exportToDocx(currentDocState);
    } finally {
      setIsExportingDocx(false);
    }
  }, [currentDocState]);

  const handleExportMarkdown = () => {
    exportToMarkdown(currentDocState);
  };

  const loadParsedPaperState = useCallback(
    (
      parsed: PaperDocumentState,
      fileName?: string | null,
      desktopPath?: string | null
    ) => {
      const newId = `paper-${Date.now()}`;
      setActivePaperId(newId);
      setLinkedFileHandle(null);
      setLinkedDesktopPath(desktopPath || null);
      setLinkedFileName(fileName || null);
      setTemplateId(parsed.templateId);
      setPaperSize(parsed.paperSize);
      setCitationStyle(parsed.citationStyle);
      setFilenameMeta(parsed.filenameMeta);
      setReferences(parsed.references);
      setEditorJson(parsed.editorJson);
      editor?.commands.setContent(parsed.editorJson);
      const nextAnalysis = analyzeDocument(
        parsed.editorJson,
        parsed.references,
        parsed.templateId
      );
      setSavedPapers(upsertSavedPaper(newId, parsed, nextAnalysis.wordCount));
      setIsExitedScreen(false);
      setShowOverviewPage(false);
    },
    [editor]
  );

  const handleImportJsonBackup = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const raw = JSON.parse(String(reader.result || ''));
        const parsed = validatePaperDocumentState(raw);
        if (parsed) {
          loadParsedPaperState(parsed, file.name, null);
        }
      } catch {
        // Ignore invalid JSON file
      }
    };
    reader.readAsText(file);
  };

  const handleOpenFromDesktopDialog = useCallback(async () => {
    const desktop = getDesktopBridge();
    if (!desktop) {
      setLocalPapersOpen(true);
      return;
    }
    const res = await desktop.openPaper();
    if (!res.cancelled && res.content) {
      try {
        const raw = JSON.parse(res.content);
        const parsed = validatePaperDocumentState(raw);
        if (parsed) {
          loadParsedPaperState(parsed, res.fileName || null, res.filePath || null);
        }
      } catch {
        // Ignore malformed JSON file
      }
    }
  }, [loadParsedPaperState]);

  const triggerSaveFlash = useCallback(() => {
    setSaveFlash(true);
    setTimeout(() => setSaveFlash(false), 1800);
  }, []);

  const handleQuickSaveLocal = useCallback(async () => {
    const now = new Date().toISOString();
    const stateToSave: PaperDocumentState = {
      version: 1,
      templateId,
      paperSize,
      citationStyle,
      filenameMeta,
      editorJson,
      references,
      lastSavedAt: now,
    };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(stateToSave));
    } catch {
      // Ignore quota
    }
    setLastSavedAt(now);
    setSavedPapers(upsertSavedPaper(activePaperId, stateToSave, analysis.wordCount));
    if (linkedFileHandle || linkedDesktopPath) {
      await writeHandleIfLinked(stateToSave, linkedFileHandle, linkedDesktopPath);
    }
    triggerSaveFlash();
  }, [
    activePaperId,
    analysis.wordCount,
    citationStyle,
    editorJson,
    filenameMeta,
    linkedDesktopPath,
    linkedFileHandle,
    paperSize,
    references,
    templateId,
    triggerSaveFlash,
  ]);

  useEffect(() => {
    const onSaveShortcut = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void handleQuickSaveLocal();
      }
    };
    window.addEventListener('keydown', onSaveShortcut);
    return () => window.removeEventListener('keydown', onSaveShortcut);
  }, [handleQuickSaveLocal]);

  const handleSaveAsCopy = () => {
    const copyId = `paper-${Date.now()}`;
    const copyState: PaperDocumentState = {
      version: 1,
      templateId,
      paperSize,
      citationStyle,
      filenameMeta,
      editorJson,
      references,
      lastSavedAt: new Date().toISOString(),
    };
    setActivePaperId(copyId);
    setLinkedFileHandle(null);
    setLinkedDesktopPath(null);
    setLinkedFileName(null);
    setSavedPapers(upsertSavedPaper(copyId, copyState, analysis.wordCount));
    triggerSaveFlash();
  };

  const handleSaveToComputer = useCallback(
    async (forceDialog = false) => {
      const result = await savePaperToDisk(
        currentDocState,
        linkedFileHandle,
        linkedDesktopPath,
        forceDialog
      );
      if (!result.cancelled) {
        if (result.handle) setLinkedFileHandle(result.handle);
        if (result.desktopPath) setLinkedDesktopPath(result.desktopPath);
        if (result.fileName) setLinkedFileName(result.fileName);
        triggerSaveFlash();
      }
    },
    [currentDocState, linkedDesktopPath, linkedFileHandle, triggerSaveFlash]
  );

  const handleSaveAsDocx = useCallback(async () => {
    setIsExportingDocx(true);
    try {
      const result = await saveDocxToComputer(currentDocState);
      if (!result.cancelled) {
        triggerSaveFlash();
      }
    } finally {
      setIsExportingDocx(false);
    }
  }, [currentDocState, triggerSaveFlash]);

  // Listen to native Electron Desktop Menu commands & external file launches
  useEffect(() => {
    const desktop = getDesktopBridge();
    if (!desktop) return;
    const unsubs = [
      desktop.onMenuCommand('scholardraft:menu-open', () => {
        void handleOpenFromDesktopDialog();
      }),
      desktop.onMenuCommand('scholardraft:menu-save', () => {
        if (linkedDesktopPath) {
          void handleQuickSaveLocal();
        } else {
          void handleSaveToComputer(false);
        }
      }),
      desktop.onMenuCommand('scholardraft:menu-save-as', () => {
        void handleSaveToComputer(true);
      }),
      desktop.onMenuCommand('scholardraft:menu-export-docx', () => {
        void handleSaveAsDocx();
      }),
      desktop.onMenuCommand('scholardraft:menu-export-pdf', () => {
        void handleExportPdf();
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
    handleExportPdf,
    handleOpenFromDesktopDialog,
    handleQuickSaveLocal,
    handleSaveAsDocx,
    handleSaveToComputer,
    linkedDesktopPath,
    loadParsedPaperState,
  ]);

  const handleOpenSavedPaper = (entry: SavedPaperEntry) => {
    const p = entry.docState;
    setActivePaperId(entry.id);
    setLinkedFileHandle(null);
    setLinkedDesktopPath(null);
    setLinkedFileName(null);
    setTemplateId(p.templateId);
    setPaperSize(p.paperSize);
    setCitationStyle(p.citationStyle);
    setFilenameMeta(p.filenameMeta);
    setReferences(p.references);
    setEditorJson(p.editorJson);
    editor?.commands.setContent(p.editorJson);
    setIsExitedScreen(false);
  };

  const handleDeleteSavedPaper = (id: string) => {
    setSavedPapers(deleteSavedPaper(id));
  };

  const handleStartNewPaper = (nextTemplateId: TemplateId) => {
    const meta = TEMPLATE_METADATA[nextTemplateId];
    const bundle = buildTemplateBundle(nextTemplateId, 'blank');
    const newId = `paper-${Date.now()}`;
    const now = new Date().toISOString();
    const freshState: PaperDocumentState = {
      version: 1,
      templateId: nextTemplateId,
      paperSize: meta.defaultPaperSize,
      citationStyle: meta.defaultCitationStyle,
      filenameMeta: bundle.filenameMeta,
      editorJson: bundle.editorJson,
      references: bundle.references,
      lastSavedAt: now,
    };
    setActivePaperId(newId);
    setLinkedFileHandle(null);
    setLinkedFileName(null);
    setTemplateId(freshState.templateId);
    setPaperSize(freshState.paperSize);
    setCitationStyle(freshState.citationStyle);
    setFilenameMeta(freshState.filenameMeta);
    setReferences(freshState.references);
    setEditorJson(freshState.editorJson);
    editor?.commands.setContent(freshState.editorJson);
    const nextAnalysis = analyzeDocument(
      freshState.editorJson,
      freshState.references,
      freshState.templateId
    );
    setSavedPapers(upsertSavedPaper(newId, freshState, nextAnalysis.wordCount));
    setIsViewMode(false);
    setIsExitedScreen(false);
  };

  const handleEnterViewMode = () => {
    clearAllSelections();
    setIsExitedScreen(false);
    setIsViewMode(true);
  };

  const handleSaveAndExit = async () => {
    clearAllSelections();
    await handleQuickSaveLocal();
    setIsViewMode(false);
    setLocalPapersOpen(false);
    setIsExitedScreen(true);
  };

  const currentFilename = formatAcademicFilename(filenameMeta);
  const currentTitle = extractPaperTitle(editorJson, currentFilename);

  return (
    <PaperEditorProvider
      value={{
        templateId,
        citationStyle,
        references,
        selectedBlockId,
        isViewMode,
        setSelectedBlockId: handleSelectBlock,
        onEditFigure: handleEditFigureFromNode,
        onEditTable: handleEditTableFromNode,
        onEditEquation: handleEditEquationFromNode,
        onOpenReferences: handleOpenReferences,
      }}
    >
      {showOverviewPage ? (
        <LandingPage
          onOpenEditor={(tpl) => {
            if (tpl) {
              handleStartNewPaper(tpl);
            }
            setShowOverviewPage(false);
          }}
        />
      ) : isExitedScreen ? (
        <ExitedPaperScreen
          lastSavedTitle={currentTitle}
          lastSavedFilename={currentFilename}
          lastSavedAt={lastSavedAt}
          wordCount={analysis.wordCount}
          savedPapers={savedPapers}
          onResumeEditing={() => setIsExitedScreen(false)}
          onViewPaper={handleEnterViewMode}
          onDownloadCurrentDocx={() => void handleSaveAsDocx()}
          onDownloadCurrentFile={() => downloadPaperFile(currentDocState)}
          onOpenFromComputer={handleImportJsonBackup}
          onOpenSavedPaper={handleOpenSavedPaper}
          onDownloadSavedDocx={(entry) => void exportToDocx(entry.docState)}
          onDownloadSavedPaper={(entry) => downloadPaperFile(entry.docState)}
          onDeleteSavedPaper={handleDeleteSavedPaper}
          onStartNewPaper={handleStartNewPaper}
        />
      ) : (
        <div className="h-screen w-screen flex flex-col bg-slate-100 overflow-hidden print-reset-layout">
          {isViewMode ? (
            /* Distraction-Free View Paper Floating Bar */
            <div className="no-print fixed top-3 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 bg-white/95 backdrop-blur-sm border border-slate-200/90 rounded-full shadow-lg px-3.5 py-1.5 text-xs select-none max-w-[95vw]">
              <span className="font-semibold text-slate-900 truncate max-w-[200px]">
                {currentTitle}
              </span>
              <span className="hidden sm:inline text-slate-300">|</span>
              <span className="hidden sm:inline text-[11px] font-mono-tabular text-slate-500 whitespace-nowrap">
                {TEMPLATE_METADATA[templateId].shortName} · {stats.pageCount}{' '}
                {stats.pageCount === 1 ? 'page' : 'pages'}
              </span>

              <span className="h-4 w-px bg-slate-200 mx-0.5" />

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(75, z - 10))}
                  className="p-1 rounded-full text-slate-600 hover:bg-slate-100"
                  title="Zoom Out"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoom(100)}
                  className="px-1.5 py-0.5 rounded font-mono-tabular text-[11px] text-slate-700 hover:bg-slate-100"
                  title="Reset Zoom"
                >
                  {zoom}%
                </button>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(150, z + 10))}
                  className="p-1 rounded-full text-slate-600 hover:bg-slate-100"
                  title="Zoom In"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>

              <span className="h-4 w-px bg-slate-200 mx-0.5" />

              <button
                type="button"
                onClick={() => void handleQuickSaveLocal()}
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
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5 text-blue-900" />
                <span className="hidden md:inline">PDF</span>
              </button>

              <button
                type="button"
                onClick={() => setIsViewMode(false)}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 whitespace-nowrap shadow-2xs"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Edit Paper</span>
              </button>
            </div>
          ) : (
            <>
              {/* Zone 1: Top Menu & Action Bar */}
              <TopBar
                templateId={templateId}
                paperSize={paperSize}
                filenameMeta={filenameMeta}
                sidebarOpen={sidebarOpen}
                isExportingDocx={isExportingDocx}
                hasCustomTemplate={hasCustomTemplate}
                saveFlash={saveFlash}
                onUpdateFilenameMeta={setFilenameMeta}
                onSwitchTemplate={handleSwitchTemplate}
                onSaveCustomTemplate={handleSaveCustomTemplate}
                onLoadCustomTemplate={handleLoadCustomTemplate}
                onTogglePaperSize={setPaperSize}
                onOpenLocalPapers={() => setLocalPapersOpen(true)}
                onQuickSaveLocal={() => void handleQuickSaveLocal()}
                onSaveAsDocx={() => void handleSaveAsDocx()}
                onEnterViewMode={handleEnterViewMode}
                onSaveAndExit={() => void handleSaveAndExit()}
                onSaveToComputer={() => void handleSaveToComputer(false)}
                onExportPdf={() => void handleExportPdf()}
                onExportDocx={() => void handleExportDocx()}
                onExportMarkdown={handleExportMarkdown}
                onToggleSidebar={() => setSidebarOpen((v) => !v)}
                onOpenDownloadsOverview={() => setShowOverviewPage(true)}
              />

              {/* Zone 2: Formatting Ribbon Toolbar */}
              <RibbonToolbar
                editor={editor}
                templateId={templateId}
                onInsertFigure={() => setFigureModal({ open: true })}
                onInsertTable={() => setTableModal({ open: true })}
                onInsertEquation={() => setEquationModal({ open: true })}
                onInsertCitation={() => handleOpenReferences()}
              />
            </>
          )}

          {/* Zone 3 & 4: Center Paper Canvas + Collapsible Right Sidebar */}
          <div className="flex-1 min-w-0 min-h-0 flex overflow-hidden print-reset-layout">
            <PaperCanvas
              editor={editor}
              templateId={templateId}
              paperSize={paperSize}
              zoom={zoom}
              isViewMode={isViewMode}
              onPageCountChange={setPageCount}
              onDropImageFile={handleDropImageFile}
              onClearSelection={clearAllSelections}
            />

            {!isViewMode && (
              <RightSidebar
                isOpen={sidebarOpen}
                activeTab={sidebarTab}
                onChangeTab={setSidebarTab}
                outline={analysis.outline}
                readinessChecks={analysis.readinessChecks}
                references={references}
                citationStyle={citationStyle}
                highlightedRefId={highlightedRefId}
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

          {/* Bottom Status Bar */}
          {!isViewMode && (
            <StatusBar
              stats={stats}
              zoom={zoom}
              lastSavedAt={lastSavedAt}
              onChangeZoom={setZoom}
              onOpenReferencesTab={() => handleOpenReferences()}
            />
          )}

          {/* Modals */}
          <LocalPapersModal
            isOpen={localPapersOpen}
            activePaperId={activePaperId}
            currentTitle={currentTitle}
            currentFilename={currentFilename}
            linkedFileName={linkedFileName}
            savedPapers={savedPapers}
            onClose={() => setLocalPapersOpen(false)}
            onSaveCurrent={() => void handleQuickSaveLocal()}
            onSaveAsCopy={handleSaveAsCopy}
            onSaveAsDocx={() => void handleSaveAsDocx()}
            onSaveToComputer={() => void handleSaveToComputer(false)}
            onOpenFromComputer={handleImportJsonBackup}
            onOpenFromDesktop={() => void handleOpenFromDesktopDialog()}
            onOpenSavedPaper={handleOpenSavedPaper}
            onDownloadSavedDocx={(entry) => void exportToDocx(entry.docState)}
            onDownloadSavedPaper={(entry) => downloadPaperFile(entry.docState)}
            onDeleteSavedPaper={handleDeleteSavedPaper}
            onStartNewPaper={handleStartNewPaper}
            onSaveAndExit={() => void handleSaveAndExit()}
          />

          <FigureModal
            isOpen={figureModal.open}
            nextFigureNumber={analysis.figureCount + 1}
            initialData={figureModal.initial}
            isEditing={typeof figureModal.editPos === 'number'}
            onClose={() => setFigureModal({ open: false })}
            onConfirm={handleConfirmFigure}
          />

          <TableModal
            isOpen={tableModal.open}
            templateId={templateId}
            nextTableNumber={analysis.tableCount + 1}
            initialData={tableModal.initial}
            isEditing={typeof tableModal.editPos === 'number'}
            onClose={() => setTableModal({ open: false })}
            onConfirm={handleConfirmTable}
          />

          <EquationModal
            isOpen={equationModal.open}
            nextEquationNumber={analysis.equationCount + 1}
            initialLatex={equationModal.initialLatex}
            initialIsInline={equationModal.initialIsInline}
            isEditing={typeof equationModal.editPos === 'number'}
            onClose={() => setEquationModal({ open: false })}
            onConfirm={handleConfirmEquation}
          />
        </div>
      )}
    </PaperEditorProvider>
  );
}
