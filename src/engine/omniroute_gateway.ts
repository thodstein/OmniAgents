import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { blake3Hex, ContextEconomyEngine, PrivacyGate, type PrivacyScope } from './core_engine';
import type { ApiWireFormat, LlmModelEntry, LlmProviderProfile } from './models_and_registry';

export type OmniRouteStrategy =
  | 'auto'
  | 'cost_first'
  | 'latency_first'
  | 'local_first'
  | 'balanced';

export type CircuitBreakerStatus = 'closed' | 'open' | 'half_open';

export interface OmniRouteVirtualCombo {
  id: string;
  alias: string;
  strategy: OmniRouteStrategy;
  description: string;
  preferredFamilies: string[];
  maxFallbackAttempts: number;
  rtkCompressEnabled: boolean;
}

export interface ProviderCircuitState {
  providerId: string;
  status: CircuitBreakerStatus;
  failureStreak: number;
  totalRequests: number;
  totalFailures: number;
  rateLimit429Count: number;
  ewmaLatencyMs: number;
  cooldownUntilMs: number;
  lastStatusCode?: number;
  lastError?: string;
  lastUpdatedAt: string;
}

export interface OmniRouteRouteLogEntry {
  id: string;
  at: string;
  requestedModel: string;
  strategy: OmniRouteStrategy;
  selectedProviderId: string;
  selectedModelId: string;
  attempts: Array<{
    providerId: string;
    modelId: string;
    ok: boolean;
    statusCode?: number;
    latencyMs: number;
    error?: string;
  }>;
  failoverTriggered: boolean;
  rtkSavedPct: number;
  stickyIp?: string;
  latencyMs: number;
  mode: 'external_daemon' | 'embedded_gateway' | 'simulated_failover';
}

export interface OmniRouteRuntimeConfig {
  enabled: boolean;
  defaultCombo: string;
  strategy: OmniRouteStrategy;
  externalGatewayUrl: string;
  preferExternalDaemon: boolean;
  failureThreshold: number;
  cooldownMs: number;
  rtkPreCompress: boolean;
  maxFallbackAttempts: number;
}

export interface OmniRoutePersistedState {
  config: OmniRouteRuntimeConfig;
  combos: OmniRouteVirtualCombo[];
  breakers: Record<string, ProviderCircuitState>;
  recentLogs: OmniRouteRouteLogEntry[];
}

export interface OmniRouteCandidateScore {
  providerId: string;
  providerName: string;
  format: ApiWireFormat;
  baseUrl: string;
  isLocal: boolean;
  hasKeyOrLocal: boolean;
  modelId: string;
  displayName: string;
  contextWindow: number;
  costTier: number;
  circuitStatus: CircuitBreakerStatus;
  cooldownRemainingSec: number;
  ewmaLatencyMs: number;
  score: number;
  eligible: boolean;
  exclusionReason?: string;
  scoreBreakdown: string;
}

export interface OmniRouteChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
}

export interface OmniSwitchAccountLike {
  id: string;
  provider: string;
  label: string;
  quota5hPct: number;
  quota7dPct: number;
  roadShieldMode: string;
  stickyIp: string;
  status: 'active' | 'standby' | 'cooldown_429';
}

export interface OmniRouteFrankensteinReport {
  generatedAt: string;
  privacyScope: PrivacyScope;
  requestedCombo: string;
  effectiveStrategy: OmniRouteStrategy;
  promptCompression: {
    originalChars: number;
    compressedChars: number;
    savedPct: number;
    removedLinesCount: number;
  };
  switchQuotaShield: {
    activeAccountLabel: string;
    quota5hPct: number;
    quota7dPct: number;
    switchRecommended: boolean;
    failoverAccountLabel: string | null;
    roadShieldMode: string;
    stickyOutbound: string;
  };
  scoredCandidates: OmniRouteCandidateScore[];
  primaryCandidate: OmniRouteCandidateScore | null;
  fallbackChain: OmniRouteCandidateScore[];
  blockedReasons: string[];
  d2GraphSource: string;
  blake3: string;
}

export const DEFAULT_OMNIROUTE_COMBOS: OmniRouteVirtualCombo[] = [
  {
    id: 'combo-auto',
    alias: 'omniroute/auto',
    strategy: 'auto',
    description: 'Умный сбалансированный авто-роутер по квотам, стоимости, задержке и Circuit Breaker 429',
    preferredFamilies: ['claude', 'gemini', 'openai', 'deepseek', 'qwen'],
    maxFallbackAttempts: 4,
    rtkCompressEnabled: true,
  },
  {
    id: 'combo-coding-best',
    alias: 'omniroute/coding-best',
    strategy: 'balanced',
    description: 'Флагманские кодинг-модели (Claude Sonnet/Opus, GPT-5.3 Codex, DeepSeek R1) с авто-откатом',
    preferredFamilies: ['claude', 'openai', 'deepseek', 'qwen'],
    maxFallbackAttempts: 4,
    rtkCompressEnabled: true,
  },
  {
    id: 'combo-cost-saver',
    alias: 'omniroute/cost-saver',
    strategy: 'cost_first',
    description: 'Экономия бюджета: сначала локальные Qwen/Gemma и недорогие Flash/DeepSeek перед дорогими Tier 2',
    preferredFamilies: ['qwen', 'gemma', 'deepseek', 'gemini'],
    maxFallbackAttempts: 4,
    rtkCompressEnabled: true,
  },
  {
    id: 'combo-latency-fast',
    alias: 'omniroute/latency-fast',
    strategy: 'latency_first',
    description: 'Минимальный TTFT и задержка по скользящему EWMA провайдеров',
    preferredFamilies: ['gemini', 'qwen', 'gemma', 'claude'],
    maxFallbackAttempts: 3,
    rtkCompressEnabled: true,
  },
  {
    id: 'combo-local-first',
    alias: 'omniroute/local-first',
    strategy: 'local_first',
    description: 'Приоритет локальных Ollama / llama.cpp (0 ₽, Airgap-совместимо) с опциональным облачным фолбэком',
    preferredFamilies: ['qwen', 'gemma', 'llama'],
    maxFallbackAttempts: 3,
    rtkCompressEnabled: true,
  },
];

export const DEFAULT_OMNIROUTE_CONFIG: OmniRouteRuntimeConfig = {
  enabled: true,
  defaultCombo: 'omniroute/auto',
  strategy: 'auto',
  externalGatewayUrl: 'http://127.0.0.1:20128/v1',
  preferExternalDaemon: false,
  failureThreshold: 2,
  cooldownMs: 45_000,
  rtkPreCompress: true,
  maxFallbackAttempts: 4,
};

