import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { Schema } from '@tiptap/pm/model';
import { chromium } from 'playwright-core';
import { once } from 'node:events';
import express from 'express';
import { MODEL_FILE, verifyModel } from '../src/research/install.ts';
import { sectionsOf, paragraphsOf } from '../src/research/sections.ts';
const path = 'models/' + MODEL_FILE;
const sample = 'We compared the results of our survey with data from the earlier study. The two groups had similar outcomes at the end of the year. ';
const prose = sample.repeat(5).trim();
const text = text => ({ type: 'text', text });
const p = s => ({ type: 'paragraph', content: [text(s)] });
const h = (s, level = 2) => ({ type: 'heading', attrs: { level }, content: [text(s)] });
const abstract = (s, structured = '') => ({
  type: 'abstractBlock', attrs: { data: { abstract: s, keywords: 'excluded',
    structuredAbstract: { background: structured, methods: '', results: '', conclusion: '' } } },
});
const documentOf = (...content) => ({ type: 'doc', content });
const bytes = readFileSync(path);
test('binary model verifies before decoding',async()=>{
  assert.equal((await verifyModel(Uint8Array.from(bytes).buffer)).format,'scholardraft-ensemble-v2');
  const damaged=Uint8Array.from(bytes); damaged[300]^=1;
  await assert.rejects(verifyModel(damaged.buffer),/does not match/);
});
test('section extraction respects hidden fields, subsections, ranges and non-prose', () => {
  const proseNode = { group: 'block', content: 'inline*' };
  const atom = { group: 'block', atom: true, attrs: { data: { default: {} } } };
  const schema = new Schema({ nodes: {
    doc: { content: 'block+' }, paragraph: proseNode, text: { group: 'inline' },
    heading: { ...proseNode, attrs: { level: {} } },
    paperHeader: atom, abstractBlock: atom, academicFigure: atom, academicTable: {...atom,attrs:{rows:{default:[]},headerRows:{default:[]}}},
    academicEquation:{...atom,attrs:{latex:{}}}, referencesBlock: atom,
    citationNode: { inline: true, group: 'inline' }, inlineEquation: { inline: true, group: 'inline' },
    blockquote: { group: 'block', content: 'block+' },
    orderedList: {group:'block',content:'listItem+'},bulletList:{group:'block',content:'listItem+'},
    listItem:{content:'paragraph block*'},
  }, marks: { code: {}, bold: {} } });
  const doc = schema.nodeFromJSON(documentOf(
    { type: 'paperHeader', attrs: { data: { abstract: 'hidden', title: 'Paper' } } },
    abstract('ordinary', 'structured'), h('I. INTRODUCTION'), p('first'),
    h('A. Subsection', 3),
    { type: 'paragraph', content: [text('pres'), { ...text('erve'), marks: [{ type: 'bold' }] },
      { type: 'citationNode' }, text('and'), { type: 'inlineEquation' }, text('join')] },
    { type: 'blockquote', content: [p('quoted')] }, { type: 'academicTable' }, { type: 'academicFigure' },
    h('II. Results'), p('these results'), h('III. CONCLUSIONS'), p('ending'),
    h('Acknowledgments'), p('funding'), h('References'), p('citation'),
    { type: 'referencesBlock' }, p('bibliography')
  ));
  const assets=schema.nodeFromJSON(documentOf(
    {type:'academicTable',attrs:{headerRows:[[{text:'Group'}]],rows:[['Control']]}},
    {type:'academicEquation',attrs:{latex:'y = x^{2}'}},p('Following text.')));
  const extracted=sectionsOf(assets,'blank');
  assert.deepEqual(paragraphsOf(extracted).map(r=>r.text),['Group Control','y = x2','Following text.']);
  assert.equal(sectionsOf(assets,'blank',{from:1,to:2})[0].text,'y = x2');
  const sections = sectionsOf(doc, 'ieee');
  assert.deepEqual(sections.map(x => [x.kind, x.text]), [['abstract','ordinary'], ['introduction','first\npreserve and join'],
    ['body','these results'], ['conclusion','ending']]);
  assert.equal(sectionsOf(doc, 'imrad')[0].text, 'structured');
  const appendixBlocks=[
    h('IV. Conclusion'),p('Appendix A shows the details.'),
    h('Appendix A. Measurements'),p('First appendix.'),
    {type:'referencesBlock'},p('Hidden bibliography.'),p('APPENDICES'),
    h('Appendix B: Conclusions in context',3),p('Second appendix.'),
    p('Bibliography'),p('More citations.'),p('Appendix 12'),p('Final appendix.')
  ];
  for(const input of [appendixBlocks,schema.nodeFromJSON(documentOf(...appendixBlocks))]){
    const rows=sectionsOf(input,'ieee');
    assert.deepEqual(rows.map(s=>[s.kind,s.text]),[
      ['conclusion','Appendix A shows the details.'],['body','First appendix.'],
      ['body','Second appendix.'],['body','Final appendix.']
    ]);
    assert.equal(rows[2].title,'Appendix B: Conclusions in context');
    assert.equal(rows[3].title,'Appendix 12');
  }
  const start = sections[1].pos + 2;
  assert.deepEqual(sectionsOf(doc, 'ieee', { from: start, to: start + 3 }).map(x => x.text), ['irs']);
  assert.deepEqual(sectionsOf(schema.nodeFromJSON(documentOf(h('Abstract'),p('test'),p('References'),p('hidden'))),
    'blank').map(x => x.text), ['test']);
  assert.equal(sectionsOf(schema.nodeFromJSON(documentOf(p('opening'))), 'apa')[0].kind,'introduction');
  const inline=sectionsOf(schema.nodeFromJSON(documentOf(p('Abstract—Single abstract. Keywords: skipped'),h('Introduction'),p('Body.'))),'blank');
  assert.deepEqual(inline.map(s=>[s.kind,s.text]),[['abstract','Single abstract.'],['introduction','Body.']]);
  const item=(...content)=>({type:'listItem',content});
  const short='We took samples of the water in a nearby river. '.repeat(4).trim();
  const listed=schema.nodeFromJSON(documentOf(h('I. Introduction'),p('Opening.'),h('A. Contributions',3),
    {type:'orderedList',content:[item(p(short)),item(p(short),{type:'bulletList',content:[item(p('Nested text.'))]}),item(p('References'))]},
    h('References'),{type:'orderedList',content:[item(p('Hidden.'))]}));
  const [whole]=sectionsOf(listed,'ieee');
  assert.equal(whole.text,['Opening.',short,short,'Nested text.','References'].join('\n'));
  assert.deepEqual(whole.ranges.map(({from,to})=>listed.textBetween(from,to)),whole.text.split('\n'));
  const nested=whole.ranges[3].from;
  assert.equal(sectionsOf(listed,'ieee',{from:nested+1,to:nested+5})[0].text,'este');
  const split=sectionsOf(listed,'ieee',undefined,true);
  assert.equal(split.length,2);
  assert.equal(split[1].title,'Introduction / A. Contributions');
  assert.equal(paragraphsOf(split,true)[1].text,short+'\n'+short);
});

