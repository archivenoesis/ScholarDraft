import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

test('Snapshots, readiness and non-destructive restore', async t => {
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false } });
  t.after(() => server.close());
  await server.listen();
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1480, height: 900 } });
  page.setDefaultTimeout(18000);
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

  await page.getByText('No recent projects yet').waitFor();
  assert.equal(await editor.count(), 0);
  await button('New Project').click();
  await page.getByLabel('Project name').fill('Study One');
  await button('Create Project').click();
  await editor.press('Control+End');
  await page.keyboard.type('First project');

  await menu('File','Version History');
  await page.getByLabel('Version name').fill('Initial');
  await button('Save version').click();
  await page.locator('select[aria-label="Earlier version"] option').filter({hasText:'Initial'}).waitFor({state:'attached'});
  await button('Close').click();
  await editor.press('Control+End');
  await page.keyboard.type(' TODO dataset data-set');
  await menu('File','Manuscript Readiness');
  await page.getByText('Review “TODO”',{exact:false}).waitFor();
  await page.getByText('Review spelling',{exact:false}).waitFor();
  const max=page.getByRole('spinbutton').first();
  await max.fill('1');
  await page.getByText(/Over by .* words/).waitFor();
  const download=page.waitForEvent('download');
  await button('Export report').click();
  assert.equal((await download).suggestedFilename(),'manuscript-readiness.txt');
  await page.getByText(/Review spelling/).click();
  await page.getByRole('dialog').waitFor({state:'detached'});
  await menu('File','Version History');
  await page.getByLabel('Earlier version',{exact:true}).selectOption({index:0});
  const earlier=page.getByLabel('Earlier version',{exact:true});
  const index=await earlier.locator('option').evaluateAll(items=>items.findIndex(el=>el.textContent.includes('Initial')));
  await earlier.selectOption({index});
  await page.getByText('+ First project TODO dataset data-set',{exact:true}).waitFor();
  await button('Restore earlier version as new project').click();
  await page.waitForFunction(()=>document.querySelector('.paper-prose')?.innerText.trim()==='First project');
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('scholardraft_saved_papers_v1')));
  assert.equal(saved.length,2);
  assert.notEqual(saved[0].id,saved[1].id);
  assert.match(JSON.stringify(saved[1].docState.editorJson),/TODO dataset/);
  assert.doesNotMatch(JSON.stringify(saved[0].docState.editorJson),/TODO dataset/);
  await menu('File','Version History');
  await page.getByText('Loading versions',{exact:false}).waitFor({state:'detached'});
  assert.equal(await page.locator('dialog option').filter({hasText:'Initial'}).count(),0);
  const retention=await page.evaluate(async paper=>{
    const {versions,readVersion}=await import('/src/utils/versions.ts');
    const id='retention-test';
    await versions(id,{paper,name:'Keep'});
    for(let i=0;i<12;i++)await versions(id,{name:'',paper:{...paper,version:i}});
    await versions(id,{name:'',paper:{...paper,version:11,lastSavedAt:'updated'}});
    const rows=await versions(id);
    if(rows.some(r=>'paper' in r))throw Error('Listing history loaded paper content');
    if((await readVersion(rows[0])).version!==11)throw Error('Incorrect latest snapshot');
    await versions(id,'clear');
    return [rows.length,rows.filter(r=>r.name==='Keep').length,(await versions(id)).length];
  },saved[0].docState);
  assert.deepEqual(retention,[11,1,0]);
  assert.deepEqual(errors,[]);
});
