import {Node, type Editor} from '@tiptap/core';
import {TextSelection} from '@tiptap/pm/state';
import {closeHistory} from '@tiptap/pm/history';
import type {TemplateId} from '../types/paper';

export const PageBreak=Node.create({
  name:'manualBreak',group:'block',atom:true,
  parseHTML(){return [{tag:'div[data-manual-break]'}]},
  renderHTML(){return ['div',{'data-manual-break':'true','aria-label':'Page break'}]},
});

export const PaperNote=Node.create({
  name:'paperNote',group:'inline',inline:true,atom:true,
  addAttributes(){return {note:{default:''}}},
  parseHTML(){return [{tag:'sup[data-paper-note]'}]},
  renderHTML({node}){return ['sup',{'data-paper-note':'',note:node.attrs.note,title:node.attrs.note}]},
  addNodeView(){return ({editor,node,getPos})=>{
    const dom=document.createElement('sup');
    dom.dataset.paperNote='';
    dom.title=node.attrs.note;
    dom.onclick=()=>{
      if(!editor.isEditable)return;
      noteDialog(editor,node.attrs.note,getPos);
    };
    return {dom};
  }}
});

function noteDialog(editor:Editor,note='',getPos?:()=>number|undefined){
  const dialog=document.createElement('dialog');
  dialog.className='paper-chooser';
  const heading=document.createElement('strong');
  heading.textContent='Footnote';
  heading.id='footnote-label';
  dialog.setAttribute('aria-labelledby',heading.id);
  dialog.append(heading);
  dialog.onclose=()=>{dialog.remove();editor.commands.focus()};
  dialog.onkeydown=e=>e.stopPropagation();
  const add=(name:string,run:()=>void)=>{
    const button=document.createElement('button');
    button.textContent=name;
    button.onclick=()=>{dialog.close();run()};
    dialog.append(button);
    return button;
  };
  add('Close',()=>{}).className='close-choice';
  document.body.append(dialog);
  dialog.showModal();
  const area=document.createElement('textarea');
  area.setAttribute('aria-label','Footnote text');
  area.value=note;area.placeholder='Enter footnote text';area.maxLength=600;
  dialog.append(area);
  const save=add(getPos?'Save':'Insert',()=>{
    const pos=getPos?.();
    if(getPos){
      if(pos!=null)editor.view.dispatch(editor.state.tr.setNodeMarkup(pos,undefined,{note:area.value.trim()}));
    }else editor.commands.insertContentAt(editor.state.selection.to,{type:'paperNote',attrs:{note:area.value.trim()}});
  });
  save.disabled=!note;
  area.oninput=()=>{save.disabled=!area.value.trim()};
  area.focus();
}

export const paperActions = ['insertAppendix', 'insertFootnote', 'insertPageBreak'] as const;
export type PaperAction = typeof paperActions[number];

export function canRunPaperAction(editor: Editor, action: PaperAction) {
  if (editor.isDestroyed || !editor.isEditable) return false;
  if (action === 'insertAppendix') return true;
  const { $to } = editor.state.selection;
  if (action === 'insertFootnote') {
    return $to.parent.isTextblock && !$to.parent.type.spec.code
      && $to.parent.canReplaceWith($to.index(), $to.index(), editor.schema.nodes.paperNote);
  }
  return $to.depth === 0 || ($to.depth === 1 && $to.parent.isTextblock && !$to.parent.type.spec.code);
}

export function runPaperAction(editor: Editor, template: TemplateId, action: PaperAction) {
  if (!canRunPaperAction(editor, action)) return false;
  const { doc, schema, selection, tr } = editor.state;
  if (action === 'insertFootnote') {
    noteDialog(editor);
    return true;
  }
  closeHistory(tr);
  if (action === 'insertAppendix') {
    // Keep the manuscript intact even when the user has selected text.
    let pos = doc.content.size;
    if (template === 'ieee') {
      doc.forEach((node, offset) => {
        if (node.type.name === 'referencesBlock') pos = offset;
      });
    }
    const heading = schema.nodes.heading.create({ level: 2 }, schema.text('Appendix A. '));
    tr.insert(pos, heading);
    tr.setSelection(TextSelection.create(tr.doc, pos + heading.nodeSize - 1));
  } else {
    const { $to } = selection;
    let pos = $to.pos;
    let needsParagraph = true;
    if ($to.depth === 1) {
      if ($to.parentOffset === 0) {
        pos = $to.before();
        needsParagraph = false;
      } else if ($to.parentOffset === $to.parent.content.size) {
        pos = $to.after();
      } else {
        tr.split(pos);
        pos++;
        needsParagraph = false;
      }
    }
    const pageBreak = schema.nodes.manualBreak.create();
    tr.insert(pos, needsParagraph ? [pageBreak, schema.nodes.paragraph.create()] : pageBreak);
    tr.setSelection(TextSelection.create(tr.doc, pos + pageBreak.nodeSize + 1));
  }
  editor.view.dispatch(tr.scrollIntoView());
  editor.commands.focus();
  return true;
}
