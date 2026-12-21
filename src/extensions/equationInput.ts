import { closeHistory } from '@tiptap/pm/history';
import type { Node as DocNode } from '@tiptap/pm/model';
import { Plugin, TextSelection } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';

export type EquationRange = {from: number; to: number};
type Formula = EquationRange & {latex: string; display: boolean};

// Only inspect a bounded run beside a closing delimiter. Never join text
// through an embedded citation, another formula, or a formatted code run.
const limit = 4096;
function readFormula(doc: DocNode, end: number): Formula | undefined {
  const $end = doc.resolve(end);
  const {parent, parentOffset} = $end;
  if (!parent.inlineContent || parent.type.spec.code || parentOffset < 2) return;
  const text = parent.textBetween(Math.max(0, parentOffset - limit), parentOffset, '',
    node => node.type.name === 'hardBreak' ? '\n' : '\ufffc');
  if (!text.endsWith('$$') || /[\\$]\$\$$/.test(text)) return;
  const before = text.slice(0, -2);
  const open = before.lastIndexOf('$$');
  if (open >= 0 && !before.slice(open).includes('\n')) {
    if (open && /[\\$]/.test(before[open - 1])) return;
    const latex = before.slice(open + 2).trim();
    const from = end - text.length + open;
    if (!latex || latex.includes('\ufffc') || latex.startsWith('$')) return;
    const code = doc.type.schema.marks.code;
    if (code && doc.rangeHasMark(from, end, code)) return;
    return {from, to: end, latex, display: false};
  }

  // Display math must occupy complete paragraphs. Support Enter as well as
  // Shift+Enter, leaving any surrounding sentences and non-text blocks alone.
  if (!doc.type.schema.nodes.academicEquation || $end.depth !== 1 || parent.type.name !== 'paragraph' ||
      parentOffset !== parent.content.size || !/(?:^|\n)[ \t]*\$\$$/.test(text)) return;
  const lines: string[] = [];
  let pos = $end.after();
  let remaining = limit;
  for (let i = $end.index(0); i >= 0 && lines.length < 32; i--) {
    const block = doc.child(i);
    if (block.type.name !== 'paragraph' || block.content.size > remaining ||
        block.content.content.some(n => (!n.isText && n.type.name !== 'hardBreak') ||
          n.marks.some(m => m.type.spec.code))) return;
    remaining -= block.nodeSize;
    pos -= block.nodeSize;
    const line = block.textBetween(0, block.content.size, '', '\n');
    if (!line.trim()) return;
    lines.unshift(line);
    if (line.trimStart().startsWith('$$') && (i !== $end.index(0) || line.includes('\n'))) {
      const source = lines.join('\n').trim();
      const latex = source.slice(2, -2).trim();
      if (latex.includes('$$') || !/^\$\$[ \t]*\n/.test(source)) return;
      return {from: pos, to: end + 1, latex, display: true};
    }
    if (i !== $end.index(0) && line.includes('$$')) return;
  }
}

export function fillEmptyEquation(view: EditorView, range: EquationRange, latex: string) {
  // The dialog may outlive the selection that opened it. Only replace an
  // unchanged pair of empty delimiters in the live document.
  if (range.to < 1 || range.to > view.state.doc.content.size) return;
  const formula = readFormula(view.state.doc, range.to - 1);
  if (formula?.display && !formula.latex && formula.from === range.from) {
    replaceFormula(view, {...formula, latex});
  }
}

function replaceFormula(view: EditorView, formula: Formula) {
  const {from, to, latex, display} = formula;
  const {schema} = view.state;
  const tr = closeHistory(view.state.tr);
  const type = display ? schema.nodes.academicEquation : schema.nodes.inlineEquation;
  const node = type.create({latex});
  tr.replaceWith(from, to, node);
  let caret = from + node.nodeSize;
  if (display) {
    if (!tr.doc.nodeAt(caret)?.isTextblock) tr.insert(caret, schema.nodes.paragraph.create());
    caret++;
  }
  view.dispatch(tr.setSelection(TextSelection.create(tr.doc, caret)).scrollIntoView());
}

export function equationInput() {
  return new Plugin({
    props: {
      handleTextInput(view, from, to, text) {
        if (!text.endsWith('$') || from !== to || view.composing || !view.editable) return false;
        const typed = view.state.tr.insertText(text, from, to);
        const formula = readFormula(typed.doc, from + text.length);
        if (!formula) return false;
        // Commit the closing dollars first so Undo restores the literal source.
        view.dispatch(typed);
        if (!view.state.doc.eq(typed.doc)) return true;
        if (formula.latex) replaceFormula(view, formula);
        else view.dom.dispatchEvent(new CustomEvent('empty-equation', {detail: formula}));
        return true;
      },
      handlePaste(view, _event, {content}) {
        if (content.size > limit || !view.editable) return false;
        const first = content.firstChild;
        if (!(first?.isText ? first : first?.firstChild)?.text?.startsWith('$$')) return false;
        // Use the parsed slice so this works for pasteText too. Leave rich
        // inserts intact and never read the clipboard a second time.
        let plain = true;
        content.descendants(node => {
          if ((!node.isText && !['paragraph', 'hardBreak'].includes(node.type.name)) ||
              node.marks.some(m => m.type.spec.code)) plain = false;
          return plain;
        });
        if (!plain) return false;
        const text = content.textBetween(0, content.size, '\n', '\n');
        if (!text.endsWith('$$')) return false;
        const {selection, schema, tr} = view.state;
        if (!(selection instanceof TextSelection) || selection.$from.parent.type.spec.code ||
            selection.$from.marks().some(mark => mark.type.spec.code)) return false;
        const latex = text.slice(2, -2).trim();
        if (!latex || latex.includes('$$') || latex.startsWith('$') || latex.endsWith('$')) return false;
        const display = /[\r\n]/.test(text);
        if (display && (!schema.nodes.academicEquation || selection.$from.depth !== 1)) return false;
        const type = display ? schema.nodes.academicEquation : schema.nodes.inlineEquation;
        view.dispatch(closeHistory(tr).replaceSelectionWith(type.create({latex})).scrollIntoView());
        return true;
      },
    },
  });
}
