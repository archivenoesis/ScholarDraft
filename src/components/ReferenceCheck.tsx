import { useEffect, useMemo, useRef, useState } from 'react';
import type { Editor } from '@tiptap/react';
import type { ReferenceItem, CitationStyle } from '../types/paper';
import { auditReferences } from '../utils/referenceAudit';
import { queryFor, lookupReference, describeLookup, type Lookup } from '../utils/referenceLookup';

type Props = { editor: Editor; refs: ReferenceItem[]; style: CitationStyle; onOpen: (id: string) => void };

export function ReferenceCheck(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <details
      className="rounded-md border border-blue-200 bg-blue-50/50 text-xs text-slate-700"
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary className="cursor-pointer p-2 font-semibold text-blue-950">
        Check citations &amp; references
      </summary>
      {open && <Results {...props} />}
    </details>
  );
}

function Results({ editor, refs, style, onOpen }: Props) {
  // Reuse the editor shell's batched refresh instead of scanning the entire
  // paper on every keypress. Navigation below checks for stale positions.
  const doc = editor.state.doc;
  const audit = useMemo(() => auditReferences(doc, refs, style), [doc, refs, style]);
  const queries = useMemo(() => refs.map(queryFor), [refs]);
  const unique = [...new Set(queries.filter(Boolean))];
  const dois = unique.filter((q) => q.startsWith('doi:'));
  const titles = unique.filter((q) => q.startsWith('title:'));
  const [results, setResults] = useState<Record<string, Lookup>>({});
  const [progress, setProgress] = useState('');
  const running = useRef<AbortController | null>(null);
  const signature = JSON.stringify(unique);
  useEffect(() => () => running.current?.abort(), [signature]);
  async function verify(queue: string[]) {
    if (running.current) return;
    const controller = new AbortController();
    running.current = controller;
    const { signal } = controller;
    try {
      for (const [i, key] of queue.entries()) {
        if (signal.aborted) break;
        setProgress('Checking ' + (i + 1) + ' of ' + queue.length);
        const result = await lookupReference(key, signal);
        if (signal.aborted) break;
        setResults((prev) => ({ ...prev, [key]: result }));
        if (result.stop) break;
        if (i + 1 < queue.length)
          await new Promise((resolve) => setTimeout(resolve, key.startsWith('doi:') ? 260 : 1100));
      }
    } finally {
      running.current = null;
      setProgress('');
    }
  }
  const action =
    'rounded border border-blue-200 bg-white px-2 py-1 font-medium text-blue-900 hover:bg-blue-100 disabled:opacity-50';
  const row = 'block w-full text-left p-2 hover:bg-blue-50 break-words';
  return (
    <div className="px-2 pb-2 space-y-2 text-[11px] leading-4">
      <p aria-live="polite">
        {audit.citations} citation groups · {audit.used}/{refs.length} entries cited · {audit.issues.length}{' '}
        to review
      </p>
      {!!audit.issues.length && (
        <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 rounded bg-white">
          {audit.issues.map(({ id, message, from, to }, i) => (
            <button
              key={i}
              type="button"
              className={row}
              title={id ? 'Show reference' : 'Show citation'}
              onClick={() => {
                if (id) onOpen(id);
                else if (from != null && to != null && editor.state.doc === doc)
                  editor.chain().focus().setTextSelection({ from, to }).scrollIntoView().run();
              }}
            >
              {message}
            </button>
          ))}
        </div>
      )}
      <p>
        Checks linked citations, bracketed numbers and parenthetical author–year text. Review plain text
        manually.
      </p>
      {unique.length > 0 ? (
        <>
          <p className="border-t border-blue-100 pt-2">
            Each button sends all eligible DOIs or all eligible titles without DOIs to Crossref. An unmatched
            record does not prove fabrication.
          </p>
          <div className="flex flex-wrap items-center gap-1">
            {progress ? (
              <>
                <span role="status">{progress}</span>
                <button type="button" className={action} onClick={() => running.current?.abort()}>
                  Stop
                </button>
              </>
            ) : (
              <>
                {!!dois.length && (
                  <button type="button" className={action} onClick={() => verify(dois)}>
                    Verify DOIs ({dois.length})
                  </button>
                )}
                {!!titles.length && (
                  <button type="button" className={action} onClick={() => verify(titles)}>
                    Search titles ({titles.length})
                  </button>
                )}
              </>
            )}
          </div>
          <div className="max-h-56 overflow-y-auto rounded divide-y divide-slate-100 bg-white">
            {refs.map((ref, i) => {
              const result = results[queries[i]];
              if (!result) return null;
              const { label, detail, doi } = describeLookup(ref, result);
              return (
                <button type="button" className={row} key={ref.id} onClick={() => onOpen(ref.id)}>
                  <strong className={label === 'DOI found' ? 'text-blue-900' : 'text-amber-800'}>
                    Entry {i + 1} · {label}
                  </strong>
                  <span className="block">{detail}</span>
                  {doi && <span className="block break-all text-slate-500">{doi}</span>}
                </button>
              );
            })}
          </div>
        </>
      ) : null}
      {queries.includes('') && (
        <p>
          For online checks, add a DOI or a structured title of at least 12 characters to entries without one.
        </p>
      )}
    </div>
  );
}
