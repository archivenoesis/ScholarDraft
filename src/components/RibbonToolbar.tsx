import React from 'react';
import { Editor } from '@tiptap/react';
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
  ImagePlus,
  Table2,
  Sigma,
  Quote,
} from 'lucide-react';
import { TemplateId } from '../types/paper';
import { toRoman } from '../utils/academicHelpers';

interface RibbonToolbarProps {
  editor: Editor | null;
  templateId: TemplateId;
  onInsertFigure: () => void;
  onInsertTable: () => void;
  onInsertEquation: () => void;
  onInsertCitation: () => void;
}

const FONT_FAMILIES = [
  { label: 'Times New Roman', value: '"Times New Roman", "Source Serif 4", Georgia, serif' },
  { label: 'Georgia', value: 'Georgia, "Source Serif 4", serif' },
  { label: 'Arial', value: 'Arial, "DM Sans", sans-serif' },
];

const FONT_SIZES = ['8pt', '9pt', '10pt', '11pt', '12pt', '14pt', '16pt', '18pt'];

export const RibbonToolbar: React.FC<RibbonToolbarProps> = ({
  editor,
  templateId,
  onInsertFigure,
  onInsertTable,
  onInsertEquation,
  onInsertCitation,
}) => {
  if (!editor) return null;

  const currentFontFamily =
    (editor.getAttributes('textStyle').fontFamily as string) ||
    FONT_FAMILIES[0].value;
  const currentFontSize =
    (editor.getAttributes('textStyle').fontSize as string) ||
    (templateId === 'ieee' ? '10pt' : templateId === 'apa' ? '12pt' : '11pt');

  const handleInsertSectionHeading = (subLevel: boolean) => {
    // Count existing level-2 headings (excluding REFERENCES) to compute auto number
    let h2Count = 0;
    let h3Count = 0;
    editor.state.doc.descendants((node) => {
      if (node.type.name === 'heading') {
        const txt = node.textContent.trim().toUpperCase();
        if (txt === 'REFERENCES' || txt === 'ACKNOWLEDGMENT') return;
        if (node.attrs.level <= 2) {
          h2Count += 1;
          h3Count = 0;
        } else {
          h3Count += 1;
        }
      }
    });

    let prefix = '';
    if (templateId === 'ieee') {
      prefix = subLevel
        ? `${String.fromCharCode(65 + h3Count)}. `
        : `${toRoman(h2Count + 1)}. `;
    } else if (templateId === 'imrad' || templateId === 'slr') {
      prefix = subLevel
        ? `${Math.max(1, h2Count)}.${h3Count + 1} `
        : `${h2Count + 1}. `;
    }

    const defaultLabel = subLevel
      ? `${prefix}Subsection Heading`
      : templateId === 'ieee'
        ? `${prefix}NEW SECTION`
        : `${prefix}New Section`;

    editor
      .chain()
      .focus()
      .insertContent({
        type: 'heading',
        attrs: { level: subLevel ? 3 : 2 },
        content: [{ type: 'text', text: defaultLabel }],
      })
      .run();
  };

  const btnBase =
    'p-1.5 rounded text-slate-700 hover:bg-slate-200/75 hover:text-slate-950 transition-colors disabled:opacity-35';
  const btnActive = 'bg-blue-900/10 text-blue-950 ring-1 ring-blue-900/30';

  return (
    <div className="no-print bg-slate-50 border-b border-slate-200 px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 shrink-0 select-none z-20">
      {/* Left: Text Formatting Controls */}
      <div className="flex flex-wrap items-center gap-1">
        {/* Undo / Redo */}
        <div className="flex items-center gap-0.5 pr-1.5 border-r border-slate-200">
          <button
            type="button"
            onClick={() => editor.chain().focus().undo().run()}
            disabled={!editor.can().undo()}
            className={btnBase}
            title="Undo (Ctrl+Z)"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().redo().run()}
            disabled={!editor.can().redo()}
            className={btnBase}
            title="Redo (Ctrl+Y)"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Font Family & Size */}
        <div className="flex items-center gap-1 px-1.5 border-r border-slate-200">
          <select
            value={currentFontFamily}
            onChange={(e) =>
              editor.chain().focus().setFontFamily(e.target.value).run()
            }
            className="h-7 px-2 text-xs bg-white border border-slate-200 rounded text-slate-800 outline-none focus:border-blue-900"
            title="Font Family"
          >
            {FONT_FAMILIES.map((f) => (
              <option key={f.label} value={f.value}>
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
            title="Font Size (8pt – 18pt)"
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
            title="Bold"
          >
            <Bold className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleItalic().run()}
            className={`${btnBase} ${editor.isActive('italic') ? btnActive : ''}`}
            title="Italic"
          >
            <Italic className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleUnderline().run()}
            className={`${btnBase} ${editor.isActive('underline') ? btnActive : ''}`}
            title="Underline"
          >
            <Underline className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleSuperscript().run()}
            className={`${btnBase} ${editor.isActive('superscript') ? btnActive : ''}`}
            title="Superscript (x²)"
          >
            <Superscript className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleSubscript().run()}
            className={`${btnBase} ${editor.isActive('subscript') ? btnActive : ''}`}
            title="Subscript (x₂)"
          >
            <Subscript className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Alignment */}
        <div className="flex items-center gap-0.5 px-1.5 border-r border-slate-200">
          <button
            type="button"
            onClick={() => editor.chain().focus().setTextAlign('left').run()}
            className={`${btnBase} ${
              editor.isActive({ textAlign: 'left' }) ? btnActive : ''
            }`}
            title="Align Left"
          >
            <AlignLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().setTextAlign('center').run()}
            className={`${btnBase} ${
              editor.isActive({ textAlign: 'center' }) ? btnActive : ''
            }`}
            title="Align Center"
          >
            <AlignCenter className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().setTextAlign('right').run()}
            className={`${btnBase} ${
              editor.isActive({ textAlign: 'right' }) ? btnActive : ''
            }`}
            title="Align Right"
          >
            <AlignRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().setTextAlign('justify').run()}
            className={`${btnBase} ${
              editor.isActive({ textAlign: 'justify' }) ? btnActive : ''
            }`}
            title="Justify"
          >
            <AlignJustify className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Lists */}
        <div className="flex items-center gap-0.5 pl-1">
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleBulletList().run()}
            className={`${btnBase} ${editor.isActive('bulletList') ? btnActive : ''}`}
            title="Bullet List"
          >
            <List className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleOrderedList().run()}
            className={`${btnBase} ${editor.isActive('orderedList') ? btnActive : ''}`}
            title="Numbered List"
          >
            <ListOrdered className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Right: Academic Insert Tools */}
      <div className="flex flex-wrap items-center gap-1.5">
        <div className="inline-flex rounded border border-slate-200 bg-white overflow-hidden">
          <button
            type="button"
            onClick={() => handleInsertSectionHeading(false)}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-100 whitespace-nowrap"
            title="Insert auto-numbered primary Section Heading"
          >
            <Heading2 className="w-3.5 h-3.5 text-blue-900" />
            <span>Section</span>
          </button>
          <button
            type="button"
            onClick={() => handleInsertSectionHeading(true)}
            className="px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 border-l border-slate-200 whitespace-nowrap"
            title="Insert Subsection Heading"
          >
            + Sub
          </button>
        </div>

        <button
          type="button"
          onClick={onInsertFigure}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-white border border-slate-200 hover:border-blue-900/50 hover:bg-blue-50/40 text-xs font-medium text-slate-800 whitespace-nowrap"
        >
          <ImagePlus className="w-3.5 h-3.5 text-blue-900" />
          <span>Import Figure</span>
        </button>

        <button
          type="button"
          onClick={onInsertTable}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-white border border-slate-200 hover:border-blue-900/50 hover:bg-blue-50/40 text-xs font-medium text-slate-800 whitespace-nowrap"
        >
          <Table2 className="w-3.5 h-3.5 text-blue-900" />
          <span>Insert Table</span>
        </button>

        <button
          type="button"
          onClick={onInsertEquation}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-white border border-slate-200 hover:border-blue-900/50 hover:bg-blue-50/40 text-xs font-medium text-slate-800 whitespace-nowrap"
        >
          <Sigma className="w-3.5 h-3.5 text-blue-900" />
          <span>Equation</span>
        </button>

        <button
          type="button"
          onClick={onInsertCitation}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-blue-900 hover:bg-blue-800 text-xs font-medium text-white whitespace-nowrap shadow-2xs"
        >
          <Quote className="w-3.5 h-3.5" />
          <span>Insert Citation</span>
        </button>
      </div>
    </div>
  );
};
