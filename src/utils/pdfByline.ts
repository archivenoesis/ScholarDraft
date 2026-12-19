import type {AuthorEntry} from '../types/paper';
import {newAssetId} from '../extensions/PaperAssets';
import type {Run} from './pdfLayout';

type Line=Run & {cells:Run[]};
const email=/[\w.%+'-]+@[\w.-]+\.[a-z]{2,}/gi;
const note=/^(?:(?:[*†‡]\s*)?(?:correspond(?:ing author|ence)|author note|equal contribution)|[*†‡]\s*These authors)/i;
const organization=/\b(?:university|institute|department|college|school|laboratory|faculty|hospital|academy|research center|published|received|accepted|conference|journal|abstract|keywords|doi)\b/i;
const digits='⁰¹²³⁴⁵⁶⁷⁸⁹';
const markers=(s:string)=>s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g,c=>String(digits.indexOf(c)));

function parseNames(line:string){
  const names=markers(line).replace(/^by\s+/i,'').split(/\s*(?:,\s*(?:and\s+)?(?=\p{Lu})|\s+and\s+|\s*&\s*|;)\s*/u);
  const result:AuthorEntry[]=[];
  for(const part of names){
    const m=/^(.+?)(?:\s*([\d,*†‡]+))?$/.exec(part.trim());
    if(!m||organization.test(part))return [];
    const name=m[1].trim();
    if(!/^[\p{L}\p{M}.'’‐ -]+$/u.test(name)||name.split(/\s+/).length>9||
       (!/\s/.test(name)&&!/\p{Script=Han}/u.test(name)))return [];
    const superscript=m[2]||'';
    result.push({id:newAssetId(),name,superscript,affiliation:'',email:'',isCorresponding:superscript.includes('*')});
  }
  return result;
}

// Keep column positions until names have been paired with their contact lines.
// If the layout is ambiguous leave the original blocks editable in the paper.
export function recoverByline(lines:Line[]){
  if(!lines.length||lines.length>22)return;
  const first=lines[0];
  const groups=first.cells.map(cell=>({cell,authors:parseNames(cell.text),details:[] as string[]}));
  if(groups.some(g=>!g.authors.length))return;
  const notes:string[]=[];
  for(const line of lines.slice(1)){
    if(note.test(line.text)||notes.length){notes.push(line.text);continue;}
    if(groups.length===1){groups[0].details.push(line.text);continue;}
    if(line.cells.length===groups.length){
      groups.forEach((group,i)=>group.details.push(line.cells[i].text));
    }else if(line.cells.length===1){
      const mid=(line.x+line.end)/2;
      const centers=groups.map(g=>(g.cell.x+g.cell.end)/2);
      const near=centers.findIndex(x=>Math.abs(x-mid)<(centers[1]-centers[0])*.4);
      if(near>=0)groups[near].details.push(line.text);
      else groups.forEach(g=>g.details.push(line.text));
    }else return;
  }
  for(const group of groups){
    const {authors,details}=group;
    const addresses=details.flatMap(s=>s.match(email)||[]);
    const other=details.map(s=>s.replace(email,'').replace(/^(?:e-?mails?\s*[:–-]\s*)?/i,'')
      .replace(/^[\s,;<>|]+|[\s,;<>|]+$/g,'')).filter(Boolean);
    if(authors.length>1&&addresses.length>authors.length)return;
    if(!addresses.length&&!other.some(s=>organization.test(s))&&!notes.length&&
      !first.font.match(/bold|italic/i)&&authors.length===1&&groups.length===1&&
      (other.length||/[.!?]$/.test(first.text)))return;
    const indexed=other.map(s=>/^(\d+)\s*[.)]?\s*(.+)/.exec(markers(s)));
    const numbered=indexed.length&&indexed.every(Boolean)&&indexed.every(m=>
      authors.some(a=>a.superscript.split(',').includes(m![1])));
    for(const [i,a] of authors.entries()){
      const own=numbered?other.filter((_,j)=>a.superscript.split(',').includes(indexed[j]![1])):other;
      a.affiliation=own.join('\n');
      a.email=authors.length===1?addresses.join(', '):addresses.length===1?
        (i===Math.max(0,authors.findIndex(b=>b.isCorresponding))?addresses[0]:''):addresses[i]||'';
    }
  }
  return {authors:groups.flatMap(g=>g.authors),correspondingNote:notes.join('\n')};
}
