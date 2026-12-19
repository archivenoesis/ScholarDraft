import { mergeAttributes, Node } from '@tiptap/core';
import { NodeViewWrapper, NodeViewProps, ReactNodeViewRenderer, useEditorState } from '@tiptap/react';
import React, { useEffect, useRef, useState } from 'react';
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

type FocusTarget = {
  authorId?: string;
  field: 'name' | 'affiliation' | 'email' | 'corresponding';
};

function readEditablePlainText(el: HTMLElement): string {
  const raw = (el.innerText ?? el.textContent ?? '').replace(/\r\n/g, '\n');
  // Browsers sometimes leave a single trailing \n inside empty/edited contentEditable blocks
  if (raw === '\n') return '';
  return raw.endsWith('\n') ? raw.slice(0, -1) : raw;
}

// NodeView props arrive after React restores controlled inputs. Let the browser
// own the caret, writing back only when undo or an external edit changes text.
function AuthorInput({value, ref, ...props}: React.ComponentPropsWithRef<'input'>) {
  const field = useRef<HTMLInputElement>(null);
  React.useImperativeHandle(ref, () => field.current!);
  React.useLayoutEffect(() => {
    const next = String(value ?? '');
    if (field.current && field.current.value !== next) field.current.value = next;
  }, [value]);
  return <input {...props} ref={field} defaultValue={value} />;
}

