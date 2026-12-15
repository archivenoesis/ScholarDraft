import {
  AcademicTableData,
  TableBorderStyle,
  TableCellAlign,
  TableHeaderCell,
  TableHeaderShade,
  TableMergeRegion,
  TableStylePreset,
} from '../types/paper';

export interface TableCellRange {
  startRow: number;
  startCol: number;
  endRow: number;
  endCol: number;
}

// Store proportions so a table can move between columns, pages and zoom levels.
export function tableWidth(value?: number) {
  return Number.isFinite(value) ? Math.min(100, Math.max(50, Math.round(value!))) : 100;
}

export const minimumColumnWidth = (count: number) => Math.min(8, 90 / count);

export function columnWidths(saved: number[] | undefined, count: number) {
  const widths = Array.from({ length: count }, (_, i) => {
    const value = saved?.[i];
    return Number.isFinite(value) && value! > 0 ? value! : 100 / count;
  });
  const sum = widths.reduce((a, b) => a + b, 0);
  const normalized = widths.map(width => 100 * width / sum);
  // Inserting a column can shrink an already narrow neighbour. Redistribute
  // the excess over the minimum, keeping the full grid at 100 percent.
  const min = minimumColumnWidth(count);
  if (normalized.every(w => w >= min)) return normalized;
  const excess = normalized.map(w => Math.max(0, w - min));
  const scale = (100 - min * count) / excess.reduce((a, b) => a + b, 0);
  return excess.map(w => min + w * scale);
}

export function moveDivider(widths: number[], index: number, delta: number) {
  const next = [...widths];
  const min = minimumColumnWidth(widths.length);
  const shift = Math.max(min - widths[index], Math.min(delta, widths[index + 1] - min));
  next[index] += shift;
  next[index + 1] -= shift;
  return next;
}

export interface HeaderPlacement {
  cell: TableHeaderCell;
  rIdx: number;
  cIdx: number;
  gridRow: number;
  gridCol: number;
  rowSpan: number;
  colSpan: number;
}

export interface ResolvedTableVisual {
  preset: TableStylePreset;
  headerFill?: string;
  borders: Exclude<TableBorderStyle, 'default'>;
  headerShade: Exclude<TableHeaderShade, 'default'>;
  stripedRows: boolean;
  compact: boolean;
  cellAlign: TableCellAlign;
}

export const TABLE_STYLE_LABELS: Record<TableStylePreset, string> = {
  booktabs: 'Booktabs (3-Line)',
  'full-grid': 'Standard Grid',
  striped: 'Striped Rows',
  minimal: 'Minimal Borderless',
  'navy-bands': 'Navy Bands',
  'teal-stub': 'Teal Key Column',
  ledger: 'Ledger',
  heatmap: 'Column Heatmap',
  'grouped-ablation': 'Grouped Header',
  'gap-matrix': 'Comparison Matrix',
};

export function resolveTableVisual(
  opts: Partial<
    Pick<
      AcademicTableData,
      'stylePreset' | 'borderStyle' | 'headerShade' | 'stripedRows' | 'compact' | 'cellAlign'
    >
  >
): ResolvedTableVisual {
  const preset = opts.stylePreset || 'booktabs';

  let borders: Exclude<TableBorderStyle, 'default'> = 'booktabs';
  if (opts.borderStyle && opts.borderStyle !== 'default') {
    borders = opts.borderStyle;
  } else if (preset === 'full-grid' || preset === 'gap-matrix' || preset === 'heatmap') {
    borders = 'all';
  } else if (preset === 'striped' || preset === 'teal-stub') {
    borders = 'horizontal';
  } else if (preset === 'minimal' || preset === 'navy-bands') {
    borders = 'none';
  }

  let headerShade: Exclude<TableHeaderShade, 'default'> = 'none';
  if (opts.headerShade && opts.headerShade !== 'default') {
    headerShade = opts.headerShade;
  } else if (preset === 'navy-bands' || preset === 'teal-stub') {
    headerShade = 'accent';
  } else if (['full-grid', 'gap-matrix', 'striped', 'heatmap'].includes(preset)) {
    headerShade = 'subtle';
  }

  const stripedRows =
    typeof opts.stripedRows === 'boolean'
      ? opts.stripedRows
      : ['striped', 'gap-matrix', 'navy-bands', 'ledger'].includes(preset);

  return {
    preset,
    headerFill: headerShade === 'accent'
      ? (preset === 'teal-stub' ? '#115E59' : '#1E3A8A')
      : headerShade === 'subtle' ? '#F2F2F2' : undefined,
    borders,
    headerShade,
    stripedRows,
    compact: Boolean(opts.compact),
    cellAlign: opts.cellAlign || 'auto',
  };
}

