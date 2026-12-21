// Run after npm run build. Exercise actual printed pages in a fresh profile.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import express from 'express';
import { chromium } from 'playwright-core';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

const count = 108;
const code = n => 'Item'+String(n).padStart(3,'0');
async function checkPrint(page) {
  const data = new Uint8Array(await page.pdf({format:'A4',preferCSSPageSize:true}));
  const task = getDocument({data,verbosity:0,useSystemFonts:true});
  try {
    const pdf = await task.promise;
    const pages = [];
    for(let i=1;i<=pdf.numPages;i++){
      const content=await (await pdf.getPage(i)).getTextContent();
      pages.push(content.items.map(x=>x.str).join(' '));
    }
    const all=pages.join(' ');
    assert.deepEqual(all.match(/Item\d{3}/g),Array.from({length:count},(_,i)=>code(i)));
    assert.equal(all.match(/FootnoteOnly/g)?.length,1);
    assert.ok(pages.filter(s=>s.includes('Item')).length>1);
    for(const s of pages)if(s.includes('Item'))assert.ok(s.includes('LabelColumn'),'Header missing from print');
  } finally {await task.destroy();}
}

function layout(el) {
  const sheet=el.closest('.paper-sheet');
  const scale=sheet.getBoundingClientRect().width/sheet.offsetWidth;
  const top=el.getBoundingClientRect().top;
  const box=node=>{
    const r=node.getBoundingClientRect();
    return [(r.top-top)/scale,(r.bottom-top)/scale,(r.left-el.getBoundingClientRect().left)/scale,r.width/scale];
  };
  const style=getComputedStyle(sheet);
  const pages=Array.from(sheet.querySelectorAll('[data-page-card]'),card=>{
    const [a,b]=box(card);
    return [a+parseFloat(style.paddingTop),b-parseFloat(style.paddingBottom)];
  });
  const fit=([a,b])=>pages.some(([start,end])=>a>=start-1&&b<=end+1);
  const parts=Array.from(el.querySelectorAll('[data-table-part]'),part=>({
    row:+part.dataset.tablePart, rows:part.querySelectorAll('tbody tr').length,
    rect:box(part), headers:part.querySelectorAll('thead tr').length,
  }));
  const below=box(el.querySelector(':scope > p:last-child'));
  return {pages,parts,below,valid:parts.every(p=>fit(p.rect))&&fit(below)};
}

