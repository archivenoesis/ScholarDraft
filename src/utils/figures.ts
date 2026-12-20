import type {FigureAdjustment,FigureCrop,FigureGrid,FigurePanel,FigureWidthMode} from '../types/paper';

export const clamp=(value:number,min:number,max:number)=>Math.min(max,Math.max(min,value));
export const fullCrop:FigureCrop={left:0,top:0,right:0,bottom:0};
export const defaultWidth=(mode:FigureWidthMode)=>mode==='50%'?50:mode==='full'?85:100;
export const defaultFraming={fit:'contain' as const,zoom:100,x:50,y:50,rotation:0};
export const panelLetter=(index:number)=>'('+String.fromCharCode(97+index)+')';
export const defaultColumns=(count:number)=>count===3||count>4?3:2;
export const maxHeight=415;
export const croppedRatio=(crop:FigureCrop,aspect:number)=>
  aspect*(100-crop.left-crop.right)/(100-crop.top-crop.bottom);
export const hasCrop=(crop:FigureCrop)=>!!(crop.left||crop.top||crop.right||crop.bottom);
export function figureWidth(image:HTMLImageElement){
  const parent=image.closest('figure');
  if(!parent)return image.offsetWidth;
  const css=getComputedStyle(parent);
  return Math.max(1,parent.clientWidth-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight));
}

// All crop coordinates are percentages of the original. Each drag is
// calculated from its start rectangle, even when the pointer goes outside.
export type Grip='n'|'s'|'w'|'e'|'nw'|'ne'|'sw'|'se'|'move';
export function dragCrop(c:FigureCrop,grip:Grip,dx:number,dy:number,ratio?:number):FigureCrop{
  if(grip==='move'){
    const x=clamp(dx,-c.left,c.right),y=clamp(dy,-c.top,c.bottom);
    return {left:c.left+x,right:c.right-x,top:c.top+y,bottom:c.bottom-y};
  }
  const sx=grip.includes('w')?-1:grip.includes('e')?1:0;
  const sy=grip.includes('n')?-1:grip.includes('s')?1:0;
  const w=100-c.left-c.right,h=100-c.top-c.bottom;
  const cx=c.left+w/2,cy=c.top+h/2;
  const maxW=sx===0?2*Math.min(cx,100-cx):100-(sx===1?c.left:c.right);
  const maxH=sy===0?2*Math.min(cy,100-cy):100-(sy===1?c.top:c.bottom);
  let width=clamp(w+sx*dx,2,maxW),height=clamp(h+sy*dy,2,maxH);
  if(ratio){
    const target=sy&&(!sx||Math.abs(dy*ratio)>Math.abs(dx))?height*ratio:width;
    width=clamp(target,Math.max(2,2*ratio),Math.min(maxW,maxH*ratio));
    height=width/ratio;
  }
  const left=sx===0?cx-width/2:sx===1?c.left:100-c.right-width;
  const top=sy===0?cy-height/2:sy===1?c.top:100-c.bottom-height;
  return {left,top,right:Math.max(0,100-left-width),bottom:Math.max(0,100-top-height)};
}

export function centeredCrop(c:FigureCrop,ratio:number):FigureCrop{
  const w=Math.min(100,100*ratio),h=w/ratio;
  const left=clamp((100+c.left-c.right-w)/2,0,100-w);
  const top=clamp((100+c.top-c.bottom-h)/2,0,100-h);
  return {left,top,right:100-left-w,bottom:100-top-h};
}

export async function loadFigure(src:string){
  const image=new Image();
  image.src=src;
  await image.decode();
  if(!image.naturalWidth||!image.naturalHeight)throw Error('No image size');
  return image;
}

function surface(width:number,height:number){
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(width));
  canvas.height=Math.max(1,Math.round(height));
  const ctx=canvas.getContext('2d');
  if(!ctx)throw Error('Image rendering unavailable');
  ctx.imageSmoothingQuality='high';
  return ctx;
}

// Size-only edits retain the original bytes. Crop from the full-resolution
// source on Apply, independently of page zoom and the preview's pixel size.
export function renderCrop(image:HTMLImageElement,src:string,frame:FigureAdjustment){
  if(!hasCrop(frame))return {src,originalSrc:null,adjustment:frame};
  const x=image.naturalWidth/100,y=image.naturalHeight/100;
  const width=x*(100-frame.left-frame.right),height=y*(100-frame.top-frame.bottom);
  const scale=Math.min(1,3200/Math.max(width,height));
  const ctx=surface(width*scale,height*scale);
  ctx.drawImage(image,x*frame.left,y*frame.top,width,height,0,0,ctx.canvas.width,ctx.canvas.height);
  return {src:ctx.canvas.toDataURL(),originalSrc:src,adjustment:frame};
}

