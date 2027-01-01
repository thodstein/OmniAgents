import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { blake3Hex } from './core_engine';
import {
  createDefaultPermissionRules,
  type SessionPermissionRule,
  type SubagentRole,
} from './agent_subagents';
import { renderQrSvg } from './qr_svg';

export { SLASH_COMMAND_CATALOG, type SlashCommandSpec } from './mobile_control_helpers';

export type MobilePersona = 'antigravity_mobile' | 'opencode_mobile';
export type RemoteCoderKind =
  | 'antigravity'
  | 'opencode'
  | 'claude_code'
  | 'cursor'
  | 'codex'
  | 'omnicoder';
export type RemoteDeviceRole = 'mobile_client' | 'desktop_client' | 'host_daemon';
export type ExecutionMode = 'plan' | 'agent' | 'auto' | 'ask';
export type ReasoningEffort = 'low' | 'medium' | 'high';
export type PermissionPolicy = 'ask_hitl' | 'auto_read' | 'read_only';
export type ExecutionBackend = 'auto' | 'host_daemon' | 'custom_provider' | 'gemini_api' | 'local_pipeline';

export interface SessionToolCallTrace {
  id: string;
  tool: string;
  args: string;
  status: 'ok' | 'error' | 'blocked';
  durationMs: number;
  output: string;
  files?: string[];
}

export interface SessionContextFile {
  path: string;
  bytes: number;
  lines: number;
  addedAt: string;
}

export interface SessionTodoItem {
  id: string;
  title: string;
  status: 'pending' | 'in_progress' | 'done' | 'failed';
  detail?: string;
  durationMs?: number;
}

export interface SessionFileBackup {
  path: string;
  originalContent: string;
}

export interface SessionCheckpoint {
  id: string;
  label: string;
  createdAt: string;
  messageCount: number;
  todoCount: number;
  merkleHash: string;
  messagesSnapshot: RemoteAgentMessage[];
  todosSnapshot: SessionTodoItem[];
  fileBackups?: SessionFileBackup[];
}

export interface SessionDiffProposal {
  id: string;
  filePath: string;
  title: string;
  status: 'pending' | 'applied' | 'rejected';
  createdAt: string;
  originalContent: string;
  proposedContent: string;
  unifiedDiff: string;
  addedLines: number;
  removedLines: number;
  appliedAt?: string;
  backupCheckpointId?: string;
}

export interface PairingTicket {
  ticketId: string;
  pin: string; // 6-digit human-friendly PIN
  pairingToken: string; // 32-char URL-safe secret for QR auto-pair
  createdAt: string;
  expiresAt: string;
  claimsCount: number;
}

export interface PairedDevice {
  id: string;
  name: string;
  role: RemoteDeviceRole;
  persona: MobilePersona;
  userAgent: string;
  tokenHash: string;
  tokenPreview: string;
  pairedAt: string;
  lastSeenAt: string;
  online: boolean;
  hostPlatform?: string;
  attachedCoders?: RemoteCoderKind[];
}

export interface RemoteAgentMessage {
  id: string;
  role: 'user' | 'agent' | 'tool' | 'system';
  content: string;
  ts: string;
  coder: RemoteCoderKind;
  deviceName?: string;
  toolName?: string;
  durationMs?: number;
  proofBlake3?: string;
  toolCalls?: SessionToolCallTrace[];
  meta?: Record<string, unknown>;
}

export interface SessionRunMetrics {
  totalToolCalls: number;
  totalDurationMs: number;
  avgLatencyMs: number;
  tokensSavedEst: number;
  estimatedCostUsd: number;
}

export interface SessionSlashMacro {
  id: string;
  command: string;
  title: string;
  prompt: string;
  coder?: RemoteCoderKind;
}

export interface WorkspaceRecentFile {
  path: string;
  bytes: number;
  mtime: string;
  blake3Prefix: string;
}

export interface RemoteAgentSession {
  id: string;
  title: string;
  coder: RemoteCoderKind;
  persona: MobilePersona;
  status: 'idle' | 'running' | 'waiting_hitl' | 'online_external';
  model: string;
  workspaceDir: string;
  worktreeSlug?: string;
  worktreeBranch?: string;
  spendCapUsd?: number;
  subRouterEnabled?: boolean;
  acpSessionId?: string;
  daemonDeviceId?: string;
  executionBackend: ExecutionBackend;
  providerId?: string;
  lastBackendUsed?: string;
  forkedFromSessionId?: string;
  executionMode: ExecutionMode;
  reasoningEffort: ReasoningEffort;
  permissionPolicy: PermissionPolicy;
  customRules: string;
  contextFiles: SessionContextFile[];
  pinnedSkills: string[];
  pinnedMcps: string[];
  todos: SessionTodoItem[];
  checkpoints: SessionCheckpoint[];
  diffProposals: SessionDiffProposal[];
  contextUsedTokens: number;
  contextLimitTokens: number;
  totalRunsCount: number;
  metrics: SessionRunMetrics;
  promptQueue: string[];
  pinned?: boolean;
  archived?: boolean;
  autoAccept?: boolean;
  parentSessionId?: string;
  subagentRole?: SubagentRole;
  permissionRules: SessionPermissionRule[];
  undoStack?: RemoteAgentMessage[][];
  redoStack?: RemoteAgentMessage[][];
  createdAt: string;
  updatedAt: string;
  messages: RemoteAgentMessage[];
}

export interface RemoteBridgeState {
  version: number;
  hostId: string;
  localSessionToken: string;
  activeTicket: PairingTicket;
  devices: PairedDevice[];
  sessions: RemoteAgentSession[];
  savedMacros: SessionSlashMacro[];
}

export interface ClaimPairingInput {
  pin?: string;
  pairingToken?: string;
  deviceName: string;
  role?: RemoteDeviceRole;
  persona?: MobilePersona;
  userAgent?: string;
  hostPlatform?: string;
  attachedCoders?: RemoteCoderKind[];
}

export interface ClaimPairingResult {
  ok: boolean;
  error?: string;
  device?: PairedDevice;
  deviceToken?: string;
}

const DEFAULT_STORE_PATH = path.resolve(process.cwd(), '.omni', 'remote-bridge', 'state.json');

function randomPin(): string {
  return String(crypto.randomInt(100000, 999999));
}

function randomToken(bytes = 24): string {
  return crypto.randomBytes(bytes).toString('hex');
}

export function estimateTextTokens(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 3.6));
}

export function recomputeSessionContextTokens(session: RemoteAgentSession): number {
  let total = 900; // system instructions & tool schema baseline
  for (const m of session.messages) {
    total += estimateTextTokens(m.content) + 24;
    if (Array.isArray(m.toolCalls)) {
      for (const tc of m.toolCalls) {
        total += estimateTextTokens(tc.args) + estimateTextTokens(tc.output) + 32;
      }
    }
  }
  for (const f of session.contextFiles) {
    total += Math.ceil(f.bytes / 3.5);
  }
  total += estimateTextTokens(session.customRules || '');
  total += session.pinnedSkills.length * 420;
  total += session.pinnedMcps.length * 260;
  total += session.todos.length * 36;
  session.contextUsedTokens = total;
  return total;
}

const LEGACY_SKILL_ID_MAP: Record<string, string> = {
  'skill-arch-dag': 'arch-spec-to-contract',
  'skill-code-audit': 'security-redteam-audit',
  'skill-ts-refactor': 'ai-slop-cleanup-refactor',
  'skill-swarm-review': 'cross-model-reviewer',
};

const LEGACY_MCP_ID_MAP: Record<string, string> = {
  'mcp-git': 'omni-git-mcp',
  'mcp-fs': 'omni-fs-mcp',
  'mcp-shell': 'omni-guard-mcp',
  'mcp-ripgrep': 'omni-ast-mcp',
};

function migratePinnedIds(ids: unknown[], map: Record<string, string>): string[] {
  const out: string[] = [];
  for (const rawId of ids) {
    const id = String(rawId || '').trim();
    if (!id) continue;
    const mapped = map[id] ?? id;
    if (!out.includes(mapped)) out.push(mapped);
  }
  return out;
}

