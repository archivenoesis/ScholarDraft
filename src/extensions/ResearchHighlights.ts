import {Extension, type Editor} from '@tiptap/core';
import {Plugin,PluginKey} from '@tiptap/pm/state';
import {Decoration,DecorationSet} from '@tiptap/pm/view';
import type {Section} from '../research/sections';
import type {Signal} from '../research/offline.mjs';

export const researchMarks = new PluginKey<DecorationSet>('researchHighlights');
const marks = researchMarks;
export const ResearchHighlights=Extension.create({
  name:'researchHighlights',
  addProseMirrorPlugins(){
    return [new Plugin({
      key:marks,
      state:{
        init:()=>DecorationSet.empty,
        apply:(tr,prev)=>tr.docChanged ? DecorationSet.empty : tr.getMeta(marks)??prev,
      },
      props:{decorations:state=>marks.getState(state)},
    })];
  },
});

export function markSections(editor:Editor,rows:{ranges:Section['ranges'];result:{signal:Signal}|null}[],focus?:Section['ranges']) {
  if(editor.isDestroyed)return;
  const {doc,tr}=editor.state;
  const decorations:Decoration[]=[];
  for(const {result,ranges} of rows){
    if(!result&&ranges!==focus)continue;
    const attrs={class:[result?'research-'+result.signal:'',ranges===focus?'research-focus':''].join(' ').trim()};
    for(const {from,to,block} of ranges){
      if(from>=to||to>doc.content.size)continue;
      decorations.push(block?Decoration.node(from,to,attrs):Decoration.inline(from,to,attrs));
    }
  }
  const next=DecorationSet.create(doc,decorations);
  if(marks.getState(editor.state)===next)return;
  editor.view.dispatch(tr.setMeta(marks,next).setMeta('addToHistory',false));
}
