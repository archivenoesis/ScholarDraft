import {AlgorithmPreview} from './AlgorithmPreview';
import type {AlgorithmData} from '../extensions/Algorithm';
import katex from 'katex';
import { buildBodyGridMap, getHeaderColCount } from '../utils/tableHelpers';
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useEditorState, type Editor } from '@tiptap/react';
import { NodeSelection } from '@tiptap/pm/state';
import { Library, X } from 'lucide-react';
import { paperAssets, storedAssets } from '../extensions/PaperAssets';
import type { TableHeaderCell } from '../types/paper';

export function AssetLibrary({editor}:{editor:Editor}) {
  const [open,setOpen]=useState(false);
  return <>
    <button type="button" aria-label="Library" data-tooltip="Project library" onMouseDown={e=>e.preventDefault()} onClick={()=>setOpen(true)}
      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-white border border-slate-200 hover:border-blue-900/50 text-xs font-medium whitespace-nowrap">
      <Library size={14}/><span className="action-label">Library</span>
    </button>
    {open&&createPortal(<LibraryDialog editor={editor} close={()=>setOpen(false)}/>,document.body)}
  </>;
}

const categories=['Tables','Figures','Charts','Equations','Algorithms'] as const;
type Category=typeof categories[number];
const filterKey='scholardraft.library.hidden';
function readHidden():Category[]{
  try{
    const saved=JSON.parse(localStorage.getItem(filterKey)??'[]');
    return categories.filter(key=>Array.isArray(saved)&&saved.includes(key));
  }catch{return [];}
}

