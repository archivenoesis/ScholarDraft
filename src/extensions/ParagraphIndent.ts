import { Extension } from '@tiptap/core';
import { Plugin, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

const maxIndent = 6;

export const ParagraphIndent = Extension.create({
  name: 'paragraphIndent',
  priority: 1100,

  addGlobalAttributes() {
    return [
      { types: ['doc'], attributes: { autoIndentH2: { default: true, rendered: false } } },
      {
        types: ['paragraph'],
        attributes: {
          // null follows the template. Zero explicitly cancels an automatic indent.
          firstLineIndent: {
            default: null,
            keepOnSplit: false,
            parseHTML: el => el.hasAttribute('data-indent') ? Number(el.getAttribute('data-indent')) : null,
            renderHTML: attrs => {
              const level = attrs.firstLineIndent;
              if (!Number.isInteger(level) || level < 0 || level > maxIndent) return {};
              return { 'data-indent': level, style: `text-indent: calc(var(--indent-step) * ${level})` };
            },
          },
        },
      },
    ];
  },

  addProseMirrorPlugins() {
    return [new Plugin({
      props: {
        decorations({ doc }) {
          // Use document siblings so page-break widgets cannot interrupt H2 + paragraph.
          const decorations: Decoration[] = [];
          let afterH2 = false;
          doc.forEach((node, pos) => {
            if (afterH2 && node.type.name === 'paragraph' && node.attrs.firstLineIndent == null) {
              decorations.push(Decoration.node(pos, pos + node.nodeSize, {
                class: doc.attrs.autoIndentH2 ? 'section-indent' : 'section-flush',
              }));
            }
            afterH2 = node.type.name === 'heading' && node.attrs.level === 2;
          });
          return DecorationSet.create(doc, decorations);
        },
      },
    })];
  },

  addKeyboardShortcuts() {
    const indent = (delta: number, backspace = false) => {
      const { state, view } = this.editor;
      const { selection, doc, tr } = state;
      if (!this.editor.isEditable || !(selection instanceof TextSelection)) return false;
      if (backspace && (!selection.empty || selection.$from.parentOffset !== 0)) return false;
      let handled = false;
      doc.nodesBetween(selection.from, selection.to, (node, pos, parent) => {
        if (parent !== doc || node.type.name !== 'paragraph') return false;
        const el = view.nodeDOM(pos) as HTMLElement | null;
        const current = node.attrs.firstLineIndent ??
          (el && parseFloat(getComputedStyle(el).textIndent) > 0 ? 1 : 0);
        if (backspace && !current) return false;
        handled = true;
        const level = Math.max(0, Math.min(maxIndent, current + delta));
        if (level !== current) tr.setNodeAttribute(pos, 'firstLineIndent', level);
        return false;
      });
      if (tr.docChanged) view.dispatch(tr.scrollIntoView());
      return handled;
    };
    return {
      Tab: () => indent(1),
      'Shift-Tab': () => indent(-1),
      Backspace: () => indent(-1, true),
    };
  },
});
