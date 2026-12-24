import {passageDecision} from '../research/offline.mjs';
import {paperMatchNote,paperMatchSummary} from '../research/scoreGuide';
import {reviewInContext, type PaperContext} from '../research/offline.mjs';
import React, {useEffect, useState} from 'react';
import type {Editor} from '@tiptap/core';
import {ArrowUpRight, Download, FileDown, Highlighter} from 'lucide-react';
import {unparse} from 'papaparse';
import spec from '../research/deep-manifest.json';
import type {Section} from '../research/sections';
import type {PdfExclusions} from '../research/pdfText';
import {deepVersion,displayScore,patternOf,signalFor,summarize, type Mode, type Measurement} from '../research/offline.mjs';
import {researchMarks as marks} from '../extensions/ResearchHighlights';
import {Decoration,DecorationSet} from '@tiptap/pm/view';
import {patterns,reviewBand} from '../research/offline.mjs';
import {saveCheckReport} from '../research/reportPdf';
import {reviewedBand,styleSummary,styleNote,conflictNote,isolatedSection,isolatedNote} from '../research/styleSummary';
import {comparisonVersion} from '../research/offline.mjs';
import {paperShare,type DocumentScore} from '../research/offline.mjs';

import {highlightClass,highlightTitle,localFlags,scoreReason,type Highlight} from '../research/passageHighlights';

import type {Probe,Revision} from '../research/revisionAdvice';
import {CopyTrial,RevisionGuide} from './RevisionGuide';
import {SentenceHighlights} from './SentenceHighlights';
import {impactColor,impactLabel,withPaperExamples,type Impact} from '../research/sentenceImpact';
import type {TrialEdit} from '../research/applyTrial';
import {explainThirds,reasonText,thirdName,trialNote,rewriteSummary,rewriteNote,type PaperEvidence,type RewriteEvidence} from '../research/paperEvidence';
import {DraftComparison} from './DraftComparison';
import {technicalSummary,technicalNote,type TechnicalEvidence} from '../research/paperEvidence';
import type {Model} from '../research/offline.mjs';

function markSections(editor:Editor,rows:{ranges:Section['ranges'];result:Measurement|null;highlights?:Highlight[]}[],focus?:Section['ranges'],strict=false,phrase=false,impacts?:Impact[][]) {
  if(editor.isDestroyed)return;
  const {doc,tr}=editor.state;
  const decorations:Decoration[]=[];
  if(impacts)for(const hits of impacts)for(const hit of hits){
    for(const {from,to} of hit.ranges??[]){
      if(from>=to||to>doc.content.size)continue;
      decorations.push(Decoration.inline(from,to,{class:'research-impact',style:'--sentence-color:'+impactColor(hit)+(hit.source==='paper'?';text-decoration:underline':''),title:impactLabel(hit)}));
    }
  }
  if(phrase&&focus)for(const {from,to} of focus){
    if(from<to&&to<=doc.content.size)decorations.push(Decoration.inline(from,to,{class:'research-focus research-edit'}));
  }
  for(const {result,ranges,highlights} of rows){
    if(!result&&ranges!==focus)continue;
    const parts=highlights?.length?highlights.map(h=>({ranges:h.ranges,reading:strict?h.strict:h.normal})):[{ranges,reading:result&&{...result,reason:scoreReason(result)}}];
    for(const part of parts){
      const attrs={
        class:[part.reading?highlightClass(part.reading):'',ranges===focus||part.ranges===focus?'research-focus':''].join(' ').trim(),
        title:part.reading?highlightTitle(part.reading):'Skipped',
      };
      for(const {from,to,block} of part.ranges){
        if(from>=to||to>doc.content.size)continue;
        decorations.push(block?Decoration.node(from,to,attrs):Decoration.inline(from,to,attrs));
      }
    }
  }
  const next=DecorationSet.create(doc,decorations);
  if(marks.getState(editor.state)===next)return;
  editor.view.dispatch(tr.setMeta(marks,next).setMeta('addToHistory',false));
}
export type Finding = Omit<Section,'text'> & PaperContext & {result:Measurement|null; isolated?:boolean;reason?:string; skippedWords?:number; excerpt?:string; highlights?:Highlight[]; revisions?:Revision[];probe?:Probe;technical?:TechnicalEvidence};

function Excerpt({excerpt,result,highlights,strict}:Pick<Finding,'excerpt'|'result'|'highlights'>&{strict:boolean}){
  if(!excerpt||!result)return excerpt;
  if(!highlights?.length)return <span className={highlightClass(result)} title={highlightTitle({...result,reason:scoreReason(result)})}>{excerpt}</span>;
  return <>{highlights.map((h,i)=>{
    const reading=strict?h.strict:h.normal;
    const gap=excerpt.slice(highlights[i-1]?.end??0,h.start);
    return <React.Fragment key={h.start}>{gap}<span className={highlightClass(reading)} title={highlightTitle(reading)}>{excerpt.slice(h.start,h.end)}</span></React.Fragment>;
  })}{excerpt.slice(highlights.at(-1)!.end)}</>;
}
export type Review = {selected:boolean;sectionOnly?:boolean; pdf:boolean; pdfPages?:number; emptyPages?:number; excluded?:PdfExclusions; paragraphs:boolean; findings:Finding[]; words:number; mode:Mode; standardVersion?:string; checkedAt:string;paper?:DocumentScore;evidence?:PaperEvidence;rewrite?:RewriteEvidence};

// Apply the same review setting to both sides of a comparison without
// changing the saved measurements or requiring the original manuscript.
function reviewedFindings(review:Review,strict:boolean){
  const findings=review.findings.map(row=>{
    if(!row.result)return row;
    const result=passageDecision(row.kind,row.result,strict);
    const signal=reviewBand(result.signal,result.comparison,strict,result.beforeAgreement,result.extra?.prior);
    return result===row.result&&signal===result.signal?row:{...row,result:{...result,signal}};
  });
  if(!review.selected&&!review.sectionOnly&&!review.paragraphs){
    const held=isolatedSection(findings.flatMap(f=>f.result?[f.result]:[]),review.paper);
    if(held){
      const i=findings.findIndex(f=>f.result===held);
      findings[i]={...findings[i],isolated:true,result:{...held,signal:'uncertain'}};
    }
  }
  return findings;
}

