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
    const destinations=await doc.getDestinations();
    const links=new Set();
    for(let i=1;i<=doc.numPages;i++){
      const pdfPage=await doc.getPage(i);
      const content=await pdfPage.getTextContent();
      for(const link of await pdfPage.getAnnotations())if(link.dest)links.add(link.dest);
      const text=content.items.map(item=>item.str).join(' ').replace(/\s+/g,' ').trim();
      assert.ok(text.includes('Page '+i+' of '+doc.numPages));
      assert.ok(text.includes('Passage')||text.includes('AI Check report'));
      pages.push(text);
    }
    const body=pages.join(' ');
    assert.ok(body.includes('AI Check report')&&body.includes(mode));
    assert.ok(body.includes('cannot establish authorship'));
    assert.ok(body.includes('Passage index'));
    const entries=Object.keys(destinations).filter(id=>id.startsWith('finding-'));
    assert.ok(entries.length>0);
    for(const id of entries){
      const index=Number(id.slice('finding-'.length));
      const pageIndex=await doc.getPageIndex(destinations[id][0]);
      assert.ok(links.has(id)&&pages[pageIndex].includes('Passage '+String(index+1).padStart(2,'0')));
    }
    if(!body.includes('No eligible prose')){
      assert.ok(links.has('guide')&&links.has('index'));
      assert.match(body,/Review priorities.*Passage breakdown.*Writing patterns across checked prose.*Passage comparison/);
    }
    return body;
  }finally{
    await task.destroy();
  }
}