export function normalizeRemoteSession(raw: Partial<RemoteAgentSession>): RemoteAgentSession {
  const now = new Date().toISOString();
  const coder: RemoteCoderKind = raw.coder ?? 'antigravity';
  const rawMetrics = raw.metrics as Partial<SessionRunMetrics> | undefined;
  const session: RemoteAgentSession = {
    id: raw.id || `sess-${crypto.randomBytes(4).toString('hex')}`,
    title: raw.title || 'Агент-сессия',
    coder,
    persona: raw.persona ?? (coder === 'opencode' || coder === 'claude_code' ? 'opencode_mobile' : 'antigravity_mobile'),
    status: raw.status ?? 'idle',
    model: raw.model || 'gemini-3.1-pro',
    workspaceDir: raw.workspaceDir || process.cwd(),
    worktreeSlug: typeof raw.worktreeSlug === 'string' && raw.worktreeSlug.trim() ? raw.worktreeSlug.trim() : undefined,
    worktreeBranch: typeof raw.worktreeBranch === 'string' && raw.worktreeBranch.trim() ? raw.worktreeBranch.trim() : undefined,
    spendCapUsd: typeof raw.spendCapUsd === 'number' && Number.isFinite(raw.spendCapUsd) && raw.spendCapUsd > 0 ? raw.spendCapUsd : undefined,
    subRouterEnabled: typeof raw.subRouterEnabled === 'boolean' ? raw.subRouterEnabled : true,
    acpSessionId: typeof raw.acpSessionId === 'string' && raw.acpSessionId.trim() ? raw.acpSessionId.trim() : undefined,
    daemonDeviceId: raw.daemonDeviceId,
    executionBackend:
      raw.executionBackend === 'auto' ||
      raw.executionBackend === 'host_daemon' ||
      raw.executionBackend === 'custom_provider' ||
      raw.executionBackend === 'gemini_api' ||
      raw.executionBackend === 'local_pipeline'
        ? raw.executionBackend
        : 'auto',
    providerId: typeof raw.providerId === 'string' && raw.providerId.trim() ? raw.providerId.trim() : undefined,
    lastBackendUsed: typeof raw.lastBackendUsed === 'string' && raw.lastBackendUsed.trim() ? raw.lastBackendUsed.trim() : undefined,
    forkedFromSessionId: raw.forkedFromSessionId,
    executionMode:
      raw.executionMode === 'plan' ||
      raw.executionMode === 'agent' ||
      raw.executionMode === 'auto' ||
      raw.executionMode === 'ask'
        ? raw.executionMode
        : 'agent',
    reasoningEffort:
      raw.reasoningEffort === 'low' || raw.reasoningEffort === 'medium' || raw.reasoningEffort === 'high'
        ? raw.reasoningEffort
        : 'medium',
    permissionPolicy:
      raw.permissionPolicy === 'ask_hitl' ||
      raw.permissionPolicy === 'auto_read' ||
      raw.permissionPolicy === 'read_only'
        ? raw.permissionPolicy
        : 'ask_hitl',
    customRules: typeof raw.customRules === 'string' ? raw.customRules : '',
    contextFiles: Array.isArray(raw.contextFiles) ? raw.contextFiles : [],
    pinnedSkills: Array.isArray(raw.pinnedSkills) ? migratePinnedIds(raw.pinnedSkills, LEGACY_SKILL_ID_MAP) : [],
    pinnedMcps: Array.isArray(raw.pinnedMcps) ? migratePinnedIds(raw.pinnedMcps, LEGACY_MCP_ID_MAP) : [],
    todos: Array.isArray(raw.todos) ? raw.todos : [],
    checkpoints: Array.isArray(raw.checkpoints) ? raw.checkpoints : [],
    diffProposals: Array.isArray(raw.diffProposals) ? raw.diffProposals : [],
    contextUsedTokens: typeof raw.contextUsedTokens === 'number' ? raw.contextUsedTokens : 0,
    contextLimitTokens: typeof raw.contextLimitTokens === 'number' && raw.contextLimitTokens >= 16000 ? raw.contextLimitTokens : 200_000,
    totalRunsCount: typeof raw.totalRunsCount === 'number' ? raw.totalRunsCount : 0,
    metrics: {
      totalToolCalls: typeof rawMetrics?.totalToolCalls === 'number' ? rawMetrics.totalToolCalls : 0,
      totalDurationMs: typeof rawMetrics?.totalDurationMs === 'number' ? rawMetrics.totalDurationMs : 0,
      avgLatencyMs: typeof rawMetrics?.avgLatencyMs === 'number' ? rawMetrics.avgLatencyMs : 0,
      tokensSavedEst: typeof rawMetrics?.tokensSavedEst === 'number' ? rawMetrics.tokensSavedEst : 0,
      estimatedCostUsd: typeof rawMetrics?.estimatedCostUsd === 'number' ? rawMetrics.estimatedCostUsd : 0,
    },
    promptQueue: Array.isArray(raw.promptQueue) ? raw.promptQueue : [],
    pinned: Boolean(raw.pinned),
    archived: Boolean(raw.archived),
    autoAccept: Boolean(raw.autoAccept),
    parentSessionId: typeof raw.parentSessionId === 'string' && raw.parentSessionId.trim() ? raw.parentSessionId.trim() : undefined,
    subagentRole:
      raw.subagentRole === 'explore' ||
      raw.subagentRole === 'plan' ||
      raw.subagentRole === 'review' ||
      raw.subagentRole === 'test' ||
      raw.subagentRole === 'security'
        ? raw.subagentRole
        : undefined,
    permissionRules:
      Array.isArray(raw.permissionRules) && raw.permissionRules.length > 0
        ? raw.permissionRules
        : createDefaultPermissionRules(),
    undoStack: Array.isArray(raw.undoStack) ? raw.undoStack.slice(-12) : [],
    redoStack: Array.isArray(raw.redoStack) ? raw.redoStack.slice(-12) : [],
    createdAt: raw.createdAt || now,
    updatedAt: raw.updatedAt || now,
    messages: Array.isArray(raw.messages) ? raw.messages : [],
  };
  recomputeSessionContextTokens(session);
  return session;
}

export function buildDefaultSavedMacros(): SessionSlashMacro[] {
  return [
    {
      id: 'macro-sec-audit',
      command: '/audit-sec',
      title: 'Аудит безопасности и секретов',
      prompt: '/dag Провести аудит безопасности src, проверить PrivacyGate и BLAKE3',
    },
    {
      id: 'macro-arch-review',
      command: '/arch-review',
      title: 'Архитектурный ревью-план',
      prompt: 'Проанализируй архитектуру текущих @файлов и предложи пошаговый план улучшений без изменения диска',
    },
    {
      id: 'macro-ws-trace',
      command: '/ws-trace',
      title: 'Трассировка WebSocket-моста',
      prompt: '/rg /ws/remote',
    },
    {
      id: 'macro-diff-pkg',
      command: '/diff-pkg',
      title: 'Создать Diff для package.json',
      prompt: '/diff package.json',
    },
  ];
}

export function createPairingTicket(ttlMinutes = 30): PairingTicket {
  const now = Date.now();
  return {
    ticketId: `pair-${crypto.randomBytes(4).toString('hex')}`,
    pin: randomPin(),
    pairingToken: randomToken(16),
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + ttlMinutes * 60_000).toISOString(),
    claimsCount: 0,
  };
}

