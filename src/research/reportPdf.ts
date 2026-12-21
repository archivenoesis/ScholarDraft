import {probeSummary,skippedAdvice,revisionText} from './revisionAdvice';
import {groupComparison,localFlags,scoreReason} from './passageHighlights';
import {paperMatchNote,scoreGuide,signalNote} from './scoreGuide';
import {reasonText,thirdName,trialNote,rewriteSummary,rewriteNote} from './paperEvidence';
import {impactColors,impactColor,impactGuide,impactRuns,impactScope,type Impact} from './sentenceImpact';
import pdfMake from 'pdfmake/build/pdfmake';
import fonts from 'pdfmake/build/vfs_fonts';
import type {Content, TDocumentDefinitions, TableCell} from 'pdfmake/interfaces';
import type {Finding, Review} from '../components/ResearchResults';
import {getDesktopBridge} from '../utils/desktopBridge';
import {deepVersion, displayScore, patternOf, signalFor, summarize} from './offline.mjs';
import {reviewedBand,styleSummary,styleNote,conflictNote} from './styleSummary';
import {patterns} from './offline.mjs';
import {paperShare} from './offline.mjs';
import {reviewInContext} from './offline.mjs';
import {comparisonVersion} from './offline.mjs';
import {version as networkVersion} from './deep-manifest.json';
import {MIN_WORDS} from './offline.mjs';
import {exclusionSummary} from './pdfText';
import {technicalNote,technicalSummary} from './paperEvidence';

pdfMake.addVirtualFileSystem(fonts);
pdfMake.setUrlAccessPolicy(() => false);

const charcoal='#193444', ink='#193342', accent='#126865', slate='#475E6B', light='#EAF0F2';
const bands={
  higher:{label:'Higher',color:'#9F382F',tint:'#FAEDE9',bar:'#C25849'},
  uncertain:{label:'Uncertain',color:'#805313',tint:'#FCF3DE',bar:'#DBA33F'},
  lower:{label:'Lower',color:accent,tint:'#E4F3EF',bar:'#26877F'},
  skipped:{label:'Skipped',color:slate,tint:light,bar:'#A9BBC4'},
};
const percent=(n:number)=>n.toFixed(1)+'%';
const delta=(n:number)=>(n>0?'+':'')+n.toFixed(1);
const titleCase=(s:string)=>s[0].toUpperCase()+s.slice(1);
const count=(n:number)=>n.toLocaleString('en-US');
const score=(n:number)=>displayScore(n)+' / 100';
const clean=(s:string,limit:number)=>{
  const text=s.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/g,' ').trim();
  const short=text.length>limit?text.slice(0,limit).replace(/\s+\S*$/,'')+'…':text;
  return short.replace(/\S{28}/gu,'$&\u200b');
};
const label=(text:string):Content=>({text,fontSize:13,color:ink,bold:true,margin:[0,13,0,6]});
const note=(text:string):Content=>({text,fontSize:9.5,color:slate,margin:[0,3,0,0]});
const field=(name:string,value:string):Content=>({
  text:[{text:name+'   ',bold:true,color:ink},value],margin:[0,5,0,0],fontSize:10,
});
const metric=(name:string,value:string):Content=>({
  stack:[{text:name,fontSize:9,color:'#EAE6DE'},{text:value,fontSize:19,bold:true,color:'white',margin:[0,4,0,0]}],
});
const tableLayout={
  hLineWidth:()=>0,vLineWidth:()=>0,
  paddingLeft:()=>9,paddingRight:()=>9,paddingTop:()=>5,paddingBottom:()=>5,
};

const numberOf=(i:number)=>String(i+1).padStart(2,'0');
const anchor=(i:number)=>'finding-'+i;
const compact={...tableLayout,paddingLeft:()=>5,paddingRight:()=>5,paddingTop:()=>4,paddingBottom:()=>4};
const headingCells=(labels:string[]):TableCell[]=>labels.map(text=>({text,bold:true,color:ink,fillColor:light}));
const stripe=(i:number)=>i%2?'#F3F7F8':'#FBFCFC';

