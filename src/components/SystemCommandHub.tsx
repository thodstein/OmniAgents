import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  Blocks,
  Code2,
  Cpu,
  FlaskConical,
  HardDriveDownload,
  Monitor,
  Play,
  Presentation,
  RefreshCw,
  Search,
  Smartphone,
  Terminal,
  Workflow,
  Zap,
} from 'lucide-react';
import { apiGet, apiPost, type OmniAppState } from '../api/client';
import type { MobilePersona } from '../hooks/useRemoteBridge';

interface SystemCommandHubProps {
  state: OmniAppState;
  onRefresh: () => Promise<void>;
  onNavigateTab: (tab: string) => void;
  onPlanInOrchestrator?: (prompt: string) => void;
  onOpenMobileClient?: (persona: MobilePersona) => void;
}

interface LiveProbeMetrics {
  auditedAt: string | null;
  sessionsCount: number;
  runningSessions: number;
  wsClients: number;
  cliDaemons: number;
  pairedDevices: number;
  gitBranch: string;
  gitChanged: number;
  worktreesCount: number;
  codersSynced: number;
  codersTotal: number;
  watchersCount: number;
  watchersEnabled: number;
  winOnlineNodes: number;
  winRamPct: number;
  winCpuCount: number;
  winExecuted: number;
  winHitl: number;
  winBlocked: number;
  localLlmsOnline: number;
  localLlmsTotal: number;
  latencies: Record<string, number>;
  statuses: Record<string, 'ok' | 'warn'>;
}

const DEFAULT_METRICS: LiveProbeMetrics = {
  auditedAt: null,
  sessionsCount: 0,
  runningSessions: 0,
  wsClients: 0,
  cliDaemons: 0,
  pairedDevices: 0,
  gitBranch: '—',
  gitChanged: 0,
  worktreesCount: 0,
  codersSynced: 0,
  codersTotal: 6,
  watchersCount: 0,
  watchersEnabled: 0,
  winOnlineNodes: 0,
  winRamPct: 0,
  winCpuCount: 0,
  winExecuted: 0,
  winHitl: 0,
  winBlocked: 0,
  localLlmsOnline: 0,
  localLlmsTotal: 4,
  latencies: {},
  statuses: {},
};

