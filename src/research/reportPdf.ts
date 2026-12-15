import pdfMake from 'pdfmake/build/pdfmake';
import fonts from 'pdfmake/build/vfs_fonts';
import type {Content, TDocumentDefinitions, TableCell} from 'pdfmake/interfaces';
import type {Finding, Review} from '../components/ResearchResults';
import {getDesktopBridge} from '../utils/desktopBridge';
import {deepVersion, displayScore, patternOf, signalFor, summarize} from './metrics';
import {patterns} from './review';
import {paperShare} from './documentFeatures';
import {version as comparisonVersion} from './review-calibration.json';
import {version as networkVersion} from './deep-manifest.json';
import {MIN_WORDS} from './scoring';
import {exclusionSummary} from './pdfText';

pdfMake.addVirtualFileSystem(fonts);
pdfMake.setUrlAccessPolicy(() => false);

const charcoal='#292825', ink='#292724', accent='#704331', slate='#57534E', light='#EDEAE5';
const bands={
  higher:{label:'Higher',color:'#782E2B',tint:'#F6E9E6'},
  uncertain:{label:'Uncertain',color:'#674C22',tint:'#F4EFDF'},
  lower:{label:'Lower',color:'#353832',tint:'#EAEDE8'},
  skipped:{label:'Skipped',color:slate,tint:'#F1EFEC'},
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
  text:[{text:name+'   ',bold:true,color:ink},value],margin:[0,3,0,0],fontSize:9.5,
});
const metric=(name:string,value:string):Content=>({
  stack:[{text:name,fontSize:9,color:'#EAE6DE'},{text:value,fontSize:19,bold:true,color:'white',margin:[0,4,0,0]}],
});
const tableLayout={
  hLineWidth:()=>0,vLineWidth:()=>0,
  paddingLeft:()=>9,paddingRight:()=>9,paddingTop:()=>5,paddingBottom:()=>5,
};

function scoreIndex(review:Review):Content {
  const hybrid=review.mode==='hybrid';
  const headings=['Passage','Words',...(hybrid?['Standard','Deep']:[]),'Score','Review'];
  const body:TableCell[][]=[headings.map(text=>({text,bold:true,color:charcoal,fillColor:light}))];
  const entries=review.findings.map((f,i)=>({f,number:String(i+1).padStart(2,'0')}));
  const ranked=entries.length>5;
  if(ranked)entries.sort((a,b)=>(b.f.result?.value??-1)-(a.f.result?.value??-1));
  for(const {f,number} of entries.slice(0,5)){
    const r=f.result;
    const band=bands[r?.signal??'skipped'];
    const values=[number+'   '+titleCase(f.kind),r?count(r.words):'-'];
    if(hybrid)values.push(r?displayScore(r.standard!):'-',r?displayScore(r.deep!):'-');
    values.push(r?displayScore(r.value):'-');
    body.push([...values.map(text=>({text,fillColor:body.length%2?'#FAF9F7':'#F2F0ED'})),
      {text:band.label,bold:true,color:band.color,fillColor:band.tint}]);
  }
  return {stack:[label(ranked?'Highest scores':'Passage index'),{
    table:{widths:['*',52,...(hybrid?[59,41]:[]),44,65],body},layout:tableLayout,fontSize:9.5,
  }],unbreakable:true};
}

