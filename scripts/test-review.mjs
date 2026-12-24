import {decodeStandard,measure,scoreDocument,tokenCount,rewritePattern,draftOverlap} from '../src/research/offline.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

import {once} from 'node:events';
import express from 'express';
import Papa from 'papaparse';
import {chromium} from 'playwright-core';
import {emptyExclusions,pdfSections,linesOf,scanManuscript} from '../src/research/pdfText.ts';
import {paragraphsOf,reviewUnits,scoringText} from '../src/research/sections.ts';
import {revisionChecks,skippedAdvice,revisionText,probePassage,probeSummary,promptsIn,sentencesOf,replaceSpan,suggestedParagraph,trialParagraphs} from '../src/research/revisionAdvice.ts';
import {highlightGroups,highlightClass,scoreReason,highlightTitle,groupComparison,localFlags} from '../src/research/passageHighlights.ts';
import {checkReport} from './check-report.mjs';
import {paperCandidates,checkRewriting,rewriteSummary,checkTechnical,technicalSummary} from '../src/research/paperEvidence.ts';
import {reviewedBand} from '../src/research/styleSummary.ts';
import {compareMeasurements} from '../src/components/DraftComparison.tsx';
import {applyPdfTrial} from '../src/research/applyTrial.ts';
import {impactColor,impactColors,impactRuns,impactGroups,impactLabel,impactExplanation,impactScope,sentenceImpacts,withPaperExamples} from '../src/research/sentenceImpact.ts';

const sample='We compared the rainfall at the study site with that of a nearby field. The team also recorded the water levels in the river at the end of each week. '.repeat(4);
const short='We took samples of the water in a nearby river. '.repeat(4).trim();

// Deliberately patterned synthetic paragraphs exercise offsets and privacy.
// Each made-up field label occurs once, so order can be tested independently.
function fixture(){
  const terms='river grove woodland grass forest ridge hillside beach valley harbor stream village pasture shelter coast trail marsh path journal cabin willow slope garden terrace spring basin quarry pond tunnel'.split(' ');
  let k=0;
  const label=()=> 'field'+String.fromCharCode(97+Math.floor(k/26),97+k++%26);
  return Array.from({length:10},(_,i)=>{
    let n=i*17;
    const next=()=>terms[(n+=7+i)%terms.length];
    return (i%2?'We walked':'There was')+' a short distance from the '+next()+'. '+
      Array.from({length:6},(_,j)=>[
        'Sometimes the '+next()+' at '+label()+' was hard to see because the '+next()+' near '+label()+' was flooded after the rain.',
        'Even when '+label()+' was dry, there was a '+next()+' at '+label()+' that we could see from the '+next()+'.',
        'We often saw a '+next()+' by '+label()+' and a '+next()+' across from '+label()+' while we were walking back.'
      ][j%3]).join(' ');
  });
}

function foldedFixture(){
  return fixture().map(t=>t.replaceAll('Sometimes the','There was also a time when the')
    .replaceAll('was hard to see','was sometimes hard to see')
    .replaceAll('was dry','was still dry')
    .replaceAll('We often saw','However, we often saw')).join(' ');
}

function revisedFixture(){
  return foldedFixture().replaceAll('There was','Nearby there was').replaceAll('was still dry','was still dry and it was late');
}

test('only a complete low-scoring body gets a three-region review without sentence examples',()=>{
  const label=i=>'field'+String.fromCharCode(97+Math.floor(i/26),97+i%26);
  const text=Array.from({length:120},(_,i)=>
    'We used the '+label(2*i)+' to compare the '+label(2*i+1)+' of '+(20+i)+' subjects.').join(' ');
  const unit={text,kind:'body',ranges:[]};
  // Exercise the real pattern check with a controlled score at the review boundary.
  const row={enhanced:true,words:tokenCount(text),comparison:{match:null},value:39.99,signal:'lower'};
  const check=(patch={},full=true,kind='body')=>checkRewriting([{...unit,kind}],[{...row,...patch}],undefined,full);
  const result=check();
  assert.deepEqual(result,{regions:3,examples:[]});
  assert.match(rewriteSummary(result),/beginning, middle and end/);
  assert.doesNotMatch(rewriteSummary(result),/undefined|NaN|examples/);
  assert.equal(reviewedBand(row.value,[row],undefined,!!result).headline,'Uncertain');
  assert.equal(check({},false),undefined);
  assert.equal(check({},true,'introduction'),undefined);
  assert.equal(checkRewriting([unit,unit],[row,row],undefined,true),undefined);
  for(const patch of [{value:40},{value:75},{words:999},{words:20001},{enhanced:false},
    {extra:{conflict:true}},{comparison:{match:'edited'}},{comparison:{match:'ambiguous'}}])
    assert.equal(check(patch),undefined);
});

test('split and merged comparisons distinguish mixed units and highlight original percentages',()=>{
  const sites='orchard upland coastal woodland estuary garden vineyard terrace'.split(' ');
  const copy=(short,units)=>sites.map((site,i)=>(short?'shortened '.repeat(75):'earlier '.repeat(145))+
    'The '+site+' survey recorded '+(131+i)+'.72'+units[i%units.length]+' at the station.');
  for(const merge of [false,true]){
    const layout=parts=>merge?[parts.join('\r\n')]:parts;
    const before=units=>layout(copy(false,units)),after=units=>layout(copy(true,units));
    const left=before(['%','','%','%']),right=after([' percent','',' %',' per cent']);
    const result=compareMeasurements(left,right);
    assert.equal(result.supported,8);
    assert.equal(result.examples.length,3);
    const read=(parts,points)=>points.map(p=>parts[p.unit].slice(p.start,p.end));
    for(const example of result.examples){
      const original=read(left,example.left),shorter=read(right,example.right);
      assert.deepEqual(shorter.map(s=>s.replace(/\s+(?:per\s*cent|%)$/,'%')),original);
    }
    const equivalent=compareMeasurements(before([' per cent']),after(['%']));
    assert.equal(equivalent.supported,8);
    for(const example of equivalent.examples)
      assert.ok(read(before([' per cent']),example.left).some(s=>s.endsWith(' per cent')));
    const mixed=compareMeasurements(before(['%']),after([' percentage points',' percent',' percent',' percent']));
    assert.equal(mixed.supported,6);
    for(const suffix of [' percent',' %',' per cent',' percentage points',' percentage-point',' percentage\u2011point']){
      assert.equal(compareMeasurements(before(['']),after([suffix])),undefined);
      assert.equal(compareMeasurements(before([suffix]),after([''])),undefined);
    }
    assert.equal(compareMeasurements(before(['%','']),after(['% points',' percent'])),undefined);
    assert.equal(compareMeasurements(before(['%']),after(['%','% points'])),undefined);
    assert.equal(compareMeasurements(before(['']),after([' percentage points','','',''])).supported,6);
  }
});

test('recurring phrases inside revised sentences preserve source locations and review safeguards',()=>{
  const text=revisedFixture().replaceAll('near ','near $\\bar{d}$ ').replace(/\. /g,'.\n');
  const unit={text,ranges:[],page:1,paragraphPages:text.split('\n').map((_,i)=>1+Math.floor(i/12))};
  const row={enhanced:true,words:tokenCount(text),comparison:{match:null}};
  const result=checkRewriting([unit],[row]);
  assert.ok(result.phrases>0&&!result.openings);
  assert.equal(result.examples.length,3);
  const sentences=sentencesOf(text,true);
  for(const e of result.examples){
    assert.equal(text.slice(e.start,e.end),'there was');
    const s=sentences[e.sentence-1];
    assert.ok(s.start<e.start&&s.start+s.text.length>=e.end);
    assert.equal(e.page,unit.paragraphPages[e.paragraph-1]);
  }
  for(const variant of [{...row,enhanced:false},{...row,extra:{conflict:true}},
    {...row,comparison:{match:'edited'}},{...row,comparison:{match:'ambiguous'}}])
    assert.equal(checkRewriting([unit],[variant]),undefined);
  assert.equal(rewritePattern([text,text,text]),undefined);
  assert.equal(rewritePattern([text.replaceAll('there was','nearby')]),undefined);
});

test('rewritten clauses with auxiliary verbs keep the full phrase and its sentence position',()=>{
  const text=revisedFixture().replaceAll('there was a','they did see a');
  const row={enhanced:true,words:tokenCount(text),comparison:{match:null}};
  const result=checkRewriting([{text,ranges:[]}],[row]);
  assert.ok(result?.phrases&&!result.openings);
  assert.equal(result.examples.length,3);
  const sentences=sentencesOf(text,false);
  for(const {start,end,sentence} of result.examples){
    assert.equal(text.slice(start,end),'they did');
    const span=sentences[sentence-1];
    assert.ok(span.start<=start&&end<=span.start+span.text.length);
  }
});

test('a merged PDF can prompt review with accurate sentence and page positions',()=>{
  const merged=foldedFixture();
  const scan=text=>checkRewriting([{text,ranges:[],page:3,paragraphPages:[3,4,5]}],
    [{enhanced:true,words:tokenCount(scoringText(text)),comparison:{match:null}}]);
  const base=scan(merged);
  assert.ok(base?.sentences);
  assert.equal(base.examples.length,3);
  assert.equal(new Set(base.examples.map(e=>e.sentence)).size,3);
  for(const symbol of ['\\(\\bar{d}\\)', '$\\bar{d}$', 'd\u0304', 'd\u200b\u0304\u00ad']){
    const text=merged.replaceAll('after the rain','after the rain near '+symbol)
      .replace(/^(.{2400,2500}?) /,'$1\n').replace(/^([\s\S]{5000,5050}?) /,'$1\n');
    const result=scan(text);
    assert.equal(result.openings,base.openings);
    for(const e of result.examples){
      assert.equal(text.slice(e.start,e.end),'There was');
      assert.equal(e.page,2+text.slice(0,e.start).split('\n').length);
      assert.equal(sentencesOf(text,true)[e.sentence-1].start,e.start);
    }
    assert.doesNotMatch(JSON.stringify(result),/field|there was/i);
  }
  assert.equal(scan(merged.replaceAll('There was','The walk was')),undefined);
  assert.equal(scan(merged.replaceAll(/sometimes|because|however|often|even|still|also/gi,'near')),undefined);
  assert.equal(scan([merged,merged,merged].join(' ')),undefined);
});

