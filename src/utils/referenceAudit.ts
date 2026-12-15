import type { Node } from '@tiptap/pm/model';
import type { ReferenceItem, CitationStyle } from '../types/paper';

export function normalize(value: string) {
  return value
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function sourceKey(ref: ReferenceItem) {
  const raw = ref.rawText?.trim();
  const source = raw || [ref.details, ref.venue, ref.title].join(' ');
  let doi =
    source
      .match(/\b10\.\d{4,9}\/[^\s"<>]+/i)?.[0]
      ?.replace(/[.,;:\]}]+$/, '')
      .toLowerCase() || '';
  while (doi.endsWith(')') && doi.split(')').length > doi.split('(').length) doi = doi.slice(0, -1);
  const malformed = !doi && /(?:\bdoi\s*:|doi\.org\/|\b10\.\d{4,9}\/)/i.test(source);
  // A pasted entry's fallback title can contain the entire reference.
  const quoted = raw?.match(/[“"]([^"”]+)[”"]/)?.[1]?.replace(/[.,]+$/, '');
  const apaTitle = raw?.match(/\((?:\d{4}[a-z]?|n\.d\.)\)\.?\s+(.+?)(?:\.\s+|\.$)/i)?.[1];
  return { doi, malformed, title: raw ? quoted || apaTitle || '' : ref.title.trim() };
}

type Finding = { message: string; id?: string; from?: number; to?: number };
export function auditReferences(doc: Node, refs: ReferenceItem[], style: CitationStyle) {
  const issues: Finding[] = [];
  const used = new Set<number>();
  const index = new Map(refs.map((r, i) => [r.id, i + 1]));
  let citations = 0;
  let highest = 0;
  function inspect(numbers: number[], from: number, to: number, plain?: string) {
    citations++;
    const report = (message: string) => issues.push({ message, from, to });
    if (plain) report(plain);
    const seen = new Set<number>();
    if (!numbers.length || numbers.includes(0)) report('Citation has a missing reference.');
    for (const n of numbers) {
      if (!n) continue;
      if (seen.has(n)) report('Repeated [' + n + '] in one citation.');
      seen.add(n);
      if (used.has(n)) continue;
      if (style === 'ieee' && n !== highest + 1)
        report('First appearance of [' + n + '] is out of order. Review reference order.');
      highest = Math.max(highest, n);
      used.add(n);
    }
  }
  function scan(text: string, start: number) {
    for (const match of text.matchAll(/\[([\d,–—\s-]+|\?)\](?:\s*[-–—]\s*\[(\d+)\])?/g)) {
      if (!/[\d?]/.test(match[1])) continue;
      const from = start + match.index;
      const nums: number[] = [];
      let invalid = false;
      for (const part of (match[1] + (match[2] ? '-' + match[2] : '')).split(',')) {
        const pair = part.trim().match(/^(\d+)(?:\s*[-–—]\s*(\d+))?$/);
        const a = Number(pair?.[1]),
          b = Number(pair?.[2] ?? a);
        if (!a || b < a || b > refs.length) {
          invalid = true;
          continue;
        }
        if (nums.length + b - a > refs.length + 100) {
          invalid = true;
          break;
        }
        for (let n = a; n <= b; n++) nums.push(n);
      }
      const label = match[0].slice(0, 64);
      if (invalid) {
        const message = label + ' — invalid range or missing reference.';
        if (nums.length) inspect(nums, from, from + match[0].length, message);
        else {
          citations++;
          issues.push({ from, to: from + match[0].length, message });
        }
      } else
        inspect(
          nums,
          from,
          from + match[0].length,
          label +
            (style === 'apa'
              ? ' — numeric citation in APA text.'
              : ' — plain text, won’t renumber automatically.'),
        );
    }
    for (const match of text.matchAll(/\(([^()\n]{1,300})\)/g)) {
      for (const part of match[1].split(';')) {
        const apa = part.trim().match(/^([\p{L}.'’ &-]+),\s*(\d{4}[a-z]?|n\.d\.)$/iu);
        if (!apa) continue;
        const name = normalize(apa[1].split(/\s+et al|\s*&\s*/i)[0]);
        const candidates = refs.flatMap((r, i) =>
          (' ' + normalize(r.authors) + ' ').includes(' ' + name + ' ') &&
          (r.year || 'n.d.').toLowerCase() === apa[2].toLowerCase()
            ? [i + 1]
            : [],
        );
        const from = start + match.index;
        citations++;
        if (candidates.length === 1) used.add(candidates[0]);
        issues.push({
          from,
          to: from + match[0].length,
          message:
            part.trim() +
            ' — ' +
            (candidates.length === 0
              ? 'no matching author and year.'
              : candidates.length > 1
                ? 'ambiguous author and year.'
                : style === 'ieee'
                  ? 'author-year citation in IEEE text.'
                  : 'plain text, check link to entry ' + candidates[0] + '.'),
        });
      }
    }
  }
  doc.descendants((node, pos) => {
    if (node.type.spec.code || node.type.name === 'referencesBlock') return false;
    if (!node.isTextblock) return;
    let buffer = '',
      start = 0;
    function flush() {
      if (buffer) scan(buffer, start);
      buffer = '';
    }
    node.forEach((child, offset) => {
      const from = pos + 1 + offset;
      if (child.isText && !child.marks.some((m) => m.type.spec.code)) {
        if (!buffer) start = from;
        buffer += child.text;
      } else {
        flush();
        if (child.type.name === 'citationNode') {
          const ids: string[] = Array.isArray(child.attrs.refIds) ? child.attrs.refIds : [];
          inspect(
            ids.map((id) => index.get(id) || 0).sort((a, b) => a - b),
            from,
            from + child.nodeSize,
          );
        }
      }
    });
    flush();
    return false;
  });
  const keys = new Map<string, number>();
  refs.forEach((ref, i) => {
    const { doi, malformed, title } = sourceKey(ref);
    const report = (message: string) =>
      issues.push({ message: 'Entry ' + (i + 1) + ' · ' + message, id: ref.id });
    const fingerprint = normalize(title || ref.rawText?.trim() || '');
    const candidates = [doi && 'doi:' + doi, fingerprint.length >= 12 && 'text:' + fingerprint];
    let duplicate = false;
    for (const key of candidates) {
      if (!key) continue;
      const prior = keys.get(key);
      if (prior && !duplicate) {
        report((key.startsWith('doi:') ? 'Same DOI as ' : 'Possible duplicate of ') + 'entry ' + prior + '.');
        duplicate = true;
      }
      if (!prior) keys.set(key, i + 1);
    }
    if (malformed) report('Check DOI format.');
    if (!ref.rawText?.trim()) {
      const missing = (['authors', 'title', 'year', 'venue'] as const).filter((k) => !ref[k]?.trim());
      if (missing.length) report('Check missing ' + missing.join(', ') + '.');
      if (ref.year && !/^(?:\d{4}[a-z]?|n\.d\.)$/i.test(ref.year.trim())) report('Check publication year.');
    }
    if (!used.has(i + 1)) report('No citation detected.');
  });
  return { issues, citations, used: used.size };
}
