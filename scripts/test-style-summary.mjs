import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewedBand,styleSummary,isolatedSection} from '../src/research/styleSummary.ts';
import {paperMatchSummary} from '../src/research/scoreGuide.ts';

test('a comparison within one body keeps the section count separate',()=>{
  const base={sections:1,matches:2,regions:3};
  assert.match(paperMatchSummary(base),/one body.*2 of the three parts/);
  assert.match(paperMatchSummary({sections:4,matches:2}),/2 of 4 sections/);
});

const row=(match,words=100,signal='higher',value=75)=>({comparison:{match},words,signal,value});
test('only a solitary weakly supported short high in an otherwise low paper is held',()=>{
  const low={...row(null,410,'lower',12),enhanced:true};
  const hit={...row(null,180),enhanced:true,comparison:{match:null,support:false}};
  const paper={whole:12,score:20,sections:3};
  const check=(h=hit,l=low,p=paper)=>isolatedSection([low,h,l],p);
  assert.equal(check(),hit);
  assert.equal(hit.signal,'higher');
  assert.equal(hit.value,75);
  for(const patch of [{words:250},{words:179},{deep:45},{enhanced:false},{signal:'uncertain'},
    {comparison:{match:null,support:true}},{comparison:{match:'rewritten',support:false}}])
    assert.equal(check({...hit,...patch}),undefined);
  for(const patch of [{value:40},{comparison:{match:'direct'}}])assert.equal(check(hit,{...low,...patch}),undefined);
  for(const patch of [{score:40},{whole:40},{sections:4}])assert.equal(check(hit,low,{...paper,...patch}),undefined);
  assert.equal(check(hit,hit),undefined);
  assert.equal(isolatedSection([low,hit,low]),undefined);
});
test('interpret raw scores before rounding, including exactly 75',()=>{
  assert.equal(styleSummary(74.999,[row('rewritten')]).label,'');
  assert.equal(styleSummary(75,[row('rewritten')]).label,'Likely rewritten AI-generated style');
  assert.equal(styleSummary(80,[row('direct')]).label,'Likely AI-generated style');
});
test('separate matched words from unclassified high signals and paper-only flags',()=>{
  const general='Likely AI-generated or rewritten style';
  assert.deepEqual(styleSummary(75,[row(null),row('direct',300,'lower',38)]),{label:general,unclassifiedShare:25});
  assert.deepEqual(styleSummary(75,[row(null,100,'lower',38)],{score:75,whole:90}),{label:general,unclassifiedShare:0});
  assert.deepEqual(styleSummary(75,[{...row(null),supplemental:true}]),{label:general,unclassifiedShare:0});
  assert.equal(styleSummary(75,[row('direct'),row('rewritten')]).label,general);
});
test('strict demotions, editing and conflicting evidence stay distinct',()=>{
  assert.equal(styleSummary(75,[row('direct',100,'uncertain')]).label,'Uncertain · Limited support for the high score');
  assert.equal(styleSummary(75,[row('ambiguous')]).label,'High signal · Style uncertain');
  assert.equal(styleSummary(80,[row('direct')],{score:80,enhancedPaper:{conflict:true}}).label,'Uncertain · Conflicting evidence');
  assert.equal(styleSummary(75,[{...row('rewritten'),extra:{conflict:true}}]).label,'Uncertain · Conflicting evidence');
  assert.equal(styleSummary(75,[row('edited')]).label,'High signal · Editing pattern only');
  assert.equal(styleSummary(75,[]).label,'');
});

test('held readings stay uncertain while supported high passages and papers remain visible',()=>{
  const held={...row(null,100,'uncertain',90),extra:{conflict:true}};
  assert.equal(reviewedBand(90,[held]).headline,'Uncertain');
  assert.equal(reviewedBand(90,[held]).label,'Uncertain · Raw score 75 to 100');
  assert.equal(reviewedBand(18,[{...held,value:18}]).headline,'Uncertain');
  assert.equal(reviewedBand(75,[row('direct',100,'uncertain')]).headline,'Uncertain');
  assert.equal(reviewedBand(80,[held,row('direct')]).headline,'High AI signal');
  assert.equal(reviewedBand(80,[held],{score:80,whole:72}).headline,'Uncertain');
  assert.equal(reviewedBand(80,[held],{score:80,whole:78}).headline,'High AI signal');
  assert.equal(reviewedBand(80,[held],{score:80,whole:60,enhancedPaper:{points:80}}).headline,'High AI signal');
  assert.equal(reviewedBand(80,[row('direct')],{score:80,whole:78,enhancedPaper:{conflict:true}}).headline,'Uncertain');
});

import {paperMatchNote,scoreBand,scoreBands} from '../src/research/scoreGuide.ts';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';

test('score ranges preserve raw decision boundaries',()=>{
  assert.deepEqual([0,19.999,20,39.999,40,74.999,75,100].map(x=>scoreBand(x).min),[0,0,20,20,40,40,75,75]);
});

test('explain a comparison across thirds only when it raised the score',()=>{
  const enhancedPaper={name:'Wording and sentence structure across thirds',prior:12};
  assert.match(paperMatchNote({score:52,enhancedPaper}),/three parts.*cannot show who wrote/);
  assert.equal(paperMatchNote({score:12,enhancedPaper}),undefined);
  assert.equal(paperMatchNote({score:52,enhancedPaper:{...enhancedPaper,name:'Technical reasoning'}}),undefined);
  assert.equal(paperMatchNote(),undefined);
});

test('benchmark matches shipped files and accounts for every score',()=>{
  const b=JSON.parse(readFileSync('docs/research/passage-benchmark.json'));
  const hash=file=>createHash('sha256').update(readFileSync(file)).digest('hex');
  assert.equal(b.engine,hash('src/research/offline.mjs'));
  assert.equal(b.checkpoints,193);
  assert.equal(b.groups.human.tested,10415);
  assert.equal(b.groups.generated.tested,12547);
  assert.equal(b.groups.revised.tested,7705);
  assert.ok(b.groups.human.flagged<=35);
  assert.ok(b.groups.generated.flagged>=11310);
  assert.ok(b.groups.revised.flagged>=1118);
  assert.equal(b.model,hash('models/english-v2.sdmodel'));
  for(const group of Object.values(b.groups)){
    assert.equal(group.bands.length,scoreBands.length);
    assert.equal(group.bands.reduce((a,b)=>a+b),group.tested);
    assert.ok(group.flagged<=group.bands.at(-1));
  }
});
