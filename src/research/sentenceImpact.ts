import type {Node} from '@tiptap/pm/model';
import {displayScore,measure,technicalPassage,tokenCount,type Model,type Measurement} from './offline.mjs';
import {reasonText,type Example} from './paperEvidence';
import {locate,replaceSpan,sentencesOf} from './revisionAdvice';
import {scoringText,type Section} from './sections';
import type {Review} from '../components/ResearchResults';

// One scale for the reader, the temporary editor decorations and the PDF.
// A decrease on omission means the sentence raised the indicated signal.
export const impactColors=['#62cfaa','#a9e6d2','#ddf6ed','#fff1cc','#ffda88','#f5bc46'];
export type Impact={
  start:number;end:number;sentence:number;before:number;without:number;
  source?:'technical'|'paper';reason?:Example['reason'];
  ranges?:Section['ranges'];page?:number;
};
export function impactColor({before,without}:Impact){
  const delta=before-without;
  if(Math.abs(delta)<.1)return;
  const band=Math.abs(delta)>=10?2:Math.abs(delta)>=2?1:0;
  return impactColors[delta>0?3+band:2-band];
}
export function impactLabel(hit:Impact){
  const scope=hit.source==='paper'?'paper pattern':hit.source==='technical'?'technical reasoning signal':'local signal';
  return 'Sentence '+hit.sentence+' · '+(hit.before>hit.without?'Raises':'Lowers')+' '+scope+' · With '+displayScore(hit.before)+' · Without '+displayScore(hit.without);
}

export function impactExplanation(hit:Impact){
  if(hit.source==='paper'&&hit.reason)return reasonText[hit.reason]+' The test keeps the rest of the paper in the same thirds.';
  if(hit.source==='technical')return 'The technical check compares words, word pairs and sentence patterns across the full passage. It raised the passage score. These numbers show how much this sentence affected that check alone.';
  return 'Standard compared the same short passage with and without this sentence.';
}

function technicalRaised(row:Measurement){
  const match=row.extra;
  return row.enhanced&&match?.name==='Technical reasoning'&&!match.conflict&&row.value>match.prior;
}

export function impactScope({kind,result}:Review['findings'][number]){
  if(!result)return 'Skipped';
  return kind==='body'&&technicalRaised(result)?'Technical reasoning · full passage':'Standard · local groups';
}

export const impactGuide='Gold raises the signal. Green lowers it. Darker shades show larger changes. Underlined examples show the paper pattern. Other colors show the check named above each passage. Plain sentences changed little or were untested.';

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

function paperHits(review:Review,text:string,i:number){
  const hits:Impact[]=[];
  const paper=review.paper?.enhancedPaper;
  if(!paper||!review.paper||review.paper.score<=paper.prior)return hits;
  for(const e of review.evidence?.examples??[]){
    if(e.unit!==i||paper.points-e.without<.1||text.slice(e.start,e.end)!==e.quote)continue;
    hits.push({start:e.start,end:e.end,sentence:e.sentence,page:e.page,ranges:e.ranges,
      before:paper.points,without:e.without,source:'paper',reason:e.reason});
  }
  return hits;
}

// Sentence colors may already be open when the user asks for paper examples.
// Merge the verified examples without running the local comparisons again.
export function withPaperExamples(review:Review,texts:string[],rows:Impact[][]){
  if(!review.evidence?.examples.length)return rows;
  return rows.map((hits,i)=>{
    const paper=paperHits(review,texts[i],i);
    if(!paper.length)return hits;
    return [...hits.filter(hit=>!paper.some(e=>e.sentence===hit.sentence)),...paper].sort((a,b)=>a.start-b.start);
  });
}

// Reuse verified paper examples first. Else isolate the technical check
// when it raised a body passage, or compare local Standard readings.
// No diagnostic changes the score or requests another neural pass.
export async function sentenceImpacts(review:Review,texts:string[],model:Model,signal:AbortSignal,
  progress:(unit:number)=>void,doc?:Node){
  const result:Impact[][]=[];
  let lastYield=performance.now();
  for(const [i,f] of review.findings.entries()){
    signal.throwIfAborted();
    const hits=f.result?paperHits(review,texts[i],i):[];
    result.push(hits);
    if(!f.result)continue;
    progress(i+1);
    const text=texts[i],enhanced=f.result.enhanced;
    const paperSentences=new Set(hits.map(hit=>hit.sentence));
    const technical=f.kind==='body'&&technicalRaised(f.result)?f.result.extra:undefined;
    const score=(s:string)=>technical?technicalPassage(scoringText(s)):measure(scoringText(s),f.kind,model,undefined,enhanced)?.value;
    let groups=impactGroups(text,review.pdf);
    if(technical){
      // Keep all other text fixed. Bound work for unusually long sections
      // by sampling evenly instead of making a full pass for every sentence.
      const sentences=groups.flatMap(g=>g.sentences);
      const limit=Math.max(2,Math.floor(300000/f.result.words));
      const sample=sentences.length<=limit?sentences:Array.from({length:limit},(_,k)=>
        sentences[Math.round(k*(sentences.length-1)/(limit-1))]);
      groups=[{start:0,end:text.length,sentences:sample}];
    }
    for(const group of groups){
      signal.throwIfAborted();
      const local=text.slice(group.start,group.end);
      if(group.sentences.length<2)continue;
      const before=score(local);
      if(before==null||technical&&Math.abs(before-technical.points)>1e-6)continue;
      for(const s of group.sentences){
        if(paperSentences.has(s.sentence))continue;
        if(performance.now()-lastYield>=32){
          await new Promise(resolve=>setTimeout(resolve,0));
          lastYield=performance.now();
        }
        signal.throwIfAborted();
        const original=text.slice(s.start,s.end);
        if(tokenCount(scoringText(original))<3)continue;
        const omitted=replaceSpan(local,{start:s.start-group.start,text:original},'');
        const without=score(omitted);
        if(without==null||Math.abs(before-without)<.1)continue;
        const line=(f.paragraph??1)-1+text.slice(0,s.start).split('\n').length-1;
        hits.push({...s,before,without,source:technical?'technical':undefined,page:f.paragraphPages?.[line]??f.page,
          ranges:locate(text,f.ranges,doc,s.start,s.end-s.start)});
      }
    }
    hits.sort((a,b)=>a.start-b.start);
  }
  return result;
}