test('review cues require distinct paragraphs and leave measurements alone',()=>{
  const lines=fixture(),text=lines.join('\n');
  const row={enhanced:true,words:tokenCount(text),comparison:{match:null}};
  const unit={text,ranges:[],paragraphPages:lines.map((_,i)=>10+i)};
  const pattern=checkRewriting([unit],[row]);
  assert.equal(pattern.openings,5);
  assert.deepEqual(pattern.examples.map(e=>[e.paragraph,e.page,text.slice(e.start,e.end)]),
    [[1,10,'There was'],[5,14,'There was'],[9,18,'There was']]);
  assert.doesNotMatch(JSON.stringify(pattern),/field|there was/i);
  for(const variant of [null,{...row,enhanced:false},{...row,extra:{conflict:true}},
      {...row,comparison:{match:'edited'}},{...row,comparison:{match:'ambiguous'}}])
    assert.equal(checkRewriting([unit],[variant]),undefined);
  assert.equal(rewritePattern(Array(10).fill(lines[0])),undefined);
  assert.equal(rewritePattern(lines.map(t=>t.replace('There was','The walk was'))),undefined);
  assert.equal(rewritePattern([text.replaceAll('\n',' ')]),undefined);
  assert.equal(rewritePattern(lines.slice(0,7)),undefined);
  const baseline=lines.map(t=>t.replaceAll('dry','damp').replaceAll('after','following'));
  assert.equal(draftOverlap(baseline,lines).examples.length,3);
  assert.equal(draftOverlap(baseline,[...lines].reverse()),undefined);
  assert.equal(draftOverlap(baseline.slice(0,2),lines),undefined);
  assert.equal(draftOverlap([text],[text.replaceAll(/field[a-z]+/g,'token')]),undefined);
});

test('sentence colors preserve offsets and distinguish direction from passage score',()=>{
  const text='A first example.\nHere is a second. Here is a third.';
  const lower={start:0,end:16,before:50,without:62};
  const higher={start:17,end:34,before:50,without:46};
  const unchanged={start:35,end:text.length,before:50,without:50.01};
  const runs=impactRuns(text,[lower,higher,unchanged]);
  assert.equal(runs.map(r=>r.text).join(''),text);
  assert.equal(impactColor(lower),impactColors[0]);
  assert.equal(impactColor(higher),impactColors[4]);
  assert.equal(impactColor(unchanged),undefined);
  assert.deepEqual(runs.filter(r=>r.hit).map(r=>r.text),['A first example.','Here is a second.']);
});

test('sentence comparisons use a fixed eligible context, preserve prose and stop on cancellation',async()=>{
  const model=decodeStandard(readFileSync('models/english-v2.sdmodel'));
  const text=sample+'It also rained during the spring season. '+short;
  const finding={kind:'body',ranges:[],result:{enhanced:true}};
  const review={pdf:false,findings:[finding,{...finding,result:null}]};
  const signal=new AbortController().signal;
  const [hits,skipped]=await sentenceImpacts(review,[text,text],model,signal,()=>{});
  assert.ok(hits.length>0);
  assert.deepEqual(skipped,[]);
  const hit=hits[0],group=impactGroups(text,false)[0];
  const part=text.slice(group.start,group.end);
  const copy=replaceSpan(part,{start:hit.start-group.start,text:text.slice(hit.start,hit.end)},'');
  assert.equal(measure(part,'body',model,undefined,true).value,hit.before);
  assert.equal(measure(copy,'body',model,undefined,true).value,hit.without);
  assert.equal(impactRuns(text,hits).map(r=>r.text).join(''),text);
  await assert.rejects(sentenceImpacts(review,[text,text],model,AbortSignal.abort(),()=>{}),{name:'AbortError'});
});

test('paper evidence has priority over local colors only at verified offsets',async()=>{
  const text=sample+'It also rained during the spring season. '+short;
  const model=decodeStandard(readFileSync('models/english-v2.sdmodel'));
  const finding={kind:'body',ranges:[],result:{enhanced:true}};
  const review={pdf:false,findings:[finding]};
  const run=async()=> (await sentenceImpacts(review,[text],model,new AbortController().signal,()=>{}))[0];
  const local=await run();
  const hit=local.at(-1);
  const e={...hit,unit:0,without:27,reason:'order',quote:text.slice(hit.start,hit.end)};
  review.paper={score:48,enhancedPaper:{points:48,prior:4,name:'Wording and sentence structure across thirds'}};
  review.evidence={examples:[e]};
  const marked=await run();
  assert.deepEqual(withPaperExamples(review,[text],[local]),[marked]);
  assert.deepEqual(withPaperExamples(review,[text],[marked]),[marked]);
  assert.equal(marked.length,local.length);
  assert.equal(impactRuns(text,marked).map(r=>r.text).join(''),text);
  assert.match(impactLabel(marked.at(-1)),/Raises paper pattern · With 48.0 · Without 27.0/);
  assert.match(impactExplanation(marked.at(-1)),/order and spacing/);
  e.quote='different text';
  assert.deepEqual(withPaperExamples(review,[text],[local]),[local]);
  assert.deepEqual(await run(),local);
  e.quote=text.slice(hit.start,hit.end);
  review.paper.enhancedPaper.prior=48;
  assert.deepEqual(await run(),local);
});

test('technical attribution requires an active, reproducible passage comparison',async()=>{
  const result={enhanced:true,value:62,words:400,extra:{name:'Technical reasoning',points:62,prior:3}};
  const finding={kind:'body',ranges:[],result};
  assert.match(impactScope(finding),/Technical reasoning/);
  const review={pdf:true,findings:[finding]};
  const hits=await sentenceImpacts(review,[sample.repeat(4)],undefined,new AbortController().signal,()=>{});
  assert.deepEqual(hits,[[]]);
  result.extra.prior=62;
  assert.match(impactScope(finding),/Standard/);
  result.extra.prior=3;
  result.extra.conflict=true;
  assert.match(impactScope(finding),/Standard/);
});

test('paper examples use the checked prose and preserve original PDF offsets',()=>{
  const unit=(text,pos)=>({text,pos,title:'Methods',ranges:[],kind:'body',paragraphPages:[1,2]});
  const first=String.raw`We measured \(s_x\) in the first series of field samples.`;
  const second='The follow-up group repeated the experiment on another day.';
  const sections=[unit(first+'\n'+second,0),unit('omitted',1),unit(second,2)];
  const {text,candidates}=paperCandidates(sections,[true,false,true],true);
  assert.equal(text,scoringText(first)+'\n'+second+'\n'+second);
  assert.equal(candidates.length,3);
  for(const c of candidates){
    const original=sections[c.unit].text.slice(c.offset,c.offset+c.length);
    assert.equal(text.slice(c.start,c.end),scoringText(original));
  }
  const pdf={sections};
  const edit={start:0,original:second,replacement:'A different group conducted the follow-up.'};
  const next=applyPdfTrial(pdf,{pos:0,paragraph:2},second,edit);
  assert.equal(next.sections[0].text,first+'\n'+edit.replacement);
  assert.equal(next.sections[2].text,second);
  assert.equal(pdf.sections[0].text,first+'\n'+second);
  assert.equal(applyPdfTrial(next,{pos:0,paragraph:2},second,edit),undefined);
});

test('inline math edits preserve the same passage and paper inputs without changing excerpts',()=>{
  const model=decodeStandard(readFileSync('models/english-v2.sdmodel'));
  const symbols=[
    ['\\(\\bar{x}\\)','\\(s_x\\)'],['\\(\\bar{x}\\','\\(s_x\\)'],
    ['\\\\bar{x}\\','\\(s_x\\)'],['\\bar{x}\\','\\(s_x\\)'],
    ['\\bar{x}','\\(s_x\\)'],['bar{x}','\\(s_x\\)'],['bar{x}','\\s_x\\)'],
    ['$\\bar{x}$','$$s_{x}$$'],['\\[ \\bar{ x } \\]','\\( s _ { x } \\)'],
    ['x\u0304','sₓ'],['$x$','sˣ'],['\\( x \\)','s_x'],['$$x$$','\\[s_x\\]'],
    ['x\u200b','s\u00adx'],['\\(\\ba\u2060r{x}\\)','s_\ufeffx']
  ];
  const section=text=>({title:'Methods',kind:'body',text,pos:0,ranges:[]});
  const source=(a,b)=>[section(sample.repeat(3)),section('We recorded '+a+' and '+b+'. '+sample.repeat(3)),
    section(sample.replaceAll('rainfall','temperature').repeat(3))];
  for(const paragraphs of [false,true]){
    const expected=reviewUnits(source('x','sx'),paragraphs,true);
    const score=({inputs,parts})=>scoreDocument(parts,inputs.map(({text,kind})=>measure(text,kind,model,undefined,true)));
    const baseline=score(expected);
    assert.equal(baseline.sections,3);
    for(const [a,b] of symbols){
      const original=source(a,b);
      const result=reviewUnits(original,paragraphs,true);
      assert.ok(result.units[1].text.startsWith('We recorded '+a+' and '+b+'.'));
      assert.deepEqual(result.inputs,expected.inputs);
      assert.deepEqual(result.parts,expected.parts);
    }
    assert.deepEqual(score(reviewUnits(source(...symbols.at(-1)),paragraphs,true)),baseline);
  }
  const prose='For groups (a) and (b), keep file_name, the value (3.2), $5 to $15, $x + y$ and the note \\(unfinished.';
  assert.equal(scoringText(prose),prose);
  assert.equal(scoringText('The \\(\\hat{y}\\) and \\(x_{12}\\) terms.'),'The y and x12 terms.');
  assert.equal(scoringText('Compare $\\bar{d}_{i}$ with dᵢ and x¹².'),'Compare di with di and x12.');
  for(const d of ['\\(\\bar{d}\\)','\\(\\bar{d}\\','\\\\bar{d}\\','\\bar{d}', 'd\u0304', '$\\bar{d}$']){
    assert.equal(scoringText('For '+d+' and \\(s_d\\), the result holds.'),'For d and sd, the result holds.');
  }
});

