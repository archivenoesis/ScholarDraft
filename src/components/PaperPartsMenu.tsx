import { HeaderFooterDialog } from './HeaderFooterDialog';
import React, { useEffect, useRef, useState } from 'react';
import type { Editor } from '@tiptap/react';
import type { Node as PaperNode } from '@tiptap/pm/model';
import { BookOpen, PanelTopBottomDashed, ChevronDown, LayoutList, Text, Type, FilePlus2, SeparatorHorizontal, Superscript } from 'lucide-react';
import { canRunPaperAction, runPaperAction, type PaperAction } from '../extensions/AuthorTools';
import { getShortcutLabel } from '../utils/shortcuts';
import type { TemplateId } from '../types/paper';

const parts = [
  { type: 'paperHeader', label: 'Title & Authors', Icon: Type },
  { type: 'abstractBlock', label: 'Abstract & Keywords', Icon: Text },
  { type: 'referencesBlock', label: 'References', Icon: BookOpen },
] as const;

export type RemovedParts = Map<string, PaperNode>;

// Keep deleted material in memory for this project only. Avoid leaking removed
// author information into a file saved for anonymous review.
export function rememberRemovedParts(before: PaperNode, after: PaperNode, removed: RemovedParts) {
  before.forEach(node => {
    const type = node.type.name;
    if (parts.some(part => part.type === type) && !after.content.content.some(child => child.type === node.type)) {
      removed.set(type, node);
    }
  });
}

export function PaperPartsMenu({ editor, removed, templateId }: { editor: Editor; removed: RemovedParts; templateId: TemplateId }) {
  const [pageDialog,setPageDialog]=useState(false);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  function find(type: string) {
    let position: number | undefined;
    editor.state.doc.forEach((node, pos) => {
      if (node.type.name === type && position === undefined) position = pos;
    });
    return position;
  }

  function run(action: PaperAction) {
    setOpen(false);
    runPaperAction(editor, templateId, action);
  }

  function show(type: string) {
    setOpen(false);
    const { doc, tr } = editor.state;
    let pos = find(type);
    if (pos === undefined) {
      const header = find('paperHeader');
      pos = type === 'referencesBlock' ? doc.content.size :
        type === 'abstractBlock' && header !== undefined ? header + doc.nodeAt(header)!.nodeSize : 0;
      const saved = removed.get(type);
      const part = saved ? editor.schema.nodeFromJSON(saved.toJSON()) : editor.schema.nodes[type].create();
      editor.view.dispatch(tr.insert(pos, part));
    }
    requestAnimationFrame(() => {
      if (editor.isDestroyed) return;
      const el = editor.view.nodeDOM(pos) as HTMLElement | null;
      el?.scrollIntoView({ block: 'center' });
      el?.querySelector<HTMLElement>('[contenteditable="true"], [contenteditable="plaintext-only"], textarea')?.focus({ preventScroll: true });
    });
  }

  return (
    <div className="relative" ref={root}>
      <button type="button" aria-label="Paper Parts" data-tooltip="Paper Parts" aria-expanded={open} onClick={() => setOpen(v => !v)}
        className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-800 border border-slate-200 bg-white rounded hover:bg-blue-50 aria-expanded:bg-blue-50">
        <LayoutList size={14} className="text-blue-900"/> <span className="action-label">Paper Parts</span> <ChevronDown size={12}/>
      </button>
      {pageDialog&&<HeaderFooterDialog editor={editor} apa={templateId==='apa'} close={()=>setPageDialog(false)}/>}
      {open && <div className="parts-menu absolute top-full left-0 mt-1.5 rounded-lg border border-slate-200 bg-white shadow-xl w-64 max-h-[calc(100dvh-110px)] overflow-y-auto p-1.5 z-40">
        {parts.map(({ type, label, Icon }) => {
          const action = find(type) !== undefined ? 'Go to' : removed.has(type) ? 'Restore' : 'Insert';
          return <button key={type} type="button" onClick={() => show(type)} aria-label={action + ' ' + label}
            className="flex items-center text-left px-2.5 py-2.5 text-xs text-slate-800 gap-2 hover:bg-blue-50 w-full rounded">
            <Icon size={15} className="text-blue-900" /> {label}
            <span className="ml-auto text-[11px] font-medium text-blue-900">{action}</span>
          </button>;
        })}
        <button type="button" onClick={()=>{setOpen(false);setPageDialog(true);}}
          className="flex w-full items-center gap-2 rounded px-2.5 py-2.5 text-left text-xs text-slate-800 hover:bg-blue-50">
          <PanelTopBottomDashed size={15} className="text-blue-900"/> Header &amp; Footer
        </button>
        <button type="button" aria-label="Insert Appendix" onClick={() => run('insertAppendix')}
          data-tooltip="Add an appendix" data-shortcut={getShortcutLabel('insertAppendix')}
          className="flex items-center text-left px-2.5 py-2.5 text-xs text-slate-800 gap-2 hover:bg-blue-50 w-full rounded">
          <FilePlus2 size={15} className="text-blue-900"/> Appendix
          <span className="ml-auto text-[11px] font-medium text-blue-900">Insert</span>
        </button>
        <div className="mt-1 border-t border-slate-200 pt-1">
          {([
            ['insertFootnote', 'Footnote', Superscript],
            ['insertPageBreak', 'Page break', SeparatorHorizontal],
          ] as const).map(([action, label, Icon]) =>
            <button key={action} type="button" aria-label={label} onClick={() => run(action)}
              disabled={!canRunPaperAction(editor, action)}
              className="flex items-center gap-2 rounded w-full px-2.5 py-2.5 text-xs text-slate-800 enabled:hover:bg-blue-50 disabled:opacity-40">
              <Icon size={15} className="text-blue-900"/> {label}
              <kbd className="ml-auto text-[11px] font-sans text-slate-500">{getShortcutLabel(action)}</kbd>
            </button>
          )}
        </div>
      </div>}
    </div>
  );
}
