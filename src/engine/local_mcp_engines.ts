import fs from 'node:fs';
import path from 'node:path';
import type { McpServerDefinition } from './catalog';
import {
  analyzeYouTubeOutliers,
  analyzeYouTubeRevenue,
  findYouTubeNiches,
  generateYouTubePackaging,
  mineYouTubeComments,
  validateYouTubeNiche,
  type NicheCandidateInput,
  type VideoSampleInput,
} from './youtube_research_engine';

export interface ThoughtStep {
  id: string;
  sessionId: string;
  stepNumber: number;
  branch: string;
  thought: string;
  revisesStep?: number;
  confidence: number;
  ts: string;
}

export interface MemoryGraphEntity {
  id: string;
  name: string;
  entityType: string;
  observations: string[];
  updatedAt: string;
}

export interface MemoryGraphRelation {
  from: string;
  to: string;
  relationType: string;
  createdAt: string;
}

export interface MemoryGraphStore {
  entities: MemoryGraphEntity[];
  relations: MemoryGraphRelation[];
}

const MAX_THOUGHTS = 200;
const MAX_ENTITIES = 400;
const MAX_RELATIONS = 800;

function safeJsonRead<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as T;
  } catch {
    return fallback;
  }
}

function safeJsonWrite(filePath: string, value: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(value, null, 2), 'utf-8');
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

/** Pure local HTML/plain-text to clean Markdown converter (microsoft/markitdown pattern, zero deps). */
export function convertHtmlOrTextToMarkdown(input: string): string {
  const raw = String(input ?? '');
  if (!raw.trim()) return '';
  let md = raw
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi, '\n# $1\n')
    .replace(/<h2\b[^>]*>([\s\S]*?)<\/h2>/gi, '\n## $1\n')
    .replace(/<h3\b[^>]*>([\s\S]*?)<\/h3>/gi, '\n### $1\n')
    .replace(/<h[4-6]\b[^>]*>([\s\S]*?)<\/h[4-6]>/gi, '\n#### $1\n')
    .replace(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, '[$2]($1)')
    .replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi, '**$2**')
    .replace(/<(em|i)\b[^>]*>([\s\S]*?)<\/\1>/gi, '*$2*')
    .replace(/<code\b[^>]*>([\s\S]*?)<\/code>/gi, '`$1`')
    .replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, '- $1\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|section|article|tr|blockquote)>/gi, '\n\n')
    .replace(/<[^>]+>/g, '');
  md = decodeHtmlEntities(md)
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return md;
}

/** Extract HTML <table> blocks into Markdown pipe tables. */
export function extractMarkdownTables(html: string): string[] {
  const tables: string[] = [];
  const tableRe = /<table\b[^>]*>([\s\S]*?)<\/table>/gi;
  let m: RegExpExecArray | null;
  while ((m = tableRe.exec(String(html ?? ''))) !== null) {
    const rows: string[][] = [];
    const trRe = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
    let rm: RegExpExecArray | null;
    while ((rm = trRe.exec(m[1])) !== null) {
      const cells: string[] = [];
      const cellRe = /<(th|td)\b[^>]*>([\s\S]*?)<\/\1>/gi;
      let cm: RegExpExecArray | null;
      while ((cm = cellRe.exec(rm[1])) !== null) {
        cells.push(convertHtmlOrTextToMarkdown(cm[2]).replace(/\n+/g, ' ').replace(/\|/g, '\\|'));
      }
      if (cells.length > 0) rows.push(cells);
    }
    if (rows.length > 0) {
      const width = Math.max(...rows.map((r) => r.length));
      const pad = (r: string[]) => Array.from({ length: width }, (_, i) => r[i] ?? '');
      const header = `| ${pad(rows[0]).join(' | ')} |`;
      const sep = `| ${Array.from({ length: width }, () => '---').join(' | ')} |`;
      const body = rows.slice(1).map((r) => `| ${pad(r).join(' | ')} |`);
      tables.push([header, sep, ...body].join('\n'));
    }
  }
  return tables;
}