function scoreIndex(review:Review,held:boolean):Content {
  const hybrid=review.mode==='hybrid';
  const source=review.findings.some(f=>f.page||f.paragraph);
  const checked=review.findings.reduce((s,f)=>s+(f.result?.words??0),0);
  const body:TableCell[][]=[headingCells(['Passage',source?'Source':'Weight','Words',...(hybrid?['Standard','Deep']:[]),review.paper?'Alone':'Score',...(review.paper?['Paper']:[]),'Signal','Report p.'])];
  review.findings.forEach((f,i)=>{
    const r=f.result;
    const band=bands[r?.signal??'skipped'];
    const paragraph=f.paragraph?'¶'+f.paragraph+(f.endParagraph?'–'+f.endParagraph:''):'';
    const location=[f.page?'p. '+f.page:'',paragraph].filter(Boolean).join('  ')||'—';
    const values=[source?location:r?percent(100*r.words/checked):'—',r?count(r.words):f.skippedWords!=null?count(f.skippedWords):'—'];
    if(hybrid)values.push(r?displayScore(r.standard!):'—',r?displayScore(r.deep!):'—');
    const fillColor=stripe(i);
    body.push([
      {text:numberOf(i)+'   '+titleCase(f.kind),linkToDestination:anchor(i),bold:true,color:accent,fillColor},
      ...values.map(text=>({text,fillColor})),
      {text:r?displayScore(r.value):'—',bold:true,fillColor},
      ...(review.paper?[{text:r?displayScore(review.paper.score):'—',color:bands[held?'uncertain':signalFor(review.paper.score)].color,fillColor}]:[]),
      {text:band.label,bold:true,color:band.color,fillColor:band.tint},
      {pageReference:anchor(i),alignment:'center',color:accent,fillColor},
    ]);
  });
  return {stack:[
    {text:'Passage index',id:'index',fontSize:13,bold:true,margin:[0,13,0,3]},
    {text:(review.paper?'Alone and Signal refer to the passage. Paper repeats the overall score for context. ':'Select a passage to open its evidence. ')+(source?'Source gives the starting page or paragraph.':'Weight is the passage’s share of checked words.'),
      color:slate,fontSize:9,margin:[0,0,0,6]},
    {table:{headerRows:1,keepWithHeaderRows:1,dontBreakRows:true,
      widths:['*',source?72:52,39,...(hybrid?[48,33]:[]),35,...(review.paper?[34]:[]),45,39],body},layout:{...compact,paddingTop:()=>6,paddingBottom:()=>6},fontSize:9},
  ]};
}

function distribution(review:Review):Content {
  const groups=(Object.keys(bands) as (keyof typeof bands)[]).map(key=>{
    const findings=review.findings.filter(f=>(f.result?.signal??'skipped')===key);
    const words=key==='skipped'?review.words-review.findings.reduce((s,f)=>s+(f.result?.words??0),0)
      :findings.reduce((s,f)=>s+f.result!.words,0);
    return {...bands[key],words,n:findings.length};
  });
  let x=0;
  const canvas=groups.filter(g=>g.words>0).map(g=>{
    const w=510*g.words/review.words;
    const rect={type:'rect' as const,x,y:0,w,h:8,color:g.bar};
    x+=w;
    return rect;
  });
  return {stack:[
    label('Passage breakdown'),
    {canvas,margin:[0,0,0,6]},
    {table:{widths:['*','*','*','*'],body:[groups.map(g=>({
      stack:[{text:g.label+'   '+count(g.n),bold:true,color:g.color},
        {text:count(g.words)+' words  ·  '+percent(100*g.words/review.words),fontSize:9,margin:[0,3,0,0]}],
      fillColor:g.tint,
    }))]},layout:tableLayout},
    note('This bar includes skipped words. The flagged share above counts only higher-signal words among checked words.'),
  ],unbreakable:true};
}

