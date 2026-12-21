import { Extension } from '@tiptap/core';
import { Editor } from '@tiptap/react';
import { DOMSerializer, type Node as PaperNode } from '@tiptap/pm/model';
import type { EditorView, NodeViewConstructor } from '@tiptap/pm/view';
import { Plugin, PluginKey, Selection, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { flushSync } from 'react-dom';
import { RefPaginationPlan } from '../context/PaperContext';
import { TemplateId } from '../types/paper';
import { measureTable, updateTableLayout } from './tablePagination';
import {
  changedFlow, editedFlow, editHeightAttr, heightAttr, isList, listBlocks, measurableParagraph, ParagraphProbe, setFlowHeight,
  sizeTypingFragment, typingFragment,
  type FlowItem, type MeasuredFlow, type ParagraphCut,
} from './paragraphFlow';

export const PAGE_GAP_PX = 24;

export interface PaginationMetrics {
  templateId: TemplateId;
  pageWidthPx: number;
  pageHeightPx: number;
  marginTopPx: number;
  marginBottomPx: number;
  pageGapPx: number;
  noteHeights?:number[];
  onPageCountChange?: (pages: number) => void;
  onRefPaginationChange?: (plan: Record<number, RefPaginationPlan>) => void;
  onLayout?: () => void;
}

interface PaginationPluginState {
  decorations: DecorationSet;
  typing?: DecorationSet;
  signature: string;
}

export const paginationPluginKey = new PluginKey<PaginationPluginState>('academicPagination');


interface PaginationStorage {
  flow?: MeasuredFlow;
  balanced?: Map<HTMLElement, SpanStart>;
  editedBlock?: HTMLElement;
  settleId?: number;
  wrapStarted?: number;
  metrics: PaginationMetrics | null;
  lastPageCount: number;
  lastRefPlanSig: string;
  rafId: number | null;
  timerId: number | null;
}

// Cache only geometry, never document text. Existing decorations are mapped
// through each transaction even when the line count stays the same.
const flowSizes = new WeakMap<HTMLElement, DOMRect[]>();
const textHeights = new WeakMap<HTMLElement, number>();

// Use the schema's ordinary markup and content DOM. Only the screen height
// attribute is private to the view, so real edits still reach ProseMirror.
const textBlockView: NodeViewConstructor = (node, view) => {
  const {dom, contentDOM} = DOMSerializer.renderSpec(
    view.dom.ownerDocument, node.type.spec.toDOM!(node)
  );
  return {
    dom, contentDOM,
    ignoreMutation: m => m.type === 'attributes' && m.target === dom &&
      (m.attributeName === heightAttr || m.attributeName === editHeightAttr),
  };
};

function checkContainedHeight(prose: HTMLElement, block: HTMLElement, scale: number) {
  // With one text run the ink height changes only at a line wrap. Once
  // verified, avoid even a temporary measuring element on ordinary keys.
  if (block.childNodes.length === 1 && block.firstChild?.nodeType === Node.TEXT_NODE) {
    const range = document.createRange();
    range.selectNodeContents(block);
    const ink = range.getBoundingClientRect().height / scale;
    if (Math.abs(ink - (textHeights.get(block) ?? -1)) < 0.05) return true;
    textHeights.set(block, ink);
  } else {
    textHeights.delete(block);
  }
  const probe = new ParagraphProbe(prose);
  try {
    const height = probe.copy(block).getBoundingClientRect().height / scale;
    if (Math.abs(height - Number(block.getAttribute(heightAttr))) < 0.05) return true;
    setFlowHeight(block, height);
    return false;
  } finally {
    probe.destroy();
  }
}


export function sameFragments(element: HTMLElement) {
  const before = flowSizes.get(element);
  if (!before) return false;
  const now = element.getClientRects();
  return before.length === now.length && before.every((r, i) =>
    Math.abs(r.width - now[i].width) < 0.05 && Math.abs(r.height - now[i].height) < 0.05);
}

function singleEditedBlock(view: EditorView, before: PaperNode) {
  const doc = view.state.doc;
  if (before.childCount !== doc.childCount || !before.sameMarkup(doc)) return;
  const start = before.content.findDiffStart(doc.content);
  if (start === null) return;
  const at = doc.resolve(start);
  if (!at.depth && at.nodeAfter &&
      ['academicTable', 'abstractBlock', 'paperHeader'].includes(at.nodeAfter.type.name) &&
      document.activeElement?.matches('input,textarea,[contenteditable=true],[contenteditable=plaintext-only]')) {
    const previous = before.nodeAt(start);
    const next = at.nodeAfter;
    // Only the focused field changed. A taller abstract or a wrapped table
    // row will change the painted fragments and still trigger pagination.
    if (previous?.type === next.type && previous.attrs.id === next.attrs.id &&
        previous.attrs.rows?.length === next.attrs.rows?.length &&
        previous.attrs.headerRows?.length === next.attrs.headerRows?.length &&
        before.content.findDiffEnd(doc.content)?.b === start + next.nodeSize) {
      const outer = view.nodeDOM(start);
      if (outer instanceof HTMLElement && outer.contains(document.activeElement)) {
        return outer.querySelector<HTMLElement>(':scope > [data-node-view-wrapper]') ?? undefined;
      }
    }
    return;
  }
  if (!['paragraph','heading','codeBlock'].includes(at.parent.type.name)) return;
  const old = before.resolve(start);
  if (at.depth !== old.depth || at.start() !== old.start()) return;
  for (let i = 1; i < at.depth; i++) {
    if (!at.node(i).sameMarkup(old.node(i)) || at.node(i).childCount !== old.node(i).childCount) return;
  }
  const previous = old.parent;
  if (!at.parent.sameMarkup(previous)) return;
  // A note may have changed or disappeared without changing the line
  // height. Its reserved space at the foot of the page still needs updating.
  if (previous.content.content.some(n => n.type.name === 'paperNote') ||
      at.parent.content.content.some(n => n.type.name === 'paperNote')) return;
  const end = before.content.findDiffEnd(doc.content);
  if (!end || end.b > at.end() || end.a > at.start() + previous.content.size) return;
  const element = view.nodeDOM(at.before());
  if (at.parent.type.name !== 'codeBlock' && (!measurableParagraph(at.parent) || !measurableParagraph(previous))) return;
  return element instanceof HTMLElement ? element : undefined;
}

function getStorage(editor: Editor) {
  return (editor.storage as unknown as Record<string, PaginationStorage | undefined>)
    .academicPagination;
}

export function pendingParagraphWrap(editor:Editor){
  return getStorage(editor)?.wrapStarted!=null;
}

// Text inside an inline node view is rendered by React (or by the note
// counter), outside the transaction that changed the target's numbering.
export function markChangedLabel(editor: Editor, label: HTMLElement) {
  const storage = getStorage(editor);
  const flow = storage?.flow;
  if (!flow || flow.doc === editor.state.doc) return false;
  const block = label.closest<HTMLElement>('p,h1,h2,h3,h4');
  if (!block || block.closest('[data-node-view-wrapper]')) return false;
  if (storage.wrapStarted == null && label.matches('span') && storage.metrics) {
    // A same-height edit of a heading can still wrap its reference.
    settleParagraphs(editor, storage, true);
  }
  return true;
}

// A mounted insert reports its initial size before the delayed layout.
// That pass will read its latest size. Existing blocks, fonts and changes
// outside the pending edit must still invalidate the cached measurements.
export function pendingInsert(editor: Editor, element: HTMLElement) {
  const storage = getStorage(editor);
  if (storage?.wrapStarted == null || !storage.flow) return false;
  if (flowSizes.has(element)) {
    // Adding/removing cells changes the size of an existing table. The
    // pending edit already measures this table, including all row groups.
    if (!element.matches('.node-academicTable > *')) return false;
    const item = storage.flow.items.find(i=>i.element===element);
    if (!item?.table || item.pos >= editor.state.doc.content.size) return false;
    const node = editor.state.doc.nodeAt(item.pos);
    return node !== item.node && node?.type === item.node.type && node.attrs.id === item.node.attrs.id;
  }
  return element.matches('.node-academicTable > *, .node-academicFigure > *, .node-academicEquation > *, .sd-algorithm, .node-paperHeader > *, .node-abstractBlock > *, [data-references-block]') &&
    changedFlow(storage.flow.doc, editor.state.doc)?.structural;
}

// While mapped breaks are still on screen, removing several lines can
// temporarily shift the first fragment of a table into another column.
// Its rows remain valid for the pending pass if only prose changed.
export function tableMovedDuringWrap(editor: Editor, element: HTMLElement) {
  const storage = getStorage(editor);
  if (storage?.wrapStarted == null || !storage.flow) return false;
  const previous = flowSizes.get(element);
  const width = previous?.[0]?.width;
  const boxes = element.getClientRects();
  // A whole table changing height can be a renumbered caption. Only
  // discard the resize when a table actually occupied multiple fragments.
  if (previous?.length === 1 && boxes.length === 1) return false;
  return !!width && boxes.length > 0 && [...boxes].every(box => Math.abs(box.width - width) < 0.05) &&
    !!changedFlow(storage.flow.doc, editor.state.doc);
}

// Index the direct children once. Repeated nodeDOM(pos) calls for every
// block would walk the preceding siblings again and again on long papers.
function blockElements(view: EditorView) {
  const children: HTMLElement[] = [];
  for (const child of view.dom.children) {
    if (!(child instanceof HTMLElement) || child.classList.contains('ProseMirror-widget')) continue;
    children.push(child);
  }
  const blocks = new Map<number, HTMLElement>();
  if (children.length === view.state.doc.childCount) {
    view.state.doc.forEach((_node, pos, index) => blocks.set(pos, children[index]));
  }
  return blocks;
}

// The outer React renderer can have only zero-height fragments around a
// column spanner. NodeViewWrapper owns the visible box and its margins.
function collectFlowItems(editor: Editor, twoColumns: boolean, scale: number): FlowItem[] {
  const items: FlowItem[] = [];
  const blocks = blockElements(editor.view);
  let refBlock = -1;
  let previousBottom = editor.view.dom.getBoundingClientRect().top;

  editor.state.doc.forEach((node, pos) => {
    if (node.type.name === 'referencesBlock') refBlock++;
    const outer = blocks.get(pos) ?? editor.view.nodeDOM(pos);
    if (!(outer instanceof HTMLElement)) return;
    const block = outer.firstElementChild?.hasAttribute('data-node-view-wrapper')
      ? outer.firstElementChild as HTMLElement : outer;

    const add = (element: HTMLElement, keepWithNext: boolean, refIndex?: number,
      position = pos, child = node) => {
      const rect = element.getBoundingClientRect();
      items.push({
        element,
        pos: position,
        node: child,
        nodeSize: child.nodeSize,
        gap: (rect.top - previousBottom) / scale,
        height: rect.height / scale,
        spanAll: twoColumns && !child.isTextblock && getComputedStyle(element).columnSpan === 'all',
        keepWithNext,
        refIndex,
        refBlock,
        table: node.type.name === 'academicTable' ? measureTable(block, scale) : undefined,
      });
      previousBottom = rect.bottom;
    };

    if (isList(node)) {
      for (const {node:child, pos:position, breakBefore} of listBlocks(node, pos)) {
        const dom = editor.view.nodeDOM(position);
        if (dom instanceof HTMLElement) {
          add(dom, child.type.name === 'heading', undefined, position, child);
          items[items.length - 1].breakBefore = breakBefore;
        }
      }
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

interface Break {
  pos: number;
  nodeSize: number;
  pageGap?: number;
  line?: ParagraphCut['line'];
}

type Glyph = (offset: number, side: number) => {top: number; bottom: number; right: number};

// Store offsets within the paragraph. An edit on page one may move every
// later position while leaving all those line breaks exactly where they were.
function splitParagraph(
  editor: Editor, item: FlowItem, start: number, available: number, scale: number,
  template: TemplateId, probe?: ParagraphProbe
): ParagraphCut | null | undefined {
  const saved = item.cuts?.get(start);
  if (saved && Math.abs(saved.available - available) < 0.01) return saved.cut;
  const remember = (cut: ParagraphCut | null) => {
    (item.cuts ??= new Map()).set(start, {available, cut});
    return cut;
  };
  const lineHeight = parseFloat(getComputedStyle(item.element).lineHeight);
  // Keep two lines on each side. Reserve extra leading for larger text.
  let reserve = start > 0 ? lineHeight : 0;
  for (const run of item.element.querySelectorAll('[style*="font-size"]')) {
    reserve = Math.max(reserve, parseFloat(getComputedStyle(run).lineHeight) - lineHeight);
  }
  const limit = Math.min(start + available - reserve, item.height - 2 * lineHeight);
  if (limit < start + 2 * lineHeight - 0.5) return remember(null);

  const coords: Glyph | undefined = probe ? probe.coordinates(item) :
    (offset, side) => editor.view.coordsAtPos(item.pos + 1 + offset, side);
  if (!coords) return undefined;
  const box = (probe ? probe.copy(item.element) : item.element).getBoundingClientRect();
  let lo = 0, hi = item.node.content.size;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    const glyph = coords(mid, 1);
    const leading = Math.max(0, lineHeight - (glyph.bottom - glyph.top) / scale);
    if ((glyph.bottom - box.top) / scale + leading / 2 <= limit + 0.5) lo = mid + 1;
    else hi = mid;
  }
  if (!lo || lo === item.node.content.size) return remember(null);
  const previous = coords(lo - 1, 1);
  const next = coords(lo, 1);
  const height = ((previous.bottom + next.top) / 2 - box.top) / scale;
  if (height <= start + lineHeight) return remember(null);
  const alignment = item.node.attrs.textAlign;
  const justify = alignment === 'justify' || (!alignment && ['ieee','imrad','slr'].includes(template));
  const line = justify ? continuationLine(item.node, lo, scale, box.right, coords) : undefined;
  return remember({offset: lo, height, line});
}

// A block widget makes Chromium treat the preceding line as a paragraph
// ending. Restore its justification without modifying text or print layout.
function continuationLine(node: PaperNode, offset: number, scale: number, edge: number, coords: Glyph) {
  const text = node.textBetween(0, offset, '', '\ufffc');
  const to = text.trimEnd().length;
  if (!to) return;
  const last = coords(to - 1, 1);
  const extra = (edge - coords(to, -1).right) / scale;
  if (extra < 0.5) return;
  let from = 0, high = to - 1;
  while (from < high) {
    const mid = (from + high) >>> 1;
    if (coords(mid, 1).bottom <= last.top) from = mid + 1;
    else high = mid;
  }
  const line = text.slice(from, to);
  const spaces = line.match(/ /g)?.length ?? 0;
  if (!spaces || offset - to > 1 || /[\t\ufffc\u00a0]| {2}/.test(line)) return;
  // Keep trailing whitespace editable. Chromium replaces a collapsed space
  // before a block widget when the user types immediately in front of it.
  return {from, to, spacing: (extra - 0.3) / spaces};
}

interface SpanStart {
  page: number;
  top: number;
  linearTop: number;
  gap: number;
}

function planPagination(editor: Editor, metrics: PaginationMetrics, scale: number,
  balanced?: Map<HTMLElement, SpanStart>, reuse?: {items: FlowItem[]; probe: ParagraphProbe}) {
  const twoColumns = metrics.templateId === 'ieee';
  const usableHeight = metrics.pageHeightPx - metrics.marginTopPx - metrics.marginBottomPx;
  let pageHeight=usableHeight-(metrics.noteHeights?.[0]||0);
  const stride = metrics.pageHeightPx + metrics.pageGapPx;
  const items = reuse?.items ?? collectFlowItems(editor, twoColumns, scale);
  let needFullLayout = false;
  const breaks: Break[] = [];
  const references: Record<number, RefPaginationPlan> = {};
  const spans = new Map<HTMLElement, SpanStart>();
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
      pageHeight=usableHeight-(metrics.noteHeights?.[pages-1]||0);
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
    if (needFullLayout) return;
    if(index && items[index-1].element.hasAttribute('data-manual-break'))advance(item,true);
    // Chromium balances the last run of columns before a full-width block,
    // even with column-fill:auto. In the linear measurement that same run
    // can be almost twice as tall. Use the actual break on the second pass.
    if (item.spanAll && !right && y > columnTop && index && !items[index - 1].spanAll) {
      const start = balanced?.get(item.element);
      const linearTop = y + item.gap;
      if (start?.page === pages && Math.abs(start.linearTop - linearTop) < 0.5 &&
          start.top > columnTop + item.gap) {
        y = Math.min(y, start.top - item.gap);
      }
      spans.set(item.element, { page: pages, top: y + item.gap, linearTop, gap: item.gap });
    }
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
        ? splitParagraph(editor, item, consumed, pageHeight - y - gap, scale, metrics.templateId, reuse?.probe)
        : null;
      if (split === undefined) {
        needFullLayout = true;
        return;
      }
      if (split) {
        y += gap + split.height - consumed;
        consumed = split.height;
      } else if (y === 0) {
        // An indivisible block taller than an empty page cannot be moved again.
        break;
      }
      const fitsRight = item.height - consumed + keep <= pageHeight - columnTop;
      const newPage = !twoColumns || right || (!split && (y === columnTop || !fitsRight));
      const first = item.pos + 1;
      advance(item, newPage, split ? first + split.offset : undefined);
      if (split?.line) {
        const {from, to, spacing} = split.line;
        breaks[breaks.length - 1].line = {from: first + from, to: first + to, spacing};
      }
      gap = 0;
    }
    y += gap + item.height - consumed;
  });
  if (needFullLayout) return;
  const tables = items.flatMap(({table}) =>
    table && table.root.dataset.tableLayout !== JSON.stringify(table.breaks) ? [table] : []);
  return { pages, breaks, references, tables, spans, items };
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
  }, { side: -1, marks: [], ignoreSelection: true, inlineBreak: !nodeSize, key: `${className}-${!!nodeSize}-${pageGap}` });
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
  const notes=Array.from(prose.querySelectorAll<HTMLElement>('[data-paper-note]'));
  notes.forEach((el,i)=>{
    if (el.textContent === String(i+1)) return;
    el.textContent = String(i+1);
    if (!markChangedLabel(editor,el)) storage.flow = undefined;
  });
  sheet.querySelectorAll('.paper-notes').forEach(el=>el.remove());
  const stride = metrics.pageHeightPx + metrics.pageGapPx;
  // Reuse verified offsets so resize observers don't toggle the same breaks
  // back and forth. Check them against live boxes even if the lengths match.
  window.clearTimeout(storage.settleId);
  storage.settleId = undefined;
  storage.wrapStarted=undefined;
  let result = applyPagination(editor, metrics, storage, scale, storage.balanced);
  storage.balanced = undefined;
  // A second plan may reserve space for a footnote or balance columns.
  // It can use the same natural heights while the measured views survive.
  const reusable = () => result.items.every(item => item.element.isConnected && (!item.table || item.table.root.isConnected))
    ? result.items : undefined;
  // Balancing above one full-width block can move the next block to a
  // different page or column. Recheck the new plan until the offsets agree,
  // bounded by the number of blocks that can propagate such a change.
  const limit = result.spans.size ? result.items.filter(item => item.spanAll).length : 0;
  for (let pass = 0; pass < limit && result.spans.size; pass++) {
    const origin = prose.getBoundingClientRect().top;
    const balanced = new Map<HTMLElement, SpanStart>();
    let changed = false;
    for (const [element, start] of result.spans) {
      const outer = element.parentElement;
      if (!outer || !element.isConnected) continue;
      const previous = outer.previousElementSibling;
      // If the linear plan already pushed this block to a fresh page,
      // measure where the spacer began and allow for the block margin.
      const moved = previous && previous.classList.contains('pagination-page-break');
      const edge = moved ? previous : element;
      const top = (edge.getBoundingClientRect().top - origin) / scale -
        (start.page - 1) * stride + (moved ? start.gap : 0);
      if (top > 0 && top + 2 < start.linearTop) balanced.set(element, { ...start, top });
      if (Math.abs((balanced.get(element)?.top ?? start.linearTop) - start.top) > 0.5) changed = true;
    }
    storage.balanced = balanced;
    if (!changed) break;
    // Column balancing changes the available space, not the natural block
    // sizes. Only remeasure if a view was replaced in the previous pass.
    result = applyPagination(editor, metrics, storage, scale, balanced, reusable());
  }
  if(notes.length){
    const heights:number[]=[];
    for(let pass=0;pass<4;pass++){
      sheet.querySelectorAll('.paper-notes').forEach(el=>el.remove());
      const groups=new Map<number,string[]>();
      const top=sheet.getBoundingClientRect().top;
      for(const el of notes){
        const page=Math.max(0,Math.floor((el.getBoundingClientRect().top-top)/scale/stride));
        const lines=groups.get(page)||[];
        lines.push(el.textContent+'. '+el.title);
        groups.set(page,lines);
      }
      let reflow=false;
      for(const [page,lines] of groups){
        const box=document.createElement('aside');
        box.className='paper-notes';
        box.textContent=lines.join('\n');
        box.style.left=box.style.right=getComputedStyle(sheet).paddingLeft;
        sheet.append(box);
        const height=box.offsetHeight;
        const printable=metrics.pageHeightPx-metrics.marginTopPx-metrics.marginBottomPx;
        box.style.setProperty('--print-note-top',((page+1)*printable-height-5)+'px');
        box.style.top=page*stride+metrics.pageHeightPx-metrics.marginBottomPx-height+'px';
        if(height+10>(heights[page]||0)){
          heights[page]=Math.min(height+10,metrics.pageHeightPx/2);
          reflow=true;
        }
      }
      if(!reflow||pass===3)break;
      result=applyPagination(editor,{...metrics,noteHeights:heights},storage,scale,storage.balanced,reusable());
    }
  }
  // Natural single-column heights are not comparable to the painted fragments
  // of a paragraph split by a page, a list or a balanced column set.
  storage.flow = result.items.length >= 12 || result.items.some(item=>item.table)
    ? {doc: editor.state.doc, items: result.items, contain: result.contain} : undefined;
  for (const item of result.items) {
    const {element,node} = item;
    if (node.isTextblock && node.content.content.some(n=>['paperNote','crossReference','citationNode'].includes(n.type.name))) {
      item.labelText = element.textContent;
    }
    if (node.isTextblock || element.matches('[data-node-view-wrapper], .sd-algorithm')) {
      textHeights.delete(element);
      flowSizes.set(element, [...element.getClientRects()]);
    }
  }
  // A bibliography is measured entry by entry, but observed as one block.
  for (const block of prose.querySelectorAll<HTMLElement>('[data-references-block]')) {
    flowSizes.set(block, [...block.getClientRects()]);
  }
  if (followCaret && view.hasFocus() && view.state.selection.eq(selection) && !visible()) {
    view.dispatch(view.state.tr.scrollIntoView().setMeta('addToHistory', false));
  }
  metrics.onLayout?.();
}

