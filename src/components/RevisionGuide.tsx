import React,{useEffect,useRef,useState} from 'react';
import type {Finding} from './ResearchResults';
import type {Section} from '../research/sections';
import {displayScore,eligibleProse,measure,skippedReason,tokenCount,type Measurement,type Model} from '../research/offline.mjs';
import {deepStore,startDeep} from '../research/deep';
import {groupComparison,scoreReason} from '../research/passageHighlights';
import {probeLowered,probeSummary,promptsIn,replaceSpan,revisionText,sentencesOf,skippedAdvice,suggestedParagraph,trialParagraphs,type Revision} from '../research/revisionAdvice';

type Props={finding:Finding;strict:boolean;show?:(ranges:Section['ranges'])=>void;text?:string;model?:Model};
const link='font-semibold text-teal-900 underline underline-offset-2';

type Target='paragraph'|number;
function CopyTrial({text,model,kind,result,initial,close,edits,pdf,firstParagraph}:{
  pdf:boolean;firstParagraph:number;
  text:string;model?:Model;kind:Section['kind'];result:Measurement;initial:Target;close:()=>void;edits:Revision[]
}){
  const paragraph=initial==='paragraph';
  const unit=paragraph?'paragraph':'sentence';
  const parts=React.useMemo(()=>paragraph?trialParagraphs(text,pdf):sentencesOf(text,pdf),[text,pdf,paragraph]);
  const [index,setIndex]=useState(initial==='paragraph'?0:initial-1);
  const number=index+(paragraph?firstParagraph:1);
  const current=parts[index];
  const suggestion=React.useMemo(()=>paragraph?suggestedParagraph(current.text):
    edits.find(hit=>hit.sentence===index+1)?.example??current.text,[paragraph,current,index,edits]);
  const [drafts,setDrafts]=useState<Record<number,string>>({});
  const draft=drafts[index]??(paragraph?current.text:suggestion);
  const incomplete=promptsIn(suggestion,current.text).some(slot=>draft.includes(slot));
  const [message,setMessage]=useState('');
  const update=(value:string)=>{
    setDrafts(previous=>({...previous,[index]:value}));
    setMessage('');
  };
  const [busy,setBusy]=useState(false);
  const job=useRef<AbortController|null>(null);
  const form=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    form.current?.scrollIntoView({block:'nearest'});
    return ()=>job.current?.abort();
  },[]);
  const test=async(omit:boolean)=>{
    const copy=replaceSpan(text,current,omit?'':draft);
    if(!eligibleProse(copy)){
      setMessage('Cannot score this copy. '+skippedReason(copy));
      return;
    }
    const controller=new AbortController();
    job.current=controller;
    const {signal}=controller;
    let engine:Awaited<ReturnType<typeof startDeep>>|undefined;
    setMessage('');
    setBusy(true);
    try{
      if(result.deep!=null){
        const bytes=await deepStore('read');
        signal.throwIfAborted();
        if(!(bytes instanceof ArrayBuffer))throw Error();
        engine=await startDeep(bytes,signal);
      }
      if(result.standard!=null&&!model)throw Error();
      const score=async(input:string)=>{
        signal.throwIfAborted();
        const neural=await engine?.analyze(input,()=>{});
        signal.throwIfAborted();
        const row=measure(input,kind,result.standard!=null?model:undefined,neural,result.enhanced);
        if(!row)throw Error();
        return displayScore(row.value);
      };
      const after=await score(copy);
      const comparison=displayScore(result.value)+' → '+after;
      if(omit){
        setMessage('Without '+unit+' '+number+' · Full passage '+comparison+'. Length and context also change.');
      }else if(!paragraph){
        setMessage('With your edit · Full passage '+comparison+'.');
      }else if(parts.length===1){
        setMessage('Paragraph '+number+' · '+comparison);
      }else{
        const original=text.slice(current.start,current.start+current.text.length);
        const local=eligibleProse(original)&&eligibleProse(draft.trim())
          ?'Paragraph '+number+' alone · '+await score(original)+' → '+await score(draft.trim())
          :'A separate comparison needs at least 80 words of eligible prose in both versions.';
        setMessage(local+'\nFull passage · '+comparison);
      }
    }catch{
      if(!signal.aborted)setMessage('Could not recheck this copy. Verify that the original model is still installed.');
    }finally{
      engine?.close();
      if(!signal.aborted)setBusy(false);
    }
  };
  return <div ref={form} className="space-y-2 border-t border-teal-200 pt-2">
    <div className="flex justify-between gap-2">
      <b>Test a copy</b>
      <button type="button" className={link} onClick={close}>{busy?'Cancel test':'Close test'}</button>
    </div>
    <p>Your paper stays unchanged. Closing discards drafts.</p>
    {parts.length>1&&<select aria-label={paragraph?'Paragraph to test':'Sentence to test'} disabled={busy} value={index} className="w-full rounded border p-1 bg-white"
      onChange={e=>{setIndex(Number(e.target.value));setMessage('');}}>
      {parts.map((s,i)=><option key={s.start} value={i}>{paragraph?'Paragraph '+(firstParagraph+i):'Sentence '+(i+1)} · {s.text.slice(0,50)}</option>)}
    </select>}
    {paragraph?<details><summary className="cursor-pointer font-semibold">Original paragraph {number} · {tokenCount(current.text)} words</summary>
      <p>{current.text}</p></details>:<p><b>Original</b> · {current.text}</p>}
    {paragraph&&<div className="flex flex-wrap items-center justify-between gap-2">
      <b>Trial paragraph · {tokenCount(draft)} words</b>
      {draft!==current.text?<button className={link} type="button" disabled={busy} onClick={()=>update(current.text)}>Reset paragraph</button>
        :suggestion!==current.text&&<button className={link} type="button" disabled={busy} onClick={()=>update(suggestion)}>Try suggested edits</button>}
    </div>}
    <textarea aria-label={'Trial '+unit} className="block w-full rounded border border-slate-300 bg-white p-2 text-xs leading-relaxed [field-sizing:content] min-h-24 max-h-80" rows={paragraph?10:4}
      disabled={busy} value={draft} onChange={e=>update(e.target.value)}/>
    {incomplete&&<p>Fill in the brackets with verified details.</p>}
    <div className="flex flex-wrap gap-2 items-center">
      <button type="button" className="rounded bg-teal-900 px-2 py-1 text-white font-semibold disabled:opacity-50"
        disabled={busy||incomplete||!draft.trim()||draft.trim()===current.text} onClick={()=>test(false)}>Check my edit</button>
      {parts.length>1&&<button type="button" className={link} disabled={busy} onClick={()=>test(true)}>Test without this {unit}</button>}
    </div>
    <p aria-live="polite" className="whitespace-pre-line rounded bg-slate-100 p-2 text-xs font-medium empty:hidden">{busy?'Rechecking the copy…':message}</p>
  </div>;
}

