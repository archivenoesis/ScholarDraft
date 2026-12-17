import {test} from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {once} from 'node:events';
import {chromium} from 'playwright-core';

test('typing latency and manuscript tools on production builds',async t=>{
 const server=express().use(express.static(process.env.PERF_DIR||'dist')).listen(0,'127.0.0.1');
 t.after(()=>server.close());
 await once(server,'listening');
 const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome'});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:1480,height:950}});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('https://**/*',r=>r.abort());
 await page.goto('http://127.0.0.1:'+server.address().port+'/?template='+(process.env.PERF_TEMPLATE||'ieee'));
 const prose=page.locator('.paper-prose');
 const button=name=>page.getByRole('button',{name,exact:true});
 await prose.waitFor();
 await page.evaluate(()=>{
   window.samples=[];
   window.tasks=[];
   new PerformanceObserver(list=>window.tasks.push(...list.getEntries().map(e=>Math.round(e.duration)))).observe({type:'longtask'});
   document.addEventListener('keydown',e=>{
     if(e.key.length!==1)return;
     const start=performance.now();
     requestAnimationFrame(()=>window.samples.push(performance.now()-start));
   },true);
 });
 for(const count of [10,240]){
   await prose.evaluate((el,count)=>{
     el.editor.commands.setContent({type:'doc',content:Array.from({length:count},()=>({type:'paragraph',content:[{type:'text',text:'We compared the collected data with results from previous studies. '.repeat(5)}]}))});
     el.editor.commands.focus('end');
   },count);
   await page.waitForTimeout(2300);
   await page.evaluate(()=>{window.samples=[];window.tasks=[]});
   const text='quick brown fox jumps over the lazy dog. '.repeat(2);
   const session=await page.context().newCDPSession(page);
   await session.send('Performance.enable');
   const metrics=async()=>Object.fromEntries((await session.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));
   const initial=await metrics();
   await prose.evaluate(el=>{
     window.passes=0;
     window.observer?.disconnect();
     window.observer=new MutationObserver(events=>window.passes+=events.length/2);
     window.observer.observe(el,{attributes:true,attributeFilter:['data-measuring']});
   });
   const start=Date.now();
   await page.keyboard.type(text);
   const elapsed=Date.now()-start;
   const end=await metrics();
   await session.detach();
   console.log('pagination',await page.evaluate(()=>window.passes),Object.fromEntries(['LayoutCount','RecalcStyleCount','LayoutDuration','RecalcStyleDuration','ScriptDuration','TaskDuration'].map(key=>[key,+(end[key]-initial[key]).toFixed(3)])));
   await page.waitForTimeout(800);
   const result=await page.evaluate(()=>{
     const times=window.samples.sort((a,b)=>a-b);
     return {keys:times.length,p95:Math.round(times[Math.floor(times.length*.95)]),max:Math.round(times.at(-1)),longTasks:window.tasks};
   });
   console.log(count,'paragraphs',elapsed,'ms burst',result);
   assert.equal(result.keys,text.length);
   assert.ok(await prose.evaluate((el,text)=>el.editor.state.doc.textContent.endsWith(text),text));
   if(count>60){
     await prose.evaluate(el=>{
       const {editor}=el;
       const middle=Math.floor(editor.state.doc.childCount/2);
       editor.state.doc.forEach((node,pos,index)=>{
         if(index===middle)editor.commands.focus(pos+1);
       });
     });
     await page.waitForTimeout(500);
     const insert='midpoint check ';
     await page.keyboard.type(insert,{delay:40});
     await page.waitForTimeout(700);
     assert.ok(await prose.evaluate((el,insert)=>{
       const doc=el.editor.state.doc;
       return doc.child(Math.floor(doc.childCount/2)).textContent.startsWith(insert);
     },insert),'typing in a previously offscreen paragraph');
   }
   for(const tool of ['Manuscript Readiness','Version History']){
     await button('File').click();
     const start=Date.now();
     await button(tool).click();
     await page.getByRole('dialog').waitFor();
     await page.getByText(/Loading versions|Loading comparison/).waitFor({state:'detached'});
     console.log(tool,Date.now()-start,'ms including Playwright click');
     await button('Close').click();
   }
 }
 assert.deepEqual(errors,[]);
});
