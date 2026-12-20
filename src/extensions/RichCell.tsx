import React, { useLayoutEffect, useRef } from 'react';
import { Node, Editor, getSchema, type JSONContent } from '@tiptap/core';
import { DOMSerializer, Fragment, Slice } from '@tiptap/pm/model';
import Document from '@tiptap/extension-document';
import Text from '@tiptap/extension-text';
import HardBreak from '@tiptap/extension-hard-break';
import Bold from '@tiptap/extension-bold';
import Italic from '@tiptap/extension-italic';
import Underline from '@tiptap/extension-underline';
import Superscript from '@tiptap/extension-superscript';
import Subscript from '@tiptap/extension-subscript';
import { TextStyle } from '@tiptap/extension-text-style';
import FontFamily from '@tiptap/extension-font-family';
import katex from 'katex';
import { FontSize } from './FontSize';
import { InlineEquationNode } from './AcademicEquationNode';
import { cellNodes, cellText } from '../utils/cellContent';

const extensions = [
  Document.extend({content:'inline*'}), Text, HardBreak, Bold, Italic, Underline,
  Superscript, Subscript, TextStyle, FontFamily, FontSize,
  Node.create({
    ...InlineEquationNode.config,
    addNodeView: undefined,
    renderHTML({node}) {
      const span = document.createElement('span');
      span.dataset.type = 'inline-equation';
      span.setAttribute('latex', node.attrs.latex);
      span.title = 'Double-click to edit inline math';
      katex.render(String(node.attrs.latex), span, {throwOnError:false});
      return span;
    },
  }),
];
const schema = getSchema(extensions);
const serializer = DOMSerializer.fromSchema(schema);

type Props = {
  value: string;
  nodes?: JSONContent[];
  paper?: Editor;
  onChange?: (text:string, nodes:JSONContent[]) => void;
  className?: string;
  placeholder?: string;
  'aria-label'?: string;
  'data-find-field'?: string;
};

// Mount a ProseMirror view only on hover or focus. Static cells, repeated
// headers and print copies use the identical schema and KaTeX renderer.
export function RichCell(props:Props) {
  const host = useRef<HTMLDivElement>(null);
  const instance = useRef<Editor | null>(null);
  const focused = useRef<AbortController | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const {paper, value, nodes, className} = props;
  function content() {
    const {value,nodes} = latest.current;
    return {type:'doc', content:cellNodes(value,nodes)};
  }
  function paint() {
    const el = host.current!;
    const doc = content();
    if (instance.current) {
      if (!instance.current.state.doc.eq(instance.current.schema.nodeFromJSON(doc))) {
        instance.current.commands.setContent(doc,{emitUpdate:false});
      }
    } else if (latest.current.nodes) {
      el.replaceChildren(serializer.serializeFragment(schema.nodeFromJSON(doc).content));
    } else el.textContent = latest.current.value;
  }
  useLayoutEffect(paint,[value,nodes,paper]);
  function deactivate() {
    const cell = instance.current;
    if (!cell) return;
    focused.current?.abort();
    if (host.current && latest.current.paper) host.current.tabIndex=0;
    instance.current = null;
    cell.destroy();
    if (focused.current && paper && !paper.isDestroyed) {
      paper.view.dom.dispatchEvent(new CustomEvent('cell-editor',{detail:null}));
    }
    focused.current=null;
    if (host.current?.isConnected) paint();
  }
  useLayoutEffect(()=>deactivate,[paper]);
  function leave(e:FocusEvent) {
    if (e.target instanceof Element && !host.current?.contains(e.target) &&
        !e.target.closest('.editor-ribbon,.fixed.inset-0,dialog')) deactivate();
  }
  // Mount before the browser starts a mouse selection. Replacing the text
  // node during mousedown would discard the native drag anchor.
  function prepare() {
    if (!paper || instance.current) return;
    const el = host.current!;
    el.replaceChildren();
    const cell = new Editor({
      element:el, extensions, content:content(), injectCSS:false,
      editorProps:{
        attributes:{'aria-description':props['aria-label']!, role:'textbox', tabindex:'0'},
        clipboardTextParser(text,context) {
          const schema=context.doc.type.schema;
          const marks=context.marks();
          const nodes=cellNodes(text).map(n=>n.type==='hardBreak'
            ? schema.nodes.hardBreak.create() : schema.text(n.text!,marks));
          return new Slice(Fragment.fromArray(nodes),0,0);
        },
        handleKeyDown(view,event) {
          // ProseMirror 1.44 restores the old selection if the caret jumps to
          // zero just after focus. Explicit navigation can do that on purpose.
          // Clear only that internal timestamp so the browser still handles
          // wrapped lines, Shift selections and platform-specific shortcuts.
          if (event.key==='Home' || event.key.startsWith('Arrow')) {
            const input=(view as typeof view & {input?:{lastFocus?:number}}).input;
            if (typeof input?.lastFocus==='number') input.lastFocus=0;
          }
          if ((event.ctrlKey||event.metaKey) && !event.altKey && ['KeyZ','KeyY'].includes(event.code)) {
            if (event.shiftKey || event.code==='KeyY') paper.commands.redo();
            else paper.commands.undo();
            return true;
          }
          return false;
        },
        handleDoubleClickOn(_,pos,node,nodePos) {
          if (node.type.name!=='inlineEquation') return false;
          paper.view.dom.dispatchEvent(new CustomEvent('cell-equation',{
            detail:{cell:instance.current,editPos:nodePos,initialLatex:node.attrs.latex},
          }));
          return true;
        },
      },
      onUpdate({editor}) {
        const nodes=editor.getJSON().content??[];
        latest.current.onChange?.(cellText(nodes),nodes);
      },
    });
    instance.current = cell;
  }
  function activate(){
    prepare();
    const cell=instance.current;
    if(!cell || !paper)return;
    if(document.activeElement===host.current)cell.view.focus();
    if(focused.current)return;
    host.current!.tabIndex=-1;
    focused.current=new AbortController();
    // Release the last cell before React activates the next one.
    document.addEventListener('focusin',leave,{capture:true,signal:focused.current.signal});
    paper.view.dom.dispatchEvent(new CustomEvent('cell-editor',{detail:cell}));
  }
  return <div ref={host} className={'rich-cell '+(className??'')}
    data-find-field={props['data-find-field']} data-placeholder={props.placeholder}
    aria-label={props['aria-label']} tabIndex={paper?0:undefined}
    onMouseEnter={e=>{if(!e.buttons)prepare();}}
    onMouseLeave={()=>{if(!focused.current)deactivate();}}
    onFocus={activate}/>;
}
