import { useCallback, useEffect, useRef, useState } from 'react';
import { apiDelete, apiGet, apiPatch, apiPost } from '../api/client';

export type MobilePersona = 'antigravity_mobile' | 'opencode_mobile';
export type RemoteCoderKind =
  | 'antigravity'
  | 'opencode'
  | 'claude_code'
  | 'cursor'
  | 'codex'
  | 'omnicoder';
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

export interface SessionCheckpoint {
  id: string;
  label: string;
  createdAt: string;
  messageCount: number;
  todoCount: number;
  merkleHash: string;
  fileBackups?: Array<{ path: string; originalContent: string }>;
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
  executionBackend?: ExecutionBackend;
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
  subagentRole?: 'explore' | 'plan' | 'review' | 'test' | 'security';
  permissionRules?: Array<{
    id: string;
    pattern: string;
    action: 'allow' | 'ask' | 'deny';
    description?: string;
  }>;
  undoStack?: RemoteAgentMessage[][];
  redoStack?: RemoteAgentMessage[][];
  createdAt: string;
  updatedAt: string;
  messages: RemoteAgentMessage[];
}

export interface RemoteDeviceInfo {
  id: string;
  name: string;
  role: 'mobile_client' | 'desktop_client' | 'host_daemon';
  persona: MobilePersona;
  tokenPreview: string;
  pairedAt: string;
  lastSeenAt: string;
  online: boolean;
  hostPlatform?: string;
  attachedCoders?: RemoteCoderKind[];
}

export interface RemoteBridgeStatus {
  hostId: string;
  wsUrl: string;
  mobileUrl: string;
  antigravityUrl: string;
  opencodeUrl: string;
  qrSvg: string;
  activeTicket: {
    ticketId: string;
    pin: string;
    pairingToken: string;
    createdAt: string;
    expiresAt: string;
    claimsCount: number;
  };
  localSessionToken: string;
  providedTokenValid?: boolean;
  liveWsClientsCount: number;
  liveClients: Array<{
    deviceId: string;
    deviceName: string;
    role: string;
    persona: MobilePersona;
    daemonCoder?: RemoteCoderKind;
    daemonCwd?: string;
    connectedAt: string;
  }>;
  hostDaemonsCount: number;
  hostDaemons: Array<{
    deviceId: string;
    deviceName: string;
    daemonCoder?: RemoteCoderKind;
    daemonCwd?: string;
  }>;
  devices: RemoteDeviceInfo[];
  sessions: RemoteAgentSession[];
  savedMacros?: SessionSlashMacro[];
}

export interface RemotePtyEntry {
  id: string;
  command: string;
  deviceName?: string;
  ts: string;
  allowed: boolean;
  verdict?: string;
  reason?: string;
  exitCode?: number;
  durationMs?: number;
  stdout?: string;
  stderr?: string;
}

export interface WorkspaceFileChoice {
  path: string;
  bytes: number;
  ext: string;
}

const TOKEN_STORAGE_KEY = 'omniagents_remote_device_token_v1';
const DEVICE_NAME_KEY = 'omniagents_remote_device_name_v1';

