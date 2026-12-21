import assert from 'node:assert/strict';
import test from 'node:test';
import { unzipSync } from 'fflate';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

test('charts, table styles and text formatting survive editing and export', async t => {
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false } });
  t.after(() => server.close());
  await server.listen();
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1480, height: 900 } });
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('https://**/*', route => route.abort());
  await page.goto(server.resolvedUrls.local[0] + '?template=ieee');
  const editor = page.locator('.paper-prose');
  const dialog = page.getByRole('dialog');
  const button = (name, scope = page) => scope.getByRole('button', { name, exact: true });
  const types = () => editor.evaluate(el => el.editor.getJSON().content.map(node => node.type));
  const original = await types();

  await button('Insert').click();
  await button('Insert Chart').click();
  const input = dialog.getByLabel('Chart data');
  const canvas = dialog.getByRole('img', { name: 'Chart preview' });
  const selected = async name => assert.equal(await button(name, dialog).getAttribute('aria-pressed'), 'true', name);
  await selected('Hatched');
  await selected(/^accessible$/i);
  const originalData = await input.inputValue();
  for (const name of ['Column', 'Bar', 'Stacked', 'Line', 'Area', 'Scatter', 'Pie', 'Doughnut']) {
    await button(name, dialog).click();
    const renders = new Set();
    for (const style of ['Minimal', 'Classic', 'Outline', 'Gradient', 'Hatched', 'Midnight']) {
      await button(style, dialog).click();
      const fingerprint = await canvas.evaluate(c => {
        // Compare downscaled pixels without transferring full PNGs from Chrome.
        const sample = document.createElement('canvas');
        sample.width = 64;
        sample.height = 38;
        sample.getContext('2d').drawImage(c, 0, 0, 64, 38);
        return sample.toDataURL();
      });
      renders.add(fingerprint);
    }
    assert.equal(renders.size, 6, name + ' renders six distinct designs');
    await selected(name);
    assert.equal(await input.inputValue(), originalData);
    assert.ok(await canvas.evaluate(c => c.width === 2040 && c.toDataURL().length > 20000), name);
  }
  await selected('Midnight');
  await dialog.getByRole('button', { name: /^orchid$/i }).click();
  await input.fill('Group,Score\nA,-1\nB,2');
  assert.match(await dialog.getByRole('alert').textContent(), /nonnegative/);
  await button('Line', dialog).click();
  await input.fill('Group,Score\nA,\nB,2');
  assert.equal(await button('Insert Chart', dialog).isDisabled(), true);
  const data = 'Time\tBaseline\tStudy\n1\t10\t11\n2\t15\t19';
  await dialog.locator('input[type=file]').setInputFiles({
    name: 'measurements.tsv', mimeType: 'text/tab-separated-values', buffer: Buffer.from(data),
  });
  await dialog.getByLabel('Figure caption').fill('Measured response');
  await dialog.getByLabel('Alternative text').fill('Both groups improved');
  await button('Insert Chart', dialog).click();
  const figure = editor.locator('figure[data-chart-type]');
  await figure.waitFor();
  const corner = await figure.locator('img').evaluate(async img => {
    await img.decode();
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.drawImage(img, 0, 0);
    return Array.from(ctx.getImageData(0, 0, 1, 1).data);
  });
  assert.deepEqual(corner, [16, 28, 51, 255], 'Midnight background is in the figure image');
  assert.deepEqual(await types(), [...original.slice(0, 2), 'academicFigure', ...original.slice(2)]);

  // Reopen from local storage without the new-template query string.
  await page.waitForFunction(() => localStorage.getItem('scholardraft_active_doc_v4')?.includes('Measured response'));
  await page.goto(server.resolvedUrls.local[0]);
  await page.locator('[data-recent-project]').first().click();
  await figure.dblclick();
  assert.equal(await input.inputValue(), data);
  await selected('Midnight');
  await selected('Line');
  assert.equal(await dialog.getByRole('button', { name: /^orchid$/i }).getAttribute('aria-pressed'), 'true');
  await button('Gradient', dialog).click();
  await selected('Line');
  await button('Scatter', dialog).click();
  await selected('Gradient');
  await button('Update Chart', dialog).click();
  assert.equal(await figure.getAttribute('data-chart-type'), 'scatter');
  // Legacy charts omitted style. Keep their original design on first edit.
  await editor.evaluate(el => {
    const doc = el.editor.getJSON();
    delete doc.content[2].attrs.chart.style;
    el.editor.commands.setContent(doc);
  });
  await figure.dblclick();
  await selected('Classic');
  await button('Update Chart', dialog).click();
  await button('Insert').click();
  await button('Insert Table').click();
  await page.getByRole('button', { name: /Column Heatmap/ }).click();
  await button('Insert Table', page.locator('form')).click();
  assert.deepEqual((await types()).slice(0, 4), ['paperHeader', 'abstractBlock', 'academicFigure', 'academicTable']);

  // Supply a numeric table including a quoted label and opposite trends.
  await editor.evaluate(el => {
    const doc = el.editor.getJSON();
    const table = doc.content[3].attrs;
    table.headerRows = [['Method', 'Score', 'Time'].map(text => ({ text, colSpan: 1, rowSpan: 1 }))];
    table.rows = [['A, B', '30', '1'], ['C', '10', '3']];
    el.editor.commands.setContent(doc);
  });
  const table = editor.locator('.node-academicTable').first();
  const fill = (row, col) => table.locator('tbody tr').nth(row).locator('td').nth(col)
    .evaluate(cell => getComputedStyle(cell).backgroundColor);
  assert.equal(await fill(0, 1), await fill(1, 2));
  assert.notEqual(await fill(0, 1), await fill(1, 1));
  await table.locator('td .rich-cell').first().click();
  const style = page.locator('.block-tools-dock').getByLabel('Switch Table Style');
  for (const preset of ['navy-bands', 'teal-stub', 'ledger', 'heatmap']) {
    await style.selectOption(preset);
    assert.equal(await style.inputValue(), preset);
  }
  // Editing, resizing and opening the designer must preserve every line.
  const cell = table.getByLabel('Row 1, column 1', { exact: true });
  const header = table.getByLabel('Header row 1, column 1', { exact: true });
  const fillCell=async (field,value)=>{
    await field.click();
    await page.keyboard.press('Control+a');
    for(const [index,line] of value.split('\n').entries()){
      if(index)await page.keyboard.press('Shift+Enter');
      await page.keyboard.insertText(line);
    }
  };
  const long = 'A sentence wide enough to wrap over several lines within a narrow column.\n'+'long_identifier_'.repeat(6);
  const fits = async field => assert.deepEqual(await field.evaluate(el => [
    el.scrollWidth <= el.clientWidth+1,
    el.scrollHeight <= el.clientHeight+1,
    el.clientHeight > 2*parseFloat(getComputedStyle(el).lineHeight)
  ]),[true,true,true]);
  await fillCell(cell,long);
  await fillCell(header,long);
  await fits(cell);
  await fits(header);
  const divider=table.getByRole('separator',{name:'Resize columns 1 and 2'});
  const grip=await divider.boundingBox();
  const beforeWidth=(await cell.boundingBox()).width;
  await page.mouse.move(grip.x+4,grip.y+6);
  await page.mouse.down();
  await page.mouse.move(grip.x+42,grip.y+6,{steps:6});
  await page.mouse.up();
  assert.ok((await cell.boundingBox()).width>beforeWidth+20);
  const afterDrag=await divider.getAttribute('aria-valuenow');
  await divider.press('ArrowLeft');
  assert.equal(+await divider.getAttribute('aria-valuenow'),+afterDrag-1);
  const saved=await editor.evaluate(el=>el.editor.getJSON().content[3].attrs.columnWidths);
  assert.equal(saved.length,3);
  assert.ok(Math.abs(saved.reduce((a,b)=>a+b)-100)<0.001);
  await button('Design',page.locator('.block-tools-dock')).click();
  await page.getByLabel('Table width',{exact:true}).fill('85');
  await button('Apply Table Design').click();
  const attrs=await editor.evaluate(el=>el.editor.getJSON().content[3].attrs);
  assert.equal(attrs.widthPercent,85);
  assert.deepEqual(attrs.columnWidths,saved);
  assert.equal(await cell.innerText(),long);
  await fits(cell);
  await button('View Paper').click();
  assert.equal(await table.locator('tbody td').first().textContent(),long);
  assert.equal(await table.locator('tbody td').first().evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
  await button('Edit Paper').click();
  // Even a minimum-width column in a half-width IEEE table should leave
  // room for a wide glyph. Reopening the saved JSON restores the resize.
  const snapshot=await editor.evaluate(el=>{
    const doc=el.editor.getJSON();
    const copy=structuredClone(doc);
    Object.assign(copy.content[3].attrs,{widthPercent:50,columnWidths:[8,46,46]});
    copy.content[3].attrs.headerRows[0][0].text='WWWW';
    copy.content[3].attrs.rows[0][0]='WWWW';
    el.editor.commands.setContent(copy);
    return doc;
  });
  await fits(header);
  await fits(cell);
  await editor.evaluate((el,doc)=>el.editor.commands.setContent(doc),snapshot);
  assert.equal(await cell.innerText(),long);
  await fillCell(header,'Method');
  await fillCell(cell,'A, B');
  await button('Chart this table',page.locator('.block-tools-dock')).click();
  assert.match(await input.inputValue(), /"A, B",30,1/);
  await button('Insert Chart', dialog).click();
  assert.deepEqual((await types()).slice(2, 5), ['academicFigure', 'academicTable', 'academicFigure']);
  await fillCell(header,'First header line');
  await header.press('End');
  await header.press('Shift+Enter');
  await page.keyboard.type('Second header line');
  assert.equal(await header.innerText(),'First header line\nSecond header line');

  await editor.evaluate(el => {
    const p = el.querySelector(':scope > p');
    el.editor.view.focus();
    const from = el.editor.view.posAtDOM(p, 0);
    el.editor.commands.setTextSelection({ from, to: from + 4 });
  });
  const fonts = page.getByLabel('Font Family', { exact: true });
  assert.equal(await fonts.locator('option').count(), 12);
  for (const family of ['EB Garamond', 'Libre Baskerville', 'STIX Two Text']) {
    await fonts.selectOption({ label: family });
    const loaded = await page.evaluate(async name => (await document.fonts.load('16px "' + name + '"')).length, family);
    assert.ok(loaded > 0, family);
  }
  await page.getByLabel('Font Size', { exact: true }).selectOption('14pt');
  await page.waitForFunction(() => localStorage.getItem('scholardraft_active_doc_v4')?.includes('14pt'));
  const pasted = await editor.evaluate(el => {
    const p = el.querySelector(':scope > p');
    el.editor.commands.setTextSelection(el.editor.view.posAtDOM(p, p.childNodes.length));
    el.editor.view.pasteHTML(
      '<strong><span style="font-family:LMRoman10;font-size:9.96264pt">FallbackText</span></strong>' +
      '<span style="font-family:Arial;font-size:16px">SupportedText</span>' +
      '<em><span style="font-family:CMR10;font-size:11pt">MixedText</span></em>'
    );
    return el.editor.getJSON().content.find(n => n.type === 'paragraph').content.slice(-3);
  });
  assert.deepEqual(pasted[0].marks, [{type:'bold'}]);
  assert.match(pasted[1].marks[0].attrs.fontFamily, /^Arial,/);
  assert.equal(pasted[1].marks[0].attrs.fontSize, '12pt');
  assert.ok(pasted[2].marks.some(mark => mark.type === 'italic'));
  assert.deepEqual(pasted[2].marks.find(mark => mark.type === 'textStyle').attrs,
    {fontFamily:null,fontSize:'11pt'});
  await page.waitForFunction(() => localStorage.getItem('scholardraft_active_doc_v4')?.includes('MixedText'));
  const encoded = await page.evaluate(async () => {
    const { buildDocxBlob } = await import('/src/utils/exporters.ts');
    const state = JSON.parse(localStorage.getItem('scholardraft_active_doc_v4'));
    const item=text=>({type:'listItem',content:[{type:'paragraph',content:[{type:'text',text}]}]});
    state.editorJson.content.push(
      {type:'orderedList',attrs:{start:5,numbering:'square'},content:[item('Fifth item'),item('Sixth item')]},
      {type:'orderedList',attrs:{start:27,numbering:'alpha'},content:[item('Alphabetic item')]},
      {type:'orderedList',attrs:{start:4,numbering:'roman'},content:[item('Roman item')]});
    const { blob } = await buildDocxBlob(state);
    const reader = new FileReader();
    return new Promise(resolve => {
      reader.onload = () => resolve(reader.result.split(',')[1]);
      reader.readAsDataURL(blob);
    });
  });
  const files = unzipSync(Buffer.from(encoded, 'base64'));
  const xml = new TextDecoder().decode(files['word/document.xml']);
  const text=xml.replace(/<[^>]*>/g,'');
  for(const expected of ['[5] Fifth item','[6] Sixth item','aa) Alphabetic item','iv. Roman item']){
    assert.ok(text.includes(expected),expected);
  }
  assert.match(xml, /FallbackText/);
  assert.doesNotMatch(xml, /LMRoman10|CMR10/);
  assert.match(xml,/w:tblLayout w:type="fixed"/);
  // Word encodes percentage widths in fiftieths of a percent.
  assert.match(xml, /<w:tblW w:type="pct" w:w="4250"/);
  const resized = xml.split('<w:tbl>').find(tbl=>tbl.includes('<w:tblW w:type="pct" w:w="4250"'));
  assert.match(resized, /First header line.*?<w:br\s*\/>.*?Second header line/);
  const grid = [...resized.split('</w:tblGrid>')[0].matchAll(/<w:gridCol w:w="(\d+)"/g)].map(m=>Number(m[1]));
  assert.equal(grid.length,saved.length);
  const total=grid.reduce((n,w)=>n+w,0);
  assert.ok(grid.every((w,i)=>Math.abs(100*w/total-saved[i])<0.05));
  for (const fragment of ['STIX Two Text', '<w:sz w:val="28"', 'Both groups improved', '689FDE', 'F1F6FC']) {
    assert.ok(xml.includes(fragment), 'Word export should contain ' + fragment);
  }
  assert.equal(Object.keys(files).filter(path => path.startsWith('word/media/') && path.endsWith('.png')).length, 2);
  await button('View Paper').click();
  await page.emulateMedia({ media: 'print' });
  assert.equal(await figure.locator('img:visible').count(), 2);
  assert.equal(await table.locator('table').evaluate(el => getComputedStyle(el).printColorAdjust), 'exact');

  // The IEEE sample includes ± measurements. A chart placed after its table
  // starts the next column on A4, where negative top offsets can wrap back.
  await page.emulateMedia({ media: 'screen' });
  await button('Edit Paper').click();
  await page.locator('[data-tooltip="Switch Academic Paper Template"]').click();
  await page.locator('div').filter({ hasText: /^IEEE \/ Engineering Conference/ })
    .getByText('Sample Paper', { exact: true }).click();
  await table.locator('td .rich-cell').first().click();
  await button('Chart this table',page.locator('.block-tools-dock')).click();
  await dialog.getByLabel('Value series').selectOption({ label: 'Latency (ms)' });
  await button('Stacked', dialog).click();
  assert.match(await dialog.getByRole('alert').textContent(), /error bars/);
  await button('Bar', dialog).click();
  await button('Hatched', dialog).click();
  await button('Insert Chart', dialog).click();
  await figure.locator('img').evaluate(img => img.decode());
  await page.waitForFunction(() => {
    const storage = document.querySelector('.paper-prose').editor.storage.academicPagination;
    return storage.timerId === null && storage.rafId === null;
  });
  await figure.click();
  const dockBox = await page.locator('.block-tools-dock').boundingBox();
  const editBox = await button('Edit Chart').boundingBox();
  assert.ok(editBox.y >= dockBox.y && editBox.y + editBox.height <= dockBox.y + dockBox.height, 'Chart controls stay in the dock');
  await button('Edit Chart').click();
  await selected('Hatched');
  assert.equal(await dialog.getByLabel('Value series').inputValue(), '0');
  assert.match(await input.inputValue(), /24\.1 ± 1\.8/);
  assert.deepEqual(errors, []);
});

