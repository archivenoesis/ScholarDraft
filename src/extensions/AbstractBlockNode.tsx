import { mergeAttributes, Node } from '@tiptap/core';
import { NodeViewWrapper, NodeViewProps, ReactNodeViewRenderer } from '@tiptap/react';
import React, { useEffect, useRef, useState } from 'react';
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
  part: keyof StructuredAbstract;
  value: string;
  placeholder: string;
  onChange: (val: string) => void;
}

const AutoResizeAbstractTextarea: React.FC<AutoResizeTextareaProps> = ({
  part,
  value,
  placeholder,
  onChange,
}) => {
  const [localVal, setLocalVal] = useState(value);
  const focusedRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!focusedRef.current && localVal !== value) {
      setLocalVal(value);
    }
  }, [value, localVal]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const flush = (val: string) => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    onChangeRef.current(val);
  };

  return (
    <div className="no-print grid w-full">
      <div
        aria-hidden="true"
        className="col-start-1 row-start-1 invisible whitespace-pre-wrap break-words pointer-events-none px-1.5 py-0.5"
      >
        {localVal ? `${localVal}\u200b` : ' '}
      </div>
      <textarea
        data-find-field={'data.structuredAbstract.'+part}
        rows={1}
        value={localVal}
        onFocus={() => {
          focusedRef.current = true;
        }}
        onBlur={(e) => {
          focusedRef.current = false;
          flush(e.target.value);
        }}
        onChange={(e) => {
          const val = e.target.value;
          setLocalVal(val);
          if (timerRef.current !== null) window.clearTimeout(timerRef.current);
          timerRef.current = window.setTimeout(() => {
            timerRef.current = null;
            onChangeRef.current(val);
          }, 150);
        }}
        onKeyDown={(e) => {
          if (e.ctrlKey || e.metaKey) flush(e.currentTarget.value);
        }}
        className="col-start-1 row-start-1 select-text w-full h-full resize-none bg-transparent outline-none focus:bg-blue-50/50 rounded px-1.5 py-0.5 text-slate-900 caret-blue-700 overflow-hidden"
        placeholder={placeholder}
      />
    </div>
  );
};

interface EditableRunInProps {
  value: string;
  placeholder: string;
  className?: string;
  onChange: (val: string) => void;
  onFocusBlock?: () => void;
  label: string;
}

const EditableRunIn: React.FC<EditableRunInProps> = ({
  value,
  placeholder,
  className = '',
  onChange,
  onFocusBlock, label,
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
      contentEditable="plaintext-only"
      role="textbox"
      data-find-field={'data.'+label.toLowerCase()}
      aria-label={label}
      onMouseDown={e=>{
        // A press inside an existing range otherwise starts a drag of the
        // selected text, instead of anchoring a fresh selection.
        const selection=window.getSelection();
        if(e.button===0&&e.detail===1&&!e.shiftKey&&!selection?.isCollapsed&&
          selection&&e.currentTarget.contains(selection.anchorNode))selection.removeAllRanges();
      }}
      onDragStart={e=>e.preventDefault()}
      onKeyDown={e=>{
        if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='a'){
          e.preventDefault();
          window.getSelection()?.selectAllChildren(e.currentTarget);
        }
      }}
      spellCheck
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
        if(txt!==value)onChange(txt);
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
      } `}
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
                    part={key}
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
                <span contentEditable={false} className="select-none font-bold italic">
                  Abstract—
                </span>
              )}
              {isViewMode ? (
                <span className={`select-text ${isIEEE ? 'font-bold' : ''}`}>
                  {data.abstract}
                </span>
              ) : (
                <EditableRunIn
                  label="Abstract"
                  value={data.abstract}
                  placeholder="Write a concise abstract summarizing problem, method, results, and conclusion..."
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
            <span contentEditable={false} className="select-none italic font-bold mr-0.5">
              {isIEEE ? 'Keywords—' : 'Keywords:'}
            </span>
            {isViewMode ? (
              <span className={`select-text ${isIEEE ? 'italic' : ''}`}>
                {data.keywords}
              </span>
            ) : (
              <EditableRunIn
                label="Keywords"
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
  selectable: false,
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
      ignoreMutation: () => true,
    });
  },
});
