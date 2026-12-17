import React, { useRef, useState } from 'react';
import type { Editor } from '@tiptap/react';
import { Check, ChevronDown } from 'lucide-react';
import { bulletStyles, numberingStyles } from '../extensions/ListNumbering';

const samples = {
  decimal: ['2.', '3.'], paren: ['2)', '3)'], 'dot-paren': ['2.)', '3.)'],
  round: ['(2)', '(3)'], square: ['[2]', '[3]'], alpha: ['b)', 'c)'],
  'upper-alpha': ['B.', 'C.'], roman: ['ii.', 'iii.'], 'upper-roman': ['II.', 'III.'],
};

export function NumberingPicker({editor, value, bullets=false}: {editor: Editor; value: string; bullets?: boolean}) {
  const styles = bullets ? bulletStyles : numberingStyles;
  const title = bullets ? 'Bullet style' : 'Numbering style';
  const menu = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const selected = styles.findIndex(([id]) => id === value);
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
    <button type="button" ref={trigger} aria-label={title} aria-haspopup="menu" aria-expanded={open}
      title={title} onMouseDown={e=>e.preventDefault()} popoverTarget={panelId}
      className="inline-flex h-7 w-4 -ml-0.5 items-center justify-center rounded text-slate-700 hover:bg-slate-200 aria-expanded:bg-blue-100">
      <ChevronDown size={12}/>
    </button>
    <div id={panelId} ref={menu} popover="auto" role="menu" aria-label={bullets ? 'Bullet styles' : 'Numbering styles'}
      onToggle={e=>{
        const visible=e.currentTarget.matches(':popover-open');
        setOpen(visible);
        if(visible)position();
      }}
      onKeyDown={e=>{
        e.stopPropagation();
        if(e.key==='Escape'){menu.current!.hidePopover();trigger.current?.focus();return;}
        const i=Array.from(e.currentTarget.querySelectorAll('button')).indexOf(e.target as HTMLButtonElement);
        const next={ArrowRight:i+1,ArrowLeft:i-1,ArrowUp:i-1,ArrowDown:i+1,Home:0,End:styles.length-1}[e.key];
        if(next!=null){e.preventDefault();focus((next+styles.length)%styles.length);}
      }}
      className="fixed m-0 w-44 max-h-[90vh] rounded-lg border border-slate-200 bg-white p-1 shadow-xl">
      <div className="grid gap-0.5">
        {styles.map(([id,first],i)=>{
          const sample=[first,...(id in samples ? samples[id as keyof typeof samples] : [first,first])];
          return <button type="button" key={id} role="menuitemradio" aria-checked={selected===i}
            aria-label={bullets ? bulletStyles[i][2] : sample.join(' ')} onClick={()=>{
              menu.current!.hidePopover();
              const chain=editor.chain().focus();
              if(bullets){
                const bullet=id==='disc'?null:id;
                const {$from,empty}=editor.state.selection;
                if(empty){
                  for(let depth=$from.depth;depth>0;depth--){
                    const parent=$from.node(depth);
                    if(parent.type.name==='orderedList')break;
                    if(parent.type.name==='bulletList'){
                      chain.command(({tr})=>{
                        tr.setNodeMarkup($from.before(depth),undefined,{...parent.attrs,bullet});
                        return true;
                      }).run();
                      return;
                    }
                  }
                }
                if(!editor.isActive('bulletList'))chain.toggleBulletList();
                chain.updateAttributes('bulletList',{bullet}).run();
                return;
              }
              if(!editor.isActive('orderedList'))chain.toggleOrderedList();
              chain.updateAttributes('orderedList',{numbering:id==='decimal'?null:id}).run();
            }}
            className="flex items-center gap-2 rounded px-2 py-1 text-sm text-slate-700 hover:bg-slate-100 focus-visible:outline-blue-600 aria-checked:bg-blue-100 aria-checked:font-semibold aria-checked:text-blue-900">
            {bullets ? <>
              <span aria-hidden="true" className="w-5 text-center text-lg leading-6">{first}</span>
              {bulletStyles[i][2]}
            </> : (
              <span className="grid grid-cols-3 gap-2 text-center leading-6 tabular-nums">
                {sample.map(label=><span key={label}>{label}</span>)}
              </span>
            )}
            {selected===i && <Check className="ml-auto" size={15}/>}
          </button>;
        })}
      </div>
    </div>
  </>;
}
