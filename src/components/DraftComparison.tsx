import React,{useMemo,useState} from 'react';
import {draftDetails,draftOverlap,draftPassages,draftTerms,tokenCount} from '../research/offline.mjs';
import {scoringSource} from '../research/sections';
import type {Review} from './ResearchResults';

// Treat PDF line-break hints and compact symbols exactly as the checker
// does, but always display the actual words from the two supplied copies.
function draft(original:string[],partial=false){
  const sources=original.map(scoringSource);
  const parts=sources.map(s=>s.text);
  return {original,sources,parts,partial,words:parts.reduce((n,t)=>n+tokenCount(t),0)};
}

// An archived editor check contains excerpts. Never fill in missing text
// with a later version of the manuscript.
function checkedText(report:Review,texts?:string[]){
  const parts=report.findings.map((f,i)=>f.result?(texts?.[i]??f.excerpt??''):'');
  return draft(parts,!texts&&!report.pdf);
}

function context(copy:ReturnType<typeof draft>,anchors:{unit:number;start:number;end:number}[]){
  const unit=anchors[0].unit,text=copy.original[unit],{offset}=copy.sources[unit];
  const hits=anchors.map(hit=>({start:offset(hit.start),end:offset(hit.end)}));
  const first=hits[0],last=hits[hits.length-1];
  return <span className="break-words">{first.start>42?'…':''}
    {hits.map((hit,i)=><React.Fragment key={hit.start}>
      {text.slice(i?hits[i-1].end:Math.max(0,first.start-42),hit.start)}
      <mark className="bg-amber-100">{text.slice(hit.start,hit.end)}</mark>
    </React.Fragment>)}
    {text.slice(last.end,last.end+42)}{last.end+42<text.length?'…':''}</span>;
}

// A change in percentage points is neither a percentage nor a bare value.
// Keep every subsequent offset fixed, including across PDF line breaks.
function withoutPoints(parts:string[]){
  return parts.map(text=>text.replace(
    /[+\-\u2212]?\b\d+(?:,\d{3})*(?:\.\d+)?(?=[\s\u2010\u2011-]*(?:%|per\s*cent(?:age)?)[\s\u2010\u2011-]*points?\b)/gi,
    value=>' '.repeat(value.length),
  ));
}

type Anchor=NonNullable<ReturnType<typeof draftDetails>>['examples'][number]['left'][number];

// The first comparison understands compact percentages only. Pad equivalent
// spellings to their original width and expand highlighted values on return.
function compactPercentages(parts:string[]){
  const ends=parts.map(()=>new Map<number,number>());
  const compact=parts.map((text,unit)=>text.replace(/(?<=\d)\s+(?:per\s*cent\b|%)/gi,(suffix,start)=>{
    ends[unit].set(start+1,start+suffix.length);
    return '%'.padEnd(suffix.length);
  }));
  const restore=(point:Anchor)=>({...point,end:ends[point.unit].get(point.end)??point.end});
  return {compact,restore};
}

export function compareMeasurements(before:string[],after:string[]){
  const left=compactPercentages(before),right=compactPercentages(after);
  const a=withoutPoints(left.compact),b=withoutPoints(right.compact);
  const masked=a.some((t,i)=>t!==left.compact[i])||b.some((t,i)=>t!==right.compact[i]);
  // Masking values must never manufacture a match by reducing the number
  // of distinct readings required from the shorter draft.
  const match=(!masked||draftDetails(left.compact,right.compact))&&draftDetails(a,b);
  if(match)return {...match,examples:match.examples.map(e=>({
    left:e.left.map(left.restore),right:e.right.map(right.restore),
  }))};
  // The fallback already understands percent spellings and returns their
  // original offsets. Apply the same exclusion to hyphenated point units.
  const terms=draftTerms(before,after);
  return masked&&terms?draftTerms(withoutPoints(before),withoutPoints(after)):terms;
}

