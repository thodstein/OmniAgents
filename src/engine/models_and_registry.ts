import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { blake3Hex, PrivacyGate, type PrivacyScope } from './core_engine';

export type ApiWireFormat = 'openai_chat' | 'openai_responses' | 'anthropic_messages' | 'gemini_native' | 'ollama_chat';

export interface LlmProviderProfile {
  id: string;
  name: string;
  format: ApiWireFormat;
  baseUrl: string;
  envKey: string;
  isLocal: boolean;
  enabled: boolean;
  description: string;
  lastTestStatus?: 'ok' | 'error' | 'untested';
  lastTestLatencyMs?: number;
  lastTestDetail?: string;
}

export type ModelSlotRole = 'primary' | 'reasoning' | 'fast' | 'haiku' | 'sonnet' | 'opus' | 'local_tier0' | 'vision';

export interface LlmModelEntry {
  id: string;
  modelId: string;
  displayName: string;
  providerId: string;
  family: 'claude' | 'openai' | 'gemini' | 'qwen' | 'gemma' | 'deepseek' | 'llama' | 'custom';
  contextWindow: number;
  maxOutputTokens: number;
  supportsThinking: boolean;
  supportsVision: boolean;
  supportsTools: boolean;
  roles: ModelSlotRole[];
  targetCoders: string[]; // ['all'] or subset of CODER_IDS
  enabled: boolean;
  antigravityAlias?: string;
  vramEstimateMb?: number;
}

export interface AntigravityProxyConfig {
  enabled: boolean;
  port: number;
  cloudCodeHost: string;
  defaultProviderId: string;
  defaultModelId: string;
  interceptCatalog: boolean;
  preserveNativeModels: boolean;
  requestsServed: number;
  lastRequestAt: string | null;
  lastTargetModel: string | null;
}

export interface CoderModelSlotConfig {
  coderId: string;
  coderName: string;
  primaryModelId: string;
  reasoningModelId: string;
  fastModelId: string;
  localFallbackModelId: string;
  overrideProviderId?: string;
}

export const ALL_9_CODER_IDS = [
  'omnicoder',
  'opencode',
  'claude_code',
  'openai_codex',
  'gemini_cli',
  'google_ai_studio',
  'google_antigravity',
  'local_omnimodels',
  'cursor_windsurf',
] as const;

export const DEFAULT_PROVIDERS: LlmProviderProfile[] = [
  {
    id: 'prov-anthropic',
    name: 'Anthropic API (Claude)',
    format: 'anthropic_messages',
    baseUrl: 'https://api.anthropic.com',
    envKey: 'ANTHROPIC_API_KEY',
    isLocal: false,
    enabled: true,
    description: 'Прямой API Claude 4.5 / 4.6 или через cc-switch / RoadShield proxy',
    lastTestStatus: 'untested',
  },
  {
    id: 'prov-openai',
    name: 'OpenAI / Codex API',
    format: 'openai_responses',
    baseUrl: 'https://api.openai.com/v1',
    envKey: 'OPENAI_API_KEY',
    isLocal: false,
    enabled: true,
    description: 'GPT-5 / Codex CLI Responses & Chat Completions API',
    lastTestStatus: 'untested',
  },
  {
    id: 'prov-gemini',
    name: 'Google AI Studio / Gemini',
    format: 'gemini_native',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    envKey: 'GEMINI_API_KEY',
    isLocal: false,
    enabled: true,
    description: 'Gemini 2.5 Pro / Flash + Gemini CLI OAuth/Key',
    lastTestStatus: 'untested',
  },
  {
    id: 'prov-antigravity-proxy',
    name: 'Antigravity Add-Model Proxy (CLOUD_CODE_URL)',
    format: 'openai_chat',
    baseUrl: 'http://127.0.0.1:50999',
    envKey: 'OMNI_ANTIGRAVITY_TOKEN',
    isLocal: true,
    enabled: true,
    description: 'Локальный перехватчик CLOUD_CODE_URL (vahapogut/antigravity-add-model): подменяет список моделей в Antigravity IDE и маршрутизирует в любой провайдер',
    lastTestStatus: 'untested',
  },
  {
    id: 'prov-ollama',
    name: 'Ollama Local Server',
    format: 'ollama_chat',
    baseUrl: 'http://127.0.0.1:11434',
    envKey: 'OLLAMA_HOST',
    isLocal: true,
    enabled: true,
    description: 'Локальные LLM через Ollama (Qwen2.5-Coder, Gemma3, DeepSeek-R1) — работает даже в AIRGAPPED_LOCAL_ONLY',
    lastTestStatus: 'untested',
  },
  {
    id: 'prov-llamacpp',
    name: 'llama.cpp RTX 3060 (5.2 ГБ cap)',
    format: 'openai_chat',
    baseUrl: 'http://127.0.0.1:8080/v1',
    envKey: 'LLAMACPP_API_KEY',
    isLocal: true,
    enabled: true,
    description: 'Локальный llama-server с горячими --lora адаптерами OmniDistill',
    lastTestStatus: 'untested',
  },
  {
    id: 'prov-openrouter',
    name: 'OpenRouter Multi-Model',
    format: 'openai_chat',
    baseUrl: 'https://openrouter.ai/api/v1',
    envKey: 'OPENROUTER_API_KEY',
    isLocal: false,
    enabled: true,
    description: 'Универсальный шлюз к DeepSeek, Qwen3-Coder, Claude, Llama через OpenAI-совместимый API',
    lastTestStatus: 'untested',
  },
  {
    id: 'prov-deepseek',
    name: 'DeepSeek Direct API',
    format: 'openai_chat',
    baseUrl: 'https://api.deepseek.com/v1',
    envKey: 'DEEPSEEK_API_KEY',
    isLocal: false,
    enabled: true,
    description: 'DeepSeek-V3 / DeepSeek-R1 Reasoner напрямую',
    lastTestStatus: 'untested',
  },
  {
    id: 'prov-omniroute',
    name: 'OmniRoute Universal AI Gateway',
    format: 'openai_chat',
    baseUrl: 'http://127.0.0.1:3000/api/omniroute/v1',
    envKey: 'OMNIROUTE_API_KEY',
    isLocal: true,
    enabled: true,
    description: 'OpenAI-совместимый шлюз OmniRoute (Virtual Combos, 429 Circuit Breaker, Auto-Failover и RTK-сжатие)',
    lastTestStatus: 'untested',
  },
];