test('invisible breaks cannot push a short passage past the model minimum',()=>{
  const source=Array.from({length:79},(_,i)=>['research','team','walked','through','the','valley'][i%6]).join(' ');
  const model=decodeStandard(readFileSync('models/english-v2.sdmodel'));
  assert.equal(tokenCount(source),79);
  for(const hint of ['\u00ad','\u200b','\u2060','\ufeff']){
    const text=source.replace('research','rese'+hint+'arch');
    assert.equal(scoringText(text),source);
    assert.equal(measure(scoringText(text),'body',model,undefined,true),null);
    assert.equal(scoringText('river-bed\nstudy'),'river-bed\nstudy');
  }
});

test('revision advice locates wording and distinguishes evidence from editorial checks',()=>{
  const a='We used standard procedures.', b='The score was significantly higher.';
  const hits=revisionChecks(a+'\n'+b,[{from:1,to:1+a.length},{from:70,to:70+b.length}],{textBetween:from=>from===1?a:b});
  assert.deepEqual(hits.map(h=>h.sentence),[1,2]);
  assert.equal(hits[1].ranges[0].from,70+b.indexOf('significantly'));
  assert.match(revisionText(hits[0]).edit,/procedure/);
  assert.equal(hits[0].example,'We used [procedure name].');
  assert.match(hits[1].example,/The score was significantly higher .*estimate/);
  assert.match(skippedAdvice(40),/40 more words.*80 words/);
  assert.deepEqual(revisionChecks('We interviewed 24 nurses.'),[]);
});

test('edits preserve actual details and avoid asking for evidence already supplied',()=>{
  const a='It should be noted that the 12 readings may differ [3].';
  const b='The samples were collected at 08:00.';
  const c='In order to control for age, we paired participants.';
  assert.deepEqual(revisionChecks([a,b,c].join(' ')).map(h=>h.example),[
    'The 12 readings may differ [3].','[Person or system] collected the samples at 08:00.',
    'To control for age, we paired participants.'
  ]);
  assert.deepEqual(revisionChecks('Recent studies found a shift [4]. The rate was significantly higher (5% vs 1%). Participants were selected using stratified sampling.'),[]);
  const text=a+'\n'+b+' '+c;
  assert.equal(replaceSpan(text,sentencesOf(text)[1],'Another step.'),a+'\nAnother step. '+c);
  assert.equal(replaceSpan(text,sentencesOf(text)[1],''),a+'\n'+c);
  assert.equal(revisionChecks(b+' '+b)[1].first,1);
  assert.deepEqual(promptsIn(revisionChecks(a)[0].example,a),[]);
  assert.equal(revisionChecks('The purpose of this study was to compare seasons.')[0].example,'This study aimed to compare seasons.');
  assert.equal(revisionChecks('A GPS unit was used to map the sites.')[0].example,'[Operator] used a GPS unit to map the sites.');
});

test('PDF trial edits span wrapped lines without moving later sentences',()=>{
  const text='We ran the test. We conducted an\nanalysis of the results. We saved them.';
  const [hit]=revisionChecks(text,[],undefined,true);
  assert.equal(hit.sentence,2);
  assert.equal(replaceSpan(text,sentencesOf(text,true)[1],hit.example),'We ran the test. We analyzed the results. We saved them.');
});

test('paragraph trials keep surrounding text and compose suggestions only inside the chosen paragraph',()=>{
  const block='In order to compare the sites, we ran a test. We conducted an analysis of the readings.';
  const text='Earlier notes.\n'+block+'\nLater notes.';
  const paragraph=trialParagraphs(text)[1];
  const edited=suggestedParagraph(paragraph.text);
  assert.equal(edited,'To compare the sites, we ran a test. We analyzed the readings.');
  assert.equal(replaceSpan(text,paragraph,edited),'Earlier notes.\n'+edited+'\nLater notes.');
  assert.equal(replaceSpan(text,paragraph,''),'Earlier notes.\nLater notes.');
  const wrapped=text.replace('an analysis','an\nanalysis');
  assert.equal(trialParagraphs(wrapped,true)[1].text,block);
  assert.equal(replaceSpan(wrapped,trialParagraphs(wrapped,true)[1],edited),replaceSpan(text,paragraph,edited));
});

test('a high full reading with low groups shows the actual stage and sampled sentence effect',async()=>{
  const r={value:75.3,words:220,extra:{name:'Technical reasoning',prior:30,points:75.3}};
  const groups=[12,35].map(value=>({normal:{signal:'lower',value},strict:{signal:'uncertain',value}}));
  assert.match(groupComparison(r,groups,false),/12.0–35.0.*220 words.*75.3/);
  assert.equal(groupComparison(r,groups,true),undefined);
  assert.match(scoreReason(r),/30.0 → 75.3.*Technical reasoning/);
  const text='We measured the distinctive shift. '+sample.repeat(2);
  const signal=new AbortController().signal;
  const probe=await probePassage(text,s=>s.includes('distinctive')?76:32,signal,
    [{from:10,to:text.length+10}],{textBetween:()=>text});
  assert.deepEqual(probe.ranges,[{from:10,to:10+text.indexOf('.')+1}]);
  assert.equal(probe.tested,8);
  assert.equal(probe.sentence,1);
  assert.match(probeSummary(r,probe),/75.3 → 32.0.*sentence 1/);
  assert.match(probeSummary(r,{...probe,without:75.31}),/None/);
  assert.equal(await probePassage(short+short,()=>assert.fail('Too short'),signal),undefined);
});

test('explain actual threshold crossings without crediting inactive comparisons',()=>{
  const r={value:75,extra:{name:'Section wording comparison',points:75,prior:5}};
  const reason=scoreReason(r);
  assert.match(reason,/5\.0 → 75\.0.*Section wording comparison.*minimum/);
  assert.ok(highlightTitle({value:75,signal:'uncertain',reason}).includes(reason));
  assert.equal(scoreReason({...r,extra:{...r.extra,prior:75}}),undefined);
  assert.equal(scoreReason({...r,extra:{...r.extra,conflict:true}}),undefined);
  assert.match(scoreReason({value:78,beforeAgreement:52,agreement:78}),/joint score/);
  assert.match(scoreReason({value:76,baseStandard:60,pattern:92}),/draft match/);
  assert.equal(scoreReason({value:85,baseStandard:85,pattern:50}),undefined);
});

test('local flags preserve the original highlight index and respect stricter flags',()=>{
  const low={signal:'lower',value:12};
  const groups=[{normal:low,strict:low},{normal:{signal:'higher',value:78},strict:{signal:'uncertain',value:78}}];
  assert.deepEqual(localFlags(groups,false).map(g=>g.index),[1]);
  assert.deepEqual(localFlags(groups,true),[]);
  assert.deepEqual(localFlags(undefined,false),[]);
});

test('local shades respect uncertain flags and sentence boundaries',()=>{
  for(const [signal,value,deep] of [['lower',19.99,true],['lower',20,false],['uncertain',95,false],['higher',89.99,false],['higher',90,true]]){
    assert.equal(highlightClass({signal,value}),'research-'+signal+(deep?' research-deep':''));
  }
  const line=sample.repeat(2).trim();
  const doc={textBetween:()=> 'Introduction: '+line};
  const groups=highlightGroups(line,[{from:5,to:19+line.length}],doc);
  assert.ok(groups.length>=2);
  assert.equal(groups.map(g=>line.slice(g.start,g.end)).join(''),line);
  for(const g of groups){
    assert.ok(tokenCount(line.slice(g.start,g.end))>=80);
    assert.deepEqual(g.ranges,[{from:19+g.start,to:19+g.end}]);
  }
  assert.deepEqual(highlightGroups(sample,[]),[]);
  assert.deepEqual(highlightGroups(line,[{from:1,to:2,block:true}],doc),[]);
});

