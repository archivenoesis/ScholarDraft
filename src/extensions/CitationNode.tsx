import { InputRule, mergeAttributes, Node, nodePasteRule } from '@tiptap/core';
import { NodeViewWrapper, NodeViewProps, ReactNodeViewRenderer } from '@tiptap/react';
import React, { useRef } from 'react';
import { usePaperEditorContext } from '../context/PaperContext';
import { ReferenceItem } from '../types/paper';
import {
  formatInlineCitation,
  resolveApaCitationToken,
  resolveNumericCitationToken,
} from '../utils/academicHelpers';

const NUMERIC_CITATION_INPUT_RE = /(\[\s*\d+(?:\s*(?:[-–]|,)\s*\d+)*\s*\])$/;
const NUMERIC_CITATION_PASTE_RE = /(\[\s*\d+(?:\s*(?:[-–]|,)\s*\d+)*\s*\])/g;

const APA_CITATION_INPUT_RE =
  /(\(([A-Z][A-Za-zÀ-ÖØ-öø-ÿ'’-]+(?:\s+(?:et\s+al\.?|&\s+[A-Z][A-Za-zÀ-ÖØ-öø-ÿ'’-]+))?),\s*(\d{4}[a-z]?)\))$/;
const APA_CITATION_PASTE_RE =
  /(\(([A-Z][A-Za-zÀ-ÖØ-öø-ÿ'’-]+(?:\s+(?:et\s+al\.?|&\s+[A-Z][A-Za-zÀ-ÖØ-öø-ÿ'’-]+))?),\s*(\d{4}[a-z]?)\))/g;

interface CitationStorage {
  references: ReferenceItem[];
}

const CitationComponent: React.FC<NodeViewProps> = ({ node, selected }) => {
  const { references, citationStyle, isViewMode, onOpenReferences } =
    usePaperEditorContext();
  const downPosRef = useRef<{ x: number; y: number } | null>(null);

  const refIds = (node.attrs.refIds || []) as string[];
  const label = formatInlineCitation(refIds, references, citationStyle);
  const firstValidRefId =
    refIds.find((id) => references.some((r) => r.id === id)) || refIds[0];

  return (
    <NodeViewWrapper
      as="span"
      contentEditable={false}
      onMouseDown={(e: React.MouseEvent) => {
        downPosRef.current = { x: e.clientX, y: e.clientY };
      }}
      onClick={(e: React.MouseEvent) => {
        if (isViewMode) return;
        const downPos = downPosRef.current;
        downPosRef.current = null;
        if (downPos) {
          const dist = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
          if (dist > 6) return;
        }
        e.stopPropagation();
        onOpenReferences(firstValidRefId);
      }}
      className={`inline rounded px-0.5 transition-colors ${
        isViewMode
          ? 'text-inherit'
          : `cursor-pointer text-blue-950 hover:bg-blue-100/80 ${
              selected ? 'bg-blue-200/80 ring-1 ring-blue-900' : ''
            }`
      }`}
      data-tooltip={
        isViewMode ? undefined : 'Click to Inspect Citation in Reference Manager'
      }
    >
      {label}
    </NodeViewWrapper>
  );
};

export const CitationNode = Node.create<Record<string, never>, CitationStorage>({
  name: 'citationNode',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addStorage() {
    return {
      references: [],
    };
  },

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

  addInputRules() {
    const extensionType = this.type;
    const extensionStorage = this.storage;

    return [
      new InputRule({
        find: NUMERIC_CITATION_INPUT_RE,
        handler: ({ state, range, match }) => {
          const $from = state.doc.resolve(range.from);
          if (
            $from.parent.type.name === 'codeBlock' ||
            $from.marks().some((m) => m.type.name === 'code')
          ) {
            return null;
          }
          const rawBracket = match[1];
          const inner = rawBracket.slice(1, -1);
          const refIds = resolveNumericCitationToken(inner, extensionStorage.references);
          if (!refIds) return null;

          state.tr.replaceWith(
            range.from,
            range.to,
            extensionType.create({ refIds })
          );
        },
      }),
      new InputRule({
        find: APA_CITATION_INPUT_RE,
        handler: ({ state, range, match }) => {
          const $from = state.doc.resolve(range.from);
          if (
            $from.parent.type.name === 'codeBlock' ||
            $from.marks().some((m) => m.type.name === 'code')
          ) {
            return null;
          }
          const authorPart = match[2] || '';
          const yearPart = match[3] || '';
          const refIds = resolveApaCitationToken(
            authorPart,
            yearPart,
            extensionStorage.references
          );
          if (!refIds) return null;

          state.tr.replaceWith(
            range.from,
            range.to,
            extensionType.create({ refIds })
          );
        },
      }),
    ];
  },

  addPasteRules() {
    const extensionType = this.type;
    const extensionStorage = this.storage;

    return [
      nodePasteRule({
        find: NUMERIC_CITATION_PASTE_RE,
        type: extensionType,
        getAttributes: (match) => {
          const rawBracket = match[1] || match[0];
          const inner = rawBracket.slice(1, -1);
          const refIds = resolveNumericCitationToken(inner, extensionStorage.references);
          return refIds ? { refIds } : null;
        },
      }),
      nodePasteRule({
        find: APA_CITATION_PASTE_RE,
        type: extensionType,
        getAttributes: (match) => {
          const authorPart = match[2] || '';
          const yearPart = match[3] || '';
          const refIds = resolveApaCitationToken(
            authorPart,
            yearPart,
            extensionStorage.references
          );
          return refIds ? { refIds } : null;
        },
      }),
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(CitationComponent);
  },
});
