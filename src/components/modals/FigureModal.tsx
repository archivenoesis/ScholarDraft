import React,{useEffect,useRef,useState} from 'react';
import {Crop,ImagePlus,Move,Upload,X} from 'lucide-react';
import {assetLabel} from '../../utils/crossReferences';
import type {AcademicFigureData,FigureGrid,FigureWidthMode,TemplateId} from '../../types/paper';
import {defaultColumns,defaultFraming,defaultWidth,freeLayout,hasCrop,isFigureGrid,loadFigure,panelLetter,readPanel,renderCrop,renderPanels} from '../../utils/figures';
import {FigureAdjustments} from '../FigureAdjustments';
import {FigurePanels} from '../FigurePanels';

type Figure=Omit<AcademicFigureData,'id'>;
interface FigureModalProps {
  isOpen:boolean;templateId:TemplateId;nextFigureNumber:number;
  initialData?:Figure;files?:File[];isEditing?:boolean;
  onClose:()=>void;onConfirm:(data:Figure)=>void;
}
type Intent='new'|'add'|'replace';
const formats=['image/png','image/jpeg','image/svg+xml','image/webp'];
const inputClass='w-full rounded-md border border-slate-300 p-2 text-xs outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-100';
const panelAlt=(grid:FigureGrid)=>grid.items.length===1?grid.items[0].name:grid.items.map((p,i)=>panelLetter(i)+' '+p.name).join(', ');

export function FigureModal(props:FigureModalProps){
  return props.isOpen?<FigureEditor {...props}/>:null;
}

