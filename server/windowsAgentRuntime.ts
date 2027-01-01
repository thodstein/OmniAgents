import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import {
  buildLocalWindowsSystemPrompt,
  classifyWindowsCommand,
  getWindowsBackendPreset,
  parseLocalWindowsModelAction,
  planDeterministicWindowsAction,
  sanitizeModelName,
  sanitizeWindowsLoopbackUrl,
  type WindowsAgentNode,
  type WindowsAgentTask,
  type WindowsLlmBackendId,
  type WindowsPlannerSource,
} from '../src/engine/windows_local_agent';

const execFileAsync = promisify(execFile);

export interface WindowsAgentState {
  nodes: WindowsAgentNode[];
  tasks: WindowsAgentTask[];
  updatedAt: string;
}

export interface HostTelemetrySnapshot {
  hostname: string;
  platform: string;
  arch: string;
  release: string;
  cpuModel: string;
  cpuCount: number;
  ramTotalGb: number;
  ramUsedGb: number;
  ramFreeGb: number;
  ramUsagePct: number;
  uptimeSec: number;
  loadAvg1m: number;
}

const NODE_ONLINE_TTL_MS = 25_000;
const MAX_TASKS_KEPT = 60;

export function getWindowsAgentStatePath(workspaceRoot: string): string {
  return path.join(workspaceRoot, '.omni', 'windows-agent', 'state.json');
}

export function loadWindowsAgentState(workspaceRoot: string): WindowsAgentState {
  const filePath = getWindowsAgentStatePath(workspaceRoot);
  try {
    if (fs.existsSync(filePath)) {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Partial<WindowsAgentState>;
      return {
        nodes: Array.isArray(parsed.nodes) ? parsed.nodes.slice(0, 20) : [],
        tasks: Array.isArray(parsed.tasks) ? parsed.tasks.slice(0, MAX_TASKS_KEPT) : [],
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
      };
    }
  } catch {
    // Fallback to clean state if JSON corrupted
  }
  return {
    nodes: [],
    tasks: [],
    updatedAt: new Date().toISOString(),
  };
}

export function saveWindowsAgentState(workspaceRoot: string, state: WindowsAgentState): void {
  const filePath = getWindowsAgentStatePath(workspaceRoot);
  state.updatedAt = new Date().toISOString();
  state.tasks = state.tasks.slice(0, MAX_TASKS_KEPT);
  state.nodes = state.nodes.slice(0, 20);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(state, null, 2), 'utf8');
}

export function isWindowsNodeOnline(node: WindowsAgentNode, nowMs = Date.now()): boolean {
  const seen = Date.parse(node.lastSeenAt || '');
  return Number.isFinite(seen) && nowMs - seen <= NODE_ONLINE_TTL_MS;
}

export function getHostTelemetrySnapshot(): HostTelemetrySnapshot {
  const total = os.totalmem();
  const free = os.freemem();
  const used = Math.max(0, total - free);
  const cpus = os.cpus();
  const toGb = (bytes: number) => Math.round((bytes / 1024 ** 3) * 100) / 100;
  return {
    hostname: os.hostname(),
    platform: `${os.platform()} ${os.release()}`,
    arch: os.arch(),
    release: os.release(),
    cpuModel: cpus[0]?.model?.trim() || 'CPU',
    cpuCount: cpus.length || 1,
    ramTotalGb: toGb(total),
    ramUsedGb: toGb(used),
    ramFreeGb: toGb(free),
    ramUsagePct: total > 0 ? Math.min(100, Math.round((used / total) * 100)) : 0,
    uptimeSec: Math.round(os.uptime()),
    loadAvg1m: Math.round((os.loadavg()[0] || 0) * 100) / 100,
  };
}

