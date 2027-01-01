import React, { useEffect, useState } from 'react';
import { FileCode2, FolderOpen, GitBranch, RotateCcw, Save, ShieldCheck, Zap } from 'lucide-react';
import { apiGet, apiPost, type OmniAppState } from '../api/client';
import { ExplainDisclosure } from './ExplainDisclosure';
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
}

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

export const CoderEconomyView: React.FC<Props> = ({ state, onRefresh }) => {
  // SkillRouter v2 state
  const [intent, setIntent] = useState('Исправить ошибку компиляции lifetime в omni-sandbox и проверить zeroize');
  const [phase, setPhase] = useState<LifecyclePhase>('Debug');
  const [tier, setTier] = useState<CoderTier>('Tier0Local');
  const [errorOutput, setErrorOutput] = useState('error[E0597]: `buf` does not live long enough');
  const [routeResult, setRouteResult] = useState<SkillRoutingOutput | null>(null);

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
  const [sliceOut, setSliceOut] = useState<string>('');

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
      const [treeRes, gitRes] = await Promise.allSettled([
        apiGet<{ ok: boolean; tree?: IdeTreeNodeLite[] }>('/api/ide/tree'),
        apiGet<{ ok: boolean; changedFiles?: Array<{ path: string }> }>('/api/ide/git/status'),
      ]);
      if (cancelled) return;
      if (treeRes.status === 'fulfilled' && Array.isArray(treeRes.value.tree)) {
        const files = flattenWorkspaceCodeFiles(treeRes.value.tree);
        const preferred =
          files.find((f) => f === 'src/engine/agent_swarm_race.ts') ??
          files.find((f) => f === 'src/engine/core_engine.ts') ??
          files.find((f) => f.startsWith('src/engine/')) ??
          files[0] ??
          '';
        setWorkspaceFiles(files);
        setSelectedWorkspaceFile(preferred);
      }
      if (gitRes.status === 'fulfilled' && Array.isArray(gitRes.value.changedFiles)) {
        setGitChangedFiles(gitRes.value.changedFiles.map((f) => f.path).slice(0, 12));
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
      startLine: 95,
      count: 6,
    });
    setSliceOut(res.slice);
  };

  const handleCheckDcg = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiPost<CommandEvaluation>('/api/sandbox/dcg', { command: cmdInput });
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
        ? `Атомарная транзакция записана в .omni/sandbox-work/: синтаксис всех файлов валиден, CAS BLAKE3 снапшоты сохранены.`
        : `Атомарный откат выполнен (Rollback): ${res.error}. Все файлы .omni/sandbox-work/ возвращены к прежнему BLAKE3.`,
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

  return (
    <div className="space-y-8">
      {/* 1. OmniSkillRouter v2 (<15ms, 6 Signals, Prompt Cache Guard) */}
      <section className="p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              OmniSkillRouter v2 (6 сигналов, бюджет &lt; 15 мс) и Prompt Cache Guard
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Подбирает топ-3..5 навыков из {state.skills.length} и топ-6..10 MCP, замораживая статический префикс AGENTS.core.md
            </p>
          </div>
          {routeResult && (
            <div className="text-xs font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
              Время роутинга: {routeResult.latencyMs} мс · Префикс BLAKE3: {routeResult.staticPrefixBlake3.slice(0, 14)}…
            </div>
          )}
        </div>

        <div className="mt-3">
          <ExplainDisclosure
            compact
            title="Как работает OmniSkillRouter v2 и Prompt Cache Guard?"
            what="За <15 мс анализирует 6 сигналов (файлы репо, diff, интент, фазу, сигнатуру ошибки, тир модели) и отдаёт ровно 3–5 нужных навыков и до 10 MCP."
            why="Не тратит контекст на загрузку всех 50 SKILL.md сразу и сохраняет статический префикс AGENTS.core.md неизменным (100% cache hit по BLAKE3)."
            how="Движок OmniSkillRouterV2 в src/engine/core_engine.ts -> POST /api/router/route."
          />
        </div>

        <form onSubmit={handleRunRouter} className="mt-4 grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-4">
            <label htmlFor="router-intent" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Запрос / Намерение (Signal 3: Semantic Intent)
            </label>
            <input
              id="router-intent"
              type="text"
              value={intent}
              onChange={(e) => setIntent(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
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
              placeholder="E0597, RenderFlex overflow, SQLITE_BUSY..."
              className="w-full px-3 py-2 text-sm font-mono rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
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
              className="w-full px-3 py-2 text-sm rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
            >
              {(['Explore', 'Plan', 'Implement', 'Debug', 'Verify', 'Review', 'Release'] as LifecyclePhase[]).map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-3 flex flex-col justify-between">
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
                <option value="Tier0Local">Tier 0</option>
                <option value="Tier1Fast">Tier 1</option>
                <option value="Tier2Frontier">Tier 2</option>
              </select>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
              >
                <Zap className="w-3.5 h-3.5" />
                Подобрать
              </button>
            </div>
          </div>
        </form>

        {routeResult && (
          <div className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div>
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                Отобранные навыки (Топ-{routeResult.selectedSkills.length}) · Автовыгружено по фазе: {routeResult.unloadedByPhaseCount}
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {routeResult.selectedSkills.map((s) => (
                  <div key={s.id} className="py-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">{s.id}</span>
                      <span className="font-mono tabular-nums text-slate-500">score {s.score}</span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">{s.title}</p>
                  </div>
                ))}
              </div>
            </div>
            <div className="space-y-3">
              <div>
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Подключённые MCP (Lazy Hydration, макс. 10)
                </div>
                <div className="text-xs font-mono text-slate-700 dark:text-slate-300 leading-relaxed">
                  {routeResult.selectedMcpTools.join(' · ')}
                </div>
              </div>
              <div>
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Триггеры сигнатур ошибок
                </div>
                <div className="text-xs font-mono text-amber-700 dark:text-amber-400">
                  {routeResult.triggeredErrorSignatures.length > 0 ? routeResult.triggeredErrorSignatures.join(', ') : 'не сработали'}
                </div>
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Динамический суффикс ({tier === 'Tier2Frontier' ? 'полный SKILL.md' : 'compact.md <= 1200 токенов'}):{' '}
                <span className="font-mono tabular-nums">{routeResult.dynamicSuffixTokens} токенов</span>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 2. 8-Level Context Economy Lab */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Лаборатория 8-уровневой экономии контекста (75–92%)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              AST .skeleton (ruskel), Diff-Only Reread [unchanged, blake3=...] и Spill-to-File (&gt;4 КБ) + read_slice
            </p>
            <div className="mt-2">
              <ExplainDisclosure
                compact
                title="Зачем .skeleton, Diff-Only Reread и Spill-to-File?"
                what=".skeleton убирает тела функций (оставляя только сигнатуры), Diff-Only заменяет неизменённый файл коротким хешем BLAKE3, а Spill выносит логи >4 КБ на диск."
                why="Экономит 75–92% токенов на чтении исходников и выводе cargo/тестов, сохраняя доступ к нужным строкам через read_slice."
              />
            </div>
          </div>

          {/* Live Workspace File Loader */}
          <div className="p-2.5 rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 shrink-0">
                <FolderOpen className="w-3.5 h-3.5 text-blue-500" />
                <span>Файл проекта:</span>
              </div>
              <select
                aria-label="Реальный файл проекта для анализа контекста"
                value={selectedWorkspaceFile}
                onChange={(e) => setSelectedWorkspaceFile(e.target.value)}
                className="flex-1 min-w-[180px] px-2 py-1 text-xs font-mono rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              >
                {workspaceFiles.length === 0 ? (
                  <option value="">Загрузка дерева проекта...</option>
                ) : (
                  workspaceFiles.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))
                )}
              </select>
              <button
                type="button"
                onClick={() => void handleLoadWorkspaceFile()}
                disabled={loadingWorkspaceFile || !selectedWorkspaceFile}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <FileCode2 className="w-3.5 h-3.5" />
                {loadingWorkspaceFile ? 'Загрузка...' : 'Загрузить файл'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setSourceCode(SAMPLE_RUST_CODE);
                  setActiveSourcePath('crates/omni-sandbox/src/vault.rs');
                  setWorkspaceFileMeta(null);
                  setSkeletonOut(null);
                  setRereadOut(null);
                }}
                className="px-2 py-1 text-[11px] font-medium rounded border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                Пример Rust
              </button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
              <span className="truncate">Активный источник: {activeSourcePath}</span>
              {workspaceFileMeta && (
                <span className="text-emerald-700 dark:text-emerald-400 truncate">{workspaceFileMeta}</span>
              )}
            </div>
          </div>

          <textarea
            aria-label="Исходный код для AST skeleton и Diff-Only чтения"
            rows={7}
            value={sourceCode}
            onChange={(e) => setSourceCode(e.target.value)}
            className="w-full p-3 text-xs font-mono rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
          />

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleSkeleton}
              className="px-3 py-1.5 text-xs font-medium rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 whitespace-nowrap shrink-0"
            >
              Извлечь .skeleton
            </button>
            <button
              type="button"
              onClick={handleReread}
              className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              Diff-Only повторное чтение
            </button>
            <button
              type="button"
              onClick={handleTestSpill}
              className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              Тест Spill-to-File (&gt;4 КБ)
            </button>
            {spillOut?.spilled && (
              <button
                type="button"
                onClick={handleReadSlice}
                className="px-3 py-1.5 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
              >
                read_slice(95, 6)
              </button>
            )}
          </div>

          {skeletonOut && (
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
              <div className="text-xs font-mono text-emerald-700 dark:text-emerald-400 mb-1">
                AST .skeleton готов · Экономия символов: -{skeletonOut.savingsPct}% · Символы: {skeletonOut.symbols.join(', ')}
              </div>
              <pre className="p-3 text-xs font-mono rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 overflow-x-auto text-slate-800 dark:text-slate-200">
                {skeletonOut.skeleton}
              </pre>
            </div>
          )}

          {rereadOut && (
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 text-xs font-mono">
              <div className="text-slate-500 dark:text-slate-400">
                Режим: {rereadOut.mode} · Сэкономлено: {rereadOut.savedBytes} байт
              </div>
              <div className="mt-1 p-2 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 text-blue-700 dark:text-blue-400 break-all">
                {rereadOut.output.slice(0, 180)}
              </div>
            </div>
          )}

          {spillOut && (
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 text-xs font-mono space-y-2">
              <div className="text-amber-700 dark:text-amber-400">
                Spill-to-File: {spillOut.filePath} ({spillOut.originalBytes} байт → сводка {spillOut.summaryBytes} байт)
              </div>
              {sliceOut && (
                <pre className="p-2.5 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 text-emerald-700 dark:text-emerald-300 overflow-x-auto">
                  {sliceOut}
                </pre>
              )}
            </div>
          )}
        </div>

        {/* 3. Sandbox dcg Guard + Multi-File Atomic Rollback + Replay/Fork */}
        <div className="p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Песочница omni-sandbox: фильтр dcg и Атомарные транзакции
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              3-ступенчатый SIMD-фильтр команд &lt;10 мкс и откат пачки файлов по BLAKE3 CAS
            </p>
            <div className="mt-2">
              <ExplainDisclosure
                compact
                title="Что проверяют dcg, CAS Rollback и .omnisess Fork?"
                what="dcg перехватывает опасные команды (DENY или HITL), Atomic Batch откатывает всю пачку файлов при малейшей синтаксической ошибке, а Fork переносит шаг сессии в другого кодера."
                why="Агент никогда не оставит проект в полусломанном состоянии, а работу можно без потерь продолжить из другого CLI-кодера."
              />
            </div>
          </div>

          <form onSubmit={handleCheckDcg} className="flex gap-2">
            <input
              aria-label="Команда оболочки для проверки фильтром dcg"
              type="text"
              value={cmdInput}
              onChange={(e) => setCmdInput(e.target.value)}
              className="flex-1 px-3 py-2 text-xs font-mono rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              Проверить dcg
            </button>
          </form>

          {dcgResult && (
            <div className="p-3 rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 text-xs">
              <div className="flex items-center justify-between font-mono">
                <span className={dcgResult.verdict === 'DENY' ? 'text-red-600 dark:text-red-400 font-semibold' : dcgResult.verdict === 'HITL_APPROVAL' ? 'text-amber-600 dark:text-amber-400 font-semibold' : 'text-emerald-600 dark:text-emerald-400 font-semibold'}>
                  Вердикт: {dcgResult.verdict} (Stage {dcgResult.stage})
                </span>
                <span className="tabular-nums text-slate-500">{dcgResult.latencyMicros} мкс</span>
              </div>
              <p className="mt-1 text-slate-700 dark:text-slate-300">{dcgResult.reason} (правило: {dcgResult.rule})</p>
            </div>
          )}

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Multi-File Atomic Transactions (.omni/sandbox-work/ · CAS BLAKE3 Rollback)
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
              rows={4}
              value={sandboxDraft}
              onChange={(e) => setSandboxDraft(e.target.value)}
              className="w-full p-2.5 text-xs font-mono rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleTestAtomicRollback(false)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 whitespace-nowrap shrink-0"
              >
                <Save className="w-3.5 h-3.5" />
                Зафиксировать правку на диск
              </button>
              <button
                type="button"
                onClick={() => handleTestAtomicRollback(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Тест сломанной пачки → Rollback
              </button>
            </div>
            {atomicMsg && <p className="text-xs text-slate-700 dark:text-slate-300">{atomicMsg}</p>}
            {sandboxDiff && (
              <pre className="p-2.5 rounded bg-slate-950 text-emerald-300 border border-slate-800 text-[11px] font-mono overflow-x-auto max-h-32 whitespace-pre-wrap">
                {sandboxDiff}
              </pre>
            )}
            {sandboxSnapshots.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <div className="text-[11px] font-mono text-slate-500">
                  CAS Snapshot History ({sandboxSnapshots.length}):
                </div>
                <div className="max-h-28 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] px-2.5">
                  {sandboxSnapshots.slice().reverse().map((snap) => (
                    <div key={snap.snapshotId} className="py-1.5 flex items-center justify-between gap-2 text-[11px] font-mono">
                      <span className="truncate text-slate-700 dark:text-slate-300">
                        [{snap.snapshotId}] {snap.path} · {snap.blake3.slice(0, 10)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRollbackToSnapshot(snap.snapshotId)}
                        className="text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                      >
                        Откатить к снапшоту
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* .omnisess Replay & Fork from Step N */}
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
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-48 overflow-y-auto">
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
                    onClick={() => handleFork(st.step)}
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
      </section>
    </div>
  );
};
