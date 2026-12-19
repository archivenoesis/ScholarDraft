import {Extension} from '@tiptap/core';
import {Plugin,PluginKey} from '@tiptap/pm/state';
import {DecorationSet} from '@tiptap/pm/view';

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