export const DEFAULT_MODELS: LlmModelEntry[] = [
  {
    id: 'mdl-claude-sonnet',
    modelId: 'claude-sonnet-4-6',
    displayName: 'Claude Sonnet 4.6',
    providerId: 'prov-anthropic',
    family: 'claude',
    contextWindow: 200_000,
    maxOutputTokens: 16_384,
    supportsThinking: true,
    supportsVision: true,
    supportsTools: true,
    roles: ['primary', 'sonnet'],
    targetCoders: ['all'],
    enabled: true,
    antigravityAlias: 'omni-claude-sonnet-4.6',
  },
  {
    id: 'mdl-claude-opus',
    modelId: 'claude-opus-4-6',
    displayName: 'Claude Opus 4.6 (Architect)',
    providerId: 'prov-anthropic',
    family: 'claude',
    contextWindow: 200_000,
    maxOutputTokens: 32_768,
    supportsThinking: true,
    supportsVision: true,
    supportsTools: true,
    roles: ['reasoning', 'opus'],
    targetCoders: ['claude_code', 'google_antigravity', 'opencode', 'cursor_windsurf'],
    enabled: true,
    antigravityAlias: 'omni-claude-opus-4.6',
  },
  {
    id: 'mdl-claude-haiku',
    modelId: 'claude-haiku-4-5',
    displayName: 'Claude Haiku 4.5 (Fast)',
    providerId: 'prov-anthropic',
    family: 'claude',
    contextWindow: 200_000,
    maxOutputTokens: 8_192,
    supportsThinking: false,
    supportsVision: true,
    supportsTools: true,
    roles: ['fast', 'haiku'],
    targetCoders: ['claude_code', 'opencode'],
    enabled: true,
    antigravityAlias: 'omni-claude-haiku-4.5',
  },
  {
    id: 'mdl-codex-53',
    modelId: 'gpt-5.3-codex',
    displayName: 'GPT-5.3 Codex',
    providerId: 'prov-openai',
    family: 'openai',
    contextWindow: 256_000,
    maxOutputTokens: 32_768,
    supportsThinking: true,
    supportsVision: true,
    supportsTools: true,
    roles: ['primary', 'reasoning'],
    targetCoders: ['openai_codex', 'google_antigravity', 'opencode', 'cursor_windsurf'],
    enabled: true,
    antigravityAlias: 'omni-gpt-5.3-codex',
  },
  {
    id: 'mdl-gemini-pro',
    modelId: 'gemini-2.5-pro',
    displayName: 'Gemini 2.5 Pro',
    providerId: 'prov-gemini',
    family: 'gemini',
    contextWindow: 1_048_576,
    maxOutputTokens: 65_536,
    supportsThinking: true,
    supportsVision: true,
    supportsTools: true,
    roles: ['primary', 'reasoning', 'vision'],
    targetCoders: ['gemini_cli', 'google_ai_studio', 'google_antigravity', 'opencode'],
    enabled: true,
    antigravityAlias: 'omni-gemini-2.5-pro',
  },
  {
    id: 'mdl-gemini-flash',
    modelId: 'gemini-2.5-flash',
    displayName: 'Gemini 2.5 Flash (Tier 1)',
    providerId: 'prov-gemini',
    family: 'gemini',
    contextWindow: 1_048_576,
    maxOutputTokens: 32_768,
    supportsThinking: true,
    supportsVision: true,
    supportsTools: true,
    roles: ['fast'],
    targetCoders: ['gemini_cli', 'google_ai_studio', 'google_antigravity', 'omnicoder'],
    enabled: true,
    antigravityAlias: 'omni-gemini-2.5-flash',
  },
  {
    id: 'mdl-qwen-local',
    modelId: 'qwen2.5-coder:7b-instruct-q4_K_M',
    displayName: 'Qwen2.5-Coder 7B Q4_K_M (Local)',
    providerId: 'prov-llamacpp',
    family: 'qwen',
    contextWindow: 32_768,
    maxOutputTokens: 4_096,
    supportsThinking: false,
    supportsVision: false,
    supportsTools: true,
    roles: ['local_tier0', 'fast'],
    targetCoders: ['all'],
    enabled: true,
    antigravityAlias: 'omni-local-qwen2.5-coder-7b',
    vramEstimateMb: 4650,
  },
  {
    id: 'mdl-gemma3-local',
    modelId: 'gemma3:4b-it-q4_K_M',
    displayName: 'Gemma 3 4B IT Q4_K_M (Airgap)',
    providerId: 'prov-ollama',
    family: 'gemma',
    contextWindow: 32_768,
    maxOutputTokens: 4_096,
    supportsThinking: false,
    supportsVision: true,
    supportsTools: true,
    roles: ['local_tier0', 'haiku'],
    targetCoders: ['all'],
    enabled: true,
    antigravityAlias: 'omni-local-gemma3-4b',
    vramEstimateMb: 3100,
  },
  {
    id: 'mdl-deepseek-r1',
    modelId: 'deepseek-reasoner',
    displayName: 'DeepSeek R1 Reasoner',
    providerId: 'prov-deepseek',
    family: 'deepseek',
    contextWindow: 128_000,
    maxOutputTokens: 16_384,
    supportsThinking: true,
    supportsVision: false,
    supportsTools: true,
    roles: ['reasoning'],
    targetCoders: ['google_antigravity', 'opencode', 'claude_code', 'cursor_windsurf'],
    enabled: true,
    antigravityAlias: 'omni-deepseek-r1',
  },
  {
    id: 'mdl-omniroute-auto',
    modelId: 'omniroute/auto',
    displayName: 'OmniRoute Auto (Smart Failover)',
    providerId: 'prov-omniroute',
    family: 'custom',
    contextWindow: 256_000,
    maxOutputTokens: 32_768,
    supportsThinking: true,
    supportsVision: true,
    supportsTools: true,
    roles: ['primary', 'reasoning'],
    targetCoders: ['all'],
    enabled: true,
    antigravityAlias: 'omniroute-auto',
  },
  {
    id: 'mdl-omniroute-coding',
    modelId: 'omniroute/coding-best',
    displayName: 'OmniRoute Coding Best (Combo)',
    providerId: 'prov-omniroute',
    family: 'custom',
    contextWindow: 256_000,
    maxOutputTokens: 32_768,
    supportsThinking: true,
    supportsVision: true,
    supportsTools: true,
    roles: ['primary', 'sonnet'],
    targetCoders: ['all'],
    enabled: true,
    antigravityAlias: 'omniroute-coding-best',
  },
  {
    id: 'mdl-omniroute-local',
    modelId: 'omniroute/local-first',
    displayName: 'OmniRoute Local First (0 ₽ Airgap)',
    providerId: 'prov-omniroute',
    family: 'custom',
    contextWindow: 65_536,
    maxOutputTokens: 8_192,
    supportsThinking: false,
    supportsVision: true,
    supportsTools: true,
    roles: ['local_tier0', 'fast'],
    targetCoders: ['all'],
    enabled: true,
    antigravityAlias: 'omniroute-local-first',
  },
];

