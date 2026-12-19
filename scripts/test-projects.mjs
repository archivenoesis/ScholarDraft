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
  await menu('Paper Parts','Header & Footer');
  await page.getByLabel('header left',{exact:true}).fill('Study One only');
  await button('Apply').click();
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
  assert.equal(await page.locator('[data-page-area=header]').count(),0);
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
  assert.equal(await page.locator('[data-page-area=header]').first().textContent(),'Study One only');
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

test('Save keeps the original file after reopening and section numbers follow document order', async t => {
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
  const url = server.resolvedUrls.local[0];
  const editor = page.locator('.paper-prose');
  const button = name => page.getByRole('button', { name, exact: true });
  const headings = () => editor.locator('h2,h3').allTextContents();
  await page.addInitScript(() => {
    window.prompts = 0;
    window.file = async name => (await navigator.storage.getDirectory()).getFileHandle(name, { create: true });
    window.showOpenFilePicker = async () => [await window.file('original.json')];
    window.showSaveFilePicker = async () => {
      window.prompts++;
      return window.file('copy.json');
    };
  });
  await page.goto(url);
  await page.evaluate(async () => {
    const handle = await window.file('original.json');
    const stream = await handle.createWritable();
    await stream.write(JSON.stringify({
      version: 1, templateId: 'ieee', references: [], paperSize: 'letter', citationStyle: 'ieee',
      filenameMeta: { useAutoConvention: false, customTitle: 'Test draft' },
      editorJson: { type: 'doc', content: [
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'I. START' }] },
        { type: 'paragraph' },
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'II. END', marks: [{type: 'bold'}] }] },
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'ACKNOWLEDGMENT' }] },
      ] },
    }));
    await stream.close();
  });
  await button('Open File').click();
  const checkOpeningCaret = async () => {
    await page.waitForFunction(() => {
      const el=document.querySelector('.paper-prose');
      const sel=getSelection();
      return el && el===document.activeElement && sel.isCollapsed && el.contains(sel.anchorNode) &&
        !el.classList.contains('ProseMirror-hideselection') && sel.getRangeAt(0).getBoundingClientRect().height>0;
    },null,{timeout:4000});
  };
  await checkOpeningCaret();
  const insert = async () => {
    await editor.evaluate(el => el.editor.commands.setTextSelection(el.editor.state.doc.firstChild.nodeSize + 1));
    await button('Section').click();
  };
  await insert();
  assert.deepEqual(await headings(), ['I. START', 'II. NEW SECTION', 'III. END', 'ACKNOWLEDGMENT']);
  assert.equal(await editor.locator('h2 strong').innerText(), 'III. END');
  await page.keyboard.press('Control+s');
  const read = name => page.evaluate(async name => JSON.parse(await (await (await window.file(name)).getFile()).text()), name);
  await button('Saved').waitFor();
  assert.ok(JSON.stringify(await read('original.json')).includes('III. END'));
  await page.reload();
  await button('Open Test draft').click();
  await checkOpeningCaret();
  await editor.focus();
  await editor.evaluate(el => {
    const from = el.editor.state.doc.firstChild.nodeSize + 1;
    el.editor.commands.setTextSelection({ from, to: from + 2 });
  });
  await page.waitForFunction(() => window.getSelection().toString() === 'II');
  await page.keyboard.press('Backspace');
  assert.deepEqual(await headings(), ['I. START', 'NEW SECTION', 'II. END', 'ACKNOWLEDGMENT']);
  await page.keyboard.press('Control+z');
  assert.deepEqual(await headings(), ['I. START', 'II. NEW SECTION', 'III. END', 'ACKNOWLEDGMENT']);
  await page.keyboard.press('Control+y');
  await button('Save').click();
  await button('Saved').waitFor();
  assert.equal(await page.evaluate(() => window.prompts), 0);
  const original = await read('original.json');
  assert.equal(original.editorJson.content[2].content[0].text, 'II. END');
  await button('Save').waitFor();
  await button('File').click();
  await button('Save As…').click();
  await button('Saved').waitFor();
  await button('Save').waitFor();
  await editor.press('Control+End');
  await page.keyboard.type('Extra');
  await page.keyboard.press('Control+s');
  await button('Saved').waitFor();
  assert.ok(JSON.stringify(await read('copy.json')).includes('Extra'));
  assert.deepEqual(await read('original.json'), original);
  assert.equal(await page.evaluate(() => window.prompts), 1);
  // A revoked write permission must not silently open Save As or save another copy.
  await page.evaluate(() => {
    FileSystemFileHandle.prototype.createWritable = async () => { throw new DOMException('Denied', 'NotAllowedError'); };
  });
  const warning = page.waitForEvent('dialog');
  const save = page.keyboard.press('Control+s');
  const dialog = await warning;
  assert.match(dialog.message(), /write access/);
  await dialog.accept();
  await save;
  assert.equal(await page.evaluate(() => window.prompts), 1);
  await page.goto(url + '?template=imrad');
  await editor.evaluate(el => el.editor.commands.setContent('<h2>1. First</h2><p></p><h2>2. Last</h2><h3>2.1 Results</h3>'));
  await insert();
  assert.deepEqual(await headings(), ['1. First', '2. New Section', '3. Last', '3.1 Results']);
  await page.keyboard.press('Control+z');
  assert.deepEqual(await headings(), ['1. First', '2. Last', '2.1 Results']);
  await editor.focus();
  await editor.evaluate(el => el.editor.commands.setTextSelection(4));
  await page.keyboard.press('Backspace');
  assert.deepEqual(await headings(), ['First', '1. Last', '1.1 Results']);
  await editor.evaluate(el => el.editor.commands.setContent('<h2>1. First</h2><p></p><h2>2. Last</h2><h3>2.1 Results</h3>'));
  await insert();
  await editor.evaluate(el => {
    const { doc } = el.editor.state;
    const from = doc.firstChild.nodeSize;
    el.editor.commands.deleteRange({ from, to: from + doc.child(1).nodeSize });
  });
  assert.deepEqual(await headings(), ['1. First', '2. Last', '2.1 Results']);

  await button('Insert').click();
  assert.deepEqual(await page.locator('.insert-pop button').evaluateAll(items => items.map(b => b.ariaLabel)),
    ['Insert Table', 'Import Figure', 'Insert Chart', 'Equation', 'Insert Algorithm']);
  await page.keyboard.press('Escape');
  const part = async name => {
    await button('Paper Parts').click();
    await button(name).click();
  };
  await editor.evaluate(el => {
    el.editor.commands.setContent('<p>First line</p>');
    el.editor.commands.setTextSelection({ from: 1, to: 6 });
  });
  await part('Footnote');
  await page.getByLabel('Footnote text').fill('Source note');
  await page.getByRole('dialog').getByRole('button', { name: 'Insert' }).click();
  await page.locator('.paper-notes').waitFor();
  await editor.evaluate(el => el.editor.commands.setTextSelection(7));
  await part('Page break');
  await page.locator('[data-page-card]').nth(1).waitFor();
  assert.deepEqual(await editor.evaluate(el => el.editor.state.doc.content.content.map(n => n.textContent)),
    ['First', '', ' line']);
  await part('Insert Appendix');
  await page.keyboard.type('Data');
  await page.keyboard.press('Alt+Shift+p');
  await page.keyboard.type('Methods');
  assert.deepEqual(await headings(), ['Appendix A. Data', 'Appendix B. Methods']);
  assert.deepEqual(errors, []);
});