function FigureEditor({initialData,files,isEditing,onClose,onConfirm,nextFigureNumber,templateId}:FigureModalProps){
  const modal=useRef<HTMLDialogElement>(null);
  const input=useRef<HTMLInputElement>(null);
  const intent=useRef<Intent>('new');
  const task=useRef(0);
  const [image,setImage]=useState({src:initialData?.src??'',originalSrc:initialData?.originalSrc??null,adjustment:initialData?.adjustment??null});
  const [grid,setGrid]=useState<FigureGrid|null>(()=>isFigureGrid(initialData?.panels)?initialData.panels:null);
  const [selected,select]=useState(0);
  const [caption,setCaption]=useState(initialData?.caption??'');
  const [alt,setAlt]=useState(initialData?.alt??'');
  const autoAlt=useRef(!initialData?.alt||initialData.alt==='Research figure'||!!grid&&initialData.alt===panelAlt(grid));
  const [mode,setMode]=useState<FigureWidthMode>(initialData?.widthMode??'100%');
  const [dragging,setDragging]=useState(false);
  const [adjusting,setAdjusting]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const original=image.originalSrc||image.src;
  useEffect(()=>{
    const dialog=modal.current!;
    dialog.showModal();
    if(files?.length)void importFiles(files,'new');
    return ()=>{task.current++;dialog.close()};
  },[]);
  function choose(action:Intent){
    intent.current=action;
    input.current!.multiple=action!=='replace';
    input.current!.click();
  }
  function changeGrid(next:FigureGrid){
    if(autoAlt.current)setAlt(panelAlt(next));
    setGrid(next);
  }
  async function placeSingle(){
    const id=++task.current;
    setBusy(true);setError('');
    try{
      const img=await loadFigure(original);
      if(task.current!==id)return;
      const item={src:original,name:alt||'Picture 1',width:img.naturalWidth,height:img.naturalHeight,...defaultFraming};
      changeGrid(freeLayout({columns:1,ratio:4/3,gap:3,labels:false,items:[item]}));
    }catch{if(task.current===id)setError('Could not open this picture. Try a local image file.')}
    finally{if(task.current===id)setBusy(false)}
  }
  async function importFiles(batch:File[],action:Intent){
    if(!batch.length||busy)return;
    const existing=action==='add'?(grid?.items.length??(original?1:0)):0;
    if(batch.length+existing>12)return setError('Choose up to 12 pictures in total.');
    if(batch.some(file=>!formats.includes(file.type)))return setError('Choose PNG, JPG, SVG or WebP files.');
    const id=++task.current;
    setBusy(true);setError('');
    try{
      const items=await Promise.all(batch.map(readPanel));
      if(task.current!==id)return;
      if(action==='replace'&&grid){
        changeGrid({...grid,items:grid.items.map((p,i)=>i===selected?{...items[0],...(p.placement?{placement:p.placement}:{})}:p)});
      }else if(action==='new'&&items.length===1){
        setGrid(null);select(0);
        setImage({src:items[0].src,originalSrc:null,adjustment:null});
        if(autoAlt.current)setAlt(items[0].name.replace(/\.[^.]+$/,''));
      }else{
        if(existing&&grid){
          const next={...grid,columns:existing===1?defaultColumns(existing+items.length):grid.columns,items:[...grid.items,...items]};
          changeGrid(grid.canvas?.active?freeLayout(next):next);
          select(existing);
        }else{
          if(existing){
            const img=await loadFigure(original);
            if(task.current!==id)return;
            items.unshift({src:original,name:alt||'Picture 1',width:img.naturalWidth,height:img.naturalHeight,...defaultFraming});
          }
          setImage({src:'',originalSrc:null,adjustment:null});
          changeGrid({columns:defaultColumns(items.length),ratio:4/3,gap:3,labels:true,items});
          select(0);
        }
      }
    }catch{if(id===task.current)setError('Could not open these pictures. Check the files and try again.')}
    finally{if(id===task.current)setBusy(false)}
  }
  async function save(e:React.FormEvent){
    e.preventDefault();
    if(busy)return;
    if(!image.src&&!grid)return setError('Choose an image before inserting the figure.');
    const id=++task.current;
    setBusy(true);setError('');
    try{
      let result=image;
      if(grid&&grid!==initialData?.panels){
        const src=await renderPanels(grid);
        result=image.adjustment?renderCrop(await loadFigure(src),src,image.adjustment):{src,originalSrc:null,adjustment:null};
      }
      if(task.current!==id)return;
      onConfirm({...result,panels:grid,caption:caption.trim(),alt:alt.trim()||'Academic figure',widthMode:mode});
      onClose();
    }catch{
      if(task.current===id){setBusy(false);setError('Could not prepare this figure. Try smaller pictures.')}
    }
  }
  function chooseWidth(next:FigureWidthMode){
    setMode(next);
    if(image.adjustment)setImage({...image,adjustment:{...image.adjustment,width:defaultWidth(next)}});
  }
  return <dialog ref={modal} aria-label={isEditing?'Edit Academic Figure':'Import Academic Figure'} onCancel={onClose}
    className={'no-print m-auto max-h-[94dvh] rounded-2xl bg-white text-slate-900 font-sans shadow-xl backdrop:bg-slate-950/45 '+(grid?'w-[min(970px,96vw)]':'w-[min(550px,96vw)]')}>
    <form onSubmit={save} className="flex max-h-[94dvh] flex-col">
      <header className="flex items-center justify-between px-5 py-3 border-b border-slate-200 gap-3">
        <h2 className="font-display font-semibold text-sm">{isEditing?'Edit Academic Figure':'Import Academic Figure'}</h2>
        <button type="button" onClick={onClose} aria-label="Close" className="p-1"><X size={18}/></button>
      </header>
      <div className="overflow-y-auto px-5 py-4 space-y-4">
        <input ref={input} type="file" multiple aria-label="Figure files" accept={formats.join(',')} className="hidden" onChange={e=>{
          void importFiles(Array.from(e.target.files??[]),intent.current);e.target.value='';
        }}/>
        <div className="flex flex-wrap items-center gap-2 justify-between text-xs">
          <p className="text-slate-600">{grid?grid.items.length+' of 12 pictures':image.src?'Figure preview':'Choose one image or up to 12 pictures to arrange together.'}</p>
          {(grid||image.src)&&<div className="flex flex-wrap gap-3 text-blue-900 font-semibold">
            {grid?.items.length===1&&<button type="button" disabled={busy}
              title="Use the source picture without panel layout or cropping" onClick={()=>{
                setImage({src:grid.items[0].src,originalSrc:null,adjustment:null});
                setGrid(null);select(0);
              }}>Restore single image</button>}
            {!grid&&/^data:image\/(png|jpeg|webp|svg\+xml)[;,]/i.test(original)&&
              <button type="button" disabled={busy} className="inline-flex gap-1 items-center" onClick={placeSingle}><Move size={15}/>Free placement</button>}
            {!grid&&<button type="button" disabled={busy} className="inline-flex gap-1 items-center" onClick={()=>setAdjusting(true)}><Crop size={15}/>Crop &amp; resize</button>}
            {(grid||/^data:image\//.test(original))&&<button type="button" disabled={busy||grid?.items.length===12}
              className="inline-flex gap-1 items-center disabled:opacity-40" onClick={()=>choose('add')}><ImagePlus size={15}/>Add pictures</button>}
          </div>}
        </div>
        {grid?<fieldset disabled={busy} className="min-w-0">
          <FigurePanels grid={grid} selected={selected} select={select} change={changeGrid} replace={()=>choose('replace')} crop={image.adjustment}/>
          {image.adjustment&&hasCrop(image.adjustment)&&<p className="mt-2 text-xs text-amber-800">The whole-figure crop will also apply to this layout. Use Crop &amp; resize on the paper to change it.</p>}
        </fieldset>:<button type="button" disabled={busy}
          onDragOver={e=>{e.preventDefault();setDragging(true)}} onDragLeave={()=>setDragging(false)}
          onDrop={e=>{e.preventDefault();setDragging(false);void importFiles(Array.from(e.dataTransfer.files),'new')}}
          onClick={()=>choose('new')} className={'w-full rounded-xl border-2 border-dashed p-4 text-center text-xs '+(dragging?'border-blue-900 bg-blue-50':'border-slate-300 hover:border-blue-800 bg-slate-50')}>
          {image.src?<img src={image.src} alt={alt} className="max-h-48 mx-auto mb-2 object-contain" draggable={false}/>:<Upload className="size-7 mx-auto mb-2 text-slate-500"/>}
          <span className="text-blue-900 font-medium">{image.src?'Click or drop another image to replace':'Click to upload or drag & drop a chart / diagram'}</span>
          {!image.src&&<span className="block text-[11px] text-slate-500 mt-1">PNG, JPG, SVG or WebP</span>}
        </button>}
        <div className={grid?'grid sm:grid-cols-2 gap-4 border-t border-slate-200 pt-4':'space-y-3'}>
          <div className="space-y-3">
            <div>
              <p className="text-xs font-medium mb-1.5">Column Layout Width</p>
              <div className="flex gap-1.5">
                {(['50%','100%','full'] as const).map((value,i)=><button key={value} type="button" aria-pressed={mode===value}
                  onClick={()=>chooseWidth(value)} className="px-1 py-2 text-xs rounded-md flex-1 border border-slate-300 aria-pressed:bg-blue-950 aria-pressed:text-white">
                  {['50% Column','100% Column','Full Page Span'][i]}
                </button>)}
              </div>
            </div>
            <label className="block text-xs font-medium">Alt text
              <input value={alt} onChange={e=>{autoAlt.current=false;setAlt(e.target.value)}} className={inputClass+' mt-1 font-normal'}/>
            </label>
          </div>
          <div>
            <label className="text-xs font-medium block">Figure Caption
              <textarea rows={2} value={caption} onChange={e=>setCaption(e.target.value)} placeholder="Describe the axes, units, or key architectural insight..."
                className={inputClass+' mt-1 resize-y font-normal'}/>
            </label>
            <p className="rounded-md px-3 py-2 text-xs font-serif bg-slate-50 break-words"><b>{assetLabel('academicFigure',nextFigureNumber,templateId)}.</b> {caption||'Caption text preview…'}</p>
          </div>
        </div>
      </div>
      {error&&<p role="alert" className="text-xs text-red-700 px-5 pb-2">{error}</p>}
      <footer className="flex items-center justify-end gap-3 border-t border-slate-200 px-5 py-3 text-xs">
        {busy&&<span className="mr-auto" role="status">Preparing images…</span>}
        <button type="button" onClick={onClose} className="px-3 py-2 rounded-md border border-slate-300">Cancel</button>
        <button type="submit" disabled={busy} className="px-4 py-2 rounded-md font-semibold bg-blue-900 text-white disabled:opacity-50">{isEditing?'Update Figure':'Insert Figure'}</button>
      </footer>
    </form>
    {adjusting&&<FigureAdjustments available={templateId==='ieee'&&mode!=='full'?310:620} mode={mode} original={original}
      settings={image.adjustment} close={()=>setAdjusting(false)} apply={changes=>{setImage(changes);setAdjusting(false)}}/>}
  </dialog>;
}
