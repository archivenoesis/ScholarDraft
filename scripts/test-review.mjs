import {tokenCount} from '../src/research/offline.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

import {once} from 'node:events';
import express from 'express';
import Papa from 'papaparse';
import {chromium} from 'playwright-core';
import {emptyExclusions,pdfSections,linesOf} from '../src/research/pdfText.ts';
import {paragraphsOf,reviewUnits} from '../src/research/sections.ts';
import {revisionChecks,skippedAdvice,revisionText,probePassage,probeSummary,promptsIn,sentencesOf,replaceSpan,suggestedParagraph,trialParagraphs} from '../src/research/revisionAdvice.ts';
import {highlightGroups,highlightClass,scoreReason,highlightTitle,groupComparison,localFlags} from '../src/research/passageHighlights.ts';
import {checkReport} from './check-report.mjs';

const sample='We compared the rainfall at the study site with that of a nearby field. The team also recorded the water levels in the river at the end of each week. '.repeat(4);
const short='We took samples of the water in a nearby river. '.repeat(4).trim();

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
  await trial.fill('The two groups differed in the rate of change.');
  await button('Check my edit').click();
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
  await benchmark.getByText('90.04%',{exact:true}).waitFor();
  await benchmark.getByText('0.394%',{exact:true}).waitFor();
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
  assert.equal(await button('Import PDF').count(),0);
  await button('Outline & Check').click();
  await button('AI Check').click();
  await button('Check paper').waitFor();
  assert.equal(await button('Remove PDF').count(),0);
  assert.deepEqual(requests.slice(start).filter(url=>/^https?:/.test(url)),[]);
  assert.deepEqual(errors,[]);
});
