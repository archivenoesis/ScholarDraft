import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Editor } from '@tiptap/react';
import { TextSelection } from '@tiptap/pm/state';
import { closeHistory } from '@tiptap/pm/history';
import { Bold, Italic, PaintRoller, Quote, Search, Underline, X } from 'lucide-react';
import { countWords } from '../utils/academicHelpers';

const formats = ['bold', 'italic', 'underline', 'strike', 'superscript', 'subscript', 'textStyle', 'code'];

function capture(editor: Editor) {
  const { selection, storedMarks } = editor.state;
  const { $from, empty } = selection;
  if (!(selection instanceof TextSelection) || !$from.parent.isTextblock) return null;
  const marks = empty ? storedMarks ?? $from.marks() : $from.nodeAfter?.marks ?? $from.marks();
  return {
    marks: marks.filter(m => formats.includes(m.type.name)),
    align: $from.parent.attrs.textAlign ?? null,
    indent: $from.parent.attrs.firstLineIndent ?? null,
  };
}

function applyFormat(editor: Editor, style: NonNullable<ReturnType<typeof capture>>) {
  const { selection, doc, tr, schema } = editor.state;
  if (!(selection instanceof TextSelection)) return;
  const { $from, empty } = selection;
  const from = empty ? $from.start() : selection.from;
  const to = empty ? $from.end() : selection.to;
  doc.nodesBetween(from, to, (node, pos) => {
    if (node.isTextblock && from <= pos + 1 && to >= pos + node.nodeSize - 1) {
      if ('textAlign' in node.attrs) tr.setNodeAttribute(pos, 'textAlign', style.align);
      if ('firstLineIndent' in node.attrs) tr.setNodeAttribute(pos, 'firstLineIndent', style.indent);
    }
    if (!node.isText) return;
    const start = Math.max(from, pos);
    const end = Math.min(to, pos + node.nodeSize);
    for (const name of formats) if (schema.marks[name]) tr.removeMark(start, end, schema.marks[name]);
    for (const mark of style.marks) tr.addMark(start, end, mark);
  });
  if (from === to) tr.setStoredMarks(style.marks);
  editor.view.dispatch(closeHistory(tr));
}

interface Props {
  editor: Editor;
  onFind: () => void;
  onCite: () => void;
}