export const DEFAULT_CODER_SLOTS: CoderModelSlotConfig[] = [
  { coderId: 'omnicoder', coderName: 'OmniCoder (Local Rust)', primaryModelId: 'qwen2.5-coder:7b-instruct-q4_K_M', reasoningModelId: 'deepseek-reasoner', fastModelId: 'gemma3:4b-it-q4_K_M', localFallbackModelId: 'qwen2.5-coder:7b-instruct-q4_K_M' },
  { coderId: 'claude_code', coderName: 'Claude Code', primaryModelId: 'claude-sonnet-4-6', reasoningModelId: 'claude-opus-4-6', fastModelId: 'claude-haiku-4-5', localFallbackModelId: 'qwen2.5-coder:7b-instruct-q4_K_M' },
  { coderId: 'openai_codex', coderName: 'OpenAI Codex CLI', primaryModelId: 'gpt-5.3-codex', reasoningModelId: 'gpt-5.3-codex', fastModelId: 'gemini-2.5-flash', localFallbackModelId: 'qwen2.5-coder:7b-instruct-q4_K_M' },
  { coderId: 'google_antigravity', coderName: 'Google Antigravity IDE', primaryModelId: 'omni-claude-sonnet-4.6', reasoningModelId: 'omni-deepseek-r1', fastModelId: 'omni-gemini-2.5-flash', localFallbackModelId: 'omni-local-qwen2.5-coder-7b' },
  { coderId: 'gemini_cli', coderName: 'Gemini CLI', primaryModelId: 'gemini-2.5-pro', reasoningModelId: 'gemini-2.5-pro', fastModelId: 'gemini-2.5-flash', localFallbackModelId: 'gemma3:4b-it-q4_K_M' },
  { coderId: 'opencode', coderName: 'OpenCode', primaryModelId: 'claude-sonnet-4-6', reasoningModelId: 'deepseek-reasoner', fastModelId: 'claude-haiku-4-5', localFallbackModelId: 'qwen2.5-coder:7b-instruct-q4_K_M' },
  { coderId: 'cursor_windsurf', coderName: 'Cursor / Windsurf', primaryModelId: 'claude-sonnet-4-6', reasoningModelId: 'gpt-5.3-codex', fastModelId: 'gemini-2.5-flash', localFallbackModelId: 'qwen2.5-coder:7b-instruct-q4_K_M' },
  { coderId: 'google_ai_studio', coderName: 'Google AI Studio', primaryModelId: 'gemini-2.5-pro', reasoningModelId: 'gemini-2.5-pro', fastModelId: 'gemini-2.5-flash', localFallbackModelId: 'gemma3:4b-it-q4_K_M' },
  { coderId: 'local_omnimodels', coderName: 'Local OmniModels (RTX 3060)', primaryModelId: 'qwen2.5-coder:7b-instruct-q4_K_M', reasoningModelId: 'gemma3:4b-it-q4_K_M', fastModelId: 'gemma3:4b-it-q4_K_M', localFallbackModelId: 'gemma3:4b-it-q4_K_M' },
];

