import React,{useEffect,useMemo,useState} from 'react';
import type {JSONContent} from '@tiptap/core';
import type {PaperDocumentState} from '../types/paper';
import {versions,readVersion,type Version} from '../utils/versions';

function blockText(node:JSONContent):string{
  if(node.text)return node.text;
  const content=node.content?.map(blockText).join(node.type==='paragraph'||node.type==='heading'?'':' ');
  if(content)return content;
  const attrs=node.attrs??{};
  function readable(value:unknown):string{
    if(typeof value==='string')return value.startsWith('data:image/')?'':value;
    if(!value||typeof value!=='object')return '';
    return Object.entries(value).filter(([key])=>!['id','src','chart','cellImages'].includes(key))
      .map(([,v])=>readable(v)).filter(Boolean).join(' ');
  }
  if(node.type==='academicFigure')return 'Figure: '+(attrs.caption||attrs.alt||'Untitled');
  if(node.type==='academicTable')return ['Table',attrs.title,readable(attrs.headerRows),readable(attrs.rows),attrs.footnote].filter(Boolean).join(' ');
  if(node.type==='paperHeader'||node.type==='abstractBlock')return readable(attrs.data);
  if(node.type==='paragraph')return '';
  return readable(attrs);
}
function blocks(doc:PaperDocumentState){
  return [...((doc.editorJson as JSONContent).content??[]).map(n=>({text:blockText(n),key:JSON.stringify(n)})),
    ...doc.references.map(r=>({text:r.rawText||[r.authors,r.title,r.year,r.venue,r.details].join(' '),key:JSON.stringify(r)}))];
}
// Look ahead locally to resynchronize after insertions without a quadratic diff table.
function changes(before:PaperDocumentState,after:PaperDocumentState){
  const left=blocks(before),right=blocks(after);
  const rows:{old?:string;next?:string}[]=[];
  let i=0,j=0;
  while(i<left.length||j<right.length){
    if(left[i]?.key===right[j]?.key){i++;j++;continue;}
    let a=1,b=1;
    for(let k=1;k<=32;k++){
      if(left[i]&&left[i].key===right[j+k]?.key){a=0;b=k;break;}
      if(right[j]&&right[j].key===left[i+k]?.key){b=0;a=k;break;}
    }
    for(let k=0;k<Math.max(a,b);k++){
      const old=k<a?left[i++]?.text:undefined,next=k<b?right[j++]?.text:undefined;
      rows.push(old===next?{next:'Formatting or embedded content changed · '+next}:{old,next});
    }
  }
  if((['templateId','citationStyle','paperSize','filenameMeta'] as const).some(key=>JSON.stringify(before[key])!==JSON.stringify(after[key])))
    rows.unshift({next:'Project settings changed'});
  return rows;
}
export function Versions({project,current,restore}:{project:string;current:PaperDocumentState;restore:(paper:PaperDocumentState)=>void}){
  const [list,setList]=useState<Version[]>([]);
  const [id,select]=useState('');
  const [other,compare]=useState('');
  const [name,setName]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(true);
  async function refresh(change?:Parameters<typeof versions>[1]){
    setBusy(true);
    try{
      const data=await versions(project,change);
      setList(data);select(data[0]?.id??'');compare('');setError('');setName('');
    }catch{setError('Could not access version history. Check device storage and save a project file.');}
    finally{setBusy(false);}
  }
  useEffect(()=>{void refresh()},[project]);
  const selected=list.find(v=>v.id===id);
  const target=list.find(v=>v.id===other);
  const [pair,setPair]=useState<{selected:Version;target?:Version;before:PaperDocumentState;after?:PaperDocumentState}>();
  useEffect(()=>{
    if(!selected)return;
    let cancelled=false;
    Promise.all([readVersion(selected),target?readVersion(target):undefined]).then(([before,after])=>{
      if(!cancelled)setPair({selected,target,before,after});
    }).catch(()=>{if(!cancelled)setError('Could not load this version. Reopen history to refresh the list.')});
    return ()=>{cancelled=true};
  },[selected,target]);
  const ready=pair&&pair.selected===selected&&pair.target===target?pair:undefined;
  const rows=useMemo(()=>ready?changes(ready.before,ready.after??current):[],[ready,current]);
  const options=list.map(v=><option key={v.id} value={v.id}>{v.name||'Automatic'} · {new Date(v.time).toLocaleString()}</option>);
  return <div className="space-y-4">
    <p>On this device, keep the last 10 automatic snapshots and all named versions. A changed draft is captured after opening and every five minutes while open, and when switching projects or using Save & Exit.</p>
    <form className="flex flex-wrap gap-2" onSubmit={e=>{e.preventDefault();if(name.trim())void refresh({name:name.trim(),paper:current})}}>
      <input className="border rounded p-2 grow min-w-0" aria-label="Version name" placeholder="e.g. Before peer review" maxLength={80} value={name} onChange={e=>setName(e.target.value)}/>
      <button className="bg-blue-950 text-white rounded px-4 py-2 disabled:opacity-50" disabled={busy||!name.trim()}>Save version</button>
    </form>
    {error&&<p role="alert">{error}</p>}
    {!selected?<p>{busy?'Loading versions…':'No snapshots yet.'}</p>:<>
      <div className="grid sm:grid-cols-2 gap-3">
        <label>Earlier version<select aria-label="Earlier version" className="block w-full border rounded p-2" value={id} onChange={e=>select(e.target.value)}>{options}</select></label>
        <label>Compare with<select aria-label="Compare with" className="block w-full border rounded p-2" value={other} onChange={e=>compare(e.target.value)}><option value="">Current draft</option>{options}</select></label>
      </div>
      <div className="flex gap-4 flex-wrap font-semibold">
        <button disabled={busy||!ready} className="text-blue-900" onClick={()=>ready&&restore(ready.before)}>Restore earlier version as new project</button>
        <button disabled={busy} className="text-red-800" onClick={()=>{if(confirm('Delete this earlier snapshot permanently?'))void refresh({remove:id})}}>Delete earlier version</button>
      </div>
      {!ready?<p>Loading comparison...</p>:<h3 className="font-semibold">{rows.length} changed blocks · Earlier (−) / Comparison (+)</h3>}
      {rows.map(({old,next},index)=><div key={index} className="break-words whitespace-pre-wrap">
        {old!==undefined&&<div className="bg-red-50 text-red-900 p-2">− {old||'Empty block'}</div>}
        {next!==undefined&&<div className="bg-emerald-50 text-emerald-900 p-2">+ {next||'Empty block'}</div>}
      </div>)}
    </>}
  </div>;
}
