import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type http from 'node:http';
import type express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import {
  addDiffProposal,
  addSavedMacro,
  addSessionTodo,
  appendRemoteSessionMessage,
  attachContextFile,
  buildMobilePairingBundle,
  claimPairingTicket,
  clearRemoteSessionMessages,
  clearSessionPromptQueue,
  clearSessionTodos,
  compactSessionContext,
  createPairingTicket,
  createRemoteSession,
  createSessionCheckpoint,
  deleteRemoteSession,
  deleteSavedMacro,
  dequeueSessionPrompt,
  detachContextFile,
  enqueueSessionPrompt,
  forkRemoteSession,
  forkSessionAtMessage,
  generateHostBridgeDaemonScript,
  loadRemoteBridgeState,
  markDiffProposalStatus,
  pushSessionUndoSnapshot,
  recordSessionRunMetrics,
  redoSessionTurn,
  removeQueuedPromptAt,
  revertSessionToMessage,
  revokePairedDevice,
  rewindSessionToCheckpoint,
  saveRemoteBridgeState,
  scanWorkspaceRecentFiles,
  setSessionTodos,
  toggleSessionTodo,
  undoSessionTurn,
  updateRemoteSession,
  updateSessionTodoStatus,
  verifyDeviceToken,
  type ExecutionBackend,
  type ExecutionMode,
  type MobilePersona,
  type PairedDevice,
  type PermissionPolicy,
  type ReasoningEffort,
  type RemoteBridgeState,
  type RemoteCoderKind,
  type RemoteDeviceRole,
  type SessionToolCallTrace,
} from '../src/engine/remote_agent_bridge';
import {
  buildAutonomousTaskDAG,
  computeDagMerkleRoot,
  executeStepNode,
  saveOrchestratorRun,
} from '../src/engine/agent_orchestrator';
import {
  buildDagAgentSeedPayload,
  rankSwarmRaceResults,
  type SwarmRaceContenderInput,
} from '../src/engine/agent_swarm_race';
import {
  buildWorkspaceIdeTree,
  checkoutIdeGitBranch,
  commitIdeGitChanges,
  createIdeFile,
  deleteIdeFileWithBackup,
  extractIdeSymbols,
  getIdeGitCommitDiff,
  getIdeGitDiff,
  getIdeGitStatus,
  listIdeBackups,
  listIdeGitBranches,
  readIdeFile,
  restoreIdeBackup,
  runIdeCommand,
  runWorkspaceTests,
  runWorkspaceTypecheck,
  saveIdeFileWithBackup,
  searchIdeWorkspace,
  stageIdeGitFiles,
  unstageIdeGitFiles,
} from '../src/engine/ide_workbench';
import {
  batReadFile,
  deltaUnifiedDiff,
  executeRealWorkerPipeline,
  fdFindFiles,
  gitleaksScanWorkspace,
  rgSearchWorkspace,
} from '../src/engine/native_toolkit';
import { applySurgicalEdit, buildNewFileUnifiedDiff, parseDiffCommandArgs } from '../src/engine/agent_edit_helpers';
import { runAutonomousAgentLoop, runRealAiDiffProposal } from './autonomousAgentLoop';
import { readSkillFilesFromDisk, resolveSafeWorkspacePath } from '../src/engine/workspace_inspector';
import { blake3Hex, type PrivacyScope } from '../src/engine/core_engine';
import { runOpenResearchFrankenstein } from '../src/engine/open_research';
import type { McpServerDefinition, SkillDefinition } from '../src/engine/catalog';
import { callRemoteMcpTool, callStdioMcpTool } from '../src/engine/mcp_client';
import {
  buildCoderIntegrationBundle,
  detectLocalCoderEnvironment,
  execLocalCoderCliPrompt,
  generateMcpStdioBridgeScript,
  probeProviderEndpoint,
  resolveSessionProviderTarget,
  runProviderAutonomousLoop,
  writeCoderConfigToWorkspace,
} from '../src/engine/coder_connector';
import type { LlmModelEntry, LlmProviderProfile } from '../src/engine/models_and_registry';
import {
  recordOmniRouteOutcome,
  scoreOmniRouteCandidates,
  type OmniRoutePersistedState,
} from '../src/engine/omniroute_gateway';
import {
  createAgentWorktree,
  getWorktreeDiff,
  handleAcpJsonRpc,
  listAgentWorktrees,
  loadP2PBridgeChannels,
  mergeAgentWorktree,
  recordP2PHandoff,
  removeAgentWorktree,
  resolveTaskSubRoute,
  type AcpRpcRequest,
  type TaskSubRouteResolution,
} from '../src/engine/agent_worktree_acp';
import {
  createWatcherRule,
  deleteWatcherRule,
  findDueWatchers,
  harvestSessionToDistillTrace,
  loadWatchersState,
  runWatcherRule,
  saveWatchersState,
  updateWatcherRule,
  type WatcherCheckKind,
} from '../src/engine/agent_watchers';
import {
  buildWorkerSessionSeed,
  DEFAULT_LOCAL_LLM_TARGETS,
  exportSessionSnapshot,
  parseSessionSnapshot,
  probeLocalLlmRuntimes,
  type FleetWorkerLike,
  type LocalLlmTarget,
} from '../src/engine/agent_broadcast';
import {
  buildSubagentMergeSummary,
  buildSubagentSpec,
  evaluatePermissionRule,
  type SessionPermissionRule,
  type SubagentRole,
} from '../src/engine/agent_subagents';
import type { DistillTraceRecord } from '../src/engine/distill_slides_science';
import {
  WINDOWS_LLM_BACKENDS,
  classifyWindowsCommand,
  generateWindowsLocalAgentScript,
  getWindowsBackendPreset,
  parseLocalWindowsModelAction,
  sanitizeModelName,
  sanitizeWindowsLoopbackUrl,
  type WindowsLlmBackendId,
} from '../src/engine/windows_local_agent';
import {
  completeWindowsTask,
  decideWindowsAgentTask,
  dispatchWindowsAgentTask,
  getHostTelemetrySnapshot,
  isWindowsNodeOnline,
  loadWindowsAgentState,
  pollNextWindowsTask,
  saveWindowsAgentState,
  upsertWindowsAgentNode,
} from './windowsAgentRuntime';

export interface RemoteBridgeServerContext {
  workspaceRoot: string;
  getAppState: () => {
    privacyScope: PrivacyScope;
    skills: SkillDefinition[];
    mcpServers: McpServerDefinition[];
    projects: Array<{ id: string; name: string; repoPath?: string; defaultModel?: string }>;
    workers: Array<Record<string, unknown>>;
    approvals: Array<{
      id: string;
      source: string;
      commandOrAction: string;
      riskLevel: string;
      rule: string;
      status: string;
      createdAt: string;
    }>;
    accounts: Array<{ id: string; provider: string; label: string; status: string; quota5hPct?: number }>;
    llmProviders?: LlmProviderProfile[];
    llmModels?: LlmModelEntry[];
    slashCommands?: Array<{ command: string; title?: string; description?: string }>;
  };
  getOmniRouteState?: () => OmniRoutePersistedState;
  saveAppState: () => void;
  broadcastFleetEvent: (ev: { level: 'info' | 'ok' | 'warn'; step: string; message: string; workerId?: string }) => void;
  decideApproval: (id: string, decision: 'approved' | 'rejected') => { ok: boolean; item?: unknown };
  runSafePty: (command: string) => Promise<{
    allowed: boolean;
    verdict?: string;
    reason?: string;
    exitCode?: number;
    durationMs?: number;
    stdout?: string;
    stderr?: string;
  }>;
  executeMcpTool?: (
    toolName: string,
    args: Record<string, unknown>,
    serverHint?: string,
  ) => Promise<unknown>;
  addDistillTrace?: (record: DistillTraceRecord) => void;
}

interface LiveSocketClient {
  ws: WebSocket;
  deviceId: string;
  deviceName: string;
  role: RemoteDeviceRole;
  persona: MobilePersona;
  daemonCoder?: RemoteCoderKind;
  daemonCwd?: string;
  daemonAgentCmd?: string;
  connectedAt: string;
  lastPongAt: number;
}

function resolveRequestBaseUrl(req: express.Request): string {
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000').split(',')[0].trim();
  return `${proto}://${host}`;
}

function resolveSessionRoot(workspaceRoot: string, sessionWorkspaceDir?: string): string {
  const rootAbs = path.resolve(workspaceRoot);
  if (!sessionWorkspaceDir || !sessionWorkspaceDir.trim()) return rootAbs;
  const candidate = path.resolve(rootAbs, sessionWorkspaceDir);
  if (candidate !== rootAbs && !candidate.startsWith(rootAbs + path.sep)) {
    return rootAbs;
  }
  try {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
      return candidate;
    }
  } catch {
    return rootAbs;
  }
  return rootAbs;
}

function mkToolCall(
  tool: string,
  args: string,
  status: SessionToolCallTrace['status'],
  durationMs: number,
  output: string,
  files?: string[],
): SessionToolCallTrace {
  return {
    id: `tc-${crypto.randomBytes(3).toString('hex')}`,
    tool,
    args: args.slice(0, 160),
    status,
    durationMs: Math.max(1, Math.round(durationMs)),
    output: output.slice(0, 1200),
    files: files && files.length > 0 ? Array.from(new Set(files)).slice(0, 12) : undefined,
  };
}