export const SystemCommandHub: React.FC<SystemCommandHubProps> = ({
  state,
  onRefresh,
  onNavigateTab,
  onPlanInOrchestrator,
  onOpenMobileClient,
}) => {
  const [metrics, setMetrics] = useState<LiveProbeMetrics>(DEFAULT_METRICS);
  const [auditing, setAuditing] = useState(false);
  const [busyCard, setBusyCard] = useState<string | null>(null);
  const [actionBanner, setActionBanner] = useState<{
    tone: 'ok' | 'warn';
    text: string;
    output?: string;
    tab?: string;
    tabLabel?: string;
  } | null>(null);

  const runFullAudit = useCallback(async (showBanner = false) => {
    setAuditing(true);
    const timed = async <T,>(key: string, fn: () => Promise<T>): Promise<{ key: string; ms: number; val?: T; ok: boolean }> => {
      const t0 = performance.now();
      try {
        const val = await fn();
        return { key, ms: Math.max(1, Math.round(performance.now() - t0)), val, ok: true };
      } catch {
        return { key, ms: Math.max(1, Math.round(performance.now() - t0)), ok: false };
      }
    };

    try {
      const [remote, git, wt, coders, watchers, win, llms] = await Promise.all([
        timed('remote', () =>
          apiGet<{
            sessions?: Array<{ status?: string }>;
            liveWsClientsCount?: number;
            hostDaemonsCount?: number;
            devices?: unknown[];
          }>('/api/remote/status'),
        ),
        timed('git', () =>
          apiGet<{
            available?: boolean;
            branch?: string;
            clean?: boolean;
            stagedCount?: number;
            changedFiles?: unknown[];
            files?: unknown[];
            staged?: unknown[];
            unstaged?: unknown[];
            untracked?: unknown[];
            isGitRepo?: boolean;
          }>('/api/ide/git/status'),
        ),
        timed('worktrees', () => apiGet<{ worktrees?: unknown[] }>('/api/worktrees')),
        timed('coders', () =>
          apiGet<{ configs?: Array<{ alreadyConfigured?: boolean; existsInWorkspace?: boolean }> }>('/api/coders/status'),
        ),
        timed('watchers', () => apiGet<{ watchers?: Array<{ enabled?: boolean }> }>('/api/watchers')),
        timed('windows', () =>
          apiGet<{
            stats?: { onlineNodes: number; executed: number; pendingHitl: number; blocked: number };
            host?: { ramUsagePct: number; cpuCount: number };
          }>('/api/windows-agent/state'),
        ),
        timed('llms', () =>
          apiGet<{ runtimes?: Array<{ reachable: boolean }> }>('/api/coders/local-llms'),
        ),
      ]);

      const latencies: Record<string, number> = {};
      const statuses: Record<string, 'ok' | 'warn'> = {};
      for (const item of [remote, git, wt, coders, watchers, win, llms]) {
        latencies[item.key] = item.ms;
        statuses[item.key] = item.ok ? 'ok' : 'warn';
      }

      const sessions = remote.val?.sessions ?? [];
      const gitVal = git.val;
      const gitChanged = gitVal
        ? Array.isArray(gitVal.changedFiles)
          ? gitVal.changedFiles.length
          : Array.isArray(gitVal.files)
            ? gitVal.files.length
            : (gitVal.staged?.length ?? 0) + (gitVal.unstaged?.length ?? 0) + (gitVal.untracked?.length ?? 0)
        : 0;
      const coderList = coders.val?.configs ?? [];
      const watcherList = watchers.val?.watchers ?? [];
      const llmList = llms.val?.runtimes ?? [];

      setMetrics({
        auditedAt: new Date().toLocaleTimeString('ru-RU'),
        sessionsCount: sessions.length,
        runningSessions: sessions.filter((s) => s.status === 'running').length,
        wsClients: remote.val?.liveWsClientsCount ?? 0,
        cliDaemons: remote.val?.hostDaemonsCount ?? 0,
        pairedDevices: remote.val?.devices?.length ?? 0,
        gitBranch: gitVal?.branch || (gitVal?.available === false || gitVal?.isGitRepo === false ? 'no-git' : 'main'),
        gitChanged,
        worktreesCount: wt.val?.worktrees?.length ?? 0,
        codersSynced: coderList.filter((c) => c.alreadyConfigured || c.existsInWorkspace).length,
        codersTotal: coderList.length || 6,
        watchersCount: watcherList.length,
        watchersEnabled: watcherList.filter((w) => w.enabled !== false).length,
        winOnlineNodes: win.val?.stats?.onlineNodes ?? 0,
        winRamPct: win.val?.host?.ramUsagePct ?? 0,
        winCpuCount: win.val?.host?.cpuCount ?? 0,
        winExecuted: win.val?.stats?.executed ?? 0,
        winHitl: win.val?.stats?.pendingHitl ?? 0,
        winBlocked: win.val?.stats?.blocked ?? 0,
        localLlmsOnline: llmList.filter((r) => r.reachable).length,
        localLlmsTotal: llmList.length || 4,
        latencies,
        statuses,
      });

      if (showBanner) {
        const okCount = Object.values(statuses).filter((s) => s === 'ok').length;
        const avgMs = Math.round(
          Object.values(latencies).reduce((a, b) => a + b, 0) / Math.max(1, Object.values(latencies).length),
        );
        setActionBanner({
          tone: okCount === 7 ? 'ok' : 'warn',
          text: `Живой аудит ОС завершён: ${okCount}/7 подсистем ответили (ср. ${avgMs} мс).`,
        });
      }
    } finally {
      setAuditing(false);
    }
  }, []);

  useEffect(() => {
    void runFullAudit(false);
  }, [runFullAudit]);

  const runQuickAction = async (
    cardId: string,
    fn: () => Promise<{ tone: 'ok' | 'warn'; text: string; output?: string; tab?: string; tabLabel?: string }>,
  ) => {
    if (busyCard) return;
    setBusyCard(cardId);
    try {
      const result = await fn();
      setActionBanner(result);
      await runFullAudit(false);
    } catch (err) {
      setActionBanner({ tone: 'warn', text: `Ошибка: ${(err as Error).message}` });
    } finally {
      setBusyCard(null);
    }
  };

  const modules: Array<{
    id: string;
    tab: string;
    title: string;
    metric: string;
    sub: string;
    accent: string;
    Icon: React.ComponentType<{ className?: string }>;
    latencyKey?: string;
    badge?: string;
    actionLabel: string;
    onAction: () => void | Promise<void>;
  }> = [
    {
      id: 'agents',
      tab: 'agents',
      title: 'Управление агентами',
      metric: `${metrics.sessionsCount} сессий · ${metrics.runningSessions} акт.`,
      sub: `WS:${metrics.wsClients} · CLI:${metrics.cliDaemons}`,
      accent: 'text-blue-400',
      Icon: Terminal,
      latencyKey: 'remote',
      actionLabel: 'Опрос роя',
      onAction: () =>
        void runQuickAction('agents', async () => {
          const [mcp, rem] = await Promise.all([
            apiPost<{
              ok: boolean;
              latencyMs?: number;
              toolsCount?: number;
              serverName?: string;
            }>('/api/coders/handshake', { target: 'mcp' }),
            apiGet<{ sessions?: Array<{ id: string }> }>('/api/remote/status'),
          ]);
          const sessionCount = rem.sessions?.length ?? 0;
          let bcastSummary = 'активных сессий пока нет';
          if (sessionCount > 0) {
            const bcast = await apiPost<{
              ok: boolean;
              okCount?: number;
              total?: number;
              sentCount?: number;
              results?: Array<{ coder: string; ok: boolean; durationMs: number }>;
            }>('/api/agents/broadcast', { prompt: '/status' });
            const okSess = bcast.okCount ?? (bcast.results ?? []).filter((r) => r.ok).length;
            const totalSess = bcast.total ?? bcast.sentCount ?? bcast.results?.length ?? sessionCount;
            bcastSummary = `рассылка /status: ${okSess}/${totalSess} сессий`;
          }
          return {
            tone: mcp.ok ? 'ok' : 'warn',
            text: `Пульт агентов: MCP RPC (${mcp.serverName || 'omniagents-os-mcp'}, ${mcp.toolsCount ?? 0} инстр., ${mcp.latencyMs ?? 0} мс) · ${bcastSummary}.`,
            tab: 'agents',
            tabLabel: 'Перейти в Управление агентами',
          };
        }),
    },
    {
      id: 'ide',
      tab: 'ide',
      title: 'Код и IDE',
      metric: `Git: ${metrics.gitBranch}`,
      sub: `изм: ${metrics.gitChanged} · worktree: ${metrics.worktreesCount}`,
      accent: 'text-cyan-400',
      Icon: Code2,
      latencyKey: 'git',
      actionLabel: 'Git статус',
      onAction: () =>
        void runQuickAction('ide', async () => {
          const g = await apiGet<{
            available?: boolean;
            branch?: string;
            stagedCount?: number;
            changedFiles?: unknown[];
            files?: unknown[];
            isGitRepo?: boolean;
          }>('/api/ide/git/status');
          const count = Array.isArray(g.changedFiles)
            ? g.changedFiles.length
            : Array.isArray(g.files)
              ? g.files.length
              : 0;
          return {
            tone: 'ok',
            text: g.available === false || g.isGitRepo === false
              ? 'IDE готова: Git не инициализирован в рабочей папке.'
              : `IDE Git (${g.branch || 'main'}): изменённых файлов — ${count}${g.stagedCount ? ` (staged: ${g.stagedCount})` : ''}.`,
          };
        }),
    },
    {
      id: 'orchestrator',
      tab: 'orchestrator',
      title: 'Авто-Оркестратор',
      metric: `${state.workers.filter((w) => w.status === 'running').length} акт · ${state.workers.length} всего`,
      sub: 'DAG · Kahn · Меркл-корень',
      accent: 'text-violet-400',
      Icon: Workflow,
      actionLabel: 'Запуск DAG',
      onAction: () => {
        if (onPlanInOrchestrator) {
          onPlanInOrchestrator('Провести полный аудит безопасности, AST-зависимостей и готовности релиза');
        } else {
          onNavigateTab('orchestrator');
        }
      },
    },
    {
      id: 'coder',
      tab: 'coder',
      title: 'OmniCoder и Контекст',
      metric: `${state.llmModels.filter((m) => m.enabled).length}/${state.llmModels.length} моделей`,
      sub: `VRAM ${Math.round((state.vramUsedMb / 5200) * 100)}% · RTK сжатие`,
      accent: 'text-indigo-400',
      Icon: Cpu,
      actionLabel: 'AST-сжатие',
      onAction: () =>
        void runQuickAction('coder', async () => {
          const [disc, skel] = await Promise.all([
            apiPost<{ tools: Array<{ id: string; toolName?: string }> }>('/api/economy/discover', {
              query: 'security ast git',
              limit: 6,
            }),
            apiPost<{
              skeleton?: string;
              skeletonText?: string;
              originalChars?: number;
              skeletonChars?: number;
              savingsPct?: number;
              savedPct?: number;
              rawTokens?: number;
              skeletonTokens?: number;
              symbols?: string[];
            }>('/api/economy/skeleton', {
              source:
                'export async function routeContextEconomy(files: string[], budgetTokens: number): Promise<number> {\n  const kept = files.filter(Boolean);\n  return Math.min(budgetTokens, kept.length * 42);\n}\nexport class OmniTokenGuard {\n  verify(limit: number) { return limit > 0; }\n}',
            }),
          ]);
          const topTools = (disc.tools ?? []).slice(0, 3).map((t) => t.id || t.toolName).filter(Boolean).join(', ');
          const pct = skel.savingsPct ?? skel.savedPct ?? 0;
          const rawTok = skel.rawTokens ?? Math.max(1, Math.ceil((skel.originalChars ?? 0) / 4));
          const skelTok = skel.skeletonTokens ?? Math.max(1, Math.ceil((skel.skeletonChars ?? 0) / 4));
          const skeletonOut = skel.skeleton ?? skel.skeletonText;
          return {
            tone: 'ok',
            text: `OmniCoder Context Economy: отобрано ${disc.tools?.length ?? 0} MCP (${topTools || 'ok'}) · AST-скелет сжал контекст на ${pct}% (${rawTok} → ${skelTok} ток.).`,
            output: skeletonOut,
            tab: 'coder',
            tabLabel: 'Перейти в OmniCoder',
          };
        }),
    },
    {
      id: 'research_qa',
      tab: 'research_qa',
      title: 'Поиск, CDP и OmniQA',
      metric: `${state.archives.length} архив. · ${state.memory.dag.length} узл.`,
      sub: 'OpenResearch · Context7 · CDP',
      accent: 'text-teal-400',
      Icon: Search,
      actionLabel: 'Проверка QA',
      onAction: () =>
        void runQuickAction('research_qa', async () => {
          const qa = await apiPost<{
            windowsUia: { passed: boolean; controlsVerified: number; summary: string };
            fuzzAndBolero: { passed: boolean; iterations: number; crashes: number };
            gitleaksAudit?: { filesScanned: number; realRiskCount: number; durationMs: number };
          }>('/api/qa/lab', { ssimDelta: 0.0042 });
          const leaks = qa.gitleaksAudit?.realRiskCount ?? 0;
          return {
            tone: qa.windowsUia.passed && qa.fuzzAndBolero.passed && leaks === 0 ? 'ok' : 'warn',
            text: `OmniQA Lab: ${qa.windowsUia.controlsVerified} крейтов · Fuzzing ${qa.fuzzAndBolero.iterations} итер. (${qa.fuzzAndBolero.crashes} падений) · gitleaks: ${qa.gitleaksAudit?.filesScanned ?? 0} файлов, утечек ${leaks}.`,
            output: qa.windowsUia.summary,
            tab: 'research_qa',
            tabLabel: 'Открыть Поиск и OmniQA',
          };
        }),
    },
    {
      id: 'mcp',
      tab: 'mcp',
      title: 'MCP и Навыки',
      metric: `${state.skills.length} SK · ${state.mcpServers.length} MCP`,
      sub: `наблюдателей: ${metrics.watchersEnabled}/${metrics.watchersCount}`,
      accent: 'text-amber-400',
      Icon: Blocks,
      latencyKey: 'watchers',
      actionLabel: 'GitLeaks',
      onAction: () =>
        void runQuickAction('mcp', async () => {
          const res = await apiPost<{ run: { status: string; summary: string; durationMs: number } }>(
            '/api/watchers/watch-gitleaks-src/run',
            {},
          );
          return {
            tone: res.run.status === 'ok' ? 'ok' : 'warn',
            text: `GitLeaks Watcher [${res.run.status.toUpperCase()}]: ${res.run.summary} (${res.run.durationMs} мс).`,
          };
        }),
    },
    {
      id: 'sync',
      tab: 'sync',
      title: 'OmniSync и Сеть',
      metric: `Кодеры: ${metrics.codersSynced}/${metrics.codersTotal}`,
      sub: `${state.omniRoute?.config.defaultCombo || 'omniroute/auto'} · ${[
        state.bypassConfig?.enableSingbox,
        state.bypassConfig?.enableZapret,
        state.bypassConfig?.enableByedpi,
        state.bypassConfig?.enableAmneziaWg,
      ].filter(Boolean).length} сл.`,
      accent: 'text-emerald-400',
      Icon: Zap,
      latencyKey: 'coders',
      actionLabel: 'Синхр. кодеров',
      onAction: () =>
        void runQuickAction('sync', async () => {
          const res = await apiPost<{ syncedCount: number; totalCoders?: number; total?: number }>('/api/coders/sync-all', {
            useOmniRoute: true,
            omniRouteCombo: state.omniRoute?.config.defaultCombo || 'omniroute/auto',
          });
          return {
            tone: 'ok',
            text: `Синхронизировано кодеров: ${res.syncedCount}/${res.totalCoders ?? res.total ?? 6}.`,
          };
        }),
    },
    {
      id: 'distill',
      tab: 'distill',
      title: 'OmniDistill Trainer',
      metric: `${state.loras.length} LoRA · ${state.distillTraces.length} трасс`,
      sub: 'LoRA / ORPO · RTX 3060 <= 5.2 ГБ',
      accent: 'text-fuchsia-400',
      Icon: FlaskConical,
      actionLabel: 'Сбор трасс',
      onAction: () =>
        void runQuickAction('distill', async () => {
          const res = await apiPost<{ harvestedCount: number; redactedSecrets: number }>(
            '/api/distill/harvest-session',
            {},
          );
          await onRefresh();
          return {
            tone: 'ok',
            text: `OmniDistill: собрано трасс ${res.harvestedCount} (скрыто секретов: ${res.redactedSecrets}).`,
          };
        }),
    },
    {
      id: 'releases',
      tab: 'releases',
      title: 'Релизы и Доноры',
      metric: `${state.donors.length} доноров`,
      sub: `релизов: ${state.releases.length} · OmniGC`,
      accent: 'text-orange-400',
      Icon: HardDriveDownload,
      actionLabel: 'OmniGC',
      onAction: () =>
        void runQuickAction('releases', async () => {
          const res = await apiPost<{
            freedMb?: number;
            summary?: string;
            nvmeFreeGb?: number;
            report?: {
              removedTmpFiles?: number;
              reclaimedMb?: number;
              aiSlopFindings?: unknown[];
              realDiskStats?: { freeGb?: number };
            };
          }>('/api/gc/run', {});
          await onRefresh();
          const freedMb = res.report?.reclaimedMb ?? res.freedMb ?? 0;
          const tmpRemoved = res.report?.removedTmpFiles ?? 0;
          const freeGb = res.report?.realDiskStats?.freeGb ?? res.nvmeFreeGb ?? 0;
          const slopCount = res.report?.aiSlopFindings?.length ?? 0;
          return {
            tone: slopCount === 0 ? 'ok' : 'warn',
            text:
              res.summary ||
              `OmniGC завершён: tmp удалено ${tmpRemoved}, освобождено ${freedMb} МБ · NVMe свободно ${freeGb} ГБ · slop=${slopCount}.`,
          };
        }),
    },
    {
      id: 'studio',
      tab: 'studio',
      title: 'Студия, 3D и Наука',
      metric: 'AllSports 3D · 25 мышц',
      sub: 'OmniSlides · MedVerify',
      accent: 'text-rose-400',
      Icon: Presentation,
      actionLabel: 'Аудит 3D/Слайды',
      onAction: () =>
        void runQuickAction('studio', async () => {
          const [audit, deck] = await Promise.all([
            apiPost<{
              motionId: string;
              score: number;
              isSafe: boolean;
              riskFlags: unknown[];
              summary: string;
            }>('/api/allsports/audit', { motionId: 'powerlifting_back_squat' }),
            apiGet<{ deck?: { slides?: unknown[] }; slides?: unknown[] }>('/api/slides/active'),
          ]);
          const slidesCount = deck.deck?.slides?.length ?? deck.slides?.length ?? 0;
          return {
            tone: audit.isSafe ? 'ok' : 'warn',
            text: `AllSports 3D (${audit.motionId}): оценка ${audit.score}/100, рисков ${audit.riskFlags?.length ?? 0} · OmniSlides: ${slidesCount} слайдов готово.`,
            output: audit.summary,
            tab: 'studio',
            tabLabel: 'Открыть Студию 3D',
          };
        }),
    },
    {
      id: 'windows',
      tab: 'mobile',
      title: 'Windows & Local LLM',
      metric: metrics.winOnlineNodes > 0 ? `${metrics.winOnlineNodes} Win online` : `${metrics.winCpuCount} vCPU · RAM ${metrics.winRamPct}%`,
      sub: `LLM: ${metrics.localLlmsOnline}/${metrics.localLlmsTotal} · ок:${metrics.winExecuted} бан:${metrics.winBlocked}`,
      accent: 'text-sky-400',
      Icon: Monitor,
      latencyKey: 'windows',
      badge: metrics.winHitl > 0 ? `HITL ${metrics.winHitl}` : undefined,
      actionLabel: 'Процессы',
      onAction: () =>
        void runQuickAction('windows', async () => {
          const res = await apiPost<{
            task: { verdict: string; status: string; durationMs?: number; stdout?: string };
          }>('/api/windows-agent/dispatch', {
            prompt: 'Покажи топ процессов по памяти',
            backend: 'ollama',
          });
          return {
            tone: 'ok',
            text: `Win-агент [${res.task.verdict.toUpperCase()}]: ${res.task.status} (${res.task.durationMs ?? 0} мс).`,
            output: res.task.stdout?.split('\n').slice(0, 6).join('\n'),
          };
        }),
    },
    {
      id: 'mobile',
      tab: 'mobile',
      title: 'Удалённый Mobile',
      metric: `${metrics.pairedDevices} устр. · ${metrics.wsClients} WS`,
      sub: 'Antigravity · OpenCode · Win-ПК',
      accent: 'text-emerald-400',
      Icon: Smartphone,
      latencyKey: 'remote',
      actionLabel: 'Открыть PWA',
      onAction: () => {
        if (onOpenMobileClient) {
          onOpenMobileClient('antigravity_mobile');
        } else {
          onNavigateTab('mobile');
        }
      },
    },
  ];

  const healthyCount = Object.values(metrics.statuses).filter((s) => s === 'ok').length;
  const totalProbes = Object.keys(metrics.statuses).length;

  return (
    <section
      data-testid="system-command-hub"
      aria-label="Единый пульт управления системой"
      className="p-5 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Activity className="w-4 h-4 text-sky-500 shrink-0" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Единый пульт управления системой (12 модулей)
            </h2>
            {totalProbes > 0 && (
              <span className="px-2 py-0.5 rounded font-mono text-[10px] border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300">
                {healthyCount}/{totalProbes} онлайн
              </span>
            )}
            {metrics.auditedAt && (
              <span className="text-[11px] font-mono text-slate-500">{metrics.auditedAt}</span>
            )}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Каждый раздел — полноценное рабочее приложение. Запускайте живые действия прямо отсюда или переходите в нужный модуль.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void runFullAudit(true)}
          disabled={auditing}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium disabled:opacity-50 shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${auditing ? 'animate-spin' : ''}`} />
          <span>{auditing ? 'Проверка…' : 'Живой аудит ОС'}</span>
        </button>
      </div>

      {actionBanner && (
        <div
          data-testid="hub-action-banner"
          className={`p-3 rounded-lg border text-xs space-y-2 ${
            actionBanner.tone === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium">{actionBanner.text}</span>
            <div className="flex items-center gap-2 shrink-0">
              {actionBanner.tab && (
                <button
                  type="button"
                  onClick={() => onNavigateTab(actionBanner.tab!)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-medium"
                >
                  <span>{actionBanner.tabLabel || 'Открыть модуль'}</span>
                  <ArrowUpRight className="w-3 h-3" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setActionBanner(null)}
                className="text-[11px] font-mono opacity-70 hover:opacity-100"
              >
                ✕
              </button>
            </div>
          </div>
          {actionBanner.output && (
            <pre className="p-2 rounded bg-[#070B12] border border-slate-800 font-mono text-[10px] text-emerald-300 overflow-x-auto whitespace-pre">
              {actionBanner.output}
            </pre>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
        {modules.map((mod) => {
          const Icon = mod.Icon;
          const ms = mod.latencyKey ? metrics.latencies[mod.latencyKey] : undefined;
          const isBusy = busyCard === mod.id;
          return (
            <div
              key={mod.id}
              data-testid={`hub-card-${mod.id}`}
              className="p-3.5 rounded-lg bg-slate-50/80 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 hover:border-blue-500/60 transition-colors flex flex-col justify-between gap-2.5 min-w-0"
            >
              <div className="space-y-1.5 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigateTab(mod.tab)}
                    className="flex items-center gap-1.5 min-w-0 text-left group"
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${mod.accent}`} />
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 group-hover:text-blue-500 truncate">
                      {mod.title}
                    </span>
                  </button>
                  {mod.badge ? (
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-600 dark:text-amber-300 font-mono text-[9px] font-semibold shrink-0">
                      {mod.badge}
                    </span>
                  ) : ms !== undefined ? (
                    <span className="font-mono text-[10px] text-emerald-600 dark:text-emerald-400 shrink-0">
                      {ms}мс
                    </span>
                  ) : null}
                </div>

                <div className="text-xs font-mono font-medium text-slate-800 dark:text-slate-200 truncate">
                  {mod.metric}
                </div>
                <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate">
                  {mod.sub}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200/70 dark:border-slate-800/80">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void mod.onAction()}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-200/80 dark:bg-slate-800 hover:bg-blue-600 hover:text-white text-[10px] font-medium text-slate-800 dark:text-slate-200 transition-colors disabled:opacity-50"
                >
                  <Play className="w-2.5 h-2.5" />
                  <span>{isBusy ? '…' : mod.actionLabel}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateTab(mod.tab)}
                  aria-label={`Открыть ${mod.title}`}
                  className="inline-flex items-center gap-0.5 text-[10px] text-slate-500 hover:text-blue-500 transition-colors"
                >
                  <span>Раздел</span>
                  <ArrowUpRight className="w-3 h-3" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
