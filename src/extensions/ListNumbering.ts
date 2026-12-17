import type { Selection } from '@tiptap/pm/state';
import { Extension } from '@tiptap/core';

export const bulletStyles = [
  ['disc', '•', 'Solid circle'], ['circle', '○', 'Open circle'], ['square', '▪', 'Square'],
  ['diamond', '◆', 'Diamond'], ['dash', '–', 'Dash'], ['check', '✓', 'Check mark'],
] as const;

export const numberingStyles = [
  ['decimal', '1.'], ['paren', '1)'], ['dot-paren', '1.)'],
  ['round', '(1)'], ['square', '[1]'], ['alpha', 'a)'],
  ['upper-alpha', 'A.'], ['roman', 'i.'], ['upper-roman', 'I.'],
] as const;

// A nested item can have both list types among its ancestors.
export function currentList({$from,to}: Selection) {
  for (let depth=$from.sharedDepth(to); depth>0; depth--) {
    const node=$from.node(depth);
    if (node.type.name==='orderedList' || node.type.name==='bulletList') {
      return {node,pos:$from.before(depth)};
    }
  }
  return null;
}

export const ListNumbering = Extension.create({
  name: 'listNumbering',
  // Run after ListItem's nest/lift shortcuts. When no list move is possible
  // (e.g. the first item), keep Tab from moving focus to the page controls.
  priority: 90,
  addKeyboardShortcuts() {
    const keepListFocus = () => this.editor.isEditable && this.editor.isActive('listItem');
    return { Tab: keepListFocus, 'Shift-Tab': keepListFocus };
  },
  addGlobalAttributes() {
    return [{
      types: ['bulletList'],
      attributes: {
        bullet: {
          default: null,
          parseHTML: element => element.dataset.bullet ?? null,
          renderHTML: attrs => attrs.bullet ? { 'data-bullet': attrs.bullet } : {},
        },
      },
    }, {
      types: ['orderedList'],
      attributes: {
        numbering: {
          default: null,
          parseHTML: element => element.dataset.numbering ?? null,
          renderHTML: attrs => attrs.numbering ? { 'data-numbering': attrs.numbering } : {},
        },
      },
    }];
  },
});