test('group short prose once, inside the section and without crossing editor gaps',()=>{
  const section=(...parts)=>({title:'Introduction',kind:'introduction',text:parts.join('\n'),
    pos:0,ranges:[],paragraphPages:parts.map((_,i)=>i+2)});
  const tail='At the last site the river was dry.';
  const other='Pluie et température dans les régions voisines. '.repeat(4);
  assert.equal(tokenCount(short),40);
  const sections=[section(short,short,short,short,tail,sample,short),section(short,other,short)];
  const rows=paragraphsOf(sections,true);
  assert.deepEqual(rows.slice(0,2).map(x=>[x.paragraph,x.endParagraph,x.page]),[[1,2,2],[3,5,4]]);
  assert.deepEqual(rows.slice(2).map(x=>x.text),[sample.trim(),short,short,other.trim(),short]);
  assert.equal(rows.reduce((n,r)=>n+tokenCount(r.text),0),sections.reduce((n,r)=>n+tokenCount(r.text),0));
  const ranges=[{from:6,to:9},{from:11,to:16},{from:32,to:36}];
  const grouped=paragraphsOf([{...section(short,short,short),pos:5,ranges}],true);
  assert.deepEqual(grouped.map(r=>r.ranges),[ranges.slice(0,2),ranges.slice(2)]);
  assert.deepEqual(grouped.map(r=>r.pos),[5,31]);
  assert.equal(paragraphsOf([{...section(short,short),ranges:[{from:2,to:3,block:true}]}],true).length,1);
  assert.equal(paragraphsOf(sections,false).length,10);
});

test('scan wrapper is isolated from the paper regardless of verdict or title wrapping',()=>{
  const line=(text,y,size=10)=>({text,x:40,y,size});
  const version=line('Version 2026-01-01-base',812);
  const footer=[version,line('FAQs',774,14),line('What is GPTZero?',730),line('Report help text.',708)];
  const first=[version,line('AI Report',770,14),line('AI Generated',700,24),line('AI Probability',640,14),
    line('100%',600,24),line('Plagiarism',640,14),line('See gptzero.me for details.',558,9),
    line('A long report title',505,14),line('- 12/20/2026',485,14),
    line('Author and affiliation',460),line('Abstract—We selected the',415),line('first site.',399),
    line('Keywords—water,',377),line('soil.',361),
    line('I.',320),line('INTRODUCTION',304),line('Our introduction.',270),line('II.',50)];
  const second=[line('REVIEW OF RELATED LITERATURE',780),line('We compared the sites.',748),line('III. METHODS',716),
    line('A.',684),line('Experimental design',668),line('Each site was measured.',636),line('IV. CONCLUSION',604),
    line('The two sites differed.',572),line('High Human Impact High AI Impact',540)];
  const pages=[first,second,[],footer,[line('More help.',780)]];
  const original=structuredClone(pages);
  const scan=scanManuscript(pages);
  assert.deepEqual(pages,original);
  const rows=pdfSections(scan,undefined,true);
  assert.deepEqual(rows.map(s=>[s.kind,s.page,s.text]),[
    ['abstract',1,'We selected the first site.'],['introduction',1,'Our introduction.'],
    ['body',2,'We compared the sites.'],['body',2,'Each site was measured.'],['conclusion',2,'The two sites differed.']
  ]);
  first[2].text='Human Generated';
  first[4].text='0%';
  assert.deepEqual(scanManuscript(pages),scan);
  assert.equal(scanManuscript([first,second]),null);
  assert.equal(scanManuscript([first.filter(l=>l.size!==14||l.y>510),second,footer]),null);
  assert.equal(scanManuscript([second,footer]),undefined);
  assert.equal(scanManuscript([[version,line('Research on AI Probability',760),line('GPTZero',730)]]),undefined);
});

test('appendices can precede or follow references, with exclusions and source pages preserved',()=>{
  const page=(...texts)=>texts.map((text,i)=>({x:40,y:748-25*i,text,size:10}));
  const pages=[
    page('Conclusion','Appendix A describes the follow-up.','APPENDIX A.','First observation.',
      'Acknowledgments','Hidden thanks.','REFERENCES','Table 1. Excluded material'),
    page('Introduction: a cited title.','Appendix B is discussed here.','References continued.'),
    page('VI. APPENDICES','APPENDIX B — Follow-up','Second observation.','Table 2. Details','More observations.'),
    page('APPENDIX 12','Final observation.','Bibliography','Hidden source.')
  ];
  for(const report of [true,false]){
    const rows=pdfSections(pages,undefined,report);
    assert.deepEqual(rows.map(r=>[r.title,r.kind,r.page,r.text]),[
      ['Conclusion','conclusion',1,'Appendix A describes the follow-up.'],
      ['Appendix A','body',1,'First observation.'],
      ['Appendix B — Follow-up','body',3,'Second observation.\nTable 2. Details\nMore observations.'],
      ['Appendix 12','body',4,'Final observation.']
    ]);
    assert.deepEqual(rows[2].paragraphPages,[3,3,3]);
    assert.equal(rows[2].blockParagraphs[1],true);
  }
});

test('a full paper carries table locations separately from the original passage readings',()=>{
  const section={kind:'body',pos:0,title:'Results',text:'Opening.\nA table\nEnding.',ranges:[]};
  for(const source of [{...section,blockParagraphs:[false,true,false]},
      {...section,ranges:[{},{block:true},{}]}]){
    const {inputs,parts}=reviewUnits([source],false,false);
    assert.deepEqual(inputs,[{kind:'body',text:section.text}]);
    assert.deepEqual(parts,[{...inputs[0],blocks:[false,true,false]}]);
    assert.equal(reviewUnits([source],true,false).parts[0].blocks,undefined);
  }
  assert.equal(reviewUnits([{...section,ranges:[{block:true}]}],false,false).parts[0].blocks,undefined);
});

test('technical review is advisory, honours exclusions and only holds low summaries',async()=>{
  const section={kind:'body',pos:0,ranges:[],text:sample.repeat(5)};
  const row={words:540,comparison:{match:null},enhanced:true};
  const controller=new AbortController();
  controller.abort();
  const check=(patch,unit=section)=>checkTechnical(unit,{...row,...patch},controller.signal);
  for(const patch of [{enhanced:false},{words:349},{words:20001},{extra:{conflict:true}},
    {comparison:{match:'ambiguous'}},{comparison:{match:'edited'}}])assert.equal(await check(patch),undefined);
  assert.equal(await check({},{...section,kind:'abstract'}),undefined);
  assert.equal(await check({},{...section,paragraph:1}),undefined);
  await assert.rejects(check({}),{name:'AbortError'});
  assert.equal(reviewedBand(39,[row],undefined,false,true).headline,'Uncertain');
  assert.equal(reviewedBand(39,[row]).headline,'Low AI signal');
  for(const score of [40,75])assert.deepEqual(reviewedBand(score,[row],undefined,false,true),reviewedBand(score,[row]));
  const note=technicalSummary({page:2,first:3,last:4,words:409,points:81.52});
  assert.match(note,/Page 2 .*Paragraphs 3–4 .*409 words .*81.5\/100/);
});

test('PDF research gap and theory sections are scored separately from the introduction',()=>{
  const page=['I. Introduction','Opening.', 'II. Related Work and Research Gap','Prior studies.',
    'III. Theoretical Background','Related work and research gaps are discussed here.','IV. Methodology','Procedure.']
    .map((text,i)=>({text,y:750-i*12,x:35,size:10}));
  assert.deepEqual(pdfSections([page]).map(s=>[s.kind,s.text]),[
    ['introduction','Opening.'],['body','Prior studies.'],
    ['body','Related work and research gaps are discussed here.'],['body','Procedure.']
  ]);
});

test('interleaved IEEE columns read down then across between full-width blocks',()=>{
  const item=(str,x,y,width=230)=>({str,transform:[1,0,0,1,x,y],width,height:10,hasEOL:false});
  const run=y=>[0,1,2].flatMap(i=>[item('Left '+i,40,y-i*12),item('Right '+i,284,y-i*12)]);
  const inputs=[item('Paper heading',40,780,474),...run(740),item('Across both columns',40,650,474),...run(620)];
  const column=['Left 0','Left 1','Left 2','Right 0','Right 1','Right 2'];
  assert.deepEqual(linesOf(inputs).map(l=>l.text),['Paper heading',...column,'Across both columns',...column]);
  const ordered=[...run(700)].sort((a,b)=>a.transform[4]-b.transform[4]);
  assert.deepEqual(linesOf(ordered).map(l=>l.text),column);
});

test('PDF cleanup includes tables and equations, keeps cross-references, inline math and list prose',()=>{
  const l=(text,y,size=10,x=40)=>({text,y,size,x});
  const excluded=emptyExclusions();
  const sections=pdfSections([[
    l('Abstract—We measured flow at three sites.',770),l('Index Terms—water, sediment,',756),l('streams, flow',744),
    l('I. Introduction',715),l('Table I shows the results for the two sites.',695),
    l('TABLE I',675,8),l('SITE MEASUREMENTS',666,8),l('River',653,8),l('East',653,8,180),
    l('First row 12 19',643,8),l('Second row 11 10',633,8),
    l('Fig. 1 shows how the response varied.',612),l('Measured rate',590,6),l('Time',578,6),
    l('Fig. 1. Estimated response',555,8),l('over time.',546,8),
    l('II. Methods',518),l('A. Sample Processing',500),l('We set n = 8 for all sites and used Eq. (1)',485),
    l('to compute the sample mean.',473),l('z = x',450,10,130),l('+ y',450,10,165),l('(1)',450,10,230),
    l('• We retained a sample from each site.',431),l('1) We marked the remaining sites.',418),
    l('2) We tracked the samples.',405),l('References',380),l('Excluded citation.',368)
  ]],excluded);
  assert.deepEqual(sections.map(s=>s.text),[
    'We measured flow at three sites.',
    'Table I shows the results for the two sites.\nTABLE I SITE MEASUREMENTS River East First row 12 19 Second row 11 10\nFig. 1 shows how the response varied.',
    'We set n = 8 for all sites and used Eq. (1) to compute the sample mean.\nz = x + y (1)\nWe retained a sample from each site.\nWe marked the remaining sites.\nWe tracked the samples.'
  ]);
  assert.deepEqual(excluded,{tables:0,figures:8,equations:0,keywords:6,subheadings:3});
  assert.deepEqual(sections[2].paragraphPages,[1,1,1,1,1]);
});