test('long tables continue across pages with one editable grid and repeatable headers', async t=>{
  const app=express();
  app.use(express.static('dist'));
  const server=app.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.closeAllConnections();server.close();});
  const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome'});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:1600,height:1000}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(12000);
  await page.route('https://**/*',r=>r.abort());
  const prose=page.locator('.paper-prose');
  const settle=async()=>{
    await prose.evaluate(async el=>{
      await document.fonts.ready;
      let idle=0;
      for(let i=0;i<50&&idle<4;i++){
        await new Promise(resolve=>requestAnimationFrame(resolve));
        const {rafId,timerId,settleId}=el.editor.storage.academicPagination;
        idle=rafId==null&&timerId==null&&settleId==null?idle+1:0;
      }
      if(idle<4)throw Error('Table pagination did not settle');
    });
  };
  for(const [template,span] of [['blank','column'],['ieee','column'],['ieee','full']]){
    await page.goto('http://127.0.0.1:'+server.address().port+'/?template='+template);
    const rows=Array.from({length:count},(_,i)=>[code(i),'A wrapped description of the results in this row.','OK']);
    const attrs={id:'test',title:'Test table',span,widthPercent:90,columnWidths:[25,55,20],
      headerRows:[[{text:'LabelColumn',rowSpan:2},{text:'Values',colSpan:2}],[{text:'Description'},{text:'State'}]],
      bodyMerges:[{row:29,col:2,rowSpan:6,colSpan:1}],rows,footnote:'FootnoteOnly'};
    const paragraph=text=>({type:'paragraph',content:[{type:'text',text}]});
    const doc={type:'doc',content:[paragraph('Opening. '.repeat(60)),{type:'academicTable',attrs},paragraph('After table.')]};
    await prose.evaluate((el,doc)=>el.editor.commands.setContent(doc),doc);
    const check=async()=>{
      await settle();
      const result=await prose.evaluate(layout);
      assert.ok(result.valid,template+' '+span+' '+JSON.stringify(result));
      assert.ok(result.parts.length>=3);
      assert.equal(result.parts.reduce((sum,p)=>sum+p.rows,0),count);
      assert.ok(result.parts.every(p=>p.headers===2&&p.rows>0&&!(p.row>29&&p.row<35)));
      assert.ok(result.parts.every(p=>Math.abs(p.rect[3]-result.parts[0].rect[3])<1));
      if(template==='ieee'&&span==='column')assert.ok(result.parts.some(p=>p.rect[2]>300));
      return result.parts;
    };
    const parts=await check();
    await page.keyboard.press('Control+f');
    const find=page.getByLabel('Find text',{exact:true});
    await find.fill('LabelColumn');
    await page.getByRole('search').getByText('1 of 1',{exact:true}).waitFor();
    await find.fill(code(count-1));
    await page.waitForFunction(()=>{
      const range=CSS.highlights.get('paper-current')?.values().next().value;
      const cell=document.querySelector('[data-find-field="rows.107.0"]').getBoundingClientRect();
      const viewport=document.querySelector('.paper-viewport').getBoundingClientRect();
      const rect=range?.getBoundingClientRect();
      return rect && rect.top>viewport.top && rect.bottom<viewport.bottom &&
        rect.top>=cell.top-3 && rect.bottom<=cell.bottom+3 && rect.left>=cell.left-3 && rect.right<=cell.right+3;
    });
    await page.getByRole('button',{name:'Close find'}).click();
    const idx=parts[1].row-1;
    const cell=prose.getByLabel('Row '+(idx+1)+', column 2',{exact:true});
    await cell.click();
    await page.keyboard.press('Control+a');
    await page.keyboard.insertText('Wrapping can move this entire row onto a different page. '.repeat(span==='full'?14:7));
    const moved=await check();
    assert.ok(moved[1].row<parts[1].row);
    assert.ok(await cell.evaluate(el=>el.contains(document.activeElement)),'Focus survives row migration');
    await page.keyboard.press('End');
    await page.keyboard.press('x');
    assert.ok((await cell.textContent()).endsWith('x'));
    await page.getByRole('button',{name:'View Paper',exact:true}).click();
    await check();
    await checkPrint(page);
    await page.getByRole('button',{name:'Edit Paper',exact:true}).click();
    const json=await prose.evaluate(el=>el.editor.getJSON());
    assert.equal(json.content.filter(node=>node.type==='academicTable').length,1);
    assert.equal(json.content[1].attrs.rows.length,count);
    assert.ok(json.content[1].attrs.rows[idx][1].endsWith('x'));
    json.content[1].attrs.rows=rows.slice(0,3);
    json.content[1].attrs.bodyMerges=[];
    await prose.evaluate((el,doc)=>el.editor.commands.setContent(doc),json);
    await settle();
    assert.equal(await prose.locator('[data-table-part]').count(),1);
    assert.equal(await page.locator('[data-page-card]').count(),1);
  }
  await t.test('row additions focus immediately and only measure the edited table',async()=>{
    await prose.evaluate(el=>{
      const p=text=>({type:'paragraph',content:[{type:'text',text}]});
      const table=(id,n)=>({type:'academicTable',attrs:{id,title:'Study results',span:'column',
        rows:Array.from({length:n},(_,j)=>['A'+j,'B'+j,'C'+j])}});
      el.editor.commands.setContent({type:'doc',content:[p('Study results'),table('extend',75),
        ...Array.from({length:60},(_,i)=>i===7?table('other',5):p(i+' Examples from the study. '.repeat(5)))]});
    });
    await settle();
    const table=prose.locator('.node-academicTable').first();
    assert.ok(await table.locator('[data-table-part]').count()>1);
    const field=n=>table.getByLabel('Row '+n+', column 2',{exact:true});
    await field(75).click();
    await settle();
    await prose.evaluate(el=>{
      window.untouched=el.querySelectorAll('[data-table-layout]')[1];
      window.fullPasses=0;
      window.rowObserver=new MutationObserver(rs=>window.fullPasses+=rs.length/2);
      window.rowObserver.observe(el,{attributeFilter:['data-measuring']});
    });
    await page.keyboard.press('Enter');
    await page.keyboard.type('Added');
    await settle();
    assert.equal(await field(76).innerText(),'Added');
    assert.ok(await field(76).evaluate(el=>el.contains(document.activeElement)));
    await page.locator('.block-tools-dock [data-tooltip="Add Row"]').click();
    await page.keyboard.type('Next');
    await settle();
    assert.ok(await field(77).evaluate(el=>el.contains(document.activeElement)));
    assert.equal(await page.evaluate(()=>{window.rowObserver.disconnect();return window.fullPasses}),0);
    // An unchanged row must still write into the latest copy of the grid.
    await field(1).click();
    await page.keyboard.press('End');
    await page.keyboard.type('!');
    const rows=await prose.evaluate(el=>el.editor.getJSON().content[1].attrs.rows);
    assert.equal(rows[0][1],'B0!');
    assert.deepEqual(rows.slice(-3).map(r=>r[1]),['B74','Added','Next']);
    assert.ok(await prose.evaluate(el=>el.contains(window.untouched)));
    await settle();
    const breaks=()=>table.locator('[data-table-part]').evaluateAll(parts=>parts.map(p=>p.dataset.tablePart));
    const edited=await breaks();
    await page.evaluate(()=>document.fonts.dispatchEvent(new Event('loadingdone')));
    await settle();
    assert.deepEqual(await breaks(),edited);
    await field(38).click();
    await settle();
    const remove=page.getByLabel('Delete row or column',{exact:true});
    await remove.selectOption({label:'Row 38'});
    await settle();
    assert.equal(await field(38).innerText(),'B38');
    assert.ok(await field(38).evaluate(el=>el.contains(document.activeElement)));
    await remove.selectOption({label:'Column 2'});
    await settle();
    assert.equal(await field(38).innerText(),'C38');
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Control+z');
    await settle();
    assert.deepEqual(await prose.evaluate(el=>el.editor.getJSON().content[1].attrs.rows),rows);
  });
  await t.test('an edit before several full-width tables settles in a single pagination cycle',async()=>{
    await page.getByLabel('Paper Zoom Percentage').fill('85');
    await page.getByLabel('Paper Zoom Percentage').press('Enter');
    const sample='We compared the collected data with results from previous studies. ';
    await prose.evaluate((el,text)=>{
      const content=Array.from({length:145},(_,i)=>i%50===4
        ? {type:'academicTable',attrs:{id:'wide-'+i,title:'Study Results',span:'full',
            rows:Array.from({length:i<50?12:4},(_,j)=>['A'+j,'B'+j,'C'+j])}}
        : {type:'paragraph',content:[{type:'text',text:text.repeat(5)}]});
      el.editor.commands.setContent({type:'doc',content});
    },sample);
    await settle();
    await prose.evaluate((el,text)=>el.editor.commands.insertContentAt(1,text),sample);
    await settle();
    const positions=()=>prose.evaluate(el=>{
      const top=el.getBoundingClientRect().top;
      return [...el.querySelectorAll(':scope > p, [data-table-part]')].map(block=>{
        const rect=block.getBoundingClientRect();
        return [rect.left,rect.top-top,rect.height];
      });
    });
    const edited=await positions();
    assert.equal(await prose.locator('[data-table-layout]').count(),3);
    await page.evaluate(()=>document.fonts.dispatchEvent(new Event('loadingdone')));
    await settle();
    const fresh=await positions();
    assert.equal(edited.length,fresh.length);
    edited.forEach((rect,i)=>assert.ok(rect.every((value,j)=>Math.abs(value-fresh[i][j])<0.5),
      'Block '+i+' moved on a fresh layout'));
  });
  assert.deepEqual(errors,[]);
});
