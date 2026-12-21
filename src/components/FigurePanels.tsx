import React,{useRef} from 'react';
import {ArrowLeft,ArrowRight,ImagePlus,RotateCcw,RotateCw,Trash2} from 'lucide-react';
import type {FigureCrop,FigureGrid,FigurePanel,PicturePlacement} from '../types/paper';
import {changeCanvasRatio,clamp,defaultFraming,freeLayout,gridLayout,hasCrop,movePicture,panelBox,panelLetter,sizePicture,type Corner} from '../utils/figures';

const control='rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-slate-800 hover:bg-blue-50 disabled:opacity-40 inline-flex items-center justify-center gap-1';
const range='w-full accent-blue-900';
type Props={
  grid:FigureGrid; selected:number; select:(index:number)=>void;
  change:(value:FigureGrid)=>void; replace:()=>void; crop?:FigureCrop|null;
};

export function FigurePanels({grid,selected,select,change,replace,crop}:Props){
  const layout=gridLayout(grid);
  const free=grid.canvas?.active;
  const hug=!free&&grid.ratio==='hug';
  const canvas=useRef<HTMLDivElement>(null);
  const item=grid.items[selected];
  const box=panelBox(grid,selected,layout);
  const maxWidth=Math.min(layout.width,(layout.height-layout.label)*box.w/box.h);
  const drag=useRef<{id:number;index:number;clientX:number;clientY:number;x:number;y:number;dx:number;dy:number}|null>(null);
  const placing=useRef<{id:number;index:number;rect:PicturePlacement;corner?:Corner;bounds:DOMRect;x:number;y:number}|null>(null);
  function patch(updates:Partial<FigurePanel>,index=selected){
    change({...grid,items:grid.items.map((p,i)=>index===i?{...p,...updates}:p)});
  }
  function start(e:React.PointerEvent,index:number,corner?:Corner){
    if(e.button!==0||!e.isPrimary||!free||!canvas.current)return;
    select(index);
    e.currentTarget.setPointerCapture(e.pointerId);
    placing.current={id:e.pointerId,index,corner,rect:grid.items[index].placement!,bounds:canvas.current.getBoundingClientRect(),x:e.clientX,y:e.clientY};
  }
  function nudge(e:React.KeyboardEvent,index:number,corner?:Corner){
    if(!e.key.startsWith('Arrow'))return;
    e.preventDefault();select(index);
    const step=e.shiftKey?10:2;
    const x=e.key==='ArrowLeft'?-step:e.key==='ArrowRight'?step:0;
    const y=e.key==='ArrowUp'?-step:e.key==='ArrowDown'?step:0;
    const p=grid.items[index];
    if(free){
      const unit=layout.width/400;
      patch({placement:movePicture(grid,p.placement!,x*unit,y*unit,corner)},index);
    }else{
      const b=panelBox(grid,index,layout);
      patch({x:clamp(p.x+Math.sign(b.slackX)*x,0,100),y:clamp(p.y+Math.sign(b.slackY)*y,0,100)},index);
    }
  }
  function rotate(){
    patch({rotation:(item.rotation+90)%360,x:100-item.y,y:item.x,
      ...(free?{placement:sizePicture(grid,box,box.h,box.w)}:{})});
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
        <div role="group" aria-label="Figure layout" className="flex rounded-lg bg-slate-100 p-1">
          {['Grid','Free placement'].map((label,i)=><button key={label} type="button" aria-pressed={!!free===!!i}
            className="rounded-md px-3 py-1.5 text-slate-600 aria-pressed:bg-blue-950 aria-pressed:text-white"
            onClick={()=>{
              if(i&&!free)change(freeLayout(grid));
              if(!i&&grid.canvas?.active)change({...grid,canvas:{...grid.canvas,active:false}});
            }}>{label}</button>)}
        </div>
        {free?<label>Canvas <select aria-label="Canvas shape" className={control} value={layout.width/layout.height}
          onChange={e=>change(changeCanvasRatio(grid,Number(e.target.value)))}>
          {![4/3,1,16/9,.75].includes(layout.width/layout.height)&&<option value={layout.width/layout.height}>From grid</option>}
          <option value={4/3}>4:3</option><option value={1}>Square</option><option value={16/9}>16:9</option><option value={.75}>3:4</option>
        </select></label>:<>
        <label>Columns <select aria-label="Panel columns" value={grid.columns} className={control}
          onChange={e=>change({...grid,columns:Number(e.target.value)})}>
          {[1,2,3,4].filter(n=>n<=grid.items.length).map(n=><option key={n}>{n}</option>)}
        </select></label>
        <label>Frame <select aria-label="Panel shape" value={grid.ratio} className={control}
          onChange={e=>change({...grid,ratio:e.target.value==='hug'?'hug':Number(e.target.value)})}>
          <option value="hug">Hug</option>
          <option value={4/3}>4:3</option><option value={1}>Square</option><option value={16/9}>16:9</option><option value={.75}>3:4</option>
        </select></label>
        <label className="flex items-center gap-1.5">Gap<input aria-label="Panel spacing" type="range" min="0" max="10" value={grid.gap}
          onChange={e=>change({...grid,gap:e.target.valueAsNumber})} className="w-20 accent-blue-900"/></label>
        </>}
        <label className="flex items-center gap-1.5"><input type="checkbox" className="accent-blue-900" checked={grid.labels}
          onChange={e=>{
            const next={...grid,labels:e.target.checked};
            change(free?freeLayout(next):next);
          }}/>Panel labels</label>
      </div>
      <div className="rounded-xl bg-slate-100 border border-slate-200 p-3 overflow-y-auto max-h-[44dvh]">
        <div ref={canvas} aria-label="Panel layout" role="group" style={{aspectRatio:layout.width/layout.height,
          maxWidth:Math.max(220,360*layout.width/layout.height),containerType:'inline-size'}}
          onPointerMove={e=>{
            const d=placing.current;
            if(!d||d.id!==e.pointerId)return;
            const dx=(e.clientX-d.x)*layout.width/d.bounds.width,dy=(e.clientY-d.y)*layout.height/d.bounds.height;
            patch({placement:movePicture(grid,d.rect,dx,dy,d.corner)},d.index);
          }}
          onPointerCancel={e=>{
            const d=placing.current;
            if(d?.id===e.pointerId)patch({placement:d.rect},d.index);
            placing.current=null;
          }}
          onLostPointerCapture={()=>{placing.current=null}}
          className="relative bg-white mx-auto shadow-sm">
          {grid.items.map((p,i)=>{
            const b=panelBox(grid,i,layout);
            return <React.Fragment key={i}>
              <button type="button" aria-label={'Select picture '+(i+1)} aria-pressed={i===selected}
                className={'absolute overflow-hidden select-none hover:outline hover:outline-blue-400 focus-visible:outline-2 focus-visible:outline-blue-700 outline-offset-[-2px] '+(hug?'cursor-pointer':'touch-none cursor-grab active:cursor-grabbing')}
                style={{left:b.x*100/layout.width+'%',top:b.y*100/layout.height+'%',width:b.w*100/layout.width+'%',height:b.h*100/layout.height+'%'}}
                onClick={()=>select(i)}
                onPointerDown={e=>{
                  if(free)return start(e,i);
                  if(hug||e.button!==0||!e.isPrimary)return;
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
                onKeyDown={e=>nudge(e,i)}>
                <img draggable={false} alt={p.name} src={p.src} className="absolute pointer-events-none max-w-none"
                  style={{left:b.cx*100/b.w+'%',top:b.cy*100/b.h+'%',width:b.width*100/b.w+'%',height:b.height*100/b.h+'%',
                    transform:'translate(-50%,-50%) rotate('+p.rotation+'deg)'}}/>
                {!free&&<span className={'absolute inset-0 pointer-events-none '+(i===selected?'ring-2 ring-inset ring-blue-700':'ring-1 ring-inset ring-slate-200/50')}/>}
              </button>
              {grid.labels&&<span aria-hidden className="absolute text-center text-black pointer-events-none"
                style={{fontFamily:'Times New Roman,serif',fontSize:6000/layout.width+'cqw',lineHeight:1.5,
                  left:b.x*100/layout.width+'%',width:b.w*100/layout.width+'%',top:(b.y+b.h)*100/layout.height+'%'}}>{panelLetter(i)}</span>}
            </React.Fragment>;
          })}
          {crop&&hasCrop(crop)&&<div className="absolute inset-0 overflow-hidden pointer-events-none">
            <div className="absolute" style={{inset:crop.top+'% '+crop.right+'% '+crop.bottom+'% '+crop.left+'%',boxShadow:'0 0 0 2000px #0f172a77'}}/>
          </div>}
          {free&&<div className="absolute pointer-events-none outline-2 outline-blue-700" style={{
            left:box.x*100/layout.width+'%',top:box.y*100/layout.height+'%',width:box.w*100/layout.width+'%',height:box.h*100/layout.height+'%'}}>
            {(['nw','ne','sw','se'] as const).map(corner=>
              <button type="button" key={corner} aria-label={'Resize picture '+corner}
                className="absolute size-6 grid place-items-center -translate-x-1/2 -translate-y-1/2 touch-none pointer-events-auto"
                style={{left:corner.includes('w')?0:'100%',top:corner.includes('n')?0:'100%',cursor:corner+'-resize'}}
                onPointerDown={e=>start(e,selected,corner)} onKeyDown={e=>nudge(e,selected,corner)}>
                <span className="size-3 bg-blue-800 border-2 border-white rounded-[3px] shadow ring-1 ring-blue-800"/>
              </button>)}
          </div>}
        </div>
      </div>
      <p className="text-slate-600">{free?'Drag a picture to move it. Drag a corner to resize it. Arrow keys make small adjustments. Later pictures appear on top.':
        hug?'Each frame follows the full picture. Choose a fixed frame to crop or zoom.':
        'Select a picture. Drag inside its frame to position it. Use Fill or zoom in to crop.'}</p>
    </div>
    <div className="rounded-xl border border-slate-200 p-3.5 space-y-3 min-w-0">
      <div className="flex justify-between items-center gap-2">
        <h3 className="font-semibold text-sm">Picture {panelLetter(selected)}</h3>
        <button type="button" className="inline-flex items-center gap-1 text-blue-900" onClick={()=>{
          if(!free)return patch(defaultFraming);
          change(freeLayout({...grid,items:grid.items.map((p,i)=>i===selected?{...p,...defaultFraming,placement:undefined}:p)}));
        }}><RotateCcw size={13}/>Reset picture</button>
      </div>
      {free?<select aria-label="Choose picture" className={control+' w-full'} value={selected} onChange={e=>select(Number(e.target.value))}>
        {grid.items.map((p,i)=><option key={i} value={i}>{panelLetter(i)} {p.name}</option>)}
      </select>:<p className="truncate text-slate-500" title={item.name}>{item.name}</p>}
      {free&&<label className="block text-xs">Picture size
        <span className="float-right text-slate-500 tabular-nums">{Math.round(100*box.w/maxWidth)}%</span>
        <input type="range" aria-label="Picture size" className={range+' mt-1'} min="1" max="100" step="any"
          value={100*box.w/maxWidth} onChange={e=>patch({placement:sizePicture(grid,box,e.target.valueAsNumber*maxWidth/100)})}/>
      </label>}
      {free&&<p className="border-t border-slate-200 pt-3 text-slate-600">Zoom to crop. Use the sliders to shift the image inside the crop.</p>}
      <div className="flex items-center gap-1">
        {!hug&&(['contain','cover'] as const).map(fit=><button type="button" key={fit} aria-pressed={item.fit===fit}
          className={control+' flex-1 aria-pressed:bg-blue-950 aria-pressed:text-white'}
          onClick={()=>patch({fit,zoom:100,x:50,y:50})}>{fit==='contain'?'Fit':'Fill'}</button>)}
        <button type="button" aria-label="Rotate picture" title="Rotate 90°" className={control}
          onClick={rotate}><RotateCw size={16}/>{hug&&'Rotate picture'}</button>
      </div>
      {!hug&&slider('Zoom','zoom')}
      {!hug&&<div className="flex gap-3">{slider('Horizontal','x',Math.abs(box.slackX)<.1)}{slider('Vertical','y',Math.abs(box.slackY)<.1)}</div>}
      <div className="border-t border-slate-200 pt-3 grid grid-cols-2 gap-1.5">
        <button type="button" className={control} disabled={!selected} onClick={()=>move(selected-1)}><ArrowLeft size={14}/>Earlier</button>
        <button type="button" className={control} disabled={selected===grid.items.length-1} onClick={()=>move(selected+1)}>Later<ArrowRight size={14}/></button>
        <button type="button" className={control} onClick={replace}><ImagePlus size={14}/>Replace</button>
        <button type="button" className={control} disabled={grid.items.length===1} onClick={remove}><Trash2 size={14}/>Remove</button>
      </div>
    </div>
  </div>;
}
