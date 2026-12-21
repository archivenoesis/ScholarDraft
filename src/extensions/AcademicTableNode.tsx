import { RichCell } from './RichCell';
import type { JSONContent } from '@tiptap/core';
import { mergeCellContent, type CellContent } from '../utils/cellContent';
import { TableLinePicker } from '../components/TableLinePicker';
import { tableSeparators } from '../utils/tableSeparators';
import { BlockTools } from '../components/BlockTools';
import { insertTableLine, shiftCells } from '../utils/tableInsert';
import { deleteTableLines } from '../utils/tableDelete';
import type { CellAlignment, CellAlignments, TableImage } from '../types/paper';
import { useAssetNumber } from './CrossReference';
import { MoveBlock } from './MoveBlock';
import { mergeAttributes, Node } from '@tiptap/core';
import { NodeSelection, TextSelection } from '@tiptap/pm/state';
import { closeHistory } from '@tiptap/pm/history';
import { NodeViewWrapper, NodeViewProps, ReactNodeViewRenderer } from '@tiptap/react';
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { tableLayoutEvent, type TableBreak } from './tablePagination';
import {
  Plus,
  Minus,
  Columns2,
  Maximize2,
  Merge,
  SplitSquareHorizontal,
  Trash2,
  SlidersHorizontal,
  ChartColumn,
} from 'lucide-react';
import { usePaperEditorContext } from '../context/PaperContext';
import {
  TableBorderStyle,
  TableCellAlign,
  TableHeaderCell,
  TableHeaderShade,
  TableMergeRegion,
  TableSpanMode,
  TableStylePreset,
} from '../types/paper';
import { toRoman } from '../utils/academicHelpers';
import { getShortcutLabel, matchesShortcut } from '../utils/shortcuts';
import {
  buildBodyGridMap,
  buildHeaderGrid,
  columnWidths,
  minimumColumnWidth,
  moveDivider,
  tableWidth,
  expandBodyRange,
  expandHeaderRange,
  getHeaderColCount,
  hasMergedBodyInRange,
  hasMergedHeaderInRange,
  isNumericCellValue,
  mergeBodyRange,
  mergeHeaderRange,
  resolveTableVisual,
  tableCellFormat,
  splitBodyRange,
  splitHeaderRange,
  TABLE_STYLE_LABELS,
  TableCellRange,
} from '../utils/tableHelpers';

const alignmentClasses: Record<CellAlignment,string> = {
  left:'text-left', center:'text-center', right:'text-right', justify:'text-justify',
};
const alignmentKeys: Record<string,CellAlignment> = {
  KeyL:'left', KeyE:'center', KeyR:'right', KeyJ:'justify',
};

interface ActiveCellRange extends TableCellRange {
  section: 'header' | 'body' | 'both';
}

// The mirror gives the grid the wrapped text's intrinsic height, including
// trailing newlines. It responds to column moves and font loads without JS.
function TableField(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const {className, style, value, ...input} = props;
  const field = useRef<HTMLTextAreaElement>(null);
  // Avoid restoring stale NodeView props between the native edit and its
  // transaction. Only external changes (e.g. undo) need a DOM write.
  useLayoutEffect(() => {
    const next = String(value ?? '');
    if (field.current && field.current.value !== next) field.current.value = next;
  }, [value]);
  return (
    <div className={`table-field ${className}`} data-value={props.value} style={style}>
      <textarea title="Enter moves down. Shift+Enter adds a line." rows={1} {...input} ref={field} defaultValue={value} />
    </div>
  );
}

function TableDividers({widths, onPreview, onCommit}:{
  widths:number[];
  onPreview:(next:number[]|null)=>void;
  onCommit:(next:number[])=>void;
}) {
  const drag=useRef<{start:number; size:number; original:number[]} | null>(null);
  let left=0;
  return widths.slice(0,-1).map((width,i)=>{
    left+=width;
    const min=minimumColumnWidth(widths.length);
    return <div key={i} role="separator" tabIndex={0} aria-orientation="vertical"
      aria-label={`Resize columns ${i+1} and ${i+2}`}
      aria-valuemin={Math.round(min)} aria-valuemax={Math.round(width+widths[i+1]-min)}
      aria-valuenow={Math.round(width)} aria-valuetext={width.toFixed(1)+'%'}
      className="table-divider no-print" style={{left:left+'%'}}
      onPointerDown={e=>{
        if(e.button!==0)return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current={start:e.clientX,size:e.currentTarget.parentElement!.getBoundingClientRect().width,original:widths};
      }}
      onPointerMove={e=>{
        const d=drag.current;
        if(!d||!e.currentTarget.hasPointerCapture(e.pointerId))return;
        onPreview(moveDivider(d.original,i,100*(e.clientX-d.start)/d.size));
      }}
      onPointerUp={e=>{
        const d=drag.current;
        if(!d||!e.currentTarget.hasPointerCapture(e.pointerId))return;
        drag.current=null;
        onPreview(null);
        if(e.clientX!==d.start)onCommit(moveDivider(d.original,i,100*(e.clientX-d.start)/d.size));
      }}
      onLostPointerCapture={()=>{drag.current=null;onPreview(null);}}
      onKeyDown={e=>{
        if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return;
        e.preventDefault();
        onCommit(moveDivider(widths,i,(e.key==='ArrowLeft'?-1:1)*(e.shiftKey?5:1)));
      }}
    />;
  });
}

type RowProps = {
  row: string[];
  index: number;
  last: boolean;
  print: boolean;
  render: (row: string[], index: number, last: boolean, print: boolean) => React.ReactElement;
};

// Reuse the editable row and its print counterpart until their data,
// formatting or selection changes. Appending preserves existing row arrays.
const BodyRow = React.memo(({row,index,last,print,render}:RowProps) => render(row,index,last,print));

