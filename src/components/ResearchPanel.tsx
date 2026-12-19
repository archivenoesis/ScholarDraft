import {explainPaper} from '../research/offline.mjs';
import { summarize, displayScore } from '../research/offline.mjs';
import { reviewHistory, type HistoryItem, type HistoryChange } from '../research/history';
import React, { useEffect, useRef, useState } from 'react';
import type { Editor } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import { Bookmark, Download, CloudUpload, FileUp, LockKeyhole, ScanText, Trash2, X } from 'lucide-react';
import type { TemplateId } from '../types/paper';
import { verifyModel } from '../research/install';
import bundledStandard from '../../models/english-v2.sdmodel?inline';
import { MIN_WORDS, eligibleProse, tokenCount, skippedReason, type Model } from '../research/offline.mjs';
import { reviewUnits, sectionsOf } from '../research/sections';
import {paperShare,scoreDocument} from '../research/offline.mjs';
import {exclusionSummary,type PdfInput} from '../research/pdfText';
import benchmark from '../../docs/research/passage-benchmark.json';
import {scoreBands,signalNote} from '../research/scoreGuide';

import { deepStore, deepURL, downloadDeep, startDeep, verifyDeep } from '../research/deep';
import spec from '../research/deep-manifest.json';
import { deepVersion, measure, type Mode } from '../research/offline.mjs';
import { ResearchResults, type Review, type Finding } from './ResearchResults';
const benchmarkRows = [
  ['Generated', benchmark.groups.generated],
  ['Human', benchmark.groups.human],
  ['AI-revised', benchmark.groups.revised],
] as const;
const tested=benchmarkRows.reduce((sum,[,row])=>sum+row.tested,0);
const count = (n:number) => n.toLocaleString('en-US');

function bodySelected(editor: Editor) {
  const selection=editor.state.selection;
  return selection instanceof TextSelection && !selection.empty;
}

const primary = 'w-full flex items-center justify-center gap-2 rounded-lg bg-blue-950 hover:bg-blue-900 text-white font-semibold py-2.5 disabled:opacity-60';
const secondary = 'w-full flex items-center justify-center gap-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-800 font-medium py-2';

type PanelProps =
  | {home:true;initialFile?:File;editor?:never;project?:never;template?:never}
  | {home?:false;initialFile?:never;editor:Editor;project:string;template:TemplateId};
