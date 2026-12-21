import { Extension, type Editor, type JSONContent } from '@tiptap/core';
import type { Node } from '@tiptap/pm/model';
import { ReplaceStep } from '@tiptap/pm/transform';
import { NodeSelection, Plugin, PluginKey, type EditorState, type Transaction } from '@tiptap/pm/state';
import { isFigureGrid } from '../utils/figures';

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

// Changing an attribute of the document root makes ProseMirror destroy
// every node view. Keep detached items in editor state until serialization.
export const assetStorage = new PluginKey<JSONContent[]>('storedAssets');

function loadedAssets(doc:Node):JSONContent[] {
  return Array.isArray(doc.attrs.storedAssets) ? doc.attrs.storedAssets.filter((item:JSONContent)=>
    item?.attrs && (assetTypes.has(item.type??'') || item.type==='inlineEquation')) : [];
}

export function storedAssets(state:EditorState) {
  return assetStorage.getState(state) ?? loadedAssets(state.doc);
}

export function forgetAsset(editor:Editor, block:JSONContent) {
  const stored=storedAssets(editor.state);
  if(!stored.includes(block))return;
  const transaction=editor.state.tr.setMeta(assetStorage,stored.filter(item=>item!==block));
  editor.view.dispatch(transaction);
  // A library-only change has no document steps. Notify draft saving too.
  editor.emit('update',{editor,transaction,appendedTransactions:[]});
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
  onBeforeCreate(){
    // Keep getJSON() compatible with existing projects for every caller,
    // including immediate saves and recovery before the next React render.
    const editor=this.editor;
    const serialize=editor.getJSON.bind(editor);
    editor.getJSON=()=>{
      const json=serialize();
      const stored=storedAssets(editor.state);
      return {...json,attrs:{...json.attrs,storedAssets:stored.length?stored:null}};
    };
  },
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
    return [new Plugin<JSONContent[]>({
      key:assetStorage,
      state:{
        init:(_,state)=>loadedAssets(state.doc),
        apply:(tr,stored)=>tr.getMeta(assetStorage) ?? stored,
      },
      appendTransaction(transactions, before, after){
        if(!transactions.some(t=>t.getMeta('initializeAssets')||(t.docChanged&&!isInlineEdit(t)))) return null;
        const tr=after.tr;
        const ids=new Set<string>();
        const live=paperAssets(after.doc,true);
        for(const {node,pos} of live){
          const id=node.attrs.id&&!ids.has(node.attrs.id)?node.attrs.id:newAssetId();
          let panels=node.attrs.panels;
          // The letter is positional. Keep an identity on the picture so a
          // reference follows it across reordering, including older grids.
          if(node.type.name==='academicFigure'&&isFigureGrid(panels)){
            const seen=new Set<string>();
            const items=panels.items.map(item=>{
              const key=typeof item.id==='string'&&item.id&&!seen.has(item.id)?item.id:newAssetId();
              seen.add(key);
              return key===item.id?item:{...item,id:key};
            });
            if(items.some((item,i)=>item!==panels.items[i]))panels={...panels,items};
          }
          if(id!==node.attrs.id||panels!==node.attrs.panels)
            tr.setNodeMarkup(pos,undefined,{...node.attrs,id,panels});
          ids.add(id);
        }
        const stored=storedAssets(after);
        // Undo, redo, or reinsertion can put a stored item back in the paper.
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
          tr.setMeta(assetStorage,next);
        }
        return tr.docChanged || tr.getMeta(assetStorage) ? tr.setMeta('addToHistory',false) : null;
      }
    })];
  }
});