export function upsertWindowsAgentNode(
  state: WindowsAgentState,
  payload: Record<string, unknown>,
): WindowsAgentNode {
  const rawId = String(payload.nodeId || payload.hostname || 'win-node')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '-')
    .slice(0, 64);
  const id = rawId || `win-${crypto.randomBytes(3).toString('hex')}`;
  const llmUrlRaw = typeof payload.llmBaseUrl === 'string' && payload.llmBaseUrl.trim()
    ? payload.llmBaseUrl.trim()
    : 'http://127.0.0.1:11434';
  let safeLlmUrl = 'http://127.0.0.1:11434';
  try {
    safeLlmUrl = sanitizeWindowsLoopbackUrl(llmUrlRaw);
  } catch {
    safeLlmUrl = 'http://127.0.0.1:11434';
  }
  const node: WindowsAgentNode = {
    id,
    deviceName: String(payload.deviceName || payload.hostname || id).trim().slice(0, 64),
    hostname: String(payload.hostname || id).trim().slice(0, 64),
    osVersion: String(payload.osVersion || 'Windows').trim().slice(0, 96),
    platform: String(payload.platform || 'win32').trim().slice(0, 24),
    cpuCount: Math.max(1, Number(payload.cpuCount) || 1),
    ramTotalGb: Math.max(0, Number(payload.ramTotalGb) || 0),
    ramFreeGb: Math.max(0, Number(payload.ramFreeGb) || 0),
    diskSummary: typeof payload.diskSummary === 'string' ? payload.diskSummary.slice(0, 240) : undefined,
    llmBaseUrl: safeLlmUrl,
    llmFormat: payload.llmFormat === 'openai' ? 'openai' : 'ollama',
    model: sanitizeModelName(String(payload.model || 'qwen2.5-coder:7b')),
    llmOnline: Boolean(payload.llmOnline),
    lastSeenAt: new Date().toISOString(),
  };

  const idx = state.nodes.findIndex((n) => n.id === id);
  if (idx >= 0) {
    state.nodes[idx] = node;
  } else {
    state.nodes.unshift(node);
  }
  return node;
}

export async function planWithLocalLlmIfReachable(params: {
  prompt: string;
  backendId?: WindowsLlmBackendId;
  model?: string;
  llmBaseUrl?: string;
  llmFormat?: 'ollama' | 'openai';
  timeoutMs?: number;
}): Promise<{
  action: string;
  command: string;
  reason: string;
  claimedRisk: string;
  plannerSource: WindowsPlannerSource;
  modelUsed?: string;
}> {
  const preset = getWindowsBackendPreset(params.backendId);
  const llmBase = sanitizeWindowsLoopbackUrl(params.llmBaseUrl || preset.baseUrl);
  const effectiveFormat = params.llmFormat === 'openai' || params.llmFormat === 'ollama' ? params.llmFormat : preset.format;
  const model = sanitizeModelName(params.model || preset.defaultModel);
  const timeoutMs = Math.min(8000, Math.max(800, params.timeoutMs || 2500));

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const sysPrompt = buildLocalWindowsSystemPrompt({ osHint: 'Windows 11 PowerShell 7' });
    let rawText = '';

    try {
      if (effectiveFormat === 'ollama') {
        const resp = await fetch(`${llmBase}/api/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model,
            stream: false,
            messages: [
              { role: 'system', content: sysPrompt },
              { role: 'user', content: params.prompt },
            ],
          }),
          signal: controller.signal,
        });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const data = (await resp.json()) as { message?: { content?: string } };
        rawText = String(data.message?.content || '');
      } else {
        const resp = await fetch(`${llmBase}/v1/chat/completions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model,
            temperature: 0.1,
            messages: [
              { role: 'system', content: sysPrompt },
              { role: 'user', content: params.prompt },
            ],
          }),
          signal: controller.signal,
        });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const data = (await resp.json()) as { choices?: Array<{ message?: { content?: string } }> };
        rawText = String(data.choices?.[0]?.message?.content || '');
      }
    } finally {
      clearTimeout(timer);
    }

    if (rawText.trim()) {
      const proposal = parseLocalWindowsModelAction(rawText);
      return {
        action: proposal.action,
        command: proposal.command,
        reason: proposal.reason,
        claimedRisk: proposal.claimedRisk,
        plannerSource: 'local_llm',
        modelUsed: `${preset.id}:${model}`,
      };
    }
  } catch {
    // Loopback LLM is offline or returned non-JSON; fall back cleanly to deterministic planner
  }

  const fallback = planDeterministicWindowsAction(params.prompt);
  return {
    action: fallback.action,
    command: fallback.command,
    reason: fallback.reason,
    claimedRisk: fallback.risk,
    plannerSource: 'deterministic_planner',
  };
}

