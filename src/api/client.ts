import type {
  AutonomyFeature,
  CoderPlatformDefinition,
  CoderTier,
  DonorToolRecord,
  LifecyclePhase,
  McpServerDefinition,
  SkillDefinition,
} from '../engine/catalog';
import type { BudgetState, PrivacyScope } from '../engine/core_engine';
import type {
  ArchiveRecord,
  DistillTraceRecord,
  GcSweepResult,
  LoraAdapterRecord,
} from '../engine/distill_slides_science';
import type {
  BypassFrankensteinConfig,
  DiscoveredAssetItem,
  OmniProjectRecord,
  SlashCommandDef,
  WorkerExecutionReport,
} from '../engine/director_and_bypass';
import type {
  AntigravityProxyConfig,
  CoderModelSlotConfig,
  LlmModelEntry,
  LlmProviderProfile,
} from '../engine/models_and_registry';
import type {
  CircuitBreakerStatus,
  OmniRouteCandidateScore,
  OmniRouteFrankensteinReport,
  OmniRoutePersistedState,
  OmniRouteRouteLogEntry,
  OmniRouteRuntimeConfig,
  OmniRouteStrategy,
  OmniRouteVirtualCombo,
  ProviderCircuitState,
} from '../engine/omniroute_gateway';

export type {
  BypassFrankensteinConfig,
  DiscoveredAssetItem,
  OmniProjectRecord,
  SlashCommandDef,
  WorkerExecutionReport,
  AntigravityProxyConfig,
  CoderModelSlotConfig,
  LlmModelEntry,
  LlmProviderProfile,
  CircuitBreakerStatus,
  OmniRouteCandidateScore,
  OmniRouteFrankensteinReport,
  OmniRoutePersistedState,
  OmniRouteRouteLogEntry,
  OmniRouteRuntimeConfig,
  OmniRouteStrategy,
  OmniRouteVirtualCombo,
  ProviderCircuitState,
};

export interface SwarmWorker {
  id: string;
  title: string;
  topology: 'Pipeline' | 'Parallel Worktree' | 'Competitive Best-of-N' | 'Red-Team';
  coder: string;
  worktreeBranch: string;
  phase: LifecyclePhase;
  status: 'running' | 'completed' | 'paused_hitl' | 'failed';
  tokensSavedPct: number;
  vramMb: number;
  createdAt: string;
  projectId?: string;
  modelId?: string;
  slashCommand?: string | null;
  executionReport?: WorkerExecutionReport;
}

export interface HitlApprovalItem {
  id: string;
  source: string;
  commandOrAction: string;
  riskLevel: 'high' | 'medium';
  rule: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
}

export type RoadShieldMode = 'Direct' | 'sing-box (VLESS/Reality)' | 'Zapret / ByeDPI' | 'AmneziaWG + Zapret';

export interface SwitchAccount {
  id: string;
  provider: string;
  label: string;
  tier: CoderTier;
  quota5hPct: number;
  quota7dPct: number;
  roadShieldMode: RoadShieldMode;
  stickyIp: string;
  status: 'active' | 'standby' | 'cooldown_429';
  vaultPreview?: string;
  haikuModel?: string;
  sonnetModel?: string;
  opusModel?: string;
  primaryModel?: string;
  baseUrlOverride?: string;
  monthlySpendRub?: number;
  requestsCount?: number;
  lastAppliedAt?: string;
}

export interface ReleaseRecord {
  version: string;
  channel: 'stable' | 'canary';
  publishedAt: string;
  windowsZip: { file: string; blake3: string; sha256: string };
  omnimod: { file: string; blake3: string };
  androidApk: { file: string; blake3: string; sha256: string };
  changelog: string;
}

export interface SessionStepRecord {
  step: number;
  coder: string;
  action: string;
  summary: string;
  blake3: string;
  timestamp: string;
}

