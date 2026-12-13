import {
  AcademicTableData,
  FilenameMeta,
  PaperHeaderData,
  ReferenceItem,
  TemplateId,
} from '../types/paper';
import {
  createPrismaFlowchartDataUrl,
  createSampleScientificChartDataUrl,
} from '../utils/academicHelpers';

export const SAMPLE_IEEE_REFERENCES: ReferenceItem[] = [
  {
    id: 'ref-1',
    authors: 'M. Chiang and T. Zhang',
    year: '2016',
    title: 'Fog and IoT: An overview of research opportunities',
    venue: 'IEEE Internet of Things Journal',
    details: 'vol. 3, no. 6, pp. 854–864',
    type: 'journal',
  },
  {
    id: 'ref-2',
    authors: 'F. Tao, H. Zhang, A. Liu, and A. Y. C. Nee',
    year: '2019',
    title: 'Digital twin in industry: State-of-the-art',
    venue: 'IEEE Transactions on Industrial Informatics',
    details: 'vol. 15, no. 4, pp. 2405–2415',
    type: 'journal',
  },
  {
    id: 'ref-3',
    authors: 'Y. Mao, C. You, J. Zhang, K. Huang, and K. B. Letaief',
    year: '2017',
    title: 'A survey on mobile edge computing: The communication perspective',
    venue: 'IEEE Communications Surveys & Tutorials',
    details: 'vol. 19, no. 4, pp. 2322–2358',
    type: 'journal',
  },
  {
    id: 'ref-4',
    authors: 'P. Veličković, G. Cucurull, A. Casanova, A. Romero, P. Liò, and Y. Bengio',
    year: '2018',
    title: 'Graph attention networks',
    venue: 'Proc. International Conference on Learning Representations (ICLR)',
    details: 'pp. 1–12',
    type: 'conference',
  },
  {
    id: 'ref-5',
    authors: 'W. Shi, J. Cao, Q. Zhang, Y. Li, and L. Xu',
    year: '2016',
    title: 'Edge computing: Vision and challenges',
    venue: 'IEEE Internet of Things Journal',
    details: 'vol. 3, no. 5, pp. 637–646',
    type: 'journal',
  },
  {
    id: 'ref-6',
    authors: 'J. Schulman, F. Wolski, P. Dhariwal, A. Radford, and O. Klimov',
    year: '2017',
    title: 'Proximal policy optimization algorithms',
    venue: 'arXiv preprint arXiv:1707.06347',
    details: 'pp. 1–12',
    type: 'web',
  },
  {
    id: 'ref-7',
    authors: 'S. Wan, J. Lu, P. Fan, and K. B. Letaief',
    year: '2020',
    title: 'Toward big data processing in IoT: Path planning and resource management of UAV base stations',
    venue: 'IEEE Internet of Things Journal',
    details: 'vol. 7, no. 1, pp. 599–609',
    type: 'journal',
  },
  {
    id: 'ref-8',
    authors: 'L. Huang, S. Bi, and Y. J. Zhang',
    year: '2020',
    title: 'Deep reinforcement learning for online computation offloading in wireless powered mobile-edge computing networks',
    venue: 'IEEE Transactions on Mobile Computing',
    details: 'vol. 19, no. 11, pp. 2581–2593',
    type: 'journal',
  },
  {
    id: 'ref-9',
    authors: 'R. Minerva, G. M. Lee, and N. Crespi',
    year: '2020',
    title: 'Digital twin in the IoT context: A survey on technical features, scenarios, and architectural models',
    venue: 'Proceedings of the IEEE',
    details: 'vol. 108, no. 10, pp. 1785–1824',
    type: 'journal',
  },
  {
    id: 'ref-10',
    authors: 'K. Zhang, Y. Mao, S. Leng, Q. Zhao, L. Li, and X. Peng',
    year: '2016',
    title: 'Energy-efficient offloading for mobile edge computing in 5G heterogeneous networks',
    venue: 'IEEE Access',
    details: 'vol. 4, pp. 5896–5907',
    type: 'journal',
  },
  {
    id: 'ref-11',
    authors: 'H. Lu, C. Gu, F. Luo, W. Ding, and X. Liu',
    year: '2020',
    title: 'Optimization of lightweight task offloading strategy for mobile edge computing based on deep reinforcement learning',
    venue: 'Future Generation Computer Systems',
    details: 'vol. 102, pp. 847–861',
    type: 'journal',
  },
  {
    id: 'ref-12',
    authors: 'X. Chen, L. Jiao, W. Li, and X. Fu',
    year: '2016',
    title: 'Efficient multi-user computation offloading for mobile-edge cloud computing',
    venue: 'IEEE/ACM Transactions on Networking',
    details: 'vol. 24, no. 5, pp. 2795–2808',
    type: 'journal',
  },
  {
    id: 'ref-13',
    authors: 'T. N. Kipf and M. Welling',
    year: '2017',
    title: 'Semi-supervised classification with graph convolutional networks',
    venue: 'Proc. International Conference on Learning Representations (ICLR)',
    details: 'pp. 1–14',
    type: 'conference',
  },
  {
    id: 'ref-14',
    authors: 'Y. Dai, D. Xu, S. Maharjan, Z. Chen, Q. He, and Y. Zhang',
    year: '2019',
    title: 'Blockchain and deep reinforcement learning empowered intelligent 5G beyond',
    venue: 'IEEE Network',
    details: 'vol. 33, no. 3, pp. 10–17',
    type: 'journal',
  },
  {
    id: 'ref-15',
    authors: 'M. Grieves and J. Vickers',
    year: '2017',
    title: 'Digital twin: Mitigating unpredictable, undesirable emergent behavior in complex systems',
    venue: 'Transdisciplinary Perspectives on Complex Systems, Springer',
    details: 'pp. 85–113',
    type: 'book',
  },
];

