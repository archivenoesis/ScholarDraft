import test from 'node:test';
import assert from 'node:assert/strict';
import {styleSummary} from '../src/research/styleSummary.ts';

const row=(match,words=100,signal='higher',value=75)=>({comparison:{match},words,signal,value});
test('interpret raw scores before rounding, including exactly 75',()=>{
  assert.equal(styleSummary(74.999,[row('rewritten')]).label,'');
  assert.equal(styleSummary(75,[row('rewritten')]).label,'Likely rewritten AI-generated style');
  assert.equal(styleSummary(80,[row('direct')]).label,'Likely AI-generated style');
});
test('separate matched words from unclassified high signals and paper-only flags',()=>{
  const general='Likely AI-generated or rewritten style';
  assert.deepEqual(styleSummary(75,[row(null),row('direct',300,'lower',38)]),{label:general,unclassifiedShare:25});
  assert.deepEqual(styleSummary(75,[row(null,100,'lower',38)],{score:75}),{label:general,unclassifiedShare:0});
  assert.deepEqual(styleSummary(75,[{...row(null),supplemental:true}]),{label:general,unclassifiedShare:0});
  assert.equal(styleSummary(75,[row('direct'),row('rewritten')]).label,general);
});
test('strict demotions, editing and conflicting evidence stay distinct',()=>{
  for(const r of [row('direct',100,'uncertain'),row('ambiguous')]){
    assert.equal(styleSummary(75,[r]).label,'High signal · Style uncertain');
  }
  assert.equal(styleSummary(80,[row('direct')],{score:80,enhancedPaper:{conflict:true}}).label,'Uncertain · Conflicting evidence');
  assert.equal(styleSummary(75,[{...row('rewritten'),extra:{conflict:true}}]).label,'Uncertain · Conflicting evidence');
  assert.equal(styleSummary(75,[row('edited')]).label,'High signal · Editing pattern only');
  assert.equal(styleSummary(75,[]).label,'');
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
  assert.ok(b.groups.human.flagged*1000<4*b.groups.human.tested);
  assert.ok(b.groups.generated.flagged*10>=9*b.groups.generated.tested);
  assert.equal(b.model,hash('models/english-v2.sdmodel'));
  for(const group of Object.values(b.groups)){
    assert.equal(group.bands.length,scoreBands.length);
    assert.equal(group.bands.reduce((a,b)=>a+b),group.tested);
    assert.ok(group.flagged<=group.bands.at(-1));
  }
});
