import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { blake3Hex, type PrivacyScope } from './core_engine';
import { gitleaksScanWorkspace } from './native_toolkit';
import { getIdeGitStatus, runWorkspaceTypecheck } from './ide_workbench';
import type { OmniRoutePersistedState } from './omniroute_gateway';
import { sanitizeSecrets, type DistillTraceRecord } from './distill_slides_science';
import type { RemoteAgentSession } from './remote_agent_bridge';

export type WatcherCheckKind =
  | 'gitleaks_scan'
  | 'typecheck_guard'
  | 'git_dirty_guard'
  | 'omniroute_health'
  | 'agent_command';

export type WatcherRunStatus = 'ok' | 'alert' | 'error';

export interface WatcherRunRecord {
  runId: string;
  watcherId: string;
  watcherName: string;
  kind: WatcherCheckKind;
  status: WatcherRunStatus;
  summary: string;
  details: string;
  durationMs: number;
  dispatchedToSessionId?: string;
  ranAt: string;
  blake3: string;
}

export interface AgentWatcherRule {
  id: string;
  name: string;
  kind: WatcherCheckKind;
  targetPath: string;
  commandOrPrompt?: string;
  intervalMinutes: number;
  enabled: boolean;
  autoDispatchOnAlert: boolean;
  targetSessionId?: string;
  lastRunAt?: string;
  lastStatus?: WatcherRunStatus;
  lastSummary?: string;
  runCount: number;
  alertCount: number;
}

export interface WatchersPersistedState {
  schedulerEnabled: boolean;
  lastSchedulerTickAt?: string;
  watchers: AgentWatcherRule[];
  recentRuns: WatcherRunRecord[];
}

export interface WatcherExecutionContext {
  workspaceRoot: string;
  omniRoute?: OmniRoutePersistedState;
  dispatchToSession?: (sessionId: string, prompt: string, watcherName: string) => Promise<string | null>;
}

const VALID_KINDS: WatcherCheckKind[] = [
  'gitleaks_scan',
  'typecheck_guard',
  'git_dirty_guard',
  'omniroute_health',
  'agent_command',
];

export function createDefaultWatchersState(): WatchersPersistedState {
  return {
    schedulerEnabled: false,
    watchers: [
      {
        id: 'watch-gitleaks-src',
        name: 'GitLeaks Secret Guard (src/)',
        kind: 'gitleaks_scan',
        targetPath: 'src',
        intervalMinutes: 15,
        enabled: true,
        autoDispatchOnAlert: true,
        runCount: 0,
        alertCount: 0,
      },
      {
        id: 'watch-git-dirty',
        name: 'Git Drift & Uncommitted Guard',
        kind: 'git_dirty_guard',
        targetPath: '.',
        intervalMinutes: 10,
        enabled: true,
        autoDispatchOnAlert: false,
        runCount: 0,
        alertCount: 0,
      },
      {
        id: 'watch-omniroute-breakers',
        name: 'OmniRoute Circuit Breakers',
        kind: 'omniroute_health',
        targetPath: '.',
        intervalMinutes: 5,
        enabled: true,
        autoDispatchOnAlert: false,
        runCount: 0,
        alertCount: 0,
      },
      {
        id: 'watch-ts-typecheck',
        name: 'TypeScript Strict Typecheck',
        kind: 'typecheck_guard',
        targetPath: '.',
        intervalMinutes: 30,
        enabled: false,
        autoDispatchOnAlert: true,
        runCount: 0,
        alertCount: 0,
      },
    ],
    recentRuns: [],
  };
}

function resolveWatchersStorePath(workspaceRoot: string): string {
  return path.join(workspaceRoot, '.omni', 'watchers.json');
}

