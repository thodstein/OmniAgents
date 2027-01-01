import { blake3Hex } from './core_engine';
import { sanitizeSecrets } from './distill_slides_science';
import type {
  ExecutionMode,
  PermissionPolicy,
  ReasoningEffort,
  RemoteAgentSession,
  RemoteCoderKind,
} from './remote_agent_bridge';

// ============================================================================
// 1. Portable Agent Session Snapshot (Export / Import with Secret Scrubbing)
// ============================================================================

export interface SessionPortableSnapshot {
  schemaVersion: 'omni-session-v1';
  exportedAt: string;
  blake3: string;
  redactedSecrets: number;
  session: {
    title: string;
    coder: RemoteCoderKind;
    model: string;
    executionMode: ExecutionMode;
    reasoningEffort: ReasoningEffort;
    permissionPolicy: PermissionPolicy;
    customRules: string;
    pinnedSkills: string[];
    pinnedMcps: string[];
    todos: Array<{ title: string; status: 'pending' | 'in_progress' | 'done' | 'failed'; detail?: string }>;
    messages: Array<{ role: 'user' | 'agent' | 'system'; content: string; at: string }>;
  };
}

const VALID_CODERS: RemoteCoderKind[] = ['antigravity', 'opencode', 'claude_code', 'cursor', 'codex', 'omnicoder'];
const VALID_MODES: ExecutionMode[] = ['plan', 'agent', 'auto', 'ask'];
const VALID_EFFORTS: ReasoningEffort[] = ['low', 'medium', 'high'];
const VALID_POLICIES: PermissionPolicy[] = ['ask_hitl', 'auto_read', 'read_only'];

export function exportSessionSnapshot(session: RemoteAgentSession): SessionPortableSnapshot {
  let redactedSecrets = 0;

  const cleanRules = sanitizeSecrets(session.customRules || '');
  redactedSecrets += cleanRules.redactedCount;

  const cleanMessages = (session.messages ?? []).slice(-60).map((m) => {
    const cleaned = sanitizeSecrets(m.content || '');
    redactedSecrets += cleaned.redactedCount;
    const role: 'user' | 'agent' | 'system' =
      m.role === 'user' || m.role === 'agent' || m.role === 'system' ? m.role : 'system';
    return {
      role,
      content: cleaned.sanitized.slice(0, 8000),
      at: m.ts || new Date().toISOString(),
    };
  });

  const payload = {
    title: String(session.title || 'Импортированная сессия').slice(0, 120),
    coder: VALID_CODERS.includes(session.coder) ? session.coder : ('antigravity' as RemoteCoderKind),
    model: String(session.model || 'gemini-2.5-pro').slice(0, 96),
    executionMode: VALID_MODES.includes(session.executionMode) ? session.executionMode : ('agent' as ExecutionMode),
    reasoningEffort: VALID_EFFORTS.includes(session.reasoningEffort)
      ? session.reasoningEffort
      : ('medium' as ReasoningEffort),
    permissionPolicy: VALID_POLICIES.includes(session.permissionPolicy)
      ? session.permissionPolicy
      : ('ask_hitl' as PermissionPolicy),
    customRules: cleanRules.sanitized.slice(0, 4000),
    pinnedSkills: Array.isArray(session.pinnedSkills) ? session.pinnedSkills.slice(0, 20) : [],
    pinnedMcps: Array.isArray(session.pinnedMcps) ? session.pinnedMcps.slice(0, 20) : [],
    todos: (session.todos ?? []).slice(0, 30).map((t) => ({
      title: String(t.title || '').slice(0, 180),
      status: t.status,
      detail: t.detail ? String(t.detail).slice(0, 240) : undefined,
    })),
    messages: cleanMessages,
  };

  const exportedAt = new Date().toISOString();
  const blake3 = blake3Hex(JSON.stringify({ schemaVersion: 'omni-session-v1', payload }));

  return {
    schemaVersion: 'omni-session-v1',
    exportedAt,
    blake3,
    redactedSecrets,
    session: payload,
  };
}

