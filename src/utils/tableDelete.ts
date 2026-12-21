import type { AcademicTableData, TableImage, TableHeaderCell } from '../types/paper';
import { buildHeaderGrid, columnWidths, getHeaderColCount, sanitizeBodyMerges } from './tableHelpers';
import { tableSeparators } from './tableSeparators';

type Grid = Pick<AcademicTableData, 'rows'|'headerRows'|'columnWidths'|'bodyMerges'|'cellContent'|
  'cellAlignments'|'cellImages'|'separators'>;

// All coordinates refer to the original grid, including cells in merged
// headers. Only the physical lines selected by the user are removed.
export function deleteTableLines(grid: Grid, axis: 'row'|'col', at: number, count: number,
  section: 'header'|'body' = 'body') {
  const { rows, headerRows } = grid;
  const width = getHeaderColCount(headerRows, rows);
  const length = axis === 'col' ? width : section === 'header' ? headerRows.length : rows.length;
  if (!Number.isInteger(at) || !Number.isInteger(count) || at < 0 || count < 1 ||
      count >= length || at + count > length) return;

  const keep = (i:number) => i < at || i >= at + count;
  const index = (i:number) => i - Math.max(0, Math.min(count, i - at));
  const span = (i:number, size:number) => index(i + size) - index(i);
  const columns = axis === 'col';
  const anchors = new Map<string,string>();
  // A partially deleted merge retains its original text and formatting
  // even when the original top-left cell was in the removed strip.
  function project(part:'header'|'body', row:number, col:number, rowSpan:number, colSpan:number) {
    const r = columns ? row : index(row), c = columns ? index(col) : col;
    const h = columns ? rowSpan : span(row,rowSpan), w = columns ? span(col,colSpan) : colSpan;
    if (!h || !w) return;
    if (!keep(columns ? col : row)) anchors.set([part,row,col].join(':'),[part,r,c].join(':'));
    return {row:r,col:c,rowSpan:h,colSpan:w};
  }

  let nextHeaders = headerRows;
  if (columns || section === 'header') {
    const {placements} = buildHeaderGrid(headerRows,width);
    const levels = Array.from({length: columns ? headerRows.length : headerRows.length - count},
      () => [] as {col:number;cell:TableHeaderCell}[]);
    for (const p of placements.flat()) {
      const dest = project('header',p.gridRow,p.gridCol,p.rowSpan,p.colSpan);
      if (!dest) continue;
      const cell:TableHeaderCell = {text:p.cell.text};
      if (dest.rowSpan>1) cell.rowSpan=dest.rowSpan;
      if (dest.colSpan>1) cell.colSpan=dest.colSpan;
      levels[dest.row].push({col:dest.col,cell});
    }
    nextHeaders = levels.map(level=>level.sort((a,b)=>a.col-b.col).map(p=>p.cell));
  }

  const nextRows = columns ? rows.map(row=>row.filter((_,i)=>keep(i))) :
    section==='body' ? rows.filter((_,i)=>keep(i)) : rows;
  let bodyMerges = grid.bodyMerges;
  if (columns || section==='body') {
    bodyMerges = [];
    for (const m of sanitizeBodyMerges(grid.bodyMerges,rows.length,width)) {
      const dest = project('body',m.row,m.col,m.rowSpan,m.colSpan);
      if (!dest) continue;
      if (!keep(m[axis])) {
        if (!columns) nextRows[dest.row] = nextRows[dest.row].slice();
        nextRows[dest.row][dest.col] = rows[m.row][m.col];
      }
      if (dest.rowSpan>1 || dest.colSpan>1) bodyMerges.push(dest);
    }
  }

  function remap<T>(values:Record<string,T> = {}) {
    const result:Record<string,T> = {};
    let changed=false;
    for (const [key,value] of Object.entries(values)) {
      const [part,r,c] = key.split(':');
      const i = columns ? +c : +r;
      if ((!columns && part!==section) || i<at) {
        result[key]=value;
        continue;
      }
      changed=true;
      if (keep(i)) result[[part,columns?r:index(i),columns?index(i):c].join(':')]=value;
    }
    for (const [key,dest] of anchors) if (key in values) result[dest]=values[key];
    return changed ? result : values;
  }
  const images:Record<string,TableImage> = {};
  for (const img of grid.cellImages??[]) images[[img.section,img.row,img.col].join(':')]=img;
  const cellImages = Object.entries(remap(images)).map(([key,img])=>{
    const [,row,col]=key.split(':');
    return {...img,row:+row,col:+col};
  });
  const lines = tableSeparators(grid.separators,headerRows.length,rows.length,width);
  const boundary = !columns && section==='header' ? at-headerRows.length : at;
  return {
    rows:nextRows, headerRows:nextHeaders, bodyMerges, cellImages,
    cellContent:remap(grid.cellContent), cellAlignments:remap(grid.cellAlignments),
    separators:lines.active ? lines.remove(axis,boundary,count) : null,
    ...(columns ? {columnWidths:columnWidths(columnWidths(grid.columnWidths,width).filter((_,i)=>keep(i)),width-count)} : {}),
  };
}
