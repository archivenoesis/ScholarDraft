import type {Node} from '@tiptap/pm/model';
import {tracePaperMatch,tokenCount,rewritePattern,singleBodyStructure,technicalContext,displayScore,type PaperExample,type Measurement,type RewritePattern} from './offline.mjs';
import {locate,sentencesOf} from './revisionAdvice';
import {scoringSource,scoringText,type Section} from './sections';

export type Example=Omit<PaperExample,'index'>&{
  unit:number;sentence:number;paragraph:number;page?:number;quote:string;
  start:number;end:number;ranges?:Section['ranges'];
};
export type PaperEvidence={tested:number;examples:Example[]};
export type TechnicalEvidence={
  start:number;end:number;words:number;points:number;
  first:number;last:number;page?:number;ranges?:Section['ranges'];
};

// The original reading retains tables and equations. Mask known blocks in
// the second pass without changing positions in the normalized text.
export async function checkTechnical(unit:Section,row:Measurement,signal:AbortSignal,doc?:Node):Promise<TechnicalEvidence|undefined>{
  if(unit.kind!=='body'||unit.paragraph!=null||!row.enhanced||row.words<350||row.words>20000||
    row.extra?.conflict||row.comparison.match==='edited'||row.comparison.match==='ambiguous')return;
  const source=scoringSource(unit.text);
  const blocks=unit.blockParagraphs??unit.ranges.map(r=>!!r.block);
  const input=source.text.split('\n').map((line,i)=>blocks[i]?' '.repeat(line.length):line).join('\n');
  const match=await technicalContext(input,signal);
  if(!match)return;
  const start=source.offset(match.start),end=source.offset(match.end);
  if(scoringText(unit.text.slice(start,end))!==source.text.slice(match.start,match.end))return;
  const first=unit.text.slice(0,start).split('\n').length;
  const last=first+unit.text.slice(start,end).split('\n').length-1;
  const page=unit.paragraphPages?.[first-1]??unit.page;
  const evidence={start,end,first,last,page,words:match.words,points:match.points};
  if(!doc)return evidence;
  // Only offer navigation when every prose span maps to the original.
  const lines=unit.text.split('\n');
  if(lines.length!==unit.ranges.length)return evidence;
  const ranges:Section['ranges']=[];
  let pos=0;
  for(const [i,line] of lines.entries()){
    const left=Math.max(0,start-pos),right=Math.min(line.length,end-pos);
    pos+=line.length+1;
    if(left>=right||blocks[i])continue;
    const range=locate(line,[unit.ranges[i]],doc,left,right-left);
    if(!range)return evidence;
    ranges.push(...range);
  }
  return ranges.length?{...evidence,ranges}:evidence;
}

export function technicalSummary(t:TechnicalEvidence){
  const location=(t.page?'Page '+t.page+' · ':'')+(t.first===t.last?'Paragraph '+t.first:'Paragraphs '+t.first+'–'+t.last);
  return location+' · '+t.words+' words compared · Lower of two readings '+displayScore(t.points)+'/100';
}
export const technicalNote='Two overlapping samples scored at least 75 on the technical writing comparison after filtering recognized tables and formulas. Human technical writing can match too. This check adds no points or flags.';
type RewriteExample=RewritePattern['examples'][number]&{ranges?:Section['ranges'];page?:number;sentence?:number};
export type RewriteEvidence=Omit<RewritePattern,'examples'|'linked'>&{
  linked?:number;regions?:3;examples:RewriteExample[];
};

// Use the original text for navigation. Store offsets only, including for
// editor paragraphs that lie beyond the excerpt retained in history.
export function checkRewriting(units:Section[],rows:(Measurement|null)[],doc?:Node,fullPaper=false):RewriteEvidence|undefined{
  if(rows.length!==units.length||rows.some(r=>r&&(!r.enhanced||r.extra?.conflict||
      r.comparison.match==='edited'||r.comparison.match==='ambiguous')))return;
  const words=rows.reduce((sum,r)=>sum+(r?.words??0),0);
  if(words<1000||words>20000)return;
  const inputs=units.map((unit,i)=>scoringSource(rows[i]?unit.text:''));
  const result=rewritePattern(inputs.map(input=>input.text));
  if(!result){
    // Only a complete paper scanned as a single body is eligible. This
    // observation has no sentence-level evidence to navigate or export.
    if(!fullPaper||units.length!==1||units[0].kind!=='body'||!rows[0]||!(rows[0].value<40))return;
    const structure=singleBodyStructure(inputs[0].text);
    if(structure)return {regions:structure.regions,examples:[]};
    return;
  }
  const examples:RewriteExample[]=[];
  const sentences=new Map<number,ReturnType<typeof sentencesOf>>();
  for(const e of result.examples){
    const s=units[e.unit],input=inputs[e.unit];
    const start=input.offset(e.start),end=input.offset(e.end);
    if(scoringText(s.text.slice(start,end))!==input.text.slice(e.start,e.end))return;
    const paragraph=(s.paragraph??1)+s.text.slice(0,start).split(/\r\n?|\n/).length-1;
    if(result.sentences&&!sentences.has(e.unit))
      sentences.set(e.unit,sentencesOf(s.text,!!s.page));
    const sentence=sentences.get(e.unit)?.findIndex(span=>result.phrases
      ?span.start<=start&&end<=span.start+span.text.length
      :span.start===start)??-1;
    examples.push({...e,start,end,paragraph,sentence:sentence>=0?sentence+1:undefined,page:s.paragraphPages?.[paragraph-1]??s.page,
      ranges:locate(s.text,s.ranges,doc,start,end-start)});
  }
  return {...result,examples};
}

