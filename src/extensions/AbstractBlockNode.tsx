import { mergeAttributes, Node } from '@tiptap/core';
import { NodeViewWrapper, NodeViewProps, ReactNodeViewRenderer } from '@tiptap/react';
import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { usePaperEditorContext } from '../context/PaperContext';
import { StructuredAbstract } from '../types/paper';

export interface AbstractBlockData {
  abstract: string;
  structuredAbstract: StructuredAbstract;
  keywords: string;
}

const DEFAULT_ABSTRACT_DATA: AbstractBlockData = {
  abstract: '',
  structuredAbstract: {
    background: '',
    methods: '',
    results: '',
    conclusion: '',
  },
  keywords: '',
};

interface AutoResizeTextareaProps {
  value: string;
  placeholder: string;
  onChange: (val: string) => void;
}

const AutoResizeAbstractTextarea: React.FC<AutoResizeTextareaProps> = ({
  value,
  placeholder,
  onChange,
}) => {
  const ref = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);

  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onInput={(e) => {
        const el = e.currentTarget;
        el.style.height = 'auto';
        el.style.height = `${el.scrollHeight}px`;
      }}
      className="no-print select-text w-full resize-none bg-transparent outline-none focus:bg-blue-50/50 rounded px-1.5 py-0.5 text-slate-900 caret-blue-700 overflow-hidden"
      placeholder={placeholder}
    />
  );
};

interface EditableRunInProps {
  value: string;
  placeholder: string;
  className?: string;
  onChange: (val: string) => void;
  onFocusBlock?: () => void;
}

const EditableRunIn: React.FC<EditableRunInProps> = ({
  value,
  placeholder,
  className = '',
  onChange,
  onFocusBlock,
}) => {
  const spanRef = useRef<HTMLSpanElement>(null);
  const focusedRef = useRef(false);

  useEffect(() => {
    const el = spanRef.current;
    if (!el) return;
    const isFocused = focusedRef.current || document.activeElement === el;
    if (!isFocused && el.textContent !== value) {
      el.textContent = value;
    }
  }, [value]);

  return (
    <span
      ref={spanRef}
      contentEditable
      suppressContentEditableWarning
      data-placeholder={placeholder}
      onFocus={() => {
        focusedRef.current = true;
        onFocusBlock?.();
      }}
      onBlur={(e) => {
        focusedRef.current = false;
        const txt = e.currentTarget.textContent || '';
        if (!txt && e.currentTarget.innerHTML !== '') {
          e.currentTarget.innerHTML = '';
        }
        onChange(txt);
      }}
      onInput={(e) => {
        const txt = e.currentTarget.textContent || '';
        if (!txt && e.currentTarget.innerHTML !== '') {
          e.currentTarget.innerHTML = '';
        }
        onChange(txt);
      }}
      className={`select-text inline empty:inline-block empty:min-w-[6px] px-0.5 outline-none focus:bg-blue-50/40 rounded-xs caret-blue-700 empty:before:content-[attr(data-placeholder)] empty:before:text-slate-400 focus:empty:before:text-slate-300 empty:before:font-normal empty:before:pointer-events-none ${className}`}
    />
  );
};

