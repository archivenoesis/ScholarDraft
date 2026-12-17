import React, {useLayoutEffect,useRef,useState} from 'react';
import {ChevronLeft,ChevronRight} from 'lucide-react';

export function ToolRow({children,label}: {children:React.ReactNode;label:string}){
  const row=useRef<HTMLDivElement>(null);
  const [overflow,setOverflow]=useState(false);
  const [end,setEnd]=useState(false);
  function update(){
    const el=row.current;
    if(!el?.parentElement)return;
    setOverflow(el.scrollWidth>el.parentElement.clientWidth+1);
    setEnd(el.scrollLeft+el.clientWidth>=el.scrollWidth-2);
  }
  useLayoutEffect(()=>{
    const observer=new ResizeObserver(update);
    observer.observe(row.current!.parentElement!);
    observer.observe(row.current!);
    for(const child of row.current!.children)observer.observe(child);
    return ()=>observer.disconnect();
  },[]);
  return <div className="tool-row" role="group" aria-label={label}>
    <div ref={row} className="tool-strip flex flex-wrap items-center gap-1" onScroll={update}
      onMouseDown={e=>{if(!(e.target instanceof HTMLSelectElement) && !e.currentTarget.closest('.block-tools-dock'))e.preventDefault();}}>
      {children}
    </div>
    {overflow&&<button type="button" className="tool-scroll shrink-0 rounded text-blue-900 hover:bg-blue-100"
      aria-label={(end?'Start of ':'More ')+label} onMouseDown={e=>e.preventDefault()}
      onClick={()=>{
        const el=row.current!;
        el.scrollTo({left:end?0:el.scrollLeft+el.clientWidth*.8,behavior:'smooth'});
      }}>
      {end?<ChevronLeft size={16}/>:<ChevronRight size={16}/>}
    </button>}
  </div>;
}
