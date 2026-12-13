import {
  AcademicTableData,
  AuthorEntry,
  PaperHeaderData,
  ReferenceItem,
} from '../types/paper';
import { parseBibtexEntries } from './academicHelpers';

export interface LatexParseStats {
  sections: number;
  paragraphs: number;
  equations: number;
  tables: number;
  figures: number;
  lists: number;
  blocks: number;
  references: number;
}

export interface ParsedLatexDocument {
  title: string;
  authorsLine: string;
  affiliationsLine: string;
  correspondingNote: string;
  authors: AuthorEntry[];
  abstractText: string;
  keywordsText: string;
  bodyNodes: Array<Record<string, unknown>>;
  references: ReferenceItem[];
  hasHeaderMetadata: boolean;
  stats: LatexParseStats;
}

interface TextMark {
  type: 'bold' | 'italic' | 'underline' | 'superscript' | 'subscript' | 'code';
}

interface MacroDef {
  name: string;
  argCount: number;
  defaultOpt?: string;
  body: string;
}

const ACCENT_MAPS: Record<string, Record<string, string>> = {
  "'": {
    a: 'á', e: 'é', i: 'í', o: 'ó', u: 'ú', y: 'ý', c: 'ć', n: 'ń', s: 'ś', z: 'ź', r: 'ŕ', l: 'ĺ',
    A: 'Á', E: 'É', I: 'Í', O: 'Ó', U: 'Ú', Y: 'Ý', C: 'Ć', N: 'Ń', S: 'Ś', Z: 'Ź', R: 'Ŕ', L: 'Ĺ',
  },
  '`': {
    a: 'à', e: 'è', i: 'ì', o: 'ò', u: 'ù',
    A: 'À', E: 'È', I: 'Ì', O: 'Ò', U: 'Ù',
  },
  '^': {
    a: 'â', e: 'ê', i: 'î', o: 'ô', u: 'û', c: 'ĉ', g: 'ĝ', s: 'ŝ',
    A: 'Â', E: 'Ê', I: 'Î', O: 'Ô', U: 'Û', C: 'Ĉ', G: 'Ĝ', S: 'Ŝ',
  },
  '"': {
    a: 'ä', e: 'ë', i: 'ï', o: 'ö', u: 'ü', y: 'ÿ',
    A: 'Ä', E: 'Ë', I: 'Ï', O: 'Ö', U: 'Ü', Y: 'Ÿ',
  },
  '~': {
    a: 'ã', n: 'ñ', o: 'õ',
    A: 'Ã', N: 'Ñ', O: 'Õ',
  },
  '=': {
    a: 'ā', e: 'ē', i: 'ī', o: 'ō', u: 'ū',
    A: 'Ā', E: 'Ē', I: 'Ī', O: 'Ō', U: 'Ū',
  },
  '.': {
    c: 'ċ', e: 'ė', g: 'ġ', z: 'ż', I: 'İ',
    C: 'Ċ', E: 'Ė', G: 'Ġ', Z: 'Ż',
  },
  u: {
    a: 'ă', e: 'ĕ', g: 'ğ', i: 'ĭ', o: 'ŏ', u: 'ŭ',
    A: 'Ă', E: 'Ĕ', G: 'Ğ', I: 'Ĭ', O: 'Ŏ', U: 'Ŭ',
  },
  v: {
    c: 'č', d: 'ď', e: 'ě', n: 'ň', r: 'ř', s: 'š', t: 'ť', z: 'ž',
    C: 'Č', D: 'Ď', E: 'Ě', N: 'Ň', R: 'Ř', S: 'Š', T: 'Ť', Z: 'Ž',
  },
  H: {
    o: 'ő', u: 'ű', O: 'Ő', U: 'Ű',
  },
  c: {
    c: 'ç', s: 'ş', t: 'ţ', C: 'Ç', S: 'Ş', T: 'Ţ',
  },
  k: {
    a: 'ą', e: 'ę', A: 'Ą', E: 'Ę',
  },
  r: {
    a: 'å', u: 'ů', A: 'Å', U: 'Ů',
  },
};

const MATH_SYMBOL_UNICODE: Record<string, string> = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε',
  zeta: 'ζ', eta: 'η', theta: 'θ', vartheta: 'ϑ', iota: 'ι', kappa: 'κ',
  lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ',
  tau: 'τ', upsilon: 'υ', phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π',
  Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
  pm: '±', mp: '∓', times: '×', div: '÷', cdot: '·', ast: '*', star: '★',
  leq: '≤', le: '≤', geq: '≥', ge: '≥', neq: '≠', ne: '≠', approx: '≈',
  equiv: '≡', sim: '~', simeq: '≃', propto: '∝', infty: '∞',
  rightarrow: '→', to: '→', leftarrow: '←', leftrightarrow: '↔',
  Rightarrow: '⇒', Leftarrow: '⇐', Leftrightarrow: '⇔',
  uparrow: '↑', downarrow: '↓', Uparrow: '⇑', Downarrow: '⇓',
  in: '∈', notin: '∉', subset: '⊂', subseteq: '⊆', supset: '⊃', supseteq: '⊇',
  cup: '∪', cap: '∩', forall: '∀', exists: '∃', nabla: '∇', partial: '∂',
  sum: '∑', prod: '∏', int: '∫', sqrt: '√',
  dots: '…', ldots: '…', cdots: '⋯', vdots: '⋮',
  checkmark: '✓', textbullet: '•', bullet: '•', circ: '∘', degree: '°',
  textregistered: '®', copyright: '©', texttrademark: '™',
  dag: '†', ddag: '‡', S: '§', P: '¶',
};

const DEFAULT_THEOREM_TITLES: Record<string, string> = {
  theorem: 'Theorem',
  thm: 'Theorem',
  lemma: 'Lemma',
  lem: 'Lemma',
  proposition: 'Proposition',
  prop: 'Proposition',
  corollary: 'Corollary',
  cor: 'Corollary',
  definition: 'Definition',
  defn: 'Definition',
  remark: 'Remark',
  rem: 'Remark',
  example: 'Example',
  ex: 'Example',
  assumption: 'Assumption',
  conjecture: 'Conjecture',
  claim: 'Claim',
  fact: 'Fact',
  property: 'Property',
  observation: 'Observation',
  problem: 'Problem',
  hypothesis: 'Hypothesis',
  proof: 'Proof',
};

function isLineStart(text: string, idx: number): boolean {
  return idx === 0 || text[idx - 1] === '\n';
}

function isEscaped(text: string, idx: number): boolean {
  let backslashes = 0;
  for (let i = idx - 1; i >= 0 && text[i] === '\\'; i -= 1) {
    backslashes += 1;
  }
  return backslashes % 2 === 1;
}

function extractBalancedGroup(
  text: string,
  openIndex: number,
  openChar = '{',
  closeChar = '}'
): { content: string; endIndex: number } | null {
  if (text[openIndex] !== openChar) return null;
  let depth = 0;
  for (let i = openIndex; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '\\' && i + 1 < text.length) {
      i += 1;
      continue;
    }
    if (ch === openChar) {
      depth += 1;
    } else if (ch === closeChar) {
      depth -= 1;
      if (depth === 0) {
        return {
          content: text.slice(openIndex + 1, i),
          endIndex: i + 1,
        };
      }
    }
  }
  return null;
}

function skipWhitespace(text: string, idx: number): number {
  let i = idx;
  while (i < text.length && /\s/.test(text[i])) i += 1;
  return i;
}

function readOptionalBracket(
  text: string,
  startIdx: number
): { arg: string; nextIdx: number } | null {
  const idx = skipWhitespace(text, startIdx);
  if (text[idx] === '[') {
    const opt = extractBalancedGroup(text, idx, '[', ']');
    if (opt) {
      return { arg: opt.content, nextIdx: opt.endIndex };
    }
  }
  return null;
}

function readCommandArg(
  text: string,
  startIdx: number,
  skipAllOptional = true
): { arg: string; optArg?: string; nextIdx: number } | null {
  let idx = skipWhitespace(text, startIdx);
  let optArg: string | undefined;

  if (text[idx] === '[') {
    const opt = extractBalancedGroup(text, idx, '[', ']');
    if (opt) {
      optArg = opt.content;
      idx = skipWhitespace(text, opt.endIndex);
      while (skipAllOptional && text[idx] === '[') {
        const nextOpt = extractBalancedGroup(text, idx, '[', ']');
        if (!nextOpt) break;
        idx = skipWhitespace(text, nextOpt.endIndex);
      }
    }
  }

  if (text[idx] === '{') {
    const grp = extractBalancedGroup(text, idx, '{', '}');
    if (grp) {
      return { arg: grp.content, optArg, nextIdx: grp.endIndex };
    }
  }
  return null;
}

function readRequiredArgOnly(
  text: string,
  startIdx: number
): { arg: string; nextIdx: number } | null {
  const idx = skipWhitespace(text, startIdx);
  if (text[idx] === '{') {
    const grp = extractBalancedGroup(text, idx, '{', '}');
    if (grp) {
      return { arg: grp.content, nextIdx: grp.endIndex };
    }
  }
  return null;
}

function findAllCommandCalls(
  source: string,
  command: string
): Array<{ arg: string; optArg?: string; start: number; end: number }> {
  const results: Array<{ arg: string; optArg?: string; start: number; end: number }> = [];
  const token = `\\${command}`;
  let idx = source.indexOf(token);
  while (idx >= 0) {
    if (!isEscaped(source, idx)) {
      const afterToken = idx + token.length;
      const nextChar = source[afterToken];
      const isStar = nextChar === '*';
      const checkPos = isStar ? afterToken + 1 : afterToken;
      const charAfter = source[checkPos];
      if (!charAfter || !/[a-zA-Z]/.test(charAfter)) {
        const parsed = readCommandArg(source, checkPos);
        if (parsed) {
          results.push({
            arg: parsed.arg,
            optArg: parsed.optArg,
            start: idx,
            end: parsed.nextIdx,
          });
          idx = source.indexOf(token, parsed.nextIdx);
          continue;
        }
      }
    }
    idx = source.indexOf(token, idx + token.length);
  }
  return results;
}

function findCommandValue(source: string, command: string): string {
  const calls = findAllCommandCalls(source, command);
  return calls.length > 0 ? calls[0].arg : '';
}

function stripCommandCalls(source: string, commands: string[]): string {
  let out = source;
  for (const cmd of commands) {
    const calls = findAllCommandCalls(out, cmd);
    if (calls.length === 0) continue;
    let rebuilt = '';
    let cursor = 0;
    for (const c of calls) {
      rebuilt += out.slice(cursor, c.start);
      cursor = c.end;
    }
    rebuilt += out.slice(cursor);
    out = rebuilt;
  }
  return out;
}

function findMatchingEnvEnd(
  text: string,
  envName: string,
  searchFrom: number
): { innerEnd: number; fullEnd: number } | null {
  const escaped = envName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const envTokenRegex = new RegExp(`\\\\(begin|end)\\{${escaped}\\}`, 'g');
  envTokenRegex.lastIndex = searchFrom;
  let depth = 1;
  let m: RegExpExecArray | null;
  while ((m = envTokenRegex.exec(text)) !== null) {
    if (isEscaped(text, m.index)) continue;
    if (m[1] === 'begin') depth += 1;
    else {
      depth -= 1;
      if (depth === 0) {
        return {
          innerEnd: m.index,
          fullEnd: m.index + m[0].length,
        };
      }
    }
  }
  return null;
}

interface EnvMatch {
  envName: string;
  optArg?: string;
  inner: string;
  full: string;
  start: number;
  end: number;
}

