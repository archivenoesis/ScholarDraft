import type {JSONContent} from '@tiptap/core';
import {FONT_FAMILIES, FONT_SIZES} from './fontStyles';
import {parseSingleCitationText, sanitizeFilenameForDownload, TEMPLATE_METADATA} from './academicHelpers';
import type {PaperDocumentState, ReferenceItem, TemplateId} from '../types/paper';
import {newAssetId} from '../extensions/PaperAssets';

export interface Run {
  text:string; x:number; end:number; y:number; size:number; font:string;
}
export interface Picture { x:number; end:number; top:number; bottom:number }
type Row = Run & { cells:Run[] };
type Block = {node:JSONContent; y:number; x:number; end:number};
export type Page = {width:number;height:number;columns:number;blocks:JSONContent[]};
export type PdfDraft = {pages:Page[];thumbnail:string;name:string;unreadable:number[];warnings:string[]};
export type Crop = (area:Picture, trim:boolean)=>string | undefined;

const fig=/^fig(?:ure)?\.?\s*(?:[A-Z]?\d+[a-z]?|[IVXLCDM]+)(?:[.:)\s–—-]+|$)/i;
const table=/^table\s+(?:[IVXLCDM]+|[A-Z]?\d+)(?:[.:)\s–—-]+|$)/i;
const section=/^(?:(?:[IVXLCDM]+\.|\d+(?:\.\d+)*\.?)\s+)?(?:abstract|introduction|background|related work|literature review|materials and methods|methods?|methodology|results?(?: and discussion)?|discussion|limitations|conclusions?(?: and future work)?|references|bibliography|works cited|acknowledg[e]?ments?|appendix(?: [A-Z])?|supplementary material)[:.]?$/i;

function rowsOf(runs:Run[]):Row[]{
  const bands:Run[][]=[];
  for(const run of [...runs].sort((a,b)=>a.y-b.y)){
    const band=bands.at(-1);
    if(band && run.y-band[0].y<=Math.max(2,Math.max(run.size,band[0].size)*.39))band.push(run);
    else bands.push([run]);
  }
  return bands.map(band=>{
    const cells:Run[]=[];
    for(const run of band.sort((a,b)=>a.x-b.x)){
      const last=cells.at(-1);
      const gap=last?run.x-last.end:Infinity;
      if(!last||gap>Math.max(7,run.size*.95))cells.push({...run});
      else {
        if(run.text===last.text&&Math.abs(last.x-run.x)<1)continue;
        last.text+=(gap>run.size*.14?' ':'')+run.text;
        last.end=Math.max(last.end,run.end);
        last.size=Math.max(last.size,run.size);
      }
    }
    const main=cells.reduce((a,b)=>a.text.length>=b.text.length?a:b);
    return {...main,x:cells[0].x,end:cells.at(-1)!.end,text:cells.map(c=>c.text).join(' '),cells};
  });
}

function bodySize(runs:Run[]){
  const weights=new Map<number,number>();
  for(const r of runs){
    const size=Math.round(r.size*2)/2;
    weights.set(size,(weights.get(size)??0)+r.text.length);
  }
  return [...weights].sort((a,b)=>b[1]-a[1])[0]?.[0]||11;
}

