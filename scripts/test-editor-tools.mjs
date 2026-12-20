import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { unzipSync } from 'fflate';

test('live cross-references, grid editing and figure adjustments',async t=>{
  const server=await createServer({server:{host:'127.0.0.1',port:0,hmr:false}});
  t.after(()=>server.close());
  await server.listen();
  const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome'});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:1440,height:960}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(8000);
  await page.route('https://**/*',route=>route.abort());
  await page.goto(server.resolvedUrls.local[0]+'?template=ieee');
  const prose=page.locator('.paper-prose');
  await prose.waitFor({timeout:30000}); // A cold Vite run may need to rebuild dependencies.
  const button=name=>page.getByRole('button',{name,exact:true});
  const get=type=>prose.evaluate((el,type)=>el.editor.getJSON().content.find(n=>n.type===type)?.attrs,type);
  const table=prose.locator('.node-academicTable');
  const data=await prose.evaluate(el=>{
    const canvas=document.createElement('canvas');
    canvas.width=240;canvas.height=120;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='red';ctx.fillRect(0,0,120,120);
    ctx.fillStyle='blue';ctx.fillRect(120,0,120,120);
    const src=canvas.toDataURL();
    el.editor.commands.setContent({type:'doc',content:[
      {type:'paragraph',content:[{type:'text',text:'See '}]},
      {type:'academicFigure',attrs:{id:'a',caption:'Overview',src}},
      {type:'academicFigure',attrs:{id:'b',caption:'Results',src}},
      {type:'academicTable',attrs:{id:'c',title:'Data',rows:[['A','B','C'],['D','E','F']]}},
      {type:'paragraph'},
    ]});
    el.editor.commands.setTextSelection(5);
    return src;
  });
  await button('Cross-reference').click();
  await page.getByLabel('Search reference targets').fill('Results');
  await page.getByRole('button',{name:/Fig\. 2 Results/}).click();
  const refs=prose.locator('.node-crossReference');
  await refs.first().waitFor();
  assert.equal(await refs.first().innerText(),'Fig. 2');
  await page.keyboard.type(' and Table I. ');
  await refs.nth(1).waitFor();
  assert.equal(await refs.nth(1).innerText(),'Table I');
  await prose.evaluate(el=>el.editor.commands.setNodeSelection(el.editor.state.doc.firstChild.nodeSize));
  await button('Move down').click();
  await refs.first().getByText('Fig. 1').waitFor();
  await refs.first().click();
  assert.equal(await prose.evaluate(el=>el.editor.state.selection.node?.attrs.id),'b');
  // Keep the two structural edits in separate undo groups.
  await page.waitForTimeout(550);
  await button('Delete Figure').click();
  await refs.first().getByText('[Missing figure]',{exact:true}).waitFor();
  await prose.evaluate(el=>el.editor.commands.undo());
  await refs.first().getByText('Fig. 1').waitFor();
  const cell=(r,c)=>table.getByLabel('Row '+r+', column '+c,{exact:true});
  await cell(1,2).click();
  const alignment=field=>field.evaluate(el=>getComputedStyle(el).textAlign);
  const paragraph=await prose.locator(':scope > p').first().getAttribute('style');
  await button('Align Center').click();
  assert.equal(await alignment(cell(1,2)),'center');
  assert.ok(await cell(1,2).evaluate(e=>e.contains(document.activeElement)));
  await cell(2,2).click({modifiers:['Shift']});
  await button('Align Left').click();
  assert.equal(await alignment(cell(1,2)),'left');
  assert.equal(await alignment(cell(2,2)),'left');
  assert.equal(await prose.locator(':scope > p').first().getAttribute('style'),paragraph);
  await cell(1,2).click();
  const lines=page.getByLabel('Row and column separators');
  const grid=table.locator('.academic-grid');
  const borders=()=>grid.evaluate(el=>Array.from(el.rows,row=>Array.from(row.cells,c=>{
    const style=getComputedStyle(c);
    return [style.borderBottomWidth,style.borderRightWidth];
  })));
  const initialBorders=await borders();
  await lines.click();
  await button('Below 1.5 pt').click();
  await button('Right 1.5 pt').click();
  const separated=await borders();
  assert.ok(separated[1].every(([bottom])=>bottom==='2px'));
  assert.ok(separated.every(row=>row[1][1]==='2px'));
  await cell(2,3).click();
  await lines.click();
  await button('Above off').click();
  await button('Left off').click();
  assert.deepEqual(await borders(),initialBorders);
  await cell(1,2).click();
  await lines.click();
  await button('Below 0.75 pt').click();
  assert.ok((await borders())[1].every(([bottom])=>bottom==='1px'));
  await button('Below 2.25 pt').click();
  await button('Right 3 pt').click();
  await page.keyboard.press('Escape');
  assert.ok((await borders())[1].every(([bottom])=>bottom==='3px'));
  await cell(1,2).press('Enter');
  assert.ok(await cell(2,2).evaluate(e=>e.contains(document.activeElement)));
  // Keep focus in the nested editor instead of refocusing its wrapper on each key.
  await page.keyboard.press('End');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('Second');
  assert.equal(await cell(2,2).innerText(),'E\nSecond');
  const input=page.locator('.block-tools-dock').getByLabel('Cell image file');
  await input.setInputFiles({name:'Diagram.png',mimeType:'image/png',buffer:Buffer.from(data.split(',')[1],'base64')});
  const photo=table.getByRole('img',{name:'Diagram'});
  await photo.waitFor();
  const insert=page.locator('.block-tools-dock').getByLabel('Insert row or column');
  await insert.selectOption('above');
  await cell(3,2).waitFor();
  await cell(3,2).click();
  await insert.selectOption('left');
  await cell(3,4).waitFor();
  assert.equal(await alignment(cell(3,3)),'left');
  assert.deepEqual((await get('academicTable')).separators,{row:[1],col:[3],weights:{'row:1':2.25,'col:3':3}});
  assert.ok((await borders()).every(row=>row[2][1]==='4px'));
  assert.equal(await cell(3,3).innerText(),'E\nSecond');
  assert.deepEqual((await get('academicTable')).rows,[['A','','B','C'],['','','',''],['D','','E\nSecond','F']]);
  assert.deepEqual(await photo.evaluate(e=>[e.closest('td').dataset.cellRow,e.closest('td').dataset.cellCol]),['2','2']);
  await refs.first().click();
  await button('Crop & resize').click();
  const modal=page.getByRole('dialog',{name:'Crop and resize'});
  assert.equal(await modal.getByLabel('Lock proportions').isChecked(),true);
  await modal.getByLabel('Lock proportions').uncheck();
  const height=await modal.getByLabel('Height').inputValue();
  await modal.getByLabel('Left',{exact:true}).fill('50');
  await modal.getByLabel('Width',{exact:true}).fill('65');
  assert.equal(await modal.getByLabel('Height').inputValue(),height);
  await button('Apply').click();
  const fig=await get('academicFigure');
  assert.equal(fig.originalSrc,data);
  assert.equal(fig.adjustment.left,50);
  assert.equal(fig.adjustment.width,65);
  await prose.evaluate(el=>el.editor.commands.setContent(el.editor.getJSON()));
  await photo.waitFor();
  assert.equal((await get('academicFigure')).adjustment.height,Number(height));
  const encoded=await prose.evaluate(async el=>{
    const {buildDocxBlob}=await import('/src/utils/exporters.ts');
    const {blob}=await buildDocxBlob({editorJson:el.editor.getJSON(),templateId:'ieee',references:[],citationStyle:'ieee',filenameMeta:{customTitle:'Test'}});
    const reader=new FileReader();
    return new Promise(resolve=>{reader.onload=()=>resolve(reader.result.split(',')[1]);reader.readAsDataURL(blob);});
  });
  const xml=new TextDecoder().decode(unzipSync(Buffer.from(encoded,'base64'))['word/document.xml']);
  assert.ok(xml.includes('Fig. 1</w:t>')&&xml.includes('Table I</w:t>'));
  assert.equal(xml.match(/<w:drawing>/g)?.length,3);
  assert.ok(/<w:right [^>]*w:sz="24"/.test(xml));
  assert.ok(/<w:bottom [^>]*w:sz="18"/.test(xml));
  await cell(1,2).click();
  await lines.click();
  await button('Clear all separators').click();
  await page.keyboard.press('Escape');
  assert.equal((await get('academicTable')).separators,null);
  await refs.first().click();
  await button('Crop & resize').click();
  await button('Restore original').click();
  assert.equal((await get('academicFigure')).src,data);
  const md=await prose.evaluate(async el=>{
    const {exportToMarkdown}=await import('/src/utils/exporters.ts');
    const click=HTMLAnchorElement.prototype.click;
    let text;
    HTMLAnchorElement.prototype.click=function(){text=fetch(this.href).then(r=>r.text());};
    try{
      exportToMarkdown({editorJson:el.editor.getJSON(),templateId:'ieee',references:[],citationStyle:'ieee',filenameMeta:{customTitle:'Test'}});
      return await text;
    }finally{HTMLAnchorElement.prototype.click=click;}
  });
  assert.ok(md.includes('See Fig. 1 and Table I.'));
  assert.ok(md.includes('![Cell image](data:image/png;base64,'));
  await cell(3,3).click();
  await cell(3,3).press('Enter');
  await cell(4,3).waitFor();
  assert.ok(await cell(4,3).evaluate(e=>e.contains(document.activeElement)));
  await prose.evaluate(el=>{
    el.editor.commands.setTextSelection(1);
    el.editor.view.pasteText('See Table I and Figure 2, but Table 22 is unavailable. ');
  });
  await refs.nth(3).waitFor();
  assert.deepEqual(await refs.allInnerTexts(),['Table I','Fig. 2','Fig. 1','Table I']);
  assert.ok((await prose.innerText()).includes('Table 22 is unavailable'));
  await prose.evaluate(el=>{
    el.editor.commands.setContent({type:'doc',content:[
      {type:'paragraph'},
      {type:'academicTable',attrs:{id:'grouped',title:'Data',
        headerRows:[[{text:'Metric',rowSpan:2},{text:'Scores',colSpan:2}],[{text:'First'},{text:'Last'}]],
        rows:[['A','5','7'],['B','8','9']],bodyMerges:[{row:0,col:0,rowSpan:2,colSpan:1}]}},
      {type:'paragraph'}]});
  });
  await cell(1,2).click();
  const header=table.getByLabel('Header row 1, column 2',{exact:true});
  await header.click({position:{x:12,y:8}}); // The center of this merged header is a resize handle.
  await header.press('Control+Shift+R');
  assert.equal(await alignment(header),'right');
  await cell(2,2).click({modifiers:['Shift']});
  await button('Align Center').click();
  assert.equal(await alignment(header),'center');
  assert.equal(await alignment(cell(2,2)),'center');
  await cell(1,2).click();
  await insert.selectOption('right');
  await cell(1,4).waitFor();
  await cell(1,2).click();
  await insert.selectOption('below');
  await cell(3,4).waitFor();
  const group=await get('academicTable');
  assert.equal(group.headerRows[0][1].colSpan,3);
  assert.equal(group.headerRows[1][2].text,'Last');
  assert.equal(group.bodyMerges[0].rowSpan,3);
  assert.equal(group.rows[2][3],'9');
  await prose.evaluate(el=>{
    el.editor.commands.setContent({type:'doc',content:[
      {type:'paragraph'},
      {type:'academicEquation',attrs:{id:'force',latex:'F=ma'}},
      {type:'academicAlgorithm',attrs:{id:'sort',caption:'Sort values',steps:'return values'}},
      {type:'paragraph'},
    ]});
    el.editor.chain().focus().setTextSelection(1).run();
  });
  await button('Cross-reference').click();
  const picker=page.getByRole('dialog',{name:'Insert cross-reference'});
  await button('Equations').click();
  await picker.getByLabel('Search reference targets').fill('Eq 1');
  await picker.getByRole('button',{name:/Eq\. \(1\)/}).click();
  await page.keyboard.type(' and Algorithm 1, Equation 1. Eq. (1)');
  await page.keyboard.press('Tab');
  await prose.evaluate(el=>el.editor.view.pasteText(' See Alg. 1 or Eq.(1), not Equation 12.'));
  await refs.nth(5).waitFor();
  assert.deepEqual(await refs.allInnerTexts(),['Eq. (1)','Algorithm 1','Eq. (1)','Eq. (1)','Algorithm 1','Eq. (1)']);
  assert.ok((await prose.innerText()).includes('not Equation 12.'));
  await prose.evaluate(el=>el.editor.commands.insertContentAt(0,[
    {type:'academicEquation',attrs:{id:'first-eq',latex:'a=b'}},
    {type:'academicAlgorithm',attrs:{id:'first-alg',caption:'Read values',steps:'read values'}},
  ]));
  assert.deepEqual(await refs.allInnerTexts(),['Eq. (2)','Algorithm 2','Eq. (2)','Eq. (2)','Algorithm 2','Eq. (2)']);
  await refs.nth(1).click();
  assert.equal(await prose.evaluate(el=>el.editor.state.selection.node?.attrs.id),'sort');
  for (const template of ['ieee','apa','imrad','slr','blank']) {
    if(template!=='ieee')await page.goto(server.resolvedUrls.local[0]+'?template='+template);
    await prose.evaluate(el=>{
      el.editor.commands.setContent({type:'doc',content:[
        {type:'paragraph'},
        {type:'academicTable',attrs:{id:'table',title:'Data',rows:[['1','2','3']]}},
        {type:'academicFigure',attrs:{id:'chart',caption:'Results'}},
        {type:'paragraph'},
      ]});
      el.editor.chain().focus().setTextSelection(1).run();
    });
    await page.waitForFunction(()=>document.activeElement===document.querySelector('.paper-prose'));
    await page.keyboard.type('See table 1, fig 1. Figure 12 and stable 1. FIG. 1');
    await page.keyboard.press('Tab');
    await page.keyboard.type(' and table 1');
    await page.keyboard.press('Enter');
    const fig=template==='ieee'?'Fig. 1':'Figure 1';
    const tbl=template==='ieee'?'Table I':'Table 1';
    assert.deepEqual(await refs.allInnerTexts(),[tbl,fig,fig,tbl],template);
    assert.equal(await prose.locator(':scope > p').first().textContent(),
      'See '+tbl+', '+fig+'. Figure 12 and stable 1. '+fig+' and '+tbl);
    assert.equal(await prose.locator(':scope > p').count(),3);
    assert.equal(await prose.locator('figcaption .font-bold').innerText(),fig+'.');
    assert.ok(await refs.evaluateAll(nodes=>nodes.every(el=>
      getComputedStyle(el.querySelector('[role=link]')).color===getComputedStyle(el.closest('p')).color)));
  }
  assert.deepEqual(errors,[]);
});