function PatternComparison({result}:{result:Measurement}){
  const match=patternOf(result);
  const {label}=styleSummary(result.value,[result]);
  const {family}=result.comparison;
  return <div className="mt-2 rounded-md bg-slate-50 px-2 py-1.5 text-[11px]">
    <h5 className="font-medium text-slate-500">Writing patterns · Experimental</h5>
    <p className="font-semibold text-slate-900">{label||(match?patterns[match]:'No clear match')}</p>
    {label&&match&&<p>Closest pattern · {patterns[match]}</p>}
    {match==='combined'&&<p>The combined check found a strong match but could not distinguish the two styles.</p>}
    {family&&<p className="mt-1">Closest abstract examples · <strong>{family}</strong>. Other models can write similarly.</p>}
    {match==='rewritten'&&<p>Unedited AI drafts and ordinary human revisions can also match this pattern.</p>}
    {match==='edited'&&<p>Similar to human text polished by AI. Editing history cannot be recovered from wording alone.</p>}
    {match==='ambiguous'&&<p>Several comparisons were strong. There is no clear distinction.</p>}
  </div>;
}
const labels = {
  higher: ['Higher signal','bg-orange-100 text-orange-950'],
  uncertain: ['Uncertain','bg-violet-100 text-violet-900'],
  lower: ['Lower signal','bg-emerald-100 text-emerald-950'],
  skipped: ['Skipped','bg-slate-100 text-slate-500'],
};
const percent=(x:number)=>x.toFixed(1)+'%';
const signed=(n:number)=>(n>0?'+':'')+n.toFixed(1);
const mixedEvidence=(r:Measurement)=>r.signal==='uncertain'&&signalFor(r.value)==='lower'&&!r.extra?.conflict;

// Only export fixed labels, model versions and measurements. Section titles,
// evidence, filenames and repeated phrases can all contain manuscript text.
function exportScores(review:Review, summary:ReturnType<typeof summarize>,strict:boolean) {
  const {mode,selected,findings,standardVersion}=review;
  const measurements=findings.flatMap(f=>f.result?[f.result]:[]);
  const style=styleSummary(summary.score,measurements,review.paper);
  const overall=reviewedBand(summary.score,measurements,review.paper,!!review.rewrite,findings.some(f=>f.technical));
  const rows=findings.map(({kind,result,paragraph,endParagraph,page,withoutSection,spanMatch,technical},index)=>({
    Scope:review.sectionOnly?'Section':review.pdf?'PDF':selected?'Selection':'Paper',
    Unit:endParagraph?'Paragraph group':review.paragraphs?'Paragraph':'Section',
    Paragraph:paragraph??'',
    'Last paragraph':endParagraph??paragraph??'',
    'Start page':page??'',
    ...Object.fromEntries(Object.entries(review.excluded??{}).map(([name,n])=>['PDF words filtered from '+name,n])),
    'Comparison version':comparisonVersion,
    'Writing pattern comparison':result&&patternOf(result)?patterns[patternOf(result)!]:'',
    'Wording groups':result?.parts??'',
    'Draft comparison (0-100)':result?.pattern==null?'':displayScore(result.pattern),
    'Joint draft score (0-100)':result?.agreement==null?'':displayScore(result.agreement),
    'Score before joint draft check':result?.beforeAgreement==null?'':displayScore(result.beforeAgreement),
    'Draft comparison used':result?.pattern==null?'':result.supplemental?'Generated and rewritten combined':'Distinct writing pattern',
    'Standard before comparison':result?.baseStandard==null?'':displayScore(result.baseStandard),
    'Deep before comparison':result?.baseDeep==null?'':displayScore(result.baseDeep),
    'Closest abstract examples':result?.comparison.family??'',
    'Stricter flags':strict?'Yes':'No',
    Mode:mode,
    'Standard version':standardVersion??'',
    'Deep version':mode==='standard'?'':spec.version,
    'Deep scoring version':mode==='standard'?'':deepVersion,
    'Deep neural weight (%)':result?.neuralWeight==null?'':Math.round(result.neuralWeight*100),
    'Section classifier share of wording (%)':result?.support?Math.round(result.support.share*100):'',
    'Combined Deep signal before wording check':result?.support?displayScore(result.support.joint):'',
    'Independent wording signal':result?.support?displayScore(result.support.wording):'',
    'Overall signal (0-100)':displayScore(summary.score),
    'Overall score range':overall.label,
    'Rewrite review (no score change)':review.rewrite?rewriteSummary(review.rewrite):'',
    'Rewrite review examples':review.rewrite?.examples.map(e=>'Passage '+(e.unit+1)+', paragraph '+e.paragraph+
      (e.sentence?', sentence '+e.sentence:'')).join(' | ')??'',
    'Passage score range':result?reviewedBand(result.value,[result]).label:'',
    'Isolated section review':findings[index].isolated?isolatedNote:'',
    'Overall interpretation at 75 or higher':style.label,
    'Passage interpretation at 75 or higher':result?styleSummary(result.value,[result]).label:'',
    'Flagged words without a style match (%)':style.unclassifiedShare.toFixed(1),
    'Paper without this section':withoutSection==null?'':displayScore(withoutSection),
    'Overlaps sustained draft pattern':spanMatch?'Yes':'',
    'Whole-paper signal (0-100)':review.paper?displayScore(review.paper.whole):'',
    'Enhanced paper match':review.paper?.enhancedPaper?.name??'',
    'Enhanced paper signal':review.paper?.enhancedPaper?displayScore(review.paper.enhancedPaper.points):'',
    'Paper comparison examples':review.evidence?.examples.filter(e=>e.unit===index).map(e=>
      [thirdName[e.third],e.page?'page '+e.page:'','paragraph '+e.paragraph,'sentence '+e.sentence,e.reason,'without '+displayScore(e.without)].filter(Boolean).join(' · ')).join(' | ')??'',
    'Overall before enhanced paper check':review.paper?.enhancedPaper?displayScore(review.paper.enhancedPaper.prior):'',
    'Whole-paper weight (%)':review.paper?100*paperShare:0,
    'Passage average (0-100)':displayScore(summary.passageMean),
    'Sections in whole-paper check':review.paper?.sections??'',
    'Sections with a draft match':review.paper?.regions?'':review.paper?.matches??'',
    'Parts compared within a single body':review.paper?.regions??'',
    'Parts with a draft match':review.paper?.regions?review.paper.matches:'',
    'Coverage (%)':summary.coverage.toFixed(1),
    'Checked words matching generated drafts (%)':summary.directShare.toFixed(1),
    'Checked words matching rewritten AI drafts (%)':summary.rewrittenShare.toFixed(1),
    'Checked words matching either style without a distinction (%)':summary.combinedShare.toFixed(1),
    'Checked words in flagged sections (%)':summary.flaggedShare.toFixed(1),
    'Section agreement (%)':mode==='hybrid'?summary.agreement.toFixed(1):'',
    'Unit number':index+1,
    Section:review.paragraphs?'':index+1,
    Type:kind,
    'Enhanced check':result?.enhanced?'Yes':'No',
    'Enhanced comparison':result?.extra?.name??'',
    'Signal before enhanced check':result?.extra?displayScore(result.extra.prior):'',
    'Score band':result?signalFor(result.value):'skipped',
    Band:result?.signal??'skipped',
    'Checked words':result?.words??0,
    'Separately flagged highlights':localFlags(findings[index].highlights,strict).length,
    'Technical review (no score change)':technical?technicalSummary(technical):'',
    'Section signal (0-100)':result?displayScore(result.value):'',
    'Standard (0-100)':result?.standard==null?'':displayScore(result.standard),
    'Deep (0-100)':result?.deep==null?'':displayScore(result.deep),
    Sentences:result?.style.sentences??'',
    ...Object.fromEntries((result?.style.metrics??[]).map(([name,x])=>[name+' (%)',x?.toFixed(1)??''])),
    Interpretation:'Similarity score only. Cannot establish authorship.',
  }));
  const fields=Array.from(new Set(rows.flatMap(row=>Object.keys(row))));
  const blob=new Blob([unparse({fields,data:rows})],{type:'text/csv;charset=utf-8'});
  const link=document.createElement('a');
  link.href=URL.createObjectURL(blob);
  link.download='scholardraft-'+mode+'-scores.csv';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),10000);
}

