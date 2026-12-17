import {patternOf, type Measurement, type DocumentScore} from './offline.mjs';

const general='Likely AI-generated or rewritten style';
export const styleNote='Style percentages count words in matching passages. A paper can score high even when neither style matches. Unedited AI drafts can also resemble rewrites.';

// Use the active review bands. A paper-level flag cannot identify which words changed.
export function styleSummary(score:number,rows:Measurement[],paper?:DocumentScore){
  let total=0,direct=0,rewritten=0,unclassified=0,other=0;
  for(const row of rows){
    total+=row.words;
    if(row.signal!=='higher'||row.value<75||row.extra?.conflict)continue;
    const match=patternOf(row);
    if(match==='direct')direct+=row.words;
    else if(match==='rewritten')rewritten+=row.words;
    else if(!match)unclassified+=row.words;
    else if(match==='combined')other+=row.words;
  }
  const unclassifiedShare=total?100*unclassified/total:0;
  let label='';
  if(score>=75&&total){
    if(paper?.enhancedPaper?.conflict||rows.every(r=>r.extra?.conflict))label='Uncertain · Conflicting evidence';
    else if(rewritten>total/2)label='Likely rewritten AI-generated style';
    else if(direct>total/2)label='Likely AI-generated style';
    else if(direct+rewritten+unclassified+other>0||
      (paper&&paper.score>=75&&!rows.some(r=>r.value>=75)))label=general;
    else if(rows.every(r=>r.signal==='higher'&&patternOf(r)==='edited'))label='High signal · Editing pattern only';
    else label='High signal · Style uncertain';
  }
  return {label,unclassifiedShare};
}

export const conflictNote='The writing checks disagree. This passage is uncertain and does not count as a high flag.';
