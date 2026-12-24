import {patternOf, type Measurement, type DocumentScore} from './offline.mjs';
import {scoreBand} from './scoreGuide';

const general='Likely AI-generated or rewritten style';
export const styleNote='Style percentages count words in matching passages. A paper can score high even when neither style matches. Unedited AI drafts can also resemble rewrites.';

// Use only in a complete Sections scan. Preserve the score and the
// independent passage highlights, including when stricter flags are off.
export function isolatedSection(rows:Measurement[],paper?:DocumentScore){
  if(!paper||!(paper.score<40&&paper.whole<40)||rows.length<3||paper.sections!==rows.length||
      rows.some(r=>!r.enhanced||r.deep!=null)||rows.reduce((sum,r)=>sum+r.words,0)<1000)return;
  const hit=rows.find(r=>r.signal==='higher'&&r.value>=75);
  if(!hit||hit.words>=250||hit.comparison.match!==null||hit.extra?.conflict||
      (hit.comparison.support&&!(hit.extra&&hit.extra.prior<75)&&!(hit.beforeAgreement!=null&&hit.beforeAgreement<75)))return;
  if(rows.every(r=>r===hit||(r.value<40&&r.comparison.match!=='direct'&&r.comparison.match!=='rewritten')))return hit;
}
export const isolatedNote='This short section scored high with limited support. The other sections and the paper scored below 40. The section stays uncertain and its score is unchanged.';

// Keep the measured number visible. A high passage average can come entirely
// from scores held for review. A separate whole-paper match still counts.
export function reviewedBand(score:number,rows:Measurement[],paper?:DocumentScore,rewriteReview=false,technicalReview=false){
  const band=scoreBand(score);
  if(rewriteReview&&band.min<40)
    return {held:true,headline:'Uncertain',label:'Uncertain · Review possible rewriting'};
  if(technicalReview&&band.min<40)
    return {held:true,headline:'Uncertain',label:'Uncertain · Review technical passages'};
  const paperHigh=paper&&paper.score>=75&&(paper.whole>=75||(paper.enhancedPaper?.points??0)>=75);
  const unsupportedHigh=band.min===75&&!paperHigh&&!rows.some(r=>r.signal==='higher'&&r.value>=75&&!r.extra?.conflict);
  const disputedLow=!paper&&band.min<40&&rows.every(r=>r.signal==='uncertain'||r.extra?.conflict);
  const held=!!paper?.enhancedPaper?.conflict||(rows.length>0&&(unsupportedHigh||disputedLow));
  if(held)return {held,headline:'Uncertain',label:'Uncertain · Raw score '+band.range.toLowerCase()};
  return {held,headline:band.min===75?'High AI signal':band.min<40?'Low AI signal':'Mixed AI signal',label:band.label};
}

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
    if(reviewedBand(score,rows,paper).held)
      label=paper?.enhancedPaper?.conflict||rows.some(r=>r.extra?.conflict)
        ?'Uncertain · Conflicting evidence':'Uncertain · Limited support for the high score';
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
