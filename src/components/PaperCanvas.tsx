import { areas,positions,pageSettings,pageText,pagePrintStyle } from '../extensions/PageHeaderFooter';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Editor, EditorContent, useEditorState } from '@tiptap/react';
import { TextSelection } from '@tiptap/pm/state';
import { Upload } from 'lucide-react';
import { RefPaginationPlan } from '../context/PaperContext';
import {
  PAGE_GAP_PX,
  PaginationMetrics,
  markChangedLabel,
  pendingInsert,
  pendingParagraphWrap,
  sameFragments,
  schedulePaginationPass,
  tableMovedDuringWrap,
} from '../extensions/PaginationExtension';
import { PaperSize, TemplateId } from '../types/paper';

interface PaperCanvasProps {
  editor: Editor | null;
  templateId: TemplateId;
  paperSize: PaperSize;
  zoom: number;
  onFitZoom: (zoom:number)=>void;
  onChangeZoom?: (nextZoom: number) => void;
  isViewMode?: boolean;
  onPageCountChange: (pages: number) => void;
  onRefPaginationChange?: (plan: Record<number, RefPaginationPlan>) => void;
  onDropImageFile: (files: File[]) => void;
  onClearSelection: () => void;
  onClearBlockSelection?: () => void;
}

const MIN_ZOOM = 25;
const MAX_ZOOM = 200;

function clampZoom(value: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value));
}

// 1mm = 3.7795275591px at 96dpi
const MM_TO_PX = 3.7795275591;

// A paragraph can wrap across columns or pages. Use the individual painted
// lines, since a block's bounding box can cover both columns and the page gap.
function placeMarginCaret(editor: Editor, x: number, y: number, page: DOMRect, viewport: DOMRect) {
  const { view } = editor;
  const root = view.dom;
  const doc = root.ownerDocument;
  const middle = page.left + page.width / 2;
  const columns = getComputedStyle(root).columnCount === '2';
  const range = doc.createRange();
  const visibleTop = Math.max(page.top, viewport.top);
  const visibleBottom = Math.min(page.bottom, viewport.bottom);
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
    acceptNode(node) {
      if (node instanceof HTMLElement && node.matches('p,h1,h2,h3,h4,li,pre')) {
        const bounds = node.getBoundingClientRect();
        if (bounds.bottom < visibleTop || bounds.top > visibleBottom) return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  let best: { rect: DOMRect; field: HTMLElement | null; dy: number; dx: number } | undefined;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    // An empty paragraph (including a new blank paper) has only a trailing BR.
    const blank = node.nodeName === 'BR' && node.parentElement?.childNodes.length === 1;
    if (!blank && (node.nodeType !== Node.TEXT_NODE || !node.textContent?.trim())) continue;
    const parent = node.parentElement;
    if (!parent?.isContentEditable) continue;
    const host = parent.closest<HTMLElement>('[contenteditable="true"], [contenteditable="plaintext-only"]');
    const field = host === root ? null : host;
    range.selectNodeContents(node);
    for (const rect of blank ? parent.getClientRects() : range.getClientRects()) {
      const cy = (rect.top + rect.bottom) / 2;
      if (!rect.width || cy < page.top || cy > page.bottom || cy < viewport.top || cy > viewport.bottom) continue;
      if (columns && !parent.closest('.span-all') &&
          (x < middle ? rect.left >= middle : rect.right <= middle)) continue;
      const dy = Math.abs(cy - y);
      const dx = Math.max(rect.left - x, x - rect.right, 0);
      if (!best || dy < best.dy - 1 || (Math.abs(dy - best.dy) <= 1 && dx < best.dx)) {
        best = { rect, field, dy, dx };
      }
    }
  }
  if (!best) return;
  const { rect, field } = best;
  const left = Math.max(rect.left + 0.25, Math.min(x, rect.right - 0.25));
  const top = (rect.top + rect.bottom) / 2;
  if (field) {
    // Title and abstract have independent contenteditable selections.
    const caret = doc.caretPositionFromPoint?.(left, top);
    if (!caret || !field.contains(caret.offsetNode)) return;
    field.focus({ preventScroll: true });
    doc.getSelection()?.collapse(caret.offsetNode, caret.offset);
    return;
  }
  const hit = view.posAtCoords({ left, top });
  if (!hit || !view.state.doc.resolve(hit.pos).parent.inlineContent) return;
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, hit.pos)));
  view.focus();
}

