import { pageSettings, pageParts, positions, type PageLine } from '../extensions/PageHeaderFooter';
import { defaultWidth, maxHeight } from './figures';
import katex from 'katex';
import {Math as WordMath, MathFraction, MathRadical, MathRun, MathSubScript, MathSuperScript, MathSubSuperScript, type MathComponent} from 'docx';
import { cellNodes } from './cellContent';
import { tableSeparators } from './tableSeparators';
import {algorithmLines} from '../extensions/Algorithm';
import { bulletStyles } from '../extensions/ListNumbering';
import { assetLabel, exportContent } from './crossReferences';
import {
  FootnoteReferenceRun, PageBreak, AlignmentType, Header, Footer, PageNumber, Tab, TabStopType,
  BorderStyle,
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  Paragraph,
  SectionType,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import {
  AcademicTableData,
  CitationStyle,
  PaperDocumentState,
  PaperHeaderData,
  ReferenceItem,
  TemplateId,
} from '../types/paper';
import {
  formatAcademicFilename,
  formatInlineCitation,
  formatReferenceEntry,
  sanitizeFilenameForDownload,
  toRoman,
} from './academicHelpers';
import { getDesktopBridge } from './desktopBridge';
import {
  buildBodyGridMap,
  buildHeaderGrid,
  columnWidths,
  tableWidth,
  getHeaderColCount,
  isNumericCellValue,
  resolveTableVisual,
  tableCellFormat,
} from './tableHelpers';

function resolveDocxAlignment(
  textAlign: unknown,
  fallback: (typeof AlignmentType)[keyof typeof AlignmentType]
) {
  if (textAlign === 'center') return AlignmentType.CENTER;
  if (textAlign === 'right') return AlignmentType.RIGHT;
  if (textAlign === 'justify') return AlignmentType.JUSTIFIED;
  if (textAlign === 'left') return AlignmentType.LEFT;
  return fallback;
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function dataUrlToPngBytes(
  dataUrl: string,
  maxPixels: number
): Promise<{ bytes: Uint8Array; width: number; height: number } | null> {
  if (!dataUrl) return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const targetW = Math.min(maxPixels, img.naturalWidth || 600);
      const ratio = (img.naturalHeight || 400) / (img.naturalWidth || 600);
      const targetH = Math.round(targetW * ratio);
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(null);
        return;
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.drawImage(img, 0, 0, targetW, targetH);
      canvas.toBlob((blob) => {
        if (!blob) {
          resolve(null);
          return;
        }
        blob.arrayBuffer().then((buf) => {
          resolve({
            bytes: new Uint8Array(buf),
            width: targetW,
            height: targetH,
          });
        });
      }, 'image/png');
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

// Keep common cell equations editable in Word. For unsupported MathML
// constructs retain the original LaTeX rather than flattening the expression.
function cellEquation(latex:string) {
  function parts(el:Element):MathComponent[] {
    const children=Array.from(el.children);
    const at=(index:number)=>parts(children[index]);
    switch(el.localName){
      case 'mrow': case 'mstyle': return children.flatMap(parts);
      case 'mi': case 'mn': case 'mo': case 'mtext': return [new MathRun(el.textContent??'')];
      case 'mspace': return [new MathRun(' ')];
      case 'mfrac': return [new MathFraction({numerator:at(0),denominator:at(1)})];
      case 'msqrt': return [new MathRadical({children:children.flatMap(parts)})];
      case 'mroot': return [new MathRadical({children:at(0),degree:at(1)})];
      case 'msub': return [new MathSubScript({children:at(0),subScript:at(1)})];
      case 'msup': return [new MathSuperScript({children:at(0),superScript:at(1)})];
      case 'msubsup': return [new MathSubSuperScript({children:at(0),subScript:at(1),superScript:at(2)})];
      default: throw new Error('Unsupported MathML element');
    }
  }
  try {
    const markup=katex.renderToString(latex,{output:'mathml'});
    const expression=new DOMParser().parseFromString(markup,'text/html').querySelector('semantics')?.firstElementChild;
    if(expression)return new WordMath({children:parts(expression)});
  } catch { /* Preserve source on invalid or unsupported input. */ }
}

function wordFont(node: Record<string, unknown>, defaultFont: string, defaultSize: number) {
  const mark = Array.isArray(node.marks) && node.marks.find(m => m.type === 'textStyle');
  const family = String(mark?.attrs?.fontFamily || '').split(',')[0].trim().replace(/^["']|["']$/g, '');
  const points = /^(\d+(?:\.\d+)?)pt$/.exec(mark?.attrs?.fontSize || '');
  return {
    font: family || defaultFont,
    size: points ? Math.round(Number(points[1]) * 2) : defaultSize,
  };
}

function convertInlineNodesToRuns(
  nodes: Array<Record<string, unknown>>,
  references: ReferenceItem[],
  citationStyle: CitationStyle,
  fontName: string,
  fontSizeHalfPt: number,
  defaults = {bold:false,color:"000000"}
): TextRun[] {
  const runs: TextRun[] = [];
  for (const child of nodes) {
    const type = String(child.type || '');
    if(type==='paperNote'){
      runs.push(new FootnoteReferenceRun(Number((child.attrs as any).number)));
    }else if (type === 'text') {
      const text = String(child.text || '');
      const marks = Array.isArray(child.marks)
        ? (child.marks as Array<Record<string, unknown>>)
        : [];
      const bold = defaults.bold || marks.some((m) => m.type === 'bold');
      const italics = marks.some((m) => m.type === 'italic');
      const underline = marks.some((m) => m.type === 'underline');
      const sup = marks.some((m) => m.type === 'superscript');
      const sub = marks.some((m) => m.type === 'subscript');
      const isCode = marks.some((m) => m.type === 'code');

      runs.push(
        new TextRun({
          text,
          bold,
          italics,
          underline: underline ? {} : undefined,
          superScript: sup,
          subScript: sub,
          ...(isCode ? { font: 'Courier New', size: Math.max(16, fontSizeHalfPt - 2) }
            : wordFont(child, fontName, fontSizeHalfPt)),
          color: defaults.color,
        })
      );
    } else if (type === 'citationNode') {
      const attrs = (child.attrs || {}) as Record<string, unknown>;
      const refIds = (attrs.refIds || []) as string[];
      const label = formatInlineCitation(refIds, references, citationStyle);
      runs.push(
        new TextRun({
          text: label,
          font: fontName,
          size: fontSizeHalfPt,
          color: defaults.color,
        })
      );
    } else if (type === 'inlineEquation') {
      const attrs = (child.attrs || {}) as Record<string, unknown>;
      const latex = String(attrs.latex || '');
      runs.push(
        new TextRun({
          text: latex,
          italics: true,
          font: fontName,
          size: fontSizeHalfPt,
          color: defaults.color,
        })
      );
    } else if (type === 'hardBreak') {
      runs.push(new TextRun({ break: 1 }));
    }
  }
  return runs;
}

function listStart(attrs: unknown): number {
  const value=(attrs as {start?:number} | undefined)?.start;
  return typeof value==='number' && Number.isSafeInteger(value) ? value : 1;
}

function orderedMarker(n:number, style?:string):string {
  if(style==='paren')return n+')';
  if(style==='dot-paren')return n+'.)';
  if(style==='round')return '('+n+')';
  if(style==='square')return '['+n+']';
  if((style==='roman'||style==='upper-roman') && n>0 && n<=3999){
    const roman=toRoman(n);
    return (style==='roman'?roman.toLowerCase():roman)+'.';
  }
  if((style==='alpha'||style==='upper-alpha') && n>0){
    let letters='';
    for(let i=n;i>0;i=Math.floor((i-1)/26)){
      letters=String.fromCharCode(65+(i-1)%26)+letters;
    }
    return style==='alpha'?letters.toLowerCase()+')':letters+'.';
  }
  return n+'.';
}

export async function buildDocxBlob(
  docState: PaperDocumentState
): Promise<{ blob: Blob; fileName: string }> {
  const { templateId, citationStyle, references, editorJson, filenameMeta } = docState;
  const content = Array.isArray(editorJson?.content)
    ? exportContent(editorJson.content, templateId)
    : [];

  const isIEEE = templateId === 'ieee';
  const isAPA = templateId === 'apa';
  const fontName = templateId === 'slr' ? 'Georgia' : 'Times New Roman';
  const bodySizeHalfPt = { ieee: 20, imrad: 23, slr: 21, apa: 24, blank: 22 }[templateId];
  const hasAbstractBlock = content.some((n) => n.type === 'abstractBlock');

  const margins=pageSettings(editorJson.attrs);
  const headerParagraphs: Paragraph[] = [];
  const bodyChildren: Array<Paragraph | Table> = [];
  const fullSpan=new Set<Paragraph|Table>();
  const width=docState.paperSize==='letter'?12240:11906;
  const height=docState.paperSize==='letter'?15840:16838;
  const inset=isIEEE?936:1440;
  const lineWidth=width-2*inset;

  let figureCounter = 0;
  let tableCounter = 0;
  let algorithmCounter = 0;
  let equationCounter = 0;

  for (let nodeIdx = 0; nodeIdx < content.length; nodeIdx += 1) {
    const node = content[nodeIdx];
    const prevType = nodeIdx > 0 ? String(content[nodeIdx - 1]?.type || '') : '';
    const type = String(node.type || '');
    const attrs = (node.attrs || {}) as Record<string, unknown>;

    if (type === 'paperHeader') {
      const data = attrs.data as PaperHeaderData | undefined;
      if (!data) continue;

      if (isAPA && !margins && data.runningHead) {
        headerParagraphs.push(
          new Paragraph({
            alignment: AlignmentType.LEFT,
            spacing: { after: 200 },
            children: [
              new TextRun({
                text: `Running head: ${data.runningHead.toUpperCase()}`,
                font: fontName,
                size: 20,
                color: '000000',
              }),
            ],
          })
        );
      }

      headerParagraphs.push(
        new Paragraph({
          alignment: isIEEE || isAPA ? AlignmentType.CENTER : AlignmentType.LEFT,
          spacing: { after: 180 },
          children: [
            new TextRun({
              text: data.title || 'Untitled Paper',
              bold: !isIEEE,
              font: fontName,
              size: isIEEE ? 48 : 32,
              color: '000000',
            }),
          ],
        })
      );

      // Authors
      headerParagraphs.push(
        new Paragraph({
          alignment: isIEEE || isAPA ? AlignmentType.CENTER : AlignmentType.LEFT,
          spacing: { after: 80 },
          children: data.authors.flatMap((a, idx) => [
            new TextRun({
              text: a.name,
              font: fontName,
              size: 22,
              color: '000000',
            }),
            new TextRun({
              text: a.superscript || '',
              superScript: true,
              font: fontName,
              size: 16,
              color: '000000',
            }),
            ...(idx < data.authors.length - 1
              ? [new TextRun({ text: ', ', font: fontName, size: 22, color: '000000' })]
              : []),
          ]),
        })
      );

      // Affiliations
      const uniqueAffs = Array.from(
        new Set(data.authors.map((a) => a.affiliation.trim()).filter(Boolean))
      );
      for (const aff of uniqueAffs) {
        headerParagraphs.push(
          new Paragraph({
            alignment: isIEEE || isAPA ? AlignmentType.CENTER : AlignmentType.LEFT,
            spacing: { after: 40 },
            children: [
              new TextRun({
                text: aff,
                italics: true,
                font: fontName,
                size: 18,
                color: '000000',
              }),
            ],
          })
        );
      }

      // Emails
      if (!isAPA) {
        const emails = data.authors.map((a) => a.email.trim()).filter(Boolean);
        if (emails.length > 0) {
          headerParagraphs.push(
            new Paragraph({
              alignment: isIEEE ? AlignmentType.CENTER : AlignmentType.LEFT,
              spacing: { after: 60 },
              children: [
                new TextRun({
                  text: emails.join(', '),
                  font: 'Courier New',
                  size: 18,
                  color: '000000',
                }),
              ],
            })
          );
        }
      }

      if (data.correspondingNote) {
        headerParagraphs.push(
          new Paragraph({
            alignment: isIEEE || isAPA ? AlignmentType.CENTER : AlignmentType.LEFT,
            spacing: { after: 180 },
            children: [
              new TextRun({
                text: data.correspondingNote,
                font: fontName,
                size: 16,
                color: '000000',
              }),
            ],
          })
        );
      }

      // Legacy fallback: only emit abstract/keywords from paperHeader if no abstractBlock node exists
      if (!hasAbstractBlock) {
        if (templateId === 'imrad') {
          const sa = data.structuredAbstract;
          headerParagraphs.push(
            new Paragraph({
              spacing: { before: 120, after: 80 },
              children: [
                new TextRun({
                  text: 'STRUCTURED ABSTRACT',
                  bold: true,
                  font: fontName,
                  size: 20,
                  color: '000000',
                }),
              ],
            })
          );
          (
            [
              ['Background: ', sa.background],
              ['Methods: ', sa.methods],
              ['Results: ', sa.results],
              ['Conclusion: ', sa.conclusion],
            ] as const
          ).forEach(([label, val]) => {
            if (val) {
              headerParagraphs.push(
                new Paragraph({
                  alignment: AlignmentType.JUSTIFIED,
                  spacing: { after: 80 },
                  children: [
                    new TextRun({ text: label, bold: true, italics: true, font: fontName, size: 20, color: '000000' }),
                    new TextRun({ text: val, font: fontName, size: 20, color: '000000' }),
                  ],
                })
              );
            }
          });
        } else if (data.abstract) {
          headerParagraphs.push(
            new Paragraph({
              alignment: isAPA ? AlignmentType.LEFT : AlignmentType.JUSTIFIED,
              spacing: { before: 100, after: 100 },
              children: [
                new TextRun({
                  text: isAPA ? 'Abstract: ' : 'Abstract—',
                  bold: true,
                  italics: true,
                  font: fontName,
                  size: 18,
                  color: '000000',
                }),
                new TextRun({
                  text: data.abstract,
                  font: fontName,
                  size: 18,
                  color: '000000',
                }),
              ],
            })
          );
        }

        if (data.keywords) {
          headerParagraphs.push(
            new Paragraph({
              spacing: { after: 220 },
              children: [
                new TextRun({
                  text: isIEEE ? 'Keywords—' : 'Keywords: ',
                  bold: true,
                  italics: true,
                  font: fontName,
                  size: 18,
                  color: '000000',
                }),
                new TextRun({
                  text: data.keywords,
                  italics: true,
                  font: fontName,
                  size: 18,
                  color: '000000',
                }),
              ],
            })
          );
        }
      }
    } else if (type === 'abstractBlock') {
      const data = attrs.data as Partial<PaperHeaderData> | undefined;
      if (!data) continue;
      const targetList = isIEEE ? bodyChildren : headerParagraphs;
      if (templateId === 'imrad' && data.structuredAbstract) {
        const sa = data.structuredAbstract;
        targetList.push(
          new Paragraph({
            spacing: { before: 120, after: 80 },
            children: [
              new TextRun({
                text: 'STRUCTURED ABSTRACT',
                bold: true,
                font: fontName,
                size: 20,
                color: '000000',
              }),
            ],
          })
        );
        (
          [
            ['Background: ', sa.background],
            ['Methods: ', sa.methods],
            ['Results: ', sa.results],
            ['Conclusion: ', sa.conclusion],
          ] as const
        ).forEach(([label, val]) => {
          if (val) {
            targetList.push(
              new Paragraph({
                alignment: AlignmentType.JUSTIFIED,
                spacing: { after: 80 },
                children: [
                  new TextRun({ text: label, bold: true, italics: true, font: fontName, size: 20, color: '000000' }),
                  new TextRun({ text: val, font: fontName, size: 20, color: '000000' }),
                ],
              })
            );
          }
        });
      } else if (data.abstract) {
        targetList.push(
          new Paragraph({
            alignment: isAPA ? AlignmentType.LEFT : AlignmentType.JUSTIFIED,
            spacing: { before: 60, after: 100 },
            indent: isIEEE ? { firstLine: 240 } : undefined,
            children: [
              new TextRun({
                text: isAPA ? 'Abstract: ' : 'Abstract—',
                bold: true,
                italics: true,
                font: fontName,
                size: 18,
                color: '000000',
              }),
              new TextRun({
                text: data.abstract,
                bold: isIEEE,
                font: fontName,
                size: 18,
                color: '000000',
              }),
            ],
          })
        );
      }
      if (data.keywords) {
        targetList.push(
          new Paragraph({
            spacing: { after: 160 },
            indent: isIEEE ? { firstLine: 240 } : undefined,
            children: [
              new TextRun({
                text: isIEEE ? 'Keywords—' : 'Keywords: ',
                bold: true,
                italics: true,
                font: fontName,
                size: 18,
                color: '000000',
              }),
              new TextRun({
                text: data.keywords,
                italics: true,
                font: fontName,
                size: 18,
                color: '000000',
              }),
            ],
          })
        );
      }
    } else if(type==='manualBreak'){
      bodyChildren.push(new Paragraph({children:[new PageBreak()]}));
    } else if (type === 'heading') {
      const level = Number(attrs.level || 2);
      const childrenNodes = Array.isArray(node.content)
        ? (node.content as Array<Record<string, unknown>>)
        : [];
      const headingLevel =
        level === 1
          ? HeadingLevel.HEADING_1
          : level === 2
            ? HeadingLevel.HEADING_2
            : level===4 ? HeadingLevel.HEADING_4 : HeadingLevel.HEADING_3;
      const defaultHeadingAlign =
        (isIEEE || isAPA) && level <= 2
          ? AlignmentType.CENTER
          : AlignmentType.LEFT;
      bodyChildren.push(
        new Paragraph({
          heading: headingLevel,
          keepNext: true,
          alignment: resolveDocxAlignment(attrs.textAlign, defaultHeadingAlign),
          spacing: { before: level === 1 ? 80 : 200, after: 80 },
          children: childrenNodes.map(child => {
            if(child.type==='paperNote')return new FootnoteReferenceRun(Number((child.attrs as any).number));
            const text = String(child.text || (child.attrs as Record<string, unknown>)?.latex || '');
            return new TextRun({
              text: isIEEE && level <= 2 ? text.toUpperCase() : text,
              bold: !isIEEE,
              smallCaps: isIEEE && level <= 2,
              italics: isIEEE && level === 3,
              ...wordFont(child, fontName, level === 1 ? 32 : isIEEE ? 20 : 24),
              color: '000000',
            });
          }),
        })
      );
    } else if (type === 'paragraph') {
      const childrenNodes = Array.isArray(node.content)
        ? (node.content as Array<Record<string, unknown>>)
        : [];
      const runs = convertInlineNodesToRuns(
        childrenNodes,
        references,
        citationStyle,
        fontName,
        bodySizeHalfPt
      );
      const afterH2 = prevType === 'heading' &&
        (content[nodeIdx - 1].attrs as { level?: number })?.level === 2;
      const autoIndent = (editorJson.attrs as { autoIndentH2?: boolean })?.autoIndentH2 !== false;
      const defaultIndent = afterH2 ? autoIndent : isAPA || (isIEEE && prevType !== 'heading');
      const indentLevel = Number(attrs.firstLineIndent ?? (defaultIndent ? 1 : 0));
      const isBlank = templateId === 'blank';
      const defaultParagraphAlign =
        isAPA || isBlank ? AlignmentType.LEFT : AlignmentType.JUSTIFIED;
      bodyChildren.push(
        new Paragraph({
          alignment: resolveDocxAlignment(
            attrs.textAlign,
            defaultParagraphAlign
          ),
          spacing: {
            after: isAPA ? 0 : 100,
            line: isAPA ? 480 : 276,
          },
          indent: indentLevel > 0 ? { firstLine: (isIEEE ? 200 : 720) * indentLevel } : undefined,
          children: runs,
        })
      );
    } else if (type === 'blockquote') {
      const bqChildren = Array.isArray(node.content)
        ? (node.content as Array<Record<string, unknown>>)
        : [];
      for (const bqNode of bqChildren) {
        const inner = Array.isArray(bqNode.content)
          ? (bqNode.content as Array<Record<string, unknown>>)
          : [];
        bodyChildren.push(
          new Paragraph({
            indent: { left: 540, right: 360 },
            spacing: { before: 60, after: 80 },
            children: convertInlineNodesToRuns(
              inner,
              references,
              citationStyle,
              fontName,
              bodySizeHalfPt
            ),
          })
        );
      }
    } else if (type === 'codeBlock') {
      const codeChildren = Array.isArray(node.content)
        ? (node.content as Array<Record<string, unknown>>)
        : [];
      const rawCode = codeChildren.map((c) => String(c.text || '')).join('');
      const codeLines = rawCode.split(/\r?\n/);
      codeLines.forEach((line, lIdx) => {
        bodyChildren.push(
          new Paragraph({
            indent: { left: 320 },
            shading: { fill: 'F8FAFC', type: ShadingType.CLEAR },
            spacing: { before: lIdx === 0 ? 60 : 0, after: lIdx === codeLines.length - 1 ? 100 : 20 },
            children: [
              new TextRun({
                text: line || ' ',
                font: 'Courier New',
                size: 17,
                color: '0F172A',
              }),
            ],
          })
        );
      });
    } else if (type === 'bulletList' || type === 'orderedList') {
      const emitList = (
        listNode: Record<string, unknown>,
        ordered: boolean,
        depth: number
      ) => {
        const items = Array.isArray(listNode.content)
          ? (listNode.content as Array<Record<string, unknown>>)
          : [];
        const attrs=listNode.attrs as {bullet?:string;numbering?:string} | undefined;
        const bullet=bulletStyles.find(([id])=>id===attrs?.bullet)?.[1] ?? bulletStyles[0][1];
        const start=listStart(attrs);
        items.forEach((li, liIdx) => {
          const pNodes = Array.isArray(li.content)
            ? (li.content as Array<Record<string, unknown>>)
            : [];
          pNodes.forEach((p, pIdx) => {
            if (p.type === 'bulletList' || p.type === 'orderedList') {
              emitList(p, p.type === 'orderedList', depth + 1);
              return;
            }
            const childrenNodes = Array.isArray(p.content)
              ? (p.content as Array<Record<string, unknown>>)
              : [];
            const marker=ordered ? orderedMarker(start+liIdx,attrs?.numbering) : bullet;
            const prefix=pIdx===0 ? marker+' ' : '';
            bodyChildren.push(
              new Paragraph({
                indent: { left: 360 * (depth + 1) },
                spacing: { after: 60 },
                children: [
                  ...(prefix
                    ? [
                        new TextRun({
                          text: prefix,
                          font: fontName,
                          size: bodySizeHalfPt,
                          color: '000000',
                        }),
                      ]
                    : []),
                  ...convertInlineNodesToRuns(
                    childrenNodes,
                    references,
                    citationStyle,
                    fontName,
                    bodySizeHalfPt
                  ),
                ],
              })
            );
          });
        });
      };
      emitList(node, type === 'orderedList', 0);
    } else if (type === 'academicAlgorithm') {
      const rule={style:BorderStyle.SINGLE,size:6,color:'222222'};
      const rows=algorithmLines(String(attrs.steps||''));
      const line=(text:string,bold=false)=>new TextRun({text,bold,font:fontName,size:bodySizeHalfPt});
      bodyChildren.push(new Paragraph({keepNext:true,border:{top:rule,bottom:rule},
        children:[line('Algorithm '+(++algorithmCounter)+' ',true),line(String(attrs.caption||''))]}));
      for(const [key,label] of [['input','Input'],['output','Output']]){
        if(attrs[key])bodyChildren.push(new Paragraph({keepNext:true,children:[line(label+': ',true),line(String(attrs[key]))]}));
      }
      rows.forEach(({keyword,text,indent},i)=>{
        const last=i===rows.length-1;
        bodyChildren.push(new Paragraph({keepNext:!last,border:last?{bottom:rule}:undefined,
          children:[line((i+1)+'.  '+' '.repeat(Math.min(indent,24))),line(keyword,true),line(text.slice(keyword.length))]}));
      });
    } else if (type === 'academicEquation') {
      equationCounter += 1;
      const latex = String(attrs.latex || '');
      const noBorder = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
      const borderNone = { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder };
      bodyChildren.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              cantSplit: true,
              children: [
                new TableCell({
                  width: { size: 15, type: WidthType.PERCENTAGE },
                  borders: borderNone,
                  children: [new Paragraph({ children: [] })],
                }),
                new TableCell({
                  width: { size: 70, type: WidthType.PERCENTAGE },
                  borders: borderNone,
                  children: [
                    new Paragraph({
                      alignment: AlignmentType.CENTER,
                      spacing: { before: 100, after: 100 },
                      children: [
                        new TextRun({
                          text: latex,
                          italics: true,
                          font: fontName,
                          size: bodySizeHalfPt,
                          color: '000000',
                        }),
                      ],
                    }),
                  ],
                }),
                new TableCell({
                  width: { size: 15, type: WidthType.PERCENTAGE },
                  borders: borderNone,
                  children: [
                    new Paragraph({
                      alignment: AlignmentType.RIGHT,
                      spacing: { before: 100, after: 100 },
                      children: [
                        new TextRun({
                          text: `(${equationCounter})`,
                          font: fontName,
                          size: bodySizeHalfPt,
                          color: '000000',
                        }),
                      ],
                    }),
                  ],
                }),
              ],
            }),
          ],
        })
      );
    } else if (type === 'academicFigure') {
      figureCounter += 1;
      const start=bodyChildren.length;
      const span=isIEEE&&attrs.widthMode==='full';
      const src = String(attrs.src || '');
      const caption = String(attrs.caption || '');
      const pngData = await dataUrlToPngBytes(src, attrs.chart || attrs.panels ? 2040 : 720);
      if (pngData) {
        // Keep the high-resolution source, but size the drawing to the Word column.
        const frame=attrs.adjustment as {width:number;height:number;locked?:boolean} | undefined;
        const available=(isIEEE&&!span?(lineWidth-360)/2:lineWidth)/15-12;
        const mode=attrs.widthMode==='50%'||attrs.widthMode==='full'?attrs.widthMode:'100%';
        const desired=attrs.panels||span
          ?available*(frame?.width??defaultWidth(mode))/100
          :frame?(isIEEE?280:440)*frame.width/100:Math.min(pngData.width,isIEEE?280:440)*(attrs.widthMode==='50%'?.5:1);
        const width=Math.max(1,Math.round(frame&&!frame.locked?desired:Math.min(desired,maxHeight*pngData.width/pngData.height)));
        bodyChildren.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            keepNext: true,
            spacing: { before: 140, after: 60 },
            children: [
              new ImageRun({
                data: pngData.bytes,
                altText: { title: caption, description: String(attrs.alt || caption), name: `Figure ${figureCounter}` },
                transformation: {
                  width,
                  height: frame&&!frame.locked ? frame.height : Math.max(1,Math.round(width * pngData.height / pngData.width)),
                },
                type: 'png',
              }),
            ],
          })
        );
      }
      bodyChildren.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 140 },
          children: [
            new TextRun({
              text: `${assetLabel('academicFigure', figureCounter, templateId)}. `,
              bold: true,
              font: fontName,
              size: 16,
              color: '000000',
            }),
            new TextRun({
              text: caption,
              font: fontName,
              size: 16,
              color: '000000',
            }),
          ],
        })
      );
      if(span)bodyChildren.slice(start).forEach(child=>fullSpan.add(child));
    } else if (type === 'academicTable') {
      tableCounter += 1;
      const tbl = attrs as unknown as AcademicTableData;
      const tblLabel = isIEEE ? `TABLE ${toRoman(tableCounter)}.` : `Table ${tableCounter}.`;

      bodyChildren.push(
        new Paragraph({
          alignment: isIEEE ? AlignmentType.CENTER : AlignmentType.LEFT,
          keepNext: true,
          spacing: { before: 140, after: 60 },
          children: [
            new TextRun({ text: tbl.title ? `${tblLabel} ` : tblLabel, bold: true, font: fontName, size: 17, color: '000000' }),
            ...(tbl.title
              ? [
                  new TextRun({
                    text: isIEEE ? tbl.title.toUpperCase() : tbl.title,
                    italics: !isIEEE,
                    font: fontName,
                    size: 17,
                    color: '000000',
                  }),
                ]
              : []),
          ],
        })
      );

      const visual = resolveTableVisual(tbl);
      const noneBorder = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
      const gridBorder = { style: BorderStyle.SINGLE, size: 4, color: '94A3B8' };
      const horizBorder = { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' };
      const ruleBorder = { style: BorderStyle.SINGLE, size: 12, color: '0F172A' };
      const headerBottomBorder = { style: BorderStyle.SINGLE, size: 6, color: '0F172A' };

      const cellMargins = visual.compact
        ? { top: 35, bottom: 35, left: 65, right: 65 }
        : { top: 60, bottom: 60, left: 90, right: 90 };
      const isBooktabsStyle =
        tbl.stylePreset === 'booktabs' || tbl.stylePreset === 'grouped-ablation';

      const bodyRows = tbl.rows || [];
      const cellFormat = tableCellFormat(visual, bodyRows, Boolean(tbl.highlightLastRow));
      const colCount = getHeaderColCount(tbl.headerRows || [], bodyRows);
      const percent = tableWidth(tbl.widthPercent);
      // Word's grid is in twips. Its percentage width is relative to the
      // section's text area (a single Word column in the IEEE body).
      const gridWidth = (isIEEE ? (11906 - 2 * 936 - 360) / 2 : 11906 - 2 * 1440) * percent / 100;
      const columns = columnWidths(tbl.columnWidths, colCount).map(w => Math.round(gridWidth * w / 100));
      const separatorRule = (pt: number) => ({ ...ruleBorder, size: Math.round(pt * 8) });
      const lines=tableSeparators(tbl.separators,tbl.headerRows?.length??0,bodyRows.length,colCount);
      const headerGrid=buildHeaderGrid(tbl.headerRows??[],colCount).placements;
      const pictures=new Map<string,Paragraph>();
      for(const item of tbl.cellImages??[]){
        const image=await dataUrlToPngBytes(item.src,600);
        if(!image)continue;
        const factor=Math.min(1,Math.max(10,(columns[item.col]??0)/15-12)/image.width,128/image.height);
        pictures.set([item.section,item.row,item.col].join(','),new Paragraph({
          alignment:AlignmentType.CENTER,children:[new ImageRun({type:'png',data:image.bytes,
            altText:{title:item.alt,description:item.alt,name:item.alt},
            transformation:{width:Math.max(1,Math.round(image.width*factor)),height:Math.max(1,Math.round(image.height*factor))}})]
        }));
      }
      function picture(section:string,row:number,col:number,rowSpan=1,colSpan=1){
        const images:Paragraph[]=[];
        for(let r=row;r<row+rowSpan;r++)for(let c=col;c<col+colSpan;c++){
          const image=pictures.get([section,r,c].join(','));
          if(image)images.push(image);
        }
        return images;
      }
      const cellRuns = (key:string,value:string,bold:boolean,color:string) =>
        cellNodes(value,tbl.cellContent?.[key]).flatMap<TextRun|WordMath>(node=>{
          if(node.type==='inlineEquation'){
            const equation=cellEquation(String(node.attrs?.latex??''));
            if(equation)return [equation];
          }
          return convertInlineNodesToRuns([node],references,citationStyle,fontName,16,{bold,color});
        });
      const { anchorMap: bodyAnchorMap, ownerMap: bodyOwnerMap } = buildBodyGridMap(
        bodyRows.length,
        colCount,
        tbl.bodyMerges
      );

      const docxRows: TableRow[] = [];
      (tbl.headerRows || []).forEach((hRow, rIdx) => {
        const isLastHeader = rIdx === (tbl.headerRows || []).length - 1;
        const hShade = visual.headerFill
          ? { fill: visual.headerFill.slice(1), type: ShadingType.CLEAR }
          : undefined;
        const hTextColor = visual.headerShade === 'accent' ? 'FFFFFF' : '000000';

        docxRows.push(
          new TableRow({
            tableHeader: true,
            cantSplit: true,
            children: hRow.map(
              (cell,cellIndex) =>
                new TableCell({
                  columnSpan: cell.colSpan,
                  rowSpan: cell.rowSpan,
                  margins: cellMargins,
                  shading: hShade,
                  borders: {
                    top:
                      rIdx === 0
                        ? visual.borders === 'booktabs'
                          ? ruleBorder
                          : visual.borders === 'all'
                            ? gridBorder
                            : visual.borders === 'horizontal'
                              ? horizBorder
                              : noneBorder
                        : visual.borders === 'all'
                          ? gridBorder
                          : noneBorder,
                    bottom: isLastHeader
                      ? visual.borders === 'booktabs'
                        ? headerBottomBorder
                        : visual.borders === 'all'
                          ? gridBorder
                          : horizBorder
                      : visual.borders === 'all'
                        ? gridBorder
                        : horizBorder,
                    left: visual.borders === 'all' ? gridBorder : noneBorder,
                    right: visual.borders === 'all' ? gridBorder : noneBorder,
                    ...lines.edges(separatorRule, rIdx - tbl.headerRows.length,
                      headerGrid[rIdx][cellIndex]?.gridCol ?? cellIndex, cell.rowSpan, cell.colSpan),
                  },
                  children: [
                    ...picture('header',rIdx,headerGrid[rIdx][cellIndex]?.gridCol??cellIndex,cell.rowSpan,cell.colSpan),
                    new Paragraph({
                      alignment: resolveDocxAlignment(
                        tbl.cellAlignments?.[['header',rIdx,headerGrid[rIdx][cellIndex]?.gridCol??cellIndex].join(':')] ?? visual.cellAlign,
                        AlignmentType.CENTER
                      ),
                      children: cellRuns(['header',rIdx,headerGrid[rIdx][cellIndex]?.gridCol??cellIndex].join(':'),cell.text, true, hTextColor),
                    }),
                  ],
                })
            ),
          })
        );
      });

      bodyRows.forEach((bRow, rIdx) => {
        const isLast = rIdx === bodyRows.length - 1;
        const rowCells: TableCell[] = [];

        bRow.forEach((val, cIdx) => {
          const owner = bodyOwnerMap.get(`${rIdx},${cIdx}`);
          const anchor = bodyAnchorMap.get(`${rIdx},${cIdx}`);
          if (owner && !anchor) return;

          const trimmed = val.trim();
          const isSymbol =
            tbl.stylePreset === 'gap-matrix' &&
            cIdx > 0 &&
            (trimmed === '✓' || trimmed === '✗' || trimmed === '~');
          const isNum = cIdx > 0 && isNumericCellValue(trimmed);
          const autoAlign =
            anchor && anchor.colSpan > 1
              ? AlignmentType.CENTER
              : cIdx === 0
                ? AlignmentType.LEFT
                : isSymbol
                  ? AlignmentType.CENTER
                  : isBooktabsStyle || isNum
                    ? AlignmentType.RIGHT
                    : AlignmentType.LEFT;
          const align = resolveDocxAlignment(
            tbl.cellAlignments?.[['body',rIdx,cIdx].join(':')] ?? visual.cellAlign, autoAlign
          );

          const format = cellFormat(rIdx, cIdx);
          const cellShading = format.backgroundColor
            ? { fill: format.backgroundColor.slice(1), type: ShadingType.CLEAR }
            : undefined;

          rowCells.push(
            new TableCell({
              columnSpan: anchor?.colSpan,
              rowSpan: anchor?.rowSpan,
              margins: cellMargins,
              shading: cellShading,
              borders: {
                top:
                  visual.borders === 'all'
                    ? gridBorder
                    : visual.borders === 'horizontal'
                      ? horizBorder
                      : noneBorder,
                bottom: isLast
                  ? visual.borders === 'booktabs'
                    ? ruleBorder
                    : visual.borders === 'all'
                      ? gridBorder
                      : visual.borders === 'horizontal'
                        ? horizBorder
                        : noneBorder
                  : visual.borders === 'all'
                    ? gridBorder
                    : visual.borders === 'horizontal'
                      ? horizBorder
                      : noneBorder,
                left: visual.borders === 'all' ? gridBorder : noneBorder,
                right: visual.borders === 'all' ? gridBorder : noneBorder,
                ...lines.edges(separatorRule, rIdx, cIdx, anchor?.rowSpan, anchor?.colSpan),
              },
              children: [
                ...picture('body',rIdx,cIdx,anchor?.rowSpan,anchor?.colSpan),
                new Paragraph({
                  alignment: align,
                  children: cellRuns(['body',rIdx,cIdx].join(':'),val, Boolean(format.fontWeight), '000000'),
                }),
              ],
            })
          );
        });

        docxRows.push(
          new TableRow({
            cantSplit: true,
            children: rowCells,
          })
        );
      });

      bodyChildren.push(
        new Table({
          width: { size: percent, type: WidthType.PERCENTAGE },
          alignment: AlignmentType.CENTER,
          layout: TableLayoutType.FIXED,
          columnWidths: columns,
          rows: docxRows,
        })
      );

      if (tbl.footnote) {
        bodyChildren.push(
          new Paragraph({
            spacing: { before: 40, after: 120 },
            children: [
              new TextRun({
                text: tbl.footnote,
                italics: true,
                font: fontName,
                size: 15,
                color: '000000',
              }),
            ],
          })
        );
      }
    } else if (type === 'referencesBlock') {
      bodyChildren.push(
        new Paragraph({
          alignment: isIEEE || isAPA ? AlignmentType.CENTER : AlignmentType.LEFT,
          keepNext: true,
          spacing: { before: 220, after: 100 },
          children: [
            new TextRun({
              text: isIEEE ? 'REFERENCES' : 'References',
              bold: !isIEEE,
              smallCaps: isIEEE,
              font: fontName,
              size: isIEEE ? 20 : 24,
              color: '000000',
            }),
          ],
        })
      );

      const ordered =
        citationStyle === 'apa'
          ? [...references].sort((a, b) => a.authors.localeCompare(b.authors))
          : references;

      ordered.forEach((ref, idx) => {
        bodyChildren.push(
          new Paragraph({
            indent: { left: 360, hanging: 360 },
            spacing: { after: 60 },
            children: [
              new TextRun({
                text: formatReferenceEntry(ref, idx, citationStyle),
                font: fontName,
                size: isIEEE ? 16 : 22,
                color: '000000',
              }),
            ],
          })
        );
      });
    }
  }

  function marginLine(line:PageLine){
    return new Paragraph({
      tabStops:[
        ...(line.center?[{type:TabStopType.CENTER,position:Math.round(lineWidth/2)}]:[]),
        {type:TabStopType.RIGHT,position:lineWidth},
      ],
      children:positions.flatMap((pos,index)=>{
        const runs=pageParts(line[pos]).map(part=>new TextRun({font:fontName,size:20,children:[
          part==='{page}'?PageNumber.CURRENT:part==='{pages}'?PageNumber.TOTAL_PAGES:part
        ]}));
        if(index>0 && line[pos])runs.unshift(new TextRun({children:[new Tab()]}));
        return runs;
      }),
    });
  }
  const running=margins?{
    headers:{default:new Header({children:[marginLine(margins.header)]})},
    footers:{default:new Footer({children:[marginLine(margins.footer)]})},
  }:{};
  const pageFormat=margins?{size:{width,height}}:{};
  // Keep a spanning figure and its caption together between two-column runs.
  const runs:{span:boolean;children:(Paragraph|Table)[]}[]=[];
  if(isIEEE)for(const child of bodyChildren){
    const span=fullSpan.has(child);
    if(runs.at(-1)?.span!==span)runs.push({span,children:[]});
    runs.at(-1)!.children.push(child);
  }
  const sections = isIEEE
    ? [
        {
          ...running,
          properties: {
            titlePage:margins?.skipFirst,
            page: {
              ...pageFormat,
              margin: { top: 1080, bottom: 1080, left: 936, right: 936 },
            },
          },
          children: headerParagraphs,
        },
        ...runs.map(({span,children})=>({
          properties: {
            type: SectionType.CONTINUOUS,
            page:{...pageFormat,margin:{top:1080,bottom:1080,left:936,right:936}},
            column: {
              count: span?1:2,
              space: 360,
            },
          },
          children,
        })),
      ]
    : [
        {
          ...running,
          properties: {
            titlePage:margins?.skipFirst,
            page: {
              ...pageFormat,
              margin: { top: 1440, bottom: 1440, left: 1440, right: 1440 },
            },
          },
          children: [...headerParagraphs, ...bodyChildren],
        },
      ];

  const footnotes:Record<string,{children:Paragraph[]}>={};
  function collectNotes(node:import('@tiptap/core').JSONContent){
    if(node.type==='paperNote')footnotes[node.attrs!.number]={children:[new Paragraph(String(node.attrs!.note))]};
    node.content?.forEach(collectNotes);
  }
  content.forEach(collectNotes);
  const doc = new Document({
    footnotes,
    sections,
  });

  const blob = await Packer.toBlob(doc);
  const baseName = sanitizeFilenameForDownload(formatAcademicFilename(filenameMeta));
  return { blob, fileName: `${baseName}.docx` };
}