function WordingEffects({name,rows}:{name:string;rows:Measurement['influences']}) {
  return <div>
    <h5 className="font-semibold text-slate-900">Wording effects on {name}</h5>
    <p>Point change from including each term while holding the other inputs fixed. Effects can overlap.</p>
    {rows.length===0&&<p>No individual term shifted the score by 0.05 points.</p>}
    {rows.map(row=><div key={row.phrase} className="flex justify-between gap-2 mt-1">
      <span className="break-words min-w-0">“{row.phrase}”</span>
      <strong className={row.delta>0?'text-amber-800':'text-sky-800'}>{signed(row.delta)}</strong>
    </div>)}
  </div>;
}

function Details({result:r}:{result:Measurement}) {
  return <details className="mt-2 border-t border-slate-100 pt-1.5 text-[11px]">
    <summary className="cursor-pointer font-semibold text-blue-900">Why this score?</summary>
    <PatternComparison result={r}/>
    <div className="space-y-2.5 pt-2">
      {r.standard!=null && r.deep!=null && <p>Standard {displayScore(r.standard)} · Deep {displayScore(r.deep)}. Hybrid averages the two scores equally.</p>}
      {r.parts>1&&<p>Wording features were averaged across {r.parts} groups of sentences, weighted by word count. The writing comparison uses the whole passage.</p>}
      {r.pattern!=null&&<div className="rounded-md bg-slate-50 p-2">
        <h5 className="font-semibold text-slate-900">Draft comparison · {displayScore(r.pattern)} / 100</h5>
        {r.supplemental&&<p>The strongest match came from comparing the passage with generated and rewritten drafts together.</p>}
        <p>Before comparison · {[r.baseStandard!=null&&'Standard '+displayScore(r.baseStandard),r.baseDeep!=null&&'Deep '+displayScore(r.baseDeep)].filter(Boolean).join(' · ')}</p>
        <p>Each lower base score is averaged with this match. Wording and neural effects hold the draft checks fixed.</p>
        {r.agreement!=null&&<p><strong>Joint draft score · {displayScore(r.agreement)} / 100</strong>. Both draft checks found similar wording. Their joint score sets a minimum for each mode. Before this step the result was {displayScore(r.beforeAgreement!)}. Both checks use the same text and can be wrong together.</p>}
      </div>}
      {r.neuralWeight!=null && <div className="rounded-md bg-slate-50 p-2">
        <h5 className="font-semibold text-slate-900">Deep {deepVersion} · Scoring weights</h5>
        <div className="mt-1.5 flex h-1.5 overflow-hidden rounded-full bg-teal-600" aria-hidden="true">
          <div className="bg-blue-800" style={{width:percent(r.neuralWeight*100)}}/>
        </div>
        <div className="mt-1 flex justify-between font-semibold">
          <span className="text-blue-800">Neural {Math.round(r.neuralWeight*100)}%</span>
          <span className="text-teal-800">Wording {Math.round((1-r.neuralWeight)*100)}%</span>
        </div>
        <p className="mt-1">Deep combines the two signals before converting the result to points. Weights depend on the section type.</p>
        {r.support&&<div className="mt-2 pt-2 border-t border-slate-200">
          <h5 className="font-semibold text-slate-900">{r.support.kind==='body'?'Body text':'Conclusion'} check</h5>
          <dl className="my-1.5 grid grid-cols-2 gap-2">
            <div><dt>Combined</dt><dd className="text-sm font-semibold text-blue-950">{displayScore(r.support.joint)} / 100</dd></div>
            <div><dt>Wording alone</dt><dd className="text-sm font-semibold text-teal-800">{displayScore(r.support.wording)} / 100</dd></div>
          </dl>
          <p>A section-specific classifier supplies {Math.round(r.support.share*100)}% of the wording signal. Both checks must reach 75 for a high base Deep score.</p>
          {r.support.joint>=75&&r.support.wording<75&&<p className="mt-1 font-semibold text-violet-800">
            The base Deep score is uncertain because the wording check did not support the high combined score.
          </p>}
        </div>}
      </div>}
      {r.windows>0 && <div className="space-y-2">
        <h5 className="font-semibold text-slate-900">Strongest neural passages</h5>
        <p>Showing {r.evidence.length} of {r.windows} passages. Each score uses just that neural passage with the section’s wording score held fixed. The signed change shows its effect on the full Deep score.</p>
        {r.evidence.map((p,i)=><div key={i} className="p-2 bg-slate-50 rounded">
          <div className="flex justify-between text-blue-950 font-semibold">
            <span>{displayScore(p.points)} / 100</span>
            <span>{p.delta==null?'Only passage':signed(p.delta)+' pts'}</span>
          </div>
          {p.text.length>230?<details className="group break-words">
            <summary className="cursor-pointer">
              <span className="group-open:hidden">{p.text.slice(0,230)}…</span>
              <span className="hidden group-open:inline">Collapse passage</span>
            </summary>
            <p>{p.text}</p>
          </details>:<p className="break-words">{p.text}</p>}
        </div>)}
      </div>}
      {r.deep!=null && <WordingEffects name="Deep" rows={r.deepInfluences}/>}
      {r.standard!=null && <WordingEffects name="Standard" rows={r.influences}/>}
      <div>
        <h5 className="font-semibold text-slate-900">Writing patterns · {r.style.sentences} sentences</h5>
        <p>These describe the writing. They do not establish who wrote it. Expand a metric for its calculation.</p>
        {r.style.metrics.map(([name,value,note])=><details key={name} className="border-b border-slate-100 py-1">
          <summary className="cursor-pointer"><strong className="float-right text-slate-900">{value==null?'—':percent(value)}</strong>{name}</summary>
          <p className="text-slate-500">{value==null?'Too few examples to compare. ':''}{note}</p>
        </details>)}
      </div>
      {r.style.phrases.length>0&&<div><h5 className="font-semibold text-slate-900">Repeated phrases</h5>
        {r.style.phrases.map(([words,n])=><p className="break-words" key={words}>{n}× “{words}”</p>)}</div>}
    </div>
  </details>;
}

type EvidenceProps={review:Review;editor?:Editor;texts?:string[];onEvidence:(checkedAt:string,evidence:PaperEvidence)=>void};

