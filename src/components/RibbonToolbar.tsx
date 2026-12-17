import { currentList } from '../extensions/ListNumbering';
import { ToolRow } from './ToolRow';
import { AssetLibrary } from './AssetLibrary';
import { FONT_FAMILIES, FONT_SIZES } from '../utils/fontStyles';
import React from 'react';
import { NumberingPicker } from './NumberingPicker';
import { CrossReferencePicker } from './CrossReferencePicker';
import { PaperPartsMenu, type RemovedParts } from './PaperPartsMenu';
import { SelectionTools } from './SelectionTools';
import { Editor, useEditorState } from '@tiptap/react';
import {
  Bold,
  Italic,
  Underline,
  Superscript,
  Subscript,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  List,
  ListOrdered,
  Undo2,
  Redo2,
  Heading2,
  IndentIncrease,
  ImagePlus,
  ChartColumn,
  Table2,
  Sigma,
  Quote,
  FileCode2,
} from 'lucide-react';
import { TemplateId } from '../types/paper';
import {
  getShortcutLabel,
  insertAutoNumberedSectionHeading,
} from '../utils/shortcuts';

interface RibbonToolbarProps {
  onFind: () => void;
  removedParts: RemovedParts;
  editor: Editor | null;
  templateId: TemplateId;
  onInsertFigure: () => void;
  onInsertChart: () => void;
  onInsertTable: () => void;
  onInsertEquation: () => void;
  onOpenLatexImport: () => void;
  onInsertCitation: () => void;
}

const DEFAULT_SIZE = { ieee: '10pt', imrad: '11.5pt', slr: '10.5pt', apa: '12pt', blank: '11pt' };

