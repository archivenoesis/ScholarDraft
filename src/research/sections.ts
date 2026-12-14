import type { Node } from '@tiptap/pm/model';
import type { TemplateId } from '../types/paper';
import type { Kind } from './scoring';

export interface Section {
  title: string;
  kind: Kind;
  pos: number;
  text: string;
  ranges: {from:number;to:number;block?:boolean}[];
}

function headingName(raw: string) {
  return raw.trim().replace(/^(?:(?:\d+(?:\.\d+)*|[IVXLCDM]+)[.)]?\s+|[A-Z][.)]\s+)/i, '')
    .replace(/[.:]+$/, '').trim();
}

const backMatter = /^(?:references?|bibliography|works cited|literature cited|acknowledg[e]?ments?|appendi(?:x|ces)|supplementary (?:information|material)|funding|conflicts? of interest|author contributions?|data availability)\b/i;
const standalone = /^(?:abstract|introduction|conclusions?|references?|bibliography|works cited|acknowledg[e]?ments?|methods?|results|discussion|related work|appendix)$/i;

function kindFor(name: string): Kind {
  if (/^abstract$/i.test(name)) return 'abstract';
  if (/^introduction\b/i.test(name)) return 'introduction';
  if (/\bconclusions?\b/i.test(name)) return 'conclusion';
  return 'body';
}

// Use document positions, not the paginated DOM. Include only top-level prose
// and the visible abstract fields. Never read the header's duplicate abstract.
export function sectionsOf(doc: Node, template: TemplateId, range?: { from: number; to: number }) {
  const sections: Section[] = [];
  const apa = template === 'apa';
  let kind: Kind = apa ? 'introduction' : 'body';
  let title = apa ? 'Introduction' : 'Main text';
  let paperTitle = '';
  let excluded = false;
  let current: Section | undefined;
  doc.forEach((node, pos) => {
    const type = node.type.name;
    if (type === 'paperHeader') {
      paperTitle = String(node.attrs.data?.title ?? '').trim().toLowerCase();
      return;
    }
    if (type === 'abstractBlock') {
      if (range) return; // Abstract fields use their own native text controls.
      const data = node.attrs.data;
      const text = template === 'imrad'
        ? ['background', 'methods', 'results', 'conclusion'].map(k => data?.structuredAbstract?.[k])
            .filter(t => typeof t === 'string' && t.trim()).join('\n')
        : typeof data?.abstract === 'string' ? data.abstract : '';
      if (text.trim()) sections.push({ title: 'Abstract', kind: 'abstract', text: text.trim(), pos,
        ranges:[{from:pos,to:pos+node.nodeSize,block:true}] });
      current = undefined;
      return;
    }
    if (type === 'referencesBlock') {
      excluded = true;
      return;
    }
    if (type !== 'heading' && type !== 'paragraph') return;
    let text = '';
    node.forEach(child => {
      text += child.isText && !child.marks.some(m => m.type.name === 'code') ? child.text : ' ';
    });
    text = text.trim();
    if (!text) return;
    const name = headingName(text);
    if (type === 'heading' || (text.length < 64 && standalone.test(name))) {
      // Subsections contribute prose to the parent, even when short.
      if (type === 'heading' && node.attrs.level > 2 && !backMatter.test(name)) return;
      current = undefined;
      excluded = backMatter.test(name);
      const repeatedTitle = apa && (text.toLowerCase() === paperTitle || text === 'Full Title of the Manuscript in Title Case');
      kind = repeatedTitle ? 'introduction' : kindFor(name);
      title = repeatedTitle ? 'Introduction' : name || text;
      return;
    }
    if (excluded || /^(?:key\s*words|index terms)\s*[:—-]/i.test(text)) return;
    if (range) {
      const start = pos + 1;
      text = '';
      node.forEach((child, offset) => {
        const a = Math.max(0, range.from - start - offset);
        const b = Math.min(child.nodeSize, range.to - start - offset);
        if (a < b) text += child.isText && !child.marks.some(m => m.type.name === 'code')
          ? child.text!.slice(a,b) : ' ';
      });
      text = text.trim();
      if (!text) return;
    }
    if (!current) {
      current = { kind, title, text, pos, ranges:[] };
      sections.push(current);
    } else current.text += '\n' + text;
    current.ranges.push({from:Math.max(pos+1,range?.from??0),to:Math.min(pos+node.nodeSize-1,range?.to??Infinity)});
  });
  return sections;
}
