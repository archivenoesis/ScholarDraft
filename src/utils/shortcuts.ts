import type { Editor } from '@tiptap/react';
import { closeHistory } from '@tiptap/pm/history';
import type { TemplateId } from '../types/paper';


export type ShortcutId =
  | 'undo'
  | 'redo'
  | 'bold'
  | 'italic'
  | 'underline'
  | 'superscript'
  | 'subscript'
  | 'alignLeft'
  | 'alignCenter'
  | 'alignRight'
  | 'alignJustify'
  | 'bulletList'
  | 'orderedList'
  | 'insertSection'
  | 'insertSubsection'
  | 'insertAppendix'
  | 'insertFootnote'
  | 'insertPageBreak'
  | 'insertChart'
  | 'insertAlgorithm'
  | 'insertFigure'
  | 'insertTable'
  | 'insertEquation'
  | 'insertInlineEquation'
  | 'pasteLatex'
  | 'insertCitation'
  | 'openPapers'
  | 'saveLocal'
  | 'saveProjectFile'
  | 'exportPdf'
  | 'exportDocx'
  | 'exportMarkdown'
  | 'viewMode'
  | 'saveAndExit'
  | 'toggleSidebar'
  | 'sidebarOutline'
  | 'sidebarReferences'
  | 'zoomIn'
  | 'zoomOut'
  | 'zoomReset'
  | 'escape'
  | 'deleteBlock'
  | 'editBlock'
  | 'mergeTableCells';

interface KeyCombo {
  code: string | string[];
  meta?: boolean;
  ctrl?: boolean;
  shift?: boolean;
  alt?: boolean;
  allowShift?: boolean;
}

export interface ShortcutDefinition {
  id: ShortcutId;
  mac: string;
  win: string;
  macCombo?: KeyCombo;
  winCombo?: KeyCombo;
}

export function isMacOS(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & {
    userAgentData?: { platform?: string };
  };
  const platform =
    nav.userAgentData?.platform || navigator.platform || navigator.userAgent || '';
  return /mac|iphone|ipad|ipod/i.test(platform);
}