type Summary=ReturnType<typeof summarize>;
function priorities(review:Review,s:Summary,strict:boolean,held:boolean):Content {
  const scored=review.findings.flatMap((f,i)=>f.result?[{i,r:f.result}]:[]);
  // Prefer a flagged passage over a numerically higher result held for review.
  const priority={higher:2,uncertain:1,lower:0};
  scored.sort((a,b)=>priority[b.r.signal]-priority[a.r.signal]||b.r.value-a.r.value);
  const {i,r}=scored[0];
  const target='passage '+numberOf(i);
  const paperOnly=review.paper&&s.score>=75&&!s.flagged&&!held;
  const action=paperOnly?'Paper-level flag only. No passage was flagged individually. The overall result cannot identify which text was AI-written.'
    :r.signal==='higher'?'Start with '+target+' ('+score(r.value)+'). Compare the claims with the cited sources and your draft notes.'
    :r.signal==='uncertain'?'No passages were flagged. Review '+target+' first to see why the result is uncertain.'
    :'Every checked passage is in the lower band. A low reading can still miss generated text.';
  const related=review.findings.flatMap((row,index)=>reviewInContext(row,review.paper)?[index]:[]);
  const notes:Content[]=[{text:action,bold:true,color:ink,linkToDestination:anchor(s.flagged?i:related[0]??i)}];
  const local=review.findings.reduce((n,f)=>n+localFlags(f.highlights,strict).length,0);
  if(review.findings.some(f=>f.technical))notes.push(field('Technical passages to review',technicalNote+' See passage details.'));
  if(local)notes.push(note(local+' shorter '+(local===1?'passage':'passages')+' flagged separately. See the passage details. These checks do not change the overall score.'));
  if(related.length){
    notes.push({text:['Review the paper match in ',...related.map((index,j)=>({
      text:(j?', ':'')+numberOf(index),bold:true,color:accent,linkToDestination:anchor(index),
    })),'. These passages overlap a match or bring the paper above the flag threshold.'],fontSize:9.5,margin:[0,4,0,0]});
  }
  if(review.paper){
    const diff=s.score-s.passageMean;
    const enhancedPaper=review.paper.enhancedPaper;
    const matchNote=paperMatchNote(review.paper);
    if(enhancedPaper)notes.push(note('Enhanced paper match — '+enhancedPaper.name+'. Combined prose signal '+displayScore(enhancedPaper.points)+'/100 sets a minimum for each mode after weighting. Before this comparison the overall score was '+displayScore(enhancedPaper.prior)+'/100. Passage flags are separate.'));
    if(matchNote)notes.push(note(matchNote));
    if(review.evidence?.examples.length)notes.push({text:['Sentence examples in ',...review.evidence.examples.map((e,j)=>({
      text:(j?', ':'')+'passage '+numberOf(e.unit)+' (sentence '+e.sentence+')',bold:true,color:accent,linkToDestination:anchor(e.unit),
    })),'. '+trialNote],fontSize:9.5,margin:[0,4,0,0]});
    notes.push(note('Base paper score '+displayScore(review.paper.whole)+' ('+100*paperShare+'% weight)   /   Passage average '+
      displayScore(s.passageMean)+' ('+100*(1-paperShare)+'% weight). '+
      (Math.abs(diff)<.05?'The readings agree within 0.1 points.':'The overall score is '+Math.abs(diff).toFixed(1)+' points '+(diff>0?'above':'below')+' the passage average.')+
      ' The base comparison found draft matches in '+review.paper.matches+' of '+review.paper.sections+' sections.'));
  }else notes.push(note('The overall score is the word-weighted passage average. '+(review.selected?
    'Selections do not use a whole-paper check.':'No whole-paper reading was available for this scan.')));
  if(review.mode==='hybrid'){
    const split=scored.filter(({r})=>signalFor(r.standard!)!==signalFor(r.deep!));
    notes.push(field('Hybrid results','Standard '+displayScore(s.standard)+'   /   Deep '+displayScore(s.deep)+
      '. Score bands agree on '+count(scored.length-split.length)+' of '+count(scored.length)+' passages ('+percent(s.agreement)+').'));
  }
  const changed=scored.filter(({r})=>signalFor(r.value)!==r.signal).length;
  if(changed)notes.push(note(count(changed)+(changed===1?' passage moved':' passages moved')+
    ' to uncertain after the evidence checks. The numeric scores stayed the same.'));
  return {stack:[label('Review priorities'),...notes],unbreakable:true};
}