test('each trash click removes exactly one reference even when saved IDs collide', async t => {
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false } });
  t.after(() => server.close());
  await server.listen();
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.route('https://**/*', route => route.abort());
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (/same key/i.test(m.text())) errors.push(m.text()); });
  const url = server.resolvedUrls.local[0];
  await page.addInitScript(() => {
    const key = 'scholardraft_active_doc_v4';
    if (localStorage.getItem(key)) return;
    const references = ['a', 'b', 'c', 'a', 'b', '', '', 'ref-recovered-1'].map((id, index) => ({
      id, authors: 'Smith', title: 'Study ' + index, year: '2025', type: 'journal', venue: '', details: '',
    }));
    localStorage.setItem(key, JSON.stringify({
      version: 1, lastSavedAt: new Date().toISOString(), references, citationStyle: 'ieee',
      templateId: 'ieee', paperSize: 'a4', filenameMeta: { customTitle: 'Test', useAutoConvention: false },
      editorJson: { type: 'doc', content: [
        { type: 'paragraph', content: [{ type: 'citationNode', attrs: { refIds: ['a', 'c'] } }] },
        { type: 'referencesBlock' },
      ] },
    }));
  });
  const cards = page.locator('[id^="ref-card-"]');
  const entries = page.locator('[data-ref-item-idx]');
  const titles = Array.from({ length: 8 }, (_, i) => 'Study ' + i);
  async function checkRows() {
    assert.equal(await cards.count(), titles.length);
    assert.equal(await entries.count(), titles.length);
    const ids = await cards.evaluateAll(nodes => nodes.map(n => n.id));
    assert.equal(new Set(ids).size, titles.length);
    for (const list of [cards, entries]) {
      assert.deepEqual((await list.allTextContents()).map(s => s.match(/Study \d+/)?.[0]), titles);
    }
    return ids;
  }
  await page.goto(url);
  await page.locator('[data-recent-project]').first().click();
  await page.getByText('References (8)', { exact: true }).click();
  let ids = await checkRows();
  assert.equal(ids[0], 'ref-card-a');
  assert.equal(ids[7], 'ref-card-ref-recovered-1');
  for (const index of [1, 2, 3, 3]) {
    await cards.nth(index).getByRole('button', { name: 'Delete Reference' }).click();
    titles.splice(index, 1);
    ids.splice(index, 1);
    assert.deepEqual(await checkRows(), ids);
  }
  assert.equal(await page.locator('.node-citationNode').innerText(), '[1, 2]');
  await page.reload();
  await page.locator('[data-recent-project]').first().click();
  await page.getByText('References (4)', { exact: true }).click();
  assert.deepEqual(await checkRows(), ids);
  assert.deepEqual(errors, []);
});

