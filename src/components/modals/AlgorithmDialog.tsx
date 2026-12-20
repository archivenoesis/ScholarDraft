import React,{useState} from 'react';
import {closeHistory} from '@tiptap/pm/history';
import {createRoot} from 'react-dom/client';
import type {Editor} from '@tiptap/core';
import type {Node} from '@tiptap/pm/model';
import {algorithmLines,type AlgorithmData} from '../../extensions/Algorithm';
import {afterSelectedObject,newAssetId} from '../../extensions/PaperAssets';
import {AlgorithmPreview} from '../AlgorithmPreview';
import {ListTree,X} from 'lucide-react';

const sample={caption:'Find the maximum value',input:'A nonempty list A',output:'The largest element in A',
  steps:'best ← A[1]\nfor i ← 2 to length(A) do\n  if A[i] > best then\n    best ← A[i]\n  end if\nend for\nreturn best'};

export function open(editor:Editor,target?:Node){
  const dialog=document.createElement('dialog');
  dialog.className='sd-dialog';
  dialog.setAttribute('aria-label',target?'Edit algorithm':'Insert algorithm');
  document.body.append(dialog);
  const root=createRoot(dialog);
  dialog.onclose=()=>{root.unmount();dialog.remove();if(!editor.isDestroyed)editor.commands.focus()};
  const {doc,selection}=editor.state;
  const after=afterSelectedObject(editor.state);
  let number=1,pos:number|undefined;
  doc.descendants((n,p)=>{
    if(n===target)pos=p;
    if(n.type.name==='academicAlgorithm'&&(target?pos==null:p<(after??selection.from)))number++;
    return !n.isTextblock;
  });
  function Form(){
    const [a,set]=useState<AlgorithmData>(target?target.attrs as AlgorithmData:sample);
    const [error,fail]=useState('');
    const rows=algorithmLines(a.steps);
    function apply(remove=false){
      if(editor.isDestroyed||!editor.isEditable||editor.state.doc!==doc||(target&&pos==null)){
        fail('The paper changed. Close this window and try again.');return;
      }
      const attrs={id:target?.attrs.id??newAssetId(),caption:a.caption.trim(),input:a.input.trim(),output:a.output.trim(),steps:a.steps.trimEnd()};
      if(target&&pos!=null){
        const tr=closeHistory(editor.state.tr);
        editor.view.dispatch(remove?tr.delete(pos,pos+target.nodeSize):tr.setNodeMarkup(pos,undefined,attrs));
      }else{
        const chain=editor.chain().command(({tr})=>{closeHistory(tr);return true});
        const node={type:'academicAlgorithm',attrs};
        const inserted=after==null?chain.insertContent(node).run():chain.insertContentAt(after,node).run();
        if(!inserted){fail('Choose a paragraph in the paper first.');return;}
      }
      dialog.close();
    }
    return <form onSubmit={e=>{e.preventDefault();apply()}} onKeyDown={e=>e.stopPropagation()}>
      <header className="flex items-center gap-2 border-b border-slate-200 px-6 py-4 font-semibold text-blue-950">
        <ListTree size={19}/>{target?'Edit algorithm':'Insert algorithm'}
        <button type="button" aria-label="Close" className="ml-auto" onClick={()=>dialog.close()}><X size={18}/></button>
      </header>
      <div className="grid md:grid-cols-2">
        <div className="space-y-3 p-6">
          {(['caption','input','output'] as const).map(k=><label key={k} className="block font-medium capitalize">{k}
            <input required={k==='caption'} value={a[k]} onChange={e=>set({...a,[k]:e.target.value})}/>
          </label>)}
          <label className="block font-medium">Pseudocode
            <textarea rows={9} spellCheck={false} value={a.steps} onChange={e=>set({...a,steps:e.target.value})}/>
          </label>
          <p className="text-xs text-slate-500">One step per line. Use spaces to indent nested steps.</p>
        </div>
        <div className="bg-slate-50 p-6">
          <div className="mb-4 text-xs font-semibold tracking-widest text-slate-500">LIVE PREVIEW</div>
          <AlgorithmPreview data={a} number={number} rows={rows}/>
          {error&&<p role="alert" className="text-red-700">{error}</p>}
        </div>
      </div>
      <footer className="flex items-center gap-4 border-t border-slate-200 px-6 py-4">
        {target&&<button type="button" className="text-red-700" onClick={()=>apply(true)}>Remove algorithm</button>}
        <button type="button" className="ml-auto" onClick={()=>dialog.close()}>Cancel</button>
        <button className="rounded-lg bg-blue-900 px-4 py-2 font-medium text-white disabled:opacity-50" disabled={!rows.length||!a.caption.trim()}>{target?'Save changes':'Insert algorithm'}</button>
      </footer>
    </form>;
  }
  root.render(<Form/>);
  dialog.showModal();
}