function overview(review:Review,strict:boolean):Content[] {
  const rows=review.findings.flatMap(f=>f.result?[f.result]:[]);
  const summary=rows.length?summarize(rows,review.words,review.paper):null;
  const overall=reviewedBand(summary?.score??0,rows,review.paper,!!review.rewrite,review.findings.some(f=>f.technical));
  const scope=review.sectionOnly?(review.pdf?'PDF section':'Editor section'):review.pdf?'Imported PDF':review.selected?'Editor selection':'Editor paper';
  const content:Content[]=[
    {text:'AI Check report',fontSize:26,bold:true,color:charcoal,id:'overview'},
    {text:[scope,titleCase(review.mode),review.paragraphs?'Paragraphs':'Sections',
      'Stricter flags '+(strict?'on':'off')].join('   /   '),color:slate,margin:[0,3,0,14]},
  ];
  if(summary){
    const style=styleSummary(summary.score,rows,review.paper);
    content.push({
      table:{widths:['*'],body:[[{fillColor:charcoal,margin:[5,7,5,7],columns:[
        metric('Overall signal',score(summary.score)),metric('Prose coverage',percent(summary.coverage)),
        metric('Words in flagged passages',percent(summary.flaggedShare)),
      ]}]]},layout:tableLayout,
    },note(count(summary.words)+' of '+count(review.words)+' words checked in '+count(rows.length)+' of '+count(review.findings.length)+' passages. '+
        'The passage average weights each passage by its checked word count.'),
      field('Score range',overall.label),
      ...(review.rewrite?[field('Review possible rewriting',rewriteSummary(review.rewrite)+' '+rewriteNote),
        ...(review.rewrite.examples.length?[note((review.rewrite.phrases?'Phrase':'Opening')+' examples · '+review.rewrite.examples.map(e=>'Passage '+numberOf(e.unit)+', paragraph '+e.paragraph+
          (e.sentence?', sentence '+e.sentence:'')+(e.page?', p. '+e.page:'')).join('   /   '))]:[])]:[]),
      ...(style.label?[field('Overall interpretation (75+)',style.label)]:[]),
      priorities(review,summary,strict,overall.held),distribution(review),
      field('Share of checked words','AI-generated style '+percent(summary.directShare)+
        '   /   Paraphrased AI style '+percent(summary.rewrittenShare)+
        (summary.combinedShare?'   /   Generated or rewritten '+percent(summary.combinedShare):'')+
        (style.unclassifiedShare?'   /   Flagged without a style match '+percent(style.unclassifiedShare):'')),note(styleNote));
  }else{
    content.push(label('No eligible prose'),note('No score was calculated. Each passage needs at least '+MIN_WORDS+' words of English prose. Try checking a longer section or combining adjacent short paragraphs.'));
  }
  if(review.pdf)content.push(note((review.pdfPages?count(review.pdfPages)+(review.pdfPages===1?' source page. ':' source pages. ')+count(review.emptyPages??0)+' without extractable text. ':'')+
    'Coverage applies to extracted prose only. Scans and complex layouts can leave gaps.'));
  if(review.excluded&&exclusionSummary(review.excluded))content.push(note('Estimated words filtered out — '+exclusionSummary(review.excluded)+'.'));
  content.push({text:'This score measures similarity to generated writing. It cannot establish authorship, identify a model or prove misconduct.',bold:true,color:accent,fontSize:9.5,margin:[0,9,0,0]});
  if(review.findings.length)content.push(scoreIndex(review,overall.held));
  return content;
}