export function parseSessionSnapshot(rawInput: string | Record<string, unknown>): SessionPortableSnapshot['session'] {
  let obj: Record<string, unknown>;
  if (typeof rawInput === 'string') {
    const trimmed = rawInput.trim();
    if (!trimmed) throw new Error('Пустой JSON-снимок сессии.');
    if (trimmed.length > 512_000) throw new Error('Снимок сессии превышает лимит 512 КБ.');
    try {
      obj = JSON.parse(trimmed) as Record<string, unknown>;
    } catch {
      throw new Error('Некорректный JSON-формат снимка сессии.');
    }
  } else if (rawInput && typeof rawInput === 'object') {
    obj = rawInput;
  } else {
    throw new Error('Неверный формат снимка сессии.');
  }

  const inner = (obj.session && typeof obj.session === 'object' ? obj.session : obj) as Record<string, unknown>;
  const rawTitle = typeof inner.title === 'string' ? inner.title.trim() : '';
  if (!rawTitle) {
    throw new Error('В снимке сессии отсутствует поле title.');
  }

  const coder: RemoteCoderKind = VALID_CODERS.includes(inner.coder as RemoteCoderKind)
    ? (inner.coder as RemoteCoderKind)
    : 'antigravity';
  const executionMode: ExecutionMode = VALID_MODES.includes(inner.executionMode as ExecutionMode)
    ? (inner.executionMode as ExecutionMode)
    : 'agent';
  const reasoningEffort: ReasoningEffort = VALID_EFFORTS.includes(inner.reasoningEffort as ReasoningEffort)
    ? (inner.reasoningEffort as ReasoningEffort)
    : 'medium';
  const permissionPolicy: PermissionPolicy = VALID_POLICIES.includes(inner.permissionPolicy as PermissionPolicy)
    ? (inner.permissionPolicy as PermissionPolicy)
    : 'ask_hitl';

  const cleanRules = sanitizeSecrets(typeof inner.customRules === 'string' ? inner.customRules : '').sanitized.slice(
    0,
    4000,
  );
  const pinnedSkills = Array.isArray(inner.pinnedSkills)
    ? inner.pinnedSkills.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(0, 20)
    : [];
  const pinnedMcps = Array.isArray(inner.pinnedMcps)
    ? inner.pinnedMcps.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(0, 20)
    : [];

  const validTodoStatuses = new Set(['pending', 'in_progress', 'done', 'failed']);
  const todos = Array.isArray(inner.todos)
    ? inner.todos
        .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object' && typeof (t as Record<string, unknown>).title === 'string'))
        .slice(0, 30)
        .map((t) => ({
          title: String(t.title).trim().slice(0, 180),
          status: (validTodoStatuses.has(String(t.status)) ? String(t.status) : 'pending') as
            | 'pending'
            | 'in_progress'
            | 'done'
            | 'failed',
          detail: typeof t.detail === 'string' ? t.detail.slice(0, 240) : undefined,
        }))
    : [];

  const validRoles = new Set(['user', 'agent', 'system']);
  const messages = Array.isArray(inner.messages)
    ? inner.messages
        .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === 'object' && typeof (m as Record<string, unknown>).content === 'string'))
        .slice(-40)
        .map((m) => ({
          role: (validRoles.has(String(m.role)) ? String(m.role) : 'system') as 'user' | 'agent' | 'system',
          content: sanitizeSecrets(String(m.content)).sanitized.slice(0, 6000),
          at: typeof m.at === 'string' ? m.at : new Date().toISOString(),
        }))
    : [];

  return {
    title: rawTitle.slice(0, 120),
    coder,
    model: typeof inner.model === 'string' && inner.model.trim() ? inner.model.trim().slice(0, 96) : 'gemini-2.5-pro',
    executionMode,
    reasoningEffort,
    permissionPolicy,
    customRules: cleanRules,
    pinnedSkills,
    pinnedMcps,
    todos,
    messages,
  };
}

