import {Node, type Editor} from '@tiptap/core';
import {NodeSelection} from '@tiptap/pm/state';
import {DOMSerializer,type Node as DocNode} from '@tiptap/pm/model';

export type AlgorithmData={caption:string; input:string; output:string; steps:string};

export function algorithmLines(steps:string){
  return steps.replace(/\t/g,'  ').split(/\r?\n/).filter(s=>s.trim()).map(s=>{
    const text=s.trim();
    const keyword=text.match(/^(?:for each|end (?:if|for|while)|else if|if|else|for|while|return|repeat|until|break|continue|procedure)\b/i)?.[0]??'';
    return {text,keyword,indent:s.length-s.trimStart().length};
  });
}
export function openAlgorithm(editor:Editor,target?:DocNode){
  return import('../components/modals/AlgorithmDialog').then(({open})=>{
    if(!editor.isDestroyed&&editor.isEditable)open(editor,target);
  });
}

export const Algorithm=Node.create({
  name:'academicAlgorithm',group:'block',atom:true,draggable:true,
  addKeyboardShortcuts(){
    return {Enter:()=>{
      const selection=this.editor.state.selection;
      if(!(selection instanceof NodeSelection)||selection.node.type!==this.type||!this.editor.isEditable)return false;
      void openAlgorithm(this.editor,selection.node);
      return true;
    }};
  },
  addAttributes(){
    return {caption:{default:''},input:{default:''},output:{default:''},steps:{default:''}};
  },
  parseHTML(){return [{tag:'div[data-type="algorithm"]',getAttrs:el=>{
    try{
      const data=JSON.parse(el.getAttribute('data-algorithm')||'null');
      if(['caption','input','output','steps'].every(k=>typeof data?.[k]==='string'))
        return {id:typeof data.id==='string'?data.id:null,caption:data.caption,input:data.input,output:data.output,steps:data.steps};
    }catch{ /* unrelated clipboard markup */ }
    return false;
  }}]},
  renderHTML({node}){
    const a=node.attrs as AlgorithmData;
    return ['div',{'data-type':'algorithm','data-algorithm':JSON.stringify(a),class:'sd-algorithm'},
      ['div',{class:'sd-caption'},['strong',{class:'sd-auto'}],['span',{'data-find-field':'caption'},a.caption]],
      ...(['input','output'] as const).filter(k=>a[k]).map(k=>['div',{},['strong',{},k==='input'?'Input: ':'Output: '],['span',{'data-find-field':k},a[k]]] as const),
      ...algorithmLines(a.steps).map(({text,keyword,indent},i)=>
        ['div',{class:'sd-step'},['span',{},String(i+1)],['div',{'data-find-field':'steps.'+i,style:'padding-left:'+Math.min(indent,24)+'ch'},['strong',{},keyword],text.slice(keyword.length)]] as const)];
  },
  addNodeView(){
    return ({node,editor,getPos})=>{
      const {dom}=DOMSerializer.renderSpec(document,this.type.spec.toDOM!(node));
      const button=document.createElement('button');
      button.type='button';button.textContent='Edit';button.className='sd-edit no-print';
      button.setAttribute('aria-label','Edit algorithm');
      const edit=()=>{
        const pos=getPos();
        const current=pos==null?null:editor.state.doc.nodeAt(pos);
        if(current?.type===node.type)void openAlgorithm(editor,current);
      };
      button.onclick=edit;
      (dom as HTMLElement).append(button);
      (dom as HTMLElement).ondblclick=e=>{if(e.target!==button)edit()};
      return {dom:dom as HTMLElement,stopEvent:e=>e.target===button};
    };
  },
});
