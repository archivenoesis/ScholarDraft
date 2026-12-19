import type {Node} from '@tiptap/pm/model';
import {displayScore,eligibleProse,measure,tokenCount,type Model} from './offline.mjs';
import {locate,replaceSpan,sentencesOf} from './revisionAdvice';
import {scoringText,type Section} from './sections';
import type {Review} from '../components/ResearchResults';

// One scale for the reader, the temporary editor decorations and the PDF.
// A score decrease on omission means the sentence raised the local signal.
export const impactColors=['#62cfaa','#a9e6d2','#ddf6ed','#fff1cc','#ffda88','#f5bc46'];
export type Impact={
  start:number;end:number;sentence:number;before:number;without:number;
  ranges?:Section['ranges'];page?:number;
};
export function impactColor({before,without}:Impact){
  const delta=before-without;
  if(Math.abs(delta)<.1)return;
  const band=Math.abs(delta)>=10?2:Math.abs(delta)>=2?1:0;
  return impactColors[delta>0?3+band:2-band];
}
export function impactLabel(hit:Impact){
  return 'Sentence '+hit.sentence+' · '+(hit.before>hit.without?'Raises':'Lowers')+' local signal · With '+displayScore(hit.before)+' · Without '+displayScore(hit.without);
}

export function impactRuns(text:string,hits:Impact[]){
  let pos=0;
  const runs:{text:string;hit?:Impact}[]=[];
  for(const hit of hits){
    if(!impactColor(hit))continue;
    if(pos<hit.start)runs.push({text:text.slice(pos,hit.start)});
    runs.push({text:text.slice(hit.start,hit.end),hit});
    pos=hit.end;
  }
  if(pos<text.length)runs.push({text:text.slice(pos)});
  return runs;
}

// Fix the context before omitting any sentence. Never pull words from
// another section, a skipped passage or a previously excluded reference.
export function impactGroups(text:string,pdf:boolean){
  const groups:{start:number;end:number;sentences:{start:number;end:number;sentence:number}[]}[]=[];
  let pending:typeof groups[number]['sentences']=[];
  let count=0;
  function flush(){
    if(!pending.length)return;
    const end=pending.at(-1)!.end;
    if(count<120&&groups.length){
      const last=groups.at(-1)!;
      last.end=end;
      last.sentences.push(...pending);
    }else groups.push({start:pending[0].start,end,sentences:pending});
    pending=[];
    count=0;
  }
  for(const [i,s] of sentencesOf(text,pdf).entries()){
    pending.push({start:s.start,end:s.start+s.text.length,sentence:i+1});
    count+=tokenCount(scoringText(s.text));
    if(count>=180)flush();
  }
  flush();
  return groups;
}

// Use the same bundled Standard model in all views. This display-only
// diagnostic is run on request and never feeds back into a paper score.
export async function sentenceImpacts(review:Review,texts:string[],model:Model,signal:AbortSignal,
  progress:(unit:number)=>void,doc?:Node){
  const result:Impact[][]=[];
  let lastYield=performance.now();
  for(const [i,f] of review.findings.entries()){
    const hits:Impact[]=[];
    result.push(hits);
    if(!f.result)continue;
    progress(i+1);
    const text=texts[i],enhanced=f.result.enhanced;
    const score=(s:string)=>measure(scoringText(s),f.kind,model,undefined,enhanced)?.value;
    for(const group of impactGroups(text,review.pdf)){
      signal.throwIfAborted();
      const local=text.slice(group.start,group.end);
      if(group.sentences.length<2||!eligibleProse(scoringText(local)))continue;
      const before=score(local);
      if(before==null)continue;
      for(const s of group.sentences){
        if(performance.now()-lastYield>=32){
          await new Promise(resolve=>setTimeout(resolve,0));
          lastYield=performance.now();
        }
        signal.throwIfAborted();
        const original=text.slice(s.start,s.end);
        if(tokenCount(scoringText(original))<3)continue;
        const omitted=replaceSpan(local,{start:s.start-group.start,text:original},'');
        if(!eligibleProse(scoringText(omitted)))continue;
        const without=score(omitted);
        if(without==null||Math.abs(before-without)<.1)continue;
        const line=(f.paragraph??1)-1+text.slice(0,s.start).split('\n').length-1;
        hits.push({...s,before,without,page:f.paragraphPages?.[line]??f.page,
          ranges:locate(text,f.ranges,doc,s.start,s.end-s.start)});
      }
    }
  }
  return result;
}
