import React,{useState} from 'react';
import type {Editor} from '@tiptap/core';
import type {PaperDocumentState,DocumentStats} from '../types/paper';
import {auditReferences} from '../utils/referenceAudit';
import {checkWriting,type Location} from '../utils/writingChecks';
import {readSettings} from './WritingChecks';
import {toRoman} from '../utils/academicHelpers';
import {assetLabel,panelTargets,type AssetKind} from '../utils/crossReferences';

type Issue={message:string;pos?:number;refId?:string;target?:Location};
type Props={editor:Editor;paper:Pick<PaperDocumentState,'references'|'citationStyle'|'templateId'>;project:string;stats:DocumentStats;close:()=>void;references:(id?:string)=>void};

export function Readiness({editor,paper,project,stats,close,references}:Props){
  const {templateId:template}=paper;
  const key='scholardraft.limits.'+project;
  const [limits,setLimits]=useState(()=>{
    try{return [0,1].map(i=>Number(JSON.parse(localStorage.getItem(key)||'[]')[i])||0)}catch{return [0,0]}
  });
  const [storageError,setStorageError]=useState(false);
  const doc=editor.state.doc;
  const checks=React.useMemo(()=>{
    const groups=new Map<string,Issue[]>();
    function rule(name:string){
      const items:Issue[]=[];
      groups.set(name,items);
      return (message:string,where:Partial<Issue>={})=>items.push({message,...where});
    }
    const structure=rule('Manuscript structure'),place=rule('Placeholders'),caption=rule('Captions and titles');
    const links=rule('Cross-references'),mention=rule('Figure and table mentions'),terms=rule('Terminology'),abbr=rule('Abbreviations');
    const assets:{kind:AssetKind;pos:number;id:string;label:string}[]=[];
    const calls:{key:string;pos:number;panelId?:string}[]=[];
    const panels=new Map<string,ReturnType<typeof panelTargets>>();
    const headings:string[]=[],texts:{text:string;pos:number}[]=[];
    const counts={academicTable:0,academicFigure:0};
    const numbering=rule('Numbering');
    let sectionNumber=0;
    let hasTitle=false;
    const body:{text:string;pos:number}[]=[];
    doc.descendants((node,pos)=>{
      const kind=node.type.name,a=node.attrs;
      if(kind==='academicFigure'||kind==='academicTable'){
        const label=assetLabel(kind,++counts[kind],template);
        assets.push({kind,pos,id:a.id,label});
        if(kind==='academicFigure')panels.set(kind+':'+a.id,panelTargets(a.panels));
        const text=String((kind==='academicFigure'?a.caption:a.title)||'').trim();
        if(!text)caption(label+' needs a caption or title',{pos});
        else texts.push({text,pos});
      }
      if(kind==='crossReference')calls.push({key:a.kind+':'+a.targetId,pos,panelId:a.panelId});
      if(kind==='paragraph')body.push({text:node.textContent,pos});
      if(kind==='heading'){
        headings.push(node.textContent);
        if(a.level===2){
          const prefix=(template==='ieee'?/^[IVXLCDM]+(?=\.\s)/:/^\d+(?=\.\s)/).exec(node.textContent);
          if(prefix){
            sectionNumber++;
            const expected=template==='ieee'?toRoman(sectionNumber):String(sectionNumber);
            if(prefix[0]!==expected)numbering('Check section '+prefix[0]+'. Expected '+expected+'.',{pos});
          }
        }
      }
      if(kind==='paperHeader')hasTitle=!!a.data?.title?.trim();
      if(kind==='abstractBlock'||kind==='paperHeader'){
        const d=a.data??{};
        texts.push({text:[d.title,d.abstract,...Object.values(d.structuredAbstract??{}),d.keywords].filter(Boolean).join(' '),pos});
      }
      if(kind==='paragraph'||kind==='heading')texts.push({text:node.textContent,pos});
    });
    if(!body.some(row=>row.text.trim()))structure('Add manuscript body text',{pos:0});
    if(template!=='blank'&&!hasTitle)structure('Add a manuscript title',{pos:0});
    if(template==='imrad')for(const section of ['Introduction','Methods','Results','Discussion']){
      if(!headings.some(h=>h.toLowerCase().includes(section==='Methods'?'method':section.toLowerCase())))structure('Check for a missing '+section+' heading',{pos:doc.firstChild?0:undefined});
    }
    const keys=new Set<string>(),used=new Set(calls.map(c=>c.key));
    const mentions=new Set<string>();
    const labels=new Set(assets.map(asset=>asset.label));
    for(const {text,pos} of body){
      for(const m of text.matchAll(/\b(fig(?:ure)?\.?|table)\s*([1-9]\d*|[IVXLCDM]+)\b/gi)){
        const table=m[1].toLowerCase()==='table';
        const n=m[2].toUpperCase();
        mentions.add((table?'academicTable':'academicFigure')+n);
        const count=table?counts.academicTable:counts.academicFigure;
        if(/^\d+$/.test(n)?Number(n)>count:table&&template==='ieee'&&m[2]===n&&!labels.has('Table '+n))
          numbering('Check number in '+m[0]+' against the manuscript',{pos});
      }
    }
    const prose=texts.map(t=>t.text).join('\n');
    for(const {kind,id,pos,label} of assets){
      const key=kind+':'+id;
      if(!id||keys.has(key))links(label+' has a missing or duplicate link ID',{pos});
      keys.add(key);
      const number=label.split(' ').pop();
      if(!used.has(key)&&!mentions.has(kind+number))
        mention('Check whether '+label+' is mentioned in the text',{pos});
    }
    doc.descendants(node=>{
      if(['academicEquation','academicAlgorithm','heading'].includes(node.type.name)&&node.attrs.id)
        keys.add(node.type.name+':'+node.attrs.id);
      return !node.isTextblock;
    });
    for(const {key,pos,panelId} of calls){
      if(!keys.has(key)||panelId&&!panels.get(key)?.some(p=>p.id===panelId))links('Broken cross-reference',{pos});
    }
    const seen=new Set<string>();
    for(const {text,pos} of texts){
      const marker=text.match(/\b(?:TODO|FIXME|TBD|XXX)\b|\[insert[^\]]*\]|lorem ipsum/i);
      if(marker)place('Review “'+marker[0]+'”',{pos});
      for(const match of text.matchAll(/\b[A-Z]{2,6}\b/g)){
        const word=match[0];
        if(seen.has(word)||/^(IEEE|APA|USA|UK|PDF|TODO|FIXME|TBD|XXX|[IVX]+)$/.test(word))continue;
        seen.add(word);
        if(text[match.index!-1]!=='('&&!/^\s*\([^)]+\)/.test(text.slice(match.index!+word.length)))abbr('Check first definition of '+word,{pos});
      }
    }
    const variants=new Map<string,string[]>();
    for(const word of new Set(prose.toLowerCase().match(/\b[a-z]{2,}-[a-z]{3,}\b/g)??[])){
      const joined=word.replace('-','');
      const forms=variants.get(joined)??[];
      forms.push(word);
      variants.set(joined,forms);
    }
    for(const {text,pos} of texts){
      if(!variants.size)break;
      for(const [joined] of text.toLowerCase().matchAll(/\b[a-z]{5,}\b/g)){
        const forms=variants.get(joined);
        if(!forms)continue;
        for(const word of forms)terms('Review spelling of '+word+' / '+joined,{pos});
        variants.delete(joined);
      }
    }
    const cite=rule('Citations and references');
    for(const issue of auditReferences(doc,paper.references,paper.citationStyle).issues)
      cite(issue.message,{pos:issue.from,refId:issue.id});
    const prefs=readSettings('scholardraft.writing.'+project+'.'+template);
    const writing=checkWriting(doc,template,prefs.limits);
    if(!writing.hasAbstract&&template!=='blank'&&template!=='apa')structure('Add an abstract',{pos:0});
    if(prefs.enabled){
      const style=rule('Writing and abstract limits');
      for(const w of writing.warnings)if(!prefs.muted.includes(w.id))style(w.title+' · '+w.advice,{target:w.locations[0]});
    }
    return groups;
  },[doc,template,project,paper.references,paper.citationStyle]);
  const groups=new Map(checks);
  const totals=[stats.wordCount,stats.pageCount],units=['words','pages'];
  limits.forEach((limit,i)=>{
    if(limit>0){
      groups.set('Maximum '+limit+' '+units[i],totals[i]>limit
        ? [{message:'Over by '+(totals[i]-limit)+' '+units[i],pos:0}] : []);
    }
  });
  const passed=[...groups.values()].filter(items=>!items.length).length;
  const summary=Math.round(100*passed/groups.size)+' / 100 · '+passed+' of '+groups.size+' categories clear';
  function jump(issue:Issue){
    close();
    requestAnimationFrame(()=>{
      if(!editor.isDestroyed&&editor.state.doc===doc)navigate(issue);
    });
  }
  function navigate({pos,target,refId}:Issue){
    if(refId||(!target&&pos==null)){references(refId);return}
    if(target&&'field' in target){
      const root=editor.view.dom;
      const field=target.part===undefined?root.querySelector<HTMLElement>('[aria-label="'+target.field+'"]'):root.querySelectorAll<HTMLElement>('.node-abstractBlock textarea')[target.part];
      field?.focus();field?.scrollIntoView({block:'center'});return;
    }
    if(target)editor.chain().focus().setTextSelection(target).run();
    const at=target?.from??pos??0;
    const node=editor.view.nodeDOM(at)??editor.view.domAtPos(at).node;
    (node instanceof HTMLElement?node:node.parentElement)?.scrollIntoView({block:'center'});
  }
  function download(){
    const text=['Manuscript readiness',summary,...Array.from(groups,([title,items])=>title+' · '+(items.length?items.map(i=>i.message).join('\n  '):'Clear'))].join('\n\n');
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));
    a.download='manuscript-readiness.txt';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
  }
  return <div className="space-y-3">
    <div className="bg-blue-950 text-white p-4 rounded-lg">
      <strong className="text-lg">{summary}</strong>
      <p className="text-blue-100">Local checks can miss issues. This score does not predict acceptance.</p>
      <button className="underline mt-2" onClick={download}>Export report</button>
    </div>
    <div className="flex flex-wrap gap-3">{units.map((unit,i)=><label key={unit}>{totals[i]} {unit} · Maximum
      <input className="ml-2 w-24 rounded border p-1" type="number" min="1" placeholder="Optional" value={limits[i]||''} onChange={e=>{
        const next=limits.slice();next[i]=Math.max(0,Math.floor(Number(e.target.value)));setLimits(next);
        try{localStorage.setItem(key,JSON.stringify(next))}catch{setStorageError(true)}
      }}/></label>)}</div>
    {storageError&&<p>Limits could not be saved on this device.</p>}
    {[...groups].sort((a,b)=>b[1].length-a[1].length).map(([name,items])=><section key={name} className="border-t pt-2">
      <h3 className="font-semibold">{name} <span className={items.length?'text-amber-800':'text-emerald-800'}>{items.length||'✓ Clear'}</span></h3>
      {items.map((issue,i)=><button key={i} className="block w-full text-left p-2 text-blue-900 hover:bg-blue-50" onClick={()=>jump(issue)}>↗ {issue.message}</button>)}
    </section>)}
  </div>;
}