test('AI Check is optional and local on all five templates', async t => {
  const app=express();
  app.use(express.static('dist-desktop'));
  const server=app.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.closeAllConnections();server.close();});
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1480, height: 900 } });
  page.setDefaultTimeout(12000);
  const errors = [], requests = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => requests.push(r));
  await page.route('https://**/*', r => r.abort());
  const button = name => page.getByRole('button', { name, exact: true });
  const editor = page.locator('.paper-prose');
  const panel = page.getByRole('region', { name: 'Research AI Check' });
  const downloads = () => requests.filter(r => r.url().includes(MODEL_FILE));
  const open = async template => {
    await page.goto('http://127.0.0.1:'+server.address().port+'/' + '?template=' + template);
    await editor.waitFor({timeout:60000});
    await button('AI Check').click();
    await panel.waitFor();
  };
  const setDoc = async doc => editor.evaluate((el, d) => { el.editor.commands.setContent(d); }, doc);
  const json = () => editor.evaluate(el => el.editor.getJSON());
  await open('ieee');
  await button('Check paper').waitFor();
  assert.equal(await panel.getByLabel('Local model file').count(),0);
  assert.equal(downloads().length,0);
  await editor.evaluate((el,words)=>el.editor.commands.setContent(
    '<h2>I. Introduction</h2><p>Our contributions follow.</p><ol>'+('<li><p>'+words+'</p></li>').repeat(4)+
    '</ol><h3>A. Design</h3><p>'+words.repeat(4)+'</p><h2>II. Methods</h2><p>Other text.</p>'),
    'We collected data at the site over a period of ten weeks and recorded our results in the field each morning. ');
  await button('Check paper').click();
  await button('Jump to Introduction').click();
  await editor.locator('ol li .research-focus').nth(3).waitFor();
  assert.equal(await editor.locator('.research-focus').count(),6);
  await panel.getByText('Includes A. Design').waitFor();
  await panel.getByLabel('Show subsections separately').check();
  await button('Check paper').click();
  await button('Jump to Introduction / A. Design').click();
  await editor.locator('.research-focus').first().waitFor();
  assert.equal(await editor.locator('ol li .research-focus').count(),0);
  await button('Jump to Introduction').click();
  await editor.locator('ol li .research-focus').nth(3).waitFor();
  assert.equal(await editor.locator('.research-focus').count(),5);
  await panel.getByLabel('Show subsections separately').uncheck();
  for (const template of ['ieee', 'imrad', 'apa', 'slr', 'blank']) {
    if (template !== 'ieee') await open(template);
    await button('Check paper').waitFor();
    const intro = template === 'ieee' ? 'I. Introduction' : '1. Introduction';
    const doc = documentOf(...(template === 'blank' ? [h('Abstract'), p(prose)]
      : [template === 'imrad' ? abstract('hidden', prose) : abstract(prose, 'hidden')]),
      h(intro), p(prose), h('2. Conclusion'), p(prose), h('References'), p(prose));
    await setDoc(doc);
    const before = await json();
    const last = requests.length;
    await page.context().setOffline(true);
    await button('Check abstract').click();
    await panel.getByText('Section results').waitFor();
    assert.equal(await panel.getByRole('button', { name: /^Jump to / }).count(), 1, template);
    await button('Jump to Abstract').waitFor();
    assert.equal(await panel.getByText('Skipped', {exact:true}).count(), 0, template);

    await button('Check paper').click();
    await panel.getByText('Paper results').waitFor();
    assert.equal(await panel.getByRole('button', { name: /^Jump to / }).count(), 3, template);
    assert.equal(await panel.getByText(/sections? flagged/).count(), 1);
    assert.equal(await panel.getByText('Skipped', {exact: true}).count(), 0, template);
    await button('Jump to Abstract').click();
    assert.deepEqual(await json(), before);
    assert.deepEqual(requests.slice(last).filter(r => ['xhr','fetch','websocket','ping'].includes(r.resourceType())).map(r => r.url()), []);
    await page.context().setOffline(false);
  }
  assert.equal(downloads().length, 0);
  await setDoc(documentOf(p(prose),p('unselected')));
  await panel.getByText(/Text changed/).waitFor();
  const history = panel.locator('details').filter({has:page.getByText(/^Check history/)});
  await history.locator('summary').click();
  await history.getByRole('button',{name:'Bookmark report',pressed:false}).first().click();
  await history.getByRole('button',{name:'Bookmark report',pressed:true}).first().waitFor();
  await history.getByRole('button').first().click();
  await panel.getByText('Paper results').waitFor();
  assert.equal(await panel.getByRole('button',{name:/^Jump to /}).count(),0);
  await panel.getByText('← Close report').click();
  await editor.evaluate(el => el.editor.commands.setTextSelection({ from: 1, to: 505 }));
  await button('Check selection').click();
  await panel.getByText('Selection results').waitFor();
  assert.equal(await panel.getByRole('button', { name: /^Jump to / }).count(), 1);
  await setDoc(documentOf(p('Short.')));
  await button('Check paper').click();
  await panel.getByText(/No eligible sections/).waitFor();
  await panel.getByText('1 of 80 words needed').waitFor();
  await panel.getByText(/Benchmark .*30,667 passages/).click();
  const {generated,human}=JSON.parse(readFileSync('docs/research/passage-benchmark.json')).groups;
  await panel.getByRole('row').filter({hasText:'Generated'}).getByText((100*generated.flagged/generated.tested).toFixed(2)+'%').waitFor();
  await panel.getByRole('row').filter({hasText:'Human'}).getByText((100*human.flagged/human.tested).toFixed(3)+'%').waitFor();
  await panel.getByText('missed '+(generated.tested-generated.flagged).toLocaleString('en-US')+' generated passages').waitFor();
  await panel.getByText(/most AI revisions/).waitFor();
  await open('blank');
  await panel.getByText('English v2 · On device').waitFor();
  assert.equal(downloads().length, 0);
  assert.deepEqual(errors, []);
});
