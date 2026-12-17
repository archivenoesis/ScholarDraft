import type { Node } from '@tiptap/pm/model';
import type { TemplateId } from '../types/paper';
import { countWords } from './academicHelpers';

export const defaults = { words: 250, min: 3, max: 5 };
export type Limits = typeof defaults;
export type Location = { from:number; to:number } | { field:string; part?:number };
export interface Warning {
  id:string;
  title:string;
  advice:string;
  locations:Location[];
  example?:string;
}

const parts = ['background','methods','results','conclusion'] as const;
const voice = [
  { id:'first', title:'First person', pattern:/\b(?:I|me|my|mine|myself|we|us|our|ours|ourselves)\b/gi,
    advice:'If your venue asks for impersonal writing, make the study or finding the subject.' },
  { id:'reader', title:'Direct address', pattern:/\b(?:you|your|yours|yourself|yourselves)\b/gi,
    advice:'Consider naming the readers, participants or researchers you mean.' },
  { id:'casual', title:'Conversational wording', pattern:/\b(?:a lot of|kind of|sort of|stuff|things like|pretty much|super easy|basically)\b/gi,
    advice:'Consider a precise term, quantity or description instead.' },
];

export function checkWriting(doc:Node, template:TemplateId, limits:Limits) {
  const warnings:Warning[]=[];
  const groups=new Map<string,Warning>();
  function scan(raw:string, origin:number | Location) {
    // Preserve UTF-16 offsets when skipping quoted speech and Roman numerals.
    const text=raw.replace(/“[^”]*”|"[^"]*"|\b(?:table|section|appendix|type|phase|part|group|class|stage|experiment|study|figure)\s+I\b/gi,
      m=>' '.repeat(m.length));
    for(const rule of voice){
      for(const match of text.matchAll(rule.pattern)){
        if(match[0]==='US')continue;
        let warning=groups.get(rule.id);
        if(!warning){
          warning={id:rule.id,title:rule.title,locations:[],example:match[0],
            advice:template==='apa' && rule.id==='first'
              ? 'APA allows “I” and “we” for your own work. Only revise if your instructor asks for impersonal wording.'
              : rule.advice};
          groups.set(rule.id,warning);
        }
        const from=match.index!;
        warning.locations.push(typeof origin==='number'
          ? {from:origin+from,to:origin+from+match[0].length} : origin);
      }
    }
  }

  let words=0;
  let keywords=0;
  let hasAbstract=false;
  doc.descendants((node,pos)=>{
    const kind=node.type.name;
    if(kind==='blockquote'||kind==='codeBlock'||kind==='referencesBlock')return false;
    if(kind==='paragraph'){
      let text='';
      node.forEach(child=>{
        text+=child.isText && !child.marks.some(mark=>mark.type.name==='code')
          ? child.text : ' '.repeat(child.nodeSize);
      });
      scan(text,pos+1);
      return false;
    }
    const data=node.attrs.data;
    if(kind==='paperHeader' && template==='slr' && data?.title?.trim() &&
       !/\bsystematic\s+(?:literature\s+)?review\b/i.test(data.title)){
      warnings.push({id:'title',title:'Review title',advice:'PRISMA recommends identifying a systematic review in its title.',
        locations:[{field:'Paper Title'}]});
    }
    if(kind!=='abstractBlock'||!data)return;
    hasAbstract=true;
    const abstract={field:'Abstract'};
    const keyField={field:'Keywords'};
    const issue=(id:string,title:string,advice:string,location:Location=abstract)=>
      warnings.push({id,title,advice,locations:[location]});
    const structured=template==='imrad';
    const fields:string[]=structured ? parts.map(key=>data.structuredAbstract?.[key]??'') : [data.abstract??''];
    fields.forEach((value,part)=>scan(value,structured?{...abstract,part}:abstract));
    const text=fields.join(' ').trim();
    words=countWords(text);
    const terms:string[]=(data.keywords??'').split(/[,;\n，；]/).map((term:string)=>term.trim()).filter(Boolean);
    keywords=terms.length;
    if(template==='blank')return false;
    const start=structured?{...abstract,part:0}:abstract;
    if(words>limits.words)issue('length','Abstract over limit',
      'Trim '+(words-limits.words)+(words-limits.words===1?' word':' words')+' to meet the '+limits.words+'-word target.',start);
    if(!words && template!=='apa')issue('missing','Empty abstract','Summarize the question, method, findings and conclusion.',start);
    if(structured && words){
      const missing=parts.filter((_,index)=>!fields[index].trim());
      if(missing.length)issue('structure','Incomplete structured abstract','Add '+missing.join(', ')+'.',
        {...abstract,part:parts.indexOf(missing[0])});
    }
    if((template==='ieee'||template==='apa') && /\n/.test(text))
      issue('paragraph','Abstract layout','Keep the abstract in one paragraph.');
    if(template==='ieee' && /\[\d+(?:[\s,–-]+\d+)*\]|\([^)]*\b(?:19|20)\d{2}[a-z]?\)/.test(text))
      issue('citation','Possible abstract citation','IEEE recommends a self-contained abstract. Move references to the main text.');
    if((keywords>0 || template!=='apa') && (keywords<limits.min||keywords>limits.max))
      issue('count','Keyword count','Aim for '+limits.min+'–'+limits.max+' terms. A multiword phrase counts as one term.',keyField);
    if(new Set(terms.map(term=>term.toLowerCase())).size<keywords)
      issue('duplicate','Repeated keywords','Remove duplicates to make room for other search terms.',keyField);
    if(template==='apa' && /\.\s*$|;/.test(data.keywords??''))
      issue('punctuation','Keyword punctuation','Separate keywords with commas and omit the final period.',keyField);
    return false;
  });
  return {warnings:[...warnings,...groups.values()],words,keywords,hasAbstract};
}
