import { Extension } from '@tiptap/core';
import { Editor } from '@tiptap/react';
import type { Node as PaperNode } from '@tiptap/pm/model';
import type { EditorView } from '@tiptap/pm/view';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { flushSync } from 'react-dom';
import { RefPaginationPlan } from '../context/PaperContext';
import { TemplateId } from '../types/paper';
import { measureTable, updateTableLayout, type MeasuredTable } from './tablePagination';

export const PAGE_GAP_PX = 24;

export interface PaginationMetrics {
  templateId: TemplateId;
  pageWidthPx: number;
  pageHeightPx: number;
  marginTopPx: number;
  marginBottomPx: number;
  pageGapPx: number;
  onPageCountChange?: (pages: number) => void;
  onRefPaginationChange?: (plan: Record<number, RefPaginationPlan>) => void;
}

interface PaginationPluginState {
  decorations: DecorationSet;
  signature: string;
}

export const paginationPluginKey = new PluginKey<PaginationPluginState>('academicPagination');

interface FlowItem {
  element: HTMLElement;
  pos: number;
  nodeSize: number;
  breakBefore?: { pos: number; nodeSize: number };
  gap: number;
  height: number;
  spanAll: boolean;
  keepWithNext: boolean;
  refIndex?: number;
  refBlock: number;
  table?: MeasuredTable;
}

interface PaginationStorage {
  editedParagraph?: HTMLElement;
  metrics: PaginationMetrics | null;
  lastPageCount: number;
  lastRefPlanSig: string;
  rafId: number | null;
  timerId: number | null;
}

// Cache only geometry, never document text. Existing decorations are mapped
// through each transaction even when the line count stays the same.
const paragraphSizes = new WeakMap<HTMLElement, { width: number; height: number }>();

function singleEditedParagraph(view: EditorView, before: PaperNode) {
  const doc = view.state.doc;
  if (before.childCount !== doc.childCount || !before.sameMarkup(doc)) return;
  const start = before.content.findDiffStart(doc.content);
  if (start === null) return;
  const at = doc.resolve(start);
  if (at.depth !== 1 || at.parent.type.name !== 'paragraph' || !at.parent.content.size) return;
  const previous = before.child(at.index(0));
  if (!previous.content.size || !at.parent.sameMarkup(previous)) return;
  const end = before.content.findDiffEnd(doc.content);
  if (!end || end.b > at.end() || end.a > at.start() + previous.content.size) return;
  const element = view.nodeDOM(at.before());
  return element instanceof HTMLElement ? element : undefined;
}

function getStorage(editor: Editor) {
  return (editor.storage as unknown as Record<string, PaginationStorage | undefined>)
    .academicPagination;
}

