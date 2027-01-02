import { blake3Hex } from './core_engine';

export type CommitCategory =
  | 'feat'
  | 'fix'
  | 'refactor'
  | 'perf'
  | 'test'
  | 'docs'
  | 'chore'
  | 'other';

export interface ReleaseCommitEntry {
  hash: string;
  date: string;
  author: string;
  subject: string;
  category: CommitCategory;
  scope: string | null;
  cleanMessage: string;
}

export interface ReleaseNotesResult {
  version: string;
  branch: string;
  dirtyFilesCount: number;
  totalCommits: number;
  groups: Record<CommitCategory, ReleaseCommitEntry[]>;
  markdown: string;
  blake3: string;
}

const CATEGORY_LABELS: Record<CommitCategory, string> = {
  feat: 'Новые возможности (Features)',
  fix: 'Исправления ошибок (Fixes)',
  perf: 'Производительность (Performance)',
  refactor: 'Рефакторинг (Refactor)',
  test: 'Тесты и верификация (Tests)',
  docs: 'Документация (Docs)',
  chore: 'Обслуживание (Chore)',
  other: 'Прочие изменения',
};

const CATEGORY_ORDER: CommitCategory[] = [
  'feat',
  'fix',
  'perf',
  'refactor',
  'test',
  'docs',
  'chore',
  'other',
];

export function classifyCommitSubject(subject: string): {
  category: CommitCategory;
  scope: string | null;
  cleanMessage: string;
} {
  const trimmed = subject.trim();
  const match = /^([a-zA-Z]+)(?:\(([^)]+)\))?!?:\s*(.+)$/.exec(trimmed);
  if (match) {
    const rawType = match[1].toLowerCase();
    const scope = match[2]?.trim() || null;
    const cleanMessage = match[3].trim();
    if (
      rawType === 'feat' ||
      rawType === 'fix' ||
      rawType === 'refactor' ||
      rawType === 'perf' ||
      rawType === 'test' ||
      rawType === 'docs' ||
      rawType === 'chore'
    ) {
      return { category: rawType, scope, cleanMessage };
    }
    return { category: 'other', scope, cleanMessage };
  }
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('fix') || lower.includes('bug')) {
    return { category: 'fix', scope: null, cleanMessage: trimmed };
  }
  if (lower.startsWith('add') || lower.startsWith('feat') || lower.startsWith('implement')) {
    return { category: 'feat', scope: null, cleanMessage: trimmed };
  }
  if (lower.startsWith('test')) {
    return { category: 'test', scope: null, cleanMessage: trimmed };
  }
  if (lower.startsWith('doc')) {
    return { category: 'docs', scope: null, cleanMessage: trimmed };
  }
  return { category: 'other', scope: null, cleanMessage: trimmed };
}

export function parseGitLogLines(rawLog: string): ReleaseCommitEntry[] {
  const lines = rawLog
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const out: ReleaseCommitEntry[] = [];
  for (const line of lines) {
    const parts = line.split('|');
    if (parts.length < 4) continue;
    const hash = parts[0].trim();
    const date = parts[1].trim();
    const author = parts[2].trim();
    const subject = parts.slice(3).join('|').trim();
    if (!hash || !subject) continue;
    const classified = classifyCommitSubject(subject);
    out.push({
      hash,
      date,
      author,
      subject,
      category: classified.category,
      scope: classified.scope,
      cleanMessage: classified.cleanMessage,
    });
  }
  return out;
}

export function buildReleaseNotesMarkdown(params: {
  version: string;
  branch: string;
  dirtyFilesCount: number;
  commits: ReleaseCommitEntry[];
}): ReleaseNotesResult {
  const groups: Record<CommitCategory, ReleaseCommitEntry[]> = {
    feat: [],
    fix: [],
    perf: [],
    refactor: [],
    test: [],
    docs: [],
    chore: [],
    other: [],
  };
  for (const c of params.commits) {
    groups[c.category].push(c);
  }

  const lines: string[] = [
    `# OmniAgents OS ${params.version}`,
    '',
    `- Ветка: \`${params.branch || 'main'}\``,
    `- Коммитов в сводке: ${params.commits.length}`,
    `- Незакоммиченных файлов: ${params.dirtyFilesCount}`,
    '',
  ];

  if (params.commits.length === 0) {
    lines.push('_История Git пока не содержит коммитов для формирования списка изменений._');
  } else {
    for (const cat of CATEGORY_ORDER) {
      const items = groups[cat];
      if (items.length === 0) continue;
      lines.push(`## ${CATEGORY_LABELS[cat]} (${items.length})`);
      for (const item of items) {
        const scopePart = item.scope ? `**${item.scope}**: ` : '';
        lines.push(`- ${scopePart}${item.cleanMessage} (\`${item.hash}\`, ${item.date})`);
      }
      lines.push('');
    }
  }

  const markdown = lines.join('\n').trim() + '\n';
  return {
    version: params.version,
    branch: params.branch,
    dirtyFilesCount: params.dirtyFilesCount,
    totalCommits: params.commits.length,
    groups,
    markdown,
    blake3: blake3Hex(markdown),
  };
}

export function validateImportedDagJson(rawText: string):
  | { ok: true; dag: Record<string, unknown>; nodeCount: number; title: string }
  | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch (err) {
    return { ok: false, error: `Некорректный JSON: ${(err as Error).message}` };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Ожидается JSON-объект DAG-сценария.' };
  }
  const obj = parsed as Record<string, unknown>;
  const nodes = obj.nodes;
  if (!Array.isArray(nodes) || nodes.length === 0) {
    return { ok: false, error: 'Поле "nodes" должно быть непустым массивом шагов.' };
  }
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (!n || typeof n !== 'object') {
      return { ok: false, error: `Шаг #${i + 1} не является объектом.` };
    }
    const nodeObj = n as Record<string, unknown>;
    if (typeof nodeObj.id !== 'string' || !nodeObj.id.trim()) {
      return { ok: false, error: `Шаг #${i + 1} не содержит строкового поля "id".` };
    }
    const toolObj = nodeObj.tool && typeof nodeObj.tool === 'object' ? (nodeObj.tool as Record<string, unknown>) : null;
    const hasTitle = typeof nodeObj.title === 'string' && nodeObj.title.trim().length > 0;
    const hasToolName = toolObj && typeof toolObj.name === 'string' && toolObj.name.trim().length > 0;
    const hasToolId = toolObj && typeof toolObj.id === 'string' && toolObj.id.trim().length > 0;
    if (!hasTitle && !hasToolName && !hasToolId) {
      return { ok: false, error: `Шаг #${i + 1} должен содержать "title" или "tool.name".` };
    }
  }
  const title =
    (typeof obj.userPrompt === 'string' && obj.userPrompt.trim()) ||
    (typeof obj.goal === 'string' && obj.goal.trim()) ||
    (typeof obj.title === 'string' && obj.title.trim()) ||
    (typeof obj.dagId === 'string' && obj.dagId.trim()) ||
    (typeof obj.id === 'string' && obj.id.trim()) ||
    'Импортированный DAG';
  return { ok: true, dag: obj, nodeCount: nodes.length, title };
}
