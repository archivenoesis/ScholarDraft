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