export async function exportToDocx(docState: PaperDocumentState): Promise<void> {
  const { blob, fileName } = await buildDocxBlob(docState);
  triggerDownload(blob, fileName);
}

export async function saveDocxToComputer(
  docState: PaperDocumentState
): Promise<{ fileName: string; cancelled?: boolean }> {
  const { blob, fileName } = await buildDocxBlob(docState);

  const desktop = getDesktopBridge();
  if (desktop) {
    const buf = new Uint8Array(await blob.arrayBuffer());
    const res = await desktop.saveDocx({ bytes: buf, suggestedName: fileName });
    if (res.cancelled) {
      return { fileName: '', cancelled: true };
    }
    if (!res.error && res.fileName) {
      return { fileName: res.fileName };
    }
  }

  const canUsePicker =
    typeof window !== 'undefined' &&
    window.self === window.top &&
    'showSaveFilePicker' in window;

  if (canUsePicker) {
    try {
      const picker = (
        window as unknown as {
          showSaveFilePicker: (opts: unknown) => Promise<FileSystemFileHandle>;
        }
      ).showSaveFilePicker;
      const handle = await picker({
        suggestedName: fileName,
        types: [
          {
            description: 'Word Document (.docx)',
            accept: {
              'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
                ['.docx'],
            },
          },
        ],
      });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return { fileName: handle.name };
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        return { fileName: '', cancelled: true };
      }
      // Fall back to standard browser download
    }
  }

  triggerDownload(blob, fileName);
  return { fileName };
}