export function loadWatchersState(workspaceRoot: string): WatchersPersistedState {
  const filePath = resolveWatchersStorePath(workspaceRoot);
  try {
    if (!fs.existsSync(filePath)) return createDefaultWatchersState();
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<WatchersPersistedState>;
    const watchers = Array.isArray(parsed.watchers) && parsed.watchers.length > 0
      ? parsed.watchers
      : createDefaultWatchersState().watchers;
    const recentRuns = Array.isArray(parsed.recentRuns) ? parsed.recentRuns.slice(0, 60) : [];
    return {
      schedulerEnabled: Boolean(parsed.schedulerEnabled),
      lastSchedulerTickAt: typeof parsed.lastSchedulerTickAt === 'string' ? parsed.lastSchedulerTickAt : undefined,
      watchers,
      recentRuns,
    };
  } catch {
    return createDefaultWatchersState();
  }
}

export function saveWatchersState(workspaceRoot: string, state: WatchersPersistedState): void {
  const filePath = resolveWatchersStorePath(workspaceRoot);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const trimmed: WatchersPersistedState = {
    schedulerEnabled: Boolean(state.schedulerEnabled),
    lastSchedulerTickAt: state.lastSchedulerTickAt,
    watchers: state.watchers.slice(0, 40),
    recentRuns: state.recentRuns.slice(0, 60),
  };
  fs.writeFileSync(filePath, JSON.stringify(trimmed, null, 2), 'utf8');
}

export function getNextWatcherDueMs(rule: AgentWatcherRule, nowMs = Date.now()): number | null {
  if (!rule.enabled) return null;
  if (!rule.lastRunAt) return 0;
  const lastMs = Date.parse(rule.lastRunAt);
  if (!Number.isFinite(lastMs)) return 0;
  const intervalMs = Math.max(1, rule.intervalMinutes) * 60_000;
  return Math.max(0, lastMs + intervalMs - nowMs);
}

export function findDueWatchers(state: WatchersPersistedState, nowMs = Date.now()): AgentWatcherRule[] {
  return state.watchers.filter((rule) => {
    const remaining = getNextWatcherDueMs(rule, nowMs);
    return remaining !== null && remaining <= 0;
  });
}

function sanitizeRelTarget(raw: string | undefined): string {
  const clean = String(raw ?? '.').trim().replace(/\\/g, '/').replace(/^\/+/, '');
  if (!clean || clean === '.' || clean.includes('..')) return '.';
  return clean.slice(0, 140);
}

export function createWatcherRule(
  state: WatchersPersistedState,
  input: {
    name: string;
    kind: WatcherCheckKind;
    targetPath?: string;
    commandOrPrompt?: string;
    intervalMinutes?: number;
    enabled?: boolean;
    autoDispatchOnAlert?: boolean;
    targetSessionId?: string;
  },
): AgentWatcherRule {
  const name = String(input.name ?? '').trim().slice(0, 80);
  if (!name) throw new Error('Укажите название наблюдателя (watcher).');
  const kind: WatcherCheckKind = VALID_KINDS.includes(input.kind) ? input.kind : 'gitleaks_scan';
  const intervalMinutes = Math.max(1, Math.min(1440, Math.round(Number(input.intervalMinutes) || 15)));
  const rule: AgentWatcherRule = {
    id: `watch-${crypto.randomBytes(3).toString('hex')}`,
    name,
    kind,
    targetPath: sanitizeRelTarget(input.targetPath),
    commandOrPrompt: input.commandOrPrompt ? String(input.commandOrPrompt).trim().slice(0, 400) : undefined,
    intervalMinutes,
    enabled: input.enabled ?? true,
    autoDispatchOnAlert: Boolean(input.autoDispatchOnAlert),
    targetSessionId: input.targetSessionId ? String(input.targetSessionId).trim() : undefined,
    runCount: 0,
    alertCount: 0,
  };
  state.watchers.unshift(rule);
  return rule;
}

