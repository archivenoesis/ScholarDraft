import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { RotateCcw, X } from 'lucide-react';

type Trim = {left:number;right:number;top:number;bottom:number};
type Adjustment = Trim & {width:number;height:number};
const uncropped:Trim={left:0,right:0,top:0,bottom:0};
const clamp=(n:number,min:number,max:number)=>Math.min(max,Math.max(min,Math.round(n)));

export function FigureAdjustments({image,original,settings,close,apply}:{
  image:HTMLImageElement;
  original:string;
  settings?:Adjustment;
  close:()=>void;
  apply:(changes:{src:string;originalSrc:string|null;adjustment:Adjustment|null})=>void;
}){
  const modal=useRef<HTMLDialogElement>(null);
  const preview=useRef<HTMLCanvasElement>(null);
  const [source,setSource]=useState<HTMLImageElement>();
  const [error,setError]=useState(false);
  const [locked,setLocked]=useState(false);
  const available=Math.max(1,(image.parentElement?.clientWidth??image.offsetWidth)-12);
  const [frame,setFrame]=useState<Adjustment>(()=>settings??{...uncropped,
    width:clamp(image.offsetWidth*100/available,5,100),height:clamp(image.offsetHeight,16,415)});
  useEffect(()=>{
    const el=modal.current!;
    el.showModal();
    const img=new Image();
    img.onload=()=>setSource(img);
    img.onerror=()=>setError(true);
    img.src=original;
    return ()=>{el.close();img.onload=null;img.onerror=null;};
  },[original]);
  const w=available*frame.width/100,h=frame.height;
  function draw(canvas:HTMLCanvasElement,src:HTMLImageElement,scale:number){
    const x=src.naturalWidth/100,y=src.naturalHeight/100;
    canvas.width=Math.max(1,Math.round(w*scale));
    canvas.height=Math.max(1,Math.round(h*scale));
    const ctx=canvas.getContext('2d')!;
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(src,frame.left*x,frame.top*y,(100-frame.left-frame.right)*x,
      (100-frame.top-frame.bottom)*y,0,0,canvas.width,canvas.height);
  }
  useEffect(()=>{
    if(source)draw(preview.current!,source,Math.min(2,880/w,500/h));
  },[source,frame]);
  function change(key:keyof Adjustment,value:number){
    const next={...frame,[key]:value};
    // Trimming removes the corresponding page area without stretching the remaining image.
    if(key==='left'||key==='right')next.width=clamp(frame.width*(100-next.left-next.right)/(100-frame.left-frame.right),5,100);
    if(key==='top'||key==='bottom')next.height=clamp(h*(100-next.top-next.bottom)/(100-frame.top-frame.bottom),16,415);
    if(locked&&(key==='width'||key==='height')){
      const scale=Math.max(5/frame.width,16/h,Math.min(100/frame.width,415/h,value/frame[key]));
      next.width=Math.round(frame.width*scale);
      next.height=Math.round(h*scale);
    }
    setFrame(next);
  }
  function slider(key:keyof Adjustment,label:string,min:number,max:number,unit='%'){
    return <label className="block text-xs font-medium">
      <span className="flex justify-between">{label}<span className="text-blue-900 tabular-nums">{frame[key]}{unit}</span></span>
      <input aria-label={label} type="range" className="mt-1 w-full accent-blue-900" min={min} max={max} value={frame[key]} onChange={e=>change(key,e.target.valueAsNumber)}/>
    </label>;
  }
  return createPortal(<dialog ref={modal} aria-label="Crop and resize" onCancel={close}
    onMouseDown={e=>e.stopPropagation()} onKeyDown={e=>e.stopPropagation()}
    className="m-auto max-h-[92vh] w-[min(550px,95vw)] rounded-2xl bg-white p-5 font-sans text-slate-900 shadow-xl backdrop:bg-slate-950/40">
    <div className="flex justify-between items-center">
      <h2 className="font-semibold">Crop and resize</h2>
      <button type="button" onClick={close} aria-label="Close image editor"><X size={18}/></button>
    </div>
    <div className="my-4 flex h-52 items-center justify-center rounded-lg border border-slate-200 bg-slate-100 p-3">
      <canvas ref={preview} className="max-h-full max-w-full bg-white shadow-sm" aria-label="Figure preview"/>
    </div>
    <p className="mb-2 text-sm font-semibold">Trim edges</p>
    <div className="grid grid-cols-2 gap-x-6 gap-y-2">
      {slider('left','Left',0,95-frame.right)}{slider('right','Right',0,95-frame.left)}
      {slider('top','Top',0,95-frame.bottom)}{slider('bottom','Bottom',0,95-frame.top)}
    </div>
    <div className="mb-3 mt-4 flex justify-between border-t border-slate-200 pt-3">
      <p className="text-sm font-semibold">Size on page</p>
      <label className="inline-flex gap-2 text-xs"><input type="checkbox" checked={locked} onChange={e=>setLocked(e.target.checked)}/>Lock proportions</label>
    </div>
    <div className="grid grid-cols-2 gap-6">
      {slider('width','Width',5,100)}{slider('height','Height',16,415,' px')}
    </div>
    {error&&<p role="alert" className="text-red-700 text-xs">Could not edit this image. Try importing a local PNG or JPEG.</p>}
    <div className="mt-4 flex items-center gap-3 text-sm">
      <button type="button" className="mr-auto inline-flex gap-1 items-center text-blue-900" onClick={()=>apply({src:original,originalSrc:null,adjustment:null})}>
        <RotateCcw size={14}/>Restore original
      </button>
      <button type="button" onClick={close}>Cancel</button>
      <button type="button" disabled={!source} className="rounded-md bg-blue-900 px-4 py-2 text-white disabled:opacity-50"
        onClick={()=>{
          if(!source)return;
          try{
            const canvas=document.createElement('canvas');
            draw(canvas,source,Math.min(4,2400/Math.max(w,h)));
            apply({src:canvas.toDataURL('image/png'),originalSrc:original,adjustment:frame});
          }catch{setError(true);}
        }}>Apply</button>
    </div>
  </dialog>,document.body);
}
