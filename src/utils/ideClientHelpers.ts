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
