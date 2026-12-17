import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { BookOpenCheck, Settings2, X } from 'lucide-react';
import type { Editor } from '@tiptap/core';
import type { TemplateId } from '../types/paper';
import { checkWriting, defaults, type Limits, type Warning } from '../utils/writingChecks';
import { markWriting } from '../extensions/WritingMarks';

const names={ieee:'IEEE conference',apa:'APA 7',imrad:'IMRaD',slr:'Systematic review',blank:'Blank paper'};
type Preferences={enabled:boolean; muted:string[]; limits:Limits};
const initial:Preferences={enabled:true,muted:[],limits:defaults};
export function readSettings(key:string):Preferences {
  try {
    const saved=JSON.parse(localStorage.getItem(key)??'null');
    if(Array.isArray(saved?.muted) && saved.limits?.words>0 && saved.limits?.min<=saved.limits?.max)return saved;
  } catch { /* Keep the controls available without device storage. */ }
  return initial;
}

interface WritingChecksProps {
  editor:Editor;
  template:TemplateId;
  project:string;
  workspace:React.RefObject<HTMLDivElement | null>;
  compact:boolean;
  rightOpen:boolean;
  closeRight:()=>void;
}

export function WritingChecks({editor,template,project,workspace,compact,rightOpen,closeRight}:WritingChecksProps){
  const key='scholardraft.writing.'+project+'.'+template;
  const [prefs,setPrefs]=useState(()=>readSettings(key));
  const [open,setOpen]=useState(false);
  const [selected,setSelected]=useState<string>();
  const panel=React.useRef<HTMLElement>(null);
  const [settings,setSettings]=useState(false);
  const [report,setReport]=useState<ReturnType<typeof checkWriting>>();
  const [cursor,setCursor]=useState<Record<string,number>>({});
  const {enabled,limits,muted}=prefs;
  function showPanel(){
    if(compact)closeRight();
    setOpen(true);
  }
  useEffect(()=>{
    if(compact && rightOpen)setOpen(false);
  },[compact,rightOpen]);
  useEffect(()=>{
    if(!open)setSelected(undefined);
  },[open]);
  useEffect(()=>{
    const dom=editor.view.dom;
    function pick(event:MouseEvent){
      const mark=event.target instanceof Element && event.target.closest<HTMLElement>('[data-writing-rule]');
      if(!mark)return;
      event.preventDefault();
      const id=mark.dataset.writingRule;
      showPanel();
      setSettings(false);
      setSelected(id);
      requestAnimationFrame(()=>panel.current?.querySelector('[data-rule="'+id+'"]')?.scrollIntoView({block:'nearest'}));
    }
    dom.addEventListener('contextmenu',pick);
    return ()=>dom.removeEventListener('contextmenu',pick);
  },[editor,compact,closeRight]);
  function change(patch:Partial<Preferences>){
    const next={...prefs,...patch};
    setPrefs(next);
    try { localStorage.setItem(key,JSON.stringify(next)); } catch { /* Session only. */ }
  }
  useEffect(()=>{
    let timer:number;
    function scan(){
      if(editor.isDestroyed)return;
      const next=enabled?checkWriting(editor.state.doc,template,limits):undefined;
      if(next)next.warnings=next.warnings.filter(item=>!muted.includes(item.id));
      setReport(next);
      setCursor({});
      markWriting(editor,next?.warnings??[]);
    }
    function queue(){
      window.clearTimeout(timer);
      timer=window.setTimeout(scan,280);
    }
    timer=window.setTimeout(scan,0);
    if(enabled)editor.on('update',queue);
    return ()=>{
      window.clearTimeout(timer);
      editor.off('update',queue);
    };
  },[editor,template,prefs]);
  useEffect(()=>()=>markWriting(editor,[]),[editor]);
  const warnings=report?.warnings??[];
  function jump(item:Warning){
    // Recheck positions in case typing is still within the debounce interval.
    const current=checkWriting(editor.state.doc,template,limits).warnings.find(w=>w.id===item.id);
    if(!current)return;
    const index=(cursor[item.id]??0)%current.locations.length;
    setCursor({...cursor,[item.id]:index+1});
    const target=current.locations[index];
    if('field' in target){
      const root=editor.view.dom;
      const field=target.part===undefined
        ? root.querySelector<HTMLElement>('[aria-label="'+target.field+'"]')
        : root.querySelectorAll<HTMLElement>('.node-abstractBlock textarea')[target.part];
      field?.focus({preventScroll:true});
      field?.scrollIntoView({block:'center'});
    }else{
      editor.chain().focus().setTextSelection(target).run();
      const node=editor.view.domAtPos(target.from).node;
      (node instanceof HTMLElement?node:node.parentElement)?.scrollIntoView({block:'center'});
    }
    if(compact)setOpen(false);
  }
  const showLimits=template!=='blank';
  const count=warnings.length;
  return <>
    <button type="button" aria-label="Writing checks" aria-expanded={open} onClick={()=>open?setOpen(false):showPanel()}
      className={'inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-1 font-medium '+
        (enabled && count?'bg-amber-100 text-amber-900 hover:bg-amber-200':'text-slate-700 hover:bg-slate-200')}>
      <BookOpenCheck size={14}/><span className="hidden sm:inline">Writing checks</span>
      <span aria-live="polite">{enabled?count:'Off'}</span>
    </button>
    {open&&workspace.current&&createPortal(<>
      {compact&&<button type="button" aria-label="Dismiss writing sidebar" className="absolute inset-0 z-20 bg-slate-950/25" onClick={()=>setOpen(false)}/>}
      <section ref={panel} aria-label="Live writing checks" onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();setOpen(false);}}}
      className="writing-sidebar no-print order-first z-20 font-sans w-72 xl:w-80 h-full shrink-0 flex flex-col overflow-hidden border-r border-slate-200 bg-white text-xs leading-relaxed text-slate-700 whitespace-normal select-text">
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
        <div><h2 className="text-sm font-semibold text-slate-950">Writing checks</h2>
          <p className="text-slate-500">{names[template]} · {enabled?'Live suggestions':'Paused'}</p></div>
        <div className="flex gap-2">
          <button type="button" aria-label="Writing settings" aria-expanded={settings} onClick={()=>setSettings(!settings)}
            className="p-1.5 hover:bg-slate-100 rounded"><Settings2 size={16}/></button>
          <button type="button" aria-label="Close writing checks" onClick={()=>setOpen(false)}
            className="p-1.5 hover:bg-slate-100 rounded"><X size={16}/></button>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto overscroll-contain">
        {settings&&<div className="p-4 space-y-2 bg-slate-50 border-b border-slate-200">
          <p>These choices apply to this paper on this device. Follow your journal or instructor if their requirements differ.</p>
          {showLimits&&<form onSubmit={e=>{
            e.preventDefault();
            const form=new FormData(e.currentTarget);
            const min=Number(form.get('min')),max=Number(form.get('max'));
            if(min>max)return;
            change({limits:{min,max,words:Number(form.get('words'))}});
            setSettings(false);
          }}>
            <div className="flex gap-2">
              {(['words','min','max'] as const).map((name,i)=><label className="flex-1 min-w-0 text-[11px]" key={name+limits[name]}>
                {['Abstract max','Min keywords','Max keywords'][i]}
                <input required type="number" name={name} min={name==='min'?0:1} max={9999} defaultValue={limits[name]}
                  onInput={e=>{
                    const form=e.currentTarget.form!;
                    const low=form.elements.namedItem('min') as HTMLInputElement;
                    const high=form.elements.namedItem('max') as HTMLInputElement;
                    high.setCustomValidity(+low.value>+high.value?'Maximum must be at least the minimum.':'');
                  }} className="block w-full rounded border border-slate-300 bg-white p-1.5"/>
              </label>)}
            </div>
            <button className="mt-2 font-semibold text-blue-900">Apply limits</button>
          </form>}
          <button type="button" className="text-blue-900 hover:underline" onClick={()=>{change(initial);setSettings(false);}}>Restore defaults</button>
        </div>}
        {enabled&&report&&showLimits&&report.hasAbstract&&<div className="bg-slate-50 px-4 py-2.5 border-b border-slate-200">
          <div className="flex justify-between flex-wrap gap-1 font-medium tabular-nums">
            <span>Abstract · {report.words}/{limits.words} words</span>
            <span>Keywords · {report.keywords} ({limits.min}–{limits.max})</span>
          </div>
          <p className="text-slate-500 text-[11px]">{template==='imrad'||template==='slr'?'Suggested targets only. Check your journal’s limits.':template==='apa'?'Abstracts and keywords are optional for many student papers.':'Conference guidelines can vary.'}</p>
        </div>}
        {enabled&&warnings.map(item=>{
          const expanded=selected===item.id;
          return <article key={item.id} data-rule={item.id} tabIndex={0}
            title="Right-click for dismissal options"
            onContextMenu={event=>{
              event.preventDefault();
              setSelected(item.id);
            }}
            onKeyDown={event=>{
              if(event.target===event.currentTarget && (event.key==='Enter'||event.key===' ')){
                event.preventDefault();
                setSelected(expanded?undefined:item.id);
              }
            }}
            className={'border-b border-slate-200 px-4 py-3 '+(expanded?'bg-blue-50':'hover:bg-slate-50')}>
            <div>
              <span className="flex items-center gap-2 mb-1">
                <span className="w-2 h-2 bg-amber-500 rounded-full shrink-0"/>
                <span className="flex-1 font-semibold text-slate-900">{item.title}
                  {item.example&&<span className="font-normal"> · “{item.example}”</span>}
                </span>
              </span>
              <span>{item.advice}</span>
            </div>
            <div className="flex items-center justify-between mt-2 gap-2">
              <button className="text-blue-900 font-semibold hover:underline" type="button" onClick={()=>jump(item)}>
                {item.locations.length>1?'Next match · '+((cursor[item.id]??0)%item.locations.length+1)+' of '+item.locations.length:'Go to text'}
              </button>
              {expanded&&<button type="button" aria-label={'Dismiss '+item.title} title="Hide this rule for this paper"
                onClick={()=>{setSelected(undefined);change({muted:[...muted,item.id]});}}
                className="px-2 py-1 rounded border border-slate-300 text-slate-800 bg-white hover:bg-slate-100">Dismiss</button>}
            </div>
          </article>;
        })}
        {!count&&<p className="p-4">{enabled?'No active suggestions.':'Turn on live checks to review this paper as you type.'}</p>}
      </div>
      <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3">
        <label className="flex items-center gap-2"><input type="checkbox" checked={enabled} onChange={()=>change({enabled:!enabled})} className="accent-blue-900"/>Live checks</label>
        {!!muted.length&&<button type="button" className="text-blue-900 font-medium" onClick={()=>change({muted:[]})}>Restore dismissed ({muted.length})</button>}
      </div>
      </section>
    </>,workspace.current)}
  </>;
}