// The outer React renderer can have only zero-height fragments around a
// column spanner. NodeViewWrapper owns the visible box and its margins.
function collectFlowItems(editor: Editor, twoColumns: boolean, scale: number): FlowItem[] {
  const items: FlowItem[] = [];
  let refBlock = -1;
  let previousBottom = editor.view.dom.getBoundingClientRect().top;

  editor.state.doc.forEach((node, pos) => {
    if (node.type.name === 'referencesBlock') refBlock++;
    const outer = editor.view.nodeDOM(pos);
    if (!(outer instanceof HTMLElement)) return;
    const block = outer.querySelector<HTMLElement>(':scope > [data-node-view-wrapper]') ?? outer;

    const add = (element: HTMLElement, keepWithNext: boolean, refIndex?: number,
      position = pos, size = node.nodeSize) => {
      const rect = element.getBoundingClientRect();
      if (node.type.name === 'paragraph') {
        paragraphSizes.set(element, {width: rect.width, height: rect.height});
      }
      items.push({
        element,
        pos: position,
        nodeSize: size,
        gap: (rect.top - previousBottom) / scale,
        height: rect.height / scale,
        spanAll: twoColumns && getComputedStyle(element).columnSpan === 'all',
        keepWithNext,
        refIndex,
        refBlock,
        table: node.type.name === 'academicTable' ? measureTable(block, scale) : undefined,
      });
      previousBottom = rect.bottom;
    };

    if (node.type.name === 'orderedList' || node.type.name === 'bulletList') {
      // Measure each paragraph and embedded block in place. Break before the
      // item for its first paragraph so its marker travels with the text.
      node.descendants((child, offset, parent, index) => {
        if (['orderedList', 'bulletList', 'listItem'].includes(child.type.name)) return true;
        const position = pos + 1 + offset;
        const dom = editor.view.nodeDOM(position);
        if (dom instanceof HTMLElement) {
          add(dom, child.type.name === 'heading', undefined, position, child.nodeSize);
          if (!index && parent?.type.name === 'listItem') {
            items[items.length - 1].breakBefore = offset === 1
              ? { pos, nodeSize: node.nodeSize }
              : { pos: position - 1, nodeSize: parent.nodeSize };
          }
        }
        return false;
      });
      return;
    }
    if (node.type.name === 'referencesBlock') {
      const heading = block.querySelector<HTMLElement>('[data-ref-header]');
      const entries = block.querySelectorAll<HTMLElement>('[data-ref-item-idx]');
      if (heading && entries.length) {
        add(heading, true);
        entries.forEach(entry => add(entry, false, Number(entry.dataset.refItemIdx)));
        return;
      }
    }
    add(block, node.type.name === 'heading');
  });
  return items;
}

// Find the first character of the next rendered line. Using document positions
// keeps marks, citations and inline equations intact without editing the text.
function splitParagraph(
  editor: Editor,
  item: FlowItem,
  start: number,
  available: number,
  scale: number,
): { pos: number; height: number } | null {
  const lineHeight = parseFloat(getComputedStyle(item.element).lineHeight);
  // A continuation can rewrap by a line at preserved spaces. A line with
  // larger type also needs room for the taller run's ascent and descent.
  let reserve = start > 0 ? lineHeight : 0;
  for (const run of item.element.querySelectorAll('[style*="font-size"]')) {
    reserve = Math.max(reserve, parseFloat(getComputedStyle(run).lineHeight) - lineHeight);
  }
  const limit = Math.min(start + available - reserve, item.height - 2 * lineHeight);
  if (limit < start + 2 * lineHeight - 0.5) return null;

  const top = item.element.getBoundingClientRect().top;
  const first = item.pos + 1;
  const end = item.pos + item.nodeSize - 1;
  let lo = first;
  let hi = end;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    const glyph = editor.view.coordsAtPos(mid, 1);
    // coordsAtPos excludes the leading, which is substantial with double spacing.
    const leading = Math.max(0, lineHeight - (glyph.bottom - glyph.top) / scale);
    if ((glyph.bottom - top) / scale + leading / 2 <= limit + 0.5) lo = mid + 1;
    else hi = mid;
  }
  if (lo === first || lo === end) return null;
  // Always look forward from a real character. Looking backward from the
  // break itself can land on the previous pass's hidden zero-sized widget.
  const previous = editor.view.coordsAtPos(lo - 1, 1);
  const next = editor.view.coordsAtPos(lo, 1);
  const height = ((previous.bottom + next.top) / 2 - top) / scale;
  return height > start + lineHeight ? { pos: lo, height } : null;
}

interface Break {
  pos: number;
  nodeSize: number;
  pageGap?: number;
  line?: {from: number; to: number; spacing: number};
}