export const DEFAULT_ANTIGRAVITY_PROXY: AntigravityProxyConfig = {
  enabled: true,
  port: 50999,
  cloudCodeHost: '127.0.0.1',
  defaultProviderId: 'prov-ollama',
  defaultModelId: 'qwen2.5-coder:7b-instruct-q4_K_M',
  interceptCatalog: true,
  preserveNativeModels: true,
  requestsServed: 0,
  lastRequestAt: null,
  lastTargetModel: null,
};

export function isLocalLoopbackUrl(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    const h = parsed.hostname.toLowerCase();
    return h === '127.0.0.1' || h === 'localhost' || h === '::1';
  } catch {
    return false;
  }
}

export function buildAntigravityCatalogPayload(
  providers: LlmProviderProfile[],
  models: LlmModelEntry[],
  proxyCfg: AntigravityProxyConfig,
): {
  cloudCodeFetchAvailableModels: { models: Record<string, unknown>; defaultAgentModelId: string };
  openAiModelsList: { object: 'list'; data: Array<Record<string, unknown>> };
} {
  const providerMap = new Map(providers.map((p) => [p.id, p]));
  const agyModels = models.filter(
    (m) => m.enabled && (m.targetCoders.includes('all') || m.targetCoders.includes('google_antigravity')),
  );

  const cloudCodeModels: Record<string, unknown> = {};
  const openAiList: Array<Record<string, unknown>> = [];

  if (proxyCfg.preserveNativeModels) {
    cloudCodeModels['MODEL_PLACEHOLDER_M26'] = {
      displayName: 'Gemini 2.5 Pro (Native Cloud Code)',
      model: 'MODEL_PLACEHOLDER_M26',
      maxTokens: 65536,
      recommended: false,
      supportsImages: true,
      supportsThinking: true,
    };
  }

  for (const m of agyModels) {
    const prov = providerMap.get(m.providerId);
    const key = m.antigravityAlias || m.modelId;
    cloudCodeModels[key] = {
      displayName: `${m.displayName} [${prov?.name.split(' ')[0] ?? m.providerId}]`,
      model: key,
      upstreamModelId: m.modelId,
      upstreamProviderId: m.providerId,
      upstreamBaseUrl: prov?.baseUrl ?? '',
      upstreamFormat: prov?.format ?? 'openai_chat',
      maxTokens: m.maxOutputTokens,
      contextWindow: m.contextWindow,
      supportsImages: m.supportsVision,
      supportsThinking: m.supportsThinking,
      supportsTools: m.supportsTools,
      recommended: m.roles.includes('primary'),
      quotaInfo: { remainingFraction: 1.0, resetTime: '2099-01-01T00:00:00Z' },
    };
    openAiList.push({
      id: key,
      object: 'model',
      created: 1735600000,
      owned_by: prov?.id ?? 'omniagents',
      upstream_model: m.modelId,
      context_length: m.contextWindow,
    });
  }

  const defaultEntry = agyModels.find((m) => m.modelId === proxyCfg.defaultModelId) ?? agyModels[0];
  return {
    cloudCodeFetchAvailableModels: {
      models: cloudCodeModels,
      defaultAgentModelId: defaultEntry ? (defaultEntry.antigravityAlias || defaultEntry.modelId) : 'MODEL_PLACEHOLDER_M26',
    },
    openAiModelsList: {
      object: 'list',
      data: openAiList,
    },
  };
}

export function translateCloudCodeToUpstream(
  body: Record<string, unknown>,
  targetProvider: LlmProviderProfile,
  targetModelId: string,
): { path: string; payload: Record<string, unknown> } {
  // Normalize messages from either Cloud Code (contents), OpenAI (messages), or raw prompt
  const messages: Array<{ role: string; content: string }> = [];
  if (typeof body.systemInstruction === 'string' && body.systemInstruction.trim()) {
    messages.push({ role: 'system', content: body.systemInstruction });
  } else if (body.systemInstruction && typeof body.systemInstruction === 'object') {
    const parts = (body.systemInstruction as { parts?: Array<{ text?: string }> }).parts ?? [];
    const txt = parts.map((p) => p.text ?? '').join('\n').trim();
    if (txt) messages.push({ role: 'system', content: txt });
  }

  if (Array.isArray(body.messages)) {
    for (const msg of body.messages) {
      if (msg && typeof msg === 'object') {
        const m = msg as { role?: string; content?: unknown };
        const txt = typeof m.content === 'string' ? m.content : JSON.stringify(m.content ?? '');
        messages.push({ role: String(m.role ?? 'user'), content: txt });
      }
    }
  } else if (Array.isArray(body.contents)) {
    for (const c of body.contents) {
      if (c && typeof c === 'object') {
        const item = c as { role?: string; parts?: Array<{ text?: string }> };
        const txt = Array.isArray(item.parts) ? item.parts.map((p) => p.text ?? '').join('\n') : '';
        messages.push({ role: item.role === 'model' ? 'assistant' : (item.role ?? 'user'), content: txt });
      }
    }
  } else if (typeof body.prompt === 'string') {
    messages.push({ role: 'user', content: body.prompt });
  }
  if (messages.length === 0) {
    messages.push({ role: 'user', content: 'ping' });
  }

  if (targetProvider.format === 'anthropic_messages') {
    const sys = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n');
    const chat = messages.filter((m) => m.role !== 'system').map((m) => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: m.content,
    }));
    return {
      path: '/v1/messages',
      payload: {
        model: targetModelId,
        max_tokens: Number(body.max_tokens ?? 4096),
        ...(sys ? { system: sys } : {}),
        messages: chat.length ? chat : [{ role: 'user', content: 'ping' }],
      },
    };
  }

  if (targetProvider.format === 'ollama_chat') {
    return {
      path: '/api/chat',
      payload: {
        model: targetModelId,
        stream: false,
        messages,
      },
    };
  }

  if (targetProvider.format === 'gemini_native') {
    return {
      path: `/models/${encodeURIComponent(targetModelId)}:generateContent`,
      payload: {
        contents: messages
          .filter((m) => m.role !== 'system')
          .map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
      },
    };
  }

  // OpenAI Chat / Responses compatible
  return {
    path: targetProvider.format === 'openai_responses' ? '/responses' : '/chat/completions',
    payload:
      targetProvider.format === 'openai_responses'
        ? { model: targetModelId, input: messages }
        : { model: targetModelId, messages, stream: false },
  };
}