function overview(review:Review,strict:boolean,includeText:boolean):Content[] {
  const rows=review.findings.flatMap(f=>f.result?[f.result]:[]);
  const summary=rows.length?summarize(rows,review.words,review.paper):null;
  const scope=review.pdf?'Imported PDF':review.selected?'Editor selection':'Editor paper';
  const versions=[
    review.standardVersion && 'Standard '+review.standardVersion,
    review.mode!=='standard' && 'Deep '+deepVersion+' (network '+networkVersion+')',
    'Writing comparisons '+comparisonVersion,
  ].filter(Boolean).join('   /   ');
  const content:Content[]=[
    {text:'AI Check report',fontSize:26,bold:true,color:charcoal},
    {text:[scope,titleCase(review.mode),review.paragraphs?'Paragraphs':'Sections',
      'Stricter flags '+(strict?'on':'off')].join('   /   '),color:slate,margin:[0,3,0,14]},
  ];
  if(summary){
    content.push({
      table:{widths:['*'],body:[[{fillColor:charcoal,margin:[5,7,5,7],columns:[
        metric('Overall signal',score(summary.score)),metric('Prose coverage',percent(summary.coverage)),
        metric('Checked words flagged',percent(summary.flaggedShare)),
      ]}]]},layout:tableLayout,
    });
    content.push(note(count(summary.words)+' of '+count(review.words)+' words checked. The passage average weights each passage by its word count.'));
    if(review.paper)content.push(field('Overall calculation',
      'Whole paper '+displayScore(review.paper.whole)+' ('+(100*paperShare)+'% weight)   /   Passage average '+
      displayScore(summary.passageMean)+' ('+(100*(1-paperShare))+'% weight). Draft matches in '+
      review.paper.matches+' of '+review.paper.sections+' sections. This calculation leaves individual flags unchanged.'));
    if(review.mode==='hybrid')content.push(field('Hybrid results',
      'Standard '+displayScore(summary.standard)+'   /   Deep '+displayScore(summary.deep)+'   /   Same score band on '+percent(summary.agreement)+' of checked passages.'));
    const numbers=[summary.flagged,summary.uncertain,rows.length-summary.flagged-summary.uncertain,review.findings.length-rows.length];
    content.push(label('Passage breakdown'),{
      table:{widths:['*','*','*','*'],body:[Object.values(bands).map((band,i)=>({
        text:band.label+'   '+count(numbers[i]),color:band.color,bold:true,fillColor:band.tint,alignment:'center',
      }))]},layout:tableLayout,
    });
    const matches=Object.entries(patterns).map(([id,name])=>[name,rows.filter(row=>patternOf(row)===id).length] as const)
      .filter(([,n])=>n>0).map(([name,n])=>name+' ('+count(n)+')');
    const unmatched=rows.filter(row=>!patternOf(row)).length;
    if(unmatched)matches.push('No clear match ('+count(unmatched)+')');
    content.push(field('Writing patterns',matches.join('   /   ')));
    content.push(field('Share of checked words','AI-generated style '+percent(summary.directShare)+
      '   /   Paraphrased AI style '+percent(summary.rewrittenShare)+
      (summary.combinedShare?'   /   Generated or rewritten '+percent(summary.combinedShare):'')),
      note('Each matching passage contributes to only one share. These shares do not estimate the probability of AI use.'));
    if(review.findings.length>1)content.push(scoreIndex(review));
  }else{
    content.push(label('No eligible prose'),note('No score was calculated. Each passage needs at least '+MIN_WORDS+' words of English prose.'));
  }
  content.push(
    label('How to read this report'),
    {text:'The score measures similarity to generated writing. It cannot establish authorship, identify a model or prove misconduct.',bold:true,color:accent},
    note('Scores below 40 are lower, 40 to under 75 are uncertain and 75 or above are higher. A strong generated or rewritten match can move a lower result to uncertain.'+
      (strict?' Stricter flags move unsupported high scores and those needing the joint draft check to uncertain.':'')),
    note('The flagged share counts checked words in higher-signal passages. Skipped passages do not affect the score. Paragraph ranges share one score.'),
    note('N/A means there were too few examples for a measurement. Writing patterns can also reflect subject, style or translation.'),
    ...(includeText?[note('Wording effects show the change in points when a term is included. Effects overlap and should not be added together.')]:[]),
    note(versions),
    note(includeText?'This copy contains manuscript headings and excerpts. Share it with care.':'Manuscript text, headings and filenames are excluded.'),
  );
  if(review.pdf)content.push(note('PDF coverage applies to extracted prose only. Scanned pages or complex layouts may leave gaps.'));
  if(review.excluded&&exclusionSummary(review.excluded))content.push(note('Estimated words filtered out - '+exclusionSummary(review.excluded)+'.'));
  return content;
}

