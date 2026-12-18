import { tableSeparators } from '../../utils/tableSeparators';
import React, { useEffect, useMemo, useState } from 'react';
import { X, Table as TableIcon, Eye } from 'lucide-react';
import {
  AcademicTableData,
  TableBorderStyle,
  TableCellAlign,
  TableHeaderCell,
  TableHeaderShade,
  TableMergeRegion,
  TableSpanMode,
  TableStylePreset,
  TemplateId,
} from '../../types/paper';
import { toRoman } from '../../utils/academicHelpers';
import {
  buildBodyGridMap,
  buildHeaderGrid,
  columnWidths,
  tableWidth,
  getHeaderColCount,
  isNumericCellValue,
  resolveTableVisual,
  TABLE_STYLE_LABELS,
  tableCellFormat,
} from '../../utils/tableHelpers';
import { getShortcutLabel } from '../../utils/shortcuts';

interface TableModalProps {
  isOpen: boolean;
  templateId: TemplateId;
  nextTableNumber: number;
  initialData?: Partial<AcademicTableData>;
  isEditing?: boolean;
  onClose: () => void;
  onConfirm: (data: Omit<AcademicTableData, 'id'>) => void;
}

type HeaderMode = 'single' | 'grouped' | 'none';

const GRID_PICKER_ROWS = 8;
const GRID_PICKER_COLS = 10;

const STYLE_HINTS: Record<TableStylePreset, string> = {
  booktabs: 'Three horizontal rules',
  'full-grid': 'Borders around every cell',
  striped: 'Alternating rows',
  minimal: 'Open rows, no grid',
  'navy-bands': 'Blue header and bands',
  'teal-stub': 'Emphasize row labels',
  ledger: 'Monochrome bands',
  heatmap: 'Darker for higher values',
  'grouped-ablation': 'Two levels of headings',
  'gap-matrix': 'Compare with ✓ and ✗',
};

function StyleSample({ preset }: { preset: TableStylePreset }) {
  const visual = resolveTableVisual({ stylePreset: preset });
  const rows = [['', '1', '2'], ['', '2', '3'], ['', '3', '1']];
  const cell = tableCellFormat(visual, rows, preset === 'gap-matrix');
  const grid = visual.borders === 'all';
  const ruled = visual.borders === 'booktabs';
  return (
    <span aria-hidden="true" className={`w-10 shrink-0 flex flex-col bg-white rounded-sm overflow-hidden ${ruled ? 'border-y border-slate-700' : 'border border-slate-300'}`}>
      <span className="h-1.5 border-b border-slate-400 flex" style={{ background: visual.headerFill }}>
        {preset === 'grouped-ablation' && <span className="w-1/2 border-r border-slate-400 bg-slate-200" />}
      </span>
      {rows.map((row, r) => (
        <span key={r} className={`flex ${grid || visual.borders === 'horizontal' ? 'border-b last:border-0 border-slate-300' : ''}`}>
          {row.map((_, c) => (
            <span key={c} className={`flex-1 p-0.5 ${grid ? 'border-r last:border-0 border-slate-300' : ''}`} style={cell(r, c)}>
              <span className={`block h-0.5 ${cell(r, c).fontWeight ? 'bg-slate-700' : 'bg-slate-400/70'}`} />
            </span>
          ))}
        </span>
      ))}
    </span>
  );
}

