import { blake3Hex } from './core_engine';

export interface PromptTemplateItem {
  id: string;
  title: string;
  category: 'review' | 'security' | 'refactor' | 'testing' | 'debug' | 'custom';
  body: string;
  variables: string[];
  createdAt: string;
  isDefault?: boolean;
  pinned?: boolean;
  sourceRepo?: string;
  sourceUrl?: string;
}

export interface AgentBookmarkItem {
  id: string;
  sessionId: string;
  sessionTitle: string;
  messageId: string;
  role: 'user' | 'agent' | 'system' | 'tool';
  coder: string;
  snippet: string;
  note: string;
  tag: 'important' | 'decision' | 'bug' | 'snippet';
  createdAt: string;
}

export interface SessionGuardrailConfig {
  maxMessages: number;
  maxContextTokens: number;
  maxPendingDiffs: number;
  warnThresholdPct: number;
}

export const DEFAULT_GUARDRAIL_CONFIG: SessionGuardrailConfig = {
  maxMessages: 60,
  maxContextTokens: 80_000,
  maxPendingDiffs: 5,
  warnThresholdPct: 75,
};

export interface GuardrailCheck {
  metric: 'messages' | 'tokens' | 'pending_diffs';
  label: string;
  current: number;
  limit: number;
  pct: number;
  status: 'ok' | 'warn' | 'triggered';
  remediation: string;
}

export interface GuardrailEvaluation {
  overall: 'ok' | 'warn' | 'triggered';
  checks: GuardrailCheck[];
}

export interface AgentMessageLike {
  id: string;
  role: 'user' | 'agent' | 'system' | 'tool';
  content: string;
  timestamp?: string;
  coder?: string;
}

export interface AgentSessionLike {
  id: string;
  title: string;
  coder: string;
  model?: string;
  archived?: boolean;
  pinned?: boolean;
  updatedAt?: string;
  contextTokensUsed?: number;
  attachedFiles?: string[];
  pinnedSkills?: string[];
  pinnedMcps?: string[];
  messages: AgentMessageLike[];
  todos?: Array<{ id: string; title: string; status: string }>;
  diffProposals?: Array<{ id: string; title?: string; filePath?: string; status: string }>;
}

export const DEFAULT_PROMPT_TEMPLATES: PromptTemplateItem[] = [
  {
    id: 'tpl-security-audit',
    title: 'Аудит безопасности файла',
    category: 'security',
    body: 'Проведи аудит безопасности файла {{file}}. Проверь инъекции, утечки секретов, traversal путей и обработку ошибок. Дай список исправлений с приоритетом.',
    variables: ['file'],
    createdAt: '2027-01-01T00:00:00.000Z',
    isDefault: true,
  },
  {
    id: 'tpl-code-review',
    title: 'Строгое Code Review',
    category: 'review',
    body: 'Сделай code review модуля {{file}} с фокусом на {{focus}}. Выдели баги, краевые случаи, утечки ресурсов и предложи минимальный патч.',
    variables: ['file', 'focus'],
    createdAt: '2027-01-01T00:00:00.000Z',
    isDefault: true,
  },
  {
    id: 'tpl-unit-tests',
    title: 'Написать unit-тесты',
    category: 'testing',
    body: 'Напиши детерминированные unit-тесты (node:test + assert/strict) для {{file}}. Покрой happy path, пустые/граничные входы и сценарий {{edge_case}}.',
    variables: ['file', 'edge_case'],
    createdAt: '2027-01-01T00:00:00.000Z',
    isDefault: true,
  },
  {
    id: 'tpl-refactor-clean',
    title: 'Безопасный рефакторинг',
    category: 'refactor',
    body: 'Отрефактори {{file}}: уменьши дублирование и сложность, сохранив публичный API. Цель: {{goal}}. Перед завершением проверь типы и тесты.',
    variables: ['file', 'goal'],
    createdAt: '2027-01-01T00:00:00.000Z',
    isDefault: true,
  },
  {
    id: 'tpl-debug-root-cause',
    title: 'Поиск первопричины бага',
    category: 'debug',
    body: 'Найди первопричину ошибки: {{error}}. Проверь связанные файлы и предложи точечное исправление без побочных эффектов.',
    variables: ['error'],
    createdAt: '2027-01-01T00:00:00.000Z',
    isDefault: true,
  },
  {
    id: 'tpl-perf-optimize',
    title: 'Оптимизация производительности',
    category: 'refactor',
    body: 'Проанализируй производительность {{file}} на операции {{operation}}. Укажи узкие места (аллокации, циклы, I/O) и предложи оптимизацию с замером.',
    variables: ['file', 'operation'],
    createdAt: '2027-01-01T00:00:00.000Z',
    isDefault: true,
  },
];