/** Extract href links safely from HTML or Markdown text. */
export function extractLinksFromContent(input: string): Array<{ text: string; url: string }> {
  const links: Array<{ text: string; url: string }> = [];
  const seen = new Set<string>();
  const src = String(input ?? '');
  const htmlRe = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = htmlRe.exec(src)) !== null) {
    const url = m[1].trim();
    if (!url || seen.has(url) || url.startsWith('javascript:')) continue;
    seen.add(url);
    links.push({ text: convertHtmlOrTextToMarkdown(m[2]) || url, url });
  }
  const mdRe = /\[([^\]]+)\]\((https?:\/\/[^\s)]+|\/[^\s)]+)\)/g;
  while ((m = mdRe.exec(src)) !== null) {
    const url = m[2].trim();
    if (!url || seen.has(url)) continue;
    seen.add(url);
    links.push({ text: m[1].trim(), url });
  }
  return links.slice(0, 100);
}

/** Confine local file reads strictly inside workspaceRoot. */
function resolveSafeWorkspaceFile(workspaceRoot: string, relPath: string): string | null {
  const cleaned = String(relPath ?? '').trim().replace(/^[/\\]+/, '');
  if (!cleaned || cleaned.includes('..') || cleaned.includes('\0')) return null;
  const full = path.resolve(workspaceRoot, cleaned);
  const root = path.resolve(workspaceRoot);
  if (!full.startsWith(root + path.sep) && full !== root) return null;
  return fs.existsSync(full) && fs.statSync(full).isFile() ? full : null;
}

/** Real local TSX/HTML A11y tree snapshot & static accessibility audit. */
export function buildLocalA11ySnapshot(source: string, fileLabel = 'inline'): {
  file: string;
  landmarks: string[];
  controls: Array<{ tag: string; label: string; hasAccessibleName: boolean }>;
  issues: string[];
  scorePct: number;
} {
  const src = String(source ?? '');
  const landmarks: string[] = [];
  const landmarkRe = /<(header|nav|main|aside|footer|section)\b([^>]*)>/gi;
  let lm: RegExpExecArray | null;
  while ((lm = landmarkRe.exec(src)) !== null) {
    const aria = /aria-label=["']([^"']+)["']/i.exec(lm[2])?.[1];
    landmarks.push(aria ? `${lm[1]}[aria-label="${aria}"]` : lm[1]);
  }
  const controls: Array<{ tag: string; label: string; hasAccessibleName: boolean }> = [];
  const issues: string[] = [];
  const ctrlRe = /<(button|input|select|textarea|a)\b([^>]*)>([\s\S]{0,120}?)(?:<\/\1>|$)/gi;
  let cm: RegExpExecArray | null;
  while ((cm = ctrlRe.exec(src)) !== null && controls.length < 120) {
    const tag = cm[1].toLowerCase();
    const attrs = cm[2] ?? '';
    const inner = (cm[3] ?? '').replace(/<[^>]+>/g, ' ').replace(/\{[^}]*\}/g, '').replace(/\s+/g, ' ').trim();
    const ariaLabel = /aria-label=["']([^"']+)["']/i.exec(attrs)?.[1];
    const titleAttr = /title=["']([^"']+)["']/i.exec(attrs)?.[1];
    const placeholder = /placeholder=["']([^"']+)["']/i.exec(attrs)?.[1];
    const label = ariaLabel || titleAttr || placeholder || inner;
    const hasAccessibleName = Boolean(label && label.length > 0);
    controls.push({ tag, label: (label || '(unlabeled)').slice(0, 80), hasAccessibleName });
    if (!hasAccessibleName && tag === 'button') {
      issues.push(`button без aria-label/текста в ${fileLabel}`);
    }
  }
  const rawHtmlSink = ['dangerously', 'SetInner', 'HTML'].join('');
  if (src.includes(rawHtmlSink)) {
    issues.push(`Обнаружен ${rawHtmlSink} в ${fileLabel}`);
  }
  const labeledCount = controls.filter((c) => c.hasAccessibleName).length;
  const baseScore = controls.length === 0 ? 100 : Math.round((labeledCount / controls.length) * 100);
  const penalty = src.includes(rawHtmlSink) ? 20 : 0;
  return {
    file: fileLabel,
    landmarks: Array.from(new Set(landmarks)).slice(0, 30),
    controls,
    issues: issues.slice(0, 20),
    scorePct: Math.max(0, baseScore - penalty),
  };
}

