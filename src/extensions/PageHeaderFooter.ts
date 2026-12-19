import { Extension } from '@tiptap/core';

export const positions = ['left','center','right'] as const;
export const areas = ['header','footer'] as const;
export type Area = typeof areas[number];
export type PageLine = Record<typeof positions[number],string>;
export type PageSettings = Record<Area,PageLine> & {skipFirst:boolean};

export const PageHeaderFooter = Extension.create({
  name:'pageHeaderFooter',
  addGlobalAttributes(){
    return [{types:['doc'],attributes:{pageHeaderFooter:{default:null,rendered:false}}}];
  },
});

export function pageSettings(attrs:unknown):PageSettings|null {
  const data=(attrs as {pageHeaderFooter?:PageSettings})?.pageHeaderFooter;
  if(!data)return null;
  const line=(area:Area)=>{
    const value=(key:keyof PageLine)=>{
      const text=data[area]?.[key];
      return typeof text==='string'?text.replace(/[\r\n\t]/g,' '):'';
    };
    return {left:value('left'),center:value('center'),right:value('right')};
  };
  return {header:line('header'),footer:line('footer'),skipFirst:!!data.skipFirst};
}

export const pageParts=(text:string)=>text.split(/(\{pages?\})/g).filter(Boolean);
export const pageText=(text:string,page:number,pages:number)=>
  text.replaceAll('{page}',String(page)).replaceAll('{pages}',String(pages));

// Use the print engine's actual page count. Quote every literal so paper
// text cannot create CSS rules, even when a paper was imported.
export function pagePrintStyle(settings:PageSettings,font:string){
  const rules:string[]=[];
  const first:string[]=[];
  for(const area of areas)for(const position of positions){
    const text=settings[area][position];
    if(!text)continue;
    const box='@'+(area==='header'?'top':'bottom')+'-'+position;
    const content=pageParts(text).map(part=>part==='{page}'?'counter(page)':part==='{pages}'?'counter(pages)':
      '"'+Array.from(part,c=>'\\'+c.codePointAt(0)!.toString(16)+' ').join('')+'"').join(' ');
    rules.push(box+'{content:'+content+';font:10pt "'+font+'",serif;color:#1e293b;white-space:pre;text-align:'+position+'}');
    if(settings.skipFirst)first.push(box+'{content:none}');
  }
  return '@page{'+rules.join('')+'}@page :first{'+first.join('')+'}';
}