export function buildDefaultRemoteSessions(workspaceDir = process.cwd()): RemoteAgentSession[] {
  const now = new Date().toISOString();
  const baseSessions: Array<Partial<RemoteAgentSession>> = [
    {
      id: 'sess-antigravity-main',
      title: 'Antigravity Mobile · Архитектор и DAG',
      coder: 'antigravity',
      persona: 'antigravity_mobile',
      status: 'idle',
      model: 'gemini-3.1-pro / omni-orchestrator',
      workspaceDir,
      executionMode: 'agent',
      reasoningEffort: 'high',
      permissionPolicy: 'ask_hitl',
      pinnedSkills: ['arch-spec-to-contract', 'security-redteam-audit'],
      pinnedMcps: ['omni-git-mcp', 'omni-fs-mcp'],
      todos: [
        {
          id: 'todo-ag-1',
          title: 'Проиндексировать структуру репозитория и API-маршруты',
          status: 'done',
          detail: 'Проверены server.ts, src/App.tsx и движок оркестратора',
        },
        {
          id: 'todo-ag-2',
          title: 'Проверить безопасность секретов и политику PrivacyGate',
          status: 'pending',
          detail: 'Запустить /gitleaks или выполнить шаг агентом',
        },
      ],
      createdAt: now,
      updatedAt: now,
      messages: [
        {
          id: 'msg-init-ag',
          role: 'system',
          coder: 'antigravity',
          ts: now,
          content:
            'Сессия Antigravity подключена к ядру OmniAgents OS. Выберите режим (Plan / Agent / Auto / Ask), прикрепите @файлы или отправьте задачу (/dag, /diff, /compact, /research, /rg, /mcp run) — шаги, чекпоинты и диффы синхронизируются по WebSocket.',
        },
      ],
    },
    {
      id: 'sess-opencode-term',
      title: 'OpenCode Mobile · Терминал и Код',
      coder: 'opencode',
      persona: 'opencode_mobile',
      status: 'idle',
      model: 'deepseek-r1',
      workspaceDir,
      executionMode: 'agent',
      reasoningEffort: 'medium',
      permissionPolicy: 'ask_hitl',
      pinnedSkills: ['ai-slop-cleanup-refactor'],
      pinnedMcps: ['omni-guard-mcp', 'omni-ast-mcp'],
      todos: [
        {
          id: 'todo-oc-1',
          title: 'Найти критические узлы маршрутизации через /rg',
          status: 'pending',
        },
      ],
      createdAt: now,
      updatedAt: now,
      messages: [
        {
          id: 'msg-init-oc',
          role: 'system',
          coder: 'opencode',
          ts: now,
          content:
            'OpenCode готов: доступны /rg <запрос>, /fd <маска>, /bat <файл>, /diff <файл>, /mcp run <инструмент>, /compact, /gitleaks, /dag <цель> и прямой DCG-терминал (!команда).',
        },
      ],
    },
    {
      id: 'sess-claude-swarm',
      title: 'Claude Code Remote · Рой и Рефакторинг',
      coder: 'claude_code',
      persona: 'opencode_mobile',
      status: 'idle',
      model: 'claude-sonnet-4-6',
      workspaceDir,
      executionMode: 'plan',
      reasoningEffort: 'high',
      permissionPolicy: 'ask_hitl',
      pinnedSkills: ['cross-model-reviewer'],
      pinnedMcps: ['omni-git-mcp'],
      createdAt: now,
      updatedAt: now,
      messages: [
        {
          id: 'msg-init-cc',
          role: 'system',
          coder: 'claude_code',
          ts: now,
          content:
            'Удалённый слот Claude Code в режиме Plan. Можно сначала построить чек-лист изменений без правок на диске, затем переключиться в Agent/Auto или подключить внешний host-демон.',
        },
      ],
    },
    {
      id: 'sess-omnicoder-local',
      title: 'OmniCoder · Локальный Контур + Context',
      coder: 'omnicoder',
      persona: 'antigravity_mobile',
      status: 'idle',
      model: 'qwen3-coder-30b / local-rust',
      workspaceDir,
      executionMode: 'ask',
      reasoningEffort: 'medium',
      permissionPolicy: 'read_only',
      createdAt: now,
      updatedAt: now,
      messages: [
        {
          id: 'msg-init-omni',
          role: 'system',
          coder: 'omnicoder',
          ts: now,
          content:
            'Локальный OmniCoder привязан к репозиторию в безопасном режиме Ask (Только чтение). Прикрепляйте @файлы для точного разбора кода без правок.',
        },
      ],
    },
  ];
  return baseSessions.map((s) => normalizeRemoteSession(s));
}

export function createInitialRemoteBridgeState(workspaceDir = process.cwd()): RemoteBridgeState {
  const localToken = `omni_local_${randomToken(18)}`;
  const now = new Date().toISOString();
  return {
    version: 2,
    hostId: `omni-host-${crypto.randomBytes(3).toString('hex')}`,
    localSessionToken: localToken,
    activeTicket: createPairingTicket(60),
    devices: [
      {
        id: 'dev-local-host',
        name: 'Локальный Хост (OmniAgents Server)',
        role: 'desktop_client',
        persona: 'antigravity_mobile',
        userAgent: 'OmniAgents-OS-Runtime',
        tokenHash: blake3Hex(localToken),
        tokenPreview: `${localToken.slice(0, 12)}...`,
        pairedAt: now,
        lastSeenAt: now,
        online: true,
        hostPlatform: `${process.platform}/${process.arch}`,
        attachedCoders: ['antigravity', 'opencode', 'claude_code', 'omnicoder'],
      },
    ],
    sessions: buildDefaultRemoteSessions(workspaceDir),
    savedMacros: buildDefaultSavedMacros(),
  };
}

export function loadRemoteBridgeState(storePath = DEFAULT_STORE_PATH): RemoteBridgeState {
  try {
    if (fs.existsSync(storePath)) {
      const raw = JSON.parse(fs.readFileSync(storePath, 'utf-8')) as RemoteBridgeState;
      if (raw && raw.activeTicket && Array.isArray(raw.devices) && Array.isArray(raw.sessions)) {
        if (Date.parse(raw.activeTicket.expiresAt) < Date.now()) {
          raw.activeTicket = createPairingTicket(60);
        }
        raw.version = 3;
        if (raw.sessions.length === 0) {
          raw.sessions = buildDefaultRemoteSessions(process.cwd());
        } else {
          raw.sessions = raw.sessions.map((s) => normalizeRemoteSession(s));
        }
        if (!Array.isArray(raw.savedMacros) || raw.savedMacros.length === 0) {
          raw.savedMacros = buildDefaultSavedMacros();
        }
        return raw;
      }
    }
  } catch {
    // Fall back to fresh state if corrupted
  }
  const fresh = createInitialRemoteBridgeState(process.cwd());
  saveRemoteBridgeState(fresh, storePath);
  return fresh;
}

export function saveRemoteBridgeState(state: RemoteBridgeState, storePath = DEFAULT_STORE_PATH): void {
  try {
    fs.mkdirSync(path.dirname(storePath), { recursive: true });
    fs.writeFileSync(storePath, JSON.stringify(state, null, 2), 'utf-8');
  } catch {
    // Ignore readonly FS errors in test/sandbox mode
  }
}

export function claimPairingTicket(
  state: RemoteBridgeState,
  input: ClaimPairingInput,
): ClaimPairingResult {
  const ticket = state.activeTicket;
  if (!ticket) {
    return { ok: false, error: 'Активный тикет сопряжения не найден' };
  }
  if (Date.parse(ticket.expiresAt) < Date.now()) {
    return { ok: false, error: 'Срок действия PIN/QR-тикета истёк — сгенерируйте новый' };
  }
  const cleanPin = (input.pin || '').replace(/\s+/g, '').trim();
  const cleanToken = (input.pairingToken || '').trim();
  const pinOk = cleanPin.length > 0 && cleanPin === ticket.pin;
  const tokenOk = cleanToken.length > 0 && cleanToken === ticket.pairingToken;
  if (!pinOk && !tokenOk) {
    return { ok: false, error: 'Неверный 6-значный PIN или токен сопряжения' };
  }

  const now = new Date().toISOString();
  const deviceToken = `omni_dev_${randomToken(20)}`;
  const device: PairedDevice = {
    id: `dev-${crypto.randomBytes(4).toString('hex')}`,
    name: (input.deviceName || 'Мобильный клиент').trim().slice(0, 60),
    role: input.role ?? 'mobile_client',
    persona: input.persona ?? 'antigravity_mobile',
    userAgent: (input.userAgent || 'unknown').slice(0, 140),
    tokenHash: blake3Hex(deviceToken),
    tokenPreview: `${deviceToken.slice(0, 12)}...`,
    pairedAt: now,
    lastSeenAt: now,
    online: true,
    hostPlatform: input.hostPlatform,
    attachedCoders: input.attachedCoders,
  };

  ticket.claimsCount += 1;
  state.devices.unshift(device);
  if (state.devices.length > 30) {
    state.devices = state.devices.slice(0, 30);
  }
  return { ok: true, device, deviceToken };
}

export function verifyDeviceToken(state: RemoteBridgeState, token: string): PairedDevice | null {
  if (!token || typeof token !== 'string') return null;
  const trimmed = token.trim();
  if (!trimmed) return null;
  if (trimmed === state.localSessionToken) {
    return state.devices.find((d) => d.id === 'dev-local-host') ?? state.devices[0] ?? null;
  }
  const hash = blake3Hex(trimmed);
  return state.devices.find((d) => d.tokenHash === hash) ?? null;
}

export function revokePairedDevice(state: RemoteBridgeState, deviceId: string): boolean {
  if (deviceId === 'dev-local-host') return false;
  const before = state.devices.length;
  state.devices = state.devices.filter((d) => d.id !== deviceId);
  return state.devices.length < before;
}