export async function executeHostSafeInspection(
  workspaceRoot: string,
  command: string,
): Promise<{ stdout: string; stderr: string; exitCode: number; durationMs: number }> {
  const started = Date.now();
  const cmd = command.trim();
  const lower = cmd.toLowerCase();
  const tag = '[Хост-телеметрия (на Win-ПК выполнится нативный PowerShell)]';

  try {
    if (lower.startsWith('get-process')) {
      const { stdout } = await execFileAsync('ps', ['-eo', 'pid,pcpu,pmem,comm', '--sort=-pmem'], { timeout: 3000 });
      const lines = stdout.trim().split('\n').slice(0, 10).join('\n');
      return { stdout: `${tag}\n${lines}`, stderr: '', exitCode: 0, durationMs: Date.now() - started };
    }
    if (lower.startsWith('get-volume') || lower.startsWith('get-disk')) {
      const { stdout } = await execFileAsync('df', ['-h', '--total'], { timeout: 3000 });
      const lines = stdout.trim().split('\n').slice(0, 10).join('\n');
      return { stdout: `${tag}\n${lines}`, stderr: '', exitCode: 0, durationMs: Date.now() - started };
    }
    if (lower.startsWith('get-netipaddress') || lower.startsWith('get-netadapter') || lower.startsWith('ipconfig')) {
      const nets = os.networkInterfaces();
      const rows: string[] = [];
      for (const [name, list] of Object.entries(nets)) {
        for (const info of list || []) {
          if (info.family === 'IPv4' || String(info.family) === '4') {
            rows.push(`${name.padEnd(16)} ${info.address.padEnd(16)} ${info.internal ? 'loopback' : 'network'}`);
          }
        }
      }
      return {
        stdout: `${tag}\nINTERFACE        IPV4             SCOPE\n${rows.join('\n') || 'Нет активных IPv4-интерфейсов'}`,
        stderr: '',
        exitCode: 0,
        durationMs: Date.now() - started,
      };
    }
    if (
      lower.startsWith('get-ciminstance') ||
      lower.startsWith('get-computerinfo') ||
      lower.startsWith('systeminfo')
    ) {
      const snap = getHostTelemetrySnapshot();
      const mins = Math.floor(snap.uptimeSec / 60);
      const hrs = Math.floor(mins / 60);
      return {
        stdout: [
          tag,
          `Hostname   : ${snap.hostname}`,
          `OS         : ${snap.platform} (${snap.arch})`,
          `CPU        : ${snap.cpuModel} × ${snap.cpuCount}`,
          `RAM        : ${snap.ramUsedGb} / ${snap.ramTotalGb} GB (${snap.ramUsagePct}%) — свободно ${snap.ramFreeGb} GB`,
          `Load Avg   : ${snap.loadAvg1m} (1m)`,
          `Uptime     : ${hrs} ч ${mins % 60} мин`,
        ].join('\n'),
        stderr: '',
        exitCode: 0,
        durationMs: Date.now() - started,
      };
    }
    if (lower.startsWith('get-childitem')) {
      const entries = fs.readdirSync(workspaceRoot, { withFileTypes: true }).slice(0, 16);
      const rows = entries.map((e) => {
        if (e.isDirectory()) return `[DIR ]  ${e.name}/`;
        let size = 0;
        try {
          size = fs.statSync(path.join(workspaceRoot, e.name)).size;
        } catch {
          size = 0;
        }
        return `[FILE]  ${e.name.padEnd(28)} ${size} B`;
      });
      return {
        stdout: `${tag}\n${rows.join('\n')}`,
        stderr: '',
        exitCode: 0,
        durationMs: Date.now() - started,
      };
    }
    if (lower.startsWith('git status')) {
      try {
        const { stdout, stderr } = await execFileAsync('git', ['status', '--short'], {
          cwd: workspaceRoot,
          timeout: 3000,
        });
        const text = (stdout || stderr || '').trim() || 'Рабочее дерево чистое (нет незафиксированных изменений).';
        return { stdout: `${tag}\n${text}`, stderr: '', exitCode: 0, durationMs: Date.now() - started };
      } catch {
        return {
          stdout: `${tag}\nGit-репозиторий не инициализирован в рабочей папке.`,
          stderr: '',
          exitCode: 0,
          durationMs: Date.now() - started,
        };
      }
    }
    if (lower.startsWith('get-service')) {
      const { stdout } = await execFileAsync('ps', ['-eo', 'pid,comm', '--sort=comm'], { timeout: 3000 });
      const lines = stdout.trim().split('\n').slice(0, 14).join('\n');
      return {
        stdout: `${tag}\nАктивные процессы/сервисы хоста:\n${lines}`,
        stderr: '',
        exitCode: 0,
        durationMs: Date.now() - started,
      };
    }
    if (lower.startsWith('get-date')) {
      return {
        stdout: `${tag}\n${new Date().toString()}`,
        stderr: '',
        exitCode: 0,
        durationMs: Date.now() - started,
      };
    }
    if (lower.startsWith('whoami') || lower.startsWith('hostname')) {
      return {
        stdout: `${tag}\nuser=${os.userInfo().username} · host=${os.hostname()}`,
        stderr: '',
        exitCode: 0,
        durationMs: Date.now() - started,
      };
    }
    if (lower.startsWith('get-clipboard')) {
      return {
        stdout: `${tag}\nБуфер обмена доступен напрямую только на подключённом Windows-ПК (через omni-windows-local-agent.ps1 -Connect).`,
        stderr: '',
        exitCode: 0,
        durationMs: Date.now() - started,
      };
    }

    return {
      stdout: `${tag}\nКоманда '${cmd}' признана безопасной (ALLOW), но её нативное выполнение доступно на подключённом Windows-ПК.`,
      stderr: '',
      exitCode: 0,
      durationMs: Date.now() - started,
    };
  } catch (err) {
    return {
      stdout: '',
      stderr: (err as Error).message,
      exitCode: 1,
      durationMs: Date.now() - started,
    };
  }
}