// A block widget makes Chromium treat the preceding line as a paragraph
// ending. Restore its justification without modifying text or print layout.
function continuationLine(view: EditorView, item: FlowItem, pos: number, scale: number) {
  const first = item.pos + 1;
  const text = view.state.doc.textBetween(first, pos, '', '\ufffc');
  const to = first + text.trimEnd().length;
  if (to <= first) return;
  const last = view.coordsAtPos(to - 1, 1);
  const right = view.coordsAtPos(to, -1).right;
  const extra = (item.element.getBoundingClientRect().right - right) / scale;
  if (extra < 0.5) return;
  let from = first, high = to - 1;
  while (from < high) {
    const mid = (from + high) >>> 1;
    if (view.coordsAtPos(mid, 1).bottom <= last.top) from = mid + 1;
    else high = mid;
  }
  const line = text.slice(from - first, to - first);
  const spaces = line.match(/ /g)?.length ?? 0;
  // Only collapse the single wrapping space. Preserve deliberate runs of
  // whitespace, hard breaks, and embedded objects as authored.
  if (!spaces || pos - to > 1 || /[\t\ufffc\u00a0]| {2}/.test(line)) return;
  return {from, to: pos, spacing: (extra - 0.3) / spaces};
}

function planPagination(editor: Editor, metrics: PaginationMetrics, scale: number) {
  const twoColumns = metrics.templateId === 'ieee';
  const pageHeight = metrics.pageHeightPx - metrics.marginTopPx - metrics.marginBottomPx;
  const stride = metrics.pageHeightPx + metrics.pageGapPx;
  const items = collectFlowItems(editor, twoColumns, scale);
  const breaks: Break[] = [];
  const references: Record<number, RefPaginationPlan> = {};
  let pages = 1;
  let columnTop = 0;
  let leftBottom = 0;
  let y = 0;
  let right = false;

  function advance(item: FlowItem, nextPage: boolean, inlinePos?: number, row?: number) {
    let pageGap: number | undefined;
    if (nextPage) {
      pageGap = Math.max(0, stride - Math.max(leftBottom, y));
      pages++;
      columnTop = leftBottom = y = 0;
      right = false;
    } else {
      leftBottom = y;
      y = columnTop;
      right = true;
    }

    if (item.table && row !== undefined) {
      item.table.breaks.push({ row, pageGap });
    } else if (item.refIndex !== undefined && item.refIndex > 0) {
      // A text edit before a bibliography moves its document position on
      // every keystroke. The order of bibliography blocks stays stable.
      const plan = references[item.refBlock] ??= { colBreakBeforeIndices: [], pageBreaks: [] };
      if (pageGap === undefined) plan.colBreakBeforeIndices.push(item.refIndex);
      else plan.pageBreaks.push({ beforeIdx: item.refIndex, spacerHeightPx: pageGap });
    } else {
      breaks.push({
        pos: inlinePos ?? item.breakBefore?.pos ?? item.pos,
        nodeSize: inlinePos === undefined ? (item.breakBefore ?? item).nodeSize : 0,
        pageGap,
      });
    }
  }

  // Keep a heading chain with the first lines of prose, or the whole next
  // indivisible block (e.g. the first reference).
  function followingHeight(index: number) {
    let height = 0;
    while (items[index].keepWithNext && index + 1 < items.length) {
      const next = items[++index];
      if (next.spanAll) break;
      if (next.table) {
        height += next.gap + next.table.start + next.table.groups[0].height + 2;
        break;
      }
      const lines = 2 * parseFloat(getComputedStyle(next.element).lineHeight);
      height += next.gap + (next.element.tagName === 'P' && next.height >= 2 * lines
        ? lines : next.height);
    }
    return height;
  }

  items.forEach((item, index) => {
    if (item.table) {
      const { start, repeat, end, groups } = item.table;
      let gap = item.gap;
      if (item.spanAll) {
        y = Math.max(leftBottom, y);
        leftBottom = 0;
        right = false;
        if (!y && index) gap = 0;
      } else if (index && items[index - 1].spanAll) {
        y += gap;
        columnTop = y;
        gap = 0;
      }
      const next = items[index + 1];
      const caret = index === items.length - 2 && next.element.tagName === 'P' &&
        next.nodeSize === 2 ? next.gap + next.height : 0;
      // Reserve collapsed borders at a cut, the footnote only at the end.
      // Never move the first caption or a repeated header without a row.
      let prefix = start;
      // If we cannot give both parts two independent rows, move the short
      // table intact when it fits on a fresh page.
      const compactHeight = groups.length < 4
        ? groups.reduce((total, group) => total + group.height, end + caret + 2)
        : undefined;
      for (const [i, group] of groups.entries()) {
        const last = i === groups.length - 1;
        const need = !i && compactHeight != null && start + compactHeight <= pageHeight
          ? compactHeight : group.height + (last ? end + caret : 0) + 2;
        if (y + gap + prefix + need > pageHeight && y > 0) {
          prefix = i ? repeat : start;
          const newPage = item.spanAll || !twoColumns || right ||
            y === columnTop || columnTop + prefix + need > pageHeight;
          advance(item, newPage, undefined, i ? group.row : undefined);
          gap = 0;
        }
        y += gap + prefix + group.height;
        gap = 0;
        prefix = 0;
      }
      y += end;
      if (item.spanAll) columnTop = y;
      return;
    }
    if (item.spanAll) {
      y = Math.max(y, leftBottom);
      if (y > 0 && y + item.gap + item.height > pageHeight) advance(item, true);
      y += (y ? item.gap : 0) + item.height;
      columnTop = y;
      leftBottom = 0;
      right = false;
      return;
    }

    let gap = item.gap;
    if (index && items[index - 1].spanAll) {
      // Both columns start below the full-width header, figure or table.
      y += gap;
      columnTop = y;
      gap = 0;
    }
    let consumed = 0;
    const next = items[index + 1];
    // TipTap appends an empty paragraph after terminal non-editable blocks.
    const trailingCaret = index === items.length - 2 &&
      next.element.tagName === 'P' && next.nodeSize === 2;
    const keep = trailingCaret ? next.gap + next.height : followingHeight(index);
    while (y + gap + item.height - consumed + keep > pageHeight) {
      const split = item.element.tagName === 'P'
        ? splitParagraph(editor, item, consumed, pageHeight - y - gap, scale)
        : null;
      if (split) {
        // Always remeasure split paragraphs, even if editing removes the
        // previous inline break from the mapped decorations.
        paragraphSizes.delete(item.element);
        y += gap + split.height - consumed;
        consumed = split.height;
      } else if (y === 0) {
        // An indivisible block taller than an empty page cannot be moved again.
        break;
      }
      const fitsRight = item.height - consumed + keep <= pageHeight - columnTop;
      const newPage = !twoColumns || right || (!split && (y === columnTop || !fitsRight));
      advance(item, newPage, split?.pos);
      if (split) {
        const paragraph = editor.state.doc.nodeAt(item.pos);
        const alignment = paragraph?.attrs.textAlign;
        if (alignment === 'justify' || (!alignment && ['ieee','imrad','slr'].includes(metrics.templateId))) {
          breaks[breaks.length - 1].line = continuationLine(editor.view, item, split.pos, scale);
        }
      }
      gap = 0;
    }
    y += gap + item.height - consumed;
  });
  const tables = items.flatMap(({table}) =>
    table && table.root.dataset.tableLayout !== JSON.stringify(table.breaks) ? [table] : []);
  return { pages, breaks, references, tables };
}