function detail(f:Finding,index:number,withText:boolean):Content {
  const r=f.result;
  const band=bands[r?.signal??'skipped'];
  const location=[
    titleCase(f.kind),f.page && 'Page '+f.page,
    f.paragraph && (f.endParagraph?'Paragraphs '+f.paragraph+'-'+f.endParagraph:'Paragraph '+f.paragraph),
    r && count(r.words)+' words',r && count(r.style.sentences)+' sentences',
  ].filter(Boolean).join('   /   ');
  const top:Content={
    table:{widths:['*','auto'],body:[[
      {text:'Passage '+String(index+1).padStart(2,'0'),bold:true,color:charcoal,fillColor:band.tint},
      {text:band.label+(r?'     '+score(r.value):''),bold:true,color:band.color,fillColor:band.tint,alignment:'right'},
    ]]},layout:tableLayout,
  };
  const stack:Content[]=[top,note(location)];
  if(withText&&f.title)stack.push(field('Heading',clean(f.title,85)));
  if(!r)stack.push(field('Skipped',f.reason??'Insufficient prose'));
  else {
    const raw=signalFor(r.value);
    if(raw!==r.signal)stack.push(field('Score band changed',raw==='lower'?
      'Lower to uncertain. The writing comparison and low score disagree.':
      r.beforeAgreement!=null&&r.beforeAgreement<75?'Higher to uncertain. Below 75 without the joint draft check.':
      'Higher to uncertain. Stricter flags found weak support for the high score.'));
    if(r.deep!=null&&r.standard!=null)stack.push(field('Model scores',
      'Standard '+displayScore(r.standard)+'   /   Deep '+displayScore(r.deep)+'   /   Hybrid uses their average.'));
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
    const {family}=r.comparison;
    stack.push(field('Writing pattern',(match?patterns[match]:'No clear match')+
      (family?'   /   Closest abstract examples come from the '+family+' group.':'')));
    if(withText&&f.excerpt)stack.push(note('“'+clean(f.excerpt,230)+'”'));
    if(r.neuralWeight!=null)stack.push(field('Deep weights',
      Math.round(r.neuralWeight*100)+'% neural   /   '+Math.round((1-r.neuralWeight)*100)+'% wording'));
    if(r.support)stack.push(field('Deep cross-check','Combined '+displayScore(r.support.joint)+
      '   /   Wording '+displayScore(r.support.wording)+'. Both must reach 75 for a high base score.'));
    const metrics:TableCell[][]=[];
    for(const [i,[name,value]] of r.style.metrics.entries()){
      const row=metrics[Math.floor(i/2)]??=[];
      const fillColor=Math.floor(i/2)%2===0?light:'#FAF9F7';
      row.push({text:name,fillColor},{text:value==null?'N/A':percent(value),fillColor,alignment:'right',bold:true});
    }
    stack.push({table:{widths:['*',52,'*',52],body:metrics},layout:{...tableLayout,paddingTop:()=>3,paddingBottom:()=>3},
      fontSize:9,margin:[0,7,0,3]});
    if(r.windows){
      stack.push(field('Neural evidence',r.evidence.length+' of '+r.windows+' passages with the highest signals. Changes show their effect on the Deep score.'));
      for(const [i,e] of r.evidence.entries())stack.push(note((i+1)+'.   '+score(e.points)+'   /   '+
        (e.delta==null?'Only passage':delta(e.delta)+' points')+(withText?'    “'+clean(e.text,125)+'”':'')));
    }
    if(withText){
      for(const [name,terms] of [['Standard',r.influences],['Deep',r.deepInfluences]] as const){
        if(terms.length)stack.push(field(name+' wording effects',terms.map(t=>clean(t.phrase,28)+' ('+delta(t.delta)+')').join('   /   ')));
      }
      if(r.style.phrases.length)stack.push(field('Repeated phrases',r.style.phrases.map(([p,n])=>clean(p,42)+' ('+n+'x)').join('   /   ')));
    }
  }
  return {stack,unbreakable:true,margin:[0,14,0,0]};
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
      ...overview(review,strict,includeText),
      ...review.findings.map((f,i)=>detail(f,i,includeText)),
    ],
  };
}

export async function saveCheckReport(review:Review,strict:boolean,includeText:boolean) {
  const pdf=pdfMake.createPdf(reportDefinition(review,strict,includeText));
  const suggestedName='ScholarDraft-AI-Check-'+titleCase(review.mode)+'-'+new Date(review.checkedAt).toLocaleDateString('sv-SE')+'.pdf';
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
