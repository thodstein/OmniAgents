import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  HardDrive,
  Link2,
  Loader2,
  Play,
  Plug,
  Plus,
  RefreshCw,
  Server,
  Terminal,
  Trash2,
  Unlink,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { apiDelete, apiGet, apiPost } from '../api/client';
import type {
  ExecutionBackend,
  RemoteAgentSession,
  RemoteCoderKind,
} from '../hooks/useRemoteBridge';

interface CoderBinaryStatus {
  id: string;
  label: string;
  bin: string;
  category: 'coder' | 'runtime' | 'local_llm';
  installed: boolean;
  path?: string;
  version?: string;
  coderKind?: RemoteCoderKind;
}

interface LiveDaemonInfo {
  deviceId: string;
  deviceName: string;
  coder: RemoteCoderKind;
  cwd: string;
  agentCmd: string;
  connectedAt: string;
}

interface ProviderStatusInfo {
  id: string;
  name: string;
  format: string;
  baseUrl: string;
  isLocal: boolean;
  enabled: boolean;
  envKey: string;
  hasApiKey: boolean;
}

interface DiscoveredModelInfo {
  id: string;
  modelId: string;
  displayName: string;
  providerId: string;
}

interface ExternalMcpInfo {
  id: string;
  transport?: 'builtin' | 'streamable-http' | 'stdio';
  endpointUrl: string;
  command?: string;
  args?: string[];
  tools: string[];
  lastProbeOk: boolean;
  lastLatencyMs?: number;
  lastProbeError?: string;
  protocolVersion?: string;
}

interface CodersStatusPayload {
  ok: boolean;
  mcpHttpUrl: string;
  wsUrl: string;
  geminiConfigured: boolean;
  privacyScope: string;
  env: {
    platform: string;
    arch: string;
    nodeVersion: string;
    cwd: string;
    scannedAt: string;
    binaries: CoderBinaryStatus[];
    installedCodersCount: number;
    ollama: {
      reachable: boolean;
      url: string;
      latencyMs?: number;
      models: string[];
      error?: string;
    };
  };
  daemons: LiveDaemonInfo[];
  providers: ProviderStatusInfo[];
  llmModels?: DiscoveredModelInfo[];
  externalMcps?: ExternalMcpInfo[];
  configs: Array<{
    coder: RemoteCoderKind;
    label: string;
    configRelPath: string;
    existsInWorkspace: boolean;
    alreadyConfigured: boolean;
  }>;
}

interface CoderIntegrationBundle {
  coder: RemoteCoderKind;
  label: string;
  description: string;
  configRelPath: string;
  configFormat: 'json' | 'toml';
  configContent: string;
  cliInstallCommand: string;
  cliRunCommand: string;
  mcpHttpUrl: string;
  stdioBridgeOneLiner: string;
  daemonOneLiner: string;
  omniRouteBaseUrl?: string;
  omniRouteEnvSnippet?: string;
  defaultAgentCmd: string;
  existsInWorkspace: boolean;
  alreadyConfigured: boolean;
}

interface RpcMcpToolSpec {
  name: string;
  description?: string;
  inputSchema?: {
    type?: string;
    properties?: Record<string, { type?: string; description?: string }>;
    required?: string[];
  };
}

interface SyncAllCoderItem {
  coder: RemoteCoderKind;
  label: string;
  relPath: string;
  bytes: number;
  merged: boolean;
  blake3: string;
  ok: boolean;
  error?: string;
}

interface CoderConnectionPanelProps {
  activeSession: RemoteAgentSession | null;
  onBindSession: (patch: {
    coder?: RemoteCoderKind;
    executionBackend?: ExecutionBackend;
    providerId?: string | null;
    daemonDeviceId?: string | null;
    model?: string;
  }) => Promise<void>;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

const CODER_TABS: Array<{ id: RemoteCoderKind; label: string }> = [
  { id: 'claude_code', label: 'Claude Code' },
  { id: 'codex', label: 'Codex CLI' },
  { id: 'opencode', label: 'OpenCode' },
  { id: 'cursor', label: 'Cursor' },
  { id: 'antigravity', label: 'Antigravity / Gemini' },
  { id: 'omnicoder', label: 'OmniCoder' },
];

const BACKEND_OPTIONS: Array<{ id: ExecutionBackend; label: string; hint: string }> = [
  { id: 'auto', label: 'Авто', hint: 'Демон → Провайдер → Gemini → Локальный' },
  { id: 'host_daemon', label: 'CLI-демон', hint: 'Только живой WebSocket Host Daemon' },
  { id: 'custom_provider', label: 'API / Локальный LLM', hint: 'Ollama / LM Studio / vLLM / OpenAI / Anthropic' },
  { id: 'gemini_api', label: 'Gemini API', hint: 'Встроенный серверный цикл с инструментами' },
  { id: 'local_pipeline', label: 'Локальный', hint: 'Детерминированный конвейер без облака' },
];

const DEFAULT_TOOL_ARGS: Record<string, string> = {
  omni_discover_tools: '{"query":"rust","limit":6}',
  omni_rg_search: '{"query":"resolveSessionProviderTarget","subDir":"src/engine"}',
  omni_fd_find: '{"pattern":"bridge","ext":"ts"}',
  omni_bat_read: '{"path":"package.json","startLine":1,"endLine":25}',
  omni_ast_skeleton: '{"source":"pub fn verify_hash(input: &[u8]) -> [u8; 32] { [0; 32] }"}',
  omni_dcg_evaluate: '{"command":"cargo test --workspace"}',
  omni_gitleaks_scan: '{"subDir":"src/engine"}',
  omni_d2_render: '{"source":"Client -> MCP -> Rust"}',
  omni_allsports_biomechanics_audit: '{"motionId":"powerlifting_back_squat"}',
  omni_route_select: '{"combo":"omniroute/auto","strategy":"auto"}',
  omni_route_status: '{}',
  omni_route_frankenstein: '{"combo":"omniroute/auto","strategy":"balanced","promptText":"Check 429 failover"}',
};

export const CoderConnectionPanel: React.FC<CoderConnectionPanelProps> = ({
  activeSession,
  onBindSession,
  onClose,
  onNotify,
}) => {
  const [selectedCoder, setSelectedCoder] = useState<RemoteCoderKind>(activeSession?.coder ?? 'claude_code');
  const [subTab, setSubTab] = useState<'mcp' | 'daemon' | 'probe'>('mcp');
  const [status, setStatus] = useState<CodersStatusPayload | null>(null);
  const [bundle, setBundle] = useState<CoderIntegrationBundle | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [loadingBundle, setLoadingBundle] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [syncAllBusy, setSyncAllBusy] = useState(false);
  const [syncAllResults, setSyncAllResults] = useState<SyncAllCoderItem[] | null>(null);
  const [bindingBusy, setBindingBusy] = useState(false);
  const [handshakeResult, setHandshakeResult] = useState<{
    ok: boolean;
    label: string;
    detail: string;
    latencyMs?: number;
  } | null>(null);
  const [handshakeBusy, setHandshakeBusy] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedProviderId, setSelectedProviderId] = useState<string>(activeSession?.providerId ?? '');
  const [useOmniRoute, setUseOmniRoute] = useState<boolean>(true);
  const [omniRouteCombo, setOmniRouteCombo] = useState<string>('omniroute/auto');

  // Host Daemon custom CLI flags
  const [daemonCwdOverride, setDaemonCwdOverride] = useState('');
  const [daemonCmdOverride, setDaemonCmdOverride] = useState('');

  // Custom Endpoint / Local LLM Server form (ZERO API key inputs — env var name only)
  const [epName, setEpName] = useState('');
  const [epBaseUrl, setEpBaseUrl] = useState('http://127.0.0.1:11434/v1');
  const [epFormat, setEpFormat] = useState<'openai_chat' | 'ollama_chat' | 'anthropic_messages'>('openai_chat');
  const [epEnvKey, setEpEnvKey] = useState('');
  const [epIsLocal, setEpIsLocal] = useState(true);
  const [epBindSession, setEpBindSession] = useState(true);
  const [epBusy, setEpBusy] = useState(false);