test('Tab keeps focus on later pages and H2 indents can be cancelled or disabled', async t => {
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false } });
  t.after(() => server.close());
  await server.listen();
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1480, height: 900 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('https://**/*', route => route.abort());
  await page.goto(server.resolvedUrls.local[0] + '?template=blank');
  const editor = page.locator('.paper-prose');
  const toggle = page.getByRole('button', { name: 'Auto-indent after H2' });
  await editor.evaluate(el => {
    const paragraph = { type: 'paragraph', content: [{ type: 'text', text: 'Body' }] };
    el.editor.commands.setContent({ type: 'doc', content: [
      ...Array(85).fill(paragraph),
      { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Results' }] },
    ] });
  });
  // StarterKit already inserts a trailing paragraph after the final heading.
  await editor.press('Control+End');
  const last = editor.locator(':scope > p').last();
  const indent = () => last.evaluate(el => parseFloat(getComputedStyle(el).textIndent));
  assert.equal(await indent(), 48);
  await page.keyboard.press('Backspace');
  assert.equal(await indent(), 0);
  await page.keyboard.type('Data');
  const caret = () => editor.evaluate(el => [document.activeElement === el, el.editor.state.selection.from]);
  const before = await caret();
  assert.ok(before[0]);
  await page.keyboard.press('Tab');
  assert.deepEqual(await caret(), before);
  assert.equal(await indent(), 48);
  await page.waitForFunction(() => {
    const el = document.querySelector('.paper-prose');
    const { timerId, rafId } = el.editor.storage.academicPagination;
    return el.querySelectorAll('.pagination-page-break').length >= 2 && timerId === null && rafId === null;
  });
  const bounds = await last.boundingBox();
  assert.ok(bounds.y >= 0 && bounds.y < 900, JSON.stringify(bounds));
  await page.keyboard.press('Shift+Tab');
  assert.equal(await indent(), 0);
  await editor.press('Control+End');
  await page.keyboard.press('Enter');
  await editor.evaluate(el => el.editor.commands.setHeading({ level: 2 }));
  await page.keyboard.type('Summary');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Conclusion');
  const summary = () => editor.getByText('Conclusion', { exact: true })
    .evaluate(el => parseFloat(getComputedStyle(el).textIndent));
  assert.equal(await summary(), 48);
  await toggle.click();
  assert.equal(await summary(), 0);
  await page.reload();
  await page.locator('[data-recent-project]').first().click();
  assert.equal(await toggle.getAttribute('aria-pressed'), 'false');
  assert.equal(await summary(), 0);
  await toggle.click();
  assert.equal(await summary(), 48);

  for (const type of ['bulletList','orderedList']) {
    await editor.evaluate((el,type)=>{
      const paragraph=text=>({type:'paragraph',content:[{type:'text',text}]});
      const item=text=>({type:'listItem',content:[paragraph(text)]});
      el.editor.commands.setContent({type:'doc',content:[
        ...Array(85).fill(paragraph('Body')),
        {type,content:[item('First item'),item('Second item')]},
      ]});
    },type);
    const first=editor.getByText('First item',{exact:true});
    await first.click();
    await page.keyboard.press('End');
    const start=await caret();
    await page.keyboard.press('Tab');
    assert.deepEqual(await caret(),start,type+' first item');
    const firstBox=await first.boundingBox();
    assert.ok(firstBox.y>=0 && firstBox.y<900,JSON.stringify(firstBox));
    const second=editor.getByText('Second item',{exact:true});
    await second.click();
    await page.keyboard.press('End');
    for (const key of ['Tab','Shift+Tab']) {
      await page.keyboard.press(key);
      await page.waitForFunction(()=>{
        const {timerId,rafId}=document.querySelector('.paper-prose').editor.storage.academicPagination;
        return timerId===null && rafId===null;
      });
      assert.equal(await editor.locator('li li').count(),key==='Tab'?1:0);
      assert.deepEqual(await editor.evaluate(el=>{
        const {$from}=el.editor.state.selection;
        return [document.activeElement===el,$from.parent.textContent,$from.parentOffset];
      }),[true,'Second item',11]);
      const box=await second.boundingBox();
      assert.ok(box.y>=0 && box.y<900,JSON.stringify(box));
    }
  }
  assert.deepEqual(errors, []);
});

