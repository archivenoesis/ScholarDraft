import {displayScore,eligibleProse,type Measurement} from './offline.mjs';
import {scoringText,type Section} from './sections';
import type {Node} from '@tiptap/pm/model';

const segmenter=new Intl.Segmenter('en',{granularity:'sentence'});
function trialText(text:string,pdf:boolean){
  // PDF line spacing can split a sentence into several extracted paragraphs.
  // Keep offsets identical so trial edits still target the original passage.
  return pdf?text.replace(/(?<=[\p{L}\d,])\n(?=[a-z])/gu,' '):text;
}
export function trialParagraphs(text:string,pdf=false){
  return Array.from(trialText(text,pdf).matchAll(/[^\n]+/g),m=>({
    start:m.index+m[0].length-m[0].trimStart().length,text:m[0].trim()
  })).filter(p=>p.text);
}
export function sentencesOf(text:string,pdf=false){
  return Array.from(segmenter.segment(trialText(text,pdf)),({index,segment})=>({
    start:index+segment.length-segment.trimStart().length,text:segment.trim()
  })).filter(s=>s.text);
}
type TextSpan=ReturnType<typeof sentencesOf>[number];

export function replaceSpan(text:string,s:TextSpan,replacement:string){
  const left=text.slice(0,s.start),right=text.slice(s.start+s.text.length);
  if(replacement.trim())return left+replacement.trim()+right;
  // Remove only the redundant separator. Keep paragraph boundaries in place.
  if(!left.trim())return right.trimStart();
  if(!right.trim())return left.trimEnd();
  const boundary=/\n\s*$/.test(left)||/^\s*\n/.test(right);
  return left.trimEnd()+(boundary?'\n':' ')+right.trimStart();
}

// Only static explanations go into a text-free export. Suggested replacements
// may contain manuscript text and prompts for facts the checker cannot supply.
const checks = {
  opener: [/^(?:it is (?:important|worth|interesting) to (?:note|mention|highlight) that|it should be noted that)\s+(?=\w)/i,
    'The opening delays the claim.', 'Start with the claim and keep its qualifiers.', ''],
  purpose: [/\bin order to\b/i,'Two words can be cut.', '“To” alone introduces the purpose.', 'to'],
  because: [/\bdue to the fact that\b/i,'The reason is buried in a long phrase.', 'Introduce the reason directly.', 'because'],
  action: [/\b(?:conducted|performed|carried out) an analysis of\b/i,
    'A noun phrase hides the action.', 'Use the verb and keep the object of the analysis.', 'analyzed'],
  aim: [/^the (?:aim|purpose|objective) of (?:this|the present) study (?:is|was) to\b/i,
    'The main verb comes late.', 'Lead with the study and keep the aim distinct from the result.', 'This study aims to'],
  instrument: [/^((?:the |an? )?[\w-]+(?: [\w-]+){0,4}) (?:was|were) used to\b/i,
    'The sentence names a tool but leaves the user implicit.', 'If the operator matters, name them and keep the exact tool name.', ''],
  method: [/\b(?:appropriate|various|standard|suitable|different|several) (?:statistical |analytical |sampling )?(?:methods|techniques|procedures|tools|tests|approaches)\b(?!\s+(?:such as|including|described|outlined|specified|recommended|from|in\b))/i,
    'The procedure has no name here.', 'If it is not named nearby, insert the exact procedure from your protocol.', '[procedure name]'],
  actor: [/^(?:the )?(?:data|samples|measurements|interviews|records|responses|images|documents|questionnaires|surveys) were (?:collected|analy[sz]ed|coded|processed|checked|reviewed|recorded|conducted|distributed|evaluated)\b(?! by\b)/i,
    'The sentence leaves the person or system responsible implicit.', 'If responsibility matters, name who performed this step. Keep the passive form if the actor is irrelevant.', ''],
  selection: [/\b(?:participants|respondents|subjects|patients|students|samples|records|cases) were (?:selected|recruited|chosen|included|excluded)(?=[.,]| (?:for|from|in)\b)/i,
    'This states who entered or left the sample.', 'If the rule is missing, add the actual selection criterion from your records.', ' [selection criterion or sampling method]'],
  quantity: [/\b(?:a (?:large|small|significant|considerable) number of|a (?:large|small) proportion of|the vast majority of)\b/i,
    'The reader cannot tell how many.', 'Give the count and the total if both are known.', '[count] of [total]'],
  effect: [/\b(?:significantly (?:higher|lower|improved|increased|decreased)|significant (?:increase|decrease|improvement|difference|effect))\b/i,
    'Significance alone gives no size for the difference.', 'If missing, add the estimate with its units and reported uncertainty, or cite the table.', ' ([estimate with units and uncertainty])'],
  source: [/\b(?:(?:previous|recent|several|numerous|many) (?:studies|researchers) (?:have )?(?:shown|found|reported|suggested|demonstrated|show|suggest)|research (?:has shown|shows|suggests))\b/i,
    'The claim refers to prior work.', 'Identify which studies support this exact claim. Preserve the strength of the original verb.', ''],
  precision: [/\b(?:plays? (?:a|an) (?:vital|key|important|crucial|essential) role in|has far-reaching implications for|is of paramount importance (?:for|to))\b/i,
    'The claim labels something important without explaining its role.', 'Specify the relationship that the evidence supports. Avoid implying causation from an association.', '[describe the observed relationship with]'],
  long: [/;\s+(?=(?:we|the|this|these|our|it|they)\s)/i,
    'Two clauses share a long sentence.', 'If each clause stands alone, split them here.', '. '],
} as const;

