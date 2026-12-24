import type { JSONContent } from '@tiptap/core';
import type { Node } from '@tiptap/pm/model';
import type { TemplateId } from '../types/paper';
import { eligibleProse, groupableWords, MIN_WORDS, type Kind } from './offline.mjs';
import {appendixHeading} from '../utils/appendixHeading';

export interface Section {
  title: string;
  kind: Kind;
  pos: number;
  text: string;
  page?: number;
  paragraphPages?: number[];
  blockParagraphs?: boolean[];
  paragraph?: number;
  endParagraph?: number;
  ranges: {from:number;to:number;block?:boolean;list?:number;subsection?:string}[];
}

function combineShort(parts:Section[]):Section[] {
  const output:Section[]=[];
  let pending:Section[]=[];
  let words=0;
  let lastGroup:Section|undefined;
  const flush=()=>{
    // A final short tail may join a group, never a full-length paragraph.
    if(words>=MIN_WORDS || (lastGroup && pending.length)){
      const group=words>=MIN_WORDS ? {...pending[0],text:'',ranges:[]} : lastGroup!;
      if(group!==lastGroup)output.push(group);
      for(const part of pending){
        group.text+=(group.text?'\n':'')+part.text;
        group.ranges.push(...part.ranges);
        group.endParagraph=part.paragraph;
      }
      lastGroup=group;
    }else output.push(...pending);
    pending=[];
    words=0;
  };
  for(const [i,part] of parts.entries()){
    const count=groupableWords(scoringText(part.text));
    const before=parts[i-1]?.ranges[0], current=part.ranges[0];
    // A gap in editor positions can contain a heading or an excluded block.
    const siblings=before?.list!=null && before.list===current?.list && current.from===before.to+4;
    if(!count || (before && current && current.from!==before.to+2 && !siblings)){
      flush();
      lastGroup=undefined;
    }
    if(!count){output.push(part);continue;}
    pending.push(part);
    words+=count;
    if(words>=MIN_WORDS)flush();
  }
  flush();
  return output;
}

export function paragraphsOf(sections: Section[], groupShort=false): Section[] {
  return sections.flatMap(section => {
    const parts = section.text.split('\n');
    // A structured abstract has a single shared highlight and jump target.
    if(section.ranges.length===1 && section.ranges[0]?.block)return [{...section,paragraph:1}];
    const paragraphs=parts.flatMap((part, i) => {
      const text = part.trim();
      if (!text) return [];
      // Never fabricate editor positions for PDF paragraphs or hard breaks.
      const ranges = section.ranges.length === parts.length ? [section.ranges[i]] : section.ranges;
      const pos = i && ranges[0] ? ranges[0].from - (ranges[0].block?0:1) : section.pos;
      return [{ ...section, text, pos, ranges, paragraph: i + 1, page: section.paragraphPages?.[i] ?? section.page }];
    });
    return groupShort ? combineShort(paragraphs) : paragraphs;
  });
}

// Read only compact variables. In particular, don't skip all prose between
// two dollar signs or search across a newline for a missing delimiter.
const accent=/(?:bar|hat|tilde|vec|dot|ddot|overline)[ \t]*\{[ \t]*([a-zA-Z])[ \t]*\}/;
const script=/(?:[ \t]*[_^][ \t]*(?:[a-zA-Z0-9]|\{[ \t]*[a-zA-Z0-9]{1,12}[ \t]*\})|[₀-₉ₐ-ₜᵢ-ᵥⱼ⁰¹²³⁴-⁹ⁱⁿᵃᵇᶜᵈᵉᵏᵐᵒᵖʳˢᵗᵘᵛʷˣʸᶻ])/;
const wrapped=/(?:\\\([ \t]*[a-zA-Z][ \t]*\\\)|\\\[[ \t]*[a-zA-Z][ \t]*\\\]|\$\$[ \t]*[a-zA-Z][ \t]*\$\$|\$[ \t]*[a-zA-Z][ \t]*\$)/;
const inlineSymbol=new RegExp(
  /(?<![\w\\$])/.source+'(?:'+wrapped.source+'|'+
  /(?:(?:\\[\[(]|\${1,2})[ \t]*)?\\{0,2}/.source+
  '(?:'+accent.source+'|([a-zA-Z])[\u0302-\u0304\u0307\u0308\u20d7]|([a-zA-Z])(?='+script.source+'))'+
  '('+script.source+'*)'+
  /(?:(?:[ \t]*)(?:\\[)\]]|\${1,2})|\\)?/.source+')'+/(?![\w\\$])/.source,'g');
