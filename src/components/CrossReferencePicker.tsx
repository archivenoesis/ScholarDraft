import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Editor } from '@tiptap/react';
import { ArrowUpRight, Heading, Image, Link2, ListOrdered, Search, Sigma, Table2, X } from 'lucide-react';
import { targets } from '../extensions/CrossReference';
import { assetLabel,sectionLabel } from '../utils/crossReferences';
import type { TemplateId } from '../types/paper';

export function CrossReferencePicker({editor,template}:{editor:Editor;template:TemplateId}){
  const [open,setOpen]=useState(false);
  return <>
    <button type="button" aria-haspopup="dialog" aria-label="Cross-reference" onClick={()=>setOpen(true)}
      data-tooltip="Link to a numbered item or section"
      className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-1.5 py-1 text-xs font-medium text-slate-800 hover:border-blue-900/50 hover:bg-blue-50">
      <Link2 size={14} className="text-blue-900"/><span className="action-label">Cross-reference</span>
    </button>
    {open&&createPortal(<Picker editor={editor} template={template} close={()=>setOpen(false)}/>,document.body)}
  </>;
}

function Picker({editor,template,close}:{editor:Editor;template:TemplateId;close:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [query,setQuery]=useState('');
  const [filter,setFilter]=useState('All');
  useEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    el.querySelector('input')?.focus();
    return ()=>el.close();
  },[]);
  // Expand only in the picker. A panel never advances the figure counter.
  const items=targets(editor.state.doc).flatMap(item=>[
    {...item,panelId:undefined,suffix:''},
    ...(item.panels??[]).map(panel=>({...item,panelId:panel.id,suffix:panel.letter,title:panel.name})),
  ]);
  const groups={academicFigure:'Figures',academicTable:'Tables',academicEquation:'Equations',academicAlgorithm:'Algorithms',heading:'Sections'};
  const label=(item:typeof items[number])=>item.kind==='heading'?sectionLabel(item.title,item.parent):assetLabel(item.kind,item.number,template,item.suffix);
  const matches=items.filter(item=>{
    const group=groups[item.kind];
    const short=item.kind==='academicFigure'?'Fig':item.kind==='academicEquation'?'Eq':item.kind==='academicAlgorithm'?'Alg':'';
    const number=item.number+item.suffix;
    const text=[label(item),group.slice(0,-1)+' '+number,short && short+' '+number,short && short+'. '+number,item.title].join(' ');
    return (filter==='All'||filter===group)&&text.toLowerCase().includes(query.trim().toLowerCase());
  });
  const {from,to,$from}=editor.state.selection;
  const valid=$from.parent.inlineContent&&!$from.parent.type.spec.code&&$from.sameParent(editor.state.selection.$to);
  function insert(item:typeof items[number]){
    if(!valid||!item.id)return;
    close();
    editor.chain().focus().insertContentAt({from,to},{type:'crossReference',attrs:{kind:item.kind,targetId:item.id,panelId:item.panelId??null}}).run();
  }
  return <dialog ref={dialog} aria-label="Insert cross-reference" onCancel={close}
    onMouseDown={e=>e.stopPropagation()} onKeyDown={e=>e.stopPropagation()}
    className="m-auto w-[min(490px,94vw)] overflow-hidden rounded-2xl bg-white text-slate-900 shadow-2xl backdrop:bg-slate-950/35">
    <div className="flex items-center justify-between px-5 pt-5">
      <h2 className="font-semibold">Insert cross-reference</h2>
      <button type="button" onClick={close} aria-label="Close cross-reference picker"><X size={18}/></button>
    </div>
    <div className="px-5 pt-3">
      <label className="flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-slate-500 focus-within:border-blue-800">
        <Search size={15}/><input type="search" aria-label="Search reference targets" placeholder="Search by number or caption"
          className="w-full text-sm text-slate-900 outline-none" value={query} onChange={e=>setQuery(e.target.value)}
          onKeyDown={e=>{if(e.key==='Enter'&&matches.length)insert(matches[0]);}}/>
      </label>
      <div className="my-3 flex flex-wrap gap-1">{['All',...Object.values(groups)].map(group=>
        <button key={group} type="button" onClick={()=>setFilter(group)} aria-pressed={filter===group}
          className="rounded-md px-3 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 aria-pressed:bg-blue-50 aria-pressed:text-blue-900">{group}</button>)}</div>
    </div>
    <div className="max-h-[45vh] overflow-auto border-y border-slate-100 p-2">
      {!matches.length&&<p className="p-6 text-center text-sm text-slate-500">{items.length?'No matching items.':'Insert a section or numbered item first.'}</p>}
      {matches.map(item=>{
        const Icon={academicFigure:Image,academicTable:Table2,academicEquation:Sigma,academicAlgorithm:ListOrdered,heading:Heading}[item.kind];
        return <button key={item.id+':'+item.suffix} type="button" disabled={!valid||!item.id} onClick={()=>insert(item)}
          className="group flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left text-sm enabled:hover:bg-slate-50 disabled:opacity-50">
          <Icon size={17} className="shrink-0 text-slate-500"/>
          <strong className="max-w-[60%] truncate font-semibold text-blue-900">{label(item)}</strong>
          <span className="flex-1 truncate text-slate-600" title={item.title}>{item.title}</span>
          <ArrowUpRight size={15} className="shrink-0 text-slate-400 group-hover:text-blue-900"/>
        </button>;
      })}
    </div>
    <p className="px-5 py-3 text-xs text-slate-600">{valid?'Type “Fig. 1”, “Fig. 1a”, “Table 1”, “Eq. (1)” or “Algorithm 1” and press Space or Tab. Turn on Panel labels to link a picture.':'Place the cursor in a paragraph before inserting a reference.'}</p>
  </dialog>;
}
