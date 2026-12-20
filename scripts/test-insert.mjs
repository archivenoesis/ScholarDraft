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