export function DraftComparison({review,texts,previous}:{review:Review;texts?:string[];previous?:Review}){
  const [open,setOpen]=useState(false);
  const [pasted,setPasted]=useState('');
  const after=useMemo(()=>checkedText(review,texts),[review,texts]);
  const before=useMemo(()=>pasted?draft([pasted])
    :!open&&previous?checkedText(previous):undefined,[previous,pasted,open]);
  const inRange=before&&Math.min(before.words,after.words)>=500&&Math.max(before.words,after.words)<=20000;
  const overlap=useMemo(()=>inRange&&before?draftOverlap(before.parts,after.parts):undefined,[before,after,inRange]);
  const passages=useMemo(()=>inRange&&before?draftPassages(before.parts,after.parts):undefined,[before,after,inRange]);
  const details=useMemo(()=>{
    if(!inRange||!before||overlap||passages||before.partial||after.partial)return;
    return compareMeasurements(before.parts,after.parts);
  },[before,after,inRange,overlap,passages]);
  const mixedExamples=details?.examples.some(({left})=>left.length===1);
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
      <p className="font-semibold">{pasted?'Pasted draft':'Selected baseline'} · {details?'Shared numbers and wording':'Shared wording'}</p>
      {(before.partial||after.partial)&&<p>Only saved excerpts are available for older editor reports.</p>}
      {!inRange?<p>Comparison needs 500 to 20,000 words on each side. Available words · {before.words} and {after.words}.</p>
        :!overlap&&!passages&&!details?<p>No consistent match was found. A rewrite can change the wording, details and order.</p>
        :<>
          {details&&<>
            <p>The shorter draft shares {details.supported} distinct numbers with the earlier draft. Each appears near at least one matching word. {mixedExamples&&'Other terms also appear in similar parts of both drafts. '}Both drafts could cite the same sources.</p>
            <details>
              <summary className="cursor-pointer font-semibold text-blue-950">{mixedExamples?'Compare terms and numbers in context':'Compare numbers in context'}</summary>
              <p>Check whether the highlighted details refer to the same groups, units and claims.</p>
              {details.examples.map(({left,right},i)=><div key={i} className="border-t mt-2 pt-2 space-y-1.5">
                <p className="font-semibold">Example {i+1}{mixedExamples&&(left.length===1?' · Wording':' · Number and wording')}</p>
                <p><b>Earlier draft</b><br/>{context(before,left)}</p>
                <p><b>Shorter draft</b><br/>{context(after,right)}</p>
              </div>)}
            </details>
          </>}
          {overlap&&<p>{overlap.ordered} of {overlap.shared} shared terms appear in the same order, with matches in all three parts. Each term occurs once per version.</p>}
          {overlap?.aligned&&<p>Of those, {overlap.aligned} also appear at similar positions relative to the length of each draft.</p>}
          {passages&&<p>Three passages share sequences of distinctive words. The passages can appear in different positions. If the earlier draft came from AI, compare the claims and sources around the highlighted words.</p>}
          <p>This can show a connection between drafts. It cannot tell who wrote them or whether AI was used. The scores stay the same.</p>
          {passages&&<details>
            <summary className="cursor-pointer font-semibold text-blue-950">Compare matching passages</summary>
            {passages.map((hits,i)=><div key={i} className="border-t mt-2 pt-2 space-y-1.5">
              <p className="font-semibold">Match {i+1} · {hits.length} terms in the same order</p>
              <p><b>Baseline · word {hits[0].left.position}</b><br/>{context(before,hits.map(h=>h.left))}</p>
              <p><b>Displayed · word {hits[0].right.position}</b><br/>{context(after,hits.map(h=>h.right))}</p>
            </div>)}
          </details>}
          {overlap&&<details>
            <summary className="cursor-pointer font-semibold text-blue-950">Compare wording in context</summary>
            {overlap.examples.map(({left,right},i)=><div key={i} className="border-t mt-2 pt-1 space-y-1">
              <p className="font-semibold">{['First third','Middle third','Last third'][i]}</p>
              <p><b>Baseline</b> · {context(before,[left])}</p>
              <p><b>Displayed</b> · {context(after,[right])}</p>
            </div>)}
          </details>}
        </>}
    </div>}
  </section>;
}
