import { Extension } from '@tiptap/core';
import { Editor } from '@tiptap/react';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { RefPaginationPlan } from '../context/PaperContext';
import { PaperSize, TemplateId } from '../types/paper';

export const PAGE_GAP_PX = 24;
const MM_TO_PX = 3.7795275591;

export interface PaginationMetrics {
  templateId: TemplateId;
  paperSize: PaperSize;
  pageWidthPx: number;
  pageHeightPx: number;
  marginTopPx: number;
  marginBottomPx: number;
  marginHPx: number;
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
  kind: 'block' | 'ref-header' | 'ref-item';
  pos: number;
  nodeSize: number;
  refNodePos?: number;
  refIdx?: number;
  height: number;
  marginTop: number;
  marginBottom: number;
  isSpanAll: boolean;
  keepWithNext: boolean;
  canSplitAcrossCols: boolean;
}

interface BlockBreakOp {
  pos: number;
  nodeSize: number;
  colBreak: boolean;
  col2PadPx: number;
  spacerHeightPx: number;
}

interface PageBreakRecord {
  pageFrom: number;
  item: FlowItem;
  col2PadPx: number;
  spacerHeightPx: number;
}

interface DomBox {
  top: number;
  bottom: number;
  left: number;
}

interface PaginationStorage {
  metrics: PaginationMetrics | null;
  lastPageCount: number;
  lastRefPlanSig: string;
  rafId: number | null;
  timerId: number | null;
  verifyRaf1: number | null;
  verifyRaf2: number | null;
  passCount: number;
  passWindowStart: number;
  lastLayoutKey: string;
  pageTightenPx: Record<number, number>;
  spacerAdjustPx: Record<number, number>;
  lastBreaks: PageBreakRecord[];
  lastItems: FlowItem[];
  verifyAttempts: number;
}

function getColumnGeometry(proseEl: HTMLElement, isTwoColumn: boolean) {
  const proseRect = proseEl.getBoundingClientRect();
  const liveScale = proseEl.offsetWidth > 0 ? proseRect.width / proseEl.offsetWidth : 1;
  const colGapPx = isTwoColumn ? 4.5 * MM_TO_PX : 0;
  const proseInnerWidth = Math.max(100, proseEl.offsetWidth - 6);
  const colWidthPx = isTwoColumn ? (proseInnerWidth - colGapPx) / 2 : proseInnerWidth;
  return { proseRect, liveScale, colGapPx, colWidthPx };
}

function measureElementBoxes(
  dom: HTMLElement,
  proseTopScaled: number,
  proseLeftScaled: number,
  colWidthPx: number,
  colGapPx: number,
  liveScale: number,
  mightSplitCols: boolean
): DomBox[] {
  const rect = dom.getBoundingClientRect();
  if (rect.height <= 0.5 && rect.width <= 0.5) {
    return [];
  }
  const top = (rect.top - proseTopScaled) / liveScale;
  const bottom = (rect.bottom - proseTopScaled) / liveScale;
  const left = (rect.left - proseLeftScaled) / liveScale;
  const w = rect.width / liveScale;

  if (!mightSplitCols || w <= colWidthPx * 1.15) {
    return [{ top, bottom, left }];
  }

  try {
    const range = document.createRange();
    range.selectNodeContents(dom);
    const rects = Array.from(range.getClientRects()).filter(
      (r) => r.height > 0.5 && r.width > 0.5
    );
    if (rects.length === 0) {
      return [{ top, bottom, left }];
    }

    const colStride = Math.max(40, colWidthPx + colGapPx);
    const buckets = new Map<number, { minTop: number; maxBottom: number; minLeft: number }>();

    for (const r of rects) {
      const relLeft = (r.left - proseLeftScaled) / liveScale;
      const rTop = (r.top - proseTopScaled) / liveScale;
      const rBottom = (r.bottom - proseTopScaled) / liveScale;
      const colIdx = Math.max(0, Math.floor((relLeft + colGapPx * 0.25) / colStride));
      const cur = buckets.get(colIdx);
      if (!cur) {
        buckets.set(colIdx, { minTop: rTop, maxBottom: rBottom, minLeft: relLeft });
      } else {
        if (rTop < cur.minTop) cur.minTop = rTop;
        if (rBottom > cur.maxBottom) cur.maxBottom = rBottom;
        if (relLeft < cur.minLeft) cur.minLeft = relLeft;
      }
    }

    const boxes = Array.from(buckets.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([, b]) => ({ top: b.minTop, bottom: b.maxBottom, left: b.minLeft }))
      .filter((b) => b.bottom > b.top);

    if (boxes.length > 0) {
      return boxes;
    }
  } catch {
    // Fallback to outer rect
  }

  return [{ top, bottom, left }];
}

