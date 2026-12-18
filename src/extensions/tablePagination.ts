// Only the screen layout is fragmented. TipTap, undo and export retain a
// single table, with row indices independent of the current page and zoom.
export interface TableBreak {
  row: number;
  pageGap?: number; // a missing gap starts the next column
}
export const tableLayoutEvent = 'scholardraft:table-layout';

export function measureTable(block: HTMLElement, scale: number) {
  const root = block.querySelector<HTMLElement>('[data-table-layout]');
  const parts = root?.querySelectorAll<HTMLElement>('[data-table-part]');
  if (!root || !parts?.length) return;
  const rows = Array.from(root.querySelectorAll<HTMLTableRowElement>('[data-table-part] tbody > tr'));
  if (!rows.length) return;

  // A vertical merge can overlap another one in a different column.
  // Collect connected rows so no cut can bisect a rowspan.
  const groups: { row: number; height: number }[] = [];
  for (let i = 0; i < rows.length;) {
    const row = i;
    let end = i + 1;
    let height = 0;
    while (i < end && i < rows.length) {
      const tr = rows[i];
      for (const cell of tr.cells) end = Math.max(end, i + cell.rowSpan);
      height += tr.getBoundingClientRect().height / scale;
      i++;
    }
    groups.push({ row, height });
  }
  const outer = block.getBoundingClientRect();
  const first = rows[0].getBoundingClientRect();
  const last = rows[rows.length - 1].getBoundingClientRect();
  return {
    root, groups,
    start: (first.top - outer.top) / scale,
    repeat: 16 + (first.top - parts[0].getBoundingClientRect().top) / scale,
    end: (outer.bottom - last.bottom) / scale,
    breaks: [] as TableBreak[],
  };
}

export type MeasuredTable = NonNullable<ReturnType<typeof measureTable>>;

export function updateTableLayout({root, breaks}: MeasuredTable) {
  root.dispatchEvent(new CustomEvent<TableBreak[]>(tableLayoutEvent, { detail: breaks }));
}