function guide(review:Review,strict:boolean,includeText:boolean):Content {
  const rows=review.findings.flatMap(f=>f.result?[f.result]:[]);
  const versions=[review.standardVersion && 'Standard '+review.standardVersion,
    review.mode!=='standard' && 'Deep '+deepVersion+' (network '+networkVersion+')',
    review.findings.some(f=>f.result?.enhanced)&&'Enhanced draft check v1',
    'Writing comparisons '+comparisonVersion].filter(Boolean).join('   /   ');
  const words=rows.reduce((s,r)=>s+r.words,0);
  const body:TableCell[][]=[headingCells(['Writing pattern','Passages','Words','Share','What the comparison found'])];
  const meanings={
    direct:'Similar to generated examples.',
    edited:'Resembles polished human drafts.',
    rewritten:'Similar to rephrased generated text.',
    combined:'The two draft styles overlap.',
    ambiguous:'Several patterns match strongly.',
    none:'No single pattern stood out.',
  };
  for(const key of [...Object.keys(patterns) as (keyof typeof patterns)[],'none' as const]){
    const matches=rows.filter(r=>(patternOf(r)??'none')===key);
    if(!matches.length)continue;
    const n=matches.reduce((s,r)=>s+r.words,0);
    body.push([key==='none'?'No clear match':patterns[key],count(matches.length),count(n),percent(100*n/words),meanings[key]]
      .map(text=>({text,fillColor:stripe(body.length)})));
  }
  const comparisons:TableCell[][]=[headingCells(['Writing metric','Measured','Lowest','Median','Highest'])];
  for(const [i,[name]] of rows[0].style.metrics.entries()){
    const values=rows.map(r=>r.style.metrics[i][1]).filter((v):v is number=>v!=null).sort((a,b)=>a-b);
    const n=values.length;
    const median=n?(values[Math.floor((n-1)/2)]+values[Math.floor(n/2)])/2:null;
    const cells=[name,count(n)+' of '+count(rows.length),...[values[0],median,values[n-1]].map(v=>v==null?'N/A':percent(v))];
    comparisons.push(cells.map((text,col)=>({text,bold:col===0,fillColor:stripe(i)})));
  }
  return {pageBreak:'before',stack:[
    {text:'Reading the evidence',id:'guide',fontSize:21,bold:true},
    note('Passage scores reflect similarity to examples. A score of 80 does not mean that 80% of the text was generated.'),
    label('Writing patterns across checked prose'),
    {table:{widths:[126,44,40,36,'*'],body},layout:compact,fontSize:9},
    note('Each passage counts once. These are shares of checked words, independent of the score bands. Routine editing, translation and subject vocabulary can produce similar patterns.'),
    label('How flags are assigned'),
    field('Score bands',scoreGuide+' '+signalNote),
    field('Mixed evidence','A strong generated or rewritten match moves a lower reading to uncertain. '+(strict?
      'Stricter flags also move higher readings to uncertain if the comparison is weak or the joint or enhanced draft check was needed to reach 75.':'Stricter flags were off.')),
    ...(review.paper?[note('The Paper column repeats the overall score for context. It is not the percentage of AI-written words. Alone and Signal describe only the individual passage.')]:[]),
    ...(review.findings.some(row=>row.withoutSection!=null)?[note('Removing a section changes the length and context of the paper. The recalculated score shows sensitivity to that change, not who wrote the section.')]:[]),
    label('Passage comparison'),
    note('Each measured passage counts once, regardless of length. The median is the middle reading, or the average of the two middle readings.'),
    {table:{widths:['*',65,55,55,55],body:comparisons},layout:tableLayout,fontSize:9,margin:[0,7,0,0]},
    note('These measurements describe the prose. They are not independent tests of authorship. N/A means there were too few examples to compare.'),
    ...(includeText?[note('Wording effects show the change in points from including a term while holding the draft comparisons fixed. Effects overlap and should not be added together.')]:[]),
    field('Models',versions),
    {text:'Return to passage index',linkToDestination:'index',color:accent,bold:true,margin:[0,12,0,0]},
  ]};
}