function measureFlowHeight(
  dom: HTMLElement,
  proseTopScaled: number,
  proseLeftScaled: number,
  colWidthPx: number,
  colGapPx: number,
  liveScale: number,
  mightSplitCols: boolean
): number {
  const boxes = measureElementBoxes(
    dom,
    proseTopScaled,
    proseLeftScaled,
    colWidthPx,
    colGapPx,
    liveScale,
    mightSplitCols
  );
  if (boxes.length === 0) return 1;
  const total = boxes.reduce((sum, b) => sum + Math.max(0, b.bottom - b.top), 0);
  return Math.max(1, total);
}

function getFlowItemDomElement(
  editor: Editor,
  proseEl: HTMLElement,
  item: FlowItem
): HTMLElement | null {
  if (item.kind === 'ref-header') {
    const parent = editor.view.nodeDOM(item.pos);
    if (parent instanceof HTMLElement) {
      return (parent.querySelector('[data-ref-header="true"]') as HTMLElement | null) || parent;
    }
    return proseEl.querySelector('[data-ref-header="true"]') as HTMLElement | null;
  }
  if (item.kind === 'ref-item' && typeof item.refIdx === 'number') {
    const parent = editor.view.nodeDOM(item.pos);
    if (parent instanceof HTMLElement) {
      return parent.querySelector(
        `[data-ref-item-idx="${item.refIdx}"]`
      ) as HTMLElement | null;
    }
    return proseEl.querySelector(
      `[data-ref-item-idx="${item.refIdx}"]`
    ) as HTMLElement | null;
  }
  const dom = editor.view.nodeDOM(item.pos);
  return dom instanceof HTMLElement ? dom : null;
}

