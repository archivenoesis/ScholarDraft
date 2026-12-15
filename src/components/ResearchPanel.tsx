import React, { useEffect, useRef, useState } from 'react';
import type { Editor } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import { Download, FileText, FileUp, LockKeyhole, ScanText, Trash2, X } from 'lucide-react';
import type { TemplateId } from '../types/paper';
import { getModelBytes, modelStorage, verifyModel, MODEL_BYTES, MODEL_FILE } from '../research/install';
import { MIN_WORDS, featuresFor, tokenCount, skippedReason, type Model } from '../research/scoring';
import { reviewUnits, sectionsOf } from '../research/sections';
import {paperShare,scoreDocument} from '../research/documentFeatures';
import documentModel from '../research/document-calibration.json';
import {exclusionSummary,type PdfInput} from '../research/pdfText';
import { totals } from '../../docs/research/comparison.json';

import { deepStore, deepURL, downloadDeep, startDeep, verifyDeep } from '../research/deep';
import spec from '../research/deep-manifest.json';
import { deepVersion, measure, type Mode } from '../research/metrics';
import { ResearchResults, type Review, type Finding } from './ResearchResults';
import { validation, reserved, audit } from '../../docs/research/prose-evaluation.json';
import { groups as reviewGroups } from '../../docs/research/review-evaluation.json';
import { groups as externalGroups } from '../../docs/research/review-audit.json';
import { academic, articles, additional, pairs } from '../../docs/research/agreement-results.json';
import { standard as documentResults } from '../../docs/research/document-results.json';

function documentTotals(label:'generated'|'human'){
  return Object.entries(documentResults).filter(([name])=>name.endsWith(label))
    .reduce(({n,high,under15},[,{standard:{after}}])=>({
      n:n+after.n,high:high+after.high,under15:under15+after.under15
    }),{n:0,high:0,under15:0});
}
const originals=documentTotals('human'),generated=documentTotals('generated');

const testGroups = [
  ['AI research',academic.after.generated],
  ['Human research',academic.after.human],
  ['AI articles',articles.after.generated],
  ['Human articles',articles.after.human],
  ['More AI drafts',additional.after.direct],
  ['Rewritten AI',additional.after.rewritten],
  ['More human text',additional.after.human],
  ['Paired AI drafts',pairs.after.generated],
  ['Paired originals',pairs.after.human],
] as const;

const comparisons = [
  ['Generated abstracts',validation.groups.generated],
  ['Original abstracts',validation.groups['DetectRL human']],
  ['Generated conclusions',reserved.groups['conclusion generated']],
  ['Original conclusions',reserved.groups['conclusion human']],
  ['Generated body text',audit.groups.generated],
  ['Original body text',audit.groups.human],
] as const;

function bodySelected(editor: Editor) {
  const selection=editor.state.selection;
  return selection instanceof TextSelection && !selection.empty;
}

const primary = 'w-full flex items-center justify-center gap-2 rounded-lg bg-blue-950 hover:bg-blue-900 text-white font-semibold py-2.5 disabled:opacity-60';
const secondary = 'w-full flex items-center justify-center gap-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-800 font-medium py-2';