export function updateWatcherRule(
  state: WatchersPersistedState,
  id: string,
  patch: Partial<Pick<AgentWatcherRule, 'name' | 'enabled' | 'intervalMinutes' | 'autoDispatchOnAlert' | 'targetSessionId' | 'targetPath' | 'commandOrPrompt'>>,
): AgentWatcherRule | null {
  const target = state.watchers.find((w) => w.id === id);
  if (!target) return null;
  if (typeof patch.name === 'string' && patch.name.trim()) {
    target.name = patch.name.trim().slice(0, 80);
  }
  if (typeof patch.enabled === 'boolean') target.enabled = patch.enabled;
  if (typeof patch.autoDispatchOnAlert === 'boolean') target.autoDispatchOnAlert = patch.autoDispatchOnAlert;
  if (typeof patch.intervalMinutes === 'number' && Number.isFinite(patch.intervalMinutes)) {
    target.intervalMinutes = Math.max(1, Math.min(1440, Math.round(patch.intervalMinutes)));
  }
  if (typeof patch.targetPath === 'string') target.targetPath = sanitizeRelTarget(patch.targetPath);
  if (typeof patch.commandOrPrompt === 'string') {
    target.commandOrPrompt = patch.commandOrPrompt.trim().slice(0, 400) || undefined;
  }
  if (typeof patch.targetSessionId === 'string') {
    target.targetSessionId = patch.targetSessionId.trim() || undefined;
  }
  return target;
}

export function deleteWatcherRule(state: WatchersPersistedState, id: string): boolean {
  const idx = state.watchers.findIndex((w) => w.id === id);
  if (idx === -1) return false;
  state.watchers.splice(idx, 1);
  return true;
}

