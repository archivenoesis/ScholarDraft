import { cellNodes, sliceCell } from '../utils/cellContent';
import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { Node } from '@tiptap/pm/model';
import type { Editor } from '@tiptap/core';
import { closeHistory } from '@tiptap/pm/history';
import { buildHeaderGrid, buildBodyGridMap, getHeaderColCount } from '../utils/tableHelpers';
import type { TableHeaderCell } from '../types/paper';
import type { TemplateId } from '../types/paper';

export const findKey = new PluginKey<DecorationSet>('findText');
export const FindText = Extension.create({
  name: 'findText',
  addProseMirrorPlugins() {
    return [new Plugin({
      key: findKey,
      state: {
        init: () => DecorationSet.empty,
        apply(tr, previous) {
          return tr.getMeta(findKey) ?? (tr.docChanged ? DecorationSet.empty : previous);
        },
      },
      props: { decorations: state => findKey.getState(state) },
    })];
  },
});

export interface Hit {
  pos: number;
  from: number;
  to: number;
  field?: string[];
  // Rendered pseudocode excludes indentation and blank lines. Keep original offsets for replacement.
  display?: {key:string; offset:number};
}

export function findMatches(doc: Node, template: TemplateId, query: string, matchCase: boolean, whole: boolean) {
  const hits: Hit[] = [];
  if (!query) return hits;
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const word = '[\\p{L}\\p{M}\\p{N}_]';
  const pattern = new RegExp(whole ? '(?<!' + word + ')' + escaped + '(?!' + word + ')' : escaped, matchCase ? 'gu' : 'giu');
  doc.descendants((node, pos) => {
    const scan = (text: string, offset: number, field?: string[], display?: Hit['display']) => {
      for (const m of text.matchAll(pattern)) {
        const from = offset + m.index;
        hits.push({ pos, from, to: from + m[0].length, field, display });
      }
    };
    if (node.isTextblock) {
      // Adjacent text nodes may differ only in formatting. Inline atoms divide runs.
      let start = pos + 1;
      let run = '';
      node.forEach((child, offset) => {
        if (child.isText) run += child.text;
        else {
          scan(run, start);
          start = pos + 1 + offset + child.nodeSize;
          run = '';
        }
      });
      scan(run, start);
      return false;
    }
    const field = (...path: string[]) => {
      const value = path.reduce((obj, key) => obj?.[key], node.attrs);
      if (typeof value === 'string') scan(value, 0, path);
    };
    switch (node.type.name) {
      case 'paperHeader': field('data', 'title'); break;
      case 'abstractBlock':
        if (template === 'imrad') {
          for (const part of ['background', 'methods', 'results', 'conclusion']) field('data', 'structuredAbstract', part);
        } else field('data', 'abstract');
        field('data', 'keywords');
        break;
      case 'academicAlgorithm': {
        for(const key of ['caption','input','output'])field(key);
        let index=0;
        for(const line of node.attrs.steps.matchAll(/[^\n]+/g)){
          const text=line[0].trim();
          if(!text)continue;
          const offset=line.index+line[0].indexOf(text);
          scan(text,offset,['steps'],{key:'steps.'+index++,offset});
        }
        break;
      }
      case 'academicFigure': field('caption'); break;
      case 'academicTable': {
        const headerRows:TableHeaderCell[][]=Array.isArray(node.attrs.headerRows)?node.attrs.headerRows:[];
        const rows:string[][]=Array.isArray(node.attrs.rows)?node.attrs.rows:[];
        const {bodyMerges}=node.attrs;
        const {ownerMap,anchorMap}=buildBodyGridMap(rows.length,getHeaderColCount(headerRows,rows),bodyMerges);
        field('title');
        headerRows.forEach((row,r)=>row.forEach((_,c)=>
          field('headerRows',String(r),String(c),'text')));
        rows.forEach((row,r)=>row.forEach((_,c)=>{
          const key=r+','+c;
          if(!ownerMap.has(key)||anchorMap.has(key))field('rows',String(r),String(c));
        }));
        field('footnote');
        break;
      }
    }
  });
  return hits;
}

export function highlightMatches(editor: Editor, hits: Hit[], active: number) {
  if (editor.isDestroyed) return;
  const { doc, tr } = editor.state;
  const ranges: Decoration[] = [];
  hits.forEach(({ pos, from, to, field }, i) => {
    if (!field) {
      ranges.push(Decoration.inline(from, to, { class: i === active ? 'find-current' : 'find-match' }));
    }
  });
  editor.view.dispatch(tr.setMeta(findKey, DecorationSet.create(doc, ranges)).setMeta('addToHistory', false));
}

export function replaceMatches(editor: Editor, hits: Hit[], value: string) {
  const tr = closeHistory(editor.state.tr);
  // Work backwards so later edits never change the offsets of earlier hits.
  // Patch each table once, retaining its arrays and untouched cells.
  for(let i=hits.length-1;i>=0;){
    const {pos,from,to,field}=hits[i];
    if(!field){
      tr.insertText(value,from,to);
      i--;
      continue;
    }
    const attrs={...tr.doc.nodeAt(pos)!.attrs};
    const copied=new Set<object>();
    while(i>=0 && hits[i].pos===pos && hits[i].field){
      const hit=hits[i--];
      const path=hit.field!;
      let owner=attrs;
      for(const key of path.slice(0,-1)){
        const child=owner[key];
        if(!copied.has(child)){
          owner[key]=Array.isArray(child)?child.slice():{...child};
          copied.add(owner[key]);
        }
        owner=owner[key];
      }
      const key=path[path.length-1];
      if(attrs.cellContent && (path[0]==='rows'||path[0]==='headerRows')){
        const header=path[0]==='headerRows';
        const col=header?buildHeaderGrid(attrs.headerRows,getHeaderColCount(attrs.headerRows,attrs.rows))
          .placements[+path[1]][+path[2]].gridCol:path[2];
        const address=[header?'header':'body',path[1],col].join(':');
        if(attrs.cellContent[address]){
          const nodes=cellNodes(owner[key],attrs.cellContent[address]);
          const marks=sliceCell(nodes,hit.from,hit.to)[0]?.marks;
          attrs.cellContent={...attrs.cellContent,[address]:[
            ...sliceCell(nodes,0,hit.from),
            ...cellNodes(value).map(node=>({...node,marks})),
            ...sliceCell(nodes,hit.to,owner[key].length),
          ]};
        }
      }
      owner[key]=owner[key].slice(0,hit.from)+value+owner[key].slice(hit.to);
    }
    tr.setNodeMarkup(pos,undefined,attrs);
  }
  if (tr.docChanged) editor.view.dispatch(tr);
}