export function createDefaultOmniRouteState(): OmniRoutePersistedState {
  return {
    config: { ...DEFAULT_OMNIROUTE_CONFIG },
    combos: DEFAULT_OMNIROUTE_COMBOS.map((c) => ({ ...c, preferredFamilies: [...c.preferredFamilies] })),
    breakers: {},
    recentLogs: [],
  };
}

/**
 * Validates external OmniRoute gateway URL safely against SSRF while explicitly allowing
 * local loopback daemons (`127.0.0.1`, `localhost`, `::1` on port 20128 etc.).
 */
export function isSafeOmniRouteExternalUrl(rawUrl: string): { ok: boolean; normalized: string; isLoopback: boolean; reason?: string } {
  const trimmed = String(rawUrl ?? '').trim().replace(/\/+$/, '');
  if (!trimmed) {
    return { ok: false, normalized: '', isLoopback: false, reason: 'Пустой URL шлюза OmniRoute' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, normalized: trimmed, isLoopback: false, reason: 'Некорректный формат URL' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, normalized: trimmed, isLoopback: false, reason: 'Разрешены только http:// и https://' };
  }

  const host = parsed.hostname.toLowerCase();
  const isLoopback = host === '127.0.0.1' || host === 'localhost' || host === '::1' || host === '[::1]';
  if (isLoopback) {
    return { ok: true, normalized: trimmed, isLoopback: true };
  }

  // Block cloud metadata, link-local, wildcard, and non-loopback private LAN targets against SSRF
  const isPrivateOrMetadata =
    host === '0.0.0.0' ||
    host.startsWith('169.254.') ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    host.endsWith('.internal') ||
    host.endsWith('.local');

  if (isPrivateOrMetadata) {
    return {
      ok: false,
      normalized: trimmed,
      isLoopback: false,
      reason: `URL ${host} заблокирован политикой защиты от SSRF (используйте 127.0.0.1 для локального демона или публичный HTTPS)`,
    };
  }

  if (parsed.protocol !== 'https:') {
    return {
      ok: false,
      normalized: trimmed,
      isLoopback: false,
      reason: 'Внешний удалённый OmniRoute должен использовать HTTPS',
    };
  }

  return { ok: true, normalized: trimmed, isLoopback: false };
}

export function estimateModelCostTier(model: LlmModelEntry, provider: LlmProviderProfile): number {
  if (provider.isLocal) return 0;
  const id = `${model.modelId} ${model.displayName}`.toLowerCase();
  if (/flash|haiku|mini|lite|deepseek|qwen|gemma/.test(id)) return 1;
  if (/opus|o1|o3|gpt-5\.3|pro/.test(id)) return 3;
  return 2;
}

export function evaluateCircuitState(
  breaker: ProviderCircuitState | undefined,
  nowMs = Date.now(),
): { status: CircuitBreakerStatus; cooldownRemainingSec: number } {
  if (!breaker) {
    return { status: 'closed', cooldownRemainingSec: 0 };
  }
  if (breaker.status === 'open') {
    if (nowMs >= breaker.cooldownUntilMs) {
      return { status: 'half_open', cooldownRemainingSec: 0 };
    }
    return {
      status: 'open',
      cooldownRemainingSec: Math.max(1, Math.ceil((breaker.cooldownUntilMs - nowMs) / 1000)),
    };
  }
  return { status: breaker.status, cooldownRemainingSec: 0 };
}

export function recordOmniRouteOutcome(
  omniState: OmniRoutePersistedState,
  providerId: string,
  outcome: {
    ok: boolean;
    statusCode?: number;
    latencyMs: number;
    error?: string;
    nowMs?: number;
  },
): ProviderCircuitState {
  const nowMs = outcome.nowMs ?? Date.now();
  const prev: ProviderCircuitState = omniState.breakers[providerId] ?? {
    providerId,
    status: 'closed',
    failureStreak: 0,
    totalRequests: 0,
    totalFailures: 0,
    rateLimit429Count: 0,
    ewmaLatencyMs: 0,
    cooldownUntilMs: 0,
    lastUpdatedAt: new Date(nowMs).toISOString(),
  };

  const totalRequests = prev.totalRequests + 1;
  const cleanLatency = Math.max(1, Math.round(outcome.latencyMs));
  const ewmaLatencyMs =
    prev.ewmaLatencyMs === 0 ? cleanLatency : Math.round(prev.ewmaLatencyMs * 0.65 + cleanLatency * 0.35);

  if (outcome.ok) {
    const updated: ProviderCircuitState = {
      providerId,
      status: 'closed',
      failureStreak: 0,
      totalRequests,
      totalFailures: prev.totalFailures,
      rateLimit429Count: prev.rateLimit429Count,
      ewmaLatencyMs,
      cooldownUntilMs: 0,
      lastStatusCode: outcome.statusCode ?? 200,
      lastError: undefined,
      lastUpdatedAt: new Date(nowMs).toISOString(),
    };
    omniState.breakers[providerId] = updated;
    return updated;
  }

  const is429 = outcome.statusCode === 429 || /\b429\b|rate.?limit/i.test(outcome.error ?? '');
  const failureStreak = prev.failureStreak + 1;
  const shouldTrip = is429 || failureStreak >= Math.max(1, omniState.config.failureThreshold);
  const cooldownMs = is429
    ? Math.max(omniState.config.cooldownMs, 30_000)
    : omniState.config.cooldownMs;

  const updated: ProviderCircuitState = {
    providerId,
    status: shouldTrip ? 'open' : prev.status === 'half_open' ? 'open' : 'closed',
    failureStreak,
    totalRequests,
    totalFailures: prev.totalFailures + 1,
    rateLimit429Count: prev.rateLimit429Count + (is429 ? 1 : 0),
    ewmaLatencyMs,
    cooldownUntilMs: shouldTrip ? nowMs + cooldownMs : prev.cooldownUntilMs,
    lastStatusCode: outcome.statusCode,
    lastError: outcome.error?.slice(0, 220),
    lastUpdatedAt: new Date(nowMs).toISOString(),
  };
  omniState.breakers[providerId] = updated;
  return updated;
}

export function tripOmniRouteCircuit(
  omniState: OmniRoutePersistedState,
  providerId: string,
  reason = 'Manual / 429 Rate-Limit Test',
  nowMs = Date.now(),
): ProviderCircuitState {
  return recordOmniRouteOutcome(omniState, providerId, {
    ok: false,
    statusCode: 429,
    latencyMs: 120,
    error: reason,
    nowMs,
  });
}

export function resetOmniRouteCircuit(omniState: OmniRoutePersistedState, providerIdOrAll: string): void {
  if (providerIdOrAll === 'all') {
    omniState.breakers = {};
    return;
  }
  delete omniState.breakers[providerIdOrAll];
}

