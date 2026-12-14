import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { Node } from '@tiptap/pm/model';
import type { Editor } from '@tiptap/core';
import { closeHistory } from '@tiptap/pm/history';
import type { TemplateId } from '../types/paper';

export const findKey = new PluginKey<DecorationSet>('findText');
export const FindText = Extension.create({
  name: 'findText',
  addProseMirrorPlugins() {
    return [new Plugin({
      key: findKey,
      state: {
        init: () => DecorationSet.empty,
        apply(tr, previous) {
          return tr.getMeta(findKey) ?? (tr.docChanged ? DecorationSet.empty : previous);
        },
      },
      props: { decorations: state => findKey.getState(state) },
    })];
  },
});

export interface Hit {
  pos: number;
  from: number;
  to: number;
  field?: string[];
}

export function findMatches(doc: Node, template: TemplateId, query: string, matchCase: boolean, whole: boolean) {
  const hits: Hit[] = [];
  if (!query) return hits;
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const word = '[\\p{L}\\p{M}\\p{N}_]';
  const pattern = new RegExp(whole ? '(?<!' + word + ')' + escaped + '(?!' + word + ')' : escaped, matchCase ? 'gu' : 'giu');
  doc.descendants((node, pos) => {
    const scan = (text: string, offset: number, field?: string[]) => {
      for (const m of text.matchAll(pattern)) {
        const from = offset + m.index;
        hits.push({ pos, from, to: from + m[0].length, field });
      }
    };
    if (node.isTextblock) {
      // Adjacent text nodes may differ only in formatting. Inline atoms divide runs.
      let start = pos + 1;
      let run = '';
      node.forEach((child, offset) => {
        if (child.isText) run += child.text;
        else {
          scan(run, start);
          start = pos + 1 + offset + child.nodeSize;
          run = '';
        }
      });
      scan(run, start);
      return false;
    }
    const field = (...path: string[]) => {
      const value = path.reduce((obj, key) => obj?.[key], node.attrs);
      if (typeof value === 'string') scan(value, 0, path);
    };
    switch (node.type.name) {
      case 'paperHeader': field('data', 'title'); break;
      case 'abstractBlock':
        if (template === 'imrad') {
          for (const part of ['background', 'methods', 'results', 'conclusion']) field('data', 'structuredAbstract', part);
        } else field('data', 'abstract');
        field('data', 'keywords');
        break;
      case 'academicFigure': field('caption'); break;
      case 'academicTable': field('title'); break;
    }
  });
  return hits;
}

export function highlightMatches(editor: Editor, hits: Hit[], active: number) {
  if (editor.isDestroyed) return;
  const { doc, tr } = editor.state;
  const ranges: Decoration[] = [];
  hits.forEach(({ pos, from, to, field }, i) => {
    if (field) {
      if (i === active) ranges.push(Decoration.node(pos, pos + doc.nodeAt(pos)!.nodeSize, { class: 'find-block' }));
    } else {
      ranges.push(Decoration.inline(from, to, { class: i === active ? 'find-current' : 'find-match' }));
    }
  });
  editor.view.dispatch(tr.setMeta(findKey, DecorationSet.create(doc, ranges)).setMeta('addToHistory', false));
}

export function replaceMatches(editor: Editor, hits: Hit[], value: string) {
  const tr = closeHistory(editor.state.tr);
  for (const { pos, from, to, field } of [...hits].reverse()) {
    if (!field) {
      tr.insertText(value, from, to);
    } else {
      const node = tr.doc.nodeAt(pos)!;
      const attrs = { ...node.attrs };
      let owner = attrs;
      for (const key of field.slice(0, -1)) owner = owner[key] = { ...owner[key] };
      const key = field[field.length - 1];
      owner[key] = owner[key].slice(0, from) + value + owner[key].slice(to);
      tr.setNodeMarkup(pos, undefined, attrs);
    }
  }
  if (tr.docChanged) editor.view.dispatch(tr);
}
