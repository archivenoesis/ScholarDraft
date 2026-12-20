import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Lock,Unlock,RotateCcw,X} from 'lucide-react';
import type {FigureAdjustment,FigureCrop,FigureWidthMode} from '../types/paper';
import {centeredCrop,clamp,croppedRatio,defaultWidth,dragCrop,fullCrop,loadFigure,maxHeight,renderCrop,type Grip} from '../utils/figures';

const grips=['nw','n','ne','e','se','s','sw','w'] as const;
const edges=['left','right','top','bottom'] as const;
const opposite={left:'right',right:'left',top:'bottom',bottom:'top'} as const;
const title=(word:string)=>word[0].toUpperCase()+word.slice(1);
const rounded=(n:number)=>Math.round(n*100)/100;

type Props={
  available:number; mode:FigureWidthMode; original:string; settings?:FigureAdjustment|null;
  close:()=>void;
  apply:(changes:{src:string;originalSrc:string|null;adjustment:FigureAdjustment|null})=>void;
};

export function FigureAdjustments({available,mode,original,settings,close,apply}:Props){
  const modal=useRef<HTMLDialogElement>(null);
  const [source,setSource]=useState<HTMLImageElement>();
  const [error,setError]=useState(false);
  const [crop,setCrop]=useState<FigureCrop>(settings??fullCrop);
  const [shape,setShape]=useState(0);
  const [width,setWidth]=useState(settings?.width??defaultWidth(mode));
  const [height,setHeight]=useState(settings?.height??100);
  const [locked,setLocked]=useState(settings?!!settings.locked:true);
  const drag=useRef<{rect:DOMRect;initial:FigureCrop;x:number;y:number;grip:Grip;id:number}|null>(null);
  useEffect(()=>{
    const el=modal.current!;
    el.showModal();
    let active=true;
    loadFigure(original).then(img=>{if(active)setSource(img)}).catch(()=>{if(active)setError(true)});
    return ()=>{active=false;el.close()};
  },[original]);
  const aspect=source?source.naturalWidth/source.naturalHeight:1;
  const ratio=croppedRatio(crop,aspect);
  const limit=locked?Math.min(100,maxHeight*ratio*100/available):100;
  const shownWidth=Math.min(width,limit);
  const shownHeight=locked?available*shownWidth/100/ratio:height;
  const percentRatio=shape===-1?1:shape?shape/aspect:undefined;
  const horizontal=100-crop.left-crop.right,vertical=100-crop.top-crop.bottom;
  function nudge(e:React.KeyboardEvent,grip:Grip){
    if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
    e.preventDefault();
    const delta=e.shiftKey?5:1;
    setCrop(dragCrop(crop,grip,e.key==='ArrowLeft'?-delta:e.key==='ArrowRight'?delta:0,
      e.key==='ArrowUp'?-delta:e.key==='ArrowDown'?delta:0,percentRatio));
  }
  function commit(){
    if(!source)return;
    const {left,right,top,bottom}=crop;
    const frame={left,right,top,bottom,locked,width:rounded(shownWidth),height:Math.max(1,Math.round(shownHeight))};
    try{apply(renderCrop(source,original,frame))}catch{setError(true)}
  }
  return createPortal(<dialog ref={modal} aria-label="Crop and resize" onCancel={e=>{e.stopPropagation();close()}}
    onMouseDown={e=>e.stopPropagation()} onKeyDown={e=>e.stopPropagation()}
    className="no-print m-auto max-h-[94dvh] w-[min(880px,96vw)] rounded-2xl bg-white font-sans text-slate-900 shadow-xl backdrop:bg-slate-950/45">
    <div className="sticky top-0 z-10 flex justify-between items-center px-5 py-3 border-b border-slate-200 bg-white">
      <h2 className="text-base font-semibold">Crop and resize</h2>
      <button type="button" onClick={close} aria-label="Close image editor" className="p-1"><X size={18}/></button>
    </div>
    <div className="grid gap-5 p-5 md:grid-cols-[minmax(0,1fr)_240px]">
      <div className="min-w-0">
        <div className="flex flex-wrap gap-1.5 items-center mb-3 text-xs">
          {[[0,'Free'],[-1,'Original'],[1,'1:1'],[4/3,'4:3'],[16/9,'16:9'],[.75,'3:4']].map(([value,label])=>
            <button type="button" key={value} aria-pressed={shape===value}
              className="rounded-md bg-slate-100 px-2 py-1.5 font-medium aria-pressed:bg-blue-950 aria-pressed:text-white"
              onClick={()=>{setShape(+value);if(value)setCrop(centeredCrop(crop,value===-1?1:+value/aspect))}}>{label}</button>)}
          <button type="button" className="ml-auto py-1 font-semibold text-blue-900" onClick={()=>{setShape(0);setCrop(fullCrop)}}>Reset crop</button>
        </div>
        <div className="flex h-[clamp(220px,44dvh,420px)] items-center justify-center rounded-lg bg-slate-100 p-5">
          {source&&<div className="relative inline-flex max-h-full max-w-full select-none touch-none cursor-crosshair bg-white shadow-md"
            style={{aspectRatio:aspect,width:'min(100%, calc((clamp(220px, 44dvh, 420px) - 40px) * '+aspect+'))'}}
            onPointerDown={e=>{
              if(e.button!==0||!e.isPrimary)return;
              e.preventDefault();
              const grip=(e.target as Element).closest<HTMLElement>('[data-grip]')?.dataset.grip as Grip|undefined;
              const rect=e.currentTarget.getBoundingClientRect();
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current={initial:crop,grip:grip??'move',rect,x:e.clientX,y:e.clientY,id:e.pointerId};
              if(!grip){
                const next=dragCrop(crop,'move',100*(e.clientX-rect.left)/rect.width-crop.left-horizontal/2,
                  100*(e.clientY-rect.top)/rect.height-crop.top-vertical/2);
                drag.current.initial=next;setCrop(next);
              }
            }}
            onPointerMove={e=>{
              const d=drag.current;
              if(!d||d.id!==e.pointerId)return;
              setCrop(dragCrop(d.initial,d.grip,100*(e.clientX-d.x)/d.rect.width,100*(e.clientY-d.y)/d.rect.height,percentRatio));
            }}
            onPointerCancel={()=>{if(drag.current)setCrop(drag.current.initial);drag.current=null}}
            onLostPointerCapture={()=>{drag.current=null}}>
            <img className="block pointer-events-none absolute inset-0 w-full h-full" draggable={false} src={original} alt="Original figure"/>
            <div className="absolute inset-0 overflow-hidden pointer-events-none">
              <div className="absolute" style={{inset:crop.top+'% '+crop.right+'% '+crop.bottom+'% '+crop.left+'%',boxShadow:'0 0 0 2000px #0f172a99'}}/>
            </div>
            <div className="absolute cursor-move outline-2 outline-white focus-visible:ring-4 ring-blue-500"
              data-grip="move" tabIndex={0} aria-label="Move crop" role="group" onKeyDown={e=>nudge(e,'move')}
              style={{inset:crop.top+'% '+crop.right+'% '+crop.bottom+'% '+crop.left+'%'}}>
              {[1,2].map(i=><React.Fragment key={i}>
                <span className="absolute h-full border-l border-white/70" style={{left:i*100/3+'%'}}/>
                <span className="absolute w-full border-t border-white/70" style={{top:i*100/3+'%'}}/>
              </React.Fragment>)}
              {grips.map(g=><button key={g} type="button" aria-label={'Crop handle '+g} data-grip={g}
                className="absolute grid size-6 place-items-center -translate-x-1/2 -translate-y-1/2"
                style={{left:g.includes('w')?'0':g.includes('e')?'100%':'50%',top:g.includes('n')?'0':g.includes('s')?'100%':'50%',cursor:g+'-resize'}}
                onKeyDown={e=>{e.stopPropagation();nudge(e,g)}}>
                <span className="block size-3 rounded-[3px] border-2 border-white bg-blue-800 shadow-[0_0_3px_#10254e]"/>
              </button>)}
            </div>
          </div>}
        </div>
        <p className="mt-2 text-xs text-slate-600">Drag an edge or corner to crop. Drag inside to move the selection. Arrow keys fine-tune it.</p>
      </div>
      <div className="space-y-3 text-xs">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold text-sm">Size on page</h3>
          <span className="tabular-nums text-slate-500">{Math.round(shownWidth*available/100)} × {Math.round(shownHeight)} px</span>
        </div>
        <div className="flex items-center justify-center h-28 rounded-md border border-slate-200 bg-slate-50 px-2">
          {source&&<div className="relative overflow-hidden bg-white shadow-sm" aria-label="Figure preview" role="img"
            style={{width:shownWidth+'%',aspectRatio:(shownWidth*available/100)/shownHeight,maxWidth:(shownWidth*available/100)*102/shownHeight}}>
            <img src={original} alt="" className="absolute max-w-none" style={{width:10000/horizontal+'%',height:10000/vertical+'%',left:-100*crop.left/horizontal+'%',top:-100*crop.top/vertical+'%'}}/>
          </div>}
        </div>
        <label className="flex items-center gap-1.5 text-blue-950">
          <input type="checkbox" className="accent-blue-900" checked={locked} onChange={e=>{
            setWidth(shownWidth);setHeight(Math.round(shownHeight));setLocked(e.target.checked);
          }}/>{locked?<Lock size={13}/>:<Unlock size={13}/>} Lock proportions
        </label>
        <label className="block font-medium">Width <span className="float-right tabular-nums">{Math.round(shownWidth)}%</span>
          <input aria-label="Width" type="range" className="mt-1.5 w-full accent-blue-900" min={Math.min(5,limit)} max={limit} step="any" value={shownWidth}
            onChange={e=>setWidth(e.target.valueAsNumber)}/>
        </label>
        <label className="block font-medium">Height <span className="float-right tabular-nums">{Math.round(shownHeight)} px</span>
          <input aria-label="Height" type="range" className="mt-1.5 w-full accent-blue-900" min={Math.min(16,available*limit/100/ratio)}
            max={locked?Math.min(maxHeight,available/ratio):maxHeight} step="any" value={shownHeight}
            onChange={e=>locked?setWidth(100*ratio*e.target.valueAsNumber/available):setHeight(e.target.valueAsNumber)}/>
        </label>
        <div className="grid grid-cols-2 gap-x-4 gap-y-2 border-t border-slate-200 pt-3">
          <h3 className="col-span-2 font-semibold">Trim edges (%)</h3>
          {edges.map(edge=><label key={edge} className="flex items-center justify-between gap-1">{title(edge)}
            <input type="number" aria-label={title(edge)} className="w-16 rounded border border-slate-300 p-1 text-right" min={0} max={rounded(98-crop[opposite[edge]])} step="any"
              value={rounded(crop[edge])} onChange={e=>{setShape(0);setCrop({...crop,[edge]:clamp(e.target.valueAsNumber||0,0,98-crop[opposite[edge]])})}}/>
          </label>)}
        </div>
      </div>
    </div>
    {error&&<p role="alert" className="text-red-700 text-xs px-5">Could not edit this image. Try a local PNG or JPEG.</p>}
    <div className="sticky bottom-0 flex items-center gap-4 text-sm px-5 py-3 border-t border-slate-200 bg-white">
      <button type="button" className="mr-auto inline-flex gap-1 items-center text-blue-900" onClick={()=>apply({src:original,originalSrc:null,adjustment:null})}>
        <RotateCcw size={14}/>Restore original
      </button>
      <button type="button" onClick={close}>Cancel</button>
      <button type="button" disabled={!source} className="rounded-md bg-blue-900 px-4 py-2 text-white disabled:opacity-50" onClick={commit}>Apply</button>
    </div>
  </dialog>,document.body);
}
