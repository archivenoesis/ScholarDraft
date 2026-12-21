import type { TableSeparators } from '../types/paper';

export const lineWeights = [0.75, 1.5, 2.25, 3];
const defaultWeight = 1.5;
type Axis = 'row' | 'col';

// Boundary zero is the top of the body. Header boundaries count back
// from there, so adding a header tier leaves body lines in place.
export function tableSeparators(saved: TableSeparators | null | undefined, headers: number, height: number, width: number) {
  const valid = (axis: Axis, at: number) => Number.isInteger(at) &&
    (axis === 'row' ? at > -headers && at < height : at > 0 && at < width);
  function read(axis: Axis) {
    const entries = new Map<number, number>();
    for (const at of Array.isArray(saved?.[axis]) ? saved[axis] : []) {
      if (!valid(axis, at)) continue;
      const pt = saved?.weights?.[axis + ':' + at] ?? defaultWeight;
      entries.set(at, lineWeights.includes(pt) ? pt : defaultWeight);
    }
    return entries;
  }
  const lines = { row: read('row'), col: read('col') };
  const active = !!(lines.row.size || lines.col.size);

  // Old documents only stored positions. Keep the original 1.5 pt implicit.
  function serialize(data: typeof lines): TableSeparators {
    const result: TableSeparators = { row: [], col: [] };
    for (const axis of ['row','col'] as const) {
      for (const [at, pt] of data[axis]) {
        result[axis].push(at);
        if (pt !== defaultWeight) (result.weights ??= {})[axis + ':' + at] = pt;
      }
    }
    return result;
  }
  function insert(axis: Axis, at: number) {
    const moved = new Map<number, number>();
    for (const [n, pt] of lines[axis]) moved.set(n > at ? n + 1 : n, pt);
    return serialize({ ...lines, [axis]: moved });
  }
  // Header boundaries use negative indices relative to the first body row.
  // At the new join keep the heavier of the two surviving outer rules.
  function remove(axis: Axis, at: number, count: number) {
    const header = axis === 'row' && at < 0;
    const min = axis === 'row' ? -headers + (header ? count : 0) : 0;
    const max = (axis === 'row' ? height : width) - (header ? 0 : count);
    const moved = new Map<number, number>();
    for (const [n, pt] of lines[axis]) {
      if (at < n && n < at + count) continue;
      const index = n - (n > at ? count : 0) + (header ? count : 0);
      if (index > min && index < max) moved.set(index, Math.max(pt, moved.get(index) ?? 0));
    }
    return serialize({ ...lines, [axis]: moved });
  }
  function setWeight(axis: Axis, at: number, pt: number) {
    const changed = new Map(lines[axis]);
    if (pt === 0) changed.delete(at);
    else if (valid(axis, at) && lineWeights.includes(pt)) changed.set(at, pt);
    return serialize({ ...lines, [axis]: changed });
  }
  function weight(axis: Axis, at: number) {
    return lines[axis].get(at) ?? 0;
  }
  // Only draw at actual cell edges. Never cut through a merged cell.
  function edges<T>(rule: (pt: number) => T, r: number, c: number, rows = 1, cols = 1) {
    const {row, col} = lines;
    return {
      ...(row.has(r) && { top: rule(row.get(r)!) }),
      ...(row.has(r + rows) && { bottom: rule(row.get(r + rows)!) }),
      ...(col.has(c) && { left: rule(col.get(c)!) }),
      ...(col.has(c + cols) && { right: rule(col.get(c + cols)!) }),
    };
  }
  function css(r: number, c: number, rows = 1, cols = 1) {
    if (!active) return;
    const borders = edges(pt => pt + 'pt solid #0f172a', r, c, rows, cols);
    return {
      borderTop: borders.top, borderBottom: borders.bottom,
      borderLeft: borders.left, borderRight: borders.right,
    };
  }
  return { values: serialize(lines), valid, active, weight, setWeight, insert, remove, edges, css };
}
