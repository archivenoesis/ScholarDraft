import {passageDecision} from '../research/offline.mjs';
import {scoreBand,signalNote} from '../research/scoreGuide';
import {reviewInContext, type PaperContext} from '../research/offline.mjs';
import React, {useEffect, useState} from 'react';
import type {Editor} from '@tiptap/core';
import {ArrowUpRight, Download, FileDown, Highlighter} from 'lucide-react';
import {unparse} from 'papaparse';
import spec from '../research/deep-manifest.json';
import type {Section} from '../research/sections';
import type {PdfExclusions} from '../research/pdfText';
import {deepVersion,displayScore,patternOf,signalFor,summarize, type Mode, type Measurement} from '../research/offline.mjs';
import {markSections} from '../extensions/ResearchHighlights';
import {patterns,reviewBand} from '../research/offline.mjs';
import {saveCheckReport} from '../research/reportPdf';
import {styleSummary,styleNote,conflictNote} from '../research/styleSummary';
import {comparisonVersion} from '../research/offline.mjs';
import {paperShare,type DocumentScore} from '../research/offline.mjs';

export type Finding = Omit<Section,'text'> & PaperContext & {result:Measurement|null; reason?:string; skippedWords?:number; excerpt?:string};
export type Review = {selected:boolean;sectionOnly?:boolean; pdf:boolean; pdfPages?:number; emptyPages?:number; excluded?:PdfExclusions; paragraphs:boolean; findings:Finding[]; words:number; mode:Mode; standardVersion?:string; checkedAt:string;paper?:DocumentScore};

function PatternComparison({result}:{result:Measurement}){
  const match=patternOf(result);
  const {label}=styleSummary(result.value,[result]);
  const {family}=result.comparison;
  return <div className="mt-2 rounded-md bg-slate-50 px-2 py-1.5 text-[11px]">
    <h5 className="font-medium text-slate-500">Writing patterns · Experimental</h5>
    <p>{scoreBand(result.value).label}</p>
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
  higher: ['Higher signal','bg-amber-100 text-amber-900'],
  uncertain: ['Uncertain','bg-violet-100 text-violet-900'],
  lower: ['Lower signal','bg-sky-100 text-sky-900'],
  skipped: ['Skipped','bg-slate-100 text-slate-500'],
};
const percent=(x:number)=>x.toFixed(1)+'%';
const signed=(n:number)=>(n>0?'+':'')+n.toFixed(1);
const mixedEvidence=(r:Measurement)=>r.signal==='uncertain'&&signalFor(r.value)==='lower';

