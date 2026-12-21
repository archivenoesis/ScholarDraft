import type { Node as PaperNode } from '@tiptap/pm/model';
import { TextSelection, type Transaction } from '@tiptap/pm/state';
import { ReplaceStep } from '@tiptap/pm/transform';
import { Decoration, type DecorationSet, type EditorView } from '@tiptap/pm/view';
import type { MeasuredTable } from './tablePagination';

export interface ParagraphCut {
  offset: number;
  height: number;
  line?: {from: number; to: number; spacing: number};
}

export interface FlowItem {
  element: HTMLElement;
  node: PaperNode;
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
  cuts?: Map<number, {available: number; cut: ParagraphCut | null}>;
}

export interface MeasuredFlow {
  doc: PaperNode;
  items: FlowItem[];
  contain: boolean;
}

// Size containment lets Chromium lay out a keystroke without fragmenting the
// entire two-column paper. These measurements never go in the saved document.
export const heightAttr = 'data-flow-height';
export const editHeightAttr = 'data-edit-height';

// A paragraph crossing a column boundary cannot itself be size-contained.
// Isolate just the side being typed in until the next pagination pass. The
// spacer stays a direct child of the paragraph so it can still span columns.
export function typingFragment(tr: Transaction, breaks: DecorationSet) {
  const step = tr.steps[0];
  if (tr.steps.length !== 1 || !(step instanceof ReplaceStep) || step.slice.openStart ||
      step.slice.openEnd || step.to - step.from > 8 || step.slice.size > 8 ||
      !(tr.selection instanceof TextSelection) || !tr.selection.empty ||
      tr.getMeta('composition') != null) return;
  const {$head} = tr.selection;
  const {parent} = $head;
  if ($head.depth !== 1 || parent.type.name !== 'paragraph' ||
      parent.childCount !== 1 || !parent.firstChild?.isText || parent.firstChild.marks.length ||
      (parent.attrs.textAlign && parent.attrs.textAlign !== 'justify')) return;
  const start = $head.start(), end = $head.end();
  const cuts = breaks.find(start, end, spec => spec.inlineBreak);
  if (cuts.length !== 1 || /[\u0590-\u08ff]/.test(parent.firstChild.text!)) return;
  const cut = cuts[0].from;
  const leading = $head.pos < cut;
  const from = leading ? start : cut, to = leading ? cut : end;
  // Leave the widget and paragraph boundaries to native caret handling.
  if (step.from < from || step.from + step.slice.size !== $head.pos ||
      $head.pos <= from + 1 || $head.pos >= to - 1 ||
      step.to > tr.before.resolve(step.from).end()) return;
  // Justification of the old last line goes stale on the first edit.
  const lines = leading ? breaks.find(from, to, spec => spec.continuation) : [];
  return breaks.remove(lines).add(tr.doc, [
    Decoration.inline(from, to, {nodeName: 'span', class: 'flow-ink'}),
    Decoration.inline(from, to, {nodeName: 'span', class: 'flow-edit'}),
  ]);
}

// Keep the height on the paragraph node view. The inner flow remains
// natural, so a line wrap is reflected before the next paint.
export function sizeTypingFragment(block: HTMLElement, scale: number) {
  // An overlapping inline decoration can split the wrapper. Never size a
  // partial run as if it represented the entire side of the paragraph.
  const ink = block.querySelector<HTMLElement>(':scope > .flow-edit > .flow-ink:only-child');
  if (!ink || getComputedStyle(ink).display !== 'block') return;
  const height = String(Math.round(ink.getBoundingClientRect().height / scale * 64) / 64);
  if (block.getAttribute(editHeightAttr) !== height) block.setAttribute(editHeightAttr, height);
}

export function setFlowHeight(element: HTMLElement, height?: number) {
  const value = height == null ? null : String(Math.round(height * 64) / 64);
  if (element.getAttribute(heightAttr) === value) return;
  if (value === null) element.removeAttribute(heightAttr);
  else element.setAttribute(heightAttr, value);
}

// Rendered labels and math occupy one document position each. A footnote
// and other unfamiliar nodes still require the live pagination pass.
const inlineAtoms = ['citationNode', 'crossReference', 'inlineEquation'];
export function measurableParagraph(node: PaperNode) {
  return (node.type.name === 'paragraph' || node.type.name === 'heading') &&
    node.content.content.every(child => child.isText || child.type.name === 'hardBreak' ||
      inlineAtoms.includes(child.type.name));
}

// A short-lived ruler, outside EditorContent. Reuse the linear measurement
// styles and the real DOM (including font marks, indentation and hard breaks).
// No document text or duplicate editable controls survive the current frame.
export class ParagraphProbe {
  private root: HTMLElement;
  private copies = new Map<HTMLElement, HTMLElement>();

  constructor(prose: HTMLElement) {
    const root = this.root = prose.cloneNode(false) as HTMLElement;
    root.style.cssText = 'position:absolute;top:0;left:0;visibility:hidden;pointer-events:none;contain:strict;height:0;overflow:hidden;column-count:auto';
    root.style.width = getComputedStyle(prose).width;
    root.setAttribute('aria-hidden', 'true');
    root.setAttribute('data-measuring', '');
    root.contentEditable = 'false';
    prose.closest('.paper-sheet')!.append(root);
  }

  copy(block: HTMLElement) {
    let copy = this.copies.get(block);
    if (!copy) {
      copy = block.cloneNode(true) as HTMLElement;
      if (block.closest('li')) {
        copy.style.width = getComputedStyle(block).width;
        copy.style.marginRight = '0';
        copy.style.textIndent = '0';
      }
      this.root.append(copy);
      this.copies.set(block, copy);
    }
    return copy;
  }

