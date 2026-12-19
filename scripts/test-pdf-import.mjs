import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import test from 'node:test';

test('PDF import recovers paper blocks and supports either layout', async t=>{
  const browser=await chromium.launch({channel:'chrome'});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(15000);
  const prose='We compared the results of our survey with data from the earlier study. The two groups had similar outcomes at the end of the year. '.repeat(4);
  await page.setContent(`<style>
  @page {size:letter;margin:0.8in} body{font:11pt/1.25 "Times New Roman"} h1{text-align:center;font-size:19pt} h2{font-size:14pt}
  table{border-collapse:collapse;width:100%} th,td{border:1px solid #111;text-align:left;padding:4px}
  </style><h1>Recovery of Academic Manuscripts</h1>
  <p>Abstract — ${prose}</p><h2>1. Introduction</h2><p>The study compares the results in three groups.</p>
  <p>Table 1. Group scores</p><table><tr><th>Method</th><th>Score</th><th>Size</th></tr>
  <tr><td>Baseline</td><td>16</td><td>100</td></tr><tr><td>Adjusted</td><td>23</td><td>130</td></tr></table>
  <p style="text-align:center">E = mc² (1)</p>
  <canvas width="300" height="90"></canvas>
  <p>Figure 1. Measured values</p>
  <h2 style="break-before:page">2. Conclusion</h2><p>${prose}</p>
  <h2>References</h2><p>[1] Test Author, Sample Study, 2024.</p><h2>Appendix A. Measurements</h2><p>Additional data.</p>
  <script>let ctx=document.querySelector('canvas').getContext('2d');ctx.fillStyle='blue';ctx.fillRect(10,10,200,60);</script>`);
  const pdf=await page.pdf({preferCSSPageSize:true,printBackground:true,displayHeaderFooter:true,headerTemplate:'<div style="font-size:10px">Journal of Testing</div>',footerTemplate:'<div style="font-size:10px">Page <span class="pageNumber"></span></div>'});
  let url=process.env.PDF_TEST_URL;
  if(!url){
    const server=await createServer({mode:'desktop',server:{host:'127.0.0.1',port:0,hmr:false}});
    t.after(()=>server.close());
    await server.listen();url=server.resolvedUrls.local[0];
  }
  const button=name=>page.getByRole('button',{name,exact:true});
  const paper=page.locator('.paper-prose');
  await page.goto(url);
  if(process.env.PDF_TEST_DESKTOP){
    await button('AI Check').click();
    await button('Choose PDF').waitFor();
    await page.getByLabel('PDF to check').setInputFiles({name:'study.pdf',mimeType:'application/pdf',buffer:pdf});
    await button('Check abstract').click();
    const panel=page.getByRole('region',{name:'Research AI Check'});
    await panel.getByText('Section results').waitFor();
    await panel.getByText('Abstract',{exact:true}).filter({visible:true}).first().waitFor();
    await button('Back to projects').click();
  }
  const direct=process.env.PDF_TEST_URL?undefined:await page.evaluate(async data=>{
    const {readPdf}=await import('/src/research/pdf.ts');
    const file=new File([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],'study.pdf');
    const {sections}=await readPdf(file,new AbortController().signal,()=>{});
    return sections.map(({kind,text})=>[kind,text]);
  },pdf.toString('base64'));
  for(const copy of [true,false]){
    if(!copy)await button('File').click();
    await button('Import PDF').click();
    await page.getByLabel('PDF to import').setInputFiles({name:'study.pdf',mimeType:'application/pdf',buffer:pdf});
    const dialog=page.getByRole('dialog',{name:'Import PDF'});
    await dialog.locator('fieldset,[role=alert]').first().waitFor();
    if(!copy){
      await dialog.getByText('Use a ScholarDraft template').click();
      await dialog.getByLabel('Paper template').selectOption('ieee');
    }
    await button('Import as new project').click();
    await page.locator(copy?'.paper-template-blank':'.paper-template-ieee').waitFor();
    const nodes=await paper.evaluate(el=>el.editor.getJSON().content);
    if(direct){
      const editorParts=await paper.evaluate(async el=>{
        const {sectionsOf}=await import('/src/research/sections.ts');
        return sectionsOf(el.editor.state.doc,'ieee').map(({kind,text})=>[kind,text]);
      });
      assert.deepEqual(editorParts,direct);
      assert.match(direct[1][1],/Adjusted 23 130/);
      assert.match(direct[1][1],/E = mc2/);
    }
    assert.equal(nodes[0].attrs.data.title,'Recovery of Academic Manuscripts');
    assert.ok(nodes.find(n=>n.type==='abstractBlock')?.attrs.data.abstract.startsWith('We compared'));
    assert.ok(nodes.some(n=>n.type==='heading'&&n.content[0].text.includes('Appendix A')));
    const settings=await paper.evaluate(el=>el.editor.getJSON().attrs.pageHeaderFooter);
    assert.equal(settings.header.left,'Journal of Testing');
    assert.equal(settings.footer.left,'Page {page}');
    assert.equal(nodes.filter(n=>n.type==='manualBreak').length,copy?1:0);
    assert.equal(nodes.find(n=>n.type==='academicEquation')?.attrs.latex,'E = mc^{2}');
    assert.equal(nodes.find(n=>n.type==='academicTable')?.attrs.rows[1][1],'23');
    const figure=nodes.find(n=>n.type==='academicFigure');
    assert.equal(figure?.attrs.caption,'Measured values');
    assert.ok(figure.attrs.src.startsWith('data:image/'));
    assert.ok(nodes.some(n=>n.type==='referencesBlock'));
    assert.ok(nodes.some(n=>n.type==='heading'&&n.content[0].text.includes('Introduction')));
    if(process.env.PDF_TEST_DESKTOP){
      await button('AI Check').click();
      await button('Check abstract').click();
      const panel=page.getByRole('region',{name:'Research AI Check'});
      await panel.getByText('Section results').waitFor();
      await button('Jump to Abstract').waitFor();
      assert.equal(await panel.getByRole('button',{name:/^Jump to /}).count(),1);
    }
  }
  const layout=await browser.newPage();
  await layout.setContent(`<style>@page{size:A4;margin:20mm}body{font:10pt/1.3 Times}main{display:flex;gap:30px}section{width:48%}</style>
    <h1 style="text-align:center">Comparing Methods for Manuscript Review</h1>
    <main><section><h2>First column</h2>${prose}</section><section><h2>Second column</h2>${prose}</section></main>`);
  const columns=await layout.pdf({preferCSSPageSize:true});
  await layout.close();
  await button('File').click();
  await button('Import PDF').click();
  const input=page.getByLabel('PDF to import');
  await input.setInputFiles({name:'bad.pdf',mimeType:'application/pdf',buffer:Buffer.from('Bad input')});
  await page.getByRole('dialog').getByRole('alert').waitFor();
  await input.setInputFiles({name:'columns.pdf',mimeType:'application/pdf',buffer:columns});
  await page.getByText(/A4 · Two columns/).waitFor();
  await button('Import as new project').click();
  await paper.getByText('First column',{exact:true}).waitFor();
  const text=await paper.innerText();
  assert.ok(text.indexOf('First column')<text.indexOf('Second column'));
  assert.deepEqual(errors,[]);
});
