import type { CellAlignments, TableHeaderCell, TableMergeRegion, TableImage } from '../types/paper';
import { buildHeaderGrid, columnWidths } from './tableHelpers';

export function insertTableLine(axis:'row'|'col', at:number, rows:string[][], headers:TableHeaderCell[][],
    widths:number[], merges:TableMergeRegion[], images:TableImage[], fill:string, alignments:CellAlignments={}){
  const cellAlignments=shiftCells(axis,at,alignments);
  const span=axis==='row'?'rowSpan':'colSpan';
  const bodyMerges=merges.map(m=>m[axis]>=at ? {...m,[axis]:m[axis]+1}
    : m[axis]+m[span]>at ? {...m,[span]:m[span]+1} : m);
  const cellImages=images.map(img=>(axis==='col'||img.section==='body')&&img[axis]>=at
    ? {...img,[axis]:img[axis]+1} : img);
  const count=widths.length;
  if(axis==='row'){
    const next=rows.slice();
    next.splice(at,0,Array(count).fill(fill));
    return {rows:next,bodyMerges,cellImages,cellAlignments};
  }
  const nextWidths=widths.map(w=>w*count/(count+1));
  nextWidths.splice(at,0,100/(count+1));
  const nextRows=rows.map(row=>{
    const next=row.slice();
    next.splice(at,0,fill);
    return next;
  });
  // Extend a group when the insertion cuts through its span. Insert a
  // new header only below that group, spanning the remaining rows.
  const headerRows=headers.map(row=>row.slice());
  const {placements}=buildHeaderGrid(headers,count);
  for(const [r,row] of placements.entries()){
    const group=row.find(p=>p.gridCol<at&&p.gridCol+p.colSpan>at);
    if(group){
      headerRows[r][group.cIdx]={...group.cell,colSpan:group.colSpan+1};
      if(group.rowSpan>1)break;
    }else{
      const index=row.find(p=>p.gridCol>=at)?.cIdx??row.length;
      headerRows[r].splice(index,0,{text:'Column '+(at+1),rowSpan:headers.length-r});
      break;
    }
  }
  return {rows:nextRows,headerRows,columnWidths:columnWidths(nextWidths,count+1),bodyMerges,cellImages,cellAlignments};
}

export function shiftCells<T>(axis:'row'|'col', at:number, values:Record<string,T>){
  const result:Record<string,T>={};
  let changed=false;
  for(const [key,value] of Object.entries(values)){
    const [section,r,c]=key.split(':');
    const row=axis==='row'&&section==='body'&&+r>=at?+r+1:r;
    const col=axis==='col'&&+c>=at?+c+1:c;
    const next=[section,row,col].join(':');
    if(next!==key)changed=true;
    result[next]=value;
  }
  return changed?result:values;
}