function detail(f:Finding,index:number,withText:boolean,strict:boolean,paper?:Review['paper'],evidence?:Review['evidence']):Content {
  const r=f.result;
  const band=bands[r?.signal??'skipped'];
  const location=[
    titleCase(f.kind),f.page && 'Page '+f.page,
    f.paragraph && (f.endParagraph?'Paragraphs '+f.paragraph+'-'+f.endParagraph:'Paragraph '+f.paragraph),
    r && count(r.words)+' words',r && count(r.style.sentences)+(r.style.sentences===1?' sentence':' sentences'),
  ].filter(Boolean).join('   /   ');
  const top:Content={
    table:{widths:['*','auto','auto'],body:[[
      {text:'Passage '+numberOf(index),id:anchor(index),bold:true,color:charcoal,fillColor:band.tint},
      {text:'Back to index',linkToDestination:'index',fontSize:9,color:accent,fillColor:band.tint},
      {text:band.label+(r?'     '+score(r.value):''),bold:true,color:band.color,fillColor:band.tint,alignment:'right'},
    ]]},layout:tableLayout,
  };
  const stack:Content[]=[note(location)];
  if(!r)stack.push(field('Next step',skippedAdvice(f.skippedWords)));
  else{
    if(paper?.enhancedPaper)for(const e of evidence?.examples??[]){
      if(e.unit!==index)continue;
      stack.push(field('Paper match · '+thirdName[e.third],(e.page?'Page '+e.page+' · ':'')+'Paragraph '+e.paragraph+' · Sentence '+e.sentence+' in this passage. '+
        (withText?'“'+clean(e.quote,600)+'” ':'')+reasonText[e.reason]+' Pattern score without this sentence '+displayScore(paper.enhancedPaper.points)+' → '+displayScore(e.without)+'.'));
    }
    const reason=scoreReason(r);
    if(reason)stack.push(field('Why the score reached 75',reason));
    const groups=groupComparison(r,f.highlights??[],strict);
    if(groups)stack.push(note(groups));
    const flags=localFlags(f.highlights,strict);
    if(f.technical)stack.push(field('Technical review',technicalSummary(f.technical)+'. '+technicalNote));
    if(flags.length)stack.push(field('Separate flags',flags.map(({index,reading})=>'Highlight '+(index+1)+' · '+displayScore(reading.value)).join('   /   ')));
    if(f.probe)stack.push(field('Sentence check',probeSummary(r,f.probe)+' Length and context also change in this test.'));
  }
  for(const hit of f.revisions??[]){
    const {why,edit}=revisionText(hit);
    stack.push(field('Writing tip · Sentence '+hit.sentence,(withText?'“'+clean(hit.original??hit.phrase,500)+'” — ':'')+why+' '+edit));
    if(withText&&hit.example)stack.push(field('Possible revision',clean(hit.example,600)));
  }
  if(withText&&f.title)stack.push(field('Heading',clean(f.title,85)));
  if(!r)stack.push(field('Skipped',f.reason??'Insufficient prose'));
  else {
    if(paper)stack.push(field('Paper context','Paper overall '+score(paper.score)+'   /   This passage alone '+score(r.value)+'. '+
      (f.withoutSection!=null?'Without this section the paper scores '+score(f.withoutSection)+'. ':'')+
      (f.spanMatch?'This passage overlaps a sustained draft pattern that may cross a section break.':
        paper.score>=75&&r.signal!=='higher'?'The high paper score does not flag this passage.':'')));
    if(r.extra)stack.push(field('Enhanced draft check',r.extra.name+'. Signal before this comparison '+displayScore(r.extra.prior)+'/100. Edited human writing can also match.'+
      (r.extra.priorConflict?' Other comparisons disagreed. Stricter review marks this passage uncertain.':'')));
    const raw=signalFor(r.value);
    if(raw!==r.signal)stack.push(field('Score band changed',r.extra?.conflict?conflictNote:raw==='lower'?
      'Lower to uncertain. The writing comparison and low score disagree.':
      r.extra&&r.extra.prior<75?'Higher to uncertain. Elevated only by the enhanced check.':
      r.beforeAgreement!=null&&r.beforeAgreement<75?'Higher to uncertain. Below 75 without the joint draft check.':
      'Higher to uncertain. Stricter flags found weak support for the high score.'));
    if(r.deep!=null&&r.standard!=null)stack.push(field('Model scores',
      'Standard '+displayScore(r.standard)+'   /   Deep '+displayScore(r.deep)+'   /   Hybrid uses their average. '+
      (signalFor(r.standard)===signalFor(r.deep)?'Both fall in the same band.':
        'The models differ by '+Math.abs(r.standard-r.deep).toFixed(1)+' points and fall in different bands.')));
    if(r.parts>1)stack.push(field('Wording groups',r.parts+' sentence groups, weighted by word count. The writing comparison uses the whole passage.'));
    if(r.pattern!=null){
      const base=[r.baseStandard!=null&&'Standard '+displayScore(r.baseStandard),r.baseDeep!=null&&'Deep '+displayScore(r.baseDeep)].filter(Boolean);
      stack.push(field('Draft comparison',displayScore(r.pattern)+' / 100. Base scores before comparison - '+base.join('   /   ')+
        (r.supplemental?'. The combined check for generated and rewritten drafts supplied the match.':'.')+
        ' Each lower base score is averaged with the match. Effects hold the draft checks fixed.'));
      if(r.agreement!=null)stack.push(field('Joint draft score',displayScore(r.agreement)+' / 100. Before this step the score was '+
        displayScore(r.beforeAgreement!)+'. The two draft checks set a minimum for each mode. They share wording features and can make the same mistake.'));
    }
    const match=patternOf(r);
    stack.push(field('Score range',reviewedBand(r.value,[r]).label));
    const interpretation=styleSummary(r.value,[r]).label;
    if(interpretation)stack.push(field('Passage interpretation (75+)',interpretation));
    const {family}=r.comparison;
    stack.push(field('Writing pattern',(match?patterns[match]:'No clear match')+
      (family?'   /   Closest abstract examples come from the '+family+' group.':'')));
    if(withText&&f.excerpt)stack.push(note('“'+clean(f.excerpt,230)+'”'));
    if(r.neuralWeight!=null)stack.push(field('Deep weights',
      Math.round(r.neuralWeight*100)+'% neural   /   '+Math.round((1-r.neuralWeight)*100)+'% wording'));
    if(r.support)stack.push(field('Deep cross-check','Combined '+displayScore(r.support.joint)+
      '   /   Wording '+displayScore(r.support.wording)+'. Both must reach 75 for a high base score. '+
      'The '+r.support.kind+' classifier supplies '+percent(100*r.support.share)+' of the wording signal.'));
    const metrics:TableCell[][]=[headingCells(['Writing metric','Result','How to read this passage'])];
    for(const [i,[name,value,explanation]] of r.style.metrics.entries()){
      const fillColor=stripe(i);
      metrics.push([{text:name,fillColor},{text:value==null?'N/A':percent(value),fillColor,bold:true},
        {text:value==null?'Too few examples to compare.':explanation,fillColor,color:slate}]);
    }
    stack.push({table:{widths:[105,43,'*'],body:metrics,headerRows:1,dontBreakRows:true},layout:compact,
      fontSize:9,margin:[0,10,0,4]});
    if(r.windows){
      stack.push(field('Neural evidence','Showing '+r.evidence.length+' of '+r.windows+' text segments, strongest first. '+
        (r.windows>1?'Each change compares the full Deep score with the score without that segment, holding wording fixed.':
          'The neural model read this passage as one segment.')));
      const segments:TableCell[][]=[headingCells(['Rank','Score','Effect',...(withText?['Excerpt']:[])])];
      for(const [i,e] of r.evidence.entries())segments.push([String(i+1),score(e.points),
        e.delta==null?'Only segment':delta(e.delta)+' pts',...(withText?['“'+clean(e.text,125)+'”']:[])]
        .map(text=>({text,fillColor:stripe(i)})));
      stack.push({table:{widths:withText?[30,61,64,'*']:['*','*','*'],body:segments},layout:compact,
        fontSize:9,margin:[0,6,0,3]});
    }
    if(withText){
      for(const [name,terms] of [['Standard',r.influences],['Deep',r.deepInfluences]] as const){
        if(terms.length)stack.push(field(name+' wording effects',terms.map(t=>clean(t.phrase,28)+' ('+delta(t.delta)+')').join('   /   ')));
      }
      if(r.style.phrases.length)stack.push(field('Repeated phrases',r.style.phrases.map(([p,n])=>clean(p,42)+' ('+n+'x)').join('   /   ')));
    }
  }
  if(r)stack.push({text:'Compare passages in the reading guide',linkToDestination:'guide',fontSize:9,color:accent,bold:true,margin:[0,7,0,0]});
  // A sentence example can push the metrics onto another page. Repeat the
  // linked passage heading there and keep it with the location on page one.
  return {table:{widths:['*'],headerRows:1,keepWithHeaderRows:1,body:[[top],...stack.map(row=>[row])]},
    layout:'noBorders',margin:[0,12,0,0]};
}

