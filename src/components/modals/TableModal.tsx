import React, { useEffect, useState } from 'react';
import { X, Table as TableIcon } from 'lucide-react';
import {
  AcademicTableData,
  TableHeaderCell,
  TableSpanMode,
  TableStylePreset,
  TemplateId,
} from '../../types/paper';
import { toRoman } from '../../utils/academicHelpers';

interface TableModalProps {
  isOpen: boolean;
  templateId: TemplateId;
  nextTableNumber: number;
  initialData?: Partial<AcademicTableData>;
  isEditing?: boolean;
  onClose: () => void;
  onConfirm: (data: Omit<AcademicTableData, 'id'>) => void;
}

const STYLE_PRESETS: Array<{
  id: TableStylePreset;
  name: string;
  subtitle: string;
}> = [
  {
    id: 'booktabs',
    name: 'Booktabs / Three-Line Scientific',
    subtitle: '2px top/bottom rules, 1px header rule, zero vertical gridlines, numeric right-align.',
  },
  {
    id: 'gap-matrix',
    name: 'Literature Comparison / Gap Matrix',
    subtitle: 'Compact Related Work matrix with clickable ✓ / ✗ cells and highlighted proposed row.',
  },
  {
    id: 'grouped-ablation',
    name: 'Grouped Statistical / Ablation',
    subtitle: 'Two-tier merged column headers (e.g., Condition A spanning Mean & SD).',
  },
  {
    id: 'full-grid',
    name: 'Full-Grid Architecture / Pipeline',
    subtitle: 'Crisp 1px cell borders with light-gray (#f2f2f2) shaded header row.',
  },
];

