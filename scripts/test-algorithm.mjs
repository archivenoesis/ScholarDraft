import {readFile} from 'node:fs/promises';
import {unzipSync} from 'fflate';
import {chromium} from 'playwright-core';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'chrome'});
try{
 const page=await browser.newPage({viewport:{width:1400,height:930}});
 page.setDefaultTimeout(15000);
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message.slice(0,180)));
 page.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,120))});
 await page.context().setOffline(true);
 // Serve the production chunks on one local origin, even with the browser offline.
 if(!process.argv[2]){
   await page.route('http://127.0.0.1/**',route=>{
     const path=new URL(route.request().url()).pathname;
     if(path!=='/'&&!/^\/assets\/[\w.-]+$/.test(path))return route.abort();
     return route.fulfill({path:path==='/'?'dist/index.html':'dist'+path});
   });
 }
 const url=process.argv[2]?pathToFileURL(process.argv[2]).href:'http://127.0.0.1/';
 await page.goto(url+'?template=blank');
 const paper=page.locator('.paper-prose');
 await paper.waitFor();
 const btn=(name,p=page)=>p.getByRole('button',{name,exact:true});
 await paper.evaluate(el=>el.editor.commands.setContent('<p>Methods</p>'));
 await paper.click();await page.keyboard.press('End');
 await btn('Insert').click();
 await btn('Insert Algorithm').waitFor();
 assert.deepEqual(await page.locator('.insert-pop kbd').allTextContents(),
   ['Alt+Shift+T','Alt+Shift+F','Alt+Shift+G','Ctrl+=','Alt+Shift+A']);
 await btn('Insert Algorithm').click();
 const dialog=page.getByRole('dialog');
 await dialog.getByLabel('Caption').fill('Select maximum');
 const checkBaselines=async root=>{
   // Inline boxes with zero height sit on the first text baseline, even
   // when the step wraps or its number uses a smaller type size.
   const offsets=await root.locator('.sd-step').evaluateAll(rows=>rows.map(row=>{
     const copy=row.cloneNode(true);
     copy.style.cssText='position:absolute;visibility:hidden;width:9em';
     const markers=[...copy.children].map(cell=>{
       const marker=document.createElement('i');
       marker.style.display='inline-block';
       cell.prepend(marker);
       return marker;
     });
     row.after(copy);
     const [number,step]=markers.map(el=>el.getBoundingClientRect().top);
     copy.remove();
     return Math.abs(number-step);
   }));
   assert.ok(offsets.length && offsets.every(d=>d<0.5),'Algorithm number baseline offsets '+offsets);
 };
 await checkBaselines(dialog);
 await btn('Insert algorithm',dialog).click();
 const block=paper.locator('.sd-algorithm');
 await block.waitFor();
 assert.equal(await block.locator('.sd-step').count(),7);
 await checkBaselines(block);
 await page.emulateMedia({media:'print'});
 await checkBaselines(block);
 await page.emulateMedia({media:'screen'});
 const id=await block.evaluate(el=>JSON.parse(el.dataset.algorithm).id);
 assert.ok(id);
 await btn('Edit algorithm',block).click();
 await dialog.getByLabel('Caption').fill('Updated maximum');
 await btn('Save changes',dialog).click();
 await block.getByText('Updated maximum').waitFor();
 assert.equal(await block.evaluate(el=>JSON.parse(el.dataset.algorithm).id),id);
 await btn('Library').click();
 const articles=dialog.locator('article');
 const toggle=dialog.getByRole('switch',{name:'Algorithms'});
 assert.equal(await articles.count(),1);
 assert.equal(await articles.locator('.sd-step').count(),7);
 await checkBaselines(articles);
 await toggle.click();
 assert.equal(await articles.count(),0);
 await btn('Close library').click();
 await btn('Library').click();
 assert.equal(await toggle.getAttribute('aria-checked'),'false');
 await toggle.click();
 await btn('Show in paper').click();
 await page.waitForFunction(()=>document.activeElement?.classList.contains('paper-prose'));
 await block.evaluate(el=>{if(!el.classList.contains('ProseMirror-selectednode'))throw Error('Algorithm not selected')});
 await page.keyboard.press('Enter');
 assert.equal(await dialog.getByLabel('Caption').inputValue(),'Updated maximum');
 await btn('Cancel',dialog).click();
 await page.keyboard.press('Control+h');
 await page.getByLabel('Find text',{exact:true}).fill('best');
 await page.getByRole('search').getByText('1 of 4').waitFor();
 await page.waitForFunction(()=>CSS.highlights.get('paper-current')?.size===1);
 await page.getByLabel('Replace with').fill('largest');
 await btn('Replace all').click();
 await btn('Close find').click();
 assert.equal(await block.locator('.sd-step').filter({hasText:'largest'}).count(),4);
 await page.setViewportSize({width:390,height:800});
 await btn('Insert').click();
 const rect=await btn('Insert Algorithm').boundingBox();
 assert.ok(rect);
 assert.ok(rect.x>=0&&rect.x+rect.width<=390);
 await btn('Insert Algorithm').click();
 await btn('Cancel',dialog).click();
 assert.equal(await block.count(),1);
 await page.setViewportSize({width:1400,height:930});
 await paper.evaluate(el=>el.editor.commands.setContent(el.editor.getHTML()));
 await block.getByText('Updated maximum').waitFor();
 await btn('Edit algorithm',block).click();
 await btn('Remove algorithm',dialog).click();
 await block.waitFor({state:'detached'});
 await btn('Library').click();
 assert.equal(await articles.count(),1);
 await articles.getByText('Stored only').waitFor();
 await btn('Close library').click();
 await paper.evaluate(el=>el.editor.commands.undo());
 await block.getByText('Updated maximum').waitFor();
 await paper.evaluate(el=>el.editor.commands.redo());
 await block.waitFor({state:'detached'});
 const saved=await paper.evaluate(el=>el.editor.getJSON());
 assert.equal(saved.attrs.storedAssets.length,1);
 assert.equal(saved.attrs.storedAssets[0].attrs.id,id);
 // Exercise the project file path without writing a real user document.
 await page.evaluate(()=>{
   let data;
   const handle={name:'Library.json',createWritable:async()=>({
     write:async value=>{data=value},close:async()=>{}
   }),getFile:async()=>new File([data],'Library.json')};
   window.showSaveFilePicker=async()=>handle;
   window.showOpenFilePicker=async()=>[handle];
 });
 await paper.evaluate(el=>{window.previousEditor=el.editor});
 await btn('Save').click();
 await page.keyboard.press('Control+o');
 await page.waitForFunction(id=>{
   const editor=document.querySelector('.paper-prose')?.editor;
   return editor!==window.previousEditor&&editor?.state.doc.attrs.storedAssets?.[0]?.attrs.id===id;
 },id);
 await page.evaluate(()=>{delete window.showSaveFilePicker;delete window.showOpenFilePicker});

 await btn('Library').click();
 await btn('Insert at cursor').click();
 await block.getByText('Updated maximum').waitFor();
 await btn('Library').click();
 assert.equal(await articles.count(),1);
 await articles.getByText('In paper',{exact:true}).waitFor();
 await btn('Close library').click();
 await paper.click();
 await page.keyboard.press('Alt+Shift+KeyA');
 await dialog.getByLabel('Caption').waitFor();
 await btn('Cancel',dialog).click();
 await page.keyboard.press('Alt+Shift+KeyG');
 await btn('Insert Chart').waitFor();
 await btn('Cancel').click();
 for(const format of ['Markdown','Word']){
   await btn('Export').click();
   const download=page.waitForEvent('download');
   await page.getByRole('button',{name:new RegExp('Export '+format)}).click();
   const bytes=await readFile(await (await download).path());
   const text=format==='Word'?Buffer.from(unzipSync(bytes)['word/document.xml']).toString().replace(/<[^>]+>/g,''):bytes.toString();
   assert.ok(text.includes('Algorithm 1')&&text.includes('Updated maximum')&&text.includes('return largest'),format);
 }
 assert.deepEqual(errors,[]);
 console.log('PASS');
}finally{await browser.close()}