const AbstractBlockComponent: React.FC<NodeViewProps> = ({
  node,
  updateAttributes,
}) => {
  const { templateId, isViewMode, setSelectedBlockId } = usePaperEditorContext();
  const data: AbstractBlockData = {
    ...DEFAULT_ABSTRACT_DATA,
    ...(node.attrs.data as Partial<AbstractBlockData>),
  };

  const patchData = (patch: Partial<AbstractBlockData>) => {
    updateAttributes({
      data: {
        ...data,
        ...patch,
      },
    });
  };

  const isIEEE = templateId === 'ieee';
  const isIMRaD = templateId === 'imrad';
  const isAPA = templateId === 'apa';

  return (
    <NodeViewWrapper
      className={`${
        isIEEE
          ? 'mb-2.5 text-[9pt] leading-[1.22] text-justify'
          : isAPA
            ? 'mb-4 text-[12pt] leading-[2.0] text-left'
            : 'mb-4 border-t border-b border-slate-300 py-2.5 text-[10pt] leading-[1.45] text-justify'
      } select-none`}
      contentEditable={false}
    >
      <div
        style={{
          fontFamily: '"Times New Roman", "Source Serif 4", Georgia, serif',
        }}
        onMouseDownCapture={() => {
          if (!isViewMode) setSelectedBlockId('abstract-block');
        }}
        onKeyDown={(e) => {
          if (e.key !== 'Escape') e.stopPropagation();
        }}
      >
        {isIMRaD ? (
          <div className="space-y-1.5">
            <div className="font-bold text-[10.5pt] uppercase tracking-wide text-slate-900 mb-1">
              Structured Abstract
            </div>
            {(
              [
                ['background', 'Background'],
                ['methods', 'Methods'],
                ['results', 'Results'],
                ['conclusion', 'Conclusion'],
              ] as const
            ).map(([key, label]) => (
              <div key={key} className="flex items-start gap-1.5">
                <span className="font-bold italic shrink-0 text-slate-900 pt-0.5">
                  {label}:
                </span>
                <span
                  className={`${isViewMode ? 'select-text' : 'print-only'} text-slate-900 whitespace-pre-wrap`}
                >
                  {data.structuredAbstract[key]}
                </span>
                {!isViewMode && (
                  <AutoResizeAbstractTextarea
                    value={data.structuredAbstract[key]}
                    placeholder={`Enter ${label.toLowerCase()} summary...`}
                    onChange={(nextVal) =>
                      patchData({
                        structuredAbstract: {
                          ...data.structuredAbstract,
                          [key]: nextVal,
                        },
                      })
                    }
                  />
                )}
              </div>
            ))}
          </div>
        ) : (
          <div>
            {isAPA && (
              <div className="text-center font-bold text-[12pt] leading-[2.0]">
                Abstract
              </div>
            )}

            {/* Separate indented paragraph line for Abstract— in IEEE */}
            <div
              className={
                isIEEE
                  ? 'indent-[1.2em] text-justify leading-[1.22] text-slate-950'
                  : isAPA
                    ? 'leading-[2.0] text-slate-950'
                    : 'leading-snug text-slate-950'
              }
            >
              {!isAPA && (
                <span contentEditable={false} className="font-bold italic">
                  Abstract—
                </span>
              )}
              {isViewMode ? (
                <span className={`select-text ${isIEEE ? 'font-bold' : ''}`}>
                  {data.abstract}
                </span>
              ) : (
                <EditableRunIn
                  value={data.abstract}
                  placeholder="Write a concise 150–250 word abstract summarizing problem, method, results, and conclusion..."
                  className={isIEEE ? 'font-bold' : ''}
                  onChange={(val) => patchData({ abstract: val })}
                  onFocusBlock={() => setSelectedBlockId('abstract-block')}
                />
              )}
            </div>
          </div>
        )}

        {/* Separate indented paragraph line for Keywords— in IEEE */}
        {(!isViewMode || Boolean(data.keywords.trim())) && (
          <div
            className={
              isIEEE
                ? 'mt-1.5 indent-[1.2em] text-[9pt] leading-[1.22] text-justify text-slate-950'
                : isAPA
                  ? 'mt-1 text-[12pt] pl-[0.5in] leading-[2.0] text-slate-950'
                  : 'mt-2 text-[9.5pt] text-slate-950'
            }
          >
            <span contentEditable={false} className="italic font-bold mr-0.5">
              {isIEEE ? 'Keywords—' : 'Keywords:'}
            </span>
            {isViewMode ? (
              <span className={`select-text ${isIEEE ? 'italic' : ''}`}>
                {data.keywords}
              </span>
            ) : (
              <EditableRunIn
                value={data.keywords}
                placeholder="component, formatting, style, styling, insert (key words)"
                className={isIEEE ? 'italic' : ''}
                onChange={(val) => patchData({ keywords: val })}
                onFocusBlock={() => setSelectedBlockId('abstract-block')}
              />
            )}
          </div>
        )}
      </div>
    </NodeViewWrapper>
  );
};

export const AbstractBlockNode = Node.create({
  name: 'abstractBlock',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: false,

  addAttributes() {
    return {
      data: {
        default: DEFAULT_ABSTRACT_DATA,
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="abstract-block"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'abstract-block' })];
  },

  addNodeView() {
    return ReactNodeViewRenderer(AbstractBlockComponent, {
      stopEvent: () => true,
    });
  },
});
