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

  await button('Insert Chart').click();
  const input = dialog.getByLabel('Chart data');
  const canvas = dialog.getByRole('img', { name: 'Chart preview' });
  const selected = async name => assert.equal(await button(name, dialog).getAttribute('aria-pressed'), 'true', name);
  await selected('Minimal');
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
  await table.locator('td input').first().click();
  const style = table.getByLabel('Switch Table Style');
  for (const preset of ['navy-bands', 'teal-stub', 'ledger', 'heatmap']) {
    await style.selectOption(preset);
    assert.equal(await style.inputValue(), preset);
  }
  await button('Chart this table', table).click();
  assert.match(await input.inputValue(), /"A, B",30,1/);
  await button('Insert Chart', dialog).click();
  assert.deepEqual((await types()).slice(2, 5), ['academicFigure', 'academicTable', 'academicFigure']);

  await editor.evaluate(el => {
    const p = el.querySelector(':scope > p');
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
  const encoded = await page.evaluate(async () => {
    const { buildDocxBlob } = await import('/src/utils/exporters.ts');
    const state = JSON.parse(localStorage.getItem('scholardraft_active_doc_v4'));
    const { blob } = await buildDocxBlob(state);
    const reader = new FileReader();
    return new Promise(resolve => {
      reader.onload = () => resolve(reader.result.split(',')[1]);
      reader.readAsDataURL(blob);
    });
  });
  const files = unzipSync(Buffer.from(encoded, 'base64'));
  const xml = new TextDecoder().decode(files['word/document.xml']);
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
  await table.locator('td input').first().click();
  await button('Chart this table', table).click();
  await dialog.getByLabel('Value series').selectOption({ label: 'Latency (ms)' });
  await button('Stacked', dialog).click();
  assert.match(await dialog.getByRole('alert').textContent(), /error bars/);
  await button('Bar', dialog).click();
  await button('Hatched', dialog).click();
  await button('Insert Chart', dialog).click();
  await figure.locator('img').evaluate(img => img.decode());
  await page.waitForFunction(() => {
    const storage = document.querySelector('.paper-prose').editor.storage.academicPagination;
    return storage.timerId === null && storage.rafId === null && storage.alignId === null;
  });
  await figure.click();
  const chartBox = await figure.boundingBox();
  const editBox = await button('Edit Chart').boundingBox();
  assert.ok(Math.abs(chartBox.y - editBox.y) < 50, 'Chart controls stay with the figure');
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
