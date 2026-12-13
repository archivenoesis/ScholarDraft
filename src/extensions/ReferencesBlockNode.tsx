import { mergeAttributes, Node } from '@tiptap/core';
import { NodeViewWrapper, NodeViewProps, ReactNodeViewRenderer } from '@tiptap/react';
import React from 'react';
import { BookOpen } from 'lucide-react';
import { usePaperEditorContext } from '../context/PaperContext';
import { formatReferenceEntry } from '../utils/academicHelpers';
import { getShortcutLabel } from '../utils/shortcuts';

const ReferencesBlockComponent: React.FC<NodeViewProps> = ({ getPos }) => {
  const {
    references,
    citationStyle,
    templateId,
    isViewMode,
    refPaginationBreaks,
    setSelectedBlockId,
    onOpenReferences,
  } = usePaperEditorContext();

  const pos = typeof getPos === 'function' ? getPos() : -1;
  const refPlan = typeof pos === 'number' && pos >= 0 ? refPaginationBreaks[pos] : undefined;

  const isIEEE = templateId === 'ieee';
  const isAPA = templateId === 'apa';

  const displayedRefs =
    citationStyle === 'apa'
      ? [...references].sort((a, b) => a.authors.localeCompare(b.authors))
      : references;

  return (
    <NodeViewWrapper
      data-references-block="true"
      className="mt-4 pt-1 select-none"
      contentEditable={false}
    >
      <div
        className="group relative"
        onMouseDownCapture={() => {
          if (!isViewMode) setSelectedBlockId('references-block');
        }}
        onKeyDown={(e) => {
          if (e.key !== 'Escape') e.stopPropagation();
        }}
      >
        <div
          data-ref-header="true"
          className="flex items-center justify-between mb-1.5"
        >
          <h2
            className={`w-full ${
              isIEEE
                ? 'text-[10pt] font-bold text-center uppercase tracking-wide'
                : isAPA
                  ? 'text-[12pt] font-bold text-center'
                  : 'text-[13pt] font-bold text-left border-b border-slate-300 pb-0.5'
            }`}
            style={{ fontFamily: '"Times New Roman", "Source Serif 4", Georgia, serif' }}
          >
            {isIEEE ? 'REFERENCES' : 'References'}
          </h2>
          {!isViewMode && (
            <button
              type="button"
              onClick={() => onOpenReferences()}
              data-tooltip="Open References Manager"
              data-shortcut={getShortcutLabel('sidebarReferences')}
              className="no-print opacity-0 group-hover:opacity-100 transition-opacity absolute right-0 top-0 inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-sans font-medium bg-blue-900 text-white rounded shadow-sm"
            >
              <BookOpen className="w-3 h-3" /> Manage
            </button>
          )}
        </div>

        {displayedRefs.length === 0 ? (
          <div className="text-[8.5pt] italic text-slate-500 py-2">
            No references added yet. Open the References sidebar tab to add citations.
          </div>
        ) : (
          <div
            data-ref-list="true"
            className={`select-text ${
              isIEEE
                ? 'text-[8pt] leading-[1.28] text-justify'
                : isAPA
                  ? 'text-[12pt] leading-[2.0] text-left'
                  : 'text-[9.5pt] leading-[1.4] text-left'
            }`}
            style={{ fontFamily: '"Times New Roman", "Source Serif 4", Georgia, serif' }}
          >
            {displayedRefs.map((ref, idx) => {
              const formatted = formatReferenceEntry(ref, idx, citationStyle);
              const pageBreak = refPlan?.pageBreaks.find((b) => b.beforeIdx === idx);
              const hasColBreakBefore = Boolean(
                refPlan?.colBreakBeforeIndices.includes(idx)
              );
              const isLast = idx === displayedRefs.length - 1;

              return (
                <React.Fragment key={ref.id}>
                  {pageBreak && (
                    <>
                      {pageBreak.col2PadPx > 0 && (
                        <div
                          data-pagination-spacer="true"
                          aria-hidden="true"
                          className="no-print pointer-events-none"
                          style={{
                            height: `${pageBreak.col2PadPx}px`,
                            margin: 0,
                            padding: 0,
                            display: 'flow-root',
                          }}
                        />
                      )}
                      <div
                        data-pagination-spacer="true"
                        aria-hidden="true"
                        className="no-print pointer-events-none"
                        style={{
                          columnSpan: 'all',
                          WebkitColumnSpan: 'all',
                          height: `${pageBreak.spacerHeightPx}px`,
                          margin: 0,
                          padding: 0,
                          display: 'flow-root',
                        }}
                      />
                    </>
                  )}
                  <div
                    data-ref-item-idx={idx}
                    onClick={() => {
                      if (isViewMode) return;
                      const sel = window.getSelection();
                      if (sel && !sel.isCollapsed) return;
                      onOpenReferences(ref.id);
                    }}
                    className={`rounded px-1 -mx-1 transition-colors ${
                      hasColBreakBefore && !pageBreak ? 'pagination-col-break' : ''
                    } ${
                      isLast ? '' : 'mb-1.5'
                    } ${
                      isViewMode ? '' : 'cursor-pointer hover:bg-blue-50/50'
                    } ${
                      citationStyle === 'apa'
                        ? 'pl-[0.5in] -indent-[0.5in]'
                        : 'pl-5 -indent-5'
                    }`}
                  >
                    {formatted}
                  </div>
                </React.Fragment>
              );
            })}
          </div>
        )}
      </div>
    </NodeViewWrapper>
  );
};

export const ReferencesBlockNode = Node.create({
  name: 'referencesBlock',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: false,

  parseHTML() {
    return [{ tag: 'div[data-type="references-block"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'references-block' })];
  },

  addNodeView() {
    return ReactNodeViewRenderer(ReferencesBlockComponent, {
      stopEvent: () => true,
    });
  },
});