function breakDecoration({ pos, nodeSize, pageGap }: Break): Decoration {
  const isPage = pageGap !== undefined;
  const className = isPage ? 'pagination-page-break' : 'pagination-col-break';
  if (!isPage && nodeSize) {
    return Decoration.node(pos, pos + nodeSize, { class: className });
  }
  return Decoration.widget(pos, () => {
    const el = document.createElement(nodeSize ? 'div' : 'span');
    el.dataset.paginationSpacer = 'true';
    el.setAttribute('aria-hidden', 'true');
    el.contentEditable = 'false';
    el.className = className;
    if (isPage) el.style.height = `${pageGap}px`;
    return el;
  }, { side: -1, marks: [], ignoreSelection: true, inlineBreak: !nodeSize, key: `${className}-${pos}-${pageGap}` });
}

// A column spanner ends the preceding column set. Its exact top depends on
// browser margin collapsing and line rounding. Correct every gap in one batch,
// subtracting the displacement already accounted for by earlier spacers.
function alignPages(prose: HTMLElement, stride: number, scale: number) {
  const top = prose.getBoundingClientRect().top;
  const spacers = [...prose.querySelectorAll<HTMLElement>('.pagination-page-break')];
  let previousDrift = 0;
  const heights = spacers.map((spacer, index) => {
    const rect = spacer.getBoundingClientRect();
    const drift = (index + 1) * stride - (rect.bottom - top) / scale;
    const height = rect.height / scale + drift - previousDrift;
    previousDrift = drift;
    return Math.max(0, height);
  });
  spacers.forEach((spacer, index) => {
    if (Math.abs(parseFloat(spacer.style.height) - heights[index]) > 0.02) {
      spacer.style.height = `${heights[index]}px`;
    }
  });
}

