import {readMathBars} from './pdfEquations';
import {withPdf,PdfProblem} from './pdfReader';
import {rowsOf,parsePage,type PdfDraft,type Picture,type Run} from './pdfLayout';

function cropPage(canvas:HTMLCanvasElement,box:Picture,scale:number,trim:boolean){
  let x=Math.max(0,Math.floor(box.x*scale)),y=Math.max(0,Math.floor(box.top*scale));
  let w=Math.min(canvas.width,Math.ceil(box.end*scale))-x;
  let h=Math.min(canvas.height,Math.ceil(box.bottom*scale))-y;
  if(w<2||h<2)return;
  if(trim){
    const data=canvas.getContext('2d')!.getImageData(x,y,w,h).data;
    let left=w,right=0,top=h,bottom=0,ink=0;
    for(let j=0;j<h;j++)for(let i=0;i<w;i++){
      const p=(j*w+i)*4;
      if(Math.min(data[p],data[p+1],data[p+2])>225)continue;
      ink++;
      left=Math.min(left,i);right=Math.max(right,i);
      top=Math.min(top,j);bottom=Math.max(bottom,j);
    }
    if(ink<150||bottom-top<20*scale||right-left<28*scale)return;
    x+=left;y+=top;w=right-left+1;h=bottom-top+1;
  }
  const dest=document.createElement('canvas');
  const factor=Math.min(1,1350/Math.max(w,h));
  dest.width=Math.max(1,Math.round(w*factor));dest.height=Math.max(1,Math.round(h*factor));
  dest.getContext('2d')!.drawImage(canvas,x,y,w,h,0,0,dest.width,dest.height);
  const png=dest.toDataURL('image/png');
  return png.length<90000?png:dest.toDataURL('image/jpeg',.88);
}

// PDF.js records three corners of each painted image in normalized page coordinates.
function imageBoxes(coords:ArrayLike<number>,width:number,height:number){
  const boxes:Picture[]=[];
  for(let i=0;i+5<coords.length;i+=6){
    const xs=[coords[i],coords[i+2],coords[i+4],coords[i+2]+coords[i+4]-coords[i]];
    const ys=[coords[i+1],coords[i+3],coords[i+5],coords[i+3]+coords[i+5]-coords[i+1]];
    const x=Math.max(0,Math.min(...xs))*width,end=Math.min(1,Math.max(...xs))*width;
    const top=Math.max(0,Math.min(...ys))*height,bottom=Math.min(1,Math.max(...ys))*height;
    if(end-x<34||bottom-top<20||(end-x)*(bottom-top)>width*height*.83)continue;
    if(!boxes.some(b=>Math.abs(b.x-x)+Math.abs(b.top-top)+Math.abs(b.end-end)+Math.abs(b.bottom-bottom)<3))
      boxes.push({x,end,top,bottom});
    if(boxes.length>150)throw new PdfProblem('Too many images on one page. Split or simplify the PDF first.');
  }
  return boxes;
}

type TextItem={str:string;transform:number[];width:number;height:number;hasEOL:boolean};
type ScanOptions={onPage:(items:TextItem[])=>void;useLayout:()=>boolean};