export const SHORTCUTS: Record<ShortcutId, ShortcutDefinition> = {
  undo: {
    id: 'undo',
    mac: '⌘Z',
    win: 'Ctrl+Z',
  },
  redo: {
    id: 'redo',
    mac: '⌘⇧Z',
    win: 'Ctrl+Y',
  },
  bold: {
    id: 'bold',
    mac: '⌘B',
    win: 'Ctrl+B',
  },
  italic: {
    id: 'italic',
    mac: '⌘I',
    win: 'Ctrl+I',
  },
  underline: {
    id: 'underline',
    mac: '⌘U',
    win: 'Ctrl+U',
  },
  superscript: {
    id: 'superscript',
    mac: '⌘.',
    win: 'Ctrl+.',
  },
  subscript: {
    id: 'subscript',
    mac: '⌘,',
    win: 'Ctrl+,',
  },
  alignLeft: {
    id: 'alignLeft',
    mac: '⌘⇧L',
    win: 'Ctrl+Shift+L',
  },
  alignCenter: {
    id: 'alignCenter',
    mac: '⌘⇧E',
    win: 'Ctrl+Shift+E',
  },
  alignRight: {
    id: 'alignRight',
    mac: '⌘⇧R',
    win: 'Ctrl+Shift+R',
  },
  alignJustify: {
    id: 'alignJustify',
    mac: '⌘⇧J',
    win: 'Ctrl+Shift+J',
  },
  bulletList: {
    id: 'bulletList',
    mac: '⌘⇧8',
    win: 'Ctrl+Shift+8',
  },
  orderedList: {
    id: 'orderedList',
    mac: '⌘⇧7',
    win: 'Ctrl+Shift+7',
  },
  insertSection: {
    id: 'insertSection',
    mac: '⌘⌥2',
    win: 'Ctrl+Alt+2',
    macCombo: { code: ['Digit2', 'Numpad2'], meta: true, alt: true },
    winCombo: { code: ['Digit2', 'Numpad2'], ctrl: true, alt: true },
  },
  insertSubsection: {
    id: 'insertSubsection',
    mac: '⌘⌥3',
    win: 'Ctrl+Alt+3',
    macCombo: { code: ['Digit3', 'Numpad3'], meta: true, alt: true },
    winCombo: { code: ['Digit3', 'Numpad3'], ctrl: true, alt: true },
  },
  insertAppendix: {
    id: 'insertAppendix',
    mac: '⌥⇧P',
    win: 'Alt+Shift+P',
    macCombo: { code: 'KeyP', alt: true, shift: true },
    winCombo: { code: 'KeyP', alt: true, shift: true },
  },
  insertFootnote: {
    id: 'insertFootnote',
    mac: '⌘⌥N',
    win: 'Ctrl+Alt+F',
    macCombo: { code: 'KeyN', meta: true, alt: true },
    winCombo: { code: 'KeyF', ctrl: true, alt: true },
  },
  insertPageBreak: {
    id: 'insertPageBreak',
    mac: '⌘↵',
    win: 'Ctrl+Enter',
    macCombo: { code: 'Enter', meta: true },
    winCombo: { code: 'Enter', ctrl: true },
  },
  insertChart: {
    id: 'insertChart',
    mac: '⌘⌥G',
    win: 'Alt+Shift+G',
    macCombo: { code: 'KeyG', meta: true, alt: true },
    winCombo: { code: 'KeyG', alt: true, shift: true },
  },
  insertAlgorithm: {
    id: 'insertAlgorithm',
    mac: '⌘⌥A',
    win: 'Alt+Shift+A',
    macCombo: { code: 'KeyA', meta: true, alt: true },
    winCombo: { code: 'KeyA', alt: true, shift: true },
  },
  insertFigure: {
    id: 'insertFigure',
    mac: '⌘⌥F',
    win: 'Alt+Shift+F',
    macCombo: { code: 'KeyF', meta: true, alt: true },
    winCombo: { code: 'KeyF', alt: true, shift: true },
  },
  insertTable: {
    id: 'insertTable',
    mac: '⌘⌥T',
    win: 'Alt+Shift+T',
    macCombo: { code: 'KeyT', meta: true, alt: true },
    winCombo: { code: 'KeyT', alt: true, shift: true },
  },
  insertInlineEquation: {
    id: 'insertInlineEquation',
    mac: 'Option+=',
    win: 'Alt+=',
    macCombo: { code: 'Equal', alt: true },
    winCombo: { code: 'Equal', alt: true },
  },
  insertEquation: {
    id: 'insertEquation',
    mac: '⌘⌥E',
    win: 'Ctrl+=',
    macCombo: { code: 'KeyE', meta: true, alt: true },
    winCombo: { code: 'Equal', ctrl: true },
  },
  pasteLatex: {
    id: 'pasteLatex',
    mac: '⌘⌥L',
    win: 'Alt+Shift+L',
    macCombo: { code: 'KeyL', meta: true, alt: true },
    winCombo: { code: 'KeyL', alt: true, shift: true },
  },
  insertCitation: {
    id: 'insertCitation',
    mac: '⌘⌥C',
    win: 'Alt+Shift+C',
    macCombo: { code: 'KeyC', meta: true, alt: true },
    winCombo: { code: 'KeyC', alt: true, shift: true },
  },
  openPapers: {
    id: 'openPapers',
    mac: '⌘O',
    win: 'Ctrl+O',
    macCombo: { code: 'KeyO', meta: true },
    winCombo: { code: 'KeyO', ctrl: true },
  },
  saveLocal: {
    id: 'saveLocal',
    mac: '⌘S',
    win: 'Ctrl+S',
    macCombo: { code: 'KeyS', meta: true },
    winCombo: { code: 'KeyS', ctrl: true },
  },
  saveProjectFile: {
    id: 'saveProjectFile',
    mac: '⌘⇧S',
    win: 'Ctrl+Shift+S',
    macCombo: { code: 'KeyS', meta: true, shift: true },
    winCombo: { code: 'KeyS', ctrl: true, shift: true },
  },
  exportPdf: {
    id: 'exportPdf',
    mac: '⌘P',
    win: 'Ctrl+P',
    macCombo: { code: 'KeyP', meta: true },
    winCombo: { code: 'KeyP', ctrl: true },
  },
  exportDocx: {
    id: 'exportDocx',
    mac: '⌘⌥W',
    win: 'Alt+Shift+W',
    macCombo: { code: 'KeyW', meta: true, alt: true },
    winCombo: { code: 'KeyW', alt: true, shift: true },
  },
  exportMarkdown: {
    id: 'exportMarkdown',
    mac: '⌘⌥M',
    win: 'Alt+Shift+M',
    macCombo: { code: 'KeyM', meta: true, alt: true },
    winCombo: { code: 'KeyM', alt: true, shift: true },
  },
  viewMode: {
    id: 'viewMode',
    mac: '⌘⇧F',
    win: 'Ctrl+Shift+F',
    macCombo: { code: 'KeyF', meta: true, shift: true },
    winCombo: { code: 'KeyF', ctrl: true, shift: true },
  },
  saveAndExit: {
    id: 'saveAndExit',
    mac: '⌘⌥Q',
    win: 'Alt+Shift+Q',
    macCombo: { code: 'KeyQ', meta: true, alt: true },
    winCombo: { code: 'KeyQ', alt: true, shift: true },
  },
  toggleSidebar: {
    id: 'toggleSidebar',
    mac: '⌘\\',
    win: 'Ctrl+\\',
    macCombo: { code: 'Backslash', meta: true },
    winCombo: { code: 'Backslash', ctrl: true },
  },
  sidebarOutline: {
    id: 'sidebarOutline',
    mac: '⌘⌥1',
    win: 'Alt+Shift+1',
    macCombo: { code: ['Digit1', 'Numpad1'], meta: true, alt: true },
    winCombo: { code: ['Digit1', 'Numpad1'], alt: true, shift: true },
  },
  sidebarReferences: {
    id: 'sidebarReferences',
    mac: '⌘⌥R',
    win: 'Alt+Shift+R',
    macCombo: { code: 'KeyR', meta: true, alt: true },
    winCombo: { code: 'KeyR', alt: true, shift: true },
  },
  zoomIn: {
    id: 'zoomIn',
    mac: '⌘+',
    win: 'Ctrl++',
    macCombo: { code: ['Equal', 'NumpadAdd'], meta: true, allowShift: true },
    winCombo: { code: ['Equal', 'NumpadAdd'], ctrl: true, allowShift: true },
  },
  zoomOut: {
    id: 'zoomOut',
    mac: '⌘-',
    win: 'Ctrl+-',
    macCombo: { code: ['Minus', 'NumpadSubtract'], meta: true },
    winCombo: { code: ['Minus', 'NumpadSubtract'], ctrl: true },
  },
  zoomReset: {
    id: 'zoomReset',
    mac: '⌘0',
    win: 'Ctrl+0',
    macCombo: { code: ['Digit0', 'Numpad0'], meta: true },
    winCombo: { code: ['Digit0', 'Numpad0'], ctrl: true },
  },
  escape: {
    id: 'escape',
    mac: 'Esc',
    win: 'Esc',
  },
  deleteBlock: {
    id: 'deleteBlock',
    mac: '⌫',
    win: 'Del',
  },
  editBlock: {
    id: 'editBlock',
    mac: '↵',
    win: 'Enter',
  },
  mergeTableCells: {
    id: 'mergeTableCells',
    mac: '⌘⇧M',
    win: 'Ctrl+Shift+M',
    macCombo: { code: 'KeyM', meta: true, shift: true },
    winCombo: { code: 'KeyM', ctrl: true, shift: true },
  },
};