function collectFlowItems(
  editor: Editor,
  proseEl: HTMLElement,
  isTwoColumn: boolean
): FlowItem[] {
  const { proseRect, liveScale, colGapPx, colWidthPx } = getColumnGeometry(
    proseEl,
    isTwoColumn
  );
  const items: FlowItem[] = [];

  editor.state.doc.forEach((node, offset) => {
    const dom = editor.view.nodeDOM(offset);
    if (!dom || !(dom instanceof HTMLElement)) return;

    const style = window.getComputedStyle(dom);
    const marginTop = parseFloat(style.marginTop) || 0;
    const marginBottom = parseFloat(style.marginBottom) || 0;

    if (node.type.name === 'referencesBlock') {
      const headerEl = dom.querySelector('[data-ref-header="true"]') as HTMLElement | null;
      const refItemEls = Array.from(
        dom.querySelectorAll('[data-ref-item-idx]')
      ) as HTMLElement[];

      if (headerEl && refItemEls.length > 0) {
        const paddingTop = parseFloat(style.paddingTop) || 0;
        const headerStyle = window.getComputedStyle(headerEl);
        const headerMt = marginTop + paddingTop + (parseFloat(headerStyle.marginTop) || 0);
        const headerMb = parseFloat(headerStyle.marginBottom) || 0;
        const headerH = measureFlowHeight(
          headerEl,
          proseRect.top,
          proseRect.left,
          colWidthPx,
          colGapPx,
          liveScale,
          isTwoColumn
        );

        items.push({
          kind: 'ref-header',
          pos: offset,
          nodeSize: node.nodeSize,
          refNodePos: offset,
          refIdx: -1,
          height: headerH,
          marginTop: headerMt,
          marginBottom: headerMb,
          isSpanAll: false,
          keepWithNext: true,
          canSplitAcrossCols: false,
        });

        refItemEls.forEach((el, idx) => {
          const idxAttr = Number(el.getAttribute('data-ref-item-idx'));
          const refIdx = Number.isNaN(idxAttr) ? idx : idxAttr;
          const elStyle = window.getComputedStyle(el);
          const elMt = idx === 0 ? 0 : parseFloat(elStyle.marginTop) || 0;
          const elMb =
            (parseFloat(elStyle.marginBottom) || 0) +
            (idx === refItemEls.length - 1 ? marginBottom : 0);
          const elH = measureFlowHeight(
            el,
            proseRect.top,
            proseRect.left,
            colWidthPx,
            colGapPx,
            liveScale,
            isTwoColumn
          );

          items.push({
            kind: 'ref-item',
            pos: offset,
            nodeSize: node.nodeSize,
            refNodePos: offset,
            refIdx,
            height: elH,
            marginTop: elMt,
            marginBottom: elMb,
            isSpanAll: false,
            keepWithNext: false,
            canSplitAcrossCols: false,
          });
        });
        return;
      }
    }

    const isSpanAll =
      isTwoColumn &&
      (node.type.name === 'paperHeader' ||
        dom.classList.contains('span-all') ||
        style.columnSpan === 'all');

    const isHeading = node.type.name === 'heading';
    const breakInsideAvoid =
      isHeading ||
      isSpanAll ||
      node.type.name === 'abstractBlock' ||
      node.type.name === 'academicFigure' ||
      node.type.name === 'academicTable' ||
      node.type.name === 'academicEquation' ||
      node.type.name === 'codeBlock' ||
      node.type.name === 'blockquote';

    const canSplitAcrossCols = isTwoColumn && !breakInsideAvoid;
    const height = measureFlowHeight(
      dom,
      proseRect.top,
      proseRect.left,
      colWidthPx,
      colGapPx,
      liveScale,
      canSplitAcrossCols
    );

    items.push({
      kind: 'block',
      pos: offset,
      nodeSize: node.nodeSize,
      height,
      marginTop,
      marginBottom,
      isSpanAll,
      keepWithNext: isHeading,
      canSplitAcrossCols,
    });
  });

  return items;
}

function buildSpacerElement(heightPx: number, spanAll: boolean): HTMLElement {
  const el = document.createElement('div');
  el.setAttribute('data-pagination-spacer', 'true');
  el.setAttribute('aria-hidden', 'true');
  el.contentEditable = 'false';
  el.className = 'no-print pointer-events-none select-none';
  el.style.height = `${Math.max(0, Math.round(heightPx))}px`;
  el.style.margin = '0';
  el.style.padding = '0';
  el.style.display = 'flow-root';
  if (spanAll) {
    el.style.columnSpan = 'all';
    (el.style as CSSStyleDeclaration & { webkitColumnSpan?: string }).webkitColumnSpan = 'all';
  }
  return el;
}

function cancelVerifyPass(storage: PaginationStorage): void {
  if (storage.verifyRaf1 !== null) {
    cancelAnimationFrame(storage.verifyRaf1);
    storage.verifyRaf1 = null;
  }
  if (storage.verifyRaf2 !== null) {
    cancelAnimationFrame(storage.verifyRaf2);
    storage.verifyRaf2 = null;
  }
}

function scheduleVerifyPass(editor: Editor, metrics: PaginationMetrics): void {
  const storage = (editor.storage as unknown as Record<string, PaginationStorage | undefined>)
    .academicPagination;
  if (!storage || editor.isDestroyed) return;
  cancelVerifyPass(storage);

  storage.verifyRaf1 = requestAnimationFrame(() => {
    storage.verifyRaf1 = null;
    if (editor.isDestroyed) return;
    storage.verifyRaf2 = requestAnimationFrame(() => {
      storage.verifyRaf2 = null;
      if (!editor.isDestroyed && storage.metrics) {
        verifyRenderedPagination(editor, storage.metrics);
      }
    });
  });
}

