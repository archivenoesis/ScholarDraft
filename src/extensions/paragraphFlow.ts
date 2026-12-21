import type { Node as PaperNode } from '@tiptap/pm/model';
import { TextSelection, type Transaction } from '@tiptap/pm/state';
import { ReplaceStep } from '@tiptap/pm/transform';
import { Decoration, type DecorationSet, type EditorView } from '@tiptap/pm/view';
import { measureTable, type MeasuredTable } from './tablePagination';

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
  labelText?: string;
  cuts?: Map<number, {available: number; cut: ParagraphCut | null}>;
}

export interface MeasuredFlow {
  doc: PaperNode;
  items: FlowItem[];
  contain: boolean;
}

export const isList = (node: PaperNode) => ['orderedList','bulletList'].includes(node.type.name);
const isInsert = (node: PaperNode) => ['academicTable','academicFigure','academicAlgorithm',
  'academicEquation','manualBreak','horizontalRule','paperHeader','abstractBlock','referencesBlock'].includes(node.type.name);

// Break before the item for its first paragraph so the marker travels with
// the text. Use the same positions in live layout and in the measuring copy.
export function listBlocks(list: PaperNode, pos: number) {
  const blocks: Pick<FlowItem,'node'|'pos'|'breakBefore'>[] = [];
  list.descendants((node, offset, parent, index) => {
    if (isList(node) || node.type.name === 'listItem') return true;
    const position = pos + 1 + offset;
    const breakBefore = !index && parent?.type.name === 'listItem'
      ? offset === 1 ? {pos, nodeSize: list.nodeSize} : {pos: position - 1, nodeSize: parent.nodeSize}
      : undefined;
    blocks.push({node, pos: position, breakBefore});
    return false;
  });
  return blocks;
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

// Rendered labels, note markers and math occupy one document position each.
const inlineAtoms = ['citationNode', 'crossReference', 'inlineEquation', 'paperNote'];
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

  // List margins and insert margins can collapse with their neighbours.
  // Reproduce just the adjoining boxes, without copying tables or math.
  edge(element: HTMLElement, before = false) {
    if (element.closest('li')) {
      if (element.tagName !== 'P') return;
      const list = element.closest('.paper-prose > :is(ol,ul)');
      if (!(list instanceof HTMLElement)) return;
      const rows = this.copy(list).querySelectorAll('p');
      return rows[before ? rows.length - 1 : 0];
    }
    if (!element.matches('p,h1,h2,h3,h4,pre,hr,.sd-algorithm,[data-manual-break],[data-node-view-wrapper]')) return;
    // A column spanner separates margins that would otherwise collapse.
    // Match the single-column measurement pass without fragmenting copies.
    if (element.classList.contains('span-all')) {
      this.root.style.columnCount = '1';
      this.root.style.height = 'auto';
      this.root.style.contain = 'layout paint style';
    }
    const edge = element.cloneNode(false) as HTMLElement;
    edge.style.height = '1px';
    this.root.append(edge);
    return edge;
  }

  get top() { return this.root.getBoundingClientRect().top; }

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
            dom.hasAttribute('data-paper-note') ? 'paperNote' :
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

export function changedFlow(doc: PaperNode, next: PaperNode) {
  if (doc === next || !doc.sameMarkup(next)) return;
  let start = 0, oldEnd = doc.childCount, end = next.childCount;
  while (start < oldEnd && start < end && doc.child(start) === next.child(start)) start++;
  // A single deletion can also renumber headings many pages away. Keep
  // the intervening blocks and account for each number's own size change.
  const headings = new Map<PaperNode, PaperNode>();
  while (oldEnd > start && end > start) {
    const before = doc.child(oldEnd - 1), after = next.child(end - 1);
    if (before !== after) {
      if (oldEnd === start + 1 || end === start + 1 || before.type.name !== 'heading' ||
          !before.attrs.id || !before.sameMarkup(after) || !measurableParagraph(after)) break;
      headings.set(before, after);
    }
    oldEnd--;
    end--;
  }
  // Replacing an entire manuscript is cheaper to measure in place.
  if (!start && oldEnd === doc.childCount && end === next.childCount) return;
  // Lifting a list item can turn one list into two and a paragraph.
  // Deleting an insert can also join paragraphs or leave an empty one.
  const removed = doc.content.content.slice(start, oldEnd);
  const added = next.content.content.slice(start, end);
  const structured = (n: PaperNode) => n.type.name !== 'paragraph';
  if (removed.some(structured) || added.some(structured)) {
    const canMeasure = (n: PaperNode) => isList(n) || isInsert(n) || n.type.name === 'codeBlock' || measurableParagraph(n);
    if (removed.every(canMeasure) && added.every(canMeasure)) {
      // Entry indices are local to their bibliography. Changing the order
      // of multiple bibliographies needs the normal indexing pass.
      if ([...removed,...added].some(n=>n.type.name==='referencesBlock') &&
          next.content.content.slice(end).some(n=>n.type.name==='referencesBlock')) return;
      // An unchanged paragraph can gain or lose the automatic indent
      // when a list or insert moves between it and a heading.
      if (next.maybeChild(end)?.type.name === 'paragraph' &&
          (doc.maybeChild(oldEnd - 1)?.type.name === 'heading' || next.maybeChild(end - 1)?.type.name === 'heading')) {
        oldEnd++;
        end++;
      }
      return {start, oldEnd, end, structural: true, headings};
    }
    return;
  }
  // For a pure insertion or deletion keep one neighbour in the measurement
  // so the gap between paragraphs is measured, never inferred from a font.
  if (oldEnd === start || end === start) {
    if (start && doc.child(start - 1).type.name === 'paragraph') start--;
    else if (oldEnd < doc.childCount && end < next.childCount) { oldEnd++; end++; }
    else return;
  }
  for (let i = start; i < oldEnd; i++) if (structured(doc.child(i)) || !measurableParagraph(doc.child(i))) return;
  for (let i = start; i < end; i++) if (structured(next.child(i)) || !measurableParagraph(next.child(i))) return;
  return {start, oldEnd, end, structural: false, headings};
}

// Preserve unaffected natural measurements even if positions change
// throughout the rest of the paper. Lists can occupy several flow items.
export function editedFlow(view: EditorView, previous: MeasuredFlow, probe: ParagraphProbe, scale: number) {
  const {doc, items} = previous;
  const next = view.state.doc;
  const change = changedFlow(doc, next);
  if (!change) return;
  const {start, oldEnd, end, structural, headings} = change;
  let pos = 0;
  for (let i = 0; i < start; i++) pos += next.child(i).nodeSize;
  let limit = pos;
  for (let i = start; i < oldEnd; i++) limit += doc.child(i).nodeSize;
  const first = pos === doc.content.size ? items.length :
    items.findIndex(item => (item.breakBefore?.pos ?? item.pos) === pos);
  const anchor = items[first] ?? items[first - 1];
  if (!anchor) return;
  let tail = first;
  while (tail < items.length && items[tail].pos < limit) tail++;
  const left = structural && first ? probe.edge(items[first - 1].element, true) : undefined;
  if (structural && first && !left) return;

  const replacements: FlowItem[] = [];
  const copies: HTMLElement[] = [];
  for (let i = start; i < end; i++) {
    const element = view.nodeDOM(pos);
    if (!(element instanceof HTMLElement) || element.parentElement !== view.dom) return;
    const node = next.child(i);
    if (isInsert(node)) {
      // A new whole insert is already rendered at column width. Measure
      // that box once and let an empty copy supply only the margin gaps.
      // A table spanning columns has no single live rectangle. Measure
      // just this table in the linear probe and keep its live event target.
      const block = element.querySelector<HTMLElement>(':scope > [data-node-view-wrapper]') ?? element;
      if (node.type.name === 'referencesBlock' && block.querySelector('[data-ref-item-idx]')) return;
      const root = node.type.name === 'academicTable' ? block.querySelector<HTMLElement>('[data-table-layout]') : null;
      const split = block.getClientRects().length !== 1 || root && root.dataset.tableLayout !== '[]';
      if (split && !root) return;
      const edge = probe.edge(block);
      if (!edge) return;
      if (split) {
        edge.style.height = block.style.height;
        edge.append(...Array.from(block.children, child=>child.cloneNode(true)));
      }
      const box = split ? edge : block;
      const height = box.getBoundingClientRect().height / scale;
      if (!height) return;
      const table = root ? measureTable(box, scale) : undefined;
      if (table && root) table.root = root;
      replacements.push({node, pos, nodeSize:node.nodeSize, element:block, gap:0, height, table,
        spanAll: block.classList.contains('span-all') && !!view.dom.closest('.paper-template-ieee'),
        keepWithNext:false, refBlock:anchor.refBlock});
      copies.push(edge);
      pos += node.nodeSize;
      continue;
    }
    const copy = probe.copy(element);
    const blocks = isList(node) ? listBlocks(node, pos) : [{node, pos}];
    const rows = isList(node) ? copy.querySelectorAll('p') : [copy];
    if (!blocks.length || rows.length !== blocks.length) return;
    for (const [index, block] of blocks.entries()) {
      const dom = block.pos === pos ? element : view.nodeDOM(block.pos);
      if (!(dom instanceof HTMLElement) || (block.node.type.name !== 'codeBlock' && !measurableParagraph(block.node))) return;
      replacements.push({...block, element: dom, nodeSize: block.node.nodeSize,
        gap: anchor.gap, height: 0, spanAll: false, keepWithNext: block.node.type.name === 'heading',
        refBlock: anchor.refBlock});
      copies.push(rows[index]);
    }
    pos += node.nodeSize;
  }
  const right = structural && items[tail] ? probe.edge(items[tail].element) : undefined;
  if (structural && items[tail] && !right) return;
  let bottom = structural ? left?.getBoundingClientRect().bottom ?? probe.top : undefined;
  for (const [index, item] of replacements.entries()) {
    const rect = copies[index].getBoundingClientRect();
    if (bottom != null) item.gap = (rect.top - bottom) / scale;
    if (!isInsert(item.node)) item.height = rect.height / scale;
    bottom = rect.bottom;
  }

  // The edited range and later numbered headings can have different deltas.
  const delta = pos - limit;
  let shift = 0;
  const result: FlowItem[] = [];
  const refresh: {item:FlowItem; copy:HTMLElement}[] = [];
  for (let i = 0; i < items.length; i++) {
    if (i === first) result.push(...replacements);
    if (i >= first && i < tail) continue;
    const item = items[i];
    if (i === tail) shift = delta;
    const adjust = right && i === tail;
    const heading = headings.get(item.node);
    // A node view can change its label via a text mutation or be entirely
    // replaced during undo. Only remeasure the paragraphs whose ink changed.
    const relabel = heading || (item.labelText != null && item.labelText !== item.element.textContent);
    if ((!relabel && !item.element.isConnected) || (item.table && !item.table.root.isConnected)) return;
    if (!shift && !item.table && !adjust && !relabel) {
      result.push(item);
    } else {
      const copy = {...item, pos: item.pos + shift};
      if (adjust && bottom != null) copy.gap = (right.getBoundingClientRect().top - bottom) / scale;
      if (item.breakBefore) copy.breakBefore = {...item.breakBefore, pos: item.breakBefore.pos + shift};
      if (item.table) copy.table = {...item.table, breaks: []};
      if (relabel) {
        const element = view.nodeDOM(copy.pos);
        if (!(element instanceof HTMLElement)) return;
        copy.element = element;
        copy.node = heading ?? item.node;
        copy.nodeSize = copy.node.nodeSize;
        copy.cuts = undefined;
        shift += copy.nodeSize - item.nodeSize;
        refresh.push({item:copy, copy:probe.copy(element)});
      }
      result.push(copy);
    }
  }
  if (first === items.length) result.push(...replacements);
  for (const {item, copy} of refresh) item.height = copy.getBoundingClientRect().height / scale;
  return result;
}