  // External HTTP / stdio MCP registration + Live MCP Tool Runner
  const [extMcpTransport, setExtMcpTransport] = useState<'streamable-http' | 'stdio'>('streamable-http');
  const [extMcpName, setExtMcpName] = useState('');
  const [extMcpUrl, setExtMcpUrl] = useState('');
  const [extMcpCmd, setExtMcpCmd] = useState('node');
  const [extMcpArgs, setExtMcpArgs] = useState('scripts/omni-mcp-stdio.mjs');
  const [extMcpEnvKey, setExtMcpEnvKey] = useState('');
  const [extMcpBusy, setExtMcpBusy] = useState(false);

  // Direct Local CLI Coder Exec + ACP JSON-RPC 2.0 Check
  const [localCliPrompt, setLocalCliPrompt] = useState('');
  const [localCliBusy, setLocalCliBusy] = useState(false);
  const [localCliOutput, setLocalCliOutput] = useState<string | null>(null);
  const [acpBusy, setAcpBusy] = useState(false);
  const [acpOutput, setAcpOutput] = useState<string | null>(null);

  // Local LLM Runtimes Auto-Probe (127.0.0.1 loopback only)
  const [localLlmBusy, setLocalLlmBusy] = useState(false);
  const [localLlmRegistering, setLocalLlmRegistering] = useState<string | null>(null);
  const [localLlmScan, setLocalLlmScan] = useState<{
    scannedAt: string;
    reachableCount: number;
    totalModels: number;
    runtimes: Array<{
      id: string;
      name: string;
      baseUrl: string;
      format: 'ollama_chat' | 'openai_chat';
      reachable: boolean;
      latencyMs: number;
      models: string[];
      error?: string;
    }>;
  } | null>(null);

  const [rpcTools, setRpcTools] = useState<RpcMcpToolSpec[]>([]);
  const [selectedToolName, setSelectedToolName] = useState('omni_discover_tools');
  const [toolArgsDraft, setToolArgsDraft] = useState(DEFAULT_TOOL_ARGS.omni_discover_tools);
  const [toolRunBusy, setToolRunBusy] = useState(false);
  const [toolRunOutput, setToolRunOutput] = useState<string | null>(null);

  useEffect(() => {
    if (activeSession?.coder) setSelectedCoder(activeSession.coder);
  }, [activeSession?.id, activeSession?.coder]);

  useEffect(() => {
    setSelectedProviderId(activeSession?.providerId ?? '');
  }, [activeSession?.id, activeSession?.providerId]);

  const loadStatus = useCallback(async (silent = false) => {
    if (!silent) {
      setLoadingStatus(true);
      setErrorMsg(null);
    }
    try {
      const data = await apiGet<CodersStatusPayload>('/api/coders/status');
      setStatus(data);
    } catch (err) {
      if (!silent) setErrorMsg((err as Error).message);
    } finally {
      if (!silent) setLoadingStatus(false);
    }
  }, []);

  const loadBundle = useCallback(async (coder: RemoteCoderKind, provId?: string, withOmniRoute = true, combo = 'omniroute/auto') => {
    setLoadingBundle(true);
    try {
      const qs = new URLSearchParams({ coder });
      if (provId) qs.set('providerId', provId);
      if (withOmniRoute) {
        qs.set('useOmniRoute', '1');
        qs.set('omniRouteCombo', combo);
      }
      const data = await apiGet<{ ok: boolean; bundle: CoderIntegrationBundle }>(`/api/coders/config?${qs.toString()}`);
      setBundle(data.bundle);
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setLoadingBundle(false);
    }
  }, []);

  const loadMcpToolsList = useCallback(async () => {
    try {
      const resp = await apiPost<{ result?: { tools?: RpcMcpToolSpec[] } }>('/api/mcp/rpc', {
        jsonrpc: '2.0',
        id: Date.now(),
        method: 'tools/list',
      });
      const tools = resp.result?.tools ?? [];
      if (tools.length > 0) {
        setRpcTools(tools);
      }
    } catch {
      // fallback silently if RPC list fails
    }
  }, []);

  useEffect(() => {
    void loadStatus();
    void loadMcpToolsList();
  }, [loadStatus, loadMcpToolsList]);

  useEffect(() => {
    void loadBundle(selectedCoder, selectedProviderId || undefined, useOmniRoute, omniRouteCombo);
  }, [selectedCoder, selectedProviderId, useOmniRoute, omniRouteCombo, loadBundle]);

