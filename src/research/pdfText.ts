import type {Section} from './sections';
import {tokenCount} from './scoring';

export type PdfLine = {text:string;x:number;y:number;size:number};
export type PdfInput = {name:string;pages:number;empty:number;sections:Section[];words:number};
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
      if(!last||Math.abs(last.y-y)>.45*last.size||x<end-last.size||x-end>3*last.size){
        last={text:str,x,y,size};
        lines.push(last);
      }else{
        last.text+=(x-end>.17*size?' ':'')+str;
      }
      end=x+width;
    }
    if(hasEOL)last=undefined;
  }
  return lines.map(l=>({...l,text:l.text.normalize('NFKC').replace(/\s+/g,' ').trim()}))
    .filter(l=>l.text&&!/^(?:page\s+)?\d+(?:\s*(?:of|\/)\s*\d+)?$/i.test(l.text));
}

const heading=/^(?:[ivxlcdm]+[.)]?\s+|\d+(?:\.\d+)*[.)]?\s+)?(abstract|introduction|background|related work|literature review|materials and methods|methods?|methodology|results?(?: and discussion)?|discussion|limitations|conclusions?(?: and future work)?|references|bibliography|works cited|acknowledg[e]?ments?|appendix|supplementary material)\s*[:.]?$/i;

export function pdfSections(pages:PdfLine[][]) {
  const sections:Section[]=[];
  const edges=new Map<string,number>();
  for(const lines of pages){
    for(const text of new Set([lines[0]?.text,lines.at(-1)?.text])){
      if(text&&text.length<100&&!heading.test(text))edges.set(text,(edges.get(text)??0)+1);
    }
  }
  let title='Main text', kind:Section['kind']='body';
  let current:Section|undefined;
  let previous:PdfLine|undefined;
  let started=false;
  outer: for(const [index,lines] of pages.entries()){
    previous=undefined;
    for(const [i,line] of lines.entries()){
      let text=line.text;
      if((i===0||i===lines.length-1)&&(edges.get(text)??0)>=2)continue;
      const inline=/^(abstract|introduction|conclusions?)\s*[:.—–-]\s*(.+)$/i.exec(text);
      const name=inline?.[1]??heading.exec(text)?.[1];
      if(name){
        if(/^(references|bibliography|works cited|acknowledg|appendix|supplementary)/i.test(name))break outer;
        // A short title and author block before an abstract is front matter.
        if(!started&&current&&/^abstract$/i.test(name)&&tokenCount(current.text)<80)sections.pop();
        started=true;
        title=name[0].toUpperCase()+name.slice(1).toLowerCase();
        kind=/^abstract/i.test(name)?'abstract':/^introduction/i.test(name)?'introduction':/^conclusion/i.test(name)?'conclusion':'body';
        current=undefined;
        previous=undefined;
        if(!inline)continue;
        text=inline[2];
      }
      if(/^(?:keywords|key words|index terms)\s*[:.—–-]/i.test(text))continue;
      if(!current){
        current={title,kind,pos:sections.length,text:'',ranges:[],page:index+1,paragraphPages:[]};
        sections.push(current);
      }
      const gap=previous?previous.y-line.y:0;
      const paragraph=!current.text||(!previous||gap<0 ? /[.!?]["”)]?$/.test(current.text) :
        gap>1.52*previous.size||(line.x-previous.x>.85*previous.size&&/[.!?]$/.test(previous.text)));
      if(paragraph)current.paragraphPages!.push(index+1);
      if(!paragraph&&/[a-z]-$/.test(current.text)&&/^[a-z]/.test(text)){
        current.text=current.text.slice(0,-1)+text;
      }else current.text+=(current.text?paragraph?'\n':' ':'')+text;
      previous=line;
    }
  }
  return sections;
}