// Only export fixed labels, model versions and measurements. Section titles,
// evidence, filenames and repeated phrases can all contain manuscript text.
function exportScores(review:Review, summary:ReturnType<typeof summarize>,strict:boolean) {
  const {mode,selected,findings,standardVersion}=review;
  const style=styleSummary(summary.score,findings.flatMap(f=>f.result?[f.result]:[]),review.paper);
  const rows=findings.map(({kind,result,paragraph,endParagraph,page,withoutSection,spanMatch},index)=>({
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
    'Overall score range':scoreBand(summary.score).label,
    'Passage score range':result?scoreBand(result.value).label:'',
    'Overall interpretation at 75 or higher':style.label,
    'Passage interpretation at 75 or higher':result?styleSummary(result.value,[result]).label:'',
    'Flagged words without a style match (%)':style.unclassifiedShare.toFixed(1),
    'Paper without this section':withoutSection==null?'':displayScore(withoutSection),
    'Overlaps sustained draft pattern':spanMatch?'Yes':'',
    'Whole-paper signal (0-100)':review.paper?displayScore(review.paper.whole):'',
    'Enhanced paper match':review.paper?.enhancedPaper?.name??'',
    'Enhanced paper signal':review.paper?.enhancedPaper?displayScore(review.paper.enhancedPaper.points):'',
    'Overall before enhanced paper check':review.paper?.enhancedPaper?displayScore(review.paper.enhancedPaper.prior):'',
    'Whole-paper weight (%)':review.paper?100*paperShare:0,
    'Passage average (0-100)':displayScore(summary.passageMean),
    'Sections in whole-paper check':review.paper?.sections??'',
    'Sections with a draft match':review.paper?.matches??'',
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

export function ResearchResults({review,editor,history=[],archived=false}:{review:Review;history?:Review[];editor?:Editor;archived?:boolean}) {
  const [baseline,setBaseline]=useState('');
  const [passage,setPassage]=useState<number>();
  const enhanced=review.findings.some(f=>f.result?.enhanced);
  const candidates=history.filter(item=>item.checkedAt!==review.checkedAt&&item.mode===review.mode&&
    item.findings.some(f=>f.result?.enhanced)===enhanced&&item.pdf===review.pdf&&item.selected===review.selected&&!!item.sectionOnly===!!review.sectionOnly&&
    item.paragraphs===review.paragraphs&&item.standardVersion===review.standardVersion&&item.findings.some(f=>f.result));
  const previous=candidates.find(item=>item.checkedAt===baseline);
  const prior=previous&&summarize(previous.findings.flatMap(f=>f.result?[f.result]:[]),previous.words,previous.paper);
  const [mark,setMark]=useState(false);
  const [focus,setFocus]=useState<Section['ranges']>();
  const [higherOnly,setHigherOnly]=useState(false);
  const [strict,setStrict]=useState(false);
  const [pattern,setPattern]=useState('');
  const [includeText,setIncludeText]=useState(false);
  const [exporting,setExporting]=useState(false);
  const [exportError,setExportError]=useState('');
  const {mode,selected,pdf,paragraphs}=review;
  const unit=!paragraphs?'section':review.findings.some(f=>f.endParagraph)?'passage':'paragraph';
  const findings=React.useMemo(()=>review.findings.map(row=>{
    if(!row.result)return row;
    const result=passageDecision(row.kind,row.result,strict);
    const signal=reviewBand(result.signal,result.comparison,strict,result.beforeAgreement,result.extra?.prior);
    return result===row.result&&signal===result.signal?row:{...row,result:{...result,signal}};
  }),[review,strict]);
  const rows=findings.flatMap(x=>x.result?[x.result]:[]);
  const summary=rows.length?summarize(rows,review.words,review.paper):null;
  const style=styleSummary(summary?.score??0,rows,review.paper);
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
  const filtered=pattern==='context'?related:findings.filter(({result})=>(!higherOnly||result?.signal==='higher')&&
    (!pattern||result&&(pattern==='mixed'?mixedEvidence(result):patternOf(result)===pattern)));
  const counts=Object.entries(patterns).map(([id,label])=>({
    id,label,n:rows.filter(r=>patternOf(r)===id).length,
  }));
  useEffect(()=>{
    if(!editor||archived||pdf||(!mark&&!focus))return;
    markSections(editor,mark?findings:findings.filter(f=>f.ranges===focus),focus);
    return ()=>markSections(editor,[]);
  },[editor,archived,mark,findings,pdf,focus]);
  const jump=(pos:number,ranges:Section['ranges'])=>{
    if(!editor||editor.isDestroyed)return;
    setFocus(focus===ranges?undefined:ranges);
    if(focus===ranges)return;
    const element=editor.view.nodeDOM(pos);
    if(!(element instanceof HTMLElement))return;
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    element.scrollIntoView({behavior:reduced?'instant':'smooth',block:'center'});
  };
  return <div className="space-y-2.5 tabular-nums">
    <div role="status" className="rounded-xl bg-blue-950 text-white p-3.5">
      <div className="flex justify-between items-center">
        <h4 className="font-semibold">{review.sectionOnly?'Section':pdf?'PDF':selected?'Selection':'Paper'} results</h4>
        <span className="text-blue-200 capitalize">{mode}</span>
      </div>
      {summary?<><p className="mt-1 text-[11px] text-blue-100">Enhanced draft check {enhanced?'on':'off'}</p>
      <div className="mt-2 flex items-baseline gap-1">
        <strong className="text-[32px] tracking-tight leading-none">{displayScore(summary.score)}</strong>
        <span className="text-blue-200">/ 100</span><span className="ml-auto text-[11px]">AI signal</span>
      </div>
      <p className="mt-2 text-sm font-semibold">{scoreBand(summary.score).label}</p>
      <p className="mt-1 text-[11px] text-blue-100">{signalNote}</p>
      {style.label&&<p className="mt-2 text-sm font-semibold text-amber-100">{style.label}</p>}
      <div className="my-3 rounded-full h-1.5 bg-white/20 overflow-hidden"><div className="h-full rounded-full bg-cyan-300" style={{width:summary.score+'%'}} /></div>
      <dl className="text-[11px] grid grid-cols-2 gap-x-2 gap-y-1.5">
        {review.paper&&<>
          <div><dt className="text-blue-200">Base paper score · {100*paperShare}%</dt><dd className="font-semibold">{displayScore(review.paper.whole)}/100</dd></div>
          <div><dt className="text-blue-200">Passage average · {100*(1-paperShare)}%</dt><dd className="font-semibold">{displayScore(summary.passageMean)}/100</dd></div>
          {review.paper.enhancedPaper&&<div className="col-span-2 text-blue-50 border-t border-white/20 pt-2">
            <strong>Enhanced paper match · {review.paper.enhancedPaper.name}</strong>
            <p>Reading the eligible sections together gave {displayScore(review.paper.enhancedPaper.points)}/100. This sets a minimum for each mode after weighting. Before this step the score was {displayScore(review.paper.enhancedPaper.prior)}/100.</p>
          </div>}
          <div className="col-span-2 text-blue-100">{summary.score>=75&&!summary.flagged
            ?'Paper-level flag only. No individual passage reached a high flag. The paper score is not a percentage of AI-written words.'
            :'The base comparison found draft matches in '+review.paper.matches+' of '+review.paper.sections+' sections. Passage flags are separate.'}</div>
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
      <p className="mt-2 text-[11px] text-blue-100">{summary.words.toLocaleString()} of {review.words.toLocaleString()} words checked. Scores measure similarity and cannot prove authorship.</p>
      {signalFor(summary.score)==='lower'&&<p className="mt-2 text-xs font-medium">A low score cannot rule out AI use. Even fully generated writing can score below 40.{pdf&&' Check the PDF preview for missing sections, tables or chart labels mixed into the prose.'}</p>}
      </>:<p className="mt-2">No eligible {unit}s. Each needs at least 80 words of English prose.</p>}
    </div>
    {summary&&<>
      <section className="rounded-lg border p-3 space-y-2">
        <h4 className="font-semibold text-blue-950">Passage heatmap</h4>
        <div className="grid grid-cols-10 gap-1">
          {findings.map((f,i)=>{
            const band=f.result?.signal??'skipped';
            const label=(i+1)+' · '+f.title+' · '+labels[band][0];
            return <button type="button" key={i} title={label} aria-label={label} aria-pressed={passage===i}
              className={'rounded h-6 text-[10px] font-semibold aria-pressed:ring-2 ring-blue-950 '+labels[band][1]}
              onClick={()=>{setPassage(i);if(!pdf&&!archived)jump(f.pos,f.ranges)}}>{i+1}</button>
          })}
        </div>
        <p className="text-[11px]">Amber · higher / Violet · uncertain / Blue · lower / Gray · skipped. Each tile represents one {unit} in reading order.</p>
        {passage!=null&&findings[passage]&&(()=>{
          const f=findings[passage],r=f.result;
          return <div className="bg-slate-50 p-2 break-words"><strong>{f.title} · {labels[r?.signal??'skipped'][0]}</strong>
            <p>{r?displayScore(r.value)+' / 100':f.reason}</p>
            {r?.signal==='uncertain'&&<p>Evidence is mixed or near a threshold. Review the wording in context.</p>}
            {r&&<PatternComparison result={r}/>}
            {f.excerpt&&<p className="mt-2">{f.excerpt}</p>}
          </div>
        })()}
        <label className="block font-semibold">Compare reports
          <select aria-label="Compare reports" className="mt-1 w-full border rounded p-1 font-normal" disabled={!candidates.length} value={previous?baseline:''} onChange={e=>setBaseline(e.target.value)}>
            <option value="">{candidates.length?'Choose a baseline':'No other matching reports'}</option>
            {candidates.map(r=><option key={r.checkedAt} value={r.checkedAt}>{new Date(r.checkedAt).toLocaleString()} · {r.words} words</option>)}
          </select>
        </label>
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
          <p>Counts use original flags. Verify both checks cover the same material. Scores cannot establish authorship.</p>
        </div>}
      </section>
      {related.length>0&&<button type="button" aria-pressed={pattern==='context'}
        className="w-full rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs font-semibold text-amber-950 aria-pressed:bg-amber-100"
        onClick={()=>{setPattern(pattern==='context'?'':'context');setHigherOnly(false);}}>
        {pattern==='context'?'Show all '+unit+'s':'Review paper match ('+related.length+' '+unit+(related.length===1?'':'s')+')'}
      </button>}
      <p>{summary.flagged} of {rows.length} checked {unit}s with higher signal. {summary.uncertain} uncertain · {findings.length-rows.length} skipped.</p>
      <div className="rounded-md border border-slate-200 px-2.5 py-2 text-[11px]">
        <label className="flex items-center gap-2 font-semibold text-slate-900">
          <input type="checkbox" checked={strict} onChange={e=>{setStrict(e.target.checked);setHigherOnly(false);}}/>Stricter flags
        </label>
        <p className="mt-1">Mark a high score uncertain if supporting patterns are weak or the score needed the joint draft check to reach 75. Scores stay the same.</p>
      </div>
      <div className="space-y-1 text-[11px]">
        <label className="block font-semibold text-slate-900" htmlFor="pattern-filter">Compare writing patterns</label>
        <select className="w-full rounded-md border border-slate-200 bg-white p-1.5 text-slate-800" id="pattern-filter"
          value={pattern} onChange={e=>{setPattern(e.target.value);setHigherOnly(false);}}>
          <option value="">All {unit}s ({findings.length})</option>
          {related.length>0&&<option value="context">Paper match ({related.length})</option>}
          {mixed>0&&<option value="mixed">Mixed evidence ({mixed})</option>}
          {counts.map(({id,label,n})=><option key={id} value={id} disabled={!n}>{label} ({n})</option>)}
        </select>
        <p>These comparisons can differ from the score. Wording alone cannot identify the author, model or editing history.</p>
      </div>
      <div className="flex gap-1.5 items-center text-[11px]">
        {!pdf&&!archived&&<button type="button" aria-pressed={mark} onClick={()=>{setFocus(undefined);setMark(!mark);}}
          className="flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1.5 aria-pressed:bg-sky-100">
          <Highlighter size={12}/> Highlight {unit}s
        </button>}
        {summary.flagged>0&&<button type="button" aria-pressed={higherOnly} onClick={()=>{setPattern('');setHigherOnly(!higherOnly);}}
          className="rounded-md px-2 py-1.5 border border-slate-200 aria-pressed:bg-amber-100">Flagged only</button>}
      </div>
      {(pattern||higherOnly)&&<p className="text-[11px]">Showing {filtered.length} of {findings.length}. Totals, highlights and exports include all {unit}s.</p>}
    </>}
    <div className="space-y-2 rounded-lg border border-slate-200 px-2.5 py-2 text-[11px]">
      <button type="button" disabled={exporting} onClick={exportReport}
        className="w-full flex justify-center items-center gap-1.5 bg-blue-950 text-white font-semibold py-2 rounded-md disabled:opacity-60">
        <FileDown size={14}/>{exporting?'Preparing PDF…':'Export detailed PDF'}
      </button>
      <label className="flex items-center gap-2 font-medium text-slate-900">
        <input type="checkbox" checked={includeText} disabled={exporting}
          onChange={event=>setIncludeText(event.target.checked)}/>Include headings and excerpts in PDF
      </label>
      <p>Includes the score calculation, a linked passage index and detailed findings. {includeText?'Includes manuscript text and wording examples.':'Manuscript text is omitted.'}</p>
      {exportError&&<p role="alert" className="text-amber-900">{exportError}</p>}
      {summary&&<button type="button" className="flex items-center gap-1 font-semibold text-blue-900 hover:underline"
        title="All scores and writing metrics, without manuscript text" onClick={()=>exportScores({...review,findings},summary,strict)}>
        <Download size={12}/> Export scores (.csv)
      </button>}
    </div>
    {focus&&<button type="button" className="font-semibold text-blue-900" onClick={()=>setFocus(undefined)}>Clear passage highlight</button>}
    {filtered.map(({title,kind,pos,ranges,result,reason,paragraph,endParagraph,page,excerpt,withoutSection,spanMatch})=>{
      const [label,tone]=labels[result?.signal??'skipped'];
      const name=title+(paragraph?' · ¶'+paragraph:'')+(endParagraph?'–'+endParagraph:'');
      const included=[...new Set(ranges.map(r=>r.subsection).filter(Boolean))];
      return <div className="border border-slate-200 rounded-lg p-2.5" key={pos+'-'+paragraph}>
        <button type="button" disabled={pdf||archived} aria-pressed={pdf||archived?undefined:focus===ranges} aria-label={pdf||archived?undefined:'Jump to '+name} className="block w-full text-left space-y-1.5 group disabled:cursor-default" onClick={()=>jump(pos,ranges)}>
          <span className="flex gap-1 items-center text-slate-900 font-semibold">
            <span className={'break-words min-w-0 '+(pdf?'':'group-hover:underline')}>{name}</span>{!pdf&&!archived&&<ArrowUpRight size={12} className="shrink-0"/>}
            {result&&!review.paper&&<span className="ml-auto whitespace-nowrap text-blue-950">{displayScore(result.value)}<span className="text-[10px] text-slate-500">/100</span></span>}
          </span>
          {page&&<span className="block text-[10px]">Starts on page {page}</span>}
          {included.length>0&&<span className="block break-words text-[11px]">Includes {included.join(' · ')}</span>}
          {endParagraph&&<span className="block text-[11px]">These paragraphs share one score.</span>}
          <span className="flex items-center gap-1.5 text-[11px]">
            {(!result||!review.paper)&&<span className={'rounded px-1.5 py-0.5 font-medium '+tone}>{label}</span>}
            {result?result.words+' words':reason}
          </span>
          {result&&kind==='body'&&<span className="block text-[10px]">Exploratory · General prose</span>}
        </button>
        {result&&review.paper&&<div className="mt-2 space-y-1.5 text-[11px] text-slate-700">
          <div className="grid grid-cols-2 gap-2">
            <div className={'rounded-md px-2 py-1.5 '+tone}>
              <div className="font-medium">This {unit} alone</div>
              <strong className="text-base">{displayScore(result.value)}</strong> / 100
              <div>{label}</div>
            </div>
            <div className={'rounded-md px-2 py-1.5 '+labels[signalFor(review.paper.score)][1]}>
              <div className="font-medium">Paper overall</div>
              <strong className="text-base">{displayScore(review.paper.score)}</strong> / 100
              <div>{labels[signalFor(review.paper.score)][0]}</div>
            </div>
          </div>
          {spanMatch&&<p className="font-medium text-amber-900">This {unit} overlaps the matching stretch of text.</p>}
          {withoutSection!=null&&<p>Without this section, the paper scores <strong>{displayScore(withoutSection)}/100</strong>{review.paper.score>=75&&withoutSection<75?', below the high threshold.':'.'}</p>}
          {review.paper.score>=75&&result.signal!=='higher'&&!spanMatch&&<p>This {unit} alone was not flagged.</p>}
        </div>}
        {(pdf||archived)&&excerpt&&<details className="mt-1.5 text-[11px]">
          <summary className="cursor-pointer text-blue-900 font-semibold">Read {pdf?'PDF':'saved'} {unit}</summary>
          <p className="whitespace-pre-wrap break-words max-h-44 overflow-auto mt-1">{excerpt}</p>
        </details>}
        {result?.extra?.conflict&&<p className="mt-2 rounded bg-violet-50 p-2 text-[11px]">{result.extra.name}. {conflictNote}</p>}
        {result?.extra&&!result.extra.conflict&&<p className="mt-2 rounded bg-slate-50 p-2 text-[11px]">
          <strong>Enhanced match · {result.extra.name}</strong><br/>
          Before this comparison {displayScore(result.extra.prior)}/100. This pattern also occurs in human writing.
          {result.extra.priorConflict&&' Other comparisons disagreed. Stricter review marks this passage uncertain.'}
          {strict&&result.extra.prior<75&&' Stricter flags keeps this result uncertain.'}
        </p>}
        {strict&&result&&result.value>=75&&!result.comparison.support&&!(result.extra&&result.extra.prior<75)&&<p className="text-[11px]">Stricter flags · weak supporting patterns</p>}
        {strict&&result&&result.value>=75&&!(result.extra&&result.extra.prior<75)&&result.beforeAgreement!=null&&result.beforeAgreement<75&&<p className="text-[11px]">Stricter flags · below 75 without the joint draft check</p>}
        {result&&mixedEvidence(result)&&<p className="mt-2 text-[11px] text-violet-900">
          <strong>Mixed evidence.</strong> The score is low, but the wording closely resembles {result.comparison.match==='direct'?'generated drafts':'rewritten AI drafts'}. This passage is marked uncertain.
        </p>}
        {result&&<PatternComparison result={result}/>}
        {result&&<Details result={result}/>}
      </div>;
    })}
  </div>;
}
