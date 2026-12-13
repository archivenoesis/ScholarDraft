import { mergeAttributes, Node } from '@tiptap/core';
import { NodeViewWrapper, NodeViewProps, ReactNodeViewRenderer } from '@tiptap/react';
import React, { useLayoutEffect, useRef, useState } from 'react';
import { Plus, Trash2, UserCheck, ChevronDown, ChevronUp } from 'lucide-react';
import { usePaperEditorContext } from '../context/PaperContext';
import { AuthorEntry, PaperHeaderData } from '../types/paper';

const DEFAULT_HEADER: PaperHeaderData = {
  title: 'Untitled Research Paper',
  runningHead: 'UNTITLED RESEARCH PAPER',
  authors: [
    {
      id: 'a-1',
      name: 'Author Name',
      superscript: '1*',
      affiliation: '1 Department, Institution',
      email: 'author@institution.edu',
      isCorresponding: true,
    },
  ],
  correspondingNote: '*Corresponding author: author@institution.edu',
  abstract: '',
  structuredAbstract: {
    background: '',
    methods: '',
    results: '',
    conclusion: '',
  },
  keywords: '',
};

const PaperHeaderComponent: React.FC<NodeViewProps> = ({ node, updateAttributes }) => {
  const { templateId, selectedBlockId, isViewMode, setSelectedBlockId } =
    usePaperEditorContext();
  const data: PaperHeaderData = {
    ...DEFAULT_HEADER,
    ...(node.attrs.data as Partial<PaperHeaderData>),
  };
  const [editingAuthors, setEditingAuthors] = useState(false);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const showAuthorEditor =
    !isViewMode && editingAuthors && selectedBlockId === 'paper-header';

  useLayoutEffect(() => {
    const el = titleRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [data.title, templateId, isViewMode]);

  const patchData = (patch: Partial<PaperHeaderData>) => {
    updateAttributes({
      data: {
        ...data,
        ...patch,
      },
    });
  };

  const updateAuthor = (id: string, patch: Partial<AuthorEntry>) => {
    const next = data.authors.map((a) => (a.id === id ? { ...a, ...patch } : a));
    patchData({ authors: next });
  };

  const addAuthor = () => {
    const idx = data.authors.length + 1;
    const next: AuthorEntry[] = [
      ...data.authors,
      {
        id: `a-${Date.now()}`,
        name: `Co-Author ${idx}`,
        superscript: `${idx}`,
        affiliation: `${idx} Department, University`,
        email: `coauthor${idx}@university.edu`,
        isCorresponding: false,
      },
    ];
    patchData({ authors: next });
  };

  const removeAuthor = (id: string) => {
    if (data.authors.length <= 1) return;
    patchData({ authors: data.authors.filter((a) => a.id !== id) });
  };

  const isIEEE = templateId === 'ieee';
  const isAPA = templateId === 'apa';

  return (
    <NodeViewWrapper className="span-all mb-4 select-none" contentEditable={false}>
      <div
        className={`group relative rounded border border-transparent ${
          isViewMode ? '' : 'hover:border-slate-200/80'
        } transition-colors`}
        onMouseDownCapture={() => {
          if (!isViewMode) setSelectedBlockId('paper-header');
        }}
        onKeyDown={(e) => {
          if (e.key !== 'Escape') e.stopPropagation();
        }}
      >
        {/* APA 7th Professional Running Head (ALL CAPS flush left, page 1 flush right) */}
        {isAPA && (
          <div className="flex items-center justify-between text-[12pt] text-slate-900 mb-10 select-text">
            <span
              className={`${isViewMode ? '' : 'print-only'} uppercase tracking-normal`}
              style={{
                fontFamily: '"Times New Roman", "Source Serif 4", Georgia, serif',
              }}
            >
              {data.runningHead}
            </span>
            {!isViewMode && (
              <input
                type="text"
                value={data.runningHead}
                onChange={(e) => patchData({ runningHead: e.target.value })}
                className="no-print w-full bg-transparent uppercase tracking-normal outline-none focus:bg-blue-50/50 rounded px-1 caret-blue-700"
                placeholder="SHORTENED PAPER TITLE (MAX 50 CHARS)"
                style={{
                  fontFamily: '"Times New Roman", "Source Serif 4", Georgia, serif',
                }}
              />
            )}
            <span
              className="tabular-nums text-slate-900 ml-4 shrink-0"
              style={{
                fontFamily: '"Times New Roman", "Source Serif 4", Georgia, serif',
              }}
            >
              1
            </span>
          </div>
        )}

        {/* Paper Title */}
        <div
          className={`${isViewMode ? 'select-text' : 'print-only'} w-full whitespace-pre-wrap px-1 ${
            isIEEE
              ? 'text-center text-[24pt] font-normal leading-[1.15] text-slate-950 mb-3'
              : isAPA
                ? 'text-center text-[12pt] font-bold leading-[2.0] text-slate-950 mb-4'
                : 'text-left text-[16pt] font-bold leading-[1.25] text-slate-950 mb-2'
          }`}
          style={{
            fontFamily: '"Times New Roman", "Source Serif 4", Georgia, serif',
          }}
        >
          {data.title}
        </div>
        {!isViewMode && (
          <textarea
            ref={titleRef}
            rows={1}
            value={data.title}
            onChange={(e) => patchData({ title: e.target.value })}
            onInput={(e) => {
              const el = e.currentTarget;
              el.style.height = 'auto';
              el.style.height = `${el.scrollHeight}px`;
            }}
            placeholder="Enter full academic paper title..."
            className={`no-print select-text w-full resize-none bg-transparent border-0 outline-none focus:outline-none focus:ring-0 focus:bg-blue-50/40 rounded px-1.5 py-0.5 caret-blue-700 overflow-hidden ${
              isIEEE
                ? 'text-center text-[24pt] font-normal leading-[1.15] text-slate-950 mb-3'
                : isAPA
                  ? 'text-center text-[12pt] font-bold leading-[2.0] text-slate-950 mb-4'
                  : 'text-left text-[16pt] font-bold leading-[1.25] text-slate-950 mb-2'
            }`}
            style={{
              fontFamily: '"Times New Roman", "Source Serif 4", Georgia, serif',
            }}
          />
        )}

        {/* Authors & Affiliations Display */}
        <div
          className={`select-text ${
            isIEEE || isAPA ? 'text-center' : 'text-left'
          } ${isAPA ? 'leading-[2.0] text-[12pt] mb-4' : 'mb-3'} relative`}
          style={{
            fontFamily: '"Times New Roman", "Source Serif 4", Georgia, serif',
          }}
        >
          <div
            className={`inline-flex flex-wrap items-baseline ${
              isIEEE || isAPA ? 'justify-center' : 'justify-start'
            } gap-x-3 gap-y-0.5 ${
              isIEEE ? 'text-[11pt]' : isAPA ? 'text-[12pt]' : 'text-[10.5pt]'
            } text-slate-950`}
          >
            {data.authors.map((author, idx) => (
              <span key={author.id} className="inline-flex items-baseline">
                <span>{author.name}</span>
                {author.superscript && !isAPA && (
                  <sup className="text-[7.5pt] ml-0.5 text-slate-800">
                    {author.superscript}
                  </sup>
                )}
                {idx < data.authors.length - 1 && <span>,</span>}
              </span>
            ))}
          </div>

          {/* Affiliations & Email lines */}
          <div
            className={`${
              isAPA
                ? 'text-[12pt] leading-[2.0] text-slate-900'
                : isIEEE
                  ? 'mt-1 space-y-0.5 text-[10pt] italic text-slate-800 leading-snug'
                  : 'mt-1 space-y-0.5 text-[9.5pt] italic text-slate-700 leading-snug'
            }`}
          >
            {Array.from(
              new Map(data.authors.map((a) => [a.affiliation, a])).values()
            ).map((author) => (
              <div key={author.id}>{author.affiliation}</div>
            ))}
            {!isAPA && (
              <div
                className="not-italic text-[9pt] text-slate-800 mt-0.5"
                style={{ fontFamily: '"Courier New", "JetBrains Mono", monospace' }}
              >
                {data.authors
                  .filter((a) => a.email)
                  .map((a, i) => (
                    <span key={a.id}>
                      {i > 0 && ', '}
                      <span>{a.email}</span>
                    </span>
                  ))}
              </div>
            )}
          </div>

          {/* Corresponding Author / Author Note */}
          {data.correspondingNote && (
            <div
              className={`${
                isAPA
                  ? 'mt-4 text-[12pt] leading-[2.0] text-slate-900 text-left'
                  : 'mt-1.5 text-[8pt] text-slate-700 border-t border-slate-300/80 pt-1 inline-block px-2'
              }`}
            >
              {isAPA ? (
                <>
                  <div className="text-center font-bold">Author Note</div>
                  <p className="indent-[0.5in]">{data.correspondingNote}</p>
                </>
              ) : (
                data.correspondingNote
              )}
            </div>
          )}

          {/* Toggle Author Editor Button */}
          {!isViewMode && (
            <div className="mt-1.5 no-print select-none flex justify-center">
              <button
                type="button"
                onClick={() => {
                  setSelectedBlockId('paper-header');
                  setEditingAuthors((v) =>
                    selectedBlockId === 'paper-header' ? !v : true
                  );
                }}
                data-tooltip={
                  showAuthorEditor
                    ? 'Hide Author & Affiliation Editor'
                    : 'Edit Authors, Superscripts & Affiliations'
                }
                className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-sans font-medium text-slate-500 hover:text-blue-900 bg-slate-100/80 hover:bg-blue-50 rounded transition-colors"
              >
                {showAuthorEditor ? (
                  <>
                    <ChevronUp className="w-3 h-3" /> Hide Author Editor
                  </>
                ) : (
                  <>
                    <ChevronDown className="w-3 h-3" /> Edit Authors & Affiliations (
                    {data.authors.length})
                  </>
                )}
              </button>
            </div>
          )}

          {/* Inline Author Editor Panel */}
          {showAuthorEditor && (
            <div className="no-print mt-2 p-3 bg-slate-50 border border-slate-200 rounded-md text-left font-sans text-xs space-y-2.5 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-800">
                  Authors & Superscript Affiliations
                </span>
                <button
                  type="button"
                  onClick={addAuthor}
                  data-tooltip="Add Co-Author Row"
                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-white bg-blue-900 hover:bg-blue-800 rounded"
                >
                  <Plus className="w-3 h-3" /> Add Author
                </button>
              </div>
              {data.authors.map((author) => (
                <div
                  key={author.id}
                  className="grid grid-cols-12 gap-2 items-center bg-white p-2 rounded border border-slate-200"
                >
                  <input
                    type="text"
                    value={author.name}
                    onChange={(e) => updateAuthor(author.id, { name: e.target.value })}
                    placeholder="Full Name"
                    className="col-span-3 px-2 py-1 border border-slate-200 rounded text-xs"
                  />
                  <input
                    type="text"
                    value={author.superscript}
                    onChange={(e) =>
                      updateAuthor(author.id, { superscript: e.target.value })
                    }
                    placeholder="Sup (e.g. 1, a*)"
                    className="col-span-2 px-2 py-1 border border-slate-200 rounded text-xs"
                  />
                  <input
                    type="text"
                    value={author.affiliation}
                    onChange={(e) =>
                      updateAuthor(author.id, { affiliation: e.target.value })
                    }
                    placeholder="Affiliation"
                    className="col-span-4 px-2 py-1 border border-slate-200 rounded text-xs"
                  />
                  <input
                    type="email"
                    value={author.email}
                    onChange={(e) => updateAuthor(author.id, { email: e.target.value })}
                    placeholder="Email"
                    className="col-span-2 px-2 py-1 border border-slate-200 rounded text-xs"
                  />
                  <div className="col-span-1 flex items-center justify-end gap-1">
                    <button
                      type="button"
                      data-tooltip="Toggle Corresponding Author"
                      aria-label="Toggle Corresponding Author"
                      onClick={() =>
                        updateAuthor(author.id, {
                          isCorresponding: !author.isCorresponding,
                        })
                      }
                      className={`p-1 rounded ${
                        author.isCorresponding
                          ? 'text-blue-900 bg-blue-50'
                          : 'text-slate-400 hover:text-slate-700'
                      }`}
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      data-tooltip="Remove Author"
                      aria-label="Remove Author"
                      onClick={() => removeAuthor(author.id)}
                      disabled={data.authors.length <= 1}
                      className="p-1 text-slate-400 hover:text-red-600 disabled:opacity-30"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Corresponding Author Footnote / Author Note
                </label>
                <input
                  type="text"
                  value={data.correspondingNote}
                  onChange={(e) =>
                    patchData({ correspondingNote: e.target.value })
                  }
                  className="w-full px-2 py-1 border border-slate-200 rounded text-xs bg-white"
                  placeholder="*Corresponding author: Name (email)"
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </NodeViewWrapper>
  );
};

export const PaperHeaderNode = Node.create({
  name: 'paperHeader',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: false,

  addAttributes() {
    return {
      data: {
        default: DEFAULT_HEADER,
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="paper-header"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'paper-header' })];
  },

  addNodeView() {
    return ReactNodeViewRenderer(PaperHeaderComponent, {
      stopEvent: () => true,
    });
  },
});
