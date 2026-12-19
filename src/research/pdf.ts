import type {JSONContent} from '@tiptap/core';
import {readManuscript} from '../utils/pdfImport';
import {makePaper} from '../utils/pdfLayout';
import {scoringText,sectionsOf} from './sections';
import {PdfProblem} from '../utils/pdfReader';
import {emptyExclusions,linesOf,pdfSections,type PdfInput,type PdfLine} from './pdfText';
import {tokenCount} from './offline.mjs';

export async function readPdf(file:File,signal:AbortSignal,progress:(s:string)=>void):Promise<PdfInput>{
  const pages:PdfLine[][]=[];
  const draft=await readManuscript(file,signal,progress,{
    onPage:items=>pages.push(linesOf(items)),
    // Structured manuscripts need the same column, table and equation recovery
    // as imports. Keep the fast line reader for unstructured text.
    useLayout:()=>pages.some(lines=>lines.some(({text})=>
      /^(?:(?:[IVXLCDM]+|\d+)\.\s+[A-Z]|(?:Table|Algorithm)\s+(?:[IVXLCDM]+|\d+)\b)/i.test(text)||
      (text.length<120&&/[=∑∫≈≤≥∝√±≠]/.test(text))))
  });
  signal.throwIfAborted();
  const excluded=emptyExclusions();
  let sections:PdfInput['sections']=[];
  if(draft.pages.length){
    const paper=makePaper(draft,'copy');
    const blocks=paper.editorJson.content as JSONContent[];
    const pageNumbers=draft.pages.flatMap((page,i)=>page.blocks.length?[i+1]:[]);
    let page=0;
    const locations=blocks.map(block=>{
      if(block.type==='manualBreak')page++;
      if(block.type==='academicFigure')excluded.figures+=tokenCount(block.attrs?.caption||'');
      if(block.type==='academicAlgorithm'){
        const attrs=block.attrs??{};
        excluded.algorithms=(excluded.algorithms??0)+tokenCount([attrs.caption,attrs.input,attrs.output,attrs.steps].join(' '));
      }
      if(block.type==='abstractBlock')excluded.keywords+=tokenCount(block.attrs?.data?.keywords||'');
      if(block.type==='heading'&&block.attrs?.level>2)excluded.subheadings+=tokenCount(block.content?.[0].text||'');
      return pageNumbers[page];
    });
    sections=sectionsOf(blocks,paper.templateId).map((section,pos)=>({
      ...section,pos,page:locations[section.pos],paragraphPages:section.ranges.map(r=>locations[r.block?r.from:r.from-1]),ranges:[]
    }));
  }
  if(!sections.length)sections=pdfSections(pages,excluded);
  const words=sections.reduce((n,s)=>n+tokenCount(scoringText(s.text)),0);
  if(!sections.length||!pages.some(p=>p.some(l=>/\p{L}/u.test(l.text)))){
    throw new PdfProblem('No selectable prose found. Run OCR on scanned pages, then import the searchable PDF.');
  }
  return {name:file.name,sections,words,excluded,pages:pages.length,empty:pages.filter(p=>!p.length).length};
}