export interface OmniAppState {
  appVersion: string;
  privacyScope: PrivacyScope;
  autonomyProfile: 'Autopilot' | 'Standard' | 'Paranoid';
  switchStrategy: 'Manual' | 'Fill-First (90%)' | 'Round-Robin' | 'Auto-Failover';
  vramUsedMb: number;
  ramUsedGb: number;
  nvmeFreeGb: number;
  skills: SkillDefinition[];
  donors: DonorToolRecord[];
  archives: ArchiveRecord[];
  distillTraces: DistillTraceRecord[];
  loras: LoraAdapterRecord[];
  workers: SwarmWorker[];
  approvals: HitlApprovalItem[];
  accounts: SwitchAccount[];
  releases: ReleaseRecord[];
  sessionSteps: SessionStepRecord[];
  lastGcReport: GcSweepResult | null;
  projects: OmniProjectRecord[];
  slashCommands: SlashCommandDef[];
  llmProviders: LlmProviderProfile[];
  llmModels: LlmModelEntry[];
  coderSlots: CoderModelSlotConfig[];
  antigravityProxy: AntigravityProxyConfig;
  antigravityProxyRunning: boolean;
  omniRoute?: OmniRoutePersistedState;
  bypassConfig: BypassFrankensteinConfig;
  bypassProxyStatus?: {
    running: boolean;
    port: number;
    lastError: string | null;
    requestsCount: number;
    blockedCount: number;
    recentLogs: Array<{ at: string; method: string; host: string; action: string; status: string }>;
  };
  customMcps: McpServerDefinition[];
  mcpServers: McpServerDefinition[];
  autonomyFeatures: AutonomyFeature[];
  coderPlatforms: CoderPlatformDefinition[];
  budget: BudgetState;
  memory: {
    dag: Array<{ id: string; parentId: string | null; title: string; status: string }>;
    episodes: Array<{ id: string; partition: string; summary: string; blake3: string; timestamp: string }>;
  };
  sandboxFiles: string[];
  sandboxSnapshots: Array<{ snapshotId: string; path: string; blake3: string; timestamp: string }>;
  monorepoFiles: string[];
  geminiAvailable: boolean;
}

async function safeRequestJson<T>(
  url: string,
  init: RequestInit = {},
  retries = 2,
): Promise<T> {
  let lastError: Error | null = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        credentials: 'same-origin',
        cache: 'no-store',
        ...init,
      });
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      const rawText = await res.text();

      // Retry transient gateway/restart HTML or 502/503/504 responses on idempotent GETs
      const isHtml = rawText.trimStart().startsWith('<!') || rawText.trimStart().startsWith('<html');
      const isTransientStatus = res.status === 502 || res.status === 503 || res.status === 504;
      if ((isHtml || isTransientStatus) && attempt < retries && (!init.method || init.method === 'GET')) {
        await new Promise((r) => window.setTimeout(r, 450 * (attempt + 1)));
        continue;
      }

      let data: Record<string, unknown> | null = null;
      if (rawText.trim().length > 0 && (contentType.includes('application/json') || !isHtml)) {
        try {
          data = JSON.parse(rawText) as Record<string, unknown>;
        } catch {
          data = null;
        }
      }

      if (!res.ok) {
        const serverErr = data && typeof data.error === 'string' ? data.error : null;
        throw new Error(
          serverErr ||
            (isHtml
              ? `Сервер перезапускается или вернул HTML вместо JSON (HTTP ${res.status})`
              : `Ошибка сервера (HTTP ${res.status})`),
        );
      }

      if (data === null) {
        throw new Error(
          isHtml
            ? 'Сервер вернул HTML-страницу вместо JSON-ответа API. Обновите страницу или дождитесь запуска сервера.'
            : 'Некорректный JSON-ответ от сервера API.',
        );
      }

      return data as unknown as T;
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      const isNetworkErr =
        lastError.name === 'TypeError' ||
        /Failed to fetch|NetworkError|Load failed/i.test(lastError.message);
      if (isNetworkErr && attempt < retries && (!init.method || init.method === 'GET')) {
        await new Promise((r) => window.setTimeout(r, 500 * (attempt + 1)));
        continue;
      }
      throw lastError;
    }
  }
  throw lastError ?? new Error('Не удалось связаться с сервером OmniAgents OS');
}

export async function apiGet<T>(url: string): Promise<T> {
  return safeRequestJson<T>(url, { method: 'GET' }, 3);
}

export async function apiPost<T>(url: string, body: Record<string, unknown> = {}): Promise<T> {
  return safeRequestJson<T>(
    url,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
    0,
  );
}

export async function apiPatch<T>(url: string, body: Record<string, unknown> = {}): Promise<T> {
  return safeRequestJson<T>(
    url,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
    0,
  );
}

export async function apiDelete<T>(url: string): Promise<T> {
  return safeRequestJson<T>(url, { method: 'DELETE' }, 0);
}

export async function apiPut<T>(url: string, body: Record<string, unknown> = {}): Promise<T> {
  return safeRequestJson<T>(
    url,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
    0,
  );
}



