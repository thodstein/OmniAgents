import crypto from 'node:crypto';
import fs from 'node:fs';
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
  generateHostBridgeDaemonScript,
  loadRemoteBridgeState,
  markDiffProposalStatus,
  recordSessionRunMetrics,
  removeQueuedPromptAt,
  revokePairedDevice,
  rewindSessionToCheckpoint,
  saveRemoteBridgeState,
  scanWorkspaceRecentFiles,
  setSessionTodos,
  toggleSessionTodo,
  updateRemoteSession,
  updateSessionTodoStatus,
  verifyDeviceToken,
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
  buildWorkspaceIdeTree,
  commitIdeGitChanges,
  createIdeFile,
  deleteIdeFileWithBackup,
  extractIdeSymbols,
  getIdeGitDiff,
  getIdeGitStatus,
  listIdeBackups,
  readIdeFile,
  restoreIdeBackup,
  runIdeCommand,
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
import { parseDiffCommandArgs } from '../src/engine/agent_edit_helpers';
import { runAutonomousAgentLoop, runRealAiDiffProposal } from './autonomousAgentLoop';
import { resolveSafeWorkspacePath } from '../src/engine/workspace_inspector';
import { blake3Hex, type PrivacyScope } from '../src/engine/core_engine';
import { runOpenResearchFrankenstein } from '../src/engine/open_research';
import type { McpServerDefinition, SkillDefinition } from '../src/engine/catalog';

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
  };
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
}

interface LiveSocketClient {
  ws: WebSocket;
  deviceId: string;
  deviceName: string;
  role: RemoteDeviceRole;
  persona: MobilePersona;
  daemonCoder?: RemoteCoderKind;
  daemonCwd?: string;
  connectedAt: string;
  lastPongAt: number;
}