type OffsetChange={end:number;delta:number};
// Pasted PDFs can contain discretionary hyphens and line-break hints in a
// word. Leaving them in splits a token and can change passage eligibility.
// Keep visible hyphens and all actual paragraph boundaries.
function cleanBreaks(text:string,changes?:OffsetChange[]){
  if(!/[\u00ad\u200b\u2060\ufeff]/.test(text))return text;
  let delta=0;
  return text.replace(/[\u00ad\u200b\u2060\ufeff]+/g,(raw,start:number)=>{
    changes?.push({end:start-delta,delta:delta+raw.length});
    delta+=raw.length;
    return '';
  });
}
function normalizeSymbols(text:string,changes?:OffsetChange[]){
  if(!/[\\${_^\u0080-\uffff]/.test(text))return text;
  let delta=0;
  return text.replace(inlineSymbol,(raw,accented,combined,base,scripts:string,start:number)=>{
    const value=scripts===undefined?raw.match(/[a-zA-Z]/)![0]:(accented||combined||base)+scripts.normalize('NFKC').replace(/[ \t{}_^]/g,'');
    delta+=raw.length-value.length;
    changes?.push({end:start+raw.length-delta,delta});
    return value;
  });
}
export function scoringText(text:string){
  return normalizeSymbols(cleanBreaks(text));
}

// The scanner works on normalized text. Translate only verified matches
// back into the untouched editor or PDF copy for highlighting.
export function scoringSource(original:string){
  const breaks:OffsetChange[]=[],symbols:OffsetChange[]=[];
  const text=normalizeSymbols(cleanBreaks(original,breaks),symbols);
  function offset(changes:OffsetChange[],pos:number){
    for(let i=changes.length-1;i>=0;i--)if(changes[i].end<=pos)return pos+changes[i].delta;
    return pos;
  }
  return {text,offset:(pos:number)=>offset(breaks,offset(symbols,pos))};
}

// Keep offsets in the originals. Use the same input for each model and
// rebuild the paper only from paragraphs the passage scan actually checked.
export function reviewUnits(source:Section[],paragraphs:boolean,groupShort:boolean){
  const input=({kind,text}:Section)=>({kind,text:scoringText(text)});
  if(!paragraphs){
    const inputs=source.map(input);
    // Retain the exact scored text. Only the whole-paper comparison needs
    // the locations of non-prose blocks for its additional reading.
    const parts=inputs.map((part,i)=>{
      const section=source[i];
      if(part.kind!=='body')return part;
      const blocks=section.blockParagraphs??section.ranges.map(r=>!!r.block);
      if(!blocks.some(Boolean)||(!section.blockParagraphs&&part.text.split('\n').length!==blocks.length))return part;
      return {...part,blocks};
    });
    return {units:source,inputs,parts};
  }
  const rows=source.map(section=>paragraphsOf([section],groupShort));
  const inputs=rows.map(group=>group.map(input));
  const parts=inputs.map((group,i)=>({
    kind:source[i].kind,text:group.filter(r=>eligibleProse(r.text)).map(r=>r.text).join('\n')
  }));
  return {units:rows.flat(),inputs:inputs.flat(),parts};
}

function headingName(raw: string) {
  return raw.trim().replace(/^(?:(?:\d+(?:\.\d+)*|[IVXLCDM]+)[.)]?\s+|[A-Z][.)]\s+)/i, '')
    .replace(/[.:]+$/, '').trim();
}