export function runPaginationPass(editor: Editor, metrics: PaginationMetrics): void {
  if (editor.isDestroyed || window.matchMedia('print').matches) return;
  const storage = getStorage(editor);
  const prose = editor.view.dom;
  const sheet = prose.closest('.paper-sheet');
  if (!storage || !sheet || !prose.isConnected || !prose.offsetWidth) return;
  const scale = sheet.getBoundingClientRect().width / metrics.pageWidthPx;
  if (!scale) return;

  // ProseMirror scrolls to the caret before page spacers are inserted.
  // Follow a visible caret across reflow without pulling readers back to
  // an offscreen selection or interfering with a table's own controls.
  const view = editor.view;
  const selection = view.state.selection;
  const canvas = selection.empty && view.hasFocus() && document.activeElement === prose
    ? sheet.closest('main')?.getBoundingClientRect() : undefined;
  const visible = () => {
    if (!canvas) return false;
    const caret = view.coordsAtPos(view.state.selection.head);
    return caret.bottom > canvas.top && caret.top < canvas.bottom;
  };
  const followCaret = visible();
  let plan: ReturnType<typeof planPagination>;
  prose.setAttribute('data-measuring', '');
  try {
    plan = planPagination(editor, metrics, scale);
  } finally {
    prose.removeAttribute('data-measuring');
  }

  const refSignature = JSON.stringify(plan.references);
  // This pass runs in an animation frame. Commit React's reference breaks
  // and page cards before measuring the ProseMirror spacers for this paint.
  if (storage.lastPageCount !== plan.pages || storage.lastRefPlanSig !== refSignature || plan.tables.length) {
    // A growing cell can move to a different table element. Restore the
    // selection after React reparents its row, before the next keystroke.
    const active = document.activeElement;
    const table = active instanceof HTMLTextAreaElement &&
      plan.tables.find(t => t.root.contains(active));
    const selection = table && active instanceof HTMLTextAreaElement ? {
      root: table.root, label: active.getAttribute('aria-label'),
      start: active.selectionStart, end: active.selectionEnd, direction: active.selectionDirection,
    } : null;
    flushSync(() => {
      plan.tables.forEach(updateTableLayout);
      if (storage.lastPageCount !== plan.pages) {
        storage.lastPageCount = plan.pages;
        metrics.onPageCountChange?.(plan.pages);
      }
      if (storage.lastRefPlanSig !== refSignature) {
        storage.lastRefPlanSig = refSignature;
        metrics.onRefPaginationChange?.(plan.references);
      }
    });
    if (selection && !active?.isConnected) {
      const field = Array.from(selection.root.querySelectorAll('textarea'))
        .find(el => el.getAttribute('aria-label') === selection.label);
      field?.focus({ preventScroll: true });
      field?.setSelectionRange(selection.start, selection.end, selection.direction);
    }
  }
  const signature = JSON.stringify(plan.breaks);
  if (paginationPluginKey.getState(editor.state)?.signature !== signature) {
    const rules = plan.breaks.map(breakDecoration);
    for (const {line} of plan.breaks) {
      if (line) rules.push(Decoration.inline(line.from, line.to, {
        class: 'continuation-line', style: `--continuation-spacing:${line.spacing}px`,
      }));
    }
    const decorations = DecorationSet.create(editor.state.doc, rules);
    editor.view.dispatch(editor.state.tr
      .setMeta(paginationPluginKey, { decorations, signature })
      .setMeta('addToHistory', false));
  }

  const stride = metrics.pageHeightPx + metrics.pageGapPx;
  alignPages(prose, stride, scale);
  if (followCaret && view.hasFocus() && view.state.selection.eq(selection) && !visible()) {
    view.dispatch(view.state.tr.scrollIntoView().setMeta('addToHistory', false));
  }
}

