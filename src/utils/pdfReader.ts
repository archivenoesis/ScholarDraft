import {getDocument, PDFWorker} from 'pdfjs-dist/legacy/build/pdf.mjs';
import PdfWorker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker&inline';
import type { PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';

export class PdfProblem extends Error {}

// Both the manuscript importer and desktop checker use an isolated local worker.
export async function withPdf<T>(file: File, signal: AbortSignal,
  read: (pdf: PDFDocumentProxy) => Promise<T>, render = false): Promise<T> {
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
    disableFontFace:!render,maxImageSize:32000000,useSystemFonts:true,useWasm:false,verbosity:0});
  let fail:(reason:unknown)=>void;
  const stopped=new Promise<never>((_,reject)=>{fail=reject;});
  const abort=()=>fail(signal.reason);
  port.onerror=()=>fail(new PdfProblem('The PDF reader could not start. Reopen the editor and try again.'));
  signal.addEventListener('abort',abort,{once:true});
  try{
    const pdf=await Promise.race([task.promise,stopped]);
    if(pdf.numPages>300)throw new PdfProblem('This PDF exceeds 300 pages. Split it into smaller files first.');
    return await Promise.race([read(pdf),stopped]);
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
