import assert from 'node:assert/strict';
import test from 'node:test';
import { Schema } from '@tiptap/pm/model';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { auditReferences, sourceKey } from '../src/utils/referenceAudit.ts';
import { lookupReference, describeLookup, queryFor } from '../src/utils/referenceLookup.ts';

const a = {
  id: 'a',
  authors: 'Smith',
  title: 'Study of large rivers',
  year: '2020',
  venue: 'Nature',
  details: 'https://doi.org/10.1000/TEST(2).',
  type: 'journal',
};
const b = { ...a, id: 'b', authors: 'Jones', title: 'Another study of rivers', details: '' };
const work = {
  DOI: '10.1000/test(2)',
  title: ['A different study'],
  author: [{ family: 'Smith' }],
  issued: { 'date-parts': [[2021]] },
  'container-title': ['Nature'],
};
const schema = new Schema({
  nodes: {
    doc: { content: 'paragraph+' },
    paragraph: { content: 'inline*' },
    text: { group: 'inline' },
    citationNode: { group: 'inline', inline: true, attrs: { refIds: {} } },
  },
  marks: { bold: {}, code: { code: true } },
});
function check(content, style = 'ieee', refs = [a, b]) {
  const doc = schema.node('doc', null, [schema.node('paragraph', null, content)]);
  return auditReferences(doc, refs, style);
}
const cite = (...refIds) => schema.node('citationNode', { refIds });
test('linked references, reordered numbers, broken IDs, duplicates and missing fields', () => {
  assert.deepEqual(check([cite('b', 'a')]).issues, []);
  const audit = check([cite('b', 'b', 'removed'), cite('a')], 'ieee', [a, b, { ...a, id: 'c', year: '' }]);
  const summary = audit.issues.map((i) => i.message).join(' ');
  for (const pattern of [
    /out of order/,
    /missing reference/,
    /Repeated/,
    /Same DOI/,
    /No citation detected/,
    /missing year/,
  ])
    assert.match(summary, pattern);
  assert.equal(audit.used, 2);
});
test('typed ranges span formatting, skip code and reject huge ranges', () => {
  const r = check([
    schema.text('[1]–'),
    schema.text('[2]', [schema.mark('bold')]),
    schema.text(' [99]', [schema.mark('code')]),
    schema.text(' [2-9999999999999]'),
  ]);
  assert.equal(r.used, 2);
  assert.equal(r.citations, 2);
  assert.equal(r.issues[0].from, 1);
  assert.equal(r.issues[0].to, 8);
  assert.match(r.issues[1].message, /missing reference/);
  const apa = check([schema.text('(Jones, 2020; Absent, 2021)')], 'apa');
  assert.equal(apa.used, 1);
  assert.match(apa.issues[1].message, /no matching/);
});
test('DOI normalization, raw entries, metadata and inconclusive responses', async (t) => {
  assert.equal(sourceKey(a).doi, work.DOI);
  assert.equal(queryFor({ ...a, rawText: 'Unstructured fallback text.' }), '');
  assert.equal(
    queryFor({ ...a, rawText: 'Smith, A. (2020). Study of large rivers. Nature, 33.' }),
    'title:' + a.title,
  );
  assert.equal(
    describeLookup(a, { work: { ...work, title: [a.title], 'published-online': { 'date-parts': [[2020]] } } })
      .label,
    'DOI found',
  );
  assert.equal(queryFor({ ...a, rawText: 'Smith, “Study of large rivers,” Nature.' }), 'title:' + a.title);
  assert.equal(queryFor({ ...a, details: 'doi: bad' }), '');
  assert.equal(describeLookup(a, { work }).label, 'DOI found · Review title, year');
  const signal = new AbortController().signal;
  for (const status of [404, 429, 503, 200]) {
    t.mock.method(globalThis, 'fetch', async () => Response.json({ message: { items: [] } }, { status }));
    const result = await lookupReference(queryFor(status === 200 ? b : a), signal);
    assert.equal(describeLookup(a, result).label, 'Unverified');
    assert.equal(!!result.stop, [429, 503].includes(status));
    t.mock.restoreAll();
  }
});
test('editor runs locally until requested and opens findings', async (t) => {
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
  t.after(() => server.close());
  await server.listen();
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1480, height: 900 } });
  page.setDefaultTimeout(12000);
  const requests = [];
  await page.route('https://api.crossref.org/**', (route) => {
    const url = new URL(route.request().url());
    requests.push(url);
    return route.fulfill({
      json: { message: url.search ? { items: [{ ...work, title: [b.title] }] } : work },
    });
  });
  await page.addInitScript(
    (references) =>
      localStorage.setItem(
        'scholardraft_active_doc_v4',
        JSON.stringify({
          version: 1,
          lastSavedAt: new Date().toISOString(),
          references,
          citationStyle: 'ieee',
          templateId: 'ieee',
          paperSize: 'a4',
          filenameMeta: { customTitle: 'Test', useAutoConvention: false },
          editorJson: {
            type: 'doc',
            content: [
              {
                type: 'paragraph',
                content: [
                  { type: 'citationNode', attrs: { refIds: ['b'] } },
                  { type: 'text', text: ' Missing [9]' },
                ],
              },
              { type: 'referencesBlock' },
            ],
          },
        }),
      ),
    [a, b],
  );
  await page.goto(server.resolvedUrls.local[0], { timeout: 90000 });
  await page.locator('[data-recent-project]').first().click();
  await page.getByText('References (2)', { exact: true }).click();
  await page.getByText('Check citations & references').click();
  await page.getByText(/invalid range or missing reference/).click();
  assert.equal(await page.evaluate(() => getSelection().toString()), '[9]');
  assert.equal(requests.length, 0);
  await page.getByText('Verify DOIs (1)').click();
  await page.getByText(/DOI found · Review title, year/).click();
  assert.equal(decodeURIComponent(requests[0].pathname), '/works/' + work.DOI);
  await page.getByText('Search titles (1)').click();
  await page.getByText(/Possible title match/).waitFor();
  assert.equal(requests[1].searchParams.get('query.title'), b.title);
  assert.equal(requests.length, 2);
});
