import React, { useEffect, useRef, useState } from 'react';
import { Editor, EditorContent } from '@tiptap/react';
import { Upload } from 'lucide-react';
import { PaperSize, TemplateId } from '../types/paper';

interface PaperCanvasProps {
  editor: Editor | null;
  templateId: TemplateId;
  paperSize: PaperSize;
  zoom: number;
  isViewMode?: boolean;
  onPageCountChange: (pages: number) => void;
  onDropImageFile: (file: File) => void;
  onClearSelection: () => void;
  onClearBlockSelection?: () => void;
}

// 1mm = 3.7795275591px at 96dpi
const MM_TO_PX = 3.7795275591;

export const PaperCanvas: React.FC<PaperCanvasProps> = ({
  editor,
  templateId,
  paperSize,
  zoom,
  isViewMode = false,
  onPageCountChange,
  onDropImageFile,
  onClearSelection,
  onClearBlockSelection,
}) => {
  const sheetRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [sheetHeightPx, setSheetHeightPx] = useState(1123);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  const pageWidthMm = paperSize === 'a4' ? 210 : 215.9;
  const pageHeightMm = paperSize === 'a4' ? 297 : 279.4;
  const pageWidthPx = Math.round(pageWidthMm * MM_TO_PX);
  const pageHeightPx = Math.round(pageHeightMm * MM_TO_PX);

  // Authentic margins per academic template (aligned 1:1 with @page in index.css / App.tsx)
  const marginTopMm = templateId === 'ieee' ? 19 : templateId === 'slr' ? 22 : 25.4;
  const marginBottomMm = templateId === 'ieee' ? 25 : templateId === 'slr' ? 22 : 25.4;
  const marginHMm = templateId === 'ieee' ? 14.3 : templateId === 'slr' ? 22 : 25.4;
  const marginTop = `${marginTopMm}mm`;
  const marginBottom = `${marginBottomMm}mm`;
  const marginH = `${marginHMm}mm`;

  const pageCount = Math.max(1, Math.ceil((sheetHeightPx - 12) / pageHeightPx));

  useEffect(() => {
    onPageCountChange(pageCount);
  }, [pageCount, onPageCountChange]);

  useEffect(() => {
    const contentEl = contentRef.current;
    const sheetEl = sheetRef.current;
    if (!contentEl || !sheetEl) return;

    const verticalPadPx = (marginTopMm + marginBottomMm) * MM_TO_PX;

    const updateHeight = () => {
      if (!contentRef.current) return;
      const contentHeight = contentRef.current.scrollHeight;
      setSheetHeightPx(Math.max(pageHeightPx, Math.ceil(contentHeight + verticalPadPx)));
    };

    updateHeight();
    const ro = new ResizeObserver(updateHeight);
    ro.observe(contentEl);
    ro.observe(sheetEl);
    return () => ro.disconnect();
  }, [pageHeightPx, marginTopMm, marginBottomMm, templateId, paperSize]);

  const scale = zoom / 100;

  const handleDragOver = (e: React.DragEvent) => {
    if (e.dataTransfer.types.includes('Files')) {
      e.preventDefault();
      setIsDraggingFile(true);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    setIsDraggingFile(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      e.preventDefault();
      onDropImageFile(file);
    }
  };

  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLElement>) => {
    if (isViewMode) return;
    const target = e.target as HTMLElement | null;
    if (!sheetRef.current || !sheetRef.current.contains(target)) {
      onClearSelection();
      return;
    }
    // Clicking inside body prose or paper sheet padding should dismiss floating block toolbars
    // without wiping active text highlights or stealing drag-selection focus.
    if (!target?.closest('[data-node-view-wrapper]')) {
      onClearBlockSelection?.();
    }
  };

  return (
    <main
      onMouseDown={handleCanvasMouseDown}
      onDragOver={isViewMode ? undefined : handleDragOver}
      onDragLeave={isViewMode ? undefined : () => setIsDraggingFile(false)}
      onDrop={isViewMode ? undefined : handleDrop}
      className={`print-reset-layout flex-1 min-w-0 overflow-auto relative flex justify-center px-4 xl:px-8 ${
        isViewMode ? 'bg-[#cfd7e3] pt-16 pb-10' : 'bg-[#e6ebf2] py-6'
      }`}
    >
      {/* Drag-and-drop overlay */}
      {isDraggingFile && (
        <div className="no-print fixed inset-0 z-40 pointer-events-none flex items-center justify-center bg-blue-950/20 backdrop-blur-[1px]">
          <div className="bg-white border-2 border-dashed border-blue-900 rounded-lg px-8 py-6 shadow-xl flex flex-col items-center gap-2 text-blue-950">
            <Upload className="w-8 h-8 text-blue-900" />
            <div className="text-sm font-semibold">
              Drop image to import as numbered Academic Figure
            </div>
          </div>
        </div>
      )}

      {/* Zoom outer sizing box */}
      <div
        className="paper-zoom-wrapper relative shrink-0 transition-transform duration-100 ease-out"
        style={{
          width: `${Math.round(pageWidthPx * scale)}px`,
          height: `${Math.round(Math.max(pageCount * pageHeightPx, sheetHeightPx) * scale)}px`,
        }}
      >
        <div
          ref={sheetRef}
          onClick={(e) => {
            if (isViewMode || !editor || editor.isDestroyed) return;
            const sel = window.getSelection();
            if (e.target === sheetRef.current && (!sel || sel.isCollapsed)) {
              editor.commands.focus('end');
            }
          }}
          className={`paper-sheet paper-template-${templateId} ${
            isViewMode ? 'paper-view-mode' : ''
          } origin-top-left`}
          style={{
            width: `${pageWidthMm}mm`,
            minHeight: `${pageCount * pageHeightMm}mm`,
            padding: `${marginTop} ${marginH} ${marginBottom} ${marginH}`,
            transform: `scale(${scale})`,
          }}
        >
          {/* Subtle Page Margin Corner Guides */}
          {!isViewMode && (
            <div
              aria-hidden="true"
              className="paper-margin-guide pointer-events-none absolute inset-0"
            >
              <div
                className="absolute border-r border-b border-slate-300/75 w-3 h-3"
                style={{
                  top: marginTop,
                  left: marginH,
                  transform: 'translate(-100%, -100%)',
                }}
              />
              <div
                className="absolute border-l border-b border-slate-300/75 w-3 h-3"
                style={{
                  top: marginTop,
                  right: marginH,
                  transform: 'translate(100%, -100%)',
                }}
              />
            </div>
          )}

          {/* Page Break Visual Dividers */}
          {Array.from({ length: pageCount - 1 }, (_, i) => {
            const topMm = (i + 1) * pageHeightMm;
            return (
              <div
                key={i}
                aria-hidden="true"
                className="paper-page-guide pointer-events-none absolute left-0 right-0 z-10 flex items-center"
                style={{ top: `${topMm}mm`, transform: 'translateY(-50%)' }}
              >
                <div className="w-full border-t border-dashed border-slate-300" />
                <span className="absolute right-3 bg-slate-100 border border-slate-200 text-[10px] font-mono-tabular text-slate-500 px-2 py-0.5 rounded">
                  Page {i + 2}
                </span>
              </div>
            );
          })}

          {/* Non-APA Subtle Page 1 Badge */}
          {!isViewMode && templateId !== 'apa' && (
            <div
              aria-hidden="true"
              className="paper-page-guide pointer-events-none absolute top-2 right-4 text-[10px] font-mono-tabular text-slate-400"
            >
              {paperSize.toUpperCase()} · Page 1
            </div>
          )}

          {/* TipTap WYSIWYG Document Content */}
          <div ref={contentRef}>
            <EditorContent editor={editor} />
          </div>
        </div>
      </div>
    </main>
  );
};
