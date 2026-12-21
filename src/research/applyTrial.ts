import type {Editor} from '@tiptap/core';
import {closeHistory} from '@tiptap/pm/history';
import {locate} from './revisionAdvice';
import {scoringText,type Section} from './sections';
import {tokenCount} from './offline.mjs';
import type {PdfInput} from './pdfText';

export type TrialEdit={start:number;original:string;replacement:string};
export type ApplyTrial=(edit:TrialEdit)=>string|undefined;
type Target=Pick<Section,'pos'|'ranges'|'paragraph'>;
export const staleEdit='The checked text has changed. Run a new check before applying this edit.';
const richEdit='This edit crosses a formatted block, equation or embedded object. Apply it directly in the editor to preserve the formatting.';

export function applyPdfTrial(pdf:PdfInput,target:Target,text:string,edit:TrialEdit){
  const section=pdf.sections.find(s=>s.pos===target.pos);
  if(!section)return;
  const lines=section.text.split('\n');
  const line=(target.paragraph??1)-1;
  if(!lines[line])return;
  const prefix=lines.slice(0,line).reduce((n,l)=>n+l.length+1,0);
  const offset=prefix+(target.paragraph?lines[line].length-lines[line].trimStart().length:0);
  const start=offset+edit.start,end=start+edit.original.length;
  if(!section.text.startsWith(text,offset)||section.text.slice(start,end)!==edit.original)return;
  const next=section.text.slice(0,start)+edit.replacement+section.text.slice(end);
  // Retain the source page of the first line of any joined PDF fragments.
  const pages=section.paragraphPages?.slice();
  const first=section.text.slice(0,start).split('\n').length-1;
  pages?.splice(first+1,edit.original.split('\n').length-1,
    ...edit.replacement.split('\n').slice(1).map(()=>pages[first]??section.page??1));
  const blocks=section.blockParagraphs?.slice();
  blocks?.splice(first+1,edit.original.split('\n').length-1,
    ...edit.replacement.split('\n').slice(1).map(()=>!!blocks[first]));
  const sections=pdf.sections.map(s=>s===section?{...s,text:next,paragraphPages:pages,blockParagraphs:blocks}:s);
  return {...pdf,sections,words:sections.reduce((n,s)=>n+tokenCount(scoringText(s.text)),0)};
}

// Apply one undoable transaction, and only if the exact original still fits.
export function applyEditorTrial(editor:Editor,target:Target,text:string,edit:TrialEdit){
  if(editor.isDestroyed||!editor.isEditable)return staleEdit;
  const {doc,tr}=editor.state;
  const {start,original,replacement}=edit;
  if(!text.startsWith(original,start))return staleEdit;
  if(/[\r\n]/.test(replacement))return 'Keep this edit in one paragraph. Use the editor to split paragraphs.';
  const block=target.ranges[0];
  if(block?.block&&target.ranges.length===1){
    const node=doc.nodeAt(block.from);
    if(node?.type.name!=='abstractBlock')return richEdit;
    const data=node.attrs.data;
    const fields=['background','methods','results','conclusion'];
    const structured=fields.filter(k=>data.structuredAbstract?.[k]?.trim());
    const values=structured.map(k=>data.structuredAbstract[k] as string);
    const isStructured=values.join('\n').trim()===text;
    const full:string=isStructured?values.join('\n'):data.abstract??'';
    if(full.trim()!==text)return staleEdit;
    const at=full.length-full.trimStart().length+start;
    if(!full.startsWith(original,at))return staleEdit;
    const changed=full.slice(0,at)+replacement+full.slice(at+original.length);
    const next={...data};
    if(isStructured){
      let pos=0;
      const field=values.findIndex(s=>{
        const inside=at>=pos&&at+original.length<=pos+s.length;
        if(!inside)pos+=s.length+1;
        return inside;
      });
      if(field<0)return richEdit;
      const value=values[field];
      next.structuredAbstract={...data.structuredAbstract,[structured[field]]:value.slice(0,at-pos)+replacement+value.slice(at-pos+original.length)};
    }else next.abstract=changed;
    tr.setNodeMarkup(block.from,undefined,{...node.attrs,data:next});
  }else{
    const range=locate(text,target.ranges,doc,start,original.length)?.[0];
    if(!range)return richEdit;
    if(doc.textBetween(range.from,range.to,'','\uFFFC')!==original)return staleEdit;
    // Leave unchanged runs (and their inline marks) in place.
    let left=0,right=0;
    while(left<Math.min(original.length,replacement.length)&&original[left]===replacement[left])left++;
    while(right<Math.min(original.length,replacement.length)-left&&original.at(-1-right)===replacement.at(-1-right))right++;
    const from=range.from+left,to=range.to-right;
    const slice=doc.slice(from,to);
    if(slice.content.childCount>1||slice.content.firstChild&&!slice.content.firstChild.isText)return richEdit;
    tr.insertText(replacement.slice(left,replacement.length-right),from,to);
  }
  editor.view.dispatch(closeHistory(tr));
}
