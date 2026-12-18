import React, {useEffect, useRef, useState} from 'react';
import {FileUp, X} from 'lucide-react';
import type {PaperDocumentState, TemplateId} from '../../types/paper';
import {TEMPLATE_METADATA} from '../../utils/academicHelpers';
import {detectedLayout, makePaper, type PdfDraft} from '../../utils/pdfLayout';

export function PdfImportModal({onClose,onImport}:{onClose:()=>void;onImport:(paper:PaperDocumentState)=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  const file=useRef<HTMLInputElement>(null);
  const job=useRef<AbortController|null>(null);
  const [draft,setDraft]=useState<PdfDraft>();
  const [busy,setBusy]=useState('');
  const [error,setError]=useState('');
  const [copy,setCopy]=useState(true);
  const [template,setTemplate]=useState<TemplateId>('ieee');
  useEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    return ()=>{job.current?.abort();el.close()};
  },[]);
  async function read(input:File){
    job.current?.abort();
    const controller=new AbortController();
    job.current=controller;
    setBusy('Opening PDF…');setDraft(undefined);setError('');
    try{
      const {readManuscript}=await import('../../utils/pdfImport');
      controller.signal.throwIfAborted();
      const result=await readManuscript(input,controller.signal,setBusy);
      if(!controller.signal.aborted)setDraft(result);
    }catch(err){
      if(!controller.signal.aborted)setError(err instanceof Error?err.message:'Unable to read the PDF.');
    }finally{
      if(job.current===controller){job.current=null;setBusy('')}
    }
  }
  const layout=draft&&detectedLayout(draft);
  const count=(type:string)=>draft?.pages.reduce((n,p)=>n+p.blocks.filter(b=>b.type===type).length,0);
  const row='flex items-start gap-3 p-3 border rounded-lg cursor-pointer has-checked:border-blue-800 has-checked:bg-blue-50/60 border-slate-200';
  return <dialog ref={dialog} aria-labelledby="import-pdf-title" onCancel={onClose}
    className="m-auto w-[min(610px,94vw)] max-h-[90dvh] overflow-y-auto rounded-2xl bg-white text-sm text-slate-700 shadow-2xl backdrop:bg-slate-950/40"
    onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(e.dataTransfer.files[0])void read(e.dataTransfer.files[0])}}>
    <header className="flex items-center justify-between px-6 pt-5">
      <h2 id="import-pdf-title" className="text-lg font-semibold text-slate-950">Import PDF</h2>
      <button type="button" aria-label="Close PDF import" onClick={onClose} className="rounded p-1 hover:bg-slate-100"><X size={18}/></button>
    </header>
    <div className="px-6 py-4 space-y-4">
      <input ref={file} hidden type="file" accept=".pdf,application/pdf" aria-label="PDF to import"
        onChange={e=>{const f=e.currentTarget.files?.[0];e.currentTarget.value='';if(f)void read(f)}}/>
      {busy?<p role="status" className="py-12 text-center">{busy}</p>:!draft?
        <button type="button" onClick={()=>file.current?.click()} className="w-full grid justify-items-center gap-2 rounded-xl border border-dashed border-blue-300 bg-blue-50/50 px-5 py-9 hover:bg-blue-50">
          <FileUp size={25} className="text-blue-900"/>
          <strong className="text-blue-950">Choose a PDF or drop it here</strong>
          <span className="text-xs">Selectable text · Up to 50 MB · Processed on this device</span>
        </button>:<>
        <div className="flex gap-4 items-center rounded-lg bg-slate-50 p-3">
          <img src={draft.thumbnail} className="w-20 max-h-28 object-contain shadow-sm" alt="First page of the PDF"/>
          <div className="min-w-0 space-y-1">
            <p className="font-semibold text-slate-950 break-all">{draft.name}</p>
            <p className="text-xs">{draft.pages.length} {draft.pages.length===1?'page':'pages'} · {layout!.size.toUpperCase()} · {layout!.two?'Two columns':'One column'}</p>
            <p className="text-xs">Detected tables: {count('academicTable')} · Figures: {count('academicFigure')} · Equations: {count('academicEquation')}</p>
            <button type="button" className="text-xs text-blue-900 underline" onClick={()=>file.current?.click()}>Change file</button>
          </div>
        </div>
        <fieldset className="space-y-2">
          <legend className="font-semibold text-slate-900">How should the paper look?</legend>
          <label className={row}>
            <input className="mt-1 accent-blue-900" type="radio" name="pdf-layout" checked={copy} onChange={()=>setCopy(true)}/>
            <span><strong>Copy PDF layout</strong><span className="block text-xs mt-1">Approximate the page size, columns, text styles and page breaks.</span></span>
          </label>
          <label className={row}>
            <input className="mt-1 accent-blue-900" type="radio" name="pdf-layout" checked={!copy} onChange={()=>setCopy(false)}/>
            <span><strong>Use a ScholarDraft template</strong><span className="block text-xs mt-1">Reflow the content using the selected paper style.</span></span>
          </label>
          {!copy&&<select aria-label="Paper template" value={template} onChange={e=>setTemplate(e.target.value as TemplateId)}
            className="w-full border rounded-lg border-slate-300 p-2 bg-white">
            {Object.values(TEMPLATE_METADATA).map(m=><option key={m.id} value={m.id}>{m.shortName}</option>)}
          </select>}
        </fieldset>
        <p className="text-xs leading-relaxed">Check the reading order, table cells, figures and math against the PDF. Complex formulas may remain as text. Fonts and spacing can change.</p>
        {draft.warnings.map(w=><p key={w} className="text-xs text-amber-900 rounded bg-amber-50 p-2">{w}</p>)}
      </>}
      {error&&<p role="alert" className="rounded-lg bg-red-50 text-red-800 p-3">{error}</p>}
    </div>
    <footer className="flex flex-wrap justify-end gap-3 px-6 py-4 border-t border-slate-200">
      <button type="button" className="px-3 py-2 rounded-md hover:bg-slate-100" onClick={onClose}>Cancel</button>
      {draft&&<button type="button" className="bg-blue-900 px-4 py-2 text-white font-semibold rounded-lg hover:bg-blue-800"
        onClick={()=>{try{onImport(makePaper(draft,copy?'copy':template))}catch{setError('Could not create the project. Try a smaller PDF.')}}}>Import as new project</button>}
    </footer>
  </dialog>;
}