export function rewriteSummary(r:RewriteEvidence){
  if(r.regions)return 'The order of common words and the way sentences are built follow a similar pattern in the beginning, middle and end of this passage.';
  if(r.phrases)return r.phrases+' of '+r.sentences+' sentences use a similar subject and verb pattern, sometimes inside the sentence. '+
    r.linked+' sentences contain linking or emphasis phrases. The examples come from the beginning, middle and end.';
  if(r.sentences)return r.openings+' of '+r.sentences+' sentences use a similar opening across all three parts of the text. '+
    r.linked+' sentences contain linking or emphasis phrases. The examples come from the beginning, middle and end.';
  return r.openings+' of '+r.paragraphs+' long paragraphs use a similar opening. They average '+
    r.average+' words, with little variation in length. '+r.linked+' contain at least two linking or emphasis phrases.';
}
export const rewriteNote='This pattern can occur after extensive rewriting or in human writing with a consistent format. It adds no points or AI flags.';
export const reasonText={
  wording:'The words and short phrases in this sentence strengthened the wording match with AI drafts.',
  order:'The order and spacing of common words such as “the”, “of” and “and” strengthened the match.',
  transition:'The sequence of word types and punctuation strengthened the match, even with topic words masked.',
  combined:'The pattern weakened when the checker considered the wording and sentence structure together without this sentence.',
};
export const thirdName=['First third','Middle third','Last third'];
export const trialNote='Each test leaves out one sentence and keeps the rest in the same thirds. The change measures this pattern only. It cannot identify who wrote the sentence.';

// Work in scored coordinates for the comparison and original coordinates for
// navigation. Skip any span that cannot be mapped back to the same wording.
export function paperCandidates(units:Section[],checked:boolean[],pdf:boolean){
  const chunks:string[]=[];
  const candidates:{start:number;end:number;unit:number;sentence:number;offset:number;length:number}[]=[];
  let base=0;
  for(const [unit,s] of units.entries()){
    if(!checked[unit])continue;
    const input=scoringText(s.text);
    chunks.push(input);
    let cursor=0,normalized=0;
    for(const [i,span] of sentencesOf(s.text,pdf).entries()){
      const original=s.text.slice(span.start,span.start+span.text.length);
      const line=scoringText(original);
      normalized+=scoringText(s.text.slice(cursor,span.start)).length;
      const start=base+normalized;
      if(line.length<=600&&tokenCount(line)>=8&&input.startsWith(line,normalized)&&/[a-z]{3}/i.test(line))
        candidates.push({start,end:start+line.length,unit,sentence:i+1,offset:span.start,length:original.length});
      normalized+=line.length;
      cursor=span.start+original.length;
    }
    base+=input.length+1;
  }
  return {text:chunks.join('\n'),candidates};
}

export async function explainThirds(units:Section[],checked:boolean[],pdf:boolean,points:number,signal:AbortSignal,doc?:Node):Promise<PaperEvidence|undefined>{
  const {text,candidates}=paperCandidates(units,checked,pdf);
  const result=await tracePaperMatch(text,points,candidates,signal);
  if(!result)return;
  const examples=result.examples.map(({index,...reading})=>{
    const {unit,sentence,offset:start,length}=candidates[index];
    const s=units[unit],end=start+length;
    const paragraph=(s.paragraph??1)+s.text.slice(0,start).split('\n').length-1;
    const page=s.paragraphPages?.[paragraph-1]??s.page;
    return {...reading,unit,sentence,paragraph,page,start,end,quote:s.text.slice(start,end),
      ranges:locate(s.text,s.ranges,doc,start,length)};
  });
  return {tested:result.tested,examples};
}
