import {getDocument, PDFWorker} from 'pdfjs-dist/legacy/build/pdf.mjs';
import PdfWorker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker&inline';
import {emptyExclusions,linesOf,pdfSections,type PdfInput,type PdfLine} from './pdfText';
import {tokenCount} from './offline.mjs';

class PdfProblem extends Error {}

export async function readPdf(file:File,signal:AbortSignal,progress:(s:string)=>void):Promise<PdfInput>{
  if(file.size>50*1024*1024)throw new PdfProblem('Choose a PDF smaller than 50 MB or split it into chapters.');
  const data=new Uint8Array(await file.arrayBuffer());
  signal.throwIfAborted();
  if(!new TextDecoder().decode(data.subarray(0,1024)).includes('%PDF-')){
    throw new PdfProblem('Choose a valid PDF with selectable text.');
  }
  // An inline, per-import worker also runs under Electron's file: origin.
  const port=new PdfWorker();
  const worker=PDFWorker.create({port});
  const task=getDocument({data,worker,enableXfa:false,useWorkerFetch:false,
    disableFontFace:true,useSystemFonts:true,useWasm:false,verbosity:0});
  let fail:(reason:unknown)=>void;
  const stopped=new Promise<never>((_,reject)=>{fail=reject;});
  const abort=()=>fail(signal.reason);
  port.onerror=()=>fail(new PdfProblem('The PDF reader could not start. Reopen the editor and try again.'));
  signal.addEventListener('abort',abort,{once:true});
  try{
    const pdf=await Promise.race([task.promise,stopped]);
    if(pdf.numPages>300)throw new PdfProblem('This PDF exceeds 300 pages. Split it into smaller files first.');
    const pages:PdfLine[][]=[];
    let chars=0;
    for(let n=1;n<=pdf.numPages;n++){
      signal.throwIfAborted();
      progress('Reading PDF · page '+n+' of '+pdf.numPages);
      const page=await Promise.race([pdf.getPage(n),stopped]);
      const content=await Promise.race([page.getTextContent(),stopped]);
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
  }catch(error){
    signal.throwIfAborted();
    if(error instanceof PdfProblem)throw error;
    if(error instanceof Error&&error.name==='PasswordException'){
      throw new PdfProblem('This PDF requires a password. Import an unlocked copy.');
    }
    throw new PdfProblem('Cannot read this PDF. Try an unlocked PDF with selectable text.');
  }finally{
    signal.removeEventListener('abort',abort);
    // Don't await a reply from a broken worker or block cancellation on a large page.
    const closed=task.destroy().catch(()=>{});
    if(!signal.aborted)await Promise.race([closed,new Promise(resolve=>setTimeout(resolve,500))]);
    worker.destroy();
    port.terminate();
  }
}