export interface CompiledCoderModelFile {
  relPath: string;
  content: string;
  purpose: string;
  bytes: number;
  blake3: string;
}

export function compileModelsForCoder(
  coderId: string,
  providers: LlmProviderProfile[],
  models: LlmModelEntry[],
  slots: CoderModelSlotConfig[],
  proxyCfg: AntigravityProxyConfig,
): {
  coderId: string;
  activeModelsCount: number;
  providersCount: number;
  files: CompiledCoderModelFile[];
} {
  const provMap = new Map(providers.map((p) => [p.id, p]));
  const eligibleModels = models.filter(
    (m) => m.enabled && (m.targetCoders.includes('all') || m.targetCoders.includes(coderId)),
  );
  const slot = slots.find((s) => s.coderId === coderId) ?? slots[0];
  const primaryModel = eligibleModels.find((m) => m.modelId === slot?.primaryModelId || m.antigravityAlias === slot?.primaryModelId) ?? eligibleModels[0] ?? models[0];
  const primaryProv = primaryModel ? provMap.get(primaryModel.providerId) : providers[0];

  const files: CompiledCoderModelFile[] = [];
  const push = (relPath: string, content: string, purpose: string) => {
    files.push({
      relPath,
      content,
      purpose,
      bytes: Buffer.byteLength(content, 'utf8'),
      blake3: blake3Hex(content),
    });
  };

  if (coderId === 'google_antigravity') {
    const catalog = buildAntigravityCatalogPayload(providers, eligibleModels, proxyCfg);
    const proxyUrl = `http://${proxyCfg.cloudCodeHost}:${proxyCfg.port}`;
    push(
      '.agent/antigravity-add-model.json',
      JSON.stringify(
        {
          cloudCodeUrl: proxyUrl,
          proxyPort: proxyCfg.port,
          defaultModel: slot?.primaryModelId ?? catalog.cloudCodeFetchAvailableModels.defaultAgentModelId,
          models: catalog.cloudCodeFetchAvailableModels.models,
          providers: providers.filter((p) => p.enabled).map((p) => ({ id: p.id, name: p.name, format: p.format, baseUrl: p.baseUrl, envKey: p.envKey })),
        },
        null,
        2,
      ),
      'Каталог кастомных моделей и провайдеров для Antigravity Add-Model Proxy',
    );
    push(
      '.agent/launch-antigravity.ps1',
      [
        '# OmniAgents OS + antigravity-add-model (vahapogut/antigravity-add-model pattern)',
        `$env:CLOUD_CODE_URL = "${proxyUrl}"`,
        `$env:ANTIGRAVITY_CLOUD_CODE_URL = "${proxyUrl}"`,
        `Write-Host "CLOUD_CODE_URL -> $env:CLOUD_CODE_URL (${eligibleModels.length} моделей активно)"`,
        'Start-Process "antigravity" -ArgumentList "."',
        '',
      ].join('\n'),
      'PowerShell лаунчер Antigravity IDE с перехватом CLOUD_CODE_URL',
    );
    push(
      '.agent/launch-antigravity.sh',
      [
        '#!/usr/bin/env bash',
        'set -euo pipefail',
        `export CLOUD_CODE_URL="${proxyUrl}"`,
        `export ANTIGRAVITY_CLOUD_CODE_URL="${proxyUrl}"`,
        `echo "Antigravity CLOUD_CODE_URL=${proxyUrl} (${eligibleModels.length} моделей)"`,
        'exec antigravity .',
        '',
      ].join('\n'),
      'Bash лаунчер Antigravity IDE с CLOUD_CODE_URL',
    );
  } else if (coderId === 'claude_code') {
    const haiku = eligibleModels.find((m) => m.roles.includes('haiku'))?.modelId ?? slot?.fastModelId ?? 'claude-haiku-4-5';
    const sonnet = eligibleModels.find((m) => m.roles.includes('sonnet'))?.modelId ?? primaryModel?.modelId ?? 'claude-sonnet-4-6';
    const opus = eligibleModels.find((m) => m.roles.includes('opus') || m.roles.includes('reasoning'))?.modelId ?? slot?.reasoningModelId ?? 'claude-opus-4-6';
    push(
      '.claude/settings.models.json',
      JSON.stringify(
        {
          env: {
            ANTHROPIC_BASE_URL: primaryProv?.baseUrl ?? 'https://api.anthropic.com',
            ANTHROPIC_MODEL: primaryModel?.modelId ?? sonnet,
            ANTHROPIC_DEFAULT_HAIKU_MODEL: haiku,
            ANTHROPIC_DEFAULT_SONNET_MODEL: sonnet,
            ANTHROPIC_DEFAULT_OPUS_MODEL: opus,
          },
          omniModelSlots: {
            primary: primaryModel?.modelId ?? sonnet,
            reasoning: opus,
            fast: haiku,
            localFallback: slot?.localFallbackModelId ?? 'qwen2.5-coder:7b-instruct-q4_K_M',
          },
          availableModels: eligibleModels.map((m) => ({
            id: m.modelId,
            provider: provMap.get(m.providerId)?.name ?? m.providerId,
            baseUrl: provMap.get(m.providerId)?.baseUrl,
            contextWindow: m.contextWindow,
          })),
        },
        null,
        2,
      ),
      'Claude Code слоты моделей (Haiku/Sonnet/Opus) + ANTHROPIC_BASE_URL (cc-switch parity)',
    );
  } else if (coderId === 'openai_codex') {
    const usedProvIds = Array.from(new Set(eligibleModels.map((m) => m.providerId)));
    const provSections = usedProvIds
      .map((pid) => provMap.get(pid))
      .filter((p): p is LlmProviderProfile => Boolean(p))
      .map((p) => {
        const key = p.id.replace(/[^a-zA-Z0-9_]/g, '_');
        return [
          `[model_providers.${key}]`,
          `name = "${p.name}"`,
          `base_url = "${p.baseUrl}"`,
          `env_key = "${p.envKey}"`,
          `wire_api = "${p.format === 'openai_responses' ? 'responses' : 'chat'}"`,
        ].join('\n');
      })
      .join('\n\n');
    const cleanProvKey = (primaryProv?.id ?? 'prov_openai').replace(/[^a-zA-Z0-9_]/g, '_');
    push(
      '.codex/models.toml',
      [
        '# Generated by OmniAgents OS Multi-Coder Model Injector',
        `model = "${primaryModel?.modelId ?? 'gpt-5.3-codex'}"`,
        `model_provider = "${cleanProvKey}"`,
        `model_reasoning_effort = "high"`,
        '',
        provSections,
        '',
        ...eligibleModels.map((m) => `# - ${m.modelId} (${m.contextWindow} ctx, ${m.providerId})`),
      ].join('\n'),
      'TOML конфигурация провайдеров [model_providers.*] и моделей OpenAI Codex CLI',
    );
  } else if (coderId === 'opencode') {
    const providerObj: Record<string, unknown> = {};
    for (const p of providers.filter((pr) => pr.enabled)) {
      const pModels = eligibleModels.filter((m) => m.providerId === p.id);
      if (pModels.length === 0) continue;
      const modelsRecord: Record<string, unknown> = {};
      for (const m of pModels) {
        modelsRecord[m.modelId] = {
          name: m.displayName,
          reasoning: m.supportsThinking,
          tool_call: m.supportsTools,
          attachment: m.supportsVision,
          limit: { context: m.contextWindow, output: m.maxOutputTokens },
        };
      }
      providerObj[p.id] = {
        npm: p.format === 'anthropic_messages' ? '@ai-sdk/anthropic' : p.format === 'gemini_native' ? '@ai-sdk/google' : '@ai-sdk/openai-compatible',
        name: p.name,
        options: { baseURL: p.baseUrl, apiKey: `{env:${p.envKey}}` },
        models: modelsRecord,
      };
    }
    push(
      'opencode.models.json',
      JSON.stringify(
        {
          $schema: 'https://opencode.ai/config.json',
          model: primaryModel ? `${primaryModel.providerId}/${primaryModel.modelId}` : 'prov-anthropic/claude-sonnet-4-6',
          small_model: slot?.fastModelId ?? 'gemini-2.5-flash',
          provider: providerObj,
        },
        null,
        2,
      ),
      'Конфиг кастомных провайдеров и моделей для OpenCode',
    );
  } else if (coderId === 'gemini_cli' || coderId === 'google_ai_studio') {
    push(
      coderId === 'gemini_cli' ? '.gemini/models.json' : 'ai_studio_models.json',
      JSON.stringify(
        {
          coder: coderId,
          primaryModel: slot?.primaryModelId ?? 'gemini-2.5-pro',
          fastModel: slot?.fastModelId ?? 'gemini-2.5-flash',
          localFallback: slot?.localFallbackModelId ?? 'gemma3:4b-it-q4_K_M',
          endpoints: providers.filter((p) => p.enabled).map((p) => ({
            id: p.id,
            name: p.name,
            baseUrl: p.baseUrl,
            format: p.format,
          })),
          models: eligibleModels.map((m) => ({
            modelId: m.modelId,
            displayName: m.displayName,
            contextWindow: m.contextWindow,
            maxOutputTokens: m.maxOutputTokens,
            thinking: m.supportsThinking,
          })),
        },
        null,
        2,
      ),
      `Каталог моделей и endpoint-провайдеров для ${coderId}`,
    );
  } else if (coderId === 'cursor_windsurf') {
    push(
      '.cursor/custom-models.json',
      JSON.stringify(
        {
          customModels: eligibleModels.map((m) => ({
            name: m.modelId,
            displayName: m.displayName,
            baseUrl: provMap.get(m.providerId)?.baseUrl,
            apiKeyEnv: provMap.get(m.providerId)?.envKey,
            contextLength: m.contextWindow,
          })),
        },
        null,
        2,
      ),
      'Custom OpenAI/Anthropic/Local модели для Cursor & Windsurf',
    );
  } else if (coderId === 'local_omnimodels' || coderId === 'omnicoder') {
    const localModels = eligibleModels.filter((m) => m.family === 'qwen' || m.family === 'gemma' || m.family === 'llama' || m.family === 'deepseek' || (provMap.get(m.providerId)?.isLocal ?? false));
    const listToEmit = localModels.length > 0 ? localModels : eligibleModels;
    push(
      coderId === 'local_omnimodels' ? 'omnimodels-registry.toml' : '.omni/models.toml',
      [
        `# Native Model Router Config (${coderId})`,
        `primary_model = "${slot?.primaryModelId ?? listToEmit[0]?.modelId ?? 'qwen2.5-coder:7b-instruct-q4_K_M'}"`,
        `reasoning_model = "${slot?.reasoningModelId ?? 'deepseek-reasoner'}"`,
        `fast_model = "${slot?.fastModelId ?? 'gemma3:4b-it-q4_K_M'}"`,
        `vram_cap_mb = 5200`,
        '',
        ...listToEmit.map((m) => {
          const p = provMap.get(m.providerId);
          return [
            `[[models]]`,
            `id = "${m.modelId}"`,
            `display = "${m.displayName}"`,
            `provider = "${p?.id ?? m.providerId}"`,
            `base_url = "${p?.baseUrl ?? ''}"`,
            `format = "${p?.format ?? 'openai_chat'}"`,
            `context_window = ${m.contextWindow}`,
            `vram_mb = ${m.vramEstimateMb ?? 0}`,
          ].join('\n');
        }),
      ].join('\n\n'),
      `TOML реестр локальных и облачных LLM моделей для ${coderId}`,
    );
  }

  return {
    coderId,
    activeModelsCount: eligibleModels.length,
    providersCount: new Set(eligibleModels.map((m) => m.providerId)).size,
    files,
  };
}