export const TableModal: React.FC<TableModalProps> = ({
  isOpen,
  templateId,
  nextTableNumber,
  initialData,
  isEditing = false,
  onClose,
  onConfirm,
}) => {
  const [title, setTitle] = useState(
    initialData?.title || 'Experimental Evaluation Summary'
  );
  const [stylePreset, setStylePreset] = useState<TableStylePreset>(
    initialData?.stylePreset || 'booktabs'
  );
  const [span, setSpan] = useState<TableSpanMode>(
    initialData?.span || 'column'
  );
  const [rowsCount, setRowsCount] = useState(initialData?.rows?.length || 4);
  const [colsCount, setColsCount] = useState(
    initialData?.rows?.[0]?.length || 4
  );
  const [highlightLastRow, setHighlightLastRow] = useState(
    initialData?.highlightLastRow ?? false
  );
  const [footnote, setFootnote] = useState(initialData?.footnote || '');

  useEffect(() => {
    if (isOpen) {
      setTitle(initialData?.title || 'Experimental Evaluation Summary');
      setStylePreset(initialData?.stylePreset || 'booktabs');
      setSpan(initialData?.span || 'column');
      setRowsCount(initialData?.rows?.length || 4);
      setColsCount(initialData?.rows?.[0]?.length || 4);
      setHighlightLastRow(
        initialData?.highlightLastRow ??
          initialData?.stylePreset === 'gap-matrix'
      );
      setFootnote(initialData?.footnote || '');
    }
  }, [isOpen, initialData]);

  if (!isOpen) return null;

  const formattedNum =
    templateId === 'ieee'
      ? `TABLE ${toRoman(nextTableNumber)}.`
      : `Table ${nextTableNumber}.`;

  const buildTableStructure = (): Omit<AcademicTableData, 'id'> => {
    // If editing existing table and only updating title/style/span/footnote, preserve existing cells!
    if (isEditing && initialData?.headerRows && initialData?.rows) {
      return {
        title: title.trim() || 'Untitled Table',
        stylePreset,
        span,
        headerRows: initialData.headerRows,
        rows: initialData.rows,
        highlightLastRow,
        footnote: footnote.trim(),
      };
    }

    const cols = Math.max(2, Math.min(8, colsCount));
    const rCount = Math.max(1, Math.min(12, rowsCount));

    let headerRows: TableHeaderCell[][];
    let bodyRows: string[][];

    if (stylePreset === 'grouped-ablation') {
      const safeCols = cols < 3 ? 3 : cols;
      const topRow: TableHeaderCell[] = [{ text: 'Table Head', rowSpan: 2 }];
      const subRow: TableHeaderCell[] = [];
      let idx = 1;
      let grp = 1;
      while (idx < safeCols) {
        if (idx + 1 < safeCols) {
          topRow.push({
            text: grp === 1 ? 'Table Column Head' : `Column Group ${grp}`,
            colSpan: 2,
          });
          subRow.push({ text: 'Subhead' }, { text: 'Subhead' });
          idx += 2;
          grp += 1;
        } else {
          topRow.push({ text: 'Subhead', rowSpan: 2 });
          idx += 1;
        }
      }
      headerRows = [topRow, subRow];
      bodyRows = Array.from({ length: rCount }, () =>
        Array.from({ length: safeCols }, () => '')
      );
    } else if (stylePreset === 'gap-matrix') {
      const headers = Array.from({ length: cols }, (_, c) => ({
        text: c === 0 ? 'Study / Method' : `Criterion ${c}`,
      }));
      headerRows = [headers];
      bodyRows = Array.from({ length: rCount }, (_, r) =>
        Array.from({ length: cols }, (__, c) => {
          if (c === 0) {
            return r === rCount - 1 ? 'Proposed' : `Study ${r + 1}`;
          }
          return '✗';
        })
      );
    } else if (stylePreset === 'full-grid') {
      const headers = Array.from({ length: cols }, (_, c) => ({
        text: c === 0 ? 'Table Head' : `Column Head ${c}`,
      }));
      headerRows = [headers];
      bodyRows = Array.from({ length: rCount }, () =>
        Array.from({ length: cols }, () => '')
      );
    } else {
      // Booktabs
      const headers = Array.from({ length: cols }, (_, c) => ({
        text: c === 0 ? 'Table Head' : `Column ${c}`,
      }));
      headerRows = [headers];
      bodyRows = Array.from({ length: rCount }, () =>
        Array.from({ length: cols }, () => '')
      );
    }

    return {
      title: title.trim() || 'Experimental Results Summary',
      stylePreset,
      span,
      headerRows,
      rows: bodyRows,
      highlightLastRow:
        stylePreset === 'gap-matrix' ? true : highlightLastRow,
      footnote: footnote.trim(),
    };
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onConfirm(buildTableStructure());
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 backdrop-blur-[1px] p-4">
      <div className="bg-white border border-slate-200 rounded-lg shadow-xl w-full max-w-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50">
          <h2 className="font-display text-sm font-semibold text-slate-900">
            {isEditing ? 'Edit Research Table Settings' : 'Insert Academic Research Table'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 p-1 rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Table Title */}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Table Title (auto-numbered above table as{' '}
              <span className="font-semibold">{formattedNum}</span>)
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Ablation Study Across Hyperparameter Configurations"
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-md outline-none focus:border-blue-900"
            />
          </div>

          {/* 4 Research Table Styles */}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Research Table Style Preset
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              {STYLE_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setStylePreset(preset.id);
                    if (preset.id === 'gap-matrix') setHighlightLastRow(true);
                  }}
                  className={`text-left p-2.5 rounded-md border transition-colors ${
                    stylePreset === preset.id
                      ? 'border-blue-900 bg-blue-50/60 ring-1 ring-blue-900'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="text-xs font-semibold text-slate-900">
                    {preset.name}
                  </div>
                  <div className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                    {preset.subtitle}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Rows, Columns, and Span */}
          <div className="grid grid-cols-3 gap-3">
            {!isEditing && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Body Rows
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={rowsCount}
                    onChange={(e) => setRowsCount(Number(e.target.value))}
                    className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-md tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Columns
                  </label>
                  <input
                    type="number"
                    min={2}
                    max={8}
                    value={colsCount}
                    onChange={(e) => setColsCount(Number(e.target.value))}
                    className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-md tabular-nums"
                  />
                </div>
              </>
            )}
            <div className={isEditing ? 'col-span-3' : ''}>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Column Span
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setSpan('column')}
                  className={`py-1.5 px-2 text-xs font-medium rounded border ${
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
                  className={`py-1.5 px-2 text-xs font-medium rounded border ${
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

          {/* Highlight bottom row & Footnote */}
          <div className="space-y-2.5">
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={highlightLastRow}
                onChange={(e) => setHighlightLastRow(e.target.checked)}
                className="rounded border-slate-300 text-blue-900"
              />
              Highlight bottom row as proposed method / best score
            </label>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Superscript Table Footnote (optional)
              </label>
              <input
                type="text"
                value={footnote}
                onChange={(e) => setFootnote(e.target.value)}
                placeholder="e.g., a Bold values indicate statistically significant improvements (p < 0.01)."
                className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-md outline-none focus:border-blue-900"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded border border-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-900 hover:bg-blue-800 rounded"
            >
              <TableIcon className="w-3.5 h-3.5" />
              {isEditing ? 'Update Table' : 'Insert Table'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
