import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { countWords } from '../utils/academicHelpers';

function metrics(text: string, paragraphs: number) {
  const words = countWords(text);
  const lines = text.split(/\n+/).filter(line => line.trim());
  const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'sentence' }) : null;
  const sentences = lines.reduce((n, line) => n + (segmenter
    ? Array.from(segmenter.segment(line)).length
    : line.split(/[.!?]+\s*/).filter(Boolean).length), 0);
  return [words, Array.from(text.replace(/\n/g, '')).length, Array.from(text.replace(/\s/g, '')).length,
    sentences, paragraphs, Math.ceil(words / 200)];
}

export function WordDetails({ total, text, paragraphs, selection }: {
  total: number; text: string; paragraphs: number; selection: () => string;
}) {
  const [snapshot, setSnapshot] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const data = useMemo(() => {
    if (snapshot === null) return null;
    return { paper: metrics(text, paragraphs), selected: snapshot.trim()
      ? metrics(snapshot, snapshot.split(/\n+/).filter(s => s.trim()).length) : null };
  }, [text, paragraphs, snapshot]);
  useEffect(() => {
    if (!data) return;
    const outside = (event: MouseEvent) => { if (!root.current?.contains(event.target as Node)) setSnapshot(null); };
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') setSnapshot(null); };
    document.addEventListener('mousedown', outside);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', outside);
      document.removeEventListener('keydown', key);
    };
  }, [data]);

  return <div ref={root}>
    <button type="button" onMouseDown={e => e.preventDefault()} aria-expanded={!!data}
      className="underline decoration-dotted underline-offset-4 hover:text-blue-900"
      title="Word count details" onClick={() => setSnapshot(data ? null : selection())}>Words: {total.toLocaleString()}</button>
    {data && <section aria-label="Word count details" className="fixed bottom-10 left-3 z-50 bg-white rounded-xl border border-slate-200 p-4 shadow-xl text-slate-800 w-[min(360px,92vw)] max-h-[calc(100dvh-52px)] overflow-auto whitespace-normal">
      <div className="flex items-center justify-between mb-3">
        <h2 className="font-semibold text-sm">Word count</h2>
        <button type="button" aria-label="Close word count" onClick={() => setSnapshot(null)}><X size={16}/></button>
      </div>
      <table className="w-full text-right tabular-nums">
        <thead className="text-slate-500"><tr><th/><th>Paper</th>{data.selected && <th>Selection</th>}</tr></thead>
        <tbody>{['Words','Characters','Without spaces','Sentences','Paragraphs','Reading time'].map((label, i) =>
          <tr key={label} className="border-b border-slate-100">
            <th className="py-2 text-left font-medium">{label}</th>
            <td>{data.paper[i].toLocaleString()}{i === 5 && ' min'}</td>
            {data.selected && <td className="font-semibold text-blue-900">{data.selected[i].toLocaleString()}{i === 5 && ' min'}</td>}
          </tr>)}</tbody>
      </table>
      <p className="mt-3 text-[11px] leading-relaxed text-slate-500">Paper totals exclude the bibliography. Paragraphs count nonempty body paragraphs. Reading time assumes 200 words per minute.</p>
    </section>}
  </div>;
}
