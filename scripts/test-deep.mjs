import {deepVersion} from '../src/research/offline.mjs';
import {existsSync,readFileSync} from 'node:fs';

import {once} from 'node:events';
import {chromium} from 'playwright-core';
import express from 'express';
import Papa from 'papaparse';
import assert from 'node:assert/strict';
import test from 'node:test';
import {checkReport} from './check-report.mjs';
import spec from '../src/research/deep-manifest.json' with {type:'json'};
test('offline Deep and Hybrid scans, explanations, temporary highlights and model lifecycle', {timeout:160000}, async t=>{
  const app=express();
  app.use('/editor',express.static(process.env.DEEP_DIR??'dist-desktop'));
  const server=app.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.closeAllConnections();server.close();});
  const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome'});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:1460,height:1020}});
  const errors=[],requests=[];
  page.setDefaultTimeout(20000);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>requests.push(r.url()));
  const asset='release/models/'+spec.filename;
  await page.route('https://**/*',r=>r.abort());
  const base=spec.filename;
  const url='http://127.0.0.1:'+server.address().port+'/editor/?template=blank';
  const button=name=>page.getByRole('button',{name,exact:true});
  const panel=page.getByRole('region',{name:'Research AI Check'});
  const editor=page.locator('.paper-prose');
  const open=async()=>{await page.goto(url);await button('AI Check').click();await button('Deep').click();};
  const set=async html=>editor.evaluate((el,h)=>el.editor.commands.setContent(h),html);
  const finished=async()=>{
    await Promise.race([panel.getByText('Paper results').waitFor({timeout:60000}),
      panel.getByRole('alert').waitFor({timeout:60000}).then(async()=>{throw Error(await panel.getByRole('alert').innerText())})]);
  };
  await open();
  assert.ok(!requests.some(x=>x.endsWith(base)));
  const file=panel.getByLabel('Deep model ZIP');
  // A file with the correct name and byte length must still fail SHA-256.
  await file.evaluate((input,{bytes,filename})=>{
    const files=new DataTransfer();
    files.items.add(new File([new Uint8Array(bytes)],filename,{type:'application/zip'}));
    input.files=files.files;
    input.dispatchEvent(new Event('change',{bubbles:true}));
  },spec);
  await panel.getByRole('alert').waitFor();
  assert.equal(await button('Check paper').count(),0);
  await file.setInputFiles(asset);
  await button('Check paper').waitFor();
  await open();
  await button('Check paper').waitFor();
  const abstract='Measurements from the study site were compared with those of a nearby control site during the spring. '.repeat(8);
  const html='<h2>Confidential title</h2><p>Very short sample.</p><h2>Abstract</h2><p>'+abstract+'</p><h2>References</h2><p>Excluded text</p>';
  await set(html);
  const doc=await editor.evaluate(el=>el.editor.getJSON());
  await page.context().setOffline(true);
  const sent=requests.length;
  await button('Check paper').click();
  await finished();
  const deep=await panel.getByRole('status').innerText();
  assert.match(deep,/\/ 100/);
  await panel.getByText('Why this score?',{exact:true}).click();
  await panel.getByText('Wording consistency').waitFor();
  await panel.getByText('Strongest neural passages').waitFor();
  await panel.getByText('Wording effects on Deep').waitFor();
  await panel.getByText(/^Neural \d+%$/).waitFor();
  await button('Highlight sections').click();
  await editor.locator('[class*="research-"]').first().waitFor();
  assert.deepEqual(await editor.evaluate(el=>el.editor.getJSON()),doc);
  await button('Hybrid').click();
  await panel.getByText('English v2 · On device').waitFor();
  await button('Check paper').click();
  await finished();
  await panel.getByText('Section agreement').waitFor();
  const [exported]=await Promise.all([page.waitForEvent('download'),button('Export scores (.csv)').click()]);
  const csv=readFileSync(await exported.path(),'utf8');
  const parsed=Papa.parse(csv,{header:true});
  assert.deepEqual(parsed.errors,[]);
  assert.equal(parsed.data.length,2);
  assert.equal(parsed.data[0].Band,'skipped');
  assert.equal(parsed.data[1]['Deep version'],spec.version);
  assert.equal(parsed.data[1]['Deep scoring version'],deepVersion);
  assert.ok(+parsed.data[1]['Deep neural weight (%)']>0);
  assert.ok(deep.includes(parsed.data[1]['Deep (0-100)']));
  assert.match(parsed.data[1]['Wording consistency (%)'],/^\d+\.\d$/);
  assert.ok(!csv.includes('Confidential title')&&!csv.includes(abstract.slice(10,50)));
  const report=await checkReport(page,'Hybrid');
  assert.match(report,/Hybrid results.*Passage 01.*Skipped.*Passage 02.*Model scores.*Deep weights.*Neural evidence/);
  assert.ok(report.includes(parsed.data[1]['Deep (0-100)']));
  assert.ok(!report.includes('Confidential title')&&!report.includes(abstract.slice(10,50)));
  await panel.getByText('Why this score?',{exact:true}).click();
  await panel.getByText('Wording effects on Standard').waitFor();
  await panel.locator('xpath=..').screenshot({path:'coverage/deep-results-ui.png'});
  assert.deepEqual(requests.slice(sent).filter(u=>/^https?:/.test(u)),[]);
  await set('<p>'+abstract+'</p>');
  await panel.getByText(/Text changed/).waitFor();
  await button('Check paper').click();
  await button('Cancel').click();
  await button('Check paper').waitFor();
  assert.equal(await panel.getByText('Paper results').count(),0);
  await button('Deep').click();
  await editor.evaluate(el=>el.editor.commands.setTextSelection({from:1,to:el.editor.state.doc.content.size-1}));
  await button('Check selection').click();
  await panel.getByText('Selection results').waitFor({timeout:60000});
  await panel.getByText('Why this score?',{exact:true}).click();
  await panel.getByText(/^Neural \d+%$/).waitFor();
  await panel.getByText('Body text check',{exact:true}).waitFor();
  await panel.getByText('Wording alone',{exact:true}).waitFor();
  const [selectionExport]=await Promise.all([page.waitForEvent('download'),button('Export scores (.csv)').click()]);
  const [selected]=Papa.parse(readFileSync(await selectionExport.path(),'utf8'),{header:true}).data;
  assert.equal(selected.Scope,'Selection');
  const selectedReport=await checkReport(page,'Deep');
  assert.match(selectedReport,/Editor selection.*Deep cross-check.*Neural evidence/);
  assert.ok(+selected['Section classifier share of wording (%)']>0);
  assert.match(selected['Independent wording signal'],/^\d+\.\d$/);
  assert.match(selected['Combined Deep signal before wording check'],/^\d+\.\d$/);
  assert.deepEqual(requests.slice(sent).filter(u=>/^https?:/.test(u)),[]);
  await page.context().setOffline(false);
  await button('Remove Deep').click();
  // Test the Electron bridge without a browser-facing model mirror.
  const bridgeFile=await page.evaluateHandle(()=>{
    const input=document.createElement('input');
    input.type='file';
    return input;
  });
  await bridgeFile.asElement().setInputFiles(asset);
  await bridgeFile.evaluate(input=>{
    const zip=input.files[0];
    window.scholarDesktop={
      onMenuCommand:()=>()=>{},
      getAppInfo:async()=>({version:'test'}),
      downloadDeepModel:async progress=>{
        const bytes=await zip.arrayBuffer();
        progress(100);
        return bytes;
      }
    };
  });
  await bridgeFile.dispose();
  await panel.getByRole('button',{name:/^Download Deep/}).click();
  await button('Check paper').or(panel.getByRole('alert')).first().waitFor({timeout:60000}).catch(error=>{
    throw new Error(errors.join('\n')||error.message);
  });
  assert.deepEqual(await panel.getByRole('alert').allTextContents(),[]);
  assert.ok(await button('Check paper').isVisible());
  assert.equal(requests.filter(u=>u.endsWith(base)).length,0);
  await button('Remove Deep').click();
  await button('Standard').click();
  await button('Check paper').waitFor();
  await open();
  await button('Import Deep ZIP').waitFor();
  assert.deepEqual(errors,[]);
});