export const PaperCanvas: React.FC<PaperCanvasProps> = ({
  editor,
  templateId,
  paperSize,
  zoom,
  onFitZoom,
  onChangeZoom,
  isViewMode = false,
  onPageCountChange,
  onRefPaginationChange,
  onDropImageFile,
  onClearSelection,
  onClearBlockSelection,
}) => {
  const mainRef = useRef<HTMLElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  const zoomRef = useRef(zoom);
  const visualZoomRef = useRef(zoom);
  const targetZoomRef = useRef(zoom);
  const anchorPointRef = useRef<{ x: number; y: number } | null>(null);
  const isGestureAnimatingRef = useRef(false);
  const rafIdRef = useRef<number | null>(null);
  const commitTimerRef = useRef<number | null>(null);
  const onChangeZoomRef = useRef(onChangeZoom);
  const onPageCountChangeRef = useRef(onPageCountChange);
  const onRefPaginationChangeRef = useRef(onRefPaginationChange);

  const settings=useEditorState({editor,selector:({editor})=>pageSettings(editor?.state.doc.attrs)});
  const marginFont=templateId==='slr'?'Georgia':'Times New Roman';
  const [pageCount, setPageCount] = useState(1);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  const pageWidthMm = paperSize === 'a4' ? 210 : 215.9;
  const pageHeightMm = paperSize === 'a4' ? 297 : 279.4;
  const pageWidthPx = Math.round(pageWidthMm * MM_TO_PX);
  const pageHeightPx = Math.round(pageHeightMm * MM_TO_PX);

  // Authentic margins per academic template (aligned 1:1 with @page in index.css / App.tsx)
  const marginTopMm = templateId === 'ieee' ? 19 : templateId === 'slr' ? 22 : 25.4;
  const marginBottomMm = templateId === 'ieee' ? 25 : templateId === 'slr' ? 22 : 25.4;
  const marginHMm = templateId === 'ieee' ? 14.3 : templateId === 'slr' ? 22 : 25.4;
  const marginTopPx = marginTopMm * MM_TO_PX;
  const marginBottomPx = marginBottomMm * MM_TO_PX;
  const marginTop = `${marginTopMm}mm`;
  const marginBottom = `${marginBottomMm}mm`;
  const marginH = `${marginHMm}mm`;

  const pageStridePx = pageHeightPx + PAGE_GAP_PX;
  const totalCanvasHeightPx = pageCount * pageHeightPx + (pageCount - 1) * PAGE_GAP_PX;
  const baseWidthPx = pageWidthPx;
  const baseHeightPx = totalCanvasHeightPx;
  const baseDimsRef = useRef({ width: baseWidthPx, height: baseHeightPx });
  baseDimsRef.current = { width: baseWidthPx, height: baseHeightPx };

  zoomRef.current = zoom;
  onChangeZoomRef.current = onChangeZoom;
  onPageCountChangeRef.current = onPageCountChange;
  onRefPaginationChangeRef.current = onRefPaginationChange;

  const handlePaginationPages = useCallback((pages: number) => {
    setPageCount(pages);
    onPageCountChangeRef.current(pages);
  }, []);

  const handleRefPagination = useCallback((plan: Record<number, RefPaginationPlan>) => {
    onRefPaginationChangeRef.current?.(plan);
  }, []);

  useEffect(() => {
    // Sync external zoom changes (buttons, slider, keyboard shortcuts) when not mid-gesture
    if (!isGestureAnimatingRef.current) {
      visualZoomRef.current = zoom;
      targetZoomRef.current = zoom;
    }
  }, [zoom]);

  useEffect(() => {
    onPageCountChangeRef.current(pageCount);
  }, [pageCount]);

  // Drive live block & reference pagination whenever editor content, template, or geometry changes
  useEffect(() => {
    const contentEl = contentRef.current;
    if (!contentEl || !editor || editor.isDestroyed) return;

    let laidOutHeight=0;
    const metrics: PaginationMetrics = {
      templateId,
      pageWidthPx,
      pageHeightPx,
      marginTopPx,
      marginBottomPx,
      pageGapPx: PAGE_GAP_PX,
      onPageCountChange: handlePaginationPages,
      onRefPaginationChange: handleRefPagination,
      onLayout:()=>{
        laidOutHeight=contentEl.offsetHeight;
        // Consume synchronous row moves before the mutation observer treats
        // them as another edit. Still track newly mounted node views.
        observeChanges(mo.takeRecords(), true);
      },
    };

    schedulePaginationPass(editor, metrics, 0);

    let width=0;
    const ro = new ResizeObserver(entries => {
      // Moving rows and bibliography entries changes the observed wrapper
      // sizes. The completed pass already recorded those final fragments.
      const changes = entries.filter(({target}) => {
        if (!(target instanceof HTMLElement)) return true;
        if (pendingInsert(editor,target) || sameFragments(target)) return false;
        return !target.matches('.node-academicTable > [data-node-view-wrapper]') ||
          !tableMovedDuringWrap(editor, target);
      });
      if (!changes.length) return;
      const content=changes.find(entry=>entry.target===contentEl);
      const heightOnly=changes.length===1 && content && (!width || content.contentRect.width===width);
      if(content)width=content.contentRect.width;
      // A wrapping line already has a scheduled layout. The resulting
      // height change must not force a second pass while the user types.
      if(heightOnly&&(pendingParagraphWrap(editor)||Math.round(content.contentRect.height)===laidOutHeight))return;
      schedulePaginationPass(editor, metrics, 16);
    });

    // Algorithm captions use a CSS counter. Crossing 9/10 can wrap the
    // caption without a text mutation in that algorithm's DOM.
    const wrapper = '[data-node-view-wrapper], .sd-algorithm';
    // Inline labels report a 0 x 0 box even when they wrap. Reattaching
    // one on paste would otherwise invalidate the entire layout cache.
    const observeWrapper = (el: Element) => {
      if (el instanceof HTMLSpanElement) return;
      if (contentEl.contains(el)) ro.observe(el);
      else ro.unobserve(el);
    };
    ro.observe(contentEl);
    contentEl.querySelectorAll(wrapper).forEach(observeWrapper);

    const handleMediaLoad = (e: Event) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'IMG' || target.tagName === 'SVG')) {
        const block = target.closest<HTMLElement>(wrapper);
        if (block && pendingInsert(editor,block)) return;
        schedulePaginationPass(editor, metrics, 16);
      }
    };
    contentEl.addEventListener('load', handleMediaLoad, true);
    contentEl.addEventListener('error', handleMediaLoad, true);

    // ProseMirror already schedules document edits. Its own decorations
    // (including continuation lines) must not trigger a second measurement.
    // Watch React's independently rendered fields, and only visit changed
    // subtrees so removed figures and tables aren't retained by the observer.
    const observeChanges = (mutations: MutationRecord[], paginating = false) => {
      let changed = false;
      for (const {target, addedNodes, removedNodes} of mutations) {
        // Renumbering a reference can change its width without a paper edit.
        if (target instanceof Text) {
          const label = target.parentElement?.closest<HTMLElement>('span[data-node-view-wrapper]');
          if (label && !markChangedLabel(editor,label)) changed = true;
        }
        if (!(target instanceof Element) || target instanceof HTMLTextAreaElement ||
            target.hasAttribute('data-pagination-spacer')) continue;
        const inField = target.closest(wrapper);
        for (const node of [...addedNodes, ...removedNodes]) {
          if (!(node instanceof Element) || node.hasAttribute('data-pagination-spacer')) continue;
          if (inField instanceof HTMLElement && !target.closest('.rich-cell') &&
              !(paginating && target.closest('[data-table-layout]')) && !pendingInsert(editor,inField)) changed = true;
          if (node.matches(wrapper)) observeWrapper(node);
          if (node.childElementCount) node.querySelectorAll(wrapper).forEach(observeWrapper);
        }
      }
      if (changed) schedulePaginationPass(editor, metrics, 24);
    };
    const mo = new MutationObserver(records => observeChanges(records));
    mo.observe(contentEl, { childList: true, characterData: true, subtree: true });

    const onFontLoad = () => schedulePaginationPass(editor, metrics);
    document.fonts?.addEventListener('loadingdone', onFontLoad);

    return () => {
      document.fonts?.removeEventListener('loadingdone', onFontLoad);
      contentEl.removeEventListener('load', handleMediaLoad, true);
      contentEl.removeEventListener('error', handleMediaLoad, true);
      mo.disconnect();
      ro.disconnect();
    };
  }, [
    editor,
    templateId,
    paperSize,
    pageWidthPx,
    pageHeightPx,
    marginTopPx,
    marginBottomPx,
    isViewMode,
    handlePaginationPages,
    handleRefPagination,
  ]);

  useEffect(() => {
    const container = mainRef.current;
    if (!container) return;

    const applyDomZoom = (nextZoom: number, prevZoom: number) => {
      const wrapperEl = wrapperRef.current;
      const sheetEl = sheetRef.current;
      if (!wrapperEl || !sheetEl) return;

      const { width: bw, height: bh } = baseDimsRef.current;
      const prevScale = prevZoom / 100;
      const nextScale = nextZoom / 100;

      wrapperEl.style.width = `${(bw * nextScale).toFixed(2)}px`;
      wrapperEl.style.height = `${(bh * nextScale).toFixed(2)}px`;
      sheetEl.style.transform = nextScale === 1 ? 'none' : `scale(${nextScale})`;

      const anchor = anchorPointRef.current;
      if (anchor && prevScale > 0 && nextScale !== prevScale) {
        const ratio = nextScale / prevScale;
        const rect = container.getBoundingClientRect();
        const offsetY = anchor.y - rect.top;
        const contentY = container.scrollTop + offsetY;
        container.scrollTop = Math.max(0, contentY * ratio - offsetY);

        if (container.scrollWidth > container.clientWidth) {
          const offsetX = anchor.x - rect.left;
          const contentX = container.scrollLeft + offsetX;
          container.scrollLeft = Math.max(0, contentX * ratio - offsetX);
        }
      }
    };

    const commitFinalZoom = () => {
      const finalZoom = clampZoom(Math.round(targetZoomRef.current));
      const prev = visualZoomRef.current;
      visualZoomRef.current = finalZoom;
      targetZoomRef.current = finalZoom;
      applyDomZoom(finalZoom, prev);
      if (sheetRef.current) {
        sheetRef.current.style.willChange = 'auto';
      }
      isGestureAnimatingRef.current = false;
      if (finalZoom !== zoomRef.current) {
        zoomRef.current = finalZoom;
        onChangeZoomRef.current?.(finalZoom);
      }
    };

    const scheduleCommitZoom = (delayMs: number) => {
      if (commitTimerRef.current !== null) {
        window.clearTimeout(commitTimerRef.current);
      }
      commitTimerRef.current = window.setTimeout(() => {
        commitTimerRef.current = null;
        if (rafIdRef.current === null) {
          commitFinalZoom();
        } else {
          scheduleCommitZoom(60);
        }
      }, delayMs);
    };

    let lastTime = 0;
    let activeSmoothing = 0.75;
    const stepAnimation = (now: number) => {
      const dt = lastTime ? Math.min(32, now - lastTime) : 16.67;
      lastTime = now;

      const current = visualZoomRef.current;
      const target = targetZoomRef.current;
      const diff = target - current;

      if (Math.abs(diff) < 0.08) {
        if (current !== target) {
          visualZoomRef.current = target;
          applyDomZoom(target, current);
        }
        rafIdRef.current = null;
        lastTime = 0;
        return;
      }

      // Frame-rate independent exponential smoothing
      const factor = 1 - Math.pow(activeSmoothing, dt / 16.67);
      const next = current + diff * factor;
      visualZoomRef.current = next;
      applyDomZoom(next, current);
      rafIdRef.current = requestAnimationFrame(stepAnimation);
    };

    const driveZoomTo = (
      nextTarget: number,
      anchor: { x: number; y: number } | null,
      isContinuousPinch = false
    ) => {
      const clamped = clampZoom(nextTarget);
      targetZoomRef.current = clamped;
      anchorPointRef.current = anchor;
      isGestureAnimatingRef.current = true;
      activeSmoothing = isContinuousPinch ? 0.35 : 0.75;
      if (sheetRef.current) {
        sheetRef.current.style.willChange = 'transform';
      }

      if (rafIdRef.current === null) {
        lastTime = 0;
        rafIdRef.current = requestAnimationFrame(stepAnimation);
      }

      scheduleCommitZoom(isContinuousPinch ? 110 : 140);
    };

    const handleWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      e.stopPropagation();

      let dy = e.deltaY;
      if (e.deltaMode === 1) dy *= 32;
      else if (e.deltaMode === 2) dy *= 400;
      if (dy === 0) return;

      const anchor = { x: e.clientX, y: e.clientY };
      const isTrackpadPinch = e.deltaMode === 0 && Math.abs(dy) < 50;

      if (isTrackpadPinch) {
        const next = targetZoomRef.current * Math.exp(-dy * 0.01);
        driveZoomTo(next, anchor, true);
      } else {
        // Mouse wheel (Ctrl/Cmd + Wheel): smooth eased step per notch
        const notches = Math.max(-2.5, Math.min(2.5, -dy / 100));
        const next = targetZoomRef.current + notches * 12;
        driveZoomTo(next, anchor, false);
      }
    };

    // macOS Safari trackpad pinch gestures
    let gestureStartZoom = zoomRef.current;
    const handleGestureStart = (e: Event) => {
      e.preventDefault();
      gestureStartZoom = visualZoomRef.current;
    };
    const handleGestureChange = (e: Event) => {
      e.preventDefault();
      const ge = e as Event & { scale?: number; clientX?: number; clientY?: number };
      if (typeof ge.scale === 'number') {
        const anchor =
          typeof ge.clientX === 'number' && typeof ge.clientY === 'number'
            ? { x: ge.clientX, y: ge.clientY }
            : null;
        driveZoomTo(gestureStartZoom * ge.scale, anchor, true);
      }
    };
    const handleGestureEnd = (e: Event) => {
      e.preventDefault();
    };

    // 2-finger touchscreen pinch gestures
    let touchStartDist = 0;
    let touchStartZoom = zoomRef.current;
    const getTouchDist = (t1: Touch, t2: Touch) =>
      Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        touchStartDist = getTouchDist(e.touches[0], e.touches[1]);
        touchStartZoom = visualZoomRef.current;
      }
    };
    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && touchStartDist > 0) {
        e.preventDefault();
        const dist = getTouchDist(e.touches[0], e.touches[1]);
        const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
        const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
        driveZoomTo(touchStartZoom * (dist / touchStartDist), { x: midX, y: midY }, true);
      }
    };
    const handleTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        touchStartDist = 0;
      }
    };

    container.addEventListener('wheel', handleWheel, { passive: false });
    container.addEventListener('gesturestart', handleGestureStart, { passive: false });
    container.addEventListener('gesturechange', handleGestureChange, { passive: false });
    container.addEventListener('gestureend', handleGestureEnd, { passive: false });
    container.addEventListener('touchstart', handleTouchStart, { passive: true });
    container.addEventListener('touchmove', handleTouchMove, { passive: false });
    container.addEventListener('touchend', handleTouchEnd, { passive: true });

    return () => {
      if (rafIdRef.current !== null) cancelAnimationFrame(rafIdRef.current);
      if (commitTimerRef.current !== null) window.clearTimeout(commitTimerRef.current);
      container.removeEventListener('wheel', handleWheel);
      container.removeEventListener('gesturestart', handleGestureStart);
      container.removeEventListener('gesturechange', handleGestureChange);
      container.removeEventListener('gestureend', handleGestureEnd);
      container.removeEventListener('touchstart', handleTouchStart);
      container.removeEventListener('touchmove', handleTouchMove);
      container.removeEventListener('touchend', handleTouchEnd);
    };
  }, []);

  useEffect(()=>{
    const main=mainRef.current!;
    const observer=new ResizeObserver(([entry])=>{
      const available=entry.contentRect.width;
      if(available>0)onFitZoom(Math.min(100,clampZoom(Math.floor(100*available/pageWidthPx))));
    });
    observer.observe(main);
    return ()=>observer.disconnect();
  },[pageWidthPx,onFitZoom]);

  const scale = zoom / 100;

  const handleDragOver = (e: React.DragEvent) => {
    if (e.dataTransfer.types.includes('Files')) {
      e.preventDefault();
      setIsDraggingFile(true);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    setIsDraggingFile(false);
    const files = Array.from(e.dataTransfer.files).filter(file=>file.type.startsWith('image/'));
    if (files.length) {
      e.preventDefault();
      onDropImageFile(files);
    }
  };

  const handlePaperMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isViewMode || e.button !== 0 || !editor || editor.isDestroyed) return;
    const target = e.target as HTMLElement;
    const background = target === e.currentTarget || target.closest('[data-page-card]');
    if (!background && !target.matches('.paper-prose, [data-pagination-spacer]')) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = rect.width / pageWidthPx;
    const localY = (e.clientY - rect.top) / ratio;
    const pageY = localY % pageStridePx;
    if (!background && pageY >= marginTopPx && pageY < pageHeightPx - marginBottomPx) return;
    e.preventDefault();
    e.stopPropagation();
    onClearBlockSelection?.();
    if (pageY >= pageHeightPx || !mainRef.current) return;
    const page = new DOMRect(rect.left, rect.top + (localY - pageY) * ratio, rect.width, pageHeightPx * ratio);
    placeMarginCaret(editor, e.clientX, e.clientY, page, mainRef.current.getBoundingClientRect());
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if(e.button!==0||!e.isPrimary)return;
    const target=e.target as HTMLElement;
    const sheet=sheetRef.current;
    // Portalled dialogs and editor controls keep the selection they act on.
    if(!sheet||!e.currentTarget.contains(target)||target.closest('button, input, textarea, select, .no-print'))return;
    const box=sheet.getBoundingClientRect();
    const y=(e.clientY-box.top)*pageWidthPx/box.width;
    if(!sheet.contains(target)||y%pageStridePx>=pageHeightPx){
      if(e.pointerType==='mouse')e.preventDefault();
      onClearSelection();
      return;
    }
    if(!target.closest('[data-node-view-wrapper]'))onClearBlockSelection?.();
  };

  // Editing changes statistics and file state frequently. Reuse the page
  // backgrounds until a visible page setting changes.
  const pageCards = React.useMemo(() => Array.from({ length: pageCount }, (_, i) => {
      const topPx = i * pageStridePx;
      return (
        <div
          key={i}
          data-page-card="true"
          aria-hidden="true"
          className="paper-page-card"
          style={{
            top: `${topPx}px`,
            height: `${pageHeightPx}px`,
          }}
        >
          {!isViewMode && (
            <div className="paper-margin-guide pointer-events-none absolute inset-0">
              <div
                className="absolute border-r border-b border-slate-300/75 w-3 h-3"
                style={{
                  top: marginTop,
                  left: marginH,
                  transform: 'translate(-100%, -100%)',
                }}
              />
              <div
                className="absolute border-l border-b border-slate-300/75 w-3 h-3"
                style={{
                  top: marginTop,
                  right: marginH,
                  transform: 'translate(100%, -100%)',
                }}
              />
              <div
                className="absolute border-r border-t border-slate-300/75 w-3 h-3"
                style={{
                  bottom: marginBottom,
                  left: marginH,
                  transform: 'translate(-100%, 100%)',
                }}
              />
              <div
                className="absolute border-l border-t border-slate-300/75 w-3 h-3"
                style={{
                  bottom: marginBottom,
                  right: marginH,
                  transform: 'translate(100%, 100%)',
                }}
              />
            </div>
          )}

          {settings&&(!settings.skipFirst||i>0)&&areas.map(area=>(
            <div key={area} data-page-area={area} className="absolute grid items-center text-[10pt] text-slate-800"
              style={{left:marginH,right:marginH,fontFamily:marginFont,
                ...(area==='header'?{top:0,height:marginTop}:{bottom:0,height:marginBottom})}}>
              {positions.map(pos=><span key={pos} style={{gridArea:'1/1',textAlign:pos,whiteSpace:'pre'}}>
                {pageText(settings[area][pos],i+1,pageCount)}
              </span>)}
            </div>
          ))}
          {!isViewMode && templateId !== 'apa' && !settings && (
            <div className="paper-page-guide pointer-events-none absolute top-2.5 right-4 text-[10px] font-mono-tabular text-slate-400">
              {paperSize.toUpperCase()} · Page {i + 1}
            </div>
          )}
        </div>
      );
    }), [
    pageCount, pageStridePx, pageHeightPx, isViewMode, templateId, paperSize,
    marginTop, marginBottom, marginH, marginFont, settings,
  ]);

  return (
    <main
      ref={mainRef}
      onPointerDownCapture={handleCanvasPointerDown}
      onDragOver={isViewMode ? undefined : handleDragOver}
      onDragLeave={isViewMode ? undefined : () => setIsDraggingFile(false)}
      onDrop={isViewMode ? undefined : handleDrop}
      className={`paper-viewport print-reset-layout flex-1 min-w-0 overflow-auto relative flex px-2 sm:px-4 xl:px-8 ${
        isViewMode ? 'bg-[#cfd7e3] pt-16 pb-10' : 'bg-[#e6ebf2] py-6'
      }`}
    >
      {/* Drag-and-drop overlay */}
      {isDraggingFile && (
        <div className="no-print fixed inset-0 z-40 pointer-events-none flex items-center justify-center bg-blue-950/20 backdrop-blur-[1px]">
          <div className="bg-white border-2 border-dashed border-blue-900 rounded-lg px-8 py-6 shadow-xl flex flex-col items-center gap-2 text-blue-950">
            <Upload className="w-8 h-8 text-blue-900" />
            <div className="text-sm font-semibold">
              Drop image to import as numbered Academic Figure
            </div>
          </div>
        </div>
      )}

      {/* Zoom outer sizing box */}
      <div
        ref={wrapperRef}
        className="paper-zoom-wrapper relative mx-auto shrink-0"
        style={{
          width: `${Math.round(baseWidthPx * scale)}px`,
          height: `${Math.round(baseHeightPx * scale)}px`,
        }}
      >
        <div
          ref={sheetRef}
          onMouseDownCapture={handlePaperMouseDown}
          className={`paper-sheet paper-template-${templateId} ${
            isViewMode ? 'paper-view-mode' : ''
          } origin-top-left`}
          style={{
            width: `${pageWidthPx}px`,
            minHeight: `${totalCanvasHeightPx}px`,
            padding: `${marginTop} ${marginH} ${marginBottom} ${marginH}`,
            transform: scale === 1 ? undefined : `scale(${scale})`,
          }}
        >
          {settings&&<style media="print">{pagePrintStyle(settings,marginFont)}</style>}
          {/* Distinct Separated Page Cards */}
          {pageCards}

          {/* TipTap WYSIWYG Document Content */}
          <div ref={contentRef} className="relative z-10">
            <EditorContent editor={editor} />
          </div>
        </div>
      </div>
    </main>
  );
};