export function flushPagination(editor: Editor | null) {
  if (!editor || editor.isDestroyed) return;
  const storage = getStorage(editor);
  if (!storage?.metrics) return;
  if (storage.timerId !== null) window.clearTimeout(storage.timerId);
  if (storage.rafId !== null) cancelAnimationFrame(storage.rafId);
  storage.timerId = storage.rafId = null;
  runPaginationPass(editor, storage.metrics);
}

export function schedulePaginationPass(
  editor: Editor | null,
  metrics: PaginationMetrics,
  delayMs = 0,
  editedParagraph?: HTMLElement
): void {
  if (!editor || editor.isDestroyed) return;
  const storage = getStorage(editor);
  if (!storage) return;

  storage.metrics = metrics;
  // Resize, font, media and structural changes always require a full pass.
  if (storage.rafId === null && storage.timerId === null) storage.editedParagraph = editedParagraph;
  else if (storage.editedParagraph !== editedParagraph) storage.editedParagraph = undefined;

  // Observer callbacks must not postpone a pending document edit.
  // The queued frame reads the latest metrics, even during continuous typing.
  if (storage.rafId !== null) return;
  if (storage.timerId !== null) {
    if (delayMs > 0) return;
    window.clearTimeout(storage.timerId);
    storage.timerId = null;
  }

  const enqueueRaf = () => {
    storage.rafId = requestAnimationFrame(() => {
      storage.rafId = null;
      const paragraph = storage.editedParagraph;
      storage.editedParagraph = undefined;
      if (storage.metrics && !editor.isDestroyed) {
        if (paragraph?.isConnected && !paragraph.querySelector('[data-pagination-spacer]')) {
          const before = paragraphSizes.get(paragraph);
          const rect = paragraph.getBoundingClientRect();
          if (before && Math.abs(before.width - rect.width) < 0.05 &&
              Math.abs(before.height - rect.height) < 0.05) return;
        }
        runPaginationPass(editor, storage.metrics);
      }
    });
  };

  if (delayMs > 0) {
    storage.timerId = window.setTimeout(() => {
      storage.timerId = null;
      enqueueRaf();
    }, delayMs);
  } else {
    enqueueRaf();
  }
}

