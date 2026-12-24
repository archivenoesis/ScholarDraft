import type {Section} from './sections';
import {tokenCount} from './offline.mjs';
import {appendixHeading} from '../utils/appendixHeading';

export type PdfLine = {text:string;x:number;y:number;size:number;end?:number};
export type PdfExclusions = Record<'tables'|'figures'|'equations'|'keywords'|'subheadings',number> & {algorithms?:number};
export type PdfInput = {name:string;pages:number;empty:number;sections:Section[];words:number;excluded:PdfExclusions;sourceReport?:boolean};
type Item = {str:string;transform:number[];width:number;height:number;hasEOL:boolean};

// Preserve the document's content order (often already column by column).
// PDF text runs can split a single word or an entire line at font boundaries.
export function linesOf(items:Item[]){
  const lines:PdfLine[]=[];
  let last:PdfLine|undefined;
  let end=0;
  for(const {str,transform,width,height,hasEOL} of items){
    const [, , , ,x,y]=transform;
    const size=Math.max(1,Math.abs(height));
    if(str){
      if(!last||Math.abs(last.y-y)>.45*last.size||x<end-last.size||x-end>1.2*last.size){
        last={text:str,x,y,size};
        lines.push(last);
      }else{
        last.text+=(x-end>.17*size?' ':'')+str;
        last.size=Math.max(last.size,size);
      }
      end=x+width;
      last.end=end;
    }
    if(hasEOL)last=undefined;
  }
  return columnOrder(lines.map(l=>({...l,text:l.text.normalize('NFKC').replace(/\s+/g,' ').trim()}))
    .filter(l=>l.text&&!/^(?:page\s+)?\d+(?:\s*(?:of|\/)\s*\d+)?$/i.test(l.text)));
}

// Only repair interleaved columns with a recurring gutter and overlapping
// baselines. Full-width material separates independent runs on the page.
function columnOrder(lines:PdfLine[]){
  const left=lines.reduce((n,l)=>Math.min(n,l.x),Infinity);
  const right=lines.reduce((n,l)=>Math.max(n,l.end!),-Infinity);
  const width=right-left;
  const substantial=lines.filter(l=>l.end!-l.x>width*.24);
  const starts=substantial.map(l=>l.x).filter(x=>x>left+.45*width&&x<left+.62*width);
  if(starts.length<3)return lines;
  const gutter=starts.reduce((a,b)=>Math.min(a,b));
  const ordered:PdfLine[]=[];
  let run:PdfLine[]=[];
  function flush(){
    const a=run.filter(l=>l.x<gutter), b=run.filter(l=>l.x>=gutter);
    const switches=run.filter((l,i)=>i&&(l.x<gutter)!==(run[i-1].x<gutter)).length;
    const prose=(l:PdfLine)=>l.end!-l.x>width*.24;
    const aligned=new Set(a.filter(prose).map(l=>Math.round(l.y/3)));
    if(switches>=3&&b.filter(l=>prose(l)&&aligned.has(Math.round(l.y/3))).length>=3){
      for(const l of a)ordered.push(l);
      for(const l of b)ordered.push(l);
    }else for(const l of run)ordered.push(l);
    run=[];
  }
  for(const line of lines){
    if(line.x<gutter&&line.end!>gutter){flush();ordered.push(line);}
    else run.push(line);
  }
  flush();
  return ordered;
}

const sectionHeading=/^(?:[ivxlcdm]+[.)]?\s+|\d+(?:\.\d+)*[.)]?\s+)?(abstract|introduction|(?:theoretical )?background|(?:theoretical|conceptual) framework|experimental design|(?:related work|(?:review of )?related literature|literature review)(?: and (?:research gaps?|(?:conceptual|theoretical) framework))?|materials and methods|methods?|methodology|results?(?: and discussion)?|discussion|limitations|conclusions?(?: and future work)?|references|bibliography|works cited|literature cited|acknowledg[e]?ments?|supplementary (?:information|materials?))\s*[:.]?$/i;
const isHeading=(text:string)=>sectionHeading.test(text)||!!appendixHeading(text);