  // Auto-poll live Host Daemons while daemon tab is visible
  useEffect(() => {
    if (subTab !== 'daemon') return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadStatus(true);
      }
    }, 4000);
    return () => window.clearInterval(timer);
  }, [subTab, loadStatus]);

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
      onNotify('Скопировано в буфер обмена.');
    } catch {
      onNotify('Не удалось скопировать — выделите текст вручную.');
    }
  };

  const handleInstallConfig = async () => {
    setInstalling(true);
    setErrorMsg(null);
    try {
      const res = await apiPost<{
        ok: boolean;
        relPath: string;
        bytes: number;
        merged: boolean;
        blake3: string;
        bundle: CoderIntegrationBundle;
      }>('/api/coders/install', {
        coder: selectedCoder,
        providerId: selectedProviderId || undefined,
        useOmniRoute,
        omniRouteCombo,
      });
      setBundle(res.bundle);
      await loadStatus();
      onNotify(
        `Записан ${res.relPath} (${res.bytes} Б · ${res.merged ? 'объединён с существующим' : 'создан новый'} · BLAKE3 ${res.blake3.slice(0, 10)}).`,
      );
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setInstalling(false);
    }
  };

  const handleSyncAllCoders = async () => {
    setSyncAllBusy(true);
    setErrorMsg(null);
    try {
      const res = await apiPost<{
        ok: boolean;
        syncedCount: number;
        totalCoders: number;
        results: SyncAllCoderItem[];
      }>('/api/coders/sync-all', {
        providerId: selectedProviderId || undefined,
        useOmniRoute,
        omniRouteCombo,
      });
      setSyncAllResults(res.results ?? []);
      await loadStatus();
      await loadBundle(selectedCoder, selectedProviderId || undefined, useOmniRoute, omniRouteCombo);
      onNotify(`Пакетная синхронизация: записано ${res.syncedCount}/${res.totalCoders} конфигов кодеров.`);
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setSyncAllBusy(false);
    }
  };

  const handleHandshake = async (
    target: 'mcp' | 'provider' | 'daemon' | 'all',
    extra?: { providerId?: string; deviceId?: string },
  ) => {
    const busyKey = target + (extra?.providerId || extra?.deviceId || '');
    setHandshakeBusy(busyKey);
    setErrorMsg(null);
    try {
      if (target === 'all') {
        const curStatus = status ?? (await apiGet<CodersStatusPayload>('/api/coders/status'));
        if (!status) setStatus(curStatus);
        const mcpRes = await apiPost<{
          ok: boolean;
          latencyMs: number;
          protocolVersion: string;
          toolsCount: number;
          error?: string;
        }>('/api/coders/handshake', { target: 'mcp' });

        const testableProviders = (curStatus?.providers ?? []).filter((p) => p.enabled && (p.isLocal || p.hasApiKey));
        let okProv = 0;
        for (const p of testableProviders.slice(0, 4)) {
          try {
            const pRes = await apiPost<{ ok: boolean }>('/api/coders/handshake', { target: 'provider', providerId: p.id });
            if (pRes.ok) okProv += 1;
          } catch {
            // continue batch
          }
        }
        let okDaemon = 0;
        for (const d of (curStatus?.daemons ?? []).slice(0, 2)) {
          try {
            const dRes = await apiPost<{ ok: boolean }>('/api/coders/handshake', { target: 'daemon', deviceId: d.deviceId });
            if (dRes.ok) okDaemon += 1;
          } catch {
            // continue batch
          }
        }
        setHandshakeResult({
          ok: mcpRes.ok,
          label: 'Пакетная проверка соединений',
          latencyMs: mcpRes.latencyMs,
          detail: `MCP: ${mcpRes.ok ? `OK (${mcpRes.toolsCount} инструментов)` : mcpRes.error} · Провайдеры: ${okProv}/${testableProviders.length} · Демоны: ${okDaemon}/${curStatus?.daemons.length ?? 0}`,
        });
      } else if (target === 'mcp') {
        const res = await apiPost<{
          ok: boolean;
          latencyMs: number;
          protocolVersion: string;
          toolsCount: number;
          initializedStatus: number;
          error?: string;
        }>('/api/coders/handshake', { target: 'mcp' });
        setHandshakeResult({
          ok: res.ok,
          label: `MCP HTTP (${res.protocolVersion})`,
          latencyMs: res.latencyMs,
          detail: res.ok
            ? `initialize OK · initialized HTTP ${res.initializedStatus} · ${res.toolsCount} инструментов готово`
            : res.error || 'Ошибка MCP handshake',
        });
        if (res.ok) await loadMcpToolsList();
      } else if (target === 'provider') {
        const pid = extra?.providerId || selectedProviderId || status?.providers.find((p) => p.enabled)?.id;
        if (!pid) {
          setErrorMsg('Выберите LLM-провайдер для проверки.');
          return;
        }
        const res = await apiPost<{
          ok: boolean;
          providerName: string;
          latencyMs: number;
          statusCode?: number;
          discoveredModels: string[];
          error?: string;
        }>('/api/coders/handshake', { target: 'provider', providerId: pid });
        setHandshakeResult({
          ok: res.ok,
          label: `Провайдер: ${res.providerName}`,
          latencyMs: res.latencyMs,
          detail: res.ok
            ? `HTTP ${res.statusCode} · найдено моделей: ${res.discoveredModels.length}${res.discoveredModels.length ? ` (${res.discoveredModels.slice(0, 3).join(', ')})` : ''}`
            : res.error || 'Нет ответа',
        });
      } else if (target === 'daemon') {
        const res = await apiPost<{
          ok: boolean;
          deviceName: string;
          rttMs: number;
          error?: string;
        }>('/api/coders/handshake', { target: 'daemon', deviceId: extra?.deviceId });
        setHandshakeResult({
          ok: res.ok,
          label: `Host Daemon: ${res.deviceName}`,
          latencyMs: res.rttMs,
          detail: res.ok ? `WebSocket ping/pong подтверждён (${res.rttMs} мс)` : res.error || 'Ошибка daemon ping',
        });
      }
    } catch (err) {
      setHandshakeResult({
        ok: false,
        label: `Проверка ${target}`,
        detail: (err as Error).message,
      });
    } finally {
      setHandshakeBusy(null);
    }
  };

  const applyBinding = async (patch: {
    coder?: RemoteCoderKind;
    executionBackend?: ExecutionBackend;
    providerId?: string | null;
    daemonDeviceId?: string | null;
    model?: string;
  }) => {
    setBindingBusy(true);
    try {
      await onBindSession(patch);
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setBindingBusy(false);
    }
  };

  const handleAddEndpoint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!epName.trim() || !epBaseUrl.trim() || epBusy) return;
    setEpBusy(true);
    setErrorMsg(null);
    try {
      const saved = await apiPost<{ ok: boolean; provider: ProviderStatusInfo }>('/api/models/provider', {
        name: epName.trim(),
        format: epFormat,
        baseUrl: epBaseUrl.trim(),
        envKey: epEnvKey.trim() || (epIsLocal ? 'LOCAL_LLM' : 'CUSTOM_API_KEY'),
        isLocal: epIsLocal,
      });

      const probe = await apiPost<{
        ok: boolean;
        latencyMs: number;
        importedCount?: number;
        discoveredModels?: Array<{ modelId: string }>;
        error?: string;
      }>('/api/models/provider/probe', {
        providerId: saved.provider.id,
        autoImport: true,
      });

      const firstModelId = probe.discoveredModels?.[0]?.modelId;
      if (epBindSession && activeSession) {
        setSelectedProviderId(saved.provider.id);
        await applyBinding({
          executionBackend: 'custom_provider',
          providerId: saved.provider.id,
          ...(firstModelId ? { model: firstModelId } : {}),
        });
      }
      await loadStatus();
      setHandshakeResult({
        ok: probe.ok,
        label: `Endpoint: ${saved.provider.name}`,
        latencyMs: probe.latencyMs,
        detail: probe.ok
          ? `Подключён · импортировано моделей: ${probe.importedCount ?? 0}${firstModelId ? ` (${firstModelId})` : ''}`
          : `Сохранён, но probe: ${probe.error || 'сервер недоступен'}`,
      });
      onNotify(`Провайдер «${saved.provider.name}» сохранён и проверен.`);
      setEpName('');
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setEpBusy(false);
    }
  };

  const handleRegisterExternalMcp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (extMcpTransport === 'streamable-http' && !extMcpUrl.trim()) return;
    if (extMcpTransport === 'stdio' && !extMcpCmd.trim()) return;
    if (extMcpBusy) return;
    setExtMcpBusy(true);
    setErrorMsg(null);
    try {
      const payload =
        extMcpTransport === 'stdio'
          ? {
              transport: 'stdio',
              name: extMcpName.trim(),
              command: extMcpCmd.trim(),
              args: extMcpArgs.trim(),
              authEnvKey: extMcpEnvKey.trim() || undefined,
            }
          : {
              transport: 'streamable-http',
              name: extMcpName.trim(),
              endpointUrl: extMcpUrl.trim(),
              authEnvKey: extMcpEnvKey.trim() || undefined,
            };
      const res = await apiPost<{
        ok: boolean;
        server: ExternalMcpInfo;
        probe: { ok: boolean; latencyMs: number; tools: Array<{ name: string }>; error?: string };
      }>('/api/mcp/external/register', payload);
      await loadStatus();
      setHandshakeResult({
        ok: res.probe.ok,
        label: `Внешний MCP (${extMcpTransport}): ${res.server.id}`,
        latencyMs: res.probe.latencyMs,
        detail: res.probe.ok
          ? `Handshake OK · ${res.probe.tools.length} инструментов`
          : `Добавлен, ошибка handshake: ${res.probe.error || 'недоступен'}`,
      });
      setExtMcpName('');
      if (extMcpTransport === 'streamable-http') setExtMcpUrl('');
      setExtMcpEnvKey('');
      onNotify(`Внешний MCP ${res.server.id} зарегистрирован.`);
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setExtMcpBusy(false);
    }
  };

  const handleExecLocalCli = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!localCliPrompt.trim() || localCliBusy) return;
    setLocalCliBusy(true);
    setLocalCliOutput(null);
    try {
      const res = await apiPost<{
        ok: boolean;
        exitCode: number;
        durationMs: number;
        stdout?: string;
        stderr?: string;
        error?: string;
      }>('/api/coders/exec-local', {
        coder: selectedCoder,
        prompt: localCliPrompt.trim(),
        useOmniRoute,
        sessionId: activeSession?.id,
      });
      setLocalCliOutput(
        res.ok
          ? `[OK exit=${res.exitCode} · ${res.durationMs} мс]\n${res.stdout || res.stderr || '(пустой вывод)'}`
          : `[FAIL exit=${res.exitCode}]\n${res.error || res.stderr || res.stdout || 'CLI недоступен'}`,
      );
    } catch (err) {
      setLocalCliOutput(`Ошибка: ${(err as Error).message}`);
    } finally {
      setLocalCliBusy(false);
    }
  };

  const handleRunAcpProbe = async (method: 'initialize' | 'session/list') => {
    if (acpBusy) return;
    setAcpBusy(true);
    try {
      const res = await apiPost<{
        jsonrpc: string;
        result?: Record<string, unknown>;
        error?: { message?: string };
      }>('/api/acp/rpc', {
        jsonrpc: '2.0',
        id: Date.now(),
        method,
        params: {},
      });
      setAcpOutput(JSON.stringify(res.result ?? res.error ?? res, null, 2));
    } catch (err) {
      setAcpOutput(`Ошибка ACP: ${(err as Error).message}`);
    } finally {
      setAcpBusy(false);
    }
  };

  const handleProbeExternalMcp = async (serverId: string) => {
    setHandshakeBusy(`ext-${serverId}`);
    try {
      const res = await apiPost<{
        ok: boolean;
        probe: { ok: boolean; latencyMs: number; tools: Array<{ name: string }>; error?: string };
      }>('/api/mcp/external/probe', { serverId });
      await loadStatus();
      setHandshakeResult({
        ok: res.ok,
        label: `MCP ${serverId}`,
        latencyMs: res.probe?.latencyMs,
        detail: res.ok ? `OK · инструментов: ${res.probe.tools.length}` : res.probe?.error || 'Ошибка',
      });
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setHandshakeBusy(null);
    }
  };

  const handleDeleteExternalMcp = async (serverId: string) => {
    try {
      await apiDelete(`/api/mcp/external/${encodeURIComponent(serverId)}`);
      await loadStatus();
      onNotify(`Внешний MCP ${serverId} удалён.`);
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handleRunRpcTool = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!selectedToolName || toolRunBusy) return;
    setToolRunBusy(true);
    setToolRunOutput(null);
    try {
      let parsedArgs: Record<string, unknown> = {};
      if (toolArgsDraft.trim()) {
        parsedArgs = JSON.parse(toolArgsDraft) as Record<string, unknown>;
      }
      const res = await apiPost<{
        result?: { content?: Array<{ text?: string }>; isError?: boolean };
        error?: { message?: string };
      }>('/api/mcp/rpc', {
        jsonrpc: '2.0',
        id: Date.now(),
        method: 'tools/call',
        params: {
          name: selectedToolName,
          arguments: parsedArgs,
        },
      });
      const text =
        res.result?.content?.map((c) => c.text || '').join('\n') ||
        res.error?.message ||
        JSON.stringify(res, null, 2);
      setToolRunOutput(text);
    } catch (err) {
      setToolRunOutput(`Ошибка: ${(err as Error).message}`);
    } finally {
      setToolRunBusy(false);
    }
  };

  const currentBackend: ExecutionBackend = activeSession?.executionBackend ?? 'auto';
  const cfgInfo = status?.configs.find((c) => c.coder === selectedCoder);
  const cliInfo = status?.env.binaries.find((b) => b.coderKind === selectedCoder);
  const onlineDaemons = status?.daemons ?? [];
  const externalMcps = status?.externalMcps ?? [];

  const selectedToolSpec = useMemo(
    () => rpcTools.find((t) => t.name === selectedToolName) ?? null,
    [rpcTools, selectedToolName],
  );

  const parsedToolArgs = useMemo<Record<string, unknown>>(() => {
    try {
      const v = JSON.parse(toolArgsDraft || '{}');
      return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }, [toolArgsDraft]);

  const updateToolArgField = (key: string, rawVal: string, fieldType?: string) => {
    const next: Record<string, unknown> = { ...parsedToolArgs };
    if (rawVal === '') {
      delete next[key];
    } else if (fieldType === 'number' || fieldType === 'integer') {
      const num = Number(rawVal);
      next[key] = Number.isFinite(num) ? num : rawVal;
    } else if (fieldType === 'boolean') {
      next[key] = rawVal === 'true';
    } else {
      next[key] = rawVal;
    }
    setToolArgsDraft(JSON.stringify(next));
  };

  const computedDaemonOneLiner = useMemo(() => {
    const base = bundle?.daemonOneLiner ?? '';
    if (!base) return '';
    const extraFlags: string[] = [];
    if (daemonCwdOverride.trim()) extraFlags.push(`--cwd=${JSON.stringify(daemonCwdOverride.trim())}`);
    if (daemonCmdOverride.trim()) extraFlags.push(`--cmd=${JSON.stringify(daemonCmdOverride.trim())}`);
    return extraFlags.length > 0 ? `${base} ${extraFlags.join(' ')}` : base;
  }, [bundle?.daemonOneLiner, daemonCwdOverride, daemonCmdOverride]);

  return (
    <section className="rounded-lg bg-white dark:bg-[#111827] border border-blue-400/50 dark:border-blue-700/60 overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0E131F] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Plug className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
          <div className="min-w-0">
            <h2 className="text-xs font-bold text-slate-900 dark:text-slate-100">
              Подключение к кодеру, MCP и реальным бэкендам
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate">
              {status
                ? `MCP: ${status.mcpHttpUrl} · Инструментов RPC: ${rpcTools.length || 45} · CLI: ${status.env.installedCodersCount} · Демонов: ${onlineDaemons.length}`
                : 'Сканирование окружения хоста...'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={loadingStatus || handshakeBusy === 'all'}
            onClick={() => void handleHandshake('all')}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50 whitespace-nowrap"
          >
            {handshakeBusy === 'all' ? <Loader2 className="w-3 h-3 animate-spin" /> : <Zap className="w-3 h-3" />}
            Проверить всё
          </button>
          <button
            type="button"
            onClick={() => void loadStatus()}
            disabled={loadingStatus}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-blue-500 whitespace-nowrap"
          >
            <RefreshCw className={`w-3 h-3 ${loadingStatus ? 'animate-spin' : ''}`} />
            Обновить
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть панель подключения к кодеру"
            className="p-1.5 rounded border border-slate-300 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Active Session Backend Binding Bar */}
      {activeSession && (
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-blue-50/40 dark:bg-blue-950/20 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="text-[11px] font-semibold text-slate-800 dark:text-slate-100 flex flex-wrap items-center gap-2">
              <span>Бэкенд сессии «{activeSession.title}»:</span>
              <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                фактически отвечал: {activeSession.lastBackendUsed || 'ещё не запускалась'}
              </span>
            </div>
            <div className="flex flex-wrap gap-1">
              {BACKEND_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={bindingBusy}
                  title={opt.hint}
                  onClick={() => void applyBinding({ executionBackend: opt.id })}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded border transition-colors whitespace-nowrap ${
                    currentBackend === opt.id
                      ? 'bg-blue-600 border-blue-600 text-white'
                      : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-blue-500'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Привязать LLM-провайдер к сессии"
              value={activeSession.providerId ?? ''}
              disabled={bindingBusy}
              onChange={(e) => {
                const nextPid = e.target.value || null;
                setSelectedProviderId(nextPid ?? '');
                const matchingModel = status?.llmModels?.find((m) => m.providerId === nextPid);
                void applyBinding({
                  providerId: nextPid,
                  ...(nextPid ? { executionBackend: 'custom_provider' } : {}),
                  ...(matchingModel ? { model: matchingModel.modelId } : {}),
                });
              }}
              className="px-2.5 py-1.5 text-[11px] rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100"
            >
              <option value="">Провайдер: авто / встроенный</option>
              {(status?.providers ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.isLocal ? 'локальный' : p.hasApiKey ? 'ключ OK' : 'нет ключа'})
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={bindingBusy}
              onClick={() =>
                void applyBinding({
                  coder: selectedCoder,
                  executionBackend: 'custom_provider',
                  providerId: 'prov-omniroute',
                  model: omniRouteCombo,
                })
              }
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded border border-emerald-500/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:border-emerald-500 whitespace-nowrap"
            >
              <Zap className="w-3 h-3" />
              В сессию (OmniRoute Auto)
            </button>
            {activeSession.daemonDeviceId && (
              <button
                type="button"
                onClick={() => void applyBinding({ daemonDeviceId: null })}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] rounded border border-amber-400/60 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200 whitespace-nowrap"
              >
                <Unlink className="w-3 h-3" />
                Отвязать демон
              </button>
            )}
          </div>
        </div>
      )}

      {/* Error / Handshake Banner */}
      {(errorMsg || handshakeResult) && (
        <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 space-y-1.5">
          {errorMsg && <div className="text-xs text-red-600 dark:text-red-400 font-mono">{errorMsg}</div>}
          {handshakeResult && (
            <div
              className={`px-3 py-1.5 rounded text-xs font-mono flex flex-wrap items-center justify-between gap-2 ${
                handshakeResult.ok
                  ? 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 border border-emerald-300/60 dark:border-emerald-800'
                  : 'bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 border border-red-300/60 dark:border-red-800'
              }`}
            >
              <span>
                {handshakeResult.ok ? 'OK' : 'ОШИБКА'} · {handshakeResult.label}: {handshakeResult.detail}
              </span>
              {typeof handshakeResult.latencyMs === 'number' && (
                <span className="tabular-nums shrink-0">{handshakeResult.latencyMs} мс</span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Coder Selector Strip */}
      <div className="px-4 pt-3 pb-2 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {CODER_TABS.map((tab) => {
            const c = status?.configs.find((x) => x.coder === tab.id);
            const active = selectedCoder === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSelectedCoder(tab.id)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded border transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                  active
                    ? 'bg-slate-900 dark:bg-slate-100 border-slate-900 dark:border-slate-100 text-white dark:text-slate-900'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-blue-500'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    c?.alreadyConfigured ? 'bg-emerald-500' : 'bg-slate-400'
                  }`}
                />
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="inline-flex p-0.5 rounded bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[11px]">
          <button
            type="button"
            onClick={() => setSubTab('mcp')}
            className={`px-2.5 py-1 rounded font-medium whitespace-nowrap ${subTab === 'mcp' ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white' : 'text-slate-500'}`}
          >
            MCP и инструменты
          </button>
          <button
            type="button"
            onClick={() => setSubTab('daemon')}
            className={`px-2.5 py-1 rounded font-medium whitespace-nowrap ${subTab === 'daemon' ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white' : 'text-slate-500'}`}
          >
            Host Daemon ({onlineDaemons.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('probe')}
            className={`px-2.5 py-1 rounded font-medium whitespace-nowrap ${subTab === 'probe' ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white' : 'text-slate-500'}`}
          >
            Провайдеры и скан
          </button>
        </div>
      </div>

      {/* Body Content */}
      <div className="p-4">
        {subTab === 'mcp' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-7 space-y-2.5 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                      <HardDrive className="w-3.5 h-3.5 text-blue-500" />
                      <span>{bundle?.configRelPath || '.mcp.json'}</span>
                      {cfgInfo?.alreadyConfigured && (
                        <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400">
                          настроен в проекте
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {bundle?.description}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {activeSession && (
                      <button
                        type="button"
                        disabled={bindingBusy}
                        onClick={() => void applyBinding({ coder: selectedCoder })}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded border border-indigo-400/60 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-200 hover:border-indigo-500 whitespace-nowrap"
                      >
                        <Link2 className="w-3 h-3" />
                        В сессию
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={installing || loadingBundle}
                      onClick={() => void handleInstallConfig()}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 whitespace-nowrap"
                    >
                      {installing ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                      Записать в проект
                    </button>
                    <button
                      type="button"
                      disabled={syncAllBusy || loadingBundle}
                      onClick={() => void handleSyncAllCoders()}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50 whitespace-nowrap"
                    >
                      {syncAllBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
                      Синхронизировать все 6
                    </button>
                    <button
                      type="button"
                      disabled={!bundle}
                      onClick={() => bundle && void copyText('cfg', bundle.configContent)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 whitespace-nowrap"
                    >
                      {copiedKey === 'cfg' ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                      Копировать
                    </button>
                  </div>
                </div>

                {syncAllResults && syncAllResults.length > 0 && (
                  <div className="p-2.5 rounded border border-emerald-500/40 bg-emerald-50/70 dark:bg-emerald-950/25 space-y-1.5 text-[11px]">
                    <div className="flex items-center justify-between font-semibold text-emerald-800 dark:text-emerald-300">
                      <span>Пакетная синхронизация: {syncAllResults.filter((r) => r.ok).length}/{syncAllResults.length} кодеров</span>
                      <button
                        type="button"
                        onClick={() => setSyncAllResults(null)}
                        className="text-[10px] underline opacity-80 hover:opacity-100"
                      >
                        Скрыть
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 font-mono text-[10px]">
                      {syncAllResults.map((item) => (
                        <div
                          key={item.coder}
                          className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800"
                        >
                          <span className="truncate text-slate-800 dark:text-slate-200">
                            {item.ok ? '✓' : '✕'} {item.relPath || item.label}
                          </span>
                          <span className="shrink-0 text-slate-500 dark:text-slate-400">
                            {item.ok ? `${item.bytes} Б · ${item.blake3.slice(0, 7)}` : item.error}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-[11px]">
                  <label className="inline-flex items-center gap-2 font-medium text-slate-800 dark:text-slate-200">
                    <input
                      type="checkbox"
                      checked={useOmniRoute}
                      onChange={(e) => setUseOmniRoute(e.target.checked)}
                      className="rounded border-slate-300 dark:border-slate-700"
                    />
                    Прокинуть OmniRoute Шлюз (429 Failover + RTK) в конфиг кодера
                  </label>
                  <select
                    aria-label="Виртуальное комбо OmniRoute для кодера"
                    value={omniRouteCombo}
                    disabled={!useOmniRoute}
                    onChange={(e) => setOmniRouteCombo(e.target.value)}
                    className="px-2 py-1 text-[11px] font-mono rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 disabled:opacity-50"
                  >
                    <option value="omniroute/auto">omniroute/auto</option>
                    <option value="omniroute/coding-best">omniroute/coding-best</option>
                    <option value="omniroute/cost-saver">omniroute/cost-saver</option>
                    <option value="omniroute/latency-fast">omniroute/latency-fast</option>
                    <option value="omniroute/local-first">omniroute/local-first</option>
                  </select>
                </div>

                {useOmniRoute && bundle?.omniRouteEnvSnippet && (
                  <div className="px-2.5 py-1.5 rounded bg-emerald-950/30 border border-emerald-800/50 font-mono text-[10px] text-emerald-300 flex items-center justify-between gap-2">
                    <span className="truncate">{bundle.omniRouteEnvSnippet}</span>
                    <button
                      type="button"
                      onClick={() => void copyText('omni-env', bundle.omniRouteEnvSnippet || '')}
                      className="shrink-0 text-emerald-200 hover:underline whitespace-nowrap"
                    >
                      {copiedKey === 'omni-env' ? 'OK' : 'Копировать ENV'}
                    </button>
                  </div>
                )}

                <pre className="p-3 rounded bg-slate-950 text-slate-100 border border-slate-800 text-[11px] font-mono overflow-x-auto max-h-52 leading-relaxed">
                  {loadingBundle ? 'Загрузка конфигурации...' : bundle?.configContent}
                </pre>
              </div>

              <div className="lg:col-span-5 space-y-3 min-w-0">
                <div className="p-3 rounded border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-800 dark:text-slate-200">
                    <span className="inline-flex items-center gap-1.5">
                      <Terminal className="w-3.5 h-3.5 text-emerald-500" />
                      Подключение одной командой
                    </span>
                    <button
                      type="button"
                      onClick={() => bundle && void copyText('cli', bundle.cliInstallCommand)}
                      className="text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
                    >
                      {copiedKey === 'cli' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      Копировать
                    </button>
                  </div>
                  <pre className="text-[10px] font-mono text-slate-700 dark:text-slate-300 overflow-x-auto whitespace-pre pb-1">
                    {bundle?.cliInstallCommand}
                  </pre>
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-[10px] font-mono text-slate-500 dark:text-slate-400 flex items-center justify-between">
                    <span>CLI в контейнере:</span>
                    <span className={cliInfo?.installed ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}>
                      {cliInfo?.installed ? `${cliInfo.bin} (${cliInfo.version || 'найден'})` : 'не установлен (нужен ПК/демон)'}
                    </span>
                  </div>
                </div>

                <div className="p-3 rounded border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2">
                  <div className="text-[11px] font-semibold text-slate-800 dark:text-slate-200">
                    Stdio-мост для MCP-клиентов без HTTP
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Zero-dependency Node.js мост: проксирует stdio JSON-RPC в живой <span className="font-mono">/api/mcp/rpc</span>.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href="/api/coders/mcp-bridge-script"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:border-blue-500"
                    >
                      <Download className="w-3 h-3" />
                      Скачать stdio-мост
                    </a>
                    <button
                      type="button"
                      disabled={handshakeBusy === 'mcp'}
                      onClick={() => void handleHandshake('mcp')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50"
                    >
                      {handshakeBusy === 'mcp' ? <Loader2 className="w-3 h-3 animate-spin" /> : <Zap className="w-3 h-3" />}
                      Тест MCP
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Interactive MCP RPC Tester + External Streamable HTTP MCP Hub */}
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Live JSON-RPC MCP Tool Tester */}
              <div className="lg:col-span-6 p-3 rounded border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                    <Wrench className="w-3.5 h-3.5 text-blue-500" />
                    Живой тест MCP-инструмента ({rpcTools.length || 45})
                  </span>
                </div>
                <form onSubmit={(e) => void handleRunRpcTool(e)} className="space-y-2">
                  <div className="flex gap-1.5">
                    <select
                      aria-label="Выбрать MCP-инструмент"
                      value={selectedToolName}
                      onChange={(e) => {
                        const nextName = e.target.value;
                        setSelectedToolName(nextName);
                        setToolArgsDraft(DEFAULT_TOOL_ARGS[nextName] ?? '{}');
                      }}
                      className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                    >
                      {(rpcTools.length > 0
                        ? rpcTools
                        : Object.keys(DEFAULT_TOOL_ARGS).map((n) => ({ name: n }))
                      ).map((t) => (
                        <option key={t.name} value={t.name}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="submit"
                      disabled={toolRunBusy}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 whitespace-nowrap"
                    >
                      {toolRunBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Play className="w-3 h-3" />}
                      Вызвать
                    </button>
                  </div>
                  <input
                    type="text"
                    value={toolArgsDraft}
                    onChange={(e) => setToolArgsDraft(e.target.value)}
                    aria-label="JSON-аргументы MCP-инструмента"
                    placeholder='{"query":"rust"}'
                    className="w-full px-2.5 py-1.5 text-[11px] font-mono rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  />
                  {selectedToolSpec?.description && (
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
                      {selectedToolSpec.description}
                    </p>
                  )}
                  {selectedToolSpec?.inputSchema?.properties &&
                    Object.keys(selectedToolSpec.inputSchema.properties).length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                        {Object.entries(selectedToolSpec.inputSchema.properties)
                          .slice(0, 6)
                          .map(([propKey, propSchema]) => {
                            const isReq = selectedToolSpec.inputSchema?.required?.includes(propKey);
                            const currentVal = parsedToolArgs[propKey];
                            return (
                              <label key={propKey} className="block space-y-0.5 text-[10px]">
                                <span className="font-mono text-slate-600 dark:text-slate-300 flex items-center justify-between gap-1">
                                  <span>
                                    {propKey}
                                    {isReq ? ' *' : ''}
                                  </span>
                                  <span className="text-slate-400">{propSchema.type ?? 'string'}</span>
                                </span>
                                <input
                                  type="text"
                                  value={currentVal === undefined ? '' : String(currentVal)}
                                  onChange={(e) => updateToolArgField(propKey, e.target.value, propSchema.type)}
                                  placeholder={propSchema.description || propKey}
                                  className="w-full px-2 py-1 text-[11px] font-mono rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                                />
                              </label>
                            );
                          })}
                      </div>
                    )}
                </form>
                {toolRunOutput && (
                  <pre className="p-2.5 rounded bg-slate-950 text-emerald-300 border border-slate-800 text-[10px] font-mono max-h-36 overflow-auto whitespace-pre-wrap">
                    {toolRunOutput}
                  </pre>
                )}
              </div>

              {/* External Streamable HTTP & Local stdio MCP Hub */}
              <div className="lg:col-span-6 p-3 rounded border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Внешние MCP-серверы ({externalMcps.length})
                  </div>
                  <div className="inline-flex p-0.5 rounded bg-slate-200/70 dark:bg-slate-900 text-[10px]">
                    <button
                      type="button"
                      onClick={() => setExtMcpTransport('streamable-http')}
                      className={`px-2 py-0.5 rounded font-medium ${extMcpTransport === 'streamable-http' ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-slate-300'}`}
                    >
                      HTTP
                    </button>
                    <button
                      type="button"
                      onClick={() => setExtMcpTransport('stdio')}
                      className={`px-2 py-0.5 rounded font-medium ${extMcpTransport === 'stdio' ? 'bg-emerald-600 text-white' : 'text-slate-600 dark:text-slate-300'}`}
                    >
                      stdio
                    </button>
                  </div>
                </div>
                <form onSubmit={(e) => void handleRegisterExternalMcp(e)} className="space-y-1.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      value={extMcpName}
                      onChange={(e) => setExtMcpName(e.target.value)}
                      placeholder="Имя (context7 / stdio-mcp)"
                      className="px-2 py-1.5 text-[11px] rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                    />
                    <input
                      type="text"
                      value={extMcpEnvKey}
                      onChange={(e) => setExtMcpEnvKey(e.target.value)}
                      placeholder="ENV-ключ (опц.)"
                      className="px-2 py-1.5 text-[11px] font-mono rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  {extMcpTransport === 'streamable-http' ? (
                    <div className="flex gap-1.5">
                      <input
                        type="url"
                        required
                        value={extMcpUrl}
                        onChange={(e) => setExtMcpUrl(e.target.value)}
                        placeholder="https://.../mcp или http://127.0.0.1:..."
                        className="flex-1 min-w-0 px-2 py-1.5 text-[11px] font-mono rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                      />
                      <button
                        type="submit"
                        disabled={extMcpBusy || !extMcpUrl.trim()}
                        className="shrink-0 inline-flex items-center justify-center gap-1 px-3 py-1.5 text-[11px] font-medium rounded bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50"
                      >
                        <Plus className="w-3 h-3" />
                        Подкл.
                      </button>
                    </div>
                  ) : (
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        required
                        value={extMcpCmd}
                        onChange={(e) => setExtMcpCmd(e.target.value)}
                        placeholder="node / npx / uvx"
                        className="w-24 px-2 py-1.5 text-[11px] font-mono rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                      />
                      <input
                        type="text"
                        value={extMcpArgs}
                        onChange={(e) => setExtMcpArgs(e.target.value)}
                        placeholder="scripts/omni-mcp-stdio.mjs"
                        className="flex-1 min-w-0 px-2 py-1.5 text-[11px] font-mono rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                      />
                      <button
                        type="submit"
                        disabled={extMcpBusy || !extMcpCmd.trim()}
                        className="shrink-0 inline-flex items-center justify-center gap-1 px-3 py-1.5 text-[11px] font-medium rounded bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50"
                      >
                        <Plus className="w-3 h-3" />
                        stdio
                      </button>
                    </div>
                  )}
                </form>

                {externalMcps.length === 0 ? (
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Добавьте внешний HTTP или локальный stdio MCP — агенты сразу получат его инструменты через call_external_mcp.
                  </div>
                ) : (
                  <div className="space-y-1 max-h-32 overflow-y-auto">
                    {externalMcps.map((ext) => (
                      <div
                        key={ext.id}
                        className="px-2.5 py-1.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-[11px]"
                      >
                        <div className="min-w-0">
                          <div className="font-mono font-semibold text-slate-800 dark:text-slate-100 truncate">
                            {ext.id}{' '}
                            <span className="text-[10px] text-slate-400">
                              [{ext.transport === 'stdio' ? 'stdio' : 'HTTP'}]
                            </span>{' '}
                            <span className={ext.lastProbeOk ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-500'}>
                              ({ext.tools.length} инстр.)
                            </span>
                          </div>
                          <div className="text-[10px] font-mono text-slate-500 truncate">
                            {ext.transport === 'stdio' && ext.command
                              ? `${ext.command} ${(ext.args ?? []).join(' ')}`
                              : ext.endpointUrl}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={handshakeBusy === `ext-${ext.id}`}
                            onClick={() => void handleProbeExternalMcp(ext.id)}
                            className="px-2 py-1 text-[10px] rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                          >
                            Пинг
                          </button>
                          <button
                            type="button"
                            aria-label={`Удалить внешний MCP ${ext.id}`}
                            onClick={() => void handleDeleteExternalMcp(ext.id)}
                            className="p-1 text-slate-400 hover:text-red-500"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Direct Local CLI Execution + ACP JSON-RPC 2.0 Check */}
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-6 p-3 rounded border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center justify-between gap-2">
                  <span>Прямой запуск локального CLI кодера ({selectedCoder})</span>
                  <span className="font-mono text-[10px] text-slate-500">POST /api/coders/exec-local</span>
                </div>
                <form onSubmit={(e) => void handleExecLocalCli(e)} className="flex gap-1.5">
                  <input
                    type="text"
                    value={localCliPrompt}
                    onChange={(e) => setLocalCliPrompt(e.target.value)}
                    placeholder={`Промпт напрямую в CLI ${selectedCoder}...`}
                    className="flex-1 min-w-0 px-2.5 py-1.5 text-[11px] rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="submit"
                    disabled={localCliBusy || !localCliPrompt.trim()}
                    className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 text-[11px] font-medium rounded bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 whitespace-nowrap"
                  >
                    {localCliBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Play className="w-3 h-3" />}
                    Запустить CLI
                  </button>
                </form>
                {localCliOutput && (
                  <pre className="p-2 rounded bg-slate-950 text-slate-200 border border-slate-800 text-[10px] font-mono max-h-28 overflow-auto whitespace-pre-wrap">
                    {localCliOutput}
                  </pre>
                )}
              </div>

              <div className="lg:col-span-6 p-3 rounded border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    ACP JSON-RPC 2.0 Шлюз (kodizm/acp)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={acpBusy}
                      onClick={() => void handleRunAcpProbe('initialize')}
                      className="px-2 py-1 text-[10px] font-mono rounded bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50"
                    >
                      initialize
                    </button>
                    <button
                      type="button"
                      disabled={acpBusy}
                      onClick={() => void handleRunAcpProbe('session/list')}
                      className="px-2 py-1 text-[10px] font-mono rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 disabled:opacity-50"
                    >
                      session/list
                    </button>
                  </div>
                </div>
                {acpOutput ? (
                  <pre className="p-2 rounded bg-slate-950 text-cyan-300 border border-slate-800 text-[10px] font-mono max-h-28 overflow-auto whitespace-pre-wrap">
                    {acpOutput}
                  </pre>
                ) : (
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Проверка протокола <span className="font-mono">/api/acp/rpc</span> (initialize, session/list, session/new, session/prompt, session/cancel).
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {subTab === 'daemon' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-6 space-y-2.5 min-w-0">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Запуск Host Agent Daemon на вашем ПК ({bundle?.label})
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Скрипт подключает локальный CLI (<span className="font-mono">{bundle?.defaultAgentCmd}</span>) по WebSocket, пробрасывает <span className="font-mono">OMNI_MCP_URL</span> в дочерний процесс и поддерживает стриминг, Stop-сигнал и экспоненциальный реконнект.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={daemonCwdOverride}
                  onChange={(e) => setDaemonCwdOverride(e.target.value)}
                  placeholder="Переопределить --cwd (напр. /path/to/repo)"
                  className="px-2.5 py-1.5 text-[11px] font-mono rounded bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                />
                <input
                  type="text"
                  value={daemonCmdOverride}
                  onChange={(e) => setDaemonCmdOverride(e.target.value)}
                  placeholder={`Переопределить --cmd (${bundle?.defaultAgentCmd || 'claude -p'})`}
                  className="px-2.5 py-1.5 text-[11px] font-mono rounded bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                />
              </div>

              <pre className="p-3 rounded bg-slate-950 text-slate-100 border border-slate-800 text-[10px] font-mono overflow-x-auto whitespace-pre">
                {computedDaemonOneLiner}
              </pre>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => computedDaemonOneLiner && void copyText('daemon', computedDaemonOneLiner)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded bg-blue-600 hover:bg-blue-700 text-white"
                >
                  {copiedKey === 'daemon' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  Копировать команду
                </button>
                <a
                  href={`/api/remote/daemon-script?coder=${encodeURIComponent(selectedCoder)}`}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:border-blue-500"
                >
                  <Download className="w-3 h-3" />
                  Скачать daemon (.mjs)
                </a>
              </div>
            </div>

            <div className="lg:col-span-6 space-y-2 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Server className="w-3.5 h-3.5 text-emerald-500" />
                  Подключённые CLI-демоны ({onlineDaemons.length})
                </div>
                <span className="text-[10px] font-mono text-slate-400">автообновление 4с</span>
              </div>
              {onlineDaemons.length === 0 ? (
                <div className="p-3 rounded border border-dashed border-slate-300 dark:border-slate-700 text-[11px] text-slate-500 dark:text-slate-400">
                  Сейчас ни один локальный демон не подключён по WebSocket. Запустите команду слева на вашем компьютере (Node.js 22+), и демон появится здесь автоматически.
                </div>
              ) : (
                <div className="space-y-2">
                  {onlineDaemons.map((d) => {
                    const isBound = activeSession?.daemonDeviceId === d.deviceId;
                    return (
                      <div
                        key={d.deviceId}
                        className="p-3 rounded border border-emerald-400/50 bg-emerald-50/40 dark:bg-emerald-950/20 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {d.deviceName} <span className="font-mono text-[10px] text-emerald-600 dark:text-emerald-400">({d.coder})</span>
                          </div>
                          <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate">
                            cwd: {d.cwd || 'не указан'} · cmd: {d.agentCmd || 'auto'}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={handshakeBusy === `daemon${d.deviceId}`}
                            onClick={() => void handleHandshake('daemon', { deviceId: d.deviceId })}
                            className="px-2 py-1 text-[11px] rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200"
                          >
                            Ping
                          </button>
                          {activeSession && (
                            <button
                              type="button"
                              onClick={() =>
                                void applyBinding(
                                  isBound
                                    ? { daemonDeviceId: null }
                                    : { daemonDeviceId: d.deviceId, executionBackend: 'host_daemon', coder: d.coder },
                                )
                              }
                              className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded ${
                                isBound
                                  ? 'bg-amber-600 text-white'
                                  : 'bg-emerald-600 text-white hover:bg-emerald-700'
                              }`}
                            >
                              {isBound ? <Unlink className="w-3 h-3" /> : <Link2 className="w-3 h-3" />}
                              {isBound ? 'Отвязать' : 'Привязать'}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {subTab === 'probe' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Локальные CLI-бинарники на сервере
                </span>
                <span className="text-[10px] font-mono text-slate-500">
                  {status?.env.platform}/{status?.env.arch} · Node {status?.env.nodeVersion}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {(status?.env.binaries ?? []).map((b) => (
                  <div
                    key={b.id}
                    className={`px-2.5 py-1.5 rounded border text-[11px] font-mono flex items-center justify-between gap-1 ${
                      b.installed
                        ? 'border-emerald-400/40 bg-emerald-50/40 dark:bg-emerald-950/20 text-emerald-700 dark:text-emerald-300'
                        : 'border-slate-200 dark:border-slate-800 text-slate-400'
                    }`}
                    title={b.path || b.version || 'Не найден в PATH'}
                  >
                    <span className="truncate">{b.bin}</span>
                    <span>{b.installed ? 'OK' : '—'}</span>
                  </div>
                ))}
              </div>
              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 pt-1">
                Ollama ({status?.env.ollama.url || '127.0.0.1:11434'}):{' '}
                <span className={status?.env.ollama.reachable ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}>
                  {status?.env.ollama.reachable
                    ? `онлайн (${status.env.ollama.latencyMs} мс · моделей: ${status.env.ollama.models.length})`
                    : `недоступна (${status?.env.ollama.error || 'offline'})`}
                </span>
              </div>

              {/* Loopback Local LLM Runtimes Auto-Probe */}
              <div className="p-2.5 rounded border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Автопоиск локальных LLM (127.0.0.1)
                  </span>
                  <button
                    type="button"
                    disabled={localLlmBusy}
                    onClick={async () => {
                      setLocalLlmBusy(true);
                      setErrorMsg(null);
                      try {
                        const res = await apiGet<NonNullable<typeof localLlmScan>>('/api/coders/local-llms');
                        setLocalLlmScan(res);
                        onNotify?.(
                          `Просканировано 5 локальных LLM-портов: онлайн ${res.reachableCount}, моделей ${res.totalModels}.`,
                        );
                      } catch (err) {
                        setErrorMsg((err as Error).message);
                      } finally {
                        setLocalLlmBusy(false);
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-emerald-500/40 bg-emerald-50/60 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 disabled:opacity-40 whitespace-nowrap"
                  >
                    {localLlmBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
                    Найти локальные LLM
                  </button>
                </div>
                {localLlmScan ? (
                  <div className="space-y-1">
                    {localLlmScan.runtimes.map((rt) => (
                      <div
                        key={rt.id}
                        className="px-2 py-1.5 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] flex items-center justify-between gap-2 text-[11px]"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                            <span
                              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                rt.reachable ? 'bg-emerald-500' : 'bg-slate-400'
                              }`}
                            />
                            <span>{rt.name}</span>
                            <span className="text-[10px] font-mono text-slate-500 truncate">{rt.baseUrl}</span>
                          </div>
                          <div className="text-[10px] font-mono text-slate-500">
                            {rt.reachable
                              ? `online · ${rt.latencyMs} мс · моделей: ${rt.models.length}`
                              : `${rt.error || 'offline'} · ${rt.latencyMs} мс`}
                          </div>
                        </div>
                        {rt.reachable && (
                          <button
                            type="button"
                            disabled={localLlmRegistering === rt.id}
                            onClick={async () => {
                              setLocalLlmRegistering(rt.id);
                              try {
                                const r = await apiPost<{ ok: boolean; providerId: string; addedModels: number }>(
                                  '/api/coders/local-llms/register',
                                  {
                                    id: rt.id,
                                    name: rt.name,
                                    baseUrl: rt.format === 'openai_chat' ? `${rt.baseUrl}/v1` : rt.baseUrl,
                                    format: rt.format,
                                    models: rt.models,
                                  },
                                );
                                await loadStatus();
                                onNotify?.(`Зарегистрирован ${rt.name} (добавлено моделей: ${r.addedModels}).`);
                              } catch (err) {
                                setErrorMsg((err as Error).message);
                              } finally {
                                setLocalLlmRegistering(null);
                              }
                            }}
                            className="shrink-0 px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-medium disabled:opacity-40"
                          >
                            {localLlmRegistering === rt.id ? '…' : 'Подключить'}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Проверяет Ollama (:11434), LM Studio (:1234), llama.cpp (:8080), vLLM (:8000) и OmniRoute (:20128) только на локальном loopback.
                  </p>
                )}
              </div>

              {/* Add Custom Endpoint / Local LLM Server Form (NO API KEY INPUTS) */}
              <form
                onSubmit={(e) => void handleAddEndpoint(e)}
                className="p-3 rounded border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Добавить Endpoint / Локальный LLM
                  </span>
                  <div className="flex items-center gap-1 text-[10px] font-mono">
                    <button
                      type="button"
                      onClick={() => {
                        setEpName('Ollama Local');
                        setEpBaseUrl('http://127.0.0.1:11434/v1');
                        setEpFormat('openai_chat');
                        setEpEnvKey('');
                        setEpIsLocal(true);
                      }}
                      className="px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-blue-500"
                    >
                      Ollama
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEpName('LM Studio');
                        setEpBaseUrl('http://127.0.0.1:1234/v1');
                        setEpFormat('openai_chat');
                        setEpEnvKey('');
                        setEpIsLocal(true);
                      }}
                      className="px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-blue-500"
                    >
                      LM Studio
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    required
                    value={epName}
                    onChange={(e) => setEpName(e.target.value)}
                    placeholder="Название (напр. Local vLLM)"
                    className="px-2 py-1.5 text-[11px] rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  />
                  <select
                    aria-label="Формат протокола LLM-провайдера"
                    value={epFormat}
                    onChange={(e) => setEpFormat(e.target.value as 'openai_chat' | 'ollama_chat' | 'anthropic_messages')}
                    className="px-2 py-1.5 text-[11px] rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  >
                    <option value="openai_chat">OpenAI Chat (/v1)</option>
                    <option value="ollama_chat">Ollama Native (/api/chat)</option>
                    <option value="anthropic_messages">Anthropic Messages</option>
                  </select>
                </div>
                <input
                  type="url"
                  required
                  value={epBaseUrl}
                  onChange={(e) => setEpBaseUrl(e.target.value)}
                  placeholder="http://127.0.0.1:11434/v1"
                  className="w-full px-2 py-1.5 text-[11px] font-mono rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                />
                <div className="space-y-1.5 text-[11px]">
                  <input
                    type="text"
                    value={epEnvKey}
                    onChange={(e) => setEpEnvKey(e.target.value)}
                    placeholder="Имя ENV-переменной на сервере (опц., напр. OPENAI_API_KEY)"
                    className="w-full px-2 py-1.5 text-[11px] font-mono rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  />
                  <div className="flex items-center gap-4">
                    <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={epIsLocal}
                        onChange={(e) => setEpIsLocal(e.target.checked)}
                      />
                      Локальный
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={epBindSession}
                        onChange={(e) => setEpBindSession(e.target.checked)}
                      />
                      В сессию
                    </label>
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={epBusy || !epName.trim() || !epBaseUrl.trim()}
                  className="w-full py-1.5 rounded bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-medium disabled:opacity-50"
                >
                  {epBusy ? 'Проверка и импорт моделей…' : 'Сохранить, просканировать модели и подключить'}
                </button>
              </form>
            </div>

            <div className="lg:col-span-7 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Подключённые LLM-провайдеры ({status?.providers.length ?? 0})
                </span>
                <button
                  type="button"
                  disabled={handshakeBusy === 'mcp'}
                  onClick={() => void handleHandshake('mcp')}
                  className="px-2.5 py-1 text-[11px] font-medium rounded bg-emerald-600 hover:bg-emerald-700 text-white"
                >
                  Тест MCP
                </button>
              </div>
              <div className="space-y-1.5 max-h-80 overflow-y-auto pr-1">
                {(status?.providers ?? []).map((p) => {
                  const isBound = activeSession?.providerId === p.id;
                  const provModels = (status?.llmModels ?? []).filter((m) => m.providerId === p.id);
                  return (
                    <div
                      key={p.id}
                      className={`px-2.5 py-2 rounded border flex items-center justify-between gap-2 text-[11px] ${
                        isBound
                          ? 'border-blue-500 bg-blue-50/40 dark:bg-blue-950/25'
                          : 'border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-slate-800 dark:text-slate-100 truncate">
                          {p.name}{' '}
                          <span className="font-mono text-[10px] text-slate-500">
                            ({p.isLocal ? 'local' : p.hasApiKey ? 'ENV OK' : `нет ${p.envKey || 'ENV'}`})
                          </span>
                        </div>
                        <div className="font-mono text-[10px] text-slate-400 truncate">
                          {p.baseUrl}{provModels.length > 0 ? ` · ${provModels.length} мод.` : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={handshakeBusy === `provider${p.id}`}
                          onClick={() => void handleHandshake('provider', { providerId: p.id })}
                          className="px-2 py-1 text-[10px] font-medium rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-blue-500"
                        >
                          {handshakeBusy === `provider${p.id}` ? '...' : 'Пинг'}
                        </button>
                        {activeSession && (
                          <button
                            type="button"
                            disabled={bindingBusy}
                            onClick={() => {
                              setSelectedProviderId(p.id);
                              void applyBinding({
                                executionBackend: 'custom_provider',
                                providerId: p.id,
                                ...(provModels[0] ? { model: provModels[0].modelId } : {}),
                              });
                            }}
                            className={`px-2 py-1 text-[10px] font-medium rounded ${
                              isBound
                                ? 'bg-blue-600 text-white'
                                : 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                            }`}
                          >
                            {isBound ? 'Активен' : 'Выбрать'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
