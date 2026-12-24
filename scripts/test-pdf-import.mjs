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
  <div style="text-align:center">Maya Chen¹, Luca Rossi²<br>1 Department of Physics, East University<br>2 Institute of Computing<br>maya@example.org, luca@example.org<br>Corresponding author: Maya Chen</div>
  <p>Abstract — ${prose}</p><h2>1. Introduction</h2><p>See Table 1, Figure 1, Eq. (1), Section 2 and Appendix A [1]. Leave Figure 9 and [9] unchanged.</p>
  <p>Table 1. Group scores</p><table><tr><th>Method</th><th>Score</th><th>Size</th></tr>
  <tr><td>Baseline</td><td>16</td><td>100</td></tr><tr><td>Adjusted</td><td>23</td><td>130</td></tr></table>
  <p style="text-align:center">E = mc² (1)</p>
  <div style="display:flex;align-items:center;justify-content:center;gap:5px">
    <span>z<sub>i</sub> =</span>
    <span style="text-align:center;line-height:1.1"><div style="border-bottom:1px solid">a</div><div>b</div></span>
    <span style="margin-left:35px">(2)</span>
  </div>
  <p>Substituting into (2) gives the answer. Age (2) should stay plain.</p>
  <div>Algorithm 1. Choose a record<br>Require: Records<br>Ensure: Best entry<br>1: Sort the records<br>2: Return the first record</div>
  <p style="text-indent:36pt;margin-top:10pt">We verified the returned entry.</p>
  <canvas width="300" height="90"></canvas>
  <p style="font-size:9pt">Figure 1. Measured values<br>across both groups.</p>
  <h2 style="break-before:page">2. Conclusion</h2><p>${prose}</p>
  <p>We compared all the results reported in<br>Table 1. Each record was checked.</p>
  <div style="text-align:center">V(s) = w₁ x + w₂ y<br>+ w₃ max(0, h) + R(s).<br>Mean time per run = H / J<br>E = JG / H (points per hour)</div>
  <p>Every run was reviewed.</p>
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
      assert.doesNotMatch(direct[1][1],/Sort the records/);
      assert.match(direct[1][1],/We verified the returned entry/);
      assert.doesNotMatch(direct[1][1],/across both groups/);
      assert.match(direct[2][1],/max\(0, h\) \+ R\(s\)/);
      assert.doesNotMatch(direct[2][1],/gathered/);
      assert.deepEqual(direct.at(-1),['body','Additional data.']);
      assert.doesNotMatch(direct.map(([,t])=>t).join(' '),/Test Author, Sample Study/);
    }
    assert.equal(nodes[0].attrs.data.title,'Recovery of Academic Manuscripts');
    const algorithm=nodes.find(n=>n.type==='academicAlgorithm').attrs;
    assert.equal(algorithm.input,'Records');
    assert.equal(algorithm.output,'Best entry');
    assert.equal(algorithm.steps,'Sort the records\nReturn the first record');
    const data=nodes[0].attrs.data;
    assert.deepEqual(data.authors.map(a=>[a.name,a.superscript,a.affiliation,a.email]),[
      ['Maya Chen','1','1 Department of Physics, East University','maya@example.org'],
      ['Luca Rossi','2','2 Institute of Computing','luca@example.org']]);
    assert.equal(data.correspondingNote,'Corresponding author: Maya Chen');
    const inline=nodes.flatMap(n=>n.content||[]);
    const links=inline.filter(n=>n.type==='crossReference');
    assert.deepEqual(links.map(n=>n.attrs.kind),['academicTable','academicFigure','academicEquation','heading','heading','academicEquation','academicTable']);
    assert.equal(links.at(-1).attrs.targetId,links[0].attrs.targetId);
    for(const {attrs} of links)assert.ok(nodes.some(n=>n.type===attrs.kind&&n.attrs.id===attrs.targetId));
    const citations=inline.filter(n=>n.type==='citationNode');
    assert.equal(citations.length,1);
    assert.equal(citations[0].attrs.refIds.length,1);
    assert.ok(inline.some(n=>n.text?.includes('Leave Figure 9 and [9] unchanged.')));
    assert.ok(nodes.find(n=>n.type==='abstractBlock')?.attrs.data.abstract.startsWith('We compared'));
    assert.ok(nodes.some(n=>n.type==='heading'&&n.content[0].text.includes('Appendix A')));
    const settings=await paper.evaluate(el=>el.editor.getJSON().attrs.pageHeaderFooter);
    assert.equal(settings.header.left,'Journal of Testing');
    assert.equal(settings.footer.left,'Page {page}');
    assert.equal(nodes.filter(n=>n.type==='manualBreak').length,copy?1:0);
    assert.equal(nodes.find(n=>n.type==='academicEquation')?.attrs.latex,'E = mc^{2}');
    const equations=nodes.filter(n=>n.type==='academicEquation');
    assert.equal(equations.length,5);
    assert.match(equations[1].attrs.latex,/z_\{i\}\s*=\s*\\frac\{a\}\{b\}/);
    assert.equal(links[5].attrs.targetId,equations[1].attrs.id);
    assert.equal(equations[2].attrs.latex,'\\begin{gathered}V(s) = w_{1} x + w_{2} y\\\\+ w_{3} \\max(0, h) + R(s).\\end{gathered}');
    assert.equal(equations[3].attrs.latex,'\\text{Mean time per run} = H / J');
    assert.equal(equations[4].attrs.latex,'E = JG / H\\quad\\text{(points per hour)}');
    assert.ok(inline.some(n=>n.text?.includes('Every run was reviewed.')));
    assert.ok(inline.some(n=>n.text?.includes('Age (2) should stay plain.')));
    assert.equal(nodes.find(n=>n.type==='academicTable')?.attrs.rows[1][1],'23');
    const figure=nodes.find(n=>n.type==='academicFigure');
    assert.equal(figure?.attrs.caption,'Measured values across both groups.');
    assert.ok(figure.attrs.src.startsWith('data:image/'));
    assert.ok(nodes.some(n=>n.type==='referencesBlock'));
    assert.ok(nodes.some(n=>n.type==='heading'&&n.content[0].text.includes('Introduction')));
    const formula=paper.locator('.katex-display-block').first();
    await formula.evaluate(el=>el.parentElement.style.maxWidth='42px');
    await page.waitForFunction(()=>{
      const math=document.querySelector('.katex-display-block');
      const box=math.parentElement;
      return math.offsetWidth>box.clientWidth && box.scrollWidth<=box.clientWidth &&
        math.getBoundingClientRect().width>0;
    });
    await formula.evaluate(el=>el.parentElement.style.maxWidth='');
    await page.waitForFunction(()=>!document.querySelector('.katex-display-block').style.zoom);
    const figureLink=paper.getByRole('link',{name:copy?'Figure 1':'Fig. 1',exact:true}).first();
    await figureLink.click();
    assert.equal(await paper.evaluate(el=>el.editor.state.selection.node?.attrs.id),figure.attrs.id);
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
    <div style="text-align:center">Maya Chen<br>East University<br>maya@example.org, chen@example.org</div>
    <p>Abstract. We compared methods for review.</p>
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
  const authors=await paper.evaluate(el=>el.editor.getJSON().content[0].attrs.data.authors);
  assert.equal(authors.length,1);
  assert.equal(authors[0].email,'maya@example.org, chen@example.org');
  const text=await paper.innerText();
  assert.ok(text.indexOf('First column')<text.indexOf('Second column'));
  assert.deepEqual(errors,[]);
});