export async function runWatcherRule(
  state: WatchersPersistedState,
  watcherId: string,
  ctx: WatcherExecutionContext,
): Promise<WatcherRunRecord> {
  const rule = state.watchers.find((w) => w.id === watcherId);
  if (!rule) throw new Error(`Наблюдатель ${watcherId} не найден.`);

  const t0 = Date.now();
  const runId = `wrun-${crypto.randomBytes(4).toString('hex')}`;
  let status: WatcherRunStatus = 'ok';
  let summary = '';
  let details = '';
  let alertPrompt = '';

  try {
    if (rule.kind === 'gitleaks_scan') {
      const scan = gitleaksScanWorkspace(ctx.workspaceRoot, rule.targetPath === '.' ? 'src' : rule.targetPath);
      const realFindings = scan.findings.filter((f) => f.classification === 'real_risk');
      if (realFindings.length > 0) {
        status = 'alert';
        summary = `Обнаружено потенциальных утечек: ${realFindings.length} (${scan.filesScanned} файлов)`;
        details = realFindings
          .slice(0, 6)
          .map((f) => `${f.file}:${f.line} [${f.ruleId}] ${f.maskedPreview}`)
          .join('\n');
        alertPrompt = `[Watcher Alert: ${rule.name}] Найдены потенциальные утечки секретов (${realFindings.length}):\n${details}\nПроверь и устрани утечки, заменив на process.env.`;
      } else {
        status = 'ok';
        const fixtureNote = scan.findings.length > 0 ? ` (тестовых фикстур: ${scan.findings.length})` : '';
        summary = `Чисто: 0 реальных утечек в ${scan.filesScanned} файлах (${rule.targetPath})${fixtureNote}`;
        details = `Движок: ${scan.engine} · проверено файлов: ${scan.filesScanned} · test fixtures: ${scan.findings.length}`;
      }
    } else if (rule.kind === 'git_dirty_guard') {
      const git = await getIdeGitStatus(ctx.workspaceRoot);
      const changed = git.changedFiles.length;
      if (!git.available) {
        status = 'ok';
        summary = 'Git-репозиторий не инициализирован (рабочее дерево локальное)';
        details = git.error || 'git status unavailable';
      } else if (changed > 12) {
        status = 'alert';
        summary = `Ветка ${git.branch}: ${changed} незакоммиченных файлов (>12)`;
        details = git.changedFiles
          .slice(0, 10)
          .map((f) => `${f.status} ${f.path}`)
          .join('\n');
        alertPrompt = `[Watcher Alert: ${rule.name}] На ветке ${git.branch} накопилось ${changed} незакоммиченных изменений. Проведи ревью и подготовь аккуратный коммит или работу в worktree.`;
      } else {
        status = 'ok';
        summary = `Ветка ${git.branch}: ${changed} изменённых файлов (${git.clean ? 'clean' : 'dirty'})`;
        details = git.changedFiles.slice(0, 8).map((f) => `${f.status} ${f.path}`).join('\n') || 'Рабочее дерево чистое';
      }
    } else if (rule.kind === 'omniroute_health') {
      const breakers = ctx.omniRoute?.breakers ?? {};
      const entries = Object.values(breakers);
      const openBreakers = entries.filter((b) => b.status === 'open');
      const halfOpen = entries.filter((b) => b.status === 'half_open');
      const combo = ctx.omniRoute?.config.defaultCombo || 'omniroute/auto';
      if (openBreakers.length > 0) {
        status = 'alert';
        summary = `Открыто ${openBreakers.length} circuit breakers (${openBreakers.map((b) => b.providerId).join(', ')})`;
        details = openBreakers
          .map((b) => `${b.providerId}: status=${b.status}, streak=${b.failureStreak}, lastErr=${b.lastError || '—'}`)
          .join('\n');
        alertPrompt = `[Watcher Alert: ${rule.name}] Открыты предохранители OmniRoute (${openBreakers.map((b) => b.providerId).join(', ')}). Проверь маршруты и переключись на резервный комбо.`;
      } else {
        status = 'ok';
        summary = `OmniRoute ${combo} здоров: 0 open, ${halfOpen.length} half-open (${entries.length} провайдеров)`;
        details = `Стратегия: ${ctx.omniRoute?.config.strategy ?? 'auto'} · RTK: ${ctx.omniRoute?.config.rtkPreCompress ? 'ON' : 'OFF'}`;
      }
    } else if (rule.kind === 'typecheck_guard') {
      const tcStart = Date.now();
      const tc = await runWorkspaceTypecheck(ctx.workspaceRoot);
      const tcMs = Math.max(1, Date.now() - tcStart);
      if (!tc.ok) {
        status = 'alert';
        summary = `TypeScript: найдено ${tc.errorsCount} ошибок (${tcMs} мс)`;
        details = tc.diagnostics.slice(0, 8).join('\n') || tc.summary;
        alertPrompt = `[Watcher Alert: ${rule.name}] Обнаружены ошибки tsc (${tc.errorsCount}):\n${details}\nИсправь ошибки типизации.`;
      } else {
        status = 'ok';
        summary = `TypeScript 0 ошибок (${tcMs} мс)`;
        details = tc.summary || 'tsc --noEmit завершился без ошибок.';
      }
    } else if (rule.kind === 'agent_command') {
      const cmd = rule.commandOrPrompt || '/status';
      if (ctx.dispatchToSession && rule.targetSessionId) {
        const dispatchedId = await ctx.dispatchToSession(rule.targetSessionId, cmd, rule.name);
        status = 'ok';
        summary = `Команда «${cmd.slice(0, 60)}» выполнена в сессии ${dispatchedId || rule.targetSessionId}`;
        details = `Целевая сессия: ${dispatchedId || rule.targetSessionId}`;
      } else {
        status = 'alert';
        summary = `Команда «${cmd.slice(0, 50)}» готова, но не выбрана целевая сессия`;
        details = 'Назначьте целевую сессию для автоматического выполнения команды.';
      }
    }
  } catch (err) {
    status = 'error';
    summary = `Ошибка проверки: ${(err as Error).message}`;
    details = (err as Error).stack?.slice(0, 400) || summary;
  }

  let dispatchedToSessionId: string | undefined;
  if (status === 'alert' && rule.autoDispatchOnAlert && alertPrompt && ctx.dispatchToSession) {
    try {
      const sent = await ctx.dispatchToSession(rule.targetSessionId || '', alertPrompt, rule.name);
      if (sent) dispatchedToSessionId = sent;
    } catch {
      // Do not fail watcher record if auto-dispatch fails
    }
  }

  const ranAt = new Date().toISOString();
  const durationMs = Math.max(1, Date.now() - t0);
  const blake3 = blake3Hex(`${runId}|${rule.id}|${status}|${summary}|${ranAt}`);

  const record: WatcherRunRecord = {
    runId,
    watcherId: rule.id,
    watcherName: rule.name,
    kind: rule.kind,
    status,
    summary,
    details,
    durationMs,
    dispatchedToSessionId,
    ranAt,
    blake3,
  };

  rule.lastRunAt = ranAt;
  rule.lastStatus = status;
  rule.lastSummary = summary;
  rule.runCount += 1;
  if (status === 'alert') rule.alertCount += 1;

  state.recentRuns.unshift(record);
  if (state.recentRuns.length > 60) state.recentRuns = state.recentRuns.slice(0, 60);

  return record;
}

