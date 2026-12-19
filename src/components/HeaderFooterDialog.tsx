import React, {useEffect, useRef, useState} from 'react';
import {createPortal,flushSync} from 'react-dom';
import type {Editor} from '@tiptap/core';
import {closeHistory} from '@tiptap/pm/history';
import {X} from 'lucide-react';
import {areas,positions,pageSettings,pageText,type Area,type PageLine,type PageSettings} from '../extensions/PageHeaderFooter';

const emptyLine=():PageLine=>({left:'',center:'',right:''});
const empty=():PageSettings=>({header:emptyLine(),footer:emptyLine(),skipFirst:false});

export function HeaderFooterDialog({editor,apa,close}:{editor:Editor;apa:boolean;close:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  const active=useRef<HTMLInputElement|null>(null);
  const [layout]=useState(()=>{
    const prose=editor.view.dom;
    const font=prose.closest('.paper-template-slr')?'Georgia':'Times New Roman';
    const context=document.createElement('canvas').getContext('2d')!;
    context.font='10pt "'+font+'", serif';
    return {width:prose.clientWidth,font,context};
  });
  const [settings,set]=useState(()=>{
    const saved=pageSettings(editor.state.doc.attrs);
    if(saved)return saved;
    const initial=empty();
    const title=editor.state.doc.content.content.find(node=>node.type.name==='paperHeader');
    if(apa&&title){
      initial.header.left=String(title.attrs.data?.runningHead??'').toUpperCase();
      initial.header.right='{page}';
    }
    return initial;
  });
  useEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    el.querySelector('input')?.focus();
    return ()=>el.close();
  },[]);

  function change(area:Area,position:keyof PageLine,value:string){
    set(prev=>({...prev,[area]:{...prev[area],[position]:value}}));
  }
  function insert(token:string){
    const input=active.current;
    if(!input)return;
    const start=input.selectionStart??0;
    const end=input.selectionEnd??start;
    const value=input.value.slice(0,start)+token+input.value.slice(end);
    // Restore the caret before the next keystroke, even on a busy frame.
    flushSync(()=>change(input.dataset.area as Area,input.dataset.position as keyof PageLine,value));
    input.focus();
    input.setSelectionRange(start+token.length,start+token.length);
  }
  // Reserve three digits for counters and a small gap between populated fields.
  function fits(line:PageLine){
    const [left,center,right]=positions.map(pos=>layout.context.measureText(pageText(line[pos],888,888)).width);
    const gap=12;
    return center ? center+2*Math.max(left,right)+(left||right?2*gap:0)<=layout.width
      : left+right+(left&&right?gap:0)<=layout.width;
  }
  const invalid=areas.filter(area=>!fits(settings[area]));
  function apply(e:React.FormEvent){
    e.preventDefault();
    if(invalid.length)return;
    const filled=areas.some(area=>positions.some(pos=>settings[area][pos]));
    const data=filled||apa?settings:null;
    editor.view.dispatch(closeHistory(editor.state.tr.setDocAttribute('pageHeaderFooter',data)));
    close();
  }
  return createPortal(<dialog ref={dialog} aria-label="Header & Footer" className="sd-dialog"
    style={{width:'min(600px,94vw)'}} onCancel={close} onKeyDown={e=>e.stopPropagation()} onMouseDown={e=>e.stopPropagation()}>
    <form onSubmit={apply} className="p-5 sm:p-6">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-slate-950">Header &amp; Footer</h2>
        <button type="button" aria-label="Close" onClick={close} className="rounded p-1 hover:bg-slate-100"><X size={18}/></button>
      </div>
      <p className="mt-1 text-sm text-slate-600">Text repeats in the page margins. Select a field to insert a page number or count.</p>
      <div className="my-4 flex flex-wrap gap-2">
        {(['{page}','{pages}'] as const).map((token,i)=><button key={token} type="button"
          className="rounded-md border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-900 hover:bg-blue-100"
          onMouseDown={e=>e.preventDefault()} onClick={()=>insert(token)}>{i?'Page count':'Page number'}</button>)}
      </div>
      {areas.map(area=><fieldset key={area} className="mb-4 min-w-0">
        <legend className="mb-1 font-semibold capitalize">{area}</legend>
        <div className="grid grid-cols-3 gap-2">{positions.map(pos=>
          <label key={pos} className="min-w-0 text-xs capitalize text-slate-600">{pos}
            <input data-area={area} data-position={pos} aria-label={area+' '+pos}
              style={{textAlign:pos}} value={settings[area][pos]} onFocus={e=>active.current=e.target}
              onChange={e=>change(area,pos,e.target.value)}/>
          </label>)}</div>
        {invalid.includes(area)
          ? <p role="alert" className="mt-2 text-xs text-red-700">The {area} won’t fit on one line. Shorten the text or leave the center blank.</p>
          : <svg viewBox={`0 0 ${layout.width} 32`} aria-label={area+' preview'} className="mt-2 w-full rounded-md bg-slate-50">
              {positions.map((pos,i)=><text key={pos} x={i*layout.width/2} y={21} textAnchor={(['start','middle','end'] as const)[i]}
                style={{fontFamily:layout.font,fontSize:'10pt',whiteSpace:'pre'}}>{pageText(settings[area][pos],2,5)}</text>)}
            </svg>}
      </fieldset>)}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <label className="flex items-center gap-2"><input style={{width:'auto',margin:0}} type="checkbox" checked={settings.skipFirst}
          onChange={e=>set({...settings,skipFirst:e.target.checked})}/>Skip first page</label>
        <span className="text-slate-500">Preview of page 2 of 5</span>
      </div>
      <div className="mt-5 flex items-center gap-2 border-t border-slate-200 pt-4 text-sm">
        <button type="button" className="mr-auto text-red-700 hover:underline" onClick={()=>set(empty())}>Clear all</button>
        <button type="button" className="rounded-md border border-slate-300 px-3 py-2" onClick={close}>Cancel</button>
        <button type="submit" disabled={!!invalid.length} className="disabled:opacity-50 rounded-md bg-blue-900 px-4 py-2 font-medium text-white hover:bg-blue-800">Apply</button>
      </div>
    </form>
  </dialog>,document.body);
}