function buildGeneratedStructure(params: {
  colsCount: number;
  rowsCount: number;
  stylePreset: TableStylePreset;
  headerMode: HeaderMode;
}): { headerRows: TableHeaderCell[][]; rows: string[][] } {
  const { colsCount, rowsCount, stylePreset, headerMode } = params;
  const cols = Math.max(1, Math.min(12, colsCount));
  const rCount = Math.max(1, Math.min(20, rowsCount));

  let headerRows: TableHeaderCell[][] = [];
  if (headerMode === 'none') {
    headerRows = [];
  } else if (headerMode === 'grouped' && cols >= 2) {
    if (cols === 2) {
      headerRows = [
        [{ text: 'Group Header', colSpan: 2 }],
        [{ text: 'Column 1' }, { text: 'Column 2' }],
      ];
    } else {
      const topRow: TableHeaderCell[] = [{ text: 'Category', rowSpan: 2 }];
      const subRow: TableHeaderCell[] = [];
      let idx = 1;
      let grp = 1;
      while (idx < cols) {
        if (idx + 1 < cols) {
          topRow.push({
            text: grp === 1 ? 'Group A' : `Group ${String.fromCharCode(64 + grp)}`,
            colSpan: 2,
          });
          subRow.push({ text: 'Metric 1' }, { text: 'Metric 2' });
          idx += 2;
          grp += 1;
        } else {
          topRow.push({ text: 'Summary', rowSpan: 2 });
          idx += 1;
        }
      }
      headerRows = [topRow, subRow];
    }
  } else if (stylePreset === 'gap-matrix') {
    headerRows = [
      Array.from({ length: cols }, (_, c) => ({
        text: c === 0 ? 'Item / Method' : `Criterion ${c}`,
      })),
    ];
  } else {
    headerRows = [
      Array.from({ length: cols }, (_, c) => ({
        text: `Column ${c + 1}`,
      })),
    ];
  }

  let rows: string[][];
  if (stylePreset === 'gap-matrix') {
    rows = Array.from({ length: rCount }, (_, r) =>
      Array.from({ length: cols }, (__, c) => {
        if (c === 0) return r === rCount - 1 ? 'Proposed' : `Row ${r + 1}`;
        return r === rCount - 1 ? '✓' : '✗';
      })
    );
  } else {
    rows = Array.from({ length: rCount }, () =>
      Array.from({ length: cols }, () => '')
    );
  }

  return { headerRows, rows };
}

