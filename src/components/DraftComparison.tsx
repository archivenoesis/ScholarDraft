import React,{useMemo,useState} from 'react';
import {draftOverlap,tokenCount} from '../research/offline.mjs';
import type {Review} from './ResearchResults';

// An archived editor check contains excerpts. Never fill in missing text
// with a later version of the manuscript.
function checkedText(report:Review,texts?:string[]){
  const parts=report.findings.map((f,i)=>f.result?(texts?.[i]??f.excerpt??''):'');
  return {parts,partial:!texts&&!report.pdf,words:parts.reduce((n,t)=>n+tokenCount(t),0)};
}

function context(parts:string[],hit:{unit:number;start:number;end:number}){
  const text=parts[hit.unit];
  return <span className="break-words">{hit.start>42?'…':''}{text.slice(Math.max(0,hit.start-42),hit.start)}
    <mark className="bg-amber-100">{text.slice(hit.start,hit.end)}</mark>
    {text.slice(hit.end,hit.end+42)}{hit.end+42<text.length?'…':''}</span>;
}

export function DraftComparison({review,texts,previous}:{review:Review;texts?:string[];previous?:Review}){
  const [open,setOpen]=useState(false);
  const [pasted,setPasted]=useState('');
  const after=useMemo(()=>checkedText(review,texts),[review,texts]);
  const before=useMemo(()=>pasted?{parts:[pasted],partial:false,words:tokenCount(pasted)}
    :!open&&previous?checkedText(previous):undefined,[previous,pasted,open]);
  const inRange=before&&Math.min(before.words,after.words)>=500&&Math.max(before.words,after.words)<=20000;
  const overlap=useMemo(()=>inRange&&before?draftOverlap(before.parts,after.parts):undefined,[before,after,inRange]);
  return <section aria-label="Draft comparison" className="mt-2 border-t pt-2 space-y-2 text-[11px] leading-relaxed">
    <button type="button" className="font-semibold text-blue-900 underline" aria-expanded={open}
      onClick={()=>{setPasted('');setOpen(!open);}}>{open?'Close draft comparison':'Compare with an earlier draft'}</button>
    {open&&<form className="space-y-1.5" onSubmit={e=>{
      e.preventDefault();
      setPasted(String(new FormData(e.currentTarget).get('draft')??'').trim());
    }}>
      <p>Paste the earlier version to compare it with the checked text. It stays on this device and is excluded from history and exports.</p>
      <textarea name="draft" aria-label="Earlier draft" required spellCheck={false} autoComplete="off"
        className="block w-full rounded border border-slate-300 p-2" rows={5}
        placeholder="500 to 20,000 words per version" onChange={()=>setPasted('')}/>
      <button type="submit" className="rounded bg-blue-950 px-2 py-1.5 font-semibold text-white">Compare drafts</button>
    </form>}
    {before&&<div role="note" className="space-y-1.5">
      <p className="font-semibold">{pasted?'Pasted draft':'Selected baseline'} · Shared wording</p>
      {(before.partial||after.partial)&&<p>Only saved excerpts are available for older editor reports.</p>}
      {!inRange?<p>Comparison needs 500 to 20,000 words on each side. Available words · {before.words} and {after.words}.</p>
        :!overlap?<p>No consistent word sequence was found across all three parts. A rewrite can change the wording and order.</p>
        :<>
          <p>{overlap.ordered} of {overlap.shared} shared terms appear in the same order, with matches in all three parts. Each term occurs once per version.</p>
          <p>This can show a connection between drafts. It cannot tell who wrote them or whether AI was used. The scores stay the same.</p>
          <details>
            <summary className="cursor-pointer font-semibold text-blue-950">Compare wording in context</summary>
            {overlap.examples.map(({left,right},i)=><div key={i} className="border-t mt-2 pt-1 space-y-1">
              <p className="font-semibold">{['First third','Middle third','Last third'][i]}</p>
              <p><b>Baseline</b> · {context(before.parts,left)}</p>
              <p><b>Displayed</b> · {context(after.parts,right)}</p>
            </div>)}
          </details>
        </>}
    </div>}
  </section>;
}
