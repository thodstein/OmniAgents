export interface ClientInlineDiffLine {
  type: 'context' | 'add' | 'remove';
  oldLine: number | null;
  newLine: number | null;
  text: string;
}

export interface RunnerDiagnosticLink {
  file: string;
  line: number;
  label: string;
}

export interface IdeSymbolItem {
  name: string;
  kind: 'function' | 'class' | 'interface' | 'type' | 'const' | 'struct' | 'method';
  line: number;
  exported: boolean;
}

export interface IdeDiagnosticLink {
  raw: string;
  file: string | null;
  line: number;
  column: number;
}

export function extractIdeSymbols(content: string, language: string): IdeSymbolItem[] {
  const lines = content.split('\n');
  const symbols: IdeSymbolItem[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < lines.length; i++) {
    const lineNo = i + 1;
    const raw = lines[i];
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('#')) {
      continue;
    }

    if (language === 'typescript' || language === 'javascript') {
      const fnMatch = trimmed.match(/^(export\s+)?(?:default\s+)?(?:async\s+)?function\s+([A-Za-z_$][A-Za-z0-9_$]*)/);
      if (fnMatch) {
        const key = `fn:${fnMatch[2]}:${lineNo}`;
        if (!seen.has(key)) {
          seen.add(key);
          symbols.push({ name: fnMatch[2], kind: 'function', line: lineNo, exported: Boolean(fnMatch[1]) });
        }
        continue;
      }

      const clsMatch = trimmed.match(/^(export\s+)?(?:abstract\s+)?class\s+([A-Za-z_$][A-Za-z0-9_$]*)/);
      if (clsMatch) {
        symbols.push({ name: clsMatch[2], kind: 'class', line: lineNo, exported: Boolean(clsMatch[1]) });
        continue;
      }

      const ifaceMatch = trimmed.match(/^(export\s+)?interface\s+([A-Za-z_$][A-Za-z0-9_$]*)/);
      if (ifaceMatch) {
        symbols.push({ name: ifaceMatch[2], kind: 'interface', line: lineNo, exported: Boolean(ifaceMatch[1]) });
        continue;
      }

      const typeMatch = trimmed.match(/^(export\s+)?type\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*=/);
      if (typeMatch) {
        symbols.push({ name: typeMatch[2], kind: 'type', line: lineNo, exported: Boolean(typeMatch[1]) });
        continue;
      }

      const constMatch = trimmed.match(
        /^(export\s+)?const\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*(?::[^=]+)?=\s*(?:React\.FC|async\s*\(|\(|function\b|useCallback|useMemo)/,
      );
      if (constMatch) {
        symbols.push({ name: constMatch[2], kind: 'const', line: lineNo, exported: Boolean(constMatch[1]) });
        continue;
      }

      const exportConstSimple = trimmed.match(/^export\s+const\s+([A-Za-z_$][A-Za-z0-9_$]*)\b/);
      if (exportConstSimple) {
        symbols.push({ name: exportConstSimple[1], kind: 'const', line: lineNo, exported: true });
        continue;
      }
    } else if (language === 'rust') {
      const rFn = trimmed.match(/^(pub(?:\([^)]*\))?\s+)?(?:async\s+)?fn\s+([A-Za-z_][A-Za-z0-9_]*)/);
      if (rFn) {
        symbols.push({ name: rFn[2], kind: 'function', line: lineNo, exported: Boolean(rFn[1]) });
        continue;
      }
      const rStruct = trimmed.match(/^(pub(?:\([^)]*\))?\s+)?(?:struct|enum|trait)\s+([A-Za-z_][A-Za-z0-9_]*)/);
      if (rStruct) {
        symbols.push({ name: rStruct[2], kind: 'struct', line: lineNo, exported: Boolean(rStruct[1]) });
        continue;
      }
    } else if (language === 'python') {
      const pyFn = trimmed.match(/^(?:async\s+)?def\s+([A-Za-z_][A-Za-z0-9_]*)/);
      if (pyFn) {
        symbols.push({ name: pyFn[1], kind: 'function', line: lineNo, exported: !pyFn[1].startsWith('_') });
        continue;
      }
      const pyCls = trimmed.match(/^class\s+([A-Za-z_][A-Za-z0-9_]*)/);
      if (pyCls) {
        symbols.push({ name: pyCls[1], kind: 'class', line: lineNo, exported: !pyCls[1].startsWith('_') });
        continue;
      }
    } else if (language === 'json') {
      const jsonKey = raw.match(/^\s{2}"([A-Za-z0-9_.-]+)"\s*:/);
      if (jsonKey) {
        const key = `json:${jsonKey[1]}:${lineNo}`;
        if (!seen.has(key)) {
          seen.add(key);
          symbols.push({ name: jsonKey[1], kind: 'const', line: lineNo, exported: true });
        }
        continue;
      }
    }
  }

  return symbols.slice(0, 120);
}

