import type { Editor } from '@tiptap/core';
import type { Hit } from './FindText';

type FieldRange = AbstractRange & { getBoundingClientRect(): DOMRect };

// A field can have several text nodes after pasting or editing.
function textRange(element:HTMLElement, from:number, to:number) {
  const walker=document.createTreeWalker(element,NodeFilter.SHOW_TEXT);
  const range=new Range();
  let offset=0;
  for(let node=walker.nextNode();node;node=walker.nextNode()){
    const end=offset+(node.nodeValue?.length??0);
    if(from>=offset && from<end)range.setStart(node,from-offset);
    if(to<=end){
      range.setEnd(node,to-offset);
      return range;
    }
    offset=end;
  }
}

function fieldRanges(field:HTMLElement, mirrors:HTMLElement[]){
  if(field instanceof HTMLTextAreaElement){
    const input=field as HTMLTextAreaElement & {createValueRange?:(from:number,to:number)=>FieldRange};
    if(input.createValueRange)return (from:number,to:number)=>
      to<=input.value.length ? input.createValueRange!(from,to) : undefined;

    // Older desktop Chromium cannot highlight textarea values. Place a
    // transparent copy behind the input in its existing auto-sizing grid.
    const mirror=document.createElement('div');
    mirror.setAttribute('aria-hidden','true');
    mirror.className='find-mirror no-print';
    mirror.textContent=field.value;
    field.before(mirror);
    mirrors.push(mirror);
    field=mirror;
  }
  return (from:number,to:number)=>textRange(field,from,to);
}

export function showFieldMatches(editor:Editor,hits:Hit[],active:number,scroll:boolean){
  if(!CSS.highlights || typeof Highlight==='undefined'){
    const {pos,field,display}=hits[active];
    const root=editor.view.nodeDOM(pos);
    const target=field && root instanceof HTMLElement
      ? root.querySelector('[data-find-field="'+(display?.key??field.join('.'))+'"]')
      : editor.view.dom.querySelector('.find-current');
    if(scroll)target?.scrollIntoView({block:'center',inline:'nearest'});
    return ()=>{};
  }
  const mirrors:HTMLElement[]=[];
  const current=new Highlight();
  const others=new Highlight();
  let selected:FieldRange|undefined;
  let lastPos=-1;
  const fields=new Map<string,HTMLElement>();
  let lastField:HTMLElement|undefined;
  let locate:ReturnType<typeof fieldRanges>|undefined;
  hits.forEach(({pos,field,from,to,display},index)=>{
    if(!field)return;
    if(pos!==lastPos){
      lastPos=pos;
      fields.clear();
      const root=editor.view.nodeDOM(pos);
      if(root instanceof HTMLElement){
        for(const el of root.querySelectorAll<HTMLElement>('[data-find-field]')){
          fields.set(el.dataset.findField!,el);
        }
      }
    }
    const target=fields.get(display?.key??field.join('.'));
    if(!target)return;
    if(target!==lastField){
      lastField=target;
      locate=fieldRanges(target,mirrors);
    }
    const offset=display?.offset??0;
    const range=locate?.(from-offset,to-offset);
    if(!range)return;
    if(index===active){
      current.add(range);
      selected=range;
    }else others.add(range);
  });
  CSS.highlights.set('paper-match',others);
  CSS.highlights.set('paper-current',current);
  if(scroll){
    const viewport=editor.view.dom.closest('.paper-viewport');
    if(selected && viewport){
      const box=viewport.getBoundingClientRect();
      const rect=selected.getBoundingClientRect();
      viewport.scrollBy({
        top:rect.top+rect.height/2-box.top-box.height/2,
        left:rect.left<box.left||rect.right>box.right ? rect.left-box.left-box.width/2 : 0,
      });
    }else editor.view.dom.querySelector('.find-current')?.scrollIntoView({block:'center',inline:'nearest'});
  }
  return ()=>{
    CSS.highlights.delete('paper-current');
    CSS.highlights.delete('paper-match');
    for(const mirror of mirrors)mirror.remove();
  };
}