export type Revision={
  rule:keyof typeof checks|'duplicate';start:number;phrase:string;sentence:number;ranges?:Section['ranges'];
  original?:string;example?:string;first?:number;
};
const capitalize=(s:string)=>s.replace(/^[a-z]/,letter=>letter.toUpperCase());

export function promptsIn(example:string,original:string){
  return (example.match(/\[[^\]]+\]/g)??[]).filter(slot=>!original.includes(slot));
}

// Equations, inline objects and code can change the extracted length. Only
// translate offsets on lines that match the editor text exactly.
export function locate(text:string,ranges:Section['ranges'],doc:Node|undefined,start:number,length:number){
  if(!doc)return;
  const lines=text.split('\n');
  if(lines.length!==ranges.length)return;
  let offset=0;
  for(const [i,line] of lines.entries()){
    if(start<offset+line.length){
      const range=ranges[i];
      if(range.block||start+length>offset+line.length)return;
      const prefix=doc.textBetween(range.from,range.to,'','\uFFFC').indexOf(line);
      if(prefix<0)return;
      const from=range.from+prefix+start-offset;
      return [{from,to:from+length}];
    }
    offset+=line.length+1;
  }
}

export function revisionChecks(text:string,ranges:Section['ranges']=[],doc?:Node,pdf=false){
  const hits:Revision[]=[];
  const seen=new Set<Revision['rule']>();
  const previous=new Map<string,number>();
  for(const [i,{start,text:line}] of sentencesOf(text,pdf).entries()){
    if(hits.length>=3)break;
    const first=previous.get(line);
    if(first){
      if(!seen.has('duplicate')&&line.split(/\s+/).length>=6&&line.length<=500){
        hits.push({rule:'duplicate',sentence:i+1,start,phrase:line,first});
        seen.add('duplicate');
      }
      continue;
    }
    previous.set(line,i+1);
    for(const rule of Object.keys(checks) as (keyof typeof checks)[]){
      if(seen.has(rule))continue;
      const [pattern,,,replacement]=checks[rule];
      const match=pattern.exec(line);
      if(!match)continue;
      if(rule==='long'&&line.split(/\s+/).length<36)continue;
      if(rule==='source'&&/\[\d|\([^)]*(?:19|20)\d\d|et al\./i.test(line))continue;
      if(rule==='effect'&&/\d/.test(line))continue;
      if(rule==='selection'&&/\b(?:based on|using|random|criteria|according to|eligible|sampling|who|with)\b/i.test(line))continue;
      const phrase=match[0].trimEnd();
      const left=line.slice(0,match.index),right=line.slice(match.index+match[0].length);
      let example=left+replacement+right;
      if(rule==='aim'&&/ was to$/i.test(phrase))example='This study aimed to'+right;
      if(rule==='instrument'){
        const tool=match[1].replace(/^(The|An?)\b/,m=>m.toLowerCase());
        example='[Operator] used '+tool+' to'+right;
      }
      if(rule==='selection'||rule==='effect')example=left+phrase+replacement+right;
      if(rule==='actor'){
        const [subject,verb]=phrase.split(/ were /i);
        example='[Person or system] '+verb+' '+subject.toLowerCase()+right;
      }
      if(rule==='source')example=line.replace(/([.!?]?)$/,' [supporting citation]$1');
      if(rule==='long')example=left+'. '+capitalize(right);
      if(!left)example=capitalize(example);
      const hit:Revision={rule,sentence:i+1,start:start+match.index,phrase};
      if(line.length<=500){hit.original=line;hit.example=example;}
      hits.push(hit);
      seen.add(rule);
      break;
    }
  }
  for(const hit of hits)hit.ranges=locate(text,ranges,doc,hit.start,hit.phrase.length);
  return hits;
}

// Compose suggestions on the original copy, from the end so that earlier
// offsets still identify the right sentence even when two sentences repeat.
export function suggestedParagraph(text:string){
  const sentences=sentencesOf(text);
  let copy=text;
  for(const hit of revisionChecks(text).reverse()){
    if(hit.example)copy=replaceSpan(copy,sentences[hit.sentence-1],hit.example);
  }
  return copy;
}

export function revisionText(hit:Revision){
  if(hit.rule==='duplicate')return {why:'This repeats sentence '+hit.first+' word for word.',
    edit:'If this was a paste error, keep one copy. If it describes another case, state what changed.'};
  const [,why,edit]=checks[hit.rule];
  return {why,edit};
}

export function skippedAdvice(words=0){
  return words<80
    ?'Include at least '+(80-words)+' more words of prose from the same section to reach 80 words.'
    :'Check the extracted text for broken lines, tables or references. Select a continuous passage of English prose and check again.';
}

export type Probe={sentence:number;snippet:string;without:number;tested:number;ranges?:Section['ranges']};
// Bounded display-only diagnostic. Never add these readings to report totals.
export async function probePassage(text:string,score:(part:string)=>number|undefined,signal:AbortSignal,
  ranges:Section['ranges']=[],doc?:Node,pdf=false):Promise<Probe|undefined>{
  const sentences=sentencesOf(text,pdf);
  const limit=Math.min(sentences.length,8);
  let best:Omit<Probe,'tested'>|undefined;
  let tested=0;
  for(let i=0;i<limit;i++){
    const index=Math.round(i*(sentences.length-1)/Math.max(1,limit-1));
    const s=sentences[index];
    const part=scoringText(replaceSpan(text,s,''));
    if(!eligibleProse(part))continue;
    await new Promise(resolve=>setTimeout(resolve,0));
    signal.throwIfAborted();
    const without=score(part);
    if(without==null)continue;
    tested++;
    if(!best||without<best.without)best={sentence:index+1,without,snippet:s.text.length>135?s.text.slice(0,135)+'…':s.text};
  }
  if(!best)return;
  const sample=sentences[best.sentence-1];
  return {...best,tested,ranges:locate(text,ranges,doc,sample.start,sample.text.length)};
}

export function probeLowered(r:Measurement,p:Probe){
  return Number(displayScore(p.without))<Number(displayScore(r.value));
}

export function probeSummary(r:Measurement,p:Probe){
  if(p.tested===1)return 'Without sentence '+p.sentence+', the passage scored '+displayScore(p.without)+' instead of '+displayScore(r.value)+'.';
  return 'Tested '+p.tested+' sentences one at a time. '+(probeLowered(r,p)
    ?'The biggest drop was '+displayScore(r.value)+' → '+displayScore(p.without)+' with sentence '+p.sentence+' left out.'
    :'None of those omissions lowered the displayed score.');
}
