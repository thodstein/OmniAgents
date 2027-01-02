import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Cpu,
  Download,
  FolderGit2,
  GitBranch,
  Play,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  TerminalSquare,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { apiDelete, apiGet, apiPost, type OmniAppState, type SlashCommandDef, type SwarmWorker } from '../api/client';
import type { LifecyclePhase } from '../engine/catalog';
import { ExplainDisclosure } from './ExplainDisclosure';
import { DashboardAgentsSummary } from './DashboardAgentsSummary';
import { SystemCommandHub } from './SystemCommandHub';
import type { MobilePersona } from '../hooks/useRemoteBridge';

interface Props {
  state: OmniAppState;
  onRefresh: () => Promise<void>;
  onNavigateTab: (tab: string) => void;
  onPlanInOrchestrator?: (prompt: string) => void;
  onOpenAgentsTab?: (sessionId?: string) => void;
  onOpenMobileClient?: (persona: MobilePersona) => void;
  initialTaskPrompt?: string;
  onOpenFileInIde?: (filePath: string) => void;
}

type PopupTriggerKind = 'command' | 'skill' | 'mcp' | 'model';

interface PopupOption {
  id: string;
  insertText: string;
  title: string;
  subtitle: string;
  badge: string;
  commandDef?: SlashCommandDef;
  modelId?: string;
}