export function compressMessagesForOmniRoute(messages: OmniRouteChatMessage[]): {
  messages: OmniRouteChatMessage[];
  originalChars: number;
  compressedChars: number;
  savedPct: number;
  removedLinesCount: number;
} {
  const econ = new ContextEconomyEngine();
  let originalChars = 0;
  let compressedChars = 0;
  let removedLinesCount = 0;

  const out: OmniRouteChatMessage[] = messages.map((msg) => {
    const raw = String(msg.content ?? '');
    originalChars += raw.length;
    if (!raw || raw.length < 180) {
      compressedChars += raw.length;
      return { ...msg, content: raw };
    }

    // Apply RTK build log deduplication if compiler/test noise is present
    let next = raw;
    if (/^\s*(Compiling|Downloading|Running|Finished|warning:|error\[)/m.test(raw)) {
      const rtk = econ.compressCliOutput(raw);
      if (rtk.compressed.length < next.length) {
        const beforeLines = raw.split(/\r?\n/).length;
        const afterLines = rtk.compressed.split(/\r?\n/).length;
        removedLinesCount += Math.max(0, beforeLines - afterLines);
        next = rtk.compressed;
      }
    }

    // Collapse duplicate blank lines & trailing spaces safely (never touch semantics)
    const lines = next.split(/\r?\n/);
    const compactLines: string[] = [];
    let blankRun = 0;
    for (const line of lines) {
      const trimmedRight = line.replace(/[ \t]+$/g, '');
      if (!trimmedRight) {
        blankRun += 1;
        if (blankRun <= 1) compactLines.push('');
        else removedLinesCount += 1;
      } else {
        blankRun = 0;
        compactLines.push(trimmedRight);
      }
    }
    const finalContent = compactLines.join('\n').trim();
    compressedChars += finalContent.length;
    return { ...msg, content: finalContent };
  });

  const savedPct =
    originalChars > 0 ? Math.max(0, Math.round(((originalChars - compressedChars) / originalChars) * 100)) : 0;

  return {
    messages: out,
    originalChars,
    compressedChars,
    savedPct,
    removedLinesCount,
  };
}

export function resolveComboAndStrategy(
  requestedModel: string | undefined,
  omniState: OmniRoutePersistedState,
  overrideStrategy?: OmniRouteStrategy,
): { combo: OmniRouteVirtualCombo; strategy: OmniRouteStrategy } {
  const cleanReq = String(requestedModel ?? '').trim().toLowerCase();
  const matchedCombo =
    omniState.combos.find((c) => c.alias.toLowerCase() === cleanReq || c.id.toLowerCase() === cleanReq) ??
    omniState.combos[0] ??
    DEFAULT_OMNIROUTE_COMBOS[0];

  const strategy = overrideStrategy ?? (cleanReq.startsWith('omniroute/') ? matchedCombo.strategy : omniState.config.strategy);
  return { combo: matchedCombo, strategy };
}

export function scoreOmniRouteCandidates(params: {
  providers: LlmProviderProfile[];
  models: LlmModelEntry[];
  omniState: OmniRoutePersistedState;
  privacyScope: PrivacyScope;
  requestedModel?: string;
  strategy?: OmniRouteStrategy;
  estimatedPromptTokens?: number;
  nowMs?: number;
  env?: Record<string, string | undefined>;
}): {
  combo: OmniRouteVirtualCombo;
  strategy: OmniRouteStrategy;
  candidates: OmniRouteCandidateScore[];
} {
  const nowMs = params.nowMs ?? Date.now();
  const env = params.env ?? process.env;
  const estTokens = Math.max(256, params.estimatedPromptTokens ?? 2048);
  const { combo, strategy } = resolveComboAndStrategy(params.requestedModel, params.omniState, params.strategy);

  const provMap = new Map(params.providers.map((p) => [p.id, p]));
  const cloudAllowed = params.privacyScope === 'STANDARD_CLOUD_ALLOWED';
  const reqLower = String(params.requestedModel ?? '').trim().toLowerCase();
  const explicitTargetModel =
    reqLower && !reqLower.startsWith('omniroute/') ? reqLower : null;

  const candidates: OmniRouteCandidateScore[] = [];

  for (const m of params.models) {
    if (!m.enabled) continue;
    // Skip virtual proxy/gateway self-entries to prevent routing loops
    if (m.providerId === 'prov-omniroute' || m.modelId.startsWith('omniroute/')) continue;

    const prov = provMap.get(m.providerId);
    if (!prov || !prov.enabled) continue;
    if (prov.id === 'prov-omniroute' || prov.id === 'prov-antigravity-proxy') continue;

    const hasKey = Boolean(prov.envKey && String(env[prov.envKey] ?? '').trim());
    const hasKeyOrLocal = prov.isLocal || hasKey;
    const circuit = evaluateCircuitState(params.omniState.breakers[prov.id], nowMs);
    const breakerRecord = params.omniState.breakers[prov.id];
    const ewmaLatencyMs = breakerRecord?.ewmaLatencyMs || (prov.lastTestLatencyMs ?? (prov.isLocal ? 320 : 680));
    const costTier = estimateModelCostTier(m, prov);

    let eligible = true;
    let exclusionReason: string | undefined;

    if (!prov.isLocal && !cloudAllowed) {
      eligible = false;
      exclusionReason = `Заблокировано PrivacyGate (${params.privacyScope})`;
    } else if (!hasKeyOrLocal) {
      eligible = false;
      exclusionReason = `Не задан ENV ${prov.envKey}`;
    } else if (circuit.status === 'open') {
      eligible = false;
      exclusionReason = `Circuit Breaker OPEN (cooldown ${circuit.cooldownRemainingSec}с)`;
    } else if (m.contextWindow < estTokens) {
      eligible = false;
      exclusionReason = `Контекст ${m.contextWindow} < ${estTokens} токенов`;
    }

    let score = 50;
    const notes: string[] = [];

    if (explicitTargetModel && (m.modelId.toLowerCase() === explicitTargetModel || m.antigravityAlias?.toLowerCase() === explicitTargetModel)) {
      score += 45;
      notes.push('+45 exact-model');
    }

    if (combo.preferredFamilies.includes(m.family)) {
      score += 12;
      notes.push('+12 combo-family');
    }

    if (m.supportsTools) {
      score += 6;
      notes.push('+6 tools');
    }

    if (prov.lastTestStatus === 'ok') {
      score += 8;
      notes.push('+8 probe-ok');
    } else if (prov.lastTestStatus === 'error') {
      score -= 10;
      notes.push('-10 probe-err');
    }

    if (circuit.status === 'half_open') {
      score -= 8;
      notes.push('-8 half-open');
    } else if ((breakerRecord?.failureStreak ?? 0) > 0) {
      score -= breakerRecord!.failureStreak * 7;
      notes.push(`-${breakerRecord!.failureStreak * 7} streak`);
    }

    // Strategy-specific weighting
    if (strategy === 'local_first') {
      if (prov.isLocal) {
        score += 40;
        notes.push('+40 local');
      } else {
        score -= 18;
        notes.push('-18 cloud');
      }
    } else if (strategy === 'cost_first') {
      const costBonus = (3 - costTier) * 14;
      score += costBonus;
      notes.push(`+${costBonus} cost-tier${costTier}`);
    } else if (strategy === 'latency_first') {
      const latBonus = Math.max(0, Math.round(35 - ewmaLatencyMs / 60));
      score += latBonus;
      notes.push(`+${latBonus} ewma-${ewmaLatencyMs}ms`);
    } else if (strategy === 'balanced') {
      const capBonus = (m.contextWindow >= 200_000 ? 16 : 6) + (m.supportsThinking ? 10 : 0);
      const costAdj = (3 - costTier) * 5;
      score += capBonus + costAdj;
      notes.push(`+${capBonus + costAdj} coding-cap`);
    } else {
      // 'auto': combine cost, latency, local zero-cost bonus, and capability
      const autoAdj =
        (prov.isLocal ? 14 : 6) +
        (3 - costTier) * 8 +
        Math.max(0, Math.round(20 - ewmaLatencyMs / 90)) +
        (m.roles.includes('primary') ? 8 : 0);
      score += autoAdj;
      notes.push(`+${autoAdj} auto`);
    }

    if (!eligible) {
      score = Math.min(score, -100);
    }

    candidates.push({
      providerId: prov.id,
      providerName: prov.name,
      format: prov.format,
      baseUrl: prov.baseUrl,
      isLocal: prov.isLocal,
      hasKeyOrLocal,
      modelId: m.modelId,
      displayName: m.displayName,
      contextWindow: m.contextWindow,
      costTier,
      circuitStatus: circuit.status,
      cooldownRemainingSec: circuit.cooldownRemainingSec,
      ewmaLatencyMs,
      score,
      eligible,
      exclusionReason,
      scoreBreakdown: notes.join(' '),
    });
  }

  candidates.sort((a, b) => {
    if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
    return b.score - a.score;
  });

  return { combo, strategy, candidates };
}

function deterministicStickyOutbound(accountId: string, outbounds: string[]): string {
  if (outbounds.length === 0) return 'direct';
  let hash = 0x811c9dc5;
  for (let i = 0; i < accountId.length; i++) {
    hash ^= accountId.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return outbounds[hash % outbounds.length];
}

export function runOmniRouteFrankensteinPlan(params: {
  providers: LlmProviderProfile[];
  models: LlmModelEntry[];
  omniState: OmniRoutePersistedState;
  accounts: OmniSwitchAccountLike[];
  privacyScope: PrivacyScope;
  requestedCombo?: string;
  strategy?: OmniRouteStrategy;
  sampleMessages?: OmniRouteChatMessage[];
  nowMs?: number;
}): OmniRouteFrankensteinReport {
  const nowMs = params.nowMs ?? Date.now();
  const sampleMsgs = params.sampleMessages?.length
    ? params.sampleMessages
    : [
        {
          role: 'user' as const,
          content: 'Проведи аудит контекста и выбери оптимальный LLM-маршрут с отказоустойчивостью 429.',
        },
      ];

  const compression = params.omniState.config.rtkPreCompress
    ? compressMessagesForOmniRoute(sampleMsgs)
    : {
        messages: sampleMsgs,
        originalChars: sampleMsgs.reduce((acc, m) => acc + m.content.length, 0),
        compressedChars: sampleMsgs.reduce((acc, m) => acc + m.content.length, 0),
        savedPct: 0,
        removedLinesCount: 0,
      };

  const estPromptTokens = Math.max(256, Math.ceil(compression.compressedChars / 3.5));
  const scored = scoreOmniRouteCandidates({
    providers: params.providers,
    models: params.models,
    omniState: params.omniState,
    privacyScope: params.privacyScope,
    requestedModel: params.requestedCombo ?? params.omniState.config.defaultCombo,
    strategy: params.strategy,
    estimatedPromptTokens: estPromptTokens,
    nowMs,
  });

  // Fuse OmniSwitch 5h/7d Quota Shield + RoadShield Sticky Outbound
  const activeAcc =
    params.accounts.find((a) => a.status === 'active') ?? params.accounts[0];
  const standbyAcc =
    params.accounts.find(
      (a) => a.id !== activeAcc?.id && a.status !== 'cooldown_429' && a.quota5hPct < 90,
    ) ?? null;
  const switchRecommended = Boolean(
    activeAcc && (activeAcc.status === 'cooldown_429' || activeAcc.quota5hPct >= 88),
  );
  const effectiveAcc = switchRecommended && standbyAcc ? standbyAcc : activeAcc;
  const stickyOutbound = effectiveAcc
    ? effectiveAcc.stickyIp ||
      deterministicStickyOutbound(effectiveAcc.id, [
        '185.214.68.42 (NL-AMS Sticky)',
        '91.199.212.18 (DE-FRA Sticky)',
        '193.148.18.77 (FI-HEL Sticky)',
      ])
    : 'Direct-Local';

  const eligible = scored.candidates.filter((c) => c.eligible);
  const primary = eligible[0] ?? null;
  const fallbackChain = eligible.slice(0, Math.max(1, scored.combo.maxFallbackAttempts));
  const blockedReasons = scored.candidates
    .filter((c) => !c.eligible && c.exclusionReason)
    .slice(0, 6)
    .map((c) => `${c.providerName} (${c.modelId}): ${c.exclusionReason}`);

  const primaryLabel = primary ? `${primary.providerId}/${primary.modelId}` : 'Local_Fallback_None';
  const backupLabel = fallbackChain[1] ? `${fallbackChain[1].providerId}/${fallbackChain[1].modelId}` : 'Circuit_Safe';
  const d2GraphSource = [
    'direction: right',
    `Prompt -> RTK_Compress: "-${compression.savedPct}%"`,
    `RTK_Compress -> PrivacyGate: "${params.privacyScope}"`,
    `PrivacyGate -> OmniSwitch_Quota: "${effectiveAcc?.label ?? 'default'} (${effectiveAcc?.quota5hPct ?? 0}%)"`,
    `OmniSwitch_Quota -> OmniRoute_Scorer: "${scored.strategy}"`,
    `OmniRoute_Scorer -> RoadShield: "${stickyOutbound}"`,
    `RoadShield -> ${primaryLabel.replace(/[^a-zA-Z0-9_.-]/g, '_')}: "score ${primary?.score ?? 0}"`,
    `OmniRoute_Scorer -> ${backupLabel.replace(/[^a-zA-Z0-9_.-]/g, '_')}: "429 failover"`,
  ].join('\n');

  const payloadWithoutHash = {
    generatedAt: new Date(nowMs).toISOString(),
    privacyScope: params.privacyScope,
    requestedCombo: scored.combo.alias,
    effectiveStrategy: scored.strategy,
    promptCompression: {
      originalChars: compression.originalChars,
      compressedChars: compression.compressedChars,
      savedPct: compression.savedPct,
      removedLinesCount: compression.removedLinesCount,
    },
    switchQuotaShield: {
      activeAccountLabel: activeAcc?.label ?? 'Не настроен',
      quota5hPct: activeAcc?.quota5hPct ?? 0,
      quota7dPct: activeAcc?.quota7dPct ?? 0,
      switchRecommended,
      failoverAccountLabel: standbyAcc?.label ?? null,
      roadShieldMode: effectiveAcc?.roadShieldMode ?? 'Direct',
      stickyOutbound,
    },
    scoredCandidates: scored.candidates,
    primaryCandidate: primary,
    fallbackChain,
    blockedReasons,
    d2GraphSource,
  };

  return {
    ...payloadWithoutHash,
    blake3: blake3Hex(JSON.stringify(payloadWithoutHash)),
  };
}

export async function probeExternalOmniRouteDaemon(
  externalGatewayUrl: string,
): Promise<{
  ok: boolean;
  url: string;
  latencyMs: number;
  modelsCount: number;
  models: string[];
  error?: string;
}> {
  const checked = isSafeOmniRouteExternalUrl(externalGatewayUrl);
  const started = Date.now();
  if (!checked.ok) {
    return {
      ok: false,
      url: externalGatewayUrl,
      latencyMs: 0,
      modelsCount: 0,
      models: [],
      error: checked.reason,
    };
  }
  const modelsUrl = checked.normalized.endsWith('/v1')
    ? `${checked.normalized}/models`
    : `${checked.normalized}/v1/models`;

  try {
    const resp = await fetch(modelsUrl, {
      headers: { Accept: 'application/json', 'User-Agent': 'OmniAgents-OS/8.3' },
      signal: AbortSignal.timeout(2200),
    });
    const latencyMs = Date.now() - started;
    if (!resp.ok) {
      return {
        ok: false,
        url: modelsUrl,
        latencyMs,
        modelsCount: 0,
        models: [],
        error: `HTTP ${resp.status}`,
      };
    }
    const parsed = (await resp.json()) as { data?: Array<{ id?: string }> };
    const models = (parsed.data ?? []).map((d) => String(d.id ?? '')).filter(Boolean).slice(0, 30);
    return {
      ok: true,
      url: modelsUrl,
      latencyMs,
      modelsCount: models.length,
      models,
    };
  } catch (err) {
    return {
      ok: false,
      url: modelsUrl,
      latencyMs: Date.now() - started,
      modelsCount: 0,
      models: [],
      error: (err as Error).message,
    };
  }
}

async function callSingleCandidateUpstream(params: {
  candidate: OmniRouteCandidateScore;
  provider: LlmProviderProfile;
  messages: OmniRouteChatMessage[];
  temperature?: number;
  maxTokens?: number;
  privacyScope: PrivacyScope;
  env?: Record<string, string | undefined>;
}): Promise<{ ok: boolean; statusCode?: number; text?: string; error?: string }> {
  const env = params.env ?? process.env;
  if (!params.provider.isLocal) {
    try {
      new PrivacyGate(params.privacyScope).assertExternalNetworkAllowed(
        `OmniRoute Upstream (${params.provider.name})`,
      );
    } catch (err) {
      return { ok: false, statusCode: 403, error: (err as Error).message };
    }
  }

  const base = params.provider.baseUrl.replace(/\/+$/, '');
  const apiKey = params.provider.envKey ? String(env[params.provider.envKey] ?? '').trim() : '';
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'User-Agent': 'OmniAgents-OS-OmniRoute/8.3',
  };

  let url = `${base}/chat/completions`;
  let bodyPayload: Record<string, unknown> = {
    model: params.candidate.modelId,
    messages: params.messages,
    temperature: params.temperature ?? 0.3,
    max_tokens: params.maxTokens ?? 1024,
    stream: false,
  };

  if (params.provider.format === 'ollama_chat') {
    url = base.endsWith('/v1') ? `${base.slice(0, -3)}/api/chat` : `${base}/api/chat`;
    bodyPayload = {
      model: params.candidate.modelId,
      messages: params.messages,
      stream: false,
    };
  } else if (params.provider.format === 'anthropic_messages') {
    url = base.endsWith('/v1') ? `${base}/messages` : `${base}/v1/messages`;
    if (apiKey) headers['x-api-key'] = apiKey;
    headers['anthropic-version'] = '2023-06-01';
    const sysText = params.messages
      .filter((m) => m.role === 'system')
      .map((m) => m.content)
      .join('\n\n');
    bodyPayload = {
      model: params.candidate.modelId,
      max_tokens: params.maxTokens ?? 1024,
      ...(sysText ? { system: sysText } : {}),
      messages: params.messages
        .filter((m) => m.role !== 'system')
        .map((m) => ({
          role: m.role === 'assistant' ? 'assistant' : 'user',
          content: m.content,
        })),
    };
  } else if (params.provider.format === 'gemini_native') {
    url = `${base}/models/${encodeURIComponent(params.candidate.modelId)}:generateContent`;
    if (apiKey) headers['x-goog-api-key'] = apiKey;
    bodyPayload = {
      contents: params.messages
        .filter((m) => m.role !== 'system')
        .map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content }],
        })),
    };
  } else if (params.provider.format === 'openai_responses') {
    url = base.endsWith('/v1') ? `${base}/responses` : `${base}/v1/responses`;
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
    bodyPayload = {
      model: params.candidate.modelId,
      input: params.messages.map((m) => `${m.role.toUpperCase()}: ${m.content}`).join('\n\n'),
    };
  } else {
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  }

  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(bodyPayload),
      signal: AbortSignal.timeout(25_000),
    });
    const rawText = await resp.text();
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      parsed = {};
    }

    if (!resp.ok) {
      const errMsg =
        (parsed.error as { message?: string } | undefined)?.message ||
        rawText.slice(0, 200) ||
        `HTTP ${resp.status}`;
      return { ok: false, statusCode: resp.status, error: errMsg };
    }

    // Normalize across all 5 wire formats
    let replyText = '';
    const choices = parsed.choices as Array<{ message?: { content?: string }; text?: string }> | undefined;
    if (Array.isArray(choices) && choices[0]) {
      replyText = String(choices[0].message?.content ?? choices[0].text ?? '');
    } else if (Array.isArray(parsed.content)) {
      replyText = (parsed.content as Array<{ text?: string }>).map((b) => b.text ?? '').join('\n');
    } else if (parsed.message && typeof (parsed.message as { content?: string }).content === 'string') {
      replyText = String((parsed.message as { content?: string }).content);
    } else if (typeof parsed.output_text === 'string') {
      replyText = parsed.output_text;
    } else if (Array.isArray(parsed.candidates)) {
      const firstCand = (parsed.candidates as Array<{ content?: { parts?: Array<{ text?: string }> } }>)[0];
      replyText = (firstCand?.content?.parts ?? []).map((p) => p.text ?? '').join('\n');
    } else {
      replyText = rawText.slice(0, 1200);
    }

    return { ok: true, statusCode: resp.status, text: replyText.trim() || '(пустой ответ upstream)' };
  } catch (err) {
    return { ok: false, statusCode: 502, error: (err as Error).message };
  }
}

