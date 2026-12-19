import type {Picture,Run} from './pdfLayout';

type Bar=Pick<Run,'x'|'end'|'y'> & {radical?:boolean};
export type ReadBars=(box:Picture)=>Bar[];
type Row=Run & {runs:Run[];display?:{latex:string;label:string}};

// PDF text extraction omits fraction rules and SVG radicals. Only inspect the
// small region around a numbered display, using the already rendered page.
export function readMathBars(canvas:HTMLCanvasElement,scale:number,box:Picture){
  const left=Math.max(0,Math.floor(box.x*scale)),top=Math.max(0,Math.floor(box.top*scale));
  const w=Math.min(canvas.width,Math.ceil(box.end*scale))-left;
  const h=Math.min(canvas.height,Math.ceil(box.bottom*scale))-top;
  const bars:Bar[]=[];
  if(w<=0||h<=0||w*h>500000)return bars;
  const {data}=canvas.getContext('2d')!.getImageData(left,top,w,h);
  for(let y=0;y<h;y++){
    let start=0;
    for(let x=0;x<=w;x++)if(x===w||data[(y*w+x)*4]>218){
      if(x-start>=3*scale){
        const stroke=(dy:number,dx:number)=>data[((y+Math.round(dy*scale))*w+start-Math.round(dx*scale))*4]<218;
        const radical=[1,2,3,4].some(dx=>stroke(4,dx)&&stroke(6,dx+1));
        bars.push({x:(left+start)/scale,end:(left+x)/scale,y:(top+y)/scale,radical});
      }
      start=x+1;
    }
  }
  return bars;
}

const middle=(r:Bar)=>(r.x+r.end)/2;
export function mathSymbols(s:string){
  return s.replace(/−/g,'-').replace(/∣/g,'|').replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g,v=>'^{'+v.normalize('NFKC')+'}')
    .replace(/[₀-₉ᵢⱼₐₑₕₖₗₘₙₒₚₛₜₓ]+/g,v=>'_{'+v.normalize('NFKC')+'}').replace(/√([a-zA-Z0-9])/g,'\\sqrt{$1}')
    .replace(/½/g,'\\tfrac{1}{2}').replace(/′/g,"'").replace(/\b(max|min)(?=\s*\()/g,'\\$1')
    .replace(/∑/g,'\\sum ').replace(/∫/g,'\\int ').replace(/×/g,'\\times ').replace(/≤/g,'\\le ').replace(/≥/g,'\\ge ');
}

function line(parts:Run[],base:number,size:number){
  let out='',end=-Infinity;
  for(const p of [...parts].sort((a,b)=>a.x-b.x)){
    const text=mathSymbols(p.text.includes('\\')?p.text:p.text.replace(/\b[A-Za-z]{3,}\b/g,'\\mathrm{$&}'));
    if(/^[ˉ¯]$/.test(text)&&out&&p.x<end){
      out=out.replace(/(\p{L})$/u,'\\bar{$1}');
    }else if(out&&p.size<size*.86&&Math.abs(p.y-base)>size*.1){
      out+=(p.y<base?'^':'_')+'{'+text+'}';
    }else{
      if(out&&p.x-end>size*.17)out+=p.x-end>size?'\\quad ':' ';
      out+=text;
    }
    end=Math.max(end,p.end);
  }
  return out;
}

function formula(parts:Run[],base:number,size:number,bars:Bar[]){
  let runs=parts;
  const replace=(items:Run[],text:string,x:number,end:number)=>{
    runs=runs.filter(p=>!items.includes(p));
    runs.push({text,x,end,size,y:base,font:''});
  };
  // A large operator can have limits typeset on separate baselines.
  for(const op of parts.filter(p=>p.text==='∑'||p.text==='∫')){
    const limits=runs.filter(p=>p.size<size*.86&&Math.abs(middle(p)-middle(op))<size&&Math.abs(p.y-base)>size*.65);
    const upper=limits.filter(p=>p.y<base),lower=limits.filter(p=>p.y>base);
    if(upper.length&&lower.length)replace([op,...limits],op.text+'_{'+line(lower,lower[0].y,lower[0].size)+'}^{'+
      line(upper,upper[0].y,upper[0].size)+'}',op.x,op.end);
  }
  // Reconstruct a root only with an overbar spanning the radicand and a
  // rising stroke to its left. An optional small index sits in that gap.
  for(const b of bars){
    if(b.end-b.x<size*.85||!b.radical)continue;
    const inside=runs.filter(p=>middle(p)>=b.x&&middle(p)<=b.end&&p.y-b.y>size*.72&&p.y-b.y<size*1.45);
    if(!inside.length||Math.abs(inside[0].x-b.x)>size*.3)continue;
    const index=runs.find(p=>p.end<=b.x&&b.x-p.end<size*.5&&p.size<size*.8&&/^\d+$/.test(p.text));
    const y=inside[0].y;
    runs=runs.filter(p=>p!==index&&!inside.includes(p));
    runs.push({text:'\\sqrt'+(index?'['+index.text+']':'')+'{'+line(inside,y,size)+'}',x:b.x-size*.7,end:b.end,y,size,font:''});
  }
  for(const b of bars){
    if(Math.abs(b.y-(base-size*.27))>size*.16)continue;
    const both=runs.filter(p=>middle(p)>=b.x&&middle(p)<=b.end);
    const top=both.filter(p=>p.y<base-size*.34&&p.y<b.y-size*.12),bottom=both.filter(p=>p.y>base+size*.4);
    if(!top.length||!bottom.length||top.length+bottom.length!==both.length)continue;
    replace(both,'\\frac{'+line(top,top[0].y,top[0].size)+'}{'+line(bottom,bottom[0].y,bottom[0].size)+'}',b.x,b.end);
  }
  if(runs.some(p=>Math.abs(p.y-base)>size*.57))return;
  const result=line(runs,base,size);
  return result.replace(/\((\\sum[^()]+)\)/g,'\\left($1\\right)');
}