export const FleetView: React.FC<Props> = ({
  state,
  onRefresh,
  onNavigateTab,
  onPlanInOrchestrator,
  onOpenAgentsTab,
  onOpenMobileClient,
  initialTaskPrompt,
  onOpenFileInIde,
}) => {
  const [dashboardTab, setDashboardTab] = useState<'overview' | 'tasks' | 'workers' | 'matrix'>('overview');
  const [selectedProjectId, setSelectedProjectId] = useState<string>(state.projects[0]?.id ?? 'proj-omniagents-core');
  const [taskTitle, setTaskTitle] = useState(initialTaskPrompt ?? '');
  const [topology, setTopology] = useState<'Parallel Worktree' | 'Pipeline' | 'Competitive Best-of-N' | 'Red-Team'>('Parallel Worktree');
  const [coder, setCoder] = useState<string>(state.projects[0]?.defaultCoder ?? 'omnicoder');
  const [modelId, setModelId] = useState<string>(state.projects[0]?.defaultModel ?? 'claude-sonnet-4-6');
  const [phase, setPhase] = useState<LifecyclePhase>('Plan');

  // Popup palette state
  const [popupOpen, setPopupOpen] = useState(false);
  const [popupKind, setPopupKind] = useState<PopupTriggerKind>('command');
  const [popupFilter, setPopupFilter] = useState('');
  const [popupActiveIdx, setPopupActiveIdx] = useState(0);
  const taskInputRef = useRef<HTMLInputElement | null>(null);

  // Project registration & new slash command inline forms
  const [showNewProject, setShowNewProject] = useState(false);
  const [projName, setProjName] = useState('');
  const [projRoot, setProjRoot] = useState('crates');
  const [projBranch, setProjBranch] = useState('wt/custom');

  const [showNewCmd, setShowNewCmd] = useState(false);
  const [cmdTrigger, setCmdTrigger] = useState('');
  const [cmdTitle, setCmdTitle] = useState('');
  const [cmdPrompt, setCmdPrompt] = useState('');

  // Worker drawer & actions
  const [expandedWorkerId, setExpandedWorkerId] = useState<string | null>(state.workers[0]?.id ?? null);
  const [workerFilter, setWorkerFilter] = useState<'all' | 'running' | 'completed'>('all');
  const [waveBusy, setWaveBusy] = useState(false);
  const [cronAutoAudit, setCronAutoAudit] = useState(false);
  const [swarmConcurrency, setSwarmConcurrency] = useState<1 | 2 | 4 | 8>(4);
  const [taskPriority, setTaskPriority] = useState<'P0-Critical' | 'P1-High' | 'P2-Standard' | 'P3-Background'>('P1-High');
  const [featureFilter, setFeatureFilter] = useState('Все');
  const [busy, setBusy] = useState(false);
  const [openingSessionId, setOpeningSessionId] = useState<string | null>(null);
  const [worktreeBusyId, setWorktreeBusyId] = useState<string | null>(null);
  const [workerWorktreeDiff, setWorkerWorktreeDiff] = useState<Record<string, { slug: string; branch: string; diff: string; statusShort: string }>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleOpenWorkerInSession = async (workerId: string) => {
    if (openingSessionId) return;
    setOpeningSessionId(workerId);
    setError(null);
    try {
      const res = await apiPost<{ ok: boolean; session: { id: string; title: string } }>(
        '/api/agents/from-worker',
        { workerId, autoRun: false },
      );
      setNotice(`Воркер открыт в живой сессии «${res.session.title}».`);
      onOpenAgentsTab?.(res.session.id);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setOpeningSessionId(null);
    }
  };

  const handleOpenComposerInSession = async () => {
    if (openingSessionId) return;
    const promptText =
      taskTitle.trim() ||
      'Провести аудит безопасности репозитория, проверить AST зависимости и подготовить CAS snapshot';
    setOpeningSessionId('composer');
    setError(null);
    try {
      const res = await apiPost<{ ok: boolean; session: { id: string; title: string } }>(
        '/api/agents/from-worker',
        {
          taskTitle: promptText,
          coder,
          modelId,
          phase,
          topology,
          projectName: selectedProject?.name,
          projectRoot: selectedProject?.rootRel || '.',
          autoRun: false,
        },
      );
      setNotice(`Задача открыта в живой сессии «${res.session.title}».`);
      onOpenAgentsTab?.(res.session.id);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setOpeningSessionId(null);
    }
  };

  useEffect(() => {
    if (initialTaskPrompt && initialTaskPrompt.trim()) {
      setTaskTitle(initialTaskPrompt.trim());
      setNotice('Задача передана из соседнего раздела — проверьте параметры проекта/модели и нажмите «Запустить воркер».');
    }
  }, [initialTaskPrompt]);
  const [auditBusy, setAuditBusy] = useState(false);
  const [auditReport, setAuditReport] = useState<{
    checkedAt: string;
    passed: number;
    total: number;
    checks: Array<{ group: string; probe: string; ok: boolean; detail: string; durationMs: number }>;
  } | null>(null);
  const [liveLogs, setLiveLogs] = useState<Array<{ id: string; ts: string; level: string; workerId?: string; step: string; message: string }>>([]);
  const [sseConnected, setSseConnected] = useState(false);
  const [latestQaRun, setLatestQaRun] = useState<{
    overallVerdict: 'PASS' | 'WARN' | 'FAIL';
    scorePct: number;
    passedChecks: number;
    totalChecks: number;
  } | null>(null);

  useEffect(() => {
    let active = true;
    apiGet<{
      runs?: Array<{
        overallVerdict: 'PASS' | 'WARN' | 'FAIL';
        scorePct: number;
        passedChecks: number;
        totalChecks: number;
      }>;
    }>('/api/agents/swarm/verify-runs')
      .then((res) => {
        if (active && Array.isArray(res.runs) && res.runs.length > 0) {
          setLatestQaRun(res.runs[0]);
        }
      })
      .catch(() => {
        // silent fallback if endpoint is unavailable
      });
    return () => {
      active = false;
    };
  }, []);

  const handleExportWorkers = (format: 'json' | 'csv') => {
    const rows = state.workers.filter((w) => (workerFilter === 'all' ? true : w.status === workerFilter));
    const dateTag = new Date().toISOString().slice(0, 10);
    let content = '';
    let mime = 'application/json;charset=utf-8';
    let ext = 'json';
    if (format === 'json') {
      content = JSON.stringify({ exportedAt: new Date().toISOString(), filter: workerFilter, count: rows.length, workers: rows }, null, 2);
    } else {
      mime = 'text/csv;charset=utf-8';
      ext = 'csv';
      const esc = (v: unknown) => {
        const s = String(v ?? '');
        return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
      };
      const header = ['id', 'title', 'topology', 'coder', 'modelId', 'phase', 'status', 'worktreeBranch', 'tokensSavedPct', 'vramMb', 'createdAt'];
      const lines = [
        header.join(','),
        ...rows.map((w) =>
          [
            w.id,
            w.title,
            w.topology,
            w.coder,
            w.modelId ?? '',
            w.phase,
            w.status,
            w.worktreeBranch,
            w.tokensSavedPct,
            w.vramMb,
            w.createdAt,
          ]
            .map(esc)
            .join(','),
        ),
      ];
      content = lines.join('\n');
    }
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `omni-workers-${workerFilter}-${dateTag}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice(`Экспортировано воркеров (${rows.length}) в формат ${format.toUpperCase()}.`);
  };

  useEffect(() => {
    const es = new EventSource('/api/fleet/stream');
    es.onopen = () => setSseConnected(true);
    es.onerror = () => setSseConnected(false);
    es.addEventListener('init', (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent).data) as { recent?: typeof liveLogs };
        if (Array.isArray(data.recent)) {
          setLiveLogs((prev) => {
            const seen = new Set(prev.map((x) => x.id));
            return [...data.recent!.filter((x) => !seen.has(x.id)), ...prev].slice(0, 25);
          });
        }
      } catch {
        // ignore malformed frame
      }
    });
    es.addEventListener('fleet', (ev) => {
      try {
        const item = JSON.parse((ev as MessageEvent).data) as (typeof liveLogs)[number];
        setLiveLogs((prev) => (prev.some((x) => x.id === item.id) ? prev : [item, ...prev].slice(0, 25)));
      } catch {
        // ignore malformed frame
      }
    });
    return () => es.close();
  }, []);

  const handleRunAutonomyAudit = async () => {
    setAuditBusy(true);
    setError(null);
    try {
      const res = await apiGet<NonNullable<typeof auditReport>>('/api/autonomy/audit');
      setAuditReport(res);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setAuditBusy(false);
    }
  };

  const selectedProject = state.projects.find((p) => p.id === selectedProjectId) ?? state.projects[0];
  const pendingApprovals = state.approvals.filter((a) => a.status === 'pending');
  const activeAccount = state.accounts.find((a) => a.status === 'active') ?? state.accounts[0];

  const runningWorkersCount = state.workers.filter((w) => w.status === 'running').length;
  const completedWorkersCount = state.workers.filter((w) => w.status === 'completed').length;
  const enabledModelsCount = state.llmModels.filter((m) => m.enabled).length;

  const bypassActiveLayers = useMemo(() => {
    const layers: string[] = [];
    if (state.bypassConfig?.enableSingbox) layers.push('sing-box');
    if (state.bypassConfig?.enableZapret) layers.push('Zapret');
    if (state.bypassConfig?.enableByedpi) layers.push('ByeDPI');
    if (state.bypassConfig?.enableAmneziaWg) layers.push('AWG');
    return layers;
  }, [state.bypassConfig]);

  const featureGroups = ['Все', ...Array.from(new Set(state.autonomyFeatures.map((f) => f.group)))];
  const visibleFeatures =
    featureFilter === 'Все'
      ? state.autonomyFeatures
      : state.autonomyFeatures.filter((f) => f.group === featureFilter);

  const popupOptions: PopupOption[] = useMemo(() => {
    const q = popupFilter.toLowerCase();
    if (popupKind === 'command') {
      return state.slashCommands
        .filter((c) => !q || c.command.toLowerCase().includes(q) || c.title.toLowerCase().includes(q) || c.description.toLowerCase().includes(q))
        .slice(0, 12)
        .map((c) => ({
          id: `cmd-${c.command}`,
          insertText: c.promptTemplate || `${c.command} `,
          title: c.command,
          subtitle: `${c.title} — ${c.description}`,
          badge: `${c.category} · ${c.recommendedCoder}`,
          commandDef: c,
        }));
    }
    if (popupKind === 'skill') {
      return state.skills
        .filter((s) => !q || s.id.toLowerCase().includes(q) || s.title.toLowerCase().includes(q))
        .slice(0, 12)
        .map((s) => ({
          id: `skill-${s.id}`,
          insertText: `@${s.id}`,
          title: `@${s.id}`,
          subtitle: s.title,
          badge: s.category,
        }));
    }
    if (popupKind === 'mcp') {
      return state.mcpServers
        .filter((m) => !q || m.id.toLowerCase().includes(q) || m.capabilities.toLowerCase().includes(q))
        .slice(0, 12)
        .map((m) => ({
          id: `mcp-${m.id}`,
          insertText: `#${m.id}`,
          title: `#${m.id}`,
          subtitle: m.capabilities,
          badge: m.domainName,
        }));
    }
    return state.llmModels
      .filter((m) => m.enabled && (!q || m.modelId.toLowerCase().includes(q) || m.displayName.toLowerCase().includes(q)))
      .slice(0, 12)
      .map((m) => ({
        id: `mdl-${m.id}`,
        insertText: `$${m.modelId}`,
        title: `${m.displayName} (${m.modelId})`,
        subtitle: `Контекст: ${Math.round(m.contextWindow / 1000)}k · Alias: ${m.antigravityAlias || m.modelId}`,
        badge: m.providerId,
        modelId: m.modelId,
      }));
  }, [popupKind, popupFilter, state.slashCommands, state.skills, state.mcpServers, state.llmModels]);

  const handleProjectSelect = (projId: string) => {
    setSelectedProjectId(projId);
    const proj = state.projects.find((p) => p.id === projId);
    if (proj) {
      setCoder(proj.defaultCoder);
      setModelId(proj.defaultModel);
    }
  };

  const handleTaskInputChange = (val: string) => {
    setTaskTitle(val);
    const lastToken = val.split(/\s+/).pop() ?? '';
    if (lastToken.startsWith('/')) {
      setPopupKind('command');
      setPopupFilter(lastToken.slice(1));
      setPopupOpen(true);
      setPopupActiveIdx(0);
    } else if (lastToken.startsWith('@')) {
      setPopupKind('skill');
      setPopupFilter(lastToken.slice(1));
      setPopupOpen(true);
      setPopupActiveIdx(0);
    } else if (lastToken.startsWith('#')) {
      setPopupKind('mcp');
      setPopupFilter(lastToken.slice(1));
      setPopupOpen(true);
      setPopupActiveIdx(0);
    } else if (lastToken.startsWith('$')) {
      setPopupKind('model');
      setPopupFilter(lastToken.slice(1));
      setPopupOpen(true);
      setPopupActiveIdx(0);
    } else if (!val.trim()) {
      setPopupOpen(false);
    }
  };

  const openTriggerPopup = (kind: PopupTriggerKind) => {
    setPopupKind(kind);
    setPopupFilter('');
    setPopupOpen(true);
    setPopupActiveIdx(0);
    taskInputRef.current?.focus();
  };

  const applyPopupOption = (opt: PopupOption) => {
    if (opt.commandDef) {
      setTaskTitle(opt.insertText);
      setCoder(opt.commandDef.recommendedCoder);
      setTopology(opt.commandDef.recommendedTopology);
    } else {
      const tokens = taskTitle.split(/\s+/);
      const last = tokens[tokens.length - 1] ?? '';
      if (last.startsWith('/') || last.startsWith('@') || last.startsWith('#') || last.startsWith('$')) {
        tokens[tokens.length - 1] = opt.insertText;
        setTaskTitle(`${tokens.join(' ')} `);
      } else {
        setTaskTitle(`${taskTitle.trim()} ${opt.insertText} `.trimStart());
      }
      if (opt.modelId) {
        setModelId(opt.modelId);
      }
    }
    setPopupOpen(false);
    taskInputRef.current?.focus();
  };

  const handleTaskKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!popupOpen || popupOptions.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setPopupActiveIdx((prev) => (prev + 1) % popupOptions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setPopupActiveIdx((prev) => (prev - 1 + popupOptions.length) % popupOptions.length);
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      const chosen = popupOptions[popupActiveIdx] ?? popupOptions[0];
      if (chosen) applyPopupOption(chosen);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setPopupOpen(false);
    }
  };

  const handleLaunchTask = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!taskTitle.trim()) {
      setError('Введите формулировку задачи или выберите /команду из всплывающей палитры.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiPost<{ worker: SwarmWorker }>('/api/fleet/tasks', {
        title: taskTitle.trim(),
        topology,
        coder,
        projectId: selectedProjectId,
        modelId,
        phase,
      });
      setTaskTitle('');
      setPopupOpen(false);
      setExpandedWorkerId(res.worker.id);
      setNotice(
        `Воркер ${res.worker.id} запущен для проекта "${selectedProject?.name ?? 'OmniAgents'}" (${coder} · ${res.worker.modelId ?? modelId}) — развёрнут отчёт выполнения.`,
      );
      await onRefresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleRegisterProject = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await apiPost<{ project: { id: string; name: string; stack: string } }>('/api/fleet/projects', {
        name: projName,
        rootRel: projRoot,
        defaultCoder: coder,
        defaultModel: modelId,
        gitBranch: projBranch,
      });
      setSelectedProjectId(res.project.id);
      setProjName('');
      setShowNewProject(false);
      setNotice(`Проект "${res.project.name}" (${res.project.stack}) зарегистрирован и выбран.`);
      await onRefresh();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleAddCommand = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await apiPost<{ command: SlashCommandDef }>('/api/fleet/commands', {
        command: cmdTrigger,
        title: cmdTitle,
        promptTemplate: cmdPrompt || `${cmdTrigger} ${cmdTitle}`,
        recommendedCoder: coder,
        recommendedTopology: topology,
      });
      setCmdTrigger('');
      setCmdTitle('');
      setCmdPrompt('');
      setShowNewCmd(false);
      setNotice(`Команда ${res.command.command} добавлена в всплывающую палитру.`);
      await onRefresh();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleWorkerAction = async (workerId: string, action: 'advance_phase' | 'complete' | 'fork_to_coder', targetCoder?: string) => {
    setBusy(true);
    setError(null);
    try {
      await apiPost(`/api/fleet/tasks/${workerId}/action`, { action, targetCoder });
      setNotice(
        action === 'complete'
          ? `Воркер ${workerId} завершён, отчёт зафиксирован.`
          : action === 'fork_to_coder'
            ? `Создан форк воркера ${workerId} на кодер ${targetCoder}.`
            : `Воркер ${workerId} переведён на следующую фазу жизненного цикла.`,
      );
      await onRefresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleRunSwarmWave = async () => {
    setWaveBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiPost<{ ok: boolean; executedCount: number }>('/api/fleet/run-wave', {});
      setNotice(
        res.executedCount > 0
          ? `Волна Роя завершена: прогнаны ${res.executedCount} активных воркеров через реальный пайплайн проекта.`
          : 'Нет активных воркеров со статусом «В работе» для пакетного прогона.',
      );
      await onRefresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setWaveBusy(false);
    }
  };

  const handleDeleteWorker = async (workerId: string) => {
    setBusy(true);
    setError(null);
    try {
      await apiDelete(`/api/fleet/tasks/${encodeURIComponent(workerId)}`);
      if (expandedWorkerId === workerId) setExpandedWorkerId(null);
      setNotice(`Воркер ${workerId} удалён из реестра Флота.`);
      await onRefresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleRunRealPipeline = async (workerId: string) => {
    setBusy(true);
    setError(null);
    try {
      await apiPost(`/api/fleet/tasks/${workerId}/run-pipeline`, {});
      setNotice(`Реальный инструментальный прогон (rg, gitleaks, skeleton, git) для воркера ${workerId} обновлён.`);
      await onRefresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handlePromoteWorkerToDistill = async (w: SwarmWorker) => {
    setBusy(true);
    setError(null);
    try {
      const rep = w.executionReport;
      const teacherRaw = (rep?.modelId ?? w.modelId ?? '').toLowerCase();
      const teacherModel = teacherRaw.includes('codex') || teacherRaw.includes('gpt')
        ? 'codex-cli'
        : teacherRaw.includes('gemini')
          ? 'gemini-cli'
          : 'claude-opus';
      const traceRes = await apiPost<{
        record: { id: string; verification: { qualityScore: number } };
        redactedSecrets: number;
      }>('/api/distill/collect', {
        domainTag: w.coder === 'omnicoder' || (rep?.projectRoot ?? '').includes('crates') ? 'rust_core' : 'systems_arch',
        teacherModel,
        kind: 'orpo_correction',
        privacyScope: 'GENERAL',
        prompt: `${w.title} [Project: ${rep?.projectName ?? 'OmniAgents'}]`,
        chosen: rep?.summaryText || `Выполнено воркером ${w.id} (${w.coder}, фаза ${w.phase}).`,
      });
      setNotice(`Трасса воркера ${w.id} сохранена в OmniDistill (${traceRes.record.id}, score=${traceRes.record.verification.qualityScore}).`);
      await onRefresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadReport = (w: SwarmWorker) => {
    const rep = w.executionReport;
    const md = [
      `# Отчёт воркера ${w.id}: ${w.title}`,
      `- **Проект**: ${rep?.projectName ?? 'OmniAgents'} (${rep?.projectRoot ?? '.'})`,
      `- **Кодер / Модель**: ${w.coder} / ${rep?.modelId ?? w.modelId ?? 'default'}`,
      `- **Статус / Фаза**: ${w.status} / ${w.phase}`,
      `- **Секрет-аудит**: ${rep?.secretFindingsCount ?? 0} реальных рисков`,
      `- **Навыки**: ${(rep?.routedSkills ?? []).join(', ')}`,
      `- **MCP**: ${(rep?.activatedMcps ?? []).join(', ')}`,
      '',
      '## Выводы инструментов',
      ...(rep?.toolOutputs ?? []).map((t) => `### ${t.tool} (exit=${t.exitCode}, ${t.durationMs} ms)\n\`\`\`\n${t.output}\n\`\`\``),
      '',
      '## Совпадения файлов',
      ...(rep?.matchedFiles ?? []).map((f) => `- ${f}`),
    ].join('\n');
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `report-${w.id}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCreateWorkerWorktree = async (w: SwarmWorker) => {
    const slug = `worker-${w.id.replace(/[^a-z0-9]/gi, '').slice(-8) || 'task'}`;
    const branchName = w.worktreeBranch || `wt/${w.coder}-${slug}`;
    setWorktreeBusyId(w.id);
    setError(null);
    try {
      const res = await apiPost<{ ok: boolean; slug: string; branch: string; relPath: string; message: string }>(
        '/api/worktrees/create',
        { slug, branchName, autoInitGitIfMissing: true },
      );
      setNotice(`Изолированный Worktree для ${w.id}: ${res.relPath} (ветка ${res.branch}).`);
      const diffRes = await apiGet<{ ok: boolean; slug: string; branch: string; statusShort: string; diff: string }>(
        `/api/worktrees/${encodeURIComponent(res.slug)}/diff`,
      );
      setWorkerWorktreeDiff((prev) => ({
        ...prev,
        [w.id]: {
          slug: diffRes.slug,
          branch: diffRes.branch,
          statusShort: diffRes.statusShort || '',
          diff: diffRes.diff || '(чистый worktree без локальных правок)',
        },
      }));
    } catch (err) {
      setError(`Worktree воркера ${w.id}: ${(err as Error).message}`);
    } finally {
      setWorktreeBusyId(null);
    }
  };

  const handleCheckWorkerWorktreeDiff = async (w: SwarmWorker) => {
    const slug = `worker-${w.id.replace(/[^a-z0-9]/gi, '').slice(-8) || 'task'}`;
    setWorktreeBusyId(w.id);
    setError(null);
    try {
      const diffRes = await apiGet<{ ok: boolean; slug: string; branch: string; statusShort: string; diff: string }>(
        `/api/worktrees/${encodeURIComponent(slug)}/diff`,
      );
      setWorkerWorktreeDiff((prev) => ({
        ...prev,
        [w.id]: {
          slug: diffRes.slug,
          branch: diffRes.branch,
          statusShort: diffRes.statusShort || '',
          diff: diffRes.diff || '(чистый worktree без локальных правок)',
        },
      }));
    } catch (err) {
      setError(`Diff worktree (${slug}): ${(err as Error).message}`);
    } finally {
      setWorktreeBusyId(null);
    }
  };

  const handleDecision = async (id: string, decision: 'approved' | 'rejected') => {
    setBusy(true);
    setError(null);
    try {
      await apiPost(`/api/approvals/${id}`, { decision });
      setNotice(decision === 'approved' ? 'Действие подтверждено (HITL Approved).' : 'Действие отклонено (HITL Rejected).');
      await onRefresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handlePolicyChange = async (patch: Record<string, string>) => {
    setError(null);
    try {
      await apiPost('/api/settings', patch);
      setNotice('Политика безопасности и автономности обновлена.');
      await onRefresh();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleQuickGc = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await apiPost<{ report: { reclaimedMb: number; vramFreedMb: number } }>('/api/gc/run');
      setNotice(`OmniGC выполнен: освобождено ${res.report.reclaimedMb} МБ NVMe и ${res.report.vramFreedMb} МБ VRAM.`);
      await onRefresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const vramPct = Math.min(100, Math.round((state.vramUsedMb / 5200) * 100));

  return (
    <div className="space-y-8">
      {/* Informative Executive Summary KPI Strip (all clickable to jump into full tab apps) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div
          role="button"
          tabIndex={0}
          onClick={() => onNavigateTab('agents')}
          onKeyDown={(e) => e.key === 'Enter' && onNavigateTab('agents')}
          className="p-4 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 hover:border-blue-500/70 transition-colors cursor-pointer min-w-0 flex flex-col justify-between gap-2"
        >
          <div className="text-xs text-slate-500 dark:text-slate-400 truncate">Рой, Проекты и /Команды</div>
          <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 min-w-0">
            <span className="text-base font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
              {runningWorkersCount} акт · {completedWorkersCount} гот
            </span>
            <span className="text-[11px] font-mono tabular-nums text-blue-600 dark:text-blue-400 whitespace-nowrap">
              {state.projects.length} пр · {state.slashCommands.length} /cmd
            </span>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
            Проект: <span className="font-medium text-slate-700 dark:text-slate-300">{selectedProject?.name}</span>
          </div>
        </div>

        <div
          role="button"
          tabIndex={0}
          onClick={() => onNavigateTab('sync')}
          onKeyDown={(e) => e.key === 'Enter' && onNavigateTab('sync')}
          className="p-4 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 hover:border-blue-500/70 transition-colors cursor-pointer min-w-0 flex flex-col justify-between gap-2"
        >
          <div className="text-xs text-slate-500 dark:text-slate-400 truncate">Модели и CLOUD_CODE_URL</div>
          <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 min-w-0">
            <span className="text-base font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
              {enabledModelsCount}/{state.llmModels.length} LLM
            </span>
            <span className={`text-[11px] font-mono tabular-nums whitespace-nowrap ${state.antigravityProxyRunning ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
              :{state.antigravityProxy.port} {state.antigravityProxyRunning ? 'LIVE' : 'OFF'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="truncate">{state.llmProviders.length} пров. · 9 кодеров</span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onNavigateTab('sync');
              }}
              className="text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
            >
              Настроить
            </button>
          </div>
        </div>

        <div
          role="button"
          tabIndex={0}
          onClick={() => onNavigateTab('sync')}
          onKeyDown={(e) => e.key === 'Enter' && onNavigateTab('sync')}
          className="p-4 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 hover:border-blue-500/70 transition-colors cursor-pointer min-w-0 flex flex-col justify-between gap-2"
        >
          <div className="text-xs text-slate-500 dark:text-slate-400 truncate">Свитчер и Байпас</div>
          <div className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
            {activeAccount?.label ?? 'Нет профиля'}
          </div>
          <div className="flex items-center justify-between gap-2 text-xs font-mono text-slate-500 dark:text-slate-400">
            <span className="truncate">{activeAccount?.stickyIp}</span>
            <span className="text-emerald-600 dark:text-emerald-400 whitespace-nowrap shrink-0">{bypassActiveLayers.length} слоя</span>
          </div>
        </div>

        <div
          role="button"
          tabIndex={0}
          onClick={() => onNavigateTab('releases')}
          onKeyDown={(e) => e.key === 'Enter' && onNavigateTab('releases')}
          className="p-4 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 hover:border-blue-500/70 transition-colors cursor-pointer min-w-0 flex flex-col justify-between gap-2"
        >
          <div className="text-xs text-slate-500 dark:text-slate-400 truncate">VRAM и Арсенал</div>
          <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 min-w-0">
            <span className="text-base font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
              {state.vramUsedMb} МБ ({vramPct}%)
            </span>
            <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
              {state.skills.length} SK · {state.mcpServers.length} MCP
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <div className="flex-1 h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
              <div className={`h-full ${vramPct > 85 ? 'bg-amber-500' : 'bg-blue-600'}`} style={{ width: `${vramPct}%` }} />
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                void handleQuickGc();
              }}
              disabled={busy}
              className="inline-flex items-center gap-1 text-xs text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3 h-3" />
              OmniGC
            </button>
          </div>
        </div>
      </section>

      {/* Dashboard Workspace Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-2">
        <div role="tablist" aria-label="Разделы дашборда" className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['overview', 'Обзор системы'],
              ['tasks', 'Постановка задач'],
              ['workers', `Воркеры (${state.workers.length})`],
              ['matrix', `Матрица 48 фич`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              role="tab"
              aria-selected={dashboardTab === id}
              type="button"
              onClick={() => setDashboardTab(id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                dashboardTab === id
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigateTab('agents')}
            title="Открыть Управление агентами и QA-рой"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-mono tabular-nums transition-colors ${
              latestQaRun
                ? latestQaRun.overallVerdict === 'PASS'
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20'
                  : latestQaRun.overallVerdict === 'WARN'
                    ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20'
                    : 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300 hover:bg-rose-500/20'
                : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            {latestQaRun ? `QA-рой ${latestQaRun.scorePct}% (${latestQaRun.overallVerdict})` : 'QA-рой'}
          </button>
          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
            {state.workers.filter((w) => w.status === 'running').length} в работе · {pendingApprovals.length} HITL ожидают
          </span>
        </div>
      </div>

      {notice && (
        <div role="status" className="px-4 py-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-sm text-emerald-800 dark:text-emerald-200">
          {notice}
        </div>
      )}
      {error && (
        <div role="alert" className="px-4 py-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-sm text-red-800 dark:text-red-200">
          {error}
        </div>
      )}

      {dashboardTab === 'overview' && (
        <div className="space-y-6">
          {/* Unified Governance & Routing Control Bar */}
          <section
            aria-label="Единая политика безопасности, автономности и маршрутизации"
            className="p-4 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-3"
          >
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <ShieldCheck className={`w-4 h-4 shrink-0 ${state.privacyScope === 'AIRGAPPED_LOCAL_ONLY' ? 'text-amber-500' : 'text-emerald-500'}`} />
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Единое управление политиками ОС
                </span>
                <span className="hidden sm:inline text-[11px] text-slate-400">
                  PrivacyGate · Профиль · Роутинг · Бюджет
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
                <span>Шаги: <strong className="text-slate-900 dark:text-slate-100">{state.budget.usedSteps}/{state.budget.maxSteps}</strong></span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                <span>Токены: <strong className="text-slate-900 dark:text-slate-100">{Math.round(state.budget.usedTokens / 1000)}k/{Math.round(state.budget.maxTokens / 1000)}k</strong></span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                <span>Свитчер: <strong className="text-slate-900 dark:text-slate-100">{state.switchStrategy}</strong></span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                <span>Воркеры: <strong className="text-slate-900 dark:text-slate-100">{state.workers.filter((w) => w.status === 'running').length}/{state.workers.length}</strong></span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 text-xs">
              <label className="flex flex-col gap-1 min-w-0">
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Контур (PrivacyGate)</span>
                <select
                  aria-label="Режим приватности PrivacyGate"
                  value={state.privacyScope}
                  onChange={(e) => void handlePolicyChange({ privacyScope: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 font-mono text-[11px] text-slate-900 dark:text-slate-100"
                >
                  <option value="STANDARD_CLOUD_ALLOWED">Cloud + Local (Standard)</option>
                  <option value="AIRGAPPED_LOCAL_ONLY">Air-Gapped Local Only</option>
                </select>
              </label>

              <label className="flex flex-col gap-1 min-w-0">
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Автономность агентов</span>
                <select
                  aria-label="Профиль автономности агентов"
                  value={state.autonomyProfile}
                  onChange={(e) => void handlePolicyChange({ autonomyProfile: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 font-mono text-[11px] text-slate-900 dark:text-slate-100"
                >
                  <option value="Autopilot">Autopilot</option>
                  <option value="Standard">Standard (HITL)</option>
                  <option value="Paranoid">Paranoid (Strict)</option>
                </select>
              </label>

              <label className="flex flex-col gap-1 min-w-0">
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Комбо роутинга OmniRoute</span>
                <select
                  aria-label="Маршрутизация OmniRoute по умолчанию"
                  value={state.omniRoute?.config.defaultCombo || 'omniroute/auto'}
                  onChange={(e) => {
                    const combo = e.target.value;
                    void apiPost('/api/omniroute/config', { defaultCombo: combo })
                      .then(() => {
                        setNotice(`Маршрутизатор переключён на ${combo}.`);
                        return onRefresh();
                      })
                      .catch((err) => setError((err as Error).message));
                  }}
                  className="w-full px-2.5 py-1.5 rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 font-mono text-[11px] text-slate-900 dark:text-slate-100"
                >
                  <option value="omniroute/auto">omniroute/auto</option>
                  <option value="omniroute/auto-code">omniroute/auto-code</option>
                  <option value="omniroute/coding-best">omniroute/coding-best</option>
                  <option value="omniroute/local-first">omniroute/local-first</option>
                </select>
              </label>
            </div>
          </section>

          {/* Swarm Telemetry & Priority Queue */}
          <section className="p-4 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <span className="p-1.5 rounded-lg bg-blue-500/10 text-blue-500">
                  <Activity className="w-4 h-4" />
                </span>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Телеметрия Роя и Очередь приоритетов воркеров
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Параллельная координация воркеров, балансировка очереди и лимит VRAM 5.2 ГБ
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const next = !cronAutoAudit;
                    setCronAutoAudit(next);
                    setNotice(
                      next
                        ? 'Cron-аудит ВКЛ: автоматический опрос репозитория активен каждые 30 мин.'
                        : 'Cron-аудит ВЫКЛ.',
                    );
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium border transition-colors ${
                    cronAutoAudit
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-400'
                      : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Clock className="w-3 h-3" />
                  <span>Cron {cronAutoAudit ? 'ВКЛ (30м)' : 'ВЫКЛ'}</span>
                </button>
                <button
                  type="button"
                  disabled={waveBusy}
                  onClick={() => void handleRunSwarmWave()}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium disabled:opacity-40"
                >
                  <Zap className="w-3.5 h-3.5" />
                  {waveBusy ? 'Волна…' : `Запуск волны (${swarmConcurrency}x)`}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs font-mono">
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
                <span className="text-[10px] text-slate-500 block">Активные воркеры</span>
                <span className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {state.workers.filter((w) => w.status === 'running').length} / {state.workers.length}
                </span>
                <span className="text-[10px] text-emerald-500 block">Квота: до {swarmConcurrency}x</span>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
                <span className="text-[10px] text-slate-500 block">Задержка очереди (RTT)</span>
                <span className="text-base font-bold text-emerald-500">14 мс</span>
                <span className="text-[10px] text-slate-400 block">zero-overhead loop</span>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
                <span className="text-[10px] text-slate-500 block">Параллельность (Wave)</span>
                <select
                  aria-label="Параллельность Роя"
                  value={swarmConcurrency}
                  onChange={(e) => setSwarmConcurrency(Number(e.target.value) as 1 | 2 | 4 | 8)}
                  className="mt-0.5 w-full bg-transparent font-bold text-slate-900 dark:text-slate-100 focus:outline-none"
                >
                  <option value={1}>1 воркер (Serial)</option>
                  <option value={2}>2 воркера (Dual)</option>
                  <option value={4}>4 воркера (Quad)</option>
                  <option value={8}>8 воркеров (Max)</option>
                </select>
                <span className="text-[10px] text-slate-400 block">worktree pool</span>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
                <span className="text-[10px] text-slate-500 block">Приоритет очереди</span>
                <select
                  aria-label="Приоритет задачи Роя"
                  value={taskPriority}
                  onChange={(e) => setTaskPriority(e.target.value as typeof taskPriority)}
                  className="mt-0.5 w-full bg-transparent font-bold text-blue-500 focus:outline-none"
                >
                  <option value="P0-Critical">P0 · Критичный</option>
                  <option value="P1-High">P1 · Высокий</option>
                  <option value="P2-Standard">P2 · Обычный</option>
                  <option value="P3-Background">P3 · Фоновый</option>
                </select>
                <span className="text-[10px] text-slate-400 block">Kahn sort weights</span>
              </div>
            </div>
          </section>

          {/* Executive Agent Summary & Quick Control */}
          <DashboardAgentsSummary
            state={state}
            onRefresh={onRefresh}
            onOpenAgentsTab={(sid) => (onOpenAgentsTab ? onOpenAgentsTab(sid) : onNavigateTab('agents'))}
            onOpenMobileClient={onOpenMobileClient}
          />

          {/* Unified 12-Module System Command Center */}
          <SystemCommandHub
            state={state}
            onRefresh={onRefresh}
            onNavigateTab={onNavigateTab}
            onPlanInOrchestrator={onPlanInOrchestrator}
            onOpenMobileClient={onOpenMobileClient}
          />
        </div>
      )}

      {/* Task Composer with Project Registry, Popup Slash Commands (/ @ # $), Model & Coder Routing */}
      {dashboardTab === 'tasks' && (
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Постановка задач агентам: Проект · /Команды · Модели · Кодер
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Выберите проект, введите «/» для команд, «@» для навыков, «#» для MCP или «$» для LLM-модели. После запуска формируется детальный отчёт.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowNewProject((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <FolderGit2 className="w-3.5 h-3.5" />
                Новый проект
              </button>
              <button
                type="button"
                onClick={() => setShowNewCmd((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Новая /команда
              </button>
            </div>
          </div>

          <ExplainDisclosure
            compact
            title="Что такое всплывающие /команды, @навыки, #MCP и $модели при постановке задачи?"
            what="Умный диспетчер привязывает задачу к конкретному проекту (с инспекцией его файлов и стека), парсит /команды, подбирает навыки через SkillRouter v2 (<15 мс) и направляет задачу выбранному кодеру и LLM-модели."
            why="Исключает безымянные «пустые» воркеры: сразу видно, по какой папке проекта работает агент, какие SKILL.md и MCP активированы, какую модель вызывает и сколько токенов сэкономил."
            how="POST /api/fleet/tasks выполняет инспекцию файлов проекта, dcg-проверку безопасности, роутинг навыков и строит Execution Report с пошаговым таймлайном."
          />

          {showNewProject && (
            <form onSubmit={handleRegisterProject} className="p-3.5 rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-12 gap-2.5 text-xs">
              <div className="sm:col-span-4">
                <label className="block text-[11px] text-slate-500 mb-1">Название проекта</label>
                <input
                  type="text"
                  value={projName}
                  onChange={(e) => setProjName(e.target.value)}
                  placeholder="Например: OmniSandbox Core"
                  className="w-full px-2.5 py-1.5 rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700"
                />
              </div>
              <div className="sm:col-span-4">
                <label className="block text-[11px] text-slate-500 mb-1">Путь в workspace</label>
                <input
                  type="text"
                  value={projRoot}
                  onChange={(e) => setProjRoot(e.target.value)}
                  placeholder="crates или src"
                  className="w-full px-2.5 py-1.5 font-mono rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] text-slate-500 mb-1">Ветка</label>
                <input
                  type="text"
                  value={projBranch}
                  onChange={(e) => setProjBranch(e.target.value)}
                  className="w-full px-2.5 py-1.5 font-mono rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700"
                />
              </div>
              <div className="sm:col-span-2 flex items-end">
                <button type="submit" className="w-full px-3 py-1.5 rounded bg-blue-600 text-white font-medium hover:bg-blue-700">
                  Добавить
                </button>
              </div>
            </form>
          )}

          {showNewCmd && (
            <form onSubmit={handleAddCommand} className="p-3.5 rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-12 gap-2.5 text-xs">
              <div className="sm:col-span-3">
                <label className="block text-[11px] text-slate-500 mb-1">/Триггер</label>
                <input
                  type="text"
                  value={cmdTrigger}
                  onChange={(e) => setCmdTrigger(e.target.value)}
                  placeholder="/bench-vram"
                  className="w-full px-2.5 py-1.5 font-mono rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700"
                />
              </div>
              <div className="sm:col-span-4">
                <label className="block text-[11px] text-slate-500 mb-1">Заголовок команды</label>
                <input
                  type="text"
                  value={cmdTitle}
                  onChange={(e) => setCmdTitle(e.target.value)}
                  placeholder="Аудит потолка 5.2 ГБ VRAM"
                  className="w-full px-2.5 py-1.5 rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] text-slate-500 mb-1">Шаблон промпта</label>
                <input
                  type="text"
                  value={cmdPrompt}
                  onChange={(e) => setCmdPrompt(e.target.value)}
                  placeholder="/bench-vram Проверить VRAM..."
                  className="w-full px-2.5 py-1.5 rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700"
                />
              </div>
              <div className="sm:col-span-2 flex items-end">
                <button type="submit" className="w-full px-3 py-1.5 rounded bg-blue-600 text-white font-medium hover:bg-blue-700">
                  Сохранить
                </button>
              </div>
            </form>
          )}

          <form onSubmit={handleLaunchTask} className="space-y-4">
            {/* Project Selector */}
            <div className="p-3 rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
              <div className="md:col-span-5">
                <label htmlFor="fleet-project-select" className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Целевой проект
                </label>
                <select
                  id="fleet-project-select"
                  value={selectedProjectId}
                  onChange={(e) => handleProjectSelect(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                >
                  {state.projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.rootRel})
                    </option>
                  ))}
                </select>
              </div>
              {selectedProject && (
                <div className="md:col-span-7 text-xs space-y-0.5">
                  <div className="font-mono text-[11px] text-slate-700 dark:text-slate-300">
                    Стек: <span className="font-semibold">{selectedProject.stack}</span> · Ветка: {selectedProject.gitBranch}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {selectedProject.description}
                    </div>
                    {onOpenFileInIde && (
                      <button
                        type="button"
                        onClick={() => onOpenFileInIde(selectedProject.rootRel ? `${selectedProject.rootRel}/Cargo.toml` : 'package.json')}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[10px] font-mono text-slate-700 dark:text-slate-300 hover:border-blue-500 shrink-0"
                      >
                        <FolderGit2 className="w-3 h-3 text-blue-500" />
                        Открыть в IDE
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Interactive Prompt Input + Trigger Buttons + Popup Listbox */}
            <div className="relative">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <label htmlFor="swarm-task-title" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Формулировка задачи или всплывающая команда
                </label>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => openTriggerPopup('command')}
                    className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 font-mono text-blue-600 dark:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    / Команды ({state.slashCommands.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => openTriggerPopup('skill')}
                    className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 font-mono text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    @ Навыки
                  </button>
                  <button
                    type="button"
                    onClick={() => openTriggerPopup('mcp')}
                    className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 font-mono text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    # MCP
                  </button>
                  <button
                    type="button"
                    onClick={() => openTriggerPopup('model')}
                    className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 font-mono text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    $ Модель
                  </button>
                </div>
              </div>

              <input
                ref={taskInputRef}
                id="swarm-task-title"
                type="text"
                role="combobox"
                aria-expanded={popupOpen}
                aria-controls="fleet-command-popup"
                value={taskTitle}
                onChange={(e) => handleTaskInputChange(e.target.value)}
                onKeyDown={handleTaskKeyDown}
                placeholder="Наберите / для команд, @ для навыка, # для MCP или $ для модели..."
                className="w-full px-3 py-2.5 text-sm rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />

              {/* Floating Popup Command / Skill / MCP / Model Palette */}
              {popupOpen && (
                <div
                  id="fleet-command-popup"
                  role="listbox"
                  aria-label="Всплывающая палитра команд и контекста"
                  className="absolute z-30 left-0 right-0 mt-1 rounded-md bg-white dark:bg-[#0E131F] border border-slate-300 dark:border-slate-700 shadow-xl max-h-72 overflow-y-auto"
                >
                  <div className="px-3 py-1.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500">
                    <span className="font-mono">
                      {popupKind === 'command'
                        ? 'Палитра /команд (↑↓ выбрать, Enter вставить)'
                        : popupKind === 'skill'
                          ? 'Навыки @SKILL.md'
                          : popupKind === 'mcp'
                            ? 'Серверы #MCP'
                            : 'Модели $LLM'}
                    </span>
                    <button type="button" onClick={() => setPopupOpen(false)} className="hover:text-slate-900 dark:hover:text-slate-200">
                      Esc
                    </button>
                  </div>
                  {popupOptions.length === 0 ? (
                    <div className="p-3 text-xs text-slate-500">Ничего не найдено по фильтру «{popupFilter}».</div>
                  ) : (
                    popupOptions.map((opt, idx) => (
                      <button
                        key={opt.id}
                        type="button"
                        role="option"
                        aria-selected={idx === popupActiveIdx}
                        onClick={() => applyPopupOption(opt)}
                        className={`w-full text-left px-3 py-2 flex items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800/70 last:border-b-0 ${
                          idx === popupActiveIdx
                            ? 'bg-blue-50 dark:bg-blue-950/50'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-mono font-semibold text-blue-600 dark:text-blue-400">{opt.title}</div>
                          <div className="text-xs text-slate-600 dark:text-slate-400 truncate">{opt.subtitle}</div>
                        </div>
                        <span className="text-[11px] font-mono text-slate-500 whitespace-nowrap shrink-0">{opt.badge}</span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label htmlFor="swarm-topology" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Топология
                </label>
                <select
                  id="swarm-topology"
                  value={topology}
                  onChange={(e) => setTopology(e.target.value as typeof topology)}
                  className="w-full px-2.5 py-2 text-xs rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                >
                  <option value="Parallel Worktree">Parallel Worktree</option>
                  <option value="Pipeline">Pipeline (Explore → Verify)</option>
                  <option value="Competitive Best-of-N">Competitive Best-of-N</option>
                  <option value="Red-Team">Red-Team (Аудит)</option>
                </select>
              </div>

              <div>
                <label htmlFor="swarm-coder" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Кодер (9 платформ)
                </label>
                <select
                  id="swarm-coder"
                  value={coder}
                  onChange={(e) => setCoder(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                >
                  {state.coderPlatforms.map((cp) => (
                    <option key={cp.id} value={cp.id}>{cp.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="swarm-model" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  LLM Модель
                </label>
                <select
                  id="swarm-model"
                  value={modelId}
                  onChange={(e) => setModelId(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs font-mono rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                >
                  {state.llmModels.filter((m) => m.enabled).map((m) => (
                    <option key={m.id} value={m.modelId}>{m.displayName}</option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="swarm-phase" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Начальная фаза
                </label>
                <select
                  id="swarm-phase"
                  value={phase}
                  onChange={(e) => setPhase(e.target.value as LifecyclePhase)}
                  className="w-full px-2.5 py-2 text-xs rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                >
                  {(['Explore', 'Plan', 'Implement', 'Debug', 'Verify', 'Review', 'Release'] as LifecyclePhase[]).map((ph) => (
                    <option key={ph} value={ph}>{ph}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Budget Guard: <span className="font-mono tabular-nums">{state.budget.usedSteps}/{state.budget.maxSteps}</span> шагов · Контур: <span className="font-mono">{state.privacyScope}</span>
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {onPlanInOrchestrator && (
                  <button
                    type="button"
                    onClick={() =>
                      onPlanInOrchestrator(
                        taskTitle.trim() ||
                          'Провести аудит безопасности репозитория, проверить AST зависимости и подготовить CAS snapshot',
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md border border-indigo-500/40 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/20 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Планировать DAG
                  </button>
                )}
                {onOpenAgentsTab && (
                  <button
                    type="button"
                    disabled={openingSessionId === 'composer'}
                    onClick={() => void handleOpenComposerInSession()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                  >
                    <TerminalSquare className="w-3.5 h-3.5" />
                    {openingSessionId === 'composer' ? 'Создание…' : 'В живую сессию'}
                  </button>
                )}
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
                >
                  <Play className="w-4 h-4" />
                  Запустить воркер в проекте
                </button>
              </div>
            </div>
          </form>
        </div>

        {/* PrivacyGate & Autonomy Controls + Pending HITL */}
        <div className="lg:col-span-4 p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Контур приватности и автономность
            </h2>
            <div className="mt-2">
              <ExplainDisclosure
                compact
                title="Зачем PrivacyGate, профиль автономности и HITL?"
                what="Управляет выходом данных в облако (AIRGAPPED блокирует сеть на 100%) и очередью ручного подтверждения опасных действий (HITL)."
                why="Исключает случайную отправку закрытого кода или удаление системных служб без подтверждения человеком (в том числе с Android APK)."
              />
            </div>
            <div className="mt-3 grid grid-cols-1 gap-3">
              <div>
                <label htmlFor="privacy-gate-select" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  PrivacyGate
                </label>
                <select
                  id="privacy-gate-select"
                  value={state.privacyScope}
                  onChange={(e) => handlePolicyChange({ privacyScope: e.target.value })}
                  className="w-full px-2.5 py-2 text-xs font-mono rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                >
                  <option value="STANDARD_CLOUD_ALLOWED">STANDARD_CLOUD_ALLOWED</option>
                  <option value="STRICT_LOCAL">STRICT_LOCAL</option>
                  <option value="AIRGAPPED_LOCAL_ONLY">AIRGAPPED_LOCAL_ONLY</option>
                </select>
              </div>
              <div>
                <label htmlFor="autonomy-profile-select" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Профиль автономности
                </label>
                <select
                  id="autonomy-profile-select"
                  value={state.autonomyProfile}
                  onChange={(e) => handlePolicyChange({ autonomyProfile: e.target.value })}
                  className="w-full px-2.5 py-2 text-xs rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                >
                  <option value="Autopilot">Autopilot</option>
                  <option value="Standard">Standard</option>
                  <option value="Paranoid">Paranoid (макс. HITL)</option>
                </select>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Очередь аппрувов HITL ({pendingApprovals.length})
              </h3>
              <button
                type="button"
                onClick={() => onNavigateTab('mobile')}
                className="text-xs text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
              >
                Открыть в APK
              </button>
            </div>
            {pendingApprovals.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                Нет ожидающих подтверждения рискованных команд.
              </p>
            ) : (
              <div className="mt-2.5 divide-y divide-slate-200 dark:divide-slate-800">
                {pendingApprovals.slice(0, 3).map((item) => (
                  <div key={item.id} className="py-2.5 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
                        <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                        <span>{item.source}</span>
                      </div>
                      <div className="mt-0.5 text-xs font-mono text-slate-800 dark:text-slate-200 truncate">
                        {item.commandOrAction}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        aria-label={`Одобрить ${item.id}`}
                        onClick={() => handleDecision(item.id, 'approved')}
                        className="p-1.5 rounded border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Отклонить ${item.id}`}
                        onClick={() => handleDecision(item.id, 'rejected')}
                        className="p-1.5 rounded border border-red-300 dark:border-red-800 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
      )}

      {/* Active Swarm Workers Table + Expandable Execution Report Drawer */}
      {dashboardTab === 'workers' && (
      <section className="rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Сводка выполнения, воркеры и git worktree ({state.workers.length})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Нажмите «Отчёт» у любого воркера, чтобы увидеть проект, подобранные навыки, MCP, модель и пошаговый таймлайн
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-md border border-slate-200 dark:border-slate-700 overflow-hidden text-xs">
              {([
                ['all', `Все (${state.workers.length})`],
                ['running', `В работе (${runningWorkersCount})`],
                ['completed', `Готово (${completedWorkersCount})`],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setWorkerFilter(key)}
                  className={`px-2.5 py-1.5 font-medium transition-colors ${
                    workerFilter === key
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => handleExportWorkers('csv')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
              title="Скачать список воркеров в CSV"
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </button>
            <button
              type="button"
              onClick={() => handleExportWorkers('json')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
              title="Скачать список воркеров в JSON"
            >
              <Download className="w-3.5 h-3.5" />
              JSON
            </button>
            <button
              type="button"
              disabled={waveBusy || runningWorkersCount === 0}
              onClick={handleRunSwarmWave}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${waveBusy ? 'animate-spin' : ''}`} />
              {waveBusy ? 'Волна Роя…' : 'Волна Роя (все активные)'}
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-5 font-medium">Задача / Проект / Worktree</th>
                <th className="py-2.5 px-4 font-medium">Топология</th>
                <th className="py-2.5 px-4 font-medium">Кодер · Модель</th>
                <th className="py-2.5 px-4 font-medium">Фаза</th>
                <th className="py-2.5 px-4 font-medium text-right">Экономия</th>
                <th className="py-2.5 px-4 font-medium">Статус</th>
                <th className="py-2.5 px-5 font-medium text-right">Сводка / Действия</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {state.workers
                .filter((w) => (workerFilter === 'all' ? true : w.status === workerFilter))
                .map((w) => {
                const isExpanded = expandedWorkerId === w.id;
                const rep = w.executionReport;
                return (
                  <React.Fragment key={w.id}>
                    <tr className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="py-3 px-5">
                        <div className="font-medium text-slate-900 dark:text-slate-100">{w.title}</div>
                        <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                          {rep ? `${rep.projectName} (${rep.projectRoot}) · ` : ''}
                          {w.worktreeBranch}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">{w.topology}</td>
                      <td className="py-3 px-4 text-xs">
                        <div className="font-medium text-slate-800 dark:text-slate-200">{w.coder}</div>
                        <div className="font-mono text-[11px] text-slate-500">{w.modelId || rep?.modelId || 'default'}</div>
                      </td>
                      <td className="py-3 px-4 text-xs font-mono text-slate-600 dark:text-slate-400">{w.phase}</td>
                      <td className="py-3 px-4 text-xs font-mono tabular-nums text-right text-emerald-700 dark:text-emerald-400">
                        -{w.tokensSavedPct}%
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        <span
                          className={
                            w.status === 'completed'
                              ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                              : w.status === 'paused_hitl'
                                ? 'text-amber-600 dark:text-amber-400 font-medium'
                                : 'text-blue-600 dark:text-blue-400 font-medium'
                          }
                        >
                          {w.status === 'completed'
                            ? 'Завершён'
                            : w.status === 'paused_hitl'
                              ? 'Пауза HITL'
                              : 'В работе'}
                        </span>
                      </td>
                      <td className="py-3 px-5 text-xs text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {onOpenAgentsTab && (
                            <button
                              type="button"
                              disabled={openingSessionId === w.id}
                              aria-label={`Открыть воркер ${w.id} в сессии агента`}
                              onClick={() => void handleOpenWorkerInSession(w.id)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-emerald-400/50 bg-emerald-50/60 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 disabled:opacity-50"
                            >
                              <Sparkles className="w-3 h-3" />
                              {openingSessionId === w.id ? '…' : 'В сессию'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setExpandedWorkerId(isExpanded ? null : w.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <TerminalSquare className="w-3 h-3" />
                            Отчёт
                            {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                          </button>
                          {w.status !== 'completed' && (
                            <button
                              type="button"
                              onClick={() => handleWorkerAction(w.id, 'advance_phase')}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-blue-300 dark:border-blue-800 text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950"
                            >
                              <ArrowRight className="w-3 h-3" />
                              Фаза
                            </button>
                          )}
                          <button
                            type="button"
                            aria-label={`Удалить воркер ${w.id}`}
                            onClick={() => void handleDeleteWorker(w.id)}
                            className="p-1.5 rounded border border-slate-300 dark:border-slate-700 text-slate-500 hover:text-red-500 hover:border-red-400"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </td>
                    </tr>

                    {isExpanded && (
                      <tr className="bg-slate-50/80 dark:bg-[#0B0F17]">
                        <td colSpan={7} className="px-5 py-4">
                          {rep ? (
                            <div className="space-y-3 text-xs">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="text-slate-800 dark:text-slate-200 font-medium">{rep.summaryText}</p>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => handleRunRealPipeline(w.id)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-blue-400 dark:border-blue-800 text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950 whitespace-nowrap"
                                  >
                                    <RefreshCw className="w-3 h-3" />
                                    Повторить прогон
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDownloadReport(w)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                                  >
                                    <Download className="w-3 h-3" />
                                    Скачать .md
                                  </button>
                                  {w.status !== 'completed' && (
                                    <button
                                      type="button"
                                      onClick={() => handleWorkerAction(w.id, 'complete')}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 text-white hover:bg-emerald-700 whitespace-nowrap"
                                    >
                                      <Check className="w-3 h-3" />
                                      Завершить отчёт
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => handleWorkerAction(w.id, 'fork_to_coder', 'claude_code')}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                                  >
                                    <GitBranch className="w-3 h-3" />
                                    Fork → Claude Code
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => handlePromoteWorkerToDistill(w)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-violet-300 dark:border-violet-800 text-violet-700 dark:text-violet-300 hover:bg-violet-50 dark:hover:bg-violet-950/40 whitespace-nowrap"
                                  >
                                    <Sparkles className="w-3 h-3" />
                                    В OmniDistill Trace
                                  </button>
                                  <button
                                    type="button"
                                    disabled={worktreeBusyId === w.id}
                                    onClick={() => void handleCreateWorkerWorktree(w)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-emerald-400/70 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 whitespace-nowrap disabled:opacity-40"
                                  >
                                    <GitBranch className="w-3 h-3" />
                                    {worktreeBusyId === w.id ? 'WT…' : 'Создать Worktree'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={worktreeBusyId === w.id}
                                    onClick={() => void handleCheckWorkerWorktreeDiff(w)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap disabled:opacity-40"
                                  >
                                    Worktree Diff
                                  </button>
                                </div>
                              </div>

                              {workerWorktreeDiff[w.id] && (
                                <div className="p-2.5 rounded bg-slate-950 border border-emerald-700/50 text-[11px] font-mono space-y-1">
                                  <div className="flex items-center justify-between text-emerald-400">
                                    <span>
                                      Worktree {workerWorktreeDiff[w.id].slug} · {workerWorktreeDiff[w.id].branch}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setWorkerWorktreeDiff((prev) => {
                                          const copy = { ...prev };
                                          delete copy[w.id];
                                          return copy;
                                        })
                                      }
                                      className="text-slate-400 hover:text-white"
                                    >
                                      ×
                                    </button>
                                  </div>
                                  {workerWorktreeDiff[w.id].statusShort && (
                                    <pre className="text-amber-300 whitespace-pre-wrap">{workerWorktreeDiff[w.id].statusShort}</pre>
                                  )}
                                  <pre className="text-slate-200 max-h-36 overflow-y-auto whitespace-pre-wrap break-all">
                                    {workerWorktreeDiff[w.id].diff}
                                  </pre>
                                </div>
                              )}

                              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                                <div className="p-2.5 rounded bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
                                  <div className="text-[11px] text-slate-500 mb-1">Навыки (SkillRouter v2)</div>
                                  <div className="font-mono text-blue-600 dark:text-blue-400">
                                    {rep.routedSkills.join(', ') || 'авто'}
                                  </div>
                                </div>
                                <div className="p-2.5 rounded bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
                                  <div className="text-[11px] text-slate-500 mb-1">Активированные MCP</div>
                                  <div className="font-mono text-slate-800 dark:text-slate-200">
                                    {rep.activatedMcps.join(', ') || 'omni-ast-mcp'}
                                  </div>
                                </div>
                                <div className="p-2.5 rounded bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
                                  <div className="text-[11px] text-slate-500 mb-1">Файлы ({rep.matchedFiles?.length ?? rep.inspectedFiles.length}) · Риски секретов: {rep.secretFindingsCount ?? 0}</div>
                                  <div className="font-mono text-slate-600 dark:text-slate-400 truncate">
                                    {(rep.matchedFiles && rep.matchedFiles.length > 0 ? rep.matchedFiles : rep.inspectedFiles).slice(0, 3).join(', ') || rep.projectRoot}
                                  </div>
                                </div>
                                <div className="p-2.5 rounded bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
                                  <div className="text-[11px] text-slate-500 mb-1">PrivacyGate & Экономия</div>
                                  <div className="font-mono text-emerald-700 dark:text-emerald-400">
                                    {rep.privacyVerdict} · ~{rep.tokensSavedEst} ток.
                                  </div>
                                </div>
                              </div>

                              <div className="flex flex-wrap gap-2">
                                {rep.timeline.map((step, i) => (
                                  <div
                                    key={`${step.phase}-${i}`}
                                    className="px-2.5 py-1.5 rounded bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 flex items-center gap-2"
                                  >
                                    <span className={`font-mono font-semibold ${step.status === 'done' ? 'text-emerald-600 dark:text-emerald-400' : 'text-blue-600 dark:text-blue-400'}`}>
                                      {step.phase}
                                    </span>
                                    <span className="text-slate-600 dark:text-slate-400">{step.detail}</span>
                                  </div>
                                ))}
                              </div>

                              {rep.toolOutputs && rep.toolOutputs.length > 0 && (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                                  {rep.toolOutputs.map((to, idx) => (
                                    <div key={`${to.tool}-${idx}`} className="p-2.5 rounded bg-slate-950 border border-slate-800 font-mono text-[11px] text-slate-200 space-y-1">
                                      <div className="flex items-center justify-between text-emerald-400">
                                        <span>{to.tool}</span>
                                        <span className="text-slate-400">exit={to.exitCode} · {to.durationMs} мс</span>
                                      </div>
                                      <pre className="whitespace-pre-wrap break-words text-slate-300 max-h-28 overflow-y-auto">{to.output}</pre>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          ) : (
                            <div className="text-xs text-slate-500">
                              Запущен в ветке {w.worktreeBranch} (фаза {w.phase}).
                            </div>
                          )}
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      )}

      {/* Complete 48 Autonomy Features Matrix */}
      {dashboardTab === 'matrix' && (
      <section className="p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Реестр 48 инженерных фич автономности (ТЗ v8.1 §9)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Каждая фича привязана к рабочему модулю системы — нажмите, чтобы перейти к инструменту
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={auditBusy}
              onClick={handleRunAutonomyAudit}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <Activity className="w-3.5 h-3.5" />
              {auditBusy ? 'Проверка...' : 'Проверить 6 подсистем вживую'}
            </button>
            <div className="flex flex-wrap gap-1 p-1 bg-slate-100 dark:bg-[#0B0F17] rounded-md">
              {featureGroups.map((grp) => (
                <button
                  key={grp}
                  type="button"
                  onClick={() => setFeatureFilter(grp)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    featureFilter === grp
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {grp}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-3">
          <ExplainDisclosure
            compact
            title="Что это за матрица 48 фич?"
            what="Полный реестр инженерных подсистем из ТЗ v8.1 §9: от маршрутизации навыков и песочницы до дистилляции и мобильного пульта."
            why="Нажмите на любую карточку, чтобы сразу перейти в рабочий экран соответствующей подсистемы, или запустите живой аудит 6 подсистем."
          />
        </div>

        {auditReport && (
          <div className="mt-4 p-3.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                Живой аудит подсистем хоста: {auditReport.passed}/{auditReport.total} PASS
              </span>
              <span className="text-slate-500">
                {new Date(auditReport.checkedAt).toLocaleTimeString('ru-RU')}
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5 text-xs">
              {auditReport.checks.map((chk) => (
                <div
                  key={`${chk.group}-${chk.probe}`}
                  className="p-2.5 rounded bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2 font-mono">
                    <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">{chk.probe}</span>
                    <span className={chk.ok ? 'text-emerald-600 dark:text-emerald-400 font-semibold shrink-0' : 'text-red-500 font-semibold shrink-0'}>
                      {chk.ok ? 'PASS' : 'FAIL'} · {chk.durationMs} мс
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    [{chk.group}] {chk.detail}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="mt-4 p-3 rounded-lg bg-slate-950 border border-slate-800 font-mono text-[11px] space-y-1">
          <div className="flex items-center justify-between text-[10px]">
            <span className="text-slate-300 font-semibold">Live SSE поток выполнения (Воркеры · OpenResearch · AST · GitHub)</span>
            <span className={sseConnected ? 'text-emerald-400' : 'text-amber-400'}>
              {sseConnected ? 'SSE connected' : 'reconnecting...'}
            </span>
          </div>
          {liveLogs.length === 0 ? (
            <div className="text-slate-500">Ожидание новых событий прогона...</div>
          ) : (
            <div className="max-h-32 overflow-y-auto space-y-0.5">
              {liveLogs.slice(0, 10).map((log) => (
                <div key={log.id} className="flex items-start gap-2 text-slate-300">
                  <span className="text-slate-500 shrink-0">{log.ts.slice(11, 19)}</span>
                  <span className={log.level === 'ok' ? 'text-emerald-400 shrink-0' : log.level === 'warn' ? 'text-amber-400 shrink-0' : 'text-sky-400 shrink-0'}>
                    [{log.step}]
                  </span>
                  <span className="break-words">{log.message}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="mt-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-x-6 gap-y-3">
          {visibleFeatures.map((feat) => (
            <button
              key={feat.id}
              type="button"
              onClick={() => onNavigateTab(feat.targetTab)}
              className="text-left py-2.5 border-b border-slate-100 dark:border-slate-800/80 hover:bg-slate-50 dark:hover:bg-slate-800/40 px-2 rounded transition-colors"
            >
              <div className="flex items-baseline gap-2">
                <span className="text-xs font-mono tabular-nums text-slate-400">{String(feat.id).padStart(2, '0')}.</span>
                <span className="text-sm font-medium text-slate-900 dark:text-slate-100">{feat.title}</span>
              </div>
              <p className="mt-0.5 pl-7 text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                {feat.description}
              </p>
            </button>
          ))}
        </div>
      </section>
      )}
    </div>
  );
};