function verifyRenderedPagination(editor: Editor, metrics: PaginationMetrics): void {
  if (!editor || editor.isDestroyed) return;
  const view = editor.view;
  if (!view || !view.dom) return;
  const proseEl = view.dom as HTMLElement;
  if (!proseEl.isConnected || proseEl.offsetWidth === 0) return;

  const storage = (editor.storage as unknown as Record<string, PaginationStorage | undefined>)
    .academicPagination;
  if (!storage) return;

  if (storage.verifyAttempts >= 8) {
    return;
  }

  const isTwoColumn = metrics.templateId === 'ieee';
  const availPageH = Math.max(
    180,
    metrics.pageHeightPx - metrics.marginTopPx - metrics.marginBottomPx
  );
  const pageStride = metrics.pageHeightPx + metrics.pageGapPx;
  const pageTop = (p: number) => p * pageStride;
  const pageBottom = (p: number) => p * pageStride + availPageH;
  // Midpoint of the desk gap in .ProseMirror-relative coordinates
  const gapMid = (p: number) =>
    p * pageStride + availPageH + metrics.marginBottomPx + metrics.pageGapPx * 0.5;

  // If any block's intrinsic measured height changed since last pass (e.g. image decoded or font swapped),
  // re-run clean analytical pagination without stale tighten offsets first.
  const freshItems = collectFlowItems(editor, proseEl, isTwoColumn);
  const heightsShifted =
    freshItems.length !== storage.lastItems.length ||
    freshItems.some((item, idx) => {
      const prev = storage.lastItems[idx];
      return !prev || Math.abs(item.height - prev.height) > 4;
    });
  if (heightsShifted) {
    storage.pageTightenPx = {};
    storage.spacerAdjustPx = {};
    storage.verifyAttempts += 1;
    runPaginationPass(editor, metrics, true);
    return;
  }

  const { proseRect, liveScale, colGapPx, colWidthPx } = getColumnGeometry(
    proseEl,
    isTwoColumn
  );
  const totalPages = Math.max(1, storage.lastPageCount);
  const maxRightLimit = isTwoColumn
    ? 2 * colWidthPx + colGapPx + 12
    : metrics.pageWidthPx;

  // 1. Check whether any real document element crosses into a bottom margin,
  //    across a desk gap, or overflows horizontally into Column 3+ on the last page.
  let firstViolatingPage = -1;
  let worstExcess = 0;

  for (const item of storage.lastItems) {
    const dom = getFlowItemDomElement(editor, proseEl, item);
    if (!dom) continue;

    const boxes = measureElementBoxes(
      dom,
      proseRect.top,
      proseRect.left,
      colWidthPx,
      colGapPx,
      liveScale,
      item.canSplitAcrossCols
    );

    for (const box of boxes) {
      if (isTwoColumn && box.left >= maxRightLimit) {
        const lastP = totalPages - 1;
        if (firstViolatingPage === -1 || lastP < firstViolatingPage) {
          firstViolatingPage = lastP;
          worstExcess = Math.max(worstExcess, 28);
        }
        continue;
      }

      // Determine which page this box starts on using the desk-gap midpoint
      let p = 0;
      while (p < totalPages - 1 && box.top > gapMid(p)) {
        p += 1;
      }
      const pBottom = pageBottom(p);

      // Crossing bottom margin or gap on page p, or overflowing past the last page bottom
      if (box.bottom > pBottom + 2.5) {
        const targetPage = Math.min(p, totalPages - 1);
        const excess = box.bottom - pageBottom(targetPage);
        if (firstViolatingPage === -1 || targetPage < firstViolatingPage) {
          firstViolatingPage = targetPage;
          worstExcess = excess;
        } else if (targetPage === firstViolatingPage) {
          worstExcess = Math.max(worstExcess, excess);
        }
      }
    }
  }

  if (firstViolatingPage >= 0) {
    const prevTighten = storage.pageTightenPx[firstViolatingPage] ?? 0;
    const step = Math.min(180, Math.max(10, Math.ceil(worstExcess) + 6));
    const nextTighten = Math.min(availPageH * 0.65, prevTighten + step);
    if (nextTighten > prevTighten + 1) {
      storage.pageTightenPx[firstViolatingPage] = nextTighten;
      // Clear downstream spacer adjustments since break positions may shift
      for (const k of Object.keys(storage.spacerAdjustPx)) {
        if (Number(k) >= firstViolatingPage) {
          delete storage.spacerAdjustPx[Number(k)];
        }
      }
      storage.verifyAttempts += 1;
      runPaginationPass(editor, metrics, true);
      return;
    }
  }

  // 2. No bottom margin / gap violations remain! Snap the first item on each
  //    subsequent page cleanly onto pageTop(p + 1) within +-1px.
  let anySpacerChanged = false;
  for (const br of storage.lastBreaks) {
    const nextEl = getFlowItemDomElement(editor, proseEl, br.item);
    if (!nextEl) continue;

    const boxes = measureElementBoxes(
      nextEl,
      proseRect.top,
      proseRect.left,
      colWidthPx,
      colGapPx,
      liveScale,
      br.item.canSplitAcrossCols
    );
    if (boxes.length === 0) continue;

    const actualTop = boxes[0].top;
    const targetTop = pageTop(br.pageFrom + 1);
    const drift = Math.round(targetTop - actualTop);

    if (Math.abs(drift) >= 2 && Math.abs(drift) <= 320) {
      const prevAdj = storage.spacerAdjustPx[br.pageFrom] ?? 0;
      const nextSpacer = Math.max(0, br.spacerHeightPx + drift);
      const effectiveDelta = nextSpacer - br.spacerHeightPx;
      if (effectiveDelta !== 0) {
        storage.spacerAdjustPx[br.pageFrom] = prevAdj + effectiveDelta;
        anySpacerChanged = true;
        break; // Correct one page break at a time top-down since downstream breaks shift
      }
    }
  }

  if (anySpacerChanged) {
    storage.verifyAttempts += 1;
    runPaginationPass(editor, metrics, true);
  }
}

