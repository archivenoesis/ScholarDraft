import React from 'react';
import { InputRule, Node, PasteRule } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, useEditorState, type Editor, type NodeViewProps } from '@tiptap/react';
import type { Node as DocNode } from '@tiptap/pm/model';
import { usePaperEditorContext } from '../context/PaperContext';

import { assetLabel, sectionLabel, type AssetKind } from '../utils/crossReferences';
import { toRoman } from '../utils/academicHelpers';
import type { TemplateId } from '../types/paper';

type Target = {id:string; kind:AssetKind; number:number; pos:number; parent?:string; title:string};
const cache = new WeakMap<DocNode,Target[]>();
export function targets(doc:DocNode) {
  let items=cache.get(doc);
  if(!items){
    const counts:Record<string,number>={};
    items=[];
    let parent:string|undefined;
    doc.descendants((node,pos)=>{
      const kind=node.type.name as AssetKind;
      if(!['academicFigure','academicTable','academicAlgorithm','academicEquation','heading'].includes(kind))return !node.isTextblock;
      const {id,title,caption,alt,latex}=node.attrs;
      const number=counts[kind]=(counts[kind]||0)+1;
      if(kind==='heading'&&node.attrs.level===2)parent=node.textContent;
      items!.push({id,kind,pos,number,parent:node.attrs.level===3?parent:undefined,title:String(node.textContent||title||caption||alt||latex||'Untitled')});
    });
    cache.set(doc,items);
  }
  return items;
}

export function useAssetNumber(editor:Editor,kind:AssetKind,id:string) {
  return useEditorState({editor,selector:({editor})=>
    targets(editor.state.doc).find(t=>t.id===id&&t.kind===kind)?.number??0});
}

function Reference({node,editor,selected}:NodeViewProps) {
  const {templateId,isViewMode}=usePaperEditorContext();
  const {kind,targetId}=node.attrs;
  const number=useAssetNumber(editor,kind,targetId);
  const section=useEditorState({editor,selector:({editor})=>{
    if(kind!=='heading')return null;
    const target=targets(editor.state.doc).find(t=>t.kind===kind&&t.id===targetId);
    return target?sectionLabel(target.title,target.parent):null;
  }});
  const label=section?section:assetLabel(kind,number,templateId);
  function jump(){
    const target=targets(editor.state.doc).find(t=>t.id===targetId&&t.kind===kind);
    if(!target)return;
    if(!isViewMode)editor.chain().focus().setNodeSelection(target.pos).run();
    const el=editor.view.nodeDOM(target.pos);
    if(el instanceof HTMLElement)el.scrollIntoView({block:'center'});
  }
  return <NodeViewWrapper as="span" contentEditable={false}
    role={number?'link':undefined} tabIndex={number?0:undefined}
    title={number?'Go to '+label:'Restore the item from the Library or replace this reference'}
    onClick={jump} onKeyDown={(e:React.KeyboardEvent)=>{
      if(e.key==='Enter'){e.preventDefault();e.stopPropagation();jump();}
    }}
    className={'whitespace-nowrap rounded-sm print:text-inherit print:bg-transparent '+
      (!number?'text-red-800 bg-red-50':isViewMode?'cursor-pointer':'cursor-pointer text-inherit hover:bg-blue-100 hover:underline '+
       (selected?'bg-blue-100 ring-1 ring-blue-800':''))}>
    {label}
  </NodeViewWrapper>;
}

const token=/\b(Fig\.?|Figure|Table|Eq\.?|Equation|Alg\.?|Algorithm)(?:[ \u00a0]+|(?=\())(\([1-9]\d*\)|[1-9]\d*\b|[IVXLCDM]+\b)/i;
const atCursor=new RegExp(token.source+'$', 'i');
function resolve(doc:DocNode, match:RegExpMatchArray,template:TemplateId){
  const prefix=match[1].toLowerCase();
  const kind:AssetKind=prefix.startsWith('eq')?'academicEquation':
    prefix.startsWith('alg')?'academicAlgorithm':prefix==='table'?'academicTable':'academicFigure';
  const parenthesized=match[2].startsWith('(');
  if(parenthesized&&kind!=='academicEquation')return null;
  const number=parenthesized?match[2].slice(1,-1):match[2];
  const target=targets(doc).find(t=>t.kind===kind && (String(t.number)===number||
    (kind==='academicTable'&&template==='ieee'&&toRoman(t.number)===match[2].toUpperCase())));
  return target?.id?{kind,targetId:target.id}:null;
}

export const CrossReference = Node.create<{template:()=>TemplateId}>({
  priority:1101, // Complete Tab before the paragraph indentation shortcut.
  name:'crossReference',group:'inline',inline:true,atom:true,selectable:true,
  addAttributes(){return {kind:{default:'academicFigure'},targetId:{default:''}};},
  parseHTML(){return [{tag:'span[data-type="cross-reference"]'}];},
  renderHTML({HTMLAttributes}){return ['span',{...HTMLAttributes,'data-type':'cross-reference'}];},
  addNodeView(){return ReactNodeViewRenderer(Reference);},
  addKeyboardShortcuts(){
    const complete=()=>{
      const {state,view}=this.editor;
      const {$from,empty}=state.selection;
      if(!empty||view.composing||!this.editor.isEditable||!$from.parent.isTextblock||
        $from.parent.type.spec.code||$from.marks().some(mark=>mark.type.spec.code))return false;
      const before=$from.parent.textBetween(Math.max(0,$from.parentOffset-48),$from.parentOffset,'','\ufffc');
      const match=atCursor.exec(before);
      if(!match)return false;
      const attrs=resolve(state.doc,match,this.options.template());
      if(!attrs)return false;
      view.dispatch(state.tr.replaceWith($from.pos-match[0].length,$from.pos,
        this.type.create(attrs,null,$from.marks())));
      return true;
    };
    return {
      Tab:complete,
      // Complete the label, then let the normal Enter handler split the block.
      Enter:()=>{complete();return false;},
    };
  },
  addInputRules(){
    return [new InputRule({
      // Wait for a delimiter so that typing 12 never links to item 1.
      find:new RegExp(token.source+'([ \\u00a0,;:!?.)\\]])$', 'i'),
      handler:({state,range,match})=>{
        const start=state.doc.resolve(range.from);
        const attrs=resolve(state.doc,match,this.options.template());
        if(!attrs||start.parent.type.spec.code||start.marks().some(m=>m.type.spec.code))return null;
        state.tr.replaceWith(range.from,range.to,[this.type.create(attrs,null,start.marks()),state.schema.text(match[3],start.marks())]);
      },
    })];
  },
  addPasteRules(){
    return [new PasteRule({
      find:new RegExp(token.source,'gi'),
      handler:({state,range,match})=>{
        const start=state.doc.resolve(range.from);
        const attrs=resolve(state.doc,match,this.options.template());
        if(!attrs||start.parent.type.spec.code||start.marks().some(m=>m.type.spec.code))return;
        state.tr.replaceWith(range.from,range.to,this.type.create(attrs,null,start.marks()));
      },
    })];
  },
});
