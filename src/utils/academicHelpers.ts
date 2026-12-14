import {
  CitationStyle,
  FilenameMeta,
  OutlineItem,
  PaperHeaderData,
  ReadinessCheckItem,
  ReferenceItem,
  TemplateId,
} from '../types/paper';

export interface TemplateMetadata {
  id: TemplateId;
  name: string;
  shortName: string;
  description: string;
  defaultCitationStyle: CitationStyle;
  defaultPaperSize: 'a4' | 'letter';
  twoColumn: boolean;
  headingStyle: 'roman' | 'decimal' | 'apa';
  tableNumberStyle: 'roman' | 'decimal';
}

export const TEMPLATE_METADATA: Record<TemplateId, TemplateMetadata> = {
  blank: {
    id: 'blank',
    name: 'Empty Paper (No Template)',
    shortName: 'Empty Paper',
    description:
      'Clean, unformatted blank canvas with zero template boilerplate—write freely or paste an entire LaTeX manuscript.',
    defaultCitationStyle: 'ieee',
    defaultPaperSize: 'a4',
    twoColumn: false,
    headingStyle: 'decimal',
    tableNumberStyle: 'decimal',
  },
  ieee: {
    id: 'ieee',
    name: 'IEEE / Engineering Conference (A4 Two-Column)',
    shortName: 'IEEE Two-Column',
    description:
      'Two-column 10pt serif layout, centered 24pt title, Roman numeral headings, run-in Abstract/Keywords, and [1] citations.',
    defaultCitationStyle: 'ieee',
    defaultPaperSize: 'a4',
    twoColumn: true,
    headingStyle: 'roman',
    tableNumberStyle: 'roman',
  },
  imrad: {
    id: 'imrad',
    name: 'IMRaD Empirical Study (Single-Column)',
    shortName: 'IMRaD Empirical',
    description:
      'Single-column empirical layout with structured Abstract (Background, Methods, Results, Conclusion) and decimal headings.',
    defaultCitationStyle: 'apa',
    defaultPaperSize: 'a4',
    twoColumn: false,
    headingStyle: 'decimal',
    tableNumberStyle: 'decimal',
  },
  apa: {
    id: 'apa',
    name: 'APA 7th Edition Research Paper',
    shortName: 'APA 7th Edition',
    description:
      'Running head, page numbers, double-spaced 12pt serif typography, centered/left bold headings, and (Author, Year) citations.',
    defaultCitationStyle: 'apa',
    defaultPaperSize: 'letter',
    twoColumn: false,
    headingStyle: 'apa',
    tableNumberStyle: 'decimal',
  },
  slr: {
    id: 'slr',
    name: 'Systematic Literature Review / Survey',
    shortName: 'Systematic Review',
    description:
      'Pre-populated with Review Protocol, Search Strategy, Thematic Taxonomy, and an interactive Literature Gap Matrix table.',
    defaultCitationStyle: 'ieee',
    defaultPaperSize: 'a4',
    twoColumn: false,
    headingStyle: 'decimal',
    tableNumberStyle: 'decimal',
  },
};

export function toRoman(num: number): string {
  const map: Array<[number, string]> = [
    [1000, 'M'],
    [900, 'CM'],
    [500, 'D'],
    [400, 'CD'],
    [100, 'C'],
    [90, 'XC'],
    [50, 'L'],
    [40, 'XL'],
    [10, 'X'],
    [9, 'IX'],
    [5, 'V'],
    [4, 'IV'],
    [1, 'I'],
  ];
  let n = Math.max(1, Math.floor(num));
  let result = '';
  for (const [val, sym] of map) {
    while (n >= val) {
      result += sym;
      n -= val;
    }
  }
  return result;
}

export function formatAcademicFilename(meta: FilenameMeta): string {
  if (!meta.useAutoConvention && meta.customTitle.trim()) {
    return meta.customTitle.trim();
  }
  const track = (meta.conferenceTrack || 'IEEE_Conf_Track').trim().replace(/\s+/g, '_');
  const last = (meta.lastName || 'AUTHOR').trim().toUpperCase();
  const first = (meta.firstName || 'FirstName').trim();
  return `${track} (${last}, ${first})`;
}