// A scan includes another document inside a report. Identify the wrapper by
// its layout and branding, independent of the file's name or reported result.
// undefined denotes an ordinary paper, null an incomplete or unfamiliar scan.
export function scanManuscript(pages:PdfLine[][]):PdfLine[][]|null|undefined {
  const top=pages[0]?.slice(0,32);
  if(!top||!/^Version \d{4}-\d\d-\d\d\b/.test(top[0]?.text??''))return;
  const report=top.findIndex(l=>l.text==='AI Report');
  const probability=top.findIndex(l=>l.text==='AI Probability');
  const plagiarism=top.findIndex(l=>l.text==='Plagiarism');
  if(report<0||report>3||probability<=report||plagiarism<=probability||
    !top.some(l=>/\bgptzero\.me\b/i.test(l.text)))return;
  // The title can wrap. The date closes the last line, including in reports
  // of pasted text. The FAQ starts on a fresh page with a repeated header.
  const title=top.findIndex((l,i)=>i>plagiarism&&l.size>=top[report].size*.9&&
    /-\s*\d{1,2}\/\d{1,2}\/\d{4}$/.test(l.text));
  const faq=pages.findIndex((page,i)=>i>0&&page[0]?.text===top[0].text&&
    page.slice(1,6).some(l=>l.text==='FAQs')&&page.slice(1,7).some(l=>l.text==='What is GPTZero?'));
  if(title<0||faq<1)return null;
  const body=pages.slice(0,faq).map((p,i)=>p.slice(i?0:title+1));
  const last=body.slice().reverse().find(page=>page.length>0);
  if(!last)return null;
  if(last.at(-1)?.text==='High Human Impact High AI Impact')last.pop();
  else if(last.at(-1)?.text==='High AI Impact'&&last.at(-2)?.text==='High Human Impact')last.splice(-2);
  // Rejoin isolated heading markers, including across page breaks. Leave
  // the title on its own page so paragraph navigation still points there.
  let previous:PdfLine[]|undefined;
  for(const page of body){
    for(let i=0;i<page.length;i++){
      const before=i?page:previous;
      const marker=before?.[i?i-1:before.length-1]?.text;
      const line=page[i];
      if(!before||!marker||!(/^[IVXLCDM]+\.$/.test(marker)&&isHeading(line.text)||
        /^[A-Z]\.$/.test(marker)&&subsection.test(marker+' '+line.text)))continue;
      page[i]={...line,text:marker+' '+line.text};
      if(i)page.splice(--i,1);
      else before.pop();
    }
    if(page.length)previous=page;
  }
  return body;
}