// Native arrow navigation can stop on either side of a zero-length block
// widget. Cross it in document positions, preserving Shift's selection anchor.
function crossInlineBreak(view: EditorView, event: KeyboardEvent) {
  if (!/^Arrow(Left|Right|Up|Down)$/.test(event.key) || event.altKey || event.metaKey ||
      event.ctrlKey || event.isComposing || event.target !== view.dom) return false;
  const {selection, tr} = view.state;
  if (!(selection instanceof TextSelection) || (!selection.empty && !event.shiftKey)) return false;
  const {head, anchor, $head} = selection;
  const start = $head.start(), end = $head.end();
  const breaks = paginationPluginKey.getState(view.state)?.decorations.find(start, end, s => s.inlineBreak);
  if (!breaks?.length) return false;
  const backward = event.key === 'ArrowLeft' || event.key === 'ArrowUp';
  const horizontal = event.key === 'ArrowLeft' || event.key === 'ArrowRight';
  const move = (pos: number) => {
    view.dispatch(tr.setSelection(TextSelection.create(tr.doc, event.shiftKey ? anchor : pos, pos)).scrollIntoView());
    return true;
  };
  for (const {from: boundary} of breaks) {
    if (boundary <= start || boundary >= end) continue;
    if (horizontal) {
      const next = head + (backward ? -1 : 1);
      if (head === boundary || next === boundary) return move(next);
      continue;
    }
    if (backward !== (head >= boundary)) continue;
    const caret = view.coordsAtPos(head, 1);
    const after = view.coordsAtPos(boundary, 1);
    const before = view.coordsAtPos(boundary - 1, 1);
    const sameLine = (a: typeof caret, b: typeof caret) => a.top < b.bottom && a.bottom > b.top;
    if (!sameLine(caret, backward ? after : before)) continue;
    let left = boundary - 1;
    while (left > start && sameLine(view.coordsAtPos(left - 1, 1), before)) left--;
    const first = backward ? left : boundary;
    const target = backward ? before : after;
    const x = caret.left + (backward ? 1 : -1) * (view.coordsAtPos(left, 1).left - after.left);
    let best = first, distance = Infinity;
    for (let pos = first; pos <= (backward ? boundary - 1 : end); pos++) {
      const rect = view.coordsAtPos(pos, 1);
      if (!sameLine(rect, target)) break;
      if (Math.abs(rect.left - x) < distance) {
        best = pos;
        distance = Math.abs(rect.left - x);
      }
      if (rect.left >= x) break;
    }
    return move(best);
  }
  return false;
}

export const PaginationExtension = Extension.create<Record<string, never>, PaginationStorage>({
  name: 'academicPagination',

  addStorage() {
    return {
      metrics: null,
      lastPageCount: 1,
      lastRefPlanSig: '{}',
      rafId: null,
      timerId: null,
    };
  },

  addProseMirrorPlugins() {
    const extensionStorage = this.storage;
    // ProseMirror invokes view() on its plugin spec, not on the TipTap
    // extension. Capture the editor here so every edit schedules a frame
    // even when wrapping leaves the observed container height unchanged.
    const editor = this.editor;

    return [
      new Plugin<PaginationPluginState>({
        key: paginationPluginKey,
        state: {
          init() {
            return {
              decorations: DecorationSet.empty,
              signature: '',
            };
          },
          apply(tr, value) {
            const meta = tr.getMeta(paginationPluginKey) as
              | { decorations: DecorationSet; signature: string }
              | undefined;
            if (meta) {
              return {
                decorations: meta.decorations,
                signature: meta.signature,
              };
            }
            if (tr.docChanged) {
              return {
                decorations: value.decorations.map(tr.mapping, tr.doc),
                signature: '',
              };
            }
            return value;
          },
        },
        props: {
          handleKeyDown: crossInlineBreak,
          decorations(state) {
            return paginationPluginKey.getState(state)?.decorations ?? DecorationSet.empty;
          },
        },
        view() {
          return {
            update: (_view, prevState) => {
              if (!editor || editor.isDestroyed) return;
              if (_view.state.doc !== prevState.doc && extensionStorage.metrics) {
                const paragraph = singleEditedParagraph(_view, prevState.doc);
                schedulePaginationPass(editor, extensionStorage.metrics, 0, paragraph);
              }
            },
            destroy: () => {
              if (extensionStorage.rafId !== null) {
                cancelAnimationFrame(extensionStorage.rafId);
                extensionStorage.rafId = null;
              }
              if (extensionStorage.timerId !== null) {
                window.clearTimeout(extensionStorage.timerId);
                extensionStorage.timerId = null;
              }
            },
          };
        },
      }),
    ];
  },
});