export async function executeOmniRouteChatCompletion(params: {
  providers: LlmProviderProfile[];
  models: LlmModelEntry[];
  omniState: OmniRoutePersistedState;
  accounts: OmniSwitchAccountLike[];
  privacyScope: PrivacyScope;
  requestedModel?: string;
  strategy?: OmniRouteStrategy;
  messages: OmniRouteChatMessage[];
  temperature?: number;
  maxTokens?: number;
  simulateFirst429?: boolean;
  dryRunOnly?: boolean;
  env?: Record<string, string | undefined>;
}): Promise<{
  ok: boolean;
  httpStatus: number;
  completion: Record<string, unknown>;
  routeLog: OmniRouteRouteLogEntry;
}> {
  const started = Date.now();
  const requestedModel = String(params.requestedModel || params.omniState.config.defaultCombo || 'omniroute/auto');

  const compression = params.omniState.config.rtkPreCompress
    ? compressMessagesForOmniRoute(params.messages)
    : {
        messages: params.messages,
        originalChars: params.messages.reduce((acc, m) => acc + m.content.length, 0),
        compressedChars: params.messages.reduce((acc, m) => acc + m.content.length, 0),
        savedPct: 0,
        removedLinesCount: 0,
      };

  // Optional external cheaper-inference/OmniRoute daemon forwarding
  if (!params.dryRunOnly && !params.simulateFirst429 && params.omniState.config.preferExternalDaemon) {
    const extSafe = isSafeOmniRouteExternalUrl(params.omniState.config.externalGatewayUrl);
    if (extSafe.ok && (extSafe.isLoopback || params.privacyScope === 'STANDARD_CLOUD_ALLOWED')) {
      const extUrl = extSafe.normalized.endsWith('/v1')
        ? `${extSafe.normalized}/chat/completions`
        : `${extSafe.normalized}/v1/chat/completions`;
      try {
        const extT0 = Date.now();
        const extHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
        const extKey = String((params.env ?? process.env).OMNIROUTE_API_KEY ?? '').trim();
        if (extKey) extHeaders.Authorization = `Bearer ${extKey}`;

        const extResp = await fetch(extUrl, {
          method: 'POST',
          headers: extHeaders,
          body: JSON.stringify({
            model: requestedModel,
            messages: compression.messages,
            temperature: params.temperature ?? 0.3,
            max_tokens: params.maxTokens ?? 1024,
            stream: false,
          }),
          signal: AbortSignal.timeout(12_000),
        });
        if (extResp.ok) {
          const extJson = (await extResp.json()) as Record<string, unknown>;
          const latencyMs = Date.now() - started;
          const logEntry: OmniRouteRouteLogEntry = {
            id: `rt-${crypto.randomBytes(4).toString('hex')}`,
            at: new Date().toISOString(),
            requestedModel,
            strategy: params.strategy ?? params.omniState.config.strategy,
            selectedProviderId: 'prov-omniroute',
            selectedModelId: requestedModel,
            attempts: [
              {
                providerId: 'prov-omniroute',
                modelId: requestedModel,
                ok: true,
                statusCode: extResp.status,
                latencyMs: Date.now() - extT0,
              },
            ],
            failoverTriggered: false,
            rtkSavedPct: compression.savedPct,
            latencyMs,
            mode: 'external_daemon',
          };
          params.omniState.recentLogs.unshift(logEntry);
          if (params.omniState.recentLogs.length > 40) params.omniState.recentLogs.length = 40;
          return {
            ok: true,
            httpStatus: 200,
            completion: {
              ...extJson,
              omniroute: {
                routeId: logEntry.id,
                mode: 'external_daemon',
                rtkSavedPct: compression.savedPct,
              },
            },
            routeLog: logEntry,
          };
        }
      } catch {
        // External OmniRoute daemon offline -> automatically fall through to embedded orchestrator
      }
    }
  }

  const frankPlan = runOmniRouteFrankensteinPlan({
    providers: params.providers,
    models: params.models,
    omniState: params.omniState,
    accounts: params.accounts,
    privacyScope: params.privacyScope,
    requestedCombo: requestedModel,
    strategy: params.strategy,
    sampleMessages: compression.messages,
  });

  const chain = frankPlan.fallbackChain;
  const provMap = new Map(params.providers.map((p) => [p.id, p]));
  const attempts: OmniRouteRouteLogEntry['attempts'] = [];

  if (chain.length === 0) {
    const errText =
      'Нет доступных провайдеров в цепочке OmniRoute (проверьте PrivacyGate, ENV-ключи или сбросьте Circuit Breakers).';
    const logEntry: OmniRouteRouteLogEntry = {
      id: `rt-${crypto.randomBytes(4).toString('hex')}`,
      at: new Date().toISOString(),
      requestedModel,
      strategy: frankPlan.effectiveStrategy,
      selectedProviderId: 'none',
      selectedModelId: 'none',
      attempts: [],
      failoverTriggered: false,
      rtkSavedPct: compression.savedPct,
      stickyIp: frankPlan.switchQuotaShield.stickyOutbound,
      latencyMs: Date.now() - started,
      mode: params.simulateFirst429 || params.dryRunOnly ? 'simulated_failover' : 'embedded_gateway',
    };
    params.omniState.recentLogs.unshift(logEntry);
    if (params.omniState.recentLogs.length > 40) params.omniState.recentLogs.length = 40;
    return {
      ok: false,
      httpStatus: 503,
      completion: { error: { message: errText, type: 'omniroute_no_candidates' }, frankenstein: frankPlan },
      routeLog: logEntry,
    };
  }

  let winner: OmniRouteCandidateScore | null = null;
  let winnerText = '';

  for (let i = 0; i < chain.length; i++) {
    const cand = chain[i];
    const prov = provMap.get(cand.providerId);
    if (!prov) continue;
    const attStart = Date.now();

    if (params.simulateFirst429 && i === 0) {
      const errMsg = 'Simulated HTTP 429 Too Many Requests (Quota Exhausted)';
      const attLat = 24;
      recordOmniRouteOutcome(params.omniState, cand.providerId, {
        ok: false,
        statusCode: 429,
        latencyMs: attLat,
        error: errMsg,
      });
      attempts.push({
        providerId: cand.providerId,
        modelId: cand.modelId,
        ok: false,
        statusCode: 429,
        latencyMs: attLat,
        error: errMsg,
      });
      continue;
    }

    if (params.dryRunOnly) {
      const attLat = 12;
      recordOmniRouteOutcome(params.omniState, cand.providerId, {
        ok: true,
        statusCode: 200,
        latencyMs: attLat,
      });
      attempts.push({
        providerId: cand.providerId,
        modelId: cand.modelId,
        ok: true,
        statusCode: 200,
        latencyMs: attLat,
      });
      winner = cand;
      winnerText = `[OmniRoute Dry-Run] Выбран маршрут ${cand.providerName} → ${cand.modelId} (score ${cand.score}, sticky ${frankPlan.switchQuotaShield.stickyOutbound}, RTK -${compression.savedPct}%).`;
      break;
    }

    const res = await callSingleCandidateUpstream({
      candidate: cand,
      provider: prov,
      messages: compression.messages,
      temperature: params.temperature,
      maxTokens: params.maxTokens,
      privacyScope: params.privacyScope,
      env: params.env,
    });
    const attLat = Date.now() - attStart;
    recordOmniRouteOutcome(params.omniState, cand.providerId, {
      ok: res.ok,
      statusCode: res.statusCode,
      latencyMs: attLat,
      error: res.error,
    });
    attempts.push({
      providerId: cand.providerId,
      modelId: cand.modelId,
      ok: res.ok,
      statusCode: res.statusCode,
      latencyMs: attLat,
      error: res.error,
    });

    if (res.ok && res.text) {
      winner = cand;
      winnerText = res.text;
      break;
    }
  }

  const totalLatencyMs = Date.now() - started;
  const failoverTriggered = attempts.length > 1 && attempts[0]?.ok === false;
  const logEntry: OmniRouteRouteLogEntry = {
    id: `rt-${crypto.randomBytes(4).toString('hex')}`,
    at: new Date().toISOString(),
    requestedModel,
    strategy: frankPlan.effectiveStrategy,
    selectedProviderId: winner?.providerId ?? chain[0].providerId,
    selectedModelId: winner?.modelId ?? chain[0].modelId,
    attempts,
    failoverTriggered,
    rtkSavedPct: compression.savedPct,
    stickyIp: frankPlan.switchQuotaShield.stickyOutbound,
    latencyMs: totalLatencyMs,
    mode: params.simulateFirst429 || params.dryRunOnly ? 'simulated_failover' : 'embedded_gateway',
  };
  params.omniState.recentLogs.unshift(logEntry);
  if (params.omniState.recentLogs.length > 40) params.omniState.recentLogs.length = 40;

  if (!winner) {
    return {
      ok: false,
      httpStatus: 502,
      completion: {
        error: {
          message: `Все кандидаты OmniRoute завершились ошибкой (${attempts.map((a) => `${a.providerId}:${a.statusCode ?? 'err'}`).join(', ')})`,
          type: 'omniroute_all_candidates_failed',
        },
        attempts,
        frankenstein: frankPlan,
      },
      routeLog: logEntry,
    };
  }

  const promptTokEst = Math.ceil(compression.compressedChars / 4);
  const compTokEst = Math.max(1, Math.ceil(winnerText.length / 4));

  return {
    ok: true,
    httpStatus: 200,
    completion: {
      id: `chatcmpl-${logEntry.id}`,
      object: 'chat.completion',
      created: Math.floor(Date.now() / 1000),
      model: winner.modelId,
      choices: [
        {
          index: 0,
          message: { role: 'assistant', content: winnerText },
          finish_reason: 'stop',
        },
      ],
      usage: {
        prompt_tokens: promptTokEst,
        completion_tokens: compTokEst,
        total_tokens: promptTokEst + compTokEst,
      },
      omniroute: {
        routeId: logEntry.id,
        requestedCombo: requestedModel,
        strategy: frankPlan.effectiveStrategy,
        providerId: winner.providerId,
        providerName: winner.providerName,
        failoverTriggered,
        attempts,
        rtkSavedPct: compression.savedPct,
        stickyOutbound: frankPlan.switchQuotaShield.stickyOutbound,
        accountLabel: frankPlan.switchQuotaShield.activeAccountLabel,
      },
    },
    routeLog: logEntry,
  };
}