// 1. Prompt Template Variable Extraction & Rendering
export function extractTemplateVariables(body: string): string[] {
  const vars = new Set<string>();
  const re = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(body)) !== null) {
    vars.add(m[1]);
  }
  return Array.from(vars);
}

export function renderTemplateWithVars(body: string, values: Record<string, string>): string {
  return body.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_whole, name: string) => {
    const val = (values[name] ?? '').trim();
    return val || `{{${name}}}`;
  });
}

// 2. Cross-Session Message / Todo / Diff Search
export interface AgentSearchHit {
  sessionId: string;
  sessionTitle: string;
  coder: string;
  archived: boolean;
  kind: 'message' | 'todo' | 'diff';
  itemId: string;
  role?: 'user' | 'agent' | 'system' | 'tool';
  snippet: string;
  timestamp?: string;
}

export function searchAcrossAgentSessions(
  sessions: AgentSessionLike[],
  query: string,
  options: { role?: 'all' | 'user' | 'agent' | 'system' | 'tool'; includeArchived?: boolean; limit?: number } = {},
): AgentSearchHit[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const roleFilter = options.role ?? 'all';
  const includeArchived = options.includeArchived ?? true;
  const limit = Math.max(1, Math.min(options.limit ?? 40, 100));
  const hits: AgentSearchHit[] = [];

  const makeSnippet = (text: string): string => {
    const clean = text.replace(/\s+/g, ' ').trim();
    const idx = clean.toLowerCase().indexOf(q);
    if (idx < 0) return clean.slice(0, 180);
    const start = Math.max(0, idx - 55);
    const end = Math.min(clean.length, idx + q.length + 115);
    return (start > 0 ? '…' : '') + clean.slice(start, end) + (end < clean.length ? '…' : '');
  };

  for (const s of sessions) {
    if (!includeArchived && s.archived) continue;
    for (const msg of s.messages ?? []) {
      if (roleFilter !== 'all' && msg.role !== roleFilter) continue;
      if (msg.content.toLowerCase().includes(q)) {
        hits.push({
          sessionId: s.id,
          sessionTitle: s.title,
          coder: s.coder,
          archived: Boolean(s.archived),
          kind: 'message',
          itemId: msg.id,
          role: msg.role,
          snippet: makeSnippet(msg.content),
          timestamp: msg.timestamp,
        });
        if (hits.length >= limit) return hits;
      }
    }
    if (roleFilter === 'all') {
      for (const td of s.todos ?? []) {
        if (td.title.toLowerCase().includes(q)) {
          hits.push({
            sessionId: s.id,
            sessionTitle: s.title,
            coder: s.coder,
            archived: Boolean(s.archived),
            kind: 'todo',
            itemId: td.id,
            snippet: makeSnippet(td.title),
          });
          if (hits.length >= limit) return hits;
        }
      }
      for (const df of s.diffProposals ?? []) {
        const hay = `${df.title ?? ''} ${df.filePath ?? ''}`;
        if (hay.toLowerCase().includes(q)) {
          hits.push({
            sessionId: s.id,
            sessionTitle: s.title,
            coder: s.coder,
            archived: Boolean(s.archived),
            kind: 'diff',
            itemId: df.id,
            snippet: makeSnippet(hay),
          });
          if (hits.length >= limit) return hits;
        }
      }
    }
  }
  return hits;
}

// 3. Global Agent Analytics & Telemetry
export interface CoderBreakdownStat {
  coder: string;
  sessions: number;
  messages: number;
  agentMessages: number;
  estTokens: number;
  appliedDiffs: number;
  pendingDiffs: number;
  todosDone: number;
  todosTotal: number;
}