// This optional diagnostic has its own lifetime. Leaving the report, editing
// the text or starting a new scan unmounts the button and stops the work.
function PaperMatchAction({review,texts,editor,onEvidence}:EvidenceProps){
  const job=React.useRef<AbortController|null>(null);
  const [running,setRunning]=useState(false);
  const [error,setError]=useState('');
  useEffect(()=>()=>job.current?.abort(),[]);
  const inspect=async()=>{
    const match=review.paper?.enhancedPaper;
    if(job.current||!match)return;
    const controller=new AbortController();
    const {signal}=controller;
    job.current=controller;
    setError('');
    setRunning(true);
    try{
      const doc=editor?.state.doc;
      // Let the pending state paint before the first full-paper comparison.
      await new Promise(resolve=>setTimeout(resolve,0));
      signal.throwIfAborted();
      const sections=review.findings.map((f,i)=>({...f,text:texts?.[i]??f.excerpt??''}));
      const result=await explainThirds(sections,review.findings.map(f=>!!f.result),review.pdf,match.points,signal,doc);
      if(signal.aborted||editor?.isDestroyed||editor?.state.doc!==doc)return;
      if(result)onEvidence(review.checkedAt,result);
      else setError('The saved text could not reproduce this match. Run a fresh check to try again.');
    }catch{
      if(!signal.aborted)setError('Could not compare these sentences. You can try again.');
    }finally{
      if(job.current===controller){job.current=null;if(!signal.aborted)setRunning(false);}
    }
  };
  const cancel=()=>{
    job.current?.abort();
    job.current=null;
    setRunning(false);
  };
  return <div className="space-y-1.5">
    {running?<div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-indigo-50 px-2 py-2">
      <span aria-live="polite">Checking which sentences affect the paper match…</span>
      <button type="button" className="font-semibold text-blue-900 underline" onClick={cancel}>Cancel analysis</button>
    </div>:<>
      <button type="button" className="rounded-md bg-blue-950 px-3 py-2 text-left font-semibold text-white hover:bg-blue-900" onClick={inspect}>
        Show which sentences affected the score
      </button>
      <p className="text-[11px] text-slate-600">This extra analysis can take time on long papers. Your score stays the same.</p>
    </>}
    {error&&<p role="alert" className="text-amber-900">{error}</p>}
  </div>;
}