export function generateOmniRouteStandaloneScript(appBaseUrl = 'http://127.0.0.1:3000', port = 20128): string {
  const cleanApp = appBaseUrl.replace(/\/+$/, '');
  return `#!/usr/bin/env node
// Standalone OmniRoute-compatible OpenAI Gateway Proxy (port ${port})
// Bridges local CLI coders (Claude Code, Codex CLI, Cursor, OpenCode) -> OmniAgents OS OmniRoute Gateway
// Usage: node scripts/omniroute-local-gateway.mjs
// Then set: OPENAI_BASE_URL=http://127.0.0.1:${port}/v1

import http from 'node:http';

const PORT = Number(process.env.OMNIROUTE_PORT || ${port});
const UPSTREAM = process.env.OMNIAGENTS_OMNIROUTE_URL || '${cleanApp}/api/omniroute/v1';

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', '*');
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const reqUrl = req.url || '/';
  const cleanSuffix = reqUrl.startsWith('/v1/') ? reqUrl.slice(3) : reqUrl === '/v1' ? '/models' : reqUrl;
  const target = UPSTREAM + (cleanSuffix.startsWith('/') ? cleanSuffix : '/' + cleanSuffix);

  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = Buffer.concat(chunks);

  try {
    const upstreamResp = await fetch(target, {
      method: req.method || 'GET',
      headers: {
        'Content-Type': req.headers['content-type'] || 'application/json',
        ...(req.headers.authorization ? { Authorization: req.headers.authorization } : {}),
      },
      ...(req.method !== 'GET' && req.method !== 'HEAD' ? { body } : {}),
    });
    const text = await upstreamResp.text();
    res.writeHead(upstreamResp.status, { 'Content-Type': upstreamResp.headers.get('content-type') || 'application/json' });
    res.end(text);
  } catch (err) {
    res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: String(err) }));
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log('[OmniRoute] OpenAI-compatible gateway listening on http://127.0.0.1:' + PORT + '/v1 -> ' + UPSTREAM);
});
`;
}