function findFirstBalancedEnv(
  text: string,
  envNames: string[],
  startFrom = 0,
  consumeInitialOpt = true
): EnvMatch | null {
  const escapedList = envNames
    .map((e) => e.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|');
  const beginRe = new RegExp(`\\\\begin\\{(${escapedList})\\}`, 'g');
  beginRe.lastIndex = startFrom;
  let m: RegExpExecArray | null;
  while ((m = beginRe.exec(text)) !== null) {
    if (isEscaped(text, m.index)) continue;
    const envName = m[1];
    let innerStart = m.index + m[0].length;
    let optArg: string | undefined;
    if (consumeInitialOpt) {
      const opt = readOptionalBracket(text, innerStart);
      if (opt) {
        optArg = opt.arg;
        innerStart = opt.nextIdx;
      }
    }
    const endPos = findMatchingEnvEnd(text, envName, innerStart);
    if (!endPos) continue;
    return {
      envName,
      optArg,
      inner: text.slice(innerStart, endPos.innerEnd),
      full: text.slice(m.index, endPos.fullEnd),
      start: m.index,
      end: endPos.fullEnd,
    };
  }
  return null;
}

function replaceAllBalancedEnvs(
  text: string,
  envNames: string[],
  replacer: (match: EnvMatch) => string,
  consumeInitialOpt = true
): string {
  let out = '';
  let cursor = 0;
  while (cursor < text.length) {
    const match = findFirstBalancedEnv(text, envNames, cursor, consumeInitialOpt);
    if (!match) {
      out += text.slice(cursor);
      break;
    }
    out += text.slice(cursor, match.start);
    out += replacer(match);
    cursor = match.end;
  }
  return out;
}

function stripLatexComments(source: string): string {
  return source
    .split(/\r?\n/)
    .map((line) => {
      let result = '';
      for (let i = 0; i < line.length; i += 1) {
        if (line[i] === '%' && !isEscaped(line, i)) {
          break;
        }
        result += line[i];
      }
      return result;
    })
    .join('\n');
}

function replaceAccentsAndLigatures(input: string): string {
  let out = input
    .replace(/\\ss(?:\{\}|\b)/g, 'ß')
    .replace(/\\ae(?:\{\}|\b)/g, 'æ')
    .replace(/\\AE(?:\{\}|\b)/g, 'Æ')
    .replace(/\\oe(?:\{\}|\b)/g, 'œ')
    .replace(/\\OE(?:\{\}|\b)/g, 'Œ')
    .replace(/\\aa(?:\{\}|\b)/g, 'å')
    .replace(/\\AA(?:\{\}|\b)/g, 'Å')
    .replace(/\\o(?:\{\}|\b)/g, 'ø')
    .replace(/\\O(?:\{\}|\b)/g, 'Ø')
    .replace(/\\l(?:\{\}|\b)/g, 'ł')
    .replace(/\\L(?:\{\}|\b)/g, 'Ł');

  // Symbol diacritics (\'e, \"o, \~n, \^i, \`a, \=o, \.z)
  out = out.replace(
    /\\(['`"~=.^])(?:\{\\?([a-zA-Z])\}|\s*([a-zA-Z]))/g,
    (full, accent: string, ch1?: string, ch2?: string) => {
      const ch = ch1 || ch2 || '';
      const mapped = ACCENT_MAPS[accent]?.[ch];
      return mapped || ch || full;
    }
  );
  // Letter diacritics (\c{c}, \v{s}, \r{a}, \u{g}, \H{o}, \k{a} or `\v s`) — require braces or whitespace so \cite/\ref/\url are untouched
  out = out.replace(
    /\\(u|v|H|c|k|r)(?:\s*\{\\?([a-zA-Z])\}|\s+([a-zA-Z])(?![a-zA-Z]))/g,
    (full, accent: string, ch1?: string, ch2?: string) => {
      const ch = ch1 || ch2 || '';
      const mapped = ACCENT_MAPS[accent]?.[ch];
      return mapped || ch || full;
    }
  );
  // Braced forms like {\'e} or {\v s}
  out = out.replace(
    /\{\\(['`"~=.^])\\?([a-zA-Z])\}/g,
    (full, accent: string, ch: string) => ACCENT_MAPS[accent]?.[ch] || ch || full
  );
  out = out.replace(
    /\{\\(u|v|H|c|k|r)(?:\s*\{\\?([a-zA-Z])\}|\s+\\?([a-zA-Z]))\}/g,
    (full, accent: string, ch1?: string, ch2?: string) => {
      const ch = ch1 || ch2 || '';
      return ACCENT_MAPS[accent]?.[ch] || ch || full;
    }
  );
  return out;
}

function extractPreambleMacros(source: string): {
  macros: MacroDef[];
  customTheorems: Record<string, string>;
} {
  const macros: MacroDef[] = [];
  const customTheorems: Record<string, string> = {};

  // 1. \newcommand / \renewcommand / \providecommand
  const cmdRe = /\\(?:newcommand|renewcommand|providecommand)\*?/g;
  let m: RegExpExecArray | null;
  while ((m = cmdRe.exec(source)) !== null) {
    if (isEscaped(source, m.index)) continue;
    let cursor = skipWhitespace(source, m.index + m[0].length);
    let name = '';
    if (source[cursor] === '{') {
      const nameGrp = extractBalancedGroup(source, cursor, '{', '}');
      if (!nameGrp) continue;
      name = nameGrp.content.trim().replace(/^\\/, '');
      cursor = nameGrp.endIndex;
    } else if (source[cursor] === '\\') {
      const tok = source.slice(cursor + 1).match(/^([a-zA-Z]+)/);
      if (!tok) continue;
      name = tok[1];
      cursor = cursor + 1 + tok[1].length;
    }
    if (!name || name === 'theequation' || name === 'thefigure' || name === 'thetable') continue;

    let argCount = 0;
    const countOpt = readOptionalBracket(source, cursor);
    if (countOpt) {
      const parsedCount = Number(countOpt.arg.trim());
      if (!Number.isNaN(parsedCount) && parsedCount >= 0 && parsedCount <= 5) {
        argCount = parsedCount;
      }
      cursor = countOpt.nextIdx;
    }

    let defaultOpt: string | undefined;
    const defOpt = readOptionalBracket(source, cursor);
    if (defOpt) {
      defaultOpt = defOpt.arg;
      cursor = defOpt.nextIdx;
    }

    const bodyGrp = readRequiredArgOnly(source, cursor);
    if (!bodyGrp) continue;
    // Skip recursive self-reference
    if (!bodyGrp.arg.includes(`\\${name}`)) {
      macros.push({ name, argCount, defaultOpt, body: bodyGrp.arg });
    }
    cmdRe.lastIndex = bodyGrp.nextIdx;
  }

  // 2. \DeclareMathOperator*{\name}{text}
  const mathOpRe = /\\DeclareMathOperator(\*)?/g;
  while ((m = mathOpRe.exec(source)) !== null) {
    if (isEscaped(source, m.index)) continue;
    const isStar = Boolean(m[1]);
    let cursor = skipWhitespace(source, m.index + m[0].length);
    let name = '';
    if (source[cursor] === '{') {
      const g = extractBalancedGroup(source, cursor, '{', '}');
      if (!g) continue;
      name = g.content.trim().replace(/^\\/, '');
      cursor = g.endIndex;
    } else if (source[cursor] === '\\') {
      const tok = source.slice(cursor + 1).match(/^([a-zA-Z]+)/);
      if (!tok) continue;
      name = tok[1];
      cursor = cursor + 1 + tok[1].length;
    }
    const opGrp = readRequiredArgOnly(source, cursor);
    if (name && opGrp) {
      macros.push({
        name,
        argCount: 0,
        body: `\\operatorname${isStar ? '*' : ''}{${opGrp.arg}}`,
      });
      mathOpRe.lastIndex = opGrp.nextIdx;
    }
  }

  // 3. \newtheorem{env}[shared]{Display Name}[within]
  const thmRe = /\\newtheorem\*?/g;
  while ((m = thmRe.exec(source)) !== null) {
    if (isEscaped(source, m.index)) continue;
    let cursor = m.index + m[0].length;
    const envGrp = readRequiredArgOnly(source, cursor);
    if (!envGrp) continue;
    cursor = envGrp.nextIdx;
    const optShared = readOptionalBracket(source, cursor);
    if (optShared) cursor = optShared.nextIdx;
    const titleGrp = readRequiredArgOnly(source, cursor);
    if (!titleGrp) continue;
    const envName = envGrp.arg.trim();
    const displayTitle = cleanPlainLatexText(titleGrp.arg);
    if (envName && displayTitle) {
      customTheorems[envName] = displayTitle;
    }
  }

  return { macros, customTheorems };
}

function expandMacros(source: string, macros: MacroDef[]): string {
  if (macros.length === 0) return source;
  const macroMap = new Map<string, MacroDef>();
  for (const m of macros) {
    macroMap.set(m.name, m);
  }

  let current = source;
  for (let pass = 0; pass < 3; pass += 1) {
    let changed = false;
    let out = '';
    let i = 0;
    while (i < current.length) {
      if (current[i] === '\\' && !isEscaped(current, i)) {
        const tok = current.slice(i + 1).match(/^([a-zA-Z]+)/);
        if (tok) {
          const name = tok[1];
          const cmdEnd = i + 1 + name.length;
          // Do not expand inside \newcommand / \renewcommand definitions
          if (
            name === 'newcommand' ||
            name === 'renewcommand' ||
            name === 'providecommand' ||
            name === 'DeclareMathOperator'
          ) {
            out += current[i];
            i += 1;
            continue;
          }
          const def = macroMap.get(name);
          if (def) {
            if (def.argCount === 0) {
              out += def.body;
              // Consume trailing {} if present (e.g. \eg{})
              if (current.slice(cmdEnd, cmdEnd + 2) === '{}') {
                i = cmdEnd + 2;
              } else {
                i = cmdEnd;
              }
              changed = true;
              continue;
            }
            const args: string[] = [];
            let cursor = cmdEnd;
            let ok = true;
            if (def.defaultOpt !== undefined) {
              const opt = readOptionalBracket(current, cursor);
              if (opt) {
                args.push(opt.arg);
                cursor = opt.nextIdx;
              } else {
                args.push(def.defaultOpt);
              }
            }
            while (args.length < def.argCount) {
              const req = readRequiredArgOnly(current, cursor);
              if (!req) {
                ok = false;
                break;
              }
              args.push(req.arg);
              cursor = req.nextIdx;
            }
            if (ok) {
              let expanded = def.body;
              for (let aIdx = 0; aIdx < args.length; aIdx += 1) {
                expanded = expanded.replace(
                  new RegExp(`#${aIdx + 1}`, 'g'),
                  args[aIdx]
                );
              }
              out += expanded;
              i = cursor;
              changed = true;
              continue;
            }
          }
        }
      }
      out += current[i];
      i += 1;
    }
    current = out;
    if (!changed) break;
  }

  return current;
}

function cleanPlainLatexText(raw: string): string {
  if (!raw) return '';
  let out = replaceAccentsAndLigatures(raw);
  out = stripCommandCalls(out, [
    'thanks',
    'inst',
    'label',
    'vspace',
    'hspace',
    'IEEEauthorrefmark',
    'corref',
    'fnref',
    'orcidlink',
  ]);

  out = out
    .replace(/\\IEEEauthorblockN\{/g, '{')
    .replace(/\\IEEEauthorblockA\{[^{}]*\}/g, '')
    .replace(
      /\\(?:cite|citep|citet|parencite|textcite|autocite|citeauthor|citeyear)\*?(?:\[[^\]]*\])*\{([^{}]*)\}/g,
      (_m, keys: string) => `[${keys.trim()}]`
    )
    .replace(/\\and\b/g, ', ')
    .replace(/\\\\(?:\[[^\]]*\])?/g, ', ')
    .replace(/\\sep\b/g, ', ')
    .replace(/\\newblock\b/g, ' ')
    .replace(/\\LaTeX(?:\{\})?/g, 'LaTeX')
    .replace(/\\TeX(?:\{\})?/g, 'TeX');

  for (let pass = 0; pass < 3; pass += 1) {
    out = out
      .replace(/\\ensuremath\{([^{}]*)\}/g, '$1')
      .replace(
        /\\(?:textbf|textit|emph|underline|uline|texttt|textrm|textsf|textsc|mathbf|mathrm|mathit|mathcal|mathbb|boldsymbol|bm|text|mbox|hl|sout|url|textsuperscript|textsubscript)\{([^{}]*)\}/g,
        '$1'
      )
      .replace(/\\textcolor\{[^{}]*\}\{([^{}]*)\}/g, '$1')
      .replace(/\\href\{[^{}]*\}\{([^{}]*)\}/g, '$1');
  }

  out = out
    .replace(
      /\\([a-zA-Z]+)(?:\{\})?/g,
      (full, cmd: string) => MATH_SYMBOL_UNICODE[cmd] ?? full
    )
    .replace(/\\%/g, '%')
    .replace(/\\&/g, '&')
    .replace(/\\_/g, '_')
    .replace(/\\\$/g, '@@LITERAL_DOLLAR@@')
    .replace(/\$/g, '')
    .replace(/@@LITERAL_DOLLAR@@/g, '$')
    .replace(/\\#/g, '#')
    .replace(/~/g, ' ')
    .replace(/``/g, '“')
    .replace(/''/g, '”')
    .replace(/---/g, '—')
    .replace(/--/g, '–')
    .replace(/\\([a-zA-Z]+)\b/g, '')
    .replace(/[{}]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s+,/g, ',')
    .replace(/,\s*,+/g, ',')
    .replace(/^,\s*|,\s*$/g, '')
    .trim();

  return out;
}

function cleanTableCellText(raw: string): string {
  if (!raw) return '';
  let s = replaceAccentsAndLigatures(raw);
  s = s.replace(/\\(rowcolor|cellcolor|columncolor)\{[^}]*\}/g, '');
  s = s.replace(/\$([^$]+)\$/g, (_m, mathInner: string) => {
    let mClean = mathInner
      .replace(/\^\{([^}]*)\}/g, '^$1')
      .replace(/_\{([^}]*)\}/g, '_$1')
      .replace(/\\(mathbf|mathrm|mathit|text|textbf|boldsymbol|bm)\{([^{}]*)\}/g, '$2')
      .replace(
        /\\([a-zA-Z]+)(?:\{\})?/g,
        (full, cmd: string) => MATH_SYMBOL_UNICODE[cmd] ?? full
      );
    mClean = mClean.replace(/\{([^{}]*)\}/g, '$1');
    return mClean;
  });
  return cleanPlainLatexText(s);
}

function normalizeDisplayMath(raw: string, envName?: string): string {
  let clean = raw
    .replace(/\\label\{[^{}]*\}/g, '')
    .replace(/\\(nonumber|notag)\b/g, '')
    .replace(/\\intertext\{([^{}]*)\}/g, '\\text{$1} \\\\ ')
    .replace(/\\shortintertext\{([^{}]*)\}/g, '\\text{$1} \\\\ ')
    .replace(/\\bm(?![a-zA-Z])/g, '\\boldsymbol')
    .replace(/\\mathbbm(?![a-zA-Z])/g, '\\mathbb')
    .replace(/\\nicefrac(?![a-zA-Z])/g, '\\frac')
    .replace(/\\mbox(?![a-zA-Z])/g, '\\text')
    .replace(/\\ensuremath\{/g, '{')
    .trim();

  if (!clean) return '';

  // For alignat / xalignat: strip leading {cols} count if present
  if (envName && envName.startsWith('alignat')) {
    const colArg = readRequiredArgOnly(clean, 0);
    if (colArg && /^\d+$/.test(colArg.arg.trim())) {
      clean = clean.slice(colArg.nextIdx).trim();
    }
  }

  if (
    envName &&
    (envName.startsWith('align') ||
      envName.startsWith('flalign') ||
      envName.startsWith('eqnarray')) &&
    !clean.includes('\\begin{aligned}')
  ) {
    clean = `\\begin{aligned}\n${clean}\n\\end{aligned}`;
  } else if (
    envName &&
    (envName.startsWith('gather') || envName.startsWith('multline')) &&
    !clean.includes('\\begin{gathered}')
  ) {
    clean = `\\begin{gathered}\n${clean}\n\\end{gathered}`;
  }

  return clean;
}

function normalizeInlineMath(raw: string): string {
  return raw
    .replace(/\\label\{[^{}]*\}/g, '')
    .replace(/\\bm(?![a-zA-Z])/g, '\\boldsymbol')
    .replace(/\\mathbbm(?![a-zA-Z])/g, '\\mathbb')
    .replace(/\\nicefrac(?![a-zA-Z])/g, '\\frac')
    .replace(/\\mbox(?![a-zA-Z])/g, '\\text')
    .replace(/\\ensuremath\{/g, '{')
    .trim();
}

function pushTextNode(
  nodes: Array<Record<string, unknown>>,
  text: string,
  marks: TextMark[]
) {
  if (!text) return;
  const cleanMarks = marks.length > 0 ? marks : undefined;
  const prev = nodes[nodes.length - 1];
  if (
    prev &&
    prev.type === 'text' &&
    JSON.stringify(prev.marks || undefined) === JSON.stringify(cleanMarks)
  ) {
    prev.text = `${String(prev.text || '')}${text}`;
    return;
  }
  nodes.push(
    cleanMarks ? { type: 'text', text, marks: cleanMarks } : { type: 'text', text }
  );
}

function parseInlineLatex(
  rawInput: string,
  refKeyMap: Map<string, string>,
  labelRefMap: Map<string, { label: string; kind: string }>,
  verbatimInlineMap: Map<string, string>,
  activeMarks: TextMark[] = []
): Array<Record<string, unknown>> {
  const input = replaceAccentsAndLigatures(rawInput);
  const nodes: Array<Record<string, unknown>> = [];
  let i = 0;

  while (i < input.length) {
    // Inline verbatim placeholder @@SCHOLAR_VERB_0@@
    if (input.startsWith('@@SCHOLAR_VERB_', i)) {
      const m = input.slice(i).match(/^@@SCHOLAR_VERB_(\d+)@@/);
      if (m) {
        const verbText = verbatimInlineMap.get(m[0]) || '';
        if (verbText) {
          pushTextNode(nodes, verbText, [...activeMarks, { type: 'code' }]);
        }
        i += m[0].length;
        continue;
      }
    }

    const ch = input[i];

    // Escaped sequences & LaTeX commands
    if (ch === '\\') {
      const next = input[i + 1];
      if (next === '\\') {
        let skip = i + 2;
        const optLen = readOptionalBracket(input, skip);
        if (optLen) skip = optLen.nextIdx;
        nodes.push({ type: 'hardBreak' });
        i = skip;
        continue;
      }
      if (next === '(') {
        const end = input.indexOf('\\)', i + 2);
        if (end >= 0) {
          const latex = normalizeInlineMath(input.slice(i + 2, end));
          if (latex) {
            nodes.push({ type: 'inlineEquation', attrs: { latex } });
          }
          i = end + 2;
          continue;
        }
      }
      if (next && '%&_$#{}'.includes(next)) {
        pushTextNode(nodes, next, activeMarks);
        i += 2;
        continue;
      }
      if (next === ' ' || next === ',' || next === ';' || next === ':') {
        pushTextNode(nodes, ' ', activeMarks);
        i += 2;
        continue;
      }
      if (next === '!') {
        i += 2;
        continue;
      }

      const cmdMatch = input.slice(i + 1).match(/^([a-zA-Z]+)\*?/);
      if (cmdMatch) {
        const cmd = cmdMatch[1];
        const cmdEnd = i + 1 + cmdMatch[0].length;

        if (cmd === 'LaTeX') {
          pushTextNode(nodes, 'LaTeX', activeMarks);
          i = input.slice(cmdEnd, cmdEnd + 2) === '{}' ? cmdEnd + 2 : cmdEnd;
          continue;
        }
        if (cmd === 'TeX') {
          pushTextNode(nodes, 'TeX', activeMarks);
          i = input.slice(cmdEnd, cmdEnd + 2) === '{}' ? cmdEnd + 2 : cmdEnd;
          continue;
        }
        if (cmd === 'textbackslash') {
          pushTextNode(nodes, '\\', activeMarks);
          i = input.slice(cmdEnd, cmdEnd + 2) === '{}' ? cmdEnd + 2 : cmdEnd;
          continue;
        }
        if (cmd === 'newline') {
          nodes.push({ type: 'hardBreak' });
          i = cmdEnd;
          continue;
        }
        if (cmd === 'quad' || cmd === 'qquad') {
          pushTextNode(nodes, '  ', activeMarks);
          i = cmdEnd;
          continue;
        }
        if (
          cmd === 'noindent' ||
          cmd === 'indent' ||
          cmd === 'hfill' ||
          cmd === 'vfill' ||
          cmd === 'centering' ||
          cmd === 'raggedright' ||
          cmd === 'raggedleft' ||
          cmd === 'clearpage' ||
          cmd === 'newpage' ||
          cmd === 'medskip' ||
          cmd === 'bigskip' ||
          cmd === 'smallskip' ||
          cmd === 'par' ||
          cmd === 'small' ||
          cmd === 'footnotesize' ||
          cmd === 'scriptsize' ||
          cmd === 'large' ||
          cmd === 'Large' ||
          cmd === 'normalsize'
        ) {
          i = cmdEnd;
          continue;
        }

        if (cmd === 'paragraph' || cmd === 'subparagraph') {
          const parsed = readCommandArg(input, cmdEnd);
          if (parsed) {
            const inner = parseInlineLatex(
              parsed.arg,
              refKeyMap,
              labelRefMap,
              verbatimInlineMap,
              [...activeMarks, { type: 'bold' }]
            );
            nodes.push(...inner);
            pushTextNode(nodes, '. ', activeMarks);
            i = parsed.nextIdx;
            continue;
          }
        }

        const markMap: Record<string, TextMark['type'] | undefined> = {
          textbf: 'bold',
          mathbf: 'bold',
          textbfit: 'bold',
          textit: 'italic',
          emph: 'italic',
          underline: 'underline',
          uline: 'underline',
          textsuperscript: 'superscript',
          textsubscript: 'subscript',
          texttt: 'code',
        };

        if (markMap[cmd]) {
          const parsed = readCommandArg(input, cmdEnd);
          if (parsed) {
            const markType = markMap[cmd]!;
            const nextMarks = activeMarks.some((m) => m.type === markType)
              ? activeMarks
              : [...activeMarks, { type: markType }];
            const inner = parseInlineLatex(
              parsed.arg,
              refKeyMap,
              labelRefMap,
              verbatimInlineMap,
              nextMarks
            );
            nodes.push(...inner);
            i = parsed.nextIdx;
            continue;
          }
        }

        if (
          cmd === 'textrm' ||
          cmd === 'textsf' ||
          cmd === 'textsc' ||
          cmd === 'text' ||
          cmd === 'hl' ||
          cmd === 'sout' ||
          cmd === 'ensuremath' ||
          cmd === 'url'
        ) {
          const parsed = readCommandArg(input, cmdEnd);
          if (parsed) {
            nodes.push(
              ...parseInlineLatex(
                parsed.arg,
                refKeyMap,
                labelRefMap,
                verbatimInlineMap,
                cmd === 'url' ? [...activeMarks, { type: 'code' }] : activeMarks
              )
            );
            i = parsed.nextIdx;
            continue;
          }
        }

        if (cmd === 'textcolor' || cmd === 'colorbox') {
          const colorArg = readCommandArg(input, cmdEnd);
          const textArg = colorArg ? readCommandArg(input, colorArg.nextIdx) : null;
          if (textArg) {
            nodes.push(
              ...parseInlineLatex(
                textArg.arg,
                refKeyMap,
                labelRefMap,
                verbatimInlineMap,
                activeMarks
              )
            );
            i = textArg.nextIdx;
            continue;
          }
        }

        if (cmd === 'href') {
          const urlArg = readCommandArg(input, cmdEnd);
          const labelArg = urlArg ? readCommandArg(input, urlArg.nextIdx) : null;
          if (labelArg) {
            nodes.push(
              ...parseInlineLatex(
                labelArg.arg,
                refKeyMap,
                labelRefMap,
                verbatimInlineMap,
                activeMarks
              )
            );
            i = labelArg.nextIdx;
            continue;
          }
        }

        if (
          cmd === 'cite' ||
          cmd === 'citep' ||
          cmd === 'citet' ||
          cmd === 'citealt' ||
          cmd === 'citealp' ||
          cmd === 'parencite' ||
          cmd === 'textcite' ||
          cmd === 'autocite' ||
          cmd === 'footcite' ||
          cmd === 'supercite'
        ) {
          const parsed = readCommandArg(input, cmdEnd);
          if (parsed) {
            const keys = parsed.arg
              .split(',')
              .map((k) => k.trim())
              .filter(Boolean);
            const matchedIds = keys
              .map((k) => refKeyMap.get(k))
              .filter((id): id is string => Boolean(id));
            if (matchedIds.length > 0) {
              nodes.push({ type: 'citationNode', attrs: { refIds: matchedIds } });
            } else {
              pushTextNode(nodes, `[${keys.join(', ')}]`, activeMarks);
            }
            i = parsed.nextIdx;
            continue;
          }
        }

        if (
          cmd === 'nocite' ||
          cmd === 'bibliographystyle' ||
          cmd === 'bibliography' ||
          cmd === 'addbibresource' ||
          cmd === 'label' ||
          cmd === 'vspace' ||
          cmd === 'hspace' ||
          cmd === 'index'
        ) {
          const parsed = readCommandArg(input, cmdEnd);
          if (parsed) {
            i = parsed.nextIdx;
            continue;
          }
        }

        if (
          cmd === 'ref' ||
          cmd === 'eqref' ||
          cmd === 'autoref' ||
          cmd === 'cref' ||
          cmd === 'Cref' ||
          cmd === 'pageref'
        ) {
          const parsed = readCommandArg(input, cmdEnd);
          if (parsed) {
            const rawKeys = parsed.arg
              .split(',')
              .map((k) => k.trim())
              .filter(Boolean);
            const resolvedParts = rawKeys.map((key) => {
              const info = labelRefMap.get(key);
              if (!info) {
                return cmd === 'eqref' ? `(${key})` : key;
              }
              if (cmd === 'eqref') {
                return info.label.startsWith('(') ? info.label : `(${info.label})`;
              }
              if (cmd === 'autoref' || cmd === 'cref' || cmd === 'Cref') {
                return info.kind ? `${info.kind} ${info.label}` : info.label;
              }
              return info.label;
            });
            pushTextNode(nodes, resolvedParts.join(', '), activeMarks);
            i = parsed.nextIdx;
            continue;
          }
        }

        if (cmd === 'footnote') {
          const parsed = readCommandArg(input, cmdEnd);
          if (parsed) {
            pushTextNode(nodes, ' (Note: ', activeMarks);
            nodes.push(
              ...parseInlineLatex(
                parsed.arg,
                refKeyMap,
                labelRefMap,
                verbatimInlineMap,
                activeMarks
              )
            );
            pushTextNode(nodes, ')', activeMarks);
            i = parsed.nextIdx;
            continue;
          }
        }

        if (MATH_SYMBOL_UNICODE[cmd]) {
          pushTextNode(nodes, MATH_SYMBOL_UNICODE[cmd], activeMarks);
          i = input.slice(cmdEnd, cmdEnd + 2) === '{}' ? cmdEnd + 2 : cmdEnd;
          continue;
        }

        // Unknown inline command: render argument if present, else skip command token cleanly
        const unknownArg = readCommandArg(input, cmdEnd);
        if (unknownArg) {
          nodes.push(
            ...parseInlineLatex(
              unknownArg.arg,
              refKeyMap,
              labelRefMap,
              verbatimInlineMap,
              activeMarks
            )
          );
          i = unknownArg.nextIdx;
        } else {
          i = cmdEnd;
        }
        continue;
      }

      i += 1;
      continue;
    }

    // Inline math $ ... $
    if (ch === '$' && input[i + 1] !== '$') {
      let end = i + 1;
      while (end < input.length) {
        if (input[end] === '\\') {
          end += 2;
          continue;
        }
        if (input[end] === '$') break;
        end += 1;
      }
      if (end < input.length && input[end] === '$') {
        const rawMath = input.slice(i + 1, end);
        // Currency safeguard: if `$5 and $10` spans words, only treat as math if reasonable or single-line
        const latex = normalizeInlineMath(rawMath);
        if (latex) {
          nodes.push({ type: 'inlineEquation', attrs: { latex } });
        }
        i = end + 1;
        continue;
      }
    }

    // Braced group {\bf Text}, {\em Text}, {\tt Text}, or {Text}
    if (ch === '{') {
      const grp = extractBalancedGroup(input, i, '{', '}');
      if (grp) {
        let inner = grp.content.trimStart();
        const extraMarks = [...activeMarks];
        if (/^\\(bf|bfseries)\b/.test(inner)) {
          extraMarks.push({ type: 'bold' });
          inner = inner.replace(/^\\(bf|bfseries)\s*/, '');
        } else if (/^\\(it|itshape|em)\b/.test(inner)) {
          extraMarks.push({ type: 'italic' });
          inner = inner.replace(/^\\(it|itshape|em)\s*/, '');
        } else if (/^\\(tt|ttfamily)\b/.test(inner)) {
          extraMarks.push({ type: 'code' });
          inner = inner.replace(/^\\(tt|ttfamily)\s*/, '');
        } else if (/^\\(small|footnotesize|scriptsize|scshape|rmfamily|sffamily)\b/.test(inner)) {
          inner = inner.replace(
            /^\\(small|footnotesize|scriptsize|scshape|rmfamily|sffamily)\s*/,
            ''
          );
        }
        nodes.push(
          ...parseInlineLatex(
            inner,
            refKeyMap,
            labelRefMap,
            verbatimInlineMap,
            extraMarks
          )
        );
        i = grp.endIndex;
        continue;
      }
    }

    // Typography replacements
    if (ch === '~') {
      pushTextNode(nodes, ' ', activeMarks);
      i += 1;
      continue;
    }
    if (input.slice(i, i + 2) === '``') {
      pushTextNode(nodes, '“', activeMarks);
      i += 2;
      continue;
    }
    if (input.slice(i, i + 2) === "''") {
      pushTextNode(nodes, '”', activeMarks);
      i += 2;
      continue;
    }
    if (input.slice(i, i + 3) === '---') {
      pushTextNode(nodes, '—', activeMarks);
      i += 3;
      continue;
    }
    if (input.slice(i, i + 2) === '--') {
      pushTextNode(nodes, '–', activeMarks);
      i += 2;
      continue;
    }

    // Normal character run
    let nextSpecial = i + 1;
    while (
      nextSpecial < input.length &&
      !'\\${}~`-'.includes(input[nextSpecial]) &&
      input.slice(nextSpecial, nextSpecial + 2) !== "''" &&
      !input.startsWith('@@SCHOLAR_VERB_', nextSpecial)
    ) {
      nextSpecial += 1;
    }
    const rawChunk = input.slice(i, nextSpecial).replace(/\s+/g, ' ');
    pushTextNode(nodes, rawChunk, activeMarks);
    i = nextSpecial;
  }

  return nodes;
}

function splitTopLevelRows(tabularBody: string): string[] {
  const rows: string[] = [];
  let braceDepth = 0;
  let start = 0;
  for (let i = 0; i < tabularBody.length; i += 1) {
    const ch = tabularBody[i];
    if (ch === '{' && !isEscaped(tabularBody, i)) braceDepth += 1;
    else if (ch === '}' && !isEscaped(tabularBody, i))
      braceDepth = Math.max(0, braceDepth - 1);
    else if (ch === '\\' && tabularBody[i + 1] === '\\' && braceDepth === 0) {
      rows.push(tabularBody.slice(start, i));
      let skip = i + 2;
      while (skip < tabularBody.length && /\s/.test(tabularBody[skip])) skip += 1;
      if (tabularBody[skip] === '[') {
        const endBracket = tabularBody.indexOf(']', skip);
        if (endBracket >= 0) skip = endBracket + 1;
      }
      start = skip;
      i = skip - 1;
    }
  }
  const tail = tabularBody.slice(start);
  if (tail.trim()) rows.push(tail);
  return rows;
}

function splitTopLevelCols(rowText: string): string[] {
  const cols: string[] = [];
  let braceDepth = 0;
  let inMath = false;
  let start = 0;
  for (let i = 0; i < rowText.length; i += 1) {
    const ch = rowText[i];
    if (ch === '\\') {
      i += 1;
      continue;
    }
    if (ch === '$') inMath = !inMath;
    else if (!inMath) {
      if (ch === '{') braceDepth += 1;
      else if (ch === '}') braceDepth = Math.max(0, braceDepth - 1);
      else if (ch === '&' && braceDepth === 0) {
        cols.push(rowText.slice(start, i));
        start = i + 1;
      }
    }
  }
  cols.push(rowText.slice(start));
  return cols;
}

function parseSingleCellSpan(rawCell: string): {
  text: string;
  colSpan?: number;
} {
  const trimmed = rawCell.trim();
  if (trimmed.startsWith('\\multicolumn')) {
    let cursor = '\\multicolumn'.length;
    const spanArg = readRequiredArgOnly(trimmed, cursor);
    const alignArg = spanArg ? readRequiredArgOnly(trimmed, spanArg.nextIdx) : null;
    const bodyArg = alignArg ? readRequiredArgOnly(trimmed, alignArg.nextIdx) : null;
    if (spanArg && bodyArg) {
      const span = Math.max(1, parseInt(spanArg.arg.trim(), 10) || 1);
      return {
        text: cleanTableCellText(bodyArg.arg),
        colSpan: span > 1 ? span : undefined,
      };
    }
  }

  let cleaned = trimmed;
  if (cleaned.startsWith('\\multirow')) {
    let cursor = '\\multirow'.length;
    const opt = readOptionalBracket(cleaned, cursor);
    if (opt) cursor = opt.nextIdx;
    const rowArg = readRequiredArgOnly(cleaned, cursor);
    const wArg = rowArg ? readRequiredArgOnly(cleaned, rowArg.nextIdx) : null;
    const optV = wArg ? readOptionalBracket(cleaned, wArg.nextIdx) : null;
    const bodyArg = wArg
      ? readRequiredArgOnly(cleaned, optV ? optV.nextIdx : wArg.nextIdx)
      : null;
    if (bodyArg) {
      cleaned = bodyArg.arg;
    }
  }

  return { text: cleanTableCellText(cleaned) };
}

function unwrapResizeWrappers(raw: string): string {
  let out = raw;
  for (const cmd of ['resizebox', 'scalebox', 'adjustbox', 'centerline']) {
    const calls = findAllCommandCalls(out, cmd);
    if (calls.length === 0) continue;
    // unwrap from right to left
    for (let idx = calls.length - 1; idx >= 0; idx -= 1) {
      const c = calls[idx];
      if (cmd === 'centerline') {
        out = `${out.slice(0, c.start)}${c.arg}${out.slice(c.end)}`;
      } else if (cmd === 'resizebox') {
        const hArg = readRequiredArgOnly(out, c.end);
        const bodyArg = hArg ? readRequiredArgOnly(out, hArg.nextIdx) : null;
        if (bodyArg) {
          out = `${out.slice(0, c.start)}${bodyArg.arg}${out.slice(bodyArg.nextIdx)}`;
        }
      } else {
        const bodyArg = readRequiredArgOnly(out, c.end);
        if (bodyArg) {
          out = `${out.slice(0, c.start)}${bodyArg.arg}${out.slice(bodyArg.nextIdx)}`;
        }
      }
    }
  }
  return out;
}

function parseTabularToAcademicTable(
  rawWrapper: string,
  caption: string,
  tableCounter: number,
  isFullSpanWrapper: boolean
): Record<string, unknown> | null {
  const unwrapped = unwrapResizeWrappers(rawWrapper);

  // Extract tablenotes if inside threeparttable
  let footnote = '';
  const tabNotesMatch = findFirstBalancedEnv(unwrapped, ['tablenotes']);
  if (tabNotesMatch) {
    footnote = cleanPlainLatexText(
      tabNotesMatch.inner
        .replace(/\\item(?:\[[^\]]*\])?/g, '')
        .replace(/\\small|\\footnotesize|\\scriptsize/g, '')
    );
  }

  const tabMatch = findFirstBalancedEnv(
    unwrapped,
    ['tabularx', 'tabular*', 'tabular', 'longtable'],
    0,
    false
  );
  if (!tabMatch) return null;

  let bodyStart = 0;
  const inner = tabMatch.inner;
  // tabularx & tabular* take width arg first: {width}{colSpec}
  if (tabMatch.envName === 'tabularx' || tabMatch.envName === 'tabular*') {
    const wArg = readRequiredArgOnly(inner, bodyStart);
    if (wArg) bodyStart = wArg.nextIdx;
  }
  // Column spec {lcc}
  const colSpec = readRequiredArgOnly(inner, bodyStart);
  if (colSpec) bodyStart = colSpec.nextIdx;

  // Inside longtable, check for \caption{...}
  let effectiveCaption = caption;
  let tabularBody = inner.slice(bodyStart);
  if (!effectiveCaption && tabMatch.envName === 'longtable') {
    const innerCap = findCommandValue(tabularBody, 'caption');
    if (innerCap) {
      effectiveCaption = innerCap;
      tabularBody = stripCommandCalls(tabularBody, ['caption']);
    }
  }

  tabularBody = tabularBody
    .replace(/\\(endfirsthead|endhead|endfoot|endlastfoot)\b/g, '');

  const rawRows = splitTopLevelRows(tabularBody);
  const cleanRowsData: Array<{
    rawCells: string[];
    hadRuleAfter: boolean;
  }> = [];

  for (let rIdx = 0; rIdx < rawRows.length; rIdx += 1) {
    let r = rawRows[rIdx]
      .replace(/\\(hline|toprule|midrule|bottomrule)\b/g, '')
      .replace(/\\specialrule\{[^{}]*\}\{[^{}]*\}\{[^{}]*\}/g, '')
      .replace(/\\cline\{[^{}]*\}/g, '')
      .replace(/\\cmidrule(?:\([^)]*\))?\{[^{}]*\}/g, '')
      .replace(/\\addlinespace(?:\[[^\]]*\])?/g, '')
      .trim();

    if (!r) continue;
    const nextRaw = rawRows[rIdx + 1] || '';
    const hadRuleAfter = /\\(midrule|hline)\b/.test(nextRaw);
    cleanRowsData.push({
      rawCells: splitTopLevelCols(r),
      hadRuleAfter,
    });
  }

  if (cleanRowsData.length === 0) return null;

  // Detect header row count: if row 1 had \multicolumn (grouped header) or \midrule appears after row 1/2
  let headerRowCount = 1;
  if (
    cleanRowsData.length > 2 &&
    cleanRowsData[0].rawCells.some((c) => c.includes('\\multicolumn')) &&
    cleanRowsData[1].hadRuleAfter
  ) {
    headerRowCount = 2;
  }

  const parsedHeaders = cleanRowsData.slice(0, headerRowCount).map((row) =>
    row.rawCells.map((c) => {
      const parsed = parseSingleCellSpan(c);
      return {
        text: parsed.text || 'Column',
        ...(parsed.colSpan ? { colSpan: parsed.colSpan } : {}),
      };
    })
  );

  // Determine exact column count from the header grid (summing colSpans) & data rows
  const headerGridWidths = parsedHeaders.map((hRow) =>
    hRow.reduce((acc, cell) => acc + (cell.colSpan || 1), 0)
  );
  const bodyMerges: Array<{
    row: number;
    col: number;
    rowSpan: number;
    colSpan: number;
  }> = [];
  const parsedBodyRows = cleanRowsData.slice(headerRowCount).map((row, bRowIdx) => {
    const expanded: string[] = [];
    for (const c of row.rawCells) {
      const parsed = parseSingleCellSpan(c);
      const colStart = expanded.length;
      expanded.push(parsed.text);
      if (parsed.colSpan && parsed.colSpan > 1) {
        bodyMerges.push({
          row: bRowIdx,
          col: colStart,
          rowSpan: 1,
          colSpan: parsed.colSpan,
        });
        for (let k = 1; k < parsed.colSpan; k += 1) expanded.push('');
      }
    }
    return expanded;
  });

  const colCount = Math.max(
    ...headerGridWidths,
    ...parsedBodyRows.map((r) => r.length),
    1
  );

  // Pad last header row if shorter than colCount
  const lastHeaderIdx = parsedHeaders.length - 1;
  while (
    parsedHeaders[lastHeaderIdx].reduce((acc, c) => acc + (c.colSpan || 1), 0) <
    colCount
  ) {
    parsedHeaders[lastHeaderIdx].push({ text: 'Column' });
  }

  const normalizedDataRows =
    parsedBodyRows.length > 0
      ? parsedBodyRows.map((r) => {
          const copy = [...r];
          while (copy.length < colCount) copy.push('');
          return copy.slice(0, colCount);
        })
      : [new Array<string>(colCount).fill('')];

  const attrs: AcademicTableData = {
    id: `tbl-latex-${Date.now()}-${tableCounter}`,
    title: cleanPlainLatexText(effectiveCaption) || `Imported Table ${tableCounter}`,
    stylePreset: 'booktabs',
    span: isFullSpanWrapper || colCount > 4 ? 'full' : 'column',
    headerRows: parsedHeaders,
    rows: normalizedDataRows,
    ...(bodyMerges.length > 0 ? { bodyMerges } : {}),
    highlightLastRow: false,
    footnote,
  };

  return { type: 'academicTable', attrs };
}

function parseBibliography(rawBib: string): {
  references: ReferenceItem[];
  refKeyMap: Map<string, string>;
} {
  const references: ReferenceItem[] = [];
  const refKeyMap = new Map<string, string>();
  const inner = rawBib
    .replace(/^\\begin\{thebibliography\}(?:\{[^{}]*\})?/, '')
    .replace(/\\end\{thebibliography\}$/, '');

  const parts = inner.split(/\\bibitem(?:\[[^\]]*\])?\{([^}]+)\}/);
  for (let i = 1; i < parts.length; i += 2) {
    const key = parts[i].trim();
    const rawBody = (parts[i + 1] || '').trim();
    if (!key) continue;
    const clean = cleanPlainLatexText(rawBody);
    const id = `ref-latex-${Date.now()}-${references.length + 1}`;
    refKeyMap.set(key, id);

    const yearMatch = clean.match(/\b(19\d{2}|20\d{2})\b/);
    const year = yearMatch ? yearMatch[1] : '2025';
    const quotedMatch = clean.match(/“([^”]+)”|"([^"]+)"/);

    let authors = '';
    let title = '';
    let venue = '';

    if (quotedMatch && quotedMatch.index !== undefined) {
      title = (quotedMatch[1] || quotedMatch[2]).replace(/,\s*$/, '').trim();
      authors = clean.slice(0, quotedMatch.index).replace(/,\s*$/, '').trim();
      venue = clean
        .slice(quotedMatch.index + quotedMatch[0].length)
        .replace(/^[,\s.]+/, '')
        .trim();
    } else {
      // Unquoted bibitem: "Author1, A., Author2, B. (2023). Title sentence. Journal Name, 12(3)."
      const parenYear = clean.match(/\(\s*(19\d{2}|20\d{2})\s*\)\.?\s*/);
      if (parenYear && parenYear.index !== undefined) {
        authors = clean.slice(0, parenYear.index).replace(/[,\s.]+$/, '').trim();
        const rest = clean.slice(parenYear.index + parenYear[0].length).trim();
        const dotIdx = rest.indexOf('. ');
        if (dotIdx > 4) {
          title = rest.slice(0, dotIdx).trim();
          venue = rest.slice(dotIdx + 2).trim();
        } else {
          title = rest;
        }
      } else {
        const sentences = clean.split(/\.\s+/);
        if (sentences.length >= 2) {
          authors = sentences[0].trim();
          title = sentences[1].trim();
          venue = sentences.slice(2).join('. ').trim();
        } else {
          title = clean;
        }
      }
    }

    references.push({
      id,
      authors: authors || 'Author',
      year,
      title: title || clean || key,
      venue: venue || '',
      details: '',
      type: /\b(proc|conference|symposium|workshop|icml|neurips|cvpr|iclr|acl|ieee)\b/i.test(
        venue
      )
        ? 'conference'
        : 'journal',
    });
  }

  return { references, refKeyMap };
}