export function sanitizeFilenameForDownload(name: string): string {
  return name.replace(/[<>:"/\\|?*]+/g, '_').trim() || 'Academic_Paper';
}

export function newReferenceId(): string {
  // Also works when Live Server is accessed over a non-secure LAN address.
  return 'ref-' + crypto.getRandomValues(new Uint32Array(4)).join('-');
}

// Both the bibliography and sidebar key rows by ID. Existing citations resolve
// to the first match, so preserve that ID and repair only the ambiguous rows.
export function normalizeReferenceIds(refs: ReferenceItem[]): ReferenceItem[] {
  const reserved = new Set(refs.map(ref => ref.id));
  const seen = new Set<string>();
  let serial = 0;
  return refs.map(ref => {
    if (typeof ref.id === 'string' && ref.id.trim() && !seen.has(ref.id)) {
      seen.add(ref.id);
      return ref;
    }
    let id: string;
    do { id = `ref-recovered-${++serial}`; } while (reserved.has(id));
    return { ...ref, id };
  });
}

export function formatInlineCitation(
  refIds: string[],
  references: ReferenceItem[],
  style: CitationStyle
): string {
  if (!refIds || refIds.length === 0) return style === 'ieee' ? '[?]' : '(Citation?)';

  const resolved = refIds
    .map((id) => {
      const idx = references.findIndex((r) => r.id === id);
      return idx >= 0 ? { index: idx + 1, ref: references[idx] } : null;
    })
    .filter((x): x is { index: number; ref: ReferenceItem } => x !== null);

  if (resolved.length === 0) {
    return style === 'ieee' ? '[?]' : '(Missing Ref)';
  }

  if (style === 'ieee') {
    const sorted = [...resolved].sort((a, b) => a.index - b.index);
    const nums = sorted.map((s) => s.index);
    // Group consecutive ranges of 3+ like [1]–[3]
    if (nums.length >= 3) {
      const isConsecutive = nums.every((n, i) => i === 0 || n === nums[i - 1] + 1);
      if (isConsecutive) {
        return `[${nums[0]}]–[${nums[nums.length - 1]}]`;
      }
    }
    return `[${nums.join(', ')}]`;
  }

  // APA style: (FirstAuthorLastName, Year) or (Author1 & Author2, Year)
  const parts = resolved.map(({ ref }) => {
    const firstAuthor = extractFirstSurname(ref.authors);
    const hasEtAl =
      ref.authors.includes('et al') ||
      (ref.authors.match(/,/g)?.length ?? 0) >= 4 ||
      ref.authors.split('&').length > 2;
    const twoAuthors =
      !hasEtAl && ref.authors.includes('&')
        ? ref.authors
            .split('&')
            .map((a) => extractFirstSurname(a.trim()))
            .join(' & ')
        : null;
    const authorDisplay = hasEtAl
      ? `${firstAuthor} et al.`
      : twoAuthors || firstAuthor;
    return `${authorDisplay}, ${ref.year || 'n.d.'}`;
  });
  return `(${parts.join('; ')})`;
}

export function extractFirstSurname(authors: string): string {
  const cleaned = authors.trim();
  if (!cleaned) return 'Author';
  const commaIdx = cleaned.indexOf(',');
  if (commaIdx > 0) {
    return cleaned.slice(0, commaIdx).trim();
  }
  const tokens = cleaned.split(/\s+/);
  return tokens[0] || 'Author';
}

export function resolveNumericCitationToken(
  insideBrackets: string,
  references: ReferenceItem[]
): string[] | null {
  if (!references || references.length === 0) return null;
  const cleaned = insideBrackets.trim();
  if (!cleaned) return null;

  const segments = cleaned.split(',').map((s) => s.trim()).filter(Boolean);
  if (segments.length === 0) return null;

  const ids: string[] = [];
  const seen = new Set<string>();

  for (const seg of segments) {
    const rangeMatch = seg.match(/^(\d+)\s*[-–]\s*(\d+)$/);
    if (rangeMatch) {
      const start = Number(rangeMatch[1]);
      const end = Number(rangeMatch[2]);
      if (
        !Number.isInteger(start) ||
        !Number.isInteger(end) ||
        start < 1 ||
        end < start ||
        end > references.length ||
        end - start > 30
      ) {
        return null;
      }
      for (let idx = start; idx <= end; idx++) {
        const refId = references[idx - 1]?.id;
        if (refId && !seen.has(refId)) {
          seen.add(refId);
          ids.push(refId);
        }
      }
    } else if (/^\d+$/.test(seg)) {
      const num = Number(seg);
      if (!Number.isInteger(num) || num < 1 || num > references.length) {
        return null;
      }
      const refId = references[num - 1]?.id;
      if (refId && !seen.has(refId)) {
        seen.add(refId);
        ids.push(refId);
      }
    } else {
      return null;
    }
  }

  return ids.length > 0 ? ids : null;
}

export function resolveApaCitationToken(
  authorPart: string,
  yearPart: string,
  references: ReferenceItem[]
): string[] | null {
  if (!references || references.length === 0) return null;
  const targetYear = yearPart.trim().replace(/[a-z]$/i, '');
  const primaryName = authorPart
    .replace(/\s+et\s+al\.?/i, '')
    .split(/\s*&\s*/)[0]
    .trim()
    .toLowerCase();
  if (!primaryName || !targetYear) return null;

  const escaped = primaryName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const wordRe = new RegExp(`\\b${escaped}\\b`, 'i');

  const match = references.find((ref) => {
    const refYear = (ref.year || '').trim().replace(/[a-z]$/i, '');
    if (refYear !== targetYear) return false;
    return wordRe.test(ref.authors);
  });

  return match ? [match.id] : null;
}

export function formatReferenceEntry(
  ref: ReferenceItem,
  index: number,
  style: CitationStyle
): string {
  if (ref.rawText && ref.rawText.trim()) {
    const stripped = ref.rawText
      .trim()
      .replace(/^\[\d+\]\s*/, '')
      .replace(/^\d+\.\s+(?=[A-Z\u00C0-\u024F"“])/, '');
    if (style === 'ieee') {
      return `[${index + 1}] ${stripped}`;
    }
    return stripped;
  }

  if (style === 'ieee') {
    const cleanAuthors = ref.authors.trim();
    const authorsWithComma = cleanAuthors
      ? cleanAuthors.endsWith(',')
        ? cleanAuthors
        : `${cleanAuthors},`
      : '';
    const parts = [
      authorsWithComma,
      `"${ref.title},"`,
      ref.venue ? `${ref.venue},` : '',
      ref.details ? `${ref.details},` : '',
      ref.year ? `${ref.year}.` : '',
    ].filter(Boolean);
    return `[${index + 1}] ${parts.join(' ')}`;
  }

  // APA 7th
  const parts = [
    `${ref.authors}`,
    `(${ref.year || 'n.d.'}).`,
    `${ref.title}.`,
    ref.venue ? `${ref.venue}${ref.details ? `, ${ref.details}` : ''}.` : '',
  ].filter(Boolean);
  return parts.join(' ');
}

/**
 * Generates a crisp scientific performance chart as an inline SVG Data URL
 * so the pre-loaded IEEE sample paper has a genuine, zero-broken-link figure.
 */
export function createSampleScientificChartDataUrl(): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="760" height="440" viewBox="0 0 760 440">
  <rect width="760" height="440" fill="#ffffff"/>
  <rect x="85" y="34" width="635" height="330" fill="#fcfcfd" stroke="#cbd5e1" stroke-width="1.2"/>
  <!-- Horizontal Grid Lines -->
  <g stroke="#e2e8f0" stroke-width="1" stroke-dasharray="4 4">
    <line x1="85" y1="100" x2="720" y2="100"/>
    <line x1="85" y1="166" x2="720" y2="166"/>
    <line x1="85" y1="232" x2="720" y2="232"/>
    <line x1="85" y1="298" x2="720" y2="298"/>
  </g>
  <!-- Y Axis Labels -->
  <g font-family="Times New Roman, serif" font-size="15" fill="#1e293b" text-anchor="end">
    <text x="75" y="39">100</text>
    <text x="75" y="105">80</text>
    <text x="75" y="171">60</text>
    <text x="75" y="237">40</text>
    <text x="75" y="303">20</text>
    <text x="75" y="369">0</text>
  </g>
  <!-- Y Axis Title -->
  <text x="26" y="200" font-family="Times New Roman, serif" font-size="16" font-weight="bold" fill="#0f172a" text-anchor="middle" transform="rotate(-90 26 200)">End-to-End Task Latency (ms)</text>
  <!-- X Axis Ticks and Labels -->
  <g font-family="Times New Roman, serif" font-size="15" fill="#1e293b" text-anchor="middle">
    <text x="115" y="388">10</text>
    <text x="235" y="388">25</text>
    <text x="355" y="388">50</text>
    <text x="475" y="388">75</text>
    <text x="595" y="388">100</text>
    <text x="705" y="388">125</text>
  </g>
  <!-- X Axis Title -->
  <text x="402" y="420" font-family="Times New Roman, serif" font-size="16" font-weight="bold" fill="#0f172a" text-anchor="middle">Concurrent IIoT Sensor Arrival Rate (tasks/s)</text>

  <!-- Baseline 1: Cloud-Only Offloading -->
  <polyline fill="none" stroke="#64748b" stroke-width="2.5" stroke-dasharray="7 4"
    points="115,295 235,254 355,204 475,148 595,92 705,52"/>
  <g fill="#64748b">
    <rect x="111" y="291" width="8" height="8"/>
    <rect x="231" y="250" width="8" height="8"/>
    <rect x="351" y="200" width="8" height="8"/>
    <rect x="471" y="144" width="8" height="8"/>
    <rect x="591" y="88" width="8" height="8"/>
    <rect x="701" y="48" width="8" height="8"/>
  </g>

  <!-- Baseline 2: Deep Q-Network (DQN) -->
  <polyline fill="none" stroke="#b45309" stroke-width="2.5" stroke-dasharray="2 3"
    points="115,318 235,289 355,252 475,208 595,164 705,126"/>
  <g fill="#b45309">
    <polygon points="115,312 121,323 109,323"/>
    <polygon points="235,283 241,294 229,294"/>
    <polygon points="355,246 361,257 349,257"/>
    <polygon points="475,202 481,213 469,213"/>
    <polygon points="595,158 601,169 589,169"/>
    <polygon points="705,120 711,131 699,131"/>
  </g>

  <!-- Proposed: GAT-PPO (Ours) -->
  <polyline fill="none" stroke="#1e3a8a" stroke-width="3"
    points="115,334 235,319 355,301 475,278 595,252 705,226"/>
  <g fill="#1e3a8a" stroke="#ffffff" stroke-width="1.2">
    <circle cx="115" cy="334" r="5"/>
    <circle cx="235" cy="319" r="5"/>
    <circle cx="355" cy="301" r="5"/>
    <circle cx="475" cy="278" r="5"/>
    <circle cx="595" cy="252" r="5"/>
    <circle cx="705" cy="226" r="5"/>
  </g>

  <!-- Legend Box -->
  <rect x="108" y="48" width="235" height="84" fill="#ffffff" stroke="#cbd5e1" stroke-width="1"/>
  <line x1="122" y1="68" x2="158" y2="68" stroke="#64748b" stroke-width="2.5" stroke-dasharray="6 3"/>
  <rect x="136" y="64" width="8" height="8" fill="#64748b"/>
  <text x="168" y="73" font-family="Times New Roman, serif" font-size="14" fill="#0f172a">Cloud-Only Baseline [5]</text>

  <line x1="122" y1="90" x2="158" y2="90" stroke="#b45309" stroke-width="2.5" stroke-dasharray="2 3"/>
  <polygon points="140,84 145,94 135,94" fill="#b45309"/>
  <text x="168" y="95" font-family="Times New Roman, serif" font-size="14" fill="#0f172a">Standard DQN Offloader [11]</text>

  <line x1="122" y1="112" x2="158" y2="112" stroke="#1e3a8a" stroke-width="3"/>
  <circle cx="140" cy="112" r="4.5" fill="#1e3a8a"/>
  <text x="168" y="117" font-family="Times New Roman, serif" font-size="14" font-weight="bold" fill="#1e3a8a">Proposed GAT-PPO</text>
</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/**
 * Generates a crisp PRISMA 2020 Flow Diagram as an inline SVG Data URL
 * for the Systematic Literature Review / Survey template.
 */
export function createPrismaFlowchartDataUrl(): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="760" height="430" viewBox="0 0 760 430">
  <rect width="760" height="430" fill="#ffffff"/>
  <!-- Phase Sidebar Labels -->
  <rect x="20" y="24" width="32" height="82" rx="4" fill="#dbeafe" stroke="#1e3a8a" stroke-width="1"/>
  <text x="36" y="65" font-family="Georgia, serif" font-size="11" font-weight="bold" fill="#1e3a8a" text-anchor="middle" transform="rotate(-90 36 65)">Identification</text>

  <rect x="20" y="124" width="32" height="175" rx="4" fill="#dbeafe" stroke="#1e3a8a" stroke-width="1"/>
  <text x="36" y="212" font-family="Georgia, serif" font-size="11" font-weight="bold" fill="#1e3a8a" text-anchor="middle" transform="rotate(-90 36 212)">Screening</text>

  <rect x="20" y="317" width="32" height="86" rx="4" fill="#dbeafe" stroke="#1e3a8a" stroke-width="1"/>
  <text x="36" y="360" font-family="Georgia, serif" font-size="11" font-weight="bold" fill="#1e3a8a" text-anchor="middle" transform="rotate(-90 36 360)">Included</text>

  <!-- Main Flow Boxes -->
  <g font-family="Georgia, serif" font-size="12" fill="#0f172a">
    <!-- Identification -->
    <rect x="78" y="24" width="310" height="82" rx="3" fill="#f8fafc" stroke="#334155" stroke-width="1.2"/>
    <text x="92" y="46" font-weight="bold">Records identified from databases (n = 1,420)</text>
    <text x="92" y="66" font-size="11" fill="#334155">IEEE Xplore (480) · PubMed (390) · ACM (295) · Scopus (255)</text>
    <text x="92" y="88" font-size="11" fill="#475569">Duplicate records removed prior to screening (n = 312)</text>

    <!-- Screening 1 -->
    <rect x="78" y="128" width="310" height="58" rx="3" fill="#ffffff" stroke="#334155" stroke-width="1.2"/>
    <text x="92" y="152" font-weight="bold">Records screened by title &amp; abstract</text>
    <text x="92" y="172" font-size="11" fill="#334155">(n = 1,108)</text>

    <!-- Excluded 1 -->
    <rect x="448" y="128" width="286" height="58" rx="3" fill="#f8fafc" stroke="#64748b" stroke-width="1.2"/>
    <text x="462" y="152" font-weight="bold">Records excluded (n = 964)</text>
    <text x="462" y="172" font-size="11" fill="#475569">Non-healthcare domain, tutorials, or short abstracts</text>

    <!-- Eligibility / Full Text -->
    <rect x="78" y="218" width="310" height="72" rx="3" fill="#ffffff" stroke="#334155" stroke-width="1.2"/>
    <text x="92" y="242" font-weight="bold">Full-text reports assessed for eligibility</text>
    <text x="92" y="262" font-size="11" fill="#334155">(n = 144)</text>
    <text x="92" y="279" font-size="11" fill="#475569">Evaluated against 6-point PRISMA quality checklist</text>

    <!-- Excluded 2 -->
    <rect x="448" y="218" width="286" height="72" rx="3" fill="#f8fafc" stroke="#64748b" stroke-width="1.2"/>
    <text x="462" y="240" font-weight="bold">Full-text reports excluded (n = 76)</text>
    <text x="462" y="259" font-size="11" fill="#475569">No empirical evaluation (n = 41)</text>
    <text x="462" y="276" font-size="11" fill="#475569">Missing privacy or architecture details (n = 35)</text>

    <!-- Included -->
    <rect x="78" y="320" width="310" height="80" rx="3" fill="#eff6ff" stroke="#1e3a8a" stroke-width="1.6"/>
    <text x="92" y="346" font-weight="bold" fill="#1e3a8a">Primary studies included in synthesis</text>
    <text x="92" y="366" font-size="12" font-weight="bold" fill="#0f172a">(n = 68)</text>
    <text x="92" y="385" font-size="11" fill="#334155">Categorized into 4 thematic dimensions &amp; gap matrix</text>
  </g>

  <!-- Arrows -->
  <g stroke="#334155" stroke-width="1.4" fill="none">
    <line x1="233" y1="106" x2="233" y2="128"/>
    <polygon points="233,128 229,121 237,121" fill="#334155"/>

    <line x1="233" y1="186" x2="233" y2="218"/>
    <polygon points="233,218 229,211 237,211" fill="#334155"/>

    <line x1="233" y1="290" x2="233" y2="320"/>
    <polygon points="233,320 229,313 237,313" fill="#334155"/>

    <line x1="388" y1="157" x2="448" y2="157"/>
    <polygon points="448,157 441,153 441,161" fill="#334155"/>

    <line x1="388" y1="254" x2="448" y2="254"/>
    <polygon points="448,254 441,250 441,258" fill="#334155"/>
  </g>
</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/**
 * Extracts outline, counts, acronyms, and readiness checks from TipTap JSON.
 */
export function analyzeDocument(
  editorJson: Record<string, unknown>,
  references: ReferenceItem[],
  templateId: TemplateId
): {
  outline: OutlineItem[];
  wordCount: number;
  countedText: string;
  paragraphCount: number;
  abstractWordCount: number;
  figureCount: number;
  tableCount: number;
  equationCount: number;
  readinessChecks: ReadinessCheckItem[];
} {
  const outline: OutlineItem[] = [];
  let bodyWords = 0;
  let abstractWords = 0;
  let figureCount = 0;
  let figuresWithCaption = 0;
  let tableCount = 0;
  let tablesWithTitle = 0;
  let equationCount = 0;
  const bodyTexts: string[] = [];
  const counted: string[] = [];
  let paragraphCount = 0;
  const include = (text: string) => {
    if (text.trim()) counted.push(text.trim());
    bodyWords += countWords(text);
  };
  let abstractText = '';

  const content = Array.isArray(editorJson?.content) ? editorJson.content : [];
  const hasAbstractBlock = content.some(
    (n) => (n as Record<string, unknown>)?.type === 'abstractBlock'
  );

  const extractNodeText = (node: Record<string, unknown>): string => {
    if (typeof node.text === 'string') return node.text;
    if (node.type === 'hardBreak') return '\n';
    if (!Array.isArray(node.content)) return '';
    const inline = node.type === 'paragraph' || node.type === 'heading' || node.type === 'codeBlock';
    const text = node.content.map((c) => extractNodeText(c as Record<string, unknown>)).join(inline ? '' : '\n');
    if (node.type === 'paragraph' && text.trim()) paragraphCount++;
    return text;
  };

  let cursorPos = 1;
  content.forEach((rawNode, index) => {
    const node = rawNode as Record<string, unknown>;
    const type = String(node.type || '');
    const attrs = (node.attrs || {}) as Record<string, unknown>;

    if (type === 'paperHeader') {
      const data = attrs.data as PaperHeaderData | undefined;
      if (data) {
        include(data.title || '');
        if (!hasAbstractBlock && (data.abstract || data.structuredAbstract?.background)) {
          if (templateId === 'imrad') {
            const sa = data.structuredAbstract;
            abstractText = [sa?.background, sa?.methods, sa?.results, sa?.conclusion]
              .filter(Boolean)
              .join(' ');
          } else {
            abstractText = data.abstract || '';
          }
          abstractWords = countWords(abstractText);
          include(abstractText);
          bodyTexts.push(abstractText);
        }
      }
    } else if (type === 'abstractBlock') {
      const data = attrs.data as Partial<PaperHeaderData> | undefined;
      if (data) {
        if (templateId === 'imrad') {
          const sa = data.structuredAbstract;
          abstractText = [sa?.background, sa?.methods, sa?.results, sa?.conclusion]
            .filter(Boolean)
            .join(' ');
        } else {
          abstractText = data.abstract || '';
        }
        abstractWords = countWords(abstractText);
        include(abstractText);
        bodyTexts.push(abstractText);
      }
    } else if (type === 'heading') {
      const text = extractNodeText(node).trim();
      const level = Number(attrs.level || 2);
      if (text) {
        outline.push({
          id: `heading-${index}`,
          level,
          text,
          pos: cursorPos,
        });
      }
      include(text);
      bodyTexts.push(text);
    } else if (type === 'academicFigure') {
      figureCount += 1;
      const cap = String(attrs.caption || '').trim();
      if (cap.length > 0) figuresWithCaption += 1;
      include(cap);
    } else if (type === 'academicTable') {
      tableCount += 1;
      const title = String(attrs.title || '').trim();
      if (title.length > 0) tablesWithTitle += 1;
      include(title);
    } else if (type === 'academicEquation') {
      equationCount += 1;
    } else if (type === 'referencesBlock') {
      // References section entry in outline
      outline.push({
        id: `heading-refs-${index}`,
        level: 2,
        text: templateId === 'ieee' ? 'REFERENCES' : 'References',
        pos: cursorPos,
      });
    } else {
      const text = extractNodeText(node);
      include(text);
      bodyTexts.push(text);
    }
    cursorPos += 1;
  });

  // Check defined acronyms: find uppercase 2-6 letter acronyms in text
  const fullText = bodyTexts.join(' ');
  const acronymMatches = fullText.match(/\b[A-Z]{2,6}\b/g) || [];
  const ignoredAcronyms = new Set(['II', 'III', 'IV', 'VI', 'VII', 'IEEE', 'APA', 'IMRAD', 'PRISMA', 'TABLE', 'FIG', 'USA', 'UK', 'PDF', 'SD']);
  const uniqueAcronyms = Array.from(new Set(acronymMatches)).filter((a) => !ignoredAcronyms.has(a));
  const undefinedAcronyms = uniqueAcronyms.filter((acr) => {
    const defPattern = new RegExp(`\\(${acr}[\\),\\s]|\\b${acr}\\s*\\([^)]+\\)`, 'g');
    return !defPattern.test(fullText);
  });

  const abstractMin = templateId === 'ieee' ? 120 : 140;
  const abstractMax = 260;
  const abstractOk = abstractWords >= abstractMin && abstractWords <= abstractMax;

  if (templateId === 'blank') {
    const readinessChecks: ReadinessCheckItem[] = [
      {
        id: 'figure-captions',
        label: 'Figure captions placed below images',
        passed: figureCount === 0 || figuresWithCaption === figureCount,
        statusText:
          figureCount === 0
            ? 'No figures'
            : figuresWithCaption === figureCount
              ? 'Passed'
              : 'Missing caption',
        detail:
          figureCount === 0
            ? 'Add figures via Import Figure when ready.'
            : `${figuresWithCaption} of ${figureCount} figures have captions.`,
      },
      {
        id: 'table-titles',
        label: 'Table titles placed above tables',
        passed: tableCount === 0 || tablesWithTitle === tableCount,
        statusText:
          tableCount === 0
            ? 'No tables'
            : tablesWithTitle === tableCount
              ? 'Passed'
              : 'Missing title',
        detail:
          tableCount === 0
            ? 'Add tables via Insert Table or Paste LaTeX.'
            : `${tablesWithTitle} of ${tableCount} tables have titles.`,
      },
      {
        id: 'blank-references',
        label: 'Bibliography references',
        passed: true,
        statusText: `${references.length} listed`,
        detail:
          references.length === 0
            ? 'Optional in Empty Paper mode; add references in the References tab or via \\bibitem in LaTeX.'
            : `${references.length} references in bibliography.`,
      },
    ];

    return {
      outline,
      wordCount: bodyWords,
      countedText: counted.join('\n'),
      paragraphCount,
      abstractWordCount: abstractWords,
      figureCount,
      tableCount,
      equationCount,
      readinessChecks,
    };
  }

  const readinessChecks: ReadinessCheckItem[] = [
    {
      id: 'abstract-length',
      label: `Abstract word count (${abstractMin}–${abstractMax} words)`,
      passed: abstractOk,
      statusText: abstractOk ? 'Passed' : abstractWords < abstractMin ? 'Too short' : 'Too long',
      detail: `Current abstract has ${abstractWords} words.`,
    },
    {
      id: 'min-references',
      label: 'Minimum 15 scholarly references',
      passed: references.length >= 15,
      statusText: references.length >= 15 ? 'Passed' : 'Needs more',
      detail: `${references.length} / 15 references in bibliography.`,
    },
    {
      id: 'figure-captions',
      label: 'Figure captions placed below images',
      passed: figureCount === 0 || figuresWithCaption === figureCount,
      statusText:
        figureCount === 0
          ? 'No figures'
          : figuresWithCaption === figureCount
            ? 'Passed'
            : 'Missing caption',
      detail:
        figureCount === 0
          ? 'Add figures via Import Figure when ready.'
          : `${figuresWithCaption} of ${figureCount} figures have captions.`,
    },
    {
      id: 'table-titles',
      label: 'Table titles placed above tables',
      passed: tableCount === 0 || tablesWithTitle === tableCount,
      statusText:
        tableCount === 0
          ? 'No tables'
          : tablesWithTitle === tableCount
            ? 'Passed'
            : 'Missing title',
      detail:
        tableCount === 0
          ? 'Add research tables via Insert Table.'
          : `${tablesWithTitle} of ${tableCount} tables have titles.`,
    },
    {
      id: 'defined-acronyms',
      label: 'Acronyms defined at first mention',
      passed: undefinedAcronyms.length === 0,
      statusText: undefinedAcronyms.length === 0 ? 'Passed' : `${undefinedAcronyms.length} undefined`,
      detail:
        undefinedAcronyms.length === 0
          ? 'All detected acronyms appear defined in parentheses.'
          : `Check definition for: ${undefinedAcronyms.slice(0, 5).join(', ')}`,
    },
  ];

  return {
    outline,
    wordCount: bodyWords,
    countedText: counted.join('\n'),
    paragraphCount,
    abstractWordCount: abstractWords,
    figureCount,
    tableCount,
    equationCount,
    readinessChecks,
  };
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

/**
 * Simple BibTeX entry parser so researchers can paste BibTeX blocks directly.
 */
export function parseBibtexEntries(bibtex: string): Omit<ReferenceItem, 'id'>[] {
  const results: Omit<ReferenceItem, 'id'>[] = [];
  const entries = bibtex.split(/@(?=\w+\s*\{)/).filter((s) => s.trim());

  for (const entry of entries) {
    const typeMatch = entry.match(/^(\w+)\s*\{/);
    const rawType = typeMatch ? typeMatch[1].toLowerCase() : 'article';
    const type: ReferenceItem['type'] =
      rawType === 'inproceedings' || rawType === 'conference'
        ? 'conference'
        : rawType === 'book'
          ? 'book'
          : rawType === 'misc' || rawType === 'online'
            ? 'web'
            : 'journal';

    const getField = (name: string): string => {
      const re = new RegExp(`${name}\\s*=\\s*(?:\\{([^{}]*(?:\\{[^{}]*\\}[^{}]*)*)\\}|"([^"]*)")`, 'i');
      const m = entry.match(re);
      return (m?.[1] || m?.[2] || '').replace(/[{}]/g, '').replace(/\s+/g, ' ').trim();
    };

    const title = getField('title');
    const authors = getField('author').replace(/\s+and\s+/gi, ', & ');
    const year = getField('year');
    const venue = getField('journal') || getField('booktitle') || getField('publisher');
    const volume = getField('volume');
    const pages = getField('pages');
    const doi = getField('doi');
    const details = [
      volume ? `vol. ${volume}` : '',
      pages ? `pp. ${pages}` : '',
      doi ? `doi: ${doi}` : '',
    ]
      .filter(Boolean)
      .join(', ');

    if (title || authors) {
      results.push({
        authors: authors || 'Unknown Author',
        year: year || '2025',
        title: title || 'Untitled Reference',
        venue: venue || 'Academic Venue',
        details,
        type,
      });
    }
  }
  return results;
}

function inferReferenceType(text: string): ReferenceItem['type'] {
  const lower = text.toLowerCase();
  if (
    /\b(proc\.|proceedings|conference|symposium|workshop|neurips|icml|iclr|cvpr|iccv|eccv|aaai|acl|emnlp|sigir|chi)\b/.test(
      lower
    )
  ) {
    return 'conference';
  }
  if (/\b(arxiv|preprint|http:\/\/|https:\/\/|website|retrieved from)\b/.test(lower)) {
    return 'web';
  }
  if (/\b(press|publisher|edition|ed\.|isbn|chapter|springer|wiley|mit press|cambridge|oxford)\b/.test(lower) && !/\bvol\.|journal|trans\./.test(lower)) {
    return 'book';
  }
  return 'journal';
}

/**
 * Parses a single pasted plain-text citation (IEEE, APA, MLA, Chicago, or generic)
 * into structured ReferenceItem fields while optionally preserving rawText.
 */
export function parseSingleCitationText(
  raw: string,
  keepRawText = true
): Omit<ReferenceItem, 'id'> | null {
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (!cleaned) return null;

  // Strip optional leading numbering like "[1] " or "1. "
  const body = cleaned
    .replace(/^\[\d+\]\s*/, '')
    .replace(/^\d+\.\s+(?=[A-Z\u00C0-\u024F"“])/, '')
    .trim();

  if (!body) return null;

  const yearMatch = body.match(/\b((?:19|20)\d{2})[a-z]?\b/);
  const extractedYear = yearMatch ? yearMatch[1] : 'n.d.';
  const type = inferReferenceType(body);

  let authors = '';
  let year = extractedYear;
  let title = '';
  let venue = '';
  let details = '';

  // Pattern 1: IEEE / Quoted title: Authors, "Title," Venue, details, Year.
  const quotedTitleMatch = body.match(/^(.*?)[,.]?\s*[“"]([^"”]+)[”"]\s*(.*)$/);
  // Pattern 2: APA / Author-Year: Authors (2024). Title. Venue, details.
  const apaMatch = body.match(/^(.*?)\s*\(((?:19|20)\d{2}[a-z]?|n\.d\.)\)\.?\s*(.*)$/i);

  if (quotedTitleMatch && quotedTitleMatch[2].trim().length >= 3) {
    authors = quotedTitleMatch[1].replace(/[,\s]+$/, '').trim();
    title = quotedTitleMatch[2].replace(/[,\s.]+$/, '').trim();
    let rest = quotedTitleMatch[3].replace(/^[,\s.]+/, '').trim();
    // Remove trailing year/period from rest for venue/details extraction
    rest = rest
      .replace(new RegExp(`[,\\s.]*\\b${year}\\b\\.?\\s*$`), '')
      .replace(/\.$/, '')
      .trim();

    if (rest) {
      const splitIdx = rest.search(/,\s*(?:vol\.|no\.|pp\.|p\.|doi:|https?:\/\/|\d+\s*\()/i);
      if (splitIdx > 0) {
        venue = rest.slice(0, splitIdx).replace(/^in\s+/i, '').trim();
        details = rest.slice(splitIdx + 1).trim();
      } else {
        venue = rest.replace(/^in\s+/i, '').trim();
      }
    }
  } else if (apaMatch) {
    authors = apaMatch[1].replace(/[,\s.]+$/, '').trim();
    year = apaMatch[2].replace(/[a-z]$/i, '');
    const rest = apaMatch[3].trim();
    const sentences = rest.split(/(?<=[.?!])\s+/);
    title = (sentences[0] || '').replace(/[.]+$/, '').trim();
    const afterTitle = sentences.slice(1).join(' ').trim();
    if (afterTitle) {
      const doiOrUrlMatch = afterTitle.match(/(https?:\/\/\S+|doi:\s*\S+)/i);
      const withoutLink = doiOrUrlMatch
        ? afterTitle.replace(doiOrUrlMatch[0], '').replace(/[.\s]+$/, '').trim()
        : afterTitle.replace(/[.\s]+$/, '').trim();
      const firstComma = withoutLink.indexOf(',');
      if (firstComma > 0) {
        venue = withoutLink.slice(0, firstComma).trim();
        const midDetails = withoutLink.slice(firstComma + 1).trim();
        details = [midDetails, doiOrUrlMatch?.[0] || ''].filter(Boolean).join(', ');
      } else {
        venue = withoutLink;
        details = doiOrUrlMatch?.[0] || '';
      }
    }
  } else {
    // Fallback: sentence/dot-based split
    const sentences = body.split(/\.\s+/).map((s) => s.trim()).filter(Boolean);
    if (sentences.length >= 2) {
      authors = sentences[0];
      title = sentences[1].replace(/\.$/, '');
      const rest = sentences.slice(2).join('. ');
      venue = rest.replace(new RegExp(`\\b${year}\\b`, 'g'), '').replace(/^[.,\s]+|[.,\s]+$/g, '');
    } else {
      authors = body.slice(0, Math.min(48, body.length));
      title = body;
    }
  }

  return {
    authors: authors || 'Unknown Author',
    year: year || 'n.d.',
    title: title || body,
    venue: venue || '',
    details: details || '',
    type,
    ...(keepRawText ? { rawText: body } : {}),
  };
}

/**
 * Splits pasted bibliography text (one or multiple citations, or BibTeX)
 * into ReferenceItem drafts.
 */
export function parsePastedCitations(
  input: string,
  keepRawText = true
): Omit<ReferenceItem, 'id'>[] {
  const trimmed = input.trim();
  if (!trimmed) return [];

  // Auto-detect BibTeX if pasted into the quick-paste box
  if (/@\w+\s*\{/.test(trimmed)) {
    const bib = parseBibtexEntries(trimmed);
    if (bib.length > 0) return bib;
  }

  const normalized = trimmed.replace(/\r\n/g, '\n');
  const hasBlankLines = /\n\s*\n/.test(normalized);

  let blocks: string[] = [];
  if (hasBlankLines) {
    const rawBlocks = normalized.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
    for (const block of rawBlocks) {
      const subLines = block.split('\n').map((l) => l.trim()).filter(Boolean);
      const looksLikeList =
        subLines.length > 1 &&
        subLines.every((l) => /^\[\d+\]|\d+[.)]\s/.test(l));
      if (looksLikeList) {
        blocks.push(...subLines);
      } else {
        blocks.push(subLines.join(' '));
      }
    }
  } else {
    const lines = normalized.split('\n').map((l) => l.trim()).filter(Boolean);
    for (const line of lines) {
      const isContinuation =
        blocks.length > 0 &&
        /^(https?:\/\/|doi:|pp\.|vol\.|retrieved\s+from)/i.test(line);
      if (isContinuation) {
        blocks[blocks.length - 1] = `${blocks[blocks.length - 1]} ${line}`;
      } else {
        blocks.push(line);
      }
    }
  }

  return blocks
    .map((b) => parseSingleCitationText(b, keepRawText))
    .filter((item): item is Omit<ReferenceItem, 'id'> => item !== null);
}
