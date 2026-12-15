import { MoveBlock } from './MoveBlock';
import { mergeAttributes, Node } from '@tiptap/core';
import { NodeViewWrapper, NodeViewProps, ReactNodeViewRenderer } from '@tiptap/react';
import React, { useMemo, useRef } from 'react';
import { Edit3, Image as ImageIcon, Maximize2, Columns2, Trash2 } from 'lucide-react';
import { usePaperEditorContext } from '../context/PaperContext';
import { FigureWidthMode } from '../types/paper';
import { getShortcutLabel } from '../utils/shortcuts';

const AcademicFigureComponent: React.FC<NodeViewProps> = ({
  node,
  editor,
  getPos,
  selected,
  updateAttributes,
  deleteNode,
}) => {
  const { selectedBlockId, isViewMode, setSelectedBlockId, onEditFigure } =
    usePaperEditorContext();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const pos = typeof getPos === 'function' ? getPos() : 0;
  const blockKey = `figure-${typeof pos === 'number' ? pos : String(node.attrs.id || '')}`;
  const isSelected =
    !isViewMode && selected && (!selectedBlockId || selectedBlockId === blockKey);

  const src = String(node.attrs.src || '');
  const caption = String(node.attrs.caption || '');
  const widthMode = (node.attrs.widthMode || '100%') as FigureWidthMode;
  const alt = String(node.attrs.alt || 'Academic figure');

  // Compute dynamic figure number based on order in document
  const figureNumber = useMemo(() => {
    let count = 0;
    let found = 1;
    editor.state.doc.descendants((n, nPos) => {
      if (n.type.name === 'academicFigure') {
        count += 1;
        if (nPos === pos) {
          found = count;
        }
      }
    });
    return found;
  }, [editor.state.doc, pos]);

  const handleReplaceImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateAttributes({ src: reader.result });
      }
    };
    reader.readAsDataURL(file);
  };

  const isFullSpan = widthMode === 'full';
  const isChart = Boolean(node.attrs.chart);
  const editFigure = () => {
    const currentPos = getPos();
    if (!isViewMode && typeof currentPos === 'number') onEditFigure(currentPos, { ...node.attrs });
  };
  const imgWidthClass =
    widthMode === '50%' ? 'w-1/2' : widthMode === 'full' ? 'w-[85%]' : 'w-full';

  return (
    <NodeViewWrapper
      className={`my-3 break-inside-avoid relative group ${
        isFullSpan ? 'span-all' : ''
      }`}
      onMouseDownCapture={() => {
        if (!isViewMode) setSelectedBlockId(blockKey);
      }}
    >
      {/* Floating Toolbar when Figure is Selected */}
      {isSelected && (
        <div
          className="no-print absolute top-0 left-1/2 -translate-x-1/2 -translate-y-[calc(100%+6px)] z-20 flex items-center gap-1 bg-slate-900 text-white px-2 py-1 rounded-md shadow-lg text-[11px] font-sans whitespace-nowrap"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <MoveBlock editor={editor} getPos={getPos}/>
          <button
            type="button"
            onClick={() => updateAttributes({ widthMode: '50%' })}
            className={`px-1.5 py-0.5 rounded ${
              widthMode === '50%' ? 'bg-blue-600 text-white' : 'hover:bg-slate-700'
            }`}
            data-tooltip="50% Column Width"
            data-tooltip-pos="top"
          >
            50% Col
          </button>
          <button
            type="button"
            onClick={() => updateAttributes({ widthMode: '100%' })}
            className={`px-1.5 py-0.5 rounded ${
              widthMode === '100%' ? 'bg-blue-600 text-white' : 'hover:bg-slate-700'
            }`}
            data-tooltip="100% Column Width"
            data-tooltip-pos="top"
          >
            <span className="inline-flex items-center gap-1">
              <Columns2 className="w-3 h-3" /> 100% Col
            </span>
          </button>
          <button
            type="button"
            onClick={() => updateAttributes({ widthMode: 'full' })}
            className={`px-1.5 py-0.5 rounded ${
              widthMode === 'full' ? 'bg-blue-600 text-white' : 'hover:bg-slate-700'
            }`}
            data-tooltip="Full Page Span (Two-Column Span)"
            data-tooltip-pos="top"
          >
            <span className="inline-flex items-center gap-1">
              <Maximize2 className="w-3 h-3" /> Full Span
            </span>
          </button>
          <span className="w-px h-3.5 bg-slate-700 mx-0.5" />
          {!isChart && <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-1.5 py-0.5 rounded hover:bg-slate-700 inline-flex items-center gap-1"
            data-tooltip="Replace Image File"
            data-tooltip-pos="top"
          >
            <ImageIcon className="w-3 h-3" /> Replace
          </button>}
          <button
            type="button"
            onClick={editFigure}
            className="px-1.5 py-0.5 rounded hover:bg-slate-700 inline-flex items-center gap-1"
            data-tooltip={isChart ? 'Edit chart data and design' : 'Edit Caption & Settings'}
            data-shortcut={getShortcutLabel('editBlock')}
            data-tooltip-pos="top"
          >
            <Edit3 className="w-3 h-3" /> {isChart ? 'Edit Chart' : 'Caption'}
          </button>
          <button
            type="button"
            onClick={() => deleteNode()}
            className="px-1.5 py-0.5 rounded hover:bg-red-600 text-red-300 hover:text-white inline-flex items-center"
            data-tooltip="Delete Figure"
            data-shortcut={getShortcutLabel('deleteBlock')}
            data-tooltip-pos="top"
            aria-label="Delete Figure"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/svg+xml,image/webp"
        onChange={handleReplaceImage}
        className="hidden"
      />

      <figure
        onDoubleClick={editFigure}
        data-chart-type={node.attrs.chart?.kind}
        title={isChart && !isViewMode ? 'Double-click to edit chart data' : undefined}
        className={`flex flex-col items-center p-1.5 rounded transition-colors ${
          isViewMode
            ? ''
            : isSelected
              ? 'cursor-pointer bg-blue-50/40 ring-2 ring-blue-900/80'
              : 'cursor-pointer hover:bg-slate-50/70'
        }`}
      >
        {src ? (
          <img
            src={src}
            alt={alt}
            referrerPolicy="no-referrer"
            className={`${imgWidthClass} h-auto object-contain max-h-[110mm] border border-slate-200/70 bg-white`}
          />
        ) : (
          <div className="w-full h-32 bg-slate-100 border border-dashed border-slate-300 flex flex-col items-center justify-center text-slate-500 text-xs font-sans">
            <ImageIcon className="w-6 h-6 mb-1 opacity-60" />
            <span>No image selected</span>
          </div>
        )}

        {/* IEEE-standard 8pt Times New Roman Caption BELOW image */}
        <figcaption
          className="mt-1.5 text-[8pt] leading-[1.25] text-slate-900 text-center max-w-full px-1"
          style={{ fontFamily: '"Times New Roman", "Source Serif 4", Georgia, serif' }}
        >
          <span className="font-bold">Fig. {figureNumber}.</span>{' '}
          <span>
            {caption || (
              <span className="italic text-amber-700">
                Missing figure caption — click to edit.
              </span>
            )}
          </span>
        </figcaption>
      </figure>
    </NodeViewWrapper>
  );
};

export const AcademicFigureNode = Node.create({
  name: 'academicFigure',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      id: { default: '' },
      src: { default: '' },
      caption: { default: '' },
      widthMode: { default: '100%' },
      alt: { default: 'Research figure' },
      chart: {
        default: null,
        renderHTML: attrs => attrs.chart ? { 'data-chart': JSON.stringify(attrs.chart) } : {},
        parseHTML: element => {
          try {
            const chart = JSON.parse(element.getAttribute('data-chart') || 'null');
            return typeof chart?.data === 'string' ? chart : null;
          } catch {
            return null;
          }
        },
      },
    };
  },

  parseHTML() {
    return [{ tag: 'figure[data-type="academic-figure"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['figure', mergeAttributes(HTMLAttributes, { 'data-type': 'academic-figure' })];
  },

  addNodeView() {
    return ReactNodeViewRenderer(AcademicFigureComponent);
  },
});
