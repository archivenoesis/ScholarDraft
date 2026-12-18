import type { JSONContent } from '@tiptap/core';

export type CellContent = Record<string, JSONContent[]>;

export function cellText(nodes: JSONContent[]) {
  return nodes.map(n => n.type === 'hardBreak' ? '\n'
    : n.type === 'inlineEquation' ? '$' + n.attrs?.latex + '$' : n.text).join('');
}

// Strings remain the source for charts, search, sorting and older papers.
export function cellNodes(value: string, nodes?: JSONContent[]): JSONContent[] {
  if (Array.isArray(nodes) && cellText(nodes) === value) return nodes;
  return value.split(/\r?\n/).flatMap((text, index) => [
    ...(index ? [{type:'hardBreak'}] : []),
    ...(text ? [{type:'text', text}] : []),
  ]);
}

// Offsets here refer to the plain value, including the $...$ math source.
export function sliceCell(nodes:JSONContent[], from:number, to:number) {
  let offset=0;
  return nodes.flatMap(node=>{
    const start=offset;
    const text=cellText([node]);
    offset+=text.length;
    if(start>=to || offset<=from)return [];
    if(start>=from && offset<=to)return [node];
    return [{type:'text',text:text.slice(Math.max(0,from-start),to-start),marks:node.marks}];
  });
}

export function mergeCellContent(content:CellContent, cells:[string,string][]) {
  if(!cells.some(([key])=>content[key]))return content;
  const next={...content};
  const joined:JSONContent[]=[];
  for(const [key,value] of cells){
    delete next[key];
    if(!value.trim())continue;
    if(joined.length)joined.push({type:'text',text:' '});
    joined.push(...sliceCell(cellNodes(value,content[key]),value.length-value.trimStart().length,value.trimEnd().length));
  }
  if(joined.length)next[cells[0][0]]=joined;
  return next;
}