export default function ResearchPanel({ editor, template }: { editor: Editor; template: TemplateId }) {
  const [mode,setMode] = useState<Mode>('standard');
  const [installed,setInstalled] = useState(false);
  const [deepError,setDeepError] = useState('');
  const [working,setWorking] = useState(false);
  const deepFile = useRef<HTMLInputElement>(null);
  const job = useRef<AbortController | null>(null);
  const [model, setModel] = useState<Model>();
  const previous = model?.format === 'scholardraft-ensemble-v1';
  const flagCount = (key: keyof typeof totals) => {
    const { before, higher, n } = totals[key];
    return (previous ? before : higher) + ' of ' + n;
  };
  const [busy, setBusy] = useState('Checking local storage…');
  const [error, setError] = useState('');
  const [review, setReview] = useState<Review>();
  const [stale, setStale] = useState(false);
  const [hasSelection, setHasSelection] = useState(bodySelected(editor));
  const file = useRef<HTMLInputElement>(null);
  const pdfFile = useRef<HTMLInputElement>(null);
  const [pdf,setPdf] = useState<PdfInput>();
  const [paragraphs,setParagraphs] = useState(false);
  const [splitSubsections,setSplitSubsections] = useState(false);
  const [groupShort,setGroupShort] = useState(true);
  const checkingPdf = useRef(false);
  const lifetime = useRef(new AbortController());
  const scan = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    const { signal } = controller;
    void deepStore('has').then(found=>{if(!signal.aborted)setInstalled(!!found);})
      .catch(()=>{if(!signal.aborted)setDeepError('Enable local storage to use Deep Check.');});
    const updateSelection = () => setHasSelection(bodySelected(editor));
    const invalidate = ({ transaction }: { transaction: { docChanged: boolean } }) => {
      if (!transaction.docChanged || scan.current === 0 || checkingPdf.current) return;
      job.current?.abort();
      scan.current++;
      setReview(undefined);
      setStale(true);
    };
    editor.on('transaction', invalidate);
    editor.on('selectionUpdate', updateSelection);
    void (async () => {
      try {
        const bytes = await modelStorage('read');
        if (bytes) {
          const installed = await verifyModel(bytes, true);
          if (!signal.aborted) setModel(installed);
        }
      } catch {
        if (!signal.aborted) setError('Cannot load the local model. Check browser storage or reinstall the file.');
      } finally {
        if (!signal.aborted) setBusy('');
      }
    })();
    return () => {
      controller.abort();
      job.current?.abort();
      editor.off('transaction', invalidate);
      editor.off('selectionUpdate', updateSelection);
    };
  }, [editor]);

  const install = async (local?: File) => {
    const { signal } = lifetime.current;
    setBusy(local ? 'Verifying model…' : 'Downloading and verifying…');
    setError('');
    try {
      const bytes = await getModelBytes(local, signal);
      const verified = await verifyModel(bytes);
      if (signal.aborted) return;
      try {
        await modelStorage(bytes);
      } catch {
        setError('Local storage is unavailable. The model will be available until you close this panel.');
      }
      if (!signal.aborted) {
        setReview(undefined);
        setStale(false);
        scan.current = 0;
        setModel(verified);
      }
    } catch (e) {
      if (!signal.aborted) setError(e instanceof Error && !(e instanceof TypeError)
        ? e.message : 'Download unavailable. Try again or import the model file.');
    } finally {
      if (!signal.aborted) setBusy('');
    }
  };

  const remove = async () => {
    setBusy('Removing model…');
    setError('');
    try {
      await modelStorage('remove');
      scan.current = 0;
      setModel(undefined);
      setReview(undefined);
      setStale(false);
    } catch {
      setError('Could not remove the saved file. Check local storage permissions and try again.');
    } finally {
      setBusy('');
    }
  };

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
    if(busy)return;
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

  const check = async (selected:boolean) => {
    if(editor.isDestroyed||busy)return;
    const controller=new AbortController();
    job.current=controller;
    const {signal}=controller;
    const id=++scan.current;
    checkingPdf.current=!!pdf;
    const {doc,selection}=editor.state;
    setWorking(true);
    setBusy('Preparing sections…');
    setStale(false);
    setReview(undefined);
    setError('');
    let engine:Awaited<ReturnType<typeof startDeep>>|undefined;
    try {
      const findings:Finding[]=[];
      let words=0;
      const source=pdf?.sections??sectionsOf(doc,template,selected?selection:undefined,splitSubsections);
      const {units:sections,parts}=reviewUnits(source,paragraphs,groupShort);
      for (const [i,{text,...section}] of sections.entries()){
        signal.throwIfAborted();
        const sample=featuresFor(text);
        const wordCount=sample?.words??tokenCount(text);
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
        const status=(paragraphs?'Passage ':'Section ')+(i+1)+' of '+sections.length;
        setBusy(status);
        const neural=await engine?.analyze(text,(n,total)=>setBusy(status+' · passage '+n+' of '+total));
        signal.throwIfAborted();
        const result=measure(text,section.kind,mode==='deep'?undefined:model,neural);
        findings.push({...section,result,excerpt:pdf?text:text.slice(0,320)});
        await new Promise(resolve=>setTimeout(resolve,0));
      }
      signal.throwIfAborted();
      const paper=selected||(previous&&mode!=='deep')?undefined:
        scoreDocument(parts,findings.flatMap(f=>f.result?[f.result]:[]),documentModel);
      if(id===scan.current&&!signal.aborted)setReview({findings,words,selected,mode,paper,pdf:!!pdf,pdfPages:pdf?.pages,emptyPages:pdf?.empty,excluded:pdf?.excluded,paragraphs,checkedAt:new Date().toISOString(),
        standardVersion:mode==='deep'?undefined:previous?'v1':'v2'});
    }catch(e){
      if(!signal.aborted)setError(e instanceof Error ? e.message : 'Check failed. Try a smaller selection.');
    }finally{
      engine?.close();
      if(job.current===controller){job.current=null;setBusy('');setWorking(false);}
    }
  };

  const ready=(mode==='deep'||!!model)&&(mode==='standard'||installed);
  return (
    <section aria-label="Research AI Check" className="flex-1 overflow-y-auto px-4 py-4 text-xs leading-relaxed text-slate-600 space-y-4">
      <div>
        <div className="flex items-center gap-2 mb-1">
          <ScanText size={17} className="text-blue-950" />
          <h3 className="font-display font-semibold text-sm text-slate-950">Research AI Check</h3>
          <span className="ml-auto text-[10px] font-semibold uppercase tracking-wider text-slate-500">Beta</span>
        </div>
        {!review && <p>Compare English prose with patterns learned from human and AI-generated research writing.</p>}
      </div>

      <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 space-y-2">
        <input hidden type="file" ref={pdfFile} accept=".pdf,application/pdf" aria-label="PDF to check"
          onChange={event=>{
            const input=event.target.files?.[0];
            event.target.value='';
            if(input)void importPdf(input);
          }}/>
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-slate-900">{pdf?'Imported PDF':'Editor text'}</span>
          {pdf?<button type="button" disabled={!!busy} className="flex items-center gap-1 text-blue-900 disabled:opacity-50"
            onClick={()=>{clearResults();setPdf(undefined);}}><X size={13}/>Remove PDF</button>:
            <button type="button" disabled={!!busy} className="flex items-center gap-1 font-semibold text-blue-900 disabled:opacity-50"
              onClick={()=>pdfFile.current?.click()}><FileText size={14}/>Import PDF</button>}
        </div>
        {pdf&&<div className="space-y-1.5 text-[11px]">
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
          <p>Check column order and spacing. Your open paper stays unchanged.</p>
        </div>}
        <div role="group" aria-label="Check by" className="grid grid-cols-2 rounded-md border border-slate-200 p-0.5 gap-1 text-[11px]">
          {['Sections','Paragraphs'].map((label,i)=><button type="button" key={label} disabled={!!busy}
            className="rounded py-1 font-medium aria-pressed:bg-white aria-pressed:text-blue-950 aria-pressed:shadow-xs"
            aria-pressed={paragraphs===!!i} onClick={()=>{clearResults();setParagraphs(!!i);}}>{label}</button>)}
        </div>
        {!pdf&&<label className="flex items-center gap-2 text-[11px] font-medium text-slate-900">
          <input type="checkbox" disabled={!!busy} checked={splitSubsections}
            onChange={e=>{clearResults();setSplitSubsections(e.target.checked);}}/>Show subsections separately
        </label>}
        {!pdf&&!paragraphs&&<p className="text-[11px]">Numbered and bulleted items count as prose. {splitSubsections?'Each subsection needs 80 words for its own score.':'Subsections share their parent score.'}</p>}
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
        <p className="text-[11px] mt-1">Checks stay on this device. Closing this panel clears results and imported text.</p>
      </div>}

      {error&&<p role="alert" className="text-amber-900 break-words">{error}</p>}
      {mode!=='standard'&&deepError&&<p role="alert" className="text-amber-900 break-words">{deepError}</p>}

      {busy?<div className="flex items-center justify-between gap-1 p-2.5 bg-blue-50 rounded-lg">
        <p role="status">{busy}</p>
        {working&&<button type="button" className="text-blue-950 font-semibold" onClick={()=>job.current?.abort()}>Cancel</button>}
      </div>:<>
        {mode!=='deep'&&(!model||previous)&&<div className="space-y-2">
          <button type="button" className={previous?secondary:primary} onClick={()=>install()}>
            <Download size={14}/>{previous?'Update to English v2':'Download model'} · {(MODEL_BYTES/1000000).toFixed(2)} MB
          </button>
          <input hidden type="file" accept=".json" ref={file} aria-label="Local model file" onChange={e=>{
            const selected=e.target.files?.[0];e.target.value='';if(selected)void install(selected);
          }}/>
          <button type="button" className={secondary} onClick={()=>file.current?.click()}><FileUp size={14}/>Import model file</button>
          <p className="text-[11px]">Standard · {MODEL_FILE}</p>
        </div>}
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
          <button type="button" className={primary} onClick={()=>check(false)}>{pdf?'Check PDF':'Check paper'}</button>
          {!pdf&&hasSelection&&<button type="button" className={secondary} onClick={()=>check(true)}>Check selection</button>}
          {stale&&<p>Text changed. Run a new check for current results.</p>}
        </div>}
      </>}

      {review&&<ResearchResults review={review} editor={editor}/>}
      {!busy&&((mode!=='deep'&&model)||(mode!=='standard'&&installed))&&
        <div className="space-y-1 text-[11px] text-slate-500">
          {mode!=='deep'&&model&&<div className="flex justify-between items-center"><span>{previous?'English v1 · On device':'English v2 · On device'}</span>
            <button type="button" className="flex items-center gap-1 hover:underline" onClick={remove}><Trash2 size={11}/>Remove model</button></div>}
          {mode!=='standard'&&installed&&<div className="flex justify-between items-center"><span>Deep {deepVersion} · Model {spec.version}</span>
            <button type="button" className="flex items-center gap-1 hover:underline" onClick={()=>manageDeep('remove')}><Trash2 size={11}/>Remove Deep</button></div>}
        </div>}
      <div className="border-l-2 border-amber-400 pl-2.5 text-[11px] leading-relaxed">
        <strong className="text-slate-800">A score is not a percentage of AI authorship.</strong> Human writing can trigger high scores. Never use a result as evidence of misconduct.
      </div>

      <details className="border-t pt-3 border-slate-200 space-y-2 text-[11px]">
        <summary className="cursor-pointer font-semibold text-slate-800 text-xs">How to read a check</summary>
        <p>Below 40 is lower, 40 to under 75 is uncertain, and 75 or above is higher. The passage average weights each score by its checked word count.</p>
        <p>With at least three distinct eligible sections, the overall score gives {100*paperShare}% weight to a whole-paper check and {100*(1-paperShare)}% to the passage average. Selections, short papers and papers with duplicate sections use the passage average alone.</p>
        <p>The paper check uses wording across the checked text and the passage average. Deep also uses neural evidence. When two or more sections match draft patterns, a second check measures how consistently those patterns recur. The stronger reading supplies the whole-paper score.</p>
        <p>Whole-paper and passage results can disagree, especially with a mixture of original and generated sections. Inspect individual passages before drawing conclusions.</p>
        <p>For long introductions and body text with a draft signal, the checker averages wording features across sentence groups. A separate check looks for wording shared by generated and rewritten drafts.</p>
        <p>A strong draft match is averaged with a lower base score. When both draft checks support the match, their joint score sets a minimum for each mode. The checks share wording features, so they can make the same mistake. Conclusions, conflicting matches and matches to edited human writing keep their base scores.</p>
        <p>A low score with a distinct draft match appears as uncertain. Stricter flags marks a high result uncertain if supporting patterns are weak or if only the joint score pushed it above the threshold. The numbers stay the same.</p>
        <p>Coverage counts checked words among extracted prose. The flagged share counts words in higher-signal passages. Agreement counts where both models chose the same band. Amber highlights mean higher, lilac uncertain and blue lower.</p>
        <p>Each passage needs {MIN_WORDS} English word tokens. The editor checks a structured abstract as one block and skips metadata, citations, tables, figures, equations and reference blocks. In PDFs, headings and breaks are estimated. Check the preview for tables, headers and references.</p>
        <p>Comparisons look for patterns in generated drafts, AI-polished human writing and AI drafts rewritten by paraphrasers or humanizers. Style, subject and translation can produce similar patterns. A weak match cannot rule out editing.</p>
        <p>Only some abstracts show a closest group among GPT, Claude, Gemini, DeepSeek, Qwen and Gemma. A different model or a person could write similarly.</p>
        <p>Deep uses separate thresholds for abstracts, introductions, conclusions and body text. Its base score for conclusions and body text needs both combined and wording evidence to reach 75. Open “Why this score?” for the calculation.</p>
      </details>
      <details className="border-t pt-3 border-slate-200 space-y-2 text-[11px]">
        <summary className="cursor-pointer font-semibold text-slate-800 text-xs">Tests on published research</summary>
        <h4 className="font-semibold text-slate-900">How did the whole-paper check perform?</h4>
        <p>Standard scored {generated.high} of {generated.n} generated samples at 75 or above. Of {originals.n} human samples, {originals.under15} scored below 15 and {originals.high} reached 75 or above.</p>
        <p>The generated samples each contained an abstract, introduction and conclusion. Human samples also included longer, pre-2020 articles. Results may differ on full-length generated papers or a mixture of human and AI writing.</p>
        <h4 className="font-semibold text-slate-900">How often did each mode flag a passage?</h4>
        <table className="w-full text-left tabular-nums">
          <thead><tr><th>Samples</th><th>Std</th><th>Deep</th><th>Hybrid</th></tr></thead>
          <tbody>{testGroups.map(([label,group])=><tr key={label} className="border-t border-slate-100">
            <th className="py-1 pr-1 font-normal">{label} ({group.n.toLocaleString()})</th>
            {(['standard','deep','hybrid'] as const).map(key=><td key={key} className="pr-1">{(100*group[key].higher/group.n).toFixed(1)}%</td>)}
          </tr>)}</tbody>
        </table>
        <p>These are higher-signal rates with stricter flags off. A flag on a human sample is a false alarm. Uncertain results stay in the sample count. These rates cannot tell you the chance that a particular paper was AI-written.</p>
        <p>Research results pool three development sets of English passages. A separate TELL test used 200 articles, including humanized and paraphrased examples. Results can change sharply with a different writing style.</p>
        <p>The rewritten group includes paraphrases, back translations and humanized drafts. Each mode flagged only 1 of 20 humanized o1-pro articles in TELL.</p>
        <p>The last two rows compare 160 additional originals with generated versions. Detection was much stronger on research abstracts than on the other 80 pairs.</p>
        <h4 className="font-semibold text-slate-900">Earlier research by section</h4>
        <p>The results below predate sentence grouping and draft adjustments.</p>
        <p>Higher signals with Standard v2 and Deep {deepVersion}. More flags on generated samples and fewer on originals are better.</p>
        <table className="w-full text-left tabular-nums"><thead><tr><th>Samples</th><th>Std</th><th>Deep</th><th>Hybrid</th></tr></thead>
          <tbody>{comparisons.map(([label,t])=>
            <tr key={label} className="border-t border-slate-100"><td className="py-1 pr-1">{label} ({t.n})</td>
              <td>{t.standard}</td><td className="font-semibold text-blue-950">{t.deep}</td><td>{t.hybrid}</td></tr>
          )}</tbody>
        </table>
        <p>Tests used separate examples from DetectRL, TUM and SES, plus published journal articles. The wording classifiers trained on other examples from those datasets. Results vary with writing style and generator.</p>
        <p>In the body text test, Standard flagged {audit.groups['TUM excerpt generated'].standard} of 50 generated introduction excerpts without headings. Deep flagged {audit.groups['TUM excerpt generated'].deep}. Use section headings to give the checker context.</p>
        <h4 className="font-semibold text-slate-900">Experimental writing comparisons</h4>
        <p>The rewritten pattern matched {reviewGroups.ood_phi4_humanized_2026.rewritten} of {reviewGroups.ood_phi4_humanized_2026.n} eligible humanized Phi-4 samples across several genres. It also matched {reviewGroups['TOEFL real'].rewritten} of {reviewGroups['TOEFL real'].n} distinct human TOEFL essays.</p>
        <p>In a separate article test, that same pattern matched {externalGroups['humanized_o1-pro'].rewritten} of {externalGroups['humanized_o1-pro'].n} humanized o1-pro articles and {externalGroups['paraphrased_gpt-4o'].rewritten} of {externalGroups['paraphrased_gpt-4o'].n} paraphrased GPT-4o articles. No match can rule out AI use.</p>
        <p>The edited pattern matched {reviewGroups['DetectRL polished human'].edited} of {reviewGroups['DetectRL polished human'].n} polished abstracts but {reviewGroups['arXiv edited grammar'].edited} of {reviewGroups['arXiv edited grammar'].n} grammar edits. Light edits are easy to miss.</p>
        <p>On {reviewGroups['arXiv human'].n} original arXiv abstracts, stricter flags reduced Standard highs from {reviewGroups['arXiv human'].standard} to {reviewGroups['arXiv human'].supported}. On {reviewGroups['TUM excerpt generated'].n} generated introduction excerpts they reduced highs from {reviewGroups['TUM excerpt generated'].standard} to {reviewGroups['TUM excerpt generated'].supported}. These development results may differ on your text.</p>
        <h4 className="font-semibold text-slate-900">Additional Standard tests</h4>
        <p>Across six journals, {flagCount('PMC/papers')} open-access papers published before 2020 had a flag in at least one sampled section.</p>
        <table className="w-full text-left tabular-nums">
          <caption className="text-left pb-1">Higher signals in older papers</caption>
          <tbody>
            {(['abstract','introduction','methods','results','discussion','conclusion'] as const).map(part =>
              <tr key={part} className="border-t border-slate-100">
                <th className="py-1 font-medium capitalize">{part}</th>
                <td className="text-right">{flagCount(`PMC/${part}` as const)}</td>
              </tr>)}
          </tbody>
        </table>
        <p>On DetectRL abstracts, the checker flagged {flagCount('DetectRL/generated')} generated examples and {flagCount('DetectRL/human')} originals.</p>
        <p>Performance varies widely. It flagged {flagCount('SciHRA/abstract/generated')} GPT-4o abstracts on SciHRA and {flagCount('TUM-GPT3/abstract/generated')} GPT-3 abstracts on TUM. Counts exclude skipped text.</p>
        <p>The checker also flagged {flagCount('ScaleXI/abstract/human')} recent published abstracts labeled human by ScaleXI. Actual AI use in that set is unknown.</p>
      </details>
    </section>
  );
}