export async function readManuscript(file:File,signal:AbortSignal,progress:(msg:string)=>void,scan?:ScanOptions){
  return withPdf(file,signal,async pdf=>{
    const draft:PdfDraft={pages:[],thumbnail:'',name:file.name,unreadable:[],warnings:[]};
    // Identify recurring margin cells before line wrapping joins them to body text.
    let chars=0;
    const margins=new Map<string,{area:'header'|'footer';position:'left'|'center'|'right';text:string;pages:Map<number,Run>}>();
    for(let n=1;n<=pdf.numPages;n++){
      signal.throwIfAborted();
      progress('Checking margins on page '+n+' of '+pdf.numPages);
      const page=await pdf.getPage(n);
      const view=page.getViewport({scale:1});
      const runs:Run[]=[];
      const items=(await page.getTextContent()).items.filter(item=>'str' in item);
      chars+=items.reduce((total,item)=>total+item.str.length,0);
      if(chars>1500000)throw new PdfProblem('Too much text to import at once. Split this paper into smaller files.');
      scan?.onPage(items);
      for(const item of items){
        if(!('str' in item)||!item.str.trim())continue;
        const [x,y]=view.convertToViewportPoint(item.transform[4],item.transform[5]);
        if(y<view.height*.09||y>view.height*.91)runs.push({x,y,end:x+item.width,size:item.height||10,font:'',text:item.str.trim()});
      }
      for(const cell of rowsOf(runs).flatMap(row=>row.cells)){
        if(cell.size>14||cell.text.length>120)continue;
        const area=cell.y<view.height/2?'header':'footer';
        const middle=(cell.x+cell.end)/2/view.width;
        const position=middle<.39?'left':middle>.61?'right':'center';
        const text=cell.text.replace(/\b\d+\b/g,(v,offset)=>Number(v)===n&&!/(?:of|\/)\s*$/i.test(cell.text.slice(0,offset))?'{page}':v)
          .replace(/(of\s+|\/\s*)(\d+)$/i,(all,p,v)=>Number(v)===pdf.numPages?p+'{pages}':all);
        const key=[area,position,text].join('|');
        if(!margins.has(key))margins.set(key,{area,position,text,pages:new Map()});
        margins.get(key)!.pages.set(n,cell);
      }
      page.cleanup();
    }
    if(scan&&!scan.useLayout())return draft;
    const remove=new Map<number,Run[]>();
    for(const {area,position,text,pages} of margins.values()){
      if(pages.size<Math.max(2,pdf.numPages-1)&&!(pages.size===pdf.numPages&&/^(?:page\s*)?\{page\}(?:\s*(?:of|\/)\s*\{pages\})?$/i.test(text)))continue;
      if(pages.size!==pdf.numPages&&pages.has(1))continue;
      draft.settings??={header:{left:'',center:'',right:''},footer:{left:'',center:'',right:''},skipFirst:!pages.has(1)};
      if(draft.settings[area][position]||draft.settings.skipFirst===pages.has(1))continue;
      draft.settings[area][position]=text;
      for(const [n,cell] of pages){
        if(!remove.has(n))remove.set(n,[]);
        remove.get(n)!.push(cell);
      }
    }
    let bytes=0,missed=0;
    for(let n=1;n<=pdf.numPages;n++){
      signal.throwIfAborted();
      progress('Reading page '+n+' of '+pdf.numPages);
      const page=await pdf.getPage(n);
      const view=page.getViewport({scale:1});
      const {width,height}=view;
      const scale=Math.min(2,2000/Math.max(width,height));
      const canvas=document.createElement('canvas');
      canvas.width=Math.ceil(width*scale);canvas.height=Math.ceil(height*scale);
      const render=page.render({canvas,viewport:page.getViewport({scale}),recordImages:true,recordOperations:true});
      const stop=()=>render.cancel();
      signal.addEventListener('abort',stop,{once:true});
      try{
        const [,content]=await Promise.all([render.promise,page.getTextContent()]);
        signal.throwIfAborted();
        const runs:Run[]=[];
        for(const item of content.items){
          if(!('str' in item)||!item.str.trim())continue;
          const [x,y]=view.convertToViewportPoint(item.transform[4],item.transform[5]);
          const size=Math.abs(item.height)||Math.hypot(item.transform[0],item.transform[1])||10;
          const text=item.str.trim().replace(/\s+/g,' ').replace(/[ﬀ-ﬆ]/g,c=>c.normalize('NFKC'));
          const font=page.commonObjs.has(item.fontName)?page.commonObjs.get(item.fontName)?.name:'';
          runs.push({text,x,y,end:x+item.width,size,font:font||content.styles[item.fontName]?.fontFamily||''});

        }
        if(n===1&&!scan){
          const preview=document.createElement('canvas');
          preview.width=320;preview.height=Math.min(640,Math.round(320*height/width));
          preview.getContext('2d')!.drawImage(canvas,0,0,320,preview.height);
          draft.thumbnail=preview.toDataURL('image/jpeg',.82);
        }
        const boxes=imageBoxes(page.imageCoordinates||[],width,height);
        if(!runs.length&&!boxes.length)draft.unreadable.push(n);
        const result=parsePage(width,height,runs.filter(r=>
          !remove.get(n)?.some(c=>Math.abs(c.y-r.y)<3&&r.x>=c.x-1&&r.end<=c.end+1)),
          boxes,(area,trim)=>{
            if(scan&&!trim)return 'figure';
            const src=cropPage(canvas,area,scale,trim);
            if(scan)return src?'figure':undefined;
            bytes+=src?.length||0;
            if(bytes>24000000)throw new PdfProblem('The figures are too large for one project. Import a smaller page range as a separate PDF.');
            return src;
          },n,draft.pages.at(-1),box=>readMathBars(canvas,scale,box));
        missed+=result.missed;
        draft.pages.push(result);
      }finally{
        signal.removeEventListener('abort',stop);
        canvas.width=canvas.height=0;
        page.cleanup();
      }
    }
    if(!scan&&!draft.pages.some(p=>p.blocks.length))throw new PdfProblem('No readable content found. For scanned papers, run OCR and choose the searchable PDF.');
    if(draft.unreadable.length)draft.warnings.push('No readable content on pages '+draft.unreadable.join(', ')+'. Run OCR to include scanned text.');
    if(missed)draft.warnings.push(missed+' possible figure or table captions were kept as text. Check them against the original.');
    if(bytes>3000000)draft.warnings.push('Large figures may exceed browser storage. Save a project file after importing.');
    return draft;
  },true);
}