const AcademicTableComponent: React.FC<NodeViewProps> = ({
  node,
  editor,
  getPos,
  selected,
  updateAttributes,
  deleteNode,
}) => {
  const {
    templateId,
    selectedBlockId,
    isViewMode,
    setSelectedBlockId,
    onEditTable,
    onChartTable,
  } = usePaperEditorContext();

  const pos = typeof getPos === 'function' ? getPos() : 0;
  const blockKey = `table-${typeof pos === 'number' ? pos : String(node.attrs.id || '')}`;

  const [cellRange, setCellRange] = useState<ActiveCellRange | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const [breaks, setBreaks] = useState<TableBreak[]>([]);
  useLayoutEffect(() => {
    const element = root.current!;
    const layout = (event: Event) => setBreaks((event as CustomEvent<TableBreak[]>).detail);
    element.addEventListener(tableLayoutEvent, layout);
    return () => element.removeEventListener(tableLayoutEvent, layout);
  }, []);
  const anchorRectRef = useRef<ActiveCellRange | null>(null);
  const isDraggingCellsRef = useRef(false);

  const selectThisTableOnly = () => {
    if (isViewMode) return;
    setSelectedBlockId(blockKey);
    if (editor.state.selection instanceof NodeSelection && typeof pos === 'number') {
      const safePos = Math.min(pos, editor.state.doc.content.size);
      editor.view.dispatch(
        editor.state.tr.setSelection(
          TextSelection.near(editor.state.doc.resolve(safePos))
        )
      );
    }
  };

  const isTableSelected =
    !isViewMode &&
    (selectedBlockId === blockKey ||
      (selected && (!selectedBlockId || selectedBlockId === blockKey)));

  useEffect(() => {
    if (!isTableSelected) {
      setCellRange(null);
      anchorRectRef.current = null;
      isDraggingCellsRef.current = false;
    }
  }, [isTableSelected]);

  const title = String(node.attrs.title || '');
  const stylePreset = (node.attrs.stylePreset || 'booktabs') as TableStylePreset;
  const span = (node.attrs.span || 'column') as TableSpanMode;
  const headerRows = (
    Array.isArray(node.attrs.headerRows)
      ? node.attrs.headerRows
      : [[{ text: 'Column 1' }, { text: 'Column 2' }, { text: 'Column 3' }]]
  ) as TableHeaderCell[][];
  const rows = (
    Array.isArray(node.attrs.rows) && node.attrs.rows.length > 0
      ? node.attrs.rows
      : [
          ['', '', ''],
          ['', '', ''],
        ]
  ) as string[][];
  const bodyMerges = (
    Array.isArray(node.attrs.bodyMerges) ? node.attrs.bodyMerges : []
  ) as TableMergeRegion[];
  const borderStyle = (node.attrs.borderStyle || 'default') as TableBorderStyle;
  const headerShade = (node.attrs.headerShade || 'default') as TableHeaderShade;
  const stripedRows =
    typeof node.attrs.stripedRows === 'boolean'
      ? node.attrs.stripedRows
      : undefined;
  const compact = Boolean(node.attrs.compact);
  const cellAlign = (node.attrs.cellAlign || 'auto') as TableCellAlign;
  const highlightLastRow = Boolean(node.attrs.highlightLastRow);
  const footnote = String(node.attrs.footnote || '');

  const visual = useMemo(
    () =>
      resolveTableVisual({
        stylePreset,
        borderStyle,
        headerShade,
        stripedRows,
        compact,
        cellAlign,
      }),
    [stylePreset, borderStyle, headerShade, stripedRows, compact, cellAlign]
  );
  const cellFormat = useMemo(
    () => tableCellFormat(visual, rows, highlightLastRow),
    [visual, visual.preset==='heatmap'?rows:null, highlightLastRow, highlightLastRow?rows.length:0]
  );

  const tableNumber = useAssetNumber(editor, 'academicTable', node.attrs.id);

  const leafColCount = getHeaderColCount(headerRows, rows);
  const [previewWidths,setPreviewWidths]=useState<number[] | null>(null);
  const widths=previewWidths??columnWidths(node.attrs.columnWidths,leafColCount);
  const widthPercent=tableWidth(node.attrs.widthPercent);
  const { placements: headerPlacements } = useMemo(
    () => buildHeaderGrid(headerRows, leafColCount),
    [headerRows, leafColCount]
  );
  const { anchorMap: bodyAnchorMap, ownerMap: bodyOwnerMap } = useMemo(
    () => buildBodyGridMap(rows.length, leafColCount, bodyMerges),
    [rows.length, leafColCount, bodyMerges]
  );

  const normalizedSelection = useMemo((): ActiveCellRange | null => {
    if (!cellRange || cellRange.section==='both') return null;
    if (cellRange.section === 'header') {
      if (headerRows.length === 0) return null;
      const exp = expandHeaderRange(headerRows, leafColCount, cellRange);
      return { section: 'header', ...exp };
    }
    const exp = expandBodyRange(rows.length, leafColCount, bodyMerges, cellRange);
    return { section: 'body', ...exp };
  }, [cellRange, headerRows, leafColCount, rows.length, bodyMerges]);

  const lines = useMemo(() => tableSeparators(node.attrs.separators, headerRows.length, rows.length, leafColCount),
    [node.attrs.separators, headerRows.length, rows.length, leafColCount]);

  const isMultiCellSelected = useMemo(() => {
    if (!normalizedSelection) return false;
    const area =
      (normalizedSelection.endRow - normalizedSelection.startRow + 1) *
      (normalizedSelection.endCol - normalizedSelection.startCol + 1);
    if (area <= 1) return false;
    // Also ensure it is not just a single already-merged cell
    if (normalizedSelection.section === 'header') {
      const { matrix } = buildHeaderGrid(headerRows, leafColCount);
      const first = matrix[normalizedSelection.startRow]?.[normalizedSelection.startCol];
      if (
        first &&
        first.rowSpan ===
          normalizedSelection.endRow - normalizedSelection.startRow + 1 &&
        first.colSpan ===
          normalizedSelection.endCol - normalizedSelection.startCol + 1
      ) {
        return false;
      }
      return true;
    }
    const m = bodyAnchorMap.get(
      `${normalizedSelection.startRow},${normalizedSelection.startCol}`
    );
    if (
      m &&
      m.rowSpan ===
        normalizedSelection.endRow - normalizedSelection.startRow + 1 &&
      m.colSpan ===
        normalizedSelection.endCol - normalizedSelection.startCol + 1
    ) {
      return false;
    }
    return true;
  }, [normalizedSelection, headerRows, leafColCount, bodyAnchorMap]);

  const canSplitSelection = useMemo(() => {
    if (!normalizedSelection) return false;
    if (normalizedSelection.section === 'header') {
      return hasMergedHeaderInRange(headerRows, leafColCount, normalizedSelection);
    }
    return hasMergedBodyInRange(
      rows.length,
      leafColCount,
      bodyMerges,
      normalizedSelection
    );
  }, [normalizedSelection, headerRows, leafColCount, rows.length, bodyMerges]);

  const cellContent:CellContent = node.attrs.cellContent ?? {};
  function formatted(key:string, nodes:JSONContent[]){
    const rich=nodes.some(n=>n.marks?.length || n.type==='inlineEquation');
    if(!rich && !cellContent[key])return node.attrs.cellContent;
    const next={...cellContent};
    if(rich) next[key]=nodes;
    else delete next[key];
    return next;
  }
  const updateHeaderCell = (rIdx: number, cIdx: number, text: string, nodes:JSONContent[]) => {
    const next = headerRows.map((row, r) =>
      r === rIdx ? row.map((cell, c) => (c === cIdx ? { ...cell, text } : cell)) : row
    );
    updateAttributes({ headerRows: next, cellContent:formatted(['header',rIdx,headerPlacements[rIdx][cIdx].gridCol].join(':'),nodes) });
  };

  const updateBodyCell = (rIdx: number, cIdx: number, text: string, nodes:JSONContent[]=[]) => {
    const next = rows.map((row, r) =>
      r === rIdx ? row.map((cell, c) => (c === cIdx ? text : cell)) : row
    );
    updateAttributes({ rows: next, cellContent:formatted(['body',rIdx,cIdx].join(':'),nodes) });
  };

  const alignments:CellAlignments = node.attrs.cellAlignments ?? {};
  const cellImages: TableImage[]=Array.isArray(node.attrs.cellImages)?node.attrs.cellImages:[];
  const upload=useRef<HTMLInputElement>(null);
  const [imageError,setImageError]=useState('');
  function imageAt(section:'header'|'body',row:number,col:number,rowSpan:number,colSpan:number){
    return cellImages.filter(x=>x.section===section&&x.row>=row&&x.row<row+rowSpan&&x.col>=col&&x.col<col+colSpan)
      .map(image=><img key={image.row+','+image.col} src={image.src} alt={image.alt} draggable={false} className="mx-auto mb-1 max-h-32 max-w-full object-contain"/>);
  }
  const currentImage=cellImages.find(x=>x.section===cellRange?.section&&
    x.row>=cellRange.startRow&&x.row<=cellRange.endRow&&x.col>=cellRange.startCol&&x.col<=cellRange.endCol);
  const importImage=async(file:File)=>{
    setImageError('');
    if(!cellRange||cellRange.section==='both')return;
    const section=cellRange.section;
    const row=currentImage?.row??cellRange.startRow,col=currentImage?.col??cellRange.startCol;
    try{
      if(!['image/png','image/jpeg','image/webp','image/svg+xml'].includes(file.type))throw Error();
      const url=URL.createObjectURL(file);
      const img=new Image();
      try{
        img.src=url;
        await img.decode();
      }finally{URL.revokeObjectURL(url);}
      const canvas=document.createElement('canvas');
      const scale=Math.min(1,1200/Math.max(img.naturalWidth,img.naturalHeight));
      canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));
      canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
      canvas.getContext('2d')!.drawImage(img,0,0,canvas.width,canvas.height);
      const src=canvas.toDataURL('image/png');
      const pos=getPos();
      const live=typeof pos==='number'?editor.state.doc.nodeAt(pos):null;
      if(!live||live.attrs.id!==node.attrs.id||live.attrs.rows!==node.attrs.rows||live.attrs.headerRows!==node.attrs.headerRows)throw Error();
      updateAttributes({cellImages:[...(live.attrs.cellImages??[]).filter((x:TableImage)=>x.section!==section||x.row!==row||x.col!==col),
        {section,row,col,src,alt:file.name.replace(/\.[^.]+$/,'')}]});
    }catch{setImageError('Could not add image. Select a cell and try a PNG, JPEG, WebP or SVG.');}
  };
  const focusCell=(section:'body'|'header',row:number,col:number)=>{
    const selector='[data-cell-section="'+section+'"]';
    // Most destinations have their own cell. Only search for an owner
    // when a merge covers the requested row or column.
    const direct=root.current?.querySelector<HTMLElement>(
      selector+'[data-cell-row="'+row+'"][data-cell-col="'+col+'"]');
    const fields=direct?[direct]:root.current?.querySelectorAll<HTMLElement>(selector);
    for(const cell of fields??[]){
      const {cellRow,cellCol,cellRspan,cellCspan}=cell.dataset;
      const r=Number(cellRow),c=Number(cellCol),endRow=r+Number(cellRspan||1)-1,endCol=c+Number(cellCspan||1)-1;
      if(row<r||row>endRow||col<c||col>endCol)continue;
      const field=cell.querySelector<HTMLElement>('.rich-cell,button');
      if(!field)continue;
      const rect={section,startRow:r,startCol:c,endRow,endCol};
      anchorRectRef.current=rect;
      setCellRange(old=>old?.section===section&&old.startRow===r&&old.startCol===c&&
        old.endRow===endRow&&old.endCol===endCol?old:rect);
      field.focus();
      field.querySelector<HTMLElement & {editor:import('@tiptap/core').Editor}>('.ProseMirror')?.editor.commands.selectAll();
      return;
    }
  };
  const pendingFocus=useRef<{section:'header'|'body';row:number;col:number}|null>(null);
  useLayoutEffect(()=>{
    const target=pendingFocus.current;
    if(!target)return;
    pendingFocus.current=null;
    focusCell(target.section,target.row,target.col);
  },[rows,headerRows]);
  const insertLine=(axis:'row'|'col',at:number)=>{
    const col=axis==='col'?at:cellRange?.startCol??0;
    const row=axis==='row'?at:cellRange?.startRow??0;
    const section=axis==='col'&&cellRange?.section==='header'?'header':'body';
    // Focus on the commit that mounts the new cell. A later frame can
    // send the first characters typed after Enter to the previous row.
    pendingFocus.current={section,row,col};
    const fill=stylePreset==='gap-matrix'?'✗':'';
    if(axis==='row'&&at===rows.length){
      // No existing coordinate, merge, image or formatting moves on append.
      setCellRange({section,startRow:row,endRow:row,startCol:col,endCol:col});
      updateAttributes({rows:[...rows,Array(leafColCount).fill(fill)]});
      return;
    }
    updateAttributes({ ...insertTableLine(axis,at,rows,headerRows,widths,bodyMerges,cellImages,fill,alignments),
      cellContent:shiftCells(axis,at,cellContent), separators: lines.active ? lines.insert(axis, at) : null });
  };
  const addRow=()=>insertLine('row',rows.length);
  const addColumn=()=>insertLine('col',leafColCount);
  function enterCell(e:React.KeyboardEvent<HTMLDivElement>){
    if(e.key!=='Enter'||e.shiftKey||e.nativeEvent.isComposing||!(e.target instanceof Element && e.target.closest('.rich-cell')))return;
    const cell=e.target.closest<HTMLElement>('[data-cell-section]');
    if(!cell)return;
    e.preventDefault();
    e.stopPropagation();
    const {cellSection,cellRow,cellCol,cellRspan}=cell.dataset;
    const next=Number(cellRow)+Number(cellRspan||1),col=Number(cellCol);
    if(cellSection==='header'){
      if(next<headerRows.length)focusCell('header',next,col);
      else focusCell('body',0,col);
    }else if(next<rows.length)focusCell('body',next,col);
    else addRow();
  }
  const selectedRows = cellRange && cellRange.section!=='both' ? cellRange.endRow-cellRange.startRow+1 : 0;
  const selectedCols = cellRange ? cellRange.endCol-cellRange.startCol+1 : 0;
  const rowSection = cellRange?.section==='header' ? 'header' : 'body';
  const rowCount = rowSection==='header' ? headerRows.length : rows.length;
  function removeLines(axis:'row'|'col', last=false) {
    if(!last&&!cellRange)return;
    const section=last?'body':rowSection;
    const count=last?1:axis==='row'?selectedRows:selectedCols;
    const at=last?(axis==='row'?rows.length:leafColCount)-1:
      axis==='row'?cellRange!.startRow:cellRange!.startCol;
    const attrs=deleteTableLines({rows,headerRows,columnWidths:widths,bodyMerges,cellImages,
      cellContent,cellAlignments:alignments,separators:node.attrs.separators},axis,at,count,section);
    const pos=getPos();
    if(!attrs || typeof pos!=='number' || !editor.state.doc.nodeAt(pos)?.eq(node))return;
    if(!last&&cellRange){
      const height=section==='header'?attrs.headerRows.length:attrs.rows.length;
      pendingFocus.current={section,row:Math.min(cellRange.startRow,height-1),
        col:Math.min(cellRange.startCol,leafColCount-(axis==='col'?count:0)-1)};
    }
    anchorRectRef.current=null;
    setCellRange(null);
    editor.view.dispatch(closeHistory(editor.state.tr).setNodeMarkup(pos,undefined,{...node.attrs,...attrs}));
  }
  function lineLabel(name:string,start:number,count:number) {
    return count>1?name+'s '+(start+1)+'–'+(start+count):name+' '+(start+1);
  }

  const handleMergeSelectedCells = () => {
    if (!normalizedSelection || !isMultiCellSelected) return;
    const {startRow,endRow,startCol,endCol}=normalizedSelection;
    const cells:[string,string][]=[];
    if (normalizedSelection.section === 'header') {
      for(const p of headerPlacements.flat()){
        if(isCellInSelection('header',p.gridRow,p.gridCol,p.rowSpan,p.colSpan,true))
          cells.push([['header',p.gridRow,p.gridCol].join(':'),p.cell.text]);
      }
      const nextHeaders = mergeHeaderRange(
        headerRows,
        leafColCount,
        normalizedSelection
      );
      updateAttributes({ headerRows: nextHeaders,cellContent:mergeCellContent(cellContent,cells) });
      const exp = expandHeaderRange(nextHeaders, leafColCount, normalizedSelection);
      setCellRange({ section: 'header', ...exp });
      return;
    }
    for(let r=startRow;r<=endRow;r++)for(let c=startCol;c<=endCol;c++){
      cells.push([['body',r,c].join(':'),rows[r][c]]);
    }
    const result = mergeBodyRange(rows, bodyMerges, normalizedSelection);
    updateAttributes({
      rows: result.rows,
      cellContent:mergeCellContent(cellContent,cells),
      bodyMerges: result.bodyMerges,
    });
    const exp = expandBodyRange(
      result.rows.length,
      leafColCount,
      result.bodyMerges,
      normalizedSelection
    );
    setCellRange({ section: 'body', ...exp });
  };

  const handleSplitSelectedCells = () => {
    if (!normalizedSelection || !canSplitSelection) return;
    if (normalizedSelection.section === 'header') {
      const nextHeaders = splitHeaderRange(
        headerRows,
        leafColCount,
        normalizedSelection
      );
      updateAttributes({ headerRows: nextHeaders });
      setCellRange(null);
      return;
    }
    const nextMerges = splitBodyRange(
      rows.length,
      leafColCount,
      bodyMerges,
      normalizedSelection
    );
    updateAttributes({ bodyMerges: nextMerges });
    setCellRange(null);
  };

  const toggleGroupedHeaderMerge = () => {
    setCellRange(null);
    if (headerRows.length === 0) {
      updateAttributes({
        headerRows: [
          Array.from({ length: leafColCount }, (_, i) => ({
            text: `Column ${i + 1}`,
          })),
        ],
      });
      return;
    }

    const nextContent:CellContent=Object.fromEntries(
      Object.entries(cellContent).filter(([key])=>key.startsWith('body:'))
    );
    if (headerRows.length > 1) {
      const {matrix}=buildHeaderGrid(headerRows,leafColCount);
      const flatCols=Array.from({length:leafColCount},(_,col)=>{
        const source=matrix[matrix.length-1][col]??matrix[0][col];
        if(source){
          const nodes=cellContent[['header',source.gridRow,source.gridCol].join(':')];
          if(nodes)nextContent['header:0:'+col]=nodes;
        }
        return {text:source?.cell.text || 'Column '+(col+1)};
      });
      updateAttributes({ headerRows:[flatCols],cellContent:nextContent,
        separators:tableSeparators(lines.values,1,rows.length,leafColCount).values });
      return;
    }

    const oldRow = headerRows[0];
    oldRow.forEach((_,col)=>{
      const nodes=cellContent[['header',0,headerPlacements[0][col].gridCol].join(':')];
      const top=leafColCount>2 && (col===0 || (col===leafColCount-1 && col%2===1));
      if(nodes)nextContent[['header',top?0:1,col].join(':')]=nodes;
    });
    if (leafColCount < 2) return;
    if (leafColCount === 2) {
      updateAttributes({
        cellContent:nextContent,
        headerRows: [
          [{ text: 'Group Header', colSpan: 2 }],
          [
            { text: oldRow[0]?.text || 'Column 1' },
            { text: oldRow[1]?.text || 'Column 2' },
          ],
        ],
      });
      return;
    }

    const topRow: TableHeaderCell[] = [
      { text: oldRow[0]?.text || 'Table Head', rowSpan: 2 },
    ];
    const subRow: TableHeaderCell[] = [];
    let i = 1;
    let groupIdx = 1;
    while (i < leafColCount) {
      if (i + 1 < leafColCount) {
        topRow.push({
          text: groupIdx === 1 ? 'Table Column Head' : `Group ${groupIdx}`,
          colSpan: 2,
        });
        subRow.push({ text: oldRow[i]?.text || 'Subhead' });
        subRow.push({ text: oldRow[i + 1]?.text || 'Subhead' });
        i += 2;
        groupIdx += 1;
      } else {
        topRow.push({ text: oldRow[i]?.text || 'Subhead', rowSpan: 2 });
        i += 1;
      }
    }
    updateAttributes({
      headerRows: [topRow, subRow],cellContent:nextContent,
      stylePreset:
        stylePreset === 'booktabs' ? 'grouped-ablation' : stylePreset,
    });
  };

  const handleCellToggleSymbol = (rIdx: number, cIdx: number, current: string) => {
    if (stylePreset !== 'gap-matrix' || cIdx === 0) return;
    const trimmed = current.trim();
    if (trimmed === '✓' || trimmed === '✗' || trimmed === '~') {
      const nextVal = trimmed === '✓' ? '✗' : trimmed === '✗' ? '~' : '✓';
      updateBodyCell(rIdx, cIdx, nextVal);
    }
  };

  const beginCellDrag = (
    e: React.MouseEvent,
    section: 'header' | 'body',
    row: number,
    col: number,
    rowSpan: number,
    colSpan: number
  ) => {
    if (isViewMode) return;
    const rect: ActiveCellRange = {
      section,
      startRow: row,
      startCol: col,
      endRow: row + rowSpan - 1,
      endCol: col + colSpan - 1,
    };

    if(e.button!==0)return;
    if(e.shiftKey && anchorRectRef.current){
      const anchor=anchorRectRef.current;
      if(anchor.section===section && anchor.startRow===row && anchor.startCol===col &&
          e.target instanceof Element && e.target.closest('.rich-cell'))return;
      e.preventDefault();
      e.stopPropagation();
      selectThrough(rect);
      return;
    }
    // Only the field itself should start a native text selection.
    if (e.target instanceof Element && !e.target.closest('.rich-cell,button,input')) {
      e.preventDefault();
      root.current?.focus({preventScroll:true});
    }
    anchorRectRef.current=rect;
    isDraggingCellsRef.current=true;
    setCellRange(rect);
  };

  const selectThrough = (end:ActiveCellRange) => {
    const a=anchorRectRef.current;
    if(!a)return;
    const mixed=a.section!==end.section;
    const offset=(cell:ActiveCellRange)=>mixed&&cell.section==='body'?headerRows.length:0;
    const next:ActiveCellRange={
      section:mixed?'both':a.section,
      startRow:Math.min(a.startRow+offset(a),end.startRow+offset(end)),
      endRow:Math.max(a.endRow+offset(a),end.endRow+offset(end)),
      startCol:Math.min(a.startCol,end.startCol),
      endCol:Math.max(a.endCol,end.endCol),
    };
    if(mixed||a.startRow!==end.startRow||a.startCol!==end.startCol){
      window.getSelection()?.removeAllRanges();
      root.current?.focus({preventScroll:true});
    }
    setCellRange(next);
  };

  useEffect(()=>{
    let selectingCells=false;
    const move=(e:MouseEvent)=>{
      if(!isDraggingCellsRef.current)return;
      if(!(e.buttons&1)){stop();return;}
      const cell=document.elementFromPoint(e.clientX,e.clientY)?.closest<HTMLElement>('[data-cell-section]');
      if(!cell||!root.current?.contains(cell)){
        e.preventDefault();
        return;
      }
      const d=cell.dataset;
      const row=Number(d.cellRow),col=Number(d.cellCol);
      const anchor=anchorRectRef.current;
      if(!anchor)return;
      if(!selectingCells && anchor.section===d.cellSection &&
         anchor.startRow===row && anchor.startCol===col)return;
      selectingCells=true;
      e.preventDefault();
      selectThrough({section:d.cellSection as ActiveCellRange['section'],startRow:row,startCol:col,
        endRow:row+Number(d.cellRspan||1)-1,endCol:col+Number(d.cellCspan||1)-1});
    };
    const stop=()=>{isDraggingCellsRef.current=false;selectingCells=false;};
    window.addEventListener('mousemove',move);
    window.addEventListener('mouseup',stop);
    window.addEventListener('blur',stop);
    return ()=>{
      window.removeEventListener('mousemove',move);
      window.removeEventListener('mouseup',stop);
      window.removeEventListener('blur',stop);
    };
  },[headerRows.length]);

  const isCellInSelection = (
    section: 'header' | 'body',
    row: number,
    col: number,
    rowSpan: number,
    colSpan: number,
    includeSingle = false
  ): boolean => {
    if(cellRange?.section==='both'){
      const y=row+(section==='body'?headerRows.length:0);
      return y<=cellRange.endRow && y+rowSpan>cellRange.startRow &&
        col<=cellRange.endCol && col+colSpan>cellRange.startCol;
    }
    if (!normalizedSelection || normalizedSelection.section !== section) {
      return false;
    }
    if (!includeSingle && !isMultiCellSelected && !canSplitSelection) {
      return false;
    }
    const r2 = row + rowSpan - 1;
    const c2 = col + colSpan - 1;
    return (
      row <= normalizedSelection.endRow &&
      r2 >= normalizedSelection.startRow &&
      col <= normalizedSelection.endCol &&
      c2 >= normalizedSelection.startCol
    );
  };

  const alignCells = (alignment:CellAlignment) => {
    const next={...alignments};
    for(const p of headerPlacements.flat()){
      if(isCellInSelection('header',p.gridRow,p.gridCol,p.rowSpan,p.colSpan,true)){
        next[['header',p.gridRow,p.gridCol].join(':')]=alignment;
      }
    }
    rows.forEach((row,r)=>row.forEach((_,c)=>{
      const key=r+','+c;
      const anchor=bodyAnchorMap.get(key);
      if(bodyOwnerMap.has(key)&&!anchor)return;
      if(isCellInSelection('body',r,c,anchor?.rowSpan??1,anchor?.colSpan??1,true)){
        next[['body',r,c].join(':')]=alignment;
      }
    }));
    updateAttributes({cellAlignments:next});
  };

  useLayoutEffect(()=>{
    if(!isTableSelected || !cellRange)return;
    const dom=editor.view.dom;
    const handle=(event:Event)=>{
      event.preventDefault();
      alignCells((event as CustomEvent<CellAlignment>).detail);
    };
    dom.addEventListener('align-table-cells',handle);
    return ()=>dom.removeEventListener('align-table-cells',handle);
  });

  // Use grid coordinates so a merged cell contributes its text only once.
  const selectedGrid = () => {
    const matrix = Array.from({length:headerRows.length+rows.length},()=>Array<string>(leafColCount).fill(''));
    const nextHeaders=headerRows.map(row=>row.slice());
    const nextRows=rows.map(row=>row.slice());
    for(const p of headerPlacements.flat()){
      if(!isCellInSelection('header',p.gridRow,p.gridCol,p.rowSpan,p.colSpan))continue;
      matrix[p.gridRow][p.gridCol]=p.cell.text;
      nextHeaders[p.rIdx][p.cIdx]={...p.cell,text:''};
    }
    rows.forEach((row,r)=>row.forEach((value,c)=>{
      if(!isCellInSelection('body',r,c,1,1))return;
      matrix[r+headerRows.length][c]=value;
      nextRows[r][c]='';
    }));
    const range=normalizedSelection??cellRange!;
    const offset=range.section==='body'?headerRows.length:0;
    const text=matrix.slice(range.startRow+offset,range.endRow+offset+1)
      .map(row=>row.slice(range.startCol,range.endCol+1).join('\t')).join('\n');
    return {text,nextHeaders,nextRows};
  };

  const isFullSpan = span === 'full';
  const showToolbar = isTableSelected;

  const isBooktabsOrGrouped =
    stylePreset === 'booktabs' || stylePreset === 'grouped-ablation';
  const isGapMatrix = stylePreset === 'gap-matrix';

  const tableBorderClass =
    visual.borders === 'booktabs'
      ? 'border-t-2 border-b-2 border-slate-950'
      : visual.borders === 'all'
        ? 'border border-slate-400'
        : visual.borders === 'horizontal'
          ? 'border-t border-b border-slate-300'
          : '';

  const cellBorderClass =
    visual.borders === 'all' ? 'border border-slate-300' : '';

  const cellPadding = (col:number, span:number) => {
    const narrow = span===1 && widths[col]*widthPercent/100 < 8;
    return [narrow?'px-0':'px-1',visual.compact?'py-0.5':'py-1'].join(' ');
  };

  const headerShadeClass = visual.headerShade === 'accent' ? 'text-white' : 'text-slate-950';

  // Cached rows must edit the latest grid, even after several appends.
  const actions=useRef({beginCellDrag,handleCellToggleSymbol,updateBodyCell});
  useLayoutEffect(()=>{actions.current={beginCellDrag,handleCellToggleSymbol,updateBodyCell}});
  const selectedCells=cellRange?.section==='both'?cellRange:
    (isMultiCellSelected||canSplitSelection)?normalizedSelection:null;
  const renderBodyRow=React.useCallback<RowProps['render']>((row,rIdx,isLastRow,print)=>{
    const isHighlightedProposed = highlightLastRow && isLastRow;
    const rowBorderClass =
      visual.borders === 'all'
        ? 'border-b border-slate-300'
        : visual.borders === 'horizontal' && !isLastRow
          ? 'border-b border-slate-200'
          : '';
    return (
      <tr
        className={`${
          isHighlightedProposed ? 'border-t border-slate-400' : ''
        } ${rowBorderClass}`}
      >
        {row.map((val, cIdx) => {
          const owner = bodyOwnerMap.get(`${rIdx},${cIdx}`);
          const anchor = bodyAnchorMap.get(`${rIdx},${cIdx}`);
          if (owner && !anchor) {
            return null;
          }
          const rowSpan = anchor?.rowSpan || 1;
          const colSpan = anchor?.colSpan || 1;
          const isSelectedCell = isCellInSelection(
            'body',
            rIdx,
            cIdx,
            rowSpan,
            colSpan
          );

          const numeric = cIdx > 0 && isNumericCellValue(val);
          const isStatusSymbol =
            isGapMatrix &&
            cIdx > 0 &&
            (val.trim() === '✓' || val.trim() === '✗' || val.trim() === '~');

          const alignClass = alignmentClasses[alignments[['body',rIdx,cIdx].join(':')]] ?? (
            colSpan > 1 && visual.cellAlign === 'auto'
              ? 'text-center'
              : visual.cellAlign === 'left'
                ? 'text-left'
                : visual.cellAlign === 'center'
                  ? 'text-center'
                  : visual.cellAlign === 'right'
                    ? 'text-right'
                    : cIdx === 0
                      ? 'text-left'
                      : isStatusSymbol
                        ? 'text-center'
                        : isBooktabsOrGrouped || numeric
                          ? 'text-right'
                          : 'text-left');

          return (
            <td
              key={cIdx}
              colSpan={colSpan}
              rowSpan={rowSpan}
              data-cell-selected={isSelectedCell || undefined}
              data-cell-section="body"
              style={{...cellFormat(rIdx,cIdx),...lines.css(rIdx,cIdx,rowSpan,colSpan)}}
              data-cell-row={rIdx}
              data-cell-col={cIdx}
              data-cell-rspan={rowSpan}
              data-cell-cspan={colSpan}
              onMouseDownCapture={(e) =>
                actions.current.beginCellDrag(e, 'body', rIdx, cIdx, rowSpan, colSpan)
              }
              className={`${cellPadding(cIdx,colSpan)} ${cellBorderClass} ${alignClass}`}
            >
              {imageAt('body',rIdx,cIdx,rowSpan,colSpan)}
              {isViewMode || print ? (
                <RichCell value={val} nodes={cellContent[['body',rIdx,cIdx].join(':')]} className={isHighlightedProposed?'font-bold':''} />
              ) : isStatusSymbol ? (
                <button
                  type="button"
                  data-find-field={['rows',rIdx,cIdx].join('.')}
                  onClick={() => {
                    if (!isMultiCellSelected) {
                      actions.current.handleCellToggleSymbol(rIdx, cIdx, val);
                    }
                  }}
                  data-tooltip="Toggle ✓ / ✗ / ~ (or drag across cells to merge)"
                  className={`w-full ${alignClass} font-sans font-bold text-[9pt] rounded hover:bg-slate-200/70 transition-colors py-0.5 ${
                    val.trim() === '✓'
                      ? 'text-emerald-700'
                      : val.trim() === '✗'
                        ? 'text-slate-400'
                        : 'text-amber-700'
                  }`}
                >
                  {val.trim()}
                </button>
              ) : (
                <RichCell paper={editor} nodes={cellContent[['body',rIdx,cIdx].join(':')]}
                  data-find-field={['rows',rIdx,cIdx].join('.')}
                  aria-label={`Row ${rIdx+1}, column ${cIdx+1}`}
                  value={val}
                  onChange={(text,nodes) => actions.current.updateBodyCell(rIdx,cIdx,text,nodes)}
                  placeholder="—"
                  className={`w-full min-w-0 min-h-[18px] bg-transparent outline-none focus-within:bg-blue-50/70 rounded caret-blue-700 ${
                    isHighlightedProposed ? 'font-bold' : ''
                  } ${alignClass}`}
                />
              )}
            </td>
          );
        })}
      </tr>
    );
  },[editor,isViewMode,visual,highlightLastRow,cellFormat,isGapMatrix,isBooktabsOrGrouped,
    node.attrs.cellContent,node.attrs.cellAlignments,cellImages.length?cellImages:null,lines.active?lines:null,
    bodyMerges.length?bodyAnchorMap:null,leafColCount,previewWidths,node.attrs.columnWidths,
    widthPercent,selectedCells,isMultiCellSelected,headerRows.length]);

  const parts: TableBreak[] = [{ row: 0 }, ...breaks.filter(b => b.row < rows.length)];
  // Print uses one semantic table. The print engine supplies page breaks
  // and repeated headers using its own page dimensions.
  const fragments = parts.map((part, i) => ({
    ...part, end: parts[i+1]?.row ?? rows.length, print: false,
  }));
  if (parts.length > 1) fragments.push({ row: 0, end: rows.length, print: true });

  return (
    <NodeViewWrapper
      className={`my-3 relative ${isFullSpan ? 'span-all' : ''}`}
      contentEditable={false}
    >
      <div
        ref={root}
        tabIndex={-1}
        data-cell-range={cellRange?.section}
        data-table-layout={JSON.stringify(breaks)}
        className={`relative outline-none p-1.5 rounded transition-colors ${
          showToolbar && !cellRange && parts.length===1 ? 'ring-1 ring-blue-900/60' : ''
        }`}
        onMouseDownCapture={() => selectThisTableOnly()}
        onFocusCapture={e=>{
          selectThisTableOnly();
          const cell=e.target.closest<HTMLElement>('[data-cell-section]');
          if(!cell||isDraggingCellsRef.current)return;
          const d=cell.dataset,startRow=Number(d.cellRow),startCol=Number(d.cellCol);
          const range:ActiveCellRange={section:d.cellSection==='body'?'body':'header',startRow,startCol,
            endRow:startRow+Number(d.cellRspan)-1,endCol:startCol+Number(d.cellCspan)-1};
          anchorRectRef.current=range;
          setCellRange(range);
        }}
        onCopy={e=>{
          if(!cellRange||e.target!==root.current)return;
          e.preventDefault();
          e.stopPropagation();
          e.clipboardData.setData('text/plain',selectedGrid().text);
        }}
        onKeyDown={(e) => {
          const alignment=alignmentKeys[e.code];
          if(cellRange && alignment && (e.ctrlKey||e.metaKey) && e.shiftKey && !e.altKey){
            e.preventDefault();
            e.stopPropagation();
            alignCells(alignment);
            return;
          }
          enterCell(e);
          if(cellRange && e.target===root.current && ['Delete','Backspace'].includes(e.key)){
            e.preventDefault();
            e.stopPropagation();
            if(editor.state.selection instanceof NodeSelection && editor.state.selection.from===getPos()){
              deleteNode();
            }else{
              const {nextHeaders,nextRows}=selectedGrid();
              updateAttributes({rows:nextRows,headerRows:nextHeaders,
                cellContent:Object.fromEntries(Object.entries(cellContent).filter(([key])=>{
                  const [section,r,c]=key.split(':');
                  return !isCellInSelection(section as 'header'|'body',+r,+c,1,1);
                })),cellImages:cellImages.filter(i=>!isCellInSelection(i.section,i.row,i.col,1,1))});
            }
            return;
          }
          if (matchesShortcut(e.nativeEvent, 'mergeTableCells') && isMultiCellSelected) {
            e.preventDefault();
            e.stopPropagation();
            handleMergeSelectedCells();
            return;
          }
          if (e.key === 'Escape' && cellRange) {
            setCellRange(null);
            anchorRectRef.current = null;
          }
          if (e.key !== 'Escape') e.stopPropagation();
        }}
      >
        {showToolbar && (<BlockTools>
              <MoveBlock editor={editor} getPos={getPos}/>
              <button type="button" className="p-1 hover:bg-slate-700 rounded" onMouseDown={e=>e.preventDefault()}
                onClick={()=>{
                  anchorRectRef.current={section:'header',startRow:0,endRow:0,startCol:0,endCol:0};
                  selectThrough({section:'body',startRow:rows.length-1,endRow:rows.length-1,startCol:leafColCount-1,endCol:leafColCount-1});
                  const at=getPos();
                  if(typeof at==='number')editor.commands.setNodeSelection(at);
                }}>Select table</button>
              <select aria-label="Insert row or column" value="" disabled={!cellRange||cellRange.section==='both'}
                onChange={e=>{
                  if(!cellRange)return;
                  const {startRow,endRow,startCol,endCol}=cellRange;
                  const value=e.target.value;
                  if(value==='above'||value==='below')insertLine('row',cellRange.section==='header'?0:value==='above'?startRow:endRow+1);
                  else insertLine('col',value==='left'?startCol:endCol+1);
                }}
                className="rounded bg-slate-800 px-1 py-1 text-white disabled:opacity-50 max-w-20">
                <option value="" disabled>Insert…</option>
                {cellRange?.section!=='header'&&<option value="above">Row above</option>}
                <option value="below">Row below</option>
                <option value="left">Column left</option>
                <option value="right">Column right</option>
              </select>
              <select aria-label="Delete row or column" value="" disabled={!cellRange}
                onChange={e=>{
                  const value=e.target.value;
                  if(value==='row'||value==='col')removeLines(value);
                }}
                className="rounded bg-slate-800 px-1 py-1 text-red-100 disabled:opacity-50 max-w-20">
                <option value="" disabled>Delete…</option>
                <option value="row" disabled={!selectedRows||selectedRows>=rowCount}>
                  {selectedRows?lineLabel(rowSection==='header'?'Header row':'Row',cellRange!.startRow,selectedRows):'Row'}
                </option>
                <option value="col" disabled={!selectedCols||selectedCols>=leafColCount}>
                  {selectedCols?lineLabel('Column',cellRange!.startCol,selectedCols):'Column'}
                </option>
              </select>
              <TableLinePicker lines={lines} range={normalizedSelection ?? cellRange} headers={headerRows.length}
                apply={separators=>updateAttributes({separators})}/>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={addRow}
                className="px-1.5 py-0.5 rounded hover:bg-slate-700 inline-flex items-center gap-0.5 whitespace-nowrap"
                data-tooltip="Add Row"
                data-tooltip-pos="top"
              >
                <Plus className="w-3 h-3" /> Row
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={()=>removeLines('row',true)}
                disabled={rows.length <= 1}
                className="px-1.5 py-0.5 rounded hover:bg-slate-700 disabled:opacity-40 inline-flex items-center gap-0.5 whitespace-nowrap"
                data-tooltip="Delete Last Row"
                data-tooltip-pos="top"
              >
                <Minus className="w-3 h-3" /> Row
              </button>
              <span className="w-px h-3.5 bg-slate-700" />
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={addColumn}
                className="px-1.5 py-0.5 rounded hover:bg-slate-700 inline-flex items-center gap-0.5 whitespace-nowrap"
                data-tooltip="Add Column"
                data-tooltip-pos="top"
              >
                <Plus className="w-3 h-3" /> Col
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={()=>removeLines('col',true)}
                disabled={leafColCount <= 1}
                className="px-1.5 py-0.5 rounded hover:bg-slate-700 disabled:opacity-40 inline-flex items-center gap-0.5 whitespace-nowrap"
                data-tooltip="Delete Last Column"
                data-tooltip-pos="top"
              >
                <Minus className="w-3 h-3" /> Col
              </button>
              <span className="w-px h-3.5 bg-slate-700" />
              <input ref={upload} type="file" className="hidden" aria-label="Cell image file" accept="image/png,image/jpeg,image/webp,image/svg+xml"
                onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void importImage(file);}}/>
              <button type="button" disabled={!cellRange||cellRange.section==='both'||isMultiCellSelected} onClick={()=>upload.current?.click()}
                className="rounded px-1.5 py-1 hover:bg-slate-700 disabled:opacity-40" aria-label="Import cell image">
                {currentImage?'Replace image':'Image'}
              </button>
              {currentImage&&!isMultiCellSelected&&<button type="button" className="text-red-200" onClick={()=>updateAttributes({cellImages:cellImages.filter(x=>x!==currentImage)})}>Remove image</button>}
              {imageError&&<span role="alert">{imageError}</span>}

              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleMergeSelectedCells}
                disabled={!isMultiCellSelected}
                className={`px-1.5 py-0.5 rounded inline-flex items-center gap-1 whitespace-nowrap ${
                  isMultiCellSelected
                    ? 'bg-blue-600 text-white hover:bg-blue-500'
                    : 'text-slate-400 opacity-50 cursor-not-allowed'
                }`}
                data-tooltip="Merge Selected Cells (Drag or Shift+Click 2+ cells)"
                data-shortcut={getShortcutLabel('mergeTableCells')}
                data-tooltip-pos="top"
              >
                <Merge className="w-3 h-3" /> Merge
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleSplitSelectedCells}
                disabled={!canSplitSelection}
                className={`px-1.5 py-0.5 rounded inline-flex items-center gap-1 whitespace-nowrap ${
                  canSplitSelection
                    ? 'bg-amber-600 text-white hover:bg-amber-500'
                    : 'text-slate-400 opacity-50 cursor-not-allowed'
                }`}
                data-tooltip="Split / Unmerge Selected Cell"
                data-tooltip-pos="top"
              >
                <SplitSquareHorizontal className="w-3 h-3" /> Split
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={toggleGroupedHeaderMerge}
                className={`px-1.5 py-0.5 rounded inline-flex items-center gap-1 whitespace-nowrap ${
                  headerRows.length > 1 ? 'bg-blue-600' : 'hover:bg-slate-700'
                }`}
                data-tooltip={
                  headerRows.length === 0
                    ? 'Add Header Row'
                    : 'Toggle 2-Tier Grouped Header Row'
                }
                data-tooltip-pos="top"
              >
                {headerRows.length === 0 ? '+ Hdr' : '2-Tier Hdr'}
              </button>
              <select
                value={stylePreset}
                onChange={(e) =>
                  updateAttributes({
                    stylePreset: e.target.value as TableStylePreset,
                    borderStyle: 'default',
                    headerShade: 'default',
                    stripedRows: undefined,
                  })
                }
                className="bg-slate-800 text-white text-[11px] px-1.5 py-0.5 rounded border border-slate-700 outline-none"
                data-tooltip="Switch Table Style Preset"
                data-tooltip-pos="top"
                aria-label="Switch Table Style"
              >
                {(Object.keys(TABLE_STYLE_LABELS) as TableStylePreset[]).map(
                  (key) => (
                    <option key={key} value={key}>
                      {TABLE_STYLE_LABELS[key]}
                    </option>
                  )
                )}
              </select>
              <button
                type="button"
                onClick={() =>
                  updateAttributes({
                    span: span === 'full' ? 'column' : 'full',
                  })
                }
                className={`px-1.5 py-0.5 rounded inline-flex items-center gap-1 whitespace-nowrap ${
                  span === 'full' ? 'bg-blue-600' : 'hover:bg-slate-700'
                }`}
                data-tooltip="Toggle 1-Column vs Full-Width Span"
                data-tooltip-pos="top"
              >
                {span === 'full' ? (
                  <>
                    <Maximize2 className="w-3 h-3" /> Full
                  </>
                ) : (
                  <>
                    <Columns2 className="w-3 h-3" /> 1-Col
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  const nodePos = typeof getPos === 'function' ? getPos() : 0;
                  if (typeof nodePos === 'number') {
                    onEditTable(nodePos, { ...node.attrs });
                  }
                }}
                className="px-1.5 py-0.5 rounded hover:bg-slate-700 inline-flex items-center gap-1 whitespace-nowrap"
                data-tooltip="Customize Table Design & Caption"
                data-shortcut={getShortcutLabel('editBlock')}
                data-tooltip-pos="top"
              >
                <SlidersHorizontal className="w-3 h-3" /> Design
              </button>
              <button
                type="button"
                className="px-1.5 py-0.5 rounded hover:bg-slate-700 inline-flex items-center gap-1"
                onClick={() => {
                  const tablePos = getPos();
                  if (typeof tablePos === 'number') onChartTable(tablePos);
                }}
                data-tooltip="Create a chart from a copy of this table"
                aria-label="Chart this table"
              >
                <ChartColumn className="w-3 h-3" /> Chart
              </button>
              <button
                type="button"
                onClick={() => deleteNode()}
                className="px-1.5 py-0.5 rounded hover:bg-red-600 text-red-300 hover:text-white inline-flex items-center"
                data-tooltip="Delete Table"
                data-shortcut={getShortcutLabel('deleteBlock')}
                data-tooltip-pos="top"
                aria-label="Delete Table"
              >
                <Trash2 className="w-3 h-3" />
              </button>
        </BlockTools>)}

        {/* Academic Table Title ABOVE the table */}
        <div
          data-table-caption=""
          className={`mb-1.5 leading-tight text-slate-950 ${
            templateId === 'ieee'
              ? 'text-center text-[8pt]'
              : 'text-left text-[10pt]'
          }`}
          style={{ fontFamily: '"Times New Roman", "Source Serif 4", Georgia, serif' }}
        >
          <div className={templateId === 'ieee' ? 'uppercase tracking-wide' : 'font-bold'}>
            {templateId === 'ieee' ? `TABLE ${toRoman(tableNumber)}` : `Table ${tableNumber}`}
          </div>
          {isViewMode ? (
            title ? (
              <div
                className={
                  templateId === 'ieee' ? 'text-center text-[8pt] whitespace-pre-wrap [overflow-wrap:anywhere]' : 'text-left italic whitespace-pre-wrap [overflow-wrap:anywhere]'
                }
                style={
                  templateId === 'ieee' ? { fontVariant: 'small-caps' } : undefined
                }
              >
                {title}
              </div>
            ) : null
          ) : (
            <TableField
              data-find-field="title"
              aria-label="Table title"
              value={title}
              onChange={(e) => updateAttributes({ title: e.target.value })}
              placeholder="Enter table title (optional)..."
              className={`w-full bg-transparent outline-none focus:bg-blue-50/50 rounded px-1 ${
                templateId === 'ieee'
                  ? 'text-center text-[8pt]'
                  : 'text-left italic'
              }`}
              style={
                templateId === 'ieee' ? { fontVariant: 'small-caps' } : undefined
              }
            />
          )}
        </div>

        {/* Table Body */}
        {fragments.map(({row:start,end,pageGap,print})=>(
        <React.Fragment key={print?'print':start}>
        {pageGap!=null && <div data-pagination-spacer="true" aria-hidden="true"
          className="pagination-page-break" style={{height:pageGap}} />}
        <div data-table-part={print?undefined:start} data-table-continues={end<rows.length||undefined}
          style={{width:widthPercent+'%'}}
          className={`relative mx-auto ${print?'print-only':parts.length>1?'no-print':''} ${
            start && pageGap==null?'pagination-col-break':''
          }`}>
          {!!start && <div className="text-center text-[8pt] italic" style={{height:16,lineHeight:'16px'}}>
            Table {templateId==='ieee'?toRoman(tableNumber):tableNumber} (continued)
          </div>}
          <table
            className={`academic-grid w-full border-collapse text-[8pt] leading-snug text-slate-900 ${tableBorderClass}`}
            style={{
              fontFamily: '"Times New Roman", "Source Serif 4", Georgia, serif',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            <colgroup>{widths.map((w,i)=><col key={i} style={{width:w+'%'}} />)}</colgroup>
            {headerPlacements.length > 0 && (
              <thead>
                {headerPlacements.map((hRow, rIdx) => {
                  const isLastHeaderRow = rIdx === headerPlacements.length - 1;
                  const rowBorderClass =
                    visual.borders === 'all'
                      ? 'border-b border-slate-400'
                      : visual.borders === 'booktabs'
                        ? isLastHeaderRow
                          ? 'border-b border-slate-950'
                          : 'border-b border-slate-300'
                        : visual.borders === 'horizontal'
                          ? 'border-b border-slate-400'
                          : 'border-b border-slate-200';
                  return (
                    <tr
                      key={rIdx}
                      className={`${headerShadeClass} ${rowBorderClass}`}
                      style={{ backgroundColor: visual.headerFill }}
                    >
                      {hRow.map((p) => {
                        const isSelectedCell = isCellInSelection(
                          'header',
                          p.gridRow,
                          p.gridCol,
                          p.rowSpan,
                          p.colSpan
                        );
                        const alignClass = alignmentClasses[alignments[['header',p.gridRow,p.gridCol].join(':')]] ?? (
                          p.colSpan > 1
                            ? 'text-center'
                            : visual.cellAlign === 'left'
                              ? 'text-left'
                              : visual.cellAlign === 'center'
                                ? 'text-center'
                                : visual.cellAlign === 'right'
                                  ? 'text-right'
                                  : p.gridCol === 0
                                    ? 'text-left'
                                    : isBooktabsOrGrouped && headerPlacements.length === 1
                                      ? 'text-right'
                                      : 'text-center');

                        return (
                          <th
                            key={`${p.rIdx}-${p.cIdx}`}
                            colSpan={p.colSpan}
                            rowSpan={p.rowSpan}
                            data-cell-selected={isSelectedCell || undefined}
                            data-cell-section="header"
                            style={lines.css(p.gridRow-headerRows.length,p.gridCol,p.rowSpan,p.colSpan)}
                            data-cell-row={p.gridRow}
                            data-cell-col={p.gridCol}
                            data-cell-rspan={p.rowSpan}
                            data-cell-cspan={p.colSpan}
                            onMouseDownCapture={(e) =>
                              beginCellDrag(
                                e,
                                'header',
                                p.gridRow,
                                p.gridCol,
                                p.rowSpan,
                                p.colSpan
                              )
                            }
                            className={`${cellPadding(p.gridCol,p.colSpan)} font-bold relative ${cellBorderClass} ${
                              p.colSpan > 1 && visual.borders === 'booktabs'
                                ? 'border-b border-slate-400'
                                : ''
                            } ${alignClass}`}
                          >
                            {imageAt('header',p.gridRow,p.gridCol,p.rowSpan,p.colSpan)}
                            {isViewMode || start>0 || print ? (
                              <RichCell value={p.cell.text} nodes={cellContent[['header',p.gridRow,p.gridCol].join(':')]} />
                            ) : (
                              <RichCell paper={editor} nodes={cellContent[['header',p.gridRow,p.gridCol].join(':')]}
                                data-find-field={['headerRows',p.rIdx,p.cIdx,'text'].join('.')}
                                aria-label={`Header row ${p.gridRow+1}, column ${p.gridCol+1}`}
                                value={p.cell.text}
                                onChange={(text,nodes) => updateHeaderCell(p.rIdx,p.cIdx,text,nodes)}
                                placeholder="Header"
                                className={`w-full min-w-0 select-text bg-transparent outline-none rounded font-bold ${
                                  visual.headerShade === 'accent'
                                    ? 'text-white caret-white placeholder:text-blue-200/60 focus:bg-blue-900'
                                    : 'text-slate-950 caret-blue-700 placeholder:text-slate-400 focus:bg-blue-50/70'
                                } ${alignClass}`}
                              />
                            )}
                          </th>
                        );
                      })}
                    </tr>
                  );
                })}
              </thead>
            )}
            <tbody>
              {rows.slice(start,end).map((row,offset)=>
                <BodyRow key={start+offset} row={row} index={start+offset} print={print}
                  last={start+offset===rows.length-1} render={renderBodyRow}/>
              )}
            </tbody>
          </table>
          {showToolbar && !print && <TableDividers widths={widths} onPreview={setPreviewWidths}
            onCommit={next=>updateAttributes({columnWidths:next})} />}
        </div>
        </React.Fragment>
        ))}

        {/* Optional Superscript Footnote below bottom rule */}
        {(footnote || showToolbar) && (
          <div
            data-table-note=""
            className="mt-1 text-[7.5pt] text-slate-600 italic"
            style={{ fontFamily: '"Times New Roman", "Source Serif 4", Georgia, serif' }}
          >
            {isViewMode ? (
              <span className="whitespace-pre-wrap [overflow-wrap:anywhere]">{footnote}</span>
            ) : (
              <TableField
                data-find-field="footnote"
                aria-label="Table footnote"
                value={footnote}
                onChange={(e) => updateAttributes({ footnote: e.target.value })}
                placeholder="Optional table footnote (drag across cells to merge)..."
                className="w-full bg-transparent outline-none focus:bg-blue-50/50 rounded px-1"
              />
            )}
          </div>
        )}
      </div>
    </NodeViewWrapper>
  );
};