export function reportDefinition(review:Review,strict:boolean,includeText:boolean):TDocumentDefinitions {
  const when=new Date(review.checkedAt).toLocaleString('en-GB',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',timeZoneName:'short'});
  return {
    info:{title:'ScholarDraft AI Check report',author:'ScholarDraft'},
    pageSize:'A4',pageMargins:[42,60,42,54],
    defaultStyle:{font:'Roboto',fontSize:10.5,color:ink,lineHeight:1.16},
    header:{columns:[
      {text:'ScholarDraft   /   Research AI Check',bold:true,color:accent},
      {text:when,alignment:'right',color:slate,fontSize:9},
    ],margin:[42,27,42,0]},
    footer:(current,total)=>({columns:[
      {text:includeText?'Contains manuscript text':'Manuscript text excluded',color:slate},
      {text:'Page '+current+' of '+total,alignment:'right',color:slate},
    ],margin:[42,18,42,0],fontSize:9}),
    content:[
      ...overview(review,strict),
      ...(review.findings.some(f=>f.result)?[
        {text:'Passage evidence',fontSize:20,bold:true,pageBreak:'before' as const},
        ...review.findings.map((f,i)=>detail(f,i,includeText,strict,review.paper,review.evidence)),
        guide(review,strict,includeText),
      ]:review.findings.map((f,i)=>detail(f,i,includeText,strict,review.paper,review.evidence))),
    ],
  };
}

export function impactDefinition(review:Review,texts:string[],hits:Impact[][]):TDocumentDefinitions{
  const rows=review.findings.flatMap(f=>f.result?[f.result]:[]);
  const summary=summarize(rows,review.words,review.paper);
  const legend:Content={text:['Lowers signal   ',...impactColors.map(color=>({text:'● ',color,fontSize:13})),'  Raises signal'],
    fontSize:9,color:slate,alignment:'right'};
  const paragraphs:Content[]=[];
  for(const [i,f] of review.findings.entries()){
    paragraphs.push({text:[clean(f.title,135),f.paragraph?'   /   ¶ '+f.paragraph:'',f.page?'   /   p. '+f.page:'','   /   '+impactScope(f)].join(''),
      fontSize:11,bold:true,color:ink,margin:[0,13,0,5]});
    const spans=impactRuns(texts[i],hits[i]);
    const runs=spans.map(({text,hit})=>({
      text:text.replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g,'').replace(/\n/g,'\n\n').replace(/\S{60}/gu,'$&\u200b'),
      background:hit?impactColor(hit):undefined,
      decoration:hit?.source==='paper'?'underline' as const:undefined,
    }));
    paragraphs.push({text:runs,margin:[0,0,0,4]});
  }
  return {
    info:{title:'ScholarDraft • Sentence highlights',author:'ScholarDraft'},
    pageSize:'A4',pageMargins:[40,52,40,55],
    defaultStyle:{font:'Roboto',fontSize:10.5,color:'#19242c',lineHeight:1.32},
    header:{columns:[{text:'ScholarDraft   /   AI Check',bold:true,color:accent},
      {text:'Sentence highlights',alignment:'right',color:slate}],fontSize:9,margin:[40,22,40,0]},
    footer:(page,total)=>({columns:[{text:'Page '+page+' of '+total,color:slate,fontSize:9,margin:[0,5,0,0]},legend],margin:[40,15,40,0]}),
    content:[
      {text:'Sentence highlights',fontSize:23,bold:true,color:ink},
      {text:titleCase(review.mode)+' overall   '+score(summary.score)+'    ·    '+reviewedBand(summary.score,rows,review.paper,!!review.rewrite,review.findings.some(f=>f.technical)).label,fontSize:12,bold:true,color:accent,margin:[0,4,0,6]},
      ...(review.rewrite?[note(rewriteSummary(review.rewrite)+' '+rewriteNote)]:[]),
      note(impactGuide+' Each comparison omits one sentence. The colors cannot establish authorship.'),
      ...paragraphs,
    ],
  };
}

export async function saveHighlightedReport(review:Review,texts:string[],hits:Impact[][]){
  return savePdf(impactDefinition(review,texts,hits),'ScholarDraft-Highlights',review);
}

export async function saveCheckReport(review:Review,strict:boolean,includeText:boolean) {
  return savePdf(reportDefinition(review,strict,includeText),'ScholarDraft-AI-Check',review);
}

async function savePdf(definition:TDocumentDefinitions,prefix:string,review:Review) {
  const pdf=pdfMake.createPdf(definition);
  const suggestedName=prefix+'-'+titleCase(review.mode)+'-'+new Date(review.checkedAt).toLocaleDateString('sv-SE')+'.pdf';
  const desktop=getDesktopBridge();
  if(desktop){
    const result=await desktop.exportPdf({suggestedName,pageSize:'a4',reportBytes:await pdf.getBuffer()});
    if(result.error)throw Error(result.error);
    return;
  }
  const url=URL.createObjectURL(await pdf.getBlob());
  const link=document.createElement('a');
  link.href=url;
  link.download=suggestedName;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