test('selected words update separately from the total in editing and reading views', async t => {
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false } });
  t.after(() => server.close());
  await server.listen();
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1480, height: 900 } });
  page.setDefaultTimeout(7000);
  await page.route('https://**/*', route => route.abort());
  await page.goto(server.resolvedUrls.local[0] + '?template=blank');
  const editor = page.locator('.paper-prose');
  const count = text => page.getByText(text, { exact: true }).waitFor();
  await editor.evaluate(el => el.editor.commands.setContent('<p>One <strong>two</strong> three.</p><p>Four five.</p>'));
  await editor.press('Control+Home');
  await page.keyboard.press('Control+Shift+ArrowRight');
  await count('1 word selected');
  await page.keyboard.press('Shift+End');
  await count('3 words selected');
  await page.keyboard.press('Control+Shift+End');
  await count('5 words selected');
  await count('Words: 5');
  await page.keyboard.press('ArrowRight');
  await page.getByText('5 words selected', { exact: true }).waitFor({ state: 'hidden' });
  await count('Words: 5');
  await page.getByRole('button', { name: 'View Paper', exact: true }).click();
  await editor.locator('p').last().selectText();
  await count('2 words selected');
  await page.goto(server.resolvedUrls.local[0] + '?template=ieee');
  await page.getByRole('textbox', { name: 'Paper Title' }).selectText();
  await count('2 words selected');
  await page.evaluate(() => window.getSelection().removeAllRanges());
  await page.getByText('2 words selected', { exact: true }).waitFor({ state: 'hidden' });
});