function resolveRequestBaseUrl(req: express.Request): string {
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000').split(',')[0].trim();
  return `${proto}://${host}`;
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
): {
  bridgeState: RemoteBridgeState;
  broadcastToClients: (payload: Record<string, unknown>) => void;
} {
  const bridgeState = loadRemoteBridgeState();
  const clients = new Set<LiveSocketClient>();
  const cancelledSessions = new Set<string>();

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

    // External host daemon handoff if connected
    const matchingDaemon = Array.from(clients).find(
      (c) =>
        c.ws.readyState === WebSocket.OPEN &&
        c.role === 'host_daemon' &&
        (c.deviceId === session.daemonDeviceId || c.daemonCoder === session.coder),
    );

    if (matchingDaemon && !cleanPrompt.startsWith('/')) {
      session.status = 'online_external';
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
          contextFiles: session.contextFiles.map((f) => f.path),
          fromDevice: params.deviceName,
        }),
      );
      return { forwardedToDaemon: true, session };
    }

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
          const bat = batReadFile(ctx.workspaceRoot, cf.path, 1, session.reasoningEffort === 'high' ? 85 : 45);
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
        // PLAN MODE: Try real autonomous multi-step AI planner (read-only + set_plan), fallback to local DAG planner
        toolName = 'plan-architect';
        let aiPlanned = false;
        if (process.env.GEMINI_API_KEY && appState.privacyScope === 'STANDARD_CLOUD_ALLOWED') {
          const loop = await runAutonomousAgentLoop({
            workspaceRoot: ctx.workspaceRoot,
            coder: session.coder,
            executionMode: 'plan',
            reasoningEffort: session.reasoningEffort,
            permissionPolicy: 'read_only',
            customRules: session.customRules,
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
        // ASK MODE: Autonomous multi-step read-only tool-calling Q&A over the real repo
        toolName = 'codebase-ask-qa';
        let answeredByLoop = false;
        if (process.env.GEMINI_API_KEY && appState.privacyScope === 'STANDARD_CLOUD_ALLOWED') {
          const loop = await runAutonomousAgentLoop({
            workspaceRoot: ctx.workspaceRoot,
            coder: session.coder,
            executionMode: 'ask',
            reasoningEffort: session.reasoningEffort,
            permissionPolicy: 'read_only',
            customRules: session.customRules,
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
        let tokensSavedEst = 0;

        if (
          process.env.GEMINI_API_KEY &&
          appState.privacyScope === 'STANDARD_CLOUD_ALLOWED' &&
          !cancelledSessions.has(session.id)
        ) {
          const loop = await runAutonomousAgentLoop({
            workspaceRoot: ctx.workspaceRoot,
            coder: session.coder,
            executionMode: session.executionMode,
            reasoningEffort: session.reasoningEffort,
            permissionPolicy: session.permissionPolicy,
            customRules: session.customRules,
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
            tokensSavedEst = loop.toolCalls.length * 180 + loop.createdDiffIds.length * 320;
            const diffBadge =
              loop.createdDiffIds.length > 0
                ? `\n\nСоздано Diff-патчей для проверки: ${loop.createdDiffIds.length}. Откройте карточку Diff ниже или вкладку «Diff & Откат».`
                : '';
            finalReply =
              `Агент ${session.coder} [${session.executionMode.toUpperCase()} · ${loop.roundsUsed} раунд. · ${loop.toolCalls.length} вызов.]:\n\n` +
              loop.reply +
              diffBadge;
          }
        }

        if (!usedAutonomousLoop) {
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
            workspaceRoot: ctx.workspaceRoot,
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
          usedCloudLlm: usedAutonomousLoop,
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
    session.status = session.daemonDeviceId ? 'online_external' : 'idle';
    appendRemoteSessionMessage(bridgeState, sid, {
      role: 'system',
      coder: session.coder,
      content: 'Выполнение задачи остановлено оператором (Stop Signal).',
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

    const updated = updateRemoteSession(bridgeState, String(req.params.id || ''), {
      title: typeof req.body?.title === 'string' ? req.body.title : undefined,
      coder,
      persona,
      model: typeof req.body?.model === 'string' ? req.body.model : undefined,
      status,
      executionMode,
      reasoningEffort,
      permissionPolicy,
      customRules: typeof req.body?.customRules === 'string' ? req.body.customRules : undefined,
      pinnedSkills: Array.isArray(req.body?.pinnedSkills) ? req.body.pinnedSkills : undefined,
      pinnedMcps: Array.isArray(req.body?.pinnedMcps) ? req.body.pinnedMcps : undefined,
    });
    if (!updated) {
      res.status(404).json({ error: 'Сессия агента не найдена' });
      return;
    }
    broadcastSessions();
    res.json({ ok: true, session: updated, sessions: bridgeState.sessions });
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
      const currentDisk = fs.existsSync(safe.abs) ? fs.readFileSync(safe.abs, 'utf-8') : proposal.originalContent;
      const backupCp = createSessionCheckpoint(bridgeState, sid, `Бэкап до патча ${safe.rel}`, [
        { path: safe.rel, originalContent: currentDisk },
      ]);
      fs.writeFileSync(safe.abs, proposal.proposedContent, 'utf-8');
      markDiffProposalStatus(bridgeState, sid, diffId, 'applied', backupCp?.id);
      appendRemoteSessionMessage(bridgeState, sid, {
        role: 'agent',
        coder: session.coder,
        toolName: 'diff-apply-engine',
        proofBlake3: blake3Hex(`${safe.rel}:${proposal.proposedContent}`).slice(0, 24),
        content: `Патч применён к файлу ${safe.rel} (+${proposal.addedLines} / -${proposal.removedLines}). Создан чекпоинт отката «${backupCp?.label ?? ''}» — можно вернуть прежний файл в 1 клик.`,
        toolCalls: [
          mkToolCall(
            'apply_unified_diff',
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

  app.post('/api/ide/run', async (req, res) => {
    try {
      const command = String(req.body?.command || '').trim();
      const result = await runIdeCommand(ctx.workspaceRoot, command);
      res.json(result);
    } catch (err) {
      res.status(500).json({ ok: false, allowed: false, error: (err as Error).message });
    }
  });

  return { bridgeState, broadcastToClients };
}
