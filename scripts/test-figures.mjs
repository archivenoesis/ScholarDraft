import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {createServer} from 'vite';
import {unzipSync} from 'fflate';

test('drag crops, resize on paper, frame individual pictures, reopen and export', {timeout:140000},async t=>{
  const server=await createServer({server:{host:'127.0.0.1',port:0,hmr:false}});
  await server.listen();
  t.after(()=>server.close());
  const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome'});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:1360,height:850}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(12000);
  await page.route('https://**/*',r=>r.abort());
  await page.goto(server.resolvedUrls.local[0]+'?template=blank');
  const editor=page.locator('.paper-prose');
  await editor.waitFor({timeout:30000});
  const button=(name,root=page)=>root.getByRole('button',{name,exact:true});
  const file=async(name,w,h,colors)=>{
    const url=await page.evaluate(([w,h,colors])=>{
      const c=document.createElement('canvas');c.width=w;c.height=h;
      const ctx=c.getContext('2d');
      colors.forEach((color,i)=>{ctx.fillStyle=color;ctx.fillRect(i*w/colors.length,0,w/colors.length,h)});
      return c.toDataURL();
    },[w,h,colors]);
    return {name,buffer:Buffer.from(url.split(',')[1],'base64'),mimeType:'image/png'};
  };
  const wide=await file('Overview.png',600,200,['#ce4629','#56a886','#254288']);
  const tall=await file('Detail.png',180,300,['#e7ad30','#a184be']);
  const load=async files=>{
    await button('Insert').click();await button('Import Figure').click();
    await page.getByLabel('Figure files').setInputFiles(files);
  };
  const drag=async(locator,x,y)=>{
    await locator.scrollIntoViewIfNeeded();
    const b=await locator.boundingBox();
    await page.mouse.move(b.x+b.width/2,b.y+b.height/2);
    await page.mouse.down();
    await page.mouse.move(b.x+b.width/2+x,b.y+b.height/2+y,{steps:8});
    await page.mouse.up();
  };
  const attrs=()=>editor.evaluate(e=>e.editor.getJSON().content.find(x=>x.type==='academicFigure').attrs);
  const first=editor.locator('figure img').first();
  const dialog=page.getByRole('dialog',{name:'Crop and resize'});
  await load([wide,tall]);
  const slot=button('Select picture 1');
  await slot.waitFor();
  await button('Fill').click();
  await drag(slot,-48,0);
  assert.ok(Number(await page.getByLabel('Horizontal',{exact:true}).inputValue())>50);
  await page.getByLabel('Zoom',{exact:true}).fill('140');
  const shape=page.getByLabel('Panel shape');
  await shape.selectOption('hug');
  const checkFrame=async (frame,ratio)=>{
    const bounds=await frame.boundingBox();
    const image=await frame.locator('img').boundingBox();
    assert.ok(Math.abs(bounds.width/bounds.height-ratio)<.01);
    for(const key of ['x','y','width','height'])assert.ok(Math.abs(bounds[key]-image[key])<.5,key);
  };
  await checkFrame(slot,3);
  await checkFrame(button('Select picture 2'),.6);
  await button('Select picture 2').click();
  await button('Rotate picture').click();
  await checkFrame(button('Select picture 2'),1/.6);
  await shape.selectOption('1');
  assert.equal(await page.getByLabel('Zoom',{exact:true}).inputValue(),'100');
  await page.getByLabel('Figure Caption').fill('Study overview');
  if(process.env.FIGURE_SHOTS)await page.getByRole('dialog').screenshot({path:'output/grid-check.png'});
  await button('Insert Figure').click();
  await first.waitFor();
  const grid=await attrs();
  assert.equal(grid.panels.items[0].zoom,140);
  assert.equal(grid.panels.items[1].rotation,90);
  assert.equal(grid.panels.items[0].fit,'cover');
  assert.equal(grid.caption,'Study overview');
  assert.ok(grid.panels.items[0].x>50);
  assert.deepEqual(await first.evaluate(async img=>{
    await img.decode();
    const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;
    const ctx=c.getContext('2d');ctx.drawImage(img,0,0);
    return [c.width,c.height,...[100,350,750].map(y=>Array.from(ctx.getImageData(1800,y,1,1).data))];
  }),[2400,Math.round(2400*1090/2030),[255,255,255,255],[231,173,48,255],[161,132,190,255]]);
  await editor.evaluate(e=>e.editor.commands.setContent(JSON.parse(JSON.stringify(e.editor.getJSON()))));
  await first.dblclick();
  await button('Select picture 2').click();
  await button('Earlier').click();
  await button('Cancel').click();
  assert.deepEqual((await attrs()).panels,grid.panels);
  await first.click();
  await button('Edit panels').click();
  await button('Select picture 2').click();
  await button('Earlier').click();
  await button('Update Figure').click();
  await page.getByRole('dialog').waitFor({state:'hidden'});
  assert.equal((await attrs()).panels.items[1].zoom,140);
  if(!await button('Crop & resize').isVisible())await first.click();
  if(process.env.FIGURE_SHOTS)await page.screenshot({path:'output/fig-click-check.png'});
  await button('Crop & resize').click();
  const region=dialog.locator('[data-grip="move"]');
  const box=await region.boundingBox();
  await drag(dialog.locator('[data-grip="w"]'),box.width/4,0);
  const left=()=>dialog.getByLabel('Left',{exact:true}).inputValue().then(Number);
  assert.ok(Math.abs(await left()-25)<1);
  await drag(region,-box.width/10,0);
  assert.ok(Math.abs(await left()-15)<1);
  if(process.env.FIGURE_SHOTS)await dialog.screenshot({path:'output/crop-check.png'});
  await button('Apply',dialog).click();
  assert.ok((await attrs()).originalSrc);
  assert.equal((await attrs()).panels.items[1].zoom,140);
  if(!await button('Resize figure from right').isVisible())await first.click();
  const before=await first.boundingBox();
  await drag(button('Resize figure from right'),-38,0);
  const after=await first.boundingBox();
  assert.ok(after.width<before.width-30);
  assert.ok(Math.abs(before.width/before.height-after.width/after.height)<.025);
  await drag(button('Resize figure from left'),0,-25);
  assert.ok((await first.boundingBox()).height<after.height-14);
  const data=await editor.evaluate(async e=>{
    const {buildDocxBlob}=await import('/src/utils/exporters.ts');
    const {blob}=await buildDocxBlob({editorJson:e.editor.getJSON(),templateId:'ieee',references:[],citationStyle:'ieee',filenameMeta:{customTitle:'Study'}});
    return new Promise(resolve=>{const r=new FileReader();r.onload=()=>resolve(r.result.split(',')[1]);r.readAsDataURL(blob)});
  });
  const xml=new TextDecoder().decode(unzipSync(Buffer.from(data,'base64'))['word/document.xml']);
  const size=xml.match(/wp:extent cx="(\d+)" cy="(\d+)"/);
  assert.ok(size&&Math.abs(size[1]/size[2]-after.width/after.height)<.03);
  await page.setViewportSize({width:390,height:700});
  await first.dblclick();
  const edit=page.getByRole('dialog',{name:'Edit Academic Figure'});
  await edit.waitFor();
  assert.ok(await edit.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await button('Cancel',edit).click();
  await page.setViewportSize({width:1360,height:850});
  await load([wide]);
  const imported=page.getByRole('dialog',{name:'Import Academic Figure'});
  await button('Crop & resize',imported).click();
  await dialog.waitFor();
  await button('1:1',dialog).click();
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  await imported.getByLabel('Alt text').fill('Map of the two sample sites');
  const [picker]=await Promise.all([page.waitForEvent('filechooser'),button('Add pictures',imported).click()]);
  await picker.setFiles(tall);
  await button('Select picture 2',imported).waitFor();
  assert.equal(await imported.getByLabel('Alt text').inputValue(),'Map of the two sample sites');
  await button('Cancel',imported).click();

  // Use a real project save and open, with only the file picker stubbed.
  await page.evaluate(()=>{
    window.showSaveFilePicker=async ({suggestedName})=>window.file={
      name:suggestedName,createWritable:async()=>({write:data=>window.saved=data,close:()=>{}}),
      getFile:()=>new File([window.saved],suggestedName),
    };
    window.showOpenFilePicker=async()=>[window.file];
  });
  await editor.evaluate(e=>e.editor.commands.setContent('<p>Before</p><p>After</p>'));
  await editor.evaluate(e=>e.editor.commands.setTextSelection(7));
  await load([wide]);
  await button('Free placement',imported).click();
  const layout=page.getByRole('group',{name:'Panel layout'});
  await layout.waitFor();
  await layout.evaluate(el=>el.style.zoom='0.8');
  const initial=await slot.boundingBox();
  await drag(slot,24,32);
  const moved=await slot.boundingBox();
  assert.ok(Math.abs(moved.x-initial.x-24)<2&&Math.abs(moved.y-initial.y-32)<2);
  await drag(button('Resize picture se'),-60,-20);
  const resized=await slot.boundingBox();
  assert.ok(resized.width<moved.width-45&&Math.abs(resized.width/resized.height-3)<.02);
  await slot.press('ArrowLeft');
  assert.ok((await slot.boundingBox()).x<resized.x);
  await imported.getByLabel('Figure Caption').fill('A free arrangement');
  await button('Insert Figure').click();
  await first.waitFor();
  const single=await attrs();
  assert.equal(single.panels.canvas.active,true);
  assert.equal(single.panels.labels,false);
  assert.equal(await first.evaluate(img=>getComputedStyle(img).borderTopWidth),'0px');
  await first.dblclick();
  await edit.getByLabel('Picture size',{exact:true}).fill('36');
  await button('Rotate picture',edit).click();
  const rotated=await slot.boundingBox();
  assert.ok(Math.abs(rotated.height/rotated.width-3)<.02);
  await button('Restore single image',edit).click();
  await button('Crop & resize',edit).waitFor();
  await button('Cancel',edit).click();
  assert.equal((await attrs()).panels.canvas.active,true);
  await first.dblclick();
  await button('Grid',edit).click();
  await button('Update Figure').click();
  await edit.waitFor({state:'hidden'});
  assert.equal((await attrs()).panels.canvas.active,false);
  await editor.evaluate(e=>e.editor.commands.undo());
  assert.equal((await attrs()).panels.canvas.active,true);
  await first.dblclick();
  const [add]=await Promise.all([page.waitForEvent('filechooser'),button('Add pictures',edit).click()]);
  await add.setFiles(tall);
  const second=button('Select picture 2');
  await second.waitFor();
  await edit.getByLabel('Panel labels').check();
  await edit.getByLabel('Canvas shape').selectOption('1');
  await drag(second,2000,2000);
  await button('Grid',edit).click();
  await button('Free placement',edit).click();
  const canvas=await layout.boundingBox(),corner=await second.boundingBox();
  assert.ok(Math.abs(canvas.x+canvas.width-corner.x-corner.width)<1);
  assert.ok(canvas.y+canvas.height>corner.y+corner.height+10);
  await edit.getByLabel('Choose picture').selectOption('0');
  await button('Full Page Span',edit).click();
  if(process.env.FIGURE_SHOTS)await edit.screenshot({path:'output/free-layout.png'});
  await button('Update Figure').click();
  await edit.waitFor({state:'hidden'});
  const free=await attrs();
  assert.equal(free.panels.items.length,2);
  assert.equal(free.caption,'A free arrangement');
  await button('Save').click();
  await page.waitForFunction(()=>!!window.saved);
  await editor.evaluate(e=>e.editor.commands.setContent('<p>Temporary document</p>'));
  await page.keyboard.press('Control+o');
  await page.waitForFunction(()=>document.querySelector('.paper-prose')?.editor.getJSON().content.some(n=>n.type==='academicFigure'&&n.attrs.panels?.canvas?.active));
  assert.deepEqual((await attrs()).panels,free.panels);
  await first.dblclick();
  await button('Resize picture sw').waitFor();
  await button('Cancel',edit).click();
  await page.emulateMedia({media:'print'});
  assert.equal(await first.getAttribute('src')===free.src,true);
  const {getDocument,OPS}=await import('pdfjs-dist/legacy/build/pdf.mjs');
  const pdf=getDocument({data:new Uint8Array(await page.pdf({format:'A4'})),verbosity:0,useSystemFonts:true});
  let pdfSamples;
  try{
    const sheet=await (await pdf.promise).getPage(1);
    assert.match((await sheet.getTextContent()).items.map(item=>item.str).join(' '),/A free arrangement/);
    const ops=await sheet.getOperatorList();
    const draw=ops.fnArray.indexOf(OPS.paintImageXObject);
    assert.ok(draw>=0,'Printed page has a figure');
    const [id]=ops.argsArray[draw];
    const objects=id.startsWith('g_')?sheet.commonObjs:sheet.objs;
    const {data:pixels,width:w,height:h}=await new Promise(resolve=>objects.get(id,resolve));
    assert.equal(w,h);
    const channels=pixels.length/(w*h);
    pdfSamples=[[1,1],[95,80],[95,99]].map(([x,y])=>{
      const offset=(Math.floor(y*h/100)*w+Math.floor(x*w/100))*channels;
      return Array.from(pixels.subarray(offset,offset+3));
    });
  }finally{await pdf.destroy()}
  await page.emulateMedia({media:'screen'});
  const exported=await editor.evaluate(async el=>{
    const {buildDocxBlob}=await import('/src/utils/exporters.ts');
    const {blob}=await buildDocxBlob({editorJson:el.editor.getJSON(),templateId:'ieee',references:[],citationStyle:'ieee',filenameMeta:{customTitle:'Study'}});
    return new Promise(resolve=>{const r=new FileReader();r.onload=()=>resolve(r.result.split(',')[1]);r.readAsDataURL(blob)});
  });
  const files=unzipSync(Buffer.from(exported,'base64'));
  const doc=new TextDecoder().decode(files['word/document.xml']);
  assert.match(doc,/A free arrangement/);
  assert.match(doc,/w:cols [^>]*w:num="1"/);
  assert.match(doc,/w:cols [^>]*w:num="2"/);
  const png=files[Object.keys(files).find(path=>path.startsWith('word/media/')&&path.endsWith('.png'))];
  const samples=await page.evaluate(async sources=>Promise.all(sources.map(async src=>{
    const img=new Image();img.src=src;await img.decode();
    const ctx=document.createElement('canvas').getContext('2d');
    ctx.drawImage(img,0,0,100,100);
    return [[1,1],[95,80],[95,99]].map(([x,y])=>Array.from(ctx.getImageData(x,y,1,1).data));
  })),[free.src,'data:image/png;base64,'+Buffer.from(png).toString('base64')]);
  assert.deepEqual(samples[0],[[255,255,255,255],[161,132,190,255],[255,255,255,255]]);
  assert.deepEqual(samples[1],samples[0]);
  // Chromium can use lossy image compression for PDF.
  for(const [i,rgb] of pdfSamples.entries()){
    assert.ok(rgb.every((c,j)=>Math.abs(c-samples[0][i][j])<12),'PDF color at sample '+i+' was '+rgb);
  }

  await first.dblclick();
  await button('Grid',edit).click();
  await shape.selectOption('hug');
  await button('Update Figure',edit).click();
  await edit.waitFor({state:'hidden'});
  const hug=await attrs();
  assert.equal(hug.panels.ratio,'hug');
  const sizeHug=await first.evaluate(async img=>{await img.decode();return [img.naturalWidth,img.naturalHeight]});
  assert.deepEqual(sizeHug,[2400,Math.round(2400*(2000/3.6+90)/2030)]);
  await editor.evaluate(el=>el.editor.chain().focus('end').run());
  await page.keyboard.type(' See fig 1a and Figure 1b. ');
  const links=editor.locator('.node-crossReference');
  await links.nth(1).waitFor();
  assert.deepEqual(await links.allInnerTexts(),['Figure 1a','Figure 1b']);
  await first.dblclick();
  assert.equal(await shape.inputValue(),'hug');
  await button('Later',edit).click();
  await button('Update Figure',edit).click();
  await edit.waitFor({state:'hidden'});
  assert.deepEqual(await links.allInnerTexts(),['Figure 1b','Figure 1a']);
  await page.evaluate(()=>{window.saved=null});
  await button('Save').click();
  await page.waitForFunction(()=>!!window.saved);
  await editor.evaluate(e=>e.editor.commands.setContent('<p>Temporary document</p>'));
  await page.keyboard.press('Control+o');
  await page.waitForFunction(()=>document.querySelector('.paper-prose')?.editor.getJSON().content.some(n=>n.attrs?.panels?.ratio==='hug'));
  assert.deepEqual(await links.allInnerTexts(),['Figure 1b','Figure 1a']);
  const print=getDocument({data:new Uint8Array(await page.pdf({format:'A4'})),verbosity:0,useSystemFonts:true});
  try{
    const doc=await print.promise;
    let text='';
    for(let i=1;i<=doc.numPages;i++){
      const sheet=await doc.getPage(i);
      text+=(await sheet.getTextContent()).items.map(item=>item.str).join('');
    }
    assert.match(text.replace(/\s/g,''),/Figure1bandFigure1a/);
  }finally{await print.destroy()}
  assert.deepEqual(errors,[]);
});

test('free layout keeps corners and labels inside the canvas and rejects malformed placements',async()=>{
  const {isFigureGrid,freeLayout,defaultFraming,movePicture,gridLayout}=await import('../src/utils/figures.ts');
  const picture={...defaultFraming,name:'Example',src:'data:image/png;base64,AA==',width:640,height:480};
  const original={items:[picture,picture,picture],labels:true,columns:2,gap:3,ratio:4/3};
  const grid=freeLayout(original);
  assert.ok(isFigureGrid(JSON.parse(JSON.stringify(grid))));
  assert.ok(isFigureGrid(original));
  assert.equal(picture.placement,undefined);
  const {width,height,label}=gridLayout(grid);
  const rect={x:400,y:300,w:600,h:450};
  for(const corner of ['nw','ne','sw','se']){
    for(const drag of [-10000,10000]){
      const left=corner.includes('w'),top=corner.includes('n');
      const p=movePicture(grid,rect,left?-drag:drag,top?-drag:drag,corner);
      assert.ok(p.x>=-1e-6&&p.y>=-1e-6&&p.x+p.w<=width+1e-6&&p.y+p.h+label<=height+1e-6);
      assert.ok(Math.abs(p.w/p.h-4/3)<1e-6);
      assert.ok(Math.abs(left?p.x+p.w-1000:p.x-400)<1e-6);
      assert.ok(Math.abs(top?p.y+p.h-750:p.y-300)<1e-6);
    }
  }
  for(const placement of [undefined,{...rect,x:-100},{...rect,w:0},{...rect,y:height},{...rect,h:NaN}]){
    assert.equal(isFigureGrid({...grid,items:[grid.items[0],{...picture,placement},grid.items[2]]}),false);
  }
});