test('table selection, moving blocks and restoring stored items', async t => {
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false } });
  t.after(() => server.close());
  await server.listen();
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1480, height: 900 } });
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('https://**/*', route => route.abort());
  await page.goto(server.resolvedUrls.local[0] + '?template=blank');
  const editor = page.locator('.paper-prose');
  const dialog = page.getByRole('dialog');
  const button = (name, scope = page) => scope.getByRole('button', { name, exact: true });
  const types = () => editor.evaluate(el => el.editor.getJSON().content.map(node => node.type));

  await editor.evaluate(el=>el.editor.commands.setContent({type:'doc',content:[
    {type:'paragraph',content:[{type:'text',text:'Above'}]},
    {type:'academicTable',attrs:{id:'one',title:'My data',rows:[['A','B','C'],['1','2','3']]}},
    {type:'academicFigure',attrs:{id:'two',caption:'Diagram'}},
    {type:'paragraph'}
  ]}));
  await editor.locator('p').first().click();
  await button('Bullet style').click();
  await page.getByRole('menuitemradio',{name:'Diamond'}).click();
  await editor.locator('ul[data-bullet="diamond"]').waitFor();
  await button('Bullet style').click();
  assert.equal(await page.getByRole('menuitemradio',{checked:true}).innerText().then(text=>text.includes('Diamond')),true);
  await page.locator('[role="menuitemradio"][aria-checked="true"]:focus').waitFor();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await editor.locator('ul[data-bullet="square"]').waitFor();
  await button('Bullet List').click();
  await editor.locator('ul').waitFor({state:'detached'});
  await button('Numbering style').click();
  await page.getByRole('menuitemradio',{name:'1.) 2.) 3.)'}).click();
  await editor.locator('ol[data-numbering="dot-paren"]').waitFor();
  await button('Numbering style').click();
  assert.equal(await page.getByRole('menuitemradio',{checked:true}).getAttribute('aria-label'),'1.) 2.) 3.)');
  await page.locator('[role="menuitemradio"][aria-checked="true"]:focus').waitFor();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await editor.locator('ol[data-numbering="round"]').waitFor();
  await button('Numbered List').click();
  await editor.locator('ol').waitFor({state:'detached'});
  await editor.evaluate(el=>{
    const ed=el.editor;
    const nested={type:'orderedList',attrs:{numbering:'roman'},content:[{type:'listItem',content:[
      {type:'paragraph',content:[{type:'text',text:'Parent'}]},
      {type:'orderedList',content:[{type:'listItem',content:[{type:'paragraph',content:[{type:'text',text:'Child'}]}]}]}
    ]}]};
    ed.commands.insertContentAt(0,nested);
  });
  await editor.getByText('Child',{exact:true}).click();
  await button('Numbering style').click();
  await page.getByRole('menuitemradio',{name:'[1] [2] [3]'}).click();
  await editor.locator('ol ol[data-numbering="square"]').waitFor();
  assert.equal(await editor.locator('ol').first().getAttribute('data-numbering'),'roman');
  await button('Bullet style').click();
  await page.getByRole('menuitemradio',{name:'Diamond'}).click();
  await editor.locator('ol ul[data-bullet="diamond"]').waitFor();
  await button('Numbering style').click();
  assert.equal(await page.getByRole('menuitemradio',{checked:true}).count(),0);
  await page.getByRole('menuitemradio',{name:'(1) (2) (3)'}).click();
  await editor.locator('ol ol[data-numbering="round"]').waitFor();
  assert.equal(await editor.locator('ol').first().getAttribute('data-numbering'),'roman');
  await editor.evaluate(el=>el.editor.commands.deleteRange({from:0,to:el.editor.state.doc.firstChild.nodeSize}));
  const table=editor.locator('.node-academicTable');
  const first=table.locator('td .rich-cell').first();
  await first.click();
  const point=async el=>{
    const box=await el.boundingBox();
    await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
  };
  assert.equal(await table.locator('[data-cell-selected]').count(),0);
  await point(first);
  await page.mouse.down();
  await point(table.locator('td').last());
  const selected=table.locator('[data-cell-selected]');
  await page.waitForFunction(()=>document.querySelectorAll('[data-cell-selected]').length===6);
  await point(table.locator('td').nth(1));
  await page.mouse.up();
  await selected.nth(2).waitFor({state:'detached'});
  assert.equal(await selected.count(),2);
  assert.notEqual(await selected.first().evaluate(el=>getComputedStyle(el).boxShadow),'none');
  assert.equal(await page.evaluate(()=>window.getSelection()?.toString()),'');
  assert.equal(await table.locator('[data-cell-range]:focus').count(),1);
  await first.click();
  assert.notEqual(await first.locator('.ProseMirror').evaluate(el=>getComputedStyle(el).caretColor),'rgba(0, 0, 0, 0)');
  await page.keyboard.press('Enter');
  assert.equal(await table.locator('td .rich-cell').nth(3).evaluate(el=>el.contains(document.activeElement)),true);
  await point(first);
  await page.mouse.down();
  await point(table.locator('td').nth(1));
  await page.mouse.up();
  await selected.nth(1).waitFor();
  await page.keyboard.press('Delete');
  assert.deepEqual(await editor.evaluate(el=>el.editor.getJSON().content[1].attrs.rows[0]),['','','C']);
  await first.click();
  await button('Select table',page.locator('.block-tools-dock')).click();
  await selected.nth(8).waitFor();
  assert.equal(await selected.count(),9);
  await first.click();
  await page.keyboard.type('x');
  assert.equal(await first.evaluate(el=>el.contains(document.activeElement) && window.getSelection().isCollapsed && el.textContent==='x'),true);
  assert.notEqual(await first.locator('.ProseMirror').evaluate(el=>getComputedStyle(el).caretColor),'rgba(0, 0, 0, 0)');
  await button('Select table',page.locator('.block-tools-dock')).click();
  await selected.nth(8).waitFor();
  await button('Move down',page.locator('.block-tools-dock')).click();
  assert.equal((await types())[2],'academicTable');
  await editor.evaluate(el=>el.editor.commands.deleteSelection());
  await button('Library').click();
  await dialog.getByText('Stored only').first().waitFor();
  await button('Insert at cursor',dialog).click();
  assert.ok((await types()).includes('academicTable'));
  await editor.evaluate(el=>{
    const ed=el.editor;
    ed.commands.deleteRange({from:0,to:ed.state.doc.content.size});
    ed.commands.setContent(ed.getJSON());
  });
  await button('Library').click();
  assert.equal(await dialog.getByText('Stored only').count(),2);
  page.once('dialog',d=>d.accept());
  await button('Delete from storage',dialog).first().click();
  assert.equal(await dialog.getByText('Stored only').count(),1);
  assert.equal(await editor.evaluate(el=>el.editor.getJSON().attrs.storedAssets.length),1);
  await button('Close library').click();
  await editor.evaluate(el=>el.editor.commands.setContent({type:'doc',content:[
    {type:'paragraph',content:[{type:'inlineEquation',attrs:{latex:'x_i'}}]},
    {type:'academicEquation',attrs:{latex:'a^2+b^2'}}]}));
  await button('Library').click();
  assert.equal(await dialog.locator('.katex').count(),1);
  const equations=dialog.getByRole('switch',{name:'Equations'});
  await equations.click();
  assert.equal(await dialog.locator('.katex').count(),0);
  await button('Close library').click();
  await button('Library').click();
  assert.equal(await equations.getAttribute('aria-checked'),'false');
  await equations.click();
  assert.equal(await dialog.locator('.katex').count(),1);
  await button('Close library').click();
  await editor.evaluate(el=>el.editor.commands.deleteRange({from:1,to:2}));
  await editor.evaluate(el=>el.editor.commands.deleteRange({from:2,to:3}));
  await button('Library').click();
  assert.equal(await dialog.locator('article').filter({hasText:'x_i'}).count(),0);
  const equationRow=dialog.locator('article').filter({hasText:'a^2+b^2'});
  await equationRow.getByText('Stored only').waitFor();
  await button('Insert at cursor',equationRow).click();
  await button('Library').click();
  await equationRow.getByText('In paper',{exact:true}).waitFor();
  assert.equal(await dialog.locator('.katex').count(),1);
  await button('Close library').click();
  await editor.click();
  for(const [key,mode] of [['Alt+Equal',/Inline Math/],['Alt+Shift+KeyE',/Display Equation/]]){
    await page.keyboard.press(key);
    await page.getByRole('button',{name:mode,pressed:true}).waitFor();
    await page.locator('textarea:focus').waitFor();
    await page.keyboard.press('Escape');
    await page.getByText('Insert Academic Equation').waitFor({state:'hidden'});
  }
  assert.deepEqual(errors,[]);
});