export function SelectionTools({ editor, onFind, onCite }: Props) {
  const [paint, setPaint] = useState<ReturnType<typeof capture>>(null);
  const [bar, setBar] = useState<{ x: number; y: number; words: number } | null>(null);

  useEffect(() => {
    if (!paint || editor.isDestroyed) return;
    const root = editor.view.dom;
    root.classList.add('format-painter');
    let frame = 0;
    const apply = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof MouseEvent && e.button !== 0) return;
      if (e instanceof KeyboardEvent && !['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','End','Home'].includes(e.key)) return;
      if (e.target !== root && (e.target as Element).closest('[contenteditable]') !== root) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!editor.isDestroyed) applyFormat(editor, paint);
        setPaint(null);
      });
    };
    root.addEventListener('mouseup', apply);
    root.addEventListener('keyup', apply);
    return () => {
      cancelAnimationFrame(frame);
      root.classList.remove('format-painter');
      root.removeEventListener('mouseup', apply);
      root.removeEventListener('keyup', apply);
    };
  }, [editor, paint]);

  useEffect(() => {
    if (editor.isDestroyed) return;
    const root = editor.view.dom;
    let frame = 0;
    let dragging = false;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        setBar(null);
        if (editor.isDestroyed || dragging || paint || !editor.isEditable || document.activeElement !== root) return;
        const native = window.getSelection();
        const sel = editor.state.selection;
        if (!native?.rangeCount || native.isCollapsed || !(sel instanceof TextSelection) || sel.empty ||
          !root.contains(native.anchorNode) || !root.contains(native.focusNode)) return;
        const range = native.getRangeAt(0);
        const viewport = root.closest('main')?.getBoundingClientRect();
        const top = viewport?.top ?? 100;
        const bottom = viewport?.bottom ?? window.innerHeight - 32;
        const line = Array.from(range.getClientRects()).find(rect => rect.width && rect.top >= top && rect.bottom <= bottom);
        const words = countWords(native.toString());
        if (!words || !line) return;
        const x = Math.max(142, Math.min(innerWidth - 142, line.left + line.width / 2));
        const y = line.top - 46 >= top ? line.top - 46 : line.bottom + 6;
        setBar({ x, y, words });
      });
    };
    const down = () => { dragging = true; setBar(null); };
    const up = () => { dragging = false; update(); };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setPaint(null); setBar(null); cancelAnimationFrame(frame); }
    };
    editor.on('selectionUpdate', update);
    root.addEventListener('mousedown', down);
    document.addEventListener('mouseup', up);
    document.addEventListener('selectionchange', update);
    document.addEventListener('focusin', update);
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    window.addEventListener('keydown', escape);
    return () => {
      cancelAnimationFrame(frame);
      editor.off('selectionUpdate', update);
      root.removeEventListener('mousedown', down);
      document.removeEventListener('mouseup', up);
      document.removeEventListener('selectionchange', update);
      document.removeEventListener('focusin', update);
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
      window.removeEventListener('keydown', escape);
    };
  }, [editor, paint]);

  const start = () => {
    setBar(null);
    setPaint(paint ? null : capture(editor));
  };
  const button = 'p-1.5 rounded hover:bg-blue-50 aria-pressed:bg-blue-100 aria-pressed:text-blue-900';
  return <>
    <button type="button" className={button} aria-label="Find and replace" data-tooltip="Find and replace" data-shortcut={/Mac/.test(navigator.platform) ? '⌘F' : 'Ctrl+F'} onClick={onFind}>
      <Search size={15}/>
    </button>
    <button type="button" className={button} aria-label="Format Painter" aria-pressed={!!paint} data-tooltip="Format Painter" onClick={start}>
      <PaintRoller size={15}/>
    </button>
    {paint && createPortal(<div className="no-print fixed z-40 left-1/2 -translate-x-1/2 bottom-12 rounded-lg flex items-center gap-3 py-2 px-4 text-xs bg-slate-900 text-white shadow-lg">
      <PaintRoller size={15}/> Select text or click a paragraph to apply formatting.
      <button type="button" className="flex gap-1 items-center" onClick={() => setPaint(null)}>Cancel <X size={14}/></button>
    </div>, document.body)}
    {bar && !paint && createPortal(<div role="toolbar" aria-label="Selected text" onMouseDown={e => e.preventDefault()}
      style={{ left: bar.x, top: bar.y }}
      className="no-print fixed -translate-x-1/2 z-30 bg-white rounded-lg border border-slate-200 p-1 flex items-center gap-0.5 shadow-lg text-slate-800 text-xs whitespace-nowrap">
      <span className="px-2 text-blue-900 font-medium">{bar.words.toLocaleString()} {bar.words === 1 ? 'word' : 'words'}</span>
      <button aria-label="Bold selection" className={button} aria-pressed={editor.isActive('bold')} onClick={() => editor.chain().focus().toggleBold().run()}><Bold size={15}/></button>
      <button aria-label="Italicize selection" className={button} aria-pressed={editor.isActive('italic')} onClick={() => editor.chain().focus().toggleItalic().run()}><Italic size={15}/></button>
      <button aria-label="Underline selection" className={button} aria-pressed={editor.isActive('underline')} onClick={() => editor.chain().focus().toggleUnderline().run()}><Underline size={15}/></button>
      <button aria-label="Copy selection formatting" className={button} onClick={start}><PaintRoller size={15}/></button>
      <button aria-label="Cite after selection" className={button + ' flex items-center gap-1'} onClick={() => {
        editor.commands.setTextSelection(editor.state.selection.to);
        setBar(null);
        onCite();
      }}><Quote size={14}/> Cite</button>
    </div>, document.body)}
  </>;
}
