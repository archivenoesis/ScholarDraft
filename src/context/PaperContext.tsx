import React, { createContext, useContext } from 'react';
import { CitationStyle, ReferenceItem, TemplateId } from '../types/paper';

export interface RefItemPageBreak {
  beforeIdx: number;
  spacerHeightPx: number;
}

export interface RefPaginationPlan {
  colBreakBeforeIndices: number[];
  pageBreaks: RefItemPageBreak[];
}

export interface PaperEditorContextValue {
  templateId: TemplateId;
  citationStyle: CitationStyle;
  references: ReferenceItem[];
  selectedBlockId: string | null;
  isViewMode: boolean;
  refPaginationBreaks: Record<number, RefPaginationPlan>;
  setSelectedBlockId: (id: string | null) => void;
  onEditFigure: (pos: number, attrs: Record<string, unknown>) => void;
  onEditTable: (pos: number, attrs: Record<string, unknown>) => void;
  onChartTable: (pos: number) => void;
  onEditEquation: (pos: number, latex: string, isInline: boolean) => void;
  onOpenReferences: (highlightRefId?: string) => void;
}

const PaperEditorContext = createContext<PaperEditorContextValue | null>(null);

export const PaperEditorProvider: React.FC<{
  value: PaperEditorContextValue;
  children: React.ReactNode;
}> = ({ value, children }) => {
  return (
    <PaperEditorContext.Provider value={value}>
      {children}
    </PaperEditorContext.Provider>
  );
};

export function usePaperEditorContext(): PaperEditorContextValue {
  const ctx = useContext(PaperEditorContext);
  if (!ctx) {
    return {
      templateId: 'ieee',
      citationStyle: 'ieee',
      references: [],
      selectedBlockId: null,
      isViewMode: false,
      refPaginationBreaks: {},
      setSelectedBlockId: () => {},
      onEditFigure: () => {},
      onEditTable: () => {},
      onChartTable: () => {},
      onEditEquation: () => {},
      onOpenReferences: () => {},
    };
  }
  return ctx;
}
