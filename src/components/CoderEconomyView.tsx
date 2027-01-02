import React, { useEffect, useMemo, useState } from 'react';
import {
  Calculator,
  Check,
  Copy,
  FileCode2,
  FolderOpen,
  GitBranch,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import { apiGet, apiPost, type OmniAppState } from '../api/client';
import { ExplainDisclosure } from './ExplainDisclosure';
import { tokenizeCodeLine } from '../utils/syntaxHighlight';
import type { CoderTier, LifecyclePhase } from '../engine/catalog';
import type { CommandEvaluation, SkillRoutingOutput, SpillArtifact } from '../engine/core_engine';

interface IdeTreeNodeLite {
  name: string;
  path: string;
  type: 'dir' | 'file';
  children?: IdeTreeNodeLite[];
}

function flattenWorkspaceCodeFiles(nodes: IdeTreeNodeLite[], out: string[] = []): string[] {
  for (const node of nodes) {
    if (out.length >= 300) break;
    if (node.type === 'file') {
      if (/\.(ts|tsx|rs|js|mjs|json|md|toml)$/i.test(node.path)) {
        out.push(node.path);
      }
    } else if (Array.isArray(node.children)) {
      flattenWorkspaceCodeFiles(node.children, out);
    }
  }
  const rank = (p: string): number => {
    if (p.startsWith('src/engine/')) return 0;
    if (p.startsWith('crates/')) return 1;
    if (p.startsWith('server/')) return 2;
    if (p.startsWith('src/components/')) return 3;
    return 4;
  };
  return out.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

interface Props {
  state: OmniAppState;
  onRefresh: () => Promise<void>;
  onOpenFileInIde?: (filePath: string) => void;
  initialCodeSnippet?: string;
  initialSourcePath?: string;
}

type CoderTab = 'router' | 'economy' | 'sandbox' | 'calculator';

const SAMPLE_RUST_CODE = `pub struct VaultCipher {
    key_id: String,
    epoch: u64,
}

pub fn derive_subkey(master_dek: &[u8], context: &str) -> Result<Vec<u8>, String> {
    if master_dek.len() < 32 {
        return Err("Master DEK must be 32 bytes".to_string());
    }
    let mut out = Vec::with_capacity(32);
    for (idx, b) in master_dek.iter().enumerate() {
        out.push(b ^ (context.len() as u8).wrapping_add(idx as u8));
    }
    Ok(out)
}

pub fn verify_blake3_digest(payload: &[u8], expected: &str) -> bool {
    !payload.is_empty() && expected.len() == 64
}`;

const ROUTER_PRESETS: Array<{ label: string; intent: string; errorOutput: string; phase: LifecyclePhase; tier: CoderTier }> = [
  {
    label: 'Rust E0597 lifetime',
    intent: 'Исправить ошибку компиляции lifetime в omni-sandbox и проверить zeroize',
    errorOutput: 'error[E0597]: `buf` does not live long enough',
    phase: 'Debug',
    tier: 'Tier0Local',
  },
  {
    label: 'Flutter Mobile UI',
    intent: 'Исправить RenderFlex overflow и сверстать нижнюю навигацию APK',
    errorOutput: 'A RenderFlex overflowed by 42 pixels on the right',
    phase: 'Implement',
    tier: 'Tier1Fast',
  },
  {
    label: 'Release & Security Audit',
    intent: 'Провести финальный аудит секретов, зависимостей и собрать релиз v8.1',
    errorOutput: 'warning: potential leaked token in test fixture',
    phase: 'Release',
    tier: 'Tier2Frontier',
  },
];

const DCG_PRESETS = [
  'rm -rf /',
  'git status',
  'git push --force origin main',
  'cat .env',
  'Remove-Item -Recurse -Force C:\\Users',
];

export const CoderEconomyView: React.FC<Props> = ({
  state,
  onRefresh,
  onOpenFileInIde,
  initialCodeSnippet,
  initialSourcePath,
}) => {
  const [activeTab, setActiveTab] = useState<CoderTab>(initialCodeSnippet ? 'economy' : 'router');
  const [economySubTab, setEconomySubTab] = useState<'skeleton' | 'spill' | 'rtk'>('skeleton');

  // SkillRouter v2 state
  const [intent, setIntent] = useState(ROUTER_PRESETS[0].intent);
  const [phase, setPhase] = useState<LifecyclePhase>(ROUTER_PRESETS[0].phase);
  const [tier, setTier] = useState<CoderTier>(ROUTER_PRESETS[0].tier);
  const [errorOutput, setErrorOutput] = useState(ROUTER_PRESETS[0].errorOutput);
  const [routeResult, setRouteResult] = useState<SkillRoutingOutput | null>(null);
  const [discoverQuery, setDiscoverQuery] = useState('blake3 rust');
  const [discoverTools, setDiscoverTools] = useState<Array<{ id: string; domainName: string; capabilities: string; tools?: string[] }>>([]);
  const [discoverBusy, setDiscoverBusy] = useState(false);

  const handleDiscoverTools = async () => {
    setDiscoverBusy(true);
    try {
      const res = await apiPost<{ tools: Array<{ id: string; domainName: string; capabilities: string; tools?: string[] }> }>('/api/economy/discover', {
        query: discoverQuery,
        limit: 8,
      });
      setDiscoverTools(res.tools ?? []);
    } finally {
      setDiscoverBusy(false);
    }
  };

  // Context Economy Lab state
  const [sourceCode, setSourceCode] = useState(SAMPLE_RUST_CODE);
  const [activeSourcePath, setActiveSourcePath] = useState('crates/omni-sandbox/src/vault.rs');
  const [workspaceFiles, setWorkspaceFiles] = useState<string[]>([]);
  const [selectedWorkspaceFile, setSelectedWorkspaceFile] = useState('');
  const [gitChangedFiles, setGitChangedFiles] = useState<string[]>([]);
  const [loadingWorkspaceFile, setLoadingWorkspaceFile] = useState(false);
  const [workspaceFileMeta, setWorkspaceFileMeta] = useState<string | null>(null);
  const [skeletonOut, setSkeletonOut] = useState<{ skeleton: string; savingsPct: number; symbols: string[] } | null>(null);
  const [rereadOut, setRereadOut] = useState<{ mode: string; output: string; blake3: string; savedBytes: number } | null>(null);
  const [spillOut, setSpillOut] = useState<SpillArtifact | null>(null);
  const [sliceStart, setSliceStart] = useState(95);
  const [sliceCount, setSliceCount] = useState(6);
  const [sliceOut, setSliceOut] = useState<string>('');
  const [copiedSkel, setCopiedSkel] = useState(false);
  const [budgetBusy, setBudgetBusy] = useState(false);
  const [budgetErr, setBudgetErr] = useState<string | null>(null);
  const [workspaceBudget, setWorkspaceBudget] = useState<{
    scannedAt: string;
    totalFiles: number;
    totalBytes: number;
    totalTokens: number;
    totalSkeletonTokens: number;
    avgFileTokens: number;
    estSavingsPct: number;
    topHeavyFiles: Array<{ path: string; bytes: number; lines: number; estTokens: number; estSkeletonTokens: number }>;
  } | null>(null);

  const handleScanWorkspaceBudget = async () => {
    setBudgetBusy(true);
    setBudgetErr(null);
    try {
      const res = await apiGet<{
        ok: boolean;
        scannedAt: string;
        totalFiles: number;
        totalBytes: number;
        totalTokens: number;
        totalSkeletonTokens: number;
        avgFileTokens: number;
        estSavingsPct: number;
        topHeavyFiles: Array<{ path: string; bytes: number; lines: number; estTokens: number; estSkeletonTokens: number }>;
      }>('/api/economy/workspace-budget');
      setWorkspaceBudget(res);
    } catch (err) {
      setBudgetErr((err as Error).message);
    } finally {
      setBudgetBusy(false);
    }
  };

  useEffect(() => {
    if (initialCodeSnippet) {
      setSourceCode(initialCodeSnippet);
      setActiveTab('economy');
      setEconomySubTab('skeleton');
      if (initialSourcePath) {
        setActiveSourcePath(initialSourcePath);
      }
    }
  }, [initialCodeSnippet, initialSourcePath]);

  // Real RTK CLI Compressor & Cargo Diagnostic Clusterer (POST /api/economy/rtk)
  const [rtkInput, setRtkInput] = useState(
    Array.from({ length: 16 }, (_, i) =>
      i % 4 === 0
        ? `error[E0597]: \`buf\` does not live long enough\n  --> crates/omni-sandbox/src/lib.rs:${20 + i}:5`
        : `Compiling omni_mod_${i} v0.8.1 (/workspace/crates/omni_mod_${i})`,
    ).join('\n'),
  );
  const [rtkResult, setRtkResult] = useState<{
    originalBytes?: number;
    compressedBytes?: number;
    savingsPct?: number;
    output?: string;
    compressed?: string;
    frankensteinCluster?: { rawDiagnostics: number; uniqueTemplates: number; clusteredOutput: string };
  } | null>(null);

  // dcg & Atomic Batch state
  const [cmdInput, setCmdInput] = useState('rm -rf /');
  const [dcgResult, setDcgResult] = useState<CommandEvaluation | null>(null);
  const [atomicMsg, setAtomicMsg] = useState<string | null>(null);
  const [forkCoder, setForkCoder] = useState('Claude Code');

  // Disk-backed CAS Sandbox files & snapshots
  const [sandboxWorkFiles, setSandboxWorkFiles] = useState<Array<{ path: string; content: string; blake3: string; bytes: number }>>([]);
  const [selectedSandboxPath, setSelectedSandboxPath] = useState('crates/omni-sandbox/src/lib.rs');
  const [sandboxDraft, setSandboxDraft] = useState('');
  const [sandboxSnapshots, setSandboxSnapshots] = useState<Array<{ snapshotId: string; path: string; blake3: string; timestamp: string }>>([]);
  const [sandboxDiff, setSandboxDiff] = useState<string | null>(null);

  // Live Economy Calculator
  const [calcDailyRequests, setCalcDailyRequests] = useState(120);
  const [calcAvgContextTokens, setCalcAvgContextTokens] = useState(38000);
  const [calcPricePerMillionUsd, setCalcPricePerMillionUsd] = useState(3.0);

  const loadSandboxState = async (preferPath?: string) => {
    try {
      const res = await apiGet<{
        files: Array<{ path: string; content: string; blake3: string; bytes: number }>;
        snapshots: Array<{ snapshotId: string; path: string; blake3: string; timestamp: string }>;
      }>('/api/sandbox/state');
      setSandboxWorkFiles(res.files);
      setSandboxSnapshots(res.snapshots);
      const target = res.files.find((f) => f.path === (preferPath ?? selectedSandboxPath)) ?? res.files[0];
      if (target) {
        setSelectedSandboxPath(target.path);
        setSandboxDraft(target.content);
      }
    } catch {
      // keep existing state on transient error
    }
  };

  useEffect(() => {
    void loadSandboxState();
    let cancelled = false;
    const loadWorkspaceContext = async () => {
      const [treeRes, gitRes, routerRes, discoverRes, rtkRes, dcgRes] = await Promise.allSettled([
        apiGet<{ ok: boolean; tree?: IdeTreeNodeLite[] }>('/api/ide/tree'),
        apiGet<{ ok: boolean; changedFiles?: Array<{ path: string }> }>('/api/ide/git/status'),
        apiPost<SkillRoutingOutput>('/api/router/route', {
          repoFiles: ['src/engine/core_engine.ts', 'Cargo.toml', 'crates/omni-sandbox/src/lib.rs'],
          diffFiles: ['crates/omni-sandbox/src/lib.rs'],
          intent: ROUTER_PRESETS[0].intent,
          phase: ROUTER_PRESETS[0].phase,
          errorOutput: ROUTER_PRESETS[0].errorOutput,
          tier: ROUTER_PRESETS[0].tier,
        }),
        apiPost<{ tools: Array<{ id: string; domainName: string; capabilities: string; tools?: string[] }> }>('/api/economy/discover', {
          query: 'blake3 rust',
          limit: 8,
        }),
        apiPost<NonNullable<typeof rtkResult>>('/api/economy/rtk', { rawOutput: rtkInput }),
        apiPost<CommandEvaluation>('/api/sandbox/dcg', { command: 'rm -rf /' }),
      ]);
      if (cancelled) return;

      if (routerRes.status === 'fulfilled') setRouteResult(routerRes.value);
      if (discoverRes.status === 'fulfilled') setDiscoverTools(discoverRes.value.tools ?? []);
      if (rtkRes.status === 'fulfilled') setRtkResult(rtkRes.value);
      if (dcgRes.status === 'fulfilled') setDcgResult(dcgRes.value);
      if (gitRes.status === 'fulfilled' && Array.isArray(gitRes.value.changedFiles)) {
        setGitChangedFiles(gitRes.value.changedFiles.map((f) => f.path).slice(0, 12));
      }

      if (treeRes.status === 'fulfilled' && Array.isArray(treeRes.value.tree)) {
        const files = flattenWorkspaceCodeFiles(treeRes.value.tree);
        const preferred =
          files.find((f) => f === 'src/engine/core_engine.ts') ??
          files.find((f) => f === 'src/engine/windows_local_agent.ts') ??
          files.find((f) => f.startsWith('src/engine/')) ??
          files[0] ??
          '';
        setWorkspaceFiles(files);
        setSelectedWorkspaceFile(preferred);
        if (preferred) {
          try {
            const doc = await apiGet<{ relPath?: string; path?: string; content: string; bytes: number; blake3: string }>(
              `/api/workspace/read?path=${encodeURIComponent(preferred)}`,
            );
            if (!cancelled && doc.content) {
              const resolvedPath = doc.relPath ?? doc.path ?? preferred;
              setSourceCode(doc.content);
              setActiveSourcePath(resolvedPath);
              setWorkspaceFileMeta(`${resolvedPath} · ${doc.bytes} Б · BLAKE3 ${doc.blake3.slice(0, 10)}`);
              const skel = await apiPost<{ skeleton: string; savingsPct: number; symbols: string[] }>('/api/economy/skeleton', {
                source: doc.content,
              });
              if (!cancelled) setSkeletonOut(skel);
            }
          } catch {
            // fallback to default Rust sample + skeleton below
          }
        }
      }
    };
    void loadWorkspaceContext();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleLoadWorkspaceFile = async (overridePath?: string) => {
    const targetPath = (overridePath ?? selectedWorkspaceFile).trim();
    if (!targetPath || loadingWorkspaceFile) return;
    setLoadingWorkspaceFile(true);
    setWorkspaceFileMeta(null);
    try {
      const res = await apiGet<{ relPath?: string; path?: string; content: string; bytes: number; blake3: string }>(
        `/api/workspace/read?path=${encodeURIComponent(targetPath)}`,
      );
      const resolvedPath = res.relPath ?? res.path ?? targetPath;
      setSourceCode(res.content);
      setActiveSourcePath(resolvedPath);
      setSkeletonOut(null);
      setRereadOut(null);
      setWorkspaceFileMeta(`${resolvedPath} · ${res.bytes} Б · BLAKE3 ${res.blake3.slice(0, 10)}`);
    } catch (err) {
      setWorkspaceFileMeta(`Ошибка чтения: ${(err as Error).message}`);
    } finally {
      setLoadingWorkspaceFile(false);
    }
  };

  const handleRunRouter = async (e: React.FormEvent) => {
    e.preventDefault();
    const repoFiles =
      workspaceFiles.length > 0
        ? workspaceFiles.slice(0, 25)
        : ['Cargo.toml', 'crates/omni-sandbox/src/lib.rs', 'canonical/AGENTS.core.md'];
    const diffFiles = Array.from(new Set([activeSourcePath, ...gitChangedFiles])).filter(Boolean).slice(0, 10);
    const res = await apiPost<SkillRoutingOutput>('/api/router/route', {
      repoFiles,
      diffFiles: diffFiles.length > 0 ? diffFiles : ['crates/omni-sandbox/src/lib.rs'],
      intent,
      phase,
      errorOutput,
      tier,
    });
    setRouteResult(res);
  };

  const handleSkeleton = async () => {
    const res = await apiPost<{ skeleton: string; savingsPct: number; symbols: string[] }>('/api/economy/skeleton', { source: sourceCode });
    setSkeletonOut(res);
  };

  const handleReread = async () => {
    const res = await apiPost<{ mode: string; output: string; blake3: string; savedBytes: number }>('/api/economy/reread', {
      path: activeSourcePath || 'crates/omni-sandbox/src/vault.rs',
      content: sourceCode,
    });
    setRereadOut(res);
  };

  const handleTestSpill = async () => {
    const huge = Array.from({ length: 180 }, (_, i) => `[line ${String(i + 1).padStart(3, '0')}] cargo-nextest diagnostic stream payload blake3_check=ok`).join('\n');
    const res = await apiPost<SpillArtifact>('/api/economy/spill', { rawText: huge });
    setSpillOut(res);
    setSliceOut('');
  };

  const handleReadSlice = async () => {
    if (!spillOut) return;
    const res = await apiPost<{ slice: string }>('/api/economy/read-slice', {
      spillId: spillOut.id,
      startLine: sliceStart,
      count: sliceCount,
    });
    setSliceOut(res.slice);
  };

  const handleCompressRtk = async (overrideText?: string) => {
    const rawOutput = overrideText ?? rtkInput;
    if (overrideText !== undefined) setRtkInput(overrideText);
    const res = await apiPost<NonNullable<typeof rtkResult>>('/api/economy/rtk', { rawOutput });
    setRtkResult(res);
  };

  const handleCopySkeleton = () => {
    if (!skeletonOut) return;
    void navigator.clipboard?.writeText(skeletonOut.skeleton);
    setCopiedSkel(true);
    setTimeout(() => setCopiedSkel(false), 1800);
  };

  const handleCheckDcg = async (overrideCmd?: string) => {
    const cmd = (overrideCmd ?? cmdInput).trim();
    if (!cmd) return;
    setCmdInput(cmd);
    const res = await apiPost<CommandEvaluation>('/api/sandbox/dcg', { command: cmd });
    setDcgResult(res);
    if (res.verdict === 'HITL_APPROVAL') await onRefresh();
  };

  const handleTestAtomicRollback = async (broken: boolean) => {
    const edits = broken
      ? {
          'crates/omni-sandbox/src/lib.rs': 'pub fn valid_change() -> bool { true }',
          'crates/omni-distill/src/lib.rs': 'pub fn broken_syntax() { let x = (1 + 2; }',
        }
      : {
          [selectedSandboxPath || 'crates/omni-sandbox/src/lib.rs']: sandboxDraft || 'pub fn verified_change() -> bool { true }',
        };
    const res = await apiPost<{
      committed: boolean;
      rolledBack: boolean;
      error?: string;
      diffs?: Array<{ path: string; unifiedDiff: string }>;
      files?: Array<{ path: string; content: string; blake3: string; bytes: number }>;
      snapshots?: Array<{ snapshotId: string; path: string; blake3: string; timestamp: string }>;
    }>('/api/sandbox/atomic-batch', { edits });
    if (res.files) {
      setSandboxWorkFiles(res.files);
      const cur = res.files.find((f) => f.path === selectedSandboxPath);
      if (cur) setSandboxDraft(cur.content);
    }
    if (res.snapshots) setSandboxSnapshots(res.snapshots);
    if (res.diffs && res.diffs.length > 0) {
      setSandboxDiff(res.diffs.map((d) => `--- ${d.path}\n${d.unifiedDiff}`).join('\n'));
    }
    setAtomicMsg(
      res.committed
        ? 'Атомарная транзакция записана в .omni/sandbox-work/: синтаксис валиден, CAS BLAKE3 снапшоты сохранены.'
        : `Атомарный откат выполнен (Rollback): ${res.error}. Все файлы возвращены к прежнему BLAKE3.`,
    );
    await onRefresh();
  };

  const handleRollbackToSnapshot = async (snapshotId: string) => {
    const res = await apiPost<{
      ok: boolean;
      snapshotId: string;
      files?: Array<{ path: string; content: string; blake3: string; bytes: number }>;
      snapshots?: Array<{ snapshotId: string; path: string; blake3: string; timestamp: string }>;
    }>('/api/sandbox/rollback', { snapshotId });
    if (res.files) {
      setSandboxWorkFiles(res.files);
      const cur = res.files.find((f) => f.path === selectedSandboxPath);
      if (cur) setSandboxDraft(cur.content);
    }
    if (res.snapshots) setSandboxSnapshots(res.snapshots);
    setSandboxDiff(null);
    setAtomicMsg(
      res.ok
        ? `Time-Travel Rollback: .omni/sandbox-work/ восстановлена по CAS-снапшоту ${snapshotId}.`
        : `Снапшот ${snapshotId} не найден.`,
    );
    await onRefresh();
  };

  const handleFork = async (step: number) => {
    await apiPost('/api/session/fork', { step, targetCoder: forkCoder });
    await onRefresh();
  };

  const sourceTokensEst = Math.max(1, Math.round(sourceCode.length / 4));
  const skeletonTokensEst = skeletonOut ? Math.max(1, Math.round(skeletonOut.skeleton.length / 4)) : null;

  const calc = useMemo(() => {
    const savingsRate = skeletonOut ? Math.min(0.92, Math.max(0.45, skeletonOut.savingsPct / 100 + 0.18)) : 0.82;
    const rawMonthlyTokens = calcDailyRequests * calcAvgContextTokens * 30;
    const omniMonthlyTokens = Math.round(rawMonthlyTokens * (1 - savingsRate));
    const savedTokens = rawMonthlyTokens - omniMonthlyTokens;
    const rawUsd = (rawMonthlyTokens / 1_000_000) * calcPricePerMillionUsd;
    const omniUsd = (omniMonthlyTokens / 1_000_000) * calcPricePerMillionUsd;
    return {
      savingsPct: Math.round(savingsRate * 100),
      rawMonthlyTokens,
      omniMonthlyTokens,
      savedTokens,
      rawUsd,
      omniUsd,
      savedUsd: rawUsd - omniUsd,
    };
  }, [calcAvgContextTokens, calcDailyRequests, calcPricePerMillionUsd, skeletonOut]);

  const tabs: Array<{ id: CoderTab; label: string; icon: React.ComponentType<{ className?: string }>; badge?: string }> = [
    { id: 'router', label: 'SkillRouter v2', icon: Zap, badge: routeResult ? `${routeResult.latencyMs} мс` : undefined },
    { id: 'economy', label: 'Контекст & .skeleton', icon: FileCode2, badge: skeletonOut ? `-${skeletonOut.savingsPct}%` : undefined },
    { id: 'sandbox', label: 'DCG & Песочница CAS', icon: ShieldCheck, badge: `${sandboxSnapshots.length}` },
    { id: 'calculator', label: 'Калькулятор экономии', icon: Calculator, badge: `-${calc.savingsPct}%` },
  ];

  return (
    <div className="space-y-4">
      {/* Workspace Tabs + Compact Inline Telemetry Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap gap-1" role="tablist" aria-label="Разделы OmniCoder и Контекст">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
                {t.badge && (
                  <span
                    className={`px-1.5 py-0.5 text-[10px] font-mono rounded tabular-nums ${
                      active ? 'bg-white/20 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {t.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 px-2">
          <span>SKILL: {state.skills.length}</span>
          <span>MCP: {state.mcpServers.length}</span>
          <span>AST: {workspaceFiles.length > 0 ? workspaceFiles.length : '…'}</span>
          <span>CAS: {sandboxWorkFiles.length}/{sandboxSnapshots.length}</span>
          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">-{calc.savingsPct}% ток.</span>
        </div>
      </div>

      {/* TAB 1: SkillRouter v2 */}
      {activeTab === 'router' && (
        <section className="p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                OmniSkillRouter v2 (6 сигналов, бюджет &lt; 15 мс) и Prompt Cache Guard
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Подбирает топ-3..5 навыков из {state.skills.length} и топ-6..10 MCP, замораживая статический префикс AGENTS.core.md
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {ROUTER_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => {
                    setIntent(p.intent);
                    setErrorOutput(p.errorOutput);
                    setPhase(p.phase);
                    setTier(p.tier);
                  }}
                  className="px-2 py-1 text-[11px] rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-blue-500"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <ExplainDisclosure
            compact
            title="Как работает OmniSkillRouter v2 и Prompt Cache Guard?"
            what="За <15 мс анализирует 6 сигналов (файлы репо, diff, интент, фазу, сигнатуру ошибки, тир модели) и отдаёт ровно 3–5 нужных навыков и до 10 MCP."
            why="Не тратит контекст на загрузку всех SKILL.md сразу и сохраняет статический префикс AGENTS.core.md неизменным (100% cache hit по BLAKE3)."
          />

          <form onSubmit={handleRunRouter} className="grid grid-cols-1 lg:grid-cols-12 gap-3">
            <div className="lg:col-span-4">
              <label htmlFor="router-intent" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Запрос / Намерение (Signal 3)
              </label>
              <input
                id="router-intent"
                type="text"
                value={intent}
                onChange={(e) => setIntent(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="lg:col-span-3">
              <label htmlFor="router-error" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Сигнатура ошибки (Signal 5)
              </label>
              <input
                id="router-error"
                type="text"
                value={errorOutput}
                onChange={(e) => setErrorOutput(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="lg:col-span-2">
              <label htmlFor="router-phase" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Фаза (Signal 4)
              </label>
              <select
                id="router-phase"
                value={phase}
                onChange={(e) => setPhase(e.target.value as LifecyclePhase)}
                className="w-full px-2.5 py-2 text-xs rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              >
                {(['Explore', 'Plan', 'Implement', 'Debug', 'Verify', 'Review', 'Release'] as LifecyclePhase[]).map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>
            <div className="lg:col-span-3 flex flex-col justify-end">
              <label htmlFor="router-tier" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Уровень модели
              </label>
              <div className="flex gap-2">
                <select
                  id="router-tier"
                  value={tier}
                  onChange={(e) => setTier(e.target.value as CoderTier)}
                  className="flex-1 min-w-[92px] px-2.5 py-2 text-xs rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                >
                  <option value="Tier0Local">Tier 0 (Local)</option>
                  <option value="Tier1Fast">Tier 1 (Fast)</option>
                  <option value="Tier2Frontier">Tier 2 (Frontier)</option>
                </select>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap"
                >
                  <Zap className="w-3.5 h-3.5" />
                  Подобрать
                </button>
              </div>
            </div>
          </form>

          {routeResult ? (
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    Отобранные навыки (Топ-{routeResult.selectedSkills.length})
                  </span>
                  <span className="font-mono text-emerald-600 dark:text-emerald-400">
                    {routeResult.latencyMs} мс · Выгружено: {routeResult.unloadedByPhaseCount}
                  </span>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17]">
                  {routeResult.selectedSkills.map((s) => (
                    <div key={s.id} className="p-2.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">{s.id}</span>
                        <span className="font-mono tabular-nums text-slate-500">score {s.score}</span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">{s.title}</p>
                    </div>
                  ))}
                </div>
              </div>
              <div className="space-y-3 text-xs">
                <div className="p-3 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-1.5">
                  <div className="font-semibold text-slate-700 dark:text-slate-300">Prompt Cache Guard (BLAKE3)</div>
                  <div className="font-mono text-emerald-600 dark:text-emerald-400 break-all">{routeResult.staticPrefixBlake3}</div>
                  <div className="text-slate-500">
                    Динамический суффикс: <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">{routeResult.dynamicSuffixTokens} токенов</span>
                  </div>
                </div>
                <div className="p-3 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-1.5">
                  <div className="font-semibold text-slate-700 dark:text-slate-300">MCP Lazy Hydration (макс. 10)</div>
                  <div className="flex flex-wrap gap-1.5">
                    {routeResult.selectedMcpTools.map((tool) => (
                      <span key={tool} className="px-2 py-0.5 rounded bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                        {tool}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="p-3 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
                  <div className="font-semibold text-slate-700 dark:text-slate-300 mb-1">Триггеры ошибок</div>
                  <div className="font-mono text-amber-700 dark:text-amber-400">
                    {routeResult.triggeredErrorSignatures.length > 0 ? routeResult.triggeredErrorSignatures.join(', ') : 'не сработали'}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-6 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500">
              Выберите пресет выше или введите свой запрос и нажмите «Подобрать», чтобы увидеть реальный расчёт 6 сигналов.
            </div>
          )}

          {/* Live omni_discover_tools MCP Discovery (POST /api/economy/discover) */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Живой поиск MCP-инструментов (<span className="font-mono">POST /api/economy/discover</span>)
              </div>
              <div className="flex items-center gap-2">
                <input
                  aria-label="Поиск MCP-инструментов"
                  type="text"
                  value={discoverQuery}
                  onChange={(e) => setDiscoverQuery(e.target.value)}
                  placeholder="blake3, git, cdp, doi..."
                  className="px-2.5 py-1 text-xs font-mono rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  disabled={discoverBusy}
                  onClick={() => void handleDiscoverTools()}
                  className="px-2.5 py-1 text-xs font-medium rounded bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50"
                >
                  {discoverBusy ? 'Поиск…' : 'Найти инструменты'}
                </button>
              </div>
            </div>
            {discoverTools.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2 text-[11px]">
                {discoverTools.map((t) => (
                  <div key={t.id} className="p-2.5 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-1">
                    <div className="font-mono font-semibold text-blue-600 dark:text-blue-400 truncate">{t.id}</div>
                    <div className="text-[10px] text-slate-400 truncate">{t.domainName}</div>
                    <div className="text-slate-600 dark:text-slate-300 line-clamp-2">{t.capabilities}</div>
                    {t.tools && t.tools.length > 0 && (
                      <div className="font-mono text-[10px] text-emerald-600 dark:text-emerald-400 truncate">
                        {t.tools.slice(0, 2).join(', ')}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* TAB 2: Context Economy & AST .skeleton */}
      {activeTab === 'economy' && (
        <section className="p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Лаборатория 8-уровневой экономии контекста
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Сравнение полного исходника с AST .skeleton (подсветка синтаксиса), BLAKE3 Reread-Guard и RTK-сжатием терминала.
              </p>
            </div>
            <div className="inline-flex p-0.5 rounded-md bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs">
              {(
                [
                  ['skeleton', 'AST .skeleton'],
                  ['spill', 'Reread & Spill'],
                  ['rtk', 'RTK + Cargo'],
                ] as const
              ).map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setEconomySubTab(id)}
                  className={`px-2.5 py-1 rounded font-medium transition-colors ${
                    economySubTab === id
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          {economySubTab === 'skeleton' && (
            <div className="space-y-4">
              <div className="p-2.5 rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2">
                <FolderOpen className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                <select
                  aria-label="Реальный файл проекта для анализа контекста"
                  value={selectedWorkspaceFile}
                  onChange={(e) => setSelectedWorkspaceFile(e.target.value)}
                  className="flex-1 min-w-[200px] px-2 py-1 text-xs font-mono rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                >
                  {workspaceFiles.length === 0 ? (
                    <option value="">Загрузка дерева проекта...</option>
                  ) : (
                    workspaceFiles.map((f) => (
                      <option key={f} value={f}>{f}</option>
                    ))
                  )}
                </select>
                <button
                  type="button"
                  onClick={() => void handleLoadWorkspaceFile()}
                  disabled={loadingWorkspaceFile || !selectedWorkspaceFile}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50"
                >
                  <FileCode2 className="w-3.5 h-3.5" />
                  {loadingWorkspaceFile ? 'Чтение…' : 'Загрузить файл'}
                </button>
                <div className="flex flex-wrap gap-1">
                  {['src/engine/core_engine.ts', 'server/githubPush.ts', 'src/engine/live_runtime.ts'].map((fp) => (
                    <button
                      key={fp}
                      type="button"
                      onClick={() => void handleLoadWorkspaceFile(fp)}
                      className="px-2 py-1 text-[11px] font-mono rounded border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-blue-500"
                    >
                      {fp.split('/').pop()}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      setSourceCode(SAMPLE_RUST_CODE);
                      setActiveSourcePath('crates/omni-sandbox/src/vault.rs');
                      setWorkspaceFileMeta(null);
                      setSkeletonOut(null);
                      setRereadOut(null);
                    }}
                    className="px-2 py-1 text-[11px] font-mono rounded border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-blue-500"
                  >
                    vault.rs
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-mono text-slate-500">
                    <span className="truncate font-semibold text-slate-700 dark:text-slate-300">Полный исходник: {activeSourcePath}</span>
                    <span className="tabular-nums">~{sourceTokensEst} ток. ({sourceCode.length} симв.)</span>
                  </div>
                  <textarea
                    aria-label="Исходный код для AST skeleton и Diff-Only чтения"
                    rows={12}
                    value={sourceCode}
                    onChange={(e) => setSourceCode(e.target.value)}
                    className="w-full p-3 text-xs font-mono rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void handleSkeleton()}
                        className="px-3 py-1.5 text-xs font-medium rounded-md bg-indigo-600 hover:bg-indigo-700 text-white"
                      >
                        Извлечь .skeleton
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleReread()}
                        className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-blue-500"
                      >
                        Diff-Only Reread
                      </button>
                    </div>
                    {workspaceFileMeta && <span className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 truncate">{workspaceFileMeta}</span>}
                  </div>
                </div>

                <div className="space-y-2">
                  {skeletonOut ? (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                        <span className="text-emerald-600 dark:text-emerald-400 font-semibold tabular-nums">
                          AST .skeleton: -{skeletonOut.savingsPct}% ({sourceTokensEst} → {skeletonTokensEst} ток.)
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="text-slate-500 tabular-nums">{skeletonOut.symbols.length} символов</span>
                          <button
                            type="button"
                            onClick={handleCopySkeleton}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-blue-500"
                          >
                            {copiedSkel ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                            {copiedSkel ? 'Скопировано' : 'Копировать'}
                          </button>
                          {onOpenFileInIde && (
                            <button
                              type="button"
                              onClick={() => onOpenFileInIde(activeSourcePath || 'package.json')}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-blue-500/40 bg-blue-500/10 text-blue-600 dark:text-blue-400 font-mono text-[10px] hover:bg-blue-500/20"
                            >
                              <FileCode2 className="w-3 h-3" />
                              Открыть в IDE
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div className="h-full bg-emerald-500" style={{ width: `${Math.max(4, 100 - skeletonOut.savingsPct)}%` }} />
                      </div>
                      <pre className="p-3 text-[11px] leading-5 font-mono rounded-md bg-[#090D16] border border-slate-800 overflow-x-auto max-h-[268px]">
                        {skeletonOut.skeleton.split('\n').map((line, i) => (
                          <div key={i} className="flex gap-2">
                            <span className="w-7 text-right text-slate-600 select-none shrink-0">{i + 1}</span>
                            <span className="whitespace-pre">
                              {tokenizeCodeLine(line, activeSourcePath).map((seg, sIdx) => (
                                <span key={sIdx} className={seg.cls}>{seg.text}</span>
                              ))}
                            </span>
                          </div>
                        ))}
                      </pre>
                    </>
                  ) : (
                    <div className="h-64 rounded-md border border-dashed border-slate-300 dark:border-slate-700 flex items-center justify-center p-6 text-center text-xs text-slate-500">
                      Нажмите «Извлечь .skeleton» слева — здесь появится синтаксически подсвеченный скелет файла и точная экономия токенов.
                    </div>
                  )}
                  {rereadOut && (
                    <div className="p-2.5 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 text-xs font-mono space-y-1">
                      <div className="text-emerald-600 dark:text-emerald-400">
                        Diff-Only Reread: {rereadOut.mode} · Сэкономлено {rereadOut.savedBytes} Б
                      </div>
                      <div className="text-slate-600 dark:text-slate-300 break-all">{rereadOut.output.slice(0, 220)}</div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {economySubTab === 'spill' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-slate-600 dark:text-slate-300">
                  Вывод инструментов &gt;4 КБ автоматически сбрасывается в <span className="font-mono">.omni/spill/</span>, оставляя агенту только резюме и постраничное чтение <span className="font-mono">read_slice</span>.
                </div>
                <button
                  type="button"
                  onClick={() => void handleTestSpill()}
                  className="px-3 py-1.5 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-700 text-white"
                >
                  Сгенерировать лог (&gt;4 КБ) → Spill
                </button>
              </div>
              {spillOut ? (
                <div className="p-4 rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 text-xs font-mono space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-amber-600 dark:text-amber-400">
                    <span>Файл: {spillOut.filePath}</span>
                    <span className="tabular-nums">{spillOut.originalBytes} Б → {spillOut.summaryBytes} Б (-{Math.round((1 - spillOut.summaryBytes / Math.max(1, spillOut.originalBytes)) * 100)}%)</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="flex items-center gap-1 text-slate-500">
                      Строка:
                      <input
                        type="number"
                        aria-label="Начальная строка read_slice"
                        value={sliceStart}
                        onChange={(e) => setSliceStart(Math.max(1, Number(e.target.value) || 1))}
                        className="w-20 px-2 py-1 rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
                      />
                    </label>
                    <label className="flex items-center gap-1 text-slate-500">
                      Кол-во:
                      <input
                        type="number"
                        aria-label="Количество строк read_slice"
                        value={sliceCount}
                        onChange={(e) => setSliceCount(Math.max(1, Math.min(40, Number(e.target.value) || 6)))}
                        className="w-20 px-2 py-1 rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => void handleReadSlice()}
                      className="px-3 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-sans font-medium"
                    >
                      read_slice({sliceStart}, {sliceCount})
                    </button>
                  </div>
                  {sliceOut && (
                    <pre className="p-3 rounded bg-slate-950 text-emerald-300 text-[11px] overflow-x-auto">{sliceOut}</pre>
                  )}
                </div>
              ) : (
                <div className="p-6 rounded-md border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500">
                  Нажмите «Сгенерировать лог (&gt;4 КБ) → Spill», чтобы протестировать выгрузку длинных трейсов на диск и точечное чтение read_slice.
                </div>
              )}
            </div>
          )}

          {economySubTab === 'rtk' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Схлопывает повторяющиеся диагностики Cargo/TypeScript через <span className="font-mono">/api/economy/rtk</span> перед подачей в контекст LLM.
                </p>
                <button
                  type="button"
                  onClick={() => void handleCompressRtk()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium"
                >
                  <Zap className="w-3.5 h-3.5" />
                  Сжать вывод (RTK)
                </button>
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                <textarea
                  aria-label="Сырой вывод терминала для RTK-сжатия"
                  rows={8}
                  value={rtkInput}
                  onChange={(e) => setRtkInput(e.target.value)}
                  className="w-full p-2.5 text-[11px] font-mono rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                />
                {rtkResult ? (
                  <div className="p-3 rounded-md bg-[#090D16] border border-slate-800 text-[11px] font-mono space-y-2">
                    <div className="flex flex-wrap justify-between gap-2 text-emerald-400">
                      <span>
                        Сжато: -{rtkResult.savingsPct ?? 0}% ({rtkResult.originalBytes ?? 0} → {rtkResult.compressedBytes ?? 0} Б)
                      </span>
                      {rtkResult.frankensteinCluster && (
                        <span className="text-sky-400">
                          Диагностик: {rtkResult.frankensteinCluster.rawDiagnostics} → {rtkResult.frankensteinCluster.uniqueTemplates} шаблонов
                        </span>
                      )}
                    </div>
                    <pre className="text-slate-200 max-h-44 overflow-y-auto whitespace-pre-wrap">
                      {rtkResult.frankensteinCluster &&
                      rtkResult.frankensteinCluster.clusteredOutput &&
                      (!rtkResult.output || rtkResult.frankensteinCluster.clusteredOutput.length < rtkResult.output.length)
                        ? rtkResult.frankensteinCluster.clusteredOutput
                        : rtkResult.output || rtkResult.compressed}
                    </pre>
                  </div>
                ) : (
                  <div className="p-4 rounded-md border border-dashed border-slate-300 dark:border-slate-700 flex items-center justify-center text-xs text-slate-500">
                    Нажмите «Сжать вывод (RTK)» для кластеризации ошибок и оценки экономии.
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {/* TAB 3: DCG & CAS Sandbox */}
      {activeTab === 'sandbox' && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-6 p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Фильтр команд dcg (&lt;10 мкс) и журнал .omnisess Fork
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Проверяйте опасные команды в 1 клик или переносите шаг сессии в другого CLI-кодера.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {DCG_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => void handleCheckDcg(preset)}
                  className="px-2 py-1 text-[11px] font-mono rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-blue-500"
                >
                  {preset}
                </button>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleCheckDcg();
              }}
              className="flex gap-2"
            >
              <input
                aria-label="Команда оболочки для проверки фильтром dcg"
                type="text"
                value={cmdInput}
                onChange={(e) => setCmdInput(e.target.value)}
                className="flex-1 px-3 py-2 text-xs font-mono rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Проверить dcg
              </button>
            </form>
            {dcgResult && (
              <div className="p-3 rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 text-xs">
                <div className="flex items-center justify-between font-mono">
                  <span
                    className={
                      dcgResult.verdict === 'DENY'
                        ? 'text-red-600 dark:text-red-400 font-semibold'
                        : dcgResult.verdict === 'HITL_APPROVAL'
                          ? 'text-amber-600 dark:text-amber-400 font-semibold'
                          : 'text-emerald-600 dark:text-emerald-400 font-semibold'
                    }
                  >
                    Вердикт: {dcgResult.verdict} (Stage {dcgResult.stage})
                  </span>
                  <span className="tabular-nums text-slate-500">{dcgResult.latencyMicros} мкс</span>
                </div>
                <p className="mt-1 text-slate-700 dark:text-slate-300">
                  {dcgResult.reason} (правило: {dcgResult.rule})
                </p>
              </div>
            )}

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Журнал .omnisess и Fork from Step N
                </span>
                <select
                  aria-label="Целевой кодер для Fork"
                  value={forkCoder}
                  onChange={(e) => setForkCoder(e.target.value)}
                  className="px-2 py-1 text-xs rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                >
                  <option value="Claude Code">Fork → Claude Code</option>
                  <option value="OpenAI Codex">Fork → OpenAI Codex</option>
                  <option value="Google Antigravity">Fork → Antigravity</option>
                  <option value="OmniCoder Local">Fork → OmniCoder Local</option>
                </select>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-56 overflow-y-auto">
                {state.sessionSteps.map((st) => (
                  <div key={`${st.step}-${st.blake3}`} className="py-2 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <span className="font-mono text-slate-400 mr-1.5">#{st.step}</span>
                      <span className="font-medium text-slate-800 dark:text-slate-200">{st.coder}</span>
                      <span className="text-slate-400 mx-1">·</span>
                      <span className="text-slate-600 dark:text-slate-400">{st.summary}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleFork(st.step)}
                      className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                    >
                      <GitBranch className="w-3 h-3" />
                      Fork
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Multi-File Atomic Transactions (CAS BLAKE3)
              </div>
              {sandboxWorkFiles.length > 0 && (
                <select
                  aria-label="Файл в песочнице CAS"
                  value={selectedSandboxPath}
                  onChange={(e) => {
                    const nextPath = e.target.value;
                    setSelectedSandboxPath(nextPath);
                    const found = sandboxWorkFiles.find((f) => f.path === nextPath);
                    if (found) setSandboxDraft(found.content);
                  }}
                  className="px-2 py-1 text-xs font-mono rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                >
                  {sandboxWorkFiles.map((f) => (
                    <option key={f.path} value={f.path}>
                      {f.path} ({f.bytes} Б · {f.blake3.slice(0, 8)})
                    </option>
                  ))}
                </select>
              )}
            </div>
            <textarea
              aria-label="Содержимое файла в песочнице .omni/sandbox-work"
              rows={7}
              value={sandboxDraft}
              onChange={(e) => setSandboxDraft(e.target.value)}
              className="w-full p-2.5 text-xs font-mono rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleTestAtomicRollback(false)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                <Save className="w-3.5 h-3.5" />
                Зафиксировать на диск
              </button>
              <button
                type="button"
                onClick={() => void handleTestAtomicRollback(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Тест сломанной пачки → Rollback
              </button>
            </div>
            {atomicMsg && <p className="text-xs text-slate-700 dark:text-slate-300">{atomicMsg}</p>}
            {sandboxDiff && (
              <pre className="p-2.5 rounded bg-[#090D16] border border-slate-800 text-[11px] font-mono overflow-x-auto max-h-40">
                {sandboxDiff.split('\n').map((line, i) => (
                  <div
                    key={i}
                    className={
                      line.startsWith('+') && !line.startsWith('+++')
                        ? 'text-emerald-400 bg-emerald-950/30'
                        : line.startsWith('-') && !line.startsWith('---')
                          ? 'text-red-400 bg-red-950/30'
                          : line.startsWith('@@')
                            ? 'text-sky-400'
                            : 'text-slate-300'
                    }
                  >
                    {line || ' '}
                  </div>
                ))}
              </pre>
            )}
            {sandboxSnapshots.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <div className="text-[11px] font-mono text-slate-500">CAS Snapshot History ({sandboxSnapshots.length}):</div>
                <div className="max-h-40 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] px-2.5">
                  {sandboxSnapshots.slice().reverse().map((snap) => (
                    <div key={snap.snapshotId} className="py-1.5 flex items-center justify-between gap-2 text-[11px] font-mono">
                      <span className="truncate text-slate-700 dark:text-slate-300">
                        [{snap.snapshotId}] {snap.path} · {snap.blake3.slice(0, 10)}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleRollbackToSnapshot(snap.snapshotId)}
                        className="text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                      >
                        Откатить
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* TAB 4: Live Token Savings Calculator */}
      {activeTab === 'calculator' && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-6 p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-blue-500" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Калькулятор экономии токенов (8-уровневый пайплайн)
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {skeletonOut
                ? `Используется реальный замер .skeleton для ${activeSourcePath} (-${skeletonOut.savingsPct}% + Diff-Only кэш).`
                : 'Используется базовый коэффициент 82%. На вкладке «Контекст & .skeleton» можно снять реальный замер файла.'}
            </p>
            <div className="space-y-3 text-xs">
              <label className="block space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-600 dark:text-slate-300">Запросов агентов в день</span>
                  <span className="font-mono font-semibold tabular-nums">{calcDailyRequests}</span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={600}
                  step={10}
                  value={calcDailyRequests}
                  onChange={(e) => setCalcDailyRequests(Number(e.target.value))}
                  className="w-full accent-blue-600"
                />
              </label>
              <label className="block space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-600 dark:text-slate-300">Средний контекст на запрос (токенов)</span>
                  <span className="font-mono font-semibold tabular-nums">{calcAvgContextTokens.toLocaleString('ru-RU')}</span>
                </div>
                <input
                  type="range"
                  min={4000}
                  max={120000}
                  step={2000}
                  value={calcAvgContextTokens}
                  onChange={(e) => setCalcAvgContextTokens(Number(e.target.value))}
                  className="w-full accent-blue-600"
                />
              </label>
              <label className="block space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-600 dark:text-slate-300">Цена входа API ($ / 1M токенов)</span>
                  <span className="font-mono font-semibold tabular-nums">${calcPricePerMillionUsd.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={15}
                  step={0.5}
                  value={calcPricePerMillionUsd}
                  onChange={(e) => setCalcPricePerMillionUsd(Number(e.target.value))}
                  className="w-full accent-blue-600"
                />
              </label>
            </div>
          </div>

          <div className="lg:col-span-6 p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Прогноз на 30 дней</h3>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500">Без OmniEconomy</div>
                <div className="mt-1 text-xl font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  ${calc.rawUsd.toFixed(0)}
                </div>
                <div className="font-mono text-[11px] text-slate-500">{(calc.rawMonthlyTokens / 1_000_000).toFixed(1)}M токенов</div>
              </div>
              <div className="p-3 rounded bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900">
                <div className="text-emerald-700 dark:text-emerald-300">С OmniEconomy (-{calc.savingsPct}%)</div>
                <div className="mt-1 text-xl font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                  ${calc.omniUsd.toFixed(0)}
                </div>
                <div className="font-mono text-[11px] text-emerald-700/80 dark:text-emerald-300/80">{(calc.omniMonthlyTokens / 1_000_000).toFixed(1)}M токенов</div>
              </div>
            </div>
            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between font-mono">
                <span className="text-slate-500">Экономия бюджета в месяц</span>
                <span className="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">${calc.savedUsd.toFixed(0)}</span>
              </div>
              <div className="h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${calc.savingsPct}%` }} />
              </div>
              <div className="text-[11px] font-mono text-slate-500">
                Сохранено {(calc.savedTokens / 1_000_000).toFixed(1)}M токенов контекста (в Tier 0 Local — $0 за API).
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Сравнение 30-дневного счёта по провайдерам:</div>
              <div className="divide-y divide-slate-200 dark:divide-slate-800 text-[11px] font-mono">
                {[
                  { name: 'Claude Sonnet 4.6 ($3/1M)', price: 3.0 },
                  { name: 'OpenAI GPT-4.1 ($2/1M)', price: 2.0 },
                  { name: 'Gemini 2.5 Pro ($1.25/1M)', price: 1.25 },
                  { name: 'RTX 3060 Local (Qwen/Gemma)', price: 0 },
                ].map((tierRow) => {
                  const baseUsd = (calc.rawMonthlyTokens / 1_000_000) * tierRow.price;
                  const netUsd = (calc.omniMonthlyTokens / 1_000_000) * tierRow.price;
                  return (
                    <div key={tierRow.name} className="py-1.5 flex items-center justify-between gap-2">
                      <span className="text-slate-700 dark:text-slate-300 truncate">{tierRow.name}</span>
                      <span className="tabular-nums whitespace-nowrap">
                        <span className="text-slate-400 line-through mr-2">${baseUsd.toFixed(0)}</span>
                        <span className="font-semibold text-emerald-600 dark:text-emerald-400">${netUsd.toFixed(0)}/мес</span>
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="lg:col-span-12 p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Реальный сканер бюджета токенов репозитория
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Сканирует живые файлы src/, server/ и server.ts через GET /api/economy/workspace-budget и находит самые тяжёлые модули
                </p>
              </div>
              <button
                type="button"
                disabled={budgetBusy}
                onClick={() => void handleScanWorkspaceBudget()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-40 whitespace-nowrap"
              >
                <FileCode2 className="w-3.5 h-3.5" />
                {budgetBusy ? 'Сканирование…' : 'Сканировать репозиторий'}
              </button>
            </div>

            {budgetErr && (
              <div role="alert" className="px-3 py-2 rounded bg-red-500/10 border border-red-500/30 text-xs text-red-500">
                {budgetErr}
              </div>
            )}

            {workspaceBudget && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono">
                  <div className="p-2.5 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
                    <span className="text-slate-500 block text-[10px]">Просканировано файлов</span>
                    <strong className="text-sm text-slate-900 dark:text-slate-100">{workspaceBudget.totalFiles}</strong>
                  </div>
                  <div className="p-2.5 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
                    <span className="text-slate-500 block text-[10px]">Сырой объём (токены)</span>
                    <strong className="text-sm text-slate-900 dark:text-slate-100">{workspaceBudget.totalTokens.toLocaleString('ru-RU')}</strong>
                  </div>
                  <div className="p-2.5 rounded bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900">
                    <span className="text-emerald-700 dark:text-emerald-300 block text-[10px]">Оценка .skeleton</span>
                    <strong className="text-sm text-emerald-700 dark:text-emerald-400">
                      {workspaceBudget.totalSkeletonTokens.toLocaleString('ru-RU')} (-{workspaceBudget.estSavingsPct}%)
                    </strong>
                  </div>
                  <div className="p-2.5 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
                    <span className="text-slate-500 block text-[10px]">Средний файл</span>
                    <strong className="text-sm text-slate-900 dark:text-slate-100">{workspaceBudget.avgFileTokens.toLocaleString('ru-RU')} ток.</strong>
                  </div>
                </div>

                <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-md">
                  <table className="w-full text-xs font-mono">
                    <thead className="bg-slate-50 dark:bg-[#0B0F17] text-slate-500 text-left">
                      <tr>
                        <th className="px-3 py-1.5 font-medium">Файл</th>
                        <th className="px-3 py-1.5 font-medium text-right">Строк</th>
                        <th className="px-3 py-1.5 font-medium text-right">Токенов</th>
                        <th className="px-3 py-1.5 font-medium text-right">.skeleton</th>
                        <th className="px-3 py-1.5 font-medium text-right">Действие</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {workspaceBudget.topHeavyFiles.map((f) => (
                        <tr key={f.path} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                          <td className="px-3 py-1.5 text-slate-800 dark:text-slate-200 truncate max-w-[320px]">{f.path}</td>
                          <td className="px-3 py-1.5 text-right tabular-nums text-slate-500">{f.lines.toLocaleString('ru-RU')}</td>
                          <td className="px-3 py-1.5 text-right tabular-nums text-amber-600 dark:text-amber-400">{f.estTokens.toLocaleString('ru-RU')}</td>
                          <td className="px-3 py-1.5 text-right tabular-nums text-emerald-600 dark:text-emerald-400">{f.estSkeletonTokens.toLocaleString('ru-RU')}</td>
                          <td className="px-3 py-1.5 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedWorkspaceFile(f.path);
                                setActiveSourcePath(f.path);
                                setActiveTab('economy');
                                setEconomySubTab('skeleton');
                                void handleLoadWorkspaceFile(f.path);
                              }}
                              className="px-2 py-0.5 rounded border border-blue-500/40 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/30"
                            >
                              Замерить
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
};