export interface AgentAnalyticsReport {
  generatedAt: string;
  totalSessions: number;
  activeSessions: number;
  archivedSessions: number;
  pinnedSessions: number;
  totalMessages: number;
  userMessages: number;
  agentMessages: number;
  totalEstTokens: number;
  avgAgentChars: number;
  diffsTotal: number;
  diffsApplied: number;
  diffsRejected: number;
  diffsPending: number;
  diffAcceptRatePct: number;
  todosTotal: number;
  todosDone: number;
  todoCompletionPct: number;
  byCoder: CoderBreakdownStat[];
  topSkills: Array<{ id: string; count: number }>;
  topMcps: Array<{ id: string; count: number }>;
}

export function computeAgentAnalytics(sessions: AgentSessionLike[]): AgentAnalyticsReport {
  let activeSessions = 0;
  let archivedSessions = 0;
  let pinnedSessions = 0;
  let totalMessages = 0;
  let userMessages = 0;
  let agentMessages = 0;
  let totalAgentChars = 0;
  let totalEstTokens = 0;
  let diffsApplied = 0;
  let diffsRejected = 0;
  let diffsPending = 0;
  let todosDone = 0;
  let todosTotal = 0;

  const coderMap = new Map<string, CoderBreakdownStat>();
  const skillMap = new Map<string, number>();
  const mcpMap = new Map<string, number>();

  for (const s of sessions) {
    if (s.archived) archivedSessions += 1;
    else activeSessions += 1;
    if (s.pinned) pinnedSessions += 1;

    const cKey = s.coder || 'unknown';
    const cs = coderMap.get(cKey) ?? {
      coder: cKey,
      sessions: 0,
      messages: 0,
      agentMessages: 0,
      estTokens: 0,
      appliedDiffs: 0,
      pendingDiffs: 0,
      todosDone: 0,
      todosTotal: 0,
    };
    cs.sessions += 1;

    const msgs = s.messages ?? [];
    let sessionMsgTokens = 0;
    for (const m of msgs) {
      totalMessages += 1;
      cs.messages += 1;
      const tEst = Math.max(1, Math.round(m.content.length / 4));
      sessionMsgTokens += tEst;
      if (m.role === 'user') userMessages += 1;
      if (m.role === 'agent') {
        agentMessages += 1;
        cs.agentMessages += 1;
        totalAgentChars += m.content.length;
      }
    }

    const effectiveTokens = Math.max(sessionMsgTokens, s.contextTokensUsed ?? 0);
    totalEstTokens += effectiveTokens;
    cs.estTokens += effectiveTokens;

    for (const d of s.diffProposals ?? []) {
      if (d.status === 'applied') {
        diffsApplied += 1;
        cs.appliedDiffs += 1;
      } else if (d.status === 'rejected') {
        diffsRejected += 1;
      } else {
        diffsPending += 1;
        cs.pendingDiffs += 1;
      }
    }

    for (const td of s.todos ?? []) {
      todosTotal += 1;
      cs.todosTotal += 1;
      if (td.status === 'done' || td.status === 'completed') {
        todosDone += 1;
        cs.todosDone += 1;
      }
    }

    for (const sk of s.pinnedSkills ?? []) {
      skillMap.set(sk, (skillMap.get(sk) ?? 0) + 1);
    }
    for (const mcp of s.pinnedMcps ?? []) {
      mcpMap.set(mcp, (mcpMap.get(mcp) ?? 0) + 1);
    }

    coderMap.set(cKey, cs);
  }

  const diffsTotal = diffsApplied + diffsRejected + diffsPending;
  const resolvedDiffs = diffsApplied + diffsRejected;
  const diffAcceptRatePct = resolvedDiffs > 0 ? Math.round((diffsApplied / resolvedDiffs) * 100) : 0;
  const todoCompletionPct = todosTotal > 0 ? Math.round((todosDone / todosTotal) * 100) : 0;
  const avgAgentChars = agentMessages > 0 ? Math.round(totalAgentChars / agentMessages) : 0;

  return {
    generatedAt: new Date().toISOString(),
    totalSessions: sessions.length,
    activeSessions,
    archivedSessions,
    pinnedSessions,
    totalMessages,
    userMessages,
    agentMessages,
    totalEstTokens,
    avgAgentChars,
    diffsTotal,
    diffsApplied,
    diffsRejected,
    diffsPending,
    diffAcceptRatePct,
    todosTotal,
    todosDone,
    todoCompletionPct,
    byCoder: Array.from(coderMap.values()).sort((a, b) => b.estTokens - a.estTokens),
    topSkills: Array.from(skillMap.entries())
      .map(([id, count]) => ({ id, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6),
    topMcps: Array.from(mcpMap.entries())
      .map(([id, count]) => ({ id, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6),
  };
}

// 4. Side-by-Side Session Response Comparator
export interface SessionComparisonResult {
  sessionAId: string;
  sessionATitle: string;
  sessionACoder: string;
  sessionBId: string;
  sessionBTitle: string;
  sessionBCoder: string;
  textA: string;
  textB: string;
  tokensA: number;
  tokensB: number;
  jaccardSimilarityPct: number;
  commonLinesCount: number;
  onlyInALinesCount: number;
  onlyInBLinesCount: number;
  sharedFiles: string[];
  blake3: string;
}

export function compareSessionResponses(
  sessionA: AgentSessionLike,
  sessionB: AgentSessionLike,
): SessionComparisonResult {
  const lastAgentA = [...(sessionA.messages ?? [])].reverse().find((m) => m.role === 'agent')?.content ?? '';
  const lastAgentB = [...(sessionB.messages ?? [])].reverse().find((m) => m.role === 'agent')?.content ?? '';

  const tokSet = (s: string) =>
    new Set(
      s
        .toLowerCase()
        .split(/[^a-zA-Zа-яА-ЯёЁ0-9_]+/)
        .filter((w) => w.length >= 3),
    );
  const setA = tokSet(lastAgentA);
  const setB = tokSet(lastAgentB);
  let sharedTok = 0;
  for (const w of setA) {
    if (setB.has(w)) sharedTok += 1;
  }
  const unionTok = Math.max(1, setA.size + setB.size - sharedTok);
  const jaccardSimilarityPct = Math.round((sharedTok / unionTok) * 100);

  const linesA = new Set(lastAgentA.split('\n').map((l) => l.trim()).filter(Boolean));
  const linesB = new Set(lastAgentB.split('\n').map((l) => l.trim()).filter(Boolean));
  let commonLinesCount = 0;
  let onlyInALinesCount = 0;
  for (const l of linesA) {
    if (linesB.has(l)) commonLinesCount += 1;
    else onlyInALinesCount += 1;
  }
  let onlyInBLinesCount = 0;
  for (const l of linesB) {
    if (!linesA.has(l)) onlyInBLinesCount += 1;
  }

  const filesB = new Set(sessionB.attachedFiles ?? []);
  const sharedFiles = (sessionA.attachedFiles ?? []).filter((f) => filesB.has(f));

  return {
    sessionAId: sessionA.id,
    sessionATitle: sessionA.title,
    sessionACoder: sessionA.coder,
    sessionBId: sessionB.id,
    sessionBTitle: sessionB.title,
    sessionBCoder: sessionB.coder,
    textA: lastAgentA,
    textB: lastAgentB,
    tokensA: Math.round(lastAgentA.length / 4),
    tokensB: Math.round(lastAgentB.length / 4),
    jaccardSimilarityPct,
    commonLinesCount,
    onlyInALinesCount,
    onlyInBLinesCount,
    sharedFiles,
    blake3: blake3Hex(`${sessionA.id}|${lastAgentA}|${sessionB.id}|${lastAgentB}`),
  };
}

// 5. Session Guardrails Evaluator
export function evaluateSessionGuardrails(
  session: AgentSessionLike,
  config: Partial<SessionGuardrailConfig> = {},
): GuardrailEvaluation {
  const cfg: SessionGuardrailConfig = {
    maxMessages: Math.max(5, Math.min(config.maxMessages ?? DEFAULT_GUARDRAIL_CONFIG.maxMessages, 500)),
    maxContextTokens: Math.max(2000, Math.min(config.maxContextTokens ?? DEFAULT_GUARDRAIL_CONFIG.maxContextTokens, 1_000_000)),
    maxPendingDiffs: Math.max(1, Math.min(config.maxPendingDiffs ?? DEFAULT_GUARDRAIL_CONFIG.maxPendingDiffs, 50)),
    warnThresholdPct: Math.max(30, Math.min(config.warnThresholdPct ?? DEFAULT_GUARDRAIL_CONFIG.warnThresholdPct, 95)),
  };

  const msgCount = (session.messages ?? []).length;
  const msgTokens = (session.messages ?? []).reduce((sum, m) => sum + Math.max(1, Math.round(m.content.length / 4)), 0);
  const ctxTokens = Math.max(msgTokens, session.contextTokensUsed ?? 0);
  const pendingDiffs = (session.diffProposals ?? []).filter((d) => d.status === 'pending').length;

  const evalMetric = (
    metric: GuardrailCheck['metric'],
    label: string,
    current: number,
    limit: number,
    remediation: string,
  ): GuardrailCheck => {
    const pct = Math.round((current / Math.max(1, limit)) * 100);
    const status: GuardrailCheck['status'] =
      current >= limit ? 'triggered' : pct >= cfg.warnThresholdPct ? 'warn' : 'ok';
    return { metric, label, current, limit, pct, status, remediation };
  };

  const checks: GuardrailCheck[] = [
    evalMetric(
      'messages',
      'Сообщений в сессии',
      msgCount,
      cfg.maxMessages,
      'Рекомендуется сделать Fork или архивировать сессию.',
    ),
    evalMetric(
      'tokens',
      'Контекст сессии (токены)',
      ctxTokens,
      cfg.maxContextTokens,
      'Нажмите «/compact» для сжатия контекста.',
    ),
    evalMetric(
      'pending_diffs',
      'Неутверждённых Diff',
      pendingDiffs,
      cfg.maxPendingDiffs,
      'Разберите очередь Diff (Принять/Отклонить).',
    ),
  ];

  const overall: GuardrailEvaluation['overall'] = checks.some((c) => c.status === 'triggered')
    ? 'triggered'
    : checks.some((c) => c.status === 'warn')
      ? 'warn'
      : 'ok';

  return { overall, checks };
}

// 6. Action Item Extraction from Agent Message -> Session Todos
export function extractActionItemsFromText(text: string, maxItems = 8): string[] {
  const items: string[] = [];
  const seen = new Set<string>();
  const push = (raw: string) => {
    const clean = raw
      .replace(/^\s*(?:[-*•]\s*\[[ xX]?\]|\d+[.)]|[-*•]|TODO:|FIXME:|ACTION:)\s*/i, '')
      .replace(/\*\*/g, '')
      .replace(/`/g, '')
      .trim();
    if (clean.length < 8 || clean.length > 180) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    items.push(clean);
  };

  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('```') || trimmed.startsWith('#')) continue;
    if (
      /^[-*•]\s*\[[ ]?\]\s+/.test(trimmed) ||
      /^(TODO|FIXME|ACTION):/i.test(trimmed) ||
      /^\d+[.)]\s+/.test(trimmed) ||
      /^[-*•]\s+(?:провер|добав|исправ|удали|обнов|запуст|напиш|убед|вынес|оптимиз|check|add|fix|update|remove|run|write|refactor)/i.test(trimmed)
    ) {
      push(trimmed);
      if (items.length >= maxItems) break;
    }
  }
  return items;
}

export function buildBookmarksMarkdown(bookmarks: AgentBookmarkItem[]): string {
  const lines = [
    '# Закладки агентов OmniAgents OS',
    `Экспорт: ${new Date().toISOString()} · Всего: ${bookmarks.length}`,
    '',
  ];
  for (const b of bookmarks) {
    lines.push(`## [${b.tag}] ${b.sessionTitle} (${b.coder})`);
    if (b.note) lines.push(`> Заметка: ${b.note}`);
    lines.push('');
    lines.push(b.snippet);
    lines.push('');
  }
  return lines.join('\n');
}

export function buildSearchHitsMarkdown(query: string, hits: AgentSearchHit[]): string {
  const lines = [
    `# Результаты поиска: «${query}»`,
    `Совпадений: ${hits.length}`,
    '',
  ];
  for (const h of hits) {
    lines.push(`- **${h.sessionTitle}** (${h.coder} · \`${h.kind}${h.role ? `/${h.role}` : ''}\`): ${h.snippet}`);
  }
  return lines.join('\n');
}