test('table cells retain partial marks and math through saving and export', async t=>{
  const server=await createServer({server:{host:'127.0.0.1',port:0,hmr:false}});
  t.after(()=>server.close());
  await server.listen();
  const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome'});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:1480,height:900}});
  page.setDefaultTimeout(12000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('https://**/*',route=>route.abort());
  await page.goto(server.resolvedUrls.local[0]+'?template=blank');
  const editor=page.locator('.paper-prose');
  await editor.evaluate(el=>el.editor.commands.setContent({type:'doc',content:[
    {type:'academicTable',attrs:{id:'rich',rows:[['Alpha beta','2']],headerRows:[[{text:'Header'},{text:'Value'}]]}},
    {type:'paragraph'},
  ]}));
  const cell=editor.locator('td .rich-cell').first();
  const key=k=>page.keyboard.press(k);
  const header=editor.locator('th .rich-cell').first();
  const waitForSelection=text=>page.waitForFunction(text=>{
    const state=document.activeElement?.editor?.state;
    return state&&getSelection().toString()===text&&state.doc.textBetween(state.selection.from,state.selection.to)===text;
  },text);
  const waitForCaret=pos=>page.waitForFunction(pos=>{
    const view=document.activeElement?.editor?.view;
    const dom=getSelection();
    return view?.state.selection.empty&&view.state.selection.from===pos&&dom.isCollapsed&&
      view.dom.contains(dom.focusNode)&&view.posAtDOM(dom.focusNode,dom.focusOffset)===pos;
  },pos);
  // Keep Date.now inside the 200 ms focus window even on slow machines.
  // Browser events and timers still run normally.
  await page.clock.setFixedTime(Date.now());
  await editor.locator('th .rich-cell').nth(1).click();
  await page.evaluate(()=>document.activeElement.editor.commands.setTextSelection(1));
  await waitForCaret(1);
  await key('ArrowLeft');
  await waitForCaret(0);
  await header.click();
  await key('End');
  await waitForCaret(6);
  await key('Home');
  await waitForCaret(0);
  await key('End');
  await key('Shift+ArrowLeft');
  await waitForSelection('r');
  await key('Control+,');
  assert.equal(await header.locator('sub').textContent(),'r');
  await key('Home');
  await waitForCaret(0);
  await key('Shift+ArrowRight');
  await waitForSelection('H');
  await key('Control+.');
  assert.equal(await header.locator('sup').textContent(),'H');
  await page.clock.setSystemTime(Date.now());
  const drag=await cell.evaluate(el=>{
    const r=document.createRange();
    r.setStart(el.firstChild,6);
    r.setEnd(el.firstChild,10);
    const {left,right,top,height}=r.getBoundingClientRect();
    return [left+1,right-1,top+height/2];
  });
  await page.mouse.move(drag[0],drag[2]);
  await page.mouse.down();
  await page.mouse.move(drag[1],drag[2],{steps:6});
  await page.mouse.up();
  assert.equal(await page.evaluate(()=>getSelection().toString()),'beta');
  await key('Control+u');
  await cell.locator('u').waitFor();
  await key('End');
  await key('Control+Shift+ArrowLeft');
  await key('Control+b');
  await cell.locator('strong').waitFor();
  assert.equal(await cell.locator('strong').textContent(),'beta');
  await page.getByRole('button',{name:'Italic',exact:true}).click();
  await page.getByLabel('Font Family',{exact:true}).selectOption({label:'EB Garamond'});
  await page.getByLabel('Font Size',{exact:true}).selectOption('14pt');
  await cell.locator('em').waitFor();
  await key('End');
  await key('Alt+=');
  await page.locator('textarea:focus').fill('x_i');
  await page.getByRole('button',{name:'Insert Equation',exact:true}).click();
  await cell.locator('.katex').waitFor();
  await cell.locator('.katex').dblclick();
  await page.locator('textarea:focus').fill('y_i');
  await page.getByRole('button',{name:'Update Equation',exact:true}).click();
  await page.waitForFunction(()=>localStorage.getItem('scholardraft_active_doc_v4')?.includes('y_i'));
  const encoded=await editor.evaluate(async el=>{
    const state=JSON.parse(localStorage.getItem('scholardraft_active_doc_v4'));
    el.editor.commands.setContent(state.editorJson);
    const {buildDocxBlob}=await import('/src/utils/exporters.ts');
    const {blob}=await buildDocxBlob(state);
    return btoa(String.fromCharCode(...new Uint8Array(await blob.arrayBuffer())));
  });
  const xml=new TextDecoder().decode(unzipSync(Buffer.from(encoded,'base64'))['word/document.xml']);
  assert.match(xml,/<w:b[ />][^]*?<w:i[ />][^]*?w:val="28"[^]*?beta/);
  assert.match(xml,/<m:sSub>[^]*?<m:t>y<\/m:t>[^]*?<m:t>i<\/m:t>/);
  await page.getByRole('button',{name:'View Paper',exact:true}).click();
  await cell.locator('strong em').waitFor();
  await cell.locator('.katex').waitFor();
  assert.match(xml,/EB Garamond/);
  assert.match(xml,/w:val="subscript"/);
  assert.match(xml,/w:val="superscript"/);
  const {getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task=getDocument({data:new Uint8Array(await page.pdf()),verbosity:0,useSystemFonts:true});
  try {
    const doc=await task.promise;
    const {items}=await (await doc.getPage(1)).getTextContent();
    const plain=items.find(i=>i.str?.includes('Alpha'));
    const formatted=items.find(i=>i.str?.includes('beta'));
    assert.ok(formatted.height>plain.height);
    assert.notEqual(formatted.fontName,plain.fontName);
    assert.match(items.map(i=>i.str).join('').replace(/\s/g,''),/yi/);
  } finally { await task.destroy(); }
  assert.deepEqual(errors,[]);
});
