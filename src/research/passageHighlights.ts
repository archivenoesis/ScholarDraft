import type {Node} from '@tiptap/pm/model';
import {displayScore, eligibleProse, MIN_WORDS, tokenCount, type Signal, type Measurement} from './offline.mjs';
import {scoringText,type Section} from './sections';

export type Highlight = {
  start:number; end:number; ranges:Section['ranges'];
  normal:Reading; strict:Reading;
};
export type Reading={signal:Signal;value:number;reason?:string};

// These are separate readings of smaller spans. Keep them out of the
// passage average and never promote a strict-mode uncertainty to a flag.
export function localFlags(highlights:Highlight[]|undefined,strict:boolean){
  return (highlights??[]).flatMap((highlight,index)=>{
    const reading=strict?highlight.strict:highlight.normal;
    return reading.signal==='higher'?[{index,highlight,reading}]:[];
  });
}

// Work backwards through recorded stages. A match that was already below
// the incoming score did not cause the threshold crossing.
export function scoreReason(r:Measurement){
  if(r.value<75)return;
  const change=(before:number)=>displayScore(before)+' → '+displayScore(r.value)+'. ';
  if(r.extra && !r.extra.conflict && r.extra.prior<75 && r.extra.points>=75)
    return change(r.extra.prior)+r.extra.name+' set a minimum of '+displayScore(r.extra.points)+' for this text.';
  if(r.beforeAgreement!=null && r.beforeAgreement<75 && r.agreement!=null && r.agreement>=75)
    return change(r.beforeAgreement)+'Both draft checks matched. Their joint score set a minimum of '+displayScore(r.agreement)+'.';
  const bases=[r.baseStandard,r.baseDeep].filter((x):x is number=>x!=null);
  if(!bases.length)return;
  const before=bases.reduce((a,b)=>a+b,0)/bases.length;
  if(before>=75 && (r.standard!=null||r.deep!=null)){
    const scores=[r.baseStandard!=null&&'Standard '+displayScore(r.baseStandard),r.baseDeep!=null&&'Deep '+displayScore(r.baseDeep)].filter(Boolean);
    if(scores.length===2)return scores.join(' and ')+' averaged '+displayScore(before)+' before draft comparisons.';
    return (r.baseStandard!=null?'Standard':'Deep')+' scored '+displayScore(before)+' before draft comparisons.';
  }
  if(r.pattern==null)return;
  const after=bases.reduce((sum,n)=>sum+Math.max(n,(n+r.pattern!)/2),0)/bases.length;
  if(before<75 && after>=75)
    return change(before)+'Averaging the draft match ('+displayScore(r.pattern)+') with lower base scores brought the score to '+displayScore(after)+'.';
}

export function groupComparison(r:Measurement,highlights:Highlight[],strict:boolean){
  if(r.value<75||highlights.length<2)return;
  const rows=highlights.map(h=>strict?h.strict:h.normal);
  if(!rows.every(h=>h.signal==='lower'))return;
  const values=rows.map(h=>h.value);
  const low=displayScore(Math.min(...values)),high=displayScore(Math.max(...values));
  return rows.length+' groups scored '+(low===high?low:low+'–'+high)+
    ' separately. All '+r.words+' words together scored '+displayScore(r.value)+'.';
}

export function highlightClass({signal,value}:Reading){
  const deep=signal==='lower'?value<20:signal==='higher'&&value>=90;
  return 'research-'+signal+(deep?' research-deep':'');
}

export function highlightTitle({signal,value,reason}:Reading){
  const label={lower:'Lower',higher:'Higher',uncertain:'Uncertain'}[signal];
  return label+' AI signal · '+displayScore(value)+'/100'+(reason?'\n'+reason:'');
}

const sentences = new Intl.Segmenter('en',{granularity:'sentence'});
const eligible=(text:string)=>eligibleProse(scoringText(text));

// Keep independently checkable paragraphs separate. Split long ones only at
// sentence boundaries and fold a short final run into the previous reading.
export function highlightGroups(text:string,ranges:Section['ranges'],doc?:Node) {
  const lines=text.split('\n');
  if(ranges.length && lines.length!==ranges.length)return [];
  const groups:{start:number;end:number;ranges:Section['ranges']}[]=[];
  let offset=0;
  let pending:typeof groups[number]|undefined;
  function flush(){
    if(!pending)return;
    const last=groups.at(-1);
    if(last && !eligible(text.slice(pending.start,pending.end))){
      last.end=pending.end;
      last.ranges.push(...pending.ranges);
    }else groups.push(pending);
    pending=undefined;
  }
  for(const [i,line] of lines.entries()){
    const range=ranges[i];
    const start=offset;
    offset+=line.length+1;
    const input=scoringText(line);
    if(!eligibleProse(input)){
      pending??={start,end:start,ranges:[]};
      pending.end=start+line.length;
      if(range)pending.ranges.push(range);
      if(eligible(text.slice(pending.start,pending.end)))flush();
      continue;
    }
    const prefix=pending;
    pending=undefined;
    // Inline atoms, code and equations may have a different extracted length.
    // Only translate sentence offsets when the editor text matches exactly.
    const base=range && doc && !range.block
      ? doc.textBetween(range.from,range.to,'','\uFFFC').indexOf(line) : -1;
    const cuts=[0];
    if((!range || base>=0) && tokenCount(input)>=2*MIN_WORDS){
      let words=0;
      for(const {index,segment} of sentences.segment(line)){
        words+=tokenCount(scoringText(segment));
        const end=index+segment.length;
        if(words>=MIN_WORDS && eligible(line.slice(cuts.at(-1),end))){
          cuts.push(end);
          words=0;
        }
      }
      if(cuts.length>1 && !eligible(line.slice(cuts.at(-1))))cuts.pop();
    }
    cuts.push(line.length);
    for(let j=1;j<cuts.length;j++){
      const a=cuts[j-1], b=cuts[j];
      const part=!range?[]:cuts.length===2?[range]:[{from:range.from+base+a,to:range.from+base+b}];
      if(j===1 && prefix)groups.push({...prefix,end:start+b,ranges:[...prefix.ranges,...part]});
      else groups.push({start:start+a,end:start+b,ranges:part});
    }
  }
  flush();
  return groups.length>1?groups:[];
}