export function materializeCoderModelsToDisk(
  workspaceRoot: string,
  coderId: string,
  files: CompiledCoderModelFile[],
): Array<{ relPath: string; bytes: number; blake3: string }> {
  const baseDir = path.join(workspaceRoot, '.omni', 'directed', 'coders', coderId);
  const written: Array<{ relPath: string; bytes: number; blake3: string }> = [];
  for (const f of files) {
    const abs = path.resolve(baseDir, f.relPath);
    if (!abs.startsWith(baseDir + path.sep)) continue;
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, f.content, 'utf8');
    written.push({
      relPath: path.relative(workspaceRoot, abs),
      bytes: f.bytes,
      blake3: f.blake3,
    });
  }
  return written;
}

export async function fetchProviderCatalogAndProbe(
  provider: LlmProviderProfile,
  privacyScope: PrivacyScope,
  apiKeyInput?: string,
): Promise<{
  ok: boolean;
  providerId: string;
  baseUrl: string;
  latencyMs: number;
  discoveredModels: Array<{ modelId: string; displayName: string; contextWindow: number }>;
  error?: string;
  httpStatus?: number;
}> {
  const isLocal = provider.isLocal || isLocalLoopbackUrl(provider.baseUrl);
  if (!isLocal) {
    new PrivacyGate(privacyScope).assertExternalNetworkAllowed(`LLM Provider Probe (${provider.name})`);
  }
  const started = Date.now();
  const base = provider.baseUrl.replace(/\/+$/, '');
  const endpoint =
    provider.format === 'ollama_chat'
      ? `${base}/api/tags`
      : provider.format === 'gemini_native'
        ? `${base}/models`
        : provider.format === 'anthropic_messages'
          ? `${base}/v1/models`
          : `${base}/models`;

  const headers: Record<string, string> = { 'User-Agent': 'OmniAgents-OS/8.1' };
  const secret = (apiKeyInput || process.env[provider.envKey] || '').trim();
  if (secret) {
    if (provider.format === 'anthropic_messages') {
      headers['x-api-key'] = secret;
      headers['anthropic-version'] = '2023-06-01';
    } else if (provider.format === 'gemini_native') {
      headers['x-goog-api-key'] = secret;
    } else {
      headers['Authorization'] = `Bearer ${secret}`;
    }
  }

  try {
    const resp = await fetch(endpoint, { headers, signal: AbortSignal.timeout(4500) });
    const latencyMs = Date.now() - started;
    const text = await resp.text();
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      return {
        ok: resp.ok,
        providerId: provider.id,
        baseUrl: provider.baseUrl,
        latencyMs,
        httpStatus: resp.status,
        discoveredModels: [],
        error: resp.ok ? 'Ответ не является JSON' : `HTTP ${resp.status}: ${text.slice(0, 140)}`,
      };
    }

    const discoveredModels: Array<{ modelId: string; displayName: string; contextWindow: number }> = [];
    if (Array.isArray(parsed.models)) {
      for (const item of parsed.models.slice(0, 40)) {
        const obj = item as { name?: string; displayName?: string; inputTokenLimit?: number };
        const id = String(obj.name ?? '').replace(/^models\//, '');
        if (id) {
          discoveredModels.push({
            modelId: id,
            displayName: String(obj.displayName ?? id),
            contextWindow: Number(obj.inputTokenLimit ?? 32_768),
          });
        }
      }
    } else if (Array.isArray(parsed.data)) {
      for (const item of parsed.data.slice(0, 40)) {
        const obj = item as { id?: string; display_name?: string; context_length?: number };
        if (obj.id) {
          discoveredModels.push({
            modelId: obj.id,
            displayName: String(obj.display_name ?? obj.id),
            contextWindow: Number(obj.context_length ?? 128_000),
          });
        }
      }
    } else if (parsed.models && typeof parsed.models === 'object') {
      for (const [k, v] of Object.entries(parsed.models as Record<string, Record<string, unknown>>)) {
        discoveredModels.push({
          modelId: k,
          displayName: String(v?.displayName ?? k),
          contextWindow: Number(v?.contextWindow ?? 128_000),
        });
      }
    }

    return {
      ok: resp.ok,
      providerId: provider.id,
      baseUrl: provider.baseUrl,
      latencyMs,
      httpStatus: resp.status,
      discoveredModels,
      error: resp.ok ? undefined : String((parsed.error as { message?: string } | undefined)?.message ?? `HTTP ${resp.status}`),
    };
  } catch (err) {
    return {
      ok: false,
      providerId: provider.id,
      baseUrl: provider.baseUrl,
      latencyMs: Date.now() - started,
      discoveredModels: [],
      error: (err as Error).message,
    };
  }
}

