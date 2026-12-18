import {withPdf, PdfProblem} from '../utils/pdfReader';
import {emptyExclusions,linesOf,pdfSections,type PdfInput,type PdfLine} from './pdfText';
import {tokenCount} from './offline.mjs';

export async function readPdf(file:File,signal:AbortSignal,progress:(s:string)=>void):Promise<PdfInput>{
  return withPdf(file, signal, async pdf => {
    const pages:PdfLine[][]=[];
    let chars=0;
    for(let n=1;n<=pdf.numPages;n++){
      signal.throwIfAborted();
      progress('Reading PDF · page '+n+' of '+pdf.numPages);
      const page=await pdf.getPage(n);
      const content=await page.getTextContent();
      const items=content.items.filter(item=>'str' in item);
      chars+=items.reduce((sum,item)=>sum+item.str.length,0);
      if(chars>1500000)throw new PdfProblem('This PDF contains too much text. Split it into smaller files first.');
      pages.push(linesOf(items));
      page.cleanup();
    }
    signal.throwIfAborted();
    const excluded=emptyExclusions();
    const sections=pdfSections(pages,excluded);
    const words=sections.reduce((n,s)=>n+tokenCount(s.text),0);
    if(!sections.length||!pages.some(p=>p.some(l=>/\p{L}/u.test(l.text)))){
      throw new PdfProblem('No selectable prose found. Run OCR on scanned pages, then import the searchable PDF.');
    }
    return {name:file.name,sections,words,excluded,pages:pages.length,empty:pages.filter(p=>!p.length).length};
  });
}
