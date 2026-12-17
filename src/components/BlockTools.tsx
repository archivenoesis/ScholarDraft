import React from 'react';
import {createPortal} from 'react-dom';

// On compact screens, keep the controls at screen scale even when the
// paper is zoomed down to fit, or panned to another column.
export function BlockTools({children}:{children:React.ReactElement}) {
  const [dock,setDock]=React.useState<Element|null>(null);
  React.useLayoutEffect(()=>{
    const query=window.matchMedia('(max-width: 1119px)');
    const update=()=>setDock(query.matches?document.querySelector('.block-tools-dock'):null);
    update();
    query.addEventListener('change',update);
    return ()=>query.removeEventListener('change',update);
  },[]);
  return dock?createPortal(children,dock):children;
}
