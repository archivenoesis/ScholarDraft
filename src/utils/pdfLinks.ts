import type {JSONContent} from '@tiptap/core';
import type {ReferenceItem} from '../types/paper';
import type {Page} from './pdfLayout';
import type {AssetKind} from './crossReferences';
import {resolveApaCitationToken,toRoman} from './academicHelpers';
import {newAssetId} from '../extensions/PaperAssets';

type Target={kind:AssetKind;targetId:string};
const asset=/\b(Fig(?:ure)?\.?|Table|Eq(?:uation)?\.?|Alg(?:orithm)?\.?|Sec(?:tion)?\.?|Appendix)(?:\s+|(?=\())(\(\d+\)|\d+(?:\.\d+)*\b|[IVXLCDM]+(?:[-–][A-Z])?\b|[A-Z]\b)(?![-–]\w)/i;
const numeric=/\[\s*\d+(?:\s*[-–,]\s*\d+)*\s*\](?:\s*[-–]\s*\[\d+\])?/;
const authorYear=/\(([\p{Lu}][\p{L}'’-]+(?:\s+et al\.?|\s*&\s*[\p{L}'’-]+)?),\s*(\d{4}[a-z]?)\)/u;
// A bare parenthesis needs a clear equation cue. Numbers such as "age (70)"
// and numbered list items must stay ordinary text.
const equationMention=/(?<=\b(?:in|from|into|using|by|result of)\s)\(\d+\)|\(\d+\)(?=\s+(?:gives|yields|defines|implies)\b)/;
const token=new RegExp([asset.source,numeric.source,authorYear.source,equationMention.source].join('|'),'giu');
const normalize=(s:string)=>s.replace('–','-').toUpperCase();

// Index only source labels, never the ordinal of a recovered object. A PDF
// may skip a caption, contain two copies of a table, or start at Figure 4.
export function linkPdfReferences(content:JSONContent[],pages:Page[],refs:ReferenceItem[],entries:string[]){
  const targets=new Map<string,Target|null>();
  const labels=new Map(pages.flatMap(page=>Object.entries(page.labels||{})));
  const add=(kind:AssetKind,label:string,targetId:string)=>{
    const key=kind+':'+normalize(label);
    targets.set(key,targets.has(key)?null:{kind,targetId});
  };
  let parent='';
  for(const node of content){
    if(node.type==='heading'){
      const text=node.content?.[0]?.text||'';
      const appendix=/^appendix\s+([A-Z])(?:[.:]|\s|$)/i.exec(text);
      const prefix=/^(\d+(?:\.\d+)*|[A-Z]+)[.)]?\s/.exec(text)?.[1];
      const id=newAssetId();
      node.attrs={...node.attrs,id};
      if(node.attrs.level===2)parent=prefix||'';
      if(appendix)add('heading','appendix '+appendix[1],id);
      else if(prefix&&/^(?:\d+(?:\.\d+)*|[IVXLCDM]+|[A-Z])$/.test(prefix)){
        if(node.attrs.level===3&&parent&&/^[A-Z]$/.test(prefix))add('heading',parent+'-'+prefix,id);
        else add('heading',prefix,id);
      }
    }else if(node.attrs?.id){
      const label=labels.get(node.attrs.id);
      if(label){
        add(node.type as AssetKind,label,node.attrs.id);
        if(node.type==='academicTable'&&/^\d{1,3}$/.test(label))add('academicTable',toRoman(Number(label)),node.attrs.id);
      }
    }
  }
  const numbers=new Map<number,ReferenceItem|null>();
  entries.forEach((entry,i)=>{
    const match=/^(?:\[(\d+)\]|(\d+)[.)]\s)/.exec(entry);
    if(!match)return;
    const n=Number(match[1]||match[2]);
    numbers.set(n,numbers.has(n)?null:refs[i]);
  });
  function resolve(raw:string):JSONContent|undefined{
    if(raw.startsWith('[')){
      const value=raw.slice(1,-1).replace(/\]\s*[-–]\s*\[/,'–');
      const ids:string[]=[];
      for(const segment of value.split(',')){
        const [start,end=start]=segment.split(/[-–]/).map(Number);
        if(!Number.isSafeInteger(start)||start<1||end<start||end-start>30)return;
        for(let n=start;n<=end;n++){
          const ref=numbers.get(n);
          if(!ref)return;
          if(!ids.includes(ref.id))ids.push(ref.id);
        }
      }
      return {type:'citationNode',attrs:{refIds:ids}};
    }
    if(/^\(\d+\)$/.test(raw)){
      const attrs=targets.get('academicEquation:'+raw.slice(1,-1));
      if(attrs)return {type:'crossReference',attrs};
      return;
    }
    const apa=authorYear.exec(raw);
    if(apa){
      const matches=refs.filter(ref=>resolveApaCitationToken(apa[1],apa[2],[ref]));
      if(matches.length===1)return {type:'citationNode',attrs:{refIds:[matches[0].id]}};
      return;
    }
    const match=asset.exec(raw);
    if(!match)return;
    const prefix=match[1].toLowerCase();
    const kind:AssetKind=prefix.startsWith('fig')?'academicFigure':prefix==='table'?'academicTable':
      prefix.startsWith('eq')?'academicEquation':prefix.startsWith('alg')?'academicAlgorithm':'heading';
    if(match[2].startsWith('(')&&kind!=='academicEquation')return;
    const label=(prefix==='appendix'?'appendix ':'')+match[2].replace(/[()]/g,'');
    const attrs=targets.get(kind+':'+normalize(label));
    if(attrs)return {type:'crossReference',attrs};
  }
  let bibliography=false;
  for(const block of content){
    if(block.type==='heading')bibliography=/^(?:references|bibliography|works cited)\b/i.test(block.content?.[0].text||'');
    if(bibliography||block.type!=='paragraph'||!block.content)continue;
    block.content=block.content.flatMap(run=>{
      if(!run.text)return [run];
      const parts:JSONContent[]=[];
      let offset=0;
      for(const match of run.text.matchAll(token)){
        const start=match.index!;
        if(!start&&/^(?:fig(?:ure)?\.?|table|algorithm)\s+\w+(?:[.:]|$)/i.test(run.text))continue;
        const link=resolve(match[0]);
        if(!link)continue;
        if(start>offset)parts.push({...run,text:run.text.slice(offset,start)});
        parts.push({...link,marks:run.marks});
        offset=start+match[0].length;
      }
      if(offset<run.text.length)parts.push({...run,text:run.text.slice(offset)});
      return parts;
    });
  }
}