const backMatter = /^(?:references?|bibliography|works cited|literature cited|acknowledg[e]?ments?|supplementary (?:information|materials?)|funding|conflicts? of interest|author contributions?|data availability)\b/i;
const standalone = /^(?:abstract|introduction|conclusions?|references?|bibliography|works cited|literature cited|acknowledg[e]?ments?|methods?|results|discussion|related work|supplementary (?:information|materials?))$/i;

function kindFor(name: string): Kind {
  if (/^abstract$/i.test(name)) return 'abstract';
  if (/^introduction\b/i.test(name)) return 'introduction';
  if (/\bconclusions?\b/i.test(name)) return 'conclusion';
  return 'body';
}

function mathText(attrs:Node["attrs"]){
  return String(attrs.latex||'').replace(/\\(?:begin|end)\{(?:cases|gathered|aligned)\}|\\\\/g,' ')
    .replace(/\\tfrac\{1\}\{2\}/g,'½').replace(/\\(max|min)\b/g,'$1')
    .replace(/\\(times|le|ge|sum|int|sqrt)\b/g,(_,k:string)=>
    ({times:'×',le:'≤',ge:'≥',sum:'∑',int:'∫',sqrt:'√'} as Record<string,string>)[k])
    .replace(/\\[a-zA-Z]+/g,' ').replace(/[{}_^]/g,'').trim();
}

