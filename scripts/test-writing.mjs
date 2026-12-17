import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

test('writing tools, file state, statistics and Home pins', async t => {
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false } });
  t.after(() => server.close());
  await server.listen();
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1480, height: 900 } });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('https://**/*', route => route.abort());
  await page.addInitScript(() => {
    window.showSaveFilePicker = async () => (await navigator.storage.getDirectory()).getFileHandle('test.json', { create: true });
  });
  const button = name => page.getByRole('button', { name, exact: true });
  const text = name => page.getByText(name, { exact: true });
  const editor = page.locator('.paper-prose');
  const create = async name => {
    await button('New Project').click();
    await page.getByLabel('Project name').fill(name);
    await button('Create Project').click();
    await editor.waitFor();
  };
  await page.goto(server.resolvedUrls.local[0]);
  await create('Alpha');
  await text('Draft only').waitFor();
  await editor.evaluate(el => el.editor.commands.setContent('<p><strong>Da</strong>ta data database.</p><p>New data.</p>'));
  await button('Words: 5').click();
  const stats = page.getByRole('region', { name: 'Word count details' });
  await stats.waitFor();
  for (const [label, value] of [['Paragraphs', '2'], ['Sentences', '2'], ['Reading time', '1 min']]) {
    assert.equal(await stats.locator('tr').filter({hasText: label}).locator('td').innerText(), value);
  }
  await button('Close word count').click();
  await button('Save').click();
  await text('File saved').waitFor();
  await page.keyboard.press('Control+f');
  const input = page.getByLabel('Find text', { exact: true });
  await input.fill('data');
  await text('1 of 4').waitFor();
  await page.getByLabel('Whole words').check();
  await text('1 of 3').waitFor();
  await page.getByLabel('Match case').check();
  await text('1 of 2').waitFor();
  await button('Next match').click();
  await text('2 of 2').waitFor();
  await page.keyboard.press('Control+h');
  await page.getByLabel('Replace with').fill('study');
  await button('Replace all').click();
  await text('Replaced 2').waitFor();
  assert.equal(await editor.evaluate(el => el.editor.getText()), 'Data study database.\n\nNew study.');
  await page.keyboard.press('Escape');
  await text('Unsaved changes').waitFor();
  await editor.press('Control+z');
  await text('File saved').waitFor();
  await editor.locator('strong').first().dblclick();
  await text('1 word selected').waitFor();
  await button('Bold selection').click();
  await button('Italicize selection').click();
  await button('Words: 5').click();
  await stats.getByText('Selection').waitFor();
  await button('Close word count').click();
  await button('Format Painter').click();
  await editor.locator('p').last().click();
  await editor.locator('p').last().locator('em').first().waitFor();
  assert.equal(await editor.locator('p').last().innerText(), 'New data.');
  await editor.locator('p').first().click({position: {x: 2, y: 6}});
  await page.keyboard.press('Shift+End');
  await text('3 words selected').waitFor();
  await button('Cite after selection').click();
  assert.equal(await editor.evaluate(el => el.editor.state.selection.empty), true);
  assert.match(await editor.innerText(), /Data data database/);
  await text('Unsaved changes').waitFor();
  await button('Home').click();
  await create('Beta');
  await button('Home').click();
  const first = page.locator('[data-recent-project]').first();
  assert.equal(await first.getAttribute('aria-label'), 'Open Beta');
  await button('Pin Alpha').click();
  assert.equal(await first.getAttribute('aria-label'), 'Open Alpha');
  await page.reload();
  await button('Pin Alpha').waitFor();
  assert.equal(await first.getAttribute('aria-label'), 'Open Alpha');
  await button('Pin Alpha').click();
  assert.equal(await first.getAttribute('aria-label'), 'Open Beta');
  await button('Open Alpha').click();
  await text('File saved').waitFor();
  await page.goto(server.resolvedUrls.local[0] + '?template=ieee');
  await button('Find and replace').click();
  await input.fill('Paper Title');
  await page.getByLabel('Replace with').fill('New Study');
  await button('Replace').click();
  assert.equal(await page.getByRole('textbox', { name: 'Paper Title' }).innerText(), 'New Study');
  await button('Close find').click();
  await editor.press('Control+z');
  assert.equal(await page.getByRole('textbox', { name: 'Paper Title' }).innerText(), 'Paper Title');
  const checkRange=async selector=>{
    await page.waitForFunction(selector=>{
      const range=CSS.highlights.get('paper-current')?.values().next().value;
      const target=document.querySelector(selector);
      if(!range||!target)return false;
      const rect=range.getBoundingClientRect(), box=target.getBoundingClientRect();
      return rect.width>0 && rect.top>=box.top-3 && rect.bottom<=box.bottom+3 &&
        rect.left>=box.left-3 && rect.right<=box.right+3 && rect.top>0 && rect.bottom<innerHeight;
    },selector);
    assert.equal(await page.locator('.find-block').count(),0);
  };
  await editor.evaluate(el=>el.editor.commands.setContent({type:'doc',content:[
    {type:'abstractBlock',attrs:{data:{abstract:'First token in the abstract',keywords:'token, sample'}}},
    {type:'paragraph',content:[{type:'text',text:'Body token'}]},
    {type:'academicTable',attrs:{id:'search',title:'Table token',
      headerRows:[[{text:'Heading',rowSpan:2},{text:'Group',colSpan:2}],[{text:'token'},{text:'Other'}]],
      rows:[['A','token token','hidden token'],['token','B','C']],
      bodyMerges:[{row:0,col:1,rowSpan:1,colSpan:2}],footnote:'Footnote token'}},
    {type:'paragraph'}
  ]}));
  const snapshot=()=>editor.evaluate(el=>el.editor.getJSON());
  const before=await snapshot();
  await editor.getByLabel('Abstract',{exact:true}).press('Control+h');
  await input.fill('token');
  await text('1 of 9').waitFor();
  await checkRange('[data-find-field="data.abstract"]');
  await button('Next match').click();
  await checkRange('[data-find-field="data.keywords"]');
  await button('Next match').click();
  await editor.locator('.find-current').waitFor();
  await button('Next match').click();
  await checkRange('[data-find-field="title"]');
  await button('Next match').click();
  await checkRange('[data-find-field="headerRows.1.0.text"]');
  await button('Next match').click();
  await checkRange('[data-find-field="rows.0.1"]');
  await button('Next match').click();
  await page.getByLabel('Replace with').fill('test');
  await button('Replace').click();
  await checkRange('[data-find-field="rows.1.0"]');
  await button('Next match').click();
  await checkRange('[data-find-field="footnote"]');
  await button('Replace all').click();
  await text('Replaced 8').waitFor();
  const after=await snapshot();
  const table=after.content[2].attrs;
  assert.deepEqual(table.rows,[['A','test test','hidden token'],['test','B','C']]);
  assert.equal(table.headerRows[1][0].text,'test');
  assert.equal(table.footnote,'Footnote test');
  assert.equal(after.content[0].attrs.data.abstract,'First test in the abstract');
  await button('Close find').click();
  await editor.press('Control+z');
  await editor.press('Control+z');
  assert.deepEqual(await snapshot(),before);
  await page.goto(server.resolvedUrls.local[0]+'?template=imrad');
  const methods=editor.locator('[data-find-field="data.structuredAbstract.methods"]');
  await methods.fill('A structured token appears here.');
  await methods.press('Control+h');
  await input.fill('token');
  await checkRange('[data-find-field="data.structuredAbstract.methods"]');
  await page.getByLabel('Replace with').fill('field');
  await button('Replace').click();
  await page.waitForFunction(()=>document.querySelector('[data-find-field="data.structuredAbstract.methods"]').value==='A structured field appears here.');
  await button('Close find').click();
  assert.equal(await page.evaluate(()=>CSS.highlights.has('paper-current')),false);
  assert.deepEqual(errors, []);
});
