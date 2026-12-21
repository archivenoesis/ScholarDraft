import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { once } from 'node:events';
import { chromium } from 'playwright-core';

test('editing inside node fields, typing bursts and returning to a paper', async (t) => {
  const server = express().use(express.static('dist')).listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' });
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 1480, height: 950 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('http://127.0.0.1:' + server.address().port + '/?template=ieee');
  const prose = page.locator('.paper-prose');
  await prose.evaluate((el) => {
    const editor = el.editor;
    const header = structuredClone(editor.getJSON().content[0]);
    header.attrs.data.authors[0].name = 'Alpha Omega';
    const table = {
      type: 'academicTable',
      attrs: {
        title: 'Alpha Omega',
        headerRows: [[{ text: 'Alpha Omega', colSpan: 1, rowSpan: 1 }]],
        rows: [['Alpha Omega']],
      },
    };
    editor.commands.setContent({
      type: 'doc',
      content: [
        header,
        table,
        ...Array.from({ length: 45 }, () => ({
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Testing paragraphs in a multi-page research manuscript. '.repeat(5) },
          ],
        })),
      ],
    });
  });
  await page
    .getByRole('button', { name: /Edit Authors & Affiliations/ })
    .first()
    .click();
  const results = [];
  for (const field of [
    page.getByPlaceholder('Full Name').first(),
    page.getByLabel('Table title', { exact: true }),
    page.getByLabel('Header row 1, column 1', { exact: true }),
    page.getByLabel('Row 1, column 1', { exact: true }),
  ]) {
    await field.click();
    await field.evaluate((el) => el.setSelectionRange ? el.setSelectionRange(5, 5) : el.firstChild.editor.commands.setTextSelection(5));
    await page.keyboard.type('123');
    await page.waitForTimeout(120);
    results.push(await field.evaluate((el) => el.setSelectionRange ? [el.value, el.selectionStart] : [el.textContent,el.firstChild.editor.state.selection.from]));
  }
  console.log(results);
  await prose.evaluate((el) => {
    el.editor.commands.focus('end');
    // Measure in the page. A busy test runner can wake up after the save
    // even when it requested a shorter wait.
    window.writeDelays = [];
    let lastInput = performance.now();
    el.addEventListener('beforeinput', () => { lastInput = performance.now(); }, true);
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, val) {
      if (key === 'scholardraft_active_doc_v4') {
        window.writeDelays.push(Math.round(performance.now() - lastInput));
      }
      return original.call(this, key, val);
    };
  });
  await page.waitForTimeout(650);
  const burst = 'Quick brown fox jumps over the lazy dog. ';
  const start = Date.now();
  await page.keyboard.type(burst);
  const writes = await page.evaluate(() => window.writeDelays.length);
  console.log(
    'Typing',
    burst.length,
    'characters took',
    Date.now() - start,
    'ms, active document writes:',
    writes,
  );
  const other = await page.context().newPage();
  await other.bringToFront();
  await page.bringToFront();
  await page.keyboard.type('Back!');
  await page.waitForFunction(
    (text) => localStorage.getItem('scholardraft_active_doc_v4')?.includes(text),
    burst + 'Back!',
    { timeout: 12000 },
  );
  const delays = await page.evaluate(() => window.writeDelays);
  assert.ok(delays.length && delays.every(ms => ms >= 5000),
    'expected five seconds of inactivity before each draft write, got ' + delays.join(', ') + ' ms');
  assert.deepEqual(results, Array(4).fill(['Alpha123 Omega', 8]));
  const saved = await page.evaluate(
    () => JSON.parse(localStorage.getItem('scholardraft_active_doc_v4')).editorJson.content,
  );
  assert.deepEqual(
    [
      saved[0].attrs.data.authors[0].name,
      saved[1].attrs.title,
      saved[1].attrs.headerRows[0][0].text,
      saved[1].attrs.rows[0][0],
    ],
    Array(4).fill('Alpha123 Omega'),
  );
  assert.equal(writes, 0, 'no draft writes during a short typing burst');
  // Headless Chrome need not hide background tabs. Exercise the desktop
  // lifecycle callbacks explicitly, including close before the save timer.
  const recovery = await prose.evaluate((el) => {
    const writes = [];
    window.scholarDesktop = { saveRecoverySync: (payload) => writes.push(payload.activeDoc.editorJson) };
    try {
      el.editor.commands.insertContent('Hidden');
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
      const onSwitch = writes.length;
      delete document.visibilityState;
      document.dispatchEvent(new Event('visibilitychange'));
      el.editor.commands.insertContent('Closing');
      window.dispatchEvent(new Event('pagehide'));
      return {
        onSwitch,
        onClose: writes.length,
        latest: JSON.stringify(writes).includes('Back!HiddenClosing'),
      };
    } finally {
      delete document.visibilityState;
      delete window.scholarDesktop;
    }
  });
  assert.deepEqual(recovery, { onSwitch: 0, onClose: 1, latest: true });

  // Check actual layout work, independent of CPU speed or browser startup.
  await prose.evaluate(el => {
    const p = text => ({type:'paragraph',content:[{type:'text',text}]});
    el.editor.commands.setContent({type:'doc',content:[
      {type:'bulletList',content:[{type:'listItem',content:[p('Short item')]}]},
      p('Above the table'),
      {type:'academicTable',attrs:{id:'wide',span:'full',title:'Results',rows:[['A','B','C']]}},
      ...Array.from({length:40},()=>p('A sentence with supporting information. '.repeat(5))),
    ]});
    window.passes = 0;
    new MutationObserver(records => { window.passes += records.filter(r => r.oldValue === null).length; })
      .observe(el,{attributes:true,attributeOldValue:true,attributeFilter:['data-measuring']});
  });
  for (const selector of ['li p',':scope > p','.rich-cell[aria-label="Row 1, column 1"]']) {
    await prose.locator(selector).first().click();
    await page.keyboard.press('End');
    await page.waitForTimeout(450);
    await page.evaluate(()=>{window.passes=0;});
    await page.keyboard.type(' abcdefghij',{delay:20});
    await page.waitForTimeout(100);
    const passes = await page.evaluate(()=>window.passes);
    assert.ok(passes < 4, selector+' caused '+passes+' full pagination passes without wrapping');
  }
  assert.deepEqual(errors, []);
});

test('a minute of uninterrupted editing defers draft writes and automatic snapshots until idle', async t => {
  const server = express().use(express.static('dist')).listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const browser = await chromium.launch({channel: process.env.BROWSER_CHANNEL || 'chrome'});
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.route('https://**/*', route => route.abort());
  const start = Date.now();
  await page.clock.install({time: new Date(start)});
  await page.clock.pauseAt(new Date(start + 60000));
  await page.goto('http://127.0.0.1:' + server.address().port + '/?template=blank');
  await page.locator('.paper-prose').evaluate(el => {
    const editor = el.editor;
    const read = editor.getJSON.bind(editor);
    window.snapshots = 0;
    editor.getJSON = () => { window.snapshots++; return read(); };
    window.edit = () => editor.commands.insertContent('x');
  });
  for (let i = 0; i < 250; i++) {
    await page.evaluate(() => window.edit());
    await page.clock.fastForward(250);
  }
  const saved = () => page.evaluate(() => localStorage.getItem('scholardraft_active_doc_v4'));
  assert.equal(await page.evaluate(() => window.snapshots), 0);
  assert.equal(await saved(), null);
  await page.clock.fastForward(4749);
  assert.equal(await saved(), null);
  await page.clock.fastForward(1);
  assert.ok((await saved())?.includes('x'.repeat(250)), 'The idle save contains every edit');
});
