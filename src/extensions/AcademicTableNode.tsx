import { mergeAttributes, Node } from '@tiptap/core';
import { NodeSelection, TextSelection } from '@tiptap/pm/state';
import { NodeViewWrapper, NodeViewProps, ReactNodeViewRenderer } from '@tiptap/react';
import React, { useMemo } from 'react';
import {
  Plus,
  Minus,
  Columns2,
  Maximize2,
  Merge,
  Trash2,
  Edit3,
} from 'lucide-react';
import { usePaperEditorContext } from '../context/PaperContext';
import {
  TableHeaderCell,
  TableSpanMode,
  TableStylePreset,
} from '../types/paper';
import { toRoman } from '../utils/academicHelpers';

const STYLE_LABELS: Record<TableStylePreset, string> = {
  booktabs: 'Booktabs (3-Line)',
  'gap-matrix': 'Gap Matrix',
  'grouped-ablation': 'Grouped Ablation',
  'full-grid': 'Full-Grid',
};

function isNumericCell(val: string): boolean {
  const cleaned = val.trim();
  if (!cleaned) return false;
  return /^[+-]?[\d.,]+(\s*[±]\s*[\d.,]+)?%?$/.test(cleaned);
}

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
  } = usePaperEditorContext();

  const pos = typeof getPos === 'function' ? getPos() : 0;
  const blockKey = `table-${typeof pos === 'number' ? pos : String(node.attrs.id || '')}`;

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

  const title = String(node.attrs.title || '');
  const stylePreset = (node.attrs.stylePreset || 'booktabs') as TableStylePreset;
  const span = (node.attrs.span || 'column') as TableSpanMode;
  const headerRows = (node.attrs.headerRows || [
    [{ text: 'Column 1' }, { text: 'Column 2' }, { text: 'Column 3' }],
  ]) as TableHeaderCell[][];
  const rows = (node.attrs.rows || [
    ['', '', ''],
    ['', '', ''],
  ]) as string[][];
  const highlightLastRow = Boolean(node.attrs.highlightLastRow);
  const footnote = String(node.attrs.footnote || '');

  // Compute dynamic table number
  const tableNumber = useMemo(() => {
    let count = 0;
    let found = 1;
    editor.state.doc.descendants((n, nPos) => {
      if (n.type.name === 'academicTable') {
        count += 1;
        if (nPos === pos) {
          found = count;
        }
      }
    });
    return found;
  }, [editor.state.doc, pos]);

  const leafColCount = rows[0]?.length || headerRows[headerRows.length - 1]?.length || 3;

  const updateHeaderCell = (rIdx: number, cIdx: number, text: string) => {
    const next = headerRows.map((row, r) =>
      r === rIdx ? row.map((cell, c) => (c === cIdx ? { ...cell, text } : cell)) : row
    );
    updateAttributes({ headerRows: next });
  };

  const updateBodyCell = (rIdx: number, cIdx: number, text: string) => {
    const next = rows.map((row, r) =>
      r === rIdx ? row.map((cell, c) => (c === cIdx ? text : cell)) : row
    );
    updateAttributes({ rows: next });
  };

  const addRow = () => {
    const newRow: string[] = Array.from({ length: leafColCount }, () =>
      stylePreset === 'gap-matrix' ? '✗' : ''
    );
    updateAttributes({ rows: [...rows, newRow] });
  };

  const removeRow = () => {
    if (rows.length <= 1) return;
    updateAttributes({ rows: rows.slice(0, -1) });
  };

  const addColumn = () => {
    const nextHeaders = headerRows.map((row, rIdx) => {
      if (headerRows.length > 1 && rIdx === 0) {
        return [...row, { text: `Col ${leafColCount + 1}`, rowSpan: 2 }];
      }
      return [...row, { text: `Subhead` }];
    });
    const nextRows = rows.map((row) => [
      ...row,
      stylePreset === 'gap-matrix' ? '✗' : '',
    ]);
    updateAttributes({ headerRows: nextHeaders, rows: nextRows });
  };

  const removeColumn = () => {
    if (leafColCount <= 2) return;
    const nextHeaders =
      headerRows.length > 1
        ? [
            headerRows[0].map((c) => c),
            headerRows[headerRows.length - 1].slice(0, -1),
          ]
        : [headerRows[0].slice(0, -1)];
    const safeHeaders =
      headerRows.length > 1
        ? [
            Array.from({ length: leafColCount - 1 }, (_, i) => ({
              text: headerRows[headerRows.length - 1][i]?.text || `Col ${i + 1}`,
            })),
          ]
        : nextHeaders;
    const nextRows = rows.map((row) => row.slice(0, -1));
    updateAttributes({ headerRows: safeHeaders, rows: nextRows });
  };

  const toggleGroupedHeaderMerge = () => {
    if (headerRows.length > 1) {
      const flatCols = Array.from({ length: leafColCount }, (_, i) => ({
        text: headerRows[headerRows.length - 1][i]?.text || `Column ${i + 1}`,
      }));
      updateAttributes({ headerRows: [flatCols] });
      return;
    }

    const oldRow = headerRows[0];
    const topRow: TableHeaderCell[] = [{ text: oldRow[0]?.text || 'Table Head', rowSpan: 2 }];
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
      headerRows: [topRow, subRow],
      stylePreset: stylePreset === 'booktabs' ? 'grouped-ablation' : stylePreset,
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

  const isFullSpan = span === 'full';
  const showToolbar =
    !isViewMode &&
    (selectedBlockId === blockKey ||
      (selected && (!selectedBlockId || selectedBlockId === blockKey)));

  const isBooktabsOrGrouped =
    stylePreset === 'booktabs' || stylePreset === 'grouped-ablation';
  const isFullGrid = stylePreset === 'full-grid';
  const isGapMatrix = stylePreset === 'gap-matrix';

  return (
    <NodeViewWrapper
      className={`my-3 break-inside-avoid relative ${isFullSpan ? 'span-all' : ''}`}
      contentEditable={false}
    >
      <div
        className={`relative p-1.5 rounded transition-colors ${
          showToolbar ? 'ring-1 ring-blue-900/60 bg-blue-50/20' : ''
        }`}
        onMouseDownCapture={() => selectThisTableOnly()}
        onFocusCapture={() => selectThisTableOnly()}
        onKeyDown={(e) => e.stopPropagation()}
      >
        {/* Floating Table Toolbar */}
        {showToolbar && (
          <div className="no-print absolute -top-9 left-0 right-0 z-20 flex flex-wrap items-center justify-center">
            <div className="flex items-center gap-1 bg-slate-900 text-white px-2 py-1 rounded-md shadow-lg text-[11px] font-sans whitespace-nowrap">
              <button
                type="button"
                onClick={addRow}
                className="px-1.5 py-0.5 rounded hover:bg-slate-700 inline-flex items-center gap-0.5"
                title="Add Row"
              >
                <Plus className="w-3 h-3" /> Row
              </button>
              <button
                type="button"
                onClick={removeRow}
                disabled={rows.length <= 1}
                className="px-1.5 py-0.5 rounded hover:bg-slate-700 disabled:opacity-40 inline-flex items-center gap-0.5"
                title="Delete Last Row"
              >
                <Minus className="w-3 h-3" /> Row
              </button>
              <span className="w-px h-3.5 bg-slate-700" />
              <button
                type="button"
                onClick={addColumn}
                className="px-1.5 py-0.5 rounded hover:bg-slate-700 inline-flex items-center gap-0.5"
                title="Add Column"
              >
                <Plus className="w-3 h-3" /> Col
              </button>
              <button
                type="button"
                onClick={removeColumn}
                disabled={leafColCount <= 2}
                className="px-1.5 py-0.5 rounded hover:bg-slate-700 disabled:opacity-40 inline-flex items-center gap-0.5"
                title="Delete Last Column"
              >
                <Minus className="w-3 h-3" /> Col
              </button>
              <span className="w-px h-3.5 bg-slate-700" />
              <button
                type="button"
                onClick={toggleGroupedHeaderMerge}
                className={`px-1.5 py-0.5 rounded inline-flex items-center gap-1 ${
                  headerRows.length > 1 ? 'bg-blue-600' : 'hover:bg-slate-700'
                }`}
                title="Toggle 2-Tier Merged Header Cells"
              >
                <Merge className="w-3 h-3" /> Merge Headers
              </button>
              <select
                value={stylePreset}
                onChange={(e) =>
                  updateAttributes({
                    stylePreset: e.target.value as TableStylePreset,
                  })
                }
                className="bg-slate-800 text-white text-[11px] px-1.5 py-0.5 rounded border border-slate-700 outline-none"
                title="Switch Table Research Style"
              >
                {(Object.keys(STYLE_LABELS) as TableStylePreset[]).map((key) => (
                  <option key={key} value={key}>
                    {STYLE_LABELS[key]}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() =>
                  updateAttributes({
                    span: span === 'full' ? 'column' : 'full',
                  })
                }
                className={`px-1.5 py-0.5 rounded inline-flex items-center gap-1 ${
                  span === 'full' ? 'bg-blue-600' : 'hover:bg-slate-700'
                }`}
                title="Toggle 1-Column vs Full-Width Span"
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
                  const pos = typeof getPos === 'function' ? getPos() : 0;
                  if (typeof pos === 'number') {
                    onEditTable(pos, { ...node.attrs });
                  }
                }}
                className="px-1.5 py-0.5 rounded hover:bg-slate-700 inline-flex items-center gap-1"
                title="Edit Title & Footnote"
              >
                <Edit3 className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => deleteNode()}
                className="px-1.5 py-0.5 rounded hover:bg-red-600 text-red-300 hover:text-white inline-flex items-center"
                title="Delete Table"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          </div>
        )}

        {/* Academic Table Title ABOVE the table */}
        <div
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
                  templateId === 'ieee' ? 'text-center text-[8pt]' : 'text-left italic'
                }
                style={
                  templateId === 'ieee' ? { fontVariant: 'small-caps' } : undefined
                }
              >
                {title}
              </div>
            ) : null
          ) : (
            <input
              type="text"
              value={title}
              onChange={(e) => updateAttributes({ title: e.target.value })}
              placeholder="Enter table title..."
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
        <div className="overflow-x-auto">
          <table
            className={`w-full border-collapse text-[8pt] leading-snug text-slate-900 ${
              isBooktabsOrGrouped
                ? 'border-t-2 border-b-2 border-slate-950'
                : isFullGrid
                  ? 'border border-slate-400'
                  : 'border-t-2 border-b-2 border-slate-800'
            }`}
            style={{
              fontFamily: '"Times New Roman", "Source Serif 4", Georgia, serif',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            <thead>
              {headerRows.map((hRow, rIdx) => {
                const isLastHeaderRow = rIdx === headerRows.length - 1;
                return (
                  <tr
                    key={rIdx}
                    className={`${
                      isFullGrid
                        ? 'bg-[#f2f2f2] border-b border-slate-400'
                        : isGapMatrix
                          ? 'bg-slate-100/90 border-b border-slate-400'
                          : isLastHeaderRow
                            ? 'border-b border-slate-950'
                            : 'border-b border-slate-300'
                    }`}
                  >
                    {hRow.map((cell, cIdx) => (
                      <th
                        key={cIdx}
                        colSpan={cell.colSpan || 1}
                        rowSpan={cell.rowSpan || 1}
                        className={`px-1.5 py-1 font-bold text-slate-950 ${
                          isFullGrid || isGapMatrix ? 'border border-slate-300' : ''
                        } ${
                          cell.colSpan && cell.colSpan > 1
                            ? 'text-center border-b border-slate-400'
                            : cIdx === 0
                              ? 'text-left'
                              : isBooktabsOrGrouped && headerRows.length === 1
                                ? 'text-right'
                                : 'text-center'
                        }`}
                      >
                        {isViewMode ? (
                          <span>{cell.text}</span>
                        ) : (
                          <input
                            type="text"
                            value={cell.text}
                            onChange={(e) =>
                              updateHeaderCell(rIdx, cIdx, e.target.value)
                            }
                            className={`w-full bg-transparent outline-none focus:bg-blue-50/70 rounded px-0.5 font-bold ${
                              cell.colSpan && cell.colSpan > 1
                                ? 'text-center'
                                : cIdx === 0
                                  ? 'text-left'
                                  : isBooktabsOrGrouped && headerRows.length === 1
                                    ? 'text-right'
                                    : 'text-center'
                            }`}
                          />
                        )}
                      </th>
                    ))}
                  </tr>
                );
              })}
            </thead>
            <tbody>
              {rows.map((row, rIdx) => {
                const isHighlightedProposed =
                  highlightLastRow && rIdx === rows.length - 1;
                return (
                  <tr
                    key={rIdx}
                    className={`${
                      isHighlightedProposed
                        ? 'bg-blue-50/70 font-bold border-t border-slate-400'
                        : isGapMatrix && rIdx % 2 === 1
                          ? 'bg-slate-50/60'
                          : ''
                    } ${
                      isFullGrid || isGapMatrix ? 'border-b border-slate-300' : ''
                    }`}
                  >
                    {row.map((val, cIdx) => {
                      const numeric = cIdx > 0 && isNumericCell(val);
                      const isStatusSymbol =
                        isGapMatrix &&
                        cIdx > 0 &&
                        (val.trim() === '✓' || val.trim() === '✗' || val.trim() === '~');

                      return (
                        <td
                          key={cIdx}
                          className={`px-1.5 py-1 ${
                            isFullGrid || isGapMatrix
                              ? 'border border-slate-300'
                              : ''
                          } ${
                            cIdx === 0
                              ? 'text-left'
                              : isStatusSymbol
                                ? 'text-center'
                                : isBooktabsOrGrouped || numeric
                                  ? 'text-right'
                                  : 'text-left'
                          }`}
                        >
                          {isViewMode ? (
                            <span
                              className={`block min-h-[18px] ${
                                isHighlightedProposed ? 'font-bold' : ''
                              }`}
                            >
                              {val}
                            </span>
                          ) : isStatusSymbol ? (
                            <button
                              type="button"
                              onClick={() =>
                                handleCellToggleSymbol(rIdx, cIdx, val)
                              }
                              title="Click to toggle ✓ / ✗ / ~"
                              className={`w-full text-center font-sans font-bold text-[9pt] rounded hover:bg-slate-200/70 transition-colors py-0.5 ${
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
                            <input
                              type="text"
                              value={val}
                              onChange={(e) =>
                                updateBodyCell(rIdx, cIdx, e.target.value)
                              }
                              placeholder="—"
                              className={`w-full min-h-[18px] bg-transparent outline-none focus:bg-blue-50/70 rounded px-0.5 placeholder:text-slate-300 ${
                                isHighlightedProposed ? 'font-bold' : ''
                              } ${
                                cIdx === 0
                                  ? 'text-left'
                                  : isBooktabsOrGrouped || numeric
                                    ? 'text-right'
                                    : 'text-left'
                              }`}
                            />
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Optional Superscript Footnote below bottom rule */}
        {(footnote || showToolbar) && (
          <div
            className="mt-1 text-[7.5pt] text-slate-600 italic"
            style={{ fontFamily: '"Times New Roman", "Source Serif 4", Georgia, serif' }}
          >
            {isViewMode ? (
              <span>{footnote}</span>
            ) : (
              <input
                type="text"
                value={footnote}
                onChange={(e) => updateAttributes({ footnote: e.target.value })}
                placeholder="Optional table footnote (e.g., a Statistical significance p < 0.01)..."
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
      title: { default: 'Table Title' },
      stylePreset: { default: 'booktabs' },
      span: { default: 'column' },
      headerRows: {
        default: [
          [{ text: 'Table Head' }, { text: 'Column Head' }, { text: 'Column Head' }],
        ],
      },
      rows: {
        default: [
          ['', '', ''],
          ['', '', ''],
        ],
      },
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