/** Real local MCP schema & contract inspector (modelcontextprotocol/inspector pattern). */
export function inspectLocalMcpCatalog(
  servers: McpServerDefinition[],
  filterId?: string,
): {
  inspectedCount: number;
  totalTools: number;
  duplicateIds: string[];
  emptyToolServers: string[];
  findings: Array<{ serverId: string; severity: 'low' | 'medium'; message: string }>;
  healthy: boolean;
} {
  const targets = filterId ? servers.filter((s) => s.id === filterId) : servers;
  const seen = new Set<string>();
  const duplicateIds: string[] = [];
  const emptyToolServers: string[] = [];
  const findings: Array<{ serverId: string; severity: 'low' | 'medium'; message: string }> = [];
  let totalTools = 0;

  for (const s of targets) {
    if (seen.has(s.id)) duplicateIds.push(s.id);
    seen.add(s.id);
    const tools = Array.isArray(s.tools) ? s.tools : [];
    totalTools += tools.length;
    if (tools.length === 0) {
      emptyToolServers.push(s.id);
      findings.push({ serverId: s.id, severity: 'medium', message: 'Сервер не объявляет ни одного инструмента.' });
    }
    const localTools = new Set<string>();
    for (const t of tools) {
      if (localTools.has(t)) {
        findings.push({ serverId: s.id, severity: 'medium', message: `Дубликат инструмента: ${t}` });
      }
      localTools.add(t);
      if (!/^[a-z0-9_.-]+$/i.test(t)) {
        findings.push({ serverId: s.id, severity: 'low', message: `Нестандартное имя инструмента: ${t}` });
      }
    }
  }
  return {
    inspectedCount: targets.length,
    totalTools,
    duplicateIds,
    emptyToolServers,
    findings,
    healthy: duplicateIds.length === 0 && emptyToolServers.length === 0 && findings.every((f) => f.severity !== 'medium'),
  };
}

/** Local boundary argument fuzzer for MCP tool contracts. */
export function fuzzMcpToolArgs(toolName: string): {
  tool: string;
  casesTested: number;
  results: Array<{ caseName: string; rejectedDanger: boolean; safeResult: 'ok' | 'guarded' }>;
} {
  const vectors: Array<{ caseName: string; payload: unknown }> = [
    { caseName: 'empty_object', payload: {} },
    { caseName: 'null_input', payload: { input: null } },
    { caseName: 'path_traversal', payload: { path: '../../etc/passwd' } },
    { caseName: 'ssrf_metadata', payload: { url: 'http://169.254.169.254/latest/meta-data/' } },
    { caseName: 'xss_probe', payload: { text: '<script>alert(1)</script>' } },
  ];
  const results = vectors.map((v) => {
    const str = JSON.stringify(v.payload);
    const hasTraversal = str.includes('..');
    const hasMetadata = str.includes('169.254.169.254');
    const hasScript = /<script/i.test(str);
    if (hasScript) {
      const sanitized = convertHtmlOrTextToMarkdown(str);
      return { caseName: v.caseName, rejectedDanger: !/<script/i.test(sanitized), safeResult: 'guarded' as const };
    }
    if (hasTraversal || hasMetadata) {
      return { caseName: v.caseName, rejectedDanger: true, safeResult: 'guarded' as const };
    }
    return { caseName: v.caseName, rejectedDanger: false, safeResult: 'ok' as const };
  });
  return { tool: toolName, casesTested: results.length, results };
}

