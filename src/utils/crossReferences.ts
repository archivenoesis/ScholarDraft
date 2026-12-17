import type { JSONContent } from '@tiptap/core';
import type { TemplateId } from '../types/paper';
import { toRoman } from './academicHelpers';

export type AssetKind = 'academicFigure' | 'academicTable';
export function assetLabel(kind: AssetKind, number: number, template: TemplateId) {
  if (!number) return kind === 'academicFigure' ? '[Missing figure]' : '[Missing table]';
  if (kind === 'academicFigure') return (template === 'ieee' ? 'Fig. ' : 'Figure ') + number;
  return 'Table ' + (template === 'ieee' ? toRoman(number) : number);
}

// Resolve against the current paper, never against items in project storage.
export function exportContent(content: JSONContent[], template: TemplateId): JSONContent[] {
  const labels = new Map<string,string>();
  let figures=0, tables=0;
  function index(node: JSONContent) {
    if (node.type==='academicFigure'||node.type==='academicTable') {
      const number=node.type==='academicFigure'?++figures:++tables;
      if(node.attrs?.id)labels.set(node.type+':'+node.attrs.id,assetLabel(node.type,number,template));
    }
    node.content?.forEach(index);
  }
  content.forEach(index);
  function resolve(node: JSONContent): JSONContent {
    if(node.type==='crossReference'){
      const {kind,targetId}=node.attrs!;
      return {type:'text',marks:node.marks,text:labels.get(kind+':'+targetId)??assetLabel(kind,0,template)};
    }
    return node.content ? {...node,content:node.content.map(resolve)} : node;
  }
  return content.map(resolve);
}