export function generateAntigravityProxyStandaloneScript(port = 50999): string {
  return `#!/usr/bin/env node
// Standalone Antigravity Add-Model Proxy (inspired by vahapogut/antigravity-add-model)
// Usage: node scripts/antigravity-add-model-proxy.mjs
// Then run Antigravity with: CLOUD_CODE_URL=http://127.0.0.1:${port} antigravity .

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const PORT = Number(process.env.OMNI_AGY_PROXY_PORT || ${port});
const CONFIG_PATH = path.resolve(process.cwd(), '.omni/antigravity-proxy-catalog.json');

function loadCatalog() {
  if (fs.existsSync(CONFIG_PATH)) {
    return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
  }
  return {
    models: {
      'omni-local-qwen2.5-coder-7b': {
        displayName: 'Qwen2.5-Coder 7B (Ollama/llama.cpp)',
        model: 'omni-local-qwen2.5-coder-7b',
        upstreamBaseUrl: 'http://127.0.0.1:11434',
        upstreamModelId: 'qwen2.5-coder:7b-instruct-q4_K_M',
        upstreamFormat: 'ollama_chat',
        maxTokens: 8192,
      },
    },
    defaultAgentModelId: 'omni-local-qwen2.5-coder-7b',
  };
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', \`http://127.0.0.1:\${PORT}\`);
  const catalog = loadCatalog();
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', '*');
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (url.pathname.includes('fetchAvailableModels') || url.pathname === '/v1/models') {
    const payload = url.pathname === '/v1/models'
      ? { object: 'list', data: Object.keys(catalog.models).map((id) => ({ id, object: 'model', owned_by: 'omniagents' })) }
      : catalog;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(payload, null, 2));
    return;
  }

  if (url.pathname.includes('loadCodeAssist')) {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ cloudaicompanionProject: 'omniagents-local', currentTier: { id: 'standard-tier', name: 'OmniAgents Proxy Tier' } }));
    return;
  }

  const chunks = [];
  for await (const c of req) chunks.push(c);
  const rawBody = Buffer.concat(chunks).toString('utf8');
  let body = {};
  try { body = rawBody ? JSON.parse(rawBody) : {}; } catch {}

  const requested = String(body.model || catalog.defaultAgentModelId || '');
  const entry = catalog.models[requested] || Object.values(catalog.models)[0];
  if (!entry || !entry.upstreamBaseUrl) {
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: \`Model \${requested} not found in \${CONFIG_PATH}\` }));
    return;
  }

  try {
    const upstreamBase = entry.upstreamBaseUrl.replace(/\\/+$/, '');
    const targetUrl = entry.upstreamFormat === 'ollama_chat'
      ? \`\${upstreamBase}/api/chat\`
      : entry.upstreamFormat === 'anthropic_messages'
        ? \`\${upstreamBase}/v1/messages\`
        : \`\${upstreamBase}/chat/completions\`;
    const upstreamResp = await fetch(targetUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: entry.upstreamModelId, messages: body.messages || [{ role: 'user', content: JSON.stringify(body) }], stream: false }),
    });
    const txt = await upstreamResp.text();
    res.writeHead(upstreamResp.status, { 'Content-Type': 'application/json' });
    res.end(txt);
  } catch (err) {
    res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: String(err) }));
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(\`[OmniAgents] antigravity-add-model proxy listening on http://127.0.0.1:\${PORT}\`);
});
`;
}