export function writeOmniRouteArtifacts(
  workspaceRoot: string,
  omniState: OmniRoutePersistedState,
  appBaseUrl = 'http://127.0.0.1:3000',
): { combosPath: string; scriptPath: string; hash: string } {
  const combosAbs = path.join(workspaceRoot, '.omni', 'omniroute-combos.json');
  const scriptAbs = path.join(workspaceRoot, 'scripts', 'omniroute-local-gateway.mjs');
  fs.mkdirSync(path.dirname(combosAbs), { recursive: true });
  fs.mkdirSync(path.dirname(scriptAbs), { recursive: true });

  const combosPayload = JSON.stringify(
    {
      schemaVersion: 'omniroute-combos/v1',
      defaultCombo: omniState.config.defaultCombo,
      strategy: omniState.config.strategy,
      externalGatewayUrl: omniState.config.externalGatewayUrl,
      combos: omniState.combos,
    },
    null,
    2,
  );
  fs.writeFileSync(combosAbs, combosPayload, 'utf-8');
  fs.writeFileSync(scriptAbs, generateOmniRouteStandaloneScript(appBaseUrl, 20128), 'utf-8');

  return {
    combosPath: '.omni/omniroute-combos.json',
    scriptPath: 'scripts/omniroute-local-gateway.mjs',
    hash: crypto.createHash('sha256').update(combosPayload).digest('hex').slice(0, 16),
  };
}