  // Count each rendered atom once, skipping its label or KaTeX subtree.
  // Check its position against the model before using any measurements.
  coordinates(item: FlowItem) {
    if (!measurableParagraph(item.node) || /[\u0590-\u08ff]/.test(item.node.textContent)) return;
    const copy = this.copy(item.element);
    const runs: {dom: Text | HTMLElement; start: number}[] = [];
    let size = 0;
    function collect(parent: HTMLElement): boolean {
      for (const dom of parent.childNodes) {
        if (dom instanceof Text) {
          if (!dom.length) continue;
          runs.push({dom, start: size});
          size += dom.length;
        } else if (dom instanceof HTMLElement) {
          if (dom.matches('.ProseMirror-widget,.ProseMirror-trailingBreak,.ProseMirror-separator')) continue;
          const atom = dom.tagName === 'BR' ? 'hardBreak' :
            inlineAtoms.find(name => dom.classList.contains('node-' + name));
          if (atom) {
            if (size >= item.node.content.size || item.node.nodeAt(size)?.type.name !== atom) return false;
            runs.push({dom, start: size++});
          } else if (!collect(dom)) return false;
        }
      }
      return true;
    }
    if (!collect(copy) || !size || size !== item.node.content.size) return;
    const range = document.createRange();
    return (offset: number, side: number) => {
      const char = Math.min(size - 1, Math.max(0, side < 0 ? offset - 1 : offset));
      let index = runs.length - 1;
      while (index && runs[index].start > char) index--;
      const {dom, start} = runs[index];
      if (dom instanceof Text) {
        range.setStart(dom, char - start);
        range.setEnd(dom, char - start + 1);
      }
      const target = dom instanceof Text ? range : dom;
      const boxes = target.getClientRects();
      return boxes[side < 0 ? boxes.length - 1 : 0] ?? target.getBoundingClientRect();
    };
  }

  destroy() {
    this.root.remove();
  }
}

export function changedParagraphs(doc: PaperNode, next: PaperNode) {
  if (doc === next || !doc.sameMarkup(next)) return;
  let start = 0, oldEnd = doc.childCount, end = next.childCount;
  while (start < oldEnd && start < end && doc.child(start) === next.child(start)) start++;
  while (oldEnd > start && end > start && doc.child(oldEnd - 1) === next.child(end - 1)) {
    oldEnd--;
    end--;
  }
  // Replacing an entire manuscript is cheaper to measure in place.
  if (!start && oldEnd === doc.childCount && end === next.childCount) return;
  // For a pure insertion or deletion keep one neighbour in the measurement
  // so the gap between paragraphs is measured, never inferred from a font.
  if (oldEnd === start || end === start) {
    if (start && doc.child(start - 1).type.name === 'paragraph') start--;
    else if (oldEnd < doc.childCount && end < next.childCount) { oldEnd++; end++; }
    else return;
  }
  const heading = oldEnd === start + 1 && end === oldEnd &&
    doc.child(start).type.name === 'heading' && doc.child(start).sameMarkup(next.child(start));
  const expected = heading ? 'heading' : 'paragraph';
  for (let i = start; i < oldEnd; i++) if (doc.child(i).type.name !== expected || !measurableParagraph(doc.child(i))) return;
  for (let i = start; i < end; i++) if (next.child(i).type.name !== expected || !measurableParagraph(next.child(i))) return;
  return {start, oldEnd, end};
}

// Edits within a run of text paragraphs leave the margins on either side
// intact. Preserve every unaffected natural measurement, even if an Enter,
// paste, merge or undo changes positions throughout the rest of the paper.
export function editedFlow(view: EditorView, previous: MeasuredFlow, probe: ParagraphProbe, scale: number) {
  const {doc, items} = previous;
  const next = view.state.doc;
  const change = changedParagraphs(doc, next);
  if (!change) return;
  const {start, oldEnd, end} = change;
  let pos = 0;
  for (let i = 0; i < start; i++) pos += next.child(i).nodeSize;
  const first = items.findIndex(item => item.pos === pos);
  const anchor = items[first];
  if (!anchor || anchor.node !== doc.child(start) || first + oldEnd - start > items.length) return;

  const replacements: FlowItem[] = [];
  for (let i = start; i < end; i++) {
    const element = view.nodeDOM(pos);
    if (!(element instanceof HTMLElement) || element.parentElement !== view.dom) return;
    const node = next.child(i);
    replacements.push({...anchor, element, node, pos, nodeSize: node.nodeSize, cuts: undefined});
    probe.copy(element);
    pos += node.nodeSize;
  }
  let bottom: number | undefined;
  for (const item of replacements) {
    const rect = probe.copy(item.element).getBoundingClientRect();
    if (bottom != null) item.gap = (rect.top - bottom) / scale;
    item.height = rect.height / scale;
    bottom = rect.bottom;
  }

  const delta = next.content.size - doc.content.size;
  const result: FlowItem[] = [];
  for (let i = 0; i < items.length; i++) {
    if (i === first) {
      result.push(...replacements);
      i += oldEnd - start - 1;
      continue;
    }
    const item = items[i];
    if (!item.element.isConnected || item.table && !item.table.root.isConnected) return;
    const shift = i > first ? delta : 0;
    if (!shift && !item.table) {
      result.push(item);
    } else {
      const copy = {...item, pos: item.pos + shift};
      if (item.breakBefore) copy.breakBefore = {...item.breakBefore, pos: item.breakBefore.pos + shift};
      if (item.table) copy.table = {...item.table, breaks: []};
      result.push(copy);
    }
  }
  return result;
}
