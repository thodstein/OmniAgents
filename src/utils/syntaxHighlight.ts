export interface SyntaxSegment {
  text: string;
  cls: string;
}

const TS_KEYWORDS = new Set([
  'import', 'from', 'export', 'default', 'as', 'type', 'interface', 'enum', 'class', 'extends', 'implements',
  'const', 'let', 'var', 'function', 'return', 'async', 'await', 'if', 'else', 'for', 'while', 'do', 'switch',
  'case', 'break', 'continue', 'try', 'catch', 'finally', 'throw', 'new', 'typeof', 'keyof', 'in', 'of',
  'true', 'false', 'null', 'undefined', 'void', 'never', 'any', 'unknown', 'string', 'number', 'boolean',
  'public', 'private', 'protected', 'readonly', 'static',
]);

const RUST_KEYWORDS = new Set([
  'fn', 'let', 'mut', 'pub', 'use', 'mod', 'struct', 'enum', 'impl', 'trait', 'for', 'in', 'while', 'loop',
  'if', 'else', 'match', 'return', 'async', 'await', 'move', 'self', 'Self', 'crate', 'super', 'where',
  'true', 'false', 'Some', 'None', 'Ok', 'Err', 'Result', 'Option', 'String', 'Vec', 'usize', 'bool',
]);

const PY_KEYWORDS = new Set([
  'def', 'class', 'import', 'from', 'as', 'return', 'async', 'await', 'if', 'elif', 'else', 'for', 'while',
  'in', 'is', 'not', 'and', 'or', 'try', 'except', 'finally', 'raise', 'with', 'pass', 'break', 'continue',
  'True', 'False', 'None', 'lambda', 'yield',
]);

const TOKEN_RE =
  /(\/\/.*$|#.*$|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_$][A-Za-z0-9_$]*\b|[{}()[\].,:;?+-/*=<>!&|^~]+)/gm;

export function normalizeSyntaxLang(langOrPath: string): 'ts' | 'json' | 'rust' | 'python' | 'css' | 'md' | 'plain' {
  const s = langOrPath.toLowerCase();
  if (s.endsWith('.json') || s === 'json') return 'json';
  if (s.endsWith('.rs') || s === 'rust') return 'rust';
  if (s.endsWith('.py') || s === 'python') return 'python';
  if (s.endsWith('.css') || s.endsWith('.scss') || s === 'css') return 'css';
  if (s.endsWith('.md') || s === 'markdown' || s === 'md') return 'md';
  if (
    s.endsWith('.ts') ||
    s.endsWith('.tsx') ||
    s.endsWith('.js') ||
    s.endsWith('.jsx') ||
    s.endsWith('.mjs') ||
    s === 'typescript' ||
    s === 'javascript' ||
    s === 'tsx'
  ) {
    return 'ts';
  }
  return 'plain';
}

export function tokenizeCodeLine(line: string, langInput: string): SyntaxSegment[] {
  if (!line) return [{ text: ' ', cls: 'text-slate-100' }];
  const lang = normalizeSyntaxLang(langInput);

  if (lang === 'md') {
    if (/^#{1,6}\s/.test(line)) return [{ text: line, cls: 'text-sky-300 font-semibold' }];
    if (/^\s*[-*+]\s/.test(line) || /^\s*\d+\.\s/.test(line)) return [{ text: line, cls: 'text-emerald-300' }];
    if (/^\s*```/.test(line)) return [{ text: line, cls: 'text-amber-300' }];
    return [{ text: line, cls: 'text-slate-200' }];
  }

  if (lang === 'plain') {
    return [{ text: line, cls: 'text-slate-200' }];
  }

  const kwSet =
    lang === 'rust' ? RUST_KEYWORDS : lang === 'python' ? PY_KEYWORDS : lang === 'ts' ? TS_KEYWORDS : null;

  const segments: SyntaxSegment[] = [];
  let lastIndex = 0;
  TOKEN_RE.lastIndex = 0;

  let m: RegExpExecArray | null;
  while ((m = TOKEN_RE.exec(line)) !== null) {
    if (m.index > lastIndex) {
      segments.push({ text: line.slice(lastIndex, m.index), cls: 'text-slate-200' });
    }
    const tok = m[0];
    let cls = 'text-slate-200';

    if (tok.startsWith('//') || tok.startsWith('/*') || (lang === 'python' && tok.startsWith('#'))) {
      cls = 'text-slate-500 italic';
    } else if (tok.startsWith('"') || tok.startsWith("'") || tok.startsWith('`')) {
      if (lang === 'json' && line.slice(m.index + tok.length).trimStart().startsWith(':')) {
        cls = 'text-sky-300';
      } else {
        cls = 'text-emerald-300';
      }
    } else if (/^\d/.test(tok)) {
      cls = 'text-amber-300';
    } else if (kwSet && kwSet.has(tok)) {
      cls = 'text-violet-300 font-medium';
    } else if (/^[A-Z][A-Za-z0-9_]*$/.test(tok)) {
      cls = 'text-cyan-300';
    } else if (/^[a-z_$][A-Za-z0-9_$]*$/.test(tok)) {
      const nextChar = line[m.index + tok.length];
      cls = nextChar === '(' ? 'text-sky-300' : 'text-slate-100';
    } else {
      cls = 'text-slate-400';
    }

    segments.push({ text: tok, cls });
    lastIndex = m.index + tok.length;
  }

  if (lastIndex < line.length) {
    segments.push({ text: line.slice(lastIndex), cls: 'text-slate-200' });
  }
  return segments;
}
