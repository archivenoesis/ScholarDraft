import React,{useRef} from 'react';
import {ArrowLeft,ArrowRight,ImagePlus,RotateCcw,RotateCw,Trash2} from 'lucide-react';
import type {FigureGrid,FigurePanel} from '../types/paper';
import {clamp,defaultFraming,gridLayout,panelBox,panelLetter} from '../utils/figures';

const control='rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-slate-800 hover:bg-blue-50 disabled:opacity-40 inline-flex items-center justify-center gap-1';
const range='w-full accent-blue-900';
type Props={
  grid:FigureGrid; selected:number; select:(index:number)=>void;
  change:(value:FigureGrid)=>void; replace:()=>void;
};

export function FigurePanels({grid,selected,select,change,replace}:Props){
  const layout=gridLayout(grid);
  const item=grid.items[selected];
  const box=panelBox(grid,selected);
  const drag=useRef<{id:number;index:number;clientX:number;clientY:number;x:number;y:number;dx:number;dy:number}|null>(null);
  function patch(updates:Partial<FigurePanel>,index=selected){
    change({...grid,items:grid.items.map((p,i)=>index===i?{...p,...updates}:p)});
  }
  function move(to:number){
    const items=[...grid.items];
    items.splice(to,0,...items.splice(selected,1));
    change({...grid,items});
    select(to);
  }
  function remove(){
    const items=grid.items.filter((_,i)=>i!==selected);
    select(Math.min(items.length-1,selected));
    change({...grid,columns:Math.min(grid.columns,items.length),items});
  }
  function slider(label:string,key:'x'|'y'|'zoom',disabled=false){
    return <label className="block flex-1 min-w-0 text-xs">
      {label}<span className="float-right text-slate-500 tabular-nums">{Math.round(item[key])}%</span>
      <input aria-label={label} className={range+' mt-1 disabled:opacity-40'} type="range" min={key==='zoom'?100:0}
        max={key==='zoom'?400:100} step="1" disabled={disabled} value={item[key]} onChange={e=>patch({[key]:e.target.valueAsNumber})}/>
    </label>;
  }
  return <div className="grid md:grid-cols-[minmax(0,1fr)_255px] gap-4 text-xs">
    <div className="min-w-0 space-y-2.5">
      <div className="flex gap-x-4 gap-y-2 flex-wrap items-center font-medium">
        <label>Columns <select aria-label="Panel columns" value={grid.columns} className={control}
          onChange={e=>change({...grid,columns:Number(e.target.value)})}>
          {[1,2,3,4].filter(n=>n<=grid.items.length).map(n=><option key={n}>{n}</option>)}
        </select></label>
        <label>Frame <select aria-label="Panel shape" value={grid.ratio} className={control}
          onChange={e=>change({...grid,ratio:Number(e.target.value)})}>
          <option value={4/3}>4:3</option><option value={1}>Square</option><option value={16/9}>16:9</option><option value={.75}>3:4</option>
        </select></label>
        <label className="flex items-center gap-1.5"><input type="checkbox" className="accent-blue-900" checked={grid.labels}
          onChange={e=>change({...grid,labels:e.target.checked})}/>Panel labels</label>
        <label className="flex items-center gap-1.5">Gap<input aria-label="Panel spacing" type="range" min="0" max="10" value={grid.gap}
          onChange={e=>change({...grid,gap:e.target.valueAsNumber})} className="w-20 accent-blue-900"/></label>
      </div>
      <div className="rounded-xl bg-slate-100 border border-slate-200 p-3 overflow-y-auto max-h-[44dvh]">
        <div aria-label="Panel layout" role="group" style={{aspectRatio:layout.width/layout.height,
          maxWidth:Math.max(220,360*layout.width/layout.height),containerType:'inline-size'}}
          className="relative bg-white mx-auto shadow-sm">
          {grid.items.map((p,i)=>{
            const b=panelBox(grid,i);
            return <React.Fragment key={i}>
              <button type="button" aria-label={'Select picture '+(i+1)} aria-pressed={i===selected}
                className="absolute overflow-hidden select-none touch-none cursor-grab active:cursor-grabbing hover:outline hover:outline-blue-400 aria-pressed:outline-2 aria-pressed:outline-blue-700 outline-offset-[-2px] aria-pressed:z-[1]"
                style={{left:b.x*100/layout.width+'%',top:b.y*100/layout.height+'%',width:b.w*100/layout.width+'%',height:b.h*100/layout.height+'%'}}
                onClick={()=>select(i)}
                onPointerDown={e=>{
                  if(e.button!==0||!e.isPrimary)return;
                  select(i);
                  const rect=e.currentTarget.getBoundingClientRect();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  drag.current={id:e.pointerId,index:i,clientX:e.clientX,clientY:e.clientY,x:p.x,y:p.y,
                    dx:b.slackX*rect.width/b.w,dy:b.slackY*rect.height/b.h};
                }}
                onPointerMove={e=>{
                  const d=drag.current;
                  if(!d||d.id!==e.pointerId||d.index!==i)return;
                  patch({x:Math.abs(d.dx)<.1?d.x:clamp(d.x+100*(e.clientX-d.clientX)/d.dx,0,100),
                    y:Math.abs(d.dy)<.1?d.y:clamp(d.y+100*(e.clientY-d.clientY)/d.dy,0,100)},i);
                }}
                onLostPointerCapture={()=>{drag.current=null}}
                onKeyDown={e=>{
                  if(!e.key.startsWith('Arrow'))return;
                  e.preventDefault();select(i);
                  const step=e.shiftKey?10:2;
                  patch({x:clamp(p.x+Math.sign(b.slackX)*(e.key==='ArrowLeft'?-step:e.key==='ArrowRight'?step:0),0,100),
                    y:clamp(p.y+Math.sign(b.slackY)*(e.key==='ArrowUp'?-step:e.key==='ArrowDown'?step:0),0,100)},i);
                }}>
                <img draggable={false} alt={p.name} src={p.src} className="absolute pointer-events-none max-w-none"
                  style={{left:b.cx*100/b.w+'%',top:b.cy*100/b.h+'%',width:b.width*100/b.w+'%',height:b.height*100/b.h+'%',
                    transform:'translate(-50%,-50%) rotate('+p.rotation+'deg)'}}/>
                <span className={'absolute inset-0 pointer-events-none '+(i===selected?'ring-2 ring-inset ring-blue-700':'ring-1 ring-inset ring-slate-200/50')}/>
              </button>
              {grid.labels&&<span aria-hidden className="absolute text-center text-black pointer-events-none"
                style={{fontFamily:'Times New Roman,serif',fontSize:6000/layout.width+'cqw',lineHeight:1.5,
                  left:b.x*100/layout.width+'%',width:b.w*100/layout.width+'%',top:(b.y+b.h)*100/layout.height+'%'}}>{panelLetter(i)}</span>}
            </React.Fragment>;
          })}
        </div>
      </div>
      <p className="text-slate-600">Select a picture. Drag inside its frame to position it. Use Fill or zoom in to crop.</p>
    </div>
    <div className="rounded-xl border border-slate-200 p-3.5 space-y-3 min-w-0">
      <div className="flex justify-between items-center gap-2">
        <h3 className="font-semibold text-sm">Picture {panelLetter(selected)}</h3>
        <button type="button" className="inline-flex items-center gap-1 text-blue-900" onClick={()=>patch(defaultFraming)}><RotateCcw size={13}/>Reset picture</button>
      </div>
      <p className="truncate text-slate-500" title={item.name}>{item.name}</p>
      <div className="flex items-center gap-1">
        {(['contain','cover'] as const).map(fit=><button type="button" key={fit} aria-pressed={item.fit===fit}
          className={control+' flex-1 aria-pressed:bg-blue-950 aria-pressed:text-white'}
          onClick={()=>patch({fit,zoom:100,x:50,y:50})}>{fit==='contain'?'Fit':'Fill'}</button>)}
        <button type="button" aria-label="Rotate picture" title="Rotate 90°" className={control}
          onClick={()=>patch({rotation:(item.rotation+90)%360,x:100-item.y,y:item.x})}><RotateCw size={16}/></button>
      </div>
      {slider('Zoom','zoom')}
      <div className="flex gap-3">{slider('Horizontal','x',Math.abs(box.slackX)<.1)}{slider('Vertical','y',Math.abs(box.slackY)<.1)}</div>
      <div className="border-t border-slate-200 pt-3 grid grid-cols-2 gap-1.5">
        <button type="button" className={control} disabled={!selected} onClick={()=>move(selected-1)}><ArrowLeft size={14}/>Earlier</button>
        <button type="button" className={control} disabled={selected===grid.items.length-1} onClick={()=>move(selected+1)}>Later<ArrowRight size={14}/></button>
        <button type="button" className={control} onClick={replace}><ImagePlus size={14}/>Replace</button>
        <button type="button" className={control} disabled={grid.items.length===1} onClick={remove}><Trash2 size={14}/>Remove</button>
      </div>
    </div>
  </div>;
}
