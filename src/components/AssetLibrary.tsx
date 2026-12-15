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
    <button type="button" onMouseDown={e=>e.preventDefault()} onClick={()=>setOpen(true)}
      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-white border border-slate-200 hover:border-blue-900/50 text-xs font-medium whitespace-nowrap">
      <Library size={14}/>Tables &amp; figures
    </button>
    {open&&createPortal(<LibraryDialog editor={editor} close={()=>setOpen(false)}/>,document.body)}
  </>;
}

function LibraryDialog({editor,close}:{editor:Editor;close:()=>void}){
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const dialog=ref.current!;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  const doc=useEditorState({editor,selector:({editor})=>editor.state.doc,equalityFn:Object.is});
  const stored=storedAssets(doc);
  const items=[
    ...paperAssets(doc).map(({node,pos})=>({block:node.toJSON(),pos})),
    ...stored.map(block=>({block,pos:-1}))
  ];
  const action='rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium hover:bg-slate-100';
  return <dialog ref={ref} onCancel={close} onKeyDown={e=>e.stopPropagation()} aria-label="Tables and figures"
    className="m-auto w-[min(740px,94vw)] max-h-[86vh] rounded-xl shadow-xl backdrop:bg-slate-950/40 text-slate-800 overflow-hidden">
    <div className="flex items-start justify-between p-5 border-b">
      <div><h2 className="font-semibold text-lg">Tables &amp; figures ({items.length})</h2>
        <p className="text-xs text-slate-600 mt-1">Removing an item from the paper keeps it here. Save the project to keep stored items in the file.</p>
      </div>
      <button aria-label="Close library" onClick={close}><X size={18}/></button>
    </div>
    <div className="max-h-[64vh] overflow-auto bg-slate-50 p-4 space-y-4">
      {!items.length&&<p className="text-sm p-4">Insert a table, chart or figure to see it here.</p>}
      {items.map(({block,pos},i)=>{
        const attrs=block.attrs!;
        const table=block.type==='academicTable';
        const grid=table?buildBodyGridMap(attrs.rows?.length??0,getHeaderColCount(attrs.headerRows??[],attrs.rows??[]),attrs.bodyMerges):null;
        const name=table?'Table':attrs.chart?'Chart':'Figure';
        return <article key={i} className="rounded-lg border bg-white p-4 space-y-3">
          <div className="flex justify-between gap-3 items-center text-sm">
            <strong className="break-words min-w-0">{name} · {String(attrs.title||attrs.caption||attrs.alt||'Untitled')}</strong>
            <span className="text-xs shrink-0 text-slate-500">{pos<0?'Stored only':'In paper'}</span>
          </div>
          {table?<div className="max-h-72 overflow-auto"><table className="text-xs w-full text-left">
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