function applyPagination(editor: Editor, metrics: PaginationMetrics, storage: PaginationStorage,
  scale: number, balanced?: Map<HTMLElement, SpanStart>, measured?: FlowItem[]) {
  const prose = editor.view.dom;
  let plan: ReturnType<typeof planPagination>;
  if (measured || (storage.flow && storage.flow.doc !== editor.state.doc)) {
    const probe = new ParagraphProbe(prose);
    try {
      // Row groups were measured once. Each candidate plan owns new cuts.
      const items = measured
        ? measured.map(item => item.table ? {...item, table: {...item.table, breaks: []}} : item)
        : editedFlow(editor.view, storage.flow!, probe, scale);
      if (items) plan = planPagination(editor, metrics, scale, balanced, {items, probe});
    } finally {
      probe.destroy();
    }
  }
  storage.flow = undefined;
  if (!plan) {
    prose.setAttribute('data-measuring', '');
    try {
      // The live view can measure every node type, including inline atoms.
      plan = planPagination(editor, metrics, scale, balanced)!;
    } finally {
      prose.removeAttribute('data-measuring');
    }
  }

  const refSignature = JSON.stringify(plan.references);
  // This pass runs in an animation frame. Commit React's reference breaks
  // and page cards before measuring the ProseMirror spacers for this paint.
  if (storage.lastPageCount !== plan.pages || storage.lastRefPlanSig !== refSignature || plan.tables.length) {
    // A growing cell can move to a different table element. Restore the
    // selection after React reparents its row, before the next keystroke.
    const active = document.activeElement;
    const cell = active?.closest('.rich-cell');
    const table = cell && plan.tables.find(t=>t.root.contains(cell));
    const selection = table && cell ? {
      root:table.root, label:cell.getAttribute('aria-label'),
      range:(active as HTMLElement & {editor:Editor}).editor.state.selection.toJSON(),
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
      const field = Array.from(selection.root.querySelectorAll<HTMLElement>('.rich-cell'))
        .find(el => el.getAttribute('aria-label') === selection.label);
      field?.focus({preventScroll:true});
      const nested=field?.querySelector<HTMLElement & {editor:Editor}>('.ProseMirror')?.editor;
      if(nested){
        nested.view.dispatch(nested.state.tr.setSelection(Selection.fromJSON(nested.state.doc,selection.range)));
      }
    }
  }
  const signature = JSON.stringify(plan.breaks);
  if (paginationPluginKey.getState(editor.state)?.signature !== signature) {
    const rules = plan.breaks.map(breakDecoration);
    for (const {line, pos, nodeSize, pageGap} of plan.breaks) {
      // Mark the block directly. A sibling selector after the spacer makes
      // Chromium restyle the entire editor when a paragraph is added or removed.
      if (nodeSize && pageGap !== undefined) {
        rules.push(Decoration.node(pos, pos + nodeSize, {class: 'pagination-page-start'}));
      }
      if (!line) continue;
      rules.push(Decoration.inline(line.from, line.to, {
        class: 'continuation-line', style: `--continuation-spacing:${line.spacing}px`,
      }, {continuation: true}));
      if (line.to < pos) rules.push(Decoration.inline(line.to, pos, {
        class: 'continuation-space',
      }, {continuation: true}));
    }
    const decorations = DecorationSet.create(editor.state.doc, rules);
    editor.view.dispatch(editor.state.tr
      .setMeta(paginationPluginKey, { decorations, signature })
      .setMeta('addToHistory', false));
  }

  // Redrawing decorations can reuse a different DOM node for identical
  // paragraphs. Apply size hints to the final nodes, never to old siblings.
  const blocks = blockElements(editor.view);
  const contain = metrics.templateId === 'ieee' && plan.items.length >= 40 &&
    CSS.supports('contain-intrinsic-block-size', 'attr(data-flow-height px)');
  for (const item of plan.items) {
    if (!item.node.isTextblock) continue;
    const element = blocks.get(item.pos) ?? editor.view.nodeDOM(item.pos);
    if (!(element instanceof HTMLElement)) continue;
    item.element = element;
    if (item.node.type.name !== 'paragraph' && item.node.type.name !== 'heading') continue;
    if (element.hasAttribute(editHeightAttr)) element.removeAttribute(editHeightAttr);
    const whole = contain && item.height > 0 && item.height < metrics.pageHeightPx / 2 &&
      measurableParagraph(item.node) && !element.querySelector('[data-pagination-spacer]');
    setFlowHeight(element, whole ? item.height : undefined);
  }
  const stride = metrics.pageHeightPx + metrics.pageGapPx;
  alignPages(prose, stride, scale);
  return {...plan, contain};
}