export function createRemoteSession(
  state: RemoteBridgeState,
  input: {
    title?: string;
    coder: RemoteCoderKind;
    persona?: MobilePersona;
    model?: string;
    workspaceDir?: string;
    daemonDeviceId?: string;
    executionMode?: ExecutionMode;
    reasoningEffort?: ReasoningEffort;
    permissionPolicy?: PermissionPolicy;
    parentSessionId?: string;
    subagentRole?: SubagentRole;
    pinned?: boolean;
    autoAccept?: boolean;
  },
): RemoteAgentSession {
  const now = new Date().toISOString();
  const labelMap: Record<RemoteCoderKind, string> = {
    antigravity: 'Antigravity Mobile',
    opencode: 'OpenCode Mobile',
    claude_code: 'Claude Code Remote',
    cursor: 'Cursor Remote',
    codex: 'Codex CLI Remote',
    omnicoder: 'OmniCoder Local',
  };
  const session = normalizeRemoteSession({
    id: `sess-${crypto.randomBytes(4).toString('hex')}`,
    title: input.title?.trim() || `${labelMap[input.coder]} · ${new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}`,
    coder: input.coder,
    persona: input.persona ?? (input.coder === 'opencode' || input.coder === 'claude_code' ? 'opencode_mobile' : 'antigravity_mobile'),
    status: input.daemonDeviceId ? 'online_external' : 'idle',
    model: input.model || (input.coder === 'antigravity' ? 'gemini-3.1-pro' : input.coder === 'opencode' ? 'deepseek-r1' : 'claude-sonnet-4'),
    workspaceDir: input.workspaceDir || process.cwd(),
    daemonDeviceId: input.daemonDeviceId,
    executionMode: input.executionMode ?? 'agent',
    reasoningEffort: input.reasoningEffort ?? 'medium',
    permissionPolicy: input.permissionPolicy ?? 'ask_hitl',
    parentSessionId: input.parentSessionId,
    subagentRole: input.subagentRole,
    pinned: Boolean(input.pinned),
    autoAccept: Boolean(input.autoAccept),
    createdAt: now,
    updatedAt: now,
    messages: [
      {
        id: `msg-${crypto.randomBytes(4).toString('hex')}`,
        role: 'system',
        coder: input.coder,
        ts: now,
        content: `Создана новая сессия ${labelMap[input.coder]} (${input.daemonDeviceId ? 'внешний CLI-демон подключён' : 'прямой серверный движок OmniAgents'}).`,
      },
    ],
  });
  state.sessions.unshift(session);
  if (state.sessions.length > 24) {
    state.sessions = state.sessions.slice(0, 24);
  }
  return session;
}

export function appendRemoteSessionMessage(
  state: RemoteBridgeState,
  sessionId: string,
  msg: Omit<RemoteAgentMessage, 'id' | 'ts'>,
): RemoteAgentMessage | null {
  const session = state.sessions.find((s) => s.id === sessionId);
  if (!session) return null;
  const fullMsg: RemoteAgentMessage = {
    ...msg,
    id: `msg-${crypto.randomBytes(4).toString('hex')}`,
    ts: new Date().toISOString(),
  };
  session.messages.push(fullMsg);
  if (session.messages.length > 90) {
    session.messages = session.messages.slice(-90);
  }
  session.updatedAt = fullMsg.ts;
  recomputeSessionContextTokens(session);
  return fullMsg;
}

export function updateRemoteSession(
  state: RemoteBridgeState,
  sessionId: string,
  patch: {
    title?: string;
    coder?: RemoteCoderKind;
    persona?: MobilePersona;
    model?: string;
    workspaceDir?: string;
    daemonDeviceId?: string | null;
    executionBackend?: ExecutionBackend;
    providerId?: string | null;
    lastBackendUsed?: string;
    status?: RemoteAgentSession['status'];
    executionMode?: ExecutionMode;
    reasoningEffort?: ReasoningEffort;
    permissionPolicy?: PermissionPolicy;
    customRules?: string;
    pinnedSkills?: string[];
    pinnedMcps?: string[];
    worktreeSlug?: string | null;
    worktreeBranch?: string | null;
    spendCapUsd?: number;
    subRouterEnabled?: boolean;
    pinned?: boolean;
    archived?: boolean;
    autoAccept?: boolean;
    permissionRules?: SessionPermissionRule[];
  },
): RemoteAgentSession | null {
  const session = state.sessions.find((s) => s.id === sessionId);
  if (!session) return null;
  if (typeof patch.title === 'string' && patch.title.trim()) {
    session.title = patch.title.trim().slice(0, 80);
  }
  if (patch.coder) {
    session.coder = patch.coder;
  }
  if (patch.persona) {
    session.persona = patch.persona;
  }
  if (typeof patch.model === 'string' && patch.model.trim()) {
    session.model = patch.model.trim().slice(0, 80);
  }
  if (typeof patch.workspaceDir === 'string' && patch.workspaceDir.trim()) {
    session.workspaceDir = patch.workspaceDir.trim().slice(0, 300);
  }
  if (patch.daemonDeviceId === null) {
    session.daemonDeviceId = undefined;
  } else if (typeof patch.daemonDeviceId === 'string' && patch.daemonDeviceId.trim()) {
    session.daemonDeviceId = patch.daemonDeviceId.trim();
  }
  if (patch.executionBackend) {
    session.executionBackend = patch.executionBackend;
  }
  if (patch.providerId === null) {
    session.providerId = undefined;
  } else if (typeof patch.providerId === 'string' && patch.providerId.trim()) {
    session.providerId = patch.providerId.trim();
  }
  if (typeof patch.lastBackendUsed === 'string' && patch.lastBackendUsed.trim()) {
    session.lastBackendUsed = patch.lastBackendUsed.trim().slice(0, 120);
  }
  if (patch.status) {
    session.status = patch.status;
  }
  if (patch.executionMode) {
    session.executionMode = patch.executionMode;
  }
  if (patch.reasoningEffort) {
    session.reasoningEffort = patch.reasoningEffort;
  }
  if (patch.permissionPolicy) {
    session.permissionPolicy = patch.permissionPolicy;
  }
  if (typeof patch.customRules === 'string') {
    session.customRules = patch.customRules.slice(0, 4000);
  }
  if (Array.isArray(patch.pinnedSkills)) {
    session.pinnedSkills = Array.from(new Set(patch.pinnedSkills.filter((x) => typeof x === 'string' && x.trim()))).slice(0, 20);
  }
  if (Array.isArray(patch.pinnedMcps)) {
    session.pinnedMcps = Array.from(new Set(patch.pinnedMcps.filter((x) => typeof x === 'string' && x.trim()))).slice(0, 20);
  }
  if (patch.worktreeSlug === null) {
    session.worktreeSlug = undefined;
  } else if (typeof patch.worktreeSlug === 'string' && patch.worktreeSlug.trim()) {
    session.worktreeSlug = patch.worktreeSlug.trim().slice(0, 80);
  }
  if (patch.worktreeBranch === null) {
    session.worktreeBranch = undefined;
  } else if (typeof patch.worktreeBranch === 'string' && patch.worktreeBranch.trim()) {
    session.worktreeBranch = patch.worktreeBranch.trim().slice(0, 120);
  }
  if (typeof patch.spendCapUsd === 'number' && Number.isFinite(patch.spendCapUsd)) {
    session.spendCapUsd = Math.max(0, patch.spendCapUsd);
  }
  if (typeof patch.subRouterEnabled === 'boolean') {
    session.subRouterEnabled = patch.subRouterEnabled;
  }
  if (typeof patch.pinned === 'boolean') {
    session.pinned = patch.pinned;
  }
  if (typeof patch.archived === 'boolean') {
    session.archived = patch.archived;
  }
  if (typeof patch.autoAccept === 'boolean') {
    session.autoAccept = patch.autoAccept;
  }
  if (Array.isArray(patch.permissionRules)) {
    session.permissionRules = patch.permissionRules.slice(0, 40);
  }
  session.updatedAt = new Date().toISOString();
  recomputeSessionContextTokens(session);
  return session;
}

export function forkRemoteSession(
  state: RemoteBridgeState,
  sourceSessionId: string,
  opts?: { title?: string; coder?: RemoteCoderKind; model?: string },
): RemoteAgentSession | null {
  const src = state.sessions.find((s) => s.id === sourceSessionId);
  if (!src) return null;
  const now = new Date().toISOString();
  const nextCoder = opts?.coder ?? src.coder;
  const cloned = normalizeRemoteSession({
    id: `sess-${crypto.randomBytes(4).toString('hex')}`,
    title: (opts?.title?.trim() || `${src.title.slice(0, 46)} · ветка`).slice(0, 80),
    coder: nextCoder,
    persona: src.persona,
    status: 'idle',
    model: opts?.model?.trim() || src.model,
    workspaceDir: src.workspaceDir,
    forkedFromSessionId: src.id,
    executionMode: src.executionMode,
    reasoningEffort: src.reasoningEffort,
    permissionPolicy: src.permissionPolicy,
    customRules: src.customRules,
    contextFiles: JSON.parse(JSON.stringify(src.contextFiles)),
    pinnedSkills: [...src.pinnedSkills],
    pinnedMcps: [...src.pinnedMcps],
    todos: JSON.parse(JSON.stringify(src.todos)),
    checkpoints: [],
    diffProposals: [],
    messages: [
      ...JSON.parse(JSON.stringify(src.messages.slice(-30))),
      {
        id: `msg-fork-${crypto.randomBytes(4).toString('hex')}`,
        role: 'system',
        coder: nextCoder,
        ts: now,
        content: `Создана независимая ветка (Fork) от сессии «${src.title}». Перенесены @файлы (${src.contextFiles.length}), план (${src.todos.length}), правила и история.`,
      },
    ],
    createdAt: now,
    updatedAt: now,
  });
  state.sessions.unshift(cloned);
  if (state.sessions.length > 24) {
    state.sessions = state.sessions.slice(0, 24);
  }
  return cloned;
}

