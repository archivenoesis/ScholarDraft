import React, {useId, useRef} from 'react';
import {ChevronDown, X} from 'lucide-react';
import {lineWeights, type tableSeparators} from '../utils/tableSeparators';
import type {TableSeparators} from '../types/paper';
import type {TableCellRange} from '../utils/tableHelpers';

interface Props {
  lines: ReturnType<typeof tableSeparators>;
  range: (TableCellRange & {section: 'header' | 'body' | 'both'}) | null;
  headers: number;
  apply: (value: TableSeparators | null) => void;
}

export function TableLinePicker({lines, range, headers, apply}: Props) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    // Table fields can take over the pointer gesture before native light dismissal.
    const dismiss = (event: PointerEvent) => {
      const menu = panel.current;
      const target = event.target as Node;
      if (menu?.matches(':popover-open') && !menu.contains(target) && !trigger.current?.contains(target)) {
        menu.hidePopover();
      }
    };
    document.addEventListener('pointerdown', dismiss, true);
    return () => document.removeEventListener('pointerdown', dismiss, true);
  }, []);
  const offset = range?.section === 'body' ? 0 : headers;
  const sides = range ? [
    ['Above', 'row', range.startRow - offset],
    ['Below', 'row', range.endRow + 1 - offset],
    ['Left', 'col', range.startCol],
    ['Right', 'col', range.endCol + 1],
  ] as const : [];
  const available = sides.some(([,axis,at]) => lines.valid(axis,at));
  const weights = [0,...lineWeights];

  return <>
    <button ref={trigger} type="button" aria-label="Row and column separators"
      data-tooltip="Set row and column line weights" popoverTarget={id}
      disabled={!available && !lines.active}
      className="flex items-center justify-between w-[4.5rem] rounded bg-slate-800 text-white hover:bg-slate-700 disabled:opacity-50">
      Lines<ChevronDown size={13}/>
    </button>
    <div ref={panel} id={id} popover="auto" role="group" aria-label="Line weight"
      className="fixed inset-auto m-0 w-[min(310px,calc(100vw-16px))] overflow-auto rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-800 shadow-xl"
      onBeforeToggle={e=>{
        if ((e.nativeEvent as ToggleEvent).newState !== 'open') return;
        const rect = trigger.current!.getBoundingClientRect();
        const style = e.currentTarget.style;
        style.left = Math.max(8, Math.min(rect.left, innerWidth-318))+'px';
        style.bottom = (innerHeight-rect.top+6)+'px';
        style.maxHeight = Math.max(80,rect.top-14)+'px';
      }}>
      <div className="mb-2 flex items-center justify-between">
        <strong>Line weight (pt)</strong>
        <button type="button" className="text-blue-900 hover:underline disabled:text-slate-400 disabled:no-underline"
          aria-label="Clear all separators" disabled={!lines.active} onClick={()=>apply(null)}>Clear all</button>
      </div>
      {available ? <div className="grid grid-cols-[3.75rem_repeat(5,minmax(0,1fr))] items-center gap-1">
        <span/>
        {weights.map(pt=><span key={pt} className="text-center text-[11px] tabular-nums text-slate-500">{pt||'Off'}</span>)}
        {sides.map(([side,axis,at])=>{
          const enabled = lines.valid(axis,at);
          const current = lines.weight(axis,at);
          return <React.Fragment key={side}>
            <span className={enabled?'font-medium':'text-slate-400'}>{side}</span>
            {weights.map(pt=><button key={pt} type="button" disabled={!enabled}
              aria-label={side+' '+(pt?pt+' pt':'off')} aria-pressed={enabled && current===pt}
              onClick={()=>{if(current!==pt) apply(lines.setWeight(axis,at,pt))}}
              className="grid h-9 place-items-center rounded-md border border-slate-200 bg-white enabled:hover:bg-blue-50 disabled:opacity-30 aria-pressed:border-blue-800 aria-pressed:bg-blue-100 aria-pressed:text-blue-950">
              {pt ? <span aria-hidden="true" className="block w-5 bg-current" style={{height:pt+'pt'}}/> : <X size={13}/>}
            </button>)}
          </React.Fragment>;
        })}
      </div> : <p className="whitespace-normal text-slate-500">Select a cell next to a separator to change its weight.</p>}
    </div>
  </>;
}