test('unpunctuated keywords and captions do not consume the next sentence or list',()=>{
  const lines=['Keywords: soil, rainfall','We recorded the first reading at noon.',
    'Fig. 2. Distribution of the observations','• We kept a second reading for comparison.']
    .map((text,i)=>({text,x:35,y:740-12*i,size:10}));
  assert.equal(pdfSections([lines])[0].text,'We recorded the first reading at noon.\nWe kept a second reading for comparison.');
});

test('PDF lines, continued paragraphs, repeated headers and bibliography',()=>{
  const line=(text,y=750)=>({text,y,x:35,size:10});
  const item=(str,x,width)=>({str,transform:[1,0,0,1,x,500],width,height:10,hasEOL:false});
  assert.equal(linesOf([item('mea',0,16),item('sured',16,23),item('data',42,20)])[0].text,'measured data');
  const rows=pdfSections([
    [line('Running title'),line('A short title'),line('Abstract—The mea-',700),line('surement began',688)],
    [line('Running title'),line('in March.',740),line('Next paragraph.',700),line('II. Conclusions',664),
      line('End.',650),line('References',630),line('Excluded.',614)],
    [line('More references')],
  ]);
  assert.deepEqual(rows.map(x=>[x.kind,x.text]),[['abstract','The measurement began in March.\nNext paragraph.'],['conclusion','End.']]);
  assert.deepEqual(paragraphsOf(rows).map(p=>[p.page,p.paragraph]),[[1,1],[2,2],[2,1]]);
  assert.deepEqual(paragraphsOf([{...rows[0],pos:2,ranges:[{from:5,to:25},{from:27,to:32}]}]).map(p=>p.pos),[2,26]);
});

