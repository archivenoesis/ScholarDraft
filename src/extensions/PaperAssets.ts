import { Extension, type JSONContent } from '@tiptap/core';
import type { Node } from '@tiptap/pm/model';
import { ReplaceStep } from '@tiptap/pm/transform';
import { NodeSelection, Plugin, type EditorState, type Transaction } from '@tiptap/pm/state';

export const newAssetId = () => crypto.randomUUID?.() ?? 'asset-'+Date.now()+'-'+Math.random().toString(36).slice(2);

const assetTypes = new Set(['academicTable','academicFigure','academicEquation','academicAlgorithm']);

// Insert commands must not replace a selected object. Keep the title and
// abstract together when the editor starts with the title block selected.
export function afterSelectedObject({doc,selection}:EditorState){
  if(!(selection instanceof NodeSelection))return;
  const next=doc.nodeAt(selection.to);
  return selection.to+(selection.node.type.name==='paperHeader'&&next?.type.name==='abstractBlock'?next.nodeSize:0);
}

export function paperAssets(doc: Node, includeAll = false) {
  const items: {node:Node; pos:number}[] = [];
  doc.descendants((node,pos)=>{
    if (includeAll ? assetTypes.has(node.type.name) :
      node.type.name === 'academicTable' || node.type.name === 'academicFigure') items.push({node,pos});
    return !node.isTextblock;
  });
  return items;
}

// Preserve older stored inline equations when writing other library changes.
export function storedAssets(doc:Node):JSONContent[] {
  return Array.isArray(doc.attrs.storedAssets) ? doc.attrs.storedAssets.filter((item:JSONContent)=>
    item?.attrs && (assetTypes.has(item.type??'') || item.type==='inlineEquation')) : [];
}

// A replacement confined to one text block cannot add or remove a paper block.
export function isInlineEdit(tr:Transaction) {
  if(tr.steps.length!==1)return false;
  const step=tr.steps[0];
  if(!(step instanceof ReplaceStep) || step.slice.openStart || step.slice.openEnd)return false;
  const start=tr.before.resolve(step.from);
  return start.parent.isTextblock && step.to<=start.end() &&
    step.slice.content.content.every(node=>node.isInline);
}

// Only detached blocks need a second home. Live blocks are always read from the paper.
export const PaperAssets = Extension.create({
  name:'paperAssets',
  onCreate(){
    // Loaded projects may predate stable asset IDs.
    const {state,view}=this.editor;
    view.dispatch(state.tr.setMeta('initializeAssets',true));
  },
  addGlobalAttributes(){
    return [{types:['academicEquation','academicAlgorithm'],attributes:{id:{default:null,rendered:false}}},
      {types:['doc'],attributes:{storedAssets:{default:null,rendered:false}}}];
  },
  addProseMirrorPlugins(){
    return [new Plugin({
      appendTransaction(transactions, before, after){
        if(!transactions.some(t=>t.getMeta('initializeAssets')||(t.docChanged&&!isInlineEdit(t)))) return null;
        const tr=after.tr;
        const ids=new Set<string>();
        const live=paperAssets(after.doc,true);
        for(const {node,pos} of live){
          let id=node.attrs.id;
          if(!id||ids.has(id)){
            id=newAssetId();
            tr.setNodeMarkup(pos,undefined,{...node.attrs,id});
          }
          ids.add(id);
        }
        const stored=storedAssets(after.doc);
        // Redo may already have restored the detached block in the document attributes.
        const next=stored.filter(item=>{
          const id=item.attrs!.id;
          if(!id)return true;
          if(ids.has(id))return false;
          ids.add(id);
          return true;
        });
        for(const {node} of paperAssets(before.doc,true)){
          if(ids.has(node.attrs.id) || (!node.attrs.id && live.some(item=>item.node===node)))continue;
          next.push({...node.toJSON(),attrs:{...node.attrs,id:node.attrs.id||newAssetId()}});
        }
        if(next.length!==stored.length||next.some((item,i)=>item!==stored[i])){
          tr.setDocAttribute('storedAssets',next.length?next:null);
        }
        return tr.docChanged ? tr.setMeta('addToHistory',false) : null;
      }
    })];
  }
});
