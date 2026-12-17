import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, Search, X } from 'lucide-react';
import { useEditorState, type Editor } from '@tiptap/react';
import type { TemplateId } from '../types/paper';
import { showFieldMatches } from '../extensions/findFields';
import { findMatches, highlightMatches, replaceMatches } from '../extensions/FindText';

export function FindBar({ editor, template, request, close }: {
  editor: Editor; template: TemplateId; request: { replace: boolean }; close: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState(() => {
    const { selection, doc } = editor.state;
    return selection.empty || selection.to - selection.from > 300 ? '' :
      doc.textBetween(selection.from, selection.to, '\n').split('\n')[0];
  });
  const [replacement, setReplacement] = useState('');
  const [matchCase, setMatchCase] = useState(false);
  const [whole, setWhole] = useState(false);
  const [expanded, setExpanded] = useState(request.replace);
  const [index, setIndex] = useState(0);
  const [message, setMessage] = useState('');
  const doc = useEditorState({ editor, selector: ({ editor }) => editor.state.doc, equalityFn: Object.is });
  const hits = useMemo(() => findMatches(doc, template, query, matchCase, whole), [doc, template, query, matchCase, whole]);
  const active = hits.length ? Math.min(index, hits.length - 1) : 0;
  const go = (step: number) => {
    if (hits.length) setIndex((active + step + hits.length) % hits.length);
    setMessage('');
  };

  useEffect(() => {
    if (request.replace) setExpanded(true);
    input.current?.select();
  }, [request]);
  useLayoutEffect(() => {
    highlightMatches(editor, hits, active);
    let cleanup:(()=>void)|undefined;
    let frame=0;
    function schedule(){
      cancelAnimationFrame(frame);
      frame=requestAnimationFrame(()=>{
        if(editor.isDestroyed||editor.state.doc!==doc)return;
        const first=!cleanup;
        cleanup?.();
        cleanup=showFieldMatches(editor,hits,active,first);
      });
    }
    if(!hits.length)return;
    schedule();
    // Pagination can move a cell to a new DOM element without a document edit.
    const observer=new MutationObserver(schedule);
    if(hits.some(hit=>hit.field))observer.observe(editor.view.dom,{
      subtree:true,attributes:true,attributeFilter:['data-table-layout'],characterData:true,
    });
    return ()=>{
      observer.disconnect();
      cancelAnimationFrame(frame);
      cleanup?.();
    };
  }, [editor, hits, active]);
  useEffect(() => () => highlightMatches(editor, [], 0), [editor]);

  function replace(all: boolean) {
    if (!hits.length || editor.state.doc !== doc) return;
    const current = hits[active];
    replaceMatches(editor, all ? hits : [current], replacement);
    if (all) {
      setMessage('Replaced ' + hits.length);
      setIndex(0);
    } else {
      const next = findMatches(editor.state.doc, template, query, matchCase, whole);
      // Earlier matches are unchanged. Every field restarts its offsets at zero.
      const i=next.findIndex((hit,index)=>index>=active && (hit.pos!==current.pos ||
        hit.field?.join('.')!==current.field?.join('.') || hit.from>=current.from+replacement.length));
      setIndex(Math.max(i,0));
      setMessage('');
    }
  }

  const btn = 'rounded p-1.5 hover:bg-blue-50 disabled:opacity-40';
  const field = 'rounded-md border border-slate-300 bg-white px-2.5 py-1.5 w-52 max-w-[50vw] focus:outline-blue-700';
  return <div role="search" aria-label="Find and replace" className="no-print shrink-0 flex flex-col gap-2 bg-white border-b border-slate-200 px-3 py-2 text-xs text-slate-800">
    <div className="flex items-center gap-1.5 flex-wrap">
      <button type="button" className={btn} aria-label="Show replacement options" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        <ChevronDown size={15} className={expanded ? '' : '-rotate-90'}/>
      </button>
      <Search size={15} className="text-slate-500"/>
      <input ref={input} value={query} aria-label="Find text" placeholder="Find in paper" className={field}
        onChange={e => { setQuery(e.target.value); setIndex(0); setMessage(''); }}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); go(e.shiftKey ? -1 : 1); } }}/>
      <span className="tabular-nums text-slate-500 px-1" role="status">{query && (hits.length ? (active + 1) + ' of ' + hits.length : 'No matches')}</span>
      <button type="button" className={btn} aria-label="Previous match" disabled={!hits.length} onClick={() => go(-1)}><ArrowUp size={15}/></button>
      <button type="button" className={btn} aria-label="Next match" disabled={!hits.length} onClick={() => go(1)}><ArrowDown size={15}/></button>
      <label className="flex items-center gap-1.5 ml-2"><input type="checkbox" checked={matchCase} onChange={e => { setMatchCase(e.target.checked); setIndex(0); setMessage(''); }}/>Match case</label>
      <label className="flex items-center gap-1.5 ml-2"><input type="checkbox" checked={whole} onChange={e => { setWhole(e.target.checked); setIndex(0); setMessage(''); }}/>Whole words</label>
      {!expanded && <button className="px-2 py-1 font-medium text-blue-900 hover:underline" onClick={() => setExpanded(true)}>Replace</button>}
      <button type="button" className={btn + ' ml-auto'} aria-label="Close find" onClick={close}><X size={16}/></button>
    </div>
    {expanded && <div className="flex items-center flex-wrap gap-2 pl-[54px]">
      <input value={replacement} aria-label="Replace with" placeholder="Replace with" className={field}
        onChange={e => { setReplacement(e.target.value); setMessage(''); }}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); replace(false); } }}/>
      <button disabled={!hits.length} className="rounded-md border px-3 py-1.5 disabled:opacity-50 hover:bg-blue-50" onClick={() => replace(false)}>Replace</button>
      <button disabled={!hits.length} className="rounded-md bg-blue-900 text-white px-3 py-1.5 disabled:opacity-50 hover:bg-blue-800" onClick={() => replace(true)}>Replace all</button>
      <span role="status" className="text-blue-900">{message}</span>
    </div>}
  </div>;
}