export function ResearchResults({review,editor,history=[],archived=false,texts,model,applyTrial,onEvidence}:EvidenceProps & {history?:Review[];archived?:boolean;model?:Model;applyTrial?:(index:number,edit:TrialEdit)=>string|undefined}) {
  const [testing,setTesting]=useState<number>();
  const applyAt=(index:number)=>applyTrial?(edit:TrialEdit)=>applyTrial(index,edit):undefined;
  const [baseline,setBaseline]=useState('');
  const [passage,setPassage]=useState<number>();
  const enhanced=review.findings.some(f=>f.result?.enhanced);
  const candidates=history.filter(item=>item.checkedAt!==review.checkedAt&&item.mode===review.mode&&
    item.findings.some(f=>f.result?.enhanced)===enhanced&&item.pdf===review.pdf&&item.selected===review.selected&&!!item.sectionOnly===!!review.sectionOnly&&
    item.paragraphs===review.paragraphs&&item.standardVersion===review.standardVersion&&item.findings.some(f=>f.result));
  const previous=candidates.find(item=>item.checkedAt===baseline);
  const [mark,setMark]=useState(false);
  const [impacts,setImpacts]=useState<Impact[][]>();
  const [focus,setFocus]=useState<Section['ranges']>();
  const [higherOnly,setHigherOnly]=useState(false);
  const [strict,setStrict]=useState(false);
  const [pattern,setPattern]=useState('');
  const [includeText,setIncludeText]=useState(false);
  const [exporting,setExporting]=useState(false);
  const [exportError,setExportError]=useState('');
  const {mode,selected,pdf,paragraphs}=review;
  const unit=!paragraphs?'section':review.findings.some(f=>f.endParagraph)?'passage':'paragraph';
  const findings=React.useMemo(()=>reviewedFindings(review,strict),[review,strict]);
  const prior=React.useMemo(()=>previous&&summarize(
    reviewedFindings(previous,strict).flatMap(f=>f.result?[f.result]:[]),previous.words,previous.paper
  ),[previous,strict]);
  const rows=findings.flatMap(x=>x.result?[x.result]:[]);
  const summary=rows.length?summarize(rows,review.words,review.paper):null;
  const style=styleSummary(summary?.score??0,rows,review.paper);
  const technicalReview=findings.some(f=>f.technical);
  const overall=reviewedBand(summary?.score??0,rows,review.paper,!!review.rewrite,technicalReview);
  const exportReport=async()=>{
    setExportError('');
    setExporting(true);
    try{
      await saveCheckReport({...review,findings},strict,includeText);
    }catch{
      setExportError('Could not save the report. Try a smaller selection or choose a different save location.');
    }finally{
      setExporting(false);
    }
  };
  const mixed=rows.filter(mixedEvidence).length;
  const related=findings.filter(row=>reviewInContext(row,review.paper));
  const local=findings.flatMap((f,i)=>localFlags(f.highlights,strict).map(flag=>({...flag,f,i})));
  const filtered=pattern==='context'?related:findings.filter(({result})=>(!higherOnly||result?.signal==='higher')&&
    (!pattern||result&&(pattern==='mixed'?mixedEvidence(result):patternOf(result)===pattern)));
  const counts=Object.entries(patterns).map(([id,label])=>({
    id,label,n:rows.filter(r=>patternOf(r)===id).length,
  }));
  useEffect(()=>{
    if(!editor||archived||pdf||(!mark&&!focus&&!impacts))return;
    const phrase=focus&&(review.evidence?.examples.some(e=>e.ranges===focus)||review.rewrite?.examples.some(e=>e.ranges===focus)||findings.some(f=>f.technical?.ranges===focus||f.probe?.ranges===focus||f.revisions?.some(h=>h.ranges===focus)));
    const marked=mark?findings:findings.filter(f=>f.ranges===focus||f.highlights?.some(h=>h.ranges===focus));
    markSections(editor,marked,focus,strict,!!phrase,impacts&&texts?withPaperExamples(review,texts,impacts):impacts);
    if(focus && (phrase||findings.some(f=>f.highlights?.some(h=>h.ranges===focus))))
      editor.view.dom.querySelector('.research-focus')?.scrollIntoView({block:'center'});
    return ()=>markSections(editor,[]);
  },[editor,archived,mark,findings,pdf,focus,strict,review,texts,impacts]);
  const jump=(pos:number,ranges:Section['ranges'])=>{
    if(!editor||editor.isDestroyed)return;
    setFocus(focus===ranges?undefined:ranges);
    if(focus===ranges)return;
    const element=editor.view.nodeDOM(pos);
    if(!(element instanceof HTMLElement))return;
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    element.scrollIntoView({behavior:reduced?'instant':'smooth',block:'center'});
  };
  const matchNote=paperMatchNote(review.paper);
  const match=review.paper?.enhancedPaper;
  const evidence=review.evidence;
  // Archived editor reports only keep short excerpts. PDF reports retain
  // the complete checked passages and can still run the optional analysis.
  const canInspect=!!texts||pdf&&review.findings.every(f=>!f.result||!!f.excerpt);
  return <div className="space-y-2.5 tabular-nums">
    <div role="status" className="rounded-xl bg-blue-950 text-white p-3.5">
      <div className="flex justify-between items-center">
        <h4 className="font-semibold">{review.sectionOnly?'Section':pdf?'PDF':selected?'Selection':'Paper'} results</h4>
        <span className="text-blue-200 capitalize">{mode}</span>
      </div>
      {summary?<>
      <div className="mt-2 flex items-baseline gap-1">
        <strong className="text-[32px] tracking-tight leading-none">{displayScore(summary.score)}</strong>
        <span className="text-blue-200">/ 100</span>
        <span className="ml-auto text-xs font-medium">{overall.headline}</span>
      </div>
      <div className="my-2 rounded-full h-1.5 bg-white/20 overflow-hidden"><div className="h-full rounded-full bg-cyan-300" style={{width:summary.score+'%'}} /></div>
      <p className="text-xs">{summary.flagged} of {rows.length} {unit}{rows.length===1?'':'s'} flagged{summary.uncertain>0&&' · '+summary.uncertain+' uncertain'}{findings.length>rows.length&&' · '+(findings.length-rows.length)+' skipped'}</p>
      {local.length>0&&<details className="mt-1 text-xs">
        <summary className="cursor-pointer font-semibold text-amber-100">
          {local.length} shorter {local.length===1?'passage':'passages'} flagged separately
        </summary>
        <p className="mt-1 text-[11px] text-blue-100">These checks use smaller groups of sentences and don’t change the overall score.</p>
        <div className="max-h-60 overflow-auto">
          {local.map(({f,i,index,reading,highlight:h})=><div key={i+'-'+index} className="mt-2 border-t border-white/20 pt-1.5 break-words">
            <p className="font-medium">{f.title}{f.paragraph?' · ¶'+f.paragraph:''} · Highlight {index+1} · {displayScore(reading.value)}</p>
            {f.excerpt&&h.start<f.excerpt.length&&<p className="text-blue-100">“{f.excerpt.slice(h.start,Math.min(h.end,h.start+140)).trim()}…”</p>}
            {!pdf&&!archived&&<button type="button" className="underline" onClick={()=>setFocus(focus===h.ranges?undefined:h.ranges)}>Show in paper</button>}
          </div>)}
        </div>
      </details>}
      {review.rewrite&&summary.score<40?<p className="mt-1 text-amber-100">The score is low. Repeated {review.rewrite.regions?'sentence patterns':review.rewrite.phrases?'phrases':review.rewrite.sentences?'sentence openings':'paragraph openings'} warrant a closer look.</p>
        :technicalReview&&summary.score<40?<p className="mt-1 text-amber-100">The overall score is low. A stronger pattern within the text warrants a closer look.</p>
        :overall.held?<p className="mt-1 text-amber-100">{summary.score>=75
        ?'The score is high, but the evidence is too weak or conflicting to flag this result.'
        :'The score is low. Other writing checks disagree, so the result needs review.'}</p>
        :summary.score>=75&&!summary.flagged&&<p className="mt-1 text-amber-100">The paper scored high as a whole. No individual {unit} was flagged.</p>}
      <p className="mt-1 text-[11px] text-blue-100">{summary.words.toLocaleString()} of {review.words.toLocaleString()} words checked</p>
      {review.paper?.regions&&<p className="mt-1 text-[11px] text-blue-100">Whole-paper match across three parts of one body of text. See the score breakdown for details.</p>}
      {!review.paper&&!selected&&!review.sectionOnly&&!paragraphs&&rows.length<3&&summary.words>=500&&
        <p className="mt-1 text-[11px] text-blue-100">This score uses section results only. The standard whole-paper check needs at least three eligible sections.{!pdf&&!archived&&' If pasting removed your section headings, restore them and check again.'}</p>}
      <p className="mt-1 text-[11px] text-blue-100">{matchNote??'Scores measure similarity to AI writing. They cannot establish authorship.'}</p>
      <details className="mt-2 border-t border-white/20 pt-2 text-[11px]">
        <summary className="cursor-pointer font-semibold">Score breakdown</summary>
        <p className="my-2">{overall.label} · Enhanced check {enhanced?'on':'off'}</p>
        {style.label&&<p className="mb-2 font-semibold text-amber-100">{style.label}</p>}
      <dl className="text-[11px] grid grid-cols-2 gap-x-2 gap-y-1.5">
        {review.paper&&<>
          <div><dt className="text-blue-200">Base paper score · {100*paperShare}%</dt><dd className="font-semibold">{displayScore(review.paper.whole)}/100</dd></div>
          <div><dt className="text-blue-200">Passage average · {100*(1-paperShare)}%</dt><dd className="font-semibold">{displayScore(summary.passageMean)}/100</dd></div>
          {review.paper.enhancedPaper&&<div className="col-span-2 text-blue-50 border-t border-white/20 pt-2">
            <strong>Enhanced paper match · {review.paper.enhancedPaper.name}</strong>
            {review.paper.enhancedPaper.prior<summary.score ? <>
              <p className="font-semibold text-amber-100">Why the paper score rose · {displayScore(review.paper.enhancedPaper.prior)} → {displayScore(summary.score)}</p>
              <p>The combined text matched this pattern, setting a minimum of {displayScore(review.paper.enhancedPaper.points)} for each mode after weighting. Individual scores stayed the same.</p>
              {review.paper.enhancedPaper.span&&<p>Two overlapping 150-word samples matched.</p>}
              {!!evidence?.examples.length?<p>See the sentence examples below the score.</p>:matchNote&&!evidence?<p>See “Why the paper score rose” below for the optional sentence analysis.</p>:related.length?<p>Choose “Review paper match” to see the affected {unit}s.</p>:<p>This check did not isolate a specific sentence.</p>}
            </>:<p>The combined reading of {displayScore(review.paper.enhancedPaper.points)}/100 did not raise the weighted score.</p>}
          </div>}
          <div className="col-span-2 text-blue-100">{paperMatchSummary(review.paper)}</div>
        </>}
        {mode==='hybrid'&&<>
          <div><dt className="text-blue-200">Standard</dt><dd className="font-semibold">{displayScore(summary.standard)}/100</dd></div>
          <div><dt className="text-blue-200">Deep</dt><dd className="font-semibold">{displayScore(summary.deep)}/100</dd></div>
          <div className="col-span-2 flex justify-between"><dt className="text-blue-200">{unit[0].toUpperCase()+unit.slice(1)} agreement</dt><dd>{percent(summary.agreement)}</dd></div>
        </>}
        <div><dt className="text-blue-200">Prose coverage</dt><dd className="font-semibold">{percent(summary.coverage)}</dd></div>
        <div><dt className="text-blue-200">Flagged individually</dt><dd className="font-semibold">{percent(summary.flaggedShare)}</dd></div>
      </dl>
      <div className="mt-2 border-t border-white/20 pt-2 text-[11px]">
        <p className="font-semibold">Writing patterns by checked word count</p>
        <dl className="mt-1 space-y-1">
          <div className="flex justify-between"><dt>AI-generated style</dt><dd>{percent(summary.directShare)}</dd></div>
          <div className="flex justify-between"><dt>Paraphrased AI style</dt><dd>{percent(summary.rewrittenShare)}</dd></div>
          {summary.combinedShare>0&&<div className="flex justify-between"><dt>Generated or rewritten</dt><dd>{percent(summary.combinedShare)}</dd></div>}
          {style.unclassifiedShare>0&&<div className="flex justify-between"><dt>Flagged without a style match</dt><dd>{percent(style.unclassifiedShare)}</dd></div>}
        </dl>
        <p className="mt-1 text-blue-100">{styleNote}</p>
      </div>
      </details>
      </>:<p className="mt-2">No eligible {unit}s. Each needs at least 80 words of English prose.</p>}
    </div>
    {summary&&<>
      {technicalReview&&<section aria-label="Technical review" className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-3 space-y-2 text-xs leading-relaxed text-slate-800">
        <h4 className="font-semibold text-indigo-950">Technical passages to review</h4>
        <p>{technicalNote}</p>
        <div className="max-h-72 overflow-auto">
          {findings.map(({title,technical:t,excerpt},i)=>{
            if(!t)return null;
            const text=texts?.[i]??excerpt;
            return <div key={i} className="border-t border-indigo-200 py-2 space-y-1 break-words">
              <p className="font-semibold">{title}</p>
              <p className="text-[11px]">{technicalSummary(t)}</p>
              {text&&text.length>=t.end&&<details>
                <summary className="cursor-pointer font-semibold text-indigo-950">Read source passage</summary>
                <p className="mt-1 whitespace-pre-wrap">{text.slice(t.start,t.end)}</p>
              </details>}
              {!pdf&&!archived&&t.ranges&&<button type="button" className="font-semibold text-indigo-950 underline"
                aria-pressed={focus===t.ranges} onClick={()=>setFocus(focus===t.ranges?undefined:t.ranges)}>
                {focus===t.ranges?'Clear technical highlight':'Show technical passage in paper'}</button>}
            </div>;
          })}
        </div>
      </section>}
      {review.rewrite&&<section aria-label="Rewrite review" className="rounded-xl border border-violet-200 bg-violet-50/60 p-3 space-y-2 text-xs leading-relaxed text-slate-800">
        <h4 className="font-semibold text-violet-950">Review possible rewriting</h4>
        <p>{rewriteSummary(review.rewrite)}</p>
        <p className="text-[11px] text-slate-600">{rewriteNote}</p>
        {(review.rewrite.phrases||review.rewrite.regions)&&<p>If you have the original draft, use <b>Compare with an earlier draft</b> to check which wording survived the edits.</p>}
        {review.rewrite.examples.map(e=>{
          const finding=findings[e.unit];
          const text=texts?.[e.unit]??finding.excerpt;
          return <div key={e.unit+'-'+e.start} className="border-t border-violet-200 pt-1.5 break-words">
            <span className="text-[11px] font-semibold">{finding.title} · ¶{e.paragraph}{e.sentence?' · Sentence '+e.sentence:''}{e.page?' · p. '+e.page:''}</span>
            {text&&text.length>=e.end&&<p>{review.rewrite?.phrases&&e.start>0&&<>…{text.slice(Math.max(0,e.start-52),e.start)}</>}<mark className="bg-violet-200">{text.slice(e.start,e.end)}</mark>{text.slice(e.end,e.end+64).split('\n')[0]}…</p>}
            {!pdf&&!archived&&e.ranges&&<button type="button" className="text-[11px] font-semibold text-violet-950 underline"
              aria-pressed={focus===e.ranges} onClick={()=>setFocus(focus===e.ranges?undefined:e.ranges)}>
              {focus===e.ranges?(review.rewrite?.phrases?'Clear phrase highlight':'Clear opening highlight'):
                (review.rewrite?.phrases?'Show phrase in paper':'Show opening in paper')}</button>}
          </div>;
        })}
      </section>}
      {matchNote&&match&&<section aria-label="Paper match evidence" className="rounded-xl border border-indigo-200 p-3 space-y-2 text-xs leading-relaxed text-slate-800">
        <div className="flex flex-wrap justify-between items-baseline gap-1">
          <h4 className="text-sm font-semibold text-blue-950">Why the paper score rose</h4>
          <strong className="text-blue-950">{displayScore(match.prior)} → {displayScore(summary.score)}</strong>
        </div>
        <p>The order of common words and the way sentences are built resembled AI drafts across the paper. The wording comparison also found a match. Individual {unit} scores stayed the same.</p>
        {evidence?.tested?<p className="text-[11px]">Tested {evidence.tested} sentences. {trialNote}</p>:null}
        {!evidence?canInspect?<PaperMatchAction review={review} texts={texts} editor={editor} onEvidence={onEvidence}/>
          :<p>Run a fresh check to analyze the sentences in this paper.</p>
        :evidence.examples.length?evidence.examples.map(e=>{
          const finding=findings[e.unit],text=texts?.[e.unit];
          const source=text??finding.excerpt;
          const context=source&&source.slice(e.start,e.end)===e.quote?source:undefined;
          const start=context?Math.max(0,e.start-180):0;
          return <div key={e.third} className="border-t border-indigo-100 pt-2 space-y-1.5 break-words">
            <div className="font-semibold text-indigo-950">{thirdName[e.third]} · {finding.title}</div>
            <p className="text-[11px] text-slate-600">{e.page?'PDF p. '+e.page+' · ':''}Paragraph {e.paragraph} · Sentence {e.sentence} in this {unit}</p>
            <blockquote className="border-l-2 border-indigo-400 bg-indigo-50 px-2.5 py-2 text-slate-950">{e.quote}</blockquote>
            <p>{reasonText[e.reason]}</p>
            <p>Pattern score without this sentence <strong className="whitespace-nowrap">{displayScore(match.points)} → {displayScore(e.without)}</strong></p>
            {context&&<details>
              <summary className="cursor-pointer font-semibold text-blue-900">Read in context</summary>
              <p className="mt-1 whitespace-pre-wrap">{start>0?'…':''}{context.slice(start,e.start)}<mark>{e.quote}</mark>{context.slice(e.end,e.end+180)}{context.length>e.end+180?'…':''}</p>
            </details>}
            <div className="flex gap-3 flex-wrap">
              {!pdf&&!archived&&e.ranges&&<button type="button" className="font-semibold text-blue-900 underline" aria-pressed={focus===e.ranges}
                onClick={()=>setFocus(focus===e.ranges?undefined:e.ranges)}>{focus===e.ranges?'Clear highlight':'Show in paper'}</button>}
              {text&&testing!==e.third&&<button type="button" className="font-semibold text-teal-900 underline"
                onClick={()=>setTesting(e.third)}>Test this sentence</button>}
            </div>
            {text&&testing===e.third&&finding.result&&<CopyTrial text={text} model={model} result={finding.result} kind={finding.kind}
              initial={e.sentence} originalFirst edits={finding.revisions??[]} pdf={pdf} firstParagraph={finding.paragraph??1}
              apply={applyAt(e.unit)} close={()=>setTesting(undefined)}/>}
          </div>;
        }):<p>{evidence.tested?'The match spans the paper. No single sentence in the sample clearly reduced it when omitted.':'No eligible sentences were available for comparison.'}</p>}
      </section>}
      {texts&&model&&!archived&&<SentenceHighlights review={{...review,findings}} texts={texts} model={model} editor={editor}
        applyAt={applyAt} marking={!!impacts} showMarks={value=>{setMark(false);setFocus(undefined);setImpacts(value);}}/>}
      <section className="rounded-lg border p-3 space-y-2">
        <h4 className="font-semibold text-blue-950">Passage heatmap</h4>
        <div className="grid grid-cols-10 gap-1">
          {findings.map((f,i)=>{
            const band=f.result?.signal??'skipped';
            const label=(i+1)+' · '+f.title+' · '+labels[band][0];
            return <button type="button" key={i} title={label} aria-label={label} aria-pressed={passage===i}
              className={'rounded h-6 text-[10px] font-semibold aria-pressed:ring-2 ring-blue-950 '+(f.result?highlightClass(f.result):labels.skipped[1])}
              onClick={()=>{setPassage(i);if(!pdf&&!archived)jump(f.pos,f.ranges)}}>{i+1}</button>
          })}
        </div>
        <div className="space-y-1 text-[11px] text-slate-800">
          <div className="flex flex-wrap gap-1 font-medium">
            <span className="research-lower research-deep rounded px-1.5">Below 20</span>
            <span className="research-lower rounded px-1.5">20–&lt;40</span>
            <span className="research-uncertain rounded px-1.5">Uncertain</span>
            <span className="research-higher rounded px-1.5">75–&lt;90</span>
            <span className="research-higher research-deep rounded px-1.5">90–100</span>
          </div>
          <p>One tile per {unit}.{findings.length>rows.length&&' Gray means skipped.'}</p>
        </div>
        {passage!=null&&findings[passage]&&(()=>{
          const f=findings[passage],r=f.result;
          return <div className="bg-slate-50 p-2 break-words"><strong>{f.title} · {labels[r?.signal??'skipped'][0]}</strong>
            <p>{r?displayScore(r.value)+' / 100':f.reason}</p>
            {f.excerpt&&<p className="mt-2 whitespace-pre-wrap"><Excerpt {...f} strict={strict}/></p>}
          </div>
        })()}
        {candidates.length>0&&<label className="block font-semibold">Compare reports
          <select aria-label="Compare reports" className="mt-1 w-full border rounded p-1 font-normal" disabled={!candidates.length} value={previous?baseline:''} onChange={e=>setBaseline(e.target.value)}>
            <option value="">{candidates.length?'Choose a baseline':'No other matching reports'}</option>
            {candidates.map(r=><option key={r.checkedAt} value={r.checkedAt}>{new Date(r.checkedAt).toLocaleString()} · {r.words} words</option>)}
          </select>
        </label>}
        {prior&&<div className="text-[11px]">
          <p>Baseline → displayed report</p>
          <p className="font-semibold">AI signal {displayScore(prior.score)} → {displayScore(summary.score)} ({signed(summary.score-prior.score)})</p>
          <p>Words checked {prior.words} → {summary.words}</p>
          <p>Higher signal {prior.flagged} → {summary.flagged} · Uncertain {prior.uncertain} → {summary.uncertain}</p>
          {previous&&!paragraphs&&<details>
            <summary className="cursor-pointer font-semibold">Section scores</summary>
            {findings.map((f,i)=>{
              const matches=previous.findings.filter(p=>p.title===f.title);
              const unique=matches.length===1&&findings.filter(p=>p.title===f.title).length===1;
              return <div key={i} className="flex justify-between gap-1 border-t py-1">
                <span className="break-words min-w-0">{f.title}</span>
                <span className="shrink-0">{unique&&matches[0].result?displayScore(matches[0].result.value):'—'} → {f.result?displayScore(f.result.value):'—'}</span>
              </div>
            })}
            <p>Sections match by unique title. A dash means no unique match or no score.</p>
          </details>}
          <p>Both reports use {strict?'stricter':'default'} flags. The scores are unchanged.</p>
        </div>}
        {summary.words>=500&&<DraftComparison key={review.checkedAt+'-'+previous?.checkedAt} review={review} texts={texts} previous={previous}/>}
      </section>
      {related.length>0&&<button type="button" aria-pressed={pattern==='context'}
        className="w-full rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs font-semibold text-amber-950 aria-pressed:bg-amber-100"
        onClick={()=>{setPattern(pattern==='context'?'':'context');setHigherOnly(false);}}>
        {pattern==='context'?'Show all '+unit+'s':'Review paper match ('+related.length+' '+unit+(related.length===1?'':'s')+')'}
      </button>}
      <div className="flex items-center gap-2 text-[11px]">
        <label className="flex shrink-0 items-center gap-1.5 font-medium text-slate-900" title="Mark weakly supported high scores uncertain. Scores stay the same.">
          <input type="checkbox" checked={strict} onChange={e=>{setStrict(e.target.checked);setHigherOnly(false);}}/>Stricter flags
        </label>
        <select className="min-w-0 flex-1 rounded-md border border-slate-200 bg-white p-1.5 text-slate-800" aria-label="Compare writing patterns"
          value={pattern} onChange={e=>{setPattern(e.target.value);setHigherOnly(false);}}>
          <option value="">All {unit}s ({findings.length})</option>
          {related.length>0&&<option value="context">Paper match ({related.length})</option>}
          {mixed>0&&<option value="mixed">Mixed evidence ({mixed})</option>}
          {counts.map(({id,label,n})=><option key={id} value={id} disabled={!n}>{label} ({n})</option>)}
        </select>
      </div>
      {(!pdf&&!archived||summary.flagged>0)&&<div className="flex gap-1.5 items-center text-[11px]">
        {!pdf&&!archived&&<button type="button" aria-pressed={mark} onClick={()=>{setImpacts(undefined);setFocus(undefined);setMark(!mark);}}
          className="flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1.5 aria-pressed:bg-sky-100">
          <Highlighter size={12}/> Highlight {unit}s
        </button>}
        {summary.flagged>0&&<button type="button" aria-pressed={higherOnly} onClick={()=>{setPattern('');setHigherOnly(!higherOnly);}}
          className="rounded-md px-2 py-1.5 border border-slate-200 aria-pressed:bg-amber-100">Flagged only</button>}
      </div>}
      {(pattern||higherOnly)&&<p className="text-[11px]">Showing {filtered.length} of {findings.length}. Totals, highlights and exports include all {unit}s.</p>}
    </>}
    <div className="space-y-1.5 border-y border-slate-200 py-2 text-[11px]">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-semibold text-blue-900">
        <button type="button" disabled={exporting} onClick={exportReport}
          className="flex items-center gap-1 hover:underline disabled:opacity-60">
          <FileDown size={14}/>{exporting?'Preparing PDF…':'Export detailed PDF'}
        </button>
        {summary&&<button type="button" className="flex items-center gap-1 hover:underline"
          title="All scores and writing metrics, without manuscript text" onClick={()=>exportScores({...review,findings},summary,strict)}>
          <Download size={12}/> Export scores (.csv)
        </button>}
      </div>
      <label className="flex items-center gap-2 font-medium text-slate-900">
        <input type="checkbox" checked={includeText} disabled={exporting}
          onChange={event=>setIncludeText(event.target.checked)}/>Include headings and excerpts in PDF
      </label>
      {includeText&&<p className="text-amber-900">This PDF will contain manuscript text.</p>}
      {exportError&&<p role="alert" className="text-amber-900">{exportError}</p>}
    </div>
    {focus&&<button type="button" className="font-semibold text-blue-900" onClick={()=>setFocus(undefined)}>Clear passage highlight</button>}
    {filtered.map(finding=>{
      const {title,pos,ranges,result,reason:skipReason,paragraph,endParagraph,page,excerpt,highlights,withoutSection,spanMatch}=finding;
      const [label,tone]=labels[result?.signal??'skipped'];
      const reason=result&&scoreReason(result);
      const name=title+(paragraph?' · ¶'+paragraph:'')+(endParagraph?'–'+endParagraph:'');
      const included=[...new Set(ranges.map(r=>r.subsection).filter(Boolean))];
      return <div className="border border-slate-200 rounded-lg p-2.5" key={pos+'-'+paragraph}>
        <button type="button" disabled={pdf||archived} aria-pressed={pdf||archived?undefined:focus===ranges} aria-label={pdf||archived?undefined:'Jump to '+name} className="block w-full text-left space-y-1.5 group disabled:cursor-default" onClick={()=>jump(pos,ranges)}>
          <span className="flex gap-1 items-center text-slate-900 font-semibold">
            <span className={'break-words min-w-0 '+(pdf?'':'group-hover:underline')}>{name}</span>{!pdf&&!archived&&<ArrowUpRight size={12} className="shrink-0"/>}
            {result&&<span className="ml-auto whitespace-nowrap text-blue-950">{displayScore(result.value)}<span className="text-[10px] text-slate-500">/100</span></span>}
          </span>
          {included.length>0&&<span className="block break-words text-[11px]">Includes {included.join(' · ')}</span>}
          {endParagraph&&<span className="block text-[11px]">These paragraphs share one score.</span>}
          <span className="flex items-center gap-1.5 text-[11px]">
            <span className={'rounded px-1.5 py-0.5 font-medium '+tone}>{label}</span>
            {result?result.words+' words':skipReason}
            {page&&<span>· p. {page}</span>}
          </span>
        </button>
        <RevisionGuide finding={finding} strict={strict} model={model} text={texts?.[findings.indexOf(finding)]} apply={applyAt(findings.indexOf(finding))} show={pdf||archived?undefined:target=>{
          if(target===ranges)jump(pos,ranges);
          else setFocus(target);
        }}/>
        {highlights?.some(h=>(strict?h.strict:h.normal).value>=75)&&<details className="mt-2 text-[11px]">
          <summary className="cursor-pointer font-semibold text-blue-900">High-scoring highlights</summary>
          {highlights.map((h,i)=>{
          const reading=strict?h.strict:h.normal;
          const previous=highlights[i-1];
          const adjacent=previous&&(strict?previous.strict:previous.normal);
          const crossed=adjacent&&adjacent.value<40&&reading.value>=75;
          if(reading.value<75)return null;
          return <div key={h.start} className="mt-2 rounded-md bg-slate-50 p-2 text-[11px]">
            <strong className={'rounded px-1 '+highlightClass(reading)}>Highlight {i+1} · {displayScore(reading.value)}</strong>
            {crossed&&<p>Previous group · {displayScore(adjacent.value)}</p>}
            {reading.reason&&<p>{reading.reason}</p>}
            {!pdf&&!archived&&<button type="button" className="font-semibold text-blue-900 underline" aria-pressed={focus===h.ranges}
              onClick={()=>setFocus(focus===h.ranges?undefined:h.ranges)}>Show highlight {i+1}</button>}
            {(pdf||archived)&&excerpt&&h.start<excerpt.length&&<p className="break-words">“{excerpt.slice(h.start,Math.min(h.start+90,h.end))}…”</p>}
          </div>;
          })}
        </details>}
        {result&&review.paper&&(spanMatch||withoutSection!=null)&&<div className="mt-2 text-[11px] text-slate-700">
          {spanMatch&&<p className="font-medium text-amber-900">This {unit} overlaps the matching stretch of text.</p>}
          {withoutSection!=null&&<p>Without this section, the paper scores <strong>{displayScore(withoutSection)}/100</strong>{review.paper.score>=75&&withoutSection<75?', below the high threshold.':'.'}</p>}
        </div>}
        {(pdf||archived)&&excerpt&&<details className="mt-1.5 text-[11px]">
          <summary className="cursor-pointer text-blue-900 font-semibold">Read {pdf?'PDF':'saved'} {unit}</summary>
          <p className="whitespace-pre-wrap break-words max-h-44 overflow-auto mt-1"><Excerpt {...{excerpt,result,highlights,strict}}/></p>
        </details>}
        {result?.extra?.conflict&&<p className="mt-2 rounded bg-violet-50 p-2 text-[11px]">{result.extra.name}. {conflictNote}</p>}
        {result?.extra&&!result.extra.conflict&&!reason&&result.extra.prior<result.value&&<p className="mt-2 rounded bg-slate-50 p-2 text-[11px]">
          <strong>Enhanced match · {result.extra.name}</strong><br/>
          Previous score · {displayScore(result.extra.prior)}/100
          {result.extra.priorConflict&&' Other comparisons disagreed. Stricter review marks this passage uncertain.'}
        </p>}
        {finding.isolated&&<p className="text-[11px] text-violet-900">{isolatedNote}</p>}
        {strict&&result?.extra&&result.value>=75&&result.extra.prior<75&&<p className="text-[11px]">Uncertain under stricter flags · below 75 without the enhanced check</p>}
        {strict&&result&&result.value>=75&&!result.comparison.support&&!(result.extra&&result.extra.prior<75)&&<p className="text-[11px]">Stricter flags · weak supporting patterns</p>}
        {strict&&result&&result.value>=75&&!(result.extra&&result.extra.prior<75)&&result.beforeAgreement!=null&&result.beforeAgreement<75&&<p className="text-[11px]">Stricter flags · below 75 without the joint draft check</p>}
        {result&&mixedEvidence(result)&&<p className="mt-2 text-[11px] text-violet-900">
          <strong>Mixed evidence.</strong> The score is low, but the wording closely resembles {result.comparison.match==='direct'?'generated drafts':'rewritten AI drafts'}. This passage is marked uncertain.
        </p>}
        {result&&<Details result={result}/>}
      </div>;
    })}
  </div>;
}