const PaperHeaderComponent: React.FC<NodeViewProps> = ({ node, editor, updateAttributes }) => {
  const customHeader=useEditorState({editor,selector:({editor})=>!!editor.state.doc.attrs.pageHeaderFooter});
  const { templateId, selectedBlockId, isViewMode, setSelectedBlockId } =
    usePaperEditorContext();
  const data: PaperHeaderData = {
    ...DEFAULT_HEADER,
    ...(node.attrs.data as Partial<PaperHeaderData>),
  };
  const [editingAuthors, setEditingAuthors] = useState(false);
  const [localTitle, setLocalTitle] = useState(data.title);
  const [localRunningHead, setLocalRunningHead] = useState(data.runningHead);
  const titleEditableRef = useRef<HTMLDivElement>(null);
  const authorInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const correspondingInputRef = useRef<HTMLInputElement>(null);
  const pendingFocusRef = useRef<FocusTarget | null>(null);

  const isEditingTitleRef = useRef(false);
  const isEditingRunningHeadRef = useRef(false);
  const titleFlushTimerRef = useRef<number | null>(null);
  const runningHeadFlushTimerRef = useRef<number | null>(null);
  const latestDataRef = useRef(data);
  latestDataRef.current = data;

  const showAuthorEditor =
    !isViewMode && editingAuthors && selectedBlockId === 'paper-header';

  // Collapse author editor flag whenever focus/selection moves away from paper-header
  useEffect(() => {
    if (selectedBlockId !== 'paper-header' && editingAuthors) {
      setEditingAuthors(false);
    }
  }, [selectedBlockId, editingAuthors]);

  // Sync external title changes into state & contentEditable DOM when not actively typing
  useEffect(() => {
    if (!isEditingTitleRef.current) {
      if (localTitle !== data.title) {
        setLocalTitle(data.title);
      }
      const el = titleEditableRef.current;
      if (el && document.activeElement !== el) {
        const current = readEditablePlainText(el);
        if (current !== data.title) {
          el.textContent = data.title;
        }
      }
    }
  }, [data.title, localTitle, isViewMode]);

  // Ensure initial mount populates title DOM even if data.title matches initial localTitle
  useEffect(() => {
    const el = titleEditableRef.current;
    if (el && !isEditingTitleRef.current && readEditablePlainText(el) !== data.title) {
      el.textContent = data.title;
    }
  }, [isViewMode, data.title]);

  useEffect(() => {
    if (!isEditingRunningHeadRef.current && localRunningHead !== data.runningHead) {
      setLocalRunningHead(data.runningHead);
    }
  }, [data.runningHead, localRunningHead]);

  useEffect(() => {
    if (!showAuthorEditor || !pendingFocusRef.current) return;
    const target = pendingFocusRef.current;
    pendingFocusRef.current = null;
    requestAnimationFrame(() => {
      if (target.field === 'corresponding') {
        correspondingInputRef.current?.focus();
        return;
      }
      const key = `${target.authorId || latestDataRef.current.authors[0]?.id}:${target.field}`;
      const input = authorInputRefs.current[key];
      if (input) {
        input.focus();
      }
    });
  }, [showAuthorEditor]);

  useEffect(() => {
    return () => {
      if (titleFlushTimerRef.current !== null) {
        window.clearTimeout(titleFlushTimerRef.current);
      }
      if (runningHeadFlushTimerRef.current !== null) {
        window.clearTimeout(runningHeadFlushTimerRef.current);
      }
    };
  }, []);

  const patchData = (patch: Partial<PaperHeaderData>) => {
    updateAttributes({
      data: {
        ...latestDataRef.current,
        ...patch,
      },
    });
  };

  const commitTitleNow = (value: string) => {
    if (titleFlushTimerRef.current !== null) {
      window.clearTimeout(titleFlushTimerRef.current);
      titleFlushTimerRef.current = null;
    }
    if (value !== latestDataRef.current.title) {
      patchData({ title: value });
    }
  };

  const scheduleTitleCommit = (value: string) => {
    if (titleFlushTimerRef.current !== null) {
      window.clearTimeout(titleFlushTimerRef.current);
    }
    titleFlushTimerRef.current = window.setTimeout(() => {
      titleFlushTimerRef.current = null;
      if (value !== latestDataRef.current.title) {
        patchData({ title: value });
      }
    }, 150);
  };

  const commitRunningHeadNow = (value: string) => {
    if (runningHeadFlushTimerRef.current !== null) {
      window.clearTimeout(runningHeadFlushTimerRef.current);
      runningHeadFlushTimerRef.current = null;
    }
    if (value !== latestDataRef.current.runningHead) {
      patchData({ runningHead: value });
    }
  };

  const scheduleRunningHeadCommit = (value: string) => {
    if (runningHeadFlushTimerRef.current !== null) {
      window.clearTimeout(runningHeadFlushTimerRef.current);
    }
    runningHeadFlushTimerRef.current = window.setTimeout(() => {
      runningHeadFlushTimerRef.current = null;
      if (value !== latestDataRef.current.runningHead) {
        patchData({ runningHead: value });
      }
    }, 150);
  };

  const openAuthorEditor = (focusTarget?: FocusTarget) => {
    if (isViewMode) return;
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed) return;
    if (focusTarget) {
      pendingFocusRef.current = focusTarget;
    }
    setSelectedBlockId('paper-header');
    setEditingAuthors(true);
    if (showAuthorEditor && focusTarget) {
      requestAnimationFrame(() => {
        if (focusTarget.field === 'corresponding') {
          correspondingInputRef.current?.focus();
          return;
        }
        const key = `${focusTarget.authorId || data.authors[0]?.id}:${focusTarget.field}`;
        authorInputRefs.current[key]?.focus();
      });
    }
  };

  const updateAuthor = (id: string, patch: Partial<AuthorEntry>) => {
    const next = data.authors.map((a) => (a.id === id ? { ...a, ...patch } : a));
    patchData({ authors: next });
  };

  const addAuthor = () => {
    const idx = data.authors.length + 1;
    const newId = `a-${Date.now()}`;
    const next: AuthorEntry[] = [
      ...data.authors,
      {
        id: newId,
        name: `Co-Author ${idx}`,
        superscript: `${idx}`,
        affiliation: `${idx} Department, University`,
        email: `coauthor${idx}@university.edu`,
        isCorresponding: false,
      },
    ];
    patchData({ authors: next });
    requestAnimationFrame(() => {
      authorInputRefs.current[`${newId}:name`]?.focus();
    });
  };

  const removeAuthor = (id: string) => {
    if (data.authors.length <= 1) return;
    patchData({ authors: data.authors.filter((a) => a.id !== id) });
  };

  const isIEEE = templateId === 'ieee';
  const isAPA = templateId === 'apa';
  const titleTypographyClasses = isIEEE
    ? 'text-center text-[24pt] font-normal leading-[1.15] text-slate-950'
    : isAPA
      ? 'text-center text-[12pt] font-bold leading-[2.0] text-slate-950'
      : 'text-left text-[16pt] font-bold leading-[1.25] text-slate-950';

  return (
    <NodeViewWrapper className="span-all mb-4" contentEditable={false}>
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
        {isAPA && !customHeader && (
          <div className="flex items-center justify-between text-[12pt] text-slate-900 mb-10 select-text">
            <span
              className={`${isViewMode ? '' : 'print-only'} uppercase tracking-normal`}
              style={{
                fontFamily: '"Times New Roman", "Source Serif 4", Georgia, serif',
              }}
            >
              {localRunningHead}
            </span>
            {!isViewMode && (
              <input
                type="text"
                value={localRunningHead}
                onMouseDown={(e) => e.stopPropagation()}
                onFocus={() => {
                  isEditingRunningHeadRef.current = true;
                }}
                onBlur={(e) => {
                  isEditingRunningHeadRef.current = false;
                  commitRunningHeadNow(e.target.value);
                }}
                onChange={(e) => {
                  const val = e.target.value;
                  setLocalRunningHead(val);
                  scheduleRunningHeadCommit(val);
                }}
                onKeyDown={(e) => {
                  if (e.ctrlKey || e.metaKey) {
                    commitRunningHeadNow(e.currentTarget.value);
                  }
                }}
                className="no-print w-full bg-transparent uppercase tracking-normal outline-none focus:bg-blue-50/50 rounded px-1 caret-blue-700"
                placeholder="SHORTENED PAPER TITLE (MAX 50 CHARS)"
                style={{
                  fontFamily: '"Times New Roman", "Source Serif 4", Georgia, serif',
                  caretColor: '#1d4ed8',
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
        {isViewMode ? (
          <div
            className={`select-text w-full whitespace-pre-wrap break-words px-1.5 py-0.5 ${titleTypographyClasses} ${
              isIEEE ? 'mb-3' : isAPA ? 'mb-4' : 'mb-2'
            }`}
            style={{
              fontFamily: '"Times New Roman", "Source Serif 4", Georgia, serif',
            }}
          >
            {localTitle}
          </div>
        ) : (
          <div
            ref={titleEditableRef}
            contentEditable
            spellCheck
            suppressContentEditableWarning
            role="textbox"
            data-find-field="data.title"
            aria-label="Paper Title"
            aria-multiline="true"
            data-placeholder="Enter full academic paper title..."
            onMouseDown={(e) => {
              e.stopPropagation();
            }}
            onFocus={() => {
              isEditingTitleRef.current = true;
              setSelectedBlockId('paper-header');
            }}
            onBlur={(e) => {
              isEditingTitleRef.current = false;
              const txt = readEditablePlainText(e.currentTarget);
              if (!txt && e.currentTarget.innerHTML !== '') {
                e.currentTarget.innerHTML = '';
              }
              setLocalTitle(txt);
              commitTitleNow(txt);
            }}
            onInput={(e) => {
              const txt = readEditablePlainText(e.currentTarget);
              if (!txt && e.currentTarget.innerHTML !== '') {
                e.currentTarget.innerHTML = '';
              }
              setLocalTitle(txt);
              scheduleTitleCommit(txt);
            }}
            onPaste={(e) => {
              e.preventDefault();
              const plain = e.clipboardData.getData('text/plain');
              if (!plain) return;
              if (typeof document.execCommand === 'function') {
                document.execCommand('insertText', false, plain);
              } else {
                const sel = window.getSelection();
                if (sel && sel.rangeCount > 0) {
                  const range = sel.getRangeAt(0);
                  range.deleteContents();
                  const textNode = document.createTextNode(plain);
                  range.insertNode(textNode);
                  range.setStartAfter(textNode);
                  range.collapse(true);
                  sel.removeAllRanges();
                  sel.addRange(range);
                }
              }
              const txt = readEditablePlainText(e.currentTarget);
              setLocalTitle(txt);
              scheduleTitleCommit(txt);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                if (typeof document.execCommand === 'function') {
                  document.execCommand('insertText', false, '\n');
                }
                const txt = readEditablePlainText(e.currentTarget);
                setLocalTitle(txt);
                scheduleTitleCommit(txt);
                return;
              }
              if (e.ctrlKey || e.metaKey) {
                commitTitleNow(readEditablePlainText(e.currentTarget));
              }
            }}
            className={`select-text w-full min-h-[1.2em] whitespace-pre-wrap break-words outline-none focus:outline-none focus:bg-blue-50/40 rounded px-1.5 py-0.5 cursor-text caret-blue-700 empty:before:content-[attr(data-placeholder)] empty:before:text-slate-400 empty:before:pointer-events-none ${titleTypographyClasses} ${
              isIEEE ? 'mb-3' : isAPA ? 'mb-4' : 'mb-2'
            }`}
            style={{
              fontFamily: '"Times New Roman", "Source Serif 4", Georgia, serif',
              caretColor: '#1d4ed8',
              userSelect: 'text',
              WebkitUserSelect: 'text',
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
            onClick={() => openAuthorEditor({ authorId: data.authors[0]?.id, field: 'name' })}
            data-tooltip={isViewMode ? undefined : 'Click to Edit Authors & Affiliations'}
            className={
              isViewMode
                ? ''
                : 'cursor-pointer rounded px-1 -mx-1 py-0.5 hover:bg-blue-50/40 transition-colors'
            }
          >
            <div
              className={`inline-flex flex-wrap items-baseline ${
                isIEEE || isAPA ? 'justify-center' : 'justify-start'
              } gap-x-3 gap-y-0.5 ${
                isIEEE ? 'text-[11pt]' : isAPA ? 'text-[12pt]' : 'text-[10.5pt]'
              } text-slate-950`}
            >
              {data.authors.map((author, idx) => (
                <span
                  key={author.id}
                  onClick={(e) => {
                    if (isViewMode) return;
                    e.stopPropagation();
                    openAuthorEditor({ authorId: author.id, field: 'name' });
                  }}
                  className="inline-flex items-baseline hover:underline decoration-blue-400/70 underline-offset-2"
                >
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
                <div
                  key={author.id}
                  onClick={(e) => {
                    if (isViewMode) return;
                    e.stopPropagation();
                    openAuthorEditor({ authorId: author.id, field: 'affiliation' });
                  }}
                >
                  <span className="whitespace-pre-line">{author.affiliation}</span>
                </div>
              ))}
              {!isAPA && (
                <div
                  className="not-italic text-[9pt] text-slate-800 mt-0.5"
                  style={{ fontFamily: '"Courier New", "JetBrains Mono", monospace' }}
                >
                  {data.authors
                    .filter((a) => a.email)
                    .map((a, i) => (
                      <span
                        key={a.id}
                        onClick={(e) => {
                          if (isViewMode) return;
                          e.stopPropagation();
                          openAuthorEditor({ authorId: a.id, field: 'email' });
                        }}
                      >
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
                onClick={(e) => {
                  if (isViewMode) return;
                  e.stopPropagation();
                  openAuthorEditor({ field: 'corresponding' });
                }}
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
          </div>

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
            <div
              onMouseDown={(e) => e.stopPropagation()}
              className="no-print mt-2 p-3 bg-slate-50 border border-slate-200 rounded-md text-left font-sans text-xs space-y-2.5 shadow-sm"
            >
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
                  <AuthorInput
                    ref={(el) => {
                      authorInputRefs.current[`${author.id}:name`] = el;
                    }}
                    type="text"
                    value={author.name}
                    onChange={(e) => updateAuthor(author.id, { name: e.target.value })}
                    placeholder="Full Name"
                    className="col-span-3 px-2 py-1 border border-slate-200 rounded text-xs caret-blue-700"
                  />
                  <AuthorInput
                    type="text"
                    value={author.superscript}
                    onChange={(e) =>
                      updateAuthor(author.id, { superscript: e.target.value })
                    }
                    placeholder="Sup (e.g. 1, a*)"
                    className="col-span-2 px-2 py-1 border border-slate-200 rounded text-xs caret-blue-700"
                  />
                  <AuthorInput
                    ref={(el) => {
                      authorInputRefs.current[`${author.id}:affiliation`] = el;
                    }}
                    type="text"
                    value={author.affiliation}
                    onChange={(e) =>
                      updateAuthor(author.id, { affiliation: e.target.value })
                    }
                    placeholder="Affiliation"
                    className="col-span-4 px-2 py-1 border border-slate-200 rounded text-xs caret-blue-700"
                  />
                  <AuthorInput
                    ref={(el) => {
                      authorInputRefs.current[`${author.id}:email`] = el;
                    }}
                    type="email"
                    multiple
                    value={author.email}
                    onChange={(e) => updateAuthor(author.id, { email: e.target.value })}
                    placeholder="Email"
                    className="col-span-2 px-2 py-1 border border-slate-200 rounded text-xs caret-blue-700"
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
                <AuthorInput
                  ref={correspondingInputRef}
                  type="text"
                  value={data.correspondingNote}
                  onChange={(e) =>
                    patchData({ correspondingNote: e.target.value })
                  }
                  className="w-full px-2 py-1 border border-slate-200 rounded text-xs bg-white caret-blue-700"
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
      ignoreMutation: () => true,
    });
  },
});