function parseEmbeddedBibtex(rawBibtex: string): {
  references: ReferenceItem[];
  refKeyMap: Map<string, string>;
} {
  const references: ReferenceItem[] = [];
  const refKeyMap = new Map<string, string>();
  const rawEntries = rawBibtex.split(/@(?=\w+\s*\{)/).filter((s) => s.trim());

  for (const entry of rawEntries) {
    const headerMatch = entry.match(/^(\w+)\s*\{\s*([^,\s]+)\s*,/);
    if (!headerMatch) continue;
    const key = headerMatch[2].trim();
    const parsed = parseBibtexEntries(`@${entry}`);
    if (parsed.length > 0) {
      const id = `ref-bib-${Date.now()}-${references.length + 1}`;
      refKeyMap.set(key, id);
      references.push({
        ...parsed[0],
        id,
        authors: cleanPlainLatexText(parsed[0].authors) || parsed[0].authors,
        title: cleanPlainLatexText(parsed[0].title) || parsed[0].title,
        venue: cleanPlainLatexText(parsed[0].venue) || parsed[0].venue,
      });
    }
  }
  return { references, refKeyMap };
}

function splitTopLevelListItems(inner: string): Array<{ label?: string; body: string }> {
  const items: Array<{ label?: string; body: string }> = [];
  let depth = 0;
  let i = 0;
  let currentStart = -1;
  let currentLabel: string | undefined;

  while (i < inner.length) {
    if (inner.startsWith('\\begin{', i) && !isEscaped(inner, i)) {
      const grp = extractBalancedGroup(inner, i + '\\begin'.length, '{', '}');
      if (grp && ['itemize', 'enumerate', 'description'].includes(grp.content)) {
        depth += 1;
        i = grp.endIndex;
        continue;
      }
    }
    if (inner.startsWith('\\end{', i) && !isEscaped(inner, i)) {
      const grp = extractBalancedGroup(inner, i + '\\end'.length, '{', '}');
      if (grp && ['itemize', 'enumerate', 'description'].includes(grp.content)) {
        depth = Math.max(0, depth - 1);
        i = grp.endIndex;
        continue;
      }
    }
    if (
      depth === 0 &&
      inner.startsWith('\\item', i) &&
      !isEscaped(inner, i) &&
      !/[a-zA-Z]/.test(inner[i + 5] || '')
    ) {
      if (currentStart >= 0) {
        items.push({
          label: currentLabel,
          body: inner.slice(currentStart, i).trim(),
        });
      }
      let nextPos = i + 5;
      const opt = readOptionalBracket(inner, nextPos);
      if (opt) {
        currentLabel = cleanPlainLatexText(opt.arg);
        nextPos = opt.nextIdx;
      } else {
        currentLabel = undefined;
      }
      currentStart = nextPos;
      i = nextPos;
      continue;
    }
    i += 1;
  }

  if (currentStart >= 0) {
    items.push({
      label: currentLabel,
      body: inner.slice(currentStart).trim(),
    });
  }
  return items.filter((it) => it.body.length > 0 || it.label);
}

function parseListBlock(
  rawInner: string,
  envName: string,
  refKeyMap: Map<string, string>,
  labelRefMap: Map<string, { label: string; kind: string }>,
  verbatimInlineMap: Map<string, string>,
  stats: LatexParseStats
): Record<string, unknown> | null {
  const ordered = envName === 'enumerate';
  const isDescription = envName === 'description';
  const items = splitTopLevelListItems(rawInner);
  if (items.length === 0) return null;

  stats.lists += 1;

  const listItems: Array<Record<string, unknown>> = [];

  for (const item of items) {
    let itemBody = item.body;
    const nestedBlocks: Array<Record<string, unknown>> = [];

    // Extract nested lists inside this \item
    itemBody = replaceAllBalancedEnvs(
      itemBody,
      ['itemize', 'enumerate', 'description'],
      (nestedMatch) => {
        const nestedNode = parseListBlock(
          nestedMatch.inner,
          nestedMatch.envName,
          refKeyMap,
          labelRefMap,
          verbatimInlineMap,
          stats
        );
        if (nestedNode) {
          const token = `@@NESTED_LIST_${nestedBlocks.length}@@`;
          nestedBlocks.push(nestedNode);
          return `\n${token}\n`;
        }
        return '';
      }
    );

    const contentChildren: Array<Record<string, unknown>> = [];
    const segments = itemBody
      .split(/(@@NESTED_LIST_\d+@@)/g)
      .map((s) => s.trim())
      .filter(Boolean);

    for (const seg of segments) {
      const m = seg.match(/^@@NESTED_LIST_(\d+)@@$/);
      if (m) {
        const blk = nestedBlocks[Number(m[1])];
        if (blk) contentChildren.push(blk);
        continue;
      }
      const inline = parseInlineLatex(
        seg,
        refKeyMap,
        labelRefMap,
        verbatimInlineMap
      );
      if (isDescription && item.label && contentChildren.length === 0) {
        inline.unshift({
          type: 'text',
          text: `${item.label}: `,
          marks: [{ type: 'bold' }],
        });
      }
      if (inline.length > 0) {
        contentChildren.push({ type: 'paragraph', content: inline });
      }
    }

    if (contentChildren.length === 0) {
      contentChildren.push({
        type: 'paragraph',
        content:
          isDescription && item.label
            ? [{ type: 'text', text: item.label, marks: [{ type: 'bold' }] }]
            : [{ type: 'text', text: ' ' }],
      });
    }

    listItems.push({
      type: 'listItem',
      content: contentChildren,
    });
  }

  return {
    type: ordered ? 'orderedList' : 'bulletList',
    content: listItems,
  };
}

function formatAlgorithmPseudocode(raw: string): string {
  let clean = raw
    .replace(/\\caption\{[^{}]*\}/g, '')
    .replace(/\\label\{[^{}]*\}/g, '')
    .replace(/\\begin\{algorithmic\}(?:\[[^\]]*\])?/g, '')
    .replace(/\\end\{algorithmic\}/g, '')
    .replace(/\\begin\{algorithmicx\}/g, '')
    .replace(/\\end\{algorithmicx\}/g, '');

  const lines = clean.split(/\r?\n/);
  const out: string[] = [];
  let indent = 0;

  for (const rawLine of lines) {
    let line = rawLine.trim();
    if (!line) continue;

    if (/^\\(EndIf|EndFor|EndWhile|EndFunction|EndProcedure|ENDIF|ENDFOR|ENDWHILE)\b/i.test(line)) {
      indent = Math.max(0, indent - 1);
      line = line.replace(/^\\(?:EndIf|EndFor|EndWhile|EndFunction|EndProcedure|ENDIF|ENDFOR|ENDWHILE)\b/i, 'end');
    } else if (/^\\(Else|ElsIf|ELSE|ELSIF)\b/i.test(line)) {
      indent = Math.max(0, indent - 1);
      line = line
        .replace(/^\\Else\b/i, 'else')
        .replace(/^\\ElsIf\{([^{}]*)\}/i, 'else if $1 then');
      out.push(`${'  '.repeat(indent)}${line}`);
      indent += 1;
      continue;
    }

    const prefix = '  '.repeat(indent);
    const opensBlock = /^\\(If|For|ForAll|While|Function|Procedure|IF|FOR|WHILE)\b/i.test(line);

    line = line
      .replace(/^\\(Require|Input|KwIn)\b\s*/i, 'Input: ')
      .replace(/^\\(Ensure|Output|KwOut)\b\s*/i, 'Output: ')
      .replace(/^\\(State|STATE)\b\s*/i, '')
      .replace(/^\\(Return|RETURN)\b\s*/i, 'return ')
      .replace(/^\\If\{([^{}]*)\}/i, 'if $1 then')
      .replace(/^\\For\{([^{}]*)\}/i, 'for $1 do')
      .replace(/^\\ForAll\{([^{}]*)\}/i, 'for all $1 do')
      .replace(/^\\While\{([^{}]*)\}/i, 'while $1 do')
      .replace(/^\\Function\{([^{}]*)\}\{([^{}]*)\}/i, 'function $1($2)')
      .replace(/^\\Procedure\{([^{}]*)\}\{([^{}]*)\}/i, 'procedure $1($2)')
      .replace(/\\Comment\{([^{}]*)\}/g, '  // $1')
      .replace(/\\tcp\{([^{}]*)\}/g, '  // $1')
      .replace(/\\;\s*$/g, '')
      .replace(/\\gets\b/g, '←')
      .replace(/\\leftarrow\b/g, '←')
      .replace(/\\rightarrow\b/g, '→');

    line = cleanTableCellText(line);
    if (line) {
      out.push(`${prefix}${line}`);
      if (opensBlock) indent += 1;
    }
  }

  return out.join('\n').trim();
}

function parseAuthorsAndAffiliations(source: string): {
  authors: AuthorEntry[];
  authorsLine: string;
  affiliationsLine: string;
  correspondingNote: string;
} {
  const authorCalls = findAllCommandCalls(source, 'author');
  const affilCalls = [
    ...findAllCommandCalls(source, 'affil'),
    ...findAllCommandCalls(source, 'affiliation'),
    ...findAllCommandCalls(source, 'institute'),
    ...findAllCommandCalls(source, 'address'),
  ];
  const emailCalls = [
    ...findAllCommandCalls(source, 'email'),
    ...findAllCommandCalls(source, 'ead'),
  ];
  const thanksCalls = findAllCommandCalls(source, 'thanks');
  const correspondingNote = thanksCalls
    .map((t) => cleanPlainLatexText(t.arg))
    .filter(Boolean)
    .join('; ');

  // Map authblk \affil[1]{MIT}
  const affilByMark = new Map<string, string>();
  const globalAffiliations: string[] = [];
  for (const af of affilCalls) {
    // Support \and inside \institute{Inst A \and Inst B}
    const subInsts = af.arg.split(/\\and\b/).map((s) => s.trim()).filter(Boolean);
    if (af.optArg) {
      affilByMark.set(af.optArg.trim(), cleanPlainLatexText(af.arg));
    } else if (subInsts.length > 1) {
      subInsts.forEach((inst, idx) => {
        const cleaned = cleanPlainLatexText(inst);
        affilByMark.set(String(idx + 1), cleaned);
        globalAffiliations.push(cleaned);
      });
    } else {
      const cleaned = cleanPlainLatexText(af.arg);
      if (cleaned) globalAffiliations.push(cleaned);
    }
  }

  const globalEmails = emailCalls
    .map((e) => cleanPlainLatexText(e.arg))
    .filter(Boolean);

  const authors: AuthorEntry[] = [];

  if (authorCalls.length > 1) {
    // authblk pattern: multiple \author[mark]{Name}
    authorCalls.forEach((ac, idx) => {
      const mark = ac.optArg?.trim() || '';
      const name = cleanPlainLatexText(ac.arg);
      if (!name) return;
      const affKeys = mark.split(',').map((k) => k.trim()).filter(Boolean);
      const matchedAffs = affKeys
        .map((k) => affilByMark.get(k))
        .filter((v): v is string => Boolean(v));
      authors.push({
        id: `a-latex-${idx + 1}`,
        name,
        superscript: mark,
        affiliation: matchedAffs.join('; ') || globalAffiliations[0] || '',
        email: globalEmails[idx] || '',
        isCorresponding: idx === 0,
      });
    });
  } else if (authorCalls.length === 1) {
    const rawAuthorArg = authorCalls[0].arg;
    // Check IEEEtran \IEEEauthorblockN / \IEEEauthorblockA
    if (rawAuthorArg.includes('\\IEEEauthorblockN')) {
      const blockNs = findAllCommandCalls(rawAuthorArg, 'IEEEauthorblockN');
      const blockAs = findAllCommandCalls(rawAuthorArg, 'IEEEauthorblockA');
      blockNs.forEach((bn, idx) => {
        const rawN = bn.arg;
        const marks = Array.from(rawN.matchAll(/\\IEEEauthorrefmark\{([^{}]*)\}/g)).map(
          (m) => m[1]
        );
        const name = cleanPlainLatexText(rawN);
        const aff = blockAs[idx] ? cleanPlainLatexText(blockAs[idx].arg) : '';
        if (name) {
          authors.push({
            id: `a-latex-${idx + 1}`,
            name,
            superscript: marks.join(','),
            affiliation: aff,
            email: globalEmails[idx] || '',
            isCorresponding: idx === 0,
          });
        }
      });
    } else {
      // Split on \and or \\
      const chunks = rawAuthorArg
        .split(/\\and\b/)
        .map((s) => s.trim())
        .filter(Boolean);
      chunks.forEach((chunk, idx) => {
        const instMatch = chunk.match(/\\inst\{([^{}]*)\}/);
        const supMatch = chunk.match(/\\textsuperscript\{([^{}]*)\}/);
        const sup = instMatch?.[1] || supMatch?.[1] || '';
        const name = cleanPlainLatexText(chunk);
        if (!name) return;
        const affKeys = sup.split(',').map((k) => k.trim()).filter(Boolean);
        const matchedAff =
          affKeys
            .map((k) => affilByMark.get(k))
            .filter(Boolean)
            .join('; ') || globalAffiliations[idx] || globalAffiliations[0] || '';
        authors.push({
          id: `a-latex-${idx + 1}`,
          name,
          superscript: sup,
          affiliation: matchedAff,
          email: globalEmails[idx] || '',
          isCorresponding: idx === 0,
        });
      });
    }
  }

  const authorsLine = authors.map((a) => a.name).join(', ');
  const uniqueAffs = Array.from(
    new Set([
      ...authors.map((a) => a.affiliation).filter(Boolean),
      ...globalAffiliations,
    ])
  );
  const affiliationsLine = uniqueAffs.join(' · ');

  return {
    authors,
    authorsLine,
    affiliationsLine,
    correspondingNote,
  };
}

function registerHeadingAndEquationLabels(
  source: string,
  theoremNames: string[]
): Map<string, { label: string; kind: string }> {
  const labelMap = new Map<string, { label: string; kind: string }>();

  let sec = 0;
  let subsec = 0;
  let subsubsec = 0;
  let eq = 0;
  let fig = 0;
  let tbl = 0;
  let thm = 0;

  const thmSet = new Set(theoremNames);
  const tokenRe =
    /\\(part|chapter|section|subsection|subsubsection)\*?(?![a-zA-Z])|\\begin\{([a-zA-Z*]+)\}|\\label\{([^{}]+)\}/g;

  let currentContextKind = '';
  let currentContextNum = '';
  let m: RegExpExecArray | null;

  while ((m = tokenRe.exec(source)) !== null) {
    if (isEscaped(source, m.index)) continue;

    if (m[1]) {
      const cmd = m[1];
      if (cmd === 'section' || cmd === 'chapter' || cmd === 'part') {
        sec += 1;
        subsec = 0;
        subsubsec = 0;
        currentContextKind = 'Section';
        currentContextNum = `${sec}`;
      } else if (cmd === 'subsection') {
        subsec += 1;
        subsubsec = 0;
        currentContextKind = 'Section';
        currentContextNum = `${sec || 1}.${subsec}`;
      } else {
        subsubsec += 1;
        currentContextKind = 'Section';
        currentContextNum = `${sec || 1}.${subsec || 1}.${subsubsec}`;
      }
    } else if (m[2]) {
      const env = m[2];
      if (
        env === 'equation' ||
        env === 'align' ||
        env === 'alignat' ||
        env === 'flalign' ||
        env === 'gather' ||
        env === 'multline' ||
        env === 'eqnarray'
      ) {
        eq += 1;
        currentContextKind = 'Equation';
        currentContextNum = `(${eq})`;
      } else if (
        env === 'figure' ||
        env === 'figure*' ||
        env === 'wrapfigure' ||
        env === 'SCfigure'
      ) {
        fig += 1;
        currentContextKind = 'Fig.';
        currentContextNum = `${fig}`;
      } else if (
        env === 'table' ||
        env === 'table*' ||
        env === 'sidewaystable' ||
        env === 'wraptable' ||
        env === 'longtable'
      ) {
        tbl += 1;
        currentContextKind = 'Table';
        currentContextNum = `${tbl}`;
      } else if (thmSet.has(env) && env !== 'proof') {
        thm += 1;
        currentContextKind = DEFAULT_THEOREM_TITLES[env] || env;
        currentContextNum = `${thm}`;
      }
    } else if (m[3]) {
      const key = m[3].trim();
      if (key && currentContextNum) {
        // Check prefix hints like fig:, eq:, tab:, sec:, alg:
        let kind = currentContextKind;
        if (key.startsWith('fig:')) kind = 'Fig.';
        else if (key.startsWith('tab:') || key.startsWith('tbl:')) kind = 'Table';
        else if (key.startsWith('eq:')) kind = 'Equation';
        else if (key.startsWith('sec:')) kind = 'Section';
        labelMap.set(key, { label: currentContextNum, kind });
      }
    }
  }

  return labelMap;
}

export function parseLatexDocument(
  rawLatex: string,
  options: { includeHeader?: boolean } = {}
): ParsedLatexDocument {
  const { includeHeader = false } = options;
  let working = rawLatex || '';

  // 0. Extract embedded BibTeX blocks (filecontents or pasted @article{...}) before comment stripping
  let bibtexReferences: ReferenceItem[] = [];
  const bibtexKeyMap = new Map<string, string>();
  working = replaceAllBalancedEnvs(
    working,
    ['filecontents', 'filecontents*'],
    (match) => {
      if (/@\w+\s*\{/.test(match.inner)) {
        const parsedBibtex = parseEmbeddedBibtex(match.inner);
        bibtexReferences = [...bibtexReferences, ...parsedBibtex.references];
        parsedBibtex.refKeyMap.forEach((id, k) => bibtexKeyMap.set(k, id));
      }
      return '';
    }
  );

  // If user pasted raw @article/@inproceedings BibTeX at the bottom without filecontents
  if (!working.includes('\\begin{thebibliography}') && /\n\s*@(?:article|inproceedings|conference|book|misc|phdthesis|techreport)\s*\{/i.test(working)) {
    const bibMatch = working.match(
      /\n\s*(@(?:article|inproceedings|conference|book|misc|phdthesis|techreport)\s*\{[\s\S]*)$/i
    );
    if (bibMatch && bibMatch.index !== undefined) {
      const parsedBibtex = parseEmbeddedBibtex(bibMatch[1]);
      bibtexReferences = [...bibtexReferences, ...parsedBibtex.references];
      parsedBibtex.refKeyMap.forEach((id, k) => bibtexKeyMap.set(k, id));
      working = working.slice(0, bibMatch.index);
    }
  }

  // 1. Protect raw verbatim / code / algorithm blocks & inline \verb|...| BEFORE comment stripping!
  const verbatimBlockMap = new Map<string, { envName: string; caption: string; code: string }>();
  const verbatimInlineMap = new Map<string, string>();
  let verbCounter = 0;

  // Inline \verb|...| or \lstinline|...|
  working = working.replace(
    /\\(?:verb\*?|lstinline(?:\[[^\]]*\])?)([^\sa-zA-Z{])([\s\S]*?)\1/g,
    (_m, _delim: string, code: string) => {
      const token = `@@SCHOLAR_VERB_${verbCounter++}@@`;
      verbatimInlineMap.set(token, code);
      return token;
    }
  );

  working = replaceAllBalancedEnvs(
    working,
    ['verbatim', 'verbatim*', 'lstlisting', 'minted', 'algorithm', 'algorithm2e'],
    (match) => {
      const token = `\n\n@@SCHOLAR_VERB_BLK_${verbCounter++}@@\n\n`;
      let code = match.inner;
      let caption = '';
      if (match.envName === 'algorithm' || match.envName === 'algorithm2e') {
        caption = cleanPlainLatexText(findCommandValue(code, 'caption'));
        code = formatAlgorithmPseudocode(code);
      } else {
        // Remove optional minted language brace or lstlisting key-value brackets
        if (match.envName === 'minted') {
          const langArg = readRequiredArgOnly(code, 0);
          if (langArg) code = code.slice(langArg.nextIdx);
        }
        code = code.replace(/^\s*\r?\n/, '').replace(/\r?\n\s*$/, '');
      }
      verbatimBlockMap.set(token.trim(), {
        envName: match.envName,
        caption,
        code,
      });
      return token;
    }
  );

  // 2. Strip LaTeX % comments
  const cleanedSource = stripLatexComments(working);

  // 3. Split preamble vs body
  const docStartMatch = cleanedSource.match(/\\begin\{document\}/);
  const docEndMatch = cleanedSource.match(/\\end\{document\}/);
  const preamble =
    docStartMatch && docStartMatch.index !== undefined
      ? cleanedSource.slice(0, docStartMatch.index)
      : cleanedSource;

  let body =
    docStartMatch && docStartMatch.index !== undefined
      ? cleanedSource.slice(
          docStartMatch.index + docStartMatch[0].length,
          docEndMatch && docEndMatch.index !== undefined
            ? docEndMatch.index
            : cleanedSource.length
        )
      : cleanedSource;

  // 4. Extract custom macros & theorems from preamble + body, then expand macros
  const { macros, customTheorems } = extractPreambleMacros(cleanedSource);
  const theoremTitleMap: Record<string, string> = {
    ...DEFAULT_THEOREM_TITLES,
    ...customTheorems,
  };
  const theoremEnvNames = Object.keys(theoremTitleMap);

  const expandedSource = expandMacros(cleanedSource, macros);
  body = expandMacros(body, macros);

  // 5. Extract metadata (title, subtitle, authors, affiliations, abstract, keywords)
  const rawTitle = findCommandValue(expandedSource, 'title');
  const rawSubtitle = findCommandValue(expandedSource, 'subtitle');
  const fullRawTitle = rawSubtitle ? `${rawTitle}: ${rawSubtitle}` : rawTitle;
  const title = cleanPlainLatexText(fullRawTitle);

  const { authors, authorsLine, affiliationsLine, correspondingNote } =
    parseAuthorsAndAffiliations(expandedSource);

  const keywordsRaw =
    findCommandValue(expandedSource, 'keywords') ||
    (expandedSource.match(/\\begin\{IEEEkeywords\}([\s\S]*?)\\end\{IEEEkeywords\}/)?.[1] ||
      '') ||
    (expandedSource.match(/\\begin\{keyword\}([\s\S]*?)\\end\{keyword\}/)?.[1] || '');
  const keywordsText = cleanPlainLatexText(keywordsRaw);

  let rawAbstract = '';
  body = replaceAllBalancedEnvs(body, ['abstract'], (match) => {
    if (!rawAbstract) rawAbstract = match.inner.trim();
    return '';
  });
  if (!rawAbstract) {
    const absCmd = findCommandValue(body, 'abstract');
    if (absCmd) {
      rawAbstract = absCmd.trim();
      body = stripCommandCalls(body, ['abstract']);
    }
  }
  const abstractText = cleanPlainLatexText(rawAbstract);

  body = replaceAllBalancedEnvs(
    body,
    ['IEEEkeywords', 'keyword'],
    () => ''
  );

  // 6. Extract bibliography block & merge keys with BibTeX
  let references: ReferenceItem[] = [...bibtexReferences];
  const refKeyMap = new Map<string, string>(bibtexKeyMap);
  let hasReferencesBlock = references.length > 0;

  body = replaceAllBalancedEnvs(body, ['thebibliography'], (match) => {
    const parsedBib = parseBibliography(match.full);
    references = [...references, ...parsedBib.references];
    parsedBib.refKeyMap.forEach((id, k) => refKeyMap.set(k, id));
    hasReferencesBlock = true;
    return '\n\n@@SCHOLAR_REFS_BLOCK@@\n\n';
  });

  // Also replace \bibliography{...} or \printbibliography if present
  body = body.replace(
    /\\(?:bibliography(?:\[[^\]]*\])?\{[^{}]*\}|printbibliography(?:\[[^\]]*\])?)/g,
    () => {
      if (hasReferencesBlock) return '\n\n@@SCHOLAR_REFS_BLOCK@@\n\n';
      return '';
    }
  );

  // 7. Strip preamble/layout commands if user pasted without \begin{document} or inside body
  if (!docStartMatch && preamble) {
    body = stripCommandCalls(body, [
      'documentclass',
      'usepackage',
      'usetikzlibrary',
      'geometry',
      'hypersetup',
      'pagestyle',
      'thispagestyle',
      'graphicspath',
      'bibliographystyle',
      'theoremstyle',
      'lstset',
      'captionsetup',
      'addbibresource',
      'newcommand',
      'renewcommand',
      'providecommand',
      'DeclareMathOperator',
      'newtheorem',
    ]);
  }

  body = stripCommandCalls(body, [
    'title',
    'subtitle',
    'author',
    'affil',
    'affiliation',
    'institute',
    'address',
    'email',
    'ead',
    'date',
    'keywords',
    'bibliographystyle',
    'authorrunning',
    'titlerunning',
    'vspace',
    'hspace',
    'thispagestyle',
    'pagestyle',
    'pagenumbering',
    'setcounter',
    'setlength',
    'numberwithin',
  ]);

  body = body
    .replace(
      /\\(maketitle|tableofcontents|listoffigures|listoftables|appendix|newpage|clearpage|cleardoublepage|pagebreak|medskip|bigskip|smallskip|noindent|balance|onecolumn|twocolumn|IEEEpeerreviewmaketitle)\b/g,
      ''
    );

  // Replace \hrule / \line with clean paragraph breaks
  body = body.replace(/\\hrule\b/g, '\n\n@@SCHOLAR_HR@@\n\n');

  // 8. Register all \label{...} targets in document order BEFORE replacing blocks
  const labelRefMap = registerHeadingAndEquationLabels(body, theoremEnvNames);

  // 9. Replace structured block environments with indexed placeholders
  const blockStore: Array<Record<string, unknown>> = [];
  const stats: LatexParseStats = {
    sections: 0,
    paragraphs: 0,
    equations: 0,
    tables: 0,
    figures: 0,
    lists: 0,
    blocks: 0,
    references: references.length,
  };

  const addBlockPlaceholder = (node: Record<string, unknown> | null): string => {
    if (!node) return '\n\n';
    const token = `\n\n@@SCHOLAR_BLOCK_${blockStore.length}@@\n\n`;
    blockStore.push(node);
    return token;
  };

  // 9a. Restore verbatim / algorithm placeholders into blockStore
  body = body.replace(/@@SCHOLAR_VERB_BLK_(\d+)@@/g, (token) => {
    const entry = verbatimBlockMap.get(token);
    if (!entry || !entry.code) return '\n\n';
    const parts: string[] = [];
    if (entry.caption) {
      parts.push(
        addBlockPlaceholder({
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Algorithm: ', marks: [{ type: 'bold' }] },
            { type: 'text', text: entry.caption, marks: [{ type: 'italic' }] },
          ],
        })
      );
    }
    stats.blocks += 1;
    parts.push(
      addBlockPlaceholder({
        type: 'codeBlock',
        content: [{ type: 'text', text: entry.code }],
      })
    );
    return parts.join('\n');
  });

  // 9b. Tables (wrapped table/table*/sidewaystable/wraptable & standalone tabular/tabularx/longtable)
  let tableCounter = 0;
  body = replaceAllBalancedEnvs(
    body,
    ['table*', 'table', 'sidewaystable', 'wraptable'],
    (match) => {
      tableCounter += 1;
      const caption = findCommandValue(match.inner, 'caption');
      const tblNode = parseTabularToAcademicTable(
        match.inner,
        caption,
        tableCounter,
        match.envName.includes('*') || match.envName === 'sidewaystable'
      );
      if (tblNode) {
        stats.tables += 1;
        return addBlockPlaceholder(tblNode);
      }
      return '\n\n';
    }
  );
  body = replaceAllBalancedEnvs(
    body,
    ['tabularx', 'tabular*', 'tabular', 'longtable'],
    (match) => {
      tableCounter += 1;
      const tblNode = parseTabularToAcademicTable(
        match.full,
        '',
        tableCounter,
        match.envName === 'longtable'
      );
      if (tblNode) {
        stats.tables += 1;
        return addBlockPlaceholder(tblNode);
      }
      return '\n\n';
    },
    false
  );

  // 9c. Figures (figure, figure*, wrapfigure, SCfigure) -> native academicFigure nodes
  let figureCounter = 0;
  body = replaceAllBalancedEnvs(
    body,
    ['figure*', 'figure', 'wrapfigure', 'SCfigure'],
    (match) => {
      figureCounter += 1;
      const inner = match.inner;
      const allCaps = findAllCommandCalls(inner, 'caption');
      const mainCapRaw =
        allCaps.length > 0
          ? allCaps[allCaps.length - 1].arg
          : findCommandValue(inner, 'subcaption');
      const graphicPath = cleanPlainLatexText(findCommandValue(inner, 'includegraphics'));
      const cleanCap = cleanPlainLatexText(mainCapRaw);
      stats.figures += 1;
      return addBlockPlaceholder({
        type: 'academicFigure',
        attrs: {
          id: `fig-latex-${Date.now()}-${figureCounter}`,
          src: '',
          caption:
            cleanCap ||
            (graphicPath ? `Imported figure (${graphicPath})` : `Figure ${figureCounter}`),
          widthMode: match.envName.includes('*') ? 'full' : '100%',
          alt: graphicPath || `Figure ${figureCounter}`,
        },
      });
    }
  );

  // 9d. Unwrap subequations so inner equation/align environments parse individually
  body = replaceAllBalancedEnvs(body, ['subequations'], (match) => match.inner);

  // 9e. Display math environments & delimiters
  const mathEnvs = [
    'equation*',
    'equation',
    'align*',
    'align',
    'alignat*',
    'alignat',
    'flalign*',
    'flalign',
    'gather*',
    'gather',
    'multline*',
    'multline',
    'eqnarray*',
    'eqnarray',
    'displaymath',
  ];
  body = replaceAllBalancedEnvs(
    body,
    mathEnvs,
    (match) => {
      const latex = normalizeDisplayMath(match.inner, match.envName);
      if (!latex) return '\n\n';
      stats.equations += 1;
      return addBlockPlaceholder({ type: 'academicEquation', attrs: { latex } });
    },
    false
  );

  body = body.replace(/\\\[([\s\S]*?)\\\]/g, (_m, inner: string) => {
    const latex = normalizeDisplayMath(inner);
    if (!latex) return '\n\n';
    stats.equations += 1;
    return addBlockPlaceholder({ type: 'academicEquation', attrs: { latex } });
  });

  body = body.replace(/\$\$([\s\S]*?)\$\$/g, (_m, inner: string) => {
    const latex = normalizeDisplayMath(inner);
    if (!latex) return '\n\n';
    stats.equations += 1;
    return addBlockPlaceholder({ type: 'academicEquation', attrs: { latex } });
  });

  // 9f. Lists (itemize, enumerate, description — recursive!)
  body = replaceAllBalancedEnvs(
    body,
    ['itemize', 'enumerate', 'description'],
    (match) => {
      const listNode = parseListBlock(
        match.inner,
        match.envName,
        refKeyMap,
        labelRefMap,
        verbatimInlineMap,
        stats
      );
      return addBlockPlaceholder(listNode);
    }
  );

  // 9g. Blockquotes (quote, quotation, verse)
  body = replaceAllBalancedEnvs(body, ['quote', 'quotation', 'verse'], (match) => {
    const inline = parseInlineLatex(
      match.inner.trim(),
      refKeyMap,
      labelRefMap,
      verbatimInlineMap
    );
    if (inline.length === 0) return '\n\n';
    stats.blocks += 1;
    return addBlockPlaceholder({
      type: 'blockquote',
      content: [{ type: 'paragraph', content: inline }],
    });
  });

  // 9h. Theorems, Lemmas, Definitions, Proofs
  let thmCounter = 0;
  body = replaceAllBalancedEnvs(body, theoremEnvNames, (match) => {
    const isProof = match.envName === 'proof';
    if (!isProof) thmCounter += 1;
    const baseLabel = theoremTitleMap[match.envName] || 'Theorem';
    const headerTitle = isProof
      ? match.optArg
        ? `${cleanPlainLatexText(match.optArg)}. `
        : 'Proof. '
      : `${baseLabel} ${thmCounter}${
          match.optArg ? ` (${cleanPlainLatexText(match.optArg)})` : ''
        }. `;

    // Split theorem body on blank lines or inner blocks
    const cleanInner = match.inner.replace(/\\qedhere\b|\\qed\b/g, '').trim();
    const inline = parseInlineLatex(
      cleanInner,
      refKeyMap,
      labelRefMap,
      verbatimInlineMap
    );
    const contentNodes: Array<Record<string, unknown>> = [
      {
        type: 'text',
        text: headerTitle,
        marks: isProof ? [{ type: 'italic' }] : [{ type: 'bold' }],
      },
      ...inline,
    ];
    if (isProof) {
      contentNodes.push({ type: 'text', text: ' □' });
    }
    stats.blocks += 1;
    return addBlockPlaceholder({ type: 'paragraph', content: contentNodes });
  });

  // 9i. Unwrap layout wrappers like center, flushleft, flushright, minipage
  body = replaceAllBalancedEnvs(
    body,
    ['center', 'flushleft', 'flushright'],
    (match) => `\n\n${match.inner}\n\n`
  );

  // 9j. Headings (\part, \chapter, \section, \subsection, \subsubsection)
  const replaceHeadingCommands = (src: string): string => {
    let out = '';
    let pos = 0;
    const regex = /\\(part|chapter|section|subsection|subsubsection)\*?(?![a-zA-Z])/g;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(src)) !== null) {
      if (isEscaped(src, m.index)) continue;
      out += src.slice(pos, m.index);
      const cmd = m[1];
      const parsed = readCommandArg(src, m.index + m[0].length);
      if (parsed) {
        const headingInline = parseInlineLatex(
          parsed.arg,
          refKeyMap,
          labelRefMap,
          verbatimInlineMap
        );
        const level =
          cmd === 'part' || cmd === 'chapter' || cmd === 'section' ? 2 : 3;
        if (headingInline.length > 0) {
          stats.sections += 1;
          out += addBlockPlaceholder({
            type: 'heading',
            attrs: { level },
            content: headingInline,
          });
        }
        pos = parsed.nextIdx;
        regex.lastIndex = pos;
      } else {
        out += m[0];
        pos = m.index + m[0].length;
      }
    }
    out += src.slice(pos);
    return out;
  };
  body = replaceHeadingCommands(body);

  // 10. Assemble document content nodes
  const bodyNodes: Array<Record<string, unknown>> = [];
  const hasHeaderMetadata = Boolean(title || authorsLine || abstractText);

  if (includeHeader && hasHeaderMetadata) {
    const headerData: PaperHeaderData = {
      title: title || 'Imported LaTeX Paper',
      runningHead: (title || 'IMPORTED MANUSCRIPT').toUpperCase().slice(0, 50),
      authors:
        authors.length > 0
          ? authors
          : authorsLine
            ? [
                {
                  id: 'a-latex-1',
                  name: authorsLine,
                  superscript: '',
                  affiliation: affiliationsLine,
                  email: '',
                  isCorresponding: true,
                },
              ]
            : [],
      correspondingNote,
      abstract: abstractText,
      structuredAbstract: { background: '', methods: '', results: '', conclusion: '' },
      keywords: keywordsText,
    };
    bodyNodes.push({ type: 'paperHeader', attrs: { data: headerData } });
    if (abstractText || keywordsText) {
      bodyNodes.push({
        type: 'abstractBlock',
        attrs: {
          data: {
            abstract: headerData.abstract,
            structuredAbstract: headerData.structuredAbstract,
            keywords: headerData.keywords,
          },
        },
      });
    }
  } else {
    // Pure empty-paper mode (no template): preserve inline math/formatting inside Title & Abstract!
    if (fullRawTitle) {
      const titleNodes = parseInlineLatex(
        fullRawTitle,
        refKeyMap,
        labelRefMap,
        verbatimInlineMap
      );
      if (titleNodes.length > 0) {
        bodyNodes.push({
          type: 'heading',
          attrs: { level: 1 },
          content: titleNodes,
        });
      }
    }
    if (authorsLine) {
      bodyNodes.push({
        type: 'paragraph',
        content: [{ type: 'text', text: authorsLine, marks: [{ type: 'italic' }] }],
      });
    }
    if (affiliationsLine) {
      bodyNodes.push({
        type: 'paragraph',
        content: [{ type: 'text', text: affiliationsLine }],
      });
    }
    if (rawAbstract) {
      bodyNodes.push({
        type: 'heading',
        attrs: { level: 2 },
        content: [{ type: 'text', text: 'Abstract' }],
      });
      const absParas = rawAbstract
        .split(/\n\s*\n/)
        .map((p) => p.trim())
        .filter(Boolean);
      for (const ap of absParas) {
        const inlineAbs = parseInlineLatex(
          ap,
          refKeyMap,
          labelRefMap,
          verbatimInlineMap
        );
        if (inlineAbs.length > 0) {
          bodyNodes.push({ type: 'paragraph', content: inlineAbs });
        }
      }
    }
    if (keywordsText) {
      bodyNodes.push({
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Keywords: ', marks: [{ type: 'bold' }] },
          { type: 'text', text: keywordsText, marks: [{ type: 'italic' }] },
        ],
      });
    }
  }

  // 11. Split remaining body text by blank lines & placeholders
  const chunks = body
    .split(/\n\s*\n/)
    .map((c) => c.trim())
    .filter(Boolean);

  for (const chunk of chunks) {
    const subParts = chunk.split(
      /(@@SCHOLAR_BLOCK_\d+@@|@@SCHOLAR_REFS_BLOCK@@|@@SCHOLAR_HR@@)/g
    );
    for (const part of subParts) {
      const trimmedPart = part.trim();
      if (!trimmedPart) continue;

      const blockMatch = trimmedPart.match(/^@@SCHOLAR_BLOCK_(\d+)@@$/);
      if (blockMatch) {
        const idx = Number(blockMatch[1]);
        if (blockStore[idx]) bodyNodes.push(blockStore[idx]);
        continue;
      }
      if (trimmedPart === '@@SCHOLAR_REFS_BLOCK@@') {
        if (!bodyNodes.some((n) => n.type === 'referencesBlock')) {
          bodyNodes.push({ type: 'referencesBlock', attrs: {} });
        }
        continue;
      }
      if (trimmedPart === '@@SCHOLAR_HR@@') {
        bodyNodes.push({ type: 'horizontalRule' });
        continue;
      }

      const inlineNodes = parseInlineLatex(
        trimmedPart,
        refKeyMap,
        labelRefMap,
        verbatimInlineMap
      );
      const nonEmpty = inlineNodes.filter(
        (n) => n.type !== 'text' || String(n.text || '').trim().length > 0
      );
      if (nonEmpty.length > 0) {
        stats.paragraphs += 1;
        bodyNodes.push({ type: 'paragraph', content: inlineNodes });
      }
    }
  }

  if (hasReferencesBlock && !bodyNodes.some((n) => n.type === 'referencesBlock')) {
    bodyNodes.push({ type: 'referencesBlock', attrs: {} });
  }

  if (bodyNodes.length === 0) {
    bodyNodes.push({ type: 'paragraph' });
  }

  stats.references = references.length;

  return {
    title,
    authorsLine,
    affiliationsLine,
    correspondingNote,
    authors,
    abstractText,
    keywordsText,
    bodyNodes,
    references,
    hasHeaderMetadata,
    stats,
  };
}