export function pushSessionUndoSnapshot(session: RemoteAgentSession): void {
  if (!Array.isArray(session.undoStack)) session.undoStack = [];
  const snap: RemoteAgentMessage[] = JSON.parse(JSON.stringify(session.messages));
  session.undoStack.push(snap);
  if (session.undoStack.length > 12) {
    session.undoStack = session.undoStack.slice(-12);
  }
  session.redoStack = [];
}

export function undoSessionTurn(
  state: RemoteBridgeState,
  sessionId: string,
): { ok: boolean; session?: RemoteAgentSession; restoredCount?: number; error?: string } {
  const session = state.sessions.find((s) => s.id === sessionId);
  if (!session) return { ok: false, error: 'Сессия не найдена.' };

  if (!Array.isArray(session.redoStack)) session.redoStack = [];
  if (Array.isArray(session.undoStack) && session.undoStack.length > 0) {
    const prev = session.undoStack.pop()!;
    session.redoStack.push(JSON.parse(JSON.stringify(session.messages)));
    if (session.redoStack.length > 12) session.redoStack = session.redoStack.slice(-12);
    session.messages = prev;
    session.updatedAt = new Date().toISOString();
    recomputeSessionContextTokens(session);
    return { ok: true, session, restoredCount: session.messages.length };
  }

  // Fallback: roll back the last user message and any replies after it
  let lastUserIdx = -1;
  for (let i = session.messages.length - 1; i >= 0; i--) {
    if (session.messages[i].role === 'user') {
      lastUserIdx = i;
      break;
    }
  }
  if (lastUserIdx <= 0) {
    return { ok: false, error: 'Нет предыдущих шагов для отмены (/undo).' };
  }
  session.redoStack.push(JSON.parse(JSON.stringify(session.messages)));
  session.messages = session.messages.slice(0, lastUserIdx);
  session.updatedAt = new Date().toISOString();
  recomputeSessionContextTokens(session);
  return { ok: true, session, restoredCount: session.messages.length };
}

export function redoSessionTurn(
  state: RemoteBridgeState,
  sessionId: string,
): { ok: boolean; session?: RemoteAgentSession; restoredCount?: number; error?: string } {
  const session = state.sessions.find((s) => s.id === sessionId);
  if (!session) return { ok: false, error: 'Сессия не найдена.' };
  if (!Array.isArray(session.redoStack) || session.redoStack.length === 0) {
    return { ok: false, error: 'Нет отменённых шагов для возврата (/redo).' };
  }
  if (!Array.isArray(session.undoStack)) session.undoStack = [];
  session.undoStack.push(JSON.parse(JSON.stringify(session.messages)));
  if (session.undoStack.length > 12) session.undoStack = session.undoStack.slice(-12);
  session.messages = session.redoStack.pop()!;
  session.updatedAt = new Date().toISOString();
  recomputeSessionContextTokens(session);
  return { ok: true, session, restoredCount: session.messages.length };
}

export function revertSessionToMessage(
  state: RemoteBridgeState,
  sessionId: string,
  messageId: string,
  includeMessage = false,
): { ok: boolean; session?: RemoteAgentSession; removedCount?: number; error?: string } {
  const session = state.sessions.find((s) => s.id === sessionId);
  if (!session) return { ok: false, error: 'Сессия не найдена.' };
  const idx = session.messages.findIndex((m) => m.id === messageId);
  if (idx === -1) return { ok: false, error: 'Сообщение не найдено в истории сессии.' };
  const cut = includeMessage ? idx + 1 : Math.max(1, idx);
  if (cut >= session.messages.length) {
    return { ok: false, error: 'Выбранное сообщение уже последнее в истории.' };
  }
  pushSessionUndoSnapshot(session);
  const removedCount = session.messages.length - cut;
  session.messages = session.messages.slice(0, cut);
  session.updatedAt = new Date().toISOString();
  recomputeSessionContextTokens(session);
  return { ok: true, session, removedCount };
}

export function forkSessionAtMessage(
  state: RemoteBridgeState,
  sourceSessionId: string,
  messageId: string,
): RemoteAgentSession | null {
  const src = state.sessions.find((s) => s.id === sourceSessionId);
  if (!src) return null;
  const idx = src.messages.findIndex((m) => m.id === messageId);
  const slice = idx >= 0 ? src.messages.slice(0, idx + 1) : src.messages.slice(-30);
  const now = new Date().toISOString();
  const cloned = normalizeRemoteSession({
    id: `sess-${crypto.randomBytes(4).toString('hex')}`,
    title: `${src.title.slice(0, 44)} · ветка #${idx + 1}`.slice(0, 80),
    coder: src.coder,
    persona: src.persona,
    status: 'idle',
    model: src.model,
    workspaceDir: src.workspaceDir,
    forkedFromSessionId: src.id,
    executionMode: src.executionMode,
    reasoningEffort: src.reasoningEffort,
    permissionPolicy: src.permissionPolicy,
    permissionRules: JSON.parse(JSON.stringify(src.permissionRules)),
    autoAccept: src.autoAccept,
    customRules: src.customRules,
    contextFiles: JSON.parse(JSON.stringify(src.contextFiles)),
    pinnedSkills: [...src.pinnedSkills],
    pinnedMcps: [...src.pinnedMcps],
    todos: JSON.parse(JSON.stringify(src.todos)),
    checkpoints: [],
    diffProposals: [],
    messages: [
      ...JSON.parse(JSON.stringify(slice)),
      {
        id: `msg-fork-${crypto.randomBytes(4).toString('hex')}`,
        role: 'system',
        coder: src.coder,
        ts: now,
        content: `Ветка создана от шага #${idx + 1} сессии «${src.title}».`,
      },
    ],
    createdAt: now,
    updatedAt: now,
  });
  state.sessions.unshift(cloned);
  if (state.sessions.length > 24) {
    state.sessions = state.sessions.slice(0, 24);
  }
  return cloned;
}

export function recordSessionRunMetrics(
  state: RemoteBridgeState,
  sessionId: string,
  delta: { toolCalls: number; durationMs: number; tokensSavedEst?: number; usedCloudLlm?: boolean },
): SessionRunMetrics | null {
  const session = state.sessions.find((s) => s.id === sessionId);
  if (!session) return null;
  session.metrics.totalToolCalls += Math.max(0, delta.toolCalls);
  session.metrics.totalDurationMs += Math.max(1, Math.round(delta.durationMs));
  session.metrics.avgLatencyMs = Math.round(
    session.metrics.totalDurationMs / Math.max(1, session.totalRunsCount),
  );
  session.metrics.tokensSavedEst += Math.max(0, Math.round(delta.tokensSavedEst ?? 0));
  if (delta.usedCloudLlm) {
    const estRunCost = Number(((session.contextUsedTokens / 1_000_000) * 0.35 + 0.0008).toFixed(4));
    session.metrics.estimatedCostUsd = Number((session.metrics.estimatedCostUsd + estRunCost).toFixed(4));
  }
  return session.metrics;
}

export function addSavedMacro(
  state: RemoteBridgeState,
  input: { command: string; title: string; prompt: string; coder?: RemoteCoderKind },
): SessionSlashMacro | null {
  const rawCmd = input.command.trim();
  const cmd = rawCmd.startsWith('/') ? rawCmd : `/${rawCmd}`;
  const prompt = input.prompt.trim();
  if (cmd.length < 2 || !prompt) return null;
  const macro: SessionSlashMacro = {
    id: `macro-${crypto.randomBytes(4).toString('hex')}`,
    command: cmd.slice(0, 28),
    title: (input.title.trim() || cmd).slice(0, 60),
    prompt: prompt.slice(0, 600),
    coder: input.coder,
  };
  state.savedMacros.unshift(macro);
  if (state.savedMacros.length > 30) {
    state.savedMacros = state.savedMacros.slice(0, 30);
  }
  return macro;
}

export function deleteSavedMacro(state: RemoteBridgeState, macroId: string): boolean {
  const before = state.savedMacros.length;
  state.savedMacros = state.savedMacros.filter((m) => m.id !== macroId);
  return state.savedMacros.length < before;
}

export function scanWorkspaceRecentFiles(workspaceRoot: string, limit = 14): WorkspaceRecentFile[] {
  const ignoreDirs = new Set(['node_modules', '.git', 'dist', 'target', '.omni', '.playwright-cli']);
  const results: Array<{ path: string; bytes: number; mtimeMs: number; abs: string }> = [];

  const walk = (dir: string, depth: number) => {
    if (depth > 4 || results.length > 400) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of entries) {
      if (ent.name.startsWith('.env') || ignoreDirs.has(ent.name)) continue;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        walk(full, depth + 1);
      } else if (ent.isFile()) {
        try {
          const st = fs.statSync(full);
          if (st.size > 0 && st.size < 250_000) {
            const rel = path.relative(workspaceRoot, full).replace(/\\/g, '/');
            results.push({ path: rel, bytes: st.size, mtimeMs: st.mtimeMs, abs: full });
          }
        } catch {
          // skip unreadable
        }
      }
    }
  };

  walk(workspaceRoot, 0);
  results.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return results.slice(0, limit).map((r) => {
    let prefix = '00000000';
    try {
      const content = fs.readFileSync(r.abs, 'utf-8');
      prefix = blake3Hex(content).slice(0, 10);
    } catch {
      prefix = blake3Hex(`${r.path}:${r.bytes}:${r.mtimeMs}`).slice(0, 10);
    }
    return {
      path: r.path,
      bytes: r.bytes,
      mtime: new Date(r.mtimeMs).toISOString(),
      blake3Prefix: prefix,
    };
  });
}