function equation(text:string){
  const raw=text.replace(/\s*\(\d+[a-z]?\)\s*$/i,'').trim();
  if(raw.length>150||!/[=∑∫≈≤≥∝√±≠]/.test(raw)||/\b(?:the|where|we|and|is|are|for|with|was|from)\b/i.test(raw)
    || (raw.match(/[a-z]{4,}/gi)?.length??0)>2 || /[\\$%#&{}]/.test(raw))return;
  return raw.replace(/−/g,'-').replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g,s=> '^{'+s.normalize('NFKC')+'}')
    .replace(/[₀-₉]+/g,s=>'_{'+s.normalize('NFKC')+'}').replace(/√([a-zA-Z0-9])/g,'\\sqrt{$1}')
    .replace(/∑/g,'\\sum ').replace(/∫/g,'\\int ').replace(/×/g,'\\times ').replace(/≤/g,'\\le ').replace(/≥/g,'\\ge ');
}

function gridLength(rows:Row[],start:number,captioned:boolean){
  const first=rows[start];
  if(!first||first.cells.length<2||first.cells.length>32||equation(first.text))return 0;
  let i=start+1;
  while(i<rows.length){
    const r=rows[i];
    if(r.cells.length!==first.cells.length||r.y-rows[i-1].y>3*Math.max(10,r.size)||fig.test(r.text)||table.test(r.text))break;
    const aligned=r.cells.every((c,k)=>{
      const h=first.cells[k];
      return Math.min(Math.abs(c.x-h.x),Math.abs(c.end-h.end),Math.abs(c.x+c.end-h.x-h.end)/2)<Math.max(12,r.size*2);
    });
    if(!aligned)break;
    i++;
  }
  if(i-start<2)return 0;
  if(!captioned && (first.cells.some(c=>c.text.length>55)||
    (first.cells.length===2 && !rows.slice(start+1,i).some(r=>/\d/.test(r.cells[1].text)))))return 0;
  return i-start;
}

function format(row:Row){
  const marks:NonNullable<JSONContent['marks']>=[];
  const size=FONT_SIZES.reduce((a,b)=>Math.abs(parseFloat(a)-row.size)<=Math.abs(parseFloat(b)-row.size)?a:b);
  const family=FONT_FAMILIES.find(f=>row.font.toLowerCase().replace(/\s/g,'').includes(f.label.toLowerCase().replace(/\s/g,'')))
    ?? FONT_FAMILIES[/sans|arial|helvetica/i.test(row.font)?9:0];
  marks.push({type:'textStyle',attrs:{fontSize:size,fontFamily:family.value}});
  if(/bold|black|semibold/i.test(row.font))marks.push({type:'bold'});
  if(/italic|oblique/i.test(row.font))marks.push({type:'italic'});
  return marks;
}

// Layout analysis works in PDF points with a top-left origin. Keep cross-column
// titles and wide figures between independent runs of left/right column text.
export function parsePage(width:number,height:number,runs:Run[],images:Picture[],crop:Crop,page:number){
  const body=bodySize(runs);
  const mid=width/2;
  const long=runs.filter(r=>r.end-r.x>width*.22 && r.text.length>18);
  const left=long.filter(r=>r.end<=mid+2), right=long.filter(r=>r.x>=mid-2);
  const columns=left.length>=3&&right.length>=3&&left.length+right.length>=long.length*.6?2:1;
  const lanes:Run[][]=[[],[],[]];
  const lane=(r:{x:number;end:number})=>columns===1||r.x<mid-3&&r.end>mid+3?0:r.x>=mid-3?2:1;
  for(const r of runs)lanes[lane(r)].push(r);
  const groups:Block[][]=[[],[],[]];
  let missed=0;
  for(let side=0;side<(columns===1?1:3);side++){
    const rows=rowsOf(lanes[side]);
    const blocks=groups[side];
    const x=side===2?mid:0,end=side===1?mid:width;
    const center=(x+end)/2;
    const pictures=images.filter(im=>lane(im)===side);
    const used=new Set<Picture>();
    const addPicture=(box:Picture,caption:string,trim=false)=>{
      const src=crop(box,trim);
      if(!src)return false;
      blocks.push({x:box.x,end:box.end,y:box.top,node:{type:'academicFigure',attrs:{id:newAssetId(),src,
        caption,alt:caption||'Image from PDF page '+page,widthMode:!side&&columns===2?'full':box.end-box.x<(end-x)*.33?'50%':'100%'}}});
      return true;
    };
    let previous:Row|undefined;
    for(let i=0;i<rows.length;i++){
      const r=rows[i];
      const caption=fig.exec(r.text);
      if(caption){
        const nearby=pictures.filter(p=>!used.has(p)&&p.bottom<=r.y+2&&r.y-p.bottom<65);
        const text=r.text.slice(caption[0].length);
        let box:Picture|undefined;
        if(nearby.length){
          box={x:Math.min(...nearby.map(p=>p.x)),end:Math.max(...nearby.map(p=>p.end)),
            top:Math.min(...nearby.map(p=>p.top)),bottom:Math.max(...nearby.map(p=>p.bottom))};
        }else{
          // A vector plot may have no embedded bitmap. Look for ink in
          // the otherwise empty space between the prose and the caption.
          let k=i-1;
          while(k>=0&&rows[k].size<body*.88&&rows[k].text.length<32&&!fig.test(rows[k].text))k--;
          const top=k>=0?rows[k].y+body*.4:Math.max(0,r.y-height*.48);
          const bottom=r.y-r.size*1.15;
          if(bottom-top>36)box={x:x+8,end:end-8,top,bottom};
        }
        if(box&&addPicture(box,text,!nearby.length)){
          nearby.forEach(p=>used.add(p));
          previous=undefined;
          continue;
        }
        missed++;
      }
      const title=table.exec(r.text);
      let start=i+(title?1:0);
      let count=gridLength(rows,start,!!title);
      if(title&&!count&&rows[start]?.cells.length===1&&rows[start].text.length<130){
        count=gridLength(rows,start+1,true);
        if(count)start++;
      }
      if(count){
        const first=rows[start];
        const label=title?[r.text.slice(title[0].length),...rows.slice(i+1,start).map(l=>l.text)].join(' ').trim():'';
        blocks.push({x:r.x,end:r.end,y:r.y,node:{type:'academicTable',attrs:{id:newAssetId(),title:label,
          headerRows:[first.cells.map(c=>({text:c.text}))],rows:rows.slice(start+1,start+count).map(row=>row.cells.map(c=>c.text)),
          span:!side&&columns===2?'full':'column',stylePreset:'booktabs'}}});
        i=start+count-1;
        previous=undefined;
        continue;
      }
      if(title)missed++;
      const latex=equation(r.text);
      if(latex){
        blocks.push({...r,node:{type:'academicEquation',attrs:{latex,id:newAssetId()}}});
        previous=undefined;
        continue;
      }
      const centered=Math.abs((r.x+r.end)/2-center)<(end-x)*.055&&r.end-r.x<(end-x)*.73;
      const isTitle=page===1&&side===0&&i<4&&r.y<height*.32&&r.size>=Math.max(14,body*1.26)&&!section.test(r.text);
      const heading=isTitle||section.test(r.text)||(!caption&&!title&&r.text.length<120&&!/[!?;.]$/.test(r.text)&&
        (r.size>body*1.12||/^(?:[IVXLCDM]+\.|\d+(?:\.\d+)*\.?|[A-Z]\.)\s+[A-Z]/.test(r.text)||/bold/i.test(r.font)));
      const last=blocks.at(-1)?.node;
      const join=previous&&last?.type==='paragraph'&&!heading&&!title&&!caption&&
        r.y-previous.y<1.64*Math.max(previous.size,r.size)&&Math.abs(r.size-previous.size)<1.2&&
        !/^(?:\[\d+\]|[•▪]|(?:Abstract|Keywords|Index terms)\b)/i.test(r.text)&&
        !(r.x-previous.x>body*.8&&/[.!?]$/.test(previous.text))&&
        !pictures.some(p=>p.top>previous!.y&&p.top<r.y);
      if(join){
        const text=last!.content![0];
        text.text=/[a-z]-$/.test(text.text!)&&/^[a-z]/.test(r.text)?text.text!.slice(0,-1)+r.text:text.text+' '+r.text;
      }else{
        const level=isTitle?1:/^(?:\d+\.\d+|[A-Z]\.)\s/.test(r.text)&&!/^I\./.test(r.text)?3:2;
        blocks.push({x:r.x,end:r.end,y:r.y,node:{type:heading?'heading':'paragraph',
          attrs:{...(heading?{level}:{}),...(centered?{textAlign:'center'}:{})},
          content:[{type:'text',text:r.text,marks:format(r)}]}});
      }
      previous=caption||title?undefined:r;
    }
    for(const p of pictures)if(!used.has(p))addPicture(p,'');
  }
  const blocks:JSONContent[]=[];
  const pending=groups.slice(1).map(g=>g.sort((a,b)=>a.y-b.y));
  const indices=[0,0];
  const flush=(limit:number)=>pending.forEach((g,k)=>{
    while(indices[k]<g.length&&g[indices[k]].y<limit)blocks.push(g[indices[k]++].node);
  });
  for(const b of groups[0].sort((a,b)=>a.y-b.y)){flush(b.y);blocks.push(b.node)}
  flush(Infinity);
  return {width,height,columns,blocks,missed};
}

export function detectedLayout(draft:PdfDraft){
  const first=draft.pages[0];
  const two=draft.pages.filter(p=>p.columns===2).length>=Math.ceil(draft.pages.length/2);
  return {two, size: Math.abs(first.width/first.height-612/792)<Math.abs(first.width/first.height-595/842)?'letter' as const:'a4' as const};
}

export function makePaper(draft:PdfDraft,choice:TemplateId|'copy'):PaperDocumentState{
  const copy=choice==='copy';
  const layout=detectedLayout(draft);
  const templateId=choice==='copy'?(layout.two?'ieee':'blank'):choice;
  const meta=TEMPLATE_METADATA[templateId];
  const content:JSONContent[]=[];
  const refs:ReferenceItem[]=[];
  for(const page of draft.pages){
    if(copy&&content.length&&page.blocks.length)content.push({type:'manualBreak'});
    for(const block of page.blocks){
      if(block.type==='academicFigure'||block.type==='academicTable'||block.type==='academicEquation'){
        content.push(block);
        continue;
      }
      const text=block.content![0].text!;
      if(block.type==='heading'&&block.attrs?.level===1&&templateId!=='blank'&&content.length===0){
        content.push({type:'paperHeader',attrs:{data:{title:text,runningHead:'',authors:[],correspondingNote:'',
          abstract:'',keywords:'',structuredAbstract:{background:'',methods:'',results:'',conclusion:''}}}});
      }else if(copy)content.push(block);
      else content.push({type:block.type,attrs:block.type==='heading'?{level:block.attrs?.level}:undefined,
        content:[{type:'text',text}]});
    }
  }
  // Only convert a bibliography when every entry is identifiable. Otherwise
  // keep its original text in the manuscript for manual editing.
  const at=content.findIndex(n=>n.type==='heading'&&/^(?:(?:[IVXLCDM]+|\d+)\.?\s+)?(?:references|bibliography|works cited)[:.]?$/i.test(n.content![0].text!));
  if(at>=0){
    const tail=content.slice(at+1).filter(n=>n.type!=='manualBreak');
    if(tail.length&&tail.every(n=>n.type==='paragraph'&&/^\[\d+\]\s*\S/.test(n.content![0].text!))){
      for(const n of tail){
        const ref=parseSingleCitationText(n.content![0].text!);
        if(ref)refs.push({...ref,id:newAssetId()});
      }
      if(refs.length===tail.length)content.splice(at,content.length-at,{type:'referencesBlock'});
      else refs.length=0;
    }
  }
  return {version:1,templateId,paperSize:copy?layout.size:meta.defaultPaperSize,citationStyle:meta.defaultCitationStyle,
    references:refs,editorJson:{type:'doc',content},lastSavedAt:new Date().toISOString(),
    filenameMeta:{conferenceTrack:'Manuscript',firstName:'',lastName:'',useAutoConvention:false,
      customTitle:sanitizeFilenameForDownload(draft.name.replace(/\.pdf$/i,'')).slice(0,100)||'Imported paper'}};
}