export default function ResearchPanel({editor,template,project,home,initialFile}:PanelProps) {
  const pending=useRef(initialFile);
  const [dragging,setDragging]=useState(false);
  const [choices,setChoices]=useState<string[]>([]);
  const [sectionIndex,setSectionIndex]=useState(-1);
  const picker=useRef<HTMLDetailsElement>(null);
  const resetPicker=()=>{
    setSectionIndex(-1);
    if(picker.current)picker.current.open=false;
  };
  const [mode,setMode] = useState<Mode>('standard');
  const [installed,setInstalled] = useState(false);
  const [deepError,setDeepError] = useState('');
  const [working,setWorking] = useState(false);
  const deepFile = useRef<HTMLInputElement>(null);
  const job = useRef<AbortController | null>(null);
  const [model, setModel] = useState<Model>();
  const [busy, setBusy] = useState('Verifying the bundled model…');
  const [error, setError] = useState('');
  const [history,setHistory] = useState<HistoryItem[]>([]);
  const [deleting,setDeleting] = useState<string>();
  useEffect(()=>{
    if(!deleting)return;
    const timer=window.setTimeout(()=>setDeleting(undefined),4000);
    return ()=>window.clearTimeout(timer);
  },[deleting]);
  const [historyError,setHistoryError] = useState(false);
  const historyRows=React.useMemo(()=>history.map(item=>{
    const measured=item.findings.flatMap(f=>f.result?[f.result]:[]);
    const score=measured.length?displayScore(summarize(measured,item.words,item.paper).score):null;
    return {item,score};
  }),[history]);
  const [pastId,setPast] = useState<string>();
  const past=history.find(item=>item.checkedAt===pastId);
  const historyKey=project??'home:pdf';
  const refresh = (change?:HistoryChange) => {
    void reviewHistory(historyKey,change).then(setHistory).catch(()=>setHistoryError(true));
  };
  useEffect(()=>{
    const expired=(event:Event)=>{
      const {project,items}=(event as CustomEvent<{project:string,items:HistoryItem[]}>).detail;
      if(project===historyKey)setHistory(items);
    };
    refresh();
    window.addEventListener('checks-expired',expired);
    return ()=>window.removeEventListener('checks-expired',expired);
  },[historyKey]);
  const [review, setReview] = useState<Review>();
  const reportCard=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(home&&(review||past))reportCard.current?.scrollIntoView({block:'nearest'});
  },[home,review,past]);
  const [stale, setStale] = useState(false);
  const [hasSelection, setHasSelection] = useState(editor?bodySelected(editor):false);
  const pdfFile = useRef<HTMLInputElement>(null);
  const [pdf,setPdf] = useState<PdfInput>();
  // The project and Home PDF checkers mount separately. Keep the same setting
  // when switching between them without saving any manuscript text.
  const enhancedKey='scholardraft_enhanced_check';
  const [enhanced,setEnhanced]=useState(()=>{
    try{return localStorage.getItem(enhancedKey)!=='false';}catch{return true;}
  });
  useEffect(()=>{
    try{localStorage.setItem(enhancedKey,String(enhanced));}catch{/* Storage unavailable */}
  },[enhanced]);
  const [paragraphs,setParagraphs] = useState(false);
  const [splitSubsections,setSplitSubsections] = useState(false);
  const [groupShort,setGroupShort] = useState(true);

  const lifetime = useRef(new AbortController());
  const scan = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    const { signal } = controller;
    void deepStore('has').then(found=>{if(!signal.aborted)setInstalled(!!found);})
      .catch(()=>{if(!signal.aborted)setDeepError('Enable local storage to use Deep Check.');});
    const updateSelection = () => setHasSelection(!!editor&&bodySelected(editor));
    const invalidate = ({ transaction }: { transaction: { docChanged: boolean } }) => {
      if (!transaction.docChanged) return;
      if(picker.current?.open)resetPicker();
      if(scan.current===0)return;
      job.current?.abort();
      scan.current++;
      setReview(undefined);
      setStale(true);
    };
    editor?.on('transaction', invalidate);
    editor?.on('selectionUpdate', updateSelection);
    void (async () => {
      try {
        const bytes = Uint8Array.from(atob(bundledStandard.split(',')[1]), c => c.charCodeAt(0));
        const bundled = await verifyModel(bytes.buffer);
        if (!signal.aborted) setModel(bundled);
      } catch {
        if (!signal.aborted) setError('The bundled English model failed verification. Reinstall ScholarDraft Desktop.');
      } finally {
        if (!signal.aborted) setBusy('');
      }
    })();
    return () => {
      controller.abort();
      job.current?.abort();
      editor?.off('transaction', invalidate);
      editor?.off('selectionUpdate', updateSelection);
    };
  }, [editor]);

  const clearResults=()=>{
    scan.current=0;
    setStale(false);
    setError('');
    setReview(undefined);
  };

  const changeMode=(value:Mode)=>{
    clearResults();
    setMode(value);
  };

  const importPdf=async(input:File)=>{
    if(!home||busy||job.current)return;
    setPast(undefined);
    resetPicker();
    setPdf(undefined);
    const controller=new AbortController();
    job.current=controller;
    clearResults();
    setWorking(true);
    setBusy('Opening PDF on this device…');
    try {
      const {readPdf}=await import('../research/pdf');
      controller.signal.throwIfAborted();
      const document=await readPdf(input,controller.signal,setBusy);
      if(!controller.signal.aborted)setPdf(document);
    } catch(e) {
      if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Could not open this PDF.');
    } finally {
      if(job.current===controller){job.current=null;setBusy('');setWorking(false);}
    }
  };

  const manageDeep=async (action:'download'|'remove'|File)=>{
    const controller=new AbortController();
    job.current=controller;
    scan.current=0;
    setReview(undefined);
    setStale(false);
    setWorking(true);
    setDeepError('');
    setBusy(action==='remove'?'Removing model…':'Preparing Deep Check…');
    try {
      if(action==='remove'){
        await deepStore('remove');
        setInstalled(false);
      }else{
        const bytes=await downloadDeep(action==='download'?undefined:action,controller.signal,
          percent=>setBusy('Downloading Deep · '+percent+'%'));
        setBusy('Verifying '+(spec.bytes/1000000).toFixed(1)+' MB package…');
        await verifyDeep(bytes);
        controller.signal.throwIfAborted();
        await deepStore(bytes);
        setInstalled(true);
      }
    } catch(e) {
      if(!controller.signal.aborted)setDeepError(e instanceof TypeError
        ? 'Download unavailable. Save the ZIP from GitHub and import it below.'
        : e instanceof Error ? e.message : 'Deep model installation failed.');
    } finally {
      if(job.current===controller){job.current=null;setBusy('');setWorking(false);}
    }
  };

  useEffect(()=>{
    if(!busy&&pending.current){
      const input=pending.current;
      pending.current=undefined;
      void importPdf(input);
    }
  },[busy]);

  const check = async (selected:boolean,scope?:number|'abstract') => {
    if(busy||editor?.isDestroyed||(!editor&&!pdf))return;
    const controller=new AbortController();
    job.current=controller;
    const {signal}=controller;
    const id=++scan.current;

    setWorking(true);
    setBusy('Preparing sections…');
    setStale(false);
    setReview(undefined);
    setError('');
    let engine:Awaited<ReturnType<typeof startDeep>>|undefined;
    try {
      const findings:Finding[]=[];
      let words=0;
      const all=editor?sectionsOf(editor.state.doc,template,selected?editor.state.selection:undefined,splitSubsections):pdf!.sections;
      const index=scope==='abstract'?all.findIndex(section=>section.kind==='abstract'):scope;
      if(index===-1)throw Error('No abstract found. Add text in the Abstract block or under an Abstract heading.');
      if(index!=null&&!all[index])throw Error('Choose a section again.');
      const source=index==null?all:[all[index]];
      const byParagraph=paragraphs&&!(index!=null&&source[0].kind==='abstract');
      const {units:sections,parts}=reviewUnits(source,byParagraph,groupShort);
      for (const [i,{text,...section}] of sections.entries()){
        signal.throwIfAborted();
        const sample=eligibleProse(text);
        const wordCount=sample?.tokens.length??tokenCount(text);
        words+=wordCount;
        if(!sample){
          findings.push({...section,result:null,reason:skippedReason(text),skippedWords:wordCount});
          continue;
        }
        if(mode!=='standard'&&!engine){
          setBusy('Loading Deep on this device…');
          const bytes=await deepStore('read');
          if(!(bytes instanceof ArrayBuffer)){
            setInstalled(false);
            throw Error('Reinstall the Deep package to continue.');
          }
          engine=await startDeep(bytes,signal);
        }
        const status=(byParagraph?'Passage ':'Section ')+(i+1)+' of '+sections.length;
        setBusy(status);
        const neural=await engine?.analyze(text,(n,total)=>setBusy(status+' · passage '+n+' of '+total));
        signal.throwIfAborted();
        const result=measure(text,section.kind,mode==='deep'?undefined:model,neural,enhanced);
        findings.push({...section,result,excerpt:pdf?text:text.slice(0,320)});
        await new Promise(resolve=>setTimeout(resolve,0));
      }
      signal.throwIfAborted();
      const paper=index!=null||selected?undefined:
        scoreDocument(parts,findings.flatMap(f=>f.result?[f.result]:[]));
      if(paper?.enhancedPaper&&paper.score>=75){
        setBusy('Comparing sections with the full paper…');
        await explainPaper(paper,sections,findings,paragraphs,signal);
      }
      if(id===scan.current&&!signal.aborted){
        const report:Review={findings,words,selected,sectionOnly:index!=null,mode,paper,pdf:!!pdf,pdfPages:pdf?.pages,emptyPages:pdf?.empty,excluded:index==null?pdf?.excluded:undefined,paragraphs:byParagraph,checkedAt:new Date().toISOString(),
        standardVersion:mode==='deep'?undefined:'v2'};
        setReview(report);
        setPast(undefined);
        refresh(report);
      }
    }catch(e){
      if(!signal.aborted)setError(e instanceof Error ? e.message : 'Check failed. Try a smaller selection.');
    }finally{
      engine?.close();
      if(job.current===controller){job.current=null;setBusy('');setWorking(false);}
    }
  };

  const results=<>
      {past&&<div className="space-y-2">
        <button className="font-semibold text-blue-900" onClick={()=>setPast(undefined)}>← Close report</button>
        <p>Checked {new Date(past.checkedAt).toLocaleString()}. This report may differ from the current text.</p>
        <ResearchResults key={past.checkedAt} review={past} history={history} editor={editor} archived/>
      </div>}

      {review&&!past&&<ResearchResults review={review} history={history} editor={editor}/>}
  </>;
  const ready=(mode==='deep'||!!model)&&(mode==='standard'||installed);
  return (
    <section aria-label="Research AI Check" className={home?'mx-auto max-w-6xl px-5 py-10 text-sm leading-relaxed text-slate-600':'flex-1 overflow-y-auto px-4 py-4 text-xs leading-relaxed text-slate-600'}>
      {home&&<div className="mb-7">
        <h1 className="font-display text-3xl font-semibold tracking-tight text-slate-950">Check a PDF</h1>
        <p className="mt-2">Review English research writing on this device without opening a project.</p>
      </div>}
      <div className={home?'grid items-start gap-6 md:grid-cols-[minmax(0,1fr)_20rem]':''}>
      {home&&<div className="space-y-5 min-w-0">
        <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-sm">
          <input hidden type="file" ref={pdfFile} accept=".pdf,application/pdf" aria-label="PDF to check"
            onChange={e=>{const input=e.target.files?.[0];e.target.value='';if(input)void importPdf(input);}}/>
          <div onDragOver={e=>{e.preventDefault();if(!busy)setDragging(true);}}
            onDragLeave={e=>{if(!(e.relatedTarget instanceof Node)||!e.currentTarget.contains(e.relatedTarget))setDragging(false);}}
            onDrop={e=>{e.preventDefault();setDragging(false);const input=e.dataTransfer.files[0];if(input)void importPdf(input);}}
            className={'flex flex-col items-center text-center rounded-xl border-2 border-dashed px-4 '+(dragging?'bg-blue-100 border-blue-600 ':'bg-slate-50 border-slate-300 ')+(pdf?'py-4':'py-14')}>
            {!pdf&&<><div className="rounded-2xl bg-blue-100 p-4 mb-4 text-blue-900"><CloudUpload size={32}/></div>
              <h2 className="text-xl font-semibold text-blue-950">Drop a PDF here</h2>
              <p className="mt-1 mb-5 text-xs">Selectable text · Up to 50 MB</p></>}
            <div className="flex gap-3">
              <button type="button" className="rounded-lg bg-blue-900 px-5 py-2.5 text-white font-semibold hover:bg-blue-800 disabled:opacity-50" disabled={!!busy}
                onClick={()=>pdfFile.current?.click()}>{pdf?'Replace PDF':'Choose PDF'}</button>
              {pdf&&<button type="button" disabled={!!busy} className="flex items-center gap-1 text-blue-900"
                onClick={()=>{clearResults();resetPicker();setPdf(undefined);setPast(undefined);}}><X size={14}/>Remove PDF</button>}
            </div>
          </div>
        {pdf&&<div className="mt-4 space-y-2 text-sm">
          <p className="break-all font-medium text-slate-800">{pdf.name}</p>
          <p>{pdf.pages} {pdf.pages===1?'page':'pages'} · {pdf.words.toLocaleString()} words extracted</p>
          {exclusionSummary(pdf.excluded)&&<p>Estimated words filtered out · {exclusionSummary(pdf.excluded)}. Check the preview for omissions.</p>}
          {pdf.empty>0&&<p className="text-amber-900">{pdf.empty} pages without text. Run OCR to include scanned pages.</p>}
          <details>
            <summary className="cursor-pointer text-blue-900 font-semibold">Preview extracted text</summary>
            <div className="mt-1 max-h-48 overflow-auto bg-white border rounded p-2 space-y-2">
              {pdf.sections.map(s=><div key={s.pos}><strong>p. {s.page} · {s.title}</strong>
                <p className="whitespace-pre-wrap break-words">{s.text}</p></div>)}
            </div>
          </details>
          <p>Check column order and spacing. Only the extracted text is checked.</p>
        </div>}

        </div>
        {(past||review)&&<div ref={reportCard} className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5">{results}</div>}
      </div>}
      <div className={home?'space-y-4 rounded-2xl bg-white border border-slate-200 p-5 shadow-sm min-w-0 text-xs':'space-y-4'}>
      <div>
        <div className="flex items-center gap-2 mb-1">
          <ScanText size={17} className="text-blue-950" />
          <h3 className="font-display font-semibold text-sm text-slate-950">{home?'Check settings':'Research AI Check'}</h3>
          <span className="ml-auto text-[10px] font-semibold uppercase tracking-wider text-slate-500">Beta</span>
        </div>
        {!home&&!review && <p>Compare English prose with patterns learned from human and AI-generated research writing.</p>}
      </div>

      {!home&&past&&results}
      {historyError&&<p role="alert">Could not access check history. Export your report before editing.</p>}
      {!!history.length&&<details className="rounded-lg border border-slate-200 p-2.5">
        <summary className="cursor-pointer font-semibold text-blue-950">Check history ({history.length})</summary>
        <div className="max-h-56 overflow-auto divide-y divide-slate-200">
          {historyRows.map(({item,score})=><div key={item.checkedAt} className="flex items-center gap-0.5 py-2">
            <button type="button" className="min-w-0 flex-1 break-words text-left text-blue-900 hover:underline" onClick={()=>setPast(item.checkedAt)}>
              {new Date(item.checkedAt).toLocaleString()}<br/>
              {item.sectionOnly?(item.findings[0]?.title||'Section'):item.pdf?'PDF':item.selected?'Selection':'Paper'} · {item.mode} · {item.words} words
              {score!=null&&<strong className="block">Signal {score}/100 · Enhanced {item.findings.some(f=>f.result?.enhanced)?'on':'off'}</strong>}
            </button>
            <button type="button" className="shrink-0 rounded-md p-2 text-blue-900 hover:bg-blue-50 focus-visible:ring-2 focus-visible:ring-blue-600"
              aria-label="Bookmark report" aria-pressed={!!item.saved}
              title={item.saved?'Remove bookmark (expires in one hour)':'Save report on this device'}
              onClick={()=>refresh({save:item.checkedAt,saved:!item.saved})}>
              <Bookmark size={18} aria-hidden="true" fill={item.saved?'currentColor':'none'}/>
            </button>
            <button type="button" className="shrink-0 whitespace-nowrap rounded-md px-1.5 py-2 text-red-700 hover:bg-red-50 focus-visible:ring-2 focus-visible:ring-red-600" onBlur={()=>setDeleting(undefined)} onClick={()=>{
              if(deleting!==item.checkedAt){setDeleting(item.checkedAt);return;}
              setDeleting(undefined);
              refresh(item.checkedAt);
            }}>{deleting===item.checkedAt?'Click again':'Delete'}</button>
          </div>)}
        </div>
      </details>}
      <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 space-y-2">
        {(editor||pdf)&&<details ref={picker} onToggle={e=>{
          if(e.currentTarget.open){
            setChoices((editor?sectionsOf(editor.state.doc,template,undefined,splitSubsections):pdf!.sections).map(s=>s.title));
            setSectionIndex(-1);
          }
        }}>
          <summary className="font-semibold text-blue-950 cursor-pointer">Check one section</summary>
          {choices.length?<div className="mt-2 space-y-2">
            <select aria-label="Section to check" className="w-full rounded-md border border-slate-300 p-2 bg-white"
              disabled={!!busy} value={sectionIndex} onChange={e=>setSectionIndex(Number(e.target.value))}>
              <option value={-1}>Choose a section</option>
              {choices.map((title,i)=><option key={i} value={i}>{i+1}. {title}</option>)}
            </select>
            <button type="button" disabled={!ready||sectionIndex<0||!!busy} className={primary}
              onClick={()=>check(false,sectionIndex)}>Check section</button>
          </div>:<p>Add text under a heading to check a section.</p>}
        </details>}
        <div role="group" aria-label="Check by" className="grid grid-cols-2 rounded-md border border-slate-200 p-0.5 gap-1 text-[11px]">
          {['Sections','Paragraphs'].map((label,i)=><button type="button" key={label} disabled={!!busy}
            className="rounded py-1 font-medium aria-pressed:bg-white aria-pressed:text-blue-950 aria-pressed:shadow-xs"
            aria-pressed={paragraphs===!!i} onClick={()=>{clearResults();setParagraphs(!!i);}}>{label}</button>)}
        </div>
        {!home&&<label className="flex items-center gap-2 text-[11px] font-medium text-slate-900">
          <input type="checkbox" disabled={!!busy} checked={splitSubsections}
            onChange={e=>{clearResults();resetPicker();setSplitSubsections(e.target.checked);}}/>Show subsections separately
        </label>}
        {!home&&!paragraphs&&<p className="text-[11px]">Numbered and bulleted items count as prose. {splitSubsections?'Each subsection needs 80 words for its own score.':'Subsections share their parent score.'}</p>}
        {paragraphs&&<div className="text-[11px]">
          <label className="flex items-center gap-2 font-medium text-slate-900">
            <input type="checkbox" disabled={!!busy} checked={groupShort}
              onChange={e=>{clearResults();setGroupShort(e.target.checked);}}/>Combine adjacent short paragraphs
          </label>
          <p className="mt-1">{groupShort?'Short paragraphs in the same section can share one score. Each passage':'Each paragraph'} needs at least {MIN_WORDS} English words.</p>
        </div>}
      </div>

      <div className="grid grid-cols-3 rounded-lg bg-slate-100 p-1 gap-0.5 text-[11px] font-semibold">
        {(['standard','deep','hybrid'] as const).map(item=>
          <button type="button" key={item} onClick={()=>changeMode(item)} aria-pressed={mode===item} disabled={!!busy}
            className="rounded-md py-1.5 aria-pressed:bg-white aria-pressed:text-blue-950 aria-pressed:shadow-sm">
            {item[0].toUpperCase()+item.slice(1)}
          </button>)}
      </div>
      {!review&&<div>
        <p className="flex items-center gap-1 text-slate-800 font-semibold mb-1"><LockKeyhole size={13}/>Private · On device</p>
        <p>{mode==='standard'?'Fast statistical check using wording and sentence patterns.':
          mode==='deep'?'Checks short passages with a neural model and weighs wording across the section. Uses your CPU and may take longer.':
          'Combines Standard and Deep equally. Compare both scores and see where they agree.'}</p>
        <label className="mt-3 flex items-center gap-2 font-semibold text-blue-950">
          <input type="checkbox" checked={enhanced} disabled={!!busy}
            onChange={e=>{clearResults();setEnhanced(e.target.checked);}}/>Enhanced draft check
        </label>
        <p className="text-[11px]">Looks for patterns in newer AI drafts and humanized text. Heavily edited human writing can also match. Switch off for the earlier scoring method.</p>
        <p className="text-[11px] mt-1">Unsaved checks and excerpts expire after one hour. Bookmark a report in Check history to keep it on this device. Removing the bookmark starts a new one-hour timer.{!home&&' To check a PDF, open AI Check on Home.'}</p>
      </div>}

      {error&&<p role="alert" className="text-amber-900 break-words">{error}</p>}
      {mode!=='standard'&&deepError&&<p role="alert" className="text-amber-900 break-words">{deepError}</p>}

      {busy?<div className="flex items-center justify-between gap-1 p-2.5 bg-blue-50 rounded-lg">
        <p role="status">{busy}</p>
        {working&&<button type="button" className="text-blue-950 font-semibold" onClick={()=>job.current?.abort()}>Cancel</button>}
      </div>:<>
        {mode!=='standard'&&!installed&&<div className="space-y-2">
          <button type="button" className={primary} onClick={()=>manageDeep('download')}>
            <Download size={14}/> Download Deep · {(spec.bytes/1000000).toFixed(1)} MB
          </button>
          <input hidden type="file" accept=".zip" ref={deepFile} aria-label="Deep model ZIP" onChange={e=>{
            const selected=e.target.files?.[0];e.target.value='';if(selected)void manageDeep(selected);
          }}/>
          <button type="button" className={secondary} onClick={()=>deepFile.current?.click()}><FileUp size={14}/>Import Deep ZIP</button>
          <p className="text-[11px]">Optional English model. You can also save the <a href={deepURL} target="_blank" rel="noreferrer" className="underline text-blue-900">GitHub release ZIP</a> and import it without extracting.</p>
        </div>}
        {ready&&<div className="space-y-2">
          <button type="button" className={primary} disabled={home&&!pdf} onClick={()=>check(false)}>{home?'Check PDF':'Check paper'}</button>
          {(editor||pdf?.sections.some(s=>s.kind==='abstract'))&&<button type="button" className={secondary}
            onClick={()=>check(false,'abstract')}>Check abstract</button>}
          {!home&&hasSelection&&<button type="button" className={secondary} onClick={()=>check(true)}>Check selection</button>}
          {stale&&<p>Text changed. Open Check history for earlier reports or run a new check.</p>}
        </div>}
      </>}



      {!home&&!past&&results}
      {!busy&&((mode!=='deep'&&model)||(mode!=='standard'&&installed))&&
        <div className="space-y-1 text-[11px] text-slate-500">
          {mode!=='deep'&&model&&<span>English v2 · On device</span>}
          {mode!=='standard'&&installed&&<div className="flex justify-between items-center"><span>Deep {deepVersion} · Model {spec.version}</span>
            <button type="button" className="flex items-center gap-1 hover:underline" onClick={()=>manageDeep('remove')}><Trash2 size={11}/>Remove Deep</button></div>}
        </div>}
      <div className="border-l-2 border-amber-400 pl-2.5 text-[11px] leading-relaxed">
        <strong className="text-slate-800">A score is not a percentage of AI authorship.</strong> Human writing can trigger high scores. Never use a result as evidence of misconduct.
      </div>

      <details className="border-t pt-3 border-slate-200 space-y-2 text-[11px]">
        <summary className="cursor-pointer font-semibold text-slate-800 text-xs">How to read a check</summary>
        <p>{signalNote}</p>
        {scoreBands.map(b=><p key={b.min}><strong>{b.range}</strong> {b.label}</p>)}
        <p>Passage flags group both ranges below 40 as lower. Conflicting evidence can make a flag uncertain. The passage average weights each score by its checked word count.</p>
        <p>With at least three distinct eligible sections, the overall score gives {100*paperShare}% weight to a whole-paper check and {100*(1-paperShare)}% to the passage average. For 1,000 to 20,000 checked words, an enhanced match across all eligible sections can raise the weighted score. The combined whole-paper comparison uses three models together. It is experimental and can flag human writing. For a high enhanced match, each checked passage shows the paper score alongside its own score. A recurring sentence match can set a minimum of 75 for the paper. It leaves individual passage scores unchanged. A sustained draft pattern means two overlapping 150-word samples matched, sometimes across a section break. For 4–10 sections and up to 5,000 checked words, the checker can also show how the result changes without each section. At least 1,000 checked words must remain. Selections and papers without a whole-paper reading use the passage average alone.</p>
        <p>The paper check uses wording across the checked text and the passage average. Deep also uses neural evidence. When two or more sections match draft patterns, a second check measures how consistently those patterns recur. The stronger reading supplies the whole-paper score.</p>
        <p>Whole-paper and passage results can disagree, especially with a mixture of original and generated sections. Inspect individual passages before drawing conclusions.</p>
        <p>For long introductions and body text with a draft signal, the checker averages wording features across sentence groups. A separate check looks for wording shared by generated and rewritten drafts.</p>
        <p>A strong draft match is averaged with a lower base score. When both draft checks support the match, their joint score sets a minimum for each mode. The checks share wording features, so they can make the same mistake. Conclusions, conflicting matches and matches to edited human writing keep their base scores.</p>
        <p>A low score with a distinct draft match appears as uncertain. With stricter flags, weak support or a high score reached only through the joint or enhanced check makes the result uncertain. The numbers stay the same.</p>
        <p>Enhanced draft check uses the strongest qualifying comparison as a minimum score for each mode. It checks scientific abstracts, technical reasoning in non-abstract passages of at least 250 words and generated or rewritten drafts. It skips ambiguous draft matches and recognized edits of human originals. For passages under 100 words, Enhanced Standard keeps a high score uncertain if it has no separate match and either the base score is below 75 or the final score is below 80.</p>
        <p>Enhanced Standard also compares writing patterns by section. For structured abstracts it checks the wording with and without headings. These checks can raise the signal to 75 or flag a high score despite conflicting evidence. Conclusions stay uncertain when both section classifiers oppose a flag based on general agreement alone. Stricter review keeps disputed high scores uncertain. The checks share evidence and can make the same mistake.</p>
        <p>Coverage counts checked words among extracted prose. The flagged share counts words in higher-signal passages. Agreement counts where both models chose the same band. Amber highlights mean higher, lilac uncertain and blue lower.</p>
        <p>Each passage needs {MIN_WORDS} English word tokens. Checks include table text and equations. Formulas and numbers alone cannot earn a prose score. The editor skips metadata, citations, figures, algorithms and references. In PDFs, headings and breaks are estimated. Check the preview for tables, headers and references.</p>
        <p>Comparisons look for patterns in generated drafts, AI-polished human writing and AI drafts rewritten by paraphrasers or humanizers. Style, subject and translation can produce similar patterns. A weak match cannot rule out editing.</p>
        <p>Only some abstracts show a closest group among GPT, Claude, Gemini, DeepSeek, Qwen and Gemma. A different model or a person could write similarly.</p>
        <p>Deep uses separate thresholds for abstracts, introductions, conclusions and body text. Its base score for conclusions and body text needs both combined and wording evidence to reach 75. Open “Why this score?” for the calculation.</p>
      </details>
      <details className="border-t pt-3 border-slate-200 space-y-2 text-[11px]">
        <summary className="cursor-pointer font-semibold text-slate-800 text-xs">Benchmark • {count(tested)} passages</summary>
        <p>Enhanced Standard development benchmark used to tune passage flags for abstracts, introductions and conclusions. Human samples predate 2022. These results do not cover whole papers, Deep or Hybrid.</p>
        <table className="w-full text-right tabular-nums">
          <caption className="text-left font-semibold text-slate-800 pb-1">High flags with default settings</caption>
          <thead><tr><th className="text-left">Writing</th><th>Tested</th><th>Flagged</th><th>Rate</th></tr></thead>
          <tbody>{benchmarkRows.map(([label,row])=>
            <tr key={label} className="border-t border-slate-200">
              <th scope="row" className="py-1 text-left font-medium">{label}</th>
              <td>{count(row.tested)}</td><td>{count(row.flagged)}</td><td>{(100*row.flagged/row.tested).toFixed(row===benchmark.groups.human?3:2)}%</td>
            </tr>
          )}</tbody>
        </table>
        <p>Human flags are false positives. The checker missed {count(benchmark.groups.generated.tested-benchmark.groups.generated.flagged)} generated passages and most AI revisions, which include edits and paraphrases.</p>
        <table className="w-full text-right tabular-nums">
          <caption className="text-left font-semibold pb-1">Raw scores before review checks</caption>
          <thead><tr><th className="text-left">Range</th>{benchmarkRows.map(([label])=><th key={label}>{label}</th>)}</tr></thead>
          <tbody>{scoreBands.map((b,i)=><tr key={b.min} className="border-t border-slate-200">
            <th scope="row" className="py-1 text-left font-medium">{b.range}</th>
            {benchmarkRows.map(([label,row])=><td key={label}>{count(row.bands[i])}</td>)}
          </tr>)}</tbody>
        </table>
        <p>Scores overlap across groups. Of {count(benchmark.groups.human.bands[3])} human passages scoring 75 or above, {benchmark.groups.human.flagged} were flagged. Uncertain decisions count as unflagged.</p>
        <p>Use flags to guide review. A score cannot establish authorship.</p>
      </details>
      </div>
      </div>
    </section>
  );
}
