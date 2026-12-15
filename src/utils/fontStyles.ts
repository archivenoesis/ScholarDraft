import { Fragment, Slice } from '@tiptap/pm/model';

export const FONT_FAMILIES = [
  { label: 'Times New Roman', value: '"Times New Roman", "Source Serif 4", Georgia, serif' },
  { label: 'Georgia', value: 'Georgia, "Source Serif 4", serif' },
  { label: 'Cambria', value: 'Cambria, "STIX Two Text", serif' },
  { label: 'Constantia', value: 'Constantia, Georgia, serif' },
  { label: 'EB Garamond', value: '"EB Garamond", Garamond, serif' },
  { label: 'Libre Baskerville', value: '"Libre Baskerville", Baskerville, serif' },
  { label: 'Palatino Linotype', value: '"Palatino Linotype", Palatino, "Book Antiqua", serif' },
  { label: 'STIX Two Text', value: '"STIX Two Text", "Times New Roman", serif' },
  { label: 'Source Serif 4', value: '"Source Serif 4", Georgia, serif' },
  { label: 'Arial', value: 'Arial, "DM Sans", sans-serif' },
  { label: 'Calibri', value: 'Calibri, Carlito, Arial, sans-serif' },
  { label: 'Helvetica', value: 'Helvetica, Arial, sans-serif' },
];

export const FONT_SIZES = ['8pt', '9pt', '10pt', '10.5pt', '11pt', '11.5pt', '12pt', '14pt', '16pt', '18pt'];

function supportedFamily(value: unknown) {
  const name = String(value ?? '').split(',')[0].trim().replace(/^["']|["']$/g, '').toLowerCase();
  return FONT_FAMILIES.find(font => font.label.toLowerCase() === name)?.value ?? null;
}

function supportedSize(value: unknown) {
  const match = /^(\d+(?:\.\d+)?)(pt|px)$/i.exec(String(value ?? '').trim());
  if (!match) return null;
  const points = Number(match[1]) * (match[2].toLowerCase() === 'px' ? 0.75 : 1);
  // Browsers round computed clipboard sizes, e.g. 10pt becomes 13.3333px.
  return FONT_SIZES.find(size => Math.abs(parseFloat(size) - points) < 0.01) ?? null;
}

// Apply the same rules to rich clipboard content and older saved drafts.
// A missing attribute inherits the enclosing paragraph or heading style.
export function normalizeFonts(content: Fragment): Fragment {
  const nodes = [];
  for (let i = 0; i < content.childCount; i++) {
    let node = content.child(i);
    if (node.content.size) node = node.copy(normalizeFonts(node.content));
    const style = node.marks.find(mark => mark.type.name === 'textStyle');
    if (style) {
      const fontFamily = supportedFamily(style.attrs.fontFamily);
      const fontSize = supportedSize(style.attrs.fontSize);
      const marks = style.removeFromSet(node.marks);
      node = node.mark(fontFamily || fontSize
        ? style.type.create({ ...style.attrs, fontFamily, fontSize }).addToSet(marks)
        : marks);
    }
    nodes.push(node);
  }
  return Fragment.fromArray(nodes);
}

export function normalizePastedFonts(slice: Slice) {
  return new Slice(normalizeFonts(slice.content), slice.openStart, slice.openEnd);
}