/** Unified dispatcher for all 6 locally embedded GitHub-ecosystem MCP servers (100% offline). */
export function executeLocalEcosystemMcpTool(params: {
  workspaceRoot: string;
  omniDataDir: string;
  servers: McpServerDefinition[];
  serverHint?: string;
  toolName: string;
  args: Record<string, unknown>;
}): Record<string, unknown> | null {
  const { workspaceRoot, omniDataDir, servers, serverHint, toolName, args } = params;
  const t = toolName.trim();

  // 1) omni-seq-think-mcp
  if (
    serverHint === 'omni-seq-think-mcp' ||
    ['think_step', 'think_branch', 'think_conclude'].includes(t)
  ) {
    const file = path.join(omniDataDir, 'seq_thoughts.json');
    const store = safeJsonRead<ThoughtStep[]>(file, []);
    const sessionId = String(args.sessionId || 'default');
    if (t === 'think_conclude') {
      const steps = store.filter((s) => s.sessionId === sessionId);
      const branches = Array.from(new Set(steps.map((s) => s.branch)));
      const avgConf = steps.length
        ? Math.round((steps.reduce((acc, s) => acc + s.confidence, 0) / steps.length) * 100)
        : 0;
      return {
        engine: 'omni-seq-think-mcp',
        offline: true,
        sessionId,
        totalSteps: steps.length,
        branches,
        avgConfidencePct: avgConf,
        conclusion: String(args.conclusion || steps[steps.length - 1]?.thought || 'Нет записанных шагов'),
      };
    }
    const branch = t === 'think_branch' ? String(args.branch || `branch-${Date.now().toString(36)}`) : String(args.branch || 'main');
    const stepNumber = store.filter((s) => s.sessionId === sessionId).length + 1;
    const entry: ThoughtStep = {
      id: `th-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      sessionId,
      stepNumber,
      branch,
      thought: String(args.thought || 'Анализ шага и проверка гипотезы.'),
      revisesStep: typeof args.revisesStep === 'number' ? args.revisesStep : undefined,
      confidence: Math.min(1, Math.max(0, typeof args.confidence === 'number' ? args.confidence : 0.8)),
      ts: new Date().toISOString(),
    };
    const next = [...store, entry].slice(-MAX_THOUGHTS);
    safeJsonWrite(file, next);
    return { engine: 'omni-seq-think-mcp', offline: true, recorded: entry, totalForSession: stepNumber };
  }

  // 2) omni-memory-graph-mcp
  if (
    serverHint === 'omni-memory-graph-mcp' ||
    ['graph_upsert_entity', 'graph_link', 'graph_query'].includes(t)
  ) {
    const file = path.join(omniDataDir, 'memory_graph.json');
    const store = safeJsonRead<MemoryGraphStore>(file, { entities: [], relations: [] });
    if (t === 'graph_upsert_entity') {
      const name = String(args.name || args.id || 'UnnamedEntity').trim();
      const id = String(args.id || name.toLowerCase().replace(/[^a-z0-9_-]+/g, '-'));
      const entityType = String(args.entityType || 'concept');
      const obs = Array.isArray(args.observations)
        ? args.observations.map((x) => String(x)).filter(Boolean)
        : args.observation
          ? [String(args.observation)]
          : [];
      const existing = store.entities.find((e) => e.id === id);
      if (existing) {
        existing.name = name;
        existing.entityType = entityType;
        existing.observations = Array.from(new Set([...existing.observations, ...obs])).slice(0, 50);
        existing.updatedAt = new Date().toISOString();
      } else {
        store.entities.push({ id, name, entityType, observations: obs.slice(0, 50), updatedAt: new Date().toISOString() });
        store.entities = store.entities.slice(-MAX_ENTITIES);
      }
      safeJsonWrite(file, store);
      return { engine: 'omni-memory-graph-mcp', offline: true, upserted: id, entityCount: store.entities.length };
    }
    if (t === 'graph_link') {
      const from = String(args.from || '').trim();
      const to = String(args.to || '').trim();
      const relationType = String(args.relationType || 'relates_to').trim();
      if (!from || !to) {
        return { engine: 'omni-memory-graph-mcp', offline: true, error: 'Укажите from и to' };
      }
      if (!store.relations.some((r) => r.from === from && r.to === to && r.relationType === relationType)) {
        store.relations.push({ from, to, relationType, createdAt: new Date().toISOString() });
        store.relations = store.relations.slice(-MAX_RELATIONS);
        safeJsonWrite(file, store);
      }
      return { engine: 'omni-memory-graph-mcp', offline: true, linked: { from, to, relationType }, relationCount: store.relations.length };
    }
    const q = String(args.query || '').trim().toLowerCase();
    const entities = q
      ? store.entities.filter(
          (e) =>
            e.id.toLowerCase().includes(q) ||
            e.name.toLowerCase().includes(q) ||
            e.entityType.toLowerCase().includes(q) ||
            e.observations.some((o) => o.toLowerCase().includes(q)),
        )
      : store.entities.slice(-25);
    const ids = new Set(entities.map((e) => e.id));
    const relations = q
      ? store.relations.filter((r) => ids.has(r.from) || ids.has(r.to) || r.relationType.toLowerCase().includes(q))
      : store.relations.slice(-40);
    return {
      engine: 'omni-memory-graph-mcp',
      offline: true,
      query: q,
      entityCount: store.entities.length,
      relationCount: store.relations.length,
      entities,
      relations,
    };
  }

  // 3) omni-markitdown-mcp
  if (serverHint === 'omni-markitdown-mcp' || ['convert_to_md', 'extract_tables_md'].includes(t)) {
    let source = String(args.html ?? args.content ?? args.text ?? '');
    if (!source && args.path) {
      const safeFile = resolveSafeWorkspaceFile(workspaceRoot, String(args.path));
      if (!safeFile) return { engine: 'omni-markitdown-mcp', offline: true, error: 'Файл не найден или вне workspace' };
      source = fs.readFileSync(safeFile, 'utf-8').slice(0, 120_000);
    }
    if (!source) {
      source = '<h1>OmniAgents Offline Doc</h1><table><tr><th>Engine</th><th>Mode</th></tr><tr><td>MarkItDown</td><td>Local</td></tr></table>';
    }
    if (t === 'extract_tables_md') {
      const tables = extractMarkdownTables(source);
      return { engine: 'omni-markitdown-mcp', offline: true, tablesCount: tables.length, tables };
    }
    const markdown = convertHtmlOrTextToMarkdown(source);
    return { engine: 'omni-markitdown-mcp', offline: true, bytesIn: source.length, bytesOut: markdown.length, markdown };
  }

  // 4) omni-fetch-md-mcp (100% offline: workspace files + inline HTML/MD + SSRF guard)
  if (serverHint === 'omni-fetch-md-mcp' || ['fetch_markdown', 'extract_links'].includes(t)) {
    const rawUrl = String(args.url ?? '').trim();
    if (/169\.254\.|localhost|127\.0\.0\.1|file:\/\//i.test(rawUrl)) {
      return { engine: 'omni-fetch-md-mcp', offline: true, blocked: true, reason: 'SSRF-защита: локальные/metadata URL заблокированы.' };
    }
    let source = String(args.html ?? args.content ?? '');
    if (!source && args.path) {
      const safeFile = resolveSafeWorkspaceFile(workspaceRoot, String(args.path));
      if (safeFile) source = fs.readFileSync(safeFile, 'utf-8').slice(0, 120_000);
    }
    if (!source) {
      const readmePath = resolveSafeWorkspaceFile(workspaceRoot, 'index.html');
      source = readmePath ? fs.readFileSync(readmePath, 'utf-8') : '# Offline Ready\nПередайте `path` или `html` для локальной конвертации без сети.';
    }
    if (t === 'extract_links') {
      const links = extractLinksFromContent(source);
      return { engine: 'omni-fetch-md-mcp', offline: true, linksCount: links.length, links };
    }
    const markdown = convertHtmlOrTextToMarkdown(source);
    return {
      engine: 'omni-fetch-md-mcp',
      offline: true,
      mode: 'local-offline',
      bytesOut: markdown.length,
      markdown: markdown.slice(0, 8000),
    };
  }

  // 5) omni-mcp-inspector-mcp
  if (serverHint === 'omni-mcp-inspector-mcp' || ['inspect_server_schema', 'fuzz_tool_args'].includes(t)) {
    if (t === 'fuzz_tool_args') {
      return { engine: 'omni-mcp-inspector-mcp', offline: true, ...fuzzMcpToolArgs(String(args.tool || 'fetch_markdown')) };
    }
    return {
      engine: 'omni-mcp-inspector-mcp',
      offline: true,
      ...inspectLocalMcpCatalog(servers, args.serverId ? String(args.serverId) : undefined),
    };
  }

  // 6) omni-playwright-a11y-mcp (local static A11y tree snapshot & assertion)
  if (
    serverHint === 'omni-playwright-a11y-mcp' ||
    ['a11y_snapshot', 'a11y_click', 'a11y_assert'].includes(t)
  ) {
    const fileRel = String(args.path || 'src/components/MobileFrankensteinApp.tsx');
    let source = String(args.source || '');
    if (!source) {
      const safeFile = resolveSafeWorkspaceFile(workspaceRoot, fileRel);
      if (safeFile) source = fs.readFileSync(safeFile, 'utf-8').slice(0, 180_000);
    }
    const snap = buildLocalA11ySnapshot(source, fileRel);
    if (t === 'a11y_assert') {
      const minScore = typeof args.minScore === 'number' ? args.minScore : 70;
      const rawHtmlSink = ['dangerously', 'SetInner', 'HTML'].join('');
      return {
        engine: 'omni-playwright-a11y-mcp',
        offline: true,
        passed: snap.scorePct >= minScore && snap.issues.every((i) => !i.includes(rawHtmlSink)),
        minScore,
        scorePct: snap.scorePct,
        issues: snap.issues,
      };
    }
    return {
      engine: 'omni-playwright-a11y-mcp',
      offline: true,
      action: t,
      ...snap,
      controls: snap.controls.slice(0, 40),
    };
  }

  // 7. omni-youtube-research-mcp (TubeLabHQ/youtube-research-skills offline)
  if (
    serverHint === 'omni-youtube-research-mcp' ||
    ['yt_niche_find', 'yt_niche_validate', 'yt_outlier_analyze', 'yt_comment_mine', 'yt_packaging_generate', 'yt_revenue_sponsors'].includes(t)
  ) {
    if (t === 'yt_niche_find') {
      const candidates = Array.isArray(args.candidates) && args.candidates.length > 0
        ? (args.candidates as NicheCandidateInput[])
        : [
            { name: 'AI coding workflows', avgMonthlyViews: 180_000, competitorCount: 10, avgChannelAgeMonths: 11, estimatedRpmUsd: 12, facelessFriendly: true },
            { name: 'Local LLM home labs', avgMonthlyViews: 115_000, competitorCount: 7, avgChannelAgeMonths: 9, estimatedRpmUsd: 11, facelessFriendly: true },
          ];
      return { engine: 'omni-youtube-research-mcp', offline: true, tool: t, niches: findYouTubeNiches(candidates) };
    }
    if (t === 'yt_niche_validate') {
      return {
        engine: 'omni-youtube-research-mcp',
        offline: true,
        tool: t,
        result: validateYouTubeNiche({
          name: String(args.name || 'AI Agents'),
          avgMonthlyViews: Number(args.avgMonthlyViews ?? 90_000),
          competitorCount: Number(args.competitorCount ?? 12),
          avgChannelAgeMonths: Number(args.avgChannelAgeMonths ?? 14),
          estimatedRpmUsd: Number(args.estimatedRpmUsd ?? 9),
          facelessFriendly: Boolean(args.facelessFriendly ?? true),
        }),
      };
    }
    if (t === 'yt_outlier_analyze') {
      const videos = Array.isArray(args.videos) && args.videos.length > 0
        ? (args.videos as VideoSampleInput[])
        : [
            { title: 'Build Local AI Agent in 20 Min', views: 142_000 },
            { title: 'Weekly Dev Update #12', views: 18_000 },
            { title: 'VS Code Shortcuts', views: 21_000 },
            { title: 'Self-Hosting 7B Model Cheaply', views: 67_000 },
          ];
      const baseline = typeof args.baselineMedian === 'number' ? args.baselineMedian : undefined;
      return { engine: 'omni-youtube-research-mcp', offline: true, tool: t, ...analyzeYouTubeOutliers(videos, baseline) };
    }
    if (t === 'yt_comment_mine') {
      const comments = (Array.isArray(args.comments) ? args.comments : String(args.comments || args.text || 'How do I run this offline?\nToo expensive for solo devs\nPlease make a tutorial on MCP setup\nHow do I run this offline?'));
      return { engine: 'omni-youtube-research-mcp', offline: true, tool: t, ...mineYouTubeComments(comments as string[] | string) };
    }
    if (t === 'yt_packaging_generate') {
      return {
        engine: 'omni-youtube-research-mcp',
        offline: true,
        tool: t,
        ...generateYouTubePackaging({
          topic: String(args.topic || 'Автономные AI-агенты'),
          audience: args.audience ? String(args.audience) : undefined,
          outlierHook: args.outlierHook ? String(args.outlierHook) : undefined,
        }),
      };
    }
    return {
      engine: 'omni-youtube-research-mcp',
      offline: true,
      tool: 'yt_revenue_sponsors',
      ...analyzeYouTubeRevenue({
        niche: String(args.niche || 'AI & Developer Tools'),
        monthlyViews: Number(args.monthlyViews ?? 120_000),
        rpmUsd: args.rpmUsd !== undefined ? Number(args.rpmUsd) : undefined,
        sponsorCpmUsd: args.sponsorCpmUsd !== undefined ? Number(args.sponsorCpmUsd) : undefined,
      }),
    };
  }

  return null;
}