export function useRemoteBridge(options?: {
  persona?: MobilePersona;
  autoConnectWs?: boolean;
  onHitlUpdated?: () => void;
}) {
  const persona = options?.persona ?? 'antigravity_mobile';
  const autoConnectWs = options?.autoConnectWs ?? true;
  const [status, setStatus] = useState<RemoteBridgeStatus | null>(null);
  const [sessions, setSessions] = useState<RemoteAgentSession[]>([]);
  const [savedMacros, setSavedMacros] = useState<SessionSlashMacro[]>([]);
  const [wsState, setWsState] = useState<'connecting' | 'connected' | 'reconnecting' | 'disconnected'>('disconnected');
  const [deviceToken, setDeviceToken] = useState<string>(() => {
    try {
      return localStorage.getItem(TOKEN_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [deviceName, setDeviceName] = useState<string>(() => {
    try {
      return localStorage.getItem(DEVICE_NAME_KEY) || 'OmniMobile Клиент';
    } catch {
      return 'OmniMobile Клиент';
    }
  });
  const [ptyLog, setPtyLog] = useState<RemotePtyEntry[]>([]);
  const [streamingChunkBySession, setStreamingChunkBySession] = useState<Record<string, string>>({});
  const [liveStepsBySession, setLiveStepsBySession] = useState<Record<string, SessionToolCallTrace[]>>({});
  const [lastError, setLastError] = useState<string | null>(null);
  const [pairingNotice, setPairingNotice] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const onHitlRef = useRef(options?.onHitlUpdated);
  onHitlRef.current = options?.onHitlUpdated;

  const refreshStatus = useCallback(async (overridePersona?: MobilePersona) => {
    try {
      const p = overridePersona ?? persona;
      const savedToken = (() => {
        try {
          return localStorage.getItem(TOKEN_STORAGE_KEY) || '';
        } catch {
          return '';
        }
      })();
      const query = new URLSearchParams({ persona: p });
      if (savedToken) query.set('deviceToken', savedToken);
      const data = await apiGet<RemoteBridgeStatus>(`/api/remote/status?${query.toString()}`);
      // Self-heal stale/revoked deviceToken so browser immediately falls back to valid localSessionToken
      if (savedToken && data.providedTokenValid === false) {
        try {
          localStorage.removeItem(TOKEN_STORAGE_KEY);
        } catch {
          // ignore
        }
        setDeviceToken('');
      }
      setStatus(data);
      setSessions(data.sessions);
      if (Array.isArray(data.savedMacros)) setSavedMacros(data.savedMacros);
      setLastError(null);
      return data;
    } catch (err) {
      setLastError((err as Error).message);
      return null;
    }
  }, [persona]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const params = new URLSearchParams(window.location.search);
      const pairParam = params.get('pair');
      if (pairParam) {
        try {
          const claimed = await apiPost<{
            ok: boolean;
            device: RemoteDeviceInfo;
            deviceToken: string;
          }>('/api/remote/pair/claim', {
            pairingToken: pairParam,
            deviceName: navigator.userAgent.includes('Android')
              ? 'Android Smartphone'
              : navigator.userAgent.includes('iPhone')
                ? 'iPhone Mobile'
                : 'OmniMobile PWA',
            role: 'mobile_client',
            persona,
          });
          if (!cancelled && claimed.deviceToken) {
            localStorage.setItem(TOKEN_STORAGE_KEY, claimed.deviceToken);
            localStorage.setItem(DEVICE_NAME_KEY, claimed.device.name);
            setDeviceToken(claimed.deviceToken);
            setDeviceName(claimed.device.name);
            setPairingNotice(`Устройство «${claimed.device.name}» сопряжено по QR-токену.`);
            params.delete('pair');
            const cleanUrl = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ''}`;
            window.history.replaceState({}, '', cleanUrl);
          }
        } catch (err) {
          if (!cancelled) {
            setPairingNotice(`QR-токен истёк или уже обновлён: ${(err as Error).message}`);
          }
        }
      }
      if (!cancelled) {
        await refreshStatus();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [persona, refreshStatus]);

  const validatedDeviceToken =
    deviceToken && status?.providedTokenValid !== false ? deviceToken : '';
  const effectiveToken = status ? validatedDeviceToken || status.localSessionToken || '' : '';

  useEffect(() => {
    if (!autoConnectWs || !status || !effectiveToken) return;
    let disposed = false;
    let failedBeforeOpen = 0;

    const connect = () => {
      if (disposed) return;
      let opened = false;
      setWsState((prev) => (prev === 'connected' ? 'connected' : 'connecting'));
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws/remote?token=${encodeURIComponent(effectiveToken)}`;
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        if (disposed) return;
        opened = true;
        failedBeforeOpen = 0;
        setWsState('connected');
        setLastError(null);
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
          const type = String(msg.type || '');

          if (type === 'hello') {
            if (Array.isArray(msg.sessions)) {
              setSessions(msg.sessions as RemoteAgentSession[]);
            }
            if (msg.device && typeof (msg.device as { name?: string }).name === 'string') {
              setDeviceName((msg.device as { name: string }).name);
            }
          } else if (type === 'session:message' && msg.sessionId && msg.message) {
            const sid = String(msg.sessionId);
            const newMsg = msg.message as RemoteAgentMessage;
            const nextStatus = msg.status as RemoteAgentSession['status'] | undefined;
            setSessions((prev) =>
              prev.map((s) => {
                if (s.id !== sid) return s;
                const exists = s.messages.some((m) => m.id === newMsg.id);
                return {
                  ...s,
                  status: nextStatus ?? s.status,
                  updatedAt: newMsg.ts,
                  messages: exists ? s.messages : [...s.messages, newMsg],
                };
              }),
            );
            if (nextStatus === 'idle') {
              setStreamingChunkBySession((prev) => {
                const next = { ...prev };
                delete next[sid];
                return next;
              });
              setLiveStepsBySession((prev) => {
                const next = { ...prev };
                delete next[sid];
                return next;
              });
            }
          } else if (type === 'session:tool_step' && msg.sessionId && msg.step) {
            const sid = String(msg.sessionId);
            const step = msg.step as SessionToolCallTrace;
            setLiveStepsBySession((prev) => {
              const cur = prev[sid] ?? [];
              if (cur.some((t) => t.id === step.id)) return prev;
              return { ...prev, [sid]: [...cur, step].slice(-16) };
            });
          } else if (type === 'session:chunk' && msg.sessionId && msg.chunk) {
            const sid = String(msg.sessionId);
            setStreamingChunkBySession((prev) => ({
              ...prev,
              [sid]: (prev[sid] || '') + String(msg.chunk),
            }));
          } else if (type === 'sessions:updated' && Array.isArray(msg.sessions)) {
            setSessions(msg.sessions as RemoteAgentSession[]);
            if (Array.isArray(msg.savedMacros)) {
              setSavedMacros(msg.savedMacros as SessionSlashMacro[]);
            }
          } else if (type === 'pty:result' && msg.entry) {
            setPtyLog((prev) => [msg.entry as RemotePtyEntry, ...prev].slice(0, 30));
          } else if (type === 'hitl:updated') {
            onHitlRef.current?.();
          } else if (type === 'presence:update' || type === 'devices:updated' || type === 'pairing:rotated') {
            void refreshStatus();
          }
        } catch {
          // Ignore malformed frames
        }
      };

      ws.onclose = () => {
        if (disposed) return;
        if (!opened) {
          failedBeforeOpen += 1;
          // If a cached device token is rejected repeatedly, clear it and refresh localSessionToken
          if (failedBeforeOpen >= 2) {
            if (deviceToken) {
              try {
                localStorage.removeItem(TOKEN_STORAGE_KEY);
              } catch {
                // ignore
              }
              setDeviceToken('');
            }
            void refreshStatus();
          }
        }
        setWsState('reconnecting');
        reconnectTimerRef.current = window.setTimeout(connect, 2500);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [autoConnectWs, effectiveToken, refreshStatus]);

  const sendSessionPrompt = useCallback(
    async (sessionId: string, prompt: string, coder?: RemoteCoderKind) => {
      const clean = prompt.trim();
      if (!clean) return;
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'session:send', sessionId, prompt: clean, coder }));
        return;
      }
      const out = await apiPost<{ ok: boolean; session: RemoteAgentSession; sessions?: RemoteAgentSession[] }>(
        `/api/remote/sessions/${encodeURIComponent(sessionId)}/send`,
        { prompt: clean, deviceName, coder },
      );
      if (out.sessions) {
        setSessions(out.sessions);
      } else if (out.session) {
        setSessions((prev) => prev.map((s) => (s.id === out.session.id ? out.session : s)));
      }
    },
    [deviceName],
  );

  const stopSession = useCallback(async (sessionId: string) => {
    const res = await apiPost<{ ok: boolean; session: RemoteAgentSession; sessions: RemoteAgentSession[] }>(
      `/api/remote/sessions/${encodeURIComponent(sessionId)}/stop`,
      {},
    );
    setSessions(res.sessions);
    return res.session;
  }, []);

  const enqueuePrompt = useCallback(async (sessionId: string, prompt: string) => {
    const res = await apiPost<{ ok: boolean; session: RemoteAgentSession; sessions: RemoteAgentSession[] }>(
      `/api/remote/sessions/${encodeURIComponent(sessionId)}/queue`,
      { action: 'add', prompt },
    );
    setSessions(res.sessions);
    return res.session;
  }, []);

  const clearPromptQueue = useCallback(async (sessionId: string) => {
    const res = await apiPost<{ ok: boolean; session: RemoteAgentSession; sessions: RemoteAgentSession[] }>(
      `/api/remote/sessions/${encodeURIComponent(sessionId)}/queue`,
      { action: 'clear' },
    );
    setSessions(res.sessions);
    return res.session;
  }, []);

  const removeQueuedPrompt = useCallback(async (sessionId: string, index: number) => {
    const res = await apiPost<{ ok: boolean; session: RemoteAgentSession; sessions: RemoteAgentSession[] }>(
      `/api/remote/sessions/${encodeURIComponent(sessionId)}/queue`,
      { action: 'remove', index },
    );
    setSessions(res.sessions);
    return res.session;
  }, []);

  const createSession = useCallback(
    async (
      coder: RemoteCoderKind,
      sessionPersona: MobilePersona,
      title?: string,
      opts?: { executionMode?: ExecutionMode; reasoningEffort?: ReasoningEffort; permissionPolicy?: PermissionPolicy },
    ) => {
      const res = await apiPost<{ ok: boolean; session: RemoteAgentSession; sessions: RemoteAgentSession[] }>(
        '/api/remote/sessions',
        { coder, persona: sessionPersona, title, ...opts },
      );
      setSessions(res.sessions);
      return res.session;
    },
    [],
  );

  const updateSession = useCallback(
    async (
      sessionId: string,
      patch: {
        title?: string;
        coder?: RemoteCoderKind;
        persona?: MobilePersona;
        model?: string;
        workspaceDir?: string;
        worktreeSlug?: string | null;
        worktreeBranch?: string | null;
        spendCapUsd?: number | null;
        subRouterEnabled?: boolean;
        daemonDeviceId?: string | null;
        executionBackend?: ExecutionBackend;
        providerId?: string | null;
        status?: RemoteAgentSession['status'];
        executionMode?: ExecutionMode;
        reasoningEffort?: ReasoningEffort;
        permissionPolicy?: PermissionPolicy;
        customRules?: string;
        pinnedSkills?: string[];
        pinnedMcps?: string[];
        pinned?: boolean;
        archived?: boolean;
        autoAccept?: boolean;
        permissionRules?: Array<{
          id: string;
          pattern: string;
          action: 'allow' | 'ask' | 'deny';
          description?: string;
        }>;
      },
    ) => {
      const data = await apiPatch<{
        ok?: boolean;
        error?: string;
        session?: RemoteAgentSession;
        sessions?: RemoteAgentSession[];
      }>(`/api/remote/sessions/${encodeURIComponent(sessionId)}`, patch as Record<string, unknown>);
      if (data.sessions) setSessions(data.sessions);
      return data.session ?? null;
    },
    [],
  );

  const forkSession = useCallback(
    async (sessionId: string, opts?: { title?: string; coder?: RemoteCoderKind; model?: string }) => {
      const res = await apiPost<{ ok: boolean; session: RemoteAgentSession; sessions: RemoteAgentSession[] }>(
        `/api/remote/sessions/${encodeURIComponent(sessionId)}/fork`,
        opts ?? {},
      );
      setSessions(res.sessions);
      return res.session;
    },
    [],
  );

  const broadcastPrompt = useCallback(
    async (sessionIds: string[], prompt: string) => {
      const res = await apiPost<{
        ok: boolean;
        dispatched: number;
        succeeded: number;
        sessions: RemoteAgentSession[];
      }>('/api/remote/broadcast', { sessionIds, prompt, deviceName });
      setSessions(res.sessions);
      return res;
    },
    [deviceName],
  );

  const fetchRecentFiles = useCallback(async (limit = 14) => {
    const res = await apiGet<{ ok: boolean; files: WorkspaceRecentFile[] }>(
      `/api/remote/workspace-recent?limit=${limit}`,
    );
    return res.files;
  }, []);

  const createMacro = useCallback(async (command: string, title: string, prompt: string) => {
    const res = await apiPost<{ ok: boolean; macro: SessionSlashMacro; savedMacros: SessionSlashMacro[] }>(
      '/api/remote/macros',
      { command, title, prompt },
    );
    setSavedMacros(res.savedMacros);
    return res.macro;
  }, []);

  const removeMacro = useCallback(async (macroId: string) => {
    const res = await apiDelete<{ ok: boolean; savedMacros: SessionSlashMacro[] }>(
      `/api/remote/macros/${encodeURIComponent(macroId)}`,
    );
    setSavedMacros(res.savedMacros);
  }, []);

  const searchWorkspaceFiles = useCallback(async (query = '', limit = 30) => {
    const res = await apiGet<{ ok: boolean; files: WorkspaceFileChoice[]; totalScanned: number }>(
      `/api/remote/workspace-files?q=${encodeURIComponent(query)}&limit=${limit}`,
    );
    return res.files;
  }, []);

  const readFileRaw = useCallback(async (relPath: string) => {
    return apiGet<{ ok: boolean; path: string; bytes: number; lines: number; content: string }>(
      `/api/remote/file-raw?path=${encodeURIComponent(relPath)}`,
    );
  }, []);

  const attachFile = useCallback(async (sessionId: string, relPath: string) => {
    const res = await apiPost<{ ok: boolean; session: RemoteAgentSession; sessions: RemoteAgentSession[] }>(
      `/api/remote/sessions/${encodeURIComponent(sessionId)}/context-files`,
      { action: 'add', path: relPath },
    );
    setSessions(res.sessions);
    return res.session;
  }, []);

  const detachFile = useCallback(async (sessionId: string, relPath: string) => {
    const res = await apiPost<{ ok: boolean; session: RemoteAgentSession; sessions: RemoteAgentSession[] }>(
      `/api/remote/sessions/${encodeURIComponent(sessionId)}/context-files`,
      { action: 'remove', path: relPath },
    );
    setSessions(res.sessions);
    return res.session;
  }, []);

  const manageTodo = useCallback(
    async (
      sessionId: string,
      payload: { action: 'add' | 'toggle' | 'clear' | 'run'; title?: string; detail?: string; todoId?: string },
    ) => {
      const res = await apiPost<{ ok: boolean; sessions: RemoteAgentSession[] }>(
        `/api/remote/sessions/${encodeURIComponent(sessionId)}/todos`,
        { ...payload, deviceName },
      );
      setSessions(res.sessions);
      return res;
    },
    [deviceName],
  );

  const compactContext = useCallback(async (sessionId: string) => {
    const res = await apiPost<{
      ok: boolean;
      tokensBefore: number;
      tokensAfter: number;
      compactedCount: number;
      sessions: RemoteAgentSession[];
    }>(`/api/remote/sessions/${encodeURIComponent(sessionId)}/compact`, {});
    setSessions(res.sessions);
    return res;
  }, []);

  const createCheckpoint = useCallback(async (sessionId: string, label?: string) => {
    const res = await apiPost<{ ok: boolean; checkpoint: SessionCheckpoint; sessions: RemoteAgentSession[] }>(
      `/api/remote/sessions/${encodeURIComponent(sessionId)}/checkpoint`,
      { label },
    );
    setSessions(res.sessions);
    return res.checkpoint;
  }, []);

  const rewindCheckpoint = useCallback(async (sessionId: string, checkpointId: string) => {
    const res = await apiPost<{ ok: boolean; restoredFiles: string[]; sessions: RemoteAgentSession[] }>(
      `/api/remote/sessions/${encodeURIComponent(sessionId)}/rewind`,
      { checkpointId },
    );
    setSessions(res.sessions);
    return res;
  }, []);

  const proposeDiff = useCallback(
    async (sessionId: string, filePath: string, proposedContent: string, title?: string) => {
      const res = await apiPost<{ ok: boolean; proposal: SessionDiffProposal; sessions: RemoteAgentSession[] }>(
        `/api/remote/sessions/${encodeURIComponent(sessionId)}/diff/propose`,
        { filePath, proposedContent, title },
      );
      setSessions(res.sessions);
      return res.proposal;
    },
    [],
  );

  const resolveDiff = useCallback(async (sessionId: string, diffId: string, decision: 'apply' | 'reject') => {
    const res = await apiPost<{ ok: boolean; proposal: SessionDiffProposal; sessions: RemoteAgentSession[] }>(
      `/api/remote/sessions/${encodeURIComponent(sessionId)}/diff/${encodeURIComponent(diffId)}/resolve`,
      { decision },
    );
    setSessions(res.sessions);
    return res;
  }, []);

  const execPty = useCallback(async (command: string) => {
    const clean = command.trim();
    if (!clean) return;
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'pty:exec', command: clean }));
      return;
    }
    const res = await apiPost<RemotePtyEntry>('/api/mobile/exec', { command: clean });
    setPtyLog((prev) => [{ ...res, id: `pty-${Date.now()}`, command: clean, ts: new Date().toISOString() }, ...prev]);
  }, []);

  const decideHitl = useCallback(async (approvalId: string, decision: 'approved' | 'rejected') => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'hitl:decision', approvalId, decision }));
      return;
    }
    await apiPost(`/api/approvals/${encodeURIComponent(approvalId)}`, { decision });
    onHitlRef.current?.();
  }, []);

  const claimByPin = useCallback(
    async (pin: string, name: string, targetPersona: MobilePersona) => {
      const res = await apiPost<{
        ok: boolean;
        device: RemoteDeviceInfo;
        deviceToken: string;
      }>('/api/remote/pair/claim', {
        pin,
        deviceName: name || 'OmniMobile Phone',
        role: 'mobile_client',
        persona: targetPersona,
      });
      localStorage.setItem(TOKEN_STORAGE_KEY, res.deviceToken);
      localStorage.setItem(DEVICE_NAME_KEY, res.device.name);
      setDeviceToken(res.deviceToken);
      setDeviceName(res.device.name);
      setPairingNotice(`Устройство «${res.device.name}» успешно сопряжено по PIN.`);
      await refreshStatus(targetPersona);
      return res;
    },
    [refreshStatus],
  );

  const rotatePairing = useCallback(async (targetPersona?: MobilePersona) => {
    const data = await apiPost<RemoteBridgeStatus>('/api/remote/pair/create', {
      ttlMinutes: 60,
      persona: targetPersona ?? persona,
    });
    setStatus(data);
    return data;
  }, [persona]);

  const clearSession = useCallback(async (sessionId: string) => {
    const res = await apiPost<{ ok: boolean; session: RemoteAgentSession; sessions: RemoteAgentSession[] }>(
      `/api/remote/sessions/${encodeURIComponent(sessionId)}/clear`,
      {},
    );
    setSessions(res.sessions);
    return res.session;
  }, []);

  const deleteSession = useCallback(async (sessionId: string) => {
    const res = await apiDelete<{ ok: boolean; sessions: RemoteAgentSession[] }>(
      `/api/remote/sessions/${encodeURIComponent(sessionId)}`,
    );
    setSessions(res.sessions);
  }, []);

  const peekFile = useCallback(async (relPath: string, startLine = 1, endLine = 60) => {
    return apiPost<{ ok: boolean; file: string; totalLines: number; numberedPreview: string }>(
      '/api/remote/file-peek',
      { path: relPath, startLine, endLine },
    );
  }, []);

  const revokeDevice = useCallback(
    async (deviceId: string) => {
      await apiDelete(`/api/remote/devices/${encodeURIComponent(deviceId)}`);
      await refreshStatus();
    },
    [refreshStatus],
  );

  const createSessionWorktree = useCallback(
    async (
      sessionId: string,
      opts?: string | { branchName?: string; slug?: string; autoInitGitIfMissing?: boolean },
    ) => {
      const payload =
        typeof opts === 'string'
          ? { sessionId, branchName: opts }
          : { sessionId, ...opts };
      const res = await apiPost<{
        ok: boolean;
        slug: string;
        branch: string;
        relPath: string;
        worktreePath: string;
        copiedIncludes: string[];
        message: string;
        error?: string;
        worktrees?: unknown[];
        sessions?: RemoteAgentSession[];
      }>('/api/worktrees/create', payload);
      if (res.sessions) setSessions(res.sessions);
      return res;
    },
    [],
  );

  const getWorktreeDiff = useCallback(async (slug: string) => {
    return apiGet<{ ok: boolean; slug: string; branch: string; statusShort: string; diff: string }>(
      `/api/worktrees/${encodeURIComponent(slug)}/diff`,
    );
  }, []);

  const mergeSessionWorktree = useCallback(async (slug: string, commitMessage?: string) => {
    return apiPost<{ ok: boolean; mergedBranch: string; commitHash?: string; output: string }>(
      `/api/worktrees/${encodeURIComponent(slug)}/merge`,
      { commitMessage },
    );
  }, []);

  const removeSessionWorktree = useCallback(async (slug: string, sessionId?: string) => {
    const res = await apiDelete<{ ok: boolean; slug: string; sessions?: RemoteAgentSession[] }>(
      `/api/worktrees/${encodeURIComponent(slug)}${sessionId ? `?sessionId=${encodeURIComponent(sessionId)}` : ''}`,
    );
    if (res.sessions) setSessions(res.sessions);
    return res;
  }, []);

  const fetchP2PChannels = useCallback(async () => {
    return apiGet<{
      ok: boolean;
      channels: Array<{
        id: string;
        pairKey: string;
        sessionA: string;
        sessionB: string;
        maxHops: number;
        updatedAt: string;
        messages: Array<{
          id: string;
          fromSessionId: string;
          fromCoder: string;
          toSessionId: string;
          toCoder: string;
          prompt: string;
          replyExcerpt?: string;
          hopIndex: number;
          maxHops: number;
          loopBlocked: boolean;
          status: string;
          createdAt: string;
          blake3Proof: string;
        }>;
      }>;
    }>('/api/agent-bridge/channels');
  }, []);

  const sendP2PHandoff = useCallback(
    async (opts: {
      fromSessionId: string;
      toSessionId: string;
      prompt: string;
      autoExecute?: boolean;
      maxHops?: number;
    }) => {
      const res = await apiPost<{
        ok: boolean;
        channel: unknown;
        message: {
          id: string;
          loopBlocked: boolean;
          hopIndex: number;
          maxHops: number;
          replyExcerpt?: string;
          status: string;
        };
        sessions?: RemoteAgentSession[];
        error?: string;
      }>('/api/agent-bridge/handoff', opts);
      if (res.sessions) setSessions(res.sessions);
      return res;
    },
    [],
  );

  const runAcpRpc = useCallback(async (method: string, params: Record<string, unknown> = {}) => {
    return apiPost<{
      jsonrpc: '2.0';
      id: string | number | null;
      result?: Record<string, unknown>;
      error?: { code: number; message: string };
    }>('/api/acp/rpc', {
      jsonrpc: '2.0',
      id: Date.now(),
      method,
      params,
    });
  }, []);

  const undoTurn = useCallback(async (sessionId: string) => {
    const res = await apiPost<{ ok: boolean; session?: RemoteAgentSession; sessions: RemoteAgentSession[] }>(
      `/api/remote/sessions/${encodeURIComponent(sessionId)}/undo`,
      {},
    );
    setSessions(res.sessions);
    return res;
  }, []);

  const redoTurn = useCallback(async (sessionId: string) => {
    const res = await apiPost<{ ok: boolean; session?: RemoteAgentSession; sessions: RemoteAgentSession[] }>(
      `/api/remote/sessions/${encodeURIComponent(sessionId)}/redo`,
      {},
    );
    setSessions(res.sessions);
    return res;
  }, []);

  const revertToMessage = useCallback(
    async (sessionId: string, messageId: string, includeMessage = false) => {
      const res = await apiPost<{ ok: boolean; removedCount?: number; sessions: RemoteAgentSession[] }>(
        `/api/remote/sessions/${encodeURIComponent(sessionId)}/revert-to`,
        { messageId, includeMessage },
      );
      setSessions(res.sessions);
      return res;
    },
    [],
  );

  const forkAtMessage = useCallback(async (sessionId: string, messageId: string) => {
    const res = await apiPost<{ ok: boolean; session: RemoteAgentSession; sessions: RemoteAgentSession[] }>(
      `/api/remote/sessions/${encodeURIComponent(sessionId)}/fork-at`,
      { messageId },
    );
    setSessions(res.sessions);
    return res.session;
  }, []);

  const savePermissionRules = useCallback(
    async (
      sessionId: string,
      rules: Array<{ id: string; pattern: string; action: 'allow' | 'ask' | 'deny'; description?: string }>,
    ) => {
      const resp = await fetch(`/api/remote/sessions/${encodeURIComponent(sessionId)}/permissions`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rules }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        error?: string;
        session?: RemoteAgentSession;
        sessions?: RemoteAgentSession[];
      };
      if (!resp.ok) throw new Error(data.error || `HTTP ${resp.status}`);
      if (data.sessions) setSessions(data.sessions);
      return data.session ?? null;
    },
    [],
  );

  const spawnSubagent = useCallback(
    async (
      parentSessionId: string,
      opts: {
        role: 'explore' | 'plan' | 'review' | 'test' | 'security';
        task: string;
        coder?: RemoteCoderKind;
        autoRun?: boolean;
      },
    ) => {
      const res = await apiPost<{
        ok: boolean;
        subagent: RemoteAgentSession;
        sessions: RemoteAgentSession[];
      }>(`/api/remote/sessions/${encodeURIComponent(parentSessionId)}/subagent`, opts);
      setSessions(res.sessions);
      return res.subagent;
    },
    [],
  );

  const mergeSubagent = useCallback(async (parentSessionId: string, childSessionId: string) => {
    const res = await apiPost<{
      ok: boolean;
      blake3?: string;
      redactedSecrets: number;
      sessions: RemoteAgentSession[];
    }>(`/api/remote/sessions/${encodeURIComponent(parentSessionId)}/merge-subagent`, { childSessionId });
    setSessions(res.sessions);
    return res;
  }, []);

  return {
    status,
    sessions,
    savedMacros,
    wsState,
    deviceName,
    ptyLog,
    streamingChunkBySession,
    liveStepsBySession,
    lastError,
    pairingNotice,
    refreshStatus,
    sendSessionPrompt,
    stopSession,
    enqueuePrompt,
    clearPromptQueue,
    removeQueuedPrompt,
    createSession,
    updateSession,
    forkSession,
    broadcastPrompt,
    fetchRecentFiles,
    createMacro,
    removeMacro,
    searchWorkspaceFiles,
    readFileRaw,
    attachFile,
    detachFile,
    manageTodo,
    compactContext,
    createCheckpoint,
    rewindCheckpoint,
    proposeDiff,
    resolveDiff,
    clearSession,
    deleteSession,
    peekFile,
    execPty,
    decideHitl,
    claimByPin,
    rotatePairing,
    revokeDevice,
    createSessionWorktree,
    getWorktreeDiff,
    mergeSessionWorktree,
    removeSessionWorktree,
    fetchP2PChannels,
    sendP2PHandoff,
    runAcpRpc,
    undoTurn,
    redoTurn,
    revertToMessage,
    forkAtMessage,
    savePermissionRules,
    spawnSubagent,
    mergeSubagent,
  };
}
