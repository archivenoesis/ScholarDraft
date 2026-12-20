import React, {lazy, Suspense, useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {CircleHelp, X} from 'lucide-react';

const FaqContents=lazy(()=>import('./FaqContents'));

export function FaqButton({className}: {className:string}){
  const [open,setOpen]=useState(false);
  return <>
    <button type="button" onClick={()=>setOpen(true)} aria-haspopup="dialog"
      className={className+' items-center rounded-md px-2 py-1.5 text-xs font-medium text-blue-900 hover:bg-blue-50'}>
      <CircleHelp aria-hidden className="inline mr-1.5" size={15}/>FAQ
    </button>
    {open&&<FaqDialog close={()=>setOpen(false)}/>}
  </>;
}

export function FaqDialog({close}:{close:()=>void}){
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const dialog=ref.current!;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  return createPortal(
    <dialog ref={ref} aria-labelledby="faq-title" onCancel={close}
      onKeyDown={e=>{
        e.stopPropagation();
        if(e.key==='Escape'){
          e.preventDefault();
          close();
          return;
        }
        if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='f'){
          e.preventDefault();
          ref.current?.querySelector('input')?.select();
        }
      }}
      className="no-print m-auto h-[min(760px,92dvh)] w-[min(960px,96vw)] rounded-2xl bg-white font-sans text-slate-900 shadow-xl backdrop:bg-slate-950/45">
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between gap-3 px-5 pt-4 sm:px-7">
          <h2 id="faq-title" className="font-display text-xl font-semibold">ScholarDraft FAQ</h2>
          <button type="button" onClick={close} aria-label="Close FAQ" className="rounded-md p-2 hover:bg-slate-100"><X size={19}/></button>
        </div>
        <Suspense fallback={<p role="status" className="p-6 text-sm">Opening guide…</p>}><FaqContents/></Suspense>
      </div>
    </dialog>,document.body);
}
