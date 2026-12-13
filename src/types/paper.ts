export type TemplateId = 'ieee' | 'imrad' | 'apa' | 'slr';

export type PaperSize = 'a4' | 'letter';

export type CitationStyle = 'ieee' | 'apa';

export type TableStylePreset =
  | 'booktabs'
  | 'gap-matrix'
  | 'grouped-ablation'
  | 'full-grid';

export type FigureWidthMode = '50%' | '100%' | 'full';

export type TableSpanMode = 'column' | 'full';

export interface AuthorEntry {
  id: string;
  name: string;
  superscript: string;
  affiliation: string;
  email: string;
  isCorresponding?: boolean;
}

export interface StructuredAbstract {
  background: string;
  methods: string;
  results: string;
  conclusion: string;
}

export interface PaperHeaderData {
  title: string;
  runningHead: string;
  authors: AuthorEntry[];
  correspondingNote: string;
  abstract: string;
  structuredAbstract: StructuredAbstract;
  keywords: string;
}

export interface ReferenceItem {
  id: string;
  authors: string; // e.g., "Zhang, Y., & Liu, H."
  year: string;
  title: string;
  venue: string;
  details: string; // volume, issue, pages, DOI
  type: 'journal' | 'conference' | 'book' | 'web';
}

export interface TableHeaderCell {
  text: string;
  colSpan?: number;
  rowSpan?: number;
}

export interface AcademicTableData {
  id: string;
  title: string;
  stylePreset: TableStylePreset;
  span: TableSpanMode;
  headerRows: TableHeaderCell[][];
  rows: string[][];
  highlightLastRow: boolean;
  footnote: string;
}

export interface AcademicFigureData {
  id: string;
  src: string;
  caption: string;
  widthMode: FigureWidthMode;
  alt: string;
}

export interface OutlineItem {
  id: string;
  level: number;
  text: string;
  pos: number;
}

export interface ReadinessCheckItem {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
  statusText: string;
}

export interface DocumentStats {
  pageCount: number;
  wordCount: number;
  abstractWordCount: number;
  figureCount: number;
  tableCount: number;
  equationCount: number;
  referenceCount: number;
}

export interface FilenameMeta {
  conferenceTrack: string;
  lastName: string;
  firstName: string;
  useAutoConvention: boolean;
  customTitle: string;
}

export interface PaperDocumentState {
  version: number;
  templateId: TemplateId;
  paperSize: PaperSize;
  citationStyle: CitationStyle;
  filenameMeta: FilenameMeta;
  editorJson: Record<string, unknown>;
  references: ReferenceItem[];
  lastSavedAt: string;
}