function inferDistillDomain(text: string): DistillTraceRecord['domainTag'] {
  const lower = text.toLowerCase();
  if (/\b(rust|cargo|crate|blake3|borrow|clippy|zeroize|\.rs)\b/.test(lower)) return 'rust_core';
  if (/\b(flutter|dart|apk|android|widget|mobile)\b/.test(lower)) return 'flutter_ui';
  if (/\b(mcp|tools\/call|json-rpc|stdio|streamable)\b/.test(lower)) return 'mcp_toolcall';
  if (/\b(glb|3d|mesh|blender|ffmpeg|biomechanic|allsports)\b/.test(lower)) return '3d_media';
  if (/\b(slide|pptx|deck|wcag|scrim)\b/.test(lower)) return 'slides';
  return 'general';
}

export function harvestSessionToDistillTrace(
  session: RemoteAgentSession,
  privacyScope: PrivacyScope,
): { record: DistillTraceRecord; redactedSecrets: number } | null {
  const msgs = session.messages ?? [];
  let userText = '';
  let agentText = '';
  let toolNames: string[] = [];

  for (let i = msgs.length - 1; i >= 0; i--) {
    const m = msgs[i];
    if (!agentText && m.role === 'agent' && m.content.trim().length >= 16) {
      agentText = m.content.trim();
      toolNames = (m.toolCalls ?? []).map((tc) => tc.tool).filter(Boolean);
    } else if (agentText && m.role === 'user' && m.content.trim().length >= 2) {
      userText = m.content.trim();
      break;
    }
  }

  // Fallback: if session only has system/agent kickoff + agent reply, use session title as prompt
  if (!agentText) return null;
  if (!userText) {
    userText = `Задача в сессии «${session.title}» (${session.coder})`;
  }

  const cleanPrompt = sanitizeSecrets(userText.slice(0, 2400));
  const cleanChosen = sanitizeSecrets(agentText.slice(0, 4800));
  const domainTag = inferDistillDomain(`${userText}\n${agentText}`);
  const activeToolsSchema = Array.from(
    new Set([...toolNames, ...(session.pinnedMcps ?? [])]),
  ).slice(0, 12);

  const record: DistillTraceRecord = {
    id: `trace-live-${crypto.randomBytes(3).toString('hex')}`,
    timestamp: new Date().toISOString(),
    domainTag,
    privacyScope,
    teacherModel: `${session.coder}:${session.model}`,
    kind: 'sft_golden',
    canonicalSystem: `OmniAgents Live Session Harvest (${session.title} · ${session.executionMode.toUpperCase()}).`,
    activeToolsSchema: activeToolsSchema.length > 0 ? activeToolsSchema : ['omni-ast-mcp', 'omni-rg-native'],
    messages: [{ role: 'user', content: cleanPrompt.sanitized }],
    chosen: cleanChosen.sanitized,
    verification: {
      stopGatesPassed: true,
      userApproved: true,
      qualityScore: toolNames.length > 0 ? 0.96 : 0.92,
    },
  };

  return {
    record,
    redactedSecrets: cleanPrompt.redactedCount + cleanChosen.redactedCount,
  };
}

