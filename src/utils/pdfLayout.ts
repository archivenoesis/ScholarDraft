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
export type PdfDraft = {settings?:import('../extensions/PageHeaderFooter').PageSettings;pages:Page[];thumbnail:string;name:string;unreadable:number[];warnings:string[]};
export type Crop = (area:Picture, trim:boolean)=>string | undefined;

const fig=/^fig(?:ure)?\.?\s*(?:[A-Z]?\d+[a-z]?|[IVXLCDM]+)(?:[.:)\s–—-]+|$)/i;
const table=/^table\s+(?:[IVXLCDM]+|[A-Z]?\d+)(?:[.:)\s–—-]+|$)/i;
const section=/^(?:(?:[IVXLCDM]+\.|\d+(?:\.\d+)*\.?)\s+)?(?:abstract|introduction|background|related work|related literature|theoretical framework|experimental design|literature review|materials and methods|methods?|methodology|results?(?: and discussion)?|discussion|limitations|conclusions?(?: and future work)?|references|bibliography|works cited|acknowledg[e]?ments?|appendix(?: [A-Z])?|supplementary material)[:.]?$/i;

export function rowsOf(runs:Run[]):Row[]{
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

// ScholarDraft exports pseudocode as a caption followed by numbered steps.
function algorithmAt(rows:{text:string;x:number;y:number;size:number}[],i:number){
  const caption=/^Algorithm\s+\d+[.:]?\s+(.+)$/i.exec(rows[i].text);
  if(!caption)return;
  const steps:string[]=[];
  let j=i+1;
  for(;j<rows.length;j++){
    const row=rows[j];
    if(Math.abs(row.y-rows[j-1].y)>2.4*rows[i].size)break;
    const m=/^(\d+)[.)]?\s+(.+)$/.exec(row.text);
    if(m&&Number(m[1])===steps.length+1)steps.push(m[2]);
    else if(steps.length&&row.x>rows[i].x+2*row.size&&!m)steps[steps.length-1]+=' '+row.text;
    else break;
  }
  if(steps.length>=2)return {end:j,caption:caption[1],steps:steps.join('\n')};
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
  const columns=left.length>=3&&right.length>=3&&left.length+right.length>=long.length*.6||
    (runs.filter(r=>r.x>=mid&&r.end-r.x>width*.14).length>=8&&
    runs.filter(r=>r.end<=mid&&r.end-r.x>width*.14).length>=8&&
    runs.filter(r=>r.x<mid-3&&r.end>mid+3).length<3)?2:1;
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
      const algorithm=algorithmAt(rows,i);
      if(algorithm){
        blocks.push({...r,node:{type:'academicAlgorithm',attrs:{id:newAssetId(),caption:algorithm.caption,steps:algorithm.steps}}});
        i=algorithm.end-1;
        previous=undefined;
        continue;
      }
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
      const numbered=/^(?:[IVXLCDM]+\.|\d+(?:\.\d+)*\.?|[A-Z]\.)\s+[A-Z]/.test(r.text);
      const standalone=i===0||r.y-rows[i-1].y>1.35*r.size;
      const heading=isTitle||/^append(?:ix|ices)(?:\s+[A-Z0-9])?(?:[.:—–-]\s*.*)?$/i.test(r.text)||section.test(r.text)||
        (!caption&&!title&&r.cells.length===1&&r.text.length<120&&!/[!?;.]$/.test(r.text)&&
          !/^(?:abstract|key\s*words|index terms)\b/i.test(r.text)&&
          (r.size>body*1.12&&r.size>=12||standalone&&r.size>=body*.98&&
            (numbered||/bold/i.test(r.font)&&r.text.length<65)));
      const last=blocks.at(-1)?.node;
      const join=previous&&last?.type==='paragraph'&&!heading&&!title&&!caption&&
        r.y-previous.y<1.64*Math.max(previous.size,r.size)&&Math.abs(r.size-previous.size)<1.2&&
        !/^(?:\[\d+\]|\d+[.)]\s|[•▪]|(?:Abstract|Keywords|Index terms)\b)/i.test(r.text)&&
        !(r.x-previous.x>body*.8&&/[.!?]$/.test(previous.text))&&
        !pictures.some(p=>p.top>previous!.y&&p.top<r.y);
      if(join){
        const text=last!.content![0];
        text.text=/[a-z]-$/.test(text.text!)&&/^[a-z]/.test(r.text)?text.text!.slice(0,-1)+r.text:text.text+' '+r.text;
      }else{
        const level=isTitle?1:/^(?:\d+\.\d+|[A-Z]\.)\s/.test(r.text)&&!/^[IVXLCDM]\.\s+[A-Z ]+$/.test(r.text)?3:2;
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
      if(block.type==='academicAlgorithm'||block.type==='academicFigure'||block.type==='academicTable'||block.type==='academicEquation'){
        content.push(block);
        continue;
      }
      const text=block.content![0].text!;
      if(block.type==='heading'&&block.attrs?.level===1&&content.length===0){
        content.push({type:'paperHeader',attrs:{data:{title:text,runningHead:'',authors:[],correspondingNote:'',
          abstract:'',keywords:'',structuredAbstract:{background:'',methods:'',results:'',conclusion:''}}}});
      }else if(copy)content.push(block);
      else content.push({type:block.type,attrs:block.type==='heading'?{level:block.attrs?.level}:undefined,
        content:[{type:'text',text}]});
    }
  }
  const textOf=(n?:JSONContent)=>n?.content?.[0]?.text||'';
  const header=content[0]?.type==='paperHeader'?content[0]:undefined;
  if(header){
    while(content[1]?.type==='heading'&&content[1].attrs?.level===1){
      header.attrs!.data.title+=' '+textOf(content.splice(1,1)[0]);
    }
  }
  const abstractLabel=/^abstract(?:\s*[:.—–-]\s*|\s*$)/i;
  const keywordsLabel=/^(?:key\s*words|index terms)\s*[:.—–-]\s*/i;
  const start=content.findIndex(n=>abstractLabel.test(textOf(n)));
  if(start>=0){
    const parts=[textOf(content[start]).replace(abstractLabel,'')];
    let end=start+1;
    while(content[end]?.type==='paragraph'&&!keywordsLabel.test(textOf(content[end]))){
      if(parts.some(Boolean)&&!content.slice(end,end+3).some(n=>n.type==='heading'||keywordsLabel.test(textOf(n))))break;
      parts.push(textOf(content[end++]));
    }
    const combined=parts.join(' ').trim();
    const split=combined.split(/\s+(?:key\s*words|index terms)\s*[:.—–-]\s*/i);
    const abstract=split.shift()!;
    let keywords=split.join(' ');
    if(keywordsLabel.test(textOf(content[end])))keywords=textOf(content[end++]).replace(keywordsLabel,'');
    if(abstract)content.splice(start,end-start,{type:'abstractBlock',attrs:{data:{abstract,keywords,
      structuredAbstract:{background:abstract,methods:'',results:'',conclusion:''}}}});
  }
  // Only convert a bibliography when every entry is identifiable. Otherwise
  // keep its original text in the manuscript for manual editing.
  const at=content.findIndex(n=>n.type==='heading'&&/^(?:(?:[IVXLCDM]+|\d+)\.?\s+)?(?:references|bibliography|works cited)[:.]?$/i.test(n.content![0].text!));
  if(at>=0){
    let end=at+1;
    while(end<content.length&&content[end].type!=='heading')end++;
    while(end>at+1&&content[end-1].type==='manualBreak')end--;
    const tail=content.slice(at+1,end).filter(n=>n.type!=='manualBreak');
    const entries:string[]=[];
    const bracketed=/^\[\d+\]/.test(textOf(tail[0]));
    for(const n of tail){
      const text=textOf(n);
      if(n.type!=='paragraph'||!text){entries.length=0;break;}
      if(/^(?:\[\d+\]\s*\S|\d+[.)]\s+\S|.{2,100}\((?:19|20)\d\d[a-z]?\))/.test(text))entries.push(text);
      else if(bracketed&&entries.length)entries[entries.length-1]+=' '+text;
      else {entries.length=0;break;}
    }
    if(entries.length){
      for(const entry of entries){
        const ref=parseSingleCitationText(entry);
        if(ref)refs.push({...ref,id:newAssetId()});
      }
      if(refs.length===entries.length)content.splice(at,end-at,{type:'referencesBlock'});
      else refs.length=0;
    }
  }
  return {version:1,templateId,paperSize:copy?layout.size:meta.defaultPaperSize,citationStyle:meta.defaultCitationStyle,
    references:refs,editorJson:{type:'doc',attrs:draft.settings?{pageHeaderFooter:draft.settings}:undefined,content},lastSavedAt:new Date().toISOString(),
    filenameMeta:{conferenceTrack:'Manuscript',firstName:'',lastName:'',useAutoConvention:false,
      customTitle:sanitizeFilenameForDownload(header?.attrs?.data.title||draft.name.replace(/\.pdf$/i,'')).slice(0,100)||'Imported paper'}};
}