export function getShortcutLabel(id: ShortcutId): string {
  const def = SHORTCUTS[id];
  return isMacOS() ? def.mac : def.win;
}

export function matchesShortcut(e: KeyboardEvent, id: ShortcutId): boolean {
  if (e.isComposing) return false;
  if (!isMacOS()) {
    // Keep the original equation shortcut and reserve Ctrl+Plus for zoom.
    if (id === 'insertEquation' && e.code === 'KeyE' && e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey) return true;
    if (id === 'zoomIn' && e.code === 'Equal' && !e.shiftKey) return false;
  }
  const def = SHORTCUTS[id];
  const combo = isMacOS() ? def.macCombo : def.winCombo;
  if (!combo) return false;

  const codes = Array.isArray(combo.code) ? combo.code : [combo.code];
  if (!codes.includes(e.code)) return false;

  if (Boolean(e.metaKey) !== Boolean(combo.meta)) return false;
  if (Boolean(e.ctrlKey) !== Boolean(combo.ctrl)) return false;
  if (Boolean(e.altKey) !== Boolean(combo.alt)) return false;
  if (!combo.allowShift && Boolean(e.shiftKey) !== Boolean(combo.shift)) {
    return false;
  }
  return true;
}

export function insertAutoNumberedSectionHeading(
  editor: Editor | null,
  templateId: TemplateId,
  subLevel: boolean
): void {
  if (!editor || editor.isDestroyed) return;
  // The numbering plugin resolves the final prefix from document order.
  const prefix = templateId === 'ieee' ? (subLevel ? 'A. ' : 'I. ')
    : templateId === 'imrad' || templateId === 'slr' ? (subLevel ? '1.1 ' : '1. ') : '';
  const defaultLabel = subLevel
    ? `${prefix}Subsection Heading`
    : templateId === 'ieee'
      ? `${prefix}NEW SECTION`
      : `${prefix}New Section`;

  editor
    .chain()
    .focus()
    .command(({ tr }) => {
      closeHistory(tr);
      return true;
    })
    .insertContent({
      type: 'heading',
      attrs: { level: subLevel ? 3 : 2 },
      content: [{ type: 'text', text: defaultLabel }],
    })
    .run();
}