export function flushPagination(editor: Editor | null) {
  if (!editor || editor.isDestroyed) return;
  const storage = getStorage(editor);
  if (!storage?.metrics) return;
  if (storage.timerId !== null) window.clearTimeout(storage.timerId);
  if (storage.rafId !== null) cancelAnimationFrame(storage.rafId);
  storage.timerId = storage.rafId = null;
  storage.flow = undefined;
  storage.editedBlock = undefined;
  runPaginationPass(editor, storage.metrics);
}

export function schedulePaginationPass(
  editor: Editor | null, metrics: PaginationMetrics, delayMs = 0,
): void {
  if (!editor || editor.isDestroyed) return;
  const storage = getStorage(editor);
  // External geometry changes (fonts, media, paper size, view mode) invalidate
  // measurements, even when they arrive during a queued document edit.
  if (storage) {
    storage.flow = undefined;
    // A delayed edit already has a deadline. Fold media and resize events
    // into it so an invalidation cannot force a full pass between keys.
    if (delayMs > 0 && storage.wrapStarted != null && storage.settleId != null) return;
  }
  queuePagination(editor, metrics, delayMs);
}

// Let focused text edits paint with the mapped breaks first. Reflow after a
// pause, or after four seconds if continuous input keeps changing the height.
function settleParagraphs(editor: Editor, storage: PaginationStorage, wrap: boolean) {
  const now = performance.now();
  if (wrap) storage.wrapStarted ??= now;
  const wait = storage.wrapStarted == null ? 250 : Math.min(220, Math.max(0, storage.wrapStarted + 4000 - now));
  window.clearTimeout(storage.settleId);
  storage.settleId = window.setTimeout(() => {
    if (storage.metrics) queuePagination(editor, storage.metrics);
  }, wait);
}