// ============================================================================
// 2. Fleet Worker -> Live Agent Session Seed Builder
// ============================================================================

export interface FleetWorkerLike {
  id: string;
  taskTitle: string;
  coder: string;
  modelId: string;
  phase?: string;
  topology?: string;
  branch?: string;
  projectName?: string;
  projectRoot?: string;
  executionReport?: {
    summaryText?: string;
    matchedFiles?: string[];
  };
}

export interface WorkerSessionSeed {
  title: string;
  coder: RemoteCoderKind;
  model: string;
  executionMode: ExecutionMode;
  customRules: string;
  initialPrompt: string;
  contextFiles: string[];
}

function normalizeWorkerCoder(raw: string): RemoteCoderKind {
  const lower = String(raw || '').toLowerCase().replace(/[\s-]+/g, '_');
  if (lower.includes('claude')) return 'claude_code';
  if (lower.includes('codex')) return 'codex';
  if (lower.includes('opencode')) return 'opencode';
  if (lower.includes('cursor')) return 'cursor';
  if (lower.includes('antigravity') || lower.includes('gemini')) return 'antigravity';
  return 'omnicoder';
}

export function buildWorkerSessionSeed(worker: FleetWorkerLike): WorkerSessionSeed {
  const coder = normalizeWorkerCoder(worker.coder);
  const title = `Воркер · ${String(worker.taskTitle || worker.id).slice(0, 68)}`;
  const model = String(worker.modelId || 'claude-sonnet-4').slice(0, 96);
  const contextFiles = Array.isArray(worker.executionReport?.matchedFiles)
    ? worker.executionReport!.matchedFiles
        .filter((f): f is string => typeof f === 'string' && f.trim().length > 0 && !f.includes('..') && !f.startsWith('/'))
        .slice(0, 6)
    : [];

  const summary = worker.executionReport?.summaryText
    ? `\nПредыдущий отчёт воркера:\n${worker.executionReport.summaryText.slice(0, 900)}`
    : '';

  const customRules = [
    `Сессия создана из воркера флота (${worker.id}).`,
    worker.projectName ? `Проект: ${worker.projectName} (${worker.projectRoot || '.'}).` : '',
    worker.branch ? `Ветка / Worktree: ${worker.branch}.` : '',
    worker.topology ? `Топология: ${worker.topology} · Фаза: ${worker.phase || 'Implement'}.` : '',
  ]
    .filter(Boolean)
    .join(' ');

  const initialPrompt = `Продолжи задачу воркера «${worker.taskTitle}» в контексте проекта (${worker.projectRoot || '.'}).${summary}`;

  return {
    title,
    coder,
    model,
    executionMode: 'agent',
    customRules,
    initialPrompt,
    contextFiles,
  };
}

// ============================================================================
// 3. Loopback-Only Local LLM Runtime Auto-Probe
// ============================================================================

export interface LocalLlmTarget {
  id: string;
  name: string;
  baseUrl: string;
  probePath: string;
  format: 'ollama_chat' | 'openai_chat';
  defaultPort: number;
}

export interface LocalLlmProbeResult {
  id: string;
  name: string;
  baseUrl: string;
  format: 'ollama_chat' | 'openai_chat';
  reachable: boolean;
  latencyMs: number;
  models: string[];
  error?: string;
}

