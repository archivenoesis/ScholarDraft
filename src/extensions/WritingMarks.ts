import { paginationPluginKey } from './PaginationExtension';
import { researchMarks } from './ResearchHighlights';
import { Extension, type Editor } from '@tiptap/core';
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import type { Warning } from '../utils/writingChecks';

interface Marks {
  decorations: DecorationSet;
  useHighlights: boolean;
}
const key = new PluginKey<Marks>('writingMarks');
const highlightName = 'writing-suggestion';

// Overlapping inline decorations fragment the selected AI passage. Keep
// positions mapped, then restore the suggestions when the overlay clears.
function visibleMarks(state: EditorState) {
  const overlay = researchMarks.getState(state);
  if (!overlay || overlay === DecorationSet.empty) return key.getState(state);
}

type Suggestion = {range: Range; id: string; title: string};
const painted = new WeakMap<Element, Suggestion[]>();

function hit(event: MouseEvent) {
  const paragraph = event.target instanceof Element && event.target.closest('p');
  const suggestions = paragraph && painted.get(paragraph);
  if (!suggestions) return;
  const {clientX: x, clientY: y} = event;
  for (const item of suggestions) {
    for (const box of item.range.getClientRects()) {
      if (box.left <= x && x <= box.right && box.top <= y && y <= box.bottom) return item;
    }
  }
}

export function writingRuleAt(event: MouseEvent) {
  const mark = event.target instanceof Element && event.target.closest<HTMLElement>('[data-writing-rule]');
  return mark ? mark.dataset.writingRule : hit(event)?.id;
}

// Thousands of inline spans fragment otherwise continuous text and make
// typing, selection and page layout scale with the total suggestion count.
// Keep the complete position index, but only paint ranges near the viewport.
function paintSuggestions(view: EditorView) {
  const visible = new Set<Element>();
  const observed = new Set<Element>();
  let frame = 0;
  let current: Highlight | undefined;
  let title: string | undefined;
  const host = view.dom.parentElement;
  const setTitle = (next?: string) => {
    if (title === next || !host) return;
    if (title && host.title === title) host.removeAttribute('title');
    if (next && !host.title) host.title = next;
    title = next;
  };
  const hover = (event: MouseEvent) => setTitle(hit(event)?.title);
  const leave = () => setTitle();
  view.dom.addEventListener('mousemove', hover);
  view.dom.addEventListener('mouseleave', leave);

  const paint = () => {
    frame = 0;
    const state = visibleMarks(view.state);
    if (!state?.useHighlights) return;
    const highlight = new Highlight();
    for (const paragraph of visible) {
      painted.delete(paragraph);
      if (!view.dom.contains(paragraph)) continue;
      const start = view.posAtDOM(paragraph, 0);
      const end = view.posAtDOM(paragraph, paragraph.childNodes.length);
      const items: Suggestion[] = [];
      for (const mark of state.decorations.find(start, end)) {
        if (mark.from < start || mark.to > end) continue;
        const from = view.domAtPos(mark.from, 1);
        const to = view.domAtPos(mark.to, -1);
        const range = document.createRange();
        range.setStart(from.node, from.offset);
        range.setEnd(to.node, to.offset);
        highlight.add(range);
        items.push({range, id: mark.spec.id, title: mark.spec.title});
      }
      if (items.length) painted.set(paragraph, items);
    }
    CSS.highlights.set(highlightName, highlight);
    current = highlight;
  };
  const queue = () => { frame ||= requestAnimationFrame(paint); };
  const observer = new IntersectionObserver(entries => {
    for (const {target, isIntersecting} of entries) {
      if (isIntersecting && observed.has(target)) visible.add(target);
      else {
        visible.delete(target);
        painted.delete(target);
      }
    }
    queue();
  }, {root: view.dom.closest('.paper-viewport'), rootMargin: '500px 0px'});

  const refresh = () => {
    for (const el of observed) {
      if (view.dom.contains(el)) continue;
      painted.delete(el);
      visible.delete(el);
      observer.unobserve(el);
      observed.delete(el);
    }
    for (const el of view.dom.querySelectorAll('p')) {
      if (observed.has(el) || el.closest('[data-node-view-wrapper]')) continue;
      observed.add(el);
      observer.observe(el);
    }
    queue();
  };
  refresh();
  return {
    refresh,
    destroy() {
      observer.disconnect();
      cancelAnimationFrame(frame);
      if (current && CSS.highlights.get(highlightName) === current) CSS.highlights.delete(highlightName);
      for (const el of visible) painted.delete(el);
      view.dom.removeEventListener('mousemove', hover);
      view.dom.removeEventListener('mouseleave', leave);
      leave();
    },
  };
}

export const WritingMarks = Extension.create({
  name: 'writingMarks',
  addProseMirrorPlugins() {
    return [new Plugin<Marks>({
      key,
      state: {
        init: () => ({decorations: DecorationSet.empty, useHighlights: false}),
        apply(tr, previous) {
          const next = tr.getMeta(key);
          if (next) return next;
          if (!tr.docChanged || previous.decorations === DecorationSet.empty) return previous;
          return {...previous, decorations: previous.decorations.map(tr.mapping, tr.doc)};
        },
      },
      props: {
        decorations(state) {
          const active = visibleMarks(state);
          return active && !active.useHighlights ? active.decorations : DecorationSet.empty;
        },
      },
      view() {
        let painter: ReturnType<typeof paintSuggestions> | undefined;
        return {
          update(view, before) {
            const active = visibleMarks(view.state);
            if (!active?.useHighlights) {
              painter?.destroy();
              painter = undefined;
            } else if (!painter) {
              painter = paintSuggestions(view);
            } else if (before.doc === view.state.doc && (active !== visibleMarks(before) || paginationPluginKey.getState(before) !== paginationPluginKey.getState(view.state))) {
              painter.refresh();
            }
          },
          destroy() { painter?.destroy(); },
        };
      },
    })];
  },
});

export function markWriting(editor: Editor, warnings: Warning[]) {
  if (editor.isDestroyed) return;
  const {doc, tr} = editor.state;
  const marks: Decoration[] = [];
  for (const warning of warnings) {
    const title = warning.title + ' · ' + warning.advice;
    for (const target of warning.locations) {
      if ('field' in target) continue;
      marks.push(Decoration.inline(target.from, target.to, {
        class: 'writing-suggestion', 'data-writing-rule': warning.id, title,
      }, {id: warning.id, title}));
    }
  }
  if (!marks.length && key.getState(editor.state)?.decorations === DecorationSet.empty) return;
  const useHighlights = marks.length >= 150 && !!CSS.highlights && typeof Highlight !== 'undefined' &&
    typeof IntersectionObserver !== 'undefined';
  const decorations = DecorationSet.create(doc, marks);
  editor.view.dispatch(tr.setMeta(key, {decorations, useHighlights}).setMeta('addToHistory', false));
}