function queuePagination(
  editor: Editor | null,
  metrics: PaginationMetrics,
  delayMs = 0,
  editedBlock?: HTMLElement
): void {
  if (!editor || editor.isDestroyed) return;
  const storage = getStorage(editor);
  if (!storage) return;

  storage.metrics = metrics;
  // Combining events for different blocks rules out the single-block shortcut.
  if (storage.rafId === null && storage.timerId === null) storage.editedBlock = editedBlock;
  else if (storage.editedBlock !== editedBlock) storage.editedBlock = undefined;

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
      const block = storage.editedBlock;
      storage.editedBlock = undefined;
      if (storage.metrics && !editor.isDestroyed) {
        if (block?.isConnected) {
          if (paginationPluginKey.getState(editor.state)?.typing) {
            const sheet = editor.view.dom.closest('.paper-sheet');
            const scale = sheet && sheet.getBoundingClientRect().width / storage.metrics.pageWidthPx;
            if (scale) sizeTypingFragment(block, scale);
          }
          let fits = sameFragments(block);
          if (block.hasAttribute(heightAttr)) {
            const prose = editor.view.dom;
            const sheet = prose.closest('.paper-sheet');
            const scale = sheet && sheet.getBoundingClientRect().width / storage.metrics.pageWidthPx;
            if (!scale) return;
            fits = checkContainedHeight(prose, block, scale) && fits;
          }
          const paragraph=block.matches('p,h1,h2,h3,h4,pre');
          const wrap=paragraph&&!fits&&editor.state.doc.childCount>=60&&editor.view.hasFocus();
          const justify=paragraph&&fits&&block.querySelector('[data-pagination-spacer]');
          if(paragraph&&(wrap||storage.wrapStarted!=null||justify)){
            settleParagraphs(editor, storage, wrap);
            return;
          }
          if(fits)return;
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
              const decorations = value.decorations.map(tr.mapping, tr.doc);
              const typing = extensionStorage.flow?.contain && !editor.view.composing
                ? typingFragment(tr, decorations) : undefined;
              return {
                decorations, typing,
                signature: '',
              };
            }
            if (tr.selectionSet && value.typing) return {decorations: value.decorations, signature: ''};
            return value;
          },
        },
        props: {
          // A size hint per paragraph in DecorationSet makes the editor scan
          // every hint for every child on each key. Keep it on the view only.
          nodeViews: {paragraph: textBlockView, heading: textBlockView},
          handleKeyDown: crossInlineBreak,
          decorations(state) {
            const current = paginationPluginKey.getState(state);
            return current?.typing ?? current?.decorations ?? DecorationSet.empty;
          },
        },
        view() {
          return {
            update: (_view, prevState) => {
              if (!editor || editor.isDestroyed) return;
              if (_view.state.doc !== prevState.doc && extensionStorage.metrics) {
                const block = singleEditedBlock(_view, prevState.doc);
                // Let the edit paint before settling mapped breaks. A delete
                // button can move focus away from the paper during the edit.
                const change = !block && extensionStorage.flow &&
                  changedFlow(extensionStorage.flow.doc, _view.state.doc);
                const removing = !block && _view.state.doc.content.size < prevState.doc.content.size &&
                  (_view.state.doc.firstChild === prevState.doc.firstChild || _view.state.doc.lastChild === prevState.doc.lastChild) &&
                  (extensionStorage.flow || extensionStorage.wrapStarted != null);
                if (removing || change && (change.structural || (_view.state.doc.childCount >= 60 && _view.hasFocus()))) {
                  settleParagraphs(editor, extensionStorage, true);
                } else {
                  queuePagination(editor, extensionStorage.metrics, 0, block);
                }
              }
            },
            destroy: () => {
              extensionStorage.flow = undefined;
              window.clearTimeout(extensionStorage.settleId);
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
