import { Extension } from '@tiptap/core';
import { Plugin } from '@tiptap/pm/state';
import type { EditorState, Transaction } from '@tiptap/pm/state';
import type { Node } from '@tiptap/pm/model';
import type { TemplateId } from '../types/paper';
import { toRoman } from '../utils/academicHelpers';
import { letters } from '../utils/crossReferences';
import { newAssetId } from './PaperAssets';

// ProseMirror matches a long unchanged suffix by node identity. If the
// same update also renumbers distant headings, its short local search can
// miss the suffix and rebuild every intervening table. Keep the already
// computed state just before numbering for a two-stage view update.
const beforeNumbering = new WeakMap<Transaction, EditorState>();
function numberingChange(transactions: readonly Transaction[], state: EditorState, tr: Transaction) {
  if (!tr.docChanged) return null;
  const edit = transactions[0];
  if (edit.before.childCount - state.doc.childCount >= 4 && !beforeNumbering.has(edit)) {
    beforeNumbering.set(edit, state);
  }
  return tr;
}

// Headings are reference targets in every template, including unnumbered papers.
const headingTargets = new Plugin({
  appendTransaction(transactions, _, state) {
    if (!transactions.some(t => t.docChanged || t.getMeta('initializeAssets'))) return;
    const tr = state.tr;
    const ids = new Set<string>();
    let appendix = 0;
    state.doc.descendants((node, pos) => {
      if (node.type.name !== 'heading') return !node.isTextblock;
      const at = tr.mapping.map(pos);
      let id = node.attrs.id;
      if (!id || ids.has(id)) {
        id = newAssetId();
        tr.setNodeAttribute(at, 'id', id);
      }
      ids.add(id);
      const match = /^Appendix ([A-Z]+)\./.exec(node.textContent);
      if (match && node.attrs.level === 2) {
        const next = letters(++appendix);
        const from = at + 1 + 'Appendix '.length;
        if (next !== match[1]) tr.insertText(next, from, from + match[1].length);
      }
    });
    return numberingChange(transactions, state, tr);
  },
});

// Only a visible numbering prefix opts a heading into the sequence.
function prefix(node: Node, ieee: boolean) {
  const text = node.textContent;
  if (node.attrs.level === 2) {
    return (ieee ? /^[IVXLCDM]+(?=\.\s)/ : /^\d+(?=\.\s)/).exec(text)?.[0];
  }
  if (node.attrs.level === 3) {
    return (ieee ? /^[A-Z]{1,2}(?=\.\s)/ : /^\d+\.\d+(?=\s)/).exec(text)?.[0];
  }
}

function removeNumber(state: EditorState, template: TemplateId, backwards: boolean) {
  const { $from, empty } = state.selection;
  if (!empty || $from.depth !== 1 || $from.parent.type.name !== 'heading') return;
  if (template !== 'ieee' && template !== 'imrad' && template !== 'slr') return;
  const number = prefix($from.parent, template === 'ieee');
  if (!number) return;
  const end = number.length + (template !== 'ieee' && $from.parent.attrs.level === 3 ? 1 : 2);
  if (backwards ? $from.parentOffset !== end : $from.parentOffset !== 0) return;
  return state.tr.delete($from.start(), $from.start() + end);
}

export const SectionNumbering = Extension.create<{ template: () => TemplateId }>({
  name: 'sectionNumbering',

  onBeforeCreate() {
    this.editor.on('beforeTransaction', ({editor, transaction, nextState}) => {
      const intermediate = beforeNumbering.get(transaction);
      if (!intermediate || editor.state === nextState || editor.view.composing) return;
      beforeNumbering.delete(transaction);
      // No second dispatch, history entry, save or selection event.
      editor.view.updateState(intermediate);
    });
  },

  addGlobalAttributes() {
    return [{ types: ['heading'], attributes: { id: { default: null, keepOnSplit: false } } }];
  },

  addKeyboardShortcuts() {
    // Treat the prefix as one unit so a partial "III" isn't immediately rebuilt.
    const remove = (backwards: boolean) => {
      const tr = removeNumber(this.editor.state, this.options.template(), backwards);
      if (!tr || !this.editor.isEditable) return false;
      this.editor.view.dispatch(tr);
      return true;
    };
    return { Backspace: () => remove(true), Delete: () => remove(false) };
  },

  addProseMirrorPlugins() {
    return [headingTargets, new Plugin({
      appendTransaction: (transactions, before, after) => {
        if (!transactions.some(tr => tr.docChanged)) return;
        const template = this.options.template();
        const ieee = template === 'ieee';
        if (!ieee && template !== 'imrad' && template !== 'slr') return;

        const tr = after.tr;
        let section = 0;
        let subsection = 0;
        after.doc.forEach((node, pos, index) => {
          if (node.type.name !== 'heading') return;
          const level = node.attrs.level;
          if (level !== 2 && level !== 3) return;
          const number = prefix(node, ieee);
          const start = tr.mapping.map(pos + 1);
          if (!number) {
            // Selecting just "II" and deleting it should also remove the orphan ". ".
            const previous = before.doc.maybeChild(index);
            if (previous?.type === node.type && previous.attrs.level === level) {
              const old = prefix(previous, ieee);
              if (old && previous.textContent.slice(old.length) === node.textContent) {
                const orphan = (level === 3 && !ieee ? /^\s+/ : /^\.\s+/).exec(node.textContent);
                if (orphan) tr.delete(start, start + orphan[0].length);
              }
            }
            return;
          }
          let next: string;
          if (level === 2) {
            section++;
            subsection = 0;
            next = ieee ? toRoman(section) : String(section);
          } else {
            subsection++;
            next = ieee ? letters(subsection) : String(Math.max(1, section)) + '.' + subsection;
          }
          if (number !== next) {
            // Replace just the number, preserving title marks, citations and caret mapping.
            tr.replaceWith(start, start + number.length, after.schema.text(next, node.firstChild?.marks));
          }
        });
        return numberingChange(transactions, after, tr);
      },
    })];
  },
});
