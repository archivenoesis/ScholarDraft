import { Extension } from '@tiptap/core';

export const numberingStyles = [
  ['decimal', '1.'], ['paren', '1)'], ['dot-paren', '1.)'],
  ['round', '(1)'], ['square', '[1]'], ['alpha', 'a)'],
  ['upper-alpha', 'A.'], ['roman', 'i.'], ['upper-roman', 'I.'],
] as const;

export const ListNumbering = Extension.create({
  name: 'listNumbering',
  addGlobalAttributes() {
    return [{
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