export function attachContextFile(
  state: RemoteBridgeState,
  sessionId: string,
  file: { path: string; bytes: number; lines: number },
): RemoteAgentSession | null {
  const session = state.sessions.find((s) => s.id === sessionId);
  if (!session) return null;
  const cleanPath = file.path.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!cleanPath) return session;
  const now = new Date().toISOString();
  const idx = session.contextFiles.findIndex((f) => f.path === cleanPath);
  const nextEntry: SessionContextFile = {
    path: cleanPath,
    bytes: Math.max(0, file.bytes),
    lines: Math.max(0, file.lines),
    addedAt: now,
  };
  if (idx >= 0) {
    session.contextFiles[idx] = nextEntry;
  } else {
    session.contextFiles.push(nextEntry);
    if (session.contextFiles.length > 16) {
      session.contextFiles = session.contextFiles.slice(-16);
    }
  }
  session.updatedAt = now;
  recomputeSessionContextTokens(session);
  return session;
}

export function detachContextFile(
  state: RemoteBridgeState,
  sessionId: string,
  filePath: string,
): RemoteAgentSession | null {
  const session = state.sessions.find((s) => s.id === sessionId);
  if (!session) return null;
  const cleanPath = filePath.replace(/\\/g, '/').replace(/^\/+/, '');
  session.contextFiles = session.contextFiles.filter((f) => f.path !== cleanPath);
  session.updatedAt = new Date().toISOString();
  recomputeSessionContextTokens(session);
  return session;
}

export function addSessionTodo(
  state: RemoteBridgeState,
  sessionId: string,
  title: string,
  detail?: string,
): SessionTodoItem | null {
  const session = state.sessions.find((s) => s.id === sessionId);
  if (!session) return null;
  const clean = title.trim().slice(0, 140);
  if (!clean) return null;
  const item: SessionTodoItem = {
    id: `todo-${crypto.randomBytes(4).toString('hex')}`,
    title: clean,
    status: 'pending',
    detail: detail?.trim().slice(0, 220),
  };
  session.todos.push(item);
  if (session.todos.length > 30) {
    session.todos = session.todos.slice(-30);
  }
  session.updatedAt = new Date().toISOString();
  recomputeSessionContextTokens(session);
  return item;
}

export function toggleSessionTodo(
  state: RemoteBridgeState,
  sessionId: string,
  todoId: string,
): SessionTodoItem | null {
  const session = state.sessions.find((s) => s.id === sessionId);
  if (!session) return null;
  const item = session.todos.find((t) => t.id === todoId);
  if (!item) return null;
  item.status = item.status === 'done' ? 'pending' : 'done';
  session.updatedAt = new Date().toISOString();
  return item;
}

export function updateSessionTodoStatus(
  state: RemoteBridgeState,
  sessionId: string,
  todoId: string,
  status: SessionTodoItem['status'],
  detail?: string,
  durationMs?: number,
): SessionTodoItem | null {
  const session = state.sessions.find((s) => s.id === sessionId);
  if (!session) return null;
  const item = session.todos.find((t) => t.id === todoId);
  if (!item) return null;
  item.status = status;
  if (typeof detail === 'string') item.detail = detail.slice(0, 240);
  if (typeof durationMs === 'number') item.durationMs = durationMs;
  session.updatedAt = new Date().toISOString();
  return item;
}

export function setSessionTodos(
  state: RemoteBridgeState,
  sessionId: string,
  todos: SessionTodoItem[],
): RemoteAgentSession | null {
  const session = state.sessions.find((s) => s.id === sessionId);
  if (!session) return null;
  session.todos = todos.slice(0, 30);
  session.updatedAt = new Date().toISOString();
  recomputeSessionContextTokens(session);
  return session;
}

export function clearSessionTodos(state: RemoteBridgeState, sessionId: string): RemoteAgentSession | null {
  const session = state.sessions.find((s) => s.id === sessionId);
  if (!session) return null;
  session.todos = [];
  session.updatedAt = new Date().toISOString();
  recomputeSessionContextTokens(session);
  return session;
}

export function createSessionCheckpoint(
  state: RemoteBridgeState,
  sessionId: string,
  label: string,
  fileBackups?: SessionFileBackup[],
): SessionCheckpoint | null {
  const session = state.sessions.find((s) => s.id === sessionId);
  if (!session) return null;
  const now = new Date().toISOString();
  const messagesSnapshot: RemoteAgentMessage[] = JSON.parse(JSON.stringify(session.messages));
  const todosSnapshot: SessionTodoItem[] = JSON.parse(JSON.stringify(session.todos));
  const merkleHash = blake3Hex(
    `${session.id}:${now}:${messagesSnapshot.length}:${todosSnapshot.length}:${label}`,
  ).slice(0, 20);
  const cp: SessionCheckpoint = {
    id: `cp-${crypto.randomBytes(4).toString('hex')}`,
    label: label.trim().slice(0, 90) || 'Снимок сессии',
    createdAt: now,
    messageCount: messagesSnapshot.length,
    todoCount: todosSnapshot.length,
    merkleHash,
    messagesSnapshot,
    todosSnapshot,
    fileBackups: fileBackups && fileBackups.length > 0 ? fileBackups : undefined,
  };
  session.checkpoints.unshift(cp);
  if (session.checkpoints.length > 16) {
    session.checkpoints = session.checkpoints.slice(0, 16);
  }
  session.updatedAt = now;
  return cp;
}

export function rewindSessionToCheckpoint(
  state: RemoteBridgeState,
  sessionId: string,
  checkpointId: string,
): { session: RemoteAgentSession; checkpoint: SessionCheckpoint } | null {
  const session = state.sessions.find((s) => s.id === sessionId);
  if (!session) return null;
  const cp = session.checkpoints.find((c) => c.id === checkpointId);
  if (!cp) return null;
  const now = new Date().toISOString();
  session.messages = JSON.parse(JSON.stringify(cp.messagesSnapshot));
  session.todos = JSON.parse(JSON.stringify(cp.todosSnapshot));
  session.status = session.daemonDeviceId ? 'online_external' : 'idle';
  session.messages.push({
    id: `msg-${crypto.randomBytes(4).toString('hex')}`,
    role: 'system',
    coder: session.coder,
    ts: now,
    proofBlake3: cp.merkleHash,
    content: `Выполнен откат (Rewind) к чекпоинту «${cp.label}» (BLAKE3 ${cp.merkleHash.slice(0, 12)}, восстановлено ${cp.messageCount} сообщ. и ${cp.todoCount} пунктов плана${cp.fileBackups?.length ? `, бэкап файлов: ${cp.fileBackups.map((b) => b.path).join(', ')}` : ''}).`,
  });
  session.updatedAt = now;
  recomputeSessionContextTokens(session);
  return { session, checkpoint: cp };
}

export function compactSessionContext(
  state: RemoteBridgeState,
  sessionId: string,
): { session: RemoteAgentSession; tokensBefore: number; tokensAfter: number; compactedCount: number } | null {
  const session = state.sessions.find((s) => s.id === sessionId);
  if (!session) return null;
  const tokensBefore = recomputeSessionContextTokens(session);
  if (session.messages.length <= 4) {
    return { session, tokensBefore, tokensAfter: tokensBefore, compactedCount: 0 };
  }
  // Auto-save pre-compaction checkpoint so user can always rewind
  createSessionCheckpoint(state, sessionId, `До сжатия (/compact, ${session.messages.length} сообщ.)`);

  const keepTail = 3;
  const head = session.messages.slice(0, session.messages.length - keepTail);
  const tail = session.messages.slice(-keepTail);
  const userPrompts = head.filter((m) => m.role === 'user').map((m) => m.content.slice(0, 72));
  const agentOutcomes = head.filter((m) => m.role === 'agent').map((m) => m.content.split('\n')[0].slice(0, 90));
  const now = new Date().toISOString();

  const summaryLines = [
    `[Сжатый контекст /compact · объединено ${head.length} сообщений]`,
    userPrompts.length > 0 ? `• Запросы пользователя: ${userPrompts.slice(-5).join(' | ')}` : '',
    agentOutcomes.length > 0 ? `• Ключевые результаты: ${agentOutcomes.slice(-4).join(' ; ')}` : '',
    session.contextFiles.length > 0
      ? `• Прикреплённые @файлы: ${session.contextFiles.map((f) => f.path).join(', ')}`
      : '',
    session.todos.length > 0
      ? `• План: ${session.todos.filter((t) => t.status === 'done').length}/${session.todos.length} выполнено`
      : '',
  ].filter(Boolean);

  const summaryMsg: RemoteAgentMessage = {
    id: `msg-compact-${crypto.randomBytes(4).toString('hex')}`,
    role: 'system',
    coder: session.coder,
    ts: now,
    toolName: 'context-compactor',
    proofBlake3: blake3Hex(`${session.id}:compact:${head.length}:${now}`).slice(0, 20),
    content: summaryLines.join('\n'),
  };

  session.messages = [summaryMsg, ...tail];
  session.updatedAt = now;
  const tokensAfter = recomputeSessionContextTokens(session);
  return { session, tokensBefore, tokensAfter, compactedCount: head.length };
}