export function extractTscDiagnosticLinks(diagnostics: string[]): IdeDiagnosticLink[] {
  return diagnostics.map((raw) => {
    const parenMatch = raw.match(/^([^\s(]+)\((\d+),(\d+)\):/);
    if (parenMatch) {
      return {
        raw,
        file: parenMatch[1].replace(/\\/g, '/'),
        line: Number(parenMatch[2]) || 1,
        column: Number(parenMatch[3]) || 1,
      };
    }
    const colonMatch = raw.match(/^([^\s:]+):(\d+):(\d+)\b/);
    if (colonMatch) {
      return {
        raw,
        file: colonMatch[1].replace(/\\/g, '/'),
        line: Number(colonMatch[2]) || 1,
        column: Number(colonMatch[3]) || 1,
      };
    }
    return { raw, file: null, line: 1, column: 1 };
  });
}

export function buildClientInlineDiff(
  originalContent: string,
  draftContent: string,
): { lines: ClientInlineDiffLine[]; added: number; removed: number } {
  if (originalContent === draftContent) {
    return { lines: [], added: 0, removed: 0 };
  }
  const a = originalContent.split('\n');
  const b = draftContent.split('\n');

  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;

  let endA = a.length - 1;
  let endB = b.length - 1;
  while (endA >= start && endB >= start && a[endA] === b[endB]) {
    endA--;
    endB--;
  }

  const lines: ClientInlineDiffLine[] = [];
  let added = 0;
  let removed = 0;

  const ctxStart = Math.max(0, start - 3);
  for (let i = ctxStart; i < start; i++) {
    lines.push({ type: 'context', oldLine: i + 1, newLine: i + 1, text: a[i] });
  }
  for (let i = start; i <= endA; i++) {
    lines.push({ type: 'remove', oldLine: i + 1, newLine: null, text: a[i] });
    removed++;
  }
  for (let j = start; j <= endB; j++) {
    lines.push({ type: 'add', oldLine: null, newLine: j + 1, text: b[j] });
    added++;
  }
  const tailLimit = Math.min(a.length - 1, endA + 3);
  for (let k = endA + 1; k <= tailLimit; k++) {
    const newIdx = endB + (k - endA);
    lines.push({ type: 'context', oldLine: k + 1, newLine: newIdx + 1, text: a[k] });
  }

  return { lines, added, removed };
}

export function extractDiagnosticLinks(outputText: string, maxLinks = 10): RunnerDiagnosticLink[] {
  if (!outputText) return [];
  const found: RunnerDiagnosticLink[] = [];
  const seen = new Set<string>();
  const regex = /\b((?:src|server|public|scripts|crates|skills)\/[A-Za-z0-9._/-]+\.(?:ts|tsx|js|mjs|json|css|rs|md|py))(?:\((\d+),\d+\)|:(\d+))/g;

  let m: RegExpExecArray | null;
  while ((m = regex.exec(outputText)) !== null) {
    const file = m[1];
    const line = Number(m[2] || m[3] || 1);
    const key = `${file}:${line}`;
    if (seen.has(key)) continue;
    seen.add(key);
    found.push({ file, line, label: `${file}:${line}` });
    if (found.length >= maxLinks) break;
  }
  return found;
}