export function attachRemoteBridgeServer(
  app: express.Express,
  httpServer: http.Server,
  ctx: RemoteBridgeServerContext,
) {
  const bridgeState = loadRemoteBridgeState();
  const clients = new Set<LiveSocketClient>();
  const cancelledSessions = new Set<string>();
  const pendingDaemonPings = new Map<string, { startedAt: number; resolve: (rttMs: number) => void }>();

  const wss = new WebSocketServer({ noServer: true });

  const broadcastToClients = (payload: Record<string, unknown>) => {
    const raw = JSON.stringify({ ...payload, serverTs: new Date().toISOString() });
    for (const c of clients) {
      if (c.ws.readyState === WebSocket.OPEN) {
        c.ws.send(raw);
      }
    }
  };

  const broadcastSessions = () => {
    saveRemoteBridgeState(bridgeState);
    broadcastToClients({
      type: 'sessions:updated',
      sessions: bridgeState.sessions,
      savedMacros: bridgeState.savedMacros,
    });
  };

  const syncOnlineFlags = () => {
    const onlineDeviceIds = new Set<string>();
    for (const c of clients) {
      if (c.ws.readyState === WebSocket.OPEN) {
        onlineDeviceIds.add(c.deviceId);
      }
    }
    for (const d of bridgeState.devices) {
      d.online = d.id === 'dev-local-host' ? true : onlineDeviceIds.has(d.id);
    }
  };

  const buildPublicStatus = (baseUrl: string, persona: MobilePersona = 'antigravity_mobile') => {
    syncOnlineFlags();
    const bundle = buildMobilePairingBundle(baseUrl, bridgeState.activeTicket, persona);
    const liveClients = Array.from(clients)
      .filter((c) => c.ws.readyState === WebSocket.OPEN)
      .map((c) => ({
        deviceId: c.deviceId,
        deviceName: c.deviceName,
        role: c.role,
        persona: c.persona,
        daemonCoder: c.daemonCoder,
        daemonCwd: c.daemonCwd,
        connectedAt: c.connectedAt,
      }));
    const hostDaemons = liveClients.filter((c) => c.role === 'host_daemon');
    return {
      hostId: bridgeState.hostId,
      wsUrl: bundle.wsUrl,
      mobileUrl: bundle.mobileUrl,
      antigravityUrl: bundle.antigravityUrl,
      opencodeUrl: bundle.opencodeUrl,
      qrSvg: bundle.qrSvg,
      activeTicket: {
        ticketId: bridgeState.activeTicket.ticketId,
        pin: bridgeState.activeTicket.pin,
        pairingToken: bridgeState.activeTicket.pairingToken,
        createdAt: bridgeState.activeTicket.createdAt,
        expiresAt: bridgeState.activeTicket.expiresAt,
        claimsCount: bridgeState.activeTicket.claimsCount,
      },
      localSessionToken: bridgeState.localSessionToken,
      liveWsClientsCount: liveClients.length,
      liveClients,
      hostDaemonsCount: hostDaemons.length,
      hostDaemons,
      devices: bridgeState.devices.map((d) => ({
        id: d.id,
        name: d.name,
        role: d.role,
        persona: d.persona,
        tokenPreview: d.tokenPreview,
        pairedAt: d.pairedAt,
        lastSeenAt: d.lastSeenAt,
        online: d.online,
        hostPlatform: d.hostPlatform,
        attachedCoders: d.attachedCoders ?? [],
      })),
      sessions: bridgeState.sessions,
      savedMacros: bridgeState.savedMacros,
    };
  };

  /**
   * Executes a real remote prompt inside a session honoring executionMode, reasoningEffort,
   * permissionPolicy, attached @files, pinned Skills & MCPs, checkpoints, todos, and tool call traces.
   */
  const executeRemoteSessionPrompt = async (params: {
    sessionId: string;
    prompt: string;
    deviceName: string;
    overrideCoder?: RemoteCoderKind;
  }) => {
    const session = bridgeState.sessions.find((s) => s.id === params.sessionId) ?? bridgeState.sessions[0];
    if (!session) {
      throw new Error('Удалённая сессия агента не найдена');
    }
    if (params.overrideCoder) {
      session.coder = params.overrideCoder;
    }
    let cleanPrompt = params.prompt.trim();
    if (!cleanPrompt) {
      throw new Error('Пустой запрос агенту');
    }
    // Expand custom user slash macros (e.g. /audit-sec -> full prompt)
    const matchedMacro = bridgeState.savedMacros.find(
      (m) => cleanPrompt === m.command || cleanPrompt.startsWith(`${m.command} `),
    );
    if (matchedMacro) {
      const extra = cleanPrompt.slice(matchedMacro.command.length).trim();
      cleanPrompt = extra ? `${matchedMacro.prompt} (${extra})` : matchedMacro.prompt;
    }

    // If session is already running and user sends another prompt, enqueue it cleanly
    if (session.status === 'running' && !cleanPrompt.startsWith('/compact')) {
      enqueueSessionPrompt(bridgeState, session.id, cleanPrompt);
      broadcastSessions();
      return { queued: true, session };
    }

    cancelledSessions.delete(session.id);

    // Handle /undo and /redo immediately (OpenCode turn-level timeline)
    if (cleanPrompt === '/undo') {
      const undone = undoSessionTurn(bridgeState, session.id);
      if (undone.ok) saveRemoteBridgeState(bridgeState);
      broadcastSessions();
      return { forwardedToDaemon: false, session, undo: undone };
    }
    if (cleanPrompt === '/redo') {
      const redone = redoSessionTurn(bridgeState, session.id);
      if (redone.ok) saveRemoteBridgeState(bridgeState);
      broadcastSessions();
      return { forwardedToDaemon: false, session, redo: redone };
    }

    // Handle /subagent <role> <task> (OpenCode background subagent delegation)
    if (cleanPrompt.startsWith('/subagent ')) {
      const rest = cleanPrompt.slice('/subagent '.length).trim();
      const firstSpace = rest.indexOf(' ');
      const rawRole = (firstSpace > 0 ? rest.slice(0, firstSpace) : 'explore').toLowerCase();
      const validRoles: SubagentRole[] = ['explore', 'plan', 'review', 'test', 'security'];
      const role: SubagentRole = validRoles.includes(rawRole as SubagentRole) ? (rawRole as SubagentRole) : 'explore';
      const subTask = validRoles.includes(rawRole as SubagentRole) && firstSpace > 0 ? rest.slice(firstSpace + 1).trim() : rest;
      if (subTask) {
        const spec = buildSubagentSpec(session, role, subTask);
        const child = createRemoteSession(bridgeState, {
          title: spec.title,
          coder: spec.coder,
          model: spec.model,
          executionMode: spec.executionMode,
          parentSessionId: spec.parentSessionId,
          subagentRole: spec.subagentRole,
        });
        updateRemoteSession(bridgeState, child.id, {
          customRules: spec.customRules,
          pinnedSkills: spec.pinnedSkills,
          pinnedMcps: spec.pinnedMcps,
        });
        saveRemoteBridgeState(bridgeState);
        broadcastSessions();
        await executeRemoteSessionPrompt({
          sessionId: child.id,
          prompt: spec.prompt,
          deviceName: `Subagent(${role})`,
        });
        const merged = buildSubagentMergeSummary(child);
        pushSessionUndoSnapshot(session);
        appendRemoteSessionMessage(bridgeState, session.id, {
          role: 'user',
          coder: session.coder,
          deviceName: params.deviceName,
          content: cleanPrompt,
        });
        const sysMsg = appendRemoteSessionMessage(bridgeState, session.id, {
          role: 'agent',
          coder: session.coder,
          toolName: `subagent:${role}`,
          proofBlake3: merged.blake3,
          content: merged.markdown,
          toolCalls: [mkToolCall(`subagent_${role}`, subTask.slice(0, 120), 'ok', 12, `child=${child.id}`)],
        });
        saveRemoteBridgeState(bridgeState);
        broadcastSessions();
        return { forwardedToDaemon: false, session, childSession: child, message: sysMsg };
      }
    }

    // Handle /compact immediately
    if (cleanPrompt === '/compact') {
      const compacted = compactSessionContext(bridgeState, session.id);
      broadcastSessions();
      const note = compacted
        ? `Контекст сжат: объединено ${compacted.compactedCount} сообщений (${compacted.tokensBefore} -> ${compacted.tokensAfter} токенов). Чекпоинт сохранён.`
        : 'Сжатие не требуется.';
      const sysMsg = appendRemoteSessionMessage(bridgeState, session.id, {
        role: 'agent',
        coder: session.coder,
        toolName: 'context-compactor',
        durationMs: 4,
        content: note,
        toolCalls: [mkToolCall('compact_context', session.id, 'ok', 4, note)],
      });
      broadcastSessions();
      return { forwardedToDaemon: false, session, message: sysMsg };
    }

    // Save turn snapshot for OpenCode /undo before mutating messages
    pushSessionUndoSnapshot(session);

    // Handle OpenCode-style direct !shell command execution (DCG + Permission Rules guarded)
    if (cleanPrompt.startsWith('!') && cleanPrompt.length > 1) {
      const shellCmd = cleanPrompt.slice(1).trim();
      const userMsg = appendRemoteSessionMessage(bridgeState, session.id, {
        role: 'user',
        coder: session.coder,
        deviceName: params.deviceName,
        content: cleanPrompt,
      });
      const perm = evaluatePermissionRule(session.permissionRules, `shell:${shellCmd}`, Boolean(session.autoAccept));
      if (perm.decision === 'deny') {
        const deniedMsg = appendRemoteSessionMessage(bridgeState, session.id, {
          role: 'agent',
          coder: session.coder,
          toolName: 'shell-permission-guard',
          durationMs: 1,
          content: `Команда \`${shellCmd}\` заблокирована матрицей разрешений.\nПричина: ${perm.reason}`,
          toolCalls: [mkToolCall('shell_exec', shellCmd, 'blocked', 1, perm.reason)],
        });
        saveRemoteBridgeState(bridgeState);
        broadcastSessions();
        return { forwardedToDaemon: false, session, message: deniedMsg, userMsg };
      }

      const t0 = Date.now();
      const ptyRes = await ctx.runSafePty(shellCmd);
      const dur = Math.max(1, ptyRes.durationMs ?? Date.now() - t0);
      const ok = ptyRes.allowed && (ptyRes.exitCode ?? 0) === 0;
      const body = !ptyRes.allowed
        ? `DCG Sandbox заблокировал команду \`${shellCmd}\`: ${ptyRes.reason || ptyRes.verdict || 'blocked'}`
        : [
            `Выполнено \`${shellCmd}\` (код ${ptyRes.exitCode ?? 0} · ${dur} мс)`,
            ptyRes.stdout?.trim() ? `\`\`\`text\n${ptyRes.stdout.trim().slice(0, 3200)}\n\`\`\`` : '_stdout пуст_',
            ptyRes.stderr?.trim() ? `**stderr:**\n\`\`\`text\n${ptyRes.stderr.trim().slice(0, 1200)}\n\`\`\`` : '',
          ]
            .filter(Boolean)
            .join('\n\n');

      const toolMsg = appendRemoteSessionMessage(bridgeState, session.id, {
        role: 'agent',
        coder: session.coder,
        toolName: '!shell',
        durationMs: dur,
        content: body,
        toolCalls: [
          mkToolCall(
            'shell_exec',
            shellCmd,
            !ptyRes.allowed ? 'blocked' : ok ? 'ok' : 'error',
            dur,
            (ptyRes.stdout || ptyRes.stderr || ptyRes.reason || '').slice(0, 1600),
          ),
        ],
      });
      session.status = 'idle';
      session.totalRunsCount += 1;
      recordSessionRunMetrics(bridgeState, session.id, { toolCalls: 1, durationMs: dur, tokensSavedEst: 120 });
      saveRemoteBridgeState(bridgeState);
      broadcastToClients({ type: 'session:message', sessionId: session.id, status: 'idle', message: toolMsg });
      broadcastSessions();
      return { forwardedToDaemon: false, session, message: toolMsg };
    }

    // Auto-create checkpoint before non-trivial runs in agent/auto mode
    if (
      (session.executionMode === 'agent' || session.executionMode === 'auto') &&
      !cleanPrompt.startsWith('/status') &&
      !cleanPrompt.startsWith('/rg') &&
      !cleanPrompt.startsWith('/fd')
    ) {
      createSessionCheckpoint(bridgeState, session.id, `Перед: ${cleanPrompt.slice(0, 48)}`);
    }

    const userMsg = appendRemoteSessionMessage(bridgeState, session.id, {
      role: 'user',
      coder: session.coder,
      deviceName: params.deviceName,
      content: cleanPrompt,
    });
    session.status = 'running';
    session.totalRunsCount += 1;
    saveRemoteBridgeState(bridgeState);

    broadcastToClients({
      type: 'session:message',
      sessionId: session.id,
      status: 'running',
      message: userMsg,
    });
    broadcastToClients({
      type: 'sessions:updated',
      sessions: bridgeState.sessions,
    });

    ctx.broadcastFleetEvent({
      level: 'info',
      step: 'remote-agent',
      message: `[${params.deviceName} -> ${session.coder}/${session.executionMode}] ${cleanPrompt.slice(0, 84)}`,
    });

    // External host daemon handoff if bound/matching and allowed by executionBackend
    const requestedBackend: ExecutionBackend = session.executionBackend ?? 'auto';
    const matchingDaemon = Array.from(clients).find(
      (c) =>
        c.ws.readyState === WebSocket.OPEN &&
        c.role === 'host_daemon' &&
        (session.daemonDeviceId
          ? c.deviceId === session.daemonDeviceId
          : c.daemonCoder === session.coder),
    );

    if (
      (requestedBackend === 'host_daemon' || requestedBackend === 'auto') &&
      matchingDaemon &&
      !cleanPrompt.startsWith('/')
    ) {
      session.status = 'online_external';
      session.lastBackendUsed = `daemon:${matchingDaemon.deviceName}`;
      const fwdMsg = appendRemoteSessionMessage(bridgeState, session.id, {
        role: 'tool',
        coder: session.coder,
        toolName: `host-daemon:${matchingDaemon.deviceName}`,
        content: `Задача перенаправлена по WebSocket на внешний локальный CLI-демон ${matchingDaemon.deviceName} (${matchingDaemon.daemonCwd ?? 'host cwd'})...`,
      });
      broadcastSessions();
      broadcastToClients({ type: 'session:message', sessionId: session.id, status: session.status, message: fwdMsg });
      matchingDaemon.ws.send(
        JSON.stringify({
          type: 'daemon:exec',
          sessionId: session.id,
          prompt: cleanPrompt,
          coder: session.coder,
          mode: session.executionMode,
          effort: session.reasoningEffort,
          cwd: resolveSessionRoot(ctx.workspaceRoot, session.workspaceDir),
          contextFiles: session.contextFiles.map((f) => f.path),
          fromDevice: params.deviceName,
        }),
      );
      return { forwardedToDaemon: true, session };
    }

    if (requestedBackend === 'host_daemon' && !matchingDaemon && !cleanPrompt.startsWith('/')) {
      session.status = 'idle';
      session.lastBackendUsed = 'daemon:offline';
      const offlineMsg = appendRemoteSessionMessage(bridgeState, session.id, {
        role: 'agent',
        coder: session.coder,
        toolName: 'host-daemon-offline',
        content:
          `Сессия привязана к внешнему CLI-демону (${session.daemonDeviceId ?? session.coder}), но сейчас нет активного WebSocket-подключения.\n` +
          `Откройте «Подключить кодер» → вкладка «Host Daemon (CLI)» и запустите omni-remote-agent-daemon.mjs, либо переключите бэкенд сессии на «Авто» / «API-провайдер».`,
        toolCalls: [mkToolCall('daemon_dispatch', session.daemonDeviceId ?? session.coder, 'error', 2, 'Host daemon offline')],
      });
      broadcastSessions();
      broadcastToClients({ type: 'session:message', sessionId: session.id, status: 'idle', message: offlineMsg });
      return { forwardedToDaemon: false, session, message: offlineMsg };
    }

    const sessionRoot = resolveSessionRoot(ctx.workspaceRoot, session.workspaceDir);
    const t0 = Date.now();
    const appState = ctx.getAppState();
    const toolCalls: SessionToolCallTrace[] = [];
    let finalReply = '';
    let toolName = `omni-${session.coder}`;

    const maxRgMatches = session.reasoningEffort === 'high' ? 28 : session.reasoningEffort === 'low' ? 8 : 16;
    const maxDagSteps = session.reasoningEffort === 'high' ? 6 : session.reasoningEffort === 'low' ? 2 : 4;

    // Pre-read attached @contextFiles into structured traces & context snippets
    const attachedSnippets: string[] = [];
    if (session.contextFiles.length > 0 && !cleanPrompt.startsWith('/rg') && !cleanPrompt.startsWith('/fd')) {
      for (const cf of session.contextFiles.slice(0, 4)) {
        const readT0 = Date.now();
        try {
          const bat = batReadFile(sessionRoot, cf.path, 1, session.reasoningEffort === 'high' ? 85 : 45);
          attachedSnippets.push(`--- @${cf.path} (${bat.totalLines} строк) ---\n${bat.numberedPreview}`);
          toolCalls.push(
            mkToolCall(
              'read_context_file',
              `@${cf.path} (1..${session.reasoningEffort === 'high' ? 85 : 45})`,
              'ok',
              Date.now() - readT0,
              bat.numberedPreview.slice(0, 500),
              [cf.path],
            ),
          );
        } catch (err) {
          toolCalls.push(
            mkToolCall('read_context_file', `@${cf.path}`, 'error', Date.now() - readT0, (err as Error).message, [
              cf.path,
            ]),
          );
        }
      }
    }

    // Read real SKILL.md guides pinned to this session so both Gemini and custom LLM loops enforce them
    const pinnedSkillGuides: Array<{ id: string; title: string; content: string }> = [];
    for (const skId of session.pinnedSkills.slice(0, 4)) {
      try {
        const skMeta = appState.skills.find((s) => s.id === skId);
        const disk = readSkillFilesFromDisk(ctx.workspaceRoot, skId);
        pinnedSkillGuides.push({
          id: skId,
          title: skMeta?.title || skId,
          content: disk.skillMdContent.slice(0, 1200),
        });
      } catch {
        // Skip catalog-only skill IDs without disk folder
      }
    }

    // Collect connected External Streamable HTTP & Local stdio MCP servers (session-pinned first)
    const externalMcpServers = appState.mcpServers
      .filter(
        (m) =>
          m.isExternal &&
          ((typeof m.endpointUrl === 'string' && m.endpointUrl.trim().length > 0) ||
            (m.transport === 'stdio' && typeof m.command === 'string' && m.command.trim().length > 0)),
      )
      .sort((a, b) => {
        const aPin = session.pinnedMcps.includes(a.id) ? 0 : 1;
        const bPin = session.pinnedMcps.includes(b.id) ? 0 : 1;
        return aPin - bPin;
      });
    const externalMcpSummaries = externalMcpServers.map((m) => ({
      id: m.id,
      url: m.endpointUrl || (m.command ? `stdio://${m.command}` : 'external-mcp'),
      tools: m.tools,
    }));

    const callExternalMcp = async (
      serverId: string,
      mcpToolName: string,
      mcpArgs: Record<string, unknown>,
    ): Promise<{ ok: boolean; status: 'ok' | 'error' | 'blocked'; output: string }> => {
      const targetSrv =
        externalMcpServers.find((m) => m.id === serverId || m.id.toLowerCase().includes(serverId.toLowerCase())) ??
        (externalMcpServers.length === 1 ? externalMcpServers[0] : undefined);
      if (!targetSrv || (!targetSrv.endpointUrl && !targetSrv.command)) {
        return {
          ok: false,
          status: 'error',
          output: `Внешний MCP-сервер «${serverId}» не найден среди подключённых (${externalMcpServers.map((m) => m.id).join(', ') || 'нет'}).`,
        };
      }
      const res =
        targetSrv.transport === 'stdio' && targetSrv.command
          ? await callStdioMcpTool({
              command: targetSrv.command,
              args: targetSrv.args ?? [],
              cwd: targetSrv.cwd ? resolveSessionRoot(ctx.workspaceRoot, targetSrv.cwd) : sessionRoot,
              toolName: mcpToolName,
              toolArgs: mcpArgs,
            })
          : await callRemoteMcpTool({
              url: targetSrv.endpointUrl!,
              toolName: mcpToolName,
              args: mcpArgs,
              privacyScope: appState.privacyScope,
              authEnvKey: targetSrv.authEnvKey,
            });
      if (!res.ok) {
        return {
          ok: false,
          status: res.error?.includes('PrivacyGate') || res.error?.includes('DCG') ? 'blocked' : 'error',
          output: res.error || res.contentText || 'Ошибка вызова внешнего MCP',
        };
      }
      return { ok: true, status: 'ok', output: res.contentText.slice(0, 3200) };
    };

    const callOmniMcp = async (
      mcpToolName: string,
      mcpArgs: Record<string, unknown>,
      serverHint?: string,
    ): Promise<{ ok: boolean; status: 'ok' | 'error' | 'blocked'; output: string }> => {
      if (!ctx.executeMcpTool) {
        return {
          ok: false,
          status: 'blocked',
          output: 'Встроенный обработчик executeLiveMcpTool не передан в RemoteBridgeServerContext.',
        };
      }
      try {
        const res = await ctx.executeMcpTool(mcpToolName, mcpArgs, serverHint);
        const text = typeof res === 'string' ? res : JSON.stringify(res, null, 2);
        return { ok: true, status: 'ok', output: text.slice(0, 3200) };
      } catch (err) {
        const msg = (err as Error).message || String(err);
        return {
          ok: false,
          status: msg.includes('Privacy') || msg.includes('SSRF') ? 'blocked' : 'error',
          output: msg,
        };
      }
    };

    const runCustomLoopTool = async (
      mode: 'plan' | 'ask' | 'mutate',
      providerName: string,
      onDiffCreated: () => void,
      name: string,
      args: Record<string, unknown>,
    ): Promise<{ ok: boolean; status: 'ok' | 'error' | 'blocked'; output: string; files?: string[] }> => {
      try {
        if (name === 'list_files') {
          const fd = fdFindFiles(sessionRoot, String(args.pattern ?? args.query ?? ''), {
            ext: typeof args.ext === 'string' ? args.ext : undefined,
            subDir: typeof args.subDir === 'string' && args.subDir.trim() ? args.subDir.trim() : undefined,
            maxResults: 30,
          });
          return {
            ok: true,
            status: 'ok',
            output: fd.files.map((f) => `${f.path} (${f.bytes} Б)`).join('\n') || '(пусто)',
            files: fd.files.map((f) => f.path),
          };
        }
        if (name === 'read_file') {
          const bat = batReadFile(sessionRoot, String(args.path ?? ''), Number(args.startLine ?? 1), Number(args.endLine ?? 90));
          return { ok: true, status: 'ok', output: bat.numberedPreview, files: [bat.file] };
        }
        if (name === 'search_code') {
          const rg = rgSearchWorkspace(sessionRoot, String(args.query ?? ''), {
            subDir: typeof args.subDir === 'string' ? args.subDir : '.',
            maxMatches: 20,
          });
          return {
            ok: true,
            status: 'ok',
            output: rg.matches.map((m) => `${m.file}:${m.line} — ${m.text}`).join('\n') || '(нет совпадений)',
            files: rg.matches.map((m) => m.file),
          };
        }
        if (name === 'git_status') {
          const gs = await getIdeGitStatus(sessionRoot);
          return {
            ok: true,
            status: 'ok',
            output: JSON.stringify({
              branch: gs.branch,
              clean: gs.clean,
              stagedCount: gs.stagedCount,
              changedFiles: gs.changedFiles.slice(0, 25),
            }),
          };
        }
        if (name === 'git_diff') {
          const relPath = typeof args.path === 'string' && args.path.trim() ? args.path.trim() : undefined;
          const staged = Boolean(args.staged);
          const diff = await getIdeGitDiff(sessionRoot, relPath, staged);
          return {
            ok: true,
            status: 'ok',
            output: diff.diff.slice(0, 3500) || '(нет изменений diff)',
            files: relPath ? [diff.path] : undefined,
          };
        }
        if (name === 'typecheck') {
          const tc = await runWorkspaceTypecheck(sessionRoot);
          return {
            ok: tc.ok,
            status: tc.ok ? 'ok' : 'error',
            output: `${tc.summary}\n${tc.diagnostics.slice(0, 12).join('\n')}`.trim(),
          };
        }
        if (name === 'test_run') {
          const tr = await runWorkspaceTests(sessionRoot, typeof args.testPath === 'string' ? args.testPath.trim() : undefined);
          return {
            ok: tr.ok,
            status: tr.ok ? 'ok' : 'error',
            output: `${tr.summary}\n${tr.stdout.slice(-1600) || tr.stderr.slice(0, 600)}`.trim(),
          };
        }
        if (name === 'read_skill') {
          const sk = readSkillFilesFromDisk(ctx.workspaceRoot, String(args.skillId ?? ''));
          return { ok: true, status: 'ok', output: sk.skillMdContent.slice(0, 2800), files: [`${sk.dirRel}/SKILL.md`] };
        }
        if (name === 'call_omni_mcp') {
          const mcpArgs =
            args.args && typeof args.args === 'object' && !Array.isArray(args.args)
              ? (args.args as Record<string, unknown>)
              : {};
          const serverHint = typeof args.serverHint === 'string' && args.serverHint.trim() ? args.serverHint.trim() : undefined;
          return callOmniMcp(String(args.toolName ?? ''), mcpArgs, serverHint);
        }
        if (name === 'call_external_mcp') {
          const mcpArgs =
            args.args && typeof args.args === 'object' && !Array.isArray(args.args)
              ? (args.args as Record<string, unknown>)
              : {};
          return callExternalMcp(String(args.serverId ?? ''), String(args.toolName ?? ''), mcpArgs);
        }
        if (name === 'set_plan' && Array.isArray(args.items)) {
          if (mode === 'ask') {
            return { ok: false, status: 'blocked', output: 'Инструмент set_plan недоступен в режиме ASK.' };
          }
          const todos = args.items.slice(0, 12).map((it, idx) => {
            const obj = (it ?? {}) as { title?: string; detail?: string };
            return {
              id: `todo-ai-${Date.now().toString(36)}-${idx}`,
              title: String(obj.title || `Шаг ${idx + 1}`),
              status: 'pending' as const,
              detail: obj.detail ? String(obj.detail) : undefined,
            };
          });
          setSessionTodos(bridgeState, session.id, todos);
          broadcastSessions();
          return { ok: true, status: 'ok', output: `План обновлён (${todos.length} шагов).` };
        }
        if (mode !== 'mutate') {
          return { ok: false, status: 'blocked', output: `Инструмент ${name} недоступен в режиме ${mode.toUpperCase()}.` };
        }
        if (session.permissionPolicy === 'read_only') {
          return { ok: false, status: 'blocked', output: 'Политика сессии read_only запрещает создание правок и запуск команд.' };
        }
        if (name === 'propose_edit') {
          const doc = readIdeFile(sessionRoot, String(args.path ?? '').trim());
          const editOld = String(args.oldText ?? args.searchText ?? '');
          const editNew = String(args.newText ?? args.replaceText ?? '');
          const editTitle = String(args.summary ?? args.title ?? `Правка от ${providerName}`);
          const edit = applySurgicalEdit(doc.content, editOld, editNew);
          if (!edit.ok) return { ok: false, status: 'error', output: edit.error || 'Не найден блок oldText' };
          const diff = deltaUnifiedDiff(doc.content, edit.content, `a/${doc.path}`, `b/${doc.path}`);
          addDiffProposal(bridgeState, session.id, {
            filePath: doc.path,
            title: editTitle,
            originalContent: doc.content,
            proposedContent: edit.content,
            unifiedDiff: diff.unifiedDiff,
            addedLines: diff.addedLines,
            removedLines: diff.removedLines,
          });
          broadcastSessions();
          onDiffCreated();
          return { ok: true, status: 'ok', output: `Создан DiffProposal для ${doc.path}:\n${diff.unifiedDiff.slice(0, 900)}`, files: [doc.path] };
        }
        if (name === 'create_file_proposal') {
          const rel = String(args.path ?? '').trim();
          const content = String(args.content ?? '');
          const createTitle = String(args.summary ?? args.title ?? `Новый файл от ${providerName}`);
          const safe = resolveSafeWorkspacePath(sessionRoot, rel);
          if (safe.rel.startsWith('.omni/') || safe.rel.startsWith('.playwright-cli/')) {
            return { ok: false, status: 'blocked', output: `Служебный путь ${safe.rel} запрещён.` };
          }
          if (fs.existsSync(safe.abs)) {
            return { ok: false, status: 'error', output: `Файл ${safe.rel} уже существует. Используйте read_file + propose_edit.` };
          }
          const diff = buildNewFileUnifiedDiff(safe.rel, content);
          addDiffProposal(bridgeState, session.id, {
            filePath: safe.rel,
            title: createTitle,
            originalContent: '',
            proposedContent: content,
            unifiedDiff: diff.unifiedDiff,
            addedLines: diff.addedLines,
            removedLines: 0,
          });
          broadcastSessions();
          onDiffCreated();
          return { ok: true, status: 'ok', output: `Создан DiffProposal для нового файла ${safe.rel} (+${diff.addedLines})`, files: [safe.rel] };
        }
        if (name === 'run_command') {
          const pty = await ctx.runSafePty(String(args.command ?? ''));
          if (!pty.allowed) {
            return { ok: false, status: 'blocked', output: `DCG Guard заблокировал (${pty.verdict}): ${pty.reason}` };
          }
          return {
            ok: pty.exitCode === 0,
            status: pty.exitCode === 0 ? 'ok' : 'error',
            output: `exit=${pty.exitCode}\n${pty.stdout || pty.stderr || '(пустой вывод)'}`,
          };
        }
        return { ok: false, status: 'error', output: `Неизвестный инструмент: ${name}` };
      } catch (err) {
        return { ok: false, status: 'error', output: (err as Error).message };
      }
    };

    try {
      // 1. Direct Slash Commands
      if (cleanPrompt.startsWith('/rg ')) {
        const query = cleanPrompt.slice(4).trim();
        toolName = 'rg-ripgrep';
        const rg = rgSearchWorkspace(ctx.workspaceRoot, query, { maxMatches: maxRgMatches });
        const matchedFiles = rg.matches.map((m) => m.file);
        const outText =
          rg.matches.length > 0
            ? rg.matches.map((m) => `${m.file}:${m.line} — ${m.text.trim().slice(0, 110)}`).join('\n')
            : '(совпадений нет)';
        toolCalls.push(mkToolCall('rg_search', query, 'ok', rg.durationMs, outText, matchedFiles));
        finalReply =
          rg.matches.length > 0
            ? `Найдено ${rg.matches.length} совпадений по «${query}» (${rg.filesScanned} файлов, ${rg.durationMs} мс):\n` +
              rg.matches.map((m) => `• ${m.file}:${m.line} — ${m.text.trim().slice(0, 120)}`).join('\n')
            : `Совпадений по «${query}» не найдено (просканировано ${rg.filesScanned} файлов за ${rg.durationMs} мс).`;
      } else if (cleanPrompt.startsWith('/fd')) {
        const pat = cleanPrompt.slice(3).trim();
        toolName = 'fd-finder';
        const fd = fdFindFiles(ctx.workspaceRoot, pat, { maxResults: 25 });
        toolCalls.push(
          mkToolCall(
            'fd_find',
            pat || '*',
            'ok',
            fd.durationMs,
            fd.files.map((f) => `${f.path} (${f.bytes} Б)`).join('\n'),
            fd.files.map((f) => f.path),
          ),
        );
        finalReply =
          `Найдено ${fd.files.length} файлов (всего ${fd.totalScanned}, ${fd.durationMs} мс):\n` +
          fd.files.map((f) => `• ${f.path} (${f.bytes} Б)`).join('\n');
      } else if (cleanPrompt.startsWith('/gitleaks')) {
        const sub = cleanPrompt.slice(9).trim() || 'src';
        toolName = 'gitleaks-scanner';
        const gl = gitleaksScanWorkspace(ctx.workspaceRoot, sub);
        const summary = `Просканировано ${gl.filesScanned} файлов за ${gl.durationMs} мс · Реальных утечек: ${gl.realRiskCount} · Тестовых паттернов: ${gl.findingsCount - gl.realRiskCount}`;
        toolCalls.push(mkToolCall('gitleaks_scan', sub, gl.realRiskCount > 0 ? 'error' : 'ok', gl.durationMs, summary));
        finalReply = `Gitleaks аудит (${sub}):\n${summary}`;
      } else if (cleanPrompt.startsWith('/bat ')) {
        const rel = cleanPrompt.slice(5).trim();
        toolName = 'bat-reader';
        const st = Date.now();
        const bat = batReadFile(ctx.workspaceRoot, rel, 1, 55);
        toolCalls.push(mkToolCall('bat_read', rel, 'ok', Date.now() - st, bat.numberedPreview.slice(0, 650), [rel]));
        finalReply = `Файл ${bat.file} (всего ${bat.totalLines} строк, первые 55):\n\n${bat.numberedPreview}`;
      } else if (cleanPrompt.startsWith('/diff ')) {
        const { filePath: rel, instruction } = parseDiffCommandArgs(cleanPrompt.slice(6));
        toolName = 'ai-diff-reviewer';
        if (!rel) {
          throw new Error('Укажите путь к файлу: /diff <путь> [инструкция]');
        }
        const emitStep = (trace: SessionToolCallTrace) => {
          broadcastToClients({ type: 'session:tool_step', sessionId: session.id, step: trace });
        };
        const aiDiff = await runRealAiDiffProposal({
          workspaceRoot: ctx.workspaceRoot,
          filePath: rel,
          instruction,
          coder: session.coder,
          onCreateDiffProposal: (input) => {
            const prop = addDiffProposal(bridgeState, session.id, input);
            broadcastSessions();
            return prop;
          },
        });
        toolCalls.push(aiDiff.toolTrace);
        emitStep(aiDiff.toolTrace);
        finalReply = aiDiff.summary;
      } else if (cleanPrompt === '/status') {
        toolName = 'omni-fleet-status';
        const pendingHitl = appState.approvals.filter((a) => a.status === 'pending').length;
        const activeAcc = appState.accounts.find((a) => a.status === 'active');
        finalReply = [
          `OmniAgents OS · Статус сессии и хоста (${bridgeState.hostId})`,
          `• Режим: ${session.executionMode.toUpperCase()} · Глубина: ${session.reasoningEffort} · Политика: ${session.permissionPolicy}`,
          `• Контекст: ${session.contextUsedTokens} / ${session.contextLimitTokens} ток. · @файлов: ${session.contextFiles.length}`,
          `• План: ${session.todos.filter((t) => t.status === 'done').length}/${session.todos.length} · Чекпоинтов: ${session.checkpoints.length} · Diff-патчей: ${session.diffProposals.length}`,
          `• WebSocket клиентов онлайн: ${clients.size} · HITL ожидают: ${pendingHitl}`,
          `• Активный аккаунт: ${activeAcc ? `${activeAcc.label} (${activeAcc.provider})` : 'локальный контур'}`,
        ].join('\n');
        toolCalls.push(mkToolCall('fleet_status', 'host', 'ok', 2, finalReply));
      } else if (cleanPrompt === '/help') {
        toolName = 'omni-commands-help';
        finalReply = [
          'Доступные живые команды агента:',
          '• /status — состояние сессии, контекста, узлов WS и HITL',
          '• /git — текущая ветка и изменённые файлы (real git status)',
          '• /branch [имя] — список веток или переключение/создание ветки',
          '• /typecheck — живая проверка TypeScript (tsc --noEmit)',
          '• /test [путь] — запуск реальных тестов (node:test)',
          '• /rg <запрос> — текстовый/regex поиск по коду (ripgrep)',
          '• /fd [маска] — поиск файлов в проекте',
          '• /bat <путь> — построчное чтение файла с номерами строк',
          '• /diff <путь> [инструкция] — создать DiffProposal патч с откатом',
          '• /gitleaks [папка] — аудит утечек ключей/токенов',
          '• /mcp [запрос] — список и поиск по встроенным и внешним MCP-серверам',
          '• /mcp run <tool> [json] — прямой запуск встроенного или внешнего MCP-инструмента',
          '• /skill <id|слово> — чтение реального SKILL.md с диска или поиск навыков',
          '• /coders — скан локальных CLI-бинарников, Ollama, конфигов и WS-демонов',
          '• /worktree [ветка] — список git worktree или изоляция сессии в отдельный worktree',
          '• /handoff <sessionId> <запрос> — P2P передача задачи другой агентной сессии',
          '• /dag <цель> — запуск 5-фазного автономного DAG-оркестратора',
          '• /research <тема> — OpenResearch по академическим источникам и коду',
          '• /compact — сжать контекст диалога с сохранением чекпоинта',
          '• !<команда> — выполнить shell-команду через DCG Guard (в Agent/Auto)',
        ].join('\n');
        toolCalls.push(mkToolCall('help_commands', 'list', 'ok', 1, finalReply));
      } else if (cleanPrompt === '/worktree' || cleanPrompt.startsWith('/worktree ')) {
        const argBranch = cleanPrompt.slice(9).trim();
        toolName = 'git-worktree-isolator';
        const wt0 = Date.now();
        if (!argBranch) {
          const listed = await listAgentWorktrees(ctx.workspaceRoot);
          finalReply = listed.gitAvailable
            ? [
                `Git Worktrees (активный корень сессии: ${session.worktreeSlug || 'main'}):`,
                ...listed.worktrees.map((w) => `• ${w.slug} [${w.branch}] -> ${w.relPath} (грязных: ${w.dirtyCount})`),
                'Совет: /worktree wt/feat-name создаст изолированный worktree и привяжет к сессии.',
              ].join('\n')
            : 'Git-репозиторий не инициализирован. Запустите `/worktree wt/sandbox` или нажмите «Создать Worktree» в панели сессии.';
          toolCalls.push(mkToolCall('worktree_list', 'git', listed.gitAvailable ? 'ok' : 'error', Date.now() - wt0, finalReply));
        } else {
          const created = await createAgentWorktree({
            workspaceRoot: ctx.workspaceRoot,
            branchName: argBranch,
            autoInitGitIfMissing: true,
          });
          if (created.ok) {
            session.workspaceDir = created.worktreePath;
            session.worktreeSlug = created.slug;
            session.worktreeBranch = created.branch;
            broadcastSessions();
          }
          finalReply = created.message;
          toolCalls.push(mkToolCall('worktree_create', argBranch, created.ok ? 'ok' : 'error', Date.now() - wt0, created.message));
        }
      } else if (cleanPrompt.startsWith('/handoff ')) {
        const rest = cleanPrompt.slice(9).trim();
        const spIdx = rest.indexOf(' ');
        const toSessionId = spIdx > 0 ? rest.slice(0, spIdx).trim() : '';
        const handoffPrompt = spIdx > 0 ? rest.slice(spIdx + 1).trim() : '';
        toolName = 'p2p-agent-handoff';
        const ht0 = Date.now();
        if (!toSessionId || !handoffPrompt) {
          throw new Error('Формат: /handoff <sessionId> <запрос>');
        }
        const targetSess = bridgeState.sessions.find((s) => s.id === toSessionId);
        if (!targetSess) {
          throw new Error(`Целевая сессия "${toSessionId}" не найдена`);
        }
        const p2p = recordP2PHandoff({
          workspaceRoot: ctx.workspaceRoot,
          fromSessionId: session.id,
          fromCoder: session.coder,
          toSessionId: targetSess.id,
          toCoder: targetSess.coder,
          prompt: handoffPrompt,
          contextExcerpt: session.messages.slice(-2).map((m) => `${m.role}: ${m.content.slice(0, 180)}`).join('\n'),
        });
        if (p2p.message.loopBlocked) {
          finalReply = `P2P Loop Guard заблокировал handoff (hop ${p2p.message.hopIndex}/${p2p.message.maxHops}).`;
          toolCalls.push(mkToolCall('p2p_handoff', `${session.id} -> ${targetSess.id}`, 'blocked', Date.now() - ht0, finalReply));
        } else {
          const execRes = await executeRemoteSessionPrompt({
            sessionId: targetSess.id,
            prompt: `[P2P Handoff от ${session.coder}/${session.id}] ${handoffPrompt}`,
            deviceName: `P2P Bridge (${session.coder})`,
          });
          finalReply = [
            `P2P Handoff доставлен: ${session.coder} (${session.id}) -> ${targetSess.coder} (${targetSess.id}) [hop ${p2p.message.hopIndex}/${p2p.message.maxHops}]`,
            execRes.message?.content ? `Ответ целевого агента:\n${execRes.message.content.slice(0, 900)}` : 'Задача поставлена в очередь целевой сессии.',
          ].join('\n\n');
          toolCalls.push(mkToolCall('p2p_handoff', `${session.id} -> ${targetSess.id}`, 'ok', Date.now() - ht0, finalReply));
        }
      } else if (cleanPrompt === '/git') {
        toolName = 'git-status-inspector';
        const gt0 = Date.now();
        const gs = await getIdeGitStatus(ctx.workspaceRoot);
        const changed = gs.changedFiles.map(
          (f) => `[${f.staged ? 'staged:' : ''}${f.status || 'M'}] ${f.path}`,
        );
        finalReply = [
          `Git статус (ветка: ${gs.branch || 'detached'}) · ${gs.clean ? 'чисто' : `изменений: ${changed.length} (staged: ${gs.stagedCount})`}`,
          ...(changed.length > 0 ? changed.slice(0, 20).map((line) => `• ${line}`) : ['• Рабочая директория чистая, незакоммиченных изменений нет.']),
        ].join('\n');
        toolCalls.push(mkToolCall('git_status', gs.branch || 'HEAD', 'ok', Date.now() - gt0, finalReply));
      } else if (cleanPrompt === '/branch' || cleanPrompt.startsWith('/branch ')) {
        const targetBranch = cleanPrompt.slice(7).trim();
        toolName = 'git-branch-manager';
        const gt0 = Date.now();
        if (!targetBranch) {
          const br = await listIdeGitBranches(ctx.workspaceRoot);
          finalReply = [
            `Git ветки (активная: ${br.current}):`,
            ...br.branches.map((b) => `• ${b === br.current ? '* ' : '  '}${b}`),
            'Совет: используйте /branch <имя>, чтобы переключиться или создать новую ветку.',
          ].join('\n');
          toolCalls.push(mkToolCall('git_branches', 'list', 'ok', Date.now() - gt0, finalReply));
        } else {
          const sw = await checkoutIdeGitBranch(ctx.workspaceRoot, targetBranch, true);
          finalReply = `Git ветка переключена: ${sw.branch}${sw.output ? ` (${sw.output})` : ''}.`;
          toolCalls.push(mkToolCall('git_checkout', targetBranch, sw.ok ? 'ok' : 'error', Date.now() - gt0, finalReply));
        }
      } else if (cleanPrompt === '/typecheck') {
        toolName = 'workspace-typecheck';
        const tcT0 = Date.now();
        const tc = await runWorkspaceTypecheck(ctx.workspaceRoot);
        finalReply = tc.ok
          ? `TypeScript проверка (tsc --noEmit): OK — 0 ошибок (${Date.now() - tcT0} мс).`
          : `TypeScript проверка (${tc.errorsCount} ошибок):\n${tc.diagnostics.slice(0, 15).map((d) => `• ${d}`).join('\n')}`;
        toolCalls.push(mkToolCall('tsc_no_emit', 'workspace', tc.ok ? 'ok' : 'error', Date.now() - tcT0, finalReply));
      } else if (cleanPrompt === '/test' || cleanPrompt.startsWith('/test ')) {
        const testPath = cleanPrompt.slice(5).trim() || undefined;
        toolName = 'workspace-test-runner';
        const trT0 = Date.now();
        const tr = await runWorkspaceTests(ctx.workspaceRoot, testPath);
        const tailLines = tr.stdout.trim().split('\n').slice(-8).join('\n');
        finalReply = `${tr.summary}\n${tailLines || tr.stderr.slice(0, 400)}`;
        toolCalls.push(mkToolCall('node_test', testPath || 'omni_engines.test.ts', tr.ok ? 'ok' : 'error', Date.now() - trT0, finalReply));
      } else if (cleanPrompt.startsWith('/mcp run ')) {
        const spec = cleanPrompt.slice(9).trim();
        const spaceIdx = spec.indexOf(' ');
        const targetName = (spaceIdx >= 0 ? spec.slice(0, spaceIdx) : spec).trim();
        const rawJson = spaceIdx >= 0 ? spec.slice(spaceIdx + 1).trim() : '';
        toolName = 'mcp-live-runner';
        const mt0 = Date.now();
        let parsedArgs: Record<string, unknown> = {};
        if (rawJson) {
          try {
            const parsed = JSON.parse(rawJson);
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
              parsedArgs = parsed as Record<string, unknown>;
            }
          } catch (e) {
            throw new Error(`Некорректный JSON аргументов для /mcp run: ${(e as Error).message}`);
          }
        }
        const matchedExt = externalMcpServers.find(
          (m) => m.id === targetName || m.tools.includes(targetName),
        );
        if (matchedExt && matchedExt.tools.includes(targetName)) {
          const extOut = await callExternalMcp(matchedExt.id, targetName, parsedArgs);
          finalReply = `MCP External (${matchedExt.id} · ${targetName}):\n${extOut.output}`;
          toolCalls.push(mkToolCall('call_external_mcp', `${matchedExt.id}:${targetName}`, extOut.status, Date.now() - mt0, extOut.output));
        } else {
          const matchedServer = appState.mcpServers.find(
            (m) => m.id === targetName || m.tools.includes(targetName),
          );
          const resolvedTool =
            targetName.startsWith('omni_') || !matchedServer
              ? targetName
              : matchedServer.tools[0] || targetName;
          const mcpOut = await callOmniMcp(resolvedTool, parsedArgs, matchedServer?.id);
          finalReply = mcpOut.ok
            ? `MCP ${resolvedTool} (${Date.now() - mt0} мс):\n${mcpOut.output}`
            : `Ошибка MCP ${resolvedTool}: ${mcpOut.output}`;
          toolCalls.push(mkToolCall('call_omni_mcp', resolvedTool, mcpOut.status, Date.now() - mt0, mcpOut.output));
        }
      } else if (cleanPrompt === '/mcp' || cleanPrompt.startsWith('/mcp ')) {
        const q = cleanPrompt.slice(4).trim().toLowerCase();
        toolName = 'mcp-registry-inspector';
        const matched = appState.mcpServers.filter(
          (m) =>
            !q ||
            m.id.toLowerCase().includes(q) ||
            m.capabilities.toLowerCase().includes(q) ||
            m.tools.some((t) => t.toLowerCase().includes(q)),
        );
        const extCount = appState.mcpServers.filter((m) => m.isExternal).length;
        finalReply = [
          `MCP-реестр: найдено ${matched.length} из ${appState.mcpServers.length} серверов (внешних HTTP: ${extCount})`,
          ...matched.slice(0, 12).map((m) => `• ${m.id} [${m.transport || 'builtin'}] — ${m.tools.slice(0, 4).join(', ')}`),
          'Запуск инструмента: /mcp run omni_ast_skeleton {"source":"pub fn ok() -> bool { true }"}',
          'Endpoint: /api/mcp/rpc (Streamable HTTP · 37+ инструментов)',
        ].join('\n');
        toolCalls.push(mkToolCall('mcp_discover', q || 'all', 'ok', 2, finalReply));
      } else if (cleanPrompt === '/skill' || cleanPrompt.startsWith('/skill ')) {
        const q = cleanPrompt.slice(6).trim();
        toolName = 'skill-disk-inspector';
        const st0 = Date.now();
        if (!q) {
          finalReply = [
            `Доступно навыков SKILL.md: ${appState.skills.length}`,
            ...appState.skills.slice(0, 15).map((s) => `• ${s.id} — ${s.title}`),
            'Используйте /skill <id> для чтения SKILL.md с диска.',
          ].join('\n');
          toolCalls.push(mkToolCall('skill_list', 'all', 'ok', Date.now() - st0, finalReply));
        } else {
          try {
            const diskSkill = readSkillFilesFromDisk(ctx.workspaceRoot, q);
            finalReply = `SKILL.md (${diskSkill.dirRel}):\n\n${diskSkill.skillMdContent.slice(0, 1400)}`;
            toolCalls.push(mkToolCall('skill_read', q, 'ok', Date.now() - st0, finalReply, [`${diskSkill.dirRel}/SKILL.md`]));
          } catch {
            const ql = q.toLowerCase();
            const hits = appState.skills.filter(
              (s) => s.id.toLowerCase().includes(ql) || s.title.toLowerCase().includes(ql) || s.keywords.some((k) => k.toLowerCase().includes(ql)),
            );
            finalReply =
              hits.length > 0
                ? `Найдены навыки по «${q}» (${hits.length}):\n` + hits.slice(0, 10).map((s) => `• ${s.id} — ${s.title}`).join('\n')
                : `Навык «${q}» не найден. Всего навыков: ${appState.skills.length}.`;
            toolCalls.push(mkToolCall('skill_search', q, hits.length > 0 ? 'ok' : 'error', Date.now() - st0, finalReply));
          }
        }
      } else if (cleanPrompt === '/coders') {
        toolName = 'coder-environment-scan';
        const ct0 = Date.now();
        const env = await detectLocalCoderEnvironment(ctx.workspaceRoot);
        const daemons = Array.from(clients).filter((c) => c.ws.readyState === WebSocket.OPEN && c.role === 'host_daemon');
        const configuredCoders = (['claude_code', 'codex', 'opencode', 'cursor', 'antigravity', 'omnicoder'] as RemoteCoderKind[])
          .map((c) => buildCoderIntegrationBundle({ coder: c, baseUrl: 'http://localhost:3000', workspaceRoot: ctx.workspaceRoot }))
          .filter((b) => b.alreadyConfigured)
          .map((b) => `${b.label} (${b.configRelPath})`);
        finalReply = [
          `Скан окружения кодеров (${env.platform}/${env.arch}, Node ${env.nodeVersion}):`,
          `• Найденные бинарники: ${env.binaries.filter((b) => b.installed).map((b) => b.bin).join(', ') || 'нет'}`,
          `• CLI-кодеры в PATH: ${env.binaries.filter((b) => b.category === 'coder' && b.installed).map((b) => b.bin).join(', ') || 'нет (используйте Host Daemon или API-провайдер)'}`,
          `• Ollama: ${env.ollama.reachable ? `онлайн (${env.ollama.models.length} моделей)` : `недоступна (${env.ollama.error || 'offline'})`}`,
          `• Подключённые WS Host Daemons: ${daemons.length}${daemons.length ? ` (${daemons.map((d) => d.deviceName).join(', ')})` : ''}`,
          `• Настроенные конфиги в проекте: ${configuredCoders.length ? configuredCoders.join(', ') : 'пока не записаны (откройте «Подключить кодер»)'}`,
        ].join('\n');
        toolCalls.push(mkToolCall('coder_env_scan', 'host', 'ok', Date.now() - ct0, finalReply));
      } else if (cleanPrompt.startsWith('/research ')) {
        const topic = cleanPrompt.slice(10).trim();
        toolName = 'openresearch-frankenstein';
        const stepMsg = appendRemoteSessionMessage(bridgeState, session.id, {
          role: 'tool',
          coder: session.coder,
          toolName,
          content: `Запуск OpenResearch по теме «${topic}» (arXiv / Semantic Scholar / Crossref / OpenAlex / PubMed)...`,
        });
        broadcastToClients({ type: 'session:message', sessionId: session.id, status: 'running', message: stepMsg });
        const rsT0 = Date.now();
        const dossier = await runOpenResearchFrankenstein({
          topic,
          workspaceRoot: ctx.workspaceRoot,
          privacyScope: appState.privacyScope,
          mode: appState.privacyScope === 'AIRGAPPED_LOCAL_ONLY' ? 'airgapped_local_codebase' : 'deep_academic_code',
        });
        toolCalls.push(
          mkToolCall(
            'openresearch_frankenstein',
            topic,
            'ok',
            Date.now() - rsT0,
            `Источников: ${dossier.metrics.totalSources}, Citation Coverage: ${dossier.metrics.citationCoveragePct}%`,
          ),
        );
        finalReply = [
          `OpenResearch завершён: «${dossier.topic}»`,
          `• Источников: ${dossier.metrics.totalSources} · Citation Coverage: ${dossier.metrics.citationCoveragePct}% · Средний trust: ${dossier.metrics.avgTrustScore}`,
          `• Тезисы:`,
          ...dossier.claims.slice(0, 4).map((c) => `  - [${c.evidenceGrade}] ${c.statement}`),
          `• ID досье: ${dossier.id}`,
        ].join('\n');
      } else if (cleanPrompt.startsWith('!')) {
        const cmd = cleanPrompt.slice(1).trim();
        toolName = 'dcg-pty-exec';
        if (session.permissionPolicy === 'read_only' || session.executionMode === 'plan' || session.executionMode === 'ask') {
          const reason = `Команда «${cmd}» заблокирована политикой сессии (режим=${session.executionMode}, права=${session.permissionPolicy}). Переключитесь в Agent/Auto и разрешите HITL.`;
          toolCalls.push(mkToolCall('dcg_pty_exec', cmd, 'blocked', 1, reason));
          finalReply = reason;
        } else {
          const pty = await ctx.runSafePty(cmd);
          if (!pty.allowed) {
            const msg = `DCG Guard заблокировал команду «${cmd}» (${pty.verdict}): ${pty.reason}. Создана карточка HITL-подтверждения.`;
            toolCalls.push(mkToolCall('dcg_pty_exec', cmd, 'blocked', pty.durationMs ?? 2, msg));
            finalReply = msg;
          } else {
            const out = pty.stdout || pty.stderr || '(пустой вывод)';
            toolCalls.push(mkToolCall('dcg_pty_exec', cmd, pty.exitCode === 0 ? 'ok' : 'error', pty.durationMs ?? 5, out));
            finalReply = `$ ${cmd} (exit=${pty.exitCode}, ${pty.durationMs} мс)\n${out}`;
          }
        }
      } else if (session.executionMode === 'plan' && !cleanPrompt.startsWith('/dag ') && !cleanPrompt.startsWith('/wave ')) {
        // PLAN MODE: Honor custom_provider autonomous read-only planner first, then Gemini loop, then local DAG planner
        toolName = 'plan-architect';
        let aiPlanned = false;
        // 1) OmniRoute Virtual Combo or explicit/matched custom LLM provider
        const isOmniRoutePlan =
          Boolean(ctx.getOmniRouteState) &&
          (session.providerId === 'prov-omniroute' || session.model.startsWith('omniroute/'));

        if (isOmniRoutePlan && ctx.getOmniRouteState && !cancelledSessions.has(session.id)) {
          const omniState = ctx.getOmniRouteState();
          const scored = scoreOmniRouteCandidates({
            omniState,
            providers: appState.llmProviders ?? [],
            models: appState.llmModels ?? [],
            requestedModel: session.model || omniState.config.defaultCombo,
            privacyScope: appState.privacyScope,
          })
            .candidates
            .filter((c) => c.eligible && c.providerId !== 'prov-omniroute')
            .slice(0, omniState.config.maxFallbackAttempts);

          for (let ci = 0; ci < scored.length && !aiPlanned && !cancelledSessions.has(session.id); ci++) {
            const cand = scored[ci];
            const candTarget = resolveSessionProviderTarget({
              providers: appState.llmProviders ?? [],
              models: appState.llmModels ?? [],
              preferredProviderId: cand.providerId,
              sessionModelId: cand.modelId,
            });
            if (!candTarget || !candTarget.hasKeyOrLocal) continue;
            const cStart = Date.now();
            const pLoop = await runProviderAutonomousLoop({
              target: candTarget,
              privacyScope: appState.privacyScope,
              coder: session.coder,
              executionMode: 'plan',
              permissionPolicy: 'read_only',
              reasoningEffort: session.reasoningEffort,
              customRules: session.customRules,
              pinnedSkillGuides,
              externalMcpSummaries,
              attachedSnippets,
              recentHistory: session.messages
                .filter((m) => m.role === 'user' || m.role === 'agent')
                .slice(-4)
                .map((m) => ({ role: m.role === 'user' ? 'user' : 'agent', content: m.content })),
              userPrompt: `${cleanPrompt}\n\nПроанализируй реальные файлы через инструменты и вызови set_plan с конкретными шагами (без правок на диске).`,
              isCancelled: () => cancelledSessions.has(session.id),
              onToolStep: (st) => {
                const tr = mkToolCall(st.tool, st.argsSummary, st.status, st.durationMs, st.output, st.files);
                toolCalls.push(tr);
                broadcastToClients({ type: 'session:tool_step', sessionId: session.id, step: tr });
              },
              executeTool: (name, args) =>
                runCustomLoopTool('plan', candTarget.provider.name, () => undefined, name, args),
            });
            const cLat = Date.now() - cStart;
            const is429 = /\b429\b|rate.?limit/i.test(pLoop.error || '');
            recordOmniRouteOutcome(omniState, cand.providerId, {
              ok: pLoop.ok,
              statusCode: pLoop.ok ? 200 : is429 ? 429 : 502,
              latencyMs: cLat,
              error: pLoop.error,
            });
            ctx.saveAppState();

            if (pLoop.ok) {
              aiPlanned = true;
              session.lastBackendUsed = `omniroute:${candTarget.provider.name}/${pLoop.modelUsed}`;
              finalReply = `Режим PLAN (OmniRoute → ${candTarget.provider.name} · ${pLoop.modelUsed} · попытка ${ci + 1}/${scored.length} · ${pLoop.roundsUsed} раунд.):\n\n${pLoop.reply}`;
            } else {
              const failTrace = mkToolCall(
                'omniroute_failover',
                `${candTarget.provider.name} (${cand.modelId})`,
                'error',
                cLat,
                pLoop.error || 'Candidate failed',
              );
              toolCalls.push(failTrace);
              broadcastToClients({ type: 'session:tool_step', sessionId: session.id, step: failTrace });
            }
          }
        }

        const planProvTarget =
          !isOmniRoutePlan &&
          (requestedBackend === 'custom_provider' || requestedBackend === 'auto') &&
          (appState.llmProviders?.length ?? 0) > 0
            ? resolveSessionProviderTarget({
                providers: appState.llmProviders ?? [],
                models: appState.llmModels ?? [],
                preferredProviderId: session.providerId,
                sessionModelId: session.model,
              })
            : null;
        if (!aiPlanned && planProvTarget && (requestedBackend === 'custom_provider' || (requestedBackend === 'auto' && planProvTarget.hasKeyOrLocal))) {
          const pLoop = await runProviderAutonomousLoop({
            target: planProvTarget,
            privacyScope: appState.privacyScope,
            coder: session.coder,
            executionMode: 'plan',
            permissionPolicy: 'read_only',
            reasoningEffort: session.reasoningEffort,
            customRules: session.customRules,
            pinnedSkillGuides,
            externalMcpSummaries,
            attachedSnippets,
            recentHistory: session.messages
              .filter((m) => m.role === 'user' || m.role === 'agent')
              .slice(-4)
              .map((m) => ({ role: m.role === 'user' ? 'user' : 'agent', content: m.content })),
            userPrompt: `${cleanPrompt}\n\nПроанализируй реальные файлы через инструменты и вызови set_plan с конкретными шагами (без правок на диске).`,
            isCancelled: () => cancelledSessions.has(session.id),
            onToolStep: (st) => {
              const tr = mkToolCall(st.tool, st.argsSummary, st.status, st.durationMs, st.output, st.files);
              toolCalls.push(tr);
              broadcastToClients({ type: 'session:tool_step', sessionId: session.id, step: tr });
            },
            executeTool: (name, args) =>
              runCustomLoopTool('plan', planProvTarget.provider.name, () => undefined, name, args),
          });
          if (pLoop.ok) {
            aiPlanned = true;
            session.lastBackendUsed = `provider:${planProvTarget.provider.name}/${pLoop.modelUsed}`;
            finalReply = `Режим PLAN (${planProvTarget.provider.name} · ${pLoop.roundsUsed} раунд. · ${pLoop.toolCallsCount} вызов.):\n\n${pLoop.reply}`;
          } else if (requestedBackend === 'custom_provider') {
            aiPlanned = true;
            session.lastBackendUsed = `provider_error:${planProvTarget.provider.name}`;
            finalReply = `Ошибка провайдера «${planProvTarget.provider.name}»: ${pLoop.error}`;
          }
        }
        if (!aiPlanned && (requestedBackend === 'auto' || requestedBackend === 'gemini_api') && process.env.GEMINI_API_KEY && appState.privacyScope === 'STANDARD_CLOUD_ALLOWED') {
          const loop = await runAutonomousAgentLoop({
            workspaceRoot: ctx.workspaceRoot,
            coder: session.coder,
            executionMode: 'plan',
            reasoningEffort: session.reasoningEffort,
            permissionPolicy: 'read_only',
            customRules: session.customRules,
            pinnedSkillGuides,
            externalMcpSummaries,
            onCallExternalMcp: callExternalMcp,
            onCallOmniMcp: callOmniMcp,
            userPrompt: `${cleanPrompt}\n\nПроанализируй реальные файлы репозитория через инструменты и вызови set_plan с конкретными шагами реализации (без правок на диске).`,
            attachedSnippets,
            recentHistory: session.messages
              .filter((m) => m.role === 'user' || m.role === 'agent')
              .slice(-4)
              .map((m) => ({ role: m.role === 'user' ? 'user' : 'agent', content: m.content })),
            isCancelled: () => cancelledSessions.has(session.id),
            onToolStep: (trace) => {
              toolCalls.push(trace);
              broadcastToClients({ type: 'session:tool_step', sessionId: session.id, step: trace });
            },
            onCreateDiffProposal: () => null,
            onSetTodos: (items) => {
              setSessionTodos(bridgeState, session.id, items);
              broadcastSessions();
            },
            onRunSafeCommand: async () => ({ allowed: false, verdict: 'PLAN_READ_ONLY', reason: 'Режим PLAN только для чтения' }),
          });
          if (loop.ok) {
            aiPlanned = true;
            session.lastBackendUsed = 'gemini_api';
            finalReply = `Режим PLAN (автономный анализ · ${loop.roundsUsed} раунд. · ${loop.toolCalls.length} вызов.):\n\n${loop.reply}`;
          }
        }
        if (!aiPlanned) {
          const pt0 = Date.now();
          const dag = buildAutonomousTaskDAG(cleanPrompt, {
            coder: session.coder,
            policyProfile: 'balanced_standard',
            privacyScope: appState.privacyScope,
          });
          const newTodos = dag.nodes.map((n, idx) => ({
            id: `todo-plan-${Date.now().toString(36)}-${idx}`,
            title: `[${n.phase}] ${n.tool.name}`,
            status: 'pending' as const,
            detail: `${n.tool.summary || n.tool.explanation || 'план без мутации диска'}`,
          }));
          setSessionTodos(bridgeState, session.id, newTodos);
          const skillsUsed = Array.from(new Set([...session.pinnedSkills, ...dag.routedSkillIds])).slice(0, 6);
          const mcpsUsed = Array.from(new Set([...session.pinnedMcps, ...dag.activatedMcpIds])).slice(0, 5);
          toolCalls.push(
            mkToolCall(
              'synthesize_plan_dag',
              cleanPrompt,
              'ok',
              Date.now() - pt0,
              `Построен план из ${newTodos.length} шагов (домен: ${dag.detectedDomain}). Навыки: ${skillsUsed.join(', ') || 'авто'}. MCP: ${mcpsUsed.join(', ') || 'авто'}.`,
              session.contextFiles.map((f) => f.path),
            ),
          );
          finalReply = [
            `Режим PLAN · Сформирован пошаговый план (${newTodos.length} пунктов, без изменения файлов):`,
            ...newTodos.map((t, i) => `  ${i + 1}. ${t.title}`),
            `• Активные навыки: ${skillsUsed.join(', ') || 'авто'} · MCP: ${mcpsUsed.join(', ') || 'авто'}`,
            `• Чек-лист загружен во вкладку «План» справа — запускайте отдельные пункты кнопкой ▶ или переключитесь в Agent/Auto.`,
          ].join('\n');
        }
      } else if (session.executionMode === 'ask' && !cleanPrompt.startsWith('/dag ') && !cleanPrompt.startsWith('/wave ')) {
        // ASK MODE: Honor custom_provider read-only tool loop first, then Gemini loop, then local ripgrep Q&A
        toolName = 'codebase-ask-qa';
        let answeredByLoop = false;
        const askProvTarget =
          (requestedBackend === 'custom_provider' || requestedBackend === 'auto') &&
          (appState.llmProviders?.length ?? 0) > 0
            ? resolveSessionProviderTarget({
                providers: appState.llmProviders ?? [],
                models: appState.llmModels ?? [],
                preferredProviderId: session.providerId,
                sessionModelId: session.model,
              })
            : null;
        if (askProvTarget && (requestedBackend === 'custom_provider' || (requestedBackend === 'auto' && askProvTarget.hasKeyOrLocal))) {
          const aLoop = await runProviderAutonomousLoop({
            target: askProvTarget,
            privacyScope: appState.privacyScope,
            coder: session.coder,
            executionMode: 'ask',
            permissionPolicy: 'read_only',
            reasoningEffort: session.reasoningEffort,
            customRules: session.customRules,
            pinnedSkillGuides,
            externalMcpSummaries,
            attachedSnippets,
            recentHistory: session.messages
              .filter((m) => m.role === 'user' || m.role === 'agent')
              .slice(-4)
              .map((m) => ({ role: m.role === 'user' ? 'user' : 'agent', content: m.content })),
            userPrompt: cleanPrompt,
            isCancelled: () => cancelledSessions.has(session.id),
            onToolStep: (st) => {
              const tr = mkToolCall(st.tool, st.argsSummary, st.status, st.durationMs, st.output, st.files);
              toolCalls.push(tr);
              broadcastToClients({ type: 'session:tool_step', sessionId: session.id, step: tr });
            },
            executeTool: (name, args) =>
              runCustomLoopTool('ask', askProvTarget.provider.name, () => undefined, name, args),
          });
          if (aLoop.ok) {
            answeredByLoop = true;
            session.lastBackendUsed = `provider:${askProvTarget.provider.name}/${aLoop.modelUsed}`;
            finalReply = `Режим ASK (${askProvTarget.provider.name} · ${aLoop.roundsUsed} раунд. · ${aLoop.toolCallsCount} вызов.):\n\n${aLoop.reply}`;
          } else if (requestedBackend === 'custom_provider') {
            answeredByLoop = true;
            session.lastBackendUsed = `provider_error:${askProvTarget.provider.name}`;
            finalReply = `Ошибка провайдера «${askProvTarget.provider.name}»: ${aLoop.error}`;
          }
        }
        if (!answeredByLoop && (requestedBackend === 'auto' || requestedBackend === 'gemini_api') && process.env.GEMINI_API_KEY && appState.privacyScope === 'STANDARD_CLOUD_ALLOWED') {
          const loop = await runAutonomousAgentLoop({
            workspaceRoot: ctx.workspaceRoot,
            coder: session.coder,
            executionMode: 'ask',
            reasoningEffort: session.reasoningEffort,
            permissionPolicy: 'read_only',
            customRules: session.customRules,
            pinnedSkillGuides,
            externalMcpSummaries,
            onCallExternalMcp: callExternalMcp,
            onCallOmniMcp: callOmniMcp,
            userPrompt: cleanPrompt,
            attachedSnippets,
            recentHistory: session.messages
              .filter((m) => m.role === 'user' || m.role === 'agent')
              .slice(-4)
              .map((m) => ({ role: m.role === 'user' ? 'user' : 'agent', content: m.content })),
            isCancelled: () => cancelledSessions.has(session.id),
            onToolStep: (trace) => {
              toolCalls.push(trace);
              broadcastToClients({ type: 'session:tool_step', sessionId: session.id, step: trace });
            },
            onCreateDiffProposal: () => null,
            onSetTodos: (items) => {
              setSessionTodos(bridgeState, session.id, items);
              broadcastSessions();
            },
            onRunSafeCommand: async () => ({ allowed: false, verdict: 'ASK_READ_ONLY', reason: 'Режим ASK только для чтения' }),
          });
          if (loop.ok) {
            answeredByLoop = true;
            session.lastBackendUsed = 'gemini_api';
            finalReply = `Режим ASK (${loop.roundsUsed} раунд. · ${loop.toolCalls.length} вызов. инструментов):\n\n${loop.reply}`;
          }
        }
        if (!answeredByLoop) {
          const keyword =
            cleanPrompt
              .replace(/[^\p{L}\p{N}_-]+/gu, ' ')
              .split(/\s+/)
              .filter((w) => w.length >= 4)
              .sort((a, b) => b.length - a.length)[0] || 'export';
          const rg = rgSearchWorkspace(ctx.workspaceRoot, keyword, { maxMatches: maxRgMatches });
          const trace = mkToolCall(
            'rg_context_lookup',
            keyword,
            'ok',
            rg.durationMs,
            rg.matches.slice(0, 10).map((m) => `${m.file}:${m.line} — ${m.text}`).join('\n') || '(нет совпадений)',
            rg.matches.map((m) => m.file),
          );
          toolCalls.push(trace);
          broadcastToClients({ type: 'session:tool_step', sessionId: session.id, step: trace });
          finalReply = [
            `Режим ASK (локальный поиск · глубина ${session.reasoningEffort}):`,
            `• По ключевому слову «${keyword}» найдено ${rg.matches.length} совпадений в ${rg.filesScanned} файлах:`,
            ...rg.matches.slice(0, 6).map((m) => `  - ${m.file}:${m.line} — ${m.text.slice(0, 110)}`),
            session.contextFiles.length > 0
              ? `• Прочитано прикреплённых @файлов: ${session.contextFiles.map((f) => f.path).join(', ')}`
              : '• Совет: прикрепите @файлы в панели контекста для прицельного разбора.',
          ].join('\n');
        }
      } else if (cleanPrompt.startsWith('/dag ') || cleanPrompt.startsWith('/wave ')) {
        // Explicit DAG Execution + live Todos update
        const goal = cleanPrompt.replace(/^\/(dag|wave)\s+/i, '').trim();
        toolName = 'autonomous-dag-orchestrator';
        const dag = buildAutonomousTaskDAG(goal, {
          coder: session.coder,
          policyProfile: 'balanced_standard',
          privacyScope: appState.privacyScope,
        });
        const todosInit = dag.nodes.map((n, idx) => ({
          id: `todo-dag-${Date.now().toString(36)}-${idx}`,
          title: `[${n.phase}] ${n.tool.name}`,
          status: 'pending' as const,
          detail: n.tool.summary || n.tool.explanation,
        }));
        setSessionTodos(bridgeState, session.id, todosInit);

        const planMsg = appendRemoteSessionMessage(bridgeState, session.id, {
          role: 'tool',
          coder: session.coder,
          toolName,
          content: `Синтезирован 5-фазный DAG (${dag.nodes.length} узлов, домен ${dag.detectedDomain}, усилие ${session.reasoningEffort}). Выполняю ${Math.min(maxDagSteps, dag.nodes.length)} шагов...`,
        });
        broadcastToClients({ type: 'session:message', sessionId: session.id, status: 'running', message: planMsg });
        broadcastSessions();

        const executedNodes = [...dag.nodes];
        const executedSummaries: string[] = [];
        const stepsLimit = Math.min(maxDagSteps, executedNodes.length);
        for (let i = 0; i < stepsLimit; i++) {
          if (cancelledSessions.has(session.id)) {
            updateSessionTodoStatus(bridgeState, session.id, todosInit[i].id, 'failed', 'Остановлено пользователем');
            break;
          }
          updateSessionTodoStatus(bridgeState, session.id, todosInit[i].id, 'in_progress');
          broadcastSessions();
          const out = await executeStepNode(executedNodes[i], {
            workspaceRoot: ctx.workspaceRoot,
            dagContext: dag,
          });
          executedNodes[i] = out;
          const okState = out.state === 'succeeded' || out.state === 'fallback_invoked';
          updateSessionTodoStatus(
            bridgeState,
            session.id,
            todosInit[i].id,
            okState ? 'done' : 'failed',
            `${out.tool.name} -> ${out.state}`,
            Math.round(out.durationMs ?? 0),
          );
          toolCalls.push(
            mkToolCall(
              out.tool.name,
              `${out.phase}: ${out.tool.summary || goal.slice(0, 60)}`,
              okState ? 'ok' : 'error',
              out.durationMs ?? 12,
              out.outputResult ? JSON.stringify(out.outputResult).slice(0, 500) : out.state,
            ),
          );
          executedSummaries.push(
            `  ${i + 1}. [${out.phase}] ${out.tool.name} -> ${out.state} (${Math.round(out.durationMs ?? 0)} мс)`,
          );
        }

        const merkle = computeDagMerkleRoot(executedNodes);
        dag.nodes = executedNodes;
        dag.merkleRootBlake3 = merkle;
        saveOrchestratorRun(ctx.workspaceRoot, {
          runId: `run-mob-${Date.now().toString(36)}`,
          dagId: dag.dagId,
          userPrompt: goal,
          detectedDomain: dag.detectedDomain,
          policyProfile: dag.policyProfile,
          coder: session.coder,
          stepsTotal: executedNodes.length,
          stepsSucceeded: executedNodes.filter((n) => n.state === 'succeeded').length,
          stepsFallback: executedNodes.filter((n) => n.state === 'fallback_invoked').length,
          totalDurationMs: executedNodes.reduce((acc, n) => acc + (n.durationMs ?? 0), 0),
          totalTokensUsed: executedNodes.reduce((acc, n) => acc + (n.tokensUsed ?? 0), 0),
          merkleRootBlake3: merkle,
          completedAt: new Date().toISOString(),
          dag,
        });
        finalReply = [
          `Авто-DAG выполнен для «${goal}» (усилие: ${session.reasoningEffort})`,
          `• Merkle-корень: ${merkle.slice(0, 20)}...`,
          `• Навыки: ${Array.from(new Set([...session.pinnedSkills, ...dag.routedSkillIds])).slice(0, 5).join(', ') || 'авто'}`,
          `• Выполненные шаги:`,
          ...executedSummaries,
        ].join('\n');
      } else {
        // AGENT / AUTO MODE: Real autonomous multi-step Gemini tool-calling loop with live WS step streaming,
        // real propose_edit DiffProposals, DCG-guarded run_command, and offline worker pipeline fallback.
        toolName = `remote-worker:${session.coder}`;
        if (session.customRules?.trim()) {
          const ruleTrace = mkToolCall(
            'session_rules_guard',
            `${session.customRules.trim().length} симв.`,
            'ok',
            1,
            session.customRules.trim().slice(0, 400),
          );
          toolCalls.push(ruleTrace);
          broadcastToClients({ type: 'session:tool_step', sessionId: session.id, step: ruleTrace });
        }

        let usedAutonomousLoop = false;
        let usedCustomProvider = false;
        let tokensSavedEst = 0;

        // Task-Aware Sub-Router + Spend Cap ($) resolution (claude-code-router + OmniRoute)
        let subRoute: TaskSubRouteResolution | null = null;
        if ((session.subRouterEnabled || typeof session.spendCapUsd === 'number') && ctx.getOmniRouteState) {
          subRoute = resolveTaskSubRoute({
            prompt: cleanPrompt,
            executionMode: session.executionMode,
            contextTokens: session.contextUsedTokens,
            sessionSpendUsd: session.metrics.estimatedCostUsd,
            spendCapUsd: session.spendCapUsd,
            omniState: ctx.getOmniRouteState(),
            providers: appState.llmProviders ?? [],
            models: appState.llmModels ?? [],
            privacyScope: appState.privacyScope,
          });
          const subTrace = mkToolCall(
            'task_subrouter',
            `${subRoute.taskType} -> ${subRoute.recommendedCombo}`,
            subRoute.capExceeded ? 'blocked' : 'ok',
            3,
            subRoute.reason,
          );
          toolCalls.push(subTrace);
          broadcastToClients({ type: 'session:tool_step', sessionId: session.id, step: subTrace });
        }

        // 1) OmniRoute Universal Gateway Multi-Candidate Auto-Failover OR Single Custom LLM Provider
        const isOmniRouteAgent =
          Boolean(ctx.getOmniRouteState) &&
          (session.providerId === 'prov-omniroute' || session.model.startsWith('omniroute/') || Boolean(session.subRouterEnabled));

        if (isOmniRouteAgent && ctx.getOmniRouteState && !cancelledSessions.has(session.id)) {
          const omniState = ctx.getOmniRouteState();
          const routedCombo = subRoute?.recommendedCombo || session.model || omniState.config.defaultCombo;
          const scored = scoreOmniRouteCandidates({
            omniState,
            providers: appState.llmProviders ?? [],
            models: appState.llmModels ?? [],
            requestedModel: routedCombo,
            privacyScope: subRoute?.capExceeded ? ('LOCAL_ONLY_PREFER' as PrivacyScope) : appState.privacyScope,
          })
            .candidates
            .filter((c) => c.eligible && c.providerId !== 'prov-omniroute' && (!subRoute?.capExceeded || c.isLocal))
            .slice(0, omniState.config.maxFallbackAttempts);

          const attemptSummaries: string[] = [];
          for (let ci = 0; ci < scored.length && !usedCustomProvider && !cancelledSessions.has(session.id); ci++) {
            const cand = scored[ci];
            const candTarget = resolveSessionProviderTarget({
              providers: appState.llmProviders ?? [],
              models: appState.llmModels ?? [],
              preferredProviderId: cand.providerId,
              sessionModelId: cand.modelId,
            });
            if (!candTarget || !candTarget.hasKeyOrLocal) continue;

            let customDiffsCreated = 0;
            const cStart = Date.now();
            const provRes = await runProviderAutonomousLoop({
              target: candTarget,
              privacyScope: appState.privacyScope,
              coder: session.coder,
              executionMode: session.executionMode,
              permissionPolicy: session.permissionPolicy,
              reasoningEffort: session.reasoningEffort,
              customRules: session.customRules,
              pinnedSkillGuides,
              externalMcpSummaries,
              attachedSnippets,
              recentHistory: session.messages
                .filter((m) => m.role === 'user' || m.role === 'agent')
                .slice(-6)
                .map((m) => ({ role: m.role === 'user' ? 'user' : 'agent', content: m.content })),
              userPrompt: cleanPrompt,
              isCancelled: () => cancelledSessions.has(session.id),
              onToolStep: (st) => {
                const tr = mkToolCall(st.tool, st.argsSummary, st.status, st.durationMs, st.output, st.files);
                toolCalls.push(tr);
                broadcastToClients({ type: 'session:tool_step', sessionId: session.id, step: tr });
              },
              executeTool: (name, args) =>
                runCustomLoopTool(
                  'mutate',
                  candTarget.provider.name,
                  () => {
                    customDiffsCreated += 1;
                  },
                  name,
                  args,
                ),
            });

            const cLat = Date.now() - cStart;
            const is429 = /\b429\b|rate.?limit/i.test(provRes.error || '');
            recordOmniRouteOutcome(omniState, cand.providerId, {
              ok: provRes.ok,
              statusCode: provRes.ok ? 200 : is429 ? 429 : 502,
              latencyMs: cLat,
              error: provRes.error,
            });
            ctx.saveAppState();

            if (provRes.ok) {
              usedCustomProvider = true;
              session.lastBackendUsed = `omniroute:${candTarget.provider.name}/${provRes.modelUsed}`;
              tokensSavedEst = provRes.toolCallsCount * 160 + customDiffsCreated * 300;
              const diffBadge =
                customDiffsCreated > 0
                  ? `\n\nСоздано Diff-патчей для проверки: ${customDiffsCreated}. Откройте вкладку «Diff».`
                  : '';
              const failoverNote = ci > 0 ? ` · failover после ${ci} сбоя` : '';
              finalReply =
                `Агент ${session.coder} [${session.executionMode.toUpperCase()} · OmniRoute → ${candTarget.provider.name} · ${provRes.modelUsed}${failoverNote} · ${provRes.roundsUsed} раунд. · ${provRes.durationMs} мс]:\n\n` +
                provRes.reply +
                diffBadge;
            } else {
              attemptSummaries.push(`${candTarget.provider.name} (${cand.modelId}): ${provRes.error || 'error'}`);
              const failTrace = mkToolCall(
                'omniroute_failover',
                `${candTarget.provider.name} -> next`,
                'error',
                cLat,
                provRes.error || 'Upstream error',
              );
              toolCalls.push(failTrace);
              broadcastToClients({ type: 'session:tool_step', sessionId: session.id, step: failTrace });
            }
          }

          if (!usedCustomProvider && requestedBackend === 'custom_provider') {
            usedCustomProvider = true;
            session.lastBackendUsed = 'omniroute:all_failed';
            finalReply =
              `OmniRoute не смог получить ответ ни от одного активного кандидата (${scored.length} пров.):\n` +
              (attemptSummaries.length > 0
                ? attemptSummaries.map((s) => `• ${s}`).join('\n')
                : '• Нет доступных кандидатов с ключом окружения или запущенным локальным сервером Ollama/llama.cpp.') +
              `\n\nОткройте «Sync/Switch → OmniRoute Шлюз» для диагностики Circuit Breaker и провайдеров.`;
          }
        }

        const providerTarget =
          !isOmniRouteAgent &&
          (requestedBackend === 'custom_provider' || requestedBackend === 'auto') &&
          (appState.llmProviders?.length ?? 0) > 0
            ? resolveSessionProviderTarget({
                providers: appState.llmProviders ?? [],
                models: appState.llmModels ?? [],
                preferredProviderId: session.providerId,
                sessionModelId: session.model,
              })
            : null;

        if (
          !usedCustomProvider &&
          providerTarget &&
          (requestedBackend === 'custom_provider' || (requestedBackend === 'auto' && providerTarget.hasKeyOrLocal)) &&
          !cancelledSessions.has(session.id)
        ) {
          let customDiffsCreated = 0;
          const provRes = await runProviderAutonomousLoop({
            target: providerTarget,
            privacyScope: appState.privacyScope,
            coder: session.coder,
            executionMode: session.executionMode,
            permissionPolicy: session.permissionPolicy,
            reasoningEffort: session.reasoningEffort,
            customRules: session.customRules,
            pinnedSkillGuides,
            externalMcpSummaries,
            attachedSnippets,
            recentHistory: session.messages
              .filter((m) => m.role === 'user' || m.role === 'agent')
              .slice(-6)
              .map((m) => ({ role: m.role === 'user' ? 'user' : 'agent', content: m.content })),
            userPrompt: cleanPrompt,
            isCancelled: () => cancelledSessions.has(session.id),
            onToolStep: (st) => {
              const tr = mkToolCall(st.tool, st.argsSummary, st.status, st.durationMs, st.output, st.files);
              toolCalls.push(tr);
              broadcastToClients({ type: 'session:tool_step', sessionId: session.id, step: tr });
            },
            executeTool: (name, args) =>
              runCustomLoopTool(
                'mutate',
                providerTarget.provider.name,
                () => {
                  customDiffsCreated += 1;
                },
                name,
                args,
              ),
          });

          if (provRes.ok) {
            usedCustomProvider = true;
            session.lastBackendUsed = `provider:${providerTarget.provider.name}/${provRes.modelUsed}`;
            tokensSavedEst = provRes.toolCallsCount * 160 + customDiffsCreated * 300;
            const diffBadge =
              customDiffsCreated > 0
                ? `\n\nСоздано Diff-патчей для проверки: ${customDiffsCreated}. Откройте вкладку «Diff».`
                : '';
            finalReply =
              `Агент ${session.coder} [${session.executionMode.toUpperCase()} · ${providerTarget.provider.name} · ${provRes.modelUsed} · ${provRes.roundsUsed} раунд. · ${provRes.toolCallsCount} вызов. · ${provRes.durationMs} мс]:\n\n` +
              provRes.reply +
              diffBadge;
          } else if (requestedBackend === 'custom_provider') {
            usedCustomProvider = true;
            session.lastBackendUsed = `provider_error:${providerTarget.provider.name}`;
            finalReply =
              `Ошибка обращения к выбранному провайдеру «${providerTarget.provider.name}» (${providerTarget.endpointUrl}):\n` +
              `${provRes.error}\n\nПроверьте API-ключ, базовый URL или доступность локального сервера во вкладке «Подключить кодер».`;
          }
        } else if (!usedCustomProvider && requestedBackend === 'custom_provider' && !providerTarget && !isOmniRouteAgent) {
          usedCustomProvider = true;
          session.lastBackendUsed = 'provider_missing';
          finalReply =
            `Для сессии выбран режим «Свой API-провайдер», но провайдер не выбран или отключён.\n` +
            `Откройте «Подключить кодер», выберите провайдер (OmniRoute / Ollama / OpenRouter / DeepSeek / OpenAI / Anthropic) и привяжите его к сессии.`;
        }

        // 2) Built-in autonomous Gemini tool-calling loop
        if (
          !usedCustomProvider &&
          !subRoute?.capExceeded &&
          (requestedBackend === 'auto' || requestedBackend === 'gemini_api') &&
          process.env.GEMINI_API_KEY &&
          appState.privacyScope === 'STANDARD_CLOUD_ALLOWED' &&
          !cancelledSessions.has(session.id)
        ) {
          const loop = await runAutonomousAgentLoop({
            workspaceRoot: sessionRoot,
            coder: session.coder,
            executionMode: session.executionMode,
            reasoningEffort: session.reasoningEffort,
            permissionPolicy: session.permissionPolicy,
            customRules: session.customRules,
            pinnedSkillGuides,
            externalMcpSummaries,
            onCallExternalMcp: callExternalMcp,
            onCallOmniMcp: callOmniMcp,
            userPrompt: cleanPrompt,
            attachedSnippets,
            recentHistory: session.messages
              .filter((m) => m.role === 'user' || m.role === 'agent')
              .slice(-4)
              .map((m) => ({ role: m.role === 'user' ? 'user' : 'agent', content: m.content })),
            isCancelled: () => cancelledSessions.has(session.id),
            onToolStep: (trace) => {
              toolCalls.push(trace);
              broadcastToClients({ type: 'session:tool_step', sessionId: session.id, step: trace });
            },
            onCreateDiffProposal: (input) => {
              const prop = addDiffProposal(bridgeState, session.id, input);
              broadcastSessions();
              return prop;
            },
            onSetTodos: (items) => {
              setSessionTodos(bridgeState, session.id, items);
              broadcastSessions();
            },
            onRunSafeCommand: async (command) => ctx.runSafePty(command),
          });
          if (loop.ok) {
            usedAutonomousLoop = true;
            session.lastBackendUsed = 'gemini_api';
            tokensSavedEst = loop.toolCalls.length * 180 + loop.createdDiffIds.length * 320;
            const diffBadge =
              loop.createdDiffIds.length > 0
                ? `\n\nСоздано Diff-патчей для проверки: ${loop.createdDiffIds.length}. Откройте карточку Diff ниже или вкладку «Diff & Откат».`
                : '';
            finalReply =
              `Агент ${session.coder} [${session.executionMode.toUpperCase()} · Gemini API · ${loop.roundsUsed} раунд. · ${loop.toolCalls.length} вызов.]:\n\n` +
              loop.reply +
              diffBadge;
          }
        } else if (!usedCustomProvider && requestedBackend === 'gemini_api') {
          usedCustomProvider = true;
          session.lastBackendUsed = 'gemini_unavailable';
          finalReply =
            appState.privacyScope !== 'STANDARD_CLOUD_ALLOWED'
              ? `Режим Gemini API заблокирован PrivacyGate (${appState.privacyScope}). Переключите PrivacyGate или выберите локального провайдера.`
              : `GEMINI_API_KEY не задан на сервере. Подключите свой API-провайдер или локальный CLI-демон во вкладке «Подключить кодер».`;
        }

        if (!usedAutonomousLoop && !usedCustomProvider) {
          session.lastBackendUsed = 'local_pipeline';
          const dag = buildAutonomousTaskDAG(cleanPrompt, {
            coder: session.coder,
            policyProfile: session.executionMode === 'auto' ? 'ultra_fast_local' : 'balanced_standard',
            privacyScope: appState.privacyScope,
          });
          const mergedSkills = Array.from(new Set([...session.pinnedSkills, ...dag.routedSkillIds])).slice(0, 6);
          const mergedMcps = Array.from(new Set([...session.pinnedMcps, ...dag.activatedMcpIds])).slice(0, 5);
          const routeTrace = mkToolCall(
            'skill_mcp_router',
            `mode=${session.executionMode} effort=${session.reasoningEffort}`,
            'ok',
            8,
            `Навыки (${mergedSkills.length}): ${mergedSkills.join(', ') || 'авто'}\nMCP (${mergedMcps.length}): ${mergedMcps.join(', ') || 'авто'}`,
          );
          toolCalls.push(routeTrace);
          broadcastToClients({ type: 'session:tool_step', sessionId: session.id, step: routeTrace });

          if (cancelledSessions.has(session.id)) {
            throw new Error('Выполнение остановлено пользователем');
          }

          const project = appState.projects[0];
          const report = await executeRealWorkerPipeline({
            workspaceRoot: sessionRoot,
            title: cleanPrompt,
            project: project as never,
            coder: session.coder,
            modelId: session.model,
            providerId: 'prov-ollama',
            slashCommand: null,
            privacyScope: appState.privacyScope,
            skills: appState.skills,
            mcpServers: appState.mcpServers,
            routedSkillIds: mergedSkills.slice(0, 4),
          });
          tokensSavedEst = report.tokensSavedEst;
          for (const to of (report.toolOutputs ?? []).slice(0, 4)) {
            const tr = mkToolCall(
              to.tool,
              cleanPrompt.slice(0, 64),
              to.exitCode === 0 ? 'ok' : 'error',
              to.durationMs,
              to.output || `exit=${to.exitCode}`,
              report.matchedFiles?.slice(0, 6),
            );
            toolCalls.push(tr);
            broadcastToClients({ type: 'session:tool_step', sessionId: session.id, step: tr });
          }
          if (session.todos.length === 0 && report.timeline.length > 0) {
            setSessionTodos(
              bridgeState,
              session.id,
              report.timeline.slice(0, 5).map((st, idx) => ({
                id: `todo-wk-${Date.now().toString(36)}-${idx}`,
                title: `${st.phase}: ${st.detail.slice(0, 72)}`,
                status: st.status === 'done' ? 'done' : 'pending',
                detail: st.detail,
              })),
            );
          }
          const stepLines = report.timeline.slice(0, 5).map((st) => `• [${st.status}] ${st.phase}: ${st.detail}`);
          finalReply = [
            `Агент ${session.coder} [${session.executionMode.toUpperCase()} · локальный конвейер, экономия ~${report.tokensSavedEst} ток.]:`,
            ...stepLines,
            `Итог: ${report.summaryText}`,
          ]
            .filter(Boolean)
            .join('\n');
        }

        recordSessionRunMetrics(bridgeState, session.id, {
          toolCalls: toolCalls.length,
          durationMs: Date.now() - t0,
          tokensSavedEst,
          usedCloudLlm: usedAutonomousLoop || (usedCustomProvider && Boolean(subRoute?.estimatedCostUsd && subRoute.estimatedCostUsd > 0)),
        });
      }
    } catch (err) {
      finalReply = `Выполнение завершено с замечанием: ${(err as Error).message}`;
      toolCalls.push(mkToolCall(toolName, cleanPrompt.slice(0, 80), 'error', Date.now() - t0, (err as Error).message));
    }

    const durationMs = Date.now() - t0;
    if (session.metrics.totalToolCalls === 0 || toolCalls.length > 0) {
      if (toolName !== `remote-worker:${session.coder}`) {
        recordSessionRunMetrics(bridgeState, session.id, {
          toolCalls: toolCalls.length,
          durationMs,
          tokensSavedEst: Math.round(toolCalls.length * 140),
          usedCloudLlm: toolCalls.some((tc) => tc.tool.includes('gemini')),
        });
      }
    }
    const proofBlake3 = blake3Hex(`${session.id}:${cleanPrompt}:${finalReply}`).slice(0, 24);
    session.status = 'idle';
    const agentMsg = appendRemoteSessionMessage(bridgeState, session.id, {
      role: 'agent',
      coder: session.coder,
      toolName,
      durationMs,
      proofBlake3,
      toolCalls,
      content: finalReply,
    });
    saveRemoteBridgeState(bridgeState);

    broadcastToClients({
      type: 'session:message',
      sessionId: session.id,
      status: 'idle',
      message: agentMsg,
    });
    broadcastToClients({
      type: 'sessions:updated',
      sessions: bridgeState.sessions,
      savedMacros: bridgeState.savedMacros,
    });

    ctx.broadcastFleetEvent({
      level: 'ok',
      step: 'remote-agent-done',
      message: `Агент ${session.coder} [${session.executionMode}] завершил задачу (${durationMs} мс, ${toolCalls.length} вызовов, BLAKE3 ${proofBlake3.slice(0, 10)})`,
    });

    // Automatically drain follow-up prompt queue if user queued tasks while agent was busy
    if (!cancelledSessions.has(session.id) && session.promptQueue.length > 0) {
      const nextQueued = dequeueSessionPrompt(bridgeState, session.id);
      if (nextQueued) {
        broadcastSessions();
        setTimeout(() => {
          void executeRemoteSessionPrompt({
            sessionId: session.id,
            prompt: nextQueued,
            deviceName: `${params.deviceName} (очередь)`,
          });
        }, 120);
      }
    }

    return { forwardedToDaemon: false, session, message: agentMsg };
  };

  // --- WebSocket Upgrade on /ws/remote ONLY (zero conflict with Vite middleware) ---
  httpServer.on('upgrade', (req, socket, head) => {
    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      if (url.pathname !== '/ws/remote') {
        return;
      }
      const tokenParam = url.searchParams.get('token') || '';
      const device = verifyDeviceToken(bridgeState, tokenParam);
      if (!device) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req, device);
      });
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', (ws: WebSocket, _req: http.IncomingMessage, device: PairedDevice) => {
    const client: LiveSocketClient = {
      ws,
      deviceId: device.id,
      deviceName: device.name,
      role: device.role,
      persona: device.persona,
      connectedAt: new Date().toISOString(),
      lastPongAt: Date.now(),
    };
    clients.add(client);
    device.online = true;
    device.lastSeenAt = new Date().toISOString();
    saveRemoteBridgeState(bridgeState);

    ws.send(
      JSON.stringify({
        type: 'hello',
        hostId: bridgeState.hostId,
        device: { id: device.id, name: device.name, role: device.role, persona: device.persona },
        sessions: bridgeState.sessions,
        liveWsClientsCount: clients.size,
      }),
    );

    broadcastToClients({
      type: 'presence:update',
      liveWsClientsCount: clients.size,
      deviceId: device.id,
      deviceName: device.name,
      online: true,
    });

    ws.on('pong', () => {
      client.lastPongAt = Date.now();
    });

    ws.on('message', async (rawBuf) => {
      try {
        const msg = JSON.parse(rawBuf.toString('utf-8')) as Record<string, unknown>;
        const type = String(msg.type || '');

        if (type === 'ping') {
          ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
          return;
        }

        if (type === 'daemon:register') {
          client.role = 'host_daemon';
          client.daemonCoder = (msg.coder as RemoteCoderKind) || 'claude_code';
          client.daemonCwd = String(msg.cwd || '');
          client.daemonAgentCmd = typeof msg.agentCmd === 'string' ? msg.agentCmd : undefined;
          device.role = 'host_daemon';
          device.attachedCoders = [client.daemonCoder];
          const existing = bridgeState.sessions.find((s) => s.daemonDeviceId === device.id);
          if (!existing) {
            createRemoteSession(bridgeState, {
              title: `External ${client.daemonCoder} @ ${String(msg.hostname || device.name)}`,
              coder: client.daemonCoder,
              workspaceDir: client.daemonCwd || ctx.workspaceRoot,
              daemonDeviceId: device.id,
            });
          }
          broadcastSessions();
          return;
        }

        if (type === 'daemon:pong' && msg.nonce) {
          const nonce = String(msg.nonce);
          const pending = pendingDaemonPings.get(nonce);
          if (pending) {
            pendingDaemonPings.delete(nonce);
            pending.resolve(Math.max(1, Date.now() - pending.startedAt));
          }
          return;
        }

        if (type === 'daemon:chunk' && msg.sessionId && msg.chunk) {
          broadcastToClients({
            type: 'session:chunk',
            sessionId: String(msg.sessionId),
            chunk: String(msg.chunk),
            fromDaemon: device.name,
          });
          return;
        }

        if (type === 'daemon:done' && msg.sessionId) {
          const sid = String(msg.sessionId);
          const sess = bridgeState.sessions.find((s) => s.id === sid);
          if (sess) {
            sess.status = 'idle';
            const outText = String(msg.output || '').trim() || '(внешний CLI-демон завершил работу без вывода)';
            const doneMsg = appendRemoteSessionMessage(bridgeState, sid, {
              role: 'agent',
              coder: sess.coder,
              toolName: `host-daemon:${device.name}`,
              proofBlake3: blake3Hex(`${sid}:${outText}`).slice(0, 24),
              content: outText,
              toolCalls: [mkToolCall(`daemon:${sess.coder}`, sess.workspaceDir, 'ok', 15, outText.slice(0, 600))],
            });
            broadcastSessions();
            broadcastToClients({
              type: 'session:message',
              sessionId: sid,
              status: 'idle',
              message: doneMsg,
            });
          }
          return;
        }

        if (type === 'session:send') {
          const sessionId = String(msg.sessionId || bridgeState.sessions[0]?.id || '');
          const prompt = String(msg.prompt || '');
          const overrideCoder = msg.coder ? (String(msg.coder) as RemoteCoderKind) : undefined;
          await executeRemoteSessionPrompt({
            sessionId,
            prompt,
            deviceName: client.deviceName,
            overrideCoder,
          });
          return;
        }

        if (type === 'pty:exec') {
          const command = String(msg.command || '').trim();
          const result = await ctx.runSafePty(command);
          const entry = {
            id: `pty-${crypto.randomBytes(3).toString('hex')}`,
            command,
            deviceName: client.deviceName,
            ts: new Date().toISOString(),
            ...result,
          };
          broadcastToClients({ type: 'pty:result', entry });
          return;
        }

        if (type === 'hitl:decision') {
          const approvalId = String(msg.approvalId || '');
          const decision = msg.decision === 'approved' ? 'approved' : 'rejected';
          const out = ctx.decideApproval(approvalId, decision);
          if (out.ok) {
            broadcastToClients({
              type: 'hitl:updated',
              approvalId,
              decision,
              byDevice: client.deviceName,
            });
          }
          return;
        }
      } catch (err) {
        ws.send(JSON.stringify({ type: 'error', message: (err as Error).message }));
      }
    });

    ws.on('close', () => {
      clients.delete(client);
      syncOnlineFlags();
      saveRemoteBridgeState(bridgeState);
      broadcastToClients({
        type: 'presence:update',
        liveWsClientsCount: clients.size,
        deviceId: device.id,
        deviceName: device.name,
        online: device.online,
      });
    });
  });

  const heartbeat = setInterval(() => {
    for (const c of clients) {
      if (c.ws.readyState === WebSocket.OPEN) {
        c.ws.ping();
      } else {
        clients.delete(c);
      }
    }
  }, 25_000);
  heartbeat.unref?.();

  // --- REST API Endpoints for Remote Control Bridge ---
  app.get('/api/remote/status', (req, res) => {
    const persona = req.query.persona === 'opencode_mobile' ? 'opencode_mobile' : 'antigravity_mobile';
    const providedToken = typeof req.query.deviceToken === 'string' ? req.query.deviceToken.trim() : '';
    const status = buildPublicStatus(resolveRequestBaseUrl(req), persona);
    const providedTokenValid = providedToken ? Boolean(verifyDeviceToken(bridgeState, providedToken)) : true;
    res.json({ ...status, providedTokenValid });
  });

  app.get('/api/remote/workspace-files', (req, res) => {
    const q = String(req.query.q || '').trim();
    const limit = Math.max(5, Math.min(60, Number(req.query.limit ?? 30)));
    const fd = fdFindFiles(ctx.workspaceRoot, q, { maxResults: limit });
    res.json({
      ok: true,
      query: q,
      totalScanned: fd.totalScanned,
      durationMs: fd.durationMs,
      files: fd.files,
    });
  });

  app.get('/api/remote/workspace-recent', (req, res) => {
    const limit = Math.max(4, Math.min(30, Number(req.query.limit ?? 14)));
    const files = scanWorkspaceRecentFiles(ctx.workspaceRoot, limit);
    res.json({ ok: true, files });
  });

  app.post('/api/remote/macros', (req, res) => {
    const macro = addSavedMacro(bridgeState, {
      command: String(req.body?.command || ''),
      title: String(req.body?.title || ''),
      prompt: String(req.body?.prompt || ''),
    });
    if (!macro) {
      res.status(400).json({ error: 'Укажите команду (например /audit) и текст шаблона' });
      return;
    }
    broadcastSessions();
    res.json({ ok: true, macro, savedMacros: bridgeState.savedMacros });
  });

  app.delete('/api/remote/macros/:id', (req, res) => {
    const ok = deleteSavedMacro(bridgeState, String(req.params.id || ''));
    if (!ok) {
      res.status(404).json({ error: 'Макрос не найден' });
      return;
    }
    broadcastSessions();
    res.json({ ok: true, savedMacros: bridgeState.savedMacros });
  });

  app.post('/api/remote/broadcast', async (req, res) => {
    try {
      const ids: string[] = Array.isArray(req.body?.sessionIds)
        ? req.body.sessionIds.map(String).filter(Boolean).slice(0, 6)
        : [];
      const prompt = String(req.body?.prompt || '').trim();
      const deviceName = String(req.body?.deviceName || 'OmniAgents Broadcast');
      if (ids.length === 0 || !prompt) {
        res.status(400).json({ error: 'Выберите хотя бы одну сессию и введите запрос' });
        return;
      }
      const results = await Promise.allSettled(
        ids.map((sid: string) =>
          executeRemoteSessionPrompt({
            sessionId: sid,
            prompt,
            deviceName: `${deviceName} (Broadcast ×${ids.length})`,
          }),
        ),
      );
      const succeeded = results.filter((r) => r.status === 'fulfilled').length;
      res.json({ ok: true, dispatched: ids.length, succeeded, sessions: bridgeState.sessions });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.get('/api/remote/file-raw', (req, res) => {
    try {
      const relPath = String(req.query.path || '').trim();
      const safe = resolveSafeWorkspacePath(ctx.workspaceRoot, relPath);
      if (!fs.existsSync(safe.abs) || fs.statSync(safe.abs).isDirectory()) {
        res.status(404).json({ error: `Файл не найден: ${relPath}` });
        return;
      }
      const stat = fs.statSync(safe.abs);
      if (stat.size > 160_000) {
        res.status(400).json({ error: 'Файл превышает лимит 160 КБ для inline-diff редактора' });
        return;
      }
      const content = fs.readFileSync(safe.abs, 'utf-8');
      res.json({
        ok: true,
        path: safe.rel,
        bytes: stat.size,
        lines: content.split('\n').length,
        content,
      });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/remote/pair/create', (req, res) => {
    const ttlMinutes = Math.max(5, Math.min(180, Number(req.body?.ttlMinutes ?? 60)));
    const persona: MobilePersona =
      req.body?.persona === 'opencode_mobile' ? 'opencode_mobile' : 'antigravity_mobile';
    bridgeState.activeTicket = createPairingTicket(ttlMinutes);
    saveRemoteBridgeState(bridgeState);
    const status = buildPublicStatus(resolveRequestBaseUrl(req), persona);
    broadcastToClients({
      type: 'pairing:rotated',
      pin: bridgeState.activeTicket.pin,
      expiresAt: bridgeState.activeTicket.expiresAt,
    });
    res.json(status);
  });

  app.post('/api/remote/pair/claim', (req, res) => {
    const result = claimPairingTicket(bridgeState, {
      pin: typeof req.body?.pin === 'string' ? req.body.pin : undefined,
      pairingToken: typeof req.body?.pairingToken === 'string' ? req.body.pairingToken : undefined,
      deviceName: typeof req.body?.deviceName === 'string' ? req.body.deviceName : 'OmniMobile Phone',
      role: req.body?.role === 'host_daemon' || req.body?.role === 'desktop_client' ? req.body.role : 'mobile_client',
      persona: req.body?.persona === 'opencode_mobile' ? 'opencode_mobile' : 'antigravity_mobile',
      userAgent: String(req.headers['user-agent'] || req.body?.userAgent || 'unknown'),
      hostPlatform: typeof req.body?.hostPlatform === 'string' ? req.body.hostPlatform : undefined,
      attachedCoders: Array.isArray(req.body?.attachedCoders) ? req.body.attachedCoders : undefined,
    });
    if (!result.ok || !result.device || !result.deviceToken) {
      res.status(401).json({ error: result.error || 'Сопряжение отклонено' });
      return;
    }
    saveRemoteBridgeState(bridgeState);
    broadcastToClients({
      type: 'devices:updated',
      liveWsClientsCount: clients.size,
    });
    const baseUrl = resolveRequestBaseUrl(req);
    const bundle = buildMobilePairingBundle(baseUrl, bridgeState.activeTicket, result.device.persona);
    res.json({
      ok: true,
      device: result.device,
      deviceToken: result.deviceToken,
      wsUrl: bundle.wsUrl,
      hostId: bridgeState.hostId,
    });
  });

  app.delete('/api/remote/devices/:id', (req, res) => {
    const deviceId = String(req.params.id || '');
    const ok = revokePairedDevice(bridgeState, deviceId);
    if (!ok) {
      res.status(400).json({ error: 'Нельзя отозвать локальный хост или устройство не найдено' });
      return;
    }
    for (const c of clients) {
      if (c.deviceId === deviceId) {
        c.ws.close(4003, 'Device revoked');
        clients.delete(c);
      }
    }
    saveRemoteBridgeState(bridgeState);
    broadcastToClients({ type: 'devices:updated', liveWsClientsCount: clients.size });
    res.json({ ok: true, devices: bridgeState.devices });
  });

  app.get('/api/remote/sessions', (_req, res) => {
    res.json({ sessions: bridgeState.sessions });
  });

  app.post('/api/remote/sessions', (req, res) => {
    const allowedCoders: RemoteCoderKind[] = ['antigravity', 'opencode', 'claude_code', 'cursor', 'codex', 'omnicoder'];
    const coder: RemoteCoderKind = allowedCoders.includes(req.body?.coder) ? req.body.coder : 'antigravity';
    const allowedModes: ExecutionMode[] = ['plan', 'agent', 'auto', 'ask'];
    const executionMode: ExecutionMode = allowedModes.includes(req.body?.executionMode) ? req.body.executionMode : 'agent';
    const allowedEfforts: ReasoningEffort[] = ['low', 'medium', 'high'];
    const reasoningEffort: ReasoningEffort = allowedEfforts.includes(req.body?.reasoningEffort)
      ? req.body.reasoningEffort
      : 'medium';
    const allowedPolicies: PermissionPolicy[] = ['ask_hitl', 'auto_read', 'read_only'];
    const permissionPolicy: PermissionPolicy = allowedPolicies.includes(req.body?.permissionPolicy)
      ? req.body.permissionPolicy
      : 'ask_hitl';
    const session = createRemoteSession(bridgeState, {
      title: typeof req.body?.title === 'string' ? req.body.title : undefined,
      coder,
      persona: req.body?.persona === 'opencode_mobile' ? 'opencode_mobile' : 'antigravity_mobile',
      model: typeof req.body?.model === 'string' ? req.body.model : undefined,
      workspaceDir: ctx.workspaceRoot,
      executionMode,
      reasoningEffort,
      permissionPolicy,
    });
    broadcastSessions();
    res.json({ ok: true, session, sessions: bridgeState.sessions });
  });

  app.post('/api/remote/sessions/:id/send', async (req, res) => {
    try {
      const sessionId = String(req.params.id || '');
      const prompt = String(req.body?.prompt || '');
      const deviceName = String(req.body?.deviceName || 'OmniAgents Desktop');
      const overrideCoder = req.body?.coder ? (String(req.body.coder) as RemoteCoderKind) : undefined;
      const out = await executeRemoteSessionPrompt({
        sessionId,
        prompt,
        deviceName,
        overrideCoder,
      });
      res.json({ ok: true, ...out, sessions: bridgeState.sessions });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/remote/sessions/:id/stop', (req, res) => {
    const sid = String(req.params.id || '');
    const session = bridgeState.sessions.find((s) => s.id === sid);
    if (!session) {
      res.status(404).json({ error: 'Сессия агента не найдена' });
      return;
    }
    cancelledSessions.add(sid);
    // Forward real Stop signal to connected host daemon if bound/matching
    const targetDaemon = Array.from(clients).find(
      (c) =>
        c.ws.readyState === WebSocket.OPEN &&
        c.role === 'host_daemon' &&
        (session.daemonDeviceId ? c.deviceId === session.daemonDeviceId : c.daemonCoder === session.coder),
    );
    if (targetDaemon) {
      try {
        targetDaemon.ws.send(JSON.stringify({ type: 'daemon:stop', sessionId: sid }));
      } catch {
        // best-effort WS signal
      }
    }
    session.status = session.daemonDeviceId ? 'online_external' : 'idle';
    appendRemoteSessionMessage(bridgeState, sid, {
      role: 'system',
      coder: session.coder,
      content: targetDaemon
        ? `Выполнение остановлено оператором (Stop Signal отправлен демону ${targetDaemon.deviceName}).`
        : 'Выполнение задачи остановлено оператором (Stop Signal).',
    });
    broadcastSessions();
    res.json({ ok: true, session, sessions: bridgeState.sessions });
  });

  app.post('/api/remote/sessions/:id/queue', (req, res) => {
    const sid = String(req.params.id || '');
    const action = String(req.body?.action || 'add');
    const session =
      action === 'clear'
        ? clearSessionPromptQueue(bridgeState, sid)
        : action === 'remove'
          ? removeQueuedPromptAt(bridgeState, sid, Number(req.body?.index))
          : enqueueSessionPrompt(bridgeState, sid, String(req.body?.prompt || ''));
    if (!session) {
      res.status(404).json({ error: 'Сессия агента не найдена' });
      return;
    }
    broadcastSessions();
    res.json({ ok: true, session, sessions: bridgeState.sessions });
  });

  app.patch('/api/remote/sessions/:id', (req, res) => {
    const allowedCoders: RemoteCoderKind[] = ['antigravity', 'opencode', 'claude_code', 'cursor', 'codex', 'omnicoder'];
    const coder = allowedCoders.includes(req.body?.coder) ? (req.body.coder as RemoteCoderKind) : undefined;
    const persona: MobilePersona | undefined =
      req.body?.persona === 'opencode_mobile' || req.body?.persona === 'antigravity_mobile'
        ? req.body.persona
        : undefined;
    const allowedStatuses = ['idle', 'running', 'waiting_hitl', 'online_external'] as const;
    const status = allowedStatuses.includes(req.body?.status) ? req.body.status : undefined;
    const allowedModes: ExecutionMode[] = ['plan', 'agent', 'auto', 'ask'];
    const executionMode = allowedModes.includes(req.body?.executionMode)
      ? (req.body.executionMode as ExecutionMode)
      : undefined;
    const allowedEfforts: ReasoningEffort[] = ['low', 'medium', 'high'];
    const reasoningEffort = allowedEfforts.includes(req.body?.reasoningEffort)
      ? (req.body.reasoningEffort as ReasoningEffort)
      : undefined;
    const allowedPolicies: PermissionPolicy[] = ['ask_hitl', 'auto_read', 'read_only'];
    const permissionPolicy = allowedPolicies.includes(req.body?.permissionPolicy)
      ? (req.body.permissionPolicy as PermissionPolicy)
      : undefined;

    const allowedBackends: ExecutionBackend[] = ['auto', 'host_daemon', 'custom_provider', 'gemini_api', 'local_pipeline'];
    const executionBackend = allowedBackends.includes(req.body?.executionBackend)
      ? (req.body.executionBackend as ExecutionBackend)
      : undefined;

    const daemonDeviceIdPatch =
      req.body?.daemonDeviceId === null
        ? null
        : typeof req.body?.daemonDeviceId === 'string'
          ? req.body.daemonDeviceId
          : undefined;

    const providerIdPatch =
      req.body?.providerId === null
        ? null
        : typeof req.body?.providerId === 'string'
          ? req.body.providerId
          : undefined;

    const worktreeSlugPatch =
      req.body?.worktreeSlug === null
        ? undefined
        : typeof req.body?.worktreeSlug === 'string'
          ? req.body.worktreeSlug
          : undefined;
    const worktreeBranchPatch =
      req.body?.worktreeBranch === null
        ? undefined
        : typeof req.body?.worktreeBranch === 'string'
          ? req.body.worktreeBranch
          : undefined;
    const spendCapUsdPatch =
      req.body?.spendCapUsd === null
        ? undefined
        : typeof req.body?.spendCapUsd === 'number' && Number.isFinite(req.body.spendCapUsd)
          ? Math.max(0, req.body.spendCapUsd)
          : undefined;

    const updated = updateRemoteSession(bridgeState, String(req.params.id || ''), {
      title: typeof req.body?.title === 'string' ? req.body.title : undefined,
      coder,
      persona,
      model: typeof req.body?.model === 'string' ? req.body.model : undefined,
      workspaceDir: typeof req.body?.workspaceDir === 'string' ? req.body.workspaceDir : undefined,
      daemonDeviceId: daemonDeviceIdPatch,
      executionBackend,
      providerId: providerIdPatch,
      status,
      executionMode,
      reasoningEffort,
      permissionPolicy,
      customRules: typeof req.body?.customRules === 'string' ? req.body.customRules : undefined,
      pinnedSkills: Array.isArray(req.body?.pinnedSkills) ? req.body.pinnedSkills : undefined,
      pinnedMcps: Array.isArray(req.body?.pinnedMcps) ? req.body.pinnedMcps : undefined,
      worktreeSlug: worktreeSlugPatch,
      worktreeBranch: worktreeBranchPatch,
      spendCapUsd: spendCapUsdPatch,
      subRouterEnabled: typeof req.body?.subRouterEnabled === 'boolean' ? req.body.subRouterEnabled : undefined,
      pinned: typeof req.body?.pinned === 'boolean' ? req.body.pinned : undefined,
      archived: typeof req.body?.archived === 'boolean' ? req.body.archived : undefined,
      autoAccept: typeof req.body?.autoAccept === 'boolean' ? req.body.autoAccept : undefined,
      permissionRules: Array.isArray(req.body?.permissionRules) ? req.body.permissionRules : undefined,
    });
    if (!updated) {
      res.status(404).json({ error: 'Сессия агента не найдена' });
      return;
    }
    saveRemoteBridgeState(bridgeState);
    broadcastSessions();
    res.json({ ok: true, session: updated, sessions: bridgeState.sessions });
  });

  app.post('/api/remote/sessions/:id/undo', (req, res) => {
    const out = undoSessionTurn(bridgeState, String(req.params.id || ''));
    if (!out.ok) {
      res.status(400).json({ error: out.error || 'Не удалось выполнить /undo.' });
      return;
    }
    saveRemoteBridgeState(bridgeState);
    broadcastSessions();
    res.json({ ok: true, session: out.session, restoredCount: out.restoredCount, sessions: bridgeState.sessions });
  });

  app.post('/api/remote/sessions/:id/redo', (req, res) => {
    const out = redoSessionTurn(bridgeState, String(req.params.id || ''));
    if (!out.ok) {
      res.status(400).json({ error: out.error || 'Не удалось выполнить /redo.' });
      return;
    }
    saveRemoteBridgeState(bridgeState);
    broadcastSessions();
    res.json({ ok: true, session: out.session, restoredCount: out.restoredCount, sessions: bridgeState.sessions });
  });

  app.post('/api/remote/sessions/:id/revert-to', (req, res) => {
    const messageId = String(req.body?.messageId ?? '').trim();
    const includeMessage = Boolean(req.body?.includeMessage);
    const out = revertSessionToMessage(bridgeState, String(req.params.id || ''), messageId, includeMessage);
    if (!out.ok) {
      res.status(400).json({ error: out.error || 'Не удалось откатить историю.' });
      return;
    }
    saveRemoteBridgeState(bridgeState);
    broadcastSessions();
    res.json({ ok: true, session: out.session, removedCount: out.removedCount, sessions: bridgeState.sessions });
  });

  app.post('/api/remote/sessions/:id/fork-at', (req, res) => {
    const messageId = String(req.body?.messageId ?? '').trim();
    const forked = forkSessionAtMessage(bridgeState, String(req.params.id || ''), messageId);
    if (!forked) {
      res.status(404).json({ error: 'Сессия не найдена.' });
      return;
    }
    saveRemoteBridgeState(bridgeState);
    broadcastSessions();
    res.json({ ok: true, session: forked, sessions: bridgeState.sessions });
  });

  app.put('/api/remote/sessions/:id/permissions', (req, res) => {
    const rawRules = Array.isArray(req.body?.rules) ? req.body.rules : null;
    if (!rawRules) {
      res.status(400).json({ error: 'Передайте массив rules.' });
      return;
    }
    const cleanRules: SessionPermissionRule[] = (rawRules as unknown[])
      .filter((r: unknown): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
      .map((r: Record<string, unknown>, idx: number): SessionPermissionRule => ({
        id: typeof r.id === 'string' && r.id.trim() ? r.id.trim().slice(0, 48) : `perm-${idx}-${crypto.randomBytes(2).toString('hex')}`,
        pattern: String(r.pattern ?? '').trim().slice(0, 120),
        action: (r.action === 'allow' || r.action === 'deny' ? r.action : 'ask') as 'allow' | 'ask' | 'deny',
        description: typeof r.description === 'string' ? r.description.trim().slice(0, 140) : undefined,
      }))
      .filter((r: SessionPermissionRule) => r.pattern.length > 0)
      .slice(0, 40);

    const updated = updateRemoteSession(bridgeState, String(req.params.id || ''), {
      permissionRules: cleanRules,
    });
    if (!updated) {
      res.status(404).json({ error: 'Сессия не найдена.' });
      return;
    }
    saveRemoteBridgeState(bridgeState);
    broadcastSessions();
    res.json({ ok: true, session: updated, sessions: bridgeState.sessions });
  });

  app.post('/api/remote/sessions/:id/subagent', async (req, res) => {
    try {
      const parent = bridgeState.sessions.find((s) => s.id === String(req.params.id || ''));
      if (!parent) {
        res.status(404).json({ error: 'Родительская сессия не найдена.' });
        return;
      }
      const validRoles: SubagentRole[] = ['explore', 'plan', 'review', 'test', 'security'];
      const role: SubagentRole = validRoles.includes(req.body?.role) ? req.body.role : 'explore';
      const task = String(req.body?.task ?? '').trim();
      const allowedCoders: RemoteCoderKind[] = ['antigravity', 'opencode', 'claude_code', 'cursor', 'codex', 'omnicoder'];
      const coderOverride = allowedCoders.includes(req.body?.coder) ? (req.body.coder as RemoteCoderKind) : undefined;

      const spec = buildSubagentSpec(parent, role, task, coderOverride);
      const child = createRemoteSession(bridgeState, {
        title: spec.title,
        coder: spec.coder,
        model: spec.model,
        executionMode: spec.executionMode,
        parentSessionId: spec.parentSessionId,
        subagentRole: spec.subagentRole,
      });
      updateRemoteSession(bridgeState, child.id, {
        customRules: spec.customRules,
        pinnedSkills: spec.pinnedSkills,
        pinnedMcps: spec.pinnedMcps,
      });
      saveRemoteBridgeState(bridgeState);
      broadcastSessions();

      if (req.body?.autoRun !== false) {
        await executeRemoteSessionPrompt({
          sessionId: child.id,
          prompt: spec.prompt,
          deviceName: `Subagent(${role})`,
        });
      }

      ctx.broadcastFleetEvent({
        level: 'ok',
        step: 'subagent-spawn',
        message: `Запущен субагент [${role}] для «${parent.title.slice(0, 36)}»: ${task.slice(0, 52)}`,
      });
      res.json({ ok: true, subagent: child, sessions: bridgeState.sessions });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/remote/sessions/:id/merge-subagent', (req, res) => {
    const parent = bridgeState.sessions.find((s) => s.id === String(req.params.id || ''));
    const childId = String(req.body?.childSessionId ?? '').trim();
    const child = bridgeState.sessions.find((s) => s.id === childId);
    if (!parent || !child) {
      res.status(404).json({ error: 'Родительская или дочерняя сессия не найдена.' });
      return;
    }
    const merged = buildSubagentMergeSummary(child);
    pushSessionUndoSnapshot(parent);
    const msg = appendRemoteSessionMessage(bridgeState, parent.id, {
      role: 'agent',
      coder: parent.coder,
      toolName: `subagent-merge:${child.subagentRole || 'task'}`,
      proofBlake3: merged.blake3,
      content: merged.markdown,
      toolCalls: [
        mkToolCall(
          'subagent_merge',
          child.id,
          'ok',
          4,
          `Слит отчёт субагента «${child.title}» (скрыто секретов: ${merged.redactedSecrets})`,
        ),
      ],
    });
    saveRemoteBridgeState(bridgeState);
    broadcastSessions();
    res.json({
      ok: true,
      message: msg,
      redactedSecrets: merged.redactedSecrets,
      sessions: bridgeState.sessions,
    });
  });

  app.post('/api/remote/sessions/:id/fork', (req, res) => {
    const allowedCoders: RemoteCoderKind[] = ['antigravity', 'opencode', 'claude_code', 'cursor', 'codex', 'omnicoder'];
    const coder = allowedCoders.includes(req.body?.coder) ? (req.body.coder as RemoteCoderKind) : undefined;
    const forked = forkRemoteSession(bridgeState, String(req.params.id || ''), {
      title: typeof req.body?.title === 'string' ? req.body.title : undefined,
      coder,
      model: typeof req.body?.model === 'string' ? req.body.model : undefined,
    });
    if (!forked) {
      res.status(404).json({ error: 'Исходная сессия для ветвления не найдена' });
      return;
    }
    broadcastSessions();
    res.json({ ok: true, session: forked, sessions: bridgeState.sessions });
  });

  app.post('/api/remote/sessions/:id/context-files', (req, res) => {
    try {
      const sid = String(req.params.id || '');
      const action = req.body?.action === 'remove' ? 'remove' : 'add';
      const relPath = String(req.body?.path || '').trim();
      if (!relPath) {
        res.status(400).json({ error: 'Укажите путь к файлу' });
        return;
      }
      if (action === 'remove') {
        const sess = detachContextFile(bridgeState, sid, relPath);
        if (!sess) {
          res.status(404).json({ error: 'Сессия не найдена' });
          return;
        }
        broadcastSessions();
        res.json({ ok: true, session: sess, sessions: bridgeState.sessions });
        return;
      }
      const safe = resolveSafeWorkspacePath(ctx.workspaceRoot, relPath);
      const bat = batReadFile(ctx.workspaceRoot, safe.rel, 1, 20);
      const sess = attachContextFile(bridgeState, sid, {
        path: safe.rel,
        bytes: bat.bytes,
        lines: bat.totalLines,
      });
      if (!sess) {
        res.status(404).json({ error: 'Сессия не найдена' });
        return;
      }
      broadcastSessions();
      res.json({ ok: true, session: sess, sessions: bridgeState.sessions });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/remote/sessions/:id/todos', async (req, res) => {
    try {
      const sid = String(req.params.id || '');
      const action = String(req.body?.action || 'add');
      if (action === 'clear') {
        const sess = clearSessionTodos(bridgeState, sid);
        if (!sess) {
          res.status(404).json({ error: 'Сессия не найдена' });
          return;
        }
        broadcastSessions();
        res.json({ ok: true, session: sess, sessions: bridgeState.sessions });
        return;
      }
      if (action === 'toggle') {
        const item = toggleSessionTodo(bridgeState, sid, String(req.body?.todoId || ''));
        if (!item) {
          res.status(404).json({ error: 'Пункт плана не найден' });
          return;
        }
        broadcastSessions();
        res.json({ ok: true, item, sessions: bridgeState.sessions });
        return;
      }
      if (action === 'run') {
        const todoId = String(req.body?.todoId || '');
        const sess = bridgeState.sessions.find((s) => s.id === sid);
        const item = sess?.todos.find((t) => t.id === todoId);
        if (!sess || !item) {
          res.status(404).json({ error: 'Пункт плана не найден' });
          return;
        }
        updateSessionTodoStatus(bridgeState, sid, todoId, 'in_progress');
        broadcastSessions();
        const t0 = Date.now();
        await executeRemoteSessionPrompt({
          sessionId: sid,
          prompt: `Выполнить шаг плана: ${item.title}${item.detail ? ` (${item.detail})` : ''}`,
          deviceName: String(req.body?.deviceName || 'Checklist Runner'),
        });
        updateSessionTodoStatus(bridgeState, sid, todoId, 'done', 'Выполнено агентом', Date.now() - t0);
        broadcastSessions();
        res.json({ ok: true, item, sessions: bridgeState.sessions });
        return;
      }
      // add
      const item = addSessionTodo(
        bridgeState,
        sid,
        String(req.body?.title || ''),
        typeof req.body?.detail === 'string' ? req.body.detail : undefined,
      );
      if (!item) {
        res.status(400).json({ error: 'Введите текст задачи для чек-листа' });
        return;
      }
      broadcastSessions();
      res.json({ ok: true, item, sessions: bridgeState.sessions });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/remote/sessions/:id/compact', (req, res) => {
    const sid = String(req.params.id || '');
    const result = compactSessionContext(bridgeState, sid);
    if (!result) {
      res.status(404).json({ error: 'Сессия не найдена' });
      return;
    }
    broadcastSessions();
    res.json({
      ok: true,
      tokensBefore: result.tokensBefore,
      tokensAfter: result.tokensAfter,
      compactedCount: result.compactedCount,
      session: result.session,
      sessions: bridgeState.sessions,
    });
  });

  app.post('/api/remote/sessions/:id/checkpoint', (req, res) => {
    const sid = String(req.params.id || '');
    const label = String(req.body?.label || '').trim() || `Снимок ${new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}`;
    const cp = createSessionCheckpoint(bridgeState, sid, label);
    if (!cp) {
      res.status(404).json({ error: 'Сессия не найдена' });
      return;
    }
    broadcastSessions();
    res.json({ ok: true, checkpoint: cp, sessions: bridgeState.sessions });
  });

  app.post('/api/remote/sessions/:id/rewind', (req, res) => {
    try {
      const sid = String(req.params.id || '');
      const checkpointId = String(req.body?.checkpointId || '');
      const result = rewindSessionToCheckpoint(bridgeState, sid, checkpointId);
      if (!result) {
        res.status(404).json({ error: 'Чекпоинт не найден' });
        return;
      }
      // Also restore any disk file backups attached to that checkpoint!
      const restoredFiles: string[] = [];
      if (result.checkpoint.fileBackups && result.checkpoint.fileBackups.length > 0) {
        for (const fb of result.checkpoint.fileBackups) {
          const safe = resolveSafeWorkspacePath(ctx.workspaceRoot, fb.path);
          fs.writeFileSync(safe.abs, fb.originalContent, 'utf-8');
          restoredFiles.push(safe.rel);
        }
      }
      broadcastSessions();
      ctx.broadcastFleetEvent({
        level: 'warn',
        step: 'session-rewind',
        message: `Откат сессии ${result.session.coder} к чекпоинту «${result.checkpoint.label}»${restoredFiles.length ? ` (восстановлены файлы: ${restoredFiles.join(', ')})` : ''}`,
      });
      res.json({ ok: true, restoredFiles, session: result.session, sessions: bridgeState.sessions });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/remote/sessions/:id/diff/propose', (req, res) => {
    try {
      const sid = String(req.params.id || '');
      const filePath = String(req.body?.filePath || '').trim();
      const proposedContent = typeof req.body?.proposedContent === 'string' ? req.body.proposedContent : '';
      const title = String(req.body?.title || '').trim() || `Правка ${filePath}`;
      if (!filePath) {
        res.status(400).json({ error: 'Укажите путь к файлу' });
        return;
      }
      const safe = resolveSafeWorkspacePath(ctx.workspaceRoot, filePath);
      if (!fs.existsSync(safe.abs) || fs.statSync(safe.abs).isDirectory()) {
        res.status(404).json({ error: `Файл не найден: ${filePath}` });
        return;
      }
      const originalContent = fs.readFileSync(safe.abs, 'utf-8');
      const diff = deltaUnifiedDiff(originalContent, proposedContent, `a/${safe.rel}`, `b/${safe.rel}`);
      if (diff.addedLines === 0 && diff.removedLines === 0) {
        res.status(400).json({ error: 'Изменений нет — содержимое совпадает с файлом на диске' });
        return;
      }
      const proposal = addDiffProposal(bridgeState, sid, {
        filePath: safe.rel,
        title,
        originalContent,
        proposedContent,
        unifiedDiff: diff.unifiedDiff,
        addedLines: diff.addedLines,
        removedLines: diff.removedLines,
      });
      if (!proposal) {
        res.status(404).json({ error: 'Сессия не найдена' });
        return;
      }
      broadcastSessions();
      res.json({ ok: true, proposal, sessions: bridgeState.sessions });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/remote/sessions/:id/diff/:diffId/resolve', (req, res) => {
    try {
      const sid = String(req.params.id || '');
      const diffId = String(req.params.diffId || '');
      const decision = req.body?.decision === 'apply' ? 'apply' : 'reject';
      const session = bridgeState.sessions.find((s) => s.id === sid);
      const proposal = session?.diffProposals.find((d) => d.id === diffId);
      if (!session || !proposal) {
        res.status(404).json({ error: 'Предложение патча не найдено' });
        return;
      }
      if (proposal.status !== 'pending') {
        res.status(400).json({ error: `Патч уже обработан (${proposal.status})` });
        return;
      }

      if (decision === 'reject') {
        markDiffProposalStatus(bridgeState, sid, diffId, 'rejected');
        appendRemoteSessionMessage(bridgeState, sid, {
          role: 'system',
          coder: session.coder,
          content: `Diff-патч «${proposal.title}» (${proposal.filePath}) отклонён оператором.`,
        });
        broadcastSessions();
        res.json({ ok: true, proposal, sessions: bridgeState.sessions });
        return;
      }

      if (session.permissionPolicy === 'read_only') {
        res.status(403).json({
          error: 'Запись на диск запрещена политикой «Только чтение». Измените политику прав в шапке сессии.',
        });
        return;
      }

      const safe = resolveSafeWorkspacePath(ctx.workspaceRoot, proposal.filePath);
      const existedBefore = fs.existsSync(safe.abs);
      const currentDisk = existedBefore ? fs.readFileSync(safe.abs, 'utf-8') : proposal.originalContent;
      const backupCp = createSessionCheckpoint(
        bridgeState,
        sid,
        existedBefore ? `Бэкап до патча ${safe.rel}` : `До создания ${safe.rel}`,
        existedBefore ? [{ path: safe.rel, originalContent: currentDisk }] : undefined,
      );
      fs.mkdirSync(path.dirname(safe.abs), { recursive: true });
      fs.writeFileSync(safe.abs, proposal.proposedContent, 'utf-8');
      markDiffProposalStatus(bridgeState, sid, diffId, 'applied', backupCp?.id);
      appendRemoteSessionMessage(bridgeState, sid, {
        role: 'agent',
        coder: session.coder,
        toolName: 'diff-apply-engine',
        proofBlake3: blake3Hex(`${safe.rel}:${proposal.proposedContent}`).slice(0, 24),
        content: existedBefore
          ? `Патч применён к файлу ${safe.rel} (+${proposal.addedLines} / -${proposal.removedLines}). Создан чекпоинт отката «${backupCp?.label ?? ''}» — можно вернуть прежний файл в 1 клик.`
          : `Создан новый файл ${safe.rel} (+${proposal.addedLines} строк) по утверждённому Diff-патчу.`,
        toolCalls: [
          mkToolCall(
            existedBefore ? 'apply_unified_diff' : 'create_file_from_diff',
            safe.rel,
            'ok',
            6,
            `Записано ${proposal.proposedContent.length} байт (+${proposal.addedLines} / -${proposal.removedLines}). Чекпоинт: ${backupCp?.id ?? '-'}`,
            [safe.rel],
          ),
        ],
      });
      broadcastSessions();
      ctx.broadcastFleetEvent({
        level: 'ok',
        step: 'diff-applied',
        message: `Патч применён на диск: ${safe.rel} (+${proposal.addedLines}/-${proposal.removedLines}) с бэкап-чекпоинтом`,
      });
      res.json({ ok: true, proposal, backupCheckpoint: backupCp, sessions: bridgeState.sessions });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/remote/sessions/:id/clear', (req, res) => {
    const cleared = clearRemoteSessionMessages(bridgeState, String(req.params.id || ''));
    if (!cleared) {
      res.status(404).json({ error: 'Сессия агента не найдена' });
      return;
    }
    broadcastSessions();
    res.json({ ok: true, session: cleared, sessions: bridgeState.sessions });
  });

  app.delete('/api/remote/sessions/:id', (req, res) => {
    const ok = deleteRemoteSession(bridgeState, String(req.params.id || ''));
    if (!ok) {
      res.status(400).json({ error: 'Нельзя удалить последнюю активную сессию или сессия не найдена' });
      return;
    }
    broadcastSessions();
    res.json({ ok: true, sessions: bridgeState.sessions });
  });

  app.post('/api/remote/file-peek', (req, res) => {
    try {
      const relPath = String(req.body?.path || 'package.json').trim();
      const startLine = Math.max(1, Number(req.body?.startLine ?? 1));
      const endLine = Math.max(startLine, Math.min(startLine + 90, Number(req.body?.endLine ?? 65)));
      const bat = batReadFile(ctx.workspaceRoot, relPath, startLine, endLine);
      res.json({ ok: true, ...bat });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.get('/api/remote/daemon-script', (req, res) => {
    const baseUrl = resolveRequestBaseUrl(req);
    const allowedCoders: RemoteCoderKind[] = ['antigravity', 'opencode', 'claude_code', 'cursor', 'codex', 'omnicoder'];
    const coder: RemoteCoderKind = allowedCoders.includes(req.query.coder as RemoteCoderKind)
      ? (req.query.coder as RemoteCoderKind)
      : 'claude_code';
    const bundle = buildMobilePairingBundle(baseUrl, bridgeState.activeTicket, 'opencode_mobile');
    const script = generateHostBridgeDaemonScript({
      wsUrl: bundle.wsUrl,
      httpBaseUrl: baseUrl,
      pairingToken: bridgeState.activeTicket.pairingToken,
      coder,
    });
    if (req.query.format === 'json') {
      res.json({
        filename: 'omni-remote-agent-daemon.mjs',
        coder,
        wsUrl: bundle.wsUrl,
        oneLiner: `curl -fsSL "${baseUrl}/api/remote/daemon-script?coder=${coder}" -o omni-remote-agent-daemon.mjs && node omni-remote-agent-daemon.mjs`,
        script,
      });
      return;
    }
    res.setHeader('Content-Disposition', 'attachment; filename="omni-remote-agent-daemon.mjs"');
    res.type('application/javascript; charset=utf-8');
    res.send(script);
  });

  // --- Windows + Local Model Control Bridge (Safe Classifier + Downloadable .ps1 Generator) ---
  app.post('/api/windows-agent/classify', (req, res) => {
    try {
      const command = typeof req.body?.command === 'string' ? req.body.command : '';
      const rawModelJson = typeof req.body?.rawModelOutput === 'string' ? req.body.rawModelOutput : '';
      if (rawModelJson.trim()) {
        const proposal = parseLocalWindowsModelAction(rawModelJson);
        res.json({ ok: true, mode: 'model_json', proposal, ...proposal.classification });
        return;
      }
      const classification = classifyWindowsCommand(command);
      res.json({ ok: true, mode: 'command', ...classification });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.get('/api/windows-agent/script', (req, res) => {
    try {
      const baseUrl = resolveRequestBaseUrl(req);
      const backend = getWindowsBackendPreset(typeof req.query.backend === 'string' ? req.query.backend : 'ollama');
      const llmUrlRaw = typeof req.query.llmUrl === 'string' && req.query.llmUrl.trim()
        ? req.query.llmUrl.trim()
        : backend.baseUrl;
      const llmBaseUrl = sanitizeWindowsLoopbackUrl(llmUrlRaw);
      const llmFormat = req.query.llmFormat === 'openai' || (req.query.llmFormat !== 'ollama' && backend.format === 'openai')
        ? 'openai'
        : 'ollama';
      const model = sanitizeModelName(
        typeof req.query.model === 'string' && req.query.model.trim() ? req.query.model : backend.defaultModel,
      );
      const deviceName = String(req.query.deviceName || 'Windows-Local-Agent').trim().slice(0, 64) || 'Windows-Local-Agent';
      const bundle = buildMobilePairingBundle(baseUrl, bridgeState.activeTicket, 'opencode_mobile');
      const script = generateWindowsLocalAgentScript({
        httpBaseUrl: baseUrl,
        wsUrl: bundle.wsUrl,
        model,
        llmBaseUrl,
        llmFormat,
        deviceName,
      });
      const qs = new URLSearchParams({
        backend: backend.id,
        model,
        llmUrl: llmBaseUrl,
        llmFormat,
        deviceName,
      }).toString();
      const oneLiner = `Invoke-WebRequest -Uri "${baseUrl}/api/windows-agent/script?${qs}" -OutFile "omni-windows-local-agent.ps1"; powershell -File .\\omni-windows-local-agent.ps1 -Connect`;
      if (req.query.format === 'json') {
        res.json({
          ok: true,
          filename: 'omni-windows-local-agent.ps1',
          backend: backend.id,
          backends: WINDOWS_LLM_BACKENDS,
          llmBaseUrl,
          llmFormat,
          model,
          wsUrl: bundle.wsUrl,
          oneLiner,
          script,
        });
        return;
      }
      res.setHeader('Content-Disposition', 'attachment; filename="omni-windows-local-agent.ps1"');
      res.type('text/plain; charset=utf-8');
      res.send(script);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  const winState = loadWindowsAgentState(ctx.workspaceRoot);
  const broadcastWindowsState = () => {
    const nodes = winState.nodes.map((n) => ({ ...n, online: isWindowsNodeOnline(n) }));
    broadcastToClients({
      type: 'windows:update',
      nodes,
      tasks: winState.tasks.slice(0, 30),
    });
  };

  app.get('/api/windows-agent/state', (req, res) => {
    const baseUrl = resolveRequestBaseUrl(req);
    const nodes = winState.nodes.map((n) => ({ ...n, online: isWindowsNodeOnline(n) }));
    const onlineNodes = nodes.filter((n) => n.online).length;
    const pendingHitl = winState.tasks.filter((t) => t.status === 'hitl_pending').length;
    const executed = winState.tasks.filter((t) => t.status === 'completed').length;
    const blocked = winState.tasks.filter((t) => t.status === 'blocked').length;
    res.json({
      ok: true,
      nodes,
      tasks: winState.tasks.slice(0, 30),
      stats: { onlineNodes, pendingHitl, executed, blocked, total: winState.tasks.length },
      host: getHostTelemetrySnapshot(),
      connectOneLiner: `Invoke-WebRequest -Uri "${baseUrl}/api/windows-agent/script?backend=ollama&model=qwen2.5-coder:7b" -OutFile "omni-windows-local-agent.ps1"; powershell -File .\\omni-windows-local-agent.ps1 -Connect`,
    });
  });

  app.post('/api/windows-agent/dispatch', async (req, res) => {
    try {
      const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt : '';
      const backendId = (typeof req.body?.backend === 'string' ? req.body.backend : 'ollama') as WindowsLlmBackendId;
      const model = typeof req.body?.model === 'string' ? req.body.model : undefined;
      const llmBaseUrl = typeof req.body?.llmBaseUrl === 'string' && req.body.llmBaseUrl.trim()
        ? sanitizeWindowsLoopbackUrl(req.body.llmBaseUrl)
        : undefined;
      const llmFormat = req.body?.llmFormat === 'openai' || req.body?.llmFormat === 'ollama'
        ? req.body.llmFormat
        : undefined;
      const nodeId = typeof req.body?.nodeId === 'string' ? req.body.nodeId : undefined;
      const task = await dispatchWindowsAgentTask({
        workspaceRoot: ctx.workspaceRoot,
        state: winState,
        prompt,
        backendId,
        model,
        llmBaseUrl,
        llmFormat,
        nodeId,
      });
      broadcastWindowsState();
      ctx.broadcastFleetEvent({
        level: task.status === 'blocked' ? 'warn' : 'ok',
        step: 'windows-agent',
        message: `[Windows ${task.verdict.toUpperCase()}] ${task.prompt.slice(0, 48)} → ${task.status}`,
      });
      res.json({ ok: true, task, tasks: winState.tasks.slice(0, 30) });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/windows-agent/tasks/:id/decide', async (req, res) => {
    try {
      const decision = req.body?.decision === 'reject' ? 'reject' : 'approve';
      const task = await decideWindowsAgentTask({
        workspaceRoot: ctx.workspaceRoot,
        state: winState,
        taskId: req.params.id,
        decision,
      });
      broadcastWindowsState();
      res.json({ ok: true, task, tasks: winState.tasks.slice(0, 30) });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/windows-agent/tasks', (_req, res) => {
    winState.tasks = [];
    saveWindowsAgentState(ctx.workspaceRoot, winState);
    broadcastWindowsState();
    res.json({ ok: true, tasks: [] });
  });

  app.post('/api/windows-agent/heartbeat', (req, res) => {
    try {
      const node = upsertWindowsAgentNode(winState, (req.body || {}) as Record<string, unknown>);
      saveWindowsAgentState(ctx.workspaceRoot, winState);
      broadcastWindowsState();
      const queuedCount = winState.tasks.filter(
        (t) => t.status === 'queued' && (!t.targetNodeId || t.targetNodeId === node.id),
      ).length;
      res.json({ ok: true, node, queuedCount });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.get('/api/windows-agent/poll', (req, res) => {
    const nodeId = String(req.query.nodeId || '').trim().slice(0, 64);
    if (!nodeId) {
      res.status(400).json({ error: 'Укажите nodeId.' });
      return;
    }
    const task = pollNextWindowsTask(ctx.workspaceRoot, winState, nodeId);
    if (task) broadcastWindowsState();
    res.json({ ok: true, task });
  });

  app.post('/api/windows-agent/result', (req, res) => {
    try {
      const taskId = String(req.body?.taskId || '').trim();
      if (!taskId) {
        res.status(400).json({ error: 'Укажите taskId.' });
        return;
      }
      const task = completeWindowsTask(ctx.workspaceRoot, winState, {
        taskId,
        nodeId: typeof req.body?.nodeId === 'string' ? req.body.nodeId : undefined,
        stdout: typeof req.body?.stdout === 'string' ? req.body.stdout : '',
        stderr: typeof req.body?.stderr === 'string' ? req.body.stderr : '',
        exitCode: Number(req.body?.exitCode),
        durationMs: Number(req.body?.durationMs),
      });
      broadcastWindowsState();
      res.json({ ok: true, task });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // --- Real Full-Stack IDE Workbench Routes (/api/ide/*) ---
  app.get('/api/ide/tree', (_req, res) => {
    try {
      const tree = buildWorkspaceIdeTree(ctx.workspaceRoot, 4);
      res.json({ ok: true, workspaceRoot: ctx.workspaceRoot, tree });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.get('/api/ide/file', (req, res) => {
    try {
      const relPath = String(req.query.path || '').trim();
      if (!relPath) {
        res.status(400).json({ error: 'Укажите путь к файлу (?path=...)' });
        return;
      }
      const doc = readIdeFile(ctx.workspaceRoot, relPath);
      const backups = listIdeBackups(ctx.workspaceRoot, doc.path, 8);
      const symbols = extractIdeSymbols(doc.content, doc.language);
      res.json({ ok: true, file: doc, backups, symbols });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.put('/api/ide/file', (req, res) => {
    try {
      const relPath = String(req.body?.path || '').trim();
      const content = typeof req.body?.content === 'string' ? req.body.content : null;
      if (!relPath || content === null) {
        res.status(400).json({ error: 'Укажите path и content для сохранения файла' });
        return;
      }
      const saved = saveIdeFileWithBackup(ctx.workspaceRoot, relPath, content);
      const backups = listIdeBackups(ctx.workspaceRoot, saved.path, 8);
      const doc = readIdeFile(ctx.workspaceRoot, saved.path);
      const symbols = extractIdeSymbols(doc.content, doc.language);
      ctx.broadcastFleetEvent({
        level: 'ok',
        step: 'ide-save',
        message: `IDE: сохранён ${saved.path} (+${saved.addedLines}/-${saved.removedLines}, BLAKE3 ${saved.blake3.slice(0, 10)})`,
      });
      res.json({ ok: true, saved, backups, symbols });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/ide/file', (req, res) => {
    try {
      const relPath = String(req.query.path || req.body?.path || '').trim();
      if (!relPath) {
        res.status(400).json({ error: 'Укажите путь удаляемого файла' });
        return;
      }
      const deleted = deleteIdeFileWithBackup(ctx.workspaceRoot, relPath);
      ctx.broadcastFleetEvent({
        level: 'warn',
        step: 'ide-delete',
        message: `IDE: удалён ${deleted.path} (CAS-бэкап ${deleted.backupId})`,
      });
      res.json({ ok: true, deleted });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/ide/file/create', (req, res) => {
    try {
      const relPath = String(req.body?.path || '').trim();
      const content = typeof req.body?.content === 'string' ? req.body.content : '';
      if (!relPath) {
        res.status(400).json({ error: 'Укажите путь нового файла' });
        return;
      }
      const file = createIdeFile(ctx.workspaceRoot, relPath, content);
      const symbols = extractIdeSymbols(file.content, file.language);
      res.json({ ok: true, file, symbols });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/ide/file/restore', (req, res) => {
    try {
      const backupId = String(req.body?.backupId || '').trim();
      if (!backupId) {
        res.status(400).json({ error: 'Укажите backupId для отката' });
        return;
      }
      const restored = restoreIdeBackup(ctx.workspaceRoot, backupId);
      const file = readIdeFile(ctx.workspaceRoot, restored.path);
      const backups = listIdeBackups(ctx.workspaceRoot, restored.path, 8);
      const symbols = extractIdeSymbols(file.content, file.language);
      res.json({ ok: true, restored, file, backups, symbols });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/ide/search', (req, res) => {
    try {
      const query = String(req.body?.query || '').trim();
      const subDir = typeof req.body?.subDir === 'string' ? req.body.subDir.trim() : undefined;
      const maxMatches = Number(req.body?.maxMatches || 60);
      const result = searchIdeWorkspace(ctx.workspaceRoot, query, subDir, maxMatches);
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.get('/api/ide/git/status', async (_req, res) => {
    try {
      const status = await getIdeGitStatus(ctx.workspaceRoot);
      res.json({ ok: true, ...status });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.get('/api/ide/git/diff', async (req, res) => {
    try {
      const relPath = typeof req.query.path === 'string' ? req.query.path : undefined;
      const staged = req.query.staged === '1' || req.query.staged === 'true';
      const diff = await getIdeGitDiff(ctx.workspaceRoot, relPath, staged);
      res.json({ ok: true, ...diff });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/ide/git/stage', async (req, res) => {
    try {
      const paths = Array.isArray(req.body?.paths)
        ? req.body.paths.map((p: unknown) => String(p)).filter(Boolean)
        : undefined;
      const out = await stageIdeGitFiles(ctx.workspaceRoot, paths);
      const status = await getIdeGitStatus(ctx.workspaceRoot);
      res.json({ ok: true, ...out, status });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/ide/git/unstage', async (req, res) => {
    try {
      const paths = Array.isArray(req.body?.paths)
        ? req.body.paths.map((p: unknown) => String(p)).filter(Boolean)
        : undefined;
      const out = await unstageIdeGitFiles(ctx.workspaceRoot, paths);
      const status = await getIdeGitStatus(ctx.workspaceRoot);
      res.json({ ok: true, ...out, status });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/ide/git/commit', async (req, res) => {
    try {
      const message = String(req.body?.message || '');
      const result = await commitIdeGitChanges(ctx.workspaceRoot, message);
      const status = await getIdeGitStatus(ctx.workspaceRoot);
      ctx.broadcastFleetEvent({
        level: 'ok',
        step: 'git-commit',
        message: `Git commit ${result.hash}: ${result.message.slice(0, 72)}`,
      });
      res.json({ ...result, status });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.get('/api/ide/git/branches', async (_req, res) => {
    try {
      const branches = await listIdeGitBranches(ctx.workspaceRoot);
      res.json({ ok: true, ...branches });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.post('/api/ide/git/checkout', async (req, res) => {
    try {
      const branch = String(req.body?.branch || '').trim();
      const createNew = Boolean(req.body?.createNew);
      const result = await checkoutIdeGitBranch(ctx.workspaceRoot, branch, createNew);
      const status = await getIdeGitStatus(ctx.workspaceRoot);
      ctx.broadcastFleetEvent({
        level: 'ok',
        step: 'git-checkout',
        message: `Git ветка: ${result.branch}${createNew ? ' (создана)' : ''}`,
      });
      res.json({ ...result, status });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.get('/api/ide/git/commit-diff', async (req, res) => {
    try {
      const hash = String(req.query.hash || '').trim();
      if (!hash) {
        res.status(400).json({ error: 'Укажите hash коммита' });
        return;
      }
      const diff = await getIdeGitCommitDiff(ctx.workspaceRoot, hash);
      res.json(diff);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.get('/api/ide/typecheck', async (_req, res) => {
    try {
      const result = await runWorkspaceTypecheck(ctx.workspaceRoot);
      res.json(result);
    } catch (err) {
      res.status(500).json({ ok: false, error: (err as Error).message });
    }
  });

  app.post('/api/ide/typecheck', async (_req, res) => {
    try {
      const result = await runWorkspaceTypecheck(ctx.workspaceRoot);
      res.json(result);
    } catch (err) {
      res.status(500).json({ ok: false, error: (err as Error).message });
    }
  });

  app.post('/api/ide/test-run', async (req, res) => {
    try {
      const testPath = typeof req.body?.testPath === 'string' ? req.body.testPath.trim() : undefined;
      const result = await runWorkspaceTests(ctx.workspaceRoot, testPath);
      res.json(result);
    } catch (err) {
      res.status(500).json({ ok: false, error: (err as Error).message });
    }
  });

  app.post('/api/ide/propose-diff', (req, res) => {
    try {
      const filePath = String(req.body?.filePath || '').trim();
      const proposedContent = typeof req.body?.proposedContent === 'string' ? req.body.proposedContent : null;
      const title = String(req.body?.title || '').trim();
      const targetSession = bridgeState.sessions[0];
      if (!targetSession) {
        res.status(400).json({ error: 'Нет активной сессии агента для отправки Diff' });
        return;
      }
      if (!filePath || proposedContent === null) {
        res.status(400).json({ error: 'Укажите filePath и proposedContent' });
        return;
      }
      const doc = readIdeFile(ctx.workspaceRoot, filePath);
      const diff = deltaUnifiedDiff(doc.content, proposedContent, doc.path);
      const proposal = addDiffProposal(bridgeState, targetSession.id, {
        filePath: doc.path,
        title: title || `Правка из IDE: ${doc.path}`,
        originalContent: doc.content,
        proposedContent,
        unifiedDiff: diff.unifiedDiff,
        addedLines: diff.addedLines,
        removedLines: diff.removedLines,
      });
      broadcastSessions();
      res.json({ ok: true, sessionId: targetSession.id, proposal });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/ide/ai-review', async (req, res) => {
    try {
      const filePath = String(req.body?.filePath || '').trim();
      const instruction = typeof req.body?.instruction === 'string' ? req.body.instruction.trim() : '';
      const addToSession = Boolean(req.body?.addToSession);
      const requestedSessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId.trim() : '';
      if (!filePath) {
        res.status(400).json({ error: 'Укажите filePath для AI-ревью' });
        return;
      }
      const targetSession = addToSession
        ? bridgeState.sessions.find((s) => s.id === requestedSessionId) ?? bridgeState.sessions[0] ?? null
        : null;

      const aiRes = await runRealAiDiffProposal({
        workspaceRoot: ctx.workspaceRoot,
        filePath,
        instruction,
        coder: targetSession?.coder ?? 'antigravity',
        onCreateDiffProposal: targetSession
          ? (input) => addDiffProposal(bridgeState, targetSession.id, input)
          : undefined,
      });

      if (targetSession && aiRes.proposal) {
        appendRemoteSessionMessage(bridgeState, targetSession.id, {
          role: 'agent',
          coder: targetSession.coder,
          toolName: 'ai-diff-review',
          durationMs: aiRes.durationMs,
          proofBlake3: blake3Hex(`${aiRes.filePath}:${aiRes.unifiedDiff}`).slice(0, 24),
          content: aiRes.summary,
          toolCalls: [aiRes.toolTrace],
        });
        broadcastSessions();
      }

      res.json({
        ok: aiRes.ok,
        noChanges: aiRes.noChanges,
        filePath: aiRes.filePath,
        title: aiRes.title,
        reason: aiRes.reason,
        originalContent: aiRes.originalContent,
        proposedContent: aiRes.proposedContent,
        unifiedDiff: aiRes.unifiedDiff,
        addedLines: aiRes.addedLines,
        removedLines: aiRes.removedLines,
        durationMs: aiRes.durationMs,
        summary: aiRes.summary,
        proposal: aiRes.proposal,
        sessionId: targetSession?.id ?? null,
      });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/ide/run', async (req, res) => {
    try {
      const command = String(req.body?.command || '').trim();
      const result = await runIdeCommand(ctx.workspaceRoot, command);
      res.json(result);
    } catch (err) {
      res.status(500).json({ ok: false, allowed: false, error: (err as Error).message });
    }
  });

  // --- Real Coder Connection & Multi-Backend Bridge Routes (/api/coders/*) ---
  const ALLOWED_CODERS: RemoteCoderKind[] = ['antigravity', 'opencode', 'claude_code', 'cursor', 'codex', 'omnicoder'];

  app.get('/api/coders/status', async (req, res) => {
    try {
      const baseUrl = resolveRequestBaseUrl(req);
      const appState = ctx.getAppState();
      const env = await detectLocalCoderEnvironment(ctx.workspaceRoot);
      const daemons = Array.from(clients)
        .filter((c) => c.role === 'host_daemon' && c.ws.readyState === WebSocket.OPEN)
        .map((c) => ({
          deviceId: c.deviceId,
          deviceName: c.deviceName,
          coder: c.daemonCoder ?? 'claude_code',
          cwd: c.daemonCwd ?? '',
          agentCmd: c.daemonAgentCmd ?? '',
          connectedAt: c.connectedAt,
        }));

      const providers = (appState.llmProviders ?? []).map((p) => ({
        id: p.id,
        name: p.name,
        format: p.format,
        baseUrl: p.baseUrl,
        isLocal: p.isLocal,
        enabled: p.enabled,
        envKey: p.envKey,
        hasApiKey: Boolean(p.envKey && String(process.env[p.envKey] || '').trim()),
      }));

      const llmModels = (appState.llmModels ?? [])
        .filter((m) => m.enabled)
        .map((m) => ({
          id: m.id,
          modelId: m.modelId,
          displayName: m.displayName,
          providerId: m.providerId,
        }));

      const externalMcps = (appState.mcpServers ?? [])
        .filter((m) => m.isExternal)
        .map((m) => ({
          id: m.id,
          transport: m.transport || 'streamable-http',
          endpointUrl: m.endpointUrl ?? '',
          command: m.command,
          args: m.args,
          tools: m.tools,
          lastProbeOk: Boolean(m.lastProbeOk),
          lastLatencyMs: m.lastLatencyMs,
          lastProbeError: m.lastProbeError,
          protocolVersion: m.protocolVersion,
        }));

      const bundles = ALLOWED_CODERS.map((coder) =>
        buildCoderIntegrationBundle({
          coder,
          baseUrl,
          workspaceRoot: ctx.workspaceRoot,
          provider: (appState.llmProviders ?? []).find((p) => p.enabled) ?? null,
        }),
      );

      res.json({
        ok: true,
        mcpHttpUrl: `${baseUrl}/api/mcp/rpc`,
        wsUrl: baseUrl.replace(/^https:/i, 'wss:').replace(/^http:/i, 'ws:') + '/ws/remote',
        geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
        privacyScope: appState.privacyScope,
        env,
        daemons,
        providers,
        llmModels,
        externalMcps,
        configs: bundles.map((b) => ({
          coder: b.coder,
          label: b.label,
          configRelPath: b.configRelPath,
          existsInWorkspace: b.existsInWorkspace,
          alreadyConfigured: b.alreadyConfigured,
        })),
      });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.get('/api/coders/config', (req, res) => {
    const baseUrl = resolveRequestBaseUrl(req);
    const appState = ctx.getAppState();
    const rawCoder = String(req.query.coder || 'claude_code') as RemoteCoderKind;
    const coder: RemoteCoderKind = ALLOWED_CODERS.includes(rawCoder) ? rawCoder : 'claude_code';
    const providerId = typeof req.query.providerId === 'string' ? req.query.providerId.trim() : '';
    const modelId = typeof req.query.modelId === 'string' ? req.query.modelId.trim() : '';
    const useOmniRoute = req.query.useOmniRoute === '1' || req.query.useOmniRoute === 'true';
    const omniRouteCombo = typeof req.query.omniRouteCombo === 'string' ? req.query.omniRouteCombo.trim() : '';
    const provider = providerId
      ? (appState.llmProviders ?? []).find((p) => p.id === providerId) ?? null
      : (appState.llmProviders ?? []).find((p) => p.enabled) ?? null;

    const bundle = buildCoderIntegrationBundle({
      coder,
      baseUrl,
      workspaceRoot: ctx.workspaceRoot,
      provider,
      modelId: modelId || undefined,
      useOmniRoute,
      omniRouteCombo: omniRouteCombo || undefined,
    });

    if (req.query.raw === '1') {
      res.type(bundle.configFormat === 'toml' ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8');
      res.send(bundle.configContent);
      return;
    }
    res.json({ ok: true, bundle });
  });

  app.post('/api/coders/install', (req, res) => {
    try {
      const baseUrl = resolveRequestBaseUrl(req);
      const appState = ctx.getAppState();
      const rawCoder = String(req.body?.coder || 'claude_code') as RemoteCoderKind;
      const coder: RemoteCoderKind = ALLOWED_CODERS.includes(rawCoder) ? rawCoder : 'claude_code';
      const providerId = typeof req.body?.providerId === 'string' ? req.body.providerId.trim() : '';
      const modelId = typeof req.body?.modelId === 'string' ? req.body.modelId.trim() : '';
      const useOmniRoute = Boolean(req.body?.useOmniRoute);
      const omniRouteCombo = typeof req.body?.omniRouteCombo === 'string' ? req.body.omniRouteCombo.trim() : '';
      const provider = providerId
        ? (appState.llmProviders ?? []).find((p) => p.id === providerId) ?? null
        : (appState.llmProviders ?? []).find((p) => p.enabled) ?? null;

      const bundle = buildCoderIntegrationBundle({
        coder,
        baseUrl,
        workspaceRoot: ctx.workspaceRoot,
        provider,
        modelId: modelId || undefined,
        useOmniRoute,
        omniRouteCombo: omniRouteCombo || undefined,
      });
      const written = writeCoderConfigToWorkspace(ctx.workspaceRoot, bundle);
      ctx.broadcastFleetEvent({
        level: 'ok',
        step: 'coder-config-install',
        message: `Записан конфиг ${written.relPath} для ${bundle.label} (${written.bytes} Б, ${written.merged ? 'объединён' : 'создан'})`,
      });
      res.json({ ...written, bundle });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/coders/sync-all', (req, res) => {
    try {
      const baseUrl = resolveRequestBaseUrl(req);
      const appState = ctx.getAppState();
      const providerId = typeof req.body?.providerId === 'string' ? req.body.providerId.trim() : '';
      const modelId = typeof req.body?.modelId === 'string' ? req.body.modelId.trim() : '';
      const useOmniRoute = Boolean(req.body?.useOmniRoute);
      const omniRouteCombo = typeof req.body?.omniRouteCombo === 'string' ? req.body.omniRouteCombo.trim() : '';
      const provider = providerId
        ? (appState.llmProviders ?? []).find((p) => p.id === providerId) ?? null
        : (appState.llmProviders ?? []).find((p) => p.enabled) ?? null;

      const results: Array<{
        coder: RemoteCoderKind;
        label: string;
        relPath: string;
        bytes: number;
        merged: boolean;
        blake3: string;
        ok: boolean;
        error?: string;
      }> = [];

      for (const coder of ALLOWED_CODERS) {
        try {
          const bundle = buildCoderIntegrationBundle({
            coder,
            baseUrl,
            workspaceRoot: ctx.workspaceRoot,
            provider,
            modelId: modelId || undefined,
            useOmniRoute,
            omniRouteCombo: omniRouteCombo || undefined,
          });
          const written = writeCoderConfigToWorkspace(ctx.workspaceRoot, bundle);
          results.push({
            coder,
            label: bundle.label,
            relPath: written.relPath,
            bytes: written.bytes,
            merged: written.merged,
            blake3: written.blake3,
            ok: true,
          });
        } catch (err) {
          results.push({
            coder,
            label: coder,
            relPath: '',
            bytes: 0,
            merged: false,
            blake3: '',
            ok: false,
            error: (err as Error).message,
          });
        }
      }

      const syncedCount = results.filter((r) => r.ok).length;
      ctx.broadcastFleetEvent({
        level: syncedCount === ALLOWED_CODERS.length ? 'ok' : 'warn',
        step: 'coder-sync-all',
        message: `Пакетная синхронизация кодеров: записано ${syncedCount}/${ALLOWED_CODERS.length} конфигов${useOmniRoute ? ` (OmniRoute ${omniRouteCombo || 'auto'})` : ''}`,
      });
      res.json({
        ok: syncedCount > 0,
        syncedCount,
        totalCoders: ALLOWED_CODERS.length,
        useOmniRoute,
        omniRouteCombo: omniRouteCombo || 'omniroute/auto',
        results,
      });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.get('/api/coders/mcp-bridge-script', (req, res) => {
    const baseUrl = resolveRequestBaseUrl(req);
    const script = generateMcpStdioBridgeScript(`${baseUrl}/api/mcp/rpc`);
    res.setHeader('Content-Disposition', 'attachment; filename="omni-mcp-stdio-bridge.mjs"');
    res.type('application/javascript; charset=utf-8');
    res.send(script);
  });

  app.post('/api/coders/handshake', async (req, res) => {
    const target = String(req.body?.target || 'mcp');
    const baseUrl = resolveRequestBaseUrl(req);
    const appState = ctx.getAppState();

    if (target === 'mcp') {
      const t0 = Date.now();
      try {
        const initResp = await fetch(`${baseUrl}/api/mcp/rpc`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method: 'initialize',
            params: { protocolVersion: '2024-11-05', clientInfo: { name: 'omni-handshake', version: '1.0' } },
          }),
        });
        const initJson = (await initResp.json()) as { result?: { protocolVersion?: string; serverInfo?: { name?: string; version?: string } } };
        const sessionId = initResp.headers.get('mcp-session-id') || '';

        const notifResp = await fetch(`${baseUrl}/api/mcp/rpc`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(sessionId ? { 'Mcp-Session-Id': sessionId } : {}) },
          body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
        });

        const listResp = await fetch(`${baseUrl}/api/mcp/rpc`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(sessionId ? { 'Mcp-Session-Id': sessionId } : {}) },
          body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }),
        });
        const listJson = (await listResp.json()) as { result?: { tools?: unknown[] } };
        const latencyMs = Date.now() - t0;
        res.json({
          ok: initResp.ok && notifResp.status === 202 && listResp.ok,
          target: 'mcp',
          url: `${baseUrl}/api/mcp/rpc`,
          latencyMs,
          protocolVersion: initJson.result?.protocolVersion ?? 'unknown',
          serverName: initJson.result?.serverInfo?.name ?? 'omniagents-os-mcp',
          initializedStatus: notifResp.status,
          toolsCount: listJson.result?.tools?.length ?? 0,
        });
      } catch (err) {
        res.status(502).json({ ok: false, target: 'mcp', error: (err as Error).message });
      }
      return;
    }

    if (target === 'provider') {
      const providerId = String(req.body?.providerId || '');
      const provider = (appState.llmProviders ?? []).find((p) => p.id === providerId);
      if (!provider) {
        res.status(404).json({ ok: false, target: 'provider', error: 'Провайдер не найден' });
        return;
      }
      const probe = await probeProviderEndpoint(provider);
      res.json({ target: 'provider', ...probe });
      return;
    }

    if (target === 'daemon') {
      const deviceId = String(req.body?.deviceId || '');
      const daemon = Array.from(clients).find(
        (c) => c.role === 'host_daemon' && c.ws.readyState === WebSocket.OPEN && (!deviceId || c.deviceId === deviceId),
      );
      if (!daemon) {
        res.status(404).json({ ok: false, target: 'daemon', error: 'Нет подключённого Host Daemon по WebSocket' });
        return;
      }
      const nonce = crypto.randomBytes(6).toString('hex');
      const rttMs = await new Promise<number | null>((resolve) => {
        const timer = setTimeout(() => {
          pendingDaemonPings.delete(nonce);
          resolve(null);
        }, 2500);
        pendingDaemonPings.set(nonce, {
          startedAt: Date.now(),
          resolve: (ms) => {
            clearTimeout(timer);
            resolve(ms);
          },
        });
        daemon.ws.send(JSON.stringify({ type: 'daemon:ping', nonce }));
      });
      if (rttMs === null) {
        res.status(504).json({ ok: false, target: 'daemon', deviceId: daemon.deviceId, error: 'Таймаут daemon:pong (2.5с)' });
        return;
      }
      res.json({
        ok: true,
        target: 'daemon',
        deviceId: daemon.deviceId,
        deviceName: daemon.deviceName,
        coder: daemon.daemonCoder,
        rttMs,
      });
      return;
    }

    res.status(400).json({ ok: false, error: `Неизвестная цель проверки: ${target}` });
  });

  // --- ACP JSON-RPC 2.0 Helpers & Endpoints (kodizm/acp) ---
  const createAcpSession = (opts: { coder: string; title?: string; cwd?: string }) => {
    const coderKind: RemoteCoderKind = ALLOWED_CODERS.includes(opts.coder as RemoteCoderKind)
      ? (opts.coder as RemoteCoderKind)
      : 'claude_code';
    const session = createRemoteSession(bridgeState, {
      title: opts.title || `ACP ${coderKind}`,
      coder: coderKind,
      workspaceDir: opts.cwd ? resolveSessionRoot(ctx.workspaceRoot, opts.cwd) : ctx.workspaceRoot,
      executionMode: 'agent',
    });
    session.acpSessionId = `acp-${session.id}`;
    broadcastSessions();
    return {
      id: session.id,
      title: session.title,
      coder: session.coder,
      model: session.model,
      workspaceDir: session.workspaceDir,
    };
  };

  const promptAcpSession = async (opts: { sessionId: string; prompt: string; coder?: string }) => {
    const res = await executeRemoteSessionPrompt({
      sessionId: opts.sessionId,
      prompt: opts.prompt,
      deviceName: 'ACP JSON-RPC Client',
      overrideCoder: ALLOWED_CODERS.includes(opts.coder as RemoteCoderKind)
        ? (opts.coder as RemoteCoderKind)
        : undefined,
    });
    return {
      reply: res.message?.content || 'Задача поставлена в очередь ACP сессии',
      toolCallsCount: res.message?.toolCalls?.length ?? 0,
      backendUsed: res.session.lastBackendUsed,
    };
  };

  const cancelAcpSession = (sid: string) => {
    const sess = bridgeState.sessions.find((s) => s.id === sid);
    if (!sess) return false;
    cancelledSessions.add(sid);
    sess.status = 'idle';
    broadcastSessions();
    return true;
  };

  app.get('/api/acp/status', (_req, res) => {
    res.json({
      ok: true,
      protocolVersion: '2026-01-acp',
      rpcEndpoint: '/api/acp/rpc',
      sessionsCount: bridgeState.sessions.length,
      supportedMethods: ['initialize', 'session/list', 'session/new', 'session/prompt', 'session/cancel'],
    });
  });

  app.post('/api/acp/rpc', async (req, res) => {
    try {
      const rpcReq = (req.body ?? {}) as AcpRpcRequest;
      const rpcResp = await handleAcpJsonRpc(rpcReq, {
        listSessions: () =>
          bridgeState.sessions.map((s) => ({
            id: s.id,
            title: s.title,
            coder: s.coder,
            model: s.model,
            status: s.status,
            workspaceDir: s.workspaceDir,
            updatedAt: s.updatedAt,
          })),
        createSession: createAcpSession,
        promptSession: promptAcpSession,
        cancelSession: cancelAcpSession,
      });
      res.status(rpcResp.error ? 400 : 200).json(rpcResp);
    } catch (err) {
      res.status(500).json({ jsonrpc: '2.0', id: req.body?.id ?? null, error: { code: -32000, message: (err as Error).message } });
    }
  });

  // --- Real Git Worktree Isolation Endpoints (ComposioHQ/agent-orchestrator) ---
  app.get('/api/worktrees', async (_req, res) => {
    try {
      const listed = await listAgentWorktrees(ctx.workspaceRoot);
      res.json({ ok: true, ...listed });
    } catch (err) {
      res.status(500).json({ ok: false, error: (err as Error).message });
    }
  });

  app.post('/api/worktrees/create', async (req, res) => {
    try {
      const slug = typeof req.body?.slug === 'string' ? req.body.slug : undefined;
      const branchName = typeof req.body?.branchName === 'string' ? req.body.branchName : undefined;
      const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId.trim() : '';
      const autoInitGitIfMissing = Boolean(req.body?.autoInitGitIfMissing);

      const created = await createAgentWorktree({
        workspaceRoot: ctx.workspaceRoot,
        slug,
        branchName,
        autoInitGitIfMissing,
      });
      if (!created.ok) {
        res.status(created.error === 'NOT_A_GIT_REPO' ? 409 : 400).json(created);
        return;
      }

      if (sessionId) {
        const sess = bridgeState.sessions.find((s) => s.id === sessionId);
        if (sess) {
          sess.workspaceDir = created.worktreePath;
          sess.worktreeSlug = created.slug;
          sess.worktreeBranch = created.branch;
          broadcastSessions();
        }
      }

      ctx.broadcastFleetEvent({
        level: 'ok',
        step: 'git-worktree-create',
        message: `Изолированный Git Worktree: ${created.relPath} (ветка ${created.branch})`,
      });
      const listed = await listAgentWorktrees(ctx.workspaceRoot);
      res.json({ ...created, worktrees: listed.worktrees, sessions: bridgeState.sessions });
    } catch (err) {
      res.status(400).json({ ok: false, error: (err as Error).message });
    }
  });

  app.get('/api/worktrees/:slug/diff', async (req, res) => {
    try {
      const diff = await getWorktreeDiff(ctx.workspaceRoot, String(req.params.slug || ''));
      res.json(diff);
    } catch (err) {
      res.status(400).json({ ok: false, error: (err as Error).message });
    }
  });

  app.post('/api/worktrees/:slug/merge', async (req, res) => {
    try {
      const slug = String(req.params.slug || '');
      const merged = await mergeAgentWorktree({
        workspaceRoot: ctx.workspaceRoot,
        slug,
        commitMessage: typeof req.body?.commitMessage === 'string' ? req.body.commitMessage : undefined,
      });
      ctx.broadcastFleetEvent({
        level: 'ok',
        step: 'git-worktree-merge',
        message: `Worktree ${slug} (${merged.mergedBranch}) влит в HEAD (${merged.commitHash || 'ok'})`,
      });
      const listed = await listAgentWorktrees(ctx.workspaceRoot);
      res.json({ ...merged, worktrees: listed.worktrees });
    } catch (err) {
      res.status(400).json({ ok: false, error: (err as Error).message });
    }
  });

  app.delete('/api/worktrees/:slug', async (req, res) => {
    try {
      const slug = String(req.params.slug || '');
      const deleteBranch = req.query.deleteBranch === '1' || Boolean(req.body?.deleteBranch);
      const removed = await removeAgentWorktree(ctx.workspaceRoot, slug, deleteBranch);
      let updatedAny = false;
      for (const s of bridgeState.sessions) {
        if (s.worktreeSlug === removed.slug) {
          s.workspaceDir = ctx.workspaceRoot;
          s.worktreeSlug = undefined;
          s.worktreeBranch = undefined;
          updatedAny = true;
        }
      }
      if (updatedAny) broadcastSessions();
      const listed = await listAgentWorktrees(ctx.workspaceRoot);
      res.json({ ...removed, worktrees: listed.worktrees, sessions: bridgeState.sessions });
    } catch (err) {
      res.status(400).json({ ok: false, error: (err as Error).message });
    }
  });

  // --- Two-Way P2P Multi-Agent Bridge Endpoints (KeeVeeG/multi-agent-bridge) ---
  app.get('/api/agent-bridge/channels', (_req, res) => {
    res.json({
      ok: true,
      channels: loadP2PBridgeChannels(ctx.workspaceRoot),
    });
  });

  app.post('/api/agent-bridge/handoff', async (req, res) => {
    try {
      const fromSessionId = String(req.body?.fromSessionId || '').trim();
      const toSessionId = String(req.body?.toSessionId || '').trim();
      const prompt = String(req.body?.prompt || '').trim();
      const maxHops = Number(req.body?.maxHops ?? 4);
      const autoExecute = req.body?.autoExecute !== false;

      if (!fromSessionId || !toSessionId || !prompt) {
        res.status(400).json({ error: 'Передайте fromSessionId, toSessionId и prompt' });
        return;
      }
      const fromSess = bridgeState.sessions.find((s) => s.id === fromSessionId);
      const toSess = bridgeState.sessions.find((s) => s.id === toSessionId);
      if (!fromSess || !toSess) {
        res.status(404).json({ error: 'Одна из указанных сессий не найдена' });
        return;
      }

      const contextExcerpt = fromSess.messages
        .slice(-2)
        .map((m) => `${m.role}: ${m.content.slice(0, 220)}`)
        .join('\n');

      const p2p = recordP2PHandoff({
        workspaceRoot: ctx.workspaceRoot,
        fromSessionId: fromSess.id,
        fromCoder: fromSess.coder,
        toSessionId: toSess.id,
        toCoder: toSess.coder,
        prompt,
        contextExcerpt,
        maxHops,
      });

      if (p2p.message.loopBlocked) {
        res.status(429).json({
          ok: false,
          loopBlocked: true,
          ...p2p,
          error: `P2P Loop Guard: достигнут лимит переходов (${p2p.message.hopIndex} > ${p2p.message.maxHops})`,
        });
        return;
      }

      if (autoExecute) {
        const execOut = await executeRemoteSessionPrompt({
          sessionId: toSess.id,
          prompt: `[P2P Handoff от ${fromSess.coder} · hop ${p2p.message.hopIndex}/${p2p.message.maxHops}] ${prompt}`,
          deviceName: `P2P Bridge (${fromSess.coder})`,
        });
        if (execOut.message?.content) {
          p2p.message.status = 'executed';
          p2p.message.replyExcerpt = execOut.message.content.slice(0, 800);
        }
      }

      ctx.broadcastFleetEvent({
        level: 'ok',
        step: 'p2p-handoff',
        message: `P2P Handoff ${fromSess.coder} -> ${toSess.coder} (hop ${p2p.message.hopIndex}/${p2p.message.maxHops})`,
      });
      res.json({ ok: true, ...p2p, sessions: bridgeState.sessions });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // --- Direct Local CLI Coder Execution (/api/coders/exec-local) ---
  app.post('/api/coders/exec-local', async (req, res) => {
    try {
      const appState = ctx.getAppState();
      const rawCoder = String(req.body?.coder || 'claude_code') as RemoteCoderKind;
      const coder: RemoteCoderKind = ALLOWED_CODERS.includes(rawCoder) ? rawCoder : 'claude_code';
      const prompt = String(req.body?.prompt || '').trim();
      const useOmniRoute = Boolean(req.body?.useOmniRoute);
      const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId.trim() : '';

      if (appState.privacyScope === 'AIRGAPPED_LOCAL_ONLY' && coder !== 'omnicoder') {
        res.status(403).json({
          ok: false,
          error: `PrivacyGate (AIRGAPPED_LOCAL_ONLY) блокирует запуск облачного CLI-кодера ${coder}.`,
        });
        return;
      }

      const sess = sessionId ? bridgeState.sessions.find((s) => s.id === sessionId) : undefined;
      const cwd = resolveSessionRoot(ctx.workspaceRoot, sess?.workspaceDir);
      const baseUrl = resolveRequestBaseUrl(req);
      const result = await execLocalCoderCliPrompt({
        coder,
        prompt,
        cwd,
        baseUrl,
        useOmniRoute,
      });

      res.status(result.ok ? 200 : 422).json(result);
    } catch (err) {
      res.status(400).json({ ok: false, error: (err as Error).message });
    }
  });

  // --- Multi-Agent Competitive Best-of-N Swarm Race (/api/agents/swarm-race) ---
  app.post('/api/agents/swarm-race', async (req, res) => {
    try {
      const prompt = String(req.body?.prompt || '').trim();
      if (!prompt) {
        res.status(400).json({ error: 'Укажите задачу (prompt) для запуска Swarm Race.' });
        return;
      }

      const rawIds = Array.isArray(req.body?.sessionIds)
        ? (req.body.sessionIds as unknown[]).map((x) => String(x || '').trim()).filter(Boolean)
        : [];
      const uniqueIds = Array.from(new Set(rawIds)).slice(0, 4);
      const targetSessions =
        uniqueIds.length >= 2
          ? uniqueIds
              .map((id) => bridgeState.sessions.find((s) => s.id === id))
              .filter((s): s is NonNullable<typeof s> => Boolean(s))
          : bridgeState.sessions.slice(0, Math.min(3, bridgeState.sessions.length));

      if (targetSessions.length < 2) {
        res.status(400).json({ error: 'Для конкурентной гонки Swarm Race нужно минимум 2 активные сессии агентов.' });
        return;
      }

      const isolateWorktrees = Boolean(req.body?.isolateWorktrees);
      const raceId = `race-${crypto.randomBytes(4).toString('hex')}`;

      const contenders: SwarmRaceContenderInput[] = await Promise.all(
        targetSessions.map(async (sess) => {
          const t0 = Date.now();
          let wtBranch = sess.worktreeBranch;
          if (isolateWorktrees && !wtBranch) {
            try {
              const created = await createAgentWorktree({
                workspaceRoot: ctx.workspaceRoot,
                slug: `${sess.coder}-${raceId.slice(-4)}`,
                autoInitGitIfMissing: true,
              });
              if (created.ok) {
                wtBranch = created.branch;
                sess.worktreeSlug = created.slug;
                sess.worktreeBranch = created.branch;
                sess.workspaceDir = created.worktreePath;
              }
            } catch {
              // continue race without blocking if git init unavailable
            }
          }

          try {
            const out = await executeRemoteSessionPrompt({
              sessionId: sess.id,
              prompt,
              deviceName: `Swarm Race · ${raceId}`,
            });
            const latencyMs = Math.max(1, Date.now() - t0);
            const reply = out.message?.content ?? '';
            return {
              sessionId: sess.id,
              sessionTitle: sess.title,
              coder: sess.coder,
              model: sess.model,
              ok: Boolean(reply.trim()),
              reply,
              latencyMs,
              toolCallsCount: out.message?.toolCalls?.length ?? 0,
              backendUsed: sess.lastBackendUsed || sess.executionBackend || 'auto',
              worktreeBranch: wtBranch,
            };
          } catch (err) {
            return {
              sessionId: sess.id,
              sessionTitle: sess.title,
              coder: sess.coder,
              model: sess.model,
              ok: false,
              reply: '',
              error: (err as Error).message,
              latencyMs: Math.max(1, Date.now() - t0),
              toolCallsCount: 0,
              backendUsed: 'error',
              worktreeBranch: wtBranch,
            };
          }
        }),
      );

      const summary = rankSwarmRaceResults({
        raceId,
        prompt,
        contenders,
      });

      broadcastSessions();
      ctx.broadcastFleetEvent({
        level: summary.winnerSessionId ? 'ok' : 'warn',
        step: 'swarm-race',
        message: `Swarm Race ${raceId} (${summary.totalContenders} агентов): победитель ${summary.winnerCoder || '—'} · score ${summary.winnerScore}/100`,
      });
      res.json({ ok: true, race: summary, sessions: bridgeState.sessions });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/agents/swarm-race/promote', (req, res) => {
    try {
      const targetSessionId = String(req.body?.targetSessionId || '').trim();
      const winnerCoder = String(req.body?.winnerCoder || 'agent').trim();
      const winnerTitle = String(req.body?.winnerTitle || winnerCoder).trim();
      const winnerScore = Number(req.body?.winnerScore ?? 0);
      const reply = String(req.body?.reply || '').trim();
      const raceId = String(req.body?.raceId || 'race').trim();

      const targetSess = bridgeState.sessions.find((s) => s.id === targetSessionId);
      if (!targetSess) {
        res.status(404).json({ error: 'Целевая сессия не найдена.' });
        return;
      }
      if (!reply) {
        res.status(400).json({ error: 'Пустой ответ победителя для переноса.' });
        return;
      }

      appendRemoteSessionMessage(bridgeState, targetSess.id, {
        role: 'agent',
        coder: targetSess.coder,
        content: `🏆 **[Swarm Race ${raceId} · Победитель: ${winnerTitle} (${winnerCoder}) · Score ${winnerScore}/100]**\n\n${reply.slice(0, 4000)}`,
        deviceName: 'Swarm Race Winner',
      });
      addSessionTodo(
        bridgeState,
        targetSess.id,
        `Проверить и применить решение победителя ${winnerCoder} (${raceId})`,
        `Score ${winnerScore}/100`,
      );
      broadcastSessions();
      res.json({ ok: true, session: targetSess, sessions: bridgeState.sessions });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // --- Bridge DAG Orchestrator -> Real Live Agent Session ---
  app.post('/api/orchestrator/dispatch-to-agent', async (req, res) => {
    try {
      const prompt = String(req.body?.prompt || '').trim();
      if (!prompt) {
        res.status(400).json({ error: 'Укажите задачу (prompt) для запуска DAG в сессии агента.' });
        return;
      }

      const seed = buildDagAgentSeedPayload({
        prompt,
        coder: typeof req.body?.coder === 'string' ? req.body.coder : undefined,
        detectedDomain: typeof req.body?.detectedDomain === 'string' ? req.body.detectedDomain : undefined,
        policyProfile: typeof req.body?.policyProfile === 'string' ? req.body.policyProfile : undefined,
        selectedSkills: Array.isArray(req.body?.selectedSkills)
          ? (req.body.selectedSkills as unknown[]).map((x) => String(x || '')).filter(Boolean)
          : [],
        selectedMcps: Array.isArray(req.body?.selectedMcps)
          ? (req.body.selectedMcps as unknown[]).map((x) => String(x || '')).filter(Boolean)
          : [],
        steps: Array.isArray(req.body?.steps)
          ? (req.body.steps as Array<{ title: string; phase?: string; targetId?: string }>)
          : [],
      });

      const session = createRemoteSession(bridgeState, {
        coder: seed.coder,
        persona: 'antigravity_mobile',
        title: seed.title,
        executionMode: 'agent',
        reasoningEffort: 'high',
        permissionPolicy: 'ask_hitl',
      });

      if (seed.pinnedSkills.length > 0 || seed.pinnedMcps.length > 0) {
        updateRemoteSession(bridgeState, session.id, {
          pinnedSkills: seed.pinnedSkills,
          pinnedMcps: seed.pinnedMcps,
        });
      }

      if (seed.todoTitles.length > 0) {
        setSessionTodos(
          bridgeState,
          session.id,
          seed.todoTitles.map((t, idx) => ({
            id: `todo-dag-${crypto.randomBytes(3).toString('hex')}-${idx}`,
            title: `${idx + 1}. ${t}`,
            status: 'pending' as const,
          })),
        );
      }

      appendRemoteSessionMessage(bridgeState, session.id, {
        role: 'system',
        coder: session.coder,
        content: seed.kickoffPrompt,
        deviceName: 'DAG Orchestrator',
      });
      broadcastSessions();

      if (req.body?.autoExecute === true) {
        await executeRemoteSessionPrompt({
          sessionId: session.id,
          prompt,
          deviceName: 'DAG Orchestrator',
        });
      }

      ctx.broadcastFleetEvent({
        level: 'ok',
        step: 'dag-to-agent',
        message: `DAG перенесён в живую сессию «${session.title}» (${session.coder}, ${seed.todoTitles.length} шагов, ${seed.pinnedSkills.length} SKILL.md)`,
      });

      res.json({
        ok: true,
        session,
        sessions: bridgeState.sessions,
        pinnedSkillsCount: seed.pinnedSkills.length,
        pinnedMcpsCount: seed.pinnedMcps.length,
        todosCount: seed.todoTitles.length,
      });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // --- Real Background Watchers & Autonomous Triggers (.omni/watchers.json) ---
  const watchersState = loadWatchersState(ctx.workspaceRoot);
  const activeWatcherRuns = new Set<string>();

  const runWatcherWithContext = async (watcherId: string) => {
    if (activeWatcherRuns.has(watcherId)) {
      throw new Error('Этот наблюдатель уже выполняется.');
    }
    activeWatcherRuns.add(watcherId);
    try {
      const run = await runWatcherRule(watchersState, watcherId, {
        workspaceRoot: ctx.workspaceRoot,
        omniRoute: ctx.getOmniRouteState?.(),
        dispatchToSession: async (sessionId, prompt, watcherName) => {
          const target =
            bridgeState.sessions.find((s) => s.id === sessionId) ??
            bridgeState.sessions[0] ??
            null;
          if (!target) return null;
          await executeRemoteSessionPrompt({
            sessionId: target.id,
            prompt,
            deviceName: `Watcher · ${watcherName}`,
          });
          return target.id;
        },
      });
      saveWatchersState(ctx.workspaceRoot, watchersState);
      ctx.broadcastFleetEvent({
        level: run.status === 'ok' ? 'ok' : 'warn',
        step: 'watcher-run',
        message: `Watcher «${run.watcherName}» [${run.status.toUpperCase()}]: ${run.summary} (${run.durationMs} мс)`,
      });
      return run;
    } finally {
      activeWatcherRuns.delete(watcherId);
    }
  };

  // Background interval scheduler for enabled watchers (30s tick, unref'd so Node exits cleanly)
  const watcherSchedulerTimer = setInterval(() => {
    if (!watchersState.schedulerEnabled) return;
    watchersState.lastSchedulerTickAt = new Date().toISOString();
    const due = findDueWatchers(watchersState);
    if (due.length === 0) return;
    void (async () => {
      for (const rule of due) {
        if (activeWatcherRuns.has(rule.id)) continue;
        try {
          await runWatcherWithContext(rule.id);
        } catch {
          // Recorded in watcher state or skipped due to overlap
        }
      }
    })();
  }, 30_000);
  watcherSchedulerTimer.unref();

  app.get('/api/watchers', (_req, res) => {
    res.json({
      ok: true,
      schedulerEnabled: watchersState.schedulerEnabled,
      lastSchedulerTickAt: watchersState.lastSchedulerTickAt,
      watchers: watchersState.watchers,
      recentRuns: watchersState.recentRuns,
    });
  });

  app.post('/api/watchers/scheduler', (req, res) => {
    const enabled = Boolean(req.body?.enabled);
    watchersState.schedulerEnabled = enabled;
    watchersState.lastSchedulerTickAt = new Date().toISOString();
    saveWatchersState(ctx.workspaceRoot, watchersState);
    ctx.broadcastFleetEvent({
      level: 'info',
      step: 'watcher-scheduler',
      message: `Фоновый авто-цикл наблюдателей ${enabled ? 'ВКЛЮЧЁН (тик 30 с)' : 'ОСТАНОВЛЕН'}`,
    });
    res.json({
      ok: true,
      schedulerEnabled: watchersState.schedulerEnabled,
      lastSchedulerTickAt: watchersState.lastSchedulerTickAt,
      watchers: watchersState.watchers,
    });
  });

  app.post('/api/watchers/run-due', async (req, res) => {
    const onlyDue = Boolean(req.body?.onlyDue);
    const targets = onlyDue
      ? findDueWatchers(watchersState)
      : watchersState.watchers.filter((w) => w.enabled);
    const runs = [];
    for (const rule of targets.slice(0, 8)) {
      if (activeWatcherRuns.has(rule.id)) continue;
      try {
        const r = await runWatcherWithContext(rule.id);
        runs.push(r);
      } catch {
        // skip busy watcher
      }
    }
    watchersState.lastSchedulerTickAt = new Date().toISOString();
    saveWatchersState(ctx.workspaceRoot, watchersState);
    res.json({
      ok: true,
      ranCount: runs.length,
      runs,
      schedulerEnabled: watchersState.schedulerEnabled,
      lastSchedulerTickAt: watchersState.lastSchedulerTickAt,
      watchers: watchersState.watchers,
      recentRuns: watchersState.recentRuns,
    });
  });

  app.post('/api/watchers', (req, res) => {
    try {
      const rule = createWatcherRule(watchersState, {
        name: String(req.body?.name ?? ''),
        kind: String(req.body?.kind ?? 'gitleaks_scan') as WatcherCheckKind,
        targetPath: typeof req.body?.targetPath === 'string' ? req.body.targetPath : '.',
        commandOrPrompt: typeof req.body?.commandOrPrompt === 'string' ? req.body.commandOrPrompt : undefined,
        intervalMinutes: Number(req.body?.intervalMinutes ?? 15),
        enabled: req.body?.enabled !== false,
        autoDispatchOnAlert: Boolean(req.body?.autoDispatchOnAlert),
        targetSessionId: typeof req.body?.targetSessionId === 'string' ? req.body.targetSessionId : undefined,
      });
      saveWatchersState(ctx.workspaceRoot, watchersState);
      res.json({
        ok: true,
        watcher: rule,
        watchers: watchersState.watchers,
        recentRuns: watchersState.recentRuns,
      });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.patch('/api/watchers/:id', (req, res) => {
    const updated = updateWatcherRule(watchersState, req.params.id, {
      name: typeof req.body?.name === 'string' ? req.body.name : undefined,
      enabled: typeof req.body?.enabled === 'boolean' ? req.body.enabled : undefined,
      autoDispatchOnAlert:
        typeof req.body?.autoDispatchOnAlert === 'boolean' ? req.body.autoDispatchOnAlert : undefined,
      intervalMinutes:
        req.body?.intervalMinutes !== undefined ? Number(req.body.intervalMinutes) : undefined,
      targetPath: typeof req.body?.targetPath === 'string' ? req.body.targetPath : undefined,
      commandOrPrompt: typeof req.body?.commandOrPrompt === 'string' ? req.body.commandOrPrompt : undefined,
      targetSessionId: typeof req.body?.targetSessionId === 'string' ? req.body.targetSessionId : undefined,
    });
    if (!updated) {
      res.status(404).json({ error: 'Наблюдатель не найден.' });
      return;
    }
    saveWatchersState(ctx.workspaceRoot, watchersState);
    res.json({ ok: true, watcher: updated, watchers: watchersState.watchers });
  });

  app.delete('/api/watchers/:id', (req, res) => {
    const removed = deleteWatcherRule(watchersState, req.params.id);
    if (!removed) {
      res.status(404).json({ error: 'Наблюдатель не найден.' });
      return;
    }
    saveWatchersState(ctx.workspaceRoot, watchersState);
    res.json({ ok: true, watchers: watchersState.watchers });
  });

  app.post('/api/watchers/:id/run', async (req, res) => {
    try {
      const run = await runWatcherWithContext(req.params.id);
      res.json({
        ok: true,
        run,
        watchers: watchersState.watchers,
        recentRuns: watchersState.recentRuns,
      });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // --- Live Agent Session -> OmniDistill Golden Trace Harvester ---
  app.post('/api/distill/harvest-session', (req, res) => {
    try {
      const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId.trim() : '';
      const privacyScope = ctx.getAppState().privacyScope;
      const targets = sessionId
        ? bridgeState.sessions.filter((s) => s.id === sessionId)
        : bridgeState.sessions.slice(0, 6);

      if (sessionId && targets.length === 0) {
        res.status(404).json({ error: 'Сессия агента не найдена.' });
        return;
      }

      const harvested: DistillTraceRecord[] = [];
      let totalRedacted = 0;

      for (const sess of targets) {
        if (harvested.length >= 3) break;
        const result = harvestSessionToDistillTrace(sess, privacyScope);
        if (!result) continue;
        ctx.addDistillTrace?.(result.record);
        harvested.push(result.record);
        totalRedacted += result.redactedSecrets;
      }

      if (harvested.length === 0) {
        res.status(400).json({
          error: 'В выбранных сессиях пока нет завершённых ответов агента для сохранения в OmniDistill.',
        });
        return;
      }

      ctx.broadcastFleetEvent({
        level: 'ok',
        step: 'distill-harvest',
        message: `В OmniDistill перенесено ${harvested.length} трасс из живых сессий (санитайзер скрыл секретов: ${totalRedacted})`,
      });

      res.json({
        ok: true,
        harvestedCount: harvested.length,
        redactedSecrets: totalRedacted,
        records: harvested,
      });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // --- Multi-Session Broadcast Command (1-to-Many) ---
  app.post('/api/agents/broadcast', async (req, res) => {
    try {
      const prompt = String(req.body?.prompt ?? '').trim();
      if (!prompt) {
        res.status(400).json({ error: 'Укажите команду или задачу для рассылки агентам.' });
        return;
      }
      const requestedIds: string[] = Array.isArray(req.body?.sessionIds)
        ? req.body.sessionIds.filter((x: unknown): x is string => typeof x === 'string' && x.trim().length > 0)
        : [];
      const uniqueIds = Array.from(new Set(requestedIds)).slice(0, 6);
      const targets =
        uniqueIds.length > 0
          ? bridgeState.sessions.filter((s) => uniqueIds.includes(s.id))
          : bridgeState.sessions.slice(0, 4);

      if (targets.length === 0) {
        res.status(400).json({ error: 'Выберите хотя бы одну активную сессию агента.' });
        return;
      }

      const broadcastId = `bcast-${crypto.randomBytes(3).toString('hex')}`;
      const results = await Promise.all(
        targets.map(async (sess) => {
          const t0 = Date.now();
          try {
            await executeRemoteSessionPrompt({
              sessionId: sess.id,
              prompt,
              deviceName: `Broadcast ${broadcastId}`,
            });
            const refreshed = bridgeState.sessions.find((s) => s.id === sess.id);
            const lastAgentMsg = [...(refreshed?.messages ?? [])].reverse().find((m) => m.role === 'agent');
            return {
              sessionId: sess.id,
              title: sess.title,
              coder: sess.coder,
              ok: true,
              durationMs: Math.max(1, Date.now() - t0),
              preview: (lastAgentMsg?.content || 'Выполнено').slice(0, 220),
            };
          } catch (err) {
            return {
              sessionId: sess.id,
              title: sess.title,
              coder: sess.coder,
              ok: false,
              durationMs: Math.max(1, Date.now() - t0),
              preview: '',
              error: (err as Error).message,
            };
          }
        }),
      );

      const okCount = results.filter((r) => r.ok).length;
      ctx.broadcastFleetEvent({
        level: okCount === results.length ? 'ok' : 'warn',
        step: 'agent-broadcast',
        message: `Broadcast «${prompt.slice(0, 48)}»: успешно ${okCount}/${results.length} сессий`,
      });
      broadcastSessions();
      res.json({
        ok: true,
        broadcastId,
        prompt,
        okCount,
        total: results.length,
        results,
        sessions: bridgeState.sessions,
      });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // --- Portable Session Export & Import (Secret-Scrubbed JSON Snapshot) ---
  app.get('/api/remote/sessions/:id/export', (req, res) => {
    const sess = bridgeState.sessions.find((s) => s.id === req.params.id);
    if (!sess) {
      res.status(404).json({ error: 'Сессия не найдена.' });
      return;
    }
    const snapshot = exportSessionSnapshot(sess);
    res.json({ ok: true, snapshot });
  });

  app.post('/api/remote/sessions/import', (req, res) => {
    try {
      const rawSnapshot = req.body?.snapshot ?? req.body;
      const parsed = parseSessionSnapshot(rawSnapshot);
      const created = createRemoteSession(bridgeState, {
        title: parsed.title,
        coder: parsed.coder,
        model: parsed.model,
        executionMode: parsed.executionMode,
        reasoningEffort: parsed.reasoningEffort,
        permissionPolicy: parsed.permissionPolicy,
      });
      updateRemoteSession(bridgeState, created.id, {
        customRules: parsed.customRules,
        pinnedSkills: parsed.pinnedSkills,
        pinnedMcps: parsed.pinnedMcps,
      });
      if (parsed.todos.length > 0) {
        setSessionTodos(
          bridgeState,
          created.id,
          parsed.todos.map((t, idx) => ({
            id: `todo-imp-${idx + 1}-${crypto.randomBytes(2).toString('hex')}`,
            title: t.title,
            status: t.status,
            detail: t.detail,
          })),
        );
      }
      for (const m of parsed.messages) {
        appendRemoteSessionMessage(bridgeState, created.id, {
          role: m.role,
          coder: parsed.coder,
          content: m.content,
          deviceName: 'Snapshot Import',
        });
      }
      saveRemoteBridgeState(bridgeState);
      broadcastSessions();
      ctx.broadcastFleetEvent({
        level: 'ok',
        step: 'session-import',
        message: `Импортирована сессия «${created.title}» (${created.coder}, сообщений: ${parsed.messages.length})`,
      });
      res.json({ ok: true, session: created, sessions: bridgeState.sessions });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // --- Fleet Worker -> Live Agent Session Bridge ---
  app.post('/api/agents/from-worker', async (req, res) => {
    try {
      const workerId = typeof req.body?.workerId === 'string' ? req.body.workerId.trim() : '';
      const appState = ctx.getAppState();
      let workerPayload: FleetWorkerLike | null = null;

      if (workerId) {
        const found = appState.workers.find((w) => String(w.id ?? '') === workerId);
        if (!found) {
          res.status(404).json({ error: `Воркер ${workerId} не найден.` });
          return;
        }
        const proj = appState.projects.find((p) => p.id === String(found.projectId ?? ''));
        workerPayload = {
          id: String(found.id),
          taskTitle: String(found.taskTitle ?? found.title ?? found.id),
          coder: String(found.coder ?? 'omnicoder'),
          modelId: String(found.modelId ?? proj?.defaultModel ?? 'claude-sonnet-4'),
          phase: typeof found.phase === 'string' ? found.phase : undefined,
          topology: typeof found.topology === 'string' ? found.topology : undefined,
          branch: typeof found.branch === 'string' ? found.branch : undefined,
          projectName: proj?.name,
          projectRoot: proj?.repoPath || '.',
          executionReport:
            found.executionReport && typeof found.executionReport === 'object'
              ? (found.executionReport as FleetWorkerLike['executionReport'])
              : undefined,
        };
      } else {
        const taskTitle = String(req.body?.taskTitle ?? '').trim();
        if (!taskTitle) {
          res.status(400).json({ error: 'Укажите workerId или текст задачи (taskTitle).' });
          return;
        }
        workerPayload = {
          id: `fleet-${crypto.randomBytes(2).toString('hex')}`,
          taskTitle,
          coder: String(req.body?.coder ?? 'omnicoder'),
          modelId: String(req.body?.modelId ?? 'claude-sonnet-4'),
          phase: typeof req.body?.phase === 'string' ? req.body.phase : 'Implement',
          topology: typeof req.body?.topology === 'string' ? req.body.topology : 'Parallel Worktree',
          projectName: typeof req.body?.projectName === 'string' ? req.body.projectName : undefined,
          projectRoot: typeof req.body?.projectRoot === 'string' ? req.body.projectRoot : '.',
        };
      }

      const seed = buildWorkerSessionSeed(workerPayload);
      const session = createRemoteSession(bridgeState, {
        title: seed.title,
        coder: seed.coder,
        model: seed.model,
        executionMode: seed.executionMode,
      });
      updateRemoteSession(bridgeState, session.id, {
        customRules: seed.customRules,
      });

      for (const relPath of seed.contextFiles) {
        const abs = path.resolve(ctx.workspaceRoot, relPath);
        if (abs.startsWith(ctx.workspaceRoot) && fs.existsSync(abs) && fs.statSync(abs).isFile()) {
          const content = fs.readFileSync(abs, 'utf8');
          attachContextFile(bridgeState, session.id, {
            path: relPath,
            bytes: Buffer.byteLength(content, 'utf8'),
            lines: content.split(/\r?\n/).length,
          });
        }
      }

      appendRemoteSessionMessage(bridgeState, session.id, {
        role: 'system',
        coder: session.coder,
        content: `${seed.customRules}\n\nГотовый стартовый промпт воркера:\n${seed.initialPrompt}`,
        deviceName: 'Fleet Bridge',
      });

      saveRemoteBridgeState(bridgeState);
      broadcastSessions();

      if (req.body?.autoRun === true) {
        await executeRemoteSessionPrompt({
          sessionId: session.id,
          prompt: seed.initialPrompt,
          deviceName: 'Fleet Bridge',
        });
      }

      ctx.broadcastFleetEvent({
        level: 'ok',
        step: 'worker-to-session',
        workerId: workerId || undefined,
        message: `Воркер «${workerPayload.taskTitle.slice(0, 48)}» открыт в живой сессии ${session.id} (${session.coder})`,
      });

      res.json({ ok: true, session, sessions: bridgeState.sessions });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // --- Loopback-Only Local LLM Runtime Auto-Probe & 1-Click Register ---
  app.get('/api/coders/local-llms', async (req, res) => {
    try {
      const customUrlRaw = typeof req.query.customUrl === 'string' ? req.query.customUrl.trim() : '';
      let targets: LocalLlmTarget[] = [...DEFAULT_LOCAL_LLM_TARGETS];
      if (customUrlRaw) {
        const safeCustom = sanitizeWindowsLoopbackUrl(customUrlRaw);
        const alreadyListed = targets.some((t) => t.baseUrl.replace(/\/+$/, '') === safeCustom);
        if (!alreadyListed) {
          const isOllama = req.query.customFormat === 'ollama';
          const parsedPort = Number(new URL(safeCustom).port) || (isOllama ? 11434 : 8080);
          targets.push({
            id: 'local-custom',
            name: `Custom (${safeCustom.replace(/^https?:\/\//, '')})`,
            baseUrl: safeCustom,
            probePath: isOllama ? '/api/tags' : '/v1/models',
            format: isOllama ? 'ollama_chat' : 'openai_chat',
            defaultPort: parsedPort,
          });
        }
      }
      const report = await probeLocalLlmRuntimes(targets);
      res.json({ ok: true, ...report });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/coders/local-llms/register', (req, res) => {
    try {
      const id = String(req.body?.id ?? '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
      const name = String(req.body?.name ?? '').trim().slice(0, 80);
      const baseUrl = String(req.body?.baseUrl ?? '').trim();
      const format = req.body?.format === 'ollama_chat' ? 'ollama_chat' : 'openai_chat';
      const models: string[] = Array.isArray(req.body?.models)
        ? req.body.models.filter((m: unknown): m is string => typeof m === 'string' && m.trim().length > 0).slice(0, 20)
        : [];
      if (!id || !name || !baseUrl) {
        res.status(400).json({ error: 'Укажите id, name и loopback baseUrl.' });
        return;
      }
      const parsed = new URL(baseUrl);
      if (parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost' && parsed.hostname !== '::1') {
        res.status(400).json({ error: 'Авторегистрация локального рантайма разрешена только для 127.0.0.1 / localhost.' });
        return;
      }

      const appState = ctx.getAppState();
      if (Array.isArray(appState.llmProviders)) {
        const existingIdx = appState.llmProviders.findIndex((p) => p.id === id);
        const profile: LlmProviderProfile = {
          id,
          name,
          format,
          baseUrl: baseUrl.replace(/\/+$/, ''),
          envKey: 'LOCAL_NO_KEY',
          isLocal: true,
          enabled: true,
          description: `Автообнаружен на ${baseUrl}`,
          lastTestStatus: 'ok',
        };
        if (existingIdx >= 0) {
          appState.llmProviders[existingIdx] = { ...appState.llmProviders[existingIdx], ...profile };
        } else {
          appState.llmProviders.unshift(profile);
        }
      }

      let addedModels = 0;
      if (Array.isArray(appState.llmModels)) {
        for (const modelId of models) {
          const entryId = `${id}-${modelId.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
          if (!appState.llmModels.some((m) => m.id === entryId)) {
            appState.llmModels.unshift({
              id: entryId,
              providerId: id,
              modelId,
              displayName: `${name}: ${modelId}`,
              family: 'custom',
              contextWindow: 32768,
              maxOutputTokens: 8192,
              supportsThinking: false,
              supportsTools: true,
              supportsVision: false,
              roles: ['local_tier0', 'fast'],
              targetCoders: ['all'],
              enabled: true,
            });
            addedModels += 1;
          }
        }
      }

      ctx.saveAppState();
      res.json({ ok: true, providerId: id, addedModels });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  return {
    bridgeState,
    broadcastToClients,
    executeRemoteSessionPrompt,
    createAcpSession,
    promptAcpSession,
    cancelAcpSession,
  };
}
