import type { ReferenceItem } from '../types/paper';
import { normalize, sourceKey } from './referenceAudit';

type Work = {
  DOI?: string;
  title?: string[];
  author?: { family?: string; name?: string }[];
  'container-title'?: string[];
  issued?: DateParts;
  'published-print'?: DateParts;
  'published-online'?: DateParts;
};
type DateParts = { 'date-parts'?: number[][] };
export type Lookup = { work?: Work; reason?: string; stop?: boolean };
export function queryFor(ref: ReferenceItem) {
  const { doi, title, malformed } = sourceKey(ref);
  if (doi) return 'doi:' + doi;
  if (!malformed && normalize(title).length >= 12 && title.length <= 500) return 'title:' + title;
  return '';
}
const clean = (value?: string) =>
  value
    ?.replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .trim() || '';
export async function lookupReference(query: string, signal: AbortSignal): Promise<Lookup> {
  const doi = query.startsWith('doi:');
  const value = query.slice(doi ? 4 : 6);
  const path = doi ? '/' + encodeURIComponent(value) : '?rows=5&query.title=' + encodeURIComponent(value);
  const controller = new AbortController();
  const cancel = () => controller.abort();
  const timer = setTimeout(cancel, 12000);
  signal.addEventListener('abort', cancel);
  try {
    signal.throwIfAborted();
    const response = await fetch('https://api.crossref.org/works' + path, {
      signal: controller.signal,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
    });
    if (response.status === 404)
      return { reason: 'DOI not found in Crossref. Check the publisher or another registry.' };
    if (response.status === 429 || response.status === 403)
      return { reason: 'Crossref limited requests. Try again later.', stop: true };
    if (!response.ok) return { reason: 'Crossref unavailable. Try again later.', stop: true };
    const { message } = await response.json();
    if (doi) {
      if (message?.DOI?.toLowerCase() !== value) return { reason: 'Crossref returned an unexpected DOI.' };
      return { work: message };
    }
    const matches = (message.items as Work[]).filter(
      (w) => w.DOI && normalize(clean(w.title?.[0])) === normalize(value),
    );
    if (matches.length !== 1)
      return {
        reason: matches.length
          ? 'Multiple title matches. Check the DOI manually.'
          : 'No exact title match among the first five Crossref results.',
      };
    return { work: matches[0] };
  } catch {
    return { reason: 'Lookup interrupted or offline. Try again later.', stop: true };
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', cancel);
  }
}

export function describeLookup(ref: ReferenceItem, result: Lookup) {
  const w = result.work;
  if (!w) return { label: 'Unverified', detail: result.reason, doi: '' };
  const title = clean(w.title?.[0]);
  const venue = clean(w['container-title']?.[0]);
  const years = [
    ...new Set(
      [w.issued, w['published-print'], w['published-online']]
        .map((d) => d?.['date-parts']?.[0]?.[0])
        .filter(Boolean),
    ),
  ];
  const author = clean(w.author?.[0]?.family || w.author?.[0]?.name);
  const raw = ref.rawText?.trim();
  const differences: string[] = [];
  const hasDoi = Boolean(sourceKey(ref).doi);
  const contains = (haystack: string, needle: string) =>
    (' ' + normalize(haystack) + ' ').includes(' ' + normalize(needle) + ' ');
  if (
    title &&
    (raw || ref.title) &&
    !(raw ? contains(raw, title) : normalize(title) === normalize(ref.title))
  )
    differences.push('title');
  if (author && (raw || ref.authors) && !contains(raw || ref.authors, author))
    differences.push('lead author');
  if (
    years.length &&
    (raw || ref.year) &&
    !years.some((year) => contains(raw || ref.year.replace(/[a-z]$/i, ''), String(year)))
  )
    differences.push('year');
  if (venue && !raw && ref.venue && normalize(venue) !== normalize(ref.venue)) differences.push('venue');
  const label =
    (hasDoi ? 'DOI found' : 'Possible title match') +
    (differences.length ? ' · Review ' + differences.join(', ') : '');
  const detail =
    [title, author && 'First author: ' + author, years.join(' / '), venue].filter(Boolean).join(' · ') ||
    'No descriptive metadata available.';
  return { label, detail, doi: w.DOI || '' };
}
