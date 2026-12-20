import React,{useEffect,useRef,useState} from 'react';
import type {Editor} from '@tiptap/core';
import {FileDown,Highlighter} from 'lucide-react';
import type {Review} from './ResearchResults';
import {CopyTrial} from './RevisionGuide';
import type {ApplyTrial} from '../research/applyTrial';
import type {Model} from '../research/offline.mjs';
import {impactColor,impactColors,impactExplanation,impactGuide,impactLabel,impactRuns,impactScope,sentenceImpacts,withPaperExamples,type Impact} from '../research/sentenceImpact';
import {saveHighlightedReport} from '../research/reportPdf';

type Props={
  review:Review;texts:string[];model:Model;editor?:Editor;
  applyAt:(index:number)=>ApplyTrial|undefined;
  marking:boolean;showMarks:(rows?:Impact[][])=>void;
};

export function SentenceHighlights({review,texts,model,editor,applyAt,marking,showMarks}:Props){
  const [open,setOpen]=useState(false);
  const [selection,setSelection]=useState<{index:number;sentence:number}>();
  const [testing,setTesting]=useState(false);
  const [progress,setProgress]=useState(0);
  const [comparisons,setRows]=useState<Impact[][]>();
  const rows=React.useMemo(()=>comparisons&&withPaperExamples(review,texts,comparisons),[comparisons,review.evidence,texts]);
  const hit=selection&&rows?.[selection.index].find(h=>h.sentence===selection.sentence);
  const active=selection&&hit?{index:selection.index,hit}:undefined;
  const [error,setError]=useState('');
  const [saving,setSaving]=useState(false);
  const job=useRef<AbortController|null>(null);
  useEffect(()=>()=>job.current?.abort(),[]);

  const toggle=async()=>{
    setError('');
    setOpen(!open);
    if(open){
      job.current?.abort();
      setTesting(false);
      if(marking)showMarks();
      return;
    }
    if(rows)return;
    const controller=new AbortController();
    job.current=controller;
    try{
      const result=await sentenceImpacts(review,texts,model,controller.signal,setProgress,editor?.state.doc);
      if(!controller.signal.aborted)setRows(result);
    }catch{
      if(!controller.signal.aborted)setError('Could not compare these sentences. Close the highlights and try again.');
    }finally{
      if(job.current===controller){job.current=null;setProgress(0);}
    }
  };
  const download=async()=>{
    if(!rows)return;
    setSaving(true);
    setError('');
    try{await saveHighlightedReport(review,texts,rows);}
    catch{setError('Could not save highlights. Try another save location.');}
    finally{setSaving(false);}
  };

  const current=active&&review.findings[active.index];
  const count=rows?.reduce((n,h)=>n+h.length,0);
  return <section aria-label="Sentence impact" className="overflow-hidden rounded-xl border border-slate-200 bg-white text-xs text-slate-800">
    <button type="button" onClick={toggle} aria-expanded={open} className="flex w-full items-center gap-2 px-3 py-3 font-semibold text-blue-950 hover:bg-slate-50">
      <Highlighter size={15}/>{!open?'Show sentence highlights':progress?'Cancel highlights':'Hide sentence highlights'}
      <span aria-hidden="true" className="ml-auto flex gap-0.5">{impactColors.map(c=><span key={c} style={{background:c}} className="h-2.5 w-2.5 rounded-full"/>)}</span>
    </button>
    {open&&<div className="border-t border-slate-100">
      <div className="px-3 py-2 space-y-1.5 bg-slate-50">
        <div className="flex items-center justify-center gap-2 text-[11px] font-medium">
          <span>Lowers signal</span><span className="flex gap-1" aria-hidden="true">{impactColors.map(c=><span key={c} className="h-3 w-3 rounded-full" style={{background:c}}/>)}</span><span>Raises signal</span>
        </div>
        <p className="text-[11px] leading-relaxed">Select a sentence to see what changed. {impactGuide}</p>
        {progress>0&&<div role="status">Comparing sentences · passage {progress} of {texts.length}
          <progress className="block w-full mt-1 accent-teal-700" max={texts.length} value={progress}/>
        </div>}
        {rows&&<div className="flex items-center justify-between gap-2 text-[11px]">
          <span>{count} highlighted</span>
          {editor&&!!count&&<button type="button" className="font-semibold text-teal-900 underline" aria-pressed={marking}
            onClick={()=>showMarks(marking?undefined:rows)}>{marking?'Clear paper colors':'Show colors in paper'}</button>}
        </div>}
      </div>
      {rows&&<>
        <article aria-label="Highlighted manuscript" tabIndex={0} className="max-h-[26rem] overflow-y-auto overscroll-contain px-4 pb-5 pt-1 text-[13px] leading-[1.75] text-slate-950 break-words">
          {review.findings.map((f,index)=><div key={index}>
            <h5 className="mt-4 mb-2 text-[12px] font-semibold text-slate-700">{f.title}{f.page?' · p. '+f.page:''}{f.paragraph?' · ¶ '+f.paragraph:''} · {impactScope(f)}</h5>
            <p className="whitespace-pre-wrap">{impactRuns(texts[index],rows[index]).map(({text,hit},i)=>{
              if(!hit)return <React.Fragment key={i}>{text}</React.Fragment>;
              const select=()=>{setSelection({index,sentence:hit.sentence});setTesting(false);};
              return <span key={i} role="button" tabIndex={0} title={impactLabel(hit)} aria-pressed={active?.hit===hit}
                className={'cursor-pointer box-decoration-clone py-[2px] hover:outline-1 focus-visible:outline-2 aria-pressed:outline-2 underline-offset-2'+(hit.source==='paper'?' underline':'')}
                style={{backgroundColor:impactColor(hit)}} onClick={select}
                onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();select();}}}>{text}</span>;
            })}</p>
          </div>)}
        </article>
        {active&&current?.result&&<div className="border-t border-slate-200 bg-slate-50 p-3 space-y-2 text-[11px] leading-relaxed">
          <p className="font-semibold">{active.hit.page?'p. '+active.hit.page+' · ':''}{impactLabel(active.hit)}</p>
          <p>{impactExplanation(active.hit)} The color cannot tell who wrote it.</p>
          {testing?<CopyTrial key={active.index+'-'+active.hit.sentence} text={texts[active.index]} model={model} result={current.result}
            kind={current.kind} initial={active.hit.sentence} originalFirst edits={current.revisions??[]} pdf={review.pdf}
            firstParagraph={current.paragraph??1} apply={applyAt(active.index)} close={()=>setTesting(false)}/>
            :<button type="button" className="font-semibold text-teal-900 underline" onClick={()=>setTesting(true)}>Test highlighted sentence</button>}
        </div>}
        <div className="space-y-1 border-t border-slate-200 p-3">
          <button type="button" disabled={saving} onClick={download} className="flex items-center gap-1 font-semibold text-blue-900 hover:underline disabled:opacity-50">
            <FileDown size={14}/>{saving?'Preparing highlights…':'Export highlighted PDF'}
          </button>
          <p className="text-[11px] text-amber-900">Includes the full text of the reviewed passages.</p>
        </div>
      </>}
      {error&&<p role="alert" className="text-amber-950 p-3">{error}</p>}
    </div>}
  </section>;
}
