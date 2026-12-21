import React from 'react';
import { createPortal } from 'react-dom';
import type { NodeViewProps } from '@tiptap/react';
import { NodeSelection } from '@tiptap/pm/state';
import { closeHistory } from '@tiptap/pm/history';
import { ArrowDown, ArrowUp, GripVertical } from 'lucide-react';

export function MoveBlock({editor,getPos}:Pick<NodeViewProps,'editor'|'getPos'>){
  const marker=React.useRef<HTMLDivElement>(null);
  function move(up:boolean,boundary?:number){
    const pos=getPos();
    if(typeof pos!=='number'||!editor.isEditable)return;
    const {doc,tr}=editor.state;
    const block=doc.nodeAt(pos);
    if(!block?.isBlock)return;
    const adjacent=up?doc.resolve(pos).nodeBefore:doc.resolve(pos+block.nodeSize).nodeAfter;
    if(boundary===undefined){
      if(!adjacent || ['paperHeader','abstractBlock','referencesBlock'].includes(adjacent.type.name))return;
      boundary=up?pos-adjacent.nodeSize:pos+block.nodeSize+adjacent.nodeSize;
    }
    if(boundary>=pos && boundary<=pos+block.nodeSize)return;
    const target=boundary>pos?boundary-block.nodeSize:boundary;
    closeHistory(tr).delete(pos,pos+block.nodeSize).insert(target,block);
    editor.view.dispatch(tr.setSelection(NodeSelection.create(tr.doc,target)).scrollIntoView());
    editor.view.focus();
  }
  function locate(e:React.PointerEvent){
    const line=marker.current!;
    line.hidden=true;
    const hit=document.elementFromPoint(e.clientX,e.clientY);
    if(!hit||!editor.view.dom.contains(hit))return;
    // Resolve the hit block once instead of looking up every preceding
    // node view on every pixel of a drag through a long paper.
    const root=editor.view.dom;
    let el:Element|null=hit;
    while(el && el.parentElement!==root)el=el.parentElement;
    if(!el||el.classList.contains('ProseMirror-widget'))return;
    const pos=editor.view.posAtDOM(root,Array.prototype.indexOf.call(root.childNodes,el));
    const node=editor.state.doc.nodeAt(pos);
    if(!node?.isBlock)return;
    const box=el.getBoundingClientRect();
    const after=node.type.name==='paperHeader'||node.type.name==='abstractBlock'||
      (node.type.name!=='referencesBlock' && e.clientY>box.top+box.height/2);
    const at=after?pos+node.nodeSize:pos;
    if(editor.state.doc.nodeAt(at)?.type.name==='abstractBlock')return;
    Object.assign(line.style,{left:box.left+'px',top:(after?box.bottom:box.top)+'px',width:box.width+'px'});
    line.hidden=false;
    return at;
  }
  return <>
    {createPortal(<div ref={marker} hidden className="no-print pointer-events-none fixed z-[9999] h-0.5 bg-blue-600"/>,document.body)}
    <button type="button" title="Drag to move" aria-label="Drag to move" className="cursor-grab touch-none p-1"
      onPointerDown={e=>{
        if(e.button!==0)return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))locate(e);}}
      onPointerUp={e=>{
        if(!e.currentTarget.hasPointerCapture(e.pointerId))return;
        const at=locate(e);
        marker.current!.hidden=true;
        if(at!==undefined)move(false,at);
      }}
      onLostPointerCapture={()=>{if(marker.current)marker.current.hidden=true;}}>
      <GripVertical size={14}/>
    </button>
    {[true,false].map(up=>{
      const Icon=up?ArrowUp:ArrowDown;
      const label=up?'Move up':'Move down';
      return <button key={label} type="button" title={label} aria-label={label} className="hover:bg-slate-700 rounded p-1"
        onMouseDown={e=>e.preventDefault()} onClick={()=>move(up)}><Icon size={14}/></button>;
    })}
  </>;
}
