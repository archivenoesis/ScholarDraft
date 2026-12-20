import { assetLabel } from '../utils/crossReferences';
import { BlockTools } from '../components/BlockTools';
import { FigureAdjustments } from '../components/FigureAdjustments';
import { useAssetNumber } from './CrossReference';
import { MoveBlock } from './MoveBlock';
import { mergeAttributes, Node } from '@tiptap/core';
import { NodeViewWrapper, NodeViewProps, ReactNodeViewRenderer } from '@tiptap/react';
import React, { useRef } from 'react';
import { Edit3, Image as ImageIcon, Maximize2, Columns2, Trash2 } from 'lucide-react';
import { usePaperEditorContext } from '../context/PaperContext';
import { FigureWidthMode } from '../types/paper';
import {clamp,defaultWidth,figureWidth,fullCrop,isFigureGrid,maxHeight} from '../utils/figures';
import { getShortcutLabel } from '../utils/shortcuts';

const AcademicFigureComponent: React.FC<NodeViewProps> = ({
  node,
  editor,
  getPos,
  selected,
  updateAttributes,
  deleteNode,
}) => {
  const { templateId, selectedBlockId, isViewMode, setSelectedBlockId, onEditFigure } =
    usePaperEditorContext();
  const image=useRef<HTMLImageElement>(null);
  const [adjusting,setAdjusting]=React.useState(false);
  const [aspect,setAspect]=React.useState(0);
  const [liveWidth,setLiveWidth]=React.useState<number>();
  const sizing=useRef<{id:number;x:number;y:number;scale:number;side:number;initial:number;next:number}|null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const pos = typeof getPos === 'function' ? getPos() : 0;
  const blockKey = `figure-${typeof pos === 'number' ? pos : String(node.attrs.id || '')}`;
  const isSelected =
    !isViewMode && selected && (!selectedBlockId || selectedBlockId === blockKey);

  const src = String(node.attrs.src || '');
  const caption = String(node.attrs.caption || '');
  const widthMode = (node.attrs.widthMode || '100%') as FigureWidthMode;
  const alt = String(node.attrs.alt || 'Academic figure');

  const figureNumber = useAssetNumber(editor, 'academicFigure', node.attrs.id);

  const handleReplaceImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateAttributes({ src: reader.result,originalSrc:null,adjustment:null,panels:null });
      }
    };
    reader.readAsDataURL(file);
  };

  function setWidth(mode:FigureWidthMode){
    const width=defaultWidth(mode);
    const adjustment=node.attrs.adjustment;
    updateAttributes({widthMode:mode,adjustment:adjustment?{...adjustment,width}:null});
  }

  const isFullSpan = widthMode === 'full';
  const isChart = Boolean(node.attrs.chart);
  const editFigure = () => {
    const currentPos = getPos();
    if (!isViewMode && typeof currentPos === 'number') onEditFigure(currentPos, { ...node.attrs });
  };
  const frame=node.attrs.adjustment;
  const width=liveWidth??frame?.width??defaultWidth(widthMode);
  const fixed=frame&&!frame.locked&&liveWidth==null;
  const panels=isFigureGrid(node.attrs.panels);
  function resizeTo(value:number){
    const img=image.current;
    if(!img||!aspect)return;
    const available=figureWidth(img);
    const next=Math.min(clamp(value,5,100),100*maxHeight*aspect/available);
    const height=Math.max(1,Math.round(available*next/100/aspect));
    updateAttributes({adjustment:{...(frame??fullCrop),width:Math.round(next*100)/100,height,locked:true}});
  }

  return (
    <NodeViewWrapper
      className={`my-3 break-inside-avoid relative group ${
        isFullSpan ? 'span-all' : ''
      }`}
      onMouseDownCapture={() => {
        if (!isViewMode) setSelectedBlockId(blockKey);
      }}
    >
      {isSelected && (<BlockTools>
          <MoveBlock editor={editor} getPos={getPos}/>
          <button
            type="button"
            onClick={() => setWidth('50%')}
            className={`px-1.5 py-0.5 rounded ${
              widthMode === '50%' ? 'bg-blue-600 text-white' : 'hover:bg-slate-700'
            }`}
            data-tooltip="50% Column Width"
            data-tooltip-pos="top"
          >
            50% Col
          </button>
          <button
            type="button"
            onClick={() => setWidth('100%')}
            className={`px-1.5 py-0.5 rounded ${
              widthMode === '100%' ? 'bg-blue-600 text-white' : 'hover:bg-slate-700'
            }`}
            data-tooltip="100% Column Width"
            data-tooltip-pos="top"
          >
            <span className="inline-flex items-center gap-1">
              <Columns2 className="w-3 h-3" /> 100% Col
            </span>
          </button>
          <button
            type="button"
            onClick={() => setWidth('full')}
            className={`px-1.5 py-0.5 rounded ${
              widthMode === 'full' ? 'bg-blue-600 text-white' : 'hover:bg-slate-700'
            }`}
            data-tooltip="Full Page Span (Two-Column Span)"
            data-tooltip-pos="top"
          >
            <span className="inline-flex items-center gap-1">
              <Maximize2 className="w-3 h-3" /> Full Span
            </span>
          </button>
          <span className="w-px h-3.5 bg-slate-700 mx-0.5" />
          {src&&<button type="button" className="rounded px-1.5 py-0.5 hover:bg-slate-700" onClick={()=>setAdjusting(true)}>Crop &amp; resize</button>}
          {!isChart && !panels && <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-1.5 py-0.5 rounded hover:bg-slate-700 inline-flex items-center gap-1"
            data-tooltip="Replace Image File"
            data-tooltip-pos="top"
          >
            <ImageIcon className="w-3 h-3" /> Replace
          </button>}
          <button
            type="button"
            onClick={editFigure}
            className="px-1.5 py-0.5 rounded hover:bg-slate-700 inline-flex items-center gap-1"
            data-tooltip={isChart ? 'Edit chart data and design' : 'Edit Caption & Settings'}
            data-shortcut={getShortcutLabel('editBlock')}
            data-tooltip-pos="top"
          >
            <Edit3 className="w-3 h-3" /> {isChart ? 'Edit Chart' : panels?'Edit panels':'Caption'}
          </button>
          <button
            type="button"
            onClick={() => deleteNode()}
            className="px-1.5 py-0.5 rounded hover:bg-red-600 text-red-300 hover:text-white inline-flex items-center"
            data-tooltip="Delete Figure"
            data-shortcut={getShortcutLabel('deleteBlock')}
            data-tooltip-pos="top"
            aria-label="Delete Figure"
          >
            <Trash2 className="w-3 h-3" />
          </button>
      </BlockTools>)}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/svg+xml,image/webp"
        onChange={handleReplaceImage}
        className="hidden"
      />

      {adjusting&&image.current&&<FigureAdjustments available={figureWidth(image.current)} mode={widthMode} original={node.attrs.originalSrc||src}
        settings={node.attrs.adjustment} close={()=>setAdjusting(false)} apply={changes=>{updateAttributes(changes);setAdjusting(false);}}/>}
      <figure
        onDoubleClick={editFigure}
        data-chart-type={node.attrs.chart?.kind}
        title={isChart && !isViewMode ? 'Double-click to edit chart data' : undefined}
        className={`flex flex-col items-center p-1.5 rounded transition-colors ${
          isViewMode
            ? ''
            : isSelected
              ? 'cursor-pointer bg-blue-50/40 ring-2 ring-blue-900/80'
              : 'cursor-pointer hover:bg-slate-50/70'
        }`}
      >
        {src ? (
          <div className="relative" style={{width:width+'%',maxWidth:!fixed&&aspect?maxHeight*aspect:undefined}}>
            <img ref={image} src={src} alt={alt} referrerPolicy="no-referrer"
              onLoad={e=>setAspect(e.currentTarget.naturalWidth/e.currentTarget.naturalHeight)}
              style={fixed?{height:frame.height,objectFit:'fill'}:undefined}
              className={'block w-full h-auto object-contain max-h-[110mm] bg-white '+(panels&&node.attrs.panels.canvas?.active?'':'border border-slate-200/70')}/>
            {isSelected&&!!aspect&&[-1,1].map(side=><button key={side} type="button" contentEditable={false}
              className="no-print absolute bottom-0 size-5 translate-y-1/2 grid place-items-center touch-none"
              style={side===1?{right:-10,cursor:'nwse-resize'}:{left:-10,cursor:'nesw-resize'}}
              aria-label={'Resize figure from '+(side===1?'right':'left')} title="Drag to resize or use the arrow keys"
              onDoubleClick={e=>e.stopPropagation()} onMouseDown={e=>e.stopPropagation()}
              onPointerDown={e=>{
                if(e.button!==0||!e.isPrimary||!image.current)return;
                e.preventDefault();e.stopPropagation();
                const img=image.current,available=figureWidth(img);
                const initial=100*img.offsetWidth/available;
                const scale=200*img.offsetWidth/(img.getBoundingClientRect().width*available);
                sizing.current={id:e.pointerId,x:e.clientX,y:e.clientY,scale,side,initial,next:initial};
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onPointerMove={e=>{
                const d=sizing.current;
                if(!d||e.pointerId!==d.id)return;
                // The image stays centered and the top stays anchored.
                // Follow the dominant drag axis so vertical drags work too.
                const dx=d.side*(e.clientX-d.x),dy=(e.clientY-d.y)*aspect/2;
                d.next=clamp(d.initial+(Math.abs(dx)>Math.abs(dy)?dx:dy)*d.scale,5,100);
                setLiveWidth(d.next);
              }}
              onPointerUp={e=>{
                const d=sizing.current;
                if(!d||e.pointerId!==d.id)return;
                if(d.next!==d.initial)resizeTo(d.next);
                setLiveWidth(undefined);sizing.current=null;
              }}
              onLostPointerCapture={()=>{setLiveWidth(undefined);sizing.current=null}}
              onKeyDown={e=>{
                if(!['ArrowRight','ArrowLeft','ArrowUp','ArrowDown'].includes(e.key))return;
                e.preventDefault();e.stopPropagation();
                const delta=e.key==='ArrowDown'?1:e.key==='ArrowUp'?-1:side*(e.key==='ArrowRight'?1:-1);
                resizeTo(width+delta*(e.shiftKey?10:1));
              }}><span className="size-3 rounded-[3px] bg-blue-800 border-2 border-white shadow ring-1 ring-blue-800"/></button>)}
          </div>
        ) : (
          <div className="w-full h-32 bg-slate-100 border border-dashed border-slate-300 flex flex-col items-center justify-center text-slate-500 text-xs font-sans">
            <ImageIcon className="w-6 h-6 mb-1 opacity-60" />
            <span>No image selected</span>
          </div>
        )}

        {/* IEEE-standard 8pt Times New Roman Caption BELOW image */}
        <figcaption
          className="mt-1.5 text-[8pt] leading-[1.25] text-slate-900 text-center max-w-full px-1"
          style={{ fontFamily: '"Times New Roman", "Source Serif 4", Georgia, serif' }}
        >
          <span className="font-bold">{assetLabel('academicFigure', figureNumber, templateId)}.</span>{' '}
          <span data-find-field="caption">
            {caption || (
              <span className="italic text-amber-700">
                Missing figure caption — click to edit.
              </span>
            )}
          </span>
        </figcaption>
      </figure>
    </NodeViewWrapper>
  );
};

export const AcademicFigureNode = Node.create({
  name: 'academicFigure',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      id: { default: '' },
      src: { default: '' },
      originalSrc:{default:null},
      panels:{default:null,renderHTML:attrs=>attrs.panels?{'data-panels':JSON.stringify(attrs.panels)}:{},
        parseHTML:el=>{try{const grid=JSON.parse(el.dataset.panels||'null');return isFigureGrid(grid)?grid:null}catch{return null}}},
      adjustment:{default:null,renderHTML:attrs=>attrs.adjustment?{'data-adjustment':JSON.stringify(attrs.adjustment)}:{},
        parseHTML:el=>{try{return JSON.parse(el.dataset.adjustment||'null');}catch{return null;}}},
      caption: { default: '' },
      widthMode: { default: '100%' },
      alt: { default: 'Research figure' },
      chart: {
        default: null,
        renderHTML: attrs => attrs.chart ? { 'data-chart': JSON.stringify(attrs.chart) } : {},
        parseHTML: element => {
          try {
            const chart = JSON.parse(element.getAttribute('data-chart') || 'null');
            return typeof chart?.data === 'string' ? chart : null;
          } catch {
            return null;
          }
        },
      },
    };
  },

  parseHTML() {
    return [{ tag: 'figure[data-type="academic-figure"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['figure', mergeAttributes(HTMLAttributes, { 'data-type': 'academic-figure' })];
  },

  addNodeView() {
    return ReactNodeViewRenderer(AcademicFigureComponent);
  },
});