function LibraryDialog({editor,close}:{editor:Editor;close:()=>void}){
  const [hidden,setHidden]=useState(readHidden);
  function toggle(key:Category){
    const next=hidden.includes(key)?hidden.filter(k=>k!==key):[...hidden,key];
    setHidden(next);
    try{localStorage.setItem(filterKey,JSON.stringify(next));}catch{/* Storage unavailable */}
  }
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const dialog=ref.current!;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  const doc=useEditorState({editor,selector:({editor})=>editor.state.doc,equalityFn:Object.is});
  const stored=storedAssets(doc);
  const items=[
    ...paperAssets(doc,true).map(({node,pos})=>({block:node.toJSON(),pos})),
    ...stored.filter(block=>block.type!=='inlineEquation').map(block=>({block,pos:-1}))
  ];
  const visible=items.filter(({block})=>{
    const category=block.type==='academicTable'?'Tables':block.type==='academicFigure'
      ? block.attrs?.chart?'Charts':'Figures' : block.type==='academicAlgorithm'?'Algorithms':'Equations';
    return !hidden.includes(category);
  });
  const action='rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium hover:bg-slate-100';
  return <dialog ref={ref} onCancel={close} onKeyDown={e=>e.stopPropagation()} aria-label="Project library"
    className="m-auto w-[min(740px,94vw)] max-h-[86vh] rounded-xl shadow-xl backdrop:bg-slate-950/40 text-slate-800 overflow-auto">
    <div className="flex items-start justify-between p-5 border-b">
      <div><h2 className="font-semibold text-lg">Project library ({visible.length} of {items.length})</h2>
        <p className="text-xs text-slate-600 mt-1">Removing an item from the paper keeps it here. Save the project to keep stored items in the file.</p>
      </div>
      <button aria-label="Close library" onClick={close}><X size={18}/></button>
    </div>
    <div role="group" aria-label="Show in library" className="flex flex-wrap items-center gap-x-5 gap-y-2 px-5 py-3 border-b">
      {categories.map(key=><button key={key} type="button" role="switch" aria-checked={!hidden.includes(key)}
        onClick={()=>toggle(key)} className="group flex items-center gap-2 text-xs font-medium rounded">
        <span aria-hidden="true" className="flex items-center w-7 h-4 p-0.5 rounded-full bg-slate-300 group-aria-checked:bg-blue-800">
          <span className="size-3 rounded-full bg-white shadow-sm transition-transform group-aria-checked:translate-x-3"/>
        </span>{key}
      </button>)}
    </div>
    <div className="max-h-[52vh] overflow-auto bg-slate-50 p-4 space-y-4">
      {!items.length&&<p className="text-sm p-4">Insert a table, chart, figure, equation or algorithm to see it here.</p>}
      {!!items.length&&!visible.length&&<p className="text-sm p-4">No items match. Turn on a category above to see its items.</p>}
      {visible.map(({block,pos},i)=>{
        const attrs=block.attrs!;
        const table=block.type==='academicTable';
        const grid=table?buildBodyGridMap(attrs.rows?.length??0,getHeaderColCount(attrs.headerRows??[],attrs.rows??[]),attrs.bodyMerges):null;
        const equation=block.type==='academicEquation';
        const algorithm=block.type==='academicAlgorithm';
        const name=algorithm?'Algorithm':equation?'Equation':table?'Table':attrs.chart?'Chart':'Figure';
        return <article key={attrs.id??i} className="rounded-lg border bg-white p-4 space-y-3">
          <div className="flex justify-between gap-3 items-center text-sm">
            <strong className="break-words min-w-0">{name} · {String(attrs.latex||attrs.title||attrs.caption||attrs.alt||'Untitled')}</strong>
            <span className="text-xs shrink-0 text-slate-500">{pos<0?'Stored only':'In paper'}</span>
          </div>
          {algorithm?<div className="max-h-72 overflow-auto text-sm">
            <AlgorithmPreview data={attrs as AlgorithmData}/>
          </div>:equation?<div className="text-center overflow-auto p-2" dangerouslySetInnerHTML={{__html:
            katex.renderToString(String(attrs.latex??''),{displayMode:true,throwOnError:false,trust:false})
          }}/>:table?<div className="max-h-72 overflow-auto"><table className="text-xs w-full text-left">
            <thead>{attrs.headerRows?.map((row:TableHeaderCell[],r:number)=><tr key={r}>{row.map((cell,c)=>
              <th className="bg-slate-100 p-2 border" key={c} rowSpan={cell.rowSpan} colSpan={cell.colSpan}>{cell.text}</th>)}</tr>)}</thead>
            <tbody>{attrs.rows?.map((row:string[],r:number)=><tr key={r}>{row.map((cell,c)=>{
              const owner=grid?.ownerMap.get(r+','+c);
              if(owner&&(owner.row!==r||owner.col!==c))return null;
              return <td className="border p-2 whitespace-pre-wrap" rowSpan={owner?.rowSpan} colSpan={owner?.colSpan} key={c}>{cell}</td>;
            })}</tr>)}</tbody>
          </table></div>:attrs.src?<img src={attrs.src} alt={attrs.alt||name} className="max-h-72 max-w-full mx-auto object-contain"/>:<p>No image selected</p>}
          <div className="flex gap-2 justify-end">
            {pos>=0?<button className={action} onClick={()=>{
              close();
              editor.chain().focus().setNodeSelection(pos).scrollIntoView().run();
            }}>Show in paper</button>:<>
              <button className={action+' text-red-700'} onClick={()=>{
                if(!confirm('Permanently delete this item from project storage?'))return;
                const next=stored.filter(item=>item!==block);
                editor.view.dispatch(editor.state.tr.setDocAttribute('storedAssets',next.length?next:null).setMeta('addToHistory',false));
              }}>Delete from storage</button>
              <button className={action+' text-blue-900'} onClick={()=>{
                const sel=editor.state.selection;
                let at=sel instanceof NodeSelection?sel.to:sel.from;
                if(doc.nodeAt(at)?.type.name==='abstractBlock')at+=doc.nodeAt(at)!.nodeSize;
                if(editor.chain().focus().insertContentAt(at,block).scrollIntoView().run())close();
              }}>Insert at cursor</button>
            </>}
          </div>
        </article>;
      })}
    </div>
  </dialog>;
}