export interface TemplateBundle {
  templateId: TemplateId;
  filenameMeta: FilenameMeta;
  references: ReferenceItem[];
  editorJson: Record<string, unknown>;
}

function makeCitation(refIds: string[]) {
  return { type: 'citationNode', attrs: { refIds } };
}

function makeEquation(latex: string) {
  return { type: 'academicEquation', attrs: { latex } };
}

function makeInlineEquation(latex: string) {
  return { type: 'inlineEquation', attrs: { latex } };
}

function makeAbstractNode(headerData: PaperHeaderData) {
  return {
    type: 'abstractBlock',
    attrs: {
      data: {
        abstract: headerData.abstract,
        structuredAbstract: headerData.structuredAbstract,
        keywords: headerData.keywords,
      },
    },
  };
}

/**
 * Clean, proper academic template skeletons matching official layout & empty/placeholder tables
 */
function buildBlankTemplateBundle(templateId: TemplateId): TemplateBundle {
  if (templateId === 'blank') {
    return {
      templateId: 'blank',
      filenameMeta: {
        conferenceTrack: 'Manuscript',
        lastName: 'AUTHOR',
        firstName: 'First',
        useAutoConvention: false,
        customTitle: 'Untitled_Document',
      },
      references: [],
      editorJson: {
        type: 'doc',
        content: [{ type: 'paragraph' }],
      },
    };
  }

  if (templateId === 'ieee') {
    const headerData: PaperHeaderData = {
      title: 'Paper Title',
      runningHead: 'PAPER TITLE',
      authors: [
        {
          id: 'a-1',
          name: 'First Author',
          superscript: '1, a*',
          affiliation: '1 Full address of first author, including country',
          email: 'aemail',
          isCorresponding: true,
        },
        {
          id: 'a-2',
          name: 'Second Author',
          superscript: '2, b',
          affiliation: '2 Full address of second author, including country',
          email: 'bemail',
        },
        {
          id: 'a-3',
          name: 'Third Author',
          superscript: '3, c',
          affiliation: '3 Full address of third author, including country',
          email: 'cemail',
        },
      ],
      correspondingNote: '* please mark the corresponding author with an asterisk',
      abstract:
        'This document is a template and already defines the basic components [title, abstract, keywords, introduction, methodology, results and discussion, conclusion, acknowledgment, references]. Replace this text with your 150–250 word abstract summarizing your research problem, methodology, key results, and conclusions.',
      structuredAbstract: { background: '', methods: '', results: '', conclusion: '' },
      keywords: 'component, formatting, style, styling, insert (key words)',
    };

    const ieeePlaceholderTable: AcademicTableData = {
      id: 'tbl-ieee-placeholder',
      title: 'TABLE TYPES STYLE',
      stylePreset: 'full-grid',
      span: 'column',
      headerRows: [
        [
          { text: 'Table Head', rowSpan: 2 },
          { text: 'Table Column Head', colSpan: 3 },
        ],
        [
          { text: 'Table column subhead' },
          { text: 'Subhead' },
          { text: 'Subhead' },
        ],
      ],
      rows: [
        ['copy', '', '', ''],
        ['', '', '', ''],
      ],
      highlightLastRow: false,
      footnote: '*Sample of a Table footnote. (Table footnote)',
    };

    return {
      templateId: 'ieee',
      filenameMeta: {
        conferenceTrack: 'IEEE_Conf_Track',
        lastName: 'LASTNAME',
        firstName: 'FirstName',
        useAutoConvention: true,
        customTitle: '',
      },
      references: [
        {
          id: 'ref-tpl-1',
          authors: 'G. Eason, B. Noble, and I. N. Sneddon',
          year: '1955',
          title: 'On certain integrals of Lipschitz-Hankel type involving products of Bessel functions',
          venue: 'Phil. Trans. Roy. Soc. London',
          details: 'vol. A247, pp. 529–551',
          type: 'journal',
        },
        {
          id: 'ref-tpl-2',
          authors: 'J. Clerk Maxwell',
          year: '1892',
          title: 'A Treatise on Electricity and Magnetism, 3rd ed.',
          venue: 'Oxford: Clarendon',
          details: 'vol. 2, pp. 68–73',
          type: 'book',
        },
      ],
      editorJson: {
        type: 'doc',
        content: [
          { type: 'paperHeader', attrs: { data: headerData } },
          makeAbstractNode(headerData),
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'I. INTRODUCTION' }] },
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'This template provides authors with the formatting specifications needed for preparing electronic versions of their papers. All margins, column widths, line spacing, and text fonts are built-in. Cite references consecutively in square brackets ',
              },
              makeCitation(['ref-tpl-1']),
              { type: 'text', text: '.' },
            ],
          },
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'II. METHODOLOGY' }] },
          { type: 'heading', attrs: { level: 3 }, content: [{ type: 'text', text: 'A. Subsection Heading' }] },
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'Define abbreviations and acronyms the first time they are used in the text, even after they have been defined in the abstract.',
              },
            ],
          },
          { type: 'heading', attrs: { level: 3 }, content: [{ type: 'text', text: 'B. Equations' }] },
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'Number equations consecutively with equation numbers in parentheses flush with the right margin, as in (1):',
              },
            ],
          },
          makeEquation('a + b = c'),
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'III. RESULTS AND DISCUSSION' }] },
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'Place figures and tables at the top or bottom of columns. Table captions appear above tables; figure captions appear below figures.',
              },
            ],
          },
          { type: 'academicTable', attrs: ieeePlaceholderTable },
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'IV. CONCLUSION' }] },
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'Summarize your findings, contributions, and future work here.',
              },
            ],
          },
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'ACKNOWLEDGMENT' }] },
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'The preferred spelling of the word "acknowledgment" in America is without an "e" after the "g". Put sponsor acknowledgments here.',
              },
            ],
          },
          { type: 'referencesBlock', attrs: {} },
        ],
      },
    };
  }

  if (templateId === 'imrad') {
    const headerData: PaperHeaderData = {
      title: 'Empirical Research Study Title',
      runningHead: 'EMPIRICAL RESEARCH STUDY TITLE',
      authors: [
        {
          id: 'a-1',
          name: 'First Author Name',
          superscript: '1*',
          affiliation: '1 Department, Institution, City, Country',
          email: 'author@institution.edu',
          isCorresponding: true,
        },
      ],
      correspondingNote: '*Corresponding author: author@institution.edu',
      abstract: '',
      structuredAbstract: {
        background: 'State the study context and research objective.',
        methods: 'Describe study design, sample size, and analytical procedures.',
        results: 'Report primary quantitative or qualitative outcomes.',
        conclusion: 'State the main takeaway and implications.',
      },
      keywords: 'keyword 1, keyword 2, keyword 3, keyword 4',
    };

    return {
      templateId: 'imrad',
      filenameMeta: {
        conferenceTrack: 'IMRaD_Manuscript',
        lastName: 'AUTHOR',
        firstName: 'First',
        useAutoConvention: true,
        customTitle: '',
      },
      references: [],
      editorJson: {
        type: 'doc',
        content: [
          { type: 'paperHeader', attrs: { data: headerData } },
          makeAbstractNode(headerData),
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: '1. Introduction' }] },
          { type: 'paragraph', content: [{ type: 'text', text: 'Provide background rationale, research gap, and explicit hypotheses.' }] },
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: '2. Literature Review' }] },
          { type: 'paragraph', content: [{ type: 'text', text: 'Synthesize theoretical foundations and relevant prior empirical studies.' }] },
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: '3. Materials and Methods' }] },
          { type: 'paragraph', content: [{ type: 'text', text: 'Detail participants, apparatus, experimental protocol, and statistical tests.' }] },
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: '4. Results' }] },
          { type: 'paragraph', content: [{ type: 'text', text: 'Report findings objectively using tables and figures.' }] },
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: '5. Discussion' }] },
          { type: 'paragraph', content: [{ type: 'text', text: 'Interpret outcomes in relation to prior work and acknowledge limitations.' }] },
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: '6. Conclusion' }] },
          { type: 'paragraph', content: [{ type: 'text', text: 'Conclude with principal contributions and practical implications.' }] },
          { type: 'referencesBlock', attrs: {} },
        ],
      },
    };
  }

  if (templateId === 'apa') {
    const headerData: PaperHeaderData = {
      title: 'Full Title of the Manuscript in Title Case',
      runningHead: 'SHORTENED TITLE IN ALL CAPS',
      authors: [
        {
          id: 'a-1',
          name: 'Author First M. Last',
          superscript: '',
          affiliation: 'Department of Psychology, University Name',
          email: 'author@university.edu',
          isCorresponding: true,
        },
      ],
      correspondingNote:
        'Correspondence concerning this article should be addressed to Author Name, Department of Psychology, University Name. Email: author@university.edu',
      abstract:
        'Write a single, unindented paragraph of 150 to 250 words summarizing your paper’s purpose, participants, methodology, key results, and conclusions in double-spaced 12-point Times New Roman.',
      structuredAbstract: { background: '', methods: '', results: '', conclusion: '' },
      keywords: 'keyword one, keyword two, keyword three',
    };

    return {
      templateId: 'apa',
      filenameMeta: {
        conferenceTrack: 'APA7_Manuscript',
        lastName: 'LAST',
        firstName: 'Author',
        useAutoConvention: true,
        customTitle: '',
      },
      references: [],
      editorJson: {
        type: 'doc',
        content: [
          { type: 'paperHeader', attrs: { data: headerData } },
          makeAbstractNode(headerData),
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Full Title of the Manuscript in Title Case' }] },
          { type: 'paragraph', content: [{ type: 'text', text: 'Begin the introduction directly below the centered bold paper title without an "Introduction" heading, per APA 7th Edition guidelines. All body paragraphs use a 0.5-inch first-line indent and double spacing.' }] },
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Method' }] },
          { type: 'heading', attrs: { level: 3 }, content: [{ type: 'text', text: 'Participants' }] },
          { type: 'paragraph', content: [{ type: 'text', text: 'Describe participant demographics, sampling strategy, and ethical approval.' }] },
          { type: 'heading', attrs: { level: 3 }, content: [{ type: 'text', text: 'Procedure' }] },
          { type: 'paragraph', content: [{ type: 'text', text: 'Outline experimental conditions, instruments, and data collection procedures.' }] },
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Results' }] },
          { type: 'paragraph', content: [{ type: 'text', text: 'Present descriptive and inferential statistical outcomes.' }] },
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Discussion' }] },
          { type: 'paragraph', content: [{ type: 'text', text: 'Interpret findings, limitations, and implications for future research.' }] },
          { type: 'referencesBlock', attrs: {} },
        ],
      },
    };
  }

  // SLR: Clean Skeleton with clean empty/placeholder Literature Gap Matrix
  const slrHeader: PaperHeaderData = {
    title: 'Systematic Literature Review Title',
    runningHead: 'SYSTEMATIC LITERATURE REVIEW',
    authors: [
      {
        id: 'a-1',
        name: 'First Author Name',
        superscript: '1*',
        affiliation: '1 School or Department, University Name',
        email: 'author@university.edu',
        isCorresponding: true,
      },
    ],
    correspondingNote: '*Corresponding author: author@university.edu',
    abstract:
      'Summarize the review scope, PRISMA 2020 search protocol, databases queried, number of included studies, thematic taxonomy, and principal research gaps.',
    structuredAbstract: { background: '', methods: '', results: '', conclusion: '' },
    keywords: 'systematic literature review, PRISMA, thematic taxonomy, research gaps',
  };

  const blankGapMatrix: AcademicTableData = {
    id: 'tbl-slr-blank',
    title: 'Literature Comparison and Gap Matrix',
    stylePreset: 'gap-matrix',
    span: 'full',
    headerRows: [
      [
        { text: 'Study / Framework' },
        { text: 'Criterion 1' },
        { text: 'Criterion 2' },
        { text: 'Criterion 3' },
        { text: 'Criterion 4' },
      ],
    ],
    rows: [
      ['Study 1 [1]', '✗', '✗', '✗', '✗'],
      ['Study 2 [2]', '✗', '✗', '✗', '✗'],
      ['Proposed System', '✓', '✓', '✓', '✓'],
    ],
    highlightLastRow: true,
    footnote: 'a Click any ✓ or ✗ cell to toggle coverage.',
  };

  return {
    templateId: 'slr',
    filenameMeta: {
      conferenceTrack: 'SLR_Manuscript',
      lastName: 'AUTHOR',
      firstName: 'First',
      useAutoConvention: true,
      customTitle: '',
    },
    references: [],
    editorJson: {
      type: 'doc',
      content: [
        { type: 'paperHeader', attrs: { data: slrHeader } },
        makeAbstractNode(slrHeader),
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: '1. Review Protocol and Research Questions' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Define the PRISMA 2020 protocol, eligibility criteria, and explicit research questions (RQ1, RQ2, RQ3).' }] },
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: '2. Search Strategy and Study Selection' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Document bibliographic databases, Boolean search strings, and screening counts.' }] },
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: '3. Thematic Taxonomy' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Organize included primary studies into thematic dimensions.' }] },
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: '4. Literature Gap Matrix' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Table 1 compares primary studies across key evaluation dimensions.' }] },
        { type: 'academicTable', attrs: blankGapMatrix },
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: '5. Future Research Agenda and Conclusion' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Synthesize open challenges and future research directions.' }] },
        { type: 'referencesBlock', attrs: {} },
      ],
    },
  };
}

