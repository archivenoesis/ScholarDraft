import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

test('compact editor, abstract ranges and outside taps',async t=>{
  const server=await createServer({cacheDir:'node_modules/.vite-responsive',server:{host:'127.0.0.1',port:0,hmr:false}});
  t.after(()=>server.close());
  await server.listen();
  const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome'});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:1350,height:850},hasTouch:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('https://**/*',r=>r.abort());
  page.setDefaultTimeout(12000);
  await page.goto(server.resolvedUrls.local[0]+'?template=ieee');
  const button=name=>page.getByRole('button',{name,exact:true});
  const paper=page.locator('.paper-prose');
  const sheet=page.locator('.paper-sheet');
  const abstract=paper.getByRole('textbox',{name:'Abstract',exact:true});
  await abstract.scrollIntoViewIfNeeded();
  await page.evaluate(()=>document.fonts.ready);
  const text=await abstract.innerText();
  const drag=async(a,b)=>{
    const pts=await abstract.evaluate((el,offsets)=>offsets.map(offset=>{
      const r=new Range();
      r.setStart(el.firstChild,offset);r.setEnd(el.firstChild,offset+1);
      const box=r.getBoundingClientRect();
      return [box.x+.1,box.y+box.height/2];
    }),[a,b]);
    await page.mouse.move(...pts[0]);
    await page.mouse.down();
    await page.mouse.move(...pts[1],{steps:12});
    await page.mouse.up();
    assert.equal(await page.evaluate(()=>getSelection().toString()),text.slice(Math.min(a,b),Math.max(a,b)));
  };
  await drag(5,38);
  await drag(28,84);
  await drag(109,5);
  await page.keyboard.press('Control+a');
  assert.equal(await page.evaluate(()=>getSelection().toString()),text);
  const clear=async()=>{
    const main=await page.locator('.paper-viewport').boundingBox();
    await page.touchscreen.tap(3,main.y+10);
    await page.waitForFunction(()=>{
      const editor=document.querySelector('.paper-prose').editor;
      return editor.state.selection.empty&&getSelection().isCollapsed&&
        !document.querySelector('.ProseMirror-selectednode,[data-cell-range],.block-tools-dock button,[aria-label="Selected text"]');
    });
  };
  await clear();
  for(const [width,height] of [[1024,710],[768,820],[320,568],[667,375],[540,420],[390,750]]){
    await page.setViewportSize({width,height});
    await page.waitForFunction(()=>{
      const b=document.querySelector('.paper-sheet').getBoundingClientRect();
      return b.left>=0&&b.right<=innerWidth&&!document.querySelector('.editor-workspace aside');
    });
    for(const selector of ['.editor-header','.editor-status','.paper-viewport']){
      const size=await page.locator(selector).evaluate(el=>[el.clientWidth,el.scrollWidth,el.clientHeight]);
      assert.ok(size[1]<=size[0]+1,width+' '+selector+' '+size);
      if(selector==='.paper-viewport')assert.ok(size[2]>150);
    }
    for(const name of ['File','Export',/Switch template/,/Edit filename/]){
      await button(name).click();
      const menu=page.locator('.header-menu');
      const box=await menu.boundingBox();
      assert.ok(box.x>=0&&box.x+box.width<=width+1&&box.y+box.height<=height+1,name+' '+width);
      await page.keyboard.press('Escape');
    }
    if(width===540){
      await button('File').click();
      await button('New Project').click();
      const create=await button('Create Project').boundingBox();
      assert.ok(create.y>0&&create.y+create.height<=height);
      await button('Cancel').click();
    }
    await button('Expand Sidebar').click();
    await page.locator('.editor-workspace aside').waitFor();
    await button('Collapse Sidebar').click();
    await button('View Paper').click();
    await button('Edit Paper').click();
  }
  for(const width of [1120,1280,1300,1420,1440,1450,1560,1620,1701,1830,1920,2080]){
    await page.setViewportSize({width,height:860});
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const layout=await page.locator('.editor-ribbon').evaluate(el=>({
      height:el.clientHeight,
      fits:[...el.querySelectorAll('.tool-strip')].every(row=>row.scrollWidth<=row.clientWidth+1)
    }));
    assert.ok(layout.height<48&&layout.fits,width+' '+JSON.stringify(layout));
  }
  await page.setViewportSize({width:390,height:750});
  await button('Zoom In').click();
  await page.waitForFunction(()=>document.querySelector('.paper-viewport').scrollWidth>innerWidth);
  assert.ok((await sheet.boundingBox()).x>=0);
  await button('Fit page width').click();
  await page.waitForFunction(()=>document.querySelector('.paper-viewport').scrollWidth<=innerWidth);
  await paper.evaluate(el=>{
    el.editor.commands.setContent({type:'doc',content:[
      {type:'paragraph',content:[{type:'text',text:'Some sample words'}]},
      {type:'academicTable',attrs:{id:'table',title:'Test table',rows:[['abc','def','ghi']]}},
      {type:'academicFigure',attrs:{id:'image',caption:'Test image'}},
      {type:'paragraph'}]});
    el.editor.chain().focus().setTextSelection({from:1,to:12}).run();
  });
  await page.waitForFunction(()=>getSelection().toString()==='Some sample');
  await clear();
  await paper.getByLabel('Row 1, column 1',{exact:true}).tap();
  const dock=page.locator('.block-tools-dock');
  await dock.getByLabel('Insert row or column').waitFor();
  await button('More selection tools').click();
  await page.waitForFunction(()=>document.querySelector('.block-tools-dock .tool-strip').scrollLeft>100);
  await clear();
  await paper.locator('figure').tap();
  await button('Delete Figure').waitFor();
  await clear();
  await page.setViewportSize({width:1490,height:850});
  for(const zoom of [65,165,200]){
    await page.getByLabel('Paper Zoom Percentage').fill(String(zoom));
    for(const target of [paper.locator('figure'),paper.getByLabel('Row 1, column 1',{exact:true})]){
      await target.click();
      await dock.locator('button').first().waitFor();
      const visible=await dock.evaluate(el=>[...el.querySelectorAll('button,select')].every(b=>{
        // The separator picker keeps its options mounted inside a closed popover.
        if(b.closest('[popover]:not(:popover-open)'))return true;
        const r=b.getBoundingClientRect();
        return r.left>=0&&r.right<=innerWidth&&r.top>=document.querySelector('.paper-viewport').getBoundingClientRect().bottom
          &&r.bottom<=innerHeight&&b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
      }));
      assert.ok(visible,'All selected block actions visible at '+zoom+'%');
      await clear();
    }
  }
  await page.setViewportSize({width:390,height:750});
  await button('Fit page width').click();
  await button('Insert').click();
  await button('Insert Table').click();
  await button('Cancel').click();
  await button('Insert').click();
  await button('Import Figure').click();
  await button('Cancel').click();
  await button('Insert').click();
  await button('Insert Chart').click();
  await button('Cancel').click();
  // A selected block hides the outer editor caret, but the abstract owns its own caret.
  await paper.evaluate(el=>el.editor.commands.setContent({type:'doc',content:[
    {type:'abstractBlock'},
    {type:'academicTable',attrs:{rows:[['Sample']]}},
    {type:'paragraph'}
  ]}));
  await paper.getByLabel('Row 1, column 1',{exact:true}).click();
  await button('Select table').click();
  await abstract.click();
  await page.keyboard.type('Test');
  assert.equal(await abstract.evaluate(el=>document.activeElement===el && el.textContent.includes('Test')),true);
  assert.notEqual(await abstract.evaluate(el=>getComputedStyle(el).caretColor),'rgba(0, 0, 0, 0)');
  assert.deepEqual(errors,[]);
});
