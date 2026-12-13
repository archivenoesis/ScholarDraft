// npm run test:pagination uses a clean Chrome profile. Set BROWSER_CHANNEL=msedge
// to run against an installed Edge instead.
import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

// A paragraph can legitimately span a column or page. Check its individual
// text fragments, but require each figure, table and reference to fit intact.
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
    ':scope > .react-renderer:not(.node-referencesBlock) > [data-node-view-wrapper], ' +
    '[data-ref-header], [data-ref-item-idx], figure, table',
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
      return storage.timerId === null && storage.rafId === null && storage.alignId === null;
    });
    const layout = await page.evaluate(inspectLayout);
    assert.deepEqual(layout.errors, [], label);
    assert.ok(layout.count >= minimumPages, label);
    return layout.count;
  }

  await page.locator('[data-page-card]').nth(1).waitFor();
  await checkLayout('A4');
  await page.getByRole('button', { name: 'Letter', exact: true }).click();
  await page.getByLabel('Paper Zoom Percentage').fill('75');
  const letterPages = await checkLayout('Letter at 75%');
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
  assert.deepEqual(exceptions, []);
});
