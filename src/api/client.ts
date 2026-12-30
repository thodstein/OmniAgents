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

export interface SwitchAccount {
  id: string;
  provider: string;
  label: string;
  tier: CoderTier;
  quota5hPct: number;
  quota7dPct: number;
  roadShieldMode: 'Direct' | 'sing-box (VLESS/Reality)' | 'Zapret / ByeDPI';
  stickyIp: string;
  status: 'active' | 'standby' | 'cooldown_429';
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

export async function apiGet<T>(url: string): Promise<T> {
  const res = await fetch(url);
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || `HTTP ${res.status}`);
  }
  return data as T;
}

export async function apiPost<T>(url: string, body: Record<string, unknown> = {}): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || `HTTP ${res.status}`);
  }
  return data as T;
}