function tableText(attrs:Node["attrs"]){
  const {title,headerRows=[],rows=[],footnote}=attrs;
  return [title,...(headerRows||[]).flat().map((cell:any)=>cell?.text),...(rows||[]).flat(),footnote]
    .filter(Boolean).join(' ').replace(/\s+/g,' ').trim();
}
export function sectionsOf(doc: Node | JSONContent[], template: TemplateId, range?: { from: number; to: number }, splitSubsections=false) {
  const sections: Section[] = [];
  const apa = template === 'apa';
  let kind: Kind = apa ? 'introduction' : 'body';
  let title = apa ? 'Introduction' : 'Main text';
  let paperTitle = '';
  let excluded = false;
  let current: Section | undefined;
  let parentTitle=title;
  let subsection:string|undefined;
  function visit(node:Node,pos:number,list?:number) {
    const type = node.type.name;
    if(type==='orderedList'||type==='bulletList'){
      node.forEach((item,offset)=>{
        if(item.type.name!=='listItem')return;
        item.forEach((child,inner)=>{
          if(['paragraph','orderedList','bulletList'].includes(child.type.name))
            visit(child,pos+2+offset+inner,pos);
        });
      });
      return;
    }
    accept(type,node.attrs,pos,node.nodeSize,list,node);
  }
  function accept(type:string,attrs:Node['attrs'],pos:number,nodeSize:number,list?:number,node?:Node,raw=''){
    if (type === 'paperHeader') {
      paperTitle = String(attrs.data?.title ?? '').trim().toLowerCase();
      return;
    }
    if (type === 'abstractBlock') {
      if (range) return; // Abstract fields use their own native text controls.
      const data = attrs.data;
      const text = template === 'imrad'
        ? ['background', 'methods', 'results', 'conclusion'].map(k => data?.structuredAbstract?.[k])
            .filter(t => typeof t === 'string' && t.trim()).join('\n')
        : typeof data?.abstract === 'string' ? data.abstract : '';
      if (text.trim()) sections.push({ title: 'Abstract', kind: 'abstract', text: text.trim(), pos,
        ranges:[{from:pos,to:pos+nodeSize,block:true}] });
      current = undefined;
      return;
    }
    if (type === 'referencesBlock') {
      excluded = true;
      return;
    }
    if(type==='academicTable'||type==='academicEquation'){
      if(excluded || (range && (pos>=range.to || pos+nodeSize<=range.from)))return;
      const text=type==='academicTable'?tableText(attrs):mathText(attrs).replace(/\s+/g,' ');
      if(!text)return;
      if(!current){
        current={kind,title,text:'',pos,ranges:[]};
        sections.push(current);
      }
      current.text+=(current.text?'\n':'')+text;
      current.ranges.push({from:pos,to:pos+nodeSize,block:true,subsection});
      return;
    }
    if (type !== 'heading' && type !== 'paragraph') return;
    let text = raw;
    node?.forEach(child => {
      text += child.type.name==='inlineEquation' && child.attrs.latex ? ' '+mathText(child.attrs)+' ' : child.isText && !child.marks.some(m => m.type.name === 'code') ? child.text : ' ';
    });
    text = text.trim();
    if (!text) return;
    // Run-in headings are common in IEEE papers and pasted PDF text.
    const inline = type==='paragraph' && list==null && /^(abstract|introduction|conclusions?)\s*[:.—–-]\s*(.+)$/i.exec(text);
    if(inline){
      title=inline[1][0].toUpperCase()+inline[1].slice(1).toLowerCase();
      kind=kindFor(title);
      parentTitle=title;
      current=undefined;
      subsection=undefined;
      excluded=false;
      text=inline[2].trim();
    }
    const name = headingName(text);
    const appendix=list==null&&!inline&&(!!appendixHeading(text)||type==='heading'&&/^append(?:ix|ices)\b/i.test(name));
    if (type === 'heading' || appendix || (list==null && text.length < 64 && standalone.test(name))) {
      if (type === 'heading' && attrs.level > 2 && !appendix && !standalone.test(name) && !backMatter.test(name)) {
        if(splitSubsections){
          current=undefined;
          title=parentTitle+' / '+text;
        }else subsection=text;
        return;
      }
      subsection=undefined;
      current = undefined;
      excluded = backMatter.test(name);
      const repeatedTitle = apa && (text.toLowerCase() === paperTitle || text === 'Full Title of the Manuscript in Title Case');
      kind = appendix ? 'body' : repeatedTitle ? 'introduction' : kindFor(name);
      title = repeatedTitle ? 'Introduction' : name || text;
      parentTitle=title;
      return;
    }
    if (excluded || /^(?:key\s*words|index terms)\s*[:—-]/i.test(text)) return;
    if (range && node) {
      const start = pos + 1;
      text = '';
      node.forEach((child, offset) => {
        const a = Math.max(0, range.from - start - offset);
        const b = Math.min(child.nodeSize, range.to - start - offset);
        if (a < b) text += child.type.name==='inlineEquation' && child.attrs.latex ? ' '+mathText(child.attrs)+' ' : child.isText && !child.marks.some(m => m.type.name === 'code')
          ? child.text!.slice(a,b) : ' ';
      });
      text = text.trim();
      if (!text) return;
    }
    if(kind==='abstract')text=text.replace(/\s+(?:key\s*words|index terms)\s*[:.—–-].*$/i,'').trim();
    if (!text) return;
    if (!current) {
      current = { kind, title, text, pos, ranges:[] };
      sections.push(current);
    } else current.text += '\n' + text;
    current.ranges.push({from:Math.max(pos+1,range?.from??0),to:Math.min(pos+nodeSize-1,range?.to??Infinity),list,subsection});
  }
  // PDF imports contain flat, single-run text blocks. Use the same section
  // boundaries and asset conversion without creating a second live editor.
  if(Array.isArray(doc)){
    doc.forEach((block,i)=>accept(block.type||'',block.attrs||{},i,2,undefined,undefined,
      block.content?.map(child=>child.type==='text'?child.text||'':' ').join('')||''));
  }else doc.forEach((node,pos)=>visit(node,pos));
  // Imported author lines can be ordinary paragraphs between title and abstract.
  if(!range&&paperTitle&&sections[1]?.kind==='abstract'&&sections[0].title==='Main text'&&sections[0].text.split(/\s+/).length<80)
    sections.shift();
  return sections;
}