export function addDiffProposal(
  state: RemoteBridgeState,
  sessionId: string,
  proposal: Omit<SessionDiffProposal, 'id' | 'createdAt' | 'status'>,
): SessionDiffProposal | null {
  const session = state.sessions.find((s) => s.id === sessionId);
  if (!session) return null;
  const now = new Date().toISOString();
  const full: SessionDiffProposal = {
    ...proposal,
    id: `diff-${crypto.randomBytes(4).toString('hex')}`,
    status: 'pending',
    createdAt: now,
  };
  session.diffProposals.unshift(full);
  if (session.diffProposals.length > 20) {
    session.diffProposals = session.diffProposals.slice(0, 20);
  }
  session.updatedAt = now;
  return full;
}

export function markDiffProposalStatus(
  state: RemoteBridgeState,
  sessionId: string,
  diffId: string,
  status: 'applied' | 'rejected',
  backupCheckpointId?: string,
): SessionDiffProposal | null {
  const session = state.sessions.find((s) => s.id === sessionId);
  if (!session) return null;
  const item = session.diffProposals.find((d) => d.id === diffId);
  if (!item) return null;
  item.status = status;
  if (status === 'applied') {
    item.appliedAt = new Date().toISOString();
    if (backupCheckpointId) item.backupCheckpointId = backupCheckpointId;
  }
  session.updatedAt = new Date().toISOString();
  return item;
}

export function enqueueSessionPrompt(
  state: RemoteBridgeState,
  sessionId: string,
  prompt: string,
): RemoteAgentSession | null {
  const session = state.sessions.find((s) => s.id === sessionId);
  if (!session) return null;
  const clean = prompt.trim();
  if (!clean) return session;
  session.promptQueue.push(clean.slice(0, 1200));
  if (session.promptQueue.length > 10) {
    session.promptQueue = session.promptQueue.slice(0, 10);
  }
  session.updatedAt = new Date().toISOString();
  return session;
}

export function dequeueSessionPrompt(state: RemoteBridgeState, sessionId: string): string | null {
  const session = state.sessions.find((s) => s.id === sessionId);
  if (!session || session.promptQueue.length === 0) return null;
  const next = session.promptQueue.shift() ?? null;
  session.updatedAt = new Date().toISOString();
  return next;
}

export function clearSessionPromptQueue(state: RemoteBridgeState, sessionId: string): RemoteAgentSession | null {
  const session = state.sessions.find((s) => s.id === sessionId);
  if (!session) return null;
  session.promptQueue = [];
  session.updatedAt = new Date().toISOString();
  return session;
}

export function removeQueuedPromptAt(
  state: RemoteBridgeState,
  sessionId: string,
  index: number,
): RemoteAgentSession | null {
  const session = state.sessions.find((s) => s.id === sessionId);
  if (!session) return null;
  if (Number.isInteger(index) && index >= 0 && index < session.promptQueue.length) {
    session.promptQueue.splice(index, 1);
    session.updatedAt = new Date().toISOString();
  }
  return session;
}

export function clearRemoteSessionMessages(
  state: RemoteBridgeState,
  sessionId: string,
): RemoteAgentSession | null {
  const session = state.sessions.find((s) => s.id === sessionId);
  if (!session) return null;
  const now = new Date().toISOString();
  session.status = session.daemonDeviceId ? 'online_external' : 'idle';
  session.messages = [
    {
      id: `msg-${crypto.randomBytes(4).toString('hex')}`,
      role: 'system',
      coder: session.coder,
      ts: now,
      content: `История сессии «${session.title}» очищена. Агент ${session.coder} готов к новой задаче.`,
    },
  ];
  session.updatedAt = now;
  recomputeSessionContextTokens(session);
  return session;
}

export function deleteRemoteSession(state: RemoteBridgeState, sessionId: string): boolean {
  if (state.sessions.length <= 1) return false;
  const before = state.sessions.length;
  state.sessions = state.sessions.filter((s) => s.id !== sessionId);
  return state.sessions.length < before;
}

export function buildMobilePairingBundle(
  baseUrl: string,
  ticket: PairingTicket,
  persona: MobilePersona = 'antigravity_mobile',
): {
  mobileUrl: string;
  opencodeUrl: string;
  antigravityUrl: string;
  wsUrl: string;
  qrSvg: string;
} {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const antigravityUrl = `${cleanBase}/?mode=mobile&persona=antigravity_mobile&pair=${encodeURIComponent(ticket.pairingToken)}`;
  const opencodeUrl = `${cleanBase}/?mode=mobile&persona=opencode_mobile&pair=${encodeURIComponent(ticket.pairingToken)}`;
  const mobileUrl = persona === 'opencode_mobile' ? opencodeUrl : antigravityUrl;
  const wsUrl = cleanBase.replace(/^https:/i, 'wss:').replace(/^http:/i, 'ws:') + '/ws/remote';
  const qrSvg = renderQrSvg(mobileUrl, { fg: '#0B0F17', bg: '#FFFFFF', quietZone: 3 });
  return { mobileUrl, opencodeUrl, antigravityUrl, wsUrl, qrSvg };
}

/**
 * Generates a real runnable Node.js 22+ Host Agent Daemon script that connects local CLI coders
 * (Claude Code, OpenCode, Antigravity, Codex) on the user's PC to this server's /ws/remote bridge.
 */