export async function dispatchWindowsAgentTask(params: {
  workspaceRoot: string;
  state: WindowsAgentState;
  prompt: string;
  backendId?: WindowsLlmBackendId;
  model?: string;
  llmBaseUrl?: string;
  llmFormat?: 'ollama' | 'openai';
  nodeId?: string;
  timeoutMs?: number;
}): Promise<WindowsAgentTask> {
  const prompt = String(params.prompt || '').trim().slice(0, 600);
  if (!prompt) {
    throw new Error('Введите задачу для Windows-агента.');
  }
  const planned = await planWithLocalLlmIfReachable({
    prompt,
    backendId: params.backendId,
    model: params.model,
    llmBaseUrl: params.llmBaseUrl,
    llmFormat: params.llmFormat,
    timeoutMs: params.timeoutMs,
  });

  const classification =
    planned.action === 'reply' && !planned.command
      ? {
          command: '',
          verdict: 'allow' as const,
          risk: 'low' as const,
          matchedRule: 'text_reply_only',
          reason: 'Текстовый ответ без запуска команды.',
          readOnly: true,
        }
      : classifyWindowsCommand(planned.command);

  const claimedLow = ['low', 'safe', ''].includes(String(planned.claimedRisk || '').toLowerCase());
  const overriddenByGuard = claimedLow && classification.verdict !== 'allow';
  const onlineNode =
    (params.nodeId ? params.state.nodes.find((n) => n.id === params.nodeId && isWindowsNodeOnline(n)) : undefined) ||
    params.state.nodes.find((n) => isWindowsNodeOnline(n));

  const now = new Date().toISOString();
  const task: WindowsAgentTask = {
    id: `wtask-${crypto.randomBytes(3).toString('hex')}`,
    prompt,
    action: planned.action,
    command: planned.command,
    reason: planned.reason,
    verdict: classification.verdict,
    risk: classification.risk,
    matchedRule: classification.matchedRule,
    claimedRisk: planned.claimedRisk,
    overriddenByGuard,
    plannerSource: planned.plannerSource,
    modelUsed: planned.modelUsed,
    targetMode: onlineNode ? 'remote_windows_node' : classification.verdict === 'deny' ? 'guard_only' : 'host_runtime',
    targetNodeId: onlineNode?.id,
    targetNodeName: onlineNode?.deviceName,
    status: 'queued',
    createdAt: now,
    updatedAt: now,
  };

  if (classification.verdict === 'deny') {
    task.status = 'blocked';
    task.stderr = `БЛОКИРОВКА DCG (${classification.matchedRule}): ${classification.reason}`;
    task.exitCode = 126;
    task.durationMs = 0;
    task.completedAt = now;
  } else if (classification.verdict === 'ask_hitl') {
    task.status = 'hitl_pending';
  } else if (onlineNode) {
    task.status = 'queued';
  } else if (planned.action === 'reply' && !planned.command) {
    task.status = 'completed';
    task.stdout = planned.reason;
    task.exitCode = 0;
    task.durationMs = 0;
    task.completedAt = now;
  } else {
    const execRes = await executeHostSafeInspection(params.workspaceRoot, planned.command);
    task.status = execRes.exitCode === 0 ? 'completed' : 'error';
    task.stdout = execRes.stdout;
    task.stderr = execRes.stderr;
    task.exitCode = execRes.exitCode;
    task.durationMs = execRes.durationMs;
    task.completedAt = new Date().toISOString();
    task.updatedAt = task.completedAt;
  }

  params.state.tasks.unshift(task);
  saveWindowsAgentState(params.workspaceRoot, params.state);
  return task;
}