export const AcademicTableNode = Node.create({
  name: 'academicTable',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      id: { default: '' },
      title: { default: 'Summary Table' },
      stylePreset: { default: 'booktabs' },
      span: { default: 'column' },
      widthPercent: { default: 100 },
      columnWidths: { default: [] },
      headerRows: {
        default: [
          [{ text: 'Column 1' }, { text: 'Column 2' }, { text: 'Column 3' }],
        ],
      },
      rows: {
        default: [
          ['', '', ''],
          ['', '', ''],
        ],
      },
      cellContent: {default:{}, rendered:false},
      cellImages: {
        default: [],
        renderHTML:attrs=>attrs.cellImages?.length?{'data-cell-images':JSON.stringify(attrs.cellImages)}:{},
        parseHTML:el=>{
          try{
            const images=JSON.parse(el.dataset.cellImages||'[]');
            return Array.isArray(images)?images.filter(img=>typeof img?.src==='string'&&img.src.startsWith('data:image/png;base64,')):[];
          }catch{return [];}
        },
      },
      bodyMerges: { default: [] },
      separators: {
        default: null,
        renderHTML: attrs => attrs.separators ? { 'data-separators': JSON.stringify(attrs.separators) } : {},
        parseHTML: el => {
          try { return JSON.parse(el.dataset.separators || 'null'); } catch { return null; }
        },
      },
      borderStyle: { default: 'default' },
      headerShade: { default: 'default' },
      stripedRows: { default: undefined },
      compact: { default: false },
      cellAlignments: {
        default: {},
        renderHTML:attrs=>({'data-cell-alignments':JSON.stringify(attrs.cellAlignments)}),
        parseHTML:el=>{
          try { return JSON.parse(el.dataset.cellAlignments||'{}'); } catch { return {}; }
        },
      },
      cellAlign: { default: 'auto' },
      highlightLastRow: { default: false },
      footnote: { default: '' },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="academic-table"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'academic-table' })];
  },

  addNodeView() {
    return ReactNodeViewRenderer(AcademicTableComponent, {
      stopEvent: () => true,
    });
  },
});