export const TableModal: React.FC<TableModalProps> = ({
  isOpen,
  templateId,
  nextTableNumber,
  initialData,
  isEditing = false,
  onClose,
  onConfirm,
}) => {
  const [title, setTitle] = useState(initialData?.title ?? 'Summary Table');
  const [stylePreset, setStylePreset] = useState<TableStylePreset>(
    initialData?.stylePreset || 'booktabs'
  );
  const [span, setSpan] = useState<TableSpanMode>(initialData?.span || 'column');
  const [widthPercent, setWidthPercent] = useState(tableWidth(initialData?.widthPercent));
  const [widths, setWidths] = useState(initialData?.columnWidths);
  const [rowsCount, setRowsCount] = useState(initialData?.rows?.length || 4);
  const [colsCount, setColsCount] = useState(initialData?.rows?.[0]?.length || 4);
  const [hoverDims, setHoverDims] = useState<{ r: number; c: number } | null>(null);
  const [headerMode, setHeaderMode] = useState<HeaderMode>('single');

  const [borderStyle, setBorderStyle] = useState<TableBorderStyle>(
    initialData?.borderStyle || 'default'
  );
  const [headerShade, setHeaderShade] = useState<TableHeaderShade>(
    initialData?.headerShade || 'default'
  );
  const [stripedRows, setStripedRows] = useState<boolean | undefined>(
    initialData?.stripedRows
  );
  const [compact, setCompact] = useState<boolean>(Boolean(initialData?.compact));
  const [cellAlign, setCellAlign] = useState<TableCellAlign>(
    initialData?.cellAlign || 'auto'
  );
  const [highlightLastRow, setHighlightLastRow] = useState(
    initialData?.highlightLastRow ?? false
  );
  const [footnote, setFootnote] = useState(initialData?.footnote || '');

  useEffect(() => {
    if (isOpen) {
      const nextPreset = initialData?.stylePreset || 'booktabs';
      setTitle(initialData?.title ?? 'Summary Table');
      setStylePreset(nextPreset);
      setSpan(initialData?.span || 'column');
      setWidthPercent(tableWidth(initialData?.widthPercent));
      setWidths(initialData?.columnWidths);
      setRowsCount(initialData?.rows?.length || 4);
      setColsCount(initialData?.rows?.[0]?.length || 4);
      setHoverDims(null);

      const hLen = initialData?.headerRows?.length;
      if (typeof hLen === 'number') {
        setHeaderMode(hLen === 0 ? 'none' : hLen > 1 ? 'grouped' : 'single');
      } else {
        setHeaderMode(nextPreset === 'grouped-ablation' ? 'grouped' : 'single');
      }

      setBorderStyle(initialData?.borderStyle || 'default');
      setHeaderShade(initialData?.headerShade || 'default');
      setStripedRows(initialData?.stripedRows);
      setCompact(Boolean(initialData?.compact));
      setCellAlign(initialData?.cellAlign || 'auto');
      setHighlightLastRow(
        initialData?.highlightLastRow ?? nextPreset === 'gap-matrix'
      );
      setFootnote(initialData?.footnote || '');
    }
  }, [isOpen, initialData]);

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

  const previewStructure = useMemo(() => {
    if (isEditing && initialData?.rows) {
      return {
        headerRows: initialData.headerRows || [],
        rows: initialData.rows,
        bodyMerges: initialData.bodyMerges || [],
      };
    }
    const effectiveRows = hoverDims ? hoverDims.r : rowsCount;
    const effectiveCols = hoverDims ? hoverDims.c : colsCount;
    const generated = buildGeneratedStructure({
      colsCount: effectiveCols,
      rowsCount: effectiveRows,
      stylePreset,
      headerMode,
    });
    return {
      ...generated,
      bodyMerges: [] as TableMergeRegion[],
    };
  }, [
    isEditing,
    initialData,
    hoverDims,
    rowsCount,
    colsCount,
    stylePreset,
    headerMode,
  ]);

  if (!isOpen) return null;

  const formattedNum =
    templateId === 'ieee'
      ? `TABLE ${toRoman(nextTableNumber)}`
      : `Table ${nextTableNumber}`;

  const handleSelectPreset = (presetId: TableStylePreset) => {
    setStylePreset(presetId);
    setBorderStyle('default');
    setHeaderShade('default');
    setStripedRows(undefined);
    if (stylePreset === 'gap-matrix') setHighlightLastRow(false);
    if (presetId === 'gap-matrix') {
      setHighlightLastRow(true);
      if (!isEditing && headerMode === 'none') setHeaderMode('single');
    } else if (presetId === 'grouped-ablation') {
      if (!isEditing) {
        setHeaderMode('grouped');
        if (colsCount < 3) setColsCount(3);
      }
    } else if (!isEditing && headerMode === 'grouped') {
      setHeaderMode('single');
    }
  };

  const buildTableStructure = (): Omit<AcademicTableData, 'id'> => {
    if (isEditing && initialData?.rows) {
      return {
        title: title.trim(),
        stylePreset,
        span,
        widthPercent,
        separators: initialData.separators,
        columnWidths: widths ?? [],
        headerRows: initialData.headerRows || [],
        rows: initialData.rows,
        bodyMerges: initialData.bodyMerges || [],
        borderStyle,
        headerShade,
        stripedRows,
        compact,
        cellAlign,
        highlightLastRow,
        footnote: footnote.trim(),
      };
    }

    const generated = buildGeneratedStructure({
      colsCount,
      rowsCount,
      stylePreset,
      headerMode,
    });

    return {
      title: title.trim(),
      stylePreset,
      span,
      widthPercent,
      columnWidths: [],
      headerRows: generated.headerRows,
      rows: generated.rows,
      bodyMerges: [],
      borderStyle,
      headerShade,
      stripedRows,
      compact,
      cellAlign,
      highlightLastRow,
      footnote: footnote.trim(),
    };
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onConfirm(buildTableStructure());
    onClose();
  };

  // Preview rendering helpers
  const previewColCount = getHeaderColCount(
    previewStructure.headerRows,
    previewStructure.rows
  );
  const lines = tableSeparators(initialData?.separators, previewStructure.headerRows.length, previewStructure.rows.length, previewColCount);
  const previewWidths = columnWidths(widths, previewColCount);
  const previewPadding = (col: number, span: number) => {
    const narrow = span === 1 && previewWidths[col] * widthPercent / 100 < 8;
    if (narrow) return visual.compact ? 'px-0 py-1' : 'px-0 py-1.5';
    return visual.compact ? 'px-1.5 py-1' : 'px-2 py-1.5';
  };
  const { placements: previewHeaderPlacements } = buildHeaderGrid(
    previewStructure.headerRows,
    previewColCount
  );
  const { anchorMap: previewAnchorMap, ownerMap: previewOwnerMap } = buildBodyGridMap(
    previewStructure.rows.length,
    previewColCount,
    previewStructure.bodyMerges
  );

  const previewTableBorderClass =
    visual.borders === 'booktabs'
      ? 'border-t-2 border-b-2 border-slate-950'
      : visual.borders === 'all'
        ? 'border border-slate-400'
        : visual.borders === 'horizontal'
          ? 'border-t border-b border-slate-300'
          : '';

  const previewCellBorderClass =
    visual.borders === 'all' ? 'border border-slate-300' : '';

  const previewHeaderRowBg = visual.headerShade === 'accent' ? 'text-white' : 'text-slate-950';
  const displayRows = previewStructure.rows.map((row, r) => row.map((val, c) =>
    val || (isEditing ? '—' : c === 0 ? `Item ${r + 1}` : ((r + 1) * 12 + c * 3.5).toFixed(1))
  ));
  const cellFormat = tableCellFormat(visual, displayRows, highlightLastRow);

  const activeDimsLabel = hoverDims
    ? `${hoverDims.r} × ${hoverDims.c}`
    : `${rowsCount} × ${colsCount}`;

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 backdrop-blur-[1px] p-4">
      <div className="bg-white border border-slate-200 rounded-lg shadow-xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50 shrink-0">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900">
              {isEditing ? 'Customize Table Design' : 'Insert Table'}
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Choose table dimensions, visual style, and preview changes in real time.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 p-1 rounded"
            data-tooltip="Close"
            data-shortcut={getShortcutLabel('escape')}
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col">
          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-y-auto lg:overflow-hidden">
            {/* Left Column: Controls */}
            <div className="lg:col-span-6 p-5 space-y-4 lg:overflow-y-auto border-b lg:border-b-0 lg:border-r border-slate-200">
              {/* Interactive Size Picker (Insert Mode) */}
              {!isEditing ? (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-slate-700">
                      Table Size
                    </label>
                    <span className="text-xs font-mono-tabular font-semibold text-blue-900">
                      {activeDimsLabel} (Rows × Columns)
                    </span>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-start gap-4">
                    {/* Interactive Visual Grid Picker */}
                    <div
                      onMouseLeave={() => setHoverDims(null)}
                      className="inline-grid gap-1 p-2 bg-slate-50 border border-slate-200 rounded-md shrink-0"
                      style={{
                        gridTemplateColumns: `repeat(${GRID_PICKER_COLS}, minmax(0, 1fr))`,
                      }}
                    >
                      {Array.from({ length: GRID_PICKER_ROWS }, (_, rIdx) =>
                        Array.from({ length: GRID_PICKER_COLS }, (__, cIdx) => {
                          const r = rIdx + 1;
                          const c = cIdx + 1;
                          const activeR = hoverDims ? hoverDims.r : rowsCount;
                          const activeC = hoverDims ? hoverDims.c : colsCount;
                          const isInside = r <= activeR && c <= activeC;
                          const isHovered = Boolean(hoverDims && r <= hoverDims.r && c <= hoverDims.c);
                          return (
                            <button
                              key={`${r}-${c}`}
                              type="button"
                              onMouseEnter={() => setHoverDims({ r, c })}
                              onClick={() => {
                                setRowsCount(r);
                                setColsCount(c);
                                setHoverDims(null);
                              }}
                              aria-label={`Select ${r} rows by ${c} columns`}
                              className={`w-4 h-4 rounded-[2px] border transition-colors ${
                                isHovered
                                  ? 'bg-blue-700 border-blue-800'
                                  : isInside
                                    ? 'bg-blue-100 border-blue-500'
                                    : 'bg-white border-slate-300 hover:border-blue-400'
                              }`}
                            />
                          );
                        })
                      )}
                    </div>

                    {/* Exact Numeric Inputs + Header Mode */}
                    <div className="flex-1 space-y-2.5">
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">
                            Body Rows
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={20}
                            value={rowsCount}
                            onChange={(e) =>
                              setRowsCount(
                                Math.max(1, Math.min(20, Number(e.target.value) || 1))
                              )
                            }
                            className="w-full px-2.5 py-1 text-xs border border-slate-200 rounded tabular-nums outline-none focus:border-blue-900"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">
                            Columns
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={12}
                            value={colsCount}
                            onChange={(e) =>
                              setColsCount(
                                Math.max(1, Math.min(12, Number(e.target.value) || 1))
                              )
                            }
                            className="w-full px-2.5 py-1 text-xs border border-slate-200 rounded tabular-nums outline-none focus:border-blue-900"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Header Layout
                        </label>
                        <div className="grid grid-cols-3 gap-1">
                          {(
                            [
                              { id: 'single', label: '1 Row' },
                              { id: 'grouped', label: '2-Tier' },
                              { id: 'none', label: 'None' },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setHeaderMode(opt.id)}
                              className={`py-1 px-1.5 text-[11px] font-medium rounded border whitespace-nowrap ${
                                headerMode === opt.id
                                  ? 'bg-blue-900 text-white border-blue-900'
                                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between px-3 py-2 rounded-md bg-slate-50 border border-slate-200 text-xs text-slate-600">
                  <span>
                    Current grid:{' '}
                    <strong className="font-mono-tabular text-slate-900">
                      {previewStructure.rows.length} × {previewColCount}
                    </strong>
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Drag cells directly in the table to merge
                  </span>
                </div>
              )}

              {/* Style Presets */}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Table Style Preset
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(Object.keys(STYLE_HINTS) as TableStylePreset[]).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      aria-pressed={stylePreset === preset}
                      onClick={() => handleSelectPreset(preset)}
                      className={`flex items-center gap-2 text-left p-2 rounded-md border transition-colors ${
                        stylePreset === preset
                          ? 'border-blue-900 bg-blue-50/70 ring-1 ring-blue-900'
                          : 'border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <StyleSample preset={preset} />
                      <span>
                        <span className="block text-xs font-semibold text-slate-900">{TABLE_STYLE_LABELS[preset]}</span>
                        <span className="block text-[11px] text-slate-600 leading-snug">{STYLE_HINTS[preset]}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Design Customizations */}
              <div className="space-y-3 pt-1 border-t border-slate-100">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Borders &amp; Rules
                    </label>
                    <select
                      value={borderStyle}
                      onChange={(e) =>
                        setBorderStyle(e.target.value as TableBorderStyle)
                      }
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded bg-white outline-none focus:border-blue-900"
                    >
                      <option value="default">Preset Default</option>
                      <option value="booktabs">Three-Line (Booktabs)</option>
                      <option value="all">Full Grid (All Borders)</option>
                      <option value="horizontal">Horizontal Lines Only</option>
                      <option value="none">Borderless (Minimal)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Header Shading
                    </label>
                    <select
                      value={headerShade}
                      onChange={(e) =>
                        setHeaderShade(e.target.value as TableHeaderShade)
                      }
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded bg-white outline-none focus:border-blue-900"
                    >
                      <option value="default">Preset Default</option>
                      <option value="none">No Fill (Transparent)</option>
                      <option value="subtle">Soft Gray (#F2F4F8)</option>
                      <option value="accent">Deep Navy Accent</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Cell Text Alignment
                    </label>
                    <div className="grid grid-cols-4 gap-1">
                      {(
                        [
                          { id: 'auto', label: 'Auto' },
                          { id: 'left', label: 'Left' },
                          { id: 'center', label: 'Center' },
                          { id: 'right', label: 'Right' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setCellAlign(opt.id)}
                          className={`py-1 px-1 text-[11px] font-medium rounded border ${
                            cellAlign === opt.id
                              ? 'bg-blue-900 text-white border-blue-900'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Width Span
                    </label>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSpan('column')}
                        className={`py-1 px-2 text-[11px] font-medium rounded border ${
                          span === 'column'
                            ? 'bg-blue-900 text-white border-blue-900'
                            : 'bg-white text-slate-700 border-slate-200'
                        }`}
                      >
                        1-Column
                      </button>
                      <button
                        type="button"
                        onClick={() => setSpan('full')}
                        className={`py-1 px-2 text-[11px] font-medium rounded border ${
                          span === 'full'
                            ? 'bg-blue-900 text-white border-blue-900'
                            : 'bg-white text-slate-700 border-slate-200'
                        }`}
                      >
                        Full-Width
                      </button>
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="flex justify-between text-xs font-medium text-slate-700" htmlFor="table-width">
                    Table width <span className="tabular-nums text-blue-900">{widthPercent}% of {span==='column'&&templateId==='ieee'?'column':'text area'}</span>
                  </label>
                  <input id="table-width" aria-label="Table width" type="range" min="50" max="100"
                    value={widthPercent} onChange={e=>setWidthPercent(e.target.valueAsNumber)}
                    className="w-full accent-blue-900" />
                  {isEditing && previewColCount > 1 && <button type="button" className="text-xs font-semibold text-blue-900 hover:underline"
                    onClick={()=>setWidths([])}>Make columns equal</button>}
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-0.5">
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={visual.stripedRows}
                      onChange={(e) => setStripedRows(e.target.checked)}
                      className="rounded border-slate-300 text-blue-900"
                    />
                    Striped rows
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={compact}
                      onChange={(e) => setCompact(e.target.checked)}
                      className="rounded border-slate-300 text-blue-900"
                    />
                    Compact density
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={highlightLastRow}
                      onChange={(e) => setHighlightLastRow(e.target.checked)}
                      className="rounded border-slate-300 text-blue-900"
                    />
                    Highlight bottom row
                  </label>
                </div>
              </div>

              {/* Title & Footnote */}
              <div className="space-y-2.5 pt-1 border-t border-slate-100">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Table Title / Caption (optional · numbered as{' '}
                    <span className="font-semibold">{formattedNum}</span>)
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g., Summary Comparison, Budget Breakdown, or Experimental Results"
                    className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-md outline-none focus:border-blue-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Table Footnote (optional)
                  </label>
                  <input
                    type="text"
                    value={footnote}
                    onChange={(e) => setFootnote(e.target.value)}
                    placeholder="e.g., Note: Values represent mean ± SD across 5 runs."
                    className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-md outline-none focus:border-blue-900"
                  />
                </div>
              </div>
            </div>

            {/* Right Column: Live Paper Preview */}
            <div className="lg:col-span-6 bg-slate-100 p-5 flex flex-col lg:overflow-y-auto">
              <div className="flex items-center justify-between mb-2.5">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                  <Eye className="w-3.5 h-3.5 text-blue-900" />
                  Live Table Preview
                </div>
                <span className="text-[11px] font-mono-tabular text-slate-500">
                  {previewStructure.rows.length} rows · {previewColCount} cols ·{' '}
                  {span === 'full' ? 'Full-Width' : '1-Column'}
                </span>
              </div>

              <div className="flex-1 bg-white border border-slate-200 rounded-md shadow-xs p-5 flex flex-col justify-center">
                <div
                  className={`mb-2 leading-tight text-slate-950 ${
                    templateId === 'ieee'
                      ? 'text-center text-[10px]'
                      : 'text-left text-xs'
                  }`}
                  style={{
                    fontFamily: '"Times New Roman", "Source Serif 4", Georgia, serif',
                  }}
                >
                  <div
                    className={
                      templateId === 'ieee'
                        ? 'uppercase tracking-wide font-semibold'
                        : 'font-bold'
                    }
                  >
                    {formattedNum}
                  </div>
                  {title.trim() ? (
                    <div
                      className={
                        templateId === 'ieee' ? 'text-center' : 'text-left italic'
                      }
                      style={
                        templateId === 'ieee'
                          ? { fontVariant: 'small-caps' }
                          : undefined
                      }
                    >
                      {title.trim()}
                    </div>
                  ) : null}
                </div>

                <div className="mx-auto" style={{width:widthPercent+'%'}}>
                  <table
                    className={`academic-grid w-full border-collapse text-[11px] leading-snug text-slate-900 ${previewTableBorderClass}`}
                    style={{
                      fontFamily: '"Times New Roman", "Source Serif 4", Georgia, serif',
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    <colgroup>{previewWidths.map((width,i)=><col key={i} style={{width:width+'%'}} />)}</colgroup>
                    {previewHeaderPlacements.length > 0 && (
                      <thead>
                        {previewHeaderPlacements.map((hRow, rIdx) => {
                          const isLastHeader =
                            rIdx === previewHeaderPlacements.length - 1;
                          const rowBorder =
                            visual.borders === 'all'
                              ? 'border-b border-slate-400'
                              : visual.borders === 'booktabs'
                                ? isLastHeader
                                  ? 'border-b border-slate-950'
                                  : 'border-b border-slate-300'
                                : visual.borders === 'horizontal'
                                  ? 'border-b border-slate-400'
                                  : 'border-b border-slate-200';
                          return (
                            <tr
                              key={rIdx}
                              className={`${previewHeaderRowBg} ${rowBorder}`}
                              style={{ backgroundColor: visual.headerFill }}
                            >
                              {hRow.map((p, idx) => {
                                const alignClass =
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
                                            : (stylePreset === 'booktabs' ||
                                                  stylePreset === 'grouped-ablation') &&
                                                previewHeaderPlacements.length === 1
                                              ? 'text-right'
                                              : 'text-center';
                                return (
                                  <th
                                    key={idx}
                                    style={lines.css(p.gridRow-previewStructure.headerRows.length,p.gridCol,p.rowSpan,p.colSpan)}
                                    colSpan={p.colSpan}
                                    rowSpan={p.rowSpan}
                                    className={`${
                                      previewPadding(p.gridCol,p.colSpan)
                                    } font-bold ${previewCellBorderClass} ${
                                      p.colSpan > 1 && visual.borders === 'booktabs'
                                        ? 'border-b border-slate-400'
                                        : ''
                                    } ${alignClass}`}
                                  >
                                    {p.cell.text || `Col ${p.gridCol + 1}`}
                                  </th>
                                );
                              })}
                            </tr>
                          );
                        })}
                      </thead>
                    )}
                    <tbody>
                      {previewStructure.rows.map((row, rIdx) => {
                        const isLast = rIdx === previewStructure.rows.length - 1;
                        const isHighlighted = highlightLastRow && isLast;
                        const rowBorderClass =
                          visual.borders === 'all'
                            ? 'border-b border-slate-300'
                            : visual.borders === 'horizontal' && !isLast
                              ? 'border-b border-slate-200'
                              : '';
                        const rowBgClass = isHighlighted ? 'border-t border-slate-300' : '';

                        return (
                          <tr key={rIdx} className={`${rowBgClass} ${rowBorderClass}`}>
                            {row.map((val, cIdx) => {
                              const owner = previewOwnerMap.get(`${rIdx},${cIdx}`);
                              const anchor = previewAnchorMap.get(`${rIdx},${cIdx}`);
                              if (owner && !anchor) {
                                return null;
                              }

                              const displayVal = displayRows[rIdx][cIdx];

                              const isStatusSymbol =
                                val.trim() === '✓' ||
                                val.trim() === '✗' ||
                                val.trim() === '~';
                              const numeric = cIdx > 0 && isNumericCellValue(displayVal);
                              const alignClass =
                                anchor && anchor.colSpan > 1 && visual.cellAlign === 'auto'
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
                                            : stylePreset === 'booktabs' ||
                                                stylePreset === 'grouped-ablation' ||
                                                numeric
                                              ? 'text-right'
                                              : 'text-left';

                              return (
                                <td
                                  key={cIdx}
                                  style={{...cellFormat(rIdx,cIdx),...lines.css(rIdx,cIdx,anchor?.rowSpan,anchor?.colSpan)}}
                                  colSpan={anchor?.colSpan || 1}
                                  rowSpan={anchor?.rowSpan || 1}
                                  className={`${
                                    previewPadding(cIdx,anchor?.colSpan || 1)
                                  } ${previewCellBorderClass} ${alignClass} ${
                                    !val && !isEditing ? 'text-slate-600' : 'text-slate-800'
                                  }`}
                                >
                                  {displayVal}
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {footnote.trim() && (
                  <div
                    className="mt-1.5 text-[10px] text-slate-600 italic"
                    style={{
                      fontFamily: '"Times New Roman", "Source Serif 4", Georgia, serif',
                    }}
                  >
                    {footnote.trim()}
                  </div>
                )}
              </div>

              <p className="mt-2.5 text-[11px] text-slate-500 leading-relaxed">
                Drag a column divider on the paper to resize it. Text wraps automatically.
                Drag across cells or use Shift+Click to select cells for merging.
              </p>
            </div>
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-slate-200 bg-slate-50 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded border border-slate-200 bg-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-900 hover:bg-blue-800 rounded shadow-2xs"
            >
              <TableIcon className="w-3.5 h-3.5" />
              {isEditing ? 'Apply Table Design' : 'Insert Table'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
