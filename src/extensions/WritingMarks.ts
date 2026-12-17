import {researchMarks} from './ResearchHighlights';
import { Extension, type Editor } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { Warning } from '../utils/writingChecks';

const key = new PluginKey<DecorationSet>('writingMarks');
export const WritingMarks = Extension.create({
  name:'writingMarks',
  addProseMirrorPlugins(){
    return [new Plugin({
      key,
      state:{
        init:()=>DecorationSet.empty,
        apply(tr,previous){
          return tr.getMeta(key) ?? (tr.docChanged ? previous.map(tr.mapping,tr.doc) : previous);
        },
      },
      // Overlapping inline decorations fragment the selected AI passage.
      // Keep suggestions mapped and restore them when the overlay clears.
      props:{decorations:state=>{
        const overlay=researchMarks.getState(state);
        return overlay && overlay!==DecorationSet.empty ? DecorationSet.empty : key.getState(state);
      }},
    })];
  },
});

export function markWriting(editor:Editor, warnings:Warning[]){
  if(editor.isDestroyed)return;
  const {doc,tr}=editor.state;
  const marks:Decoration[]=[];
  for(const warning of warnings){
    for(const target of warning.locations){
      if('field' in target)continue;
      marks.push(Decoration.inline(target.from,target.to,{
        class:'writing-suggestion','data-writing-rule':warning.id,title:warning.title+' · '+warning.advice,
      }));
    }
  }
  if(!marks.length && key.getState(editor.state)===DecorationSet.empty)return;
  editor.view.dispatch(tr.setMeta(key,DecorationSet.create(doc,marks)).setMeta('addToHistory',false));
}
