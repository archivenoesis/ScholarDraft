import { mergeAttributes, Node } from '@tiptap/core';
import { NodeViewWrapper, NodeViewProps, ReactNodeViewRenderer } from '@tiptap/react';
import React from 'react';
import { usePaperEditorContext } from '../context/PaperContext';
import { formatInlineCitation } from '../utils/academicHelpers';

const CitationComponent: React.FC<NodeViewProps> = ({ node, selected }) => {
  const { references, citationStyle, isViewMode, onOpenReferences } =
    usePaperEditorContext();
  const refIds = (node.attrs.refIds || []) as string[];
  const label = formatInlineCitation(refIds, references, citationStyle);

  return (
    <NodeViewWrapper
      as="span"
      onClick={(e: React.MouseEvent) => {
        if (isViewMode) return;
        const sel = window.getSelection();
        if (sel && !sel.isCollapsed) return;
        e.stopPropagation();
        onOpenReferences(refIds[0]);
      }}
      className={`inline rounded px-0.5 transition-colors ${
        isViewMode
          ? 'text-inherit'
          : `cursor-pointer text-blue-950 hover:bg-blue-100/80 ${
              selected ? 'bg-blue-200/80 ring-1 ring-blue-900' : ''
            }`
      }`}
      data-tooltip={
        isViewMode ? undefined : 'Inspect Citation in Reference Manager'
      }
    >
      {label}
    </NodeViewWrapper>
  );
};

export const CitationNode = Node.create({
  name: 'citationNode',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      refIds: {
        default: [],
      },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-type="citation"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { 'data-type': 'citation' })];
  },

  addNodeView() {
    return ReactNodeViewRenderer(CitationComponent);
  },
});