export function writeAntigravityProxyArtifacts(
  workspaceRoot: string,
  providers: LlmProviderProfile[],
  models: LlmModelEntry[],
  proxyCfg: AntigravityProxyConfig,
): { scriptPath: string; catalogPath: string; catalogHash: string } {
  const scriptAbs = path.join(workspaceRoot, 'scripts', 'antigravity-add-model-proxy.mjs');
  fs.mkdirSync(path.dirname(scriptAbs), { recursive: true });
  fs.writeFileSync(scriptAbs, generateAntigravityProxyStandaloneScript(proxyCfg.port), 'utf8');

  const catalog = buildAntigravityCatalogPayload(providers, models, proxyCfg);
  const catalogJson = JSON.stringify(catalog.cloudCodeFetchAvailableModels, null, 2);
  const catalogAbs = path.join(workspaceRoot, '.omni', 'antigravity-proxy-catalog.json');
  fs.mkdirSync(path.dirname(catalogAbs), { recursive: true });
  fs.writeFileSync(catalogAbs, catalogJson, 'utf8');

  return {
    scriptPath: 'scripts/antigravity-add-model-proxy.mjs',
    catalogPath: '.omni/antigravity-proxy-catalog.json',
    catalogHash: crypto.createHash('sha256').update(catalogJson).digest('hex').slice(0, 16),
  };
}
