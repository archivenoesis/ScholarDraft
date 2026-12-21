import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import express from 'express';
import {chromium} from 'playwright-core';

test('Insert options preserve the selected block, cancel cleanly and undo in one step',async t=>{
  const server=express().use(express.static(process.env.INSERT_DIR||'dist')).listen(0,'127.0.0.1');
  t.after(()=>server.close());
  await once(server,'listening');
  const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome'});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:1440,height:920}});
  const errors=[];
  page.setDefaultTimeout(12000);
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('https://**/*',r=>r.abort());
  await page.goto('http://127.0.0.1:'+server.address().port+'/?template=ieee');
  const editor=page.locator('.paper-prose');
  const button=(name,scope=page)=>scope.getByRole('button',{name,exact:true});
  const menu=page.getByRole('group',{name:'Insert options'});
  const read=()=>editor.evaluate(el=>el.editor.getJSON().content);
  await editor.evaluate(el=>{
    const e=el.editor;
    const front=e.getJSON().content.filter(n=>['paperHeader','abstractBlock'].includes(n.type));
    e.commands.setContent({type:'doc',content:[...front,{type:'paragraph',content:[{type:'text',text:'Keep this paragraph.'}]}]});
  });
  const before=await read();
  assert.deepEqual(before.map(n=>n.type),['paperHeader','abstractBlock','paragraph']);
  const options=[
    ['Insert Table','Insert Table','academicTable'],
    ['Import Figure','Insert Figure','academicFigure'],
    ['Insert Chart','Insert Chart','academicFigure'],
    ['Equation','Insert Equation','academicEquation'],
    ['Equation','Insert Equation','inlineEquation'],
    ['Insert Algorithm','Insert algorithm','academicAlgorithm'],
  ];
  const open=async name=>{
    await editor.evaluate(el=>el.editor.commands.setNodeSelection(0));
    await button('Insert').click();
    await menu.waitFor();
    assert.equal(await menu.getByRole('button').count(),5);
    await button(name,menu).click();
    await menu.waitFor({state:'hidden'});
    await button('Cancel').waitFor();
  };
  for(const [name,confirm,type] of options){
    await open(name);
    await button('Cancel').click();
    await button('Cancel').waitFor({state:'hidden'});
    assert.deepEqual(await read(),before,name+' cancel changed content');
    await open(name);
    if(name==='Import Figure'){
      const png=await page.evaluate(()=>document.createElement('canvas').toDataURL().split(',')[1]);
      await page.getByLabel('Figure files').setInputFiles({name:'example.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
      await button('Crop & resize').waitFor();
    }
    if(type==='inlineEquation')await page.getByRole('button',{name:/Inline Math/}).click();
    if(name==='Equation'){
      const field=page.getByLabel('LaTeX Expression');
      assert.equal(await field.inputValue(),'');
      assert.equal(await field.getAttribute('placeholder'),null);
      await field.fill('x_i');
    }
    await button(confirm).click();
    await button('Cancel').waitFor({state:'hidden'});
    const after=await read();
    assert.deepEqual(after.slice(0,2),before.slice(0,2),name+' replaced the selected title or abstract');
    assert.ok(after.some(n=>n.type===type||n.content?.some(child=>child.type===type)),type+' missing');
    assert.ok(after.some(n=>n.content?.some(child=>child.text==='Keep this paragraph.')),name+' changed prose');
    if(name==='Insert Chart')assert.ok(after.some(n=>n.attrs?.chart));
    assert.ok(await editor.evaluate(el=>el.editor.commands.undo()));
    assert.deepEqual(await read(),before,name+' did not undo cleanly');
    console.log(name,type,'passed');
  }
  assert.deepEqual(errors,[]);
});

test('move whole inserts and type equations without changing surrounding prose',async t=>{
  const server=express().use(express.static(process.env.INSERT_DIR||'dist')).listen(0,'127.0.0.1');
  t.after(()=>server.close());
  await once(server,'listening');
  const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome'});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:1480,height:950}});
  page.setDefaultTimeout(6000);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('https://**/*',route=>route.abort());
  await page.goto('http://127.0.0.1:'+server.address().port+'/?template=ieee');
  const paper=page.locator('.paper-prose');
  const doc=()=>paper.evaluate(el=>el.editor.getJSON().content);
  const reset=async content=>{
    await paper.evaluate((el,content)=>{
      el.editor.commands.setContent({type:'doc',content});
      el.editor.commands.focus('end');
    },content);
    await page.waitForTimeout(250);
  };
  const p=text=>text?{type:'paragraph',content:[{type:'text',text}]}:{type:'paragraph'};
  const press=key=>page.keyboard.press(key);
  const type=text=>page.keyboard.type(text);
  const field=page.getByLabel('LaTeX Expression');
  const dock=page.locator('.block-tools-dock');
  const move=name=>dock.getByRole('button',{name,exact:true});
  const zoom=page.getByLabel('Paper Zoom Percentage');
  await reset([p('First sentence. '),p()]);
  const initial=await zoom.inputValue();
  await press('Control+Equal');
  assert.equal(await field.inputValue(),'');
  await field.and(page.locator(':focus')).waitFor();
  // The editor may still have a delayed focus call from a previous edit.
  await paper.evaluate(el=>el.editor.view.focus());
  assert.ok(await field.evaluate(el=>el===document.activeElement));
  await press('Control+Equal');
  assert.equal(await field.isVisible(),true);
  await type('a^2+b^2=c^2');
  await press('Control+Equal');
  await field.waitFor({state:'detached'});
  assert.equal(await zoom.inputValue(),initial);
  await press('Control+Shift+Equal');
  assert.ok(Number(await zoom.inputValue())>Number(initial));
  await press('Control+0');
  const formula=paper.locator('.node-academicEquation');
  await formula.waitFor();
  assert.equal((await doc())[1].attrs.latex,'a^2+b^2=c^2');
  assert.equal(await formula.locator('.katex-display').evaluate(el=>getComputedStyle(el).marginTop),'0px');
  await formula.locator('.katex-display').dblclick();
  assert.equal(await field.inputValue(),'a^2+b^2=c^2');
  await field.fill('b^2');
  await press('Control+Equal');
  assert.equal((await doc())[1].attrs.latex,'b^2');
  // A KaTeX strut can extend past the line box even when the formula
  // already fits horizontally. Chromium also prints native scrollbars.
  await reset([p('Results'), ...['\\dfrac{1}{N}\\sum_{i=1}^N t_i',Array(36).fill('x_i^2').join('+')]
    .map(latex=>({type:'academicEquation',attrs:{latex}})),p('End')]);
  for(const media of ['screen','print']){
    await page.emulateMedia({media});
    const fits=await formula.locator('.katex-display-block').evaluateAll(async nodes=>{
      await document.fonts.ready;
      for(let i=0;i<3;i++)await new Promise(requestAnimationFrame);
      return nodes.map(math=>{
        const box=math.parentElement;
        const {overflowX,overflowY}=getComputedStyle(box);
        const rect=math.getBoundingClientRect(),column=box.getBoundingClientRect();
        return {overflowX,overflowY,scaled:Number(math.style.zoom||1)<1,
          fits:rect.width>0&&rect.left>=column.left-1&&rect.right<=column.right+1};
      });
    });
    assert.deepEqual(fits,[false,true].map(scaled=>({overflowX:'visible',overflowY:'visible',scaled,fits:true})),media);
  }
  await page.emulateMedia({media:'screen'});
  for(const [node,selector] of [
    [{type:'academicEquation',attrs:{id:'eq',latex:'x_i'}},'.node-academicEquation .katex-display'],
    [{type:'academicAlgorithm',attrs:{id:'algo',caption:'Ordered',steps:'return a'}},'.sd-step'],
    [{type:'manualBreak'},'[data-manual-break]'],
  ]){
    await reset([p('Above'),node,p('Below'),p('End')]);
    const before=await doc();
    await paper.locator(selector).first().click();
    await move('Move down').click();
    assert.deepEqual(await doc(),[before[0],before[2],before[1],before[3]]);
    await move('Move up').click();
    assert.deepEqual(await doc(),before);
    await press('Control+z');
    assert.deepEqual((await doc())[2],before[1]);
    await press('Control+y');
    assert.deepEqual((await doc())[1],before[1]);
    if(node.type==='manualBreak')continue;
    const grip=await move('Drag to move').boundingBox();
    const target=await paper.locator(':scope > p').first().boundingBox();
    await page.mouse.move(grip.x+4,grip.y+4);
    await page.mouse.down();
    await page.mouse.move(target.x+20,target.y+2,{steps:6});
    await page.mouse.up();
    assert.deepEqual((await doc())[0],before[1]);
  }
  await reset([p('Before ')]);
  const height=()=>paper.locator(':scope > p').first().evaluate(el=>el.getBoundingClientRect().height);
  const beforeHeight=await height();
  await type('$$ (x) $$ after.');
  await paper.locator('.node-inlineEquation .katex').waitFor();
  assert.deepEqual((await doc())[0].content.map(n=>n.text??n.attrs.latex),['Before ','(x)',' after.']);
  assert.ok(Math.abs(await height()-beforeHeight)<0.5,'Short inline math must preserve the line height');
  await type(' $$ x_i^2 $$');
  assert.equal(await paper.locator('.node-inlineEquation').count(),2);
  assert.ok(Math.abs(await height()-beforeHeight)<0.5,'Scripts must preserve the line height');
  await reset([p('Keep this.'),p()]);
  await type('$$');
  await press('Enter');
  await type('\\frac{a}{b}');
  await press('Enter');
  await type('$$');
  await formula.waitFor();
  assert.equal((await doc())[1].attrs.latex,'\\frac{a}{b}');
  await press('Control+z');
  assert.deepEqual((await doc()).slice(1).map(n=>n.content?.[0]?.text),['$$','\\frac{a}{b}','$$']);
  await press('Control+y');
  await type('Next.');
  assert.equal((await doc())[2].content[0].text,'Next.');
  await reset([p()]);
  await type('$$');
  await press('Enter');
  await type('$$');
  assert.equal(await field.inputValue(),'');
  await field.fill('y=2x');
  await press('Control+Equal');
  assert.equal((await doc())[0].attrs.latex,'y=2x');
  await reset([p()]);
  await paper.evaluate(el=>el.editor.view.pasteText('$$\na+b\n$$'));
  assert.equal((await doc())[0].attrs.latex,'a+b');
  await reset([p('The result is ')]);
  await paper.evaluate(el=>{
    const data=new DataTransfer();
    data.setData('text/plain','$$ x_i $$');
    el.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data}));
  });
  await type('.');
  assert.deepEqual((await doc())[0].content.map(n=>n.text??n.attrs.latex),['The result is ','x_i','.']);
  await reset([p()]);
  await type('Price $12 and \\$$x$$');
  assert.equal((await doc())[0].content[0].text,'Price $12 and \\$$x$$');
  assert.deepEqual(errors,[]);
});
