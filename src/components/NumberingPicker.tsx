import React, { useRef, useState } from 'react';
import type { Editor } from '@tiptap/react';
import { Check, ChevronDown } from 'lucide-react';
import { numberingStyles } from '../extensions/ListNumbering';

const samples = {
  decimal: ['2.', '3.'], paren: ['2)', '3)'], 'dot-paren': ['2.)', '3.)'],
  round: ['(2)', '(3)'], square: ['[2]', '[3]'], alpha: ['b)', 'c)'],
  'upper-alpha': ['B.', 'C.'], roman: ['ii.', 'iii.'], 'upper-roman': ['II.', 'III.'],
};

export function NumberingPicker({editor, value}: {editor: Editor; value: string}) {
  const menu = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const selected = numberingStyles.findIndex(([id]) => id === value);
  const focus = (i: number) => menu.current?.querySelectorAll('button')[i]?.focus();
  const panelId=React.useId();
  function position() {
    const panel = menu.current!;
    const rect = trigger.current!.getBoundingClientRect();
    panel.style.left = Math.max(8, Math.min(innerWidth-panel.offsetWidth-8, rect.left-28))+'px';
    panel.style.top = Math.max(8, Math.min(innerHeight-panel.offsetHeight-8, rect.bottom+7))+'px';
    focus(Math.max(0,selected));
  }
  return <>
    <button type="button" ref={trigger} aria-label="Numbering style" aria-haspopup="menu" aria-expanded={open}
      title="Numbering style" onMouseDown={e=>e.preventDefault()} popoverTarget={panelId}
      className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-1.5 text-xs font-medium text-slate-800 hover:border-blue-300 aria-expanded:bg-blue-50">
      <span className="min-w-4">{numberingStyles[selected]?.[1] ?? '1.'}</span><ChevronDown size={12}/>
    </button>
    <div id={panelId} ref={menu} popover="auto" role="menu" aria-label="List styles"
      onToggle={e=>{
        const visible=e.currentTarget.matches(':popover-open');
        setOpen(visible);
        if(visible)position();
      }}
      onKeyDown={e=>{
        e.stopPropagation();
        if(e.key==='Escape'){menu.current!.hidePopover();trigger.current?.focus();return;}
        const i=Array.from(e.currentTarget.querySelectorAll('button')).indexOf(e.target as HTMLButtonElement);
        const next={ArrowRight:i+1,ArrowLeft:i-1,ArrowUp:i-3,ArrowDown:i+3,Home:0,End:8}[e.key];
        if(next!=null){e.preventDefault();focus((next+9)%9);}
      }}
      className="fixed m-0 w-[min(304px,95vw)] max-h-[90vh] rounded-xl border border-slate-200 bg-white p-3 text-slate-800 shadow-xl">
      <div className="mb-2 flex items-center justify-between text-xs font-semibold">Numbering style
        <span className="text-slate-500 font-normal">{selected<0?'New list':'Current list'}</span>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {numberingStyles.map(([id,first],i)=>{
          const sample=[first,...samples[id]];
          return <button type="button" key={id} role="menuitemradio" aria-checked={selected===i}
            aria-label={sample.join(' ')} onClick={()=>{
              menu.current!.hidePopover();
              const chain=editor.chain().focus();
              if(!editor.isActive('orderedList'))chain.toggleOrderedList();
              chain.updateAttributes('orderedList',{numbering:id==='decimal'?null:id}).run();
            }}
            className="relative space-y-1.5 rounded-lg border border-slate-200 px-2 py-2.5 text-slate-700 hover:bg-slate-50 focus-visible:outline-blue-600 aria-checked:border-blue-800 aria-checked:bg-blue-50 aria-checked:text-blue-900">
            {selected===i&&<Check className="absolute top-1 right-1 text-blue-800" size={12}/>}
            {sample.map((label,j)=><span key={label} className="flex items-center gap-1.5 text-[12px] leading-3">
              <span className="w-5 text-right font-medium">{label}</span>
              <span className="h-0.5 rounded-full bg-current opacity-30" style={{width:[24,32,19][j]}}/>
            </span>)}
          </button>;
        })}
      </div>
    </div>
  </>;
}
