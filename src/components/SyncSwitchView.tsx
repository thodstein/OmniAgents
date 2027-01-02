import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  FileCode2,
  KeyRound,
  Layers,
  Network,
  Play,
  Plus,
  RefreshCw,
  Send,
  Server,
  ShieldCheck,
  Sliders,
  Trash2,
  Upload,
  XCircle,
  Zap,
} from 'lucide-react';
import {
  apiGet,
  apiPost,
  type BypassFrankensteinConfig,
  type LlmModelEntry,
  type OmniAppState,
  type OmniRouteCandidateScore,
  type OmniRouteFrankensteinReport,
  type OmniRoutePersistedState,
  type OmniRouteStrategy,
  type RoadShieldMode,
  type SwitchAccount,
} from '../api/client';
import type { CompiledCoderOutput } from '../engine/core_engine';
import { ExplainDisclosure } from './ExplainDisclosure';

interface Props {
  state: OmniAppState;
  onRefresh: () => Promise<void>;
}

interface BypassFrankensteinResult {
  config: BypassFrankensteinConfig;
  bundle: {
    accountId: string;
    preset: string;
    activeLayers: string[];
    stickyIp: string;
    fnv1a32: string;
    files: Array<{ relPath: string; format: string; content: string }>;
    leakChecks: Array<{ check: string; passed: boolean; detail: string }>;
  };
  writtenFiles: Array<{ relPath: string; bytes: number; blake3: string }>;
  hostBinaries: Array<{ id: string; available: boolean; layer: string; detail: string }>;
}

interface BypassProbeResult {
  privacyBlocked: boolean;
  dohOk: boolean;
  dohLatencyMs: number;
  dohAnswer?: string;
  targetProbes: Array<{ target: string; ok: boolean; status?: number; latencyMs: number; error?: string }>;
}

interface DirectAllResult {
  targetCoder: string;
  outputBaseRel: string;
  accepted: boolean;
  selectionSummary: { skillsCount: number; mcpServersCount: number; pluginsCount: number };
  acceptanceChecks: Array<{ rule: string; passed: boolean; detail: string }>;
  stdioProbe: { ok: boolean; toolsCount: number; elapsedMs: number; error?: string };
}

interface AntigravityTestResult {
  proxyRunning: boolean;
  proxyUrl: string;
  liveFetchOk: boolean;
  liveModelsCount: number;
  targetProvider: string;
  targetModelId: string;
  translatedEndpoint: string;
  translatedPayload: Record<string, unknown>;
  liveResponsePreview: string;
}