const table=/^table\s+(?:[ivxlcdm]+|\d+)(?:$|[.:—–-](?:\s|$))/i;
const figure=/^fig(?:ure)?\.?\s*\d+[a-z]?(?:$|[.:—–-](?:\s|$))/i;
const keywords=/^(?:key\s*words|index terms)\s*[:.—–-]/i;
const subsection=/^(?:[A-Z]\.|\d+(?:\.\d+)+\.?)\s+[A-Z][^.!?]{1,78}$/;
const marker=/^(?:[•●▪◦]|\d{1,2}\)|\([a-z\d]\))\s+/i;
const math=/[=∑∏∫±≈≤≥∝√∇]/;
const numbered=/\(\d+[a-z]?\)$/i;
const sentenceEnd=/[.!?]["”)]?$/;
const proseWord=/\b(?:are|is|was|were|we|the|our|with|where|when|for|from|and)\b/i;
function mathFragment(text:string){
  if(proseWord.test(text))return false;
  const operators=text.match(/\p{Sm}/gu)?.length??0;
  const words=text.match(/[a-z]{3,}/gi)?.length??0;
  return words===0||operators>0&&words<=operators+1;
}

function bodySize(pages:PdfLine[][]){
  const counts=new Map<number,number>();
  for(const page of pages)for(const l of page){
    const size=Math.round(l.size*2)/2;
    counts.set(size,(counts.get(size)??0)+l.text.length);
  }
  return [...counts].sort((a,b)=>b[1]-a[1])[0]?.[0]??10;
}

// A caption alone isn't permission to discard the next paragraph. Look
// for smaller type, repeated cells, or numeric rows next to the label.
function excludedLines(lines:PdfLine[],body:number,sourceReport:boolean){
  const omit=new Map<number,keyof PdfExclusions>();
  const small=(l:PdfLine)=>l.size<body*.95;
  const grid=(i:number)=>{
    const l=lines[i];
    return Math.abs(l.y-lines[i-1]?.y)<2||Math.abs(l.y-lines[i+1]?.y)<2||
      ((l.text.match(/\d+(?:\.\d+)?/g)?.length??0)>=2&&tokenCount(l.text)<5);
  };
  for(const [i,line] of lines.entries()){
    const {text,size}=line;
    if(isHeading(text))continue;
    if(table.test(text)){
      omit.set(i,'tables');
      for(let j=i+1;j<lines.length;j++){
        const next=lines[j],gap=lines[j-1].y-next.y;
        if(isHeading(next.text)||table.test(next.text)||figure.test(next.text)||gap< -2*size)break;
        if(gap>4*size&&!(gap<7*size&&small(next)&&next.text.length<45&&!sentenceEnd.test(next.text)))break;
        if(!small(next)&&!grid(j)&&!(j===i+1&&lines[j+1]&&grid(j+1)&&!sentenceEnd.test(next.text)))break;
        omit.set(j,'tables');
      }
    }else if(figure.test(text)||keywords.test(text)){
      const label=figure.test(text)?'figures':'keywords';
      omit.set(i,label);
      if(label==='figures'){
        // Chart legends and axes often precede the caption in content order.
        for(let j=i-1;j>=0&&lines[j].size<size*.95&&lines[j].text.length<48&&!omit.has(j);j--){
          if(isHeading(lines[j].text)||sentenceEnd.test(lines[j].text))break;
          omit.set(j,label);
        }
      }
      for(let j=i+1;j<lines.length;j++){
        const prev=lines[j-1],next=lines[j],gap=prev.y-next.y;
        if(isHeading(next.text)||subsection.test(next.text)||figure.test(next.text)||table.test(next.text)||marker.test(next.text)||
          gap<0||gap>(sourceReport?2:1.55)*size||Math.abs(next.size-size)>.08*size||next.x>prev.x+.8*size)break;
        if((label==='keywords'||!small(line))&&sentenceEnd.test(prev.text))break;
        if(label==='keywords'){
          // A comma elsewhere in the keyword list cannot establish that
          // a following line of ordinary body text is part of that list.
          if(j>i+3||(!/[,;]$/.test(prev.text)&&!/[,;]/.test(next.text)))break;
          if(/^[A-Z]/.test(next.text)&&proseWord.test(next.text)&&sentenceEnd.test(next.text))break;
        }
        omit.set(j,label);
      }
    }else if(!omit.has(i)&&subsection.test(text)&&(!i||lines[i-1].y-line.y>1.35*size||lines[i-1].y<line.y)){
      omit.set(i,'subheadings');
      const next=lines[i+1];
      if(next&&text.length>=40&&next.text.length<=25&&Math.abs(next.x-line.x)<size*.5&&
        !/[.!?]/.test(next.text)&&!isHeading(next.text))omit.set(i+1,'subheadings');
    }else if(!omit.has(i)&&numbered.test(text)&&text.length<=80){
      // A numbered display may be emitted as many separate runs, including
      // superscripts. Stop at a prose line, even if it mentions Eq. (1).
      let start=i;
      while(start>0&&i-start<16&&!omit.has(start-1)&&Math.abs(lines[start-1].y-line.y)<size*3&&
        !isHeading(lines[start-1].text)&&!sentenceEnd.test(lines[start-1].text)&&mathFragment(lines[start-1].text))start--;
      if(mathFragment(text)&&lines.slice(start,i+1).some(l=>math.test(l.text))){
        for(let j=start;j<=i;j++)omit.set(j,'equations');
      }
    }
  }
  for(const [i,{text}] of lines.entries()){
    if(!omit.has(i)&&math.test(text)&&!sentenceEnd.test(text)&&mathFragment(text))omit.set(i,'equations');
  }
  return omit;
}

export const emptyExclusions=():PdfExclusions=>({tables:0,figures:0,equations:0,keywords:0,subheadings:0});
export function exclusionSummary(excluded:PdfExclusions){
  return Object.entries(excluded).filter(([,n])=>n).map(([name,n])=>n.toLocaleString()+' in '+name).join(', ');
}
export function pdfSections(pages:PdfLine[][],excluded=emptyExclusions(),sourceReport=false) {
  const sections:Section[]=[];
  const body=bodySize(pages);
  const edges=new Map<string,number>();
  for(const lines of pages){
    for(const text of new Set([lines[0]?.text,lines.at(-1)?.text])){
      if(text&&text.length<100&&!isHeading(text))edges.set(text,(edges.get(text)??0)+1);
    }
  }
  let title='Main text', kind:Section['kind']='body';
  let current:Section|undefined;
  let previous:PdfLine|undefined;
  let started=false,skipping=false;
  for(const [index,lines] of pages.entries()){
    previous=undefined;
    const omit=excludedLines(lines,body,sourceReport);
    for(const [i,line] of lines.entries()){
      let text=line.text;
      if((i===0||i===lines.length-1)&&(edges.get(text)??0)>=2)continue;
      // An appendix may follow the references on this page or a later one.
      // Skip excluded material before processing tables or inline headings.
      const appendix=appendixHeading(text);
      if(skipping&&!appendix)continue;
      const headingName=sectionHeading.exec(text)?.[1];
      if(headingName&&/^(references|bibliography|works cited|literature cited|acknowledg|supplementary)/i.test(headingName)){
        skipping=true;
        current=undefined;
        previous=undefined;
        continue;
      }
      if(appendix)skipping=false;
      const label=omit.get(i);
      if(label==='tables'||label==='equations'){
        if(!current){
          current={title,kind,pos:sections.length,text:'',ranges:[],page:index+1,paragraphPages:[]};
          sections.push(current);
        }
        const continuation=i>0&&omit.get(i-1)===label;
        if(!continuation){
          (current.blockParagraphs??=[])[current.paragraphPages!.length]=true;
          current.paragraphPages!.push(index+1);
        }
        current.text+=(continuation?' ':current.text?'\n':'')+text;
        previous=undefined;
        continue;
      }
      if(label){
        excluded[label]+=tokenCount(text);
        if(label==='subheadings')previous=undefined;
        continue;
      }
      const inline=/^(abstract|introduction|conclusions?)\s*[:.—–-]\s*(.+)$/i.exec(text);
      const name=appendix??inline?.[1]??headingName;
      if(name){
        // A short title and author block before an abstract is front matter.
        if(!started&&current&&/^abstract$/i.test(name)&&tokenCount(current.text)<80)sections.pop();
        started=true;
        title=appendix??(name[0].toUpperCase()+name.slice(1).toLowerCase());
        kind=/^abstract/i.test(name)?'abstract':/^introduction/i.test(name)?'introduction':/^conclusion/i.test(name)?'conclusion':'body';
        current=undefined;
        previous=undefined;
        if(!inline)continue;
        text=inline[2];
      }
      const list=marker.test(text);
      if(list)text=text.replace(marker,'');
      if(!current){
        current={title,kind,pos:sections.length,text:'',ranges:[],page:index+1,paragraphPages:[]};
        sections.push(current);
      }
      const gap=previous?previous.y-line.y:0;
      const paragraph=!current.text||list||omit.get(i-1)==='tables'||omit.get(i-1)==='equations'||(!previous||gap<0 ? sentenceEnd.test(current.text) :
        gap>(sourceReport?2:1.52)*previous.size||(line.x-previous.x>.85*previous.size&&sentenceEnd.test(previous.text)));
      if(paragraph)current.paragraphPages!.push(index+1);
      if(!paragraph&&/[a-z]-$/.test(current.text)&&/^[a-z]/.test(text)){
        current.text=current.text.slice(0,-1)+text;
      }else current.text+=(current.text?paragraph?'\n':' ':'')+text;
      previous=line;
    }
  }
  return sections;
}