export function runPaginationPass(
  editor: Editor,
  metrics: PaginationMetrics,
  fromVerify = false
): void {
  if (!editor || editor.isDestroyed) return;
  const view = editor.view;
  if (!view || !view.dom) return;

  const proseEl = view.dom as HTMLElement;
  if (!proseEl.isConnected || proseEl.offsetWidth === 0) return;

  const storage = (editor.storage as unknown as Record<string, PaginationStorage | undefined>)
    .academicPagination;
  if (!storage) return;

  const layoutKey = `${metrics.templateId}|${metrics.paperSize}|${metrics.pageWidthPx}|${metrics.pageHeightPx}`;
  if (storage.lastLayoutKey !== layoutKey) {
    storage.lastLayoutKey = layoutKey;
    storage.pageTightenPx = {};
    storage.spacerAdjustPx = {};
    storage.verifyAttempts = 0;
  }

  if (!fromVerify) {
    const now = performance.now();
    if (now - storage.passWindowStart > 350) {
      storage.passWindowStart = now;
      storage.passCount = 0;
    }
    if (storage.passCount >= 12) {
      if (storage.timerId === null) {
        storage.timerId = window.setTimeout(() => {
          storage.timerId = null;
          storage.passCount = 0;
          if (!editor.isDestroyed && storage.metrics) {
            runPaginationPass(editor, storage.metrics, false);
          }
        }, 120);
      }
      return;
    }
    storage.passCount += 1;
  }

  const isTwoColumn = metrics.templateId === 'ieee';
  const availPageH = Math.max(
    180,
    metrics.pageHeightPx - metrics.marginTopPx - metrics.marginBottomPx
  );
  const pageStride = metrics.pageHeightPx + metrics.pageGapPx;
  const pageTop = (p: number) => p * pageStride;
  const rawPageBottom = (p: number) => p * pageStride + availPageH;
  const effectivePageBottom = (p: number) =>
    Math.max(
      pageTop(p) + 120,
      rawPageBottom(p) - (storage.pageTightenPx[p] ?? 0)
    );

  const items = collectFlowItems(editor, proseEl, isTwoColumn);
  storage.lastItems = items;

  const blockOps = new Map<number, BlockBreakOp>();
  const refPlan: Record<number, RefPaginationPlan> = {};
  const breaks: PageBreakRecord[] = [];

  const ensureRefPlan = (refPos: number): RefPaginationPlan => {
    if (!refPlan[refPos]) {
      refPlan[refPos] = { colBreakBeforeIndices: [], pageBreaks: [] };
    }
    return refPlan[refPos];
  };

  const recordColBreakBefore = (item: FlowItem) => {
    if (
      item.kind === 'ref-item' &&
      typeof item.refNodePos === 'number' &&
      typeof item.refIdx === 'number' &&
      item.refIdx > 0
    ) {
      const rp = ensureRefPlan(item.refNodePos);
      if (!rp.colBreakBeforeIndices.includes(item.refIdx)) {
        rp.colBreakBeforeIndices.push(item.refIdx);
      }
      return;
    }
    const existing = blockOps.get(item.pos);
    if (existing) {
      existing.colBreak = true;
    } else {
      blockOps.set(item.pos, {
        pos: item.pos,
        nodeSize: item.nodeSize,
        colBreak: true,
        col2PadPx: 0,
        spacerHeightPx: 0,
      });
    }
  };

  const recordPageBreakBefore = (
    pageFrom: number,
    item: FlowItem,
    col2PadPx: number,
    rawSpacerHeightPx: number
  ) => {
    const spacerAdj = storage.spacerAdjustPx[pageFrom] ?? 0;
    const finalSpacerH = Math.max(0, Math.round(rawSpacerHeightPx + spacerAdj));
    const finalCol2Pad = Math.max(0, Math.round(col2PadPx));

    breaks.push({
      pageFrom,
      item,
      col2PadPx: finalCol2Pad,
      spacerHeightPx: finalSpacerH,
    });

    if (
      item.kind === 'ref-item' &&
      typeof item.refNodePos === 'number' &&
      typeof item.refIdx === 'number' &&
      item.refIdx > 0
    ) {
      const rp = ensureRefPlan(item.refNodePos);
      rp.pageBreaks.push({
        beforeIdx: item.refIdx,
        col2PadPx: finalCol2Pad,
        spacerHeightPx: finalSpacerH,
      });
      return;
    }
    const existing = blockOps.get(item.pos);
    blockOps.set(item.pos, {
      pos: item.pos,
      nodeSize: item.nodeSize,
      colBreak: existing?.colBreak ?? false,
      col2PadPx: finalCol2Pad,
      spacerHeightPx: finalSpacerH,
    });
  };

  let p = 0;

  if (!isTwoColumn) {
    let y = 0;
    let prevMb = 0;
    let atPageTop = true;

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const gap = atPageTop ? 0 : Math.max(prevMb, item.marginTop);
      const nextItem = i + 1 < items.length ? items[i + 1] : null;
      const lookaheadH =
        item.keepWithNext && nextItem
          ? Math.max(item.marginBottom, nextItem.marginTop) +
            Math.min(nextItem.height, 140)
          : 0;

      const endY = y + gap + item.height;
      const testEndY = endY + lookaheadH;

      if (!atPageTop && testEndY > effectivePageBottom(p) + 1) {
        const nextP = p + 1;
        const spacerH = Math.max(0, pageTop(nextP) - (y + prevMb + item.marginTop));
        recordPageBreakBefore(p, item, 0, spacerH);
        p = nextP;
        y = pageTop(p) + item.height;
        prevMb = item.marginBottom;
        atPageTop = false;
      } else {
        y = endY;
        prevMb = item.marginBottom;
        atPageTop = false;
      }

      while (y > rawPageBottom(p) + 1) {
        p += 1;
      }
    }
  } else {
    let zoneTopY = 0;
    let zoneIntroMb = 0;
    let activeCol: 1 | 2 = 1;
    let col1Used = 0;
    let col1PrevMb = 0;
    let col2Used = 0;
    let col2PrevMb = 0;
    let hasColBreakInZone = false;

    for (let i = 0; i < items.length; i++) {
      const item = items[i];

      if (item.isSpanAll) {
        const colsMax = Math.max(col1Used + col1PrevMb, col2Used + col2PrevMb);
        const atPageStart =
          zoneTopY === pageTop(p) && col1Used === 0 && col2Used === 0 && zoneIntroMb === 0;
        const gap = atPageStart
          ? 0
          : Math.max(col1PrevMb, col2PrevMb, zoneIntroMb, item.marginTop);
        const startY = zoneTopY + Math.max(col1Used, col2Used);

        if (!atPageStart && startY + gap + item.height > effectivePageBottom(p) + 1) {
          const nextP = p + 1;
          const col2Pad = !hasColBreakInZone
            ? Math.max(0, col1Used + col1PrevMb - (col2Used + col2PrevMb))
            : 0;
          const spacerH = Math.max(
            0,
            pageTop(nextP) - (zoneTopY + colsMax + item.marginTop)
          );
          recordPageBreakBefore(p, item, col2Pad, spacerH);
          p = nextP;
          zoneTopY = pageTop(p) + item.height;
        } else {
          zoneTopY = startY + gap + item.height;
        }

        zoneIntroMb = item.marginBottom;
        activeCol = 1;
        col1Used = 0;
        col1PrevMb = 0;
        col2Used = 0;
        col2PrevMb = 0;
        hasColBreakInZone = false;
        continue;
      }

      if (col1Used === 0 && col2Used === 0 && zoneIntroMb > 0) {
        zoneTopY += Math.max(zoneIntroMb, item.marginTop);
        zoneIntroMb = 0;
      }

      const zoneAvailH = Math.max(120, effectivePageBottom(p) - zoneTopY);
      const curUsed = activeCol === 1 ? col1Used : col2Used;
      const curPrevMb = activeCol === 1 ? col1PrevMb : col2PrevMb;
      const isColTop = curUsed === 0;
      const gap = isColTop ? 0 : Math.max(curPrevMb, item.marginTop);
      const nextItem = i + 1 < items.length ? items[i + 1] : null;
      const lookaheadH =
        item.keepWithNext && nextItem && !nextItem.isSpanAll
          ? Math.max(item.marginBottom, nextItem.marginTop) +
            Math.min(nextItem.height, 90)
          : 0;

      const itemNeeded = gap + item.height;
      const testNeeded = itemNeeded + lookaheadH;

      if (curUsed + testNeeded <= zoneAvailH + 1) {
        if (activeCol === 1) {
          col1Used += itemNeeded;
          col1PrevMb = item.marginBottom;
        } else {
          col2Used += itemNeeded;
          col2PrevMb = item.marginBottom;
        }
      } else if (isColTop) {
        if (activeCol === 1) {
          col1Used += itemNeeded;
          col1PrevMb = item.marginBottom;
        } else {
          col2Used += itemNeeded;
          col2PrevMb = item.marginBottom;
        }
      } else if (activeCol === 1) {
        const remainingCol1 = zoneAvailH - curUsed - gap;
        const remainderForCol2 = item.height - remainingCol1;
        // Respect CSS orphans: 2 / widows: 2 (~34px min in each column)
        if (
          item.canSplitAcrossCols &&
          !item.keepWithNext &&
          remainingCol1 >= 34 &&
          remainderForCol2 >= 34
        ) {
          col1Used = zoneAvailH;
          col1PrevMb = 0;
          activeCol = 2;
          col2Used = Math.max(0, remainderForCol2);
          col2PrevMb = item.marginBottom;
        } else {
          activeCol = 2;
          hasColBreakInZone = true;
          if (item.height + lookaheadH <= zoneAvailH + 1 || zoneTopY === pageTop(p)) {
            recordColBreakBefore(item);
            col2Used = item.height;
            col2PrevMb = item.marginBottom;
          } else {
            const nextP = p + 1;
            const col1Total = col1Used + col1PrevMb;
            const spacerH = Math.max(
              0,
              pageTop(nextP) - (zoneTopY + col1Total + item.marginTop)
            );
            recordPageBreakBefore(p, item, col1Total, spacerH);
            p = nextP;
            zoneTopY = pageTop(p);
            zoneIntroMb = 0;
            activeCol = 1;
            col1Used = item.height;
            col1PrevMb = item.marginBottom;
            col2Used = 0;
            col2PrevMb = 0;
            hasColBreakInZone = false;
          }
        }
      } else {
        // activeCol === 2 -> Break to Page p + 1 Left
        const nextP = p + 1;
        const col1Total = col1Used + col1PrevMb;
        const col2Total = col2Used + col2PrevMb;
        const col2Pad = !hasColBreakInZone ? Math.max(0, col1Total - col2Total) : 0;
        const zoneBottomOffset = Math.max(col1Total, col2Total);
        const spacerH = Math.max(
          0,
          pageTop(nextP) - (zoneTopY + zoneBottomOffset + item.marginTop)
        );
        recordPageBreakBefore(p, item, col2Pad, spacerH);
        p = nextP;
        zoneTopY = pageTop(p);
        zoneIntroMb = 0;
        activeCol = 1;
        col1Used = item.height;
        col1PrevMb = item.marginBottom;
        col2Used = 0;
        col2PrevMb = 0;
        hasColBreakInZone = false;
      }
    }

    // Account for last-page column height overflow if any oversized element exceeded pageBottom(p)
    const lastColHeight = Math.max(col1Used + col1PrevMb, col2Used + col2PrevMb);
    while (zoneTopY + lastColHeight > rawPageBottom(p) + 4) {
      p += 1;
    }
  }

  storage.lastBreaks = breaks;

  const totalPages = Math.max(1, p + 1);
  let stateChanged = false;
  if (storage.lastPageCount !== totalPages) {
    storage.lastPageCount = totalPages;
    stateChanged = true;
    metrics.onPageCountChange?.(totalPages);
  }

  const refPlanSig = JSON.stringify(refPlan);
  if (storage.lastRefPlanSig !== refPlanSig) {
    storage.lastRefPlanSig = refPlanSig;
    stateChanged = true;
    metrics.onRefPaginationChange?.(refPlan);
  }

  // Build deterministic signature
  const opsList = Array.from(blockOps.values()).sort((a, b) => a.pos - b.pos);
  const nextSignature = `${metrics.templateId}|${metrics.paperSize}|${opsList
    .map((o) => `${o.pos}:${o.colBreak ? 1 : 0}:${o.col2PadPx}:${o.spacerHeightPx}`)
    .join(',')}`;

  const currentPluginState = paginationPluginKey.getState(editor.state);
  if (!currentPluginState || currentPluginState.signature !== nextSignature) {
    const decorations: Decoration[] = [];
    for (const op of opsList) {
      if (op.col2PadPx > 0) {
        const padH = op.col2PadPx;
        decorations.push(
          Decoration.widget(
            op.pos,
            () => buildSpacerElement(padH, false),
            { side: -2, ignoreSelection: true }
          )
        );
      }
      if (op.spacerHeightPx > 0) {
        const spH = op.spacerHeightPx;
        decorations.push(
          Decoration.widget(
            op.pos,
            () => buildSpacerElement(spH, isTwoColumn),
            { side: -1, ignoreSelection: true }
          )
        );
      }
      if (op.colBreak && op.spacerHeightPx === 0) {
        decorations.push(
          Decoration.node(op.pos, op.pos + op.nodeSize, {
            class: 'pagination-col-break',
          })
        );
      }
    }

    const decorationSet = DecorationSet.create(editor.state.doc, decorations);
    const tr = editor.state.tr
      .setMeta(paginationPluginKey, {
        decorations: decorationSet,
        signature: nextSignature,
      })
      .setMeta('addToHistory', false);
    view.dispatch(tr);
    stateChanged = true;
  }

  if (stateChanged || !fromVerify) {
    scheduleVerifyPass(editor, metrics);
  }
}

export function schedulePaginationPass(
  editor: Editor | null,
  metrics: PaginationMetrics,
  delayMs = 0
): void {
  if (!editor || editor.isDestroyed) return;
  const storage = (editor.storage as unknown as Record<string, PaginationStorage | undefined>)
    .academicPagination;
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
        runPaginationPass(editor, storage.metrics, false);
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
      verifyRaf1: null,
      verifyRaf2: null,
      passCount: 0,
      passWindowStart: 0,
      lastLayoutKey: '',
      pageTightenPx: {},
      spacerAdjustPx: {},
      lastBreaks: [],
      lastItems: [],
      verifyAttempts: 0,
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
              extensionStorage.passCount = 0;
              extensionStorage.verifyAttempts = 0;
              extensionStorage.pageTightenPx = {};
              extensionStorage.spacerAdjustPx = {};
              return {
                decorations: value.decorations.map(tr.mapping, tr.doc),
                signature: value.signature,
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
              cancelVerifyPass(extensionStorage);
            },
          };
        },
      }),
    ];
  },
});