test('PDF and paragraph review stay local, separate from the editor and out of CSV text', {timeout:160000},async t=>{
  const app=express();
  app.use('/editor',express.static(process.env.DEEP_DIR??'dist-desktop'));
  const server=app.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.closeAllConnections();server.close()});
  const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome'});
  t.after(()=>browser.close());
  const context=await browser.newContext({viewport:{width:1460,height:980}});
  const page=await context.newPage();
  const errors=[],requests=[];
  page.setDefaultTimeout(25000);
  page.on('pageerror',e=>errors.push(e.message));
  context.on('request',r=>requests.push(r.url()));
  await page.route('https://**/*',r=>r.abort());
  const button=name=>page.getByRole('button',{name,exact:true});
  const panel=page.getByRole('region',{name:'Research AI Check'});
  const editor=page.locator('.paper-prose');
  const url='http://127.0.0.1:'+server.address().port+'/editor/?template=blank';
  const source=await browser.newPage();
  await source.setContent('<body><h2>Abstract</h2><p>'+sample+'</p><p>'+sample+'</p><p>Keywords: field, river</p><h2>References</h2><p>Removed bibliography</p></body>');
  const bytes=await source.pdf({format:'A4',margin:{top:'1cm',bottom:'1cm',left:'2cm',right:'2cm'}});
  await source.setContent('<div style="height:300px;background:black"></div>');
  const empty=await source.pdf({printBackground:true});
  await source.close();
  await page.goto(url);
  // Fixed synthetic inputs exercise disagreement and the pattern filter.
  // These are functional fixtures, not evidence of detection accuracy.
  const weak='In recent years research has focused on the use of statistical approaches to the prediction of temperature. '.repeat(7);
  const rewritten='The results show that the rate of change was significantly higher than that of the control group. '.repeat(7);
  await editor.evaluate((el,[a,b])=>el.editor.commands.setContent('<h2>Introduction</h2><p>'+a+'</p><p>'+b+'</p><p>Too short.</p>'),[weak,rewritten]);
  const doc=()=>editor.evaluate(el=>el.editor.getJSON());
  const before=await doc();
  await button('AI Check').click();
  await panel.getByText('English v2 · On device').waitFor();
  await editor.evaluate((el,text)=>el.editor.commands.setContent('<h2>Introduction</h2><p>'+text+'</p><p>Second paragraph.</p><h2>Methods</h2><p>Other section.</p>'),sample);
  await button('Check paper').click();
  await panel.getByText('Passage heatmap').waitFor();
  const impact=panel.getByRole('region',{name:'Sentence impact'});
  const checked=await doc();
  await button('Show sentence highlights').click();
  const article=impact.getByRole('article');
  await article.waitFor();
  const marked=article.locator('span[role=button]').first();
  await marked.click();
  await impact.getByText(/local signal · With .* · Without/).waitFor();
  await button('Test highlighted sentence').click();
  assert.equal(await impact.getByLabel('Trial sentence',{exact:true}).inputValue(),await marked.textContent());
  await button('Close test').click();
  await button('Show colors in paper').click();
  const annotation=editor.locator('.research-impact').first();
  await annotation.waitFor();
  assert.equal(await annotation.evaluate(el=>getComputedStyle(el).backgroundColor),await marked.evaluate(el=>getComputedStyle(el).backgroundColor));
  assert.deepEqual(await doc(),checked);
  const [highlightPdf]=await Promise.all([page.waitForEvent('download'),button('Export highlighted PDF').click()]);
  const {getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task=getDocument({data:new Uint8Array(readFileSync(await highlightPdf.path())),verbosity:0});
  const document=await task.promise;
  const firstPage=await document.getPage(1);
  const printed=(await firstPage.getTextContent()).items.map(s=>s.str).join(' ').replace(/\s+/g,' ');
  assert.match(printed,/Sentence highlights.*rainfall.*Lowers signal.*Raises signal/);
  await task.destroy();
  await button('Hide sentence highlights').click();
  await annotation.waitFor({state:'detached'});
  assert.deepEqual(await doc(),checked);
  const tile=panel.getByRole('button',{name:/^1 · Introduction ·/});
  await button('Test a paragraph').click();
  const paragraphDraft=panel.getByLabel('Trial paragraph',{exact:true});
  const paragraphPicker=panel.getByLabel('Paragraph to test');
  await paragraphPicker.selectOption('1');
  assert.equal(await paragraphDraft.inputValue(),'Second paragraph.');
  await paragraphDraft.fill('Our second paragraph.');
  await button('Check my edit').click();
  await panel.getByText(/separate comparison needs.*Full passage/s).waitFor();
  await paragraphPicker.selectOption('0');
  assert.equal(await paragraphDraft.inputValue(),sample.trim());
  await paragraphPicker.selectOption('1');
  assert.equal(await paragraphDraft.inputValue(),'Our second paragraph.');
  await button('Reset paragraph').click();
  assert.equal(await paragraphDraft.inputValue(),'Second paragraph.');
  await button('Close test').click();
  await tile.click();
  assert.equal(await tile.getAttribute('aria-pressed'),'true');
  await button('Clear passage highlight').click();
  await button('Jump to Introduction').click();
  const focus=editor.locator('.research-focus');
  await focus.nth(1).waitFor();
  assert.deepEqual((await focus.allTextContents()).map(t=>t.trim()),[sample.trim(),'Second paragraph.']);
  await button('Jump to Methods').click();
  await editor.locator('.research-focus').filter({hasText:'Other section.'}).waitFor();
  assert.equal(await focus.count(),1);
  await button('Clear passage highlight').click();
  await focus.first().waitFor({state:'detached'});
  await editor.locator('.writing-suggestion').first().waitFor();
  await editor.evaluate((el,[a,b])=>el.editor.commands.setContent('<h2>Introduction</h2><p>'+a+'</p><p>'+b+'</p>'),[weak,rewritten]);
  const mixedDoc=await doc();
  await button('Check paper').click();
  await button('Test a paragraph').click();
  await paragraphPicker.selectOption('1');
  await button('Try suggested edits').click();
  assert.match(await paragraphDraft.inputValue(),/estimate with units/);
  assert.ok(await button('Check my edit').isDisabled());
  await paragraphDraft.fill(rewritten.replace('significantly higher','higher'));
  await button('Check my edit').click();
  await panel.getByText(/Paragraph 2 alone · .* → .*Full passage · .* → /s).waitFor();
  await button('Test without this paragraph').click();
  await panel.getByText(/Without paragraph 2 · Full passage/).waitFor();
  await button('Close test').click();
  assert.deepEqual(await doc(),mixedDoc);
  await button('Highlight sections').click();
  const localMarks=editor.locator('[title*="AI signal ·"]');
  await localMarks.nth(1).waitFor();
  assert.equal(await localMarks.count(),2);
  await panel.getByLabel('Stricter flags').check();
  await editor.locator('.research-uncertain').first().waitFor();
  assert.equal(await editor.locator('.research-higher').count(),1);
  assert.deepEqual(await doc(),mixedDoc);
  await panel.getByLabel('Stricter flags').uncheck();
  await button('Highlight sections').click();
  await editor.evaluate((el,json)=>el.editor.commands.setContent(json),before);
  await button('Paragraphs').click();
  await button('Check paper').click();
  await panel.getByText('Paper results').waitFor();
  await panel.getByText(/of 2 paragraphs flagged/).waitFor();
  assert.equal(await panel.getByRole('button',{name:/Jump to Introduction/}).count(),3);
  await button('Highlight paragraphs').click();
  await editor.locator('.research-higher').first().waitFor();
  const effect=panel.locator('details').filter({hasText:'Significance alone'}).last();
  await effect.getByRole('button',{name:'Show in paper'}).first().click();
  assert.equal(await editor.locator('.research-edit').innerText(),'significantly higher');
  await button('Clear passage highlight').click();
  assert.deepEqual(await doc(),before);
  const score=await panel.getByRole('status').locator('strong').first().innerText();
  await effect.getByRole('button',{name:'Test sentence 1',exact:true}).click();
  const trial=panel.getByLabel('Trial sentence');
  assert.match(await trial.inputValue(),/estimate with units/);
  assert.equal(await button('Check my edit').isDisabled(),true);
  assert.equal(await button('Apply changes').isDisabled(),true);
  await trial.fill('This incomplete draft will be replaced.');
  await page.waitForTimeout(400);
  await trial.fill('The two groups differed in the rate of change.');
  await page.waitForTimeout(700);
  assert.equal(await panel.getByText(/With your edit · Full passage/).count(),0);
  await panel.getByText(/With your edit · Full passage .* → /).waitFor();
  await button('Test without this sentence').click();
  await panel.getByText(/Without sentence 1 · Full passage .* → /).waitFor();
  await button('Close test').click();
  assert.deepEqual(await doc(),before);
  assert.equal(await panel.getByRole('status').locator('strong').first().innerText(),score);
  await panel.getByLabel('Stricter flags').check();
  await panel.getByText(/1 of 2 paragraphs flagged/).waitFor();
  await editor.locator('.research-uncertain').first().waitFor();
  assert.equal(await panel.getByRole('status').locator('strong').first().innerText(),score);
  await panel.getByLabel('Compare writing patterns').selectOption('rewritten');
  assert.equal(await panel.getByRole('button',{name:/Jump to Introduction/}).count(),1);
  await panel.getByText('Showing 1 of 3.',{exact:false}).waitFor();
  const complete=await checkReport(page,'Standard');
  assert.match(complete,/Writing tip/);
  assert.doesNotMatch(complete,/significantly higher/i);
  const share=(100*tokenCount(rewritten)/(tokenCount(weak)+tokenCount(rewritten))).toFixed(1);
  assert.ok(complete.includes('Paraphrased AI style '+share+'%'));
  await panel.getByText('Score breakdown').click();
  assert.ok((await panel.getByRole('status').innerText()).includes(share+'%'));
  const [scores]=await Promise.all([page.waitForEvent('download'),button('Export scores (.csv)').click()]);
  const exportedScores=Papa.parse(readFileSync(await scores.path(),'utf8'),{header:true}).data;
  assert.equal(exportedScores[0]['Passage score range'],'Uncertain · Raw score 75 to 100');
  assert.match(complete,/Uncertain .*Raw score 75 to 100/);
  assert.equal(exportedScores[0]['Checked words matching rewritten AI drafts (%)'],share);
  const interpretation='Likely rewritten AI-generated style';
  assert.equal(exportedScores[1]['Passage interpretation at 75 or higher'],interpretation);
  assert.ok(complete.includes(interpretation));
  await panel.getByText('Why this score?',{exact:true}).click();
  assert.ok((await panel.innerText()).includes(interpretation));
  assert.ok(+exportedScores[1]['Draft comparison (0-100)']>=75);
  assert.ok(complete.includes('Draft comparison '+exportedScores[1]['Draft comparison (0-100)']));
  assert.ok(+exportedScores[1]['Joint draft score (0-100)']>=75);
  assert.ok(complete.includes('Joint draft score '+exportedScores[1]['Joint draft score (0-100)']));
  assert.ok(complete.includes('Standard '+exportedScores[1]['Standard before comparison']));
  assert.match(complete,/Editor paper.*Stricter flags on/);
  assert.match(complete,/Passage 01.*Higher to uncertain.*Passage 02.*Rewritten AI drafts.*Passage 03.*Skipped/);
  assert.doesNotMatch(complete,/prediction of temperature|control group|Too short\./i);
  assert.equal(await panel.getByLabel('PDF to check').count(),0);
  const home=await page.context().newPage();
  home.setDefaultTimeout(10000);
  home.on('pageerror',e=>errors.push(e.message));
  await home.goto(url.split('?')[0]);
  const pdfButton=name=>home.getByRole('button',{name,exact:true});
  const pdfPanel=home.getByRole('region',{name:'Research AI Check'});
  await pdfButton('AI Check').click();
  await pdfButton('Choose PDF').waitFor();
  await pdfPanel.getByText('Drop a PDF here').waitFor();
  await pdfPanel.getByText(/English v2 · On device/).waitFor();
  assert.equal(await pdfButton('Check paper').count(),0);
  const benchmark=pdfPanel.locator('details').filter({hasText:'High flags with default settings'}).last();
  await benchmark.locator('summary').first().click();
  const rates=JSON.parse(readFileSync('docs/research/passage-benchmark.json')).groups;
  for(const [key,row] of Object.entries(rates))
    await benchmark.getByText((100*row.flagged/row.tested).toFixed(key==='human'?3:2)+'%',{exact:true}).waitFor();
  await benchmark.locator('summary').first().click();
  const upload=buffer=>pdfPanel.getByLabel('PDF to check').setInputFiles({name:'confidential.pdf',mimeType:'application/pdf',buffer});
  await upload(Buffer.from('This is not a PDF'));
  await pdfPanel.getByText(/valid PDF/).waitFor();
  await upload(empty);
  await pdfPanel.getByText(/Run OCR/).waitFor();
  await page.context().setOffline(true);
  const start=requests.length;
  await upload(bytes);
  await pdfButton('Check PDF').waitFor();
  await pdfPanel.getByText(/3 in keywords/).waitFor();
  await pdfPanel.getByText('Preview extracted text').click();
  assert.ok(!(await pdfPanel.innerText()).includes('Removed bibliography'));
  await pdfButton('Paragraphs').click();
  await pdfButton('Check PDF').click();
  await pdfPanel.getByText('PDF results').waitFor();
  await pdfButton('Test a paragraph').last().click();
  const pdfTrial=pdfPanel.getByLabel('Trial paragraph',{exact:true});
  assert.equal(await pdfTrial.inputValue(),sample.trim());
  await pdfTrial.fill(sample.trim().replaceAll('rainfall','snowfall'));
  await pdfButton('Check my edit').click();
  await pdfPanel.getByText(/Paragraph 2 · .* → /).waitFor();
  await pdfButton('Close test').click();
  assert.equal(await pdfPanel.getByText('Read PDF paragraph').count(),2);
  assert.equal(await pdfPanel.getByRole('button',{name:/Jump to|Highlight|Check selection/}).count(),0);
  assert.equal(await pdfPanel.getByText('Writing patterns · Experimental').count(),2);

  await pdfPanel.getByLabel('Stricter flags').check();
  const [download]=await Promise.all([home.waitForEvent('download'),pdfButton('Export scores (.csv)').click()]);
  const csv=readFileSync(await download.path(),'utf8');
  const result=Papa.parse(csv,{header:true});
  assert.deepEqual(result.errors,[]);
  assert.equal(result.data[0]['PDF words filtered from keywords'],'3');
  assert.deepEqual(result.data.map(x=>[x.Scope,x.Unit,x.Paragraph,x['Stricter flags']]),
    [['PDF','Paragraph','1','Yes'],['PDF','Paragraph','2','Yes']]);
  assert.doesNotMatch(csv,/confidential|rainfall|nearby field|bibliography/i);
  const privateReport=await checkReport(home,'Standard');
  assert.match(privateReport,/3 in keywords/);
  assert.match(privateReport,/Imported PDF.*Passage 01.*Page 1.*Passage 02/);
  assert.doesNotMatch(privateReport,/confidential|rainfall|nearby field|bibliography/i);
  await pdfPanel.getByLabel('Include headings and excerpts in PDF').check();
  const detailed=await checkReport(home,'Standard');
  assert.match(detailed,/Heading Abstract.*rainfall.*nearby field/);
  assert.doesNotMatch(detailed,/confidential|Removed bibliography/i);
  assert.deepEqual(await doc(),before);
  await editor.evaluate(el=>el.editor.commands.setContent('<p>Fresh content</p>'));
  await pdfPanel.getByText('PDF results').waitFor();
  await pdfButton('Test a paragraph').last().click();
  await pdfTrial.fill(sample.trim().replaceAll('rainfall','snowfall'));
  await pdfButton('Apply changes').click();
  await pdfPanel.getByText(/Changes applied to the extracted copy/).waitFor();
  assert.equal(await pdfPanel.getByText('PDF results').count(),0);
  const preview=pdfPanel.locator('details').filter({hasText:'Preview extracted text'}).first();
  assert.match(await preview.textContent(),/snowfall/);
  await pdfButton('Undo last edit').click();
  assert.doesNotMatch(await preview.textContent(),/snowfall/);
  await pdfButton('Remove PDF').click();
  await pdfButton('Choose PDF').waitFor();
  assert.ok(!(await pdfPanel.innerText()).includes('confidential'));
  assert.equal(await pdfPanel.getByText('PDF results').count(),0);
  const enhanced=pdfPanel.getByLabel('Enhanced draft check',{exact:true});
  await enhanced.uncheck();
  await pdfButton('Back to projects').click();
  await pdfButton('AI Check').evaluate((el,data)=>{
    const dt=new DataTransfer();
    dt.items.add(new File([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],'drop.pdf',{type:'application/pdf'}));
    el.dispatchEvent(new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true}));
  },bytes.toString('base64'));
  await pdfPanel.getByText('drop.pdf',{exact:true}).waitFor();
  assert.equal(await enhanced.isChecked(),false);
  await enhanced.check();
  const history=pdfPanel.locator('details').filter({hasText:'Check history ('});
  const historyButton=name=>history.getByRole('button',{name,exact:true});
  await pdfPanel.getByText('Check history (1)').click();
  const bookmark=pressed=>history.getByRole('button',{name:'Bookmark report',pressed});
  await bookmark(false).click();
  await bookmark(true).click();
  await bookmark(false).click();
  await bookmark(true).waitFor();
  await pdfButton('Paragraphs').click();
  await home.clock.install();
  await pdfButton('Check PDF').click();
  await pdfPanel.getByText('Check history (2)').waitFor();
  await home.getByLabel('Compare reports').selectOption({index:1});
  await home.getByText('Baseline → displayed report').waitFor();
  await home.clock.fastForward(59*60*1000);
  assert.equal(await bookmark(false).count(),1);
  await home.clock.fastForward(61*1000);
  await pdfPanel.getByText('Check history (1)').waitFor();
  await bookmark(true).click();
  await bookmark(false).waitFor();
  await home.clock.fastForward(59*60*1000);
  await bookmark(false).click();
  await bookmark(true).waitFor();
  await historyButton('Delete').click();
  await historyButton('Click again').click();
  await history.waitFor({state:'detached'});
  await home.close();
  await editor.evaluate((el,text)=>el.editor.commands.setContent('<h2>Introduction</h2><p>'+text+'</p><p>'+text+'</p>'),short);
  await button('Check paper').click();
  await button('Jump to Introduction · ¶1–2').waitFor();
  await panel.getByText('These paragraphs share one score.').waitFor();
  await panel.getByText(/80 of 80 words checked/).waitFor();
  await button('Highlight passages').click();
  await editor.locator('[class*="research-"]').nth(1).waitFor();
  const [grouped]=await Promise.all([page.waitForEvent('download'),button('Export scores (.csv)').click()]);
  const exported=Papa.parse(readFileSync(await grouped.path(),'utf8'),{header:true}).data;
  assert.deepEqual(exported.map(r=>[r.Unit,r.Paragraph,r['Last paragraph'],r['Checked words']]),[['Paragraph group','1','2','80']]);
  assert.ok(['lower','uncertain','higher'].includes(exported[0]['Score band']));
  const groupReport=await checkReport(page,'Standard');
  assert.match(groupReport,/Paragraphs 1-2.*80 words/);
  assert.doesNotMatch(groupReport,/nearby river/);
  await panel.getByLabel('Combine adjacent short paragraphs').uncheck();
  assert.equal(await editor.locator('[class*="research-"]').count(),0);
  await button('Check paper').click();
  await panel.getByText(/No eligible paragraphs/).waitFor();
  assert.equal(await panel.getByText('Skipped',{exact:true}).count(),2);
  const skipped=await checkReport(page,'Standard');
  assert.match(skipped,/No eligible prose.*Passage 01.*Passage 02/);
  assert.doesNotMatch(skipped,/NaN|Infinity/);
  await button('Sections').click();
  await editor.evaluate((el,text)=>el.editor.commands.setContent(
    ['Introduction','Methods','Results'].map((title,i)=>'<h2>'+title+'</h2><p>'+text.replaceAll('river',['river','stream','canal'][i])+'</p>').join('')
  ),sample);
  await button('Check paper').click();
  await panel.getByText('Score breakdown').click();
  await panel.getByText('Base paper score · 75%').waitFor();
  const overall=await panel.getByRole('status').locator('strong').first().innerText();
  const [paperDownload]=await Promise.all([page.waitForEvent('download'),button('Export scores (.csv)').click()]);
  const paperCsv=readFileSync(await paperDownload.path(),'utf8');
  const paperRows=Papa.parse(paperCsv,{header:true}).data;
  assert.equal(paperRows.length,3);
  assert.ok(paperRows.every(r=>r['Overall signal (0-100)']===overall&&r['Sections in whole-paper check']==='3'));
  assert.equal(paperRows[0]['Whole-paper weight (%)'],'75');
  const paperPdf=await checkReport(page,'Standard');
  assert.equal(await panel.getByText('Paper overall',{exact:true}).count(),0);
  assert.equal(await button('Test a paragraph').count(),3);
  assert.equal(paperPdf.split('Paper context').length-1,3);
  assert.ok(paperPdf.includes('Alone and Signal refer to the passage'));
  assert.ok(paperPdf.includes('Base paper score '+paperRows[0]['Whole-paper signal (0-100)']));
  assert.ok(paperPdf.includes('Passage average '+paperRows[0]['Passage average (0-100)']));
  assert.doesNotMatch(paperCsv+paperPdf,/rainfall|nearby field|canal/i);
  await panel.getByText('Check one section').click();
  await panel.getByLabel('Section to check').selectOption('1');
  await button('Check section').click();
  await panel.getByText('Section results').waitFor();
  await button('Jump to Methods').waitFor();
  assert.equal(await button('Jump to Introduction').count(),0);
  assert.equal(await panel.getByText('Paper overall').count(),0);
  const unedited=await doc();
  await button('Test a paragraph').first().click();
  const original=await paragraphDraft.inputValue();
  await paragraphDraft.fill('Revised trial. '+original);
  await panel.getByText(/Paragraph 1 · .* → /).waitFor();
  assert.deepEqual(await doc(),unedited);
  await button('Apply changes').click();
  await panel.getByText(/Changes applied to your paper/).waitFor();
  assert.equal((await editor.innerText()).split('Revised trial.').length,2);
  await editor.evaluate(el=>el.editor.commands.undo());
  assert.deepEqual(await doc(),unedited);
  await button('Check paper').click();
  await panel.getByText('Paper results').waitFor();
  await button('Test a sentence').first().click();
  await trial.fill('Only this one sentence was changed by the trial editor.');
  await button('Apply changes').click();
  await panel.getByText(/Changes applied to your paper/).waitFor();
  assert.equal((await editor.innerText()).split('Only this one sentence').length,2);
  await editor.evaluate(el=>el.editor.commands.undo());
  assert.deepEqual(await doc(),unedited);
  assert.equal(await button('Import PDF').count(),0);
  await button('Outline & Check').click();
  await button('AI Check').click();
  await button('Check paper').waitFor();
  assert.equal(await button('Remove PDF').count(),0);
  // A high number can be held for review. Compare identical scans to ensure
  // that a settings change alone cannot look like an improvement.
  await editor.evaluate((el,text)=>el.editor.commands.setContent('<h2>Introduction</h2><p>'+text+'</p>'),weak);
  await button('Check paper').click();
  const status=panel.getByRole('status');
  await status.getByText('High AI signal',{exact:true}).waitFor();
  const highScore=await status.locator('strong').first().innerText();
  await button('Check paper').click();
  await status.getByText('High AI signal',{exact:true}).waitFor();
  await panel.getByLabel('Compare reports').selectOption({index:1});
  await panel.getByText('Higher signal 1 → 1 · Uncertain 0 → 0').waitFor();
  await panel.getByLabel('Stricter flags').check();
  await status.getByText('Uncertain',{exact:true}).waitFor();
  await panel.getByText('Higher signal 0 → 0 · Uncertain 1 → 1').waitFor();
  assert.equal(await status.locator('strong').first().innerText(),highScore);
  assert.doesNotMatch(await status.innerText(),/High AI signal/);
  await button('Show sentence highlights').click();
  const [heldPdf]=await Promise.all([page.waitForEvent('download'),button('Export highlighted PDF').click()]);
  const heldTask=getDocument({data:new Uint8Array(readFileSync(await heldPdf.path())),verbosity:0});
  const heldPage=await (await heldTask.promise).getPage(1);
  const heading=(await heldPage.getTextContent()).items.map(x=>x.str).join(' ').replace(/\s+/g,' ');
  assert.match(heading,/Standard overall .*Uncertain .*Raw score 75 to 100/);
  await heldTask.destroy();
  // Complete a fresh check, compare with an unsaved draft, then verify the
  // on-screen examples and score-only exports without adding the pasted text.
  const paragraphs=fixture();
  await editor.evaluate((el,lines)=>el.editor.commands.setContent(lines.map(t=>'<p>'+t+'</p>').join('')),paragraphs);
  await panel.getByLabel('Enhanced draft check').check();
  await button('Check paper').click();
  const reviewCue=panel.getByRole('region',{name:'Rewrite review'});
  await reviewCue.getByText('Review possible rewriting').waitFor();
  await status.getByText('Uncertain',{exact:true}).waitFor();
  assert.match(await status.innerText(),/0 of 1 section flagged/);
  const numeric=await status.locator('strong').first().innerText();
  assert.ok(Number(numeric)<40);
  await reviewCue.getByText('Show opening in paper').nth(1).click();
  await editor.locator('.research-edit').filter({hasText:'There was'}).waitFor();
  await reviewCue.getByText('Clear opening highlight').click();
  await button('Compare with an earlier draft').click();
  const pasted=panel.getByLabel('Earlier draft',{exact:true});
  await pasted.fill('Baselineonlymarker '+paragraphs.join('\n').replaceAll('dry','damp'));
  await button('Compare drafts').click();
  await panel.getByText(/shared terms appear in the same order/).waitFor();
  await panel.getByText('Compare wording in context').click();
  const comparison=panel.getByRole('region',{name:'Draft comparison'});
  assert.equal(await comparison.locator('details[open] mark').count(),6);
  await comparison.getByText('Compare matching passages').click();
  assert.equal(await comparison.getByText(/terms in the same order/).count(),3);
  assert.ok(await comparison.locator('details[open] mark').count()>=30);
  assert.equal(await status.locator('strong').first().innerText(),numeric);
  const [reviewDownload]=await Promise.all([page.waitForEvent('download'),button('Export scores (.csv)').click()]);
  const reviewCsv=readFileSync(await reviewDownload.path(),'utf8');
  const publicReport=await checkReport(page,'Standard');
  assert.match(reviewCsv,/Uncertain · Review possible rewriting/);
  assert.match(publicReport,/Review possible rewriting/);
  assert.doesNotMatch(reviewCsv+publicReport,/Baselineonlymarker|fieldaa|There was a short distance/i);
  const stored=await page.evaluate(()=>new Promise((resolve,reject)=>{
    const request=indexedDB.open('scholardraft_checks');
    request.onsuccess=()=>{
      const db=request.result;
      const records=db.transaction('reports').objectStore('reports').getAll();
      records.onsuccess=()=>{db.close();resolve(JSON.stringify(records.result))};
      records.onerror=()=>reject(records.error);
    };
    request.onerror=()=>reject(request.error);
  }));
  assert.match(stored,/"openings":5/);
  assert.doesNotMatch(stored,/Baselineonlymarker/i);
  await button('Close draft comparison').click();
  await button('Compare with an earlier draft').click();
  assert.equal(await pasted.inputValue(),'');
  // PDF copies can split every distinctive term with an invisible break.
  // Match clean words but show highlights at the original offsets.
  await pasted.fill([...paragraphs].reverse().join('\n').replaceAll('field','fi\u00adel\u200bd'));
  await button('Compare drafts').click();
  await comparison.getByText('Compare matching passages').click();
  assert.equal(await comparison.getByText('Compare wording in context').count(),0);
  assert.ok(await comparison.locator('details[open] mark').count()>=24);
  const firstMatch=comparison.locator('details[open] > div').first().locator('p');
  const baselineTerms=await firstMatch.nth(1).locator('mark').allTextContents();
  const currentTerms=await firstMatch.nth(2).locator('mark').allTextContents();
  assert.ok(baselineTerms.some(t=>t.includes('\u00ad')));
  assert.deepEqual(baselineTerms.map(t=>scoringText(t)),currentTerms);
  assert.equal(await status.locator('strong').first().innerText(),numeric);
  await button('Close draft comparison').click();
  // Paragraph boundaries can disappear in a PDF. The sentence review must
  // still jump to the original opening, even after a compact math variable.
  await editor.evaluate((el,t)=>el.editor.commands.setContent('<p>'+t+'</p>'),
    foldedFixture().replaceAll('after the rain','after the rain near $\\bar{d}$'));
  await button('Check paper').click();
  await reviewCue.getByText(/sentences use a similar opening/).waitFor();
  assert.equal(await reviewCue.locator('mark').count(),3);
  await reviewCue.getByText('Show opening in paper').last().click();
  await editor.locator('.research-edit').filter({hasText:'There was'}).waitFor();
  await reviewCue.getByText('Clear opening highlight').click();
  const [foldedDownload]=await Promise.all([page.waitForEvent('download'),button('Export scores (.csv)').click()]);
  assert.match(readFileSync(await foldedDownload.path(),'utf8'),/paragraph 1, sentence \d+/);
  await editor.evaluate((el,t)=>el.editor.commands.setContent('<p>'+t+'</p>'),revisedFixture());
  await button('Check paper').click();
  await reviewCue.getByText(/similar subject and verb pattern/).waitFor();
  await reviewCue.getByText('Show phrase in paper').nth(1).click();
  await editor.locator('.research-edit').filter({hasText:'there was'}).waitFor();
  await reviewCue.getByText('Clear phrase highlight').click();
  const phraseReport=await checkReport(page,'Standard');
  assert.match(phraseReport,/Phrase examples/);
  assert.doesNotMatch(phraseReport,/fieldaa|Nearby there was/);
  // Only measurement details survive this cut. No ordered wording or
  // passage match should be needed, and no baseline goes into the report.
  const sites='northern eastern southern western central coastal inland upland lowland hillside'.split(' ');
  const reading=i=>'The '+sites[i]+' station recorded '+(131+i)+'.72 millimetres of rain.';
  const condensed=paragraphs.map((line,i)=>line+' '+reading(i));
  const longerDraft=sites.map((_,i)=>sample.repeat(2)+reading(i)).join('\n');
  await editor.evaluate((el,lines)=>el.editor.commands.setContent(lines.map(t=>'<p>'+t+'</p>').join('')),condensed);
  await button('Check paper').click();
  await button('Compare with an earlier draft').click();
  const scoreBefore=await status.locator('strong').first().innerText();
  await pasted.fill('Privatebaseline '+longerDraft.replaceAll('station','sta\u00adtion'));
  await button('Compare drafts').click();
  await comparison.getByText('Compare numbers in context').click();
  assert.equal(await comparison.locator('details[open] mark').count(),12);
  for(const example of await comparison.locator('details[open] > div').all()){
    const values=await example.locator('mark').allTextContents();
    assert.deepEqual(values.slice(0,2).map(scoringText).sort(),values.slice(2).sort());
    assert.ok(values.some(v=>/^\d+\.72$/.test(v)));
  }
  assert.equal(await status.locator('strong').first().innerText(),scoreBefore);
  const [scoresOnly]=await Promise.all([page.waitForEvent('download'),button('Export scores (.csv)').click()]);
  assert.doesNotMatch(readFileSync(await scoresOnly.path(),'utf8'),/Privatebaseline|Compare numbers in context/);
  // The original draft has the same digits but incompatible units. The
  // first numeric comparison must not bypass the percentage safeguards.
  for(const suffix of [' percent',' per cent',' %',' percentage points']){
    await pasted.fill(longerDraft.replaceAll('.72','.72'+suffix));
    await button('Compare drafts').click();
    await comparison.getByText(/No consistent match/).waitFor();
    assert.equal(await comparison.locator('mark').count(),0);
  }
  await pasted.fill(longerDraft.replace(/\d+\.72/g,'100'));
  await button('Compare drafts').click();
  await comparison.getByText(/No consistent match/).waitFor();
  assert.equal(await comparison.locator('mark').count(),0);
  await button('Close draft comparison').click();
  // These labels occur twice each. Only four separated readings survive.
  // Check the fallback's mixed examples, offsets and pasted-text privacy.
  const methods=['fell to','came to','was now','was over'];
  const observations=sites.slice(0,4);
  const makeDraft=long=>sites.map((site,i)=>{
    const names=Array.from({length:6},(_,k)=>'field'+String.fromCharCode(97+i,97+k));
    const labels=(long?names:names.reverse()).map(t=>'At '+t+' we saw the level at '+t+'. ').join('');
    const filling=(long?'We measured the flow of water near the bridge on the way to the house. '.repeat(12):
      'They saw a river pass by a small town. '.repeat(6));
    const detail=i%3?'':'The '+observations[i/3]+' reading '+methods[i/3]+' '+(31+i)+'.72'+(long?'%':' per cent')+' along the '+site+' valley.';
    return labels+filling+detail;
  });
  const shorter=makeDraft(false),earlier=makeDraft(true).join('\n');
  await editor.evaluate((el,lines)=>el.editor.commands.setContent(lines.map(t=>'<p>'+t+'</p>').join('')),shorter);
  await button('Check paper').click();
  await button('Compare with an earlier draft').click();
  assert.match(await status.innerText(),/whole-paper check needs at least three eligible sections/);
  const unchangedScore=await status.locator('strong').first().innerText();
  await pasted.fill('Privatefieldmarker '+earlier.replaceAll('field','fi\u00adeld'));
  await button('Compare drafts').click();
  await comparison.getByText('Compare terms and numbers in context').click();
  assert.equal(await comparison.locator('details[open] mark').count(),8);
  assert.equal(await comparison.getByText(/· Wording$/).count(),2);
  assert.equal(await comparison.getByText(/· Number and wording/).count(),1);
  const draftMarks=await comparison.locator('details[open] mark').allTextContents();
  assert.ok(draftMarks.some(t=>t.includes('\u00ad')));
  assert.ok(draftMarks.some(t=>/^\d+\.72 per cent$/.test(t)));
  assert.ok(draftMarks.some(t=>/^\d+\.72%$/.test(t)));
  for(const example of await comparison.locator('details[open] > div').all()){
    const values=await example.locator('mark').allTextContents();
    assert.deepEqual(values.slice(0,values.length/2).map(scoringText).sort(),
      values.slice(values.length/2).map(t=>t.replace(' per cent','%')).sort());
  }
  assert.equal(await status.locator('strong').first().innerText(),unchangedScore);
  const [fieldScores]=await Promise.all([page.waitForEvent('download'),button('Export scores (.csv)').click()]);
  assert.doesNotMatch(readFileSync(await fieldScores.path(),'utf8'),/Privatefieldmarker|Compare terms and numbers/);
  await pasted.fill(earlier.replaceAll('%',''));
  assert.equal(await comparison.locator('mark').count(),0);
  await button('Compare drafts').click();
  await comparison.getByText(/No consistent match/).waitFor();
  await button('Close draft comparison').click();
  // Editing clears the report and makes the scan settings available again.
  await editor.evaluate(el=>el.editor.commands.insertContentAt(1,'Yesterday, '));
  await panel.getByLabel('Enhanced draft check').uncheck();
  await button('Check paper').click();
  await panel.getByText('Paper results').waitFor();
  assert.equal(await reviewCue.count(),0);
  assert.deepEqual(requests.slice(start).filter(url=>/^https?:/.test(url)),[]);
  assert.deepEqual(errors,[]);
});