export function exportToMarkdown(docState: PaperDocumentState): void {
  const { templateId, citationStyle, references, editorJson, filenameMeta } = docState;
  const content = Array.isArray(editorJson?.content)
    ? exportContent(editorJson.content, templateId)
    : [];

  const lines: string[] = [], notes:string[]=[];
  let figNum = 0;
  let tblNum = 0;
  let algoNum = 0;
  let eqNum = 0;

  const inlineToMd = (nodes: Array<Record<string, unknown>>): string => {
    return nodes
      .map((n) => {
        const type = String(n.type || '');
        if(type==='paperNote'){
          const {number,note}=n.attrs as any;
          notes.push('[^'+number+']: '+String(note).replaceAll('\n','\n    '));
          return '[^'+number+']';
        }
        if (type === 'text') {
          let txt = String(n.text || '');
          const marks = Array.isArray(n.marks)
            ? (n.marks as Array<Record<string, unknown>>)
            : [];
          if (marks.some((m) => m.type === 'code')) txt = `\`${txt}\``;
          if (marks.some((m) => m.type === 'bold')) txt = `**${txt}**`;
          if (marks.some((m) => m.type === 'italic')) txt = `*${txt}*`;
          return txt;
        }
        if (type === 'citationNode') {
          const refIds = ((n.attrs || {}) as Record<string, unknown>).refIds as string[];
          return formatInlineCitation(refIds, references, citationStyle);
        }
        if (type === 'inlineEquation') {
          const latex = String(((n.attrs || {}) as Record<string, unknown>).latex || '');
          return `$${latex}$`;
        }
        if (type === 'hardBreak') {
          return '  \n';
        }
        return '';
      })
      .join('');
  };

  const hasAbstractBlock = content.some((n) => n.type === 'abstractBlock');

  for (const node of content) {
    const type = String(node.type || '');
    const attrs = (node.attrs || {}) as Record<string, unknown>;

    if (type === 'paperHeader') {
      const data = attrs.data as PaperHeaderData | undefined;
      if (!data) continue;
      lines.push(`# ${data.title}`, '');
      lines.push(
        data.authors
          .map((a) => `${a.name}${a.superscript ? `^(${a.superscript})` : ''}`)
          .join(', '),
        ''
      );
      if (!hasAbstractBlock) {
        if (templateId === 'imrad') {
          lines.push('## Abstract');
          lines.push(`- **Background:** ${data.structuredAbstract.background}`);
          lines.push(`- **Methods:** ${data.structuredAbstract.methods}`);
          lines.push(`- **Results:** ${data.structuredAbstract.results}`);
          lines.push(`- **Conclusion:** ${data.structuredAbstract.conclusion}`, '');
        } else if (data.abstract) {
          lines.push(`**Abstract—** ${data.abstract}`, '');
        }
        if (data.keywords) {
          lines.push(`**Keywords—** *${data.keywords}*`, '');
        }
      }
    } else if (type === 'abstractBlock') {
      const data = attrs.data as Partial<PaperHeaderData> | undefined;
      if (!data) continue;
      if (templateId === 'imrad' && data.structuredAbstract) {
        lines.push('## Abstract');
        lines.push(`- **Background:** ${data.structuredAbstract.background}`);
        lines.push(`- **Methods:** ${data.structuredAbstract.methods}`);
        lines.push(`- **Results:** ${data.structuredAbstract.results}`);
        lines.push(`- **Conclusion:** ${data.structuredAbstract.conclusion}`, '');
      } else if (data.abstract) {
        lines.push(`**Abstract—** ${data.abstract}`, '');
      }
      if (data.keywords) {
        lines.push(`**Keywords—** *${data.keywords}*`, '');
      }
    } else if(type==='manualBreak'){
      lines.push('<div style="break-after:page"></div>','');
    } else if (type === 'heading') {
      const level = Number(attrs.level || 2);
      const nodes = (node.content || []) as Array<Record<string, unknown>>;
      lines.push(`${'#'.repeat(level)} ${inlineToMd(nodes)}`, '');
    } else if (type === 'paragraph') {
      const nodes = (node.content || []) as Array<Record<string, unknown>>;
      lines.push(inlineToMd(nodes), '');
    } else if (type === 'blockquote') {
      const bqNodes = (node.content || []) as Array<Record<string, unknown>>;
      for (const child of bqNodes) {
        const inner = (child.content || []) as Array<Record<string, unknown>>;
        lines.push(`> ${inlineToMd(inner)}`);
      }
      lines.push('');
    } else if (type === 'codeBlock') {
      const codeNodes = (node.content || []) as Array<Record<string, unknown>>;
      lines.push('```', codeNodes.map((c) => String(c.text || '')).join(''), '```', '');
    } else if (type === 'bulletList' || type === 'orderedList') {
      const emitMdList = (
        listNode: Record<string, unknown>,
        ordered: boolean,
        depth: number
      ) => {
        const items = (listNode.content || []) as Array<Record<string, unknown>>;
        items.forEach((li, i) => {
          const subNodes = (li.content || []) as Array<Record<string, unknown>>;
          subNodes.forEach((sub, sIdx) => {
            if (sub.type === 'bulletList' || sub.type === 'orderedList') {
              emitMdList(sub, sub.type === 'orderedList', depth + 1);
            } else {
              const indent = '  '.repeat(depth);
              const marker = sIdx === 0 ? (ordered ? `${listStart(listNode.attrs) + i}. ` : '- ') : '  ';
              const inner = (sub.content || []) as Array<Record<string, unknown>>;
              lines.push(`${indent}${marker}${inlineToMd(inner)}`);
            }
          });
        });
      };
      emitMdList(node, type === 'orderedList', 0);
      lines.push('');
    } else if (type === 'academicAlgorithm') {
      lines.push('**Algorithm '+(++algoNum)+'** '+String(attrs.caption||''),'');
      if(attrs.input)lines.push('**Input:** '+String(attrs.input),'');
      if(attrs.output)lines.push('**Output:** '+String(attrs.output),'');
      algorithmLines(String(attrs.steps||'')).forEach(({indent,text},i)=>lines.push('    '+(i+1)+'. '+' '.repeat(indent)+text));
      lines.push('');
    } else if (type === 'academicEquation') {
      eqNum += 1;
      lines.push(`$$\n${String(attrs.latex || '')} \\tag{${eqNum}}\n$$`, '');
    } else if (type === 'academicFigure') {
      figNum += 1;
      lines.push(
        `![${String(attrs.alt || 'Figure')}](${String(attrs.src || '')})`,
        `*${assetLabel('academicFigure', figNum, templateId)}. ${String(attrs.caption || '')}*`,
        ''
      );
    } else if (type === 'academicTable') {
      tblNum += 1;
      const tbl = attrs as unknown as AcademicTableData;
      const label =
        templateId === 'ieee' ? `TABLE ${toRoman(tblNum)}.` : `Table ${tblNum}.`;
      lines.push(tbl.title ? `**${label} ${tbl.title}**` : `**${label}**`, '');
      const colCount = getHeaderColCount(tbl.headerRows || [], tbl.rows || []);
      const lastHeader =
        tbl.headerRows && tbl.headerRows.length > 0
          ? tbl.headerRows[tbl.headerRows.length - 1]
          : [];
      const flatHeaders: string[] = [];
      for (const c of lastHeader) {
        flatHeaders.push(c.text);
        for (let s = 1; s < (c.colSpan || 1); s += 1) flatHeaders.push('');
      }
      while (flatHeaders.length < colCount) {
        flatHeaders.push(`Column ${flatHeaders.length + 1}`);
      }
      const cellText = (value: string) => value.replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>');
      const cellMarkdown=(section:string,row:number,col:number,value:string)=>{
        const images=(tbl.cellImages??[]).filter(i=>i.section===section&&i.col===col&&(section==='header'||i.row===row));
        return [...images.map(i=>'![Cell image]('+i.src+')'),cellText(value)].filter(Boolean).join('<br>');
      };
      lines.push('| '+flatHeaders.slice(0,colCount).map((text,c)=>cellMarkdown('header',0,c,text)).join(' | ')+' |');
      lines.push(`| ${flatHeaders.slice(0, colCount).map(() => '---').join(' | ')} |`);
      tbl.rows.forEach((r,row)=>lines.push('| '+r.map((v,c)=>cellMarkdown('body',row,c,v)).join(' | ')+' |'));
      if (tbl.footnote) lines.push(`*${tbl.footnote}*`);
      lines.push('');
    } else if (type === 'referencesBlock') {
      lines.push('## References', '');
      const ordered =
        citationStyle === 'apa'
          ? [...references].sort((a, b) => a.authors.localeCompare(b.authors))
          : references;
      ordered.forEach((ref, i) => {
        lines.push(formatReferenceEntry(ref, i, citationStyle));
      });
      lines.push('');
    }
  }

  lines.push(...notes);
  const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
  const baseName = sanitizeFilenameForDownload(formatAcademicFilename(filenameMeta));
  triggerDownload(blob, `${baseName}.md`);
}

export function exportToJsonBackup(docState: PaperDocumentState): void {
  const blob = new Blob([JSON.stringify(docState, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const baseName = sanitizeFilenameForDownload(
    formatAcademicFilename(docState.filenameMeta)
  );
  triggerDownload(blob, `${baseName}.scholardraft.json`);
}