// Shared logical coordinates keep the interactive grid and export identical.
// Position is measured over the available slack, positive for letterboxing
// and negative when the picture extends past the edges of the box.
export function gridLayout(grid:FigureGrid){
  const cellWidth=1000,cellHeight=cellWidth/grid.ratio;
  const gap=grid.gap*10,label=grid.labels?90:0;
  const rows=Math.ceil(grid.items.length/grid.columns);
  return {cellWidth,cellHeight,gap,label,
    width:grid.columns*(cellWidth+gap)-gap,height:rows*(cellHeight+gap+label)-gap};
}
export function panelBox(grid:FigureGrid,index:number){
  const {cellWidth:w,cellHeight:h,gap,label}=gridLayout(grid);
  const item=grid.items[index];
  const turn=item.rotation%180!==0;
  const fit=item.fit==='cover'?Math.max:Math.min;
  const scale=fit(w/(turn?item.height:item.width),h/(turn?item.width:item.height))*item.zoom/100;
  const width=item.width*scale,height=item.height*scale;
  const slackX=w-(turn?height:width),slackY=h-(turn?width:height);
  const row=Math.floor(index/grid.columns);
  const missing=grid.columns-Math.min(grid.columns,grid.items.length-row*grid.columns);
  return {w,h,width,height,slackX,slackY,
    x:(index%grid.columns+missing/2)*(w+gap),y:row*(h+label+gap),
    cx:w/2+slackX*(item.x/100-.5),cy:h/2+slackY*(item.y/100-.5)};
}
export function isFigureGrid(value:unknown):value is FigureGrid{
  const grid=value as FigureGrid;
  const valid=(n:number,min:number,max:number)=>Number.isFinite(n)&&n>=min&&n<=max;
  return !!grid&&Array.isArray(grid.items)&&grid.items.length>=1&&grid.items.length<=12&&
    Number.isInteger(grid.columns)&&valid(grid.columns,1,Math.min(4,grid.items.length))&&
    valid(grid.ratio,.5,2)&&valid(grid.gap,0,10)&&typeof grid.labels==='boolean'&&
    grid.items.every(p=>p&&typeof p.src==='string'&&/^data:image\/(png|jpeg|webp|svg\+xml)[;,]/i.test(p.src)&&
      typeof p.name==='string'&&valid(p.width,1,1e6)&&valid(p.height,1,1e6)&&
      ['contain','cover'].includes(p.fit)&&[0,90,180,270].includes(p.rotation)&&
      valid(p.zoom,100,400)&&valid(p.x,0,100)&&valid(p.y,0,100));
}

export async function renderPanels(grid:FigureGrid){
  const {width,height,label}=gridLayout(grid);
  const scale=Math.min(2400/width,3600/height);
  const ctx=surface(width*scale,height*scale);
  ctx.scale(ctx.canvas.width/width,ctx.canvas.height/height);
  ctx.fillStyle='white';
  ctx.fillRect(0,0,width,height);
  ctx.fillStyle='#111';
  ctx.font='60px "Times New Roman",serif';
  ctx.textAlign='center';
  for(const [index,item] of grid.items.entries()){
    const image=await loadFigure(item.src);
    const box=panelBox(grid,index);
    ctx.save();
    ctx.translate(box.x,box.y);
    ctx.beginPath();
    ctx.rect(0,0,box.w,box.h);
    ctx.clip();
    ctx.translate(box.cx,box.cy);
    ctx.rotate(item.rotation*Math.PI/180);
    ctx.drawImage(image,-box.width/2,-box.height/2,box.width,box.height);
    ctx.restore();
    if(label)ctx.fillText(panelLetter(index),box.x+box.w/2,box.y+box.h+label*.7);
  }
  return ctx.canvas.toDataURL();
}

export async function readPanel(file:File):Promise<FigurePanel>{
  const src=await new Promise<string>((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(String(reader.result));
    reader.onerror=()=>reject(reader.error);
    reader.readAsDataURL(file);
  });
  const img=await loadFigure(src);
  return {src,name:file.name,width:img.naturalWidth,height:img.naturalHeight,...defaultFraming};
}