// Keep measurements in the displayed units, including percentage points.
const measurement = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)\s*(%)?(?:\s*(?:±|\+\/-)\s*((?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)\s*(%)?)?$/i;

export function parseMeasurement(text: string) {
  const match = measurement.exec(text.trim().replaceAll('−', '-'));
  if (!match) return null;
  const value = Number(match[1]);
  const error = Number(match[3] ?? 0);
  if (!Number.isFinite(value + error) || !Number.isFinite(value - error)) return null;
  return { value, error, percent: Boolean(match[2] || match[4]) };
}

// Use the same fills in the design preview, editable paper and Word export.
export function tableCellFormat(visual: ResolvedTableVisual, rows: string[][], highlightLast: boolean) {
  const { preset, stripedRows } = visual;
  const tones = ['#F1F6FC', '#DAE9F9', '#BAD7F3', '#90BDED', '#689FDE'];
  const heat = new Map<string, string>();
  if (preset === 'heatmap') {
    // The first column identifies rows. Compare values only within each other
    // column so metrics with different units never share a scale.
    for (let c = 1; c < (rows[0]?.length ?? 0); c++) {
      const values = rows.map(row => parseMeasurement(row[c] || '')?.value ?? NaN);
      const finite = values.filter(Number.isFinite);
      const min = Math.min(...finite);
      const max = Math.max(...finite);
      if (!(max > min)) continue;
      values.forEach((n, r) => {
        if (Number.isFinite(n)) {
          heat.set(`${r},${c}`, tones[Math.round((n - min) / (max - min) * (tones.length - 1))]);
        }
      });
    }
  }
  return (r: number, c: number) => {
    const last = highlightLast && r === rows.length - 1;
    const key = c === 0 && preset === 'teal-stub';
    const stripe = preset === 'navy-bands' ? '#EAF1FC' : preset === 'ledger' ? '#EFEFEF' : '#F8FAFC';
    const backgroundColor = last ? '#EFF6FF' : key ? '#DBF0EB' :
      heat.get(`${r},${c}`) ?? (stripedRows && r % 2 ? stripe : undefined);
    return { backgroundColor, fontWeight: last || key || (c === 0 && preset === 'ledger') ? 700 : undefined };
  };
}

export function normalizeCellRange(range: TableCellRange): TableCellRange {
  return {
    startRow: Math.min(range.startRow, range.endRow),
    startCol: Math.min(range.startCol, range.endCol),
    endRow: Math.max(range.startRow, range.endRow),
    endCol: Math.max(range.startCol, range.endCol),
  };
}

export function isNumericCellValue(val: string): boolean {
  const cleaned = val.trim();
  if (!cleaned) return false;
  return /^[+-]?[\d.,]+(\s*[±]\s*[\d.,]+)?%?$/.test(cleaned);
}

export function getHeaderColCount(
  headerRows: TableHeaderCell[][],
  bodyRows: string[][]
): number {
  const bodyCols = bodyRows[0]?.length || 0;
  let maxHeaderCols = 0;
  for (const row of headerRows) {
    const sum = row.reduce((acc, c) => acc + Math.max(1, c.colSpan || 1), 0);
    if (sum > maxHeaderCols) maxHeaderCols = sum;
  }
  return Math.max(1, bodyCols || maxHeaderCols || 3);
}

export function buildHeaderGrid(
  headerRows: TableHeaderCell[][],
  colCount: number
): {
  placements: HeaderPlacement[][];
  matrix: Array<Array<HeaderPlacement | null>>;
} {
  const rowCount = headerRows.length;
  const occupied: boolean[][] = Array.from({ length: rowCount }, () =>
    Array.from({ length: colCount }, () => false)
  );
  const matrix: Array<Array<HeaderPlacement | null>> = Array.from(
    { length: rowCount },
    () => Array.from({ length: colCount }, () => null)
  );
  const placements: HeaderPlacement[][] = [];

  for (let r = 0; r < rowCount; r += 1) {
    const rowPlacements: HeaderPlacement[] = [];
    let colCursor = 0;
    const rowCells = headerRows[r] || [];

    for (let c = 0; c < rowCells.length; c += 1) {
      while (colCursor < colCount && occupied[r][colCursor]) {
        colCursor += 1;
      }
      if (colCursor >= colCount) break;

      const cell = rowCells[c];
      const maxC = colCount - colCursor;
      const maxR = rowCount - r;
      const colSpan = Math.max(1, Math.min(cell.colSpan || 1, maxC));
      const rowSpan = Math.max(1, Math.min(cell.rowSpan || 1, maxR));

      const placement: HeaderPlacement = {
        cell,
        rIdx: r,
        cIdx: c,
        gridRow: r,
        gridCol: colCursor,
        rowSpan,
        colSpan,
      };
      rowPlacements.push(placement);

      for (let rr = r; rr < r + rowSpan; rr += 1) {
        for (let cc = colCursor; cc < colCursor + colSpan; cc += 1) {
          occupied[rr][cc] = true;
          matrix[rr][cc] = placement;
        }
      }
      colCursor += colSpan;
    }

    placements.push(rowPlacements);
  }

  return { placements, matrix };
}

function serializeHeaderGrid(
  grid: Array<Array<TableHeaderCell | null>>
): TableHeaderCell[][] {
  const nonEmptyRows: TableHeaderCell[][] = [];
  for (let r = 0; r < grid.length; r += 1) {
    const row = grid[r];
    const rowCells = row.filter((c): c is TableHeaderCell => c !== null);
    if (rowCells.length === 0) {
      // Clamp any cell spanning into this empty row so rowSpan remains valid
      for (let pr = 0; pr < r; pr += 1) {
        for (let pc = 0; pc < grid[pr].length; pc += 1) {
          const cell = grid[pr][pc];
          if (cell && cell.rowSpan && pr + cell.rowSpan > r) {
            const nextSpan = cell.rowSpan - 1;
            grid[pr][pc] =
              nextSpan > 1
                ? { ...cell, rowSpan: nextSpan }
                : { text: cell.text, ...(cell.colSpan ? { colSpan: cell.colSpan } : {}) };
          }
        }
      }
      continue;
    }
    nonEmptyRows.push(
      rowCells.map((c) => {
        const clean: TableHeaderCell = { text: c.text };
        if (c.colSpan && c.colSpan > 1) clean.colSpan = c.colSpan;
        if (c.rowSpan && c.rowSpan > 1) clean.rowSpan = c.rowSpan;
        return clean;
      })
    );
  }
  return nonEmptyRows;
}

export function expandHeaderRange(
  headerRows: TableHeaderCell[][],
  colCount: number,
  rawRange: TableCellRange
): TableCellRange {
  const { matrix } = buildHeaderGrid(headerRows, colCount);
  const norm = normalizeCellRange(rawRange);
  let r1 = Math.max(0, norm.startRow);
  let c1 = Math.max(0, norm.startCol);
  let r2 = Math.min(headerRows.length - 1, norm.endRow);
  let c2 = Math.min(colCount - 1, norm.endCol);

  let changed = true;
  while (changed) {
    changed = false;
    for (let r = r1; r <= r2; r += 1) {
      for (let c = c1; c <= c2; c += 1) {
        const p = matrix[r]?.[c];
        if (!p) continue;
        if (p.gridRow < r1) {
          r1 = p.gridRow;
          changed = true;
        }
        if (p.gridCol < c1) {
          c1 = p.gridCol;
          changed = true;
        }
        if (p.gridRow + p.rowSpan - 1 > r2) {
          r2 = p.gridRow + p.rowSpan - 1;
          changed = true;
        }
        if (p.gridCol + p.colSpan - 1 > c2) {
          c2 = p.gridCol + p.colSpan - 1;
          changed = true;
        }
      }
    }
  }
  return { startRow: r1, startCol: c1, endRow: r2, endCol: c2 };
}

export function mergeHeaderRange(
  headerRows: TableHeaderCell[][],
  colCount: number,
  rawRange: TableCellRange
): TableHeaderCell[][] {
  if (headerRows.length === 0) return headerRows;
  const { placements } = buildHeaderGrid(headerRows, colCount);
  const { startRow: r1, startCol: c1, endRow: r2, endCol: c2 } = expandHeaderRange(
    headerRows,
    colCount,
    rawRange
  );

  const rowSpan = r2 - r1 + 1;
  const colSpan = c2 - c1 + 1;
  if (rowSpan * colSpan <= 1) return headerRows;

  // Build mutable anchor matrix
  const anchorGrid: Array<Array<TableHeaderCell | null>> = Array.from(
    { length: headerRows.length },
    () => Array.from({ length: colCount }, () => null)
  );
  const collectedTexts: string[] = [];

  for (const row of placements) {
    for (const p of row) {
      const inside =
        p.gridRow >= r1 &&
        p.gridRow <= r2 &&
        p.gridCol >= c1 &&
        p.gridCol <= c2;
      if (inside) {
        const t = p.cell.text.trim();
        if (t) collectedTexts.push(t);
      } else {
        anchorGrid[p.gridRow][p.gridCol] = { ...p.cell };
      }
    }
  }

  const mergedCell: TableHeaderCell = {
    text: collectedTexts.join(' '),
    ...(colSpan > 1 ? { colSpan } : {}),
    ...(rowSpan > 1 ? { rowSpan } : {}),
  };
  anchorGrid[r1][c1] = mergedCell;

  return serializeHeaderGrid(anchorGrid);
}

export function splitHeaderRange(
  headerRows: TableHeaderCell[][],
  colCount: number,
  rawRange: TableCellRange
): TableHeaderCell[][] {
  if (headerRows.length === 0) return headerRows;
  const { placements } = buildHeaderGrid(headerRows, colCount);
  const norm = normalizeCellRange(rawRange);

  const anchorGrid: Array<Array<TableHeaderCell | null>> = Array.from(
    { length: headerRows.length },
    () => Array.from({ length: colCount }, () => null)
  );

  let splitAny = false;
  for (const row of placements) {
    for (const p of row) {
      const pR2 = p.gridRow + p.rowSpan - 1;
      const pC2 = p.gridCol + p.colSpan - 1;
      const intersects =
        p.gridRow <= norm.endRow &&
        pR2 >= norm.startRow &&
        p.gridCol <= norm.endCol &&
        pC2 >= norm.startCol;

      if (intersects && (p.rowSpan > 1 || p.colSpan > 1)) {
        splitAny = true;
        for (let r = p.gridRow; r <= pR2; r += 1) {
          for (let c = p.gridCol; c <= pC2; c += 1) {
            anchorGrid[r][c] = {
              text: r === p.gridRow && c === p.gridCol ? p.cell.text : '',
            };
          }
        }
      } else {
        anchorGrid[p.gridRow][p.gridCol] = { ...p.cell };
      }
    }
  }

  if (!splitAny) return headerRows;
  return serializeHeaderGrid(anchorGrid);
}

export function hasMergedHeaderInRange(
  headerRows: TableHeaderCell[][],
  colCount: number,
  rawRange: TableCellRange
): boolean {
  const { matrix } = buildHeaderGrid(headerRows, colCount);
  const norm = normalizeCellRange(rawRange);
  for (let r = norm.startRow; r <= norm.endRow; r += 1) {
    for (let c = norm.startCol; c <= norm.endCol; c += 1) {
      const p = matrix[r]?.[c];
      if (p && (p.rowSpan > 1 || p.colSpan > 1)) return true;
    }
  }
  return false;
}

export function sanitizeBodyMerges(
  merges: TableMergeRegion[] | undefined,
  rowCount: number,
  colCount: number
): TableMergeRegion[] {
  if (!merges || merges.length === 0 || rowCount <= 0 || colCount <= 0) {
    return [];
  }
  const occupied: boolean[][] = Array.from({ length: rowCount }, () =>
    Array.from({ length: colCount }, () => false)
  );
  const clean: TableMergeRegion[] = [];

  for (const m of merges) {
    if (m.row < 0 || m.col < 0 || m.row >= rowCount || m.col >= colCount) {
      continue;
    }
    const rowSpan = Math.max(1, Math.min(m.rowSpan || 1, rowCount - m.row));
    const colSpan = Math.max(1, Math.min(m.colSpan || 1, colCount - m.col));
    if (rowSpan === 1 && colSpan === 1) continue;

    let overlaps = false;
    for (let r = m.row; r < m.row + rowSpan; r += 1) {
      for (let c = m.col; c < m.col + colSpan; c += 1) {
        if (occupied[r][c]) {
          overlaps = true;
          break;
        }
      }
      if (overlaps) break;
    }
    if (overlaps) continue;

    for (let r = m.row; r < m.row + rowSpan; r += 1) {
      for (let c = m.col; c < m.col + colSpan; c += 1) {
        occupied[r][c] = true;
      }
    }
    clean.push({ row: m.row, col: m.col, rowSpan, colSpan });
  }

  return clean;
}

export function buildBodyGridMap(
  rowCount: number,
  colCount: number,
  merges: TableMergeRegion[] | undefined
): {
  sanitized: TableMergeRegion[];
  anchorMap: Map<string, TableMergeRegion>;
  ownerMap: Map<string, TableMergeRegion>;
} {
  const sanitized = sanitizeBodyMerges(merges, rowCount, colCount);
  const anchorMap = new Map<string, TableMergeRegion>();
  const ownerMap = new Map<string, TableMergeRegion>();

  for (const m of sanitized) {
    anchorMap.set(`${m.row},${m.col}`, m);
    for (let r = m.row; r < m.row + m.rowSpan; r += 1) {
      for (let c = m.col; c < m.col + m.colSpan; c += 1) {
        ownerMap.set(`${r},${c}`, m);
      }
    }
  }

  return { sanitized, anchorMap, ownerMap };
}

export function expandBodyRange(
  rowCount: number,
  colCount: number,
  merges: TableMergeRegion[] | undefined,
  rawRange: TableCellRange
): TableCellRange {
  const { ownerMap } = buildBodyGridMap(rowCount, colCount, merges);
  const norm = normalizeCellRange(rawRange);
  let r1 = Math.max(0, norm.startRow);
  let c1 = Math.max(0, norm.startCol);
  let r2 = Math.min(rowCount - 1, norm.endRow);
  let c2 = Math.min(colCount - 1, norm.endCol);

  let changed = true;
  while (changed) {
    changed = false;
    for (let r = r1; r <= r2; r += 1) {
      for (let c = c1; c <= c2; c += 1) {
        const m = ownerMap.get(`${r},${c}`);
        if (!m) continue;
        if (m.row < r1) {
          r1 = m.row;
          changed = true;
        }
        if (m.col < c1) {
          c1 = m.col;
          changed = true;
        }
        if (m.row + m.rowSpan - 1 > r2) {
          r2 = m.row + m.rowSpan - 1;
          changed = true;
        }
        if (m.col + m.colSpan - 1 > c2) {
          c2 = m.col + m.colSpan - 1;
          changed = true;
        }
      }
    }
  }
  return { startRow: r1, startCol: c1, endRow: r2, endCol: c2 };
}

export function mergeBodyRange(
  rows: string[][],
  merges: TableMergeRegion[] | undefined,
  rawRange: TableCellRange
): { rows: string[][]; bodyMerges: TableMergeRegion[] } {
  const rowCount = rows.length;
  const colCount = rows[0]?.length || 0;
  if (rowCount === 0 || colCount === 0) {
    return { rows, bodyMerges: merges || [] };
  }

  const { sanitized } = buildBodyGridMap(rowCount, colCount, merges);
  const { startRow: r1, startCol: c1, endRow: r2, endCol: c2 } = expandBodyRange(
    rowCount,
    colCount,
    sanitized,
    rawRange
  );

  const rowSpan = r2 - r1 + 1;
  const colSpan = c2 - c1 + 1;
  if (rowSpan * colSpan <= 1) {
    return { rows, bodyMerges: sanitized };
  }

  const collected: string[] = [];
  const nextRows = rows.map((row, r) =>
    row.map((val, c) => {
      if (r >= r1 && r <= r2 && c >= c1 && c <= c2) {
        const trimmed = val.trim();
        if (trimmed) collected.push(trimmed);
        return '';
      }
      return val;
    })
  );
  nextRows[r1][c1] = collected.join(' ');

  const remainingMerges = sanitized.filter(
    (m) =>
      m.row + m.rowSpan - 1 < r1 ||
      m.row > r2 ||
      m.col + m.colSpan - 1 < c1 ||
      m.col > c2
  );
  remainingMerges.push({ row: r1, col: c1, rowSpan, colSpan });

  return { rows: nextRows, bodyMerges: remainingMerges };
}

export function splitBodyRange(
  rowCount: number,
  colCount: number,
  merges: TableMergeRegion[] | undefined,
  rawRange: TableCellRange
): TableMergeRegion[] {
  const { sanitized } = buildBodyGridMap(rowCount, colCount, merges);
  const norm = normalizeCellRange(rawRange);
  return sanitized.filter(
    (m) =>
      m.row + m.rowSpan - 1 < norm.startRow ||
      m.row > norm.endRow ||
      m.col + m.colSpan - 1 < norm.startCol ||
      m.col > norm.endCol
  );
}

export function hasMergedBodyInRange(
  rowCount: number,
  colCount: number,
  merges: TableMergeRegion[] | undefined,
  rawRange: TableCellRange
): boolean {
  const { ownerMap } = buildBodyGridMap(rowCount, colCount, merges);
  const norm = normalizeCellRange(rawRange);
  for (let r = norm.startRow; r <= norm.endRow; r += 1) {
    for (let c = norm.startCol; c <= norm.endCol; c += 1) {
      if (ownerMap.has(`${r},${c}`)) return true;
    }
  }
  return false;
}
