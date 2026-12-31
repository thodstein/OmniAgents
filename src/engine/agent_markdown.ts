export type MarkdownBlock =
  | { type: 'code'; lang: string; content: string }
  | { type: 'heading'; level: 1 | 2 | 3; text: string }
  | { type: 'list'; ordered: boolean; items: string[] }
  | { type: 'paragraph'; text: string };

export type InlineToken =
  | { type: 'text'; text: string }
  | { type: 'code'; text: string }
  | { type: 'bold'; text: string }
  | { type: 'file_ref'; path: string; line?: number; raw: string };

const FILE_REF_PATTERN =
  /((?:src|server|scripts|public|patches|crates|canonical|skills)\/[A-Za-z0-9_.\-/]+\.(?:tsx|ts|jsx|js|mjs|cjs|json|md|rs|py|toml|css|html|sh|yaml|yml))(?::(\d+))?/g;

/**
 * Pure block-level Markdown parser for agent replies (safe, zero dangerouslySetInnerHTML).
 */
export function parseMarkdownBlocks(input: string): MarkdownBlock[] {
  if (!input) return [];
  const normalized = input.replace(/\r\n/g, '\n');
  const blocks: MarkdownBlock[] = [];
  const lines = normalized.split('\n');
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code block
    const fence = /^```([A-Za-z0-9_+-]*)\s*$/.exec(line.trim());
    if (fence) {
      const lang = fence[1] || 'text';
      const buf: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        buf.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1; // skip closing fence
      blocks.push({ type: 'code', lang, content: buf.join('\n') });
      continue;
    }

    // Blank line
    if (!line.trim()) {
      i += 1;
      continue;
    }

    // Heading
    const heading = /^(#{1,3})\s+(.+)$/.exec(line);
    if (heading) {
      const level = Math.min(3, heading[1].length) as 1 | 2 | 3;
      blocks.push({ type: 'heading', level, text: heading[2].trim() });
      i += 1;
      continue;
    }

    // Unordered list (- , * , • )
    if (/^\s*(?:[-*•])\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*(?:[-*•])\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*(?:[-*•])\s+/, '').trim());
        i += 1;
      }
      blocks.push({ type: 'list', ordered: false, items });
      continue;
    }

    // Ordered list (1. , 2. )
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s+/, '').trim());
        i += 1;
      }
      blocks.push({ type: 'list', ordered: true, items });
      continue;
    }

    // Paragraph (gather until blank line or structural marker)
    const para: string[] = [line];
    i += 1;
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !lines[i].trim().startsWith('```') &&
      !/^(#{1,3})\s+/.test(lines[i]) &&
      !/^\s*(?:[-*•])\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i])
    ) {
      para.push(lines[i]);
      i += 1;
    }
    blocks.push({ type: 'paragraph', text: para.join('\n') });
  }

  return blocks;
}

/**
 * Splits plain text segment into clickable file:line references and plain text.
 */
function tokenizeFileRefs(text: string): InlineToken[] {
  const out: InlineToken[] = [];
  let lastIndex = 0;
  FILE_REF_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = FILE_REF_PATTERN.exec(text)) !== null) {
    if (match.index > lastIndex) {
      out.push({ type: 'text', text: text.slice(lastIndex, match.index) });
    }
    out.push({
      type: 'file_ref',
      path: match[1],
      line: match[2] ? Number(match[2]) : undefined,
      raw: match[0],
    });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < text.length) {
    out.push({ type: 'text', text: text.slice(lastIndex) });
  }
  return out;
}

/**
 * Parses inline markdown tokens: `code`, **bold**, and clickable workspace file:line paths.
 */
export function parseInlineTokens(input: string): InlineToken[] {
  if (!input) return [];
  const pattern = /(`[^`\n]+`|\*\*[^*\n]+\*\*)/g;
  const tokens: InlineToken[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(input)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(...tokenizeFileRefs(input.slice(lastIndex, match.index)));
    }
    const raw = match[0];
    if (raw.startsWith('`') && raw.endsWith('`')) {
      tokens.push({ type: 'code', text: raw.slice(1, -1) });
    } else if (raw.startsWith('**') && raw.endsWith('**')) {
      tokens.push({ type: 'bold', text: raw.slice(2, -2) });
    }
    lastIndex = match.index + raw.length;
  }

  if (lastIndex < input.length) {
    tokens.push(...tokenizeFileRefs(input.slice(lastIndex)));
  }

  return tokens;
}

export function extractUniqueFileRefs(input: string): Array<{ path: string; line?: number }> {
  const seen = new Set<string>();
  const refs: Array<{ path: string; line?: number }> = [];
  FILE_REF_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = FILE_REF_PATTERN.exec(input || '')) !== null) {
    const key = `${match[1]}:${match[2] || ''}`;
    if (!seen.has(key)) {
      seen.add(key);
      refs.push({ path: match[1], line: match[2] ? Number(match[2]) : undefined });
    }
  }
  return refs;
}
