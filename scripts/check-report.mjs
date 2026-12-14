import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Exercise the real browser download and read the resulting PDF independently.
export async function checkReport(page,mode) {
  const trigger=page.getByRole('button',{name:'Export detailed PDF',exact:true});
  const [file]=await Promise.all([page.waitForEvent('download'),trigger.click()]);
  assert.match(file.suggestedFilename(),new RegExp('^ScholarDraft-AI-Check-'+mode+'-\\d{4}-\\d{2}-\\d{2}\\.pdf$'));
  const {getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task=getDocument({data:new Uint8Array(readFileSync(await file.path())),verbosity:0});
  const doc=await task.promise;
  try {
    const pages=[];
    for(let i=1;i<=doc.numPages;i++){
      const pdfPage=await doc.getPage(i);
      const content=await pdfPage.getTextContent();
      const text=content.items.map(item=>item.str).join(' ').replace(/\s+/g,' ').trim();
      assert.ok(text.includes('Page '+i+' of '+doc.numPages));
      assert.ok(text.includes('Passage')||text.includes('AI Check report'));
      pages.push(text);
    }
    const body=pages.join(' ');
    assert.ok(body.includes('AI Check report')&&body.includes(mode));
    assert.ok(body.includes('cannot establish authorship'));
    return body;
  }finally{
    await task.destroy();
  }
}