export async function decideWindowsAgentTask(params: {
  workspaceRoot: string;
  state: WindowsAgentState;
  taskId: string;
  decision: 'approve' | 'reject';
}): Promise<WindowsAgentTask> {
  const task = params.state.tasks.find((t) => t.id === params.taskId);
  if (!task) throw new Error(`Задача ${params.taskId} не найдена.`);
  if (task.verdict === 'deny') {
    throw new Error('Команды со статусом DENY нельзя одобрить — сработала жёсткая защита DCG.');
  }
  if (task.status !== 'hitl_pending') {
    throw new Error(`Задача ${task.id} уже имеет статус ${task.status}.`);
  }

  const now = new Date().toISOString();
  if (params.decision === 'reject') {
    task.status = 'rejected';
    task.stderr = 'Отклонено пользователем (HITL).';
    task.updatedAt = now;
    task.completedAt = now;
    saveWindowsAgentState(params.workspaceRoot, params.state);
    return task;
  }

  const onlineNode =
    (task.targetNodeId ? params.state.nodes.find((n) => n.id === task.targetNodeId && isWindowsNodeOnline(n)) : undefined) ||
    params.state.nodes.find((n) => isWindowsNodeOnline(n));

  if (onlineNode) {
    task.targetMode = 'remote_windows_node';
    task.targetNodeId = onlineNode.id;
    task.targetNodeName = onlineNode.deviceName;
    task.hitlApproved = true;
    task.status = 'queued';
    task.stdout = `Одобрено HITL — передано в очередь Windows-ПК «${onlineNode.deviceName}».`;
    task.updatedAt = now;
  } else {
    task.status = 'completed';
    task.targetMode = 'guard_only';
    task.stdout = [
      `[Одобрено HITL] Команда проверена и готова к запуску на вашем Windows-ПК:`,
      `> ${task.command}`,
      ``,
      `Сейчас ни один внешний Windows-узел не подключён. Запустите:`,
      `powershell -File .\\omni-windows-local-agent.ps1 -Connect`,
    ].join('\n');
    task.exitCode = 0;
    task.durationMs = 1;
    task.updatedAt = now;
    task.completedAt = now;
  }

  saveWindowsAgentState(params.workspaceRoot, params.state);
  return task;
}

export function pollNextWindowsTask(
  workspaceRoot: string,
  state: WindowsAgentState,
  nodeId: string,
): WindowsAgentTask | null {
  const next = [...state.tasks]
    .reverse()
    .find((t) => t.status === 'queued' && (!t.targetNodeId || t.targetNodeId === nodeId));
  if (!next) return null;
  next.status = 'running';
  next.targetNodeId = nodeId;
  next.updatedAt = new Date().toISOString();
  saveWindowsAgentState(workspaceRoot, state);
  return next;
}

export function completeWindowsTask(
  workspaceRoot: string,
  state: WindowsAgentState,
  payload: {
    taskId: string;
    nodeId?: string;
    stdout?: string;
    stderr?: string;
    exitCode?: number;
    durationMs?: number;
  },
): WindowsAgentTask {
  const task = state.tasks.find((t) => t.id === payload.taskId);
  if (!task) throw new Error(`Задача ${payload.taskId} не найдена.`);
  const exitCode = Number.isFinite(Number(payload.exitCode)) ? Number(payload.exitCode) : 0;
  task.stdout = String(payload.stdout || '').slice(0, 12000);
  task.stderr = String(payload.stderr || '').slice(0, 4000);
  task.exitCode = exitCode;
  task.durationMs = Math.max(0, Number(payload.durationMs) || 0);
  task.status = exitCode === 0 ? 'completed' : 'error';
  task.completedAt = new Date().toISOString();
  task.updatedAt = task.completedAt;
  if (payload.nodeId) task.targetNodeId = payload.nodeId;
  saveWindowsAgentState(workspaceRoot, state);
  return task;
}
