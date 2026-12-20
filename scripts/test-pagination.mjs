// npm run test:pagination uses a clean Chrome profile. Set BROWSER_CHANNEL=msedge
// to run against an installed Edge instead.
import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

// Paragraphs and tables can span pages. Check every text fragment, table
// segment, caption, note, figure and reference against the printable area.
function inspectLayout() {
  const sheet = document.querySelector('.paper-sheet');
  const prose = sheet.querySelector('.paper-prose');
  const style = getComputedStyle(sheet);
  const scale = sheet.getBoundingClientRect().width / sheet.offsetWidth;
  const pages = [...sheet.querySelectorAll('[data-page-card]')].map(card => {
    const box = card.getBoundingClientRect();
    return {
      top: box.top + parseFloat(style.paddingTop) * scale,
      bottom: box.bottom - parseFloat(style.paddingBottom) * scale,
      left: box.left + parseFloat(style.paddingLeft) * scale,
      right: box.right - parseFloat(style.paddingRight) * scale,
      first: Infinity,
    };
  });

  const errors = [];
  function check(rect, label) {
    if (!rect.width || !rect.height) return;
    const page = pages.find(p => rect.top >= p.top - scale && rect.bottom <= p.bottom + scale);
    // The reference hover area extends 4 CSS pixels beyond its text.
    if (!page || rect.left < page.left - 4 * scale || rect.right > page.right + 4 * scale) {
      errors.push(label);
    } else {
      page.first = Math.min(page.first, (rect.top - page.top) / scale);
    }
  }

  const range = document.createRange();
  const walker = document.createTreeWalker(prose, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const text = walker.currentNode;
    if (text.parentElement.closest('[data-node-view-wrapper]')) continue;
    range.selectNodeContents(text);
    for (const rect of range.getClientRects()) check(rect, text.data.slice(0, 40));
  }
  for (const element of prose.querySelectorAll(
    ':scope > .react-renderer:not(.node-referencesBlock,.node-academicTable) > [data-node-view-wrapper], ' +
    '[data-ref-header], [data-ref-item-idx], figure, [data-table-caption], [data-table-note], table, table tr',
  )) {
    check(element.getBoundingClientRect(), element.textContent.slice(0, 40));
  }
  pages.forEach(({ first }, index) => {
    if (first > 16) errors.push(`Page ${index + 1} starts ${first}px below the margin`);
  });
  return { count: pages.length, errors };
}