function display(parts:Run[],op:Run,readBars?:ReadBars){
  const {size,y}=op;
  const brace=parts.find(p=>p.text==='{'&&Math.abs(p.y-y)<size*.25);
  if(brace){
    const before=parts.filter(p=>p.y<y-size*1.35),after=parts.filter(p=>p.y>y+size*1.35);
    const center=parts.filter(p=>Math.abs(p.y-y)<=size*1.35&&p!==brace);
    const left=center.filter(p=>p.x<brace.x),right=center.filter(p=>p.x>=brace.x);
    const upper=right.filter(p=>p.y<y),lower=right.filter(p=>p.y>=y);
    if(!upper.length||!lower.length||[before,after].some(a=>a.length&&!a.some(p=>p.text.includes('='))))return;
    const row=(a:Run[])=>line(a,Math.max(...a.map(p=>p.y)),size);
    const cases=row(left)+'\\begin{cases}'+row(upper)+'\\\\'+row(lower)+'\\end{cases}';
    const lines=[row(before),cases,row(after)].filter(Boolean);
    return lines.length===1?cases:'\\begin{gathered}'+lines.join('\\\\')+'\\end{gathered}';
  }
  if(parts.some(p=>/[{}]/.test(p.text)))return;
  const bars=readBars?.({x:Math.min(...parts.map(p=>p.x))-size,end:Math.max(...parts.map(p=>p.end))+size,
    top:Math.min(...parts.map(p=>p.y))-size*1.5,bottom:Math.max(...parts.map(p=>p.y))+size*.3})||[];
  return formula(parts,y,size,bars);
}

// Only combine rows around a separate right-hand number. Leave ambiguous
// text in place for the normal paragraph and single-line equation parser.
export function recoverDisplays(rows:Row[],body:number,readBars?:ReadBars){
  for(let i=0;i<rows.length;i++){
    const tag=rows[i].runs.at(-1)!;
    const label=/^\((\d+[a-z]?)\)$/i.exec(tag.text)?.[1];
    if(!label||tag.size<body*.7||rows[i].display)continue;
    const nearby=(r:Row)=>!r.display&&r.text.length<150&&!/[\\$%#&]/.test(r.text)&&
      (!/[a-z]{4}/i.test(r.text)||r===rows[i]&&r.runs.some(p=>p.text==='=')&&
        !/\b(?:the|where|we|and|is|are|for|with|was|from)\b/i.test(r.text))&&
      !r.runs.some(p=>p!==tag&&(p.end>tag.x-body*.5||/^\(\d+\)$/.test(p.text)));
    if(!nearby(rows[i]))continue;
    let start=i,end=i+1;
    while(start>0&&tag.y-rows[start-1].y<body*3.1&&rows[start].y-rows[start-1].y<body*1.95&&nearby(rows[start-1]))start--;
    while(end<rows.length&&rows[end].y-tag.y<body*3.1&&rows[end].y-rows[end-1].y<body*1.95&&nearby(rows[end]))end++;
    const parts=rows.slice(start,end).flatMap(r=>r.runs).filter(p=>p!==tag);
    const op=parts.find(p=>/[=±≈≤≥∝≠]/.test(p.text)&&Math.abs(p.y-tag.y)<body*.35&&p.size>=body*.8);
    if(!op||parts.length>120)continue;
    const latex=display(parts,op,readBars);
    if(!latex)continue;
    rows[start].display={latex,label};
    rows.splice(start+1,end-start-1);
    i=start;
  }
}
