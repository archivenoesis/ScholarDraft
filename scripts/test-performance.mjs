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
 if (!process.env.PERF_TEMPLATE || process.env.PERF_TEMPLATE === 'ieee') {
   // Replace the earlier paper with many identical siblings. ProseMirror
   // can reuse different DOM nodes when it moves the next column break.
   await prose.evaluate(el=>{
     const p=()=>({type:'paragraph',content:[{type:'text',text:'We compared the collected data with results from previous studies. '.repeat(5)}]});
     const content=Array.from({length:900},p);
     content[450]={type:'heading',attrs:{level:2},content:[{type:'text',text:'Results'}]};
     el.editor.commands.setContent({type:'doc',content});
     el.editor.commands.focus(1);
   });
   const settle=async()=>{
     await page.waitForTimeout(500);
     await page.waitForFunction(()=>{
       const s=document.querySelector('.paper-prose').editor.storage.academicPagination;
       return s.rafId==null && s.timerId==null && s.settleId==null;
     });
   };
   const checkPages=async()=>{
     const layout=await prose.evaluate(el=>{
       const {metrics}=el.editor.storage.academicPagination;
       const scale=el.closest('.paper-sheet').getBoundingClientRect().width/metrics.pageWidthPx;
       const top=el.getBoundingClientRect().top;
       const stride=metrics.pageHeightPx+metrics.pageGapPx;
       const breaks=[...el.querySelectorAll('.pagination-page-break')];
       const drift=breaks.map((entry,i)=>Math.abs((entry.getBoundingClientRect().bottom-top)/scale-(i+1)*stride));
       return {pages:document.querySelectorAll('[data-page-card]').length,breaks:breaks.length,
         drift:Math.max(...drift),containedSplits:el.querySelectorAll('[data-flow-height] [data-pagination-spacer]').length};
     });
     assert.ok(layout.pages>40);
     assert.equal(layout.breaks,layout.pages-1);
     assert.equal(layout.containedSplits,0);
     assert.ok(layout.drift<1,'Page drift '+layout.drift+'px');
     return layout.pages;
   };
   await settle();
   await checkPages();
   await page.evaluate(()=>{window.passes=0});
   await page.keyboard.type('quick brown fox jumps over the lazy dog. ');
   await settle();
   const pages=await checkPages();
   assert.equal(await page.evaluate(()=>window.passes),0,'Text wrapping should reuse measured blocks');
   await page.keyboard.press('Enter');
   await settle();
   await checkPages();
   assert.equal(await prose.evaluate(el=>el.editor.state.doc.childCount),901);
   // IEEE gives the new paragraph an indent. The first Backspace clears
   // the indent and the second one joins the two paragraphs.
   await page.keyboard.press('Backspace');
   assert.equal(await prose.evaluate(el=>el.editor.state.selection.$head.parent.attrs.firstLineIndent),0);
   await page.keyboard.press('Backspace');
   await settle();
   assert.equal(await prose.evaluate(el=>el.editor.state.doc.childCount),900);
   assert.equal(await checkPages(),pages);
   await prose.evaluate(el=>{
     const {editor}=el;
     editor.commands.focus(editor.view.posAtDOM(el.querySelector('h2'),0));
   });
   await settle();
   await page.evaluate(()=>{window.passes=0});
   await page.keyboard.type('New ');
   await settle();
   assert.equal(await page.evaluate(()=>window.passes),0,'No full reflow per heading key');
   assert.equal(await prose.locator('h2').textContent(),'New Results');
   await checkPages();
   // Check that dense writing feedback follows the viewport and remains interactive.
   const point=await prose.evaluate(el=>{
     const highlights=CSS.highlights?.get('writing-suggestion');
     const viewport=el.closest('main').getBoundingClientRect();
     for(const range of highlights??[]){
       const box=range.getBoundingClientRect();
       if(box.width && box.top>viewport.top+10 && box.bottom<viewport.bottom-10){
         return {x:box.left+box.width/2,y:box.top+box.height/2,text:range.toString(),count:highlights.size};
       }
     }
   });
   assert.ok(point,'Visible suggestions after scrolling to a heading');
   assert.equal(point.text,'We');
   assert.ok(point.count<900,'Only nearby suggestions should need painted ranges');
   await page.mouse.click(point.x,point.y,{button:'right'});
   await button('Dismiss First person').click({timeout:5000});
   await page.waitForFunction(()=>!CSS.highlights.has('writing-suggestion'));
   await button('Close writing checks').click();
   await page.evaluate(()=>document.fonts.dispatchEvent(new Event('loadingdone')));
   await settle();
   assert.equal(await checkPages(),pages);

   // Type on each side of a split, including immediately before the
   // trailing space. Chromium can silently replace that space with a key.
   for(const [kind,offset] of [['col',-20],['page',7],['col',-1],['page',-1]]){
     const target=await prose.evaluate((el,{kind,offset})=>{
       const {view}=el.editor;
       const widgets=el.querySelectorAll('p > .continuation-space + .pagination-'+kind+'-break');
       const widget=widgets[Math.floor(widgets.length/2)];
       if(!widget)return;
       const p=widget.parentElement;
       const start=view.posAtDOM(p,0);
       const cut=view.posAtDOM(p,[...p.childNodes].indexOf(widget));
       const pos=cut+offset;
       const text=view.state.doc.nodeAt(start-1).textContent;
       el.editor.commands.focus(pos);
       return {start,text,pos,space:text[cut-start-1]};
     },{kind,offset});
     assert.ok(target,'Expected a justified line at a '+kind+' break');
     assert.equal(target.space,' ');
     await settle();
     await prose.evaluate(el=>{
       window.passes=0;
       window.sized=0;
       window.sizes=new MutationObserver(changes=>window.sized+=changes.length);
       window.sizes.observe(el,{subtree:true,attributeFilter:['data-edit-height']});
     });
     const text=offset===-1?'q':'quick brown fox jumps over the lazy dog. ';
     const start=Date.now();
     await page.keyboard.type(text);
     const elapsed=Date.now()-start;
     await settle();
     const {sized,passes,head,contents}=await prose.evaluate((el,start)=>{
       window.sizes.disconnect();
       const {doc,selection}=el.editor.state;
       return {sized:window.sized,passes:window.passes,head:selection.head,contents:doc.nodeAt(start-1).textContent};
     },target.start);
     const index=target.pos-target.start;
     assert.equal(contents,target.text.slice(0,index)+text+target.text.slice(index));
     assert.equal(head,target.pos+text.length,'Caret after typing at a '+kind+' break');
     if(offset!==-1){
       console.log(kind+' split paragraph',elapsed,'ms burst');
       assert.ok(sized,'Expected a measured typing fragment');
       assert.equal(passes,0,'Expected to reuse the rest of the paper');
     }
     assert.equal(await prose.locator('[data-edit-height],.flow-edit,.flow-ink').count(),0);
     const editedPages=await checkPages();
     await page.evaluate(()=>document.fonts.dispatchEvent(new Event('loadingdone')));
     await settle();
     assert.equal(await checkPages(),editedPages);
   }

   // Text before a table can move rows, repeated headers and citations
   // across many pages. The observer must not restart pagination for each.
   await prose.evaluate(el=>{
     const text='We compared the results with those of previous studies. ';
     const content=Array.from({length:120},(_,i)=>{
       if(i%12===8)return {type:'academicTable',attrs:{id:'results-'+i,title:'Results',span:'column',
         rows:Array.from({length:8},(_,j)=>['Row '+j,'Measurement','Value'])}};
       if(i%12===9)return {type:'academicEquation',attrs:{id:'formula-'+i,
         latex:Array.from({length:8+i%7},(_,j)=>'x_{'+j+'}^2').join(' + ')}};
       return {type:'paragraph',content:[
         {type:'text',text:text.repeat(3)},
         {type:'crossReference',attrs:{kind:'academicTable',targetId:'results-8'}},
         {type:'text',text:' '+text.repeat(3)},
       ]};
     });
     el.editor.commands.setContent({type:'doc',content});
     el.editor.commands.focus(81);
   });
   await settle();
   // A rounded width after zoom must not make the formula repeatedly
   // resize itself, or even an idle document will keep repaginating.
   const fits=await prose.evaluate(async el=>{
     const formulas=[...el.querySelectorAll('.katex-display-block')];
     const widths=formulas.map(n=>n.style.zoom);
     let changes=0;
     const observer=new MutationObserver(records=>changes+=records.length);
     formulas.forEach(n=>observer.observe(n,{attributes:true,attributeFilter:['style']}));
     for(let i=0;i<8;i++)await new Promise(requestAnimationFrame);
     observer.disconnect();
     return {changes,scaled:widths.some(z=>z && Number(z)<1),
       overflow:formulas.some(n=>n.getBoundingClientRect().width>n.parentElement.getBoundingClientRect().width+1)};
   });
   assert.deepEqual(fits,{changes:0,scaled:true,overflow:false});
   const geometry=()=>prose.evaluate(el=>{
     const top=el.getBoundingClientRect().top;
     return [...el.querySelectorAll(':scope > *,li p,[data-table-part],tbody tr,.pagination-page-break'),
       ...el.closest('.paper-sheet').querySelectorAll('.paper-notes')].map(block=>{
       const rect=block.getBoundingClientRect();
       return [rect.left,rect.top-top,rect.height];
     });
   });
   const compareFresh=async action=>{
     const edited=await geometry();
     await page.evaluate(()=>document.fonts.dispatchEvent(new Event('loadingdone')));
     await settle();
     const fresh=await geometry();
     assert.equal(edited.length,fresh.length);
     edited.forEach((rect,i)=>assert.ok(rect.every((v,j)=>Math.abs(v-fresh[i][j])<0.5),
       action+' changed block '+i+' on a fresh layout'));
   };
   const original=await prose.evaluate(el=>el.editor.state.doc.textContent);
   const paste='Pasted study results. '.repeat(12);
   for(const action of ['paste','delete']){
     await page.evaluate(()=>{window.passes=0;});
     if(action==='paste'){
       await prose.evaluate((el,text)=>{
         const data=new DataTransfer();
         data.setData('text/plain',text+'\n\n'+text);
         el.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data}));
       },paste);
     }else{
       await prose.evaluate(el=>el.editor.commands.setTextSelection({from:81,to:el.editor.state.selection.head}));
       await page.keyboard.press('Delete');
     }
     await settle();
     assert.equal(await page.evaluate(()=>window.passes),0,action+' should reuse unaffected table measurements');
     const expected=action==='paste'?original.slice(0,80)+paste+paste+original.slice(80):original;
     assert.equal(await prose.evaluate(el=>el.editor.state.doc.textContent),expected);
     await compareFresh(action);
   }

   // Deleting an insert must keep unrelated node views alive. A marker
   // lift changes the block structure without changing the paper text.
   await prose.evaluate(el=>{
     const item=text=>({type:'listItem',content:[{type:'paragraph',content:[{type:'text',text}]}]});
     const list=type=>({type,content:[item('First item'),item('Next item'),item('Final item')]});
     const ed=el.editor;
     const at=ed.state.doc.child(0).nodeSize+ed.state.doc.child(1).nodeSize+ed.state.doc.child(2).nodeSize;
     ed.commands.insertContentAt(at,[list('orderedList'),list('bulletList'),
       {type:'academicAlgorithm',attrs:{id:'remove-algo',caption:'Choose',steps:'return a'}},
       {type:'academicEquation',attrs:{id:'remove-eq',latex:'x_i'}}]);
     ed.commands.focus(1);
   });
   await settle();
   for(const type of ['orderedList','bulletList','academicAlgorithm','academicEquation']){
     const list=type.endsWith('List');
     const before=await prose.evaluate((el,type)=>{
       const ed=el.editor;
       let position;
       ed.state.doc.forEach((node,pos)=>{if(node.type.name===type)position??=pos});
       if(type.endsWith('List'))ed.commands.setTextSelection(position+3);
       else ed.commands.setNodeSelection(position);
       window.originalTable=el.querySelector('[data-table-layout]');
       return ed.state.doc.textContent;
     },type);
     await settle();
     await page.evaluate(()=>{window.passes=0});
     await page.keyboard.press(list?'Backspace':'Delete');
     const result=await prose.evaluate(el=>{
       const {doc,selection}=el.editor.state;
       return {sameTable:el.contains(window.originalTable),text:doc.textContent,depth:selection.$from.depth,
         stored:el.editor.getJSON().attrs.storedAssets?.map(item=>item.attrs.id)};
     });
     assert.ok(result.sameTable,type+' deletion remounted a table');
     assert.equal(result.text,before);
     if(list)assert.equal(result.depth,1,'Backspace should lift the first list item');
     else assert.ok(result.stored.includes(type==='academicAlgorithm'?'remove-algo':'remove-eq'));
     await settle();
     if(list)assert.equal(await page.evaluate(()=>window.passes),0,type+' lift remeasured the paper');
     await compareFresh('Remove '+type);
   }
   // Interposing a block also changes the automatic indent of the
   // unchanged paragraph directly below a subheading. Insert into the
   // live paper so the surrounding nodes keep their original identities.
   await prose.evaluate(el=>{
     const ed=el.editor;
     ed.commands.insertContentAt(ed.state.doc.firstChild.nodeSize,[
       {type:'heading',attrs:{level:3},content:[{type:'text',text:'Procedure'}]},
       {type:'paragraph',content:[{type:'text',text:'Numbers and sentences to compare at page and column boundaries. '.repeat(4)}]},
     ]);
   });
   await settle();
   await prose.evaluate(el=>{
     const ed=el.editor;
     const at=ed.state.doc.child(0).nodeSize+ed.state.doc.child(1).nodeSize;
     window.tablesBefore=[...el.querySelectorAll('[data-table-layout]')];
     window.passes=0;
     ed.commands.insertContentAt(at,{type:'academicAlgorithm',attrs:{id:'new-algo',caption:'Check',steps:'return b'}});
   });
   await settle();
   assert.ok(await prose.evaluate(el=>window.tablesBefore.every(table=>el.contains(table))),
     'Inserting an algorithm should keep existing table views');
   assert.equal(await page.evaluate(()=>window.passes),0,'Insertion should reuse unaffected measurements');
   await compareFresh('Insert under heading');

   // Renumbering headings and notes after a range deletion must not
   // replace the tables in the untouched suffix or leave stale note space.
   await prose.evaluate(el=>{
     const heading=i=>({type:'heading',attrs:{id:'heading-'+i,level:2},
       content:[{type:'text',text:'I. Section '+i}]});
     const p=text=>({type:'paragraph',content:[{type:'text',text}]});
     const note=note=>({type:'paragraph',content:[{type:'text',text:'Source '},{type:'paperNote',attrs:{note}}]});
     const content=[heading(0),p('Starting paragraph.'),note('First footnote'),heading(1),
       ...Array.from({length:8},(_,i)=>p('Remove '+i)),p('Ending paragraph.'),note('Second footnote')];
     for(let i=0;i<65;i++){
       if(i%12===1)content.push({type:'academicTable',attrs:{id:'keep-'+i,title:'Results '+i,span:'column',
         rows:Array.from({length:8},(_,j)=>['Row '+j,'Measurement','Value'])}});
       else if(i%12===4)content.push(heading(i));
       else content.push(p(i+' '+'The cited studies report a range of values. '.repeat(6)));
     }
     el.editor.commands.setContent({type:'doc',content});
     el.editor.commands.focus(1);
   });
   await settle();
   for(const action of ['number','range','note']){
     await prose.evaluate((el,action)=>{
       const ed=el.editor, doc=ed.state.doc;
       window.originalContent=doc.toJSON().content;
       window.tablesBefore=[...el.querySelectorAll('[data-table-layout]')];
       let end,note;
       doc.descendants((n,pos)=>{
         if(n.isTextblock&&n.textContent==='Ending paragraph.')end=pos+4;
         if(n.type.name==='paperNote')note??=pos;
       });
       if(action==='note')ed.commands.setNodeSelection(note);
       else ed.commands.setTextSelection(action==='number'?4:{from:doc.firstChild.nodeSize+6,to:end});
       ed.view.focus();
     },action);
     await settle();
     await page.evaluate(()=>{window.passes=0});
     await page.keyboard.press(action==='number'?'Backspace':'Delete');
     await settle();
     assert.ok(await prose.evaluate(el=>window.tablesBefore.length>4&&window.tablesBefore.every(t=>el.contains(t))),
       action+' deletion rebuilt an unchanged table');
     assert.equal(await prose.locator('[data-paper-note]').count(),action==='number'?2:1);
     if(action==='number')assert.equal(await page.evaluate(()=>window.passes),0,'Renumbering remeasured the paper');
     else assert.equal(await page.locator('.paper-notes').allTextContents().then(notes=>notes.join('')),'1. Second footnote');
     await compareFresh('Delete '+action);
     await page.keyboard.press('Control+z');
     await settle();
     assert.ok(await prose.evaluate(el=>JSON.stringify(window.originalContent)===JSON.stringify(el.editor.getJSON().content)),
       action+' undo should restore the exact paper');
     await compareFresh('Undo '+action);
   }
 }
 assert.deepEqual(errors,[]);
});