test('running headers and footers persist and use actual page numbers in PDF and Word',async t=>{
  const server=await createServer({server:{host:'127.0.0.1',port:0,hmr:false}});
  t.after(()=>server.close());
  await server.listen();
  const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome'});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:1480,height:900}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(15000);
  await page.route('https://**/*',route=>route.abort());
  const editor=page.locator('.paper-prose');
  const button=name=>page.getByRole('button',{name,exact:true});
  const open=async()=>{
    await button('Paper Parts').click();
    await button('Header & Footer').click();
  };
  await page.goto(server.resolvedUrls.local[0]+'?template=blank');
  await editor.evaluate(el=>el.editor.commands.setContent({type:'doc',content:[
    {type:'paragraph',content:[{type:'text',text:'First page'}]},
    {type:'manualBreak'},
    {type:'paragraph',content:[{type:'text',text:'Second page'}]},
  ]}));
  await page.locator('[data-page-card]').nth(1).waitFor();
  await open();
  await page.getByLabel('header left',{exact:true}).fill('Too long '.repeat(30));
  assert.ok(await button('Apply').isDisabled());
  await page.getByLabel('header left',{exact:true}).fill('Study "A"');
  await page.getByLabel('header right',{exact:true}).fill('Draft');
  const center=page.getByLabel('footer center',{exact:true});
  await center.fill('Page ');
  await button('Page number').click();
  await page.keyboard.type(' of ');
  await button('Page count').click();
  assert.equal(await center.inputValue(),'Page {page} of {pages}');
  await button('Apply').click();
  const footer=page.locator('[data-page-area=footer]');
  await footer.nth(1).waitFor();
  assert.deepEqual(await footer.allTextContents(),['Page 1 of 2','Page 2 of 2']);
  await page.waitForFunction(()=>localStorage.getItem('scholardraft_active_doc_v4')?.includes('Study'));
  const {getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs');
  async function print(){
    const task=getDocument({data:new Uint8Array(await page.pdf({preferCSSPageSize:true})),verbosity:0,useSystemFonts:true});
    try{
      const doc=await task.promise;
      assert.equal(doc.numPages,2);
      return await Promise.all([1,2].map(async n=>(await (await doc.getPage(n)).getTextContent()).items.map(i=>i.str).join(' ')));
    }finally{await task.destroy();}
  }
  const pages=await print();
  for(const [i,text] of pages.entries()){
    assert.ok(text.includes('Study "A"')&&text.includes('Draft')&&text.includes('Page '+(i+1)+' of 2'),text);
  }
  await open();
  await page.getByLabel('Skip first page').check();
  await button('Apply').click();
  await footer.nth(1).waitFor({state:'detached'});
  assert.deepEqual(await footer.allTextContents(),['Page 2 of 2']);
  const skipped=await print();
  assert.ok(!skipped[0].includes('Study')&&!skipped[0].includes('Page 1 of 2')&&skipped[1].includes('Page 2 of 2'));
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('scholardraft_active_doc_v4')).editorJson.attrs.pageHeaderFooter.skipFirst);
  const encoded=await page.evaluate(async()=>{
    const {buildDocxBlob}=await import('/src/utils/exporters.ts');
    const {blob}=await buildDocxBlob(JSON.parse(localStorage.getItem('scholardraft_active_doc_v4')));
    return btoa(String.fromCharCode(...new Uint8Array(await blob.arrayBuffer())));
  });
  const {unzipSync}=await import('fflate');
  const files=unzipSync(Buffer.from(encoded,'base64'));
  const xml=name=>new TextDecoder().decode(files['word/'+name+'.xml']);
  assert.match(xml('document'),/<w:titlePg/);
  assert.match(xml('header1'),/Study.*w:tab.*Draft/);
  assert.match(xml('footer1'),/\bPAGE\b.*NUMPAGES/);
  await open();
  await button('Clear all').click();
  await button('Apply').click();
  await footer.first().waitFor({state:'detached'});
  await editor.evaluate(el=>el.editor.commands.undo());
  await footer.first().waitFor();
  await page.goto(server.resolvedUrls.local[0]+'?template=apa');
  const running=page.getByPlaceholder('SHORTENED PAPER TITLE (MAX 50 CHARS)');
  await running.waitFor();
  await open();
  await button('Apply').click();
  await running.waitFor({state:'detached'});
  await page.locator('[data-page-area=header]').first().waitFor();
  assert.deepEqual(errors,[]);
});