export const RibbonToolbar: React.FC<RibbonToolbarProps> = ({
  onFind,
  removedParts,
  editor,
  templateId,
  onInsertFigure,
  onInsertChart,
  onInsertTable,
  onInsertEquation,
  onOpenLatexImport,
  onInsertCitation,
}) => {
  const textStyle = useEditorState({
    editor,
    selector: ({ editor }) => editor?.getAttributes('textStyle'),
  });
  const autoIndent = useEditorState({
    editor,
    selector: ({ editor }) => editor?.state.doc.attrs.autoIndentH2,
  });
  const list = useEditorState({
    editor,
    selector: ({ editor }) => {
      const node=editor && currentList(editor.state.selection)?.node;
      return {
        bullet: node?.type.name==='bulletList' ? node.attrs.bullet ?? 'disc' : '',
        numbering: node?.type.name==='orderedList' ? node.attrs.numbering ?? 'decimal' : '',
      };
    },
  });
  const {bullet,numbering}=list ?? {bullet:'',numbering:''};
  if (!editor) return null;

  const align = (alignment: string) => {
    // Table fields have their own selection outside ProseMirror's text selection.
    const event = new CustomEvent('align-table-cells', {detail:alignment, cancelable:true});
    if (editor.view.dom.dispatchEvent(event)) editor.chain().focus().setTextAlign(alignment).run();
  };

  const currentFontFamily =
    textStyle?.fontFamily ||
    FONT_FAMILIES[templateId === 'slr' ? 1 : 0].value;
  const currentFontSize = textStyle?.fontSize || DEFAULT_SIZE[templateId];

  const handleInsertSectionHeading = (subLevel: boolean) => {
    insertAutoNumberedSectionHeading(editor, templateId, subLevel);
  };

  const btnBase =
    'p-1.5 rounded text-slate-700 hover:bg-slate-200/75 hover:text-slate-950 transition-colors disabled:opacity-35';
  const btnActive = 'bg-blue-900/10 text-blue-950 ring-1 ring-blue-900/30';

  return (
    <div className="editor-ribbon no-print bg-slate-50 border-b border-slate-200 px-3 py-1.5 flex items-center justify-start gap-2 shrink-0 select-none z-20">
      {/* Left: Text Formatting Controls */}
      <ToolRow label="formatting tools">
        {/* Undo / Redo */}
        <div className="flex items-center gap-0.5 pr-1.5 border-r border-slate-200">
          <button
            type="button"
            onClick={() => editor.chain().focus().undo().run()}
            disabled={!editor.can().undo()}
            className={btnBase}
            data-tooltip="Undo"
            data-shortcut={getShortcutLabel('undo')}
            aria-label="Undo"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().redo().run()}
            disabled={!editor.can().redo()}
            className={btnBase}
            data-tooltip="Redo"
            data-shortcut={getShortcutLabel('redo')}
            aria-label="Redo"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
          <SelectionTools editor={editor} onFind={onFind} onCite={onInsertCitation} />
        </div>

        {/* Font Family & Size */}
        <div className="flex items-center gap-1 px-1.5 border-r border-slate-200">
          <select
            value={currentFontFamily}
            onChange={(e) =>
              editor.chain().focus().setFontFamily(e.target.value).run()
            }
            className="h-7 px-2 text-xs bg-white border border-slate-200 rounded text-slate-800 outline-none focus:border-blue-900"
            data-tooltip="Font Family"
            aria-label="Font Family"
          >
            {FONT_FAMILIES.map((f) => (
              <option key={f.label} value={f.value} style={{ fontFamily: f.value }}>
                {f.label}
              </option>
            ))}
          </select>

          <select
            value={currentFontSize}
            onChange={(e) =>
              editor.chain().focus().setFontSize(e.target.value).run()
            }
            className="h-7 px-1.5 text-xs bg-white border border-slate-200 rounded text-slate-800 outline-none focus:border-blue-900 tabular-nums"
            data-tooltip="Font Size (8pt – 18pt)"
            aria-label="Font Size"
          >
            {FONT_SIZES.map((sz) => (
              <option key={sz} value={sz}>
                {sz}
              </option>
            ))}
          </select>
        </div>

        {/* Bold, Italic, Underline, Sup, Sub */}
        <div className="flex items-center gap-0.5 px-1.5 border-r border-slate-200">
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleBold().run()}
            className={`${btnBase} ${editor.isActive('bold') ? btnActive : ''}`}
            data-tooltip="Bold"
            data-shortcut={getShortcutLabel('bold')}
            aria-label="Bold"
          >
            <Bold className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleItalic().run()}
            className={`${btnBase} ${editor.isActive('italic') ? btnActive : ''}`}
            data-tooltip="Italic"
            data-shortcut={getShortcutLabel('italic')}
            aria-label="Italic"
          >
            <Italic className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleUnderline().run()}
            className={`${btnBase} ${editor.isActive('underline') ? btnActive : ''}`}
            data-tooltip="Underline"
            data-shortcut={getShortcutLabel('underline')}
            aria-label="Underline"
          >
            <Underline className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleSuperscript().run()}
            className={`${btnBase} ${editor.isActive('superscript') ? btnActive : ''}`}
            data-tooltip="Superscript (x²)"
            data-shortcut={getShortcutLabel('superscript')}
            aria-label="Superscript"
          >
            <Superscript className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleSubscript().run()}
            className={`${btnBase} ${editor.isActive('subscript') ? btnActive : ''}`}
            data-tooltip="Subscript (x₂)"
            data-shortcut={getShortcutLabel('subscript')}
            aria-label="Subscript"
          >
            <Subscript className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Alignment */}
        <div onMouseDown={e=>e.preventDefault()} className="flex items-center gap-0.5 px-1.5 border-r border-slate-200">
          <button
            type="button"
            onClick={() => align('left')}
            className={`${btnBase} ${
              editor.isActive({ textAlign: 'left' }) ? btnActive : ''
            }`}
            data-tooltip="Align Left"
            data-shortcut={getShortcutLabel('alignLeft')}
            aria-label="Align Left"
          >
            <AlignLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => align('center')}
            className={`${btnBase} ${
              editor.isActive({ textAlign: 'center' }) ? btnActive : ''
            }`}
            data-tooltip="Align Center"
            data-shortcut={getShortcutLabel('alignCenter')}
            aria-label="Align Center"
          >
            <AlignCenter className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => align('right')}
            className={`${btnBase} ${
              editor.isActive({ textAlign: 'right' }) ? btnActive : ''
            }`}
            data-tooltip="Align Right"
            data-shortcut={getShortcutLabel('alignRight')}
            aria-label="Align Right"
          >
            <AlignRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => align('justify')}
            className={`${btnBase} ${
              editor.isActive({ textAlign: 'justify' }) ? btnActive : ''
            }`}
            data-tooltip="Justify"
            data-shortcut={getShortcutLabel('alignJustify')}
            aria-label="Justify"
          >
            <AlignJustify className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Lists */}
        <div className="flex items-center gap-0.5 pl-1">
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleBulletList().run()}
            className={`${btnBase} ${bullet ? btnActive : ''}`}
            data-tooltip="Bullet List"
            data-shortcut={getShortcutLabel('bulletList')}
            aria-label="Bullet List"
          >
            <List className="w-3.5 h-3.5" />
          </button>
          <NumberingPicker editor={editor} value={bullet} bullets />
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleOrderedList().run()}
            className={`${btnBase} ${numbering ? btnActive : ''}`}
            data-tooltip="Numbered List"
            data-shortcut={getShortcutLabel('orderedList')}
            aria-label="Numbered List"
          >
            <ListOrdered className="w-3.5 h-3.5" />
          </button>
          <NumberingPicker editor={editor} value={numbering} />
        </div>
      </ToolRow>

      <ToolRow label="insert tools">
        <span className="ribbon-divider" aria-hidden="true" />
        <PaperPartsMenu editor={editor} removed={removedParts} />
        <div className="inline-flex rounded border border-slate-200 bg-white overflow-hidden">
          <button
            type="button"
            onClick={() => handleInsertSectionHeading(false)}
            className="inline-flex items-center gap-1 px-1.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-100 whitespace-nowrap"
            aria-label="Section" data-tooltip="Insert Auto-Numbered Section"
            data-shortcut={getShortcutLabel('insertSection')}
          >
            <Heading2 className="w-3.5 h-3.5 text-blue-900" />
            <span className="section-label">Section</span>
          </button>
          <button
            type="button"
            onClick={() => handleInsertSectionHeading(true)}
            className="px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 border-l border-slate-200 whitespace-nowrap"
            data-tooltip="Insert Subsection Heading"
            data-shortcut={getShortcutLabel('insertSubsection')}
          >
            <span className="sub-label">Sub</span><span className="sub-suffix">section</span>
          </button>
          <button type="button" aria-label="Auto-indent after H2" aria-pressed={!!autoIndent}
            data-tooltip="Auto-indent after H2. Shift+Tab removes one indent."
            onClick={() => editor.view.dispatch(editor.state.tr.setDocAttribute('autoIndentH2', !autoIndent))}
            className="inline-flex items-center gap-1 border-l border-slate-200 px-2 text-[11px] font-medium text-slate-600 hover:bg-slate-100 aria-pressed:bg-blue-100 aria-pressed:text-blue-900">
            <IndentIncrease size={14} /> <span className="action-label">H2 indent {autoIndent ? 'on' : 'off'}</span>
          </button>
        </div>

        <span className="ribbon-divider" aria-hidden="true" />
        <button aria-label="Insert Table"
          type="button"
          onClick={onInsertTable}
          data-tooltip="Insert Table"
          data-shortcut={getShortcutLabel('insertTable')}
          className="inline-flex items-center gap-1 px-1.5 py-1 rounded bg-white border border-slate-200 hover:border-blue-900/50 hover:bg-blue-50/40 text-xs font-medium text-slate-800 whitespace-nowrap"
        >
          <Table2 className="w-3.5 h-3.5 text-blue-900" />
          <span className="action-label"><span className="action-prefix">Insert </span>Table</span>
        </button>

        <button aria-label="Import Figure"
          type="button"
          onClick={onInsertFigure}
          data-tooltip="Import Figure"
          data-shortcut={getShortcutLabel('insertFigure')}
          className="inline-flex items-center gap-1 px-1.5 py-1 rounded bg-white border border-slate-200 hover:border-blue-900/50 hover:bg-blue-50/40 text-xs font-medium text-slate-800 whitespace-nowrap"
        >
          <ImagePlus className="w-3.5 h-3.5 text-blue-900" />
          <span className="action-label"><span className="action-prefix">Import </span>Figure</span>
        </button>

        <button aria-label="Insert Chart"
          type="button"
          onClick={onInsertChart}
          data-tooltip="Create a chart from spreadsheet data"
          className="inline-flex items-center gap-1 px-1.5 py-1 rounded bg-white border border-slate-200 hover:border-blue-900/50 hover:bg-blue-50/40 text-xs font-medium text-slate-800 whitespace-nowrap"
        >
          <ChartColumn className="w-3.5 h-3.5 text-blue-900" />
          <span className="action-label"><span className="action-prefix">Insert </span>Chart</span>
        </button>

        <button aria-label="Equation"
          type="button"
          onClick={onInsertEquation}
          data-tooltip="Insert Equation"
          data-shortcut={getShortcutLabel('insertEquation')}
          className="inline-flex items-center gap-1 px-1.5 py-1 rounded bg-white border border-slate-200 hover:border-blue-900/50 hover:bg-blue-50/40 text-xs font-medium text-slate-800 whitespace-nowrap"
        >
          <Sigma className="w-3.5 h-3.5 text-blue-900" />
          <span className="action-label">Equation</span>
        </button>

        <button aria-label="Paste LaTeX"
          type="button"
          onClick={onOpenLatexImport}
          data-tooltip="Paste Entire LaTeX / .tex File"
          data-shortcut={getShortcutLabel('pasteLatex')}
          className="inline-flex items-center gap-1 px-1.5 py-1 rounded bg-white border border-slate-200 hover:border-blue-900/50 hover:bg-blue-50/40 text-xs font-medium text-slate-800 whitespace-nowrap"
        >
          <FileCode2 className="w-3.5 h-3.5 text-blue-900" />
          <span className="action-label"><span className="action-prefix">Paste </span>LaTeX</span>
        </button>

        <span className="ribbon-divider" aria-hidden="true" />
        <CrossReferencePicker editor={editor} template={templateId} />
        <button aria-label="Insert Citation"
          type="button"
          onClick={onInsertCitation}
          data-tooltip="Insert Citation / References"
          data-shortcut={getShortcutLabel('insertCitation')}
          className="inline-flex items-center gap-1 px-1.5 py-1 rounded text-xs font-medium text-slate-800 whitespace-nowrap"
        >
          <Quote className="w-3.5 h-3.5" />
          <span className="action-label"><span className="action-prefix">Insert </span>Citation</span>
        </button>
        <span className="ribbon-divider" aria-hidden="true" />
        {editor&&<AssetLibrary editor={editor}/>}

      </ToolRow>
    </div>
  );
};