test('IEEE content stays inside the printed area as the editor reflows', async t => {
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false } });
  t.after(() => server.close());
  await server.listen();
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  const exceptions = [];
  page.on('pageerror', error => exceptions.push(error.message));
  await page.route('https://**/*', route => route.abort());
  await page.goto(server.resolvedUrls.local[0] + '?template=ieee');
  await page.locator('[data-tooltip="Switch Academic Paper Template"]').click();
  await page.locator('div').filter({ hasText: /^IEEE \/ Engineering Conference/ })
    .getByText('Sample Paper', { exact: true }).click();
  await page.locator('.paper-prose figure img').evaluate(image => image.decode());
  await page.evaluate(() => document.fonts.ready);

  async function checkLayout(label, minimumPages = 2) {
    // Wait for the editor's debounced resize observer and both animation frames.
    await page.waitForFunction(() => {
      const storage = document.querySelector('.paper-prose').editor.storage.academicPagination;
      return storage.timerId === null && storage.rafId === null && storage.wrapStarted == null;
    });
    const layout = await page.evaluate(inspectLayout);
    assert.deepEqual(layout.errors, [], label);
    assert.ok(layout.count >= minimumPages, label);
    return layout.count;
  }

  await page.locator('[data-page-card]').nth(1).waitFor();
  async function checkPaperEdges() {
    const sheet = page.locator('.paper-sheet');
    const state = () => sheet.evaluate(el => {
      const { selection } = el.querySelector('.paper-prose').editor.state;
      return [el.closest('main').scrollTop, selection.from, selection.to];
    });
    const first = page.locator('[data-page-card]').first();
    const second = page.locator('[data-page-card]').nth(1);
    await sheet.locator('.paper-prose > p').first().click({ position: { x: 24, y: 6 } });
    await sheet.evaluate(el => { el.closest('main').scrollTop = 0; });
    const { x, y, width } = await first.boundingBox();
    const checkClick = async (label, left, top) => {
      const before = await state();
      await page.mouse.click(left, top);
      // TipTap schedules focus and scrolling on the next animation frame.
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const after = await state();
      assert.equal(after[0], before[0], label + ' should not scroll');
      if (label === 'Between pages') assert.deepEqual(after, before, label);
    };
    await checkClick('Left margin', x + 5, y + 250);
    await checkClick('Right margin', x + width - 5, y + 250);
    await checkClick('Top edge', x + width / 2, y + 5);
    await second.evaluate(el => {
      const main = el.closest('main');
      main.scrollTop += el.getBoundingClientRect().top - main.getBoundingClientRect().top - 230;
    });
    const box = await first.boundingBox();
    const bottom = box.y + box.height;
    const next = (await second.boundingBox()).y;
    await checkClick('Bottom margin', x + width / 3, bottom - 10);
    await checkClick('Between pages', x + width / 3, (bottom + next) / 2);
    await checkClick('Next page top margin', x + width / 3, next + 10);
    await checkClick('Next page side', x + 6, next + 150);
    // Aim at a wrapped line in each column and check the actual browser caret.
    await sheet.evaluate(el => { el.closest('main').scrollTop = 0; });
    for (const right of [false, true]) {
      const line = await sheet.evaluate((el, right) => {
        const paper = el.getBoundingClientRect();
        const frame = el.closest('main').getBoundingClientRect();
        const range = document.createRange();
        for (const p of el.querySelectorAll('.paper-prose > p')) {
          range.selectNodeContents(p);
          const lines = [...range.getClientRects()].filter(r =>
            r.top > frame.top && r.bottom < frame.bottom && r.width > paper.width * 0.34 &&
            (r.left > paper.left + paper.width / 2) === right);
          if (lines.length > 1) {
            const rect = lines[1];
            return { y: (rect.top + rect.bottom) / 2, x: right ? rect.right : rect.left };
          }
        }
      }, right);
      assert.ok(line, 'Found a visible line in the target column');
      await checkClick('Line edge', right ? x + width - 5 : x + 5, line.y);
      const caret = await sheet.evaluate((el, right) => {
        const sel = window.getSelection();
        // A collapsed range at a soft wrap can report the previous line's
        // end. Measure the character immediately inside the clicked line.
        const range = sel.getRangeAt(0).cloneRange();
        if (right) range.setStart(sel.focusNode, sel.focusOffset - 1);
        else range.setEnd(sel.focusNode, sel.focusOffset + 1);
        const r = range.getBoundingClientRect();
        return { x: right ? r.right : r.left, y: (r.top + r.bottom) / 2, focused: document.activeElement === el.querySelector('.paper-prose') };
      }, right);
      assert.ok(caret.focused && Math.abs(line.y - caret.y) < 4 && Math.abs(line.x - caret.x) < 6,
        JSON.stringify({ right, line, caret }));
    }
  }
  await checkLayout('A4');
  await checkPaperEdges();
  await page.getByRole('button', { name: 'Letter', exact: true }).click();
  await page.getByLabel('Paper Zoom Percentage').fill('75');
  const letterPages = await checkLayout('Letter at 75%');
  await checkPaperEdges();
  assert.equal(await page.locator('[data-ref-item-idx]').count(), 15);
  await page.getByText('View Paper', { exact: true }).click();
  await checkLayout('Preview');
  await page.getByText('Edit Paper', { exact: true }).click();
  await checkLayout('Back in the editor');

  const prose = page.locator('.paper-prose');
  const original = await prose.evaluate(el => el.editor.getJSON());
  await prose.evaluate(el => {
    const text = 'Editing a paragraph above the figure should move all subsequent pages. ';
    const paragraph = el.querySelector(':scope > p');
    const start = el.editor.view.posAtDOM(paragraph, 0);
    el.editor.commands.insertContentAt(start, text.repeat(320));
  });
  await checkLayout('Long edit above the figure', letterPages + 2);
  await prose.evaluate(el => el.editor.commands.undo());
  assert.equal(await checkLayout('Undo'), letterPages);
  assert.deepEqual(await prose.evaluate(el => el.editor.getJSON()), original);

  // Delay image dimensions until after the editor has paginated the new node.
  let release;
  const ready = new Promise(resolve => { release = resolve; });
  await page.route('**/delayed-chart.svg', async route => {
    await ready;
    await route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="520"/>',
    });
  });
  await prose.evaluate(el => {
    const doc = structuredClone(el.editor.getJSON());
    const figure = doc.content.find(node => node.type === 'academicFigure');
    figure.attrs.src = '/delayed-chart.svg';
    figure.attrs.widthMode = 'full';
    el.editor.commands.setContent(doc);
  });
  const chart = prose.locator('figure img[src="/delayed-chart.svg"]');
  await chart.waitFor({ state: 'attached' });
  try {
    await checkLayout('Before image load');
  } finally {
    release();
  }
  await chart.evaluate(image => image.decode());
  await checkLayout('After full-width image load');

  // Write above an existing bibliography without waiting for resize timers.
  // Even one stale frame can leave references painted across the page gap.
  await page.getByRole('button', { name: 'A4', exact: true }).click();
  await page.getByLabel('Paper Zoom Percentage').fill('100');
  const overflow = await prose.evaluate(async el => {
    const editor=el.editor;
    const sheet=el.closest('.paper-sheet');
    const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
    const sentence='We analyzed temperature records taken at the station. ';
    editor.commands.setContent({type:'doc',content:[
      {type:'heading',attrs:{level:2},content:[{type:'text',text:'IV. Methodology'}]},
      {type:'paragraph',content:[{type:'text',text:sentence.repeat(90)}]},
      {type:'referencesBlock'},{type:'paragraph'}
    ]});
    for(let i=0;i<5;i++)await frame();
    const errors=[];
    for(let i=1;i<=60;i++){
      const p=el.querySelector(':scope > p');
      const pos=editor.view.posAtDOM(p,p.childNodes.length);
      editor.commands.insertContentAt(pos,i%2?' site':sentence);
      await frame();
      const style=getComputedStyle(sheet);
      const scale=sheet.getBoundingClientRect().width/sheet.offsetWidth;
      const pages=[...sheet.querySelectorAll('[data-page-card]')].map(node=>{
        const r=node.getBoundingClientRect();
        return [r.top+parseFloat(style.paddingTop)*scale,r.bottom-parseFloat(style.paddingBottom)*scale];
      });
      const refs=el.querySelectorAll('[data-ref-item-idx]');
      if(refs.length!==15)errors.push('Missing references at edit '+i);
      for(const ref of refs){
        const r=ref.getBoundingClientRect();
        if(!pages.some(([a,b])=>r.top>=a-1&&r.bottom<=b+1))errors.push([i,ref.dataset.refItemIdx]);
      }
    }
    return errors;
  });
  assert.deepEqual(overflow,[]);
  await checkLayout('Rapid writing above existing references');
  // Text above a full-width table balances into two short columns. Counting it
  // as one column used to move the last six entries onto an unnecessary page.
  // The 150-repeat boundary case fits in two pages with some font metrics.
  // Keep it and exercise a longer manuscript that requires a third page.
  for (const [repeat, pages] of [[25,1],[40,2],[150,null],[210,3]]) {
    await prose.evaluate((el,n)=>{
      const text=(type,text)=>({type,content:[{type:'text',text}]});
      el.editor.commands.setContent({type:'doc',content:[
        text('paragraph','We analyzed temperature records taken at the station. '.repeat(n)),
        {type:'academicTable',attrs:{id:'wide',title:'Summary',span:'full',rows:Array(5).fill(['A','B','C'])}},
        ...['Results','Conclusion','Acknowledgement'].map(title=>text('heading',title)),
        {type:'referencesBlock'},{type:'paragraph'}
      ]});
    },repeat);
    await page.getByLabel('Paper Zoom Percentage').fill(repeat===25?'65':'100');
    const actual=await checkLayout('References below full table '+repeat,1);
    if(pages==null)assert.ok(actual===2||actual===3,'Unexpected page count for the boundary case');
    else assert.equal(actual,pages,'References below full table '+repeat);
    assert.equal(await prose.locator(':scope > p').first().textContent(),'We analyzed temperature records taken at the station. '.repeat(repeat));
    assert.equal(await prose.locator('[data-ref-item-idx]').count(),15);
    if(repeat===40){
      const remaining=await prose.evaluate(el=>{
        const sheet=el.closest('.paper-sheet');
        const bottom=sheet.querySelector('[data-page-card]').getBoundingClientRect().bottom;
        const limit=bottom-parseFloat(getComputedStyle(sheet).paddingBottom);
        return limit-Math.max(...Array.from(el.querySelectorAll('[data-ref-item-idx]'),
          e=>e.getBoundingClientRect().bottom).filter(y=>y<bottom));
      });
      assert.ok(remaining<75,'Use remaining printable space before splitting references');
    }
  }

  await prose.evaluate(el => {
    const paragraph = text => ({type:'paragraph',content:[{type:'text',text}]});
    const item = text => ({type:'listItem',content:[paragraph(text)]});
    const content = Array.from({length:16}, (_,i) => item(('Item ' + i + ' with supporting details. ').repeat(12)));
    content[2].content.push({type:'bulletList',content:[item('Nested detail')]});
    el.editor.commands.setContent({type:'doc',content:[
      paragraph('Introduction. '.repeat(65)),
      {type:'orderedList',attrs:{start:5},content},
    ]});
    el.editor.commands.setTextSelection(el.editor.view.posAtDOM(el.querySelector('li p'),0));
  });
  await page.getByRole('button',{name:'Numbering style'}).click();
  await page.getByRole('menuitemradio',{name:'1.) 2.) 3.)'}).click();
  await prose.locator('ol[data-numbering="dot-paren"] .pagination-page-break').first().waitFor();
  await checkLayout('Numbering across columns and pages');
  assert.equal(await prose.locator('ol').getAttribute('start'), '5');
  assert.equal(await prose.locator('ol ul li').textContent(), 'Nested detail');
  await page.emulateMedia({media:'print'});
  assert.equal(await page.locator('.paper-sheet').evaluate(el => getComputedStyle(el).transform), 'none');
  await page.emulateMedia({media:'screen'});

  // Mid-paragraph breaks must preserve justification and a real caret on
  // both sides, without consuming an extra keypress on the spacer.
  const sample = 'In order to create a credible tower the artificial intelligence planning the attackers must weigh risk, coordinate multi route attacks, manage supplies, and respond to player habit. '.repeat(65);
  await prose.evaluate((el, text) => el.editor.commands.setContent({
    type:'doc', content:[{type:'paragraph',content:[{type:'text',text}]}],
  }), sample);
  await checkLayout('Justified paragraph across columns and pages');
  const boundary = await prose.evaluate(el => {
    const {view} = el.editor;
    const widget = el.querySelector('p .pagination-col-break');
    const p = widget.parentElement;
    const pos = view.posAtDOM(p, [...p.childNodes].indexOf(widget));
    const before = view.coordsAtPos(pos-1,-1);
    const edge = p.getClientRects()[0].right;
    el.editor.commands.focus(pos);
    return {pos, gap:edge-before.right};
  });
  assert.ok(Math.abs(boundary.gap)<1, 'Line should fill left column, gap '+boundary.gap);
  const at = async pos => page.waitForFunction(n =>
    document.querySelector('.paper-prose').editor.state.selection.head === n, pos, {timeout:2500});
  await at(boundary.pos);
  for (const [key, offset] of [['ArrowLeft',-1],['ArrowLeft',-2],['ArrowRight',-1],['ArrowRight',0],['ArrowRight',1]]) {
    await page.keyboard.press(key);
    await at(boundary.pos+offset);
    // Chromium reports an empty Range rect at a paragraph child offset.
    // Compare the editor's caret with the first real glyph on that line.
    assert.ok(await prose.evaluate((el, offset) => {
      const view = el.editor.view;
      const pos = view.state.selection.head;
      const caret = view.coordsAtPos(pos);
      const neighbor = view.coordsAtPos(pos+(offset<0?-1:1));
      return caret.bottom>caret.top && Math.abs(caret.top-neighbor.top)<1;
    },offset), key+' caret');
  }
  await page.keyboard.press('ArrowUp');
  const previous = await prose.evaluate(el=>el.editor.state.selection.head);
  assert.ok(previous<boundary.pos && previous>boundary.pos-100);
  await page.keyboard.press('ArrowDown');
  await at(boundary.pos+1);
  await page.keyboard.press('Shift+ArrowLeft');
  await page.keyboard.press('Shift+ArrowLeft');
  await at(boundary.pos-1);
  assert.equal(await prose.evaluate(el=>el.editor.state.selection.anchor),boundary.pos+1);
  assert.equal(await prose.evaluate(el=>el.editor.state.doc.textContent),sample);
  await prose.evaluate((el,pos)=>el.editor.commands.setTextSelection(pos-1),boundary.pos);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.type('Z');
  const index = boundary.pos-1;
  assert.equal(await prose.evaluate(el=>el.editor.state.doc.textContent),sample.slice(0,index)+'Z'+sample.slice(index));

  await page.goto(server.resolvedUrls.local[0] + '?template=blank');
  const paper = page.locator('[data-page-card]').first();
  const paragraph = prose.locator(':scope > p').first();
  await paragraph.waitFor();
  const edges = await paper.boundingBox();
  const row = await paragraph.boundingBox();
  const y = row.y + row.height / 2;
  await page.mouse.click(edges.x + 5, y);
  await page.keyboard.type('middle');
  assert.equal(await paragraph.textContent(), 'middle');
  await page.mouse.click(edges.x + 5, y);
  await page.keyboard.type('left ');
  await page.mouse.click(edges.x + edges.width - 5, y);
  await page.keyboard.type(' right');
  assert.equal(await paragraph.textContent(), 'left middle right');
  for(const template of ['blank','apa','imrad','slr','ieee']){
    await page.goto(server.resolvedUrls.local[0]+'?template='+template);
    await prose.evaluate(el=>{
      el.editor.commands.setContent({type:'doc',content:Array.from({length:110},(_,i)=>({
        type:'paragraph',content:[{type:'text',text:'We compared the collected data with results from previous studies. '.repeat(2+i%6)}]
      }))});
      el.editor.commands.focus('end');
    });
    await page.locator('[data-page-card]').nth(3).waitFor({state:'attached'});
    await page.evaluate(()=>document.fonts.ready);
    await page.waitForTimeout(750);
    await checkLayout(template+' long draft',4);
    await page.keyboard.type(' additional text');
    await page.waitForTimeout(750);
    await checkLayout(template+' edited long draft',4);
  }
  assert.deepEqual(exceptions, []);
});
