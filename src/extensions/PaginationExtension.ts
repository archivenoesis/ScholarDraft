import { Extension } from '@tiptap/core';
import { Editor } from '@tiptap/react';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { RefPaginationPlan } from '../context/PaperContext';
import { TemplateId } from '../types/paper';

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
  gap: number;
  height: number;
  spanAll: boolean;
  keepWithNext: boolean;
  refIndex?: number;
}

interface PaginationStorage {
  metrics: PaginationMetrics | null;
  lastPageCount: number;
  lastRefPlanSig: string;
  rafId: number | null;
  timerId: number | null;
  alignId: number | null;
}

function getStorage(editor: Editor) {
  return (editor.storage as unknown as Record<string, PaginationStorage | undefined>)
    .academicPagination;
}

// The outer React renderer can have only zero-height fragments around a
// column spanner. NodeViewWrapper owns the visible box and its margins.
function collectFlowItems(editor: Editor, twoColumns: boolean, scale: number): FlowItem[] {
  const items: FlowItem[] = [];
  let previousBottom = editor.view.dom.getBoundingClientRect().top;

  editor.state.doc.forEach((node, pos) => {
    const outer = editor.view.nodeDOM(pos);
    if (!(outer instanceof HTMLElement)) return;
    const block = outer.querySelector<HTMLElement>(':scope > [data-node-view-wrapper]') ?? outer;

    const add = (element: HTMLElement, keepWithNext: boolean, refIndex?: number) => {
      const rect = element.getBoundingClientRect();
      items.push({
        element,
        pos,
        nodeSize: node.nodeSize,
        gap: (rect.top - previousBottom) / scale,
        height: rect.height / scale,
        spanAll: twoColumns && getComputedStyle(element).columnSpan === 'all',
        keepWithNext,
        refIndex,
      });
      previousBottom = rect.bottom;
    };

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

  function advance(item: FlowItem, nextPage: boolean, inlinePos?: number) {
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

    if (item.refIndex !== undefined && item.refIndex > 0) {
      const plan = references[item.pos] ??= { colBreakBeforeIndices: [], pageBreaks: [] };
      if (pageGap === undefined) plan.colBreakBeforeIndices.push(item.refIndex);
      else plan.pageBreaks.push({ beforeIdx: item.refIndex, spacerHeightPx: pageGap });
    } else {
      breaks.push({
        pos: inlinePos ?? item.pos,
        nodeSize: inlinePos === undefined ? item.nodeSize : 0,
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
      const lines = 2 * parseFloat(getComputedStyle(next.element).lineHeight);
      height += next.gap + (next.element.tagName === 'P' && next.height >= 2 * lines
        ? lines : next.height);
    }
    return height;
  }

  items.forEach((item, index) => {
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
        y += gap + split.height - consumed;
        consumed = split.height;
      } else if (y === 0) {
        // An indivisible block taller than an empty page cannot be moved again.
        break;
      }
      const fitsRight = item.height - consumed + keep <= pageHeight - columnTop;
      const newPage = !twoColumns || right || (!split && (y === columnTop || !fitsRight));
      advance(item, newPage, split?.pos);
      gap = 0;
    }
    y += gap + item.height - consumed;
  });
  return { pages, breaks, references };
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
  }, { side: -1, marks: [], ignoreSelection: true, key: `${className}-${pos}-${pageGap}` });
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

  let plan: ReturnType<typeof planPagination>;
  prose.setAttribute('data-measuring', '');
  try {
    plan = planPagination(editor, metrics, scale);
  } finally {
    prose.removeAttribute('data-measuring');
  }

  if (storage.lastPageCount !== plan.pages) {
    storage.lastPageCount = plan.pages;
    metrics.onPageCountChange?.(plan.pages);
  }
  const refSignature = JSON.stringify(plan.references);
  if (storage.lastRefPlanSig !== refSignature) {
    storage.lastRefPlanSig = refSignature;
    metrics.onRefPaginationChange?.(plan.references);
  }
  const signature = JSON.stringify(plan.breaks);
  if (paginationPluginKey.getState(editor.state)?.signature !== signature) {
    const decorations = DecorationSet.create(editor.state.doc, plan.breaks.map(breakDecoration));
    editor.view.dispatch(editor.state.tr
      .setMeta(paginationPluginKey, { decorations, signature })
      .setMeta('addToHistory', false));
  }

  // Reference breaks render through React instead of ProseMirror.
  const stride = metrics.pageHeightPx + metrics.pageGapPx;
  if (storage.alignId !== null) cancelAnimationFrame(storage.alignId);
  storage.alignId = requestAnimationFrame(() => {
    storage.alignId = null;
    if (!editor.isDestroyed && prose.isConnected && !window.matchMedia('print').matches) {
      alignPages(prose, stride, sheet.getBoundingClientRect().width / metrics.pageWidthPx);
    }
  });
}

export function schedulePaginationPass(
  editor: Editor | null,
  metrics: PaginationMetrics,
  delayMs = 0
): void {
  if (!editor || editor.isDestroyed) return;
  const storage = getStorage(editor);
  if (!storage) return;

  storage.metrics = metrics;

  if (storage.rafId !== null) {
    cancelAnimationFrame(storage.rafId);
    storage.rafId = null;
  }
  if (storage.timerId !== null) {
    window.clearTimeout(storage.timerId);
    storage.timerId = null;
  }

  const enqueueRaf = () => {
    storage.rafId = requestAnimationFrame(() => {
      storage.rafId = null;
      if (storage.metrics && !editor.isDestroyed) {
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

export const PaginationExtension = Extension.create<Record<string, never>, PaginationStorage>({
  name: 'academicPagination',

  addStorage() {
    return {
      metrics: null,
      lastPageCount: 1,
      lastRefPlanSig: '{}',
      rafId: null,
      timerId: null,
      alignId: null,
    };
  },

  addProseMirrorPlugins() {
    const extensionStorage = this.storage;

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
          decorations(state) {
            return paginationPluginKey.getState(state)?.decorations ?? DecorationSet.empty;
          },
        },
        view() {
          return {
            update: (_view, prevState) => {
              const editor = this.editor;
              if (!editor || editor.isDestroyed) return;
              if (_view.state.doc !== prevState.doc && extensionStorage.metrics) {
                schedulePaginationPass(editor, extensionStorage.metrics, 0);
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
              if (extensionStorage.alignId !== null) cancelAnimationFrame(extensionStorage.alignId);
            },
          };
        },
      }),
    ];
  },
});