export function RevisionGuide({finding,strict,show,text,model}:Props){
  const {result:r,highlights=[],revisions=[],probe}=finding;
  const [trial,setTrial]=useState<Target>();
  if(!r)return <p className="mt-1 text-[11px]">{skippedAdvice(finding.skippedWords)}</p>;
  const high=r.value>=75;
  const reason=scoreReason(r);
  const groups=groupComparison(r,highlights,strict);
  const lowered=probe&&probeLowered(r,probe);
  if(!text&&!high&&!revisions.length)return null;
  const initial=lowered?probe.sentence:revisions[0]?.sentence??1;
  return <div className="mt-2 space-y-2 text-[11px] leading-relaxed text-slate-800 break-words">
    {high&&(reason||groups||probe)&&<div className="border-l-2 border-orange-300 pl-2 space-y-1">
      {reason&&<p>{reason}</p>}
      {groups&&<p>{groups}</p>}
      {probe&&<div className="border-t border-orange-200 pt-1.5">
        <p>{probeSummary(r,probe)}</p>
        {lowered&&<><p className="font-medium">“{probe.snippet}”</p>
          <p>Omission changes length and context too.</p>
          {show&&probe.ranges&&<button type="button" className={link} onClick={()=>show(probe.ranges!)}>
            Show sentence {probe.sentence} in paper
          </button>}</>}
      </div>}
    </div>}
    {(revisions.length>0||text)&&<div className="space-y-2">
      {text&&trial==null&&<div className="flex flex-wrap gap-3 items-center">
        <button type="button" className="rounded bg-teal-900 px-2.5 py-1.5 font-semibold text-white"
          onClick={()=>setTrial('paragraph')}>Test a paragraph</button>
        <button type="button" className={link} onClick={()=>setTrial(initial)}>
          {lowered?'Test sentence '+initial:'Test a sentence'}
        </button>
      </div>}
      {text&&trial!=null&&<CopyTrial key={trial} text={text} model={model} result={r} kind={finding.kind}
        initial={trial} edits={revisions} pdf={finding.page!=null} firstParagraph={finding.paragraph??1} close={()=>setTrial(undefined)}/>}
      {revisions.length>0&&<details open={high&&trial==null} className="rounded-md bg-teal-50/60 p-2">
        <summary className="cursor-pointer font-semibold text-teal-950">Clarity edits ({revisions.length})</summary>
        {revisions.map(hit=>{
          const {why,edit}=revisionText(hit);
          const group=highlights.find(h=>hit.start>=h.start&&hit.start<h.end);
          const original=hit.original??hit.phrase;
          const at=original.indexOf(hit.phrase);
          return <div key={hit.rule} className="mt-2 border-t border-teal-200 pt-2 space-y-1">
            <p className="font-semibold">Sentence {hit.sentence} · {why}</p>
            <p>{hit.example?'':original.slice(0,at)}<mark className="bg-amber-100 text-slate-950">{hit.phrase}</mark>{hit.example?'':original.slice(at+hit.phrase.length)}</p>
            {(!hit.example||promptsIn(hit.example,original).length>0)&&<p>{edit}</p>}
            {hit.example&&<p className="rounded bg-white p-2"><b>Try</b> · {hit.example}</p>}
            <div className="flex flex-wrap gap-3">
              {show&&<button type="button" className={link} onClick={()=>show(hit.ranges??group?.ranges??finding.ranges)}>Show in paper</button>}
              {text&&trial==null&&!(lowered&&initial===hit.sentence)&&<button type="button" className={link} onClick={()=>setTrial(hit.sentence)}>Test sentence {hit.sentence}</button>}
            </div>
          </div>;
        })}
      </details>}
    </div>}
  </div>;
}
