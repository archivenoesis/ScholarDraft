import type {FigureAdjustment,FigureCrop,FigureGrid,FigurePanel,FigureWidthMode,PicturePlacement} from '../types/paper';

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
export function gridLayout(grid:FigureGrid){
  const gap=grid.gap*10,label=grid.labels?90:0;
  const {columns,items,ratio,canvas}=grid;
  if(canvas?.active)return {width:canvas.width,height:canvas.height,label,cells:items.map(item=>item.placement!)};
  const width=columns*1000+(columns-1)*gap;
  const cells:PicturePlacement[]=[];
  let y=0;
  for(let i=0;i<items.length;i+=columns){
    // Hug gives the row a common height and each picture its own width.
    // Centre a partial last row just as we do with fixed-size frames.
    const ratios=items.slice(i,i+columns).map(p=>ratio==='hug'
      ? p.rotation%180 ? p.height/p.width : p.width/p.height
      : ratio);
    const h=1000*ratios.length/ratios.reduce((a,b)=>a+b,0);
    let x=(columns-ratios.length)*(1000+gap)/2;
    for(const r of ratios){
      const w=h*r;
      cells.push({x,y,w,h});
      x+=w+gap;
    }
    y+=h+label+gap;
  }
  return {width,height:y-gap,label,cells};
}

// Position is measured over the available slack, positive for letterboxing
// and negative when the picture extends past the edges of the box.
export function panelBox(grid:FigureGrid,index:number,layout=gridLayout(grid)){
  const item=grid.items[index];
  const {x,y,w,h}=layout.cells[index];
  const turn=item.rotation%180!==0;
  // Preserve any manual crop for switching back to a fixed frame.
  if(grid.ratio==='hug'&&!grid.canvas?.active){
    return {x,y,w,h,width:turn?h:w,height:turn?w:h,slackX:0,slackY:0,cx:w/2,cy:h/2};
  }
  const fit=item.fit==='cover'?Math.max:Math.min;
  const scale=fit(w/(turn?item.height:item.width),h/(turn?item.width:item.height))*item.zoom/100;
  const width=item.width*scale,height=item.height*scale;
  const slackX=w-(turn?height:width),slackY=h-(turn?width:height);
  return {x,y,w,h,width,height,slackX,slackY,
    cx:w/2+slackX*(item.x/100-.5),cy:h/2+slackY*(item.y/100-.5)};
}

// Free pictures keep their own rectangles, including while the grid is active.
// The canvas stays the same size when pictures are added, removed or reordered.
type Canvas=NonNullable<FigureGrid['canvas']>;
export type Corner='nw'|'ne'|'sw'|'se';
// Keep enough room for the panel letter at the bottom of the canvas.
function contain(rect:PicturePlacement,canvas:Canvas,labels:boolean):PicturePlacement{
  const height=canvas.height-(labels?90:0);
  const scale=Math.min(1,canvas.width/rect.w,height/rect.h);
  const w=rect.w*scale,h=rect.h*scale;
  return {w,h,x:clamp(rect.x,0,canvas.width-w),y:clamp(rect.y,0,height-h)};
}

export function movePicture(grid:FigureGrid,rect:PicturePlacement,dx:number,dy:number,corner?:Corner):PicturePlacement{
  const {width,height,label}=gridLayout(grid);
  const {x,y,w,h}=rect;
  if(!corner)return contain({x:x+dx,y:y+dy,w,h},grid.canvas!,grid.labels);
  const left=corner.includes('w'),top=corner.includes('n');
  // Fix the opposite corner. Project the drag onto the original diagonal.
  const factor=1+((left?-dx:dx)*w+(top?-dy:dy)*h)/(w*w+h*h);
  const limit=Math.min((left?x+w:width-x)/w,(top?y+h:height-label-y)/h);
  const scale=clamp(factor,Math.min(1,60/Math.max(w,h)),limit);
  return {x:left?x+w*(1-scale):x,y:top?y+h*(1-scale):y,w:w*scale,h:h*scale};
}

