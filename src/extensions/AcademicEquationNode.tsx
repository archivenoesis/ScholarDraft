import {useAssetNumber} from './CrossReference';
import { BlockTools } from '../components/BlockTools';
import { MoveBlock } from './MoveBlock';
import { equationInput } from './equationInput';
import { mergeAttributes, Node } from '@tiptap/core';
import { NodeViewWrapper, NodeViewProps, ReactNodeViewRenderer } from '@tiptap/react';
import katex from 'katex';
import React, { useMemo } from 'react';
import { Edit3, Trash2 } from 'lucide-react';
import { usePaperEditorContext } from '../context/PaperContext';
import { getShortcutLabel } from '../utils/shortcuts';

const AcademicEquationComponent: React.FC<NodeViewProps> = ({
  node,
  editor,
  getPos,
  selected,
  deleteNode,
}) => {
  const { selectedBlockId, isViewMode, setSelectedBlockId, onEditEquation } =
    usePaperEditorContext();
  const latex = String(node.attrs.latex ?? '');

  const pos = typeof getPos === 'function' ? getPos() : 0;
  const blockKey = `eq-${typeof pos === 'number' ? pos : ''}`;
  const isSelected =
    !isViewMode && selected && (!selectedBlockId || selectedBlockId === blockKey);

  const equationNumber = useAssetNumber(editor,'academicEquation',node.attrs.id);

  const renderedHtml = useMemo(() => {
    try {
      return katex.renderToString(latex, {
        displayMode: true,
        throwOnError: false,
        strict: false,
      });
    } catch {
      return null;
    }
  }, [latex]);

  const formula = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    const math = formula.current!;
    const column = math.parentElement!;
    // Measure in layout pixels so the editor's own zoom cancels out.
    // Keep the equation number outside the scaled area.
    const fit = () => {
      const width = column.clientWidth;
      const natural = math.offsetWidth;
      if (width > 1 && natural) {
        // Chromium rounds offsetWidth again after applying zoom. Refitting
        // for each fraction of a pixel can alternate two sizes forever,
        // triggering pagination on every frame. Keep the existing fit while
        // it is within one pixel of the target and still fits the column.
        const current = Number(math.style.zoom) || 1;
        const overflow = natural * current > width;
        const zoom = natural > width ? 0.98 * width / natural : 1;
        if (!overflow && Math.abs(zoom - current) * natural <= 1) return;
        if (zoom === 1 && current < 1 && natural >= width - 1) return;
        math.style.zoom = zoom < 1 ? String(zoom) : '';
      }
    };
    fit();
    // Scaling changes the row height. Defer writes until after resize delivery.
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(fit);
    });
    observer.observe(column);
    observer.observe(math);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [renderedHtml]);

  const handleOpenEdit = () => {
    if (typeof pos === 'number') {
      onEditEquation(pos, latex, false);
    }
  };

  return (
    <NodeViewWrapper
      className="my-1.5 break-inside-avoid relative group"
      onMouseDownCapture={() => {
        if (!isViewMode) setSelectedBlockId(blockKey);
      }}
    >
      {isSelected && (
        <BlockTools>
          <MoveBlock editor={editor} getPos={getPos}/>
          <button
            type="button"
            onClick={handleOpenEdit}
            data-tooltip="Edit LaTeX Equation"
            data-shortcut={getShortcutLabel('editBlock')}
            data-tooltip-pos="top"
            className="px-1.5 py-0.5 hover:bg-slate-700 rounded inline-flex items-center gap-1"
          >
            <Edit3 className="w-3 h-3" /> Edit LaTeX
          </button>
          <button
            type="button"
            onClick={() => deleteNode()}
            data-tooltip="Delete Equation"
            data-shortcut={getShortcutLabel('deleteBlock')}
            data-tooltip-pos="top"
            aria-label="Delete Equation"
            className="px-1 py-0.5 hover:bg-red-600 rounded text-red-300 hover:text-white inline-flex items-center"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </BlockTools>
      )}

      <div
        onDoubleClick={() => {
          if (!isViewMode) handleOpenEdit();
        }}
        className={`flex items-center justify-between gap-2 px-2 rounded transition-colors ${
          isViewMode
            ? ''
            : isSelected
              ? 'cursor-pointer bg-blue-50/50 ring-1 ring-blue-900'
              : 'cursor-pointer hover:bg-slate-50'
        }`}
        data-tooltip={isViewMode ? undefined : 'Double-click or press Enter to edit LaTeX'}
        data-shortcut={isViewMode ? undefined : getShortcutLabel('editBlock')}
      >
        <div className="flex-1 overflow-x-auto text-center">
          <div
            ref={formula}
            className="katex-display-block w-max mx-auto text-[9.5pt]"
            dangerouslySetInnerHTML={renderedHtml == null ? undefined : { __html: renderedHtml }}
          >{renderedHtml == null ? latex : null}</div>
        </div>
        <div
          className="shrink-0 text-[9.5pt] text-slate-900 tabular-nums pl-2"
          style={{ fontFamily: '"Times New Roman", "Source Serif 4", Georgia, serif' }}
        >
          ({equationNumber})
        </div>
      </div>
    </NodeViewWrapper>
  );
};

export const AcademicEquationNode = Node.create({
  name: 'academicEquation',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      latex: { default: '' },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="academic-equation"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'academic-equation' })];
  },

  addNodeView() {
    return ReactNodeViewRenderer(AcademicEquationComponent);
  },
});

// Inline Equation Node
const InlineEquationComponent: React.FC<NodeViewProps> = ({
  node,
  getPos,
  selected,
}) => {
  const { selectedBlockId, isViewMode, setSelectedBlockId, onEditEquation } =
    usePaperEditorContext();
  const latex = String(node.attrs.latex ?? '');
  const pos = typeof getPos === 'function' ? getPos() : 0;
  const blockKey = `inline-eq-${typeof pos === 'number' ? pos : ''}`;
  const isSelected =
    !isViewMode && selected && (!selectedBlockId || selectedBlockId === blockKey);

  const renderedHtml = useMemo(() => {
    try {
      return katex.renderToString(latex, {
        displayMode: false,
        throwOnError: false,
        strict: false,
      });
    } catch {
      return null;
    }
  }, [latex]);

  return (
    <NodeViewWrapper
      as="span"
      onMouseDownCapture={() => {
        if (!isViewMode) setSelectedBlockId(blockKey);
      }}
      onDoubleClick={() => {
        if (!isViewMode && typeof pos === 'number') {
          onEditEquation(pos, latex, true);
        }
      }}
      className={`inline px-0.5 rounded align-baseline ${
        isViewMode
          ? ''
          : isSelected
            ? 'cursor-pointer bg-blue-200/80 ring-1 ring-blue-800'
            : 'cursor-pointer hover:bg-blue-50/70'
      }`}
      data-tooltip={isViewMode ? undefined : 'Double-click to edit inline math'}
      data-shortcut={isViewMode ? undefined : getShortcutLabel('editBlock')}
    >
      {renderedHtml == null ? latex : <span dangerouslySetInnerHTML={{ __html: renderedHtml }} />}
    </NodeViewWrapper>
  );
};

export const InlineEquationNode = Node.create({
  name: 'inlineEquation',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addProseMirrorPlugins() {
    return [equationInput()];
  },

  addAttributes() {
    return {
      latex: { default: '' },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-type="inline-equation"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { 'data-type': 'inline-equation' })];
  },

  addNodeView() {
    return ReactNodeViewRenderer(InlineEquationComponent);
  },
});
