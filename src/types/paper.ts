export type TemplateId = 'blank' | 'ieee' | 'imrad' | 'apa' | 'slr';

export type PaperSize = 'a4' | 'letter';

export type CitationStyle = 'ieee' | 'apa';

export type TableStylePreset =
  | 'booktabs'
  | 'full-grid'
  | 'striped'
  | 'minimal'
  | 'navy-bands'
  | 'teal-stub'
  | 'ledger'
  | 'heatmap'
  | 'grouped-ablation'
  | 'gap-matrix';

export type TableBorderStyle =
  | 'default'
  | 'booktabs'
  | 'all'
  | 'horizontal'
  | 'none';

export type TableHeaderShade = 'default' | 'none' | 'subtle' | 'accent';

export type CellAlignment = 'left' | 'center' | 'right' | 'justify';
export type CellAlignments = Record<string, CellAlignment>;
export type TableCellAlign = 'auto' | 'left' | 'center' | 'right';

export interface TableMergeRegion {
  row: number;
  col: number;
  rowSpan: number;
  colSpan: number;
}

export type FigureWidthMode = '50%' | '100%' | 'full';

export type ChartKind = 'bar' | 'horizontal' | 'stacked' | 'line' | 'area' | 'scatter' | 'pie' | 'doughnut';
export type ChartStyle = 'classic' | 'minimal' | 'outline' | 'gradient' | 'hatched' | 'midnight';

export interface ChartSpec {
  kind: ChartKind;
  style?: ChartStyle;
  data: string;
  xLabel: string;
  yLabel: string;
  palette: 'accessible' | 'journal' | 'contrast' | 'mono' | 'lagoon' | 'orchid' | 'clay';
  series: number; // Zero-based value column, or -1 for all series.
}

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
  rawText?: string;
}

export interface TableHeaderCell {
  text: string;
  colSpan?: number;
  rowSpan?: number;
}

export interface TableImage {
  section: 'header' | 'body';
  row: number;
  col: number;
  src: string;
  alt: string;
}

export interface TableSeparators {
  weights?: Record<string, number>;
  row: number[];
  col: number[];
}

export interface AcademicTableData {
  separators?: TableSeparators | null;
  cellContent?: import("../utils/cellContent").CellContent;
  cellAlignments?: CellAlignments;
  cellImages?: TableImage[];
  id: string;
  title: string;
  stylePreset: TableStylePreset;
  span: TableSpanMode;
  widthPercent?: number;
  columnWidths?: number[];
  headerRows: TableHeaderCell[][];
  rows: string[][];
  bodyMerges?: TableMergeRegion[];
  borderStyle?: TableBorderStyle;
  headerShade?: TableHeaderShade;
  stripedRows?: boolean;
  compact?: boolean;
  cellAlign?: TableCellAlign;
  highlightLastRow: boolean;
  footnote: string;
}

export type FigureCrop = {left:number;top:number;right:number;bottom:number};
export type FigureAdjustment = FigureCrop & {width:number;height:number;locked?:boolean};
export type PicturePlacement = {x:number;y:number;w:number;h:number};
export type FigurePanel = {
  id?:string;
  src:string; name:string; width:number; height:number;
  fit:'contain'|'cover'; zoom:number; x:number; y:number; rotation:number;
  placement?:PicturePlacement;
};
export type FigureGrid = {
  columns:number; ratio:number|'hug'; gap:number; labels:boolean; items:FigurePanel[];
  canvas?:{active:boolean;width:number;height:number};
};

export interface AcademicFigureData {
  id: string;
  src: string;
  caption: string;
  widthMode: FigureWidthMode;
  alt: string;
  panels?: FigureGrid|null;
  originalSrc?: string|null;
  adjustment?: FigureAdjustment|null;
  chart?: ChartSpec;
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
