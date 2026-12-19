import type {Node} from '@tiptap/pm/model';
import {tracePaperMatch,tokenCount,type PaperExample} from './offline.mjs';
import {locate,sentencesOf} from './revisionAdvice';
import {scoringText,type Section} from './sections';

export type Example=Omit<PaperExample,'index'>&{
  unit:number;sentence:number;paragraph:number;page?:number;quote:string;
  start:number;end:number;ranges?:Section['ranges'];
};
export type PaperEvidence={tested:number;examples:Example[]};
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