/**
 * Full populated sample papers (optional via "Sample Paper" in Template Switcher)
 */
export function buildTemplateBundle(
  templateId: TemplateId,
  variant: 'blank' | 'sample' = 'blank'
): TemplateBundle {
  if (variant === 'blank') {
    return buildBlankTemplateBundle(templateId);
  }

  if (templateId === 'ieee') {
    const headerData: PaperHeaderData = {
      title:
        'Adaptive Edge-Cloud Task Offloading for Low-Latency Industrial IoT Digital Twins via Graph Attention Reinforcement Learning',
      runningHead: 'ADAPTIVE EDGE-CLOUD TASK OFFLOADING FOR IIOT DIGITAL TWINS',
      authors: [
        {
          id: 'a-1',
          name: 'Elena M. Vance',
          superscript: '1, a*',
          affiliation: '1 Dept. of Electrical & Computer Engineering, Horizon Institute of Technology',
          email: 'e.vance@horizon-tech.edu',
          isCorresponding: true,
        },
        {
          id: 'a-2',
          name: 'Kenji Takahashi',
          superscript: '2, b',
          affiliation: '2 Smart Manufacturing Systems Lab, Osaka Precision University',
          email: 'k.takahashi@opu.ac.jp',
        },
        {
          id: 'a-3',
          name: 'Marcus R. Holloway',
          superscript: '1, c',
          affiliation: '1 Dept. of Electrical & Computer Engineering, Horizon Institute of Technology',
          email: 'm.holloway@horizon-tech.edu',
        },
      ],
      correspondingNote:
        '*Corresponding author: Elena M. Vance (e.vance@horizon-tech.edu). Manuscript received December 2026.',
      abstract:
        'Industrial Internet of Things (IIoT) deployments increasingly rely on real-time Digital Twin (DT) synchronization to detect equipment anomalies and optimize closed-loop manufacturing control. However, offloading high-frequency telemetry and physics-informed state estimation workloads across heterogeneous edge servers and remote cloud data centers remains challenging under stochastic wireless interference and fluctuating compute queues. In this paper, we formulate the multi-tier task offloading and bandwidth allocation problem as a topology-aware Markov Decision Process (MDP) that jointly minimizes end-to-end synchronization latency and energy consumption. We propose Graph Attention Proximal Policy Optimization (GAT-PPO), a deep reinforcement learning scheduler that encodes time-varying edge-node dependencies through multi-head graph attention layers before deriving continuous offloading ratios. Extensive trace-driven simulations using real-world smart-factory telemetry demonstrate that GAT-PPO reduces 95th-percentile latency by 34.8% compared with Deep Q-Network (DQN) baselines and sustains sub-25 ms digital twin synchronization under bursty arrival loads of up to 125 tasks/s.',
      structuredAbstract: {
        background: '',
        methods: '',
        results: '',
        conclusion: '',
      },
      keywords:
        'Industrial Internet of Things (IIoT), Digital Twin (DT), Multi-Access Edge Computing (MEC), Graph Attention Network (GAT), Proximal Policy Optimization (PPO)',
    };

    const perfTable: AcademicTableData = {
      id: 'tbl-ieee-1',
      title: 'Performance Comparison Across Offloading Algorithms at 100 Tasks/s',
      stylePreset: 'booktabs',
      span: 'column',
      headerRows: [
        [
          { text: 'Scheduler' },
          { text: 'Latency (ms)' },
          { text: 'Energy (mJ)' },
          { text: 'SLA Hit (%)' },
        ],
      ],
      rows: [
        ['Local Execution', '89.4 ± 6.2', '412.5', '61.3'],
        ['Cloud-Only [5]', '76.8 ± 8.9', '298.0', '72.4'],
        ['Greedy Heuristic [12]', '54.2 ± 4.7', '264.1', '83.9'],
        ['Standard DQN [11]', '43.6 ± 3.9', '231.8', '89.2'],
        ['GAT-PPO (Proposed)', '24.1 ± 1.8', '184.4', '98.7'],
      ],
      highlightLastRow: true,
      footnote: 'a SLA Hit denotes tasks completing within the 30 ms Digital Twin synchronization deadline.',
    };

    return {
      templateId: 'ieee',
      filenameMeta: {
        conferenceTrack: 'IEEE_IIoT_Track',
        lastName: 'VANCE',
        firstName: 'Elena',
        useAutoConvention: true,
        customTitle: '',
      },
      references: SAMPLE_IEEE_REFERENCES,
      editorJson: {
        type: 'doc',
        content: [
          { type: 'paperHeader', attrs: { data: headerData } },
          makeAbstractNode(headerData),
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'I. INTRODUCTION' }] },
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'Modern cyber-physical production lines depend on Industrial Internet of Things (IIoT) sensor fabrics to maintain continuous situational awareness ',
              },
              makeCitation(['ref-1']),
              {
                type: 'text',
                text: '. By coupling physical machinery with synchronized virtual replicas—commonly termed Digital Twins (DT)—plant operators can predict thermal drift, schedule preventative maintenance, and execute closed-loop actuation ',
              },
              makeCitation(['ref-2', 'ref-9', 'ref-15']),
              {
                type: 'text',
                text: '. Maintaining fidelity between physical state transitions and virtual simulation requires bounded end-to-end telemetry processing below strict Service Level Agreement (SLA) deadlines.',
              },
            ],
          },
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'Multi-Access Edge Computing (MEC) brings compute capacity closer to factory floor gateways, mitigating wide-area backhaul congestion ',
              },
              makeCitation(['ref-3', 'ref-5']),
              {
                type: 'text',
                text: '. Nevertheless, individual edge servers possess heterogeneous CPU capacities and face bursty arrivals from neighboring robotic cells. Static heuristics fail to adapt when wireless channel gains degrade or queue backlogs spike ',
              },
              makeCitation(['ref-10', 'ref-12']),
              {
                type: 'text',
                text: '. To address this, we introduce a Graph Attention Network (GAT) encoder coupled with Proximal Policy Optimization (PPO) to capture dynamic edge-cloud topology in real time.',
              },
            ],
          },
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'II. RELATED WORK' }] },
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'Early computation offloading frameworks formulated task partitioning as mixed-integer nonlinear programs solved via convex relaxation ',
              },
              makeCitation(['ref-12']),
              {
                type: 'text',
                text: '. While mathematically rigorous for static snapshots, iterative solvers incur excessive decision overhead under rapid channel fading ',
              },
              makeCitation(['ref-7']),
              {
                type: 'text',
                text: '. Subsequent studies adopted Deep Q-Network (DQN) policies for online offloading ',
              },
              makeCitation(['ref-8', 'ref-11']),
              {
                type: 'text',
                text: ', yet flat multilayer perceptrons overlook spatial correlations across neighboring MEC nodes. Recent advances in Graph Convolutional Networks (GCN) ',
              },
              makeCitation(['ref-13']),
              {
                type: 'text',
                text: ' and Graph Attention Networks (GAT) ',
              },
              makeCitation(['ref-4']),
              {
                type: 'text',
                text: ' offer permutation-invariant relational representations well suited for dynamic industrial topologies ',
              },
              makeCitation(['ref-14']),
              { type: 'text', text: '.' },
            ],
          },
          {
            type: 'heading',
            attrs: { level: 2 },
            content: [{ type: 'text', text: 'III. THEORETICAL BACKGROUND' }],
          },
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'Consider a hierarchical IIoT cluster comprising ',
              },
              makeInlineEquation('N'),
              {
                type: 'text',
                text: ' sensor gateways and ',
              },
              makeInlineEquation('M'),
              {
                type: 'text',
                text: ' MEC servers interconnected via gigabit industrial backhaul. At discrete slot ',
              },
              makeInlineEquation('t'),
              {
                type: 'text',
                text: ', each gateway generates a twin-sync task characterized by input payload ',
              },
              makeInlineEquation('D_i(t)'),
              {
                type: 'text',
                text: ' and CPU cycle requirement ',
              },
              makeInlineEquation('C_i(t)'),
              {
                type: 'text',
                text: '. The total weighted system cost combining normalized latency and energy expenditure is formulated as:',
              },
            ],
          },
          makeEquation(
            '\\mathcal{J}(\\pi) = \\mathbb{E}_{\\tau \\sim \\pi} \\left[ \\sum_{t=0}^{T} \\gamma^t \\sum_{i=1}^{N} \\left( \\alpha \\frac{L_i(t)}{L_{\\max}} + (1 - \\alpha) \\frac{E_i(t)}{E_{\\max}} \\right) \\right]'
          ),
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'where ',
              },
              makeInlineEquation('\\alpha \\in [0, 1]'),
              {
                type: 'text',
                text: ' balances latency sensitivity against device battery conservation and ',
              },
              makeInlineEquation('\\gamma'),
              {
                type: 'text',
                text: ' denotes the MDP discount factor.',
              },
            ],
          },
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'IV. METHODOLOGY' }] },
          { type: 'heading', attrs: { level: 3 }, content: [{ type: 'text', text: 'A. Graph Attention State Encoder' }] },
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'Our proposed Graph Attention Proximal Policy Optimization (GAT-PPO) agent represents the edge-cloud cluster as an attributed graph ',
              },
              makeInlineEquation('G_t = (V, E_t)'),
              {
                type: 'text',
                text: '. Node embeddings aggregate neighbor queue lengths and wireless Signal-to-Interference-plus-Noise Ratio (SINR) states via scaled dot-product attention ',
              },
              makeCitation(['ref-4']),
              {
                type: 'text',
                text: '. Policy updates employ the clipped surrogate objective of Proximal Policy Optimization (PPO) ',
              },
              makeCitation(['ref-6']),
              {
                type: 'text',
                text: ' to ensure monotonic improvement without destructive policy divergence.',
              },
            ],
          },
          {
            type: 'heading',
            attrs: { level: 2 },
            content: [{ type: 'text', text: 'V. RESULTS AND DISCUSSION' }],
          },
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'We evaluated GAT-PPO across sensor arrival rates ranging from 10 to 125 tasks/s. As illustrated in Fig. 1, cloud-only offloading saturates rapidly beyond 50 tasks/s due to backhaul serialization delays, whereas GAT-PPO maintains an average end-to-end latency of 24.1 ms at 100 tasks/s.',
              },
            ],
          },
          {
            type: 'academicFigure',
            attrs: {
              id: 'fig-ieee-1',
              src: createSampleScientificChartDataUrl(),
              caption:
                'End-to-end task latency versus concurrent IIoT sensor arrival rate comparing Cloud-Only, DQN, and proposed GAT-PPO schedulers.',
              widthMode: '100%',
              alt: 'Latency vs sensor arrival rate chart',
            },
          },
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'Table I summarizes quantitative latency, energy, and SLA compliance metrics at peak industrial load. Notably, GAT-PPO achieves a 98.7% SLA hit rate while reducing radio-interface energy consumption by 20.4% relative to standard DQN.',
              },
            ],
          },
          {
            type: 'academicTable',
            attrs: perfTable,
          },
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'VI. CONCLUSION' }] },
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'This paper presented GAT-PPO, a topology-aware reinforcement learning scheduler for low-latency Industrial IoT Digital Twins. By encoding heterogeneous edge queue dynamics with multi-head graph attention, the framework outperforms cloud-only and DQN baselines across both latency and energy dimensions. Future work will extend the scheduler to federated multi-plant deployments.',
              },
            ],
          },
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'ACKNOWLEDGMENT' }] },
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'The authors thank the Smart Manufacturing Systems Lab for providing anonymized telemetry traces used in the experimental testbed.',
              },
            ],
          },
          { type: 'referencesBlock', attrs: {} },
        ],
      },
    };
  }

  if (templateId === 'imrad') {
    const headerData: PaperHeaderData = {
      title: 'Effects of Spaced Retrieval Practice on Undergraduate Statistical Reasoning: A Randomized Controlled Trial',
      runningHead: 'SPACED RETRIEVAL PRACTICE AND STATISTICAL REASONING',
      authors: [
        {
          id: 'a-1',
          name: 'Claire E. Lindqvist',
          superscript: '1*',
          affiliation: '1 Department of Educational Psychology, Northfield University',
          email: 'c.lindqvist@northfield.edu',
          isCorresponding: true,
        },
        {
          id: 'a-2',
          name: 'David O. Mensah',
          superscript: '2',
          affiliation: '2 Center for Quantitative Methods, Northfield University',
          email: 'd.mensah@northfield.edu',
        },
      ],
      correspondingNote: '*Corresponding author: Claire E. Lindqvist (c.lindqvist@northfield.edu).',
      abstract: '',
      structuredAbstract: {
        background:
          'Introductory statistics courses frequently observe rapid post-exam knowledge decay, particularly when students rely on massed problem-set review prior to summative assessments.',
        methods:
          'We conducted a 12-week randomized controlled trial (N = 214) assigning undergraduate cohorts to either weekly spaced retrieval micro-quizzes (intervention) or equivalent-duration massed review sessions (control).',
        results:
          'At the 6-week delayed retention assessment, the spaced retrieval cohort demonstrated significantly higher conceptual inference scores (M = 81.4%, SD = 7.9) than the control group (M = 68.2%, SD = 10.4), t(212) = 10.42, p < .001, d = 1.42.',
        conclusion:
          'Integrating low-stakes spaced retrieval intervals into quantitative curricula yields durable transfer gains without increasing total instructional hours.',
      },
      keywords: 'Spaced retrieval, statistical reasoning, randomized controlled trial, delayed retention, STEM pedagogy',
    };

    const groupedTable: AcademicTableData = {
      id: 'tbl-imrad-1',
      title: 'Delayed Retention and Transfer Performance by Instructional Condition',
      stylePreset: 'grouped-ablation',
      span: 'full',
      headerRows: [
        [
          { text: 'Assessment Measure', rowSpan: 2 },
          { text: 'Spaced Retrieval (n = 108)', colSpan: 2 },
          { text: 'Massed Review (n = 106)', colSpan: 2 },
          { text: 'Effect Size (d)', rowSpan: 2 },
        ],
        [
          { text: 'Mean (%)' },
          { text: 'SD' },
          { text: 'Mean (%)' },
          { text: 'SD' },
        ],
      ],
      rows: [
        ['Immediate Post-Test', '84.6', '6.8', '82.1', '7.4', '0.35'],
        ['6-Week Delayed Retention', '81.4', '7.9', '68.2', '10.4', '1.42'],
        ['Novel Hypothesis Transfer', '77.8', '8.5', '63.9', '11.1', '1.41'],
      ],
      highlightLastRow: false,
      footnote: 'a All p-values < .001 for delayed retention and transfer comparisons via Welch two-sample t-test.',
    };

    return {
      templateId: 'imrad',
      filenameMeta: {
        conferenceTrack: 'J_EdPsych_IMRaD',
        lastName: 'LINDQVIST',
        firstName: 'Claire',
        useAutoConvention: true,
        customTitle: '',
      },
      references: SAMPLE_IEEE_REFERENCES.slice(0, 6),
      editorJson: {
        type: 'doc',
        content: [
          { type: 'paperHeader', attrs: { data: headerData } },
          makeAbstractNode(headerData),
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: '1. Introduction' }] },
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'Developing durable statistical literacy requires learners to distinguish sampling variability from deterministic noise across unfamiliar experimental contexts. Prior instructional research indicates that massed homework blocks inflate short-term fluency while masking fragile long-term retention ',
              },
              makeCitation(['ref-1']),
              { type: 'text', text: '.' },
            ],
          },
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: '2. Literature Review' }] },
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'Testing-effect studies in cognitive psychology demonstrate that active memory retrieval strengthens associative pathways more effectively than passive restudy ',
              },
              makeCitation(['ref-2', 'ref-3']),
              {
                type: 'text',
                text: '. However, empirical validation within multi-week quantitative inference courses remains comparatively sparse.',
              },
            ],
          },
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: '3. Materials and Methods' }] },
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'Participants (N = 214) were enrolled across four laboratory sections and randomized via stratified block assignment. Weekly retention decay was modeled using the standardized gain metric:',
              },
            ],
          },
          makeEquation('g = \\frac{\\bar{X}_{\\text{delayed}} - \\bar{X}_{\\text{pre}}}{\\sqrt{(s_1^2 + s_2^2)/2}}'),
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: '4. Results' }] },
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'Table 1 presents descriptive statistics and Cohen’s d effect sizes across immediate and delayed assessments. While immediate post-test scores differed modestly, the spaced retrieval group retained 96.2% of initial mastery at week 6.',
              },
            ],
          },
          { type: 'academicTable', attrs: groupedTable },
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: '5. Discussion' }] },
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'The large effect observed on novel hypothesis transfer suggests that distributed retrieval strengthens structural problem schemas rather than rote formula recall.',
              },
            ],
          },
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: '6. Conclusion' }] },
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'Replacing end-of-unit cramming packets with brief, distributed retrieval prompts offers a scalable pedagogical intervention for quantitative courses.',
              },
            ],
          },
          { type: 'referencesBlock', attrs: {} },
        ],
      },
    };
  }

  if (templateId === 'apa') {
    const headerData: PaperHeaderData = {
      title: 'Algorithmic Transparency and Clinician Trust in Diagnostic Decision Support Systems',
      runningHead: 'ALGORITHMIC TRANSPARENCY AND CLINICIAN TRUST',
      authors: [
        {
          id: 'a-1',
          name: 'Hannah R. Sato',
          superscript: '1*',
          affiliation: '1 Department of Health Informatics, Pacific Coast University',
          email: 'hsato@pacificcoast.edu',
          isCorresponding: true,
        },
      ],
      correspondingNote: 'Correspondence concerning this article should be addressed to Hannah R. Sato (hsato@pacificcoast.edu).',
      abstract:
        'Clinical decision support systems (CDSS) powered by machine learning increasingly assist physicians in early sepsis triage and diagnostic imaging interpretation. Yet opaque black-box risk scores often provoke either automation bias or outright clinician skepticism. This study examines how calibrated uncertainty intervals and feature-attribution rationales influence clinician trust calibration across 64 emergency medicine residents evaluating simulated patient vignettes. Mixed-effects modeling indicates that presenting calibrated confidence intervals alongside concise physiological feature attributions improves appropriate reliance by 28.4% without prolonging decision time. Implications for human-centered clinical interface governance are discussed.',
      structuredAbstract: {
        background: '',
        methods: '',
        results: '',
        conclusion: '',
      },
      keywords: 'clinical decision support, explainable artificial intelligence, trust calibration, human-computer interaction',
    };

    return {
      templateId: 'apa',
      filenameMeta: {
        conferenceTrack: 'APA_Health_Informatics',
        lastName: 'SATO',
        firstName: 'Hannah',
        useAutoConvention: true,
        customTitle: '',
      },
      references: SAMPLE_IEEE_REFERENCES.slice(0, 6),
      editorJson: {
        type: 'doc',
        content: [
          { type: 'paperHeader', attrs: { data: headerData } },
          makeAbstractNode(headerData),
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Algorithmic Transparency and Clinician Trust in Diagnostic Decision Support Systems' }] },
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'Diagnostic decision support tools promise earlier detection of acute physiological deterioration in high-volume emergency departments ',
              },
              makeCitation(['ref-2', 'ref-5']),
              {
                type: 'text',
                text: '. However, adoption studies consistently report that clinicians disregard opaque algorithmic alerts when model reasoning cannot be reconciled with bedside clinical intuition.',
              },
            ],
          },
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Method' }] },
          { type: 'heading', attrs: { level: 3 }, content: [{ type: 'text', text: 'Participants and Design' }] },
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'Sixty-four emergency medicine residents completed 18 structured triage vignettes under three interface conditions: point-estimate risk score only, calibrated uncertainty interval, and uncertainty interval paired with local feature attributions.',
              },
            ],
          },
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Results and Discussion' }] },
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'Clinicians exposed to calibrated uncertainty displays demonstrated superior appropriate reliance on correct recommendations while overriding miscalibrated edge-case alerts significantly faster than control participants ',
              },
              makeCitation(['ref-4']),
              { type: 'text', text: '.' },
            ],
          },
          { type: 'referencesBlock', attrs: {} },
        ],
      },
    };
  }

  // SLR Sample Paper
  const slrHeader: PaperHeaderData = {
    title: 'A Systematic Literature Review of Federated Learning Architectures for Privacy-Preserving Healthcare Analytics',
    runningHead: 'SYSTEMATIC REVIEW: FEDERATED LEARNING IN HEALTHCARE',
    authors: [
      {
        id: 'a-1',
        name: 'Arjun Patel',
        superscript: '1*',
        affiliation: '1 School of Computing & Data Science, Meridian University',
        email: 'a.patel@meridian.edu',
        isCorresponding: true,
      },
      {
        id: 'a-2',
        name: 'Sofia Morales',
        superscript: '1',
        affiliation: '1 School of Computing & Data Science, Meridian University',
        email: 's.morales@meridian.edu',
      },
    ],
    correspondingNote: '*Corresponding author: Arjun Patel (a.patel@meridian.edu).',
    abstract:
      'Federated Learning (FL) enables collaborative multi-hospital model training without centralizing sensitive electronic health records. Despite rapid growth in biomedical FL prototypes, existing surveys rarely synthesize cross-cutting gaps spanning non-independent and identically distributed (non-IID) data heterogeneity, formal differential privacy guarantees, Byzantine resilience, and clinical regulatory auditability. Following PRISMA 2020 guidelines, we screen 1,420 peer-reviewed records across IEEE Xplore, PubMed, ACM Digital Library, and Scopus (2019–2026), retaining 68 primary studies. We introduce a four-dimensional thematic taxonomy and construct a comparative Literature Gap Matrix that isolates unresolved bottlenecks for production hospital consortia.',
    structuredAbstract: {
      background: '',
      methods: '',
      results: '',
      conclusion: '',
    },
    keywords: 'Systematic Literature Review (SLR), Federated Learning (FL), Differential Privacy (DP), Healthcare Analytics, PRISMA',
  };

  const gapMatrixTable: AcademicTableData = {
    id: 'tbl-slr-1',
    title: 'Literature Comparison and Gap Matrix of Cross-Silo Healthcare Federated Learning Studies',
    stylePreset: 'gap-matrix',
    span: 'full',
    headerRows: [
      [
        { text: 'Study / Framework' },
        { text: 'Non-IID Mitigation' },
        { text: 'Differential Privacy' },
        { text: 'Byzantine Defense' },
        { text: 'Fairness Audit' },
        { text: 'Clinical Validation' },
      ],
    ],
    rows: [
      ['McMahan et al. (FedAvg) [1]', '✗', '✗', '✗', '✗', '✗'],
      ['Li et al. (FedProx) [3]', '✓', '✗', '✗', '✗', '✗'],
      ['Truex et al. (Hybrid-DP) [7]', '✗', '✓', '✗', '✗', '✓'],
      ['Blanchard et al. (Krum) [10]', '✗', '✗', '✓', '✗', '✗'],
      ['Kaissis et al. (PriMIA) [14]', '✓', '✓', '✗', '✗', '✓'],
      ['Proposed Taxonomy Target', '✓', '✓', '✓', '✓', '✓'],
    ],
    highlightLastRow: true,
    footnote: 'a Click any ✓ or ✗ cell directly inside the editor to toggle capability coverage.',
  };

  const searchTable: AcademicTableData = {
    id: 'tbl-slr-search',
    title: 'Database Search Strings and Screening Record Yield (2019–2026)',
    stylePreset: 'full-grid',
    span: 'full',
    headerRows: [
      [
        { text: 'Database' },
        { text: 'Boolean Search Query' },
        { text: 'Filters' },
        { text: 'Records' },
      ],
    ],
    rows: [
      ['IEEE Xplore', '("federated learning") AND ("healthcare" OR "EHR")', 'Journals & Conf.', '480'],
      ['PubMed', '("federated learning"[TiAb]) AND ("clinical" OR "medical")', 'English, Peer-Rev.', '390'],
      ['ACM DL', 'Abstract:("federated learning") AND ("privacy" OR "non-IID")', '2019–2026', '295'],
      ['Scopus', 'TITLE-ABS-KEY("federated learning" AND "medical")', 'Article / Review', '255'],
    ],
    highlightLastRow: false,
    footnote: 'a Combined raw yield = 1,420 records prior to 312 duplicate removals.',
  };

  return {
    templateId: 'slr',
    filenameMeta: {
      conferenceTrack: 'SLR_Healthcare_FL',
      lastName: 'PATEL',
      firstName: 'Arjun',
      useAutoConvention: true,
      customTitle: '',
    },
    references: SAMPLE_IEEE_REFERENCES.slice(0, 10),
    editorJson: {
      type: 'doc',
      content: [
        { type: 'paperHeader', attrs: { data: slrHeader } },
        makeAbstractNode(slrHeader),
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: '1. Review Protocol and Research Questions' }] },
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: 'This Systematic Literature Review (SLR) adheres to the Preferred Reporting Items for Systematic Reviews and Meta-Analyses (PRISMA 2020) protocol. Three primary research questions guide the synthesis: (RQ1) How do existing FL frameworks mitigate cross-hospital non-IID label skew? (RQ2) Which privacy-accounting mechanisms bound patient re-identification risk? (RQ3) What operational gaps remain prior to multi-center clinical deployment?',
            },
          ],
        },
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: '2. Search Strategy and PRISMA Selection' }] },
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: 'Boolean queries were executed across four bibliographic databases as summarized in Table 1. Following duplicate removal and two-stage screening (Fig. 1), 68 primary empirical studies were retained for thematic extraction ',
            },
            makeCitation(['ref-1', 'ref-3', 'ref-7']),
            { type: 'text', text: '.' },
          ],
        },
        { type: 'academicTable', attrs: searchTable },
        {
          type: 'academicFigure',
          attrs: {
            id: 'fig-slr-prisma',
            src: createPrismaFlowchartDataUrl(),
            caption:
              'PRISMA 2020 flow diagram summarizing database identification, title/abstract screening, full-text eligibility assessment, and final study inclusion (n = 68).',
            widthMode: 'full',
            alt: 'PRISMA 2020 flow diagram',
          },
        },
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: '3. Thematic Taxonomy' }] },
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: 'Retained studies cluster into four architectural themes: (a) personalized aggregation under distribution shift, (b) cryptographic secure aggregation and Differential Privacy (DP), (c) Byzantine-robust gradient filtering, and (d) regulatory auditability.',
            },
          ],
        },
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: '4. Literature Gap Matrix' }] },
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: 'Table 2 synthesizes capability coverage across seminal federated learning frameworks. No single prior system simultaneously addresses non-IID drift, formal privacy budgets, Byzantine poisoning resilience, and demographic fairness auditing.',
            },
          ],
        },
        { type: 'academicTable', attrs: gapMatrixTable },
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: '5. Future Research Agenda' }] },
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: 'Bridging the identified gaps requires unified co-design of personalized representation layers, zero-knowledge gradient verification, and continuous post-deployment fairness telemetry.',
            },
          ],
        },
        { type: 'referencesBlock', attrs: {} },
      ],
    },
  };
}