export function freeLayout(grid:FigureGrid):FigureGrid{
  const base={...grid,canvas:undefined};
  const layout=gridLayout(base);
  const {width,height}=layout;
  const canvas={...(grid.canvas??{width,height:clamp(height,500,26200)}),active:true};
  const items=grid.items.map((item,i)=>{
    let rect=item.placement;
    if(!rect){
      const b=panelBox(base,i,layout);
      // Drop the empty margins around a fitted image. Keep intentional crops.
      const fitted=item.fit==='contain'&&item.zoom===100;
      const w=fitted?b.w-b.slackX:b.w,h=fitted?b.h-b.slackY:b.h;
      const scale=Math.min(canvas.width/width,canvas.height/height)*(grid.items.length===1?.75:1);
      rect={w:w*scale,h:h*scale,
        x:(b.x+(fitted?b.cx:b.w/2))*canvas.width/width-w*scale/2,
        y:(b.y+(fitted?b.cy:b.h/2))*canvas.height/height-h*scale/2};
    }
    return {...item,placement:contain(rect,canvas,grid.labels)};
  });
  return {...grid,canvas,items};
}

export function changeCanvasRatio(grid:FigureGrid,ratio:number):FigureGrid{
  const {width,height}=gridLayout(grid);
  const canvas={active:true,width,height:width/ratio};
  const scale=Math.min(1,canvas.height/height);
  const items=grid.items.map(item=>{
    const {x,y,w,h}=item.placement!;
    return {...item,placement:{x:x*scale+(width-width*scale)/2,y:y*scale+(canvas.height-height*scale)/2,w:w*scale,h:h*scale}};
  });
  return freeLayout({...grid,canvas,items});
}

export function sizePicture(grid:FigureGrid,rect:PicturePlacement,width:number,height=rect.h*width/rect.w){
  const {x,y,w,h}=rect;
  const {canvas,labels}=grid;
  if(!canvas?.active)return rect;
  const scale=Math.min(1,canvas.width/width,(canvas.height-(labels?90:0))/height);
  width*=scale;height*=scale;
  return contain({x:x+(w-width)/2,y:y+(h-height)/2,w:width,h:height},canvas,labels);
}

export function isFigureGrid(value:unknown):value is FigureGrid{
  const grid=value as FigureGrid;
  const valid=(n:number,min:number,max:number)=>Number.isFinite(n)&&n>=min&&n<=max;
  const canvas=grid?.canvas;
  function validPlacement(rect?:PicturePlacement){
    if(rect===undefined)return !canvas?.active;
    if(!canvas||!rect)return false;
    const height=canvas.height-(grid.labels&&canvas.active?90:0);
    return valid(rect.w,.000001,canvas.width+.001)&&valid(rect.h,.000001,height+.001)&&
      valid(rect.x,-.001,canvas.width-rect.w+.001)&&valid(rect.y,-.001,height-rect.h+.001);
  }
  return !!grid&&Array.isArray(grid.items)&&grid.items.length>=1&&grid.items.length<=12&&
    (canvas===undefined||!!canvas&&typeof canvas.active==='boolean'&&valid(canvas.width,1000,4300)&&valid(canvas.height,500,26200))&&
    Number.isInteger(grid.columns)&&valid(grid.columns,1,Math.min(4,grid.items.length))&&
    (grid.ratio==='hug'||valid(grid.ratio,.5,2))&&valid(grid.gap,0,10)&&typeof grid.labels==='boolean'&&
    grid.items.every(p=>p&&typeof p.src==='string'&&/^data:image\/(png|jpeg|webp|svg\+xml)[;,]/i.test(p.src)&&
      typeof p.name==='string'&&valid(p.width,1,1e6)&&valid(p.height,1,1e6)&&
      ['contain','cover'].includes(p.fit)&&[0,90,180,270].includes(p.rotation)&&
      valid(p.zoom,100,400)&&valid(p.x,0,100)&&valid(p.y,0,100)&&validPlacement(p.placement));
}

export async function renderPanels(grid:FigureGrid){
  const layout=gridLayout(grid);
  const {width,height,label}=layout;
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
    const box=panelBox(grid,index,layout);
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