export const SyncSwitchView: React.FC<Props> = ({ state, onRefresh }) => {
  const [syncTab, setSyncTab] = useState<'models' | 'omnisync' | 'accounts' | 'network'>('models');
  // 1. OmniSync state
  const [selectedCoder, setSelectedCoder] = useState('google_antigravity');
  const [simulateOversize, setSimulateOversize] = useState(true);
  const [compiled, setCompiled] = useState<(CompiledCoderOutput & { writtenFiles?: Array<{ path: string; bytes: number; blake3: string }> }) | null>(null);
  const [directAllRes, setDirectAllRes] = useState<DirectAllResult | null>(null);
  const [syncedFiles, setSyncedFiles] = useState<string[]>([]);
  const [selectedSynced, setSelectedSynced] = useState<string>('');
  const [syncedContent, setSyncedContent] = useState<{ path: string; content: string; bytes: number; blake3: string } | null>(null);

  // 2. Models & Providers & Antigravity Proxy + OmniRoute Frankenstein state
  const [modelTab, setModelTab] = useState<'omniroute' | 'antigravity' | 'providers' | 'models' | 'slots' | 'gemini'>('providers');
  const [probeAllBusy, setProbeAllBusy] = useState(false);
  const [probingProviderId, setProbingProviderId] = useState<string | null>(null);
  const autoProbedRef = React.useRef(false);
  const [modelMsg, setModelMsg] = useState<string | null>(null);
  const [modelErr, setModelErr] = useState<string | null>(null);
  const [omniRouteData, setOmniRouteData] = useState<{ omniRoute: OmniRoutePersistedState; candidates: OmniRouteCandidateScore[] } | null>(
    state.omniRoute ? { omniRoute: state.omniRoute, candidates: [] } : null,
  );
  const [orCombo, setOrCombo] = useState<string>(state.omniRoute?.config.defaultCombo ?? 'omniroute/auto');
  const [orStrategy, setOrStrategy] = useState<OmniRouteStrategy>(state.omniRoute?.config.strategy ?? 'auto');
  const [orExternalUrl, setOrExternalUrl] = useState<string>(state.omniRoute?.config.externalGatewayUrl ?? 'http://127.0.0.1:20128/v1');
  const [orRtkCompress, setOrRtkCompress] = useState<boolean>(state.omniRoute?.config.rtkPreCompress ?? true);
  const [orBusy, setOrBusy] = useState(false);
  const [orDaemonProbe, setOrDaemonProbe] = useState<{ ok: boolean; url: string; latencyMs: number; modelsCount: number; models: string[]; error?: string } | null>(null);
  const [orSimResult, setOrSimResult] = useState<{ plan: OmniRouteFrankensteinReport; svg: string } | null>(null);
  const [orFailoverTest, setOrFailoverTest] = useState<{
    ok: boolean;
    httpStatus: number;
    completion: {
      choices?: Array<{ message?: { content?: string } }>;
      omniroute?: {
        routeId?: string;
        providerName?: string;
        failoverTriggered?: boolean;
        rtkSavedPct?: number;
        stickyOutbound?: string;
        attempts?: Array<{ providerId: string; modelId: string; ok: boolean; statusCode?: number; latencyMs: number }>;
      };
    };
  } | null>(null);
  const [orSubPrompt, setOrSubPrompt] = useState('Спроектируй архитектуру распределённого консенсуса, проверь SQL-миграции и security audit');
  const [orSpendCap, setOrSpendCap] = useState<number>(2.5);
  const [orSubMode, setOrSubMode] = useState<'agent' | 'plan' | 'chat' | 'swarm'>('agent');
  const [orSubResult, setOrSubResult] = useState<{
    taskType: string;
    recommendedCombo: string;
    reason: string;
    estimatedCostUsd: number;
    capExceeded: boolean;
    selectedProviderId: string | null;
    selectedModelId: string | null;
  } | null>(null);
  const [orAnthropicResult, setOrAnthropicResult] = useState<{
    id?: string;
    model?: string;
    content?: Array<{ type?: string; text?: string }>;
    omniroute?: { taskType?: string; combo?: string; providerName?: string; latencyMs?: number };
    error?: { message?: string };
  } | null>(null);
  const [orBenchmarkResult, setOrBenchmarkResult] = useState<{
    generatedAt: string;
    privacyScope: string;
    promptChars: number;
    estimatedTokens: number;
    rtkSavedPct: number;
    recommendedCombo: string;
    recommendedReason: string;
    blake3: string;
    rows: Array<{
      comboAlias: string;
      strategy: string;
      eligibleCount: number;
      winnerProviderName: string | null;
      winnerModelId: string | null;
      winnerDisplayName: string | null;
      winnerIsLocal: boolean;
      winnerScore: number;
      costTier: number;
      ewmaLatencyMs: number;
      circuitStatus: string;
      rtkSavedPct: number;
      fallbackCount: number;
      blockedReason: string | null;
    }>;
  } | null>(null);
  const [agyPort, setAgyPort] = useState<number>(state.antigravityProxy?.port ?? 50999);
  const [agyEnabled, setAgyEnabled] = useState<boolean>(state.antigravityProxy?.enabled ?? true);
  const [agyDefaultModel, setAgyDefaultModel] = useState<string>(state.antigravityProxy?.defaultModelId ?? 'omni-claude-sonnet-4.6');
  const [agyTestResult, setAgyTestResult] = useState<AntigravityTestResult | null>(null);
  const [agyChatPrompt, setAgyChatPrompt] = useState('Ответь кратко: подтверди готовность маршрутизации через Antigravity Proxy');
  const [agyChatResult, setAgyChatResult] = useState<{ ok: boolean; httpStatus?: number; latencyMs: number; proxyUrl?: string; responsePreview?: string; error?: string } | null>(null);

  // New provider form
  const [showNewProvider, setShowNewProvider] = useState(false);
  const [provName, setProvName] = useState('');
  const [provFormat, setProvFormat] = useState<'openai_chat' | 'openai_responses' | 'anthropic_messages' | 'gemini_native' | 'ollama_chat'>('openai_chat');
  const [provBaseUrl, setProvBaseUrl] = useState('http://127.0.0.1:11434');
  const [provEnvKey, setProvEnvKey] = useState('CUSTOM_API_KEY');
  const [probeAutoImport, setProbeAutoImport] = useState(true);

  // New custom LLM model form
  const [showNewModel, setShowNewModel] = useState(false);
  const [mdlId, setMdlId] = useState('');
  const [mdlName, setMdlName] = useState('');
  const [mdlProvId, setMdlProvId] = useState(state.llmProviders[0]?.id ?? 'prov-ollama');
  const [mdlFamily, setMdlFamily] = useState<LlmModelEntry['family']>('qwen');
  const [mdlCtx, setMdlCtx] = useState(128000);
  const [mdlAlias, setMdlAlias] = useState('');
  const [mdlTargetMode, setMdlTargetMode] = useState<'all' | 'custom'>('all');
  const [mdlTargetCoders, setMdlTargetCoders] = useState<string[]>(['google_antigravity', 'claude_code', 'opencode']);
  const [applyCodersResult, setApplyCodersResult] = useState<{ appliedCoders: number; sampleFiles: Array<{ relPath: string; content: string }> } | null>(null);

  // 3. Switcher & VaultCore state
  const [switchMsg, setSwitchMsg] = useState<string | null>(null);
  const [switchErr, setSwitchErr] = useState<string | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [newProvider, setNewProvider] = useState('Claude Code');
  const [newLabel, setNewLabel] = useState('');
  const [newTier, setNewTier] = useState<'Tier0Local' | 'Tier1Fast' | 'Tier2Frontier'>('Tier2Frontier');
  const [newMode, setNewMode] = useState<RoadShieldMode>('sing-box (VLESS/Reality)');
  const [newEnvKey, setNewEnvKey] = useState('ANTHROPIC_API_KEY');
  const [editingSlotAccountId, setEditingSlotAccountId] = useState<string | null>(null);
  const [slotPrimary, setSlotPrimary] = useState('');
  const [slotHaiku, setSlotHaiku] = useState('');
  const [slotSonnet, setSlotSonnet] = useState('');
  const [slotOpus, setSlotOpus] = useState('');
  const [slotBaseUrl, setSlotBaseUrl] = useState('');
  const [hotApplyFiles, setHotApplyFiles] = useState<Array<{ coderId: string; relPath: string; bytes: number; purpose: string }>>([]);
  const [showVaultImport, setShowVaultImport] = useState(false);
  const [vaultImportJson, setVaultImportJson] = useState('');

  // 4. Bypass Frankenstein state
  const [bypassCfg, setBypassCfg] = useState<BypassFrankensteinConfig>(state.bypassConfig);
  const [splitDomainsText, setSplitDomainsText] = useState((state.bypassConfig?.splitDomains ?? []).join(', '));
  const [bypassResult, setBypassResult] = useState<BypassFrankensteinResult | null>(null);
  const [selectedBypassFile, setSelectedBypassFile] = useState<string>('');
  const [bypassProbe, setBypassProbe] = useState<BypassProbeResult | null>(null);
  const [bypassProbeLoading, setBypassProbeLoading] = useState(false);
  const [bypassAuditBusy, setBypassAuditBusy] = useState(false);
  const [bypassAuditRes, setBypassAuditRes] = useState<{
    accountId?: string;
    leakChecks?: Array<{ check: string; passed: boolean; detail: string }>;
    writtenFiles?: Array<{ relPath: string; bytes: number }>;
    hostBinaries?: Array<{ id: string; available: boolean; detail: string }>;
  } | null>(null);
  const [bypassProxyBusy, setBypassProxyBusy] = useState(false);
  const [bypassTestUrl, setBypassTestUrl] = useState('http://127.0.0.1:3000/api/health');
  const [bypassSelfTestRes, setBypassSelfTestRes] = useState<{
    ok: boolean;
    targetUrl?: string;
    mode?: string;
    matchedSplitRule?: string | null;
    proxyEndpoint?: string;
    latencyMs?: number;
    status?: number;
    viaBypassHeader?: string;
    bodyPreview?: string;
    error?: string;
  } | null>(null);

  // 5. Gemini Tier 1 state
  const [geminiPrompt, setGeminiPrompt] = useState('Составь краткий чек-лист проверки PrivacyGate и zeroize перед релизом OmniAgents v8.1.');
  const [geminiReply, setGeminiReply] = useState<string | null>(null);
  const [geminiErr, setGeminiErr] = useState<string | null>(null);
  const [geminiLoading, setGeminiLoading] = useState(false);

  const loadSyncedFiles = async () => {
    try {
      const res = await apiGet<{ files: string[] }>('/api/sync/files');
      setSyncedFiles(res.files);
      if (res.files.length > 0 && !selectedSynced) {
        const first = res.files[0];
        setSelectedSynced(first);
        try {
          const data = await apiGet<{ path: string; content: string; bytes: number; blake3: string }>(
            `/api/sync/file?path=${encodeURIComponent(first)}`,
          );
          setSyncedContent(data);
        } catch {
          // ignore preview error
        }
      }
    } catch {
      // ignore initial load error
    }
  };

  const loadOmniRouteStatus = async () => {
    try {
      const res = await apiGet<{ ok: boolean; omniRoute: OmniRoutePersistedState; candidates: OmniRouteCandidateScore[] }>('/api/omniroute/status');
      setOmniRouteData({ omniRoute: res.omniRoute, candidates: res.candidates });
      setOrCombo(res.omniRoute.config.defaultCombo);
      setOrStrategy(res.omniRoute.config.strategy);
      setOrExternalUrl(res.omniRoute.config.externalGatewayUrl);
      setOrRtkCompress(res.omniRoute.config.rtkPreCompress);
    } catch {
      // ignore initial load error
    }
  };

  const [canonicalText, setCanonicalText] = useState('');
  const [canonicalMeta, setCanonicalMeta] = useState<{ bytes: number; lines: number; blake3: string; updatedAt: string } | null>(null);
  const [canonicalOpen, setCanonicalOpen] = useState(false);
  const [canonicalSaving, setCanonicalSaving] = useState(false);
  const [canonicalNotice, setCanonicalNotice] = useState<string | null>(null);
  const [compileReceipts, setCompileReceipts] = useState<Record<string, { filesCount: number; totalBytes: number; tokenBudgetPct: number; blake3: string }>>({});

  const loadCanonicalAgents = async () => {
    try {
      const res = await apiGet<{ content: string; bytes: number; lines: number; blake3: string; updatedAt: string }>('/api/sync/canonical');
      setCanonicalText(res.content);
      setCanonicalMeta({ bytes: res.bytes, lines: res.lines, blake3: res.blake3, updatedAt: res.updatedAt });
    } catch {
      // ignore initial load error
    }
  };

  useEffect(() => {
    void loadSyncedFiles();
    void loadOmniRouteStatus();
    void loadCanonicalAgents();
  }, []);

  const handleProbeAllProviders = async (autoImportOverride = false, silent = false) => {
    if (probeAllBusy || state.llmProviders.length === 0) return;
    setProbeAllBusy(true);
    if (!silent) {
      setModelErr(null);
      setModelMsg(null);
    }
    try {
      const results = await Promise.allSettled(
        state.llmProviders.map((p) =>
          apiPost<{ ok: boolean; latencyMs: number; discoveredModels: Array<{ modelId: string }>; importedCount: number }>(
            '/api/models/provider/probe',
            { providerId: p.id, autoImport: autoImportOverride },
          ),
        ),
      );
      const okCount = results.filter((r) => r.status === 'fulfilled' && r.value.ok).length;
      const importedTotal = results.reduce(
        (acc, r) => acc + (r.status === 'fulfilled' ? r.value.importedCount : 0),
        0,
      );
      if (!silent) {
        setModelMsg(
          `Проверка провайдеров завершена: доступно ${okCount} из ${state.llmProviders.length}${importedTotal > 0 ? `, импортировано моделей: ${importedTotal}` : ''}.`,
        );
      }
      await onRefresh();
    } catch (err) {
      if (!silent) setModelErr((err as Error).message);
    } finally {
      setProbeAllBusy(false);
    }
  };

  useEffect(() => {
    if (autoProbedRef.current) return;
    if (syncTab === 'models' && state.llmProviders.some((p) => !p.lastTestStatus || p.lastTestStatus === 'untested')) {
      autoProbedRef.current = true;
      void handleProbeAllProviders(false, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncTab, state.llmProviders.length]);

  useEffect(() => {
    if (state.bypassConfig) {
      setBypassCfg(state.bypassConfig);
      setSplitDomainsText(state.bypassConfig.splitDomains.join(', '));
    }
  }, [state.bypassConfig]);

  const handleOmniRouteConfigAction = async (
    action?: 'reset_all' | 'reset_provider' | 'trip_provider' | 'probe_external',
    providerId?: string,
  ) => {
    setOrBusy(true);
    setModelErr(null);
    try {
      const res = await apiPost<{
        ok: boolean;
        omniRoute: OmniRoutePersistedState;
        candidates: OmniRouteCandidateScore[];
        probeResult?: { ok: boolean; url: string; latencyMs: number; modelsCount: number; models: string[]; error?: string } | null;
      }>('/api/omniroute/config', {
        defaultCombo: orCombo,
        strategy: orStrategy,
        externalGatewayUrl: orExternalUrl,
        rtkPreCompress: orRtkCompress,
        action,
        providerId,
      });
      setOmniRouteData({ omniRoute: res.omniRoute, candidates: res.candidates });
      if (res.probeResult) setOrDaemonProbe(res.probeResult);
      setModelMsg(
        action === 'probe_external'
          ? res.probeResult?.ok
            ? `Внешний демон OmniRoute :20128 онлайн (${res.probeResult.latencyMs} мс · моделей: ${res.probeResult.modelsCount}).`
            : `Демон OmniRoute (${res.probeResult?.url}): ${res.probeResult?.error || 'не запущен (активен встроенный шлюз)'}.`
          : action === 'reset_all'
            ? 'Все 429 Circuit Breaker состояния сброшены (CLOSED).'
            : action === 'trip_provider'
              ? `Circuit Breaker переведён в OPEN для ${providerId}.`
              : action === 'reset_provider'
                ? `Circuit Breaker сброшен для ${providerId}.`
                : `Конфигурация OmniRoute сохранена: ${orCombo} (${orStrategy}).`,
      );
      await onRefresh();
    } catch (err) {
      setModelErr((err as Error).message);
    } finally {
      setOrBusy(false);
    }
  };

  const handleSimulateOmniRoutePlan = async () => {
    setOrBusy(true);
    setModelErr(null);
    try {
      const res = await apiPost<{ ok: boolean; plan: OmniRouteFrankensteinReport; svg: string }>('/api/omniroute/simulate-route', {
        combo: orCombo,
        strategy: orStrategy,
        promptText: 'Проанализируй архитектуру и переключи провайдера при 429 с RTK-сжатием и RoadShield Sticky IP.',
      });
      setOrSimResult({ plan: res.plan, svg: res.svg });
      setModelMsg(
        `Франкенштейн-план собран: primary ${res.plan.primaryCandidate?.providerName ?? 'нет'} → ${res.plan.primaryCandidate?.modelId ?? '—'}, RTK -${res.plan.promptCompression.savedPct}%, Sticky ${res.plan.switchQuotaShield.stickyOutbound}.`,
      );
    } catch (err) {
      setModelErr((err as Error).message);
    } finally {
      setOrBusy(false);
    }
  };

  const handleTestOmniRoute429Failover = async () => {
    setOrBusy(true);
    setModelErr(null);
    try {
      const res = await apiPost<{
        ok: boolean;
        httpStatus: number;
        completion: NonNullable<typeof orFailoverTest>['completion'];
        omniRoute: OmniRoutePersistedState;
        candidates: OmniRouteCandidateScore[];
      }>('/api/omniroute/chat-test', {
        model: orCombo,
        prompt: 'Тест автоматического 429 Failover и RTK-сжатия в OmniRoute Шлюзе',
        dryRunOnly: true,
        simulateFirst429: true,
      });
      setOrFailoverTest({ ok: res.ok, httpStatus: res.httpStatus, completion: res.completion });
      setOmniRouteData({ omniRoute: res.omniRoute, candidates: res.candidates });
      setModelMsg(
        `Тест 429 Auto-Failover OK: переключено на ${res.completion.omniroute?.providerName ?? 'fallback'} за ${res.completion.omniroute?.attempts?.length ?? 0} попытки.`,
      );
      await onRefresh();
    } catch (err) {
      setModelErr((err as Error).message);
    } finally {
      setOrBusy(false);
    }
  };

  const handleOmniRouteSubRoute = async () => {
    setOrBusy(true);
    setModelErr(null);
    try {
      const res = await apiPost<{
        ok: boolean;
        resolution: {
          taskType: string;
          recommendedCombo: string;
          reason: string;
          estimatedCostUsd: number;
          capExceeded: boolean;
          selectedProviderId: string | null;
          selectedModelId: string | null;
        };
      }>('/api/omniroute/subroute', {
        prompt: orSubPrompt,
        executionMode: orSubMode,
        spendCapUsd: orSpendCap,
        sessionSpendUsd: 0.15,
      });
      setOrSubResult(res.resolution);
      setModelMsg(`Sub-Router классифицировал задачу как «${res.resolution.taskType}» → ${res.resolution.recommendedCombo}.`);
    } catch (err) {
      setModelErr((err as Error).message);
    } finally {
      setOrBusy(false);
    }
  };

  const handleOmniRouteAnthropicTest = async () => {
    setOrBusy(true);
    setModelErr(null);
    try {
      const res = await apiPost<{
        id?: string;
        model?: string;
        content?: Array<{ type?: string; text?: string }>;
        omniroute?: { taskType?: string; combo?: string; providerName?: string; latencyMs?: number };
        error?: { message?: string };
      }>('/api/omniroute/v1/messages', {
        model: orCombo,
        max_tokens: 256,
        dryRunOnly: true,
        spendCapUsd: orSpendCap,
        messages: [{ role: 'user', content: orSubPrompt }],
      });
      setOrAnthropicResult(res);
      setModelMsg(`Anthropic /api/omniroute/v1/messages OK · модель: ${res.model ?? orCombo}.`);
      await loadOmniRouteStatus();
    } catch (err) {
      setModelErr((err as Error).message);
    } finally {
      setOrBusy(false);
    }
  };

  const handleOmniRouteBenchmark = async () => {
    setOrBusy(true);
    setModelErr(null);
    try {
      const res = await apiPost<{
        ok: boolean;
        benchmark: NonNullable<typeof orBenchmarkResult>;
      }>('/api/omniroute/benchmark', {
        prompt: orSubPrompt,
      });
      setOrBenchmarkResult(res.benchmark);
      setModelMsg(`Arena Benchmark: сравнены ${res.benchmark.rows.length} комбо · лидер ${res.benchmark.recommendedCombo}.`);
    } catch (err) {
      setModelErr((err as Error).message);
    } finally {
      setOrBusy(false);
    }
  };

  const handleOpenSyncedFile = async (relPath: string) => {
    if (!relPath) return;
    setSelectedSynced(relPath);
    const data = await apiGet<{ path: string; content: string; bytes: number; blake3: string }>(
      `/api/sync/file?path=${encodeURIComponent(relPath)}`,
    );
    setSyncedContent(data);
  };

  const [compileAllBusy, setCompileAllBusy] = useState(false);

  const handleCompile = async (overrideCoderId?: string) => {
    const targetId = overrideCoderId ?? selectedCoder;
    if (overrideCoderId) setSelectedCoder(overrideCoderId);
    const res = await apiPost<CompiledCoderOutput & { writtenFiles?: Array<{ path: string; bytes: number; blake3: string }> }>('/api/sync/compile', {
      coderId: targetId,
      simulateOversize,
    });
    setCompiled(res);
    await loadSyncedFiles();
    if (res.writtenFiles && res.writtenFiles.length > 0) {
      await handleOpenSyncedFile(res.writtenFiles[0].path);
    }
  };

  const handleCompileAllPlatforms = async () => {
    setCompileAllBusy(true);
    setCanonicalNotice(null);
    try {
      const res = await apiPost<{
        ok: boolean;
        canonicalBlake3: string;
        canonicalBytes: number;
        totalFiles: number;
        totalBytes: number;
        receipts: Array<{ coderId: string; name: string; filesCount: number; totalBytes: number; tokenBudgetPct: number; blake3: string; firstFile: string }>;
        lastCompiled?: CompiledCoderOutput;
        files: string[];
      }>('/api/sync/compile-all', { simulateOversize });
      const map: Record<string, { filesCount: number; totalBytes: number; tokenBudgetPct: number; blake3: string }> = {};
      for (const r of res.receipts) {
        map[r.coderId] = {
          filesCount: r.filesCount,
          totalBytes: r.totalBytes,
          tokenBudgetPct: r.tokenBudgetPct,
          blake3: r.blake3,
        };
      }
      setCompileReceipts(map);
      if (res.lastCompiled) setCompiled(res.lastCompiled);
      setSyncedFiles(res.files);
      setCanonicalNotice(
        `Собраны все ${res.receipts.length} кодеров: ${res.totalFiles} файлов (${res.totalBytes} Б) из AGENTS.core.md [${res.canonicalBlake3.slice(0, 10)}]`,
      );
      if (res.files.length > 0) {
        await handleOpenSyncedFile(res.files[0]);
      }
    } finally {
      setCompileAllBusy(false);
    }
  };

  const handleSaveCanonical = async (recompileAllAfter: boolean) => {
    setCanonicalSaving(true);
    setCanonicalNotice(null);
    try {
      const res = await apiPost<{
        ok: boolean;
        content: string;
        bytes: number;
        lines: number;
        blake3: string;
        backupPath: string;
        redactedChanged: boolean;
        updatedAt: string;
      }>('/api/sync/canonical', { content: canonicalText });
      setCanonicalText(res.content);
      setCanonicalMeta({ bytes: res.bytes, lines: res.lines, blake3: res.blake3, updatedAt: res.updatedAt });
      setCanonicalNotice(
        `Сохранено canonical/AGENTS.core.md (${res.bytes} Б · ${res.blake3.slice(0, 10)}) · CAS бэкап: ${res.backupPath}${res.redactedChanged ? ' · секреты замаскированы' : ''}`,
      );
      if (recompileAllAfter) {
        await handleCompileAllPlatforms();
      }
    } finally {
      setCanonicalSaving(false);
    }
  };

  const handleInjectAllToCoder = async () => {
    const res = await apiPost<DirectAllResult>('/api/direct/inject', {
      targetMode: 'coder',
      targetCoder: selectedCoder,
      selectionMode: 'all',
      applyToWorkspace: false,
      includeCustomModels: true,
    });
    setDirectAllRes(res);
  };

  // --- Antigravity Add-Model Proxy & Models/Providers Handlers ---
  const handleSaveAntigravityProxy = async (e: React.FormEvent) => {
    e.preventDefault();
    setModelErr(null);
    setModelMsg(null);
    try {
      const res = await apiPost<{
        running: boolean;
        error?: string;
        artifacts: { scriptPath: string; catalogPath: string; catalogHash: string };
      }>('/api/antigravity-proxy/config', {
        enabled: agyEnabled,
        port: agyPort,
        defaultModelId: agyDefaultModel,
      });
      setModelMsg(
        res.running
          ? `Antigravity CLOUD_CODE_URL Proxy запущен на http://127.0.0.1:${agyPort}. Каталог: ${res.artifacts.catalogPath} (#${res.artifacts.catalogHash}).`
          : `Antigravity Proxy остановлен${res.error ? `: ${res.error}` : '.'}`,
      );
      await onRefresh();
    } catch (err) {
      setModelErr((err as Error).message);
    }
  };

  const handleTestAntigravityProxy = async () => {
    setModelErr(null);
    try {
      const res = await apiPost<AntigravityTestResult>('/api/antigravity-proxy/test-translate', {
        model: agyDefaultModel,
        prompt: 'Verify OmniAgents Rust zeroize module',
      });
      setAgyTestResult(res);
      setModelMsg(
        `Antigravity Proxy тест: ${res.liveFetchOk ? `живой fetchAvailableModels OK (${res.liveModelsCount} моделей)` : 'локальная трансляция проверена'} -> ${res.translatedEndpoint}.`,
      );
    } catch (err) {
      setModelErr((err as Error).message);
    }
  };

  const handleChatTestAntigravityProxy = async () => {
    setModelErr(null);
    setAgyChatResult(null);
    try {
      const res = await apiPost<{ ok: boolean; httpStatus?: number; latencyMs: number; proxyUrl?: string; responsePreview?: string; error?: string }>(
        '/api/antigravity-proxy/chat-test',
        { model: agyDefaultModel, prompt: agyChatPrompt },
      );
      setAgyChatResult(res);
      await onRefresh();
    } catch (err) {
      setModelErr((err as Error).message);
    }
  };

  const handleAddProvider = async (e: React.FormEvent) => {
    e.preventDefault();
    setModelErr(null);
    try {
      const res = await apiPost<{ provider: { id: string; name: string } }>('/api/models/provider', {
        name: provName,
        format: provFormat,
        baseUrl: provBaseUrl,
        envKey: provEnvKey,
      });
      setProvName('');
      setShowNewProvider(false);
      setModelMsg(`Провайдер "${res.provider.name}" сохранён и добавлен в Antigravity Proxy и конфиги 9 кодеров.`);
      await onRefresh();
    } catch (err) {
      setModelErr((err as Error).message);
    }
  };

  const handleProbeProvider = async (providerId: string) => {
    setModelErr(null);
    setModelMsg(null);
    setProbingProviderId(providerId);
    try {
      const res = await apiPost<{
        ok: boolean;
        latencyMs: number;
        discoveredModels: Array<{ modelId: string }>;
        importedCount: number;
        error?: string;
      }>('/api/models/provider/probe', {
        providerId,
        autoImport: probeAutoImport,
      });
      setModelMsg(
        res.ok
          ? `Probe OK (${res.latencyMs} мс): найдено ${res.discoveredModels.length} моделей, импортировано новых: ${res.importedCount}.`
          : `Probe ответ (${res.latencyMs} мс): ${res.error || 'провайдер недоступен с хоста (проверьте ключ/сервис)'}.`,
      );
      await onRefresh();
    } catch (err) {
      setModelErr((err as Error).message);
    } finally {
      setProbingProviderId(null);
    }
  };

  const handleAddModel = async (e: React.FormEvent) => {
    e.preventDefault();
    setModelErr(null);
    try {
      const res = await apiPost<{ model: LlmModelEntry }>('/api/models/entry', {
        action: 'upsert',
        modelId: mdlId,
        displayName: mdlName || mdlId,
        providerId: mdlProvId,
        family: mdlFamily,
        contextWindow: mdlCtx,
        antigravityAlias: mdlAlias || undefined,
        targetCoders: mdlTargetMode === 'all' ? ['all'] : mdlTargetCoders,
      });
      setMdlId('');
      setMdlName('');
      setMdlAlias('');
      setShowNewModel(false);
      setModelMsg(`Модель "${res.model.displayName}" (${res.model.modelId}) добавлена для ${mdlTargetMode === 'all' ? 'всех 9 кодеров' : `${mdlTargetCoders.length} кодеров`} и в CLOUD_CODE_URL.`);
      await onRefresh();
    } catch (err) {
      setModelErr((err as Error).message);
    }
  };

  const handleToggleOrDeleteModel = async (id: string, action: 'toggle' | 'delete') => {
    setModelErr(null);
    await apiPost('/api/models/entry', { action, id });
    await onRefresh();
  };

  const handleUpdateSlot = async (
    coderId: string,
    patch: { primaryModelId?: string; reasoningModelId?: string; fastModelId?: string; localFallbackModelId?: string },
  ) => {
    setModelErr(null);
    await apiPost('/api/models/slot', { coderId, ...patch });
    setModelMsg(`Слоты моделей для ${coderId} обновлены.`);
    await onRefresh();
  };

  const handleApplyModelsAllCoders = async (coderId = 'all') => {
    setModelErr(null);
    const res = await apiPost<{
      appliedCoders: number;
      results: Array<{ coderId: string; files: Array<{ relPath: string; content: string }> }>;
    }>('/api/models/apply-coders', { coderId });
    setApplyCodersResult({
      appliedCoders: res.appliedCoders,
      sampleFiles: res.results.flatMap((r) => r.files.map((f) => ({ relPath: `${r.coderId}: ${f.relPath}`, content: f.content }))).slice(0, 6),
    });
    setModelMsg(`Модели и провайдеры записаны на диск для ${res.appliedCoders} кодеров (.omni/directed/coders/*/ + Antigravity CLOUD_CODE_URL).`);
  };

  // --- Account Switcher Handlers ---
  const handleStrategyChange = async (switchStrategy: string) => {
    setSwitchErr(null);
    await apiPost('/api/settings', { switchStrategy });
    setSwitchMsg(`Стратегия OmniSwitch изменена на: ${switchStrategy}.`);
    await onRefresh();
  };

  const handleDispatchStrategy = async () => {
    setSwitchErr(null);
    const res = await apiPost<{ ok: boolean; reason: string }>('/api/switch/dispatch');
    setSwitchMsg(res.reason);
    await onRefresh();
  };

  const handleActivateAccount = async (accountId: string) => {
    setSwitchErr(null);
    const res = await apiPost<{ message: string }>('/api/switch/activate', { accountId });
    setSwitchMsg(res.message);
    await onRefresh();
  };

  const handleHotApplyAccount = async (accountId: string) => {
    setSwitchErr(null);
    const res = await apiPost<{ account: SwitchAccount; writtenFiles: Array<{ coderId: string; relPath: string; bytes: number; purpose: string }> }>('/api/switch/hot-apply', { accountId });
    setHotApplyFiles(res.writtenFiles);
    setSwitchMsg(`Hot-Apply (cc-switch parity): профиль "${res.account.label}" активирован и прописан сразу в ${res.writtenFiles.length} кодера (Claude Code, Codex, Antigravity, OpenCode).`);
    await onRefresh();
  };

  const openSlotEditor = (acc: SwitchAccount) => {
    if (editingSlotAccountId === acc.id) {
      setEditingSlotAccountId(null);
      return;
    }
    setEditingSlotAccountId(acc.id);
    setSlotPrimary(acc.primaryModel || '');
    setSlotHaiku(acc.haikuModel || '');
    setSlotSonnet(acc.sonnetModel || '');
    setSlotOpus(acc.opusModel || '');
    setSlotBaseUrl(acc.baseUrlOverride || '');
  };

  const handleSaveAccountSlots = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSlotAccountId) return;
    await apiPost('/api/switch/account-slots', {
      accountId: editingSlotAccountId,
      primaryModel: slotPrimary,
      haikuModel: slotHaiku,
      sonnetModel: slotSonnet,
      opusModel: slotOpus,
      baseUrlOverride: slotBaseUrl,
    });
    setEditingSlotAccountId(null);
    setSwitchMsg('Модельные слоты и Base URL override профиля сохранены.');
    await onRefresh();
  };

  const handleVaultUnsealCheck = async (accountId: string) => {
    setSwitchErr(null);
    try {
      const res = await apiPost<{ verified: boolean; alg: string; verifiedMasked: string }>('/api/switch/vault-unseal', { accountId });
      setSwitchMsg(`VaultCore E2EE проверка (${res.alg}): расшифровка подтверждена — ${res.verifiedMasked}.`);
    } catch (err) {
      setSwitchErr((err as Error).message);
    }
  };

  const handleVaultExport = async () => {
    const data = await apiGet<Record<string, unknown>>('/api/switch/vault-export');
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `omni-vaultcore-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setSwitchMsg('Зашифрованный бандл VaultCore E2EE выгружен (без открытых секретов).');
  };

  const handleVaultImport = async (e: React.FormEvent) => {
    e.preventDefault();
    setSwitchErr(null);
    try {
      const parsed = JSON.parse(vaultImportJson) as Record<string, unknown>;
      const res = await apiPost<{ importedAccounts: number }>('/api/switch/vault-import', parsed);
      setVaultImportJson('');
      setShowVaultImport(false);
      setSwitchMsg(`Импортировано профилей из VaultCore бандла: ${res.importedAccounts}.`);
      await onRefresh();
    } catch (err) {
      setSwitchErr(`Ошибка импорта Vault JSON: ${(err as Error).message}`);
    }
  };

  const handleRecover429 = async (accountId: string) => {
    setSwitchErr(null);
    const res = await apiPost<{ message: string }>('/api/switch/recover', { accountId });
    setSwitchMsg(res.message);
    await onRefresh();
  };

  const handleFailover429 = async (accountId: string) => {
    setSwitchErr(null);
    const res = await apiPost<{ message: string }>('/api/switch/failover-429', { accountId });
    setSwitchMsg(res.message);
    await onRefresh();
  };

  const handleRoadShieldChange = async (accountId: string, roadShieldMode: string) => {
    setSwitchErr(null);
    await apiPost('/api/switch/roadshield', { accountId, roadShieldMode });
    setSwitchMsg(`Маршрут RoadShield обновлён: ${roadShieldMode} — Sticky IP закреплён, конфиги .omni/network/ пересобраны.`);
    await onRefresh();
  };

  const handleAddAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setSwitchErr(null);
    try {
      const res = await apiPost<{
        account: { label: string; stickyIp: string };
        vaultSealed: { alg: string; keyId: string; maskedPreview: string };
      }>('/api/switch/add-account', {
        provider: newProvider,
        label: newLabel,
        tier: newTier,
        roadShieldMode: newMode,
        envKey: newEnvKey,
      });
      setNewLabel('');
      setShowAddForm(false);
      setSwitchMsg(
        `Профиль "${res.account.label}" зашифрован (${res.vaultSealed.alg}, превью ${res.vaultSealed.maskedPreview}, keyId ${res.vaultSealed.keyId}) и привязан к ${res.account.stickyIp}.`,
      );
      await onRefresh();
    } catch (err) {
      setSwitchErr((err as Error).message);
    }
  };

  // --- Bypass Frankenstein Handlers ---
  const applyBypassPreset = (preset: BypassFrankensteinConfig['preset']) => {
    if (preset === 'ai_apis_split') {
      setBypassCfg((c) => ({ ...c, preset, enableSingbox: true, enableZapret: true, enableByedpi: false, enableAmneziaWg: false, blockQuicUdp443: true }));
    } else if (preset === 'stealth_awg_zapret') {
      setBypassCfg((c) => ({ ...c, preset, enableSingbox: true, enableZapret: true, enableByedpi: true, enableAmneziaWg: true, blockQuicUdp443: true }));
    } else if (preset === 'novpn_dpi_dual') {
      setBypassCfg((c) => ({ ...c, preset, enableSingbox: false, enableZapret: true, enableByedpi: true, enableAmneziaWg: false, blockQuicUdp443: true }));
    } else {
      setBypassCfg((c) => ({ ...c, preset, enableSingbox: true, enableZapret: false, enableByedpi: false, enableAmneziaWg: false, blockQuicUdp443: true }));
    }
  };

  const handleCompileBypassFrankenstein = async () => {
    setSwitchErr(null);
    const payloadConfig: BypassFrankensteinConfig = {
      ...bypassCfg,
      splitDomains: splitDomainsText.split(/[\s,]+/).map((s) => s.trim()).filter(Boolean),
    };
    try {
      const res = await apiPost<BypassFrankensteinResult>('/api/switch/bypass-frankenstein', {
        config: payloadConfig,
      });
      setBypassResult(res);
      if (res.bundle.files.length > 0) {
        setSelectedBypassFile(res.bundle.files[0].relPath);
      }
      setSwitchMsg(
        `Байпас Франкенштейн собран (${res.bundle.activeLayers.join(' + ')}), записано ${res.writtenFiles.length} файлов в .omni/network/, аудит утечек: ${res.bundle.leakChecks.filter((c) => c.passed).length}/${res.bundle.leakChecks.length} PASS.`,
      );
      await onRefresh();
    } catch (err) {
      setSwitchErr((err as Error).message);
    }
  };

  const handleProbeBypassLive = async () => {
    setBypassProbeLoading(true);
    setSwitchErr(null);
    try {
      const domains = splitDomainsText.split(/[\s,]+/).map((s) => s.trim()).filter(Boolean).slice(0, 5);
      const res = await apiPost<BypassProbeResult>('/api/switch/bypass-probe', {
        targets: domains,
        dohServer: bypassCfg.dohServer,
      });
      setBypassProbe(res);
    } catch (err) {
      setSwitchErr((err as Error).message);
    } finally {
      setBypassProbeLoading(false);
    }
  };

  const handleDownloadBypassFile = (relPath: string, content: string) => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = relPath.split('/').pop() || 'roadshield.conf';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleToggleBypassProxy = async () => {
    setBypassProxyBusy(true);
    setSwitchErr(null);
    try {
      const running = Boolean(state.bypassProxyStatus?.running);
      const res = await apiPost<{ ok: boolean; status: { running: boolean; port: number } }>('/api/switch/bypass-proxy/toggle', {
        action: running ? 'stop' : 'start',
        port: bypassCfg.httpProxyPort,
      });
      setSwitchMsg(
        res.status.running
          ? `Локальный Split-Tunnel HTTP/CONNECT прокси запущен на 127.0.0.1:${res.status.port}.`
          : 'Локальный Split-Tunnel HTTP/CONNECT прокси остановлен.',
      );
      await onRefresh();
    } catch (err) {
      setSwitchErr((err as Error).message);
    } finally {
      setBypassProxyBusy(false);
    }
  };

  const handleSelfTestBypassProxy = async (overrideUrl?: string) => {
    setBypassProxyBusy(true);
    setSwitchErr(null);
    const chosenUrl = (overrideUrl ?? bypassTestUrl).trim();
    try {
      const res = await apiPost<NonNullable<typeof bypassSelfTestRes>>(
        '/api/switch/bypass-proxy/self-test',
        { targetUrl: chosenUrl },
      );
      setBypassSelfTestRes(res);
      await onRefresh();
    } catch (err) {
      setSwitchErr((err as Error).message);
    } finally {
      setBypassProxyBusy(false);
    }
  };

  const handleRunBypassAudit = async () => {
    setBypassAuditBusy(true);
    setSwitchErr(null);
    try {
      const res = await apiPost<NonNullable<typeof bypassAuditRes>>('/api/switch/bypass-audit', {});
      setBypassAuditRes(res);
      setSwitchMsg(`Аудит утечек завершён: проверок ${(res.leakChecks ?? []).length}, файлов записано ${(res.writtenFiles ?? []).length}.`);
    } catch (err) {
      setSwitchErr((err as Error).message);
    } finally {
      setBypassAuditBusy(false);
    }
  };

  const handleGeminiRun = async (e: React.FormEvent) => {
    e.preventDefault();
    setGeminiErr(null);
    setGeminiReply(null);
    setGeminiLoading(true);
    try {
      const res = await apiPost<{ model: string; outputText: string; blake3: string }>('/api/coders/gemini-run', {
        prompt: geminiPrompt,
      });
      setGeminiReply(`[${res.model} · BLAKE3 ${res.blake3.slice(0, 12)}]\n\n${res.outputText}`);
    } catch (err) {
      setGeminiErr((err as Error).message);
    } finally {
      setGeminiLoading(false);
    }
  };

  const activeBypassFileObj =
    bypassResult?.bundle.files.find((f) => f.relPath === selectedBypassFile) ?? bypassResult?.bundle.files[0] ?? null;

  return (
    <div className="space-y-5">
      {/* Unified Sync, Models, Vault & Network Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
        <div role="tablist" aria-label="Разделы синхронизации и моделей" className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['models', `Модели & Шлюзы (${state.llmModels.length})`],
              ['omnisync', `OmniSync (9 кодеров)`],
              ['accounts', `Аккаунты & Vault (${state.accounts.length})`],
              ['network', 'Байпас & Сеть'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              role="tab"
              aria-selected={syncTab === id}
              type="button"
              onClick={() => setSyncTab(id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                syncTab === id
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
          Privacy: {state.privacyScope} · Strategy: {state.switchStrategy}
        </div>
      </div>

      {/* 1. OmniSync 9-Coder Compiler */}
      {syncTab === 'omnisync' && (
      <section className="p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Компилятор качества OmniSync (все 9 платформ из единого AGENTS.core.md)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Авторазбиение &gt;24 КБ для Antigravity, TOML для Codex, санитизация схем Gemini CLI, живой Node stdio MCP мост и модели кодеров
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
              <input
                type="checkbox"
                checked={simulateOversize}
                onChange={(e) => setSimulateOversize(e.target.checked)}
                className="rounded border-slate-300 dark:border-slate-700"
              />
              Тест &gt;24 КБ split
            </label>
            <select
              aria-label="Выбор кодера для компиляции OmniSync"
              value={selectedCoder}
              onChange={(e) => setSelectedCoder(e.target.value)}
              className="px-3 py-1.5 text-xs rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
            >
              {state.coderPlatforms.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => void handleCompile()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
            >
              <Cpu className="w-3.5 h-3.5" />
              Скомпилировать конфиг
            </button>
            <button
              type="button"
              disabled={compileAllBusy}
              onClick={() => void handleCompileAllPlatforms()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-emerald-400/70 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <Layers className="w-3.5 h-3.5" />
              {compileAllBusy ? 'Сборка 9/9…' : 'Собрать все 9'}
            </button>
            <button
              type="button"
              onClick={handleInjectAllToCoder}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md border border-blue-300 dark:border-blue-800 text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950 whitespace-nowrap shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              Направить ВСЕ навыки + MCP + модели
            </button>
          </div>
        </div>

        <ExplainDisclosure
          compact
          what="Компилирует единый источник инструкций (AGENTS.core.md), 50+ навыков SKILL.md, MCP-инструменты и кастомные LLM-модели в нативные конфиги каждого ИИ-кодера."
          why="Каждый кодер имеет жёсткие лимиты приёмки: Codex требует TOML, Antigravity падает при >24 КБ в одном файле и >128 навыках, а Gemini CLI отклоняет схемы с $ref/oneOf/additionalProperties."
          how="Использует реальный stdio сервер scripts/omni-mcp-stdio.mjs, проверяет 6 правил приёмки и записывает файлы в .omni/synced/ и .omni/directed/."
        />

        {/* Live canonical/AGENTS.core.md Source Editor */}
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] overflow-hidden">
          <div className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <FileCode2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">canonical/AGENTS.core.md</span>
              {canonicalMeta && (
                <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {canonicalMeta.bytes} Б · {canonicalMeta.lines} стр. · BLAKE3 {canonicalMeta.blake3.slice(0, 10)}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setCanonicalOpen((v) => !v)}
                className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 font-medium"
              >
                {canonicalOpen ? 'Скрыть редактор' : 'Редактировать источник'}
              </button>
              {canonicalOpen && (
                <>
                  <button
                    type="button"
                    disabled={canonicalSaving}
                    onClick={() => void loadCanonicalAgents()}
                    className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                  >
                    Сбросить с диска
                  </button>
                  <button
                    type="button"
                    disabled={canonicalSaving || compileAllBusy}
                    onClick={() => void handleSaveCanonical(false)}
                    className="px-2.5 py-1 rounded bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-medium disabled:opacity-60"
                  >
                    Сохранить
                  </button>
                  <button
                    type="button"
                    disabled={canonicalSaving || compileAllBusy}
                    onClick={() => void handleSaveCanonical(true)}
                    className="px-2.5 py-1 rounded bg-blue-600 text-white hover:bg-blue-700 font-medium disabled:opacity-60"
                  >
                    Сохранить и собрать 9
                  </button>
                </>
              )}
            </div>
          </div>
          {canonicalNotice && (
            <div role="status" className="px-3.5 py-2 border-t border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-[11px] font-mono text-emerald-800 dark:text-emerald-300">
              {canonicalNotice}
            </div>
          )}
          {canonicalOpen && (
            <div className="p-3 border-t border-slate-200 dark:border-slate-800">
              <textarea
                aria-label="Редактор канонического файла AGENTS.core.md"
                rows={10}
                value={canonicalText}
                onChange={(e) => setCanonicalText(e.target.value)}
                className="w-full p-3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] font-mono text-[11px] text-slate-900 dark:text-slate-100 leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          )}
        </div>

        {/* 9-Platform Matrix Grid */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              Матрица целевых платформ ({state.coderPlatforms.length} кодеров из единого AGENTS.core.md)
            </span>
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
              Навыков в каталоге: {state.skills.length} · MCP-серверов: {state.mcpServers.length}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {state.coderPlatforms.map((cp) => {
              const isSelected = selectedCoder === cp.id;
              const compiledForThis = compiled?.coderId === cp.id;
              const receipt = compileReceipts[cp.id];
              const matchingSyncedCount = syncedFiles.filter((f) => f.includes(cp.id)).length;
              return (
                <div
                  key={cp.id}
                  onClick={() => setSelectedCoder(cp.id)}
                  className={`cursor-pointer p-3 rounded-lg border transition-colors space-y-2 ${
                    isSelected
                      ? 'bg-blue-50/50 dark:bg-blue-950/20 border-blue-400 dark:border-blue-700'
                      : 'bg-slate-50 dark:bg-[#0B0F17] border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {cp.name}
                      </div>
                      <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate">
                        {cp.connectionMode} · {cp.tier}
                      </div>
                    </div>
                    <span className={`shrink-0 px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold ${
                      receipt || compiledForThis || matchingSyncedCount > 0
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                        : 'bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                    }`}>
                      {receipt
                        ? `OK · ${receipt.totalBytes} Б`
                        : compiledForThis
                          ? 'OK'
                          : matchingSyncedCount > 0
                            ? `${matchingSyncedCount} файл.`
                            : 'ожидает'}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-400 line-clamp-2 leading-snug">
                    {cp.adaptationSummary}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {cp.configFiles.slice(0, 2).map((cf) => (
                      <span
                        key={cf}
                        className="px-1.5 py-0.5 rounded bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 font-mono text-[10px] text-slate-600 dark:text-slate-300 truncate max-w-full"
                      >
                        {cf}
                      </span>
                    ))}
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200/70 dark:border-slate-800/70 text-[10px] font-mono">
                    <span className="text-slate-500 tabular-nums">
                      {cp.maxRuleBytes ? `Лимит ${Math.round(cp.maxRuleBytes / 1024)} КБ` : 'Без лимита КБ'}
                      {cp.maxSkills ? ` · ≤${cp.maxSkills} SKILL` : ''}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleCompile(cp.id);
                      }}
                      className="px-2 py-0.5 rounded bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-medium hover:opacity-90 whitespace-nowrap"
                    >
                      Собрать →
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {directAllRes && (
          <div className="p-3.5 rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className={`inline-flex items-center gap-1.5 font-semibold ${directAllRes.accepted ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-500'}`}>
                {directAllRes.accepted ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
                Приёмка {directAllRes.targetCoder}: {directAllRes.accepted ? 'PASSED' : 'FAIL'} ({directAllRes.selectionSummary.skillsCount} SKILL · {directAllRes.selectionSummary.mcpServersCount} MCP · {directAllRes.selectionSummary.pluginsCount} плагинов)
              </span>
              <span className="font-mono text-emerald-700 dark:text-emerald-400">
                Stdio MCP Probe: {directAllRes.stdioProbe.ok ? `OK (${directAllRes.stdioProbe.toolsCount} tools · ${directAllRes.stdioProbe.elapsedMs} мс)` : directAllRes.stdioProbe.error}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 font-mono text-[11px]">
              {directAllRes.acceptanceChecks.map((chk) => (
                <div key={chk.rule} className="flex items-center justify-between px-2.5 py-1 rounded bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
                  <span className="truncate text-slate-700 dark:text-slate-300">{chk.rule}</span>
                  <span className={chk.passed ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-red-500 font-semibold'}>
                    {chk.passed ? 'PASS' : 'FAIL'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {compiled && (
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2 text-xs">
            <div className="flex flex-wrap justify-between">
              <span className="font-semibold">Скомпилировано для {compiled.coderId}: {compiled.files.length} файлов</span>
              <span className="font-mono text-emerald-600 dark:text-emerald-400">Token Budget: {compiled.tokenBudgetPct}%</span>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {compiled.files.map((f) => (
                <div key={f.path} className="rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] p-3">
                  <div className="flex justify-between font-mono text-slate-500 mb-1">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">{f.path}</span>
                    <span>{f.bytes} Б</span>
                  </div>
                  <pre className="font-mono text-slate-700 dark:text-slate-300 overflow-x-auto max-h-36 whitespace-pre-wrap">{f.content.slice(0, 600)}</pre>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Always-visible .omni/synced/ disk explorer */}
        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
              <FileCode2 className="w-3.5 h-3.5 text-blue-600" />
              Файлы на диске (.omni/synced/):{' '}
              <span className="font-mono text-blue-600 dark:text-blue-400 tabular-nums">{syncedFiles.length}</span>
            </span>
            <button
              type="button"
              onClick={() => void loadSyncedFiles()}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <RefreshCw className="w-3 h-3" />
              Обновить список
            </button>
          </div>
          {syncedFiles.length > 0 ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
              <div className="lg:col-span-5 max-h-48 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17]">
                {syncedFiles.map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => void handleOpenSyncedFile(f)}
                    className={`w-full text-left px-3 py-1.5 font-mono text-[11px] truncate transition-colors ${
                      selectedSynced === f
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
              <div className="lg:col-span-7 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] p-3 flex flex-col">
                {syncedContent ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 mb-1.5 border-b border-slate-200 dark:border-slate-800 font-mono text-[11px]">
                      <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">{syncedContent.path}</span>
                      <span className="text-slate-500 shrink-0">{syncedContent.bytes} Б · {syncedContent.blake3.slice(0, 12)}</span>
                    </div>
                    <pre className="font-mono text-[11px] text-slate-700 dark:text-slate-300 overflow-auto max-h-40 whitespace-pre-wrap">
                      {syncedContent.content}
                    </pre>
                  </>
                ) : (
                  <div className="m-auto text-center text-slate-500 py-6">
                    Выберите любой сгенерированный файл слева для просмотра содержимого и BLAKE3-хэша.
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="p-4 rounded border border-dashed border-slate-300 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3 bg-slate-50/60 dark:bg-[#0B0F17]/60">
              <div className="text-slate-600 dark:text-slate-400">
                Каталог <span className="font-mono">.omni/synced/</span> пока пуст. Нажмите «Собрать все 9» или кнопку «Собрать →» на любой карточке выше.
              </div>
              <button
                type="button"
                disabled={compileAllBusy}
                onClick={() => void handleCompileAllPlatforms()}
                className="px-3 py-1.5 rounded bg-blue-600 text-white font-medium hover:bg-blue-700 whitespace-nowrap disabled:opacity-60"
              >
                {compileAllBusy ? 'Сборка…' : 'Сгенерировать для всех 9 кодеров'}
              </button>
            </div>
          )}
        </div>
      </section>
      )}

      {/* 2. Models & Providers Gateway (ALL 9 Coders) + antigravity-add-model */}
      {syncTab === 'models' && (
      <section className="p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Server className="w-4 h-4 text-blue-600 shrink-0" />
              Шлюз моделей и провайдеров (9 кодеров)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Перехватчик CLOUD_CODE_URL :{state.antigravityProxy?.port ?? 50999} ({state.antigravityProxyRunning ? 'активен' : 'остановлен'}) · живая проверка провайдеров · 429 Failover роутер
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={probeAllBusy}
              onClick={() => void handleProbeAllProviders(probeAutoImport, false)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${probeAllBusy ? 'animate-spin' : ''}`} />
              {probeAllBusy ? 'Проверка…' : 'Проверить все провайдеры'}
            </button>
            <button
              type="button"
              onClick={() => handleApplyModelsAllCoders('all')}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
            >
              <Layers className="w-3.5 h-3.5" />
              Применить в 9 кодеров
            </button>
          </div>
        </div>

        {/* Subtabs */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1 p-1 bg-slate-100 dark:bg-[#0B0F17] rounded-md text-xs">
            {[
              { id: 'providers', label: `Провайдеры (${state.llmProviders.length})` },
              { id: 'models', label: `Модели (${state.llmModels.length})` },
              { id: 'slots', label: 'Матрица 9 кодеров' },
              { id: 'antigravity', label: 'Antigravity Proxy' },
              { id: 'omniroute', label: 'Роутер 429 & Combo' },
              { id: 'gemini', label: 'AI Studio Tier 1' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setModelTab(t.id as typeof modelTab)}
                className={`px-3 py-1.5 rounded font-medium transition-colors whitespace-nowrap shrink-0 ${
                  modelTab === t.id
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <ExplainDisclosure
            compact
            title="Как устроен шлюз моделей?"
            what="Поднимает локальный перехватчик 127.0.0.1:50999 (CLOUD_CODE_URL), тестирует OpenAI/Ollama/Anthropic/Gemini провайдеры и синхронизирует слоты моделей во все 9 кодеров."
            why="Позволяет переключать модели между облаком и локальными движками без переписывания конфигов каждого инструмента."
          />
        </div>

        {modelMsg && (
          <div role="status" className="px-3.5 py-2.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-900 dark:text-emerald-200">
            {modelMsg}
          </div>
        )}
        {modelErr && (
          <div role="alert" className="px-3.5 py-2.5 rounded-md bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-200">
            {modelErr}
          </div>
        )}

        {modelTab === 'omniroute' && (
          <div className="space-y-4">
            <ExplainDisclosure
              compact
              title="Встроенный роутер (429 Failover + RTK + PrivacyGate + Sticky IP)"
              what="Внутренний OpenAI-совместимый шлюз (/api/omniroute/v1): виртуальные комбо (auto, coding-best, cost-saver, latency-fast, local-first), RTK-сжатие промпта и Circuit Breaker 429 без внешних донорских демонов."
              why="Автоматически переключает кодеры (Claude Code, Codex, OpenCode, Cursor, Antigravity) на резервного провайдера при 429/таймауте, изолируя облако в Airgap и сохраняя Sticky IP."
            />

            <div className="p-4 rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 grid grid-cols-1 md:grid-cols-12 gap-3 text-xs items-end">
              <div className="md:col-span-3">
                <label className="block text-[11px] text-slate-500 mb-1">Виртуальное комбо по умолчанию</label>
                <select
                  aria-label="Виртуальное комбо OmniRoute"
                  value={orCombo}
                  onChange={(e) => setOrCombo(e.target.value)}
                  className="w-full px-2.5 py-1.5 font-mono rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700"
                >
                  {(omniRouteData?.omniRoute.combos ?? state.omniRoute?.combos ?? []).map((c) => (
                    <option key={c.id} value={c.alias}>
                      {c.alias} ({c.strategy})
                    </option>
                  ))}
                  {!omniRouteData?.omniRoute.combos?.length && !state.omniRoute?.combos?.length && (
                    <option value="omniroute/auto">omniroute/auto</option>
                  )}
                </select>
              </div>
              <div className="md:col-span-2">
                <label className="block text-[11px] text-slate-500 mb-1">Стратегия</label>
                <select
                  aria-label="Стратегия OmniRoute"
                  value={orStrategy}
                  onChange={(e) => setOrStrategy(e.target.value as OmniRouteStrategy)}
                  className="w-full px-2.5 py-1.5 font-mono rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700"
                >
                  <option value="auto">auto</option>
                  <option value="balanced">balanced</option>
                  <option value="cost_first">cost_first</option>
                  <option value="latency_first">latency_first</option>
                  <option value="local_first">local_first</option>
                </select>
              </div>
              <div className="md:col-span-4 flex items-center text-[11px] font-mono text-slate-500">
                Встроенный режим · внешние демоны не требуются
              </div>
              <div className="md:col-span-3 flex items-center">
                <label className="inline-flex items-center gap-2 font-medium text-slate-800 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={orRtkCompress}
                    onChange={(e) => setOrRtkCompress(e.target.checked)}
                    className="rounded"
                  />
                  RTK Pre-Compress
                </label>
              </div>
              <div className="md:col-span-12 flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  disabled={orBusy}
                  onClick={() => void handleOmniRouteConfigAction()}
                  className="px-3 py-1.5 rounded bg-blue-600 hover:bg-blue-700 text-white font-medium disabled:opacity-50 whitespace-nowrap"
                >
                  Сохранить конфиг
                </button>
                <button
                  type="button"
                  disabled={orBusy}
                  onClick={() => void handleTestOmniRoute429Failover()}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-medium disabled:opacity-50 whitespace-nowrap"
                >
                  <Zap className="w-3.5 h-3.5" />
                  Тест 429 Auto-Failover
                </button>
                <button
                  type="button"
                  disabled={orBusy}
                  onClick={() => void handleSimulateOmniRoutePlan()}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-indigo-400/60 bg-indigo-50/70 dark:bg-indigo-950/30 text-indigo-700 dark:text-indigo-200 font-medium whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5" />
                  Симулировать Франкенштейн-план
                </button>
                <button
                  type="button"
                  disabled={orBusy}
                  onClick={() => void handleOmniRouteConfigAction('reset_all')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-amber-500 whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Сбросить Breaker'ы
                </button>
              </div>
            </div>

            <div className="p-3 rounded bg-slate-950 text-emerald-300 font-mono text-xs flex flex-wrap items-center justify-between gap-2">
              <div className="truncate">
                OPENAI_BASE_URL=http://127.0.0.1:3000/api/omniroute/v1 · Встроенный балансировщик (без внешнего донора)
              </div>
            </div>

            {orFailoverTest && (
              <div className="p-3.5 rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-emerald-500/40 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 font-mono">
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                    {orFailoverTest.completion.omniroute?.failoverTriggered
                      ? `429 FAILOVER SUCCESS → ${orFailoverTest.completion.omniroute.providerName}`
                      : `ROUTE OK → ${orFailoverTest.completion.omniroute?.providerName ?? 'embedded'}`}
                  </span>
                  <span className="text-slate-500 tabular-nums">
                    RTK -{orFailoverTest.completion.omniroute?.rtkSavedPct ?? 0}% · Sticky {orFailoverTest.completion.omniroute?.stickyOutbound ?? '—'}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 font-mono text-[11px]">
                  {(orFailoverTest.completion.omniroute?.attempts ?? []).map((att, idx) => (
                    <div
                      key={`${att.providerId}-${idx}`}
                      className={`px-2.5 py-1.5 rounded border flex items-center justify-between gap-2 ${
                        att.ok
                          ? 'border-emerald-400/50 bg-emerald-50/40 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
                          : 'border-amber-400/50 bg-amber-50/40 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      <span className="truncate">
                        #{idx + 1} {att.providerId} ({att.modelId})
                      </span>
                      <span className="shrink-0 tabular-nums">
                        {att.ok ? `OK 200 · ${att.latencyMs}мс` : `FAIL ${att.statusCode ?? 429}`}
                      </span>
                    </div>
                  ))}
                </div>
                {orFailoverTest.completion.choices?.[0]?.message?.content && (
                  <div className="text-[11px] font-mono text-slate-700 dark:text-slate-300">
                    {orFailoverTest.completion.choices[0].message.content}
                  </div>
                )}
              </div>
            )}

            {orSimResult && (
              <div className="p-3.5 rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-indigo-400/40 grid grid-cols-1 lg:grid-cols-12 gap-3 text-xs">
                <div className="lg:col-span-6 space-y-1.5 font-mono">
                  <div className="font-semibold text-indigo-700 dark:text-indigo-300">
                    Франкенштейн-маршрут: {orSimResult.plan.requestedCombo} ({orSimResult.plan.effectiveStrategy})
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-300">
                    Primary: {orSimResult.plan.primaryCandidate ? `${orSimResult.plan.primaryCandidate.providerName} → ${orSimResult.plan.primaryCandidate.modelId} (score ${orSimResult.plan.primaryCandidate.score})` : 'нет доступных'}
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-300">
                    OmniSwitch Quota: {orSimResult.plan.switchQuotaShield.activeAccountLabel} ({orSimResult.plan.switchQuotaShield.quota5hPct}%) · Outbound: {orSimResult.plan.switchQuotaShield.stickyOutbound}
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-300">
                    RTK сжатие: {orSimResult.plan.promptCompression.originalChars} → {orSimResult.plan.promptCompression.compressedChars} симв. (-{orSimResult.plan.promptCompression.savedPct}%)
                  </div>
                  <div className="text-[10px] text-slate-400">
                    BLAKE3: {orSimResult.plan.blake3.slice(0, 20)}…
                  </div>
                </div>
                <div className="lg:col-span-6 rounded border border-slate-200 dark:border-slate-800 bg-white p-2 flex items-center justify-center min-h-[140px]">
                  {orSimResult.svg ? (
                    <img
                      src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(orSimResult.svg)}`}
                      alt="D2 граф маршрута OmniRoute Франкенштейн"
                      className="max-h-48 w-auto"
                    />
                  ) : (
                    <pre className="text-[10px] font-mono text-slate-700 whitespace-pre-wrap">{orSimResult.plan.d2GraphSource}</pre>
                  )}
                </div>
              </div>
            )}

            {/* Stateful Circuit Breaker & Candidate Scoring Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="py-2 pr-3 font-medium">Провайдер / Модель</th>
                    <th className="py-2 px-3 font-medium">Circuit Breaker</th>
                    <th className="py-2 px-3 font-medium text-right">Score</th>
                    <th className="py-2 px-3 font-medium text-right">Запросов / 429</th>
                    <th className="py-2 px-3 font-medium text-right">EWMA</th>
                    <th className="py-2 pl-3 font-medium text-right">Управление</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {(Array.isArray(omniRouteData?.candidates) ? omniRouteData.candidates : []).slice(0, 8).map((c) => {
                    const br = omniRouteData?.omniRoute.breakers[c.providerId];
                    const statusText = (br?.status ?? c.circuitStatus).toUpperCase();
                    const isOpen = statusText === 'OPEN';
                    const isHalf = statusText === 'HALF_OPEN';
                    return (
                      <tr key={`${c.providerId}-${c.modelId}`} className="hover:bg-slate-50 dark:hover:bg-slate-900/40">
                        <td className="py-2 pr-3">
                          <div className="font-medium text-slate-900 dark:text-slate-100">{c.providerName}</div>
                          <div className="font-mono text-[10px] text-slate-500">
                            {c.modelId} · {c.eligible ? c.scoreBreakdown : c.exclusionReason || 'недоступен'}
                          </div>
                        </td>
                        <td className="py-2 px-3 font-mono">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] ${
                              isOpen
                                ? 'border-red-400/60 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300'
                                : isHalf
                                  ? 'border-amber-400/60 bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300'
                                  : 'border-emerald-400/60 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
                            }`}
                          >
                            {isOpen ? <AlertTriangle className="w-3 h-3" /> : <CheckCircle2 className="w-3 h-3" />}
                            {statusText}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">
                          {c.eligible ? c.score : 'блок'}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">
                          {br?.totalRequests ?? 0} / {br?.rateLimit429Count ?? 0}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">
                          {Math.round(br?.ewmaLatencyMs ?? c.ewmaLatencyMs)} мс
                        </td>
                        <td className="py-2 pl-3 text-right space-x-1 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => void handleOmniRouteConfigAction('trip_provider', c.providerId)}
                            className="px-2 py-0.5 rounded border border-amber-400/60 text-amber-700 dark:text-amber-300 text-[10px]"
                          >
                            Trip 429
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleOmniRouteConfigAction('reset_provider', c.providerId)}
                            className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-[10px]"
                          >
                            Reset
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Task Sub-Router · Anthropic /v1/messages · Multi-Combo Arena Benchmark */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
              <div className="lg:col-span-5 p-3.5 rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="font-semibold text-slate-900 dark:text-slate-100">
                    Task Sub-Router & Anthropic /v1/messages
                  </h4>
                  <span className="font-mono text-[10px] text-slate-500">Claude Code proxy</span>
                </div>
                <textarea
                  rows={2}
                  value={orSubPrompt}
                  onChange={(e) => setOrSubPrompt(e.target.value)}
                  aria-label="Промпт для классификации Sub-Router и бенчмарка комбо"
                  className="w-full px-2.5 py-1.5 text-xs rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                />
                <div className="grid grid-cols-2 gap-2">
                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-500">Режим агента</span>
                    <select
                      value={orSubMode}
                      onChange={(e) => setOrSubMode(e.target.value as 'agent' | 'plan' | 'chat' | 'swarm')}
                      className="w-full px-2 py-1 text-xs font-mono rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700"
                    >
                      <option value="agent">agent</option>
                      <option value="plan">plan</option>
                      <option value="chat">chat</option>
                      <option value="swarm">swarm</option>
                    </select>
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-500">Лимит бюджета ($)</span>
                    <input
                      type="number"
                      step="0.25"
                      min="0"
                      value={orSpendCap}
                      onChange={(e) => setOrSpendCap(Math.max(0, Number(e.target.value)))}
                      className="w-full px-2 py-1 text-xs font-mono rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700"
                    />
                  </label>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    disabled={orBusy}
                    onClick={() => void handleOmniRouteSubRoute()}
                    className="px-2.5 py-1.5 rounded bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-medium disabled:opacity-50"
                  >
                    Классифицировать (Sub-Router)
                  </button>
                  <button
                    type="button"
                    disabled={orBusy}
                    onClick={() => void handleOmniRouteAnthropicTest()}
                    className="px-2.5 py-1.5 rounded border border-indigo-400/60 bg-indigo-50/70 dark:bg-indigo-950/30 text-indigo-700 dark:text-indigo-300 text-[11px] font-medium disabled:opacity-50"
                  >
                    Тест Anthropic /v1/messages
                  </button>
                </div>

                {orSubResult && (
                  <div className="p-2.5 rounded bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-1 font-mono text-[11px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-blue-600 dark:text-blue-400">
                        Тип: {orSubResult.taskType} → {orSubResult.recommendedCombo}
                      </span>
                      <span className={orSubResult.capExceeded ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}>
                        {orSubResult.capExceeded ? 'CAP → local' : 'в бюджете'}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-600 dark:text-slate-400">
                      Модель: {orSubResult.selectedModelId ?? '—'} · Причина: {orSubResult.reason}
                    </div>
                  </div>
                )}

                {orAnthropicResult && (
                  <pre className="p-2 rounded bg-slate-950 text-emerald-300 border border-slate-800 text-[10px] font-mono max-h-28 overflow-auto whitespace-pre-wrap">
                    {JSON.stringify(
                      {
                        id: orAnthropicResult.id,
                        model: orAnthropicResult.model,
                        omniroute: orAnthropicResult.omniroute,
                        preview: orAnthropicResult.content?.[0]?.text?.slice(0, 180) ?? orAnthropicResult.error?.message,
                      },
                      null,
                      2,
                    )}
                  </pre>
                )}
              </div>

              <div className="lg:col-span-7 p-3.5 rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="font-semibold text-slate-900 dark:text-slate-100">
                      Arena Benchmark: сравнение всех комбо OmniRoute
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Параллельная оценка auto, coding-best, cost-saver, latency-fast и local-first по текущим ENV, квотам и Breaker.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={orBusy}
                    onClick={() => void handleOmniRouteBenchmark()}
                    className="px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-medium disabled:opacity-50 whitespace-nowrap"
                  >
                    Сравнить все комбо (Benchmark)
                  </button>
                </div>

                {orBenchmarkResult ? (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-500/40 font-mono text-[11px]">
                      <span className="font-semibold text-emerald-800 dark:text-emerald-300">
                        Рекомендуемое комбо: {orBenchmarkResult.recommendedCombo}
                      </span>
                      <span className="text-[10px] text-slate-600 dark:text-slate-300">
                        {orBenchmarkResult.recommendedReason} · RTK -{orBenchmarkResult.rtkSavedPct}% · #{orBenchmarkResult.blake3.slice(0, 8)}
                      </span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-[11px]">
                        <thead>
                          <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                            <th className="py-1.5 pr-2 font-medium">Комбо</th>
                            <th className="py-1.5 px-2 font-medium">Победитель</th>
                            <th className="py-1.5 px-2 font-medium text-right">Score</th>
                            <th className="py-1.5 px-2 font-medium text-right">EWMA</th>
                            <th className="py-1.5 pl-2 font-medium text-right">Резерв</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono">
                          {orBenchmarkResult.rows.map((row) => {
                            const isRec = row.comboAlias === orBenchmarkResult.recommendedCombo;
                            return (
                              <tr key={row.comboAlias} className={isRec ? 'bg-emerald-50/40 dark:bg-emerald-950/20' : ''}>
                                <td className="py-1.5 pr-2 font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap">
                                  {row.comboAlias}
                                </td>
                                <td className="py-1.5 px-2 text-slate-700 dark:text-slate-300">
                                  {row.winnerModelId ? (
                                    <span>
                                      {row.winnerModelId}{' '}
                                      <span className="text-[10px] text-slate-500">({row.winnerProviderName})</span>
                                    </span>
                                  ) : (
                                    <span className="text-amber-600 dark:text-amber-400">{row.blockedReason}</span>
                                  )}
                                </td>
                                <td className="py-1.5 px-2 text-right tabular-nums whitespace-nowrap">
                                  {row.winnerModelId ? row.winnerScore : 'блок'}
                                </td>
                                <td className="py-1.5 px-2 text-right tabular-nums whitespace-nowrap">
                                  {row.winnerModelId ? `${Math.round(row.ewmaLatencyMs)} мс` : 'n/a'}
                                </td>
                                <td className="py-1.5 pl-2 text-right tabular-nums whitespace-nowrap">
                                  +{row.fallbackCount}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : (
                  <div className="p-3 rounded border border-dashed border-slate-300 dark:border-slate-700 text-[11px] text-slate-500 dark:text-slate-400">
                    Нажмите «Сравнить все комбо (Benchmark)», чтобы увидеть победителя, скоринг, задержку EWMA и глубину фолбэк-цепочки для каждого виртуального комбо OmniRoute.
                  </div>
                )}
              </div>
            </div>

            {(omniRouteData?.omniRoute.recentLogs?.length ?? 0) > 0 && (
              <div className="p-3 rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-1.5 text-[11px] font-mono">
                <div className="font-semibold text-slate-700 dark:text-slate-300">
                  Последние маршруты шлюза ({omniRouteData?.omniRoute.recentLogs.length})
                </div>
                {(omniRouteData?.omniRoute.recentLogs ?? []).slice(0, 4).map((log) => (
                  <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 text-slate-600 dark:text-slate-400 border-t border-slate-200/70 dark:border-slate-800/70 pt-1">
                    <span className="truncate">
                      {log.requestedModel} → {log.selectedProviderId}/{log.selectedModelId} ({log.strategy})
                    </span>
                    <span className="shrink-0 tabular-nums">
                      {log.failoverTriggered ? '429 failover · ' : ''}RTK -{log.rtkSavedPct}% · {log.latencyMs} мс
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {modelTab === 'antigravity' && (
          <div className="space-y-4">
            <form onSubmit={handleSaveAntigravityProxy} className="p-4 rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 grid grid-cols-1 md:grid-cols-12 gap-3 text-xs items-end">
              <div className="md:col-span-2">
                <label className="inline-flex items-center gap-2 font-medium text-slate-800 dark:text-slate-200">
                  <input type="checkbox" checked={agyEnabled} onChange={(e) => setAgyEnabled(e.target.checked)} className="rounded" />
                  Proxy включён
                </label>
              </div>
              <div className="md:col-span-2">
                <label className="block text-[11px] text-slate-500 mb-1">Порт 127.0.0.1</label>
                <input
                  type="number"
                  value={agyPort}
                  onChange={(e) => setAgyPort(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 font-mono rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700"
                />
              </div>
              <div className="md:col-span-4">
                <label className="block text-[11px] text-slate-500 mb-1">Модель по умолчанию в Antigravity</label>
                <select
                  value={agyDefaultModel}
                  onChange={(e) => setAgyDefaultModel(e.target.value)}
                  className="w-full px-2.5 py-1.5 font-mono rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700"
                >
                  {state.llmModels.filter((m) => m.enabled).map((m) => (
                    <option key={m.id} value={m.antigravityAlias || m.modelId}>
                      {m.antigravityAlias || m.modelId} → {m.modelId}
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-4 flex flex-wrap gap-2">
                <button type="submit" className="px-3 py-1.5 rounded bg-blue-600 text-white font-medium hover:bg-blue-700 whitespace-nowrap">
                  Сохранить и перезапустить Proxy
                </button>
                <button
                  type="button"
                  onClick={handleTestAntigravityProxy}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <Activity className="w-3.5 h-3.5" />
                  Тест fetchAvailableModels
                </button>
              </div>
            </form>

            <div className="p-3 rounded bg-slate-950 text-emerald-300 font-mono text-xs space-y-1">
              <div className="text-slate-400"># Запуск Google Antigravity с кастомными моделями (Windows PowerShell / Linux Bash):</div>
              <div>CLOUD_CODE_URL=http://127.0.0.1:{agyPort} antigravity .</div>
              <div className="text-slate-400"># Автономный прокси-скрипт: node scripts/antigravity-add-model-proxy.mjs | Запросов обработано: {state.antigravityProxy?.requestsServed ?? 0}</div>
            </div>

            <div className="p-3.5 rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
              <div className="font-semibold text-slate-800 dark:text-slate-200">
                Живой тест POST /v1internal:generateContent через 127.0.0.1:{agyPort}
              </div>
              <div className="flex flex-wrap gap-2">
                <input
                  aria-label="Промпт для теста Antigravity Proxy"
                  type="text"
                  value={agyChatPrompt}
                  onChange={(e) => setAgyChatPrompt(e.target.value)}
                  className="flex-1 min-w-[220px] px-2.5 py-1.5 rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700"
                />
                <button
                  type="button"
                  onClick={handleChatTestAntigravityProxy}
                  className="px-3 py-1.5 rounded bg-emerald-600 text-white font-medium hover:bg-emerald-700 whitespace-nowrap"
                >
                  Тест generateContent (live)
                </button>
              </div>
              {agyChatResult && (
                <pre className="p-2.5 rounded bg-slate-950 text-emerald-300 font-mono text-[11px] overflow-x-auto max-h-36 whitespace-pre-wrap">
{`HTTP ${agyChatResult.httpStatus ?? 0} · ${agyChatResult.latencyMs} мс · ${agyChatResult.proxyUrl ?? ''}
${agyChatResult.responsePreview || agyChatResult.error || ''}`}
                </pre>
              )}
            </div>

            {agyTestResult && (
              <div className="p-3.5 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                <div className="flex flex-wrap justify-between font-mono">
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                    {agyTestResult.liveFetchOk ? `HTTP 200 OK · Моделей в каталоге: ${agyTestResult.liveModelsCount}` : 'Локальная трансляция проверена'}
                  </span>
                  <span className="text-slate-500">Upstream: {agyTestResult.translatedEndpoint}</span>
                </div>
                <pre className="p-2.5 rounded bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 font-mono overflow-x-auto max-h-48 whitespace-pre-wrap">
                  {agyTestResult.liveResponsePreview || JSON.stringify(agyTestResult.translatedPayload, null, 2)}
                </pre>
              </div>
            )}
          </div>
        )}

        {modelTab === 'providers' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  API-ключи провайдеров подставляются безопасно на сервере из ENV (<span className="text-slate-700 dark:text-slate-200">envKey</span>)
                </span>
                <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
                  <input type="checkbox" checked={probeAutoImport} onChange={(e) => setProbeAutoImport(e.target.checked)} className="rounded" />
                  Автоимпорт найденных моделей
                </label>
              </div>
              <button
                type="button"
                onClick={() => setShowNewProvider((v) => !v)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Plus className="w-3.5 h-3.5" />
                Добавить провайдера
              </button>
            </div>

            {showNewProvider && (
              <form onSubmit={handleAddProvider} className="p-3.5 rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 grid grid-cols-1 md:grid-cols-12 gap-2.5 text-xs items-end">
                <div className="md:col-span-3">
                  <label className="block text-[11px] text-slate-500 mb-1">Название провайдера</label>
                  <input type="text" value={provName} onChange={(e) => setProvName(e.target.value)} placeholder="My vLLM / Groq" className="w-full px-2.5 py-1.5 rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700" />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-[11px] text-slate-500 mb-1">Формат API</label>
                  <select value={provFormat} onChange={(e) => setProvFormat(e.target.value as typeof provFormat)} className="w-full px-2.5 py-1.5 rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700">
                    <option value="openai_chat">OpenAI Chat</option>
                    <option value="openai_responses">OpenAI Responses</option>
                    <option value="anthropic_messages">Anthropic</option>
                    <option value="gemini_native">Gemini Native</option>
                    <option value="ollama_chat">Ollama</option>
                  </select>
                </div>
                <div className="md:col-span-4">
                  <label className="block text-[11px] text-slate-500 mb-1">Base URL</label>
                  <input type="text" value={provBaseUrl} onChange={(e) => setProvBaseUrl(e.target.value)} className="w-full px-2.5 py-1.5 font-mono rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700" />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-[11px] text-slate-500 mb-1">ENV ключ</label>
                  <input type="text" value={provEnvKey} onChange={(e) => setProvEnvKey(e.target.value)} className="w-full px-2.5 py-1.5 font-mono rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700" />
                </div>
                <div className="md:col-span-1">
                  <button type="submit" className="w-full px-2.5 py-1.5 rounded bg-blue-600 text-white font-medium hover:bg-blue-700">OK</button>
                </div>
              </form>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2 pr-3 font-medium">Провайдер</th>
                    <th className="py-2 px-3 font-medium">Формат · ENV</th>
                    <th className="py-2 px-3 font-medium">Base URL</th>
                    <th className="py-2 px-3 font-medium">Статус Probe</th>
                    <th className="py-2 pl-3 font-medium text-right">Действие</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {state.llmProviders.map((p) => {
                    const modelsCount = state.llmModels.filter((m) => m.providerId === p.id && m.enabled).length;
                    const latencyMs = p.lastTestLatencyMs ?? 0;
                    const latencyBarPct = latencyMs > 0 ? Math.min(100, Math.max(8, Math.round((latencyMs / 800) * 100))) : 0;
                    const isProbingThis = probingProviderId === p.id;
                    return (
                    <tr key={p.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40">
                      <td className="py-2.5 pr-3">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">{p.name}</div>
                        <div className="text-[11px] text-slate-500">
                          {p.isLocal ? 'Локальный контур (Airgap)' : 'Облачный API'} · {modelsCount} активн. модел.
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-600 dark:text-slate-400">
                        {p.format} · {p.envKey}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-700 dark:text-slate-300">{p.baseUrl}</td>
                      <td className="py-2.5 px-3 font-mono tabular-nums">
                        {p.lastTestStatus === 'ok' ? (
                          <div className="space-y-1">
                            <span className="text-emerald-600 dark:text-emerald-400">{p.lastTestDetail} ({latencyMs} мс)</span>
                            <div className="w-24 h-1 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                              <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${latencyBarPct}%` }} />
                            </div>
                          </div>
                        ) : p.lastTestStatus === 'error' ? (
                          <span className="text-amber-600 dark:text-amber-400">{p.lastTestDetail}</span>
                        ) : (
                          <span className="text-slate-400">{probeAllBusy ? 'проверка…' : 'ожидает проверки'}</span>
                        )}
                      </td>
                      <td className="py-2.5 pl-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          disabled={isProbingThis || probeAllBusy}
                          onClick={() => void handleProbeProvider(p.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60"
                        >
                          <Activity className={`w-3 h-3 ${isProbingThis ? 'animate-spin' : ''}`} />
                          {isProbingThis ? 'Тест…' : 'Тест + Каталог'}
                        </button>
                      </td>
                    </tr>
                  );})}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {modelTab === 'models' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-500">Добавляйте любые кастомные LLM модели для отдельных кодеров или сразу всех 9 платформ</span>
              <button
                type="button"
                onClick={() => setShowNewModel((v) => !v)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-medium"
              >
                <Plus className="w-3.5 h-3.5" />
                Добавить кастомную LLM модель
              </button>
            </div>

            {showNewModel && (
              <form onSubmit={handleAddModel} className="p-4 rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-3 text-xs">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
                  <div className="md:col-span-3">
                    <label className="block text-[11px] text-slate-500 mb-1">Model ID</label>
                    <input type="text" value={mdlId} onChange={(e) => setMdlId(e.target.value)} placeholder="qwen3-coder:14b" className="w-full px-2.5 py-1.5 font-mono rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700" />
                  </div>
                  <div className="md:col-span-3">
                    <label className="block text-[11px] text-slate-500 mb-1">Отображаемое имя</label>
                    <input type="text" value={mdlName} onChange={(e) => setMdlName(e.target.value)} placeholder="Qwen3 Coder 14B Custom" className="w-full px-2.5 py-1.5 rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700" />
                  </div>
                  <div className="md:col-span-3">
                    <label className="block text-[11px] text-slate-500 mb-1">Провайдер</label>
                    <select value={mdlProvId} onChange={(e) => setMdlProvId(e.target.value)} className="w-full px-2.5 py-1.5 rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700">
                      {state.llmProviders.map((p) => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="md:col-span-3">
                    <label className="block text-[11px] text-slate-500 mb-1">Antigravity Alias</label>
                    <input type="text" value={mdlAlias} onChange={(e) => setMdlAlias(e.target.value)} placeholder="omni-qwen3-coder" className="w-full px-2.5 py-1.5 font-mono rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700" />
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
                  <div className="md:col-span-2">
                    <label className="block text-[11px] text-slate-500 mb-1">Семейство</label>
                    <select value={mdlFamily} onChange={(e) => setMdlFamily(e.target.value as LlmModelEntry['family'])} className="w-full px-2.5 py-1.5 rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700">
                      {['qwen', 'claude', 'openai', 'gemini', 'deepseek', 'gemma', 'llama', 'custom'].map((fam) => (
                        <option key={fam} value={fam}>{fam}</option>
                      ))}
                    </select>
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-[11px] text-slate-500 mb-1">Context Window</label>
                    <input type="number" value={mdlCtx} onChange={(e) => setMdlCtx(Number(e.target.value))} className="w-full px-2.5 py-1.5 font-mono rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700" />
                  </div>
                  <div className="md:col-span-6 flex flex-wrap items-center gap-2 pt-3">
                    <label className="inline-flex items-center gap-1.5">
                      <input type="radio" checked={mdlTargetMode === 'all'} onChange={() => setMdlTargetMode('all')} />
                      Все 9 кодеров
                    </label>
                    <label className="inline-flex items-center gap-1.5">
                      <input type="radio" checked={mdlTargetMode === 'custom'} onChange={() => setMdlTargetMode('custom')} />
                      Выборочно:
                    </label>
                    {mdlTargetMode === 'custom' &&
                      state.coderPlatforms.map((cp) => (
                        <label key={cp.id} className="inline-flex items-center gap-1 text-[11px]">
                          <input
                            type="checkbox"
                            checked={mdlTargetCoders.includes(cp.id)}
                            onChange={() =>
                              setMdlTargetCoders((prev) => (prev.includes(cp.id) ? prev.filter((x) => x !== cp.id) : [...prev, cp.id]))
                            }
                          />
                          {cp.id}
                        </label>
                      ))}
                  </div>
                  <div className="md:col-span-2 flex justify-end pt-3">
                    <button type="submit" className="w-full px-3 py-1.5 rounded bg-blue-600 text-white font-medium hover:bg-blue-700">
                      Сохранить модель
                    </button>
                  </div>
                </div>
              </form>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2 pr-3 font-medium">Модель / Alias</th>
                    <th className="py-2 px-3 font-medium">Провайдер</th>
                    <th className="py-2 px-3 font-medium">Кодеры</th>
                    <th className="py-2 px-3 font-medium text-right">Контекст</th>
                    <th className="py-2 pl-3 font-medium text-right">Управление</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {state.llmModels.map((m) => (
                    <tr key={m.id} className={!m.enabled ? 'opacity-50' : ''}>
                      <td className="py-2 pr-3">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">{m.displayName}</div>
                        <div className="font-mono text-[11px] text-slate-500">{m.modelId} · AGY: {m.antigravityAlias || m.modelId}</div>
                      </td>
                      <td className="py-2 px-3 font-mono text-slate-600 dark:text-slate-400">{m.providerId}</td>
                      <td className="py-2 px-3 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                        {m.targetCoders.includes('all') ? 'Все 9 кодеров' : m.targetCoders.join(', ')}
                      </td>
                      <td className="py-2 px-3 font-mono tabular-nums text-right">{Math.round(m.contextWindow / 1000)}K</td>
                      <td className="py-2 pl-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleToggleOrDeleteModel(m.id, 'toggle')}
                            className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700"
                          >
                            {m.enabled ? 'Выкл' : 'Вкл'}
                          </button>
                          <button
                            type="button"
                            aria-label={`Удалить ${m.modelId}`}
                            onClick={() => handleToggleOrDeleteModel(m.id, 'delete')}
                            className="p-1 rounded border border-red-300 dark:border-red-900 text-red-600 dark:text-red-400"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {modelTab === 'slots' && (
          <div className="space-y-4">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2 pr-3 font-medium">Кодер (9 платформ)</th>
                    <th className="py-2 px-2 font-medium">Primary модель</th>
                    <th className="py-2 px-2 font-medium">Reasoning</th>
                    <th className="py-2 px-2 font-medium">Fast / Small</th>
                    <th className="py-2 px-2 font-medium">Local Tier 0 Fallback</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {state.coderSlots.map((slot) => (
                    <tr key={slot.coderId}>
                      <td className="py-2 pr-3 font-semibold whitespace-nowrap text-slate-900 dark:text-slate-100">{slot.coderName}</td>
                      {(['primaryModelId', 'reasoningModelId', 'fastModelId', 'localFallbackModelId'] as const).map((field) => (
                        <td key={field} className="py-2 px-2">
                          <select
                            aria-label={`${slot.coderId}-${field}`}
                            value={slot[field]}
                            onChange={(e) => handleUpdateSlot(slot.coderId, { [field]: e.target.value })}
                            className="w-full px-2 py-1 font-mono text-[11px] rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700"
                          >
                            {state.llmModels.map((m) => (
                              <option key={m.id} value={m.modelId}>{m.displayName}</option>
                            ))}
                          </select>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {applyCodersResult && (
              <div className="p-3 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                <div className="font-semibold text-emerald-700 dark:text-emerald-400">
                  Применено для {applyCodersResult.appliedCoders} кодеров — примеры сгенерированных конфигов:
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-2">
                  {applyCodersResult.sampleFiles.map((sf) => (
                    <div key={sf.relPath} className="p-2.5 rounded bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
                      <div className="font-mono font-semibold text-slate-800 dark:text-slate-200 mb-1">{sf.relPath}</div>
                      <pre className="font-mono text-[11px] text-slate-600 dark:text-slate-400 overflow-x-auto max-h-32 whitespace-pre-wrap">{sf.content.slice(0, 420)}</pre>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
        {modelTab === 'gemini' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Шлюз AI Studio (Tier 1 через серверный API)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Уважает PrivacyGate ({state.privacyScope}): в режиме AIRGAPPED_LOCAL_ONLY вызов автоматически блокируется с PrivacyViolation.
                </p>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-mono text-slate-500">
                <Network className="w-3.5 h-3.5" />
                {state.geminiAvailable ? 'Серверный ключ подключён' : 'Ключ не задан (офлайн)'}
              </span>
            </div>

            <form onSubmit={handleGeminiRun} className="flex flex-col sm:flex-row gap-2">
              <input
                aria-label="Запрос к Google AI Studio Tier 1"
                type="text"
                value={geminiPrompt}
                onChange={(e) => setGeminiPrompt(e.target.value)}
                className="flex-1 px-3 py-2 text-sm rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700"
              />
              <button
                type="submit"
                disabled={geminiLoading}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <Send className="w-4 h-4" />
                {geminiLoading ? 'Выполнение...' : 'Отправить в Tier 1'}
              </button>
            </form>

            {geminiErr && (
              <div role="alert" className="p-3 rounded bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-200">
                {geminiErr}
              </div>
            )}
            {geminiReply && (
              <pre className="p-3 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 text-xs font-mono whitespace-pre-wrap">
                {geminiReply}
              </pre>
            )}
          </div>
        )}
      </section>
      )}

      {/* 3. Account Switcher (cc-switch + VaultCore E2EE + Hot-Apply) */}
      {syncTab === 'accounts' && (
      <section className="p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Свитчер аккаунтов и VaultCore E2EE
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Стратегия: {state.switchStrategy} · Квоты 5ч/7д · Слоты Haiku/Sonnet/Opus · Sticky IP · Hot-Apply в конфиги кодеров
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Стратегия переключения аккаунтов OmniSwitch"
              value={state.switchStrategy}
              onChange={(e) => handleStrategyChange(e.target.value)}
              className="px-2.5 py-1.5 text-xs rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700"
            >
              <option value="Auto-Failover">Auto-Failover</option>
              <option value="Fill-First (90%)">Fill-First (90%)</option>
              <option value="Round-Robin">Round-Robin</option>
              <option value="Manual">Manual</option>
            </select>
            <button
              type="button"
              onClick={() => setShowAddForm((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Добавить аккаунт
            </button>
            <button
              type="button"
              onClick={handleVaultExport}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Экспорт Vault
            </button>
            <button
              type="button"
              onClick={() => setShowVaultImport((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              Импорт Vault
            </button>
            <button
              type="button"
              onClick={handleDispatchStrategy}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
            >
              <Play className="w-3.5 h-3.5" />
              Авто-ротация
            </button>
          </div>
        </div>

        <ExplainDisclosure
          compact
          title="Как работает свитчер аккаунтов и VaultCore E2EE?"
          what="Объединяет переключение активных профилей (Claude Code, Codex, Antigravity, OpenCode) со слотами Haiku/Sonnet/Opus, шифрование секретов AES-256-GCM + HKDF-SHA256 и привязку Sticky IP из RoadShield."
          why="Позволяет мгновенно переключать аккаунт при исчерпании квоты или HTTP 429 без смены выходного IP и автоматически записывать конфиги через Hot-Apply."
        />

        {showAddForm && (
          <form onSubmit={handleAddAccount} className="p-4 rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 grid grid-cols-1 md:grid-cols-12 gap-2.5 text-xs">
            <div className="md:col-span-2">
              <label className="block text-[11px] text-slate-500 mb-1">Провайдер</label>
              <select value={newProvider} onChange={(e) => setNewProvider(e.target.value)} className="w-full px-2.5 py-1.5 rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700">
                <option value="Claude Code">Claude Code</option>
                <option value="OpenAI Codex">OpenAI Codex</option>
                <option value="Google Antigravity">Google Antigravity</option>
                <option value="Google AI Studio / Gemini">Google AI Studio / Gemini</option>
                <option value="OpenCode">OpenCode</option>
              </select>
            </div>
            <div className="md:col-span-3">
              <label className="block text-[11px] text-slate-500 mb-1">Название профиля</label>
              <input type="text" value={newLabel} onChange={(e) => setNewLabel(e.target.value)} placeholder="Anthropic Pro #2" className="w-full px-2.5 py-1.5 rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700" />
            </div>
            <div className="md:col-span-2">
              <label className="block text-[11px] text-slate-500 mb-1">Маршрут RoadShield</label>
              <select value={newMode} onChange={(e) => setNewMode(e.target.value as RoadShieldMode)} className="w-full px-2.5 py-1.5 rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700">
                <option value="sing-box (VLESS/Reality)">sing-box (VLESS/Reality)</option>
                <option value="Zapret / ByeDPI">Zapret / ByeDPI</option>
                <option value="AmneziaWG + Zapret">AmneziaWG + Zapret</option>
                <option value="Direct">Direct</option>
              </select>
            </div>
            <div className="md:col-span-3">
              <label className="block text-[11px] text-slate-500 mb-1">ENV-переменная ключа (сервер ENV)</label>
              <input type="text" value={newEnvKey} onChange={(e) => setNewEnvKey(e.target.value)} placeholder="ANTHROPIC_API_KEY / GEMINI_API_KEY" className="w-full px-2.5 py-1.5 font-mono rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700" />
            </div>
            <div className="md:col-span-2 flex items-end">
              <button type="submit" className="w-full inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded bg-blue-600 text-white font-medium hover:bg-blue-700">
                <KeyRound className="w-3.5 h-3.5" />
                Зашифровать
              </button>
            </div>
          </form>
        )}

        {showVaultImport && (
          <form onSubmit={handleVaultImport} className="p-3.5 rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
            <label className="block font-medium">Вставьте JSON экспорта VaultCore E2EE для импорта аккаунтов:</label>
            <textarea rows={3} value={vaultImportJson} onChange={(e) => setVaultImportJson(e.target.value)} className="w-full p-2 font-mono rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700" />
            <button type="submit" className="px-3 py-1.5 rounded bg-blue-600 text-white font-medium">Импортировать Vault</button>
          </form>
        )}

        {switchMsg && (
          <div role="status" className="px-3.5 py-2.5 rounded-md bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 text-xs text-blue-900 dark:text-blue-200">
            {switchMsg}
          </div>
        )}
        {switchErr && (
          <div role="alert" className="px-3.5 py-2.5 rounded-md bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-200">
            {switchErr}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="py-2 pr-3 font-medium">Провайдер / Профиль / Слоты</th>
                <th className="py-2 px-3 font-medium text-right">Квота 5ч / 7д</th>
                <th className="py-2 px-3 font-medium">Маршрут RoadShield</th>
                <th className="py-2 px-3 font-medium">Sticky IP</th>
                <th className="py-2 px-3 font-medium">Статус</th>
                <th className="py-2 pl-3 font-medium text-right">Hot-Apply и управление</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {state.accounts.map((acc) => (
                <React.Fragment key={acc.id}>
                  <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40">
                    <td className="py-2.5 pr-3">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">{acc.provider} · {acc.label}</div>
                      <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                        Модель: {acc.primaryModel || 'auto'} · Запросов: {acc.requestsCount ?? 0}
                        {acc.vaultPreview && <span className="ml-1.5 text-emerald-600 dark:text-emerald-400">Vault: {acc.vaultPreview}</span>}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-700 dark:text-slate-300">
                      <div className="inline-flex flex-col items-end gap-1 min-w-[104px]">
                        <div className="flex items-center gap-1.5 text-[11px]">
                          <span className="text-slate-400">5ч</span>
                          <div className="w-12 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                acc.quota5hPct >= 50
                                  ? 'bg-emerald-500'
                                  : acc.quota5hPct >= 20
                                    ? 'bg-amber-500'
                                    : 'bg-red-500'
                              }`}
                              style={{ width: `${Math.max(0, Math.min(100, acc.quota5hPct))}%` }}
                            />
                          </div>
                          <span className="w-8 text-right">{acc.quota5hPct}%</span>
                        </div>
                        <div className="flex items-center gap-1.5 text-[11px]">
                          <span className="text-slate-400">7д</span>
                          <div className="w-12 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                acc.quota7dPct >= 50
                                  ? 'bg-blue-500'
                                  : acc.quota7dPct >= 20
                                    ? 'bg-amber-500'
                                    : 'bg-red-500'
                              }`}
                              style={{ width: `${Math.max(0, Math.min(100, acc.quota7dPct))}%` }}
                            />
                          </div>
                          <span className="w-8 text-right">{acc.quota7dPct}%</span>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-3">
                      <select
                        aria-label={`Маршрут RoadShield для ${acc.label}`}
                        value={acc.roadShieldMode}
                        onChange={(e) => handleRoadShieldChange(acc.id, e.target.value)}
                        className="px-2 py-1 text-xs rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700"
                      >
                        <option value="Direct">Direct</option>
                        <option value="sing-box (VLESS/Reality)">sing-box (VLESS/Reality)</option>
                        <option value="Zapret / ByeDPI">Zapret / ByeDPI (без VPN)</option>
                        <option value="AmneziaWG + Zapret">AmneziaWG + Zapret</option>
                      </select>
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600 dark:text-slate-400">{acc.stickyIp}</td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span className={acc.status === 'cooldown_429' ? 'text-red-600 dark:text-red-400 font-medium' : acc.status === 'active' ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-slate-500'}>
                        {acc.status === 'cooldown_429' ? '429 Cooldown' : acc.status === 'active' ? 'Активен' : 'Резерв'}
                      </span>
                    </td>
                    <td className="py-2.5 pl-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleHotApplyAccount(acc.id)}
                          className="px-2 py-1 rounded bg-blue-600 text-white hover:bg-blue-700 font-medium"
                        >
                          Hot-Apply
                        </button>
                        <button
                          type="button"
                          onClick={() => openSlotEditor(acc)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700"
                        >
                          <Sliders className="w-3 h-3" />
                          Слоты
                        </button>
                        {acc.vaultPreview && (
                          <button
                            type="button"
                            onClick={() => handleVaultUnsealCheck(acc.id)}
                            className="px-2 py-1 rounded border border-emerald-400 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300"
                          >
                            Vault
                          </button>
                        )}
                        {acc.status === 'cooldown_429' ? (
                          <button
                            type="button"
                            onClick={() => handleRecover429(acc.id)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-emerald-400 text-emerald-700 dark:text-emerald-300"
                          >
                            <RefreshCw className="w-3 h-3" />
                            Сброс 429
                          </button>
                        ) : acc.status !== 'active' ? (
                          <button
                            type="button"
                            onClick={() => handleActivateAccount(acc.id)}
                            className="px-2 py-1 rounded border border-blue-400 text-blue-700 dark:text-blue-300"
                          >
                            Акт.
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => handleFailover429(acc.id)}
                          className="inline-flex items-center gap-0.5 px-2 py-1 rounded border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300"
                        >
                          <AlertTriangle className="w-3 h-3" />
                          429
                        </button>
                      </div>
                    </td>
                  </tr>

                  {editingSlotAccountId === acc.id && (
                    <tr className="bg-slate-50 dark:bg-[#0B0F17]">
                      <td colSpan={6} className="p-3">
                        <form onSubmit={handleSaveAccountSlots} className="grid grid-cols-1 sm:grid-cols-6 gap-2 text-xs items-end">
                          <div>
                            <label className="block text-[10px] text-slate-500 mb-0.5">Primary</label>
                            <input type="text" value={slotPrimary} onChange={(e) => setSlotPrimary(e.target.value)} className="w-full px-2 py-1 font-mono rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700" />
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-500 mb-0.5">Haiku Slot</label>
                            <input type="text" value={slotHaiku} onChange={(e) => setSlotHaiku(e.target.value)} className="w-full px-2 py-1 font-mono rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700" />
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-500 mb-0.5">Sonnet Slot</label>
                            <input type="text" value={slotSonnet} onChange={(e) => setSlotSonnet(e.target.value)} className="w-full px-2 py-1 font-mono rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700" />
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-500 mb-0.5">Opus Slot</label>
                            <input type="text" value={slotOpus} onChange={(e) => setSlotOpus(e.target.value)} className="w-full px-2 py-1 font-mono rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700" />
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-500 mb-0.5">Base URL Override</label>
                            <input type="text" value={slotBaseUrl} onChange={(e) => setSlotBaseUrl(e.target.value)} placeholder="http://127.0.0.1:50999" className="w-full px-2 py-1 font-mono rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700" />
                          </div>
                          <button type="submit" className="px-3 py-1 rounded bg-blue-600 text-white font-medium">Сохранить</button>
                        </form>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>

        {hotApplyFiles.length > 0 && (
          <div className="p-3 rounded bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-xs font-mono text-emerald-900 dark:text-emerald-200 space-y-1">
            <div className="font-sans font-semibold">Hot-Apply записан в конфиги кодеров:</div>
            {hotApplyFiles.map((hf) => (
              <div key={hf.relPath}>
                [{hf.coderId}] {hf.relPath} ({hf.bytes} Б) — {hf.purpose}
              </div>
            ))}
          </div>
        )}
      </section>
      )}

      {/* 4. Network Bypass (sing-box + Zapret + ByeDPI + AmneziaWG + Live DoH/Endpoint Probe) */}
      {syncTab === 'network' && (
      <section className="p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              Сетевой байпас и прокси (sing-box · Zapret · ByeDPI · AmneziaWG)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Многослойный стек обхода DPI + VPN с параметрами desync/TTL/AWG, split-tunneling доменов ИИ и проверкой DoH
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleToggleBypassProxy}
              disabled={bypassProxyBusy}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border whitespace-nowrap shrink-0 ${
                state.bypassProxyStatus?.running
                  ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                  : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Network className="w-3.5 h-3.5" />
              {state.bypassProxyStatus?.running
                ? `Прокси :${state.bypassProxyStatus.port} активен (Стоп)`
                : `Запустить HTTP/CONNECT :${bypassCfg.httpProxyPort}`}
            </button>
            <button
              type="button"
              onClick={() => handleSelfTestBypassProxy()}
              disabled={bypassProxyBusy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Activity className="w-3.5 h-3.5" />
              Self-test
            </button>
            <button
              type="button"
              onClick={handleProbeBypassLive}
              disabled={bypassProbeLoading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Activity className="w-3.5 h-3.5" />
              {bypassProbeLoading ? 'Тест DoH...' : 'Тест DoH'}
            </button>
            <button
              type="button"
              onClick={() => void handleRunBypassAudit()}
              disabled={bypassAuditBusy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              {bypassAuditBusy ? 'Аудит...' : 'Аудит утечек'}
            </button>
            <a
              href="/api/switch/bypass-download"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              ZIP
            </a>
            <button
              type="button"
              onClick={handleCompileBypassFrankenstein}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium rounded-md bg-emerald-600 text-white hover:bg-emerald-700 whitespace-nowrap shrink-0"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              Собрать конфиги
            </button>
          </div>
        </div>

        <ExplainDisclosure
          compact
          title="Как комбинируются sing-box, Zapret, ByeDPI и AmneziaWG?"
          what="Объединяет ByeDPI SOCKS5 (:1080) или Zapret для фрагментации TLS ClientHello, AmneziaWG с настраиваемым padding Jc/S1/S2 и sing-box VLESS/Reality + DoH + блокировку QUIC UDP:443."
          why="Позволяет обходить DPI вообще без VPN (Zapret + ByeDPI) либо строить туннель со Split-Tunneling под домены ИИ и Sticky IP."
        />

        {/* Configurator Grid */}
        <div className="p-4 rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-semibold text-slate-700 dark:text-slate-300 mr-1">Пресеты:</span>
              {[
                { id: 'stealth_awg_zapret', label: 'Полный стек (4 слоя)' },
                { id: 'ai_apis_split', label: 'Split Только AI APIs' },
                { id: 'novpn_dpi_dual', label: 'Без VPN (Zapret + ByeDPI)' },
                { id: 'strict_singbox_doh', label: 'sing-box Reality + DoH' },
              ].map((pr) => (
                <button
                  key={pr.id}
                  type="button"
                  onClick={() => applyBypassPreset(pr.id as BypassFrankensteinConfig['preset'])}
                  className={`px-2.5 py-1 rounded border transition-colors ${
                    bypassCfg.preset === pr.id
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white dark:bg-[#111827] border-slate-300 dark:border-slate-700'
                  }`}
                >
                  {pr.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap gap-3">
              {[
                { key: 'enableSingbox', label: 'sing-box' },
                { key: 'enableZapret', label: 'Zapret' },
                { key: 'enableByedpi', label: 'ByeDPI' },
                { key: 'enableAmneziaWg', label: 'AmneziaWG' },
                { key: 'blockQuicUdp443', label: 'Блок QUIC UDP:443' },
              ].map((chk) => (
                <label key={chk.key} className="inline-flex items-center gap-1.5 font-medium">
                  <input
                    type="checkbox"
                    checked={Boolean(bypassCfg[chk.key as keyof BypassFrankensteinConfig])}
                    onChange={(e) => setBypassCfg((c) => ({ ...c, [chk.key]: e.target.checked }))}
                    className="rounded"
                  />
                  {chk.label}
                </label>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-2">
              <label className="block text-[11px] text-slate-500 mb-1">Zapret Desync</label>
              <select
                value={bypassCfg.zapretDesync}
                onChange={(e) => setBypassCfg((c) => ({ ...c, zapretDesync: e.target.value as BypassFrankensteinConfig['zapretDesync'] }))}
                className="w-full px-2 py-1.5 font-mono rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700"
              >
                <option value="fake,multisplit">fake,multisplit</option>
                <option value="disorder2">disorder2</option>
                <option value="syndata,split2">syndata,split2</option>
              </select>
            </div>
            <div className="md:col-span-1">
              <label className="block text-[11px] text-slate-500 mb-1">Fake TTL</label>
              <input type="number" min={1} max={12} value={bypassCfg.fakeTtl} onChange={(e) => setBypassCfg((c) => ({ ...c, fakeTtl: Number(e.target.value) }))} className="w-full px-2 py-1.5 font-mono rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700" />
            </div>
            <div className="md:col-span-3">
              <label className="block text-[11px] text-slate-500 mb-1">ByeDPI (ciadpi) флаги</label>
              <input type="text" value={bypassCfg.byedpiFlags} onChange={(e) => setBypassCfg((c) => ({ ...c, byedpiFlags: e.target.value }))} className="w-full px-2 py-1.5 font-mono rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700" />
            </div>
            <div className="md:col-span-2">
              <label className="block text-[11px] text-slate-500 mb-1">AWG Jc / S1 / S2</label>
              <div className="grid grid-cols-3 gap-1">
                <input type="number" aria-label="AWG Jc" value={bypassCfg.awgJc} onChange={(e) => setBypassCfg((c) => ({ ...c, awgJc: Number(e.target.value) }))} className="px-1.5 py-1.5 font-mono rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700" />
                <input type="number" aria-label="AWG S1" value={bypassCfg.awgS1} onChange={(e) => setBypassCfg((c) => ({ ...c, awgS1: Number(e.target.value) }))} className="px-1.5 py-1.5 font-mono rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700" />
                <input type="number" aria-label="AWG S2" value={bypassCfg.awgS2} onChange={(e) => setBypassCfg((c) => ({ ...c, awgS2: Number(e.target.value) }))} className="px-1.5 py-1.5 font-mono rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700" />
              </div>
            </div>
            <div className="md:col-span-2">
              <label className="block text-[11px] text-slate-500 mb-1">DoH Резолвер</label>
              <select value={bypassCfg.dohServer} onChange={(e) => setBypassCfg((c) => ({ ...c, dohServer: e.target.value }))} className="w-full px-2 py-1.5 font-mono rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700">
                <option value="https://1.1.1.1/dns-query">1.1.1.1 (Cloudflare)</option>
                <option value="https://dns.quad9.net/dns-query">9.9.9.9 (Quad9)</option>
                <option value="https://dns.google/dns-query">8.8.8.8 (Google)</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block text-[11px] text-slate-500 mb-1">Sticky Регион</label>
              <select value={bypassCfg.stickyRegion} onChange={(e) => setBypassCfg((c) => ({ ...c, stickyRegion: e.target.value as BypassFrankensteinConfig['stickyRegion'] }))} className="w-full px-2 py-1.5 font-mono rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700">
                <option value="auto">Auto (FNV-1a)</option>
                <option value="nl-ams">NL-AMS</option>
                <option value="de-fra">DE-FRA</option>
                <option value="fi-hel">FI-HEL</option>
                <option value="ch-zrh">CH-ZRH</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Split-Tunnel домены для ИИ и репозиториев (через запятую)</label>
            <input type="text" value={splitDomainsText} onChange={(e) => setSplitDomainsText(e.target.value)} className="w-full px-2.5 py-1.5 font-mono rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700" />
          </div>

          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
            <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
              <label htmlFor="bypass-target-url" className="text-[11px] text-slate-500 whitespace-nowrap shrink-0">
                Тест маршрута через :{state.bypassProxyStatus?.port ?? bypassCfg.httpProxyPort}:
              </label>
              <input
                id="bypass-target-url"
                type="text"
                value={bypassTestUrl}
                onChange={(e) => setBypassTestUrl(e.target.value)}
                placeholder="https://api.github.com/zen или http://127.0.0.1:3000/api/health"
                className="flex-1 px-2.5 py-1.5 font-mono rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700"
              />
              <button
                type="button"
                disabled={bypassProxyBusy}
                onClick={() => handleSelfTestBypassProxy()}
                className="px-3 py-1.5 rounded bg-blue-600 text-white hover:bg-blue-700 font-medium whitespace-nowrap shrink-0"
              >
                Проверить URL через прокси
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              {[
                { label: 'Local /api/health', url: 'http://127.0.0.1:3000/api/health' },
                { label: 'CONNECT api.github.com/zen', url: 'https://api.github.com/zen' },
                { label: 'CONNECT docs.rs/blake3', url: 'https://docs.rs/blake3/latest/blake3/' },
              ].map((chip) => (
                <button
                  key={chip.url}
                  type="button"
                  onClick={() => {
                    setBypassTestUrl(chip.url);
                    void handleSelfTestBypassProxy(chip.url);
                  }}
                  className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 font-mono text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800"
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {(bypassSelfTestRes || (state.bypassProxyStatus && state.bypassProxyStatus.recentLogs.length > 0)) && (
          <div className="p-3.5 rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 font-mono">
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                Split-Tunnel HTTP/CONNECT прокси · Запросов: {state.bypassProxyStatus?.requestsCount ?? 0} · Блок: {state.bypassProxyStatus?.blockedCount ?? 0}
              </span>
              {bypassSelfTestRes && (
                <span className={bypassSelfTestRes.ok ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-red-500'}>
                  {bypassSelfTestRes.ok
                    ? `${bypassSelfTestRes.mode ?? 'HTTP'} → HTTP ${bypassSelfTestRes.status} (${bypassSelfTestRes.latencyMs} мс · rule=${bypassSelfTestRes.matchedSplitRule || 'direct'} · ${bypassSelfTestRes.viaBypassHeader})`
                    : bypassSelfTestRes.error}
                </span>
              )}
            </div>
            {bypassSelfTestRes?.bodyPreview && (
              <pre className="p-2 rounded bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 text-[11px] font-mono text-slate-700 dark:text-slate-300 overflow-x-auto max-h-24 whitespace-pre-wrap">
                {bypassSelfTestRes.bodyPreview}
              </pre>
            )}
            {state.bypassProxyStatus && state.bypassProxyStatus.recentLogs.length > 0 && (
              <div className="max-h-32 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800 font-mono text-[11px]">
                {state.bypassProxyStatus.recentLogs.slice(0, 8).map((lg, i) => (
                  <div key={`${lg.at}-${i}`} className="py-1 flex items-center justify-between gap-2">
                    <span className="truncate text-slate-700 dark:text-slate-300">
                      {lg.method} {lg.host}
                    </span>
                    <span className="text-emerald-600 dark:text-emerald-400 shrink-0">
                      {lg.action} · {lg.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {bypassProbe && (
          <div className="p-3.5 rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between">
              <span className="font-semibold">
                {bypassProbe.privacyBlocked
                  ? `Заблокировано PrivacyGate (${state.privacyScope})`
                  : `DoH Probe (${bypassCfg.dohServer}): ${bypassProbe.dohOk ? `OK (${bypassProbe.dohLatencyMs} мс · ответ ${bypassProbe.dohAnswer})` : `Ошибка (${bypassProbe.dohAnswer})`}`}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 font-mono">
              {bypassProbe.targetProbes.map((tp) => (
                <div key={tp.target} className="p-2 rounded bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
                  <div className="truncate font-semibold">{tp.target}</div>
                  <div className={tp.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}>
                    {tp.ok ? `HTTP ${tp.status} (${tp.latencyMs} мс)` : tp.error || 'Timeout'}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {bypassResult && (
          <div className="space-y-4 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-2 text-xs">
              {bypassResult.bundle.leakChecks.map((lc) => (
                <div key={lc.check} className="p-2.5 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-0.5">
                  <div className="flex items-center justify-between font-mono">
                    <span className="font-semibold truncate">{lc.check}</span>
                    <span className={lc.passed ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-red-500 font-semibold'}>
                      {lc.passed ? 'PASS' : 'FAIL'}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">{lc.detail}</div>
                </div>
              ))}
            </div>

            {activeBypassFileObj && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    {bypassResult.bundle.files.map((f) => (
                      <button
                        key={f.relPath}
                        type="button"
                        onClick={() => setSelectedBypassFile(f.relPath)}
                        className={`px-2.5 py-1 text-xs font-mono rounded border ${
                          activeBypassFileObj.relPath === f.relPath
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'border-slate-300 dark:border-slate-700'
                        }`}
                      >
                        {f.format}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDownloadBypassFile(activeBypassFileObj.relPath, activeBypassFileObj.content)}
                    className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded border border-slate-300 dark:border-slate-700"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Скачать {activeBypassFileObj.relPath.split('/').pop()}
                  </button>
                </div>
                <pre className="p-3 rounded bg-slate-950 text-emerald-300 text-xs font-mono overflow-x-auto max-h-52 whitespace-pre-wrap border border-slate-800">
                  {activeBypassFileObj.content}
                </pre>
              </div>
            )}
          </div>
        )}
        {bypassAuditRes && (bypassAuditRes.leakChecks ?? []).length > 0 && (
          <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-emerald-500/30 space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-semibold text-emerald-700 dark:text-emerald-400">
                Результаты аудита утечек (/api/switch/bypass-audit)
              </div>
              <span className="font-mono text-[11px] text-slate-500">
                Файлов на диске: {(bypassAuditRes.writtenFiles ?? []).length}
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5">
              {(bypassAuditRes.leakChecks ?? []).map((chk) => (
                <div key={chk.check} className="flex items-start gap-2 px-2.5 py-1.5 rounded bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
                  {chk.passed ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" /> : <XCircle className="w-3.5 h-3.5 text-red-500 shrink-0 mt-0.5" />}
                  <div className="min-w-0">
                    <div className="font-mono font-semibold text-slate-800 dark:text-slate-200">{chk.check}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">{chk.detail}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
      )}
    </div>
  );
};