export function generateHostBridgeDaemonScript(params: {
  wsUrl: string;
  httpBaseUrl: string;
  pairingToken: string;
  coder?: RemoteCoderKind;
  deviceName?: string;
}): string {
  const coder = params.coder ?? 'claude_code';
  const deviceName = params.deviceName ?? `Host-Agent-${coder}`;
  return `#!/usr/bin/env node
/**
 * OmniAgents OS · External Host Agent Bridge Daemon (v8.4)
 * Подключает локального агента (${coder}: Claude Code / OpenCode / Antigravity / Gemini / Codex / Cursor)
 * на вашем ПК к OmniAgents OS и мобильному пульту через WebSocket /ws/remote.
 *
 * Запуск (Node.js 22+ без установки зависимостей):
 *   node omni-remote-agent-daemon.mjs
 *
 * Переопределение CLI-команды агента:
 *   AGENT_CMD='claude -p --model "sonnet"' node omni-remote-agent-daemon.mjs
 *   AGENT_CMD="opencode run" node omni-remote-agent-daemon.mjs
 *   AGENT_CMD="codex exec" node omni-remote-agent-daemon.mjs
 *   AGENT_CMD="gemini -p" node omni-remote-agent-daemon.mjs
 *   AGENT_CMD="aider --yes --message" node omni-remote-agent-daemon.mjs
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const HTTP_BASE = process.env.OMNI_HTTP_URL || ${JSON.stringify(params.httpBaseUrl.replace(/\/+$/, ''))};
const WS_URL = process.env.OMNI_WS_URL || ${JSON.stringify(params.wsUrl)};
const PAIR_TOKEN = process.env.OMNI_PAIR_TOKEN || ${JSON.stringify(params.pairingToken)};
const MCP_HTTP_URL = HTTP_BASE + '/api/mcp/rpc';

function parseCliArgs(argv) {
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const eq = a.indexOf('=');
    if (eq > 2) {
      flags[a.slice(2, eq)] = a.slice(eq + 1);
    } else if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) {
      flags[a.slice(2)] = argv[++i];
    }
  }
  return flags;
}

const cliFlags = parseCliArgs(process.argv.slice(2));
const CODER = cliFlags.coder || process.env.OMNI_CODER || ${JSON.stringify(coder)};
const WORKSPACE_CWD = path.resolve(cliFlags.cwd || process.env.OMNI_CWD || process.cwd());
const DEVICE_NAME = (cliFlags.name || process.env.OMNI_DEVICE_NAME || ${JSON.stringify(deviceName)}) + '@' + os.hostname();
const AGENT_CMD = cliFlags.cmd || process.env.AGENT_CMD || '';
const TOKEN_STORE = path.join(WORKSPACE_CWD, '.omni-daemon-token.json');

const activeChildren = new Map();

function splitCommandArgs(cmdLine) {
  const tokens = [];
  const re = /"([^"\\\\]*(?:\\\\.[^"\\\\]*)*)"|'([^']*)'|([^\\s]+)/g;
  let m;
  while ((m = re.exec(cmdLine)) !== null) {
    if (m[1] !== undefined) tokens.push(m[1].replace(/\\\\(.)/g, '$1'));
    else if (m[2] !== undefined) tokens.push(m[2]);
    else if (m[3] !== undefined) tokens.push(m[3]);
  }
  return tokens;
}

function loadSavedToken() {
  try {
    if (!fs.existsSync(TOKEN_STORE)) return null;
    const saved = JSON.parse(fs.readFileSync(TOKEN_STORE, 'utf-8'));
    if (saved && saved.httpBase === HTTP_BASE && saved.deviceToken) return saved;
  } catch {}
  return null;
}

function saveToken(data) {
  try {
    fs.writeFileSync(TOKEN_STORE, JSON.stringify({
      httpBase: HTTP_BASE,
      deviceToken: data.deviceToken,
      device: data.device,
      savedAt: new Date().toISOString(),
    }, null, 2), { mode: 0o600 });
  } catch {}
}

async function claimDeviceToken(forceFresh = false) {
  if (!forceFresh) {
    const cached = loadSavedToken();
    if (cached) {
      console.log('[OmniDaemon] Используем сохранённый токен устройства:', cached.device?.name || DEVICE_NAME);
      return cached;
    }
  }
  const res = await fetch(HTTP_BASE + '/api/remote/pair/claim', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      pairingToken: PAIR_TOKEN,
      deviceName: DEVICE_NAME,
      role: 'host_daemon',
      persona: CODER === 'opencode' ? 'opencode_mobile' : 'antigravity_mobile',
      hostPlatform: process.platform + '/' + process.arch,
      attachedCoders: [CODER],
      userAgent: 'omni-remote-agent-daemon/' + process.version,
    }),
  });
  const data = await res.json();
  if (!res.ok || !data.deviceToken) {
    throw new Error('Pairing failed: ' + (data.error || res.statusText));
  }
  saveToken(data);
  return data;
}

function defaultCmdForCoder(coderKind) {
  if (coderKind === 'claude_code') return 'claude -p';
  if (coderKind === 'opencode') return 'opencode run';
  if (coderKind === 'codex') return 'codex exec';
  if (coderKind === 'antigravity') return 'gemini -p';
  if (coderKind === 'cursor') return 'cursor agent';
  return 'echo "[host-daemon] Received prompt:"';
}

function runLocalAgentPrompt(sessionId, prompt, taskCwd, onChunk, onDone) {
  const cmd = AGENT_CMD || defaultCmdForCoder(CODER);
  const parts = splitCommandArgs(cmd);
  if (parts.length === 0) {
    onDone(1, '[daemon error] Пустая команда AGENT_CMD');
    return;
  }
  const bin = parts[0];
  const args = [...parts.slice(1), prompt];
  const child = spawn(bin, args, {
    cwd: taskCwd || WORKSPACE_CWD,
    env: {
      ...process.env,
      OMNI_HTTP_URL: HTTP_BASE,
      OMNI_MCP_URL: MCP_HTTP_URL,
      ANTHROPIC_BASE_URL: HTTP_BASE + '/api/omniroute',
      OPENAI_BASE_URL: HTTP_BASE + '/api/omniroute/v1',
      OMNI_SUBROUTER: '1',
      OMNI_CODER: CODER,
    },
    shell: false,
  });
  activeChildren.set(sessionId, child);
  let combined = '';
  let finished = false;
  const finish = (code, out) => {
    if (finished) return;
    finished = true;
    activeChildren.delete(sessionId);
    onDone(code, out);
  };
  child.stdout.on('data', (buf) => {
    const s = buf.toString();
    combined += s;
    onChunk(s);
  });
  child.stderr.on('data', (buf) => {
    const s = buf.toString();
    combined += s;
    onChunk(s);
  });
  child.on('error', (err) => {
    finish(1, combined + '\\n[daemon error] CLI "' + bin + '" не найден в PATH: ' + err.message);
  });
  child.on('close', (code) => {
    finish(code ?? 0, combined);
  });
}

function stopLocalAgent(sessionId) {
  const child = activeChildren.get(sessionId);
  if (!child) return false;
  try {
    child.kill('SIGTERM');
    setTimeout(() => {
      try { if (!child.killed) child.kill('SIGKILL'); } catch {}
    }, 1200);
    return true;
  } catch {
    return false;
  }
}

function shutdownAllChildren() {
  for (const [sid] of activeChildren) {
    stopLocalAgent(sid);
  }
}

process.on('SIGINT', () => {
  shutdownAllChildren();
  process.exit(0);
});
process.on('SIGTERM', () => {
  shutdownAllChildren();
  process.exit(0);
});

async function main() {
  console.log('[OmniDaemon] Сопряжение с ' + HTTP_BASE + ' (cwd: ' + WORKSPACE_CWD + ', coder: ' + CODER + ')...');
  let auth = await claimDeviceToken(false);
  console.log('[OmniDaemon] Устройство зарегистрировано:', auth.device?.name || DEVICE_NAME, '(' + (auth.device?.id || 'local') + ')');

  let retriedFreshToken = false;
  let reconnectDelayMs = 3000;
  const connect = () => {
    const ws = new WebSocket(WS_URL + '?token=' + encodeURIComponent(auth.deviceToken));
    let opened = false;
    let pingTimer = null;

    ws.addEventListener('open', () => {
      opened = true;
      retriedFreshToken = false;
      reconnectDelayMs = 3000;
      console.log('[OmniDaemon] WebSocket подключён к ' + WS_URL);
      ws.send(JSON.stringify({
        type: 'daemon:register',
        coder: CODER,
        cwd: WORKSPACE_CWD,
        hostname: os.hostname(),
        agentCmd: AGENT_CMD || defaultCmdForCoder(CODER),
      }));
      pingTimer = setInterval(() => {
        if (ws.readyState === 1) ws.send(JSON.stringify({ type: 'ping' }));
      }, 20000);
    });
    ws.addEventListener('message', (ev) => {
      try {
        const msg = JSON.parse(String(ev.data));
        if (msg.type === 'daemon:ping') {
          ws.send(JSON.stringify({ type: 'daemon:pong', nonce: msg.nonce, ts: Date.now() }));
          return;
        }
        if (msg.type === 'daemon:stop' && msg.sessionId) {
          const stopped = stopLocalAgent(String(msg.sessionId));
          console.log('[OmniDaemon] Stop signal для', msg.sessionId, '-> killed:', stopped);
          ws.send(JSON.stringify({
            type: 'daemon:done',
            sessionId: msg.sessionId,
            exitCode: 130,
            output: stopped ? '[daemon] Процесс CLI остановлен по сигналу Stop.' : '[daemon] Активный процесс не найден.',
          }));
          return;
        }
        if (msg.type === 'daemon:exec' && msg.sessionId && msg.prompt) {
          console.log('[OmniDaemon] Получена задача:', msg.prompt.slice(0, 120), msg.cwd ? '(cwd: ' + msg.cwd + ')' : '');
          runLocalAgentPrompt(
            String(msg.sessionId),
            String(msg.prompt),
            typeof msg.cwd === 'string' && msg.cwd.trim() ? msg.cwd.trim() : WORKSPACE_CWD,
            (chunk) => ws.send(JSON.stringify({ type: 'daemon:chunk', sessionId: msg.sessionId, chunk })),
            (exitCode, output) => ws.send(JSON.stringify({ type: 'daemon:done', sessionId: msg.sessionId, exitCode, output })),
          );
        }
      } catch (err) {
        console.error('[OmniDaemon] parse error:', err);
      }
    });
    ws.addEventListener('close', async () => {
      if (pingTimer) clearInterval(pingTimer);
      if (!opened && !retriedFreshToken) {
        retriedFreshToken = true;
        try {
          console.log('[OmniDaemon] Пробуем обновить токен устройства...');
          auth = await claimDeviceToken(true);
        } catch (err) {
          console.error('[OmniDaemon] Не удалось обновить токен:', err.message);
        }
      }
      const waitMs = reconnectDelayMs;
      reconnectDelayMs = Math.min(15000, Math.round(reconnectDelayMs * 1.5));
      console.log('[OmniDaemon] Соединение закрыто, переподключение через ' + Math.round(waitMs / 1000) + 'с...');
      setTimeout(connect, waitMs);
    });
  };
  connect();
}

main().catch((err) => {
  console.error('[OmniDaemon] Fatal:', err);
  process.exit(1);
});
`;
}
