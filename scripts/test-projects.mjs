import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

test('File actions isolate projects and Paper Parts restores deleted content', async t => {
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
    window.files = [];
    window.showSaveFilePicker = async ({ suggestedName }) => {
      const file = {
        name: suggestedName, writes: 0,
        createWritable: async () => ({
          write: data => { file.data = data; file.writes++; }, close: () => {},
        }),
        getFile: () => new File([file.data], file.name),
      };
      window.files.push(file);
      return file;
    };
    window.showOpenFilePicker = async () => [window.files[0]];
  });
  await page.goto(server.resolvedUrls.local[0]);
  const editor = page.locator('.paper-prose');
  const button = name => page.getByRole('button', { name, exact: true });
  const menu = async (name, item) => {
    await button(name).click();
    await button(item).click();
  };
  const doc = () => editor.evaluate(el => el.editor.getJSON().content);
  const projects = page.locator('[data-recent-project]');
  await page.getByText('No recent projects yet').waitFor();
  assert.equal(await editor.count(), 0);
  await button('New Project').click();
  await page.getByLabel('Project name').fill('Study One');
  await button('Create Project').click();
  await editor.press('Control+End');
  await page.keyboard.type('First project');
  await button('Save').click();
  await page.keyboard.press('Control+s');
  assert.deepEqual(await page.evaluate(() => window.files.map(f => f.writes)), [2]);
  await editor.press('Control+End');
  await page.keyboard.type(' extra');
  await menu('File', 'New Project');
  await page.getByLabel('Project name').fill('Study Two');
  await button('Create Project').click();
  await editor.press('Control+z');
  assert.equal(await editor.innerText().then(s => s.trim()), '');
  for (const part of ['References', 'Abstract & Keywords', 'Title & Authors']) {
    await menu('Paper Parts', 'Insert ' + part);
  }
  const types = (await doc()).map(n => n.type);
  assert.deepEqual(types.filter(n => n !== 'paragraph'), ['paperHeader', 'abstractBlock', 'referencesBlock']);
  await editor.evaluate(el => {
    const ed = el.editor;
    const data = { ...ed.state.doc.firstChild.attrs.data, title: 'Recovered title' };
    ed.view.dispatch(ed.state.tr.setNodeMarkup(0, undefined, { data }));
    ed.commands.setNodeSelection(0);
    ed.commands.deleteSelection();
  });
  await button('Save').click();
  assert.deepEqual(await page.evaluate(() => window.files.map(f => f.writes)), [2, 1]);
  assert.equal(await page.evaluate(() => window.files[1].data.includes('Recovered title')), false);
  const reopen = async () => {
    await menu('File', 'Recent Projects');
    await page.getByRole('dialog').getByRole('button', { name: 'Open', exact: true }).click();
  };
  await reopen();
  assert.match(await editor.innerText(), /First project extra/);
  await reopen();
  await menu('Paper Parts', 'Restore Title & Authors');
  await menu('Paper Parts', 'Go to Title & Authors');
  assert.deepEqual((await doc()).map(n => n.type), types);
  assert.equal((await doc())[0].attrs.data.title, 'Recovered title');
  await menu('File', 'Save As…');
  await page.keyboard.press('Control+o');
  await page.waitForFunction(() => document.querySelector('.paper-prose')?.innerText.includes('First project'));
  assert.doesNotMatch(await editor.innerText(), /extra/);
  await page.keyboard.press('Control+s');
  assert.deepEqual(await page.evaluate(() => window.files.map(f => f.writes)), [3, 1, 1]);
  await page.evaluate(() => { window.files[0].data = '{}'; });
  const invalid = new Promise(resolve => page.once('dialog', async dialog => {
    const message = dialog.message();
    await dialog.accept();
    resolve(message);
  }));
  await menu('File', 'Open File…');
  assert.match(await invalid, /valid ScholarDraft project/);
  assert.match(await editor.innerText(), /First project/);
  await menu('File', 'Save & Exit');
  await button('New Project').click();
  await button('Create Project').click();
  await editor.press('Control+End');
  await page.keyboard.type('Resumed after reload');
  await page.reload();
  await projects.first().waitFor();
  assert.equal(await editor.count(), 0);
  assert.match(await projects.first().innerText(), /Untitled project/);
  const recent = () => page.evaluate(() => JSON.parse(localStorage.getItem('scholardraft_saved_papers_v1')).map(p => [p.id, p.updatedAt]));
  const before = await recent();
  await page.reload();
  await projects.first().waitFor();
  assert.deepEqual(await recent(), before);
  await page.getByLabel('Search projects').fill('Study Two');
  assert.equal(await projects.count(), 1);
  await page.getByLabel('Search projects').fill('');
  await projects.first().click();
  await page.waitForFunction(() => document.querySelector('.paper-prose')?.innerText.includes('Resumed after reload'));
  await button('Home').click();
  await projects.first().waitFor();
  assert.equal(await editor.count(), 0);
  await button('Open Study Two').click();
  assert.ok((await doc()).some(n => n.type === 'referencesBlock'));
  await button('Home').click();
  await button('More options for Study Two').click();
  page.once('dialog', dialog => dialog.accept());
  await button('Delete local draft').click();
  await button('Open Study Two').waitFor({ state: 'hidden' });
  await page.reload();
  await projects.first().waitFor();
  assert.equal(await button('Open Study Two').count(), 0);
  assert.equal(await projects.count(), before.length - 1);
  assert.deepEqual(errors, []);
});