export const DEFAULT_LOCAL_LLM_TARGETS: LocalLlmTarget[] = [
  {
    id: 'local-ollama',
    name: 'Ollama',
    baseUrl: 'http://127.0.0.1:11434',
    probePath: '/api/tags',
    format: 'ollama_chat',
    defaultPort: 11434,
  },
  {
    id: 'local-lmstudio',
    name: 'LM Studio',
    baseUrl: 'http://127.0.0.1:1234',
    probePath: '/v1/models',
    format: 'openai_chat',
    defaultPort: 1234,
  },
  {
    id: 'local-llamacpp',
    name: 'llama.cpp Server',
    baseUrl: 'http://127.0.0.1:8080',
    probePath: '/v1/models',
    format: 'openai_chat',
    defaultPort: 8080,
  },
  {
    id: 'local-vllm',
    name: 'vLLM Local',
    baseUrl: 'http://127.0.0.1:8000',
    probePath: '/v1/models',
    format: 'openai_chat',
    defaultPort: 8000,
  },
  {
    id: 'local-omniroute',
    name: 'OmniRoute Gateway',
    baseUrl: 'http://127.0.0.1:20128',
    probePath: '/v1/models',
    format: 'openai_chat',
    defaultPort: 20128,
  },
];

function isLoopbackUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return host === '127.0.0.1' || host === 'localhost' || host === '::1';
  } catch {
    return false;
  }
}

export async function probeLocalLlmRuntimes(
  targets: LocalLlmTarget[] = DEFAULT_LOCAL_LLM_TARGETS,
  timeoutMs = 850,
): Promise<{
  scannedAt: string;
  reachableCount: number;
  totalModels: number;
  runtimes: LocalLlmProbeResult[];
}> {
  const results = await Promise.all(
    targets.map(async (target): Promise<LocalLlmProbeResult> => {
      const t0 = Date.now();
      if (!isLoopbackUrl(target.baseUrl)) {
        return {
          id: target.id,
          name: target.name,
          baseUrl: target.baseUrl,
          format: target.format,
          reachable: false,
          latencyMs: 0,
          models: [],
          error: 'Разрешены только локальные loopback-адреса (127.0.0.1 / localhost).',
        };
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), Math.max(150, Math.min(3000, timeoutMs)));
      try {
        const resp = await fetch(`${target.baseUrl.replace(/\/+$/, '')}${target.probePath}`, {
          method: 'GET',
          signal: controller.signal,
          headers: { Accept: 'application/json' },
        });
        const latencyMs = Math.max(1, Date.now() - t0);
        if (!resp.ok) {
          return {
            id: target.id,
            name: target.name,
            baseUrl: target.baseUrl,
            format: target.format,
            reachable: false,
            latencyMs,
            models: [],
            error: `HTTP ${resp.status}`,
          };
        }
        const json = (await resp.json()) as {
          models?: Array<{ name?: string; model?: string }>;
          data?: Array<{ id?: string }>;
        };
        const models: string[] = [];
        if (Array.isArray(json.models)) {
          for (const m of json.models) {
            const name = m?.name || m?.model;
            if (typeof name === 'string' && name.trim()) models.push(name.trim());
          }
        }
        if (Array.isArray(json.data)) {
          for (const m of json.data) {
            if (typeof m?.id === 'string' && m.id.trim()) models.push(m.id.trim());
          }
        }
        return {
          id: target.id,
          name: target.name,
          baseUrl: target.baseUrl,
          format: target.format,
          reachable: true,
          latencyMs,
          models: Array.from(new Set(models)).slice(0, 32),
        };
      } catch (err) {
        const latencyMs = Math.max(1, Date.now() - t0);
        const msg = (err as Error)?.name === 'AbortError' ? 'timeout' : 'offline';
        return {
          id: target.id,
          name: target.name,
          baseUrl: target.baseUrl,
          format: target.format,
          reachable: false,
          latencyMs,
          models: [],
          error: msg,
        };
      } finally {
        clearTimeout(timer);
      }
    }),
  );

  const reachableCount = results.filter((r) => r.reachable).length;
  const totalModels = results.reduce((acc, r) => acc + r.models.length, 0);
  return {
    scannedAt: new Date().toISOString(),
    reachableCount,
    totalModels,
    runtimes: results,
  };
}
