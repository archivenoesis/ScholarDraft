import type { JSONContent } from '@tiptap/core';
import type { TemplateId } from '../types/paper';
import { toRoman } from './academicHelpers';

export type AssetKind = 'academicFigure' | 'academicTable' | 'academicAlgorithm' | 'academicEquation' | 'heading';
export function letters(n:number){
  let value='';
  while(n>0){n--; value=String.fromCharCode(65+n%26)+value;n=Math.floor(n/26)}
  return value;
}
export function sectionLabel(title:string){
  const appendix=/^Appendix [A-Z]+(?=\.)/.exec(title);
  if(appendix)return appendix[0];
  const prefix=/^([IVXLCDM]+|[A-Z]+|\d+(?:\.\d+)*)(?:[.)]|(?<=\d))\s+/.exec(title);
  return prefix?'Section '+prefix[1]:title||'Untitled section';
}
export function assetLabel(kind: AssetKind, number: number, template: TemplateId) {
  if(kind==='academicEquation')return number?'Eq. ('+number+')':'[Missing equation]';
  if(kind==='academicAlgorithm')return number?'Algorithm '+number:'[Missing algorithm]';
  if(kind==='heading')return '[Missing section]';
  if (!number) return kind === 'academicFigure' ? '[Missing figure]' : '[Missing table]';
  if (kind === 'academicFigure') return (template === 'ieee' ? 'Fig. ' : 'Figure ') + number;
  return 'Table ' + (template === 'ieee' ? toRoman(number) : number);
}

// Resolve against the current paper, never against items in project storage.
export function exportContent(content: JSONContent[], template: TemplateId): JSONContent[] {
  const labels = new Map<string,string>();
  const counts:Record<string,number>={};
  let note=0;
  function index(node: JSONContent) {
    const kind=node.type as AssetKind;
    counts[kind]=(counts[kind]||0)+1;
    if(node.attrs?.id){
      const title=node.content?.map(c=>c.text||'').join('')||'';
      labels.set(kind+':'+node.attrs.id,kind==='heading'?sectionLabel(title):assetLabel(kind,counts[kind],template));
    }
    node.content?.forEach(index);
  }
  content.forEach(index);
  function resolve(node: JSONContent): JSONContent {
    if(node.type==='paperNote')return {...node,attrs:{...node.attrs,number:++note}};
    if(node.type==='crossReference'){
      const {kind,targetId}=node.attrs!;
      return {type:'text',marks:node.marks,text:labels.get(kind+':'+targetId)??assetLabel(kind,0,template)};
    }
    return node.content ? {...node,content:node.content.map(resolve)} : node;
  }
  return content.map(resolve);
}
