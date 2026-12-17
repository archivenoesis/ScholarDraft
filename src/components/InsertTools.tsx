import React, {useRef} from 'react';
import {Plus, ChevronDown, Table2, ImagePlus, ChartColumn, Sigma, ListTree, FileCode2} from 'lucide-react';
import {getShortcutLabel} from '../utils/shortcuts';
import {openAlgorithm} from '../extensions/Algorithm';
import type {Editor} from '@tiptap/react';

export function InsertTools({editor,table,figure,chart,equation,latex}:{
  editor:Editor; table:()=>void; figure:()=>void; chart:()=>void; equation:()=>void; latex:()=>void;
}){
  const panel=useRef<HTMLDivElement>(null);
  const trigger=useRef<HTMLButtonElement>(null);
  const [expanded,setExpanded]=React.useState(false);
  const items=[
    ['Insert Table','Table',Table2,table,'insertTable'],
    ['Import Figure','Figure',ImagePlus,figure,'insertFigure'],
    ['Insert Chart','Chart',ChartColumn,chart,'insertChart'],
    ['Equation','Equation',Sigma,equation,'insertEquation'],
    ['Insert Algorithm','Algorithm',ListTree,()=>openAlgorithm(editor),'insertAlgorithm'],
    ['Paste LaTeX','Paste LaTeX',FileCode2,latex,'pasteLatex'],
  ] as const;
  const id=React.useId();
  return <>
    <button type="button" ref={trigger} popoverTarget={id} className="insert-trigger font-semibold">
      <Plus size={15}/>Insert<ChevronDown size={13}/>
    </button>
    <div id={id} ref={panel} popover="auto" className="insert-pop" role="group" aria-label="Insert options"
      onBeforeToggle={e=>{
        const opening=(e.nativeEvent as ToggleEvent).newState==='open';
        setExpanded(opening);
        if(!opening)return;
        const r=trigger.current!.getBoundingClientRect();
        const el=e.currentTarget;
        el.style.left=Math.max(8,Math.min(innerWidth-248,r.left))+'px';
        el.style.top=Math.max(8,Math.min(innerHeight-264,r.bottom+6))+'px';
      }}
      onKeyDown={e=>{
        if(!['ArrowDown','ArrowUp'].includes(e.key))return;
        e.preventDefault();
        const buttons=Array.from(e.currentTarget.querySelectorAll('button'));
        buttons[(buttons.indexOf(document.activeElement as HTMLButtonElement)+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length].focus();
      }}>
      {expanded&&items.map(([name,label,Icon,run,key])=>
        <button key={name} type="button" aria-label={name} onClick={()=>{panel.current?.hidePopover();run()}}>
          <Icon size={16}/>{label}<kbd>{getShortcutLabel(key)}</kbd>
        </button>)}
    </div>
  </>;
}