export interface OmniRouteComboBenchmarkRow {
  comboAlias: string;
  strategy: OmniRouteStrategy;
  description: string;
  eligibleCount: number;
  winnerProviderId: string | null;
  winnerProviderName: string | null;
  winnerModelId: string | null;
  winnerDisplayName: string | null;
  winnerIsLocal: boolean;
  winnerScore: number;
  costTier: number;
  ewmaLatencyMs: number;
  circuitStatus: CircuitBreakerStatus;
  rtkSavedPct: number;
  fallbackCount: number;
  blockedReason: string | null;
}

export interface OmniRouteComboBenchmarkResult {
  generatedAt: string;
  privacyScope: PrivacyScope;
  promptChars: number;
  estimatedTokens: number;
  rtkSavedPct: number;
  recommendedCombo: string;
  recommendedReason: string;
  rows: OmniRouteComboBenchmarkRow[];
  blake3: string;
}

/**
 * Evaluates all configured OmniRoute virtual combos side-by-side for a prompt
 * under current Circuit Breakers, ENV availability, and PrivacyGate rules.
 */
export function runOmniRouteComboBenchmark(params: {
  omniState: OmniRoutePersistedState;
  providers: LlmProviderProfile[];
  models: LlmModelEntry[];
  privacyScope: PrivacyScope;
  prompt: string;
  nowMs?: number;
  env?: Record<string, string | undefined>;
}): OmniRouteComboBenchmarkResult {
  const promptText = String(params.prompt ?? '').trim() || 'Оптимизируй архитектуру и проверь тесты проекта';
  const compression = params.omniState.config.rtkPreCompress
    ? compressMessagesForOmniRoute([{ role: 'user', content: promptText }])
    : {
        messages: [{ role: 'user' as const, content: promptText }],
        originalChars: promptText.length,
        compressedChars: promptText.length,
        savedPct: 0,
        removedLinesCount: 0,
      };
  const estTokens = Math.max(256, Math.ceil(compression.compressedChars / 3.8));
  const combos = params.omniState.combos.length > 0 ? params.omniState.combos : DEFAULT_OMNIROUTE_COMBOS;

  const rows: OmniRouteComboBenchmarkRow[] = combos.map((combo) => {
    const scored = scoreOmniRouteCandidates({
      providers: params.providers,
      models: params.models,
      omniState: params.omniState,
      privacyScope: params.privacyScope,
      requestedModel: combo.alias,
      strategy: combo.strategy,
      estimatedPromptTokens: estTokens,
      nowMs: params.nowMs,
      env: params.env,
    });
    const eligible = scored.candidates.filter((c) => c.eligible);
    const winner = eligible[0] ?? null;
    const firstBlocked = scored.candidates.find((c) => !c.eligible)?.exclusionReason ?? null;

    return {
      comboAlias: combo.alias,
      strategy: combo.strategy,
      description: combo.description,
      eligibleCount: eligible.length,
      winnerProviderId: winner?.providerId ?? null,
      winnerProviderName: winner?.providerName ?? null,
      winnerModelId: winner?.modelId ?? null,
      winnerDisplayName: winner?.displayName ?? null,
      winnerIsLocal: winner?.isLocal ?? false,
      winnerScore: winner?.score ?? -100,
      costTier: winner?.costTier ?? 0,
      ewmaLatencyMs: winner?.ewmaLatencyMs ?? 0,
      circuitStatus: winner?.circuitStatus ?? 'open',
      rtkSavedPct: combo.rtkCompressEnabled ? compression.savedPct : 0,
      fallbackCount: Math.max(0, eligible.length - 1),
      blockedReason: winner ? null : firstBlocked || 'Нет доступных провайдеров',
    };
  });

  const bestRow =
    [...rows]
      .filter((r) => r.winnerModelId !== null)
      .sort((a, b) => b.winnerScore - a.winnerScore)[0] ?? rows[0];

  const recommendedCombo = bestRow?.comboAlias ?? 'omniroute/auto';
  const recommendedReason = bestRow?.winnerModelId
    ? `${bestRow.winnerDisplayName ?? bestRow.winnerModelId} (${bestRow.winnerProviderName}) · score ${bestRow.winnerScore} · ${bestRow.ewmaLatencyMs} мс`
    : 'Нет доступных кандидатов под текущими ограничениями PrivacyGate / ENV.';

  const digestSource = rows.map((r) => `${r.comboAlias}:${r.winnerModelId ?? 'none'}:${r.winnerScore}`).join('|');

  return {
    generatedAt: new Date(params.nowMs ?? Date.now()).toISOString(),
    privacyScope: params.privacyScope,
    promptChars: promptText.length,
    estimatedTokens: estTokens,
    rtkSavedPct: compression.savedPct,
    recommendedCombo,
    recommendedReason,
    rows,
    blake3: blake3Hex(digestSource),
  };
}

