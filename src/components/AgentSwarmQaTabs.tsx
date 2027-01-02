import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Download,
  Github,
  History,
  ListPlus,
  Network,
  Play,
  RefreshCw,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import { apiDelete, apiGet, apiPost } from '../api/client';
import {
  buildSwarmRunMarkdown,
  type GitHubPromptCatalogEntry,
  type SwarmQaVerificationReport,
  type SwarmRunResult,
  type SwarmTopology,
} from '../engine/frankenstein_swarm';
import type { PromptTemplateItem } from '../engine/agent_power_features';

interface SessionRef {
  id: string;
  title: string;
  coder: string;
  archived?: boolean;
}

interface GitHubImporterProps {
  onImported: (templates: PromptTemplateItem[], addedCount: number) => void;
  onNotify: (msg: string) => void;
}

export const GitHubPromptImporterBar: React.FC<GitHubImporterProps> = ({
  onImported,
  onNotify,
}) => {
  const [catalog, setCatalog] = useState<GitHubPromptCatalogEntry[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [customUrl, setCustomUrl] = useState('');
  const [importing, setImporting] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    void apiGet<{ ok: boolean; catalog: GitHubPromptCatalogEntry[] }>('/api/agents/github-prompts/catalog')
      .then((res) => {
        setCatalog(res.catalog ?? []);
        if (res.catalog?.[0]) setSelectedId(res.catalog[0].id);
      })
      .catch((e) => setErr((e as Error).message));
  }, []);

  const handleImport = async (mode: 'catalog' | 'custom') => {
    setImporting(true);
    setErr(null);
    try {
      const payload =
        mode === 'catalog'
          ? { catalogId: selectedId, limit: 6, onlyDevs: true }
          : { rawUrl: customUrl.trim() };
      const res = await apiPost<{
        ok: boolean;
        addedCount: number;
        fetchedCount: number;
        templates: PromptTemplateItem[];
      }>('/api/agents/github-prompts/import', payload);
      onImported(res.templates, res.addedCount);
      if (mode === 'custom') setCustomUrl('');
      onNotify(
        res.addedCount > 0
          ? `Импортировано шаблонов с GitHub: ${res.addedCount} (из ${res.fetchedCount}).`
          : 'Все выбранные шаблоны с GitHub уже есть в библиотеке.',
      );
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
          <Github className="w-3.5 h-3.5 text-cyan-500" />
          Импорт с GitHub (danielmiessler/fabric · f/prompts.chat)
        </span>
        <span className="text-[10px] font-mono text-slate-500">SSRF allowlist · secret redaction</span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Каталог шаблонов GitHub"
          value={selectedId}
          onChange={(e) => setSelectedId(e.target.value)}
          className="flex-1 min-w-[220px] px-2.5 py-1.5 rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700"
        >
          {catalog.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title} ({c.repo})
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={importing || !selectedId}
          onClick={() => void handleImport('catalog')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-cyan-600 hover:bg-cyan-700 text-white font-medium disabled:opacity-40 whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5" />
          {importing ? 'Загрузка…' : 'Загрузить шаблон'}
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="url"
          value={customUrl}
          onChange={(e) => setCustomUrl(e.target.value)}
          placeholder="Свой raw.githubusercontent.com URL (system.md или prompts.csv)..."
          className="flex-1 min-w-[220px] px-2.5 py-1.5 rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 font-mono text-[11px]"
        />
        <button
          type="button"
          disabled={importing || !customUrl.trim()}
          onClick={() => void handleImport('custom')}
          className="px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 hover:border-cyan-500 text-slate-700 dark:text-slate-200 font-medium disabled:opacity-40 whitespace-nowrap"
        >
          Импорт по URL
        </button>
      </div>
      {err && <p className="text-[11px] text-rose-500">{err}</p>}
    </div>
  );
};

const TOPOLOGIES: Array<{ id: SwarmTopology; label: string; hint: string }> = [
  { id: 'handoff', label: 'Handoff Chain (OpenAI Swarm)', hint: 'Router → Architect → Coder → QA' },
  { id: 'parallel_hive', label: 'Hive-Mind (Claude-Flow)', hint: 'Параллельный рой + Security + Judge' },
  { id: 'writer_judge', label: 'Writer / Judge', hint: 'Автор → Критик → Финальный арбитр' },
  { id: 'hierarchical', label: 'Hierarchical Crew', hint: 'Лид → Воркеры → Sign-Off' },
];

interface SwarmModeTabProps {
  sessions: SessionRef[];
  activeSessionId: string | null;
  onInsertPrompt: (text: string, sendNow: boolean) => void;
  onRefreshSessions: () => Promise<void>;
  onNotify: (msg: string) => void;
}

export const SwarmModeTab: React.FC<SwarmModeTabProps> = ({
  sessions,
  activeSessionId,
  onInsertPrompt,
  onRefreshSessions,
  onNotify,
}) => {
  const [topology, setTopology] = useState<SwarmTopology>('handoff');
  const [objective, setObjective] = useState('Проверить безопасность импорта GitHub шаблонов и оптимизировать кэш сессий');
  const [maxHandoffs, setMaxHandoffs] = useState(5);
  const [selectedSessionIds, setSelectedSessionIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [activeRun, setActiveRun] = useState<SwarmRunResult | null>(null);
  const [history, setHistory] = useState<SwarmRunResult[]>([]);

  const loadRuns = useCallback(async () => {
    try {
      const res = await apiGet<{ ok: boolean; runs: SwarmRunResult[] }>('/api/agents/swarm/runs');
      setHistory(res.runs ?? []);
      setActiveRun((prev) => prev ?? res.runs?.[0] ?? null);
    } catch (e) {
      setErr((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void loadRuns();
  }, [loadRuns]);

  const toggleRoster = (id: string) => {
    setSelectedSessionIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleLaunchSwarm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!objective.trim() || busy) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await apiPost<{ ok: boolean; run: SwarmRunResult; runs: SwarmRunResult[] }>(
        '/api/agents/swarm/execute',
        {
          topology,
          objective: objective.trim(),
          maxHandoffs,
          sessionIds: selectedSessionIds.length > 0 ? selectedSessionIds : undefined,
        },
      );
      setActiveRun(res.run);
      setHistory(res.runs ?? [res.run]);
      onNotify(`Swarm завершён: ${res.run.steps.length} шагов · согласие ${res.run.consensusScore}%.`);
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleApplyToTodos = async () => {
    if (!activeRun || !activeSessionId) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await apiPost<{ ok: boolean; addedCount: number }>(
        '/api/agents/swarm/apply-to-session',
        { runId: activeRun.runId, sessionId: activeSessionId },
      );
      await onRefreshSessions();
      onNotify(`В план активной сессии добавлено шагов Swarm: ${res.addedCount}.`);
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteRun = async (runId: string) => {
    try {
      const res = await apiDelete<{ ok: boolean; runs: SwarmRunResult[] }>(
        `/api/agents/swarm/runs/${encodeURIComponent(runId)}`,
      );
      setHistory(res.runs ?? []);
      if (activeRun?.runId === runId) setActiveRun(res.runs?.[0] ?? null);
      onNotify(`Запуск ${runId} удалён.`);
    } catch (e2) {
      setErr((e2 as Error).message);
    }
  };

  const exportMarkdown = (run: SwarmRunResult) => {
    const md = buildSwarmRunMarkdown(run);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `swarm-${run.runId}.md`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`Экспортирован swarm-${run.runId}.md`);
  };

  const activeSessionsList = sessions.filter((s) => !s.archived);

  return (
    <div className="space-y-3 text-xs">
      <form onSubmit={(e) => void handleLaunchSwarm(e)} className="p-3 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
            <Network className="w-3.5 h-3.5 text-purple-500" />
            Агент-Рой (Frankenstein: openai/swarm + claude-flow)
          </span>
          <span className="text-[10px] font-mono text-slate-500">Handoffs · Shared Context · BLAKE3</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
          <select
            aria-label="Топология роя"
            value={topology}
            onChange={(e) => setTopology(e.target.value as SwarmTopology)}
            className="md:col-span-5 px-2.5 py-1.5 rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700"
          >
            {TOPOLOGIES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label} — {t.hint}
              </option>
            ))}
          </select>
          <label className="md:col-span-3 flex items-center gap-2 px-2.5 py-1.5 rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700">
            <span className="text-[11px] text-slate-500 whitespace-nowrap">Макс. шагов:</span>
            <input
              type="number"
              min={2}
              max={8}
              value={maxHandoffs}
              onChange={(e) => setMaxHandoffs(Number(e.target.value) || 5)}
              className="w-full bg-transparent font-mono outline-none"
            />
          </label>
          <button
            type="submit"
            disabled={busy || objective.trim().length < 4}
            className="md:col-span-4 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded bg-purple-600 hover:bg-purple-700 text-white font-medium disabled:opacity-40"
          >
            <Play className="w-3.5 h-3.5" />
            {busy ? 'Запуск роя…' : 'Запустить Swarm'}
          </button>
        </div>

        {activeSessionsList.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-mono text-slate-500">Состав роя:</span>
            {activeSessionsList.map((s) => {
              const checked = selectedSessionIds.includes(s.id);
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => toggleRoster(s.id)}
                  className={`px-2 py-0.5 rounded border text-[10px] font-mono transition-colors ${
                    checked
                      ? 'border-purple-500 bg-purple-600 text-white'
                      : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-purple-400'
                  }`}
                >
                  {s.coder}
                </button>
              );
            })}
            {selectedSessionIds.length === 0 && (
              <span className="text-[10px] text-slate-400">(все активные)</span>
            )}
          </div>
        )}

        <input
          type="text"
          value={objective}
          onChange={(e) => setObjective(e.target.value)}
          placeholder="Инженерная задача для координации роя агентов..."
          className="w-full px-3 py-1.5 rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700"
        />
        {err && <p className="text-[11px] text-rose-500">{err}</p>}
      </form>

      {activeRun && (
        <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-purple-500/30 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
            <span className="font-semibold text-purple-600 dark:text-purple-400">
              {activeRun.runId} · {activeRun.topology} · согласие {activeRun.consensusScore}% · {activeRun.handoffCount} handoffs · {activeRun.totalDurationMs} мс
            </span>
            <span className="text-slate-500">blake3:{activeRun.blake3.slice(0, 10)}</span>
          </div>
          <p className="text-slate-700 dark:text-slate-300">{activeRun.synthesizedVerdict}</p>

          <div className="space-y-1.5">
            {activeRun.steps.map((st) => (
              <div
                key={st.stepIndex}
                className="p-2.5 rounded bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-1"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    #{st.stepIndex} {st.roleLabel} · <span className="text-cyan-600 dark:text-cyan-400">{st.coder}</span>
                  </span>
                  <span className="text-slate-500">{st.durationMs} мс</span>
                </div>
                <p className="text-slate-600 dark:text-slate-300 whitespace-pre-wrap break-words">{st.output}</p>
                {st.handoffTo && (
                  <div className="inline-flex items-center gap-1 text-[10px] font-mono text-purple-500">
                    <ArrowRight className="w-3 h-3" />
                    handoff → {st.handoffTo} ({st.handoffReason})
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap gap-1.5 font-mono text-[10px] text-slate-500">
              {Object.entries(activeRun.sharedContext).map(([k, v]) => (
                <span key={k} className="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800">
                  {k}={v}
                </span>
              ))}
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => exportMarkdown(activeRun)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 hover:border-blue-500 font-medium whitespace-nowrap"
              >
                <Download className="w-3 h-3" /> MD
              </button>
              <button
                type="button"
                disabled={busy || !activeSessionId}
                onClick={() => void handleApplyToTodos()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-700 text-white font-medium disabled:opacity-40 whitespace-nowrap"
              >
                <ListPlus className="w-3 h-3" /> В план TODO
              </button>
              <button
                type="button"
                onClick={() =>
                  onInsertPrompt(
                    `Выполнить план Swarm (${activeRun.topology}, ${activeRun.runId}):\n${activeRun.synthesizedVerdict}\n` +
                      activeRun.steps.map((s) => `${s.stepIndex}. [${s.roleLabel}] ${s.output}`).join('\n'),
                    false,
                  )
                }
                className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-medium whitespace-nowrap"
              >
                В промпт сессии
              </button>
            </div>
          </div>
        </div>
      )}

      {history.length > 0 && (
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
            <History className="w-3 h-3" />
            История запусков роя ({history.length})
          </div>
          <div className="flex flex-wrap gap-1.5">
            {history.slice(0, 6).map((h) => (
              <div
                key={h.runId}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border font-mono text-[10px] ${
                  activeRun?.runId === h.runId
                    ? 'border-purple-500 bg-purple-50 dark:bg-purple-950/30 text-purple-600 dark:text-purple-300'
                    : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                }`}
              >
                <button type="button" onClick={() => setActiveRun(h)}>
                  {h.runId} · {h.topology} · {h.consensusScore}%
                </button>
                <button
                  type="button"
                  aria-label={`Удалить запуск ${h.runId}`}
                  onClick={() => void handleDeleteRun(h.runId)}
                  className="text-slate-400 hover:text-rose-500"
                >
                  <Trash2 className="w-2.5 h-2.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

interface QaSwarmTabProps {
  activeSessionId: string | null;
  onRefreshSessions: () => Promise<void>;
  onNotify: (msg: string) => void;
}

export const QaSwarmTab: React.FC<QaSwarmTabProps> = ({
  activeSessionId,
  onRefreshSessions,
  onNotify,
}) => {
  const [targetBaseUrl, setTargetBaseUrl] = useState('http://127.0.0.1:3000');
  const [fullScan, setFullScan] = useState(true);
  const [runTypecheck, setRunTypecheck] = useState(true);
  const [customPathsText, setCustomPathsText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [report, setReport] = useState<SwarmQaVerificationReport | null>(null);
  const [history, setHistory] = useState<SwarmQaVerificationReport[]>([]);

  const loadLatest = useCallback(async () => {
    try {
      const res = await apiGet<{ ok: boolean; runs: SwarmQaVerificationReport[] }>('/api/agents/swarm/verify-runs');
      setHistory(res.runs ?? []);
      setReport((prev) => prev ?? res.runs?.[0] ?? null);
    } catch (e) {
      setErr((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void loadLatest();
  }, [loadLatest]);

  const handleRunVerify = async () => {
    setBusy(true);
    setErr(null);
    try {
      const customPaths = customPathsText
        .split(',')
        .map((s) => s.trim())
        .filter((s) => s.startsWith('/api/'));
      const res = await apiPost<{ ok: boolean; report: SwarmQaVerificationReport; runs: SwarmQaVerificationReport[] }>(
        '/api/agents/swarm/verify-app',
        { targetBaseUrl: targetBaseUrl.trim(), fullScan, runTypecheck, customPaths },
      );
      setReport(res.report);
      setHistory(res.runs ?? [res.report]);
      onNotify(`QA-рой завершил проверку: ${res.report.overallVerdict} (${res.report.scorePct}%).`);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleFindingsToTodos = async () => {
    if (!report || !activeSessionId) return;
    setBusy(true);
    try {
      const res = await apiPost<{ ok: boolean; addedCount: number }>('/api/agents/swarm/qa-to-todos', {
        runId: report.runId,
        sessionId: activeSessionId,
      });
      await onRefreshSessions();
      onNotify(
        res.addedCount > 0
          ? `В план сессии добавлено находок QA: ${res.addedCount}.`
          : 'Открытых находок для переноса в TODO нет — всё чисто!',
      );
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const downloadFile = (content: string, name: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`Скачан файл: ${name}`);
  };

  const renderVerdictBadge = (v: 'PASS' | 'WARN' | 'FAIL') => {
    if (v === 'PASS') {
      return (
        <span className="inline-flex items-center gap-1 font-mono font-bold text-emerald-600 dark:text-emerald-400">
          <CheckCircle2 className="w-3.5 h-3.5" /> PASS
        </span>
      );
    }
    if (v === 'WARN') {
      return (
        <span className="inline-flex items-center gap-1 font-mono font-bold text-amber-600 dark:text-amber-400">
          <AlertTriangle className="w-3.5 h-3.5" /> WARN
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 font-mono font-bold text-rose-600 dark:text-rose-400">
        <XCircle className="w-3.5 h-3.5" /> FAIL
      </span>
    );
  };

  const prevScore = history.length > 1 && report?.runId === history[0]?.runId ? history[1].scorePct : null;
  const delta = prevScore !== null && report ? report.scorePct - prevScore : null;

  return (
    <div className="space-y-3 text-xs">
      <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
            QA-проверка роем (Frankenstein: promptfoo + bug0inc/qa-agent + tsc)
          </span>
          <span className="text-[10px] font-mono text-slate-500">HTTP Probes · Red-Team · Compiler · Judge</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={targetBaseUrl}
            onChange={(e) => setTargetBaseUrl(e.target.value)}
            aria-label="Адрес приложения для проверки"
            className="flex-1 min-w-[200px] px-2.5 py-1.5 rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 font-mono text-[11px]"
          />
          <input
            type="text"
            value={customPathsText}
            onChange={(e) => setCustomPathsText(e.target.value)}
            placeholder="Доп. эндпоинты: /api/ide/status, /api/state"
            className="flex-1 min-w-[200px] px-2.5 py-1.5 rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 font-mono text-[11px]"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleRunVerify()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-medium disabled:opacity-40 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
            {busy ? 'Проверка…' : 'Запустить QA-рой'}
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-600 dark:text-slate-300">
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={fullScan} onChange={(e) => setFullScan(e.target.checked)} />
            Полный скан кода (до 200 файлов)
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={runTypecheck} onChange={(e) => setRunTypecheck(e.target.checked)} />
            Запустить компилятор tsc --noEmit (4-й агент)
          </label>
        </div>
        {err && <p className="text-[11px] text-rose-500">{err}</p>}
      </div>

      {report && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-3 font-mono">
              {renderVerdictBadge(report.overallVerdict)}
              <span className="font-semibold text-slate-800 dark:text-slate-100">
                Оценка: {report.scorePct}%
                {delta !== null && delta !== 0 && (
                  <span className={`ml-1 text-[10px] ${delta > 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                    ({delta > 0 ? `+${delta}` : delta}%)
                  </span>
                )}
              </span>
              <span className="text-slate-500">Файлов: {report.filesScanned}</span>
              <span className="text-slate-500">blake3:{report.blake3.slice(0, 10)}</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(report.securityFindings.length > 0 || report.endpointProbes.some((p) => !p.ok)) && (
                <button
                  type="button"
                  disabled={busy || !activeSessionId}
                  onClick={() => void handleFindingsToTodos()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white font-medium disabled:opacity-40"
                >
                  <ListPlus className="w-3 h-3" /> Находки → TODO
                </button>
              )}
              <button
                type="button"
                onClick={() => downloadFile(report.promptfooYaml, 'promptfoo.yaml', 'text/yaml;charset=utf-8')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 hover:border-emerald-500 font-medium"
              >
                <Download className="w-3 h-3" /> promptfoo.yaml
              </button>
              <button
                type="button"
                onClick={() => downloadFile(JSON.stringify(report, null, 2), 'qa_swarm_report.json', 'application/json')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 hover:border-blue-500 font-medium"
              >
                <Download className="w-3 h-3" /> Отчёт JSON
              </button>
            </div>
          </div>

          <div className={`grid grid-cols-1 gap-2 ${report.agentVotes.length >= 4 ? 'md:grid-cols-2 lg:grid-cols-4' : 'md:grid-cols-3'}`}>
            {report.agentVotes.map((v) => (
              <div key={v.agent} className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-800 dark:text-slate-200 text-[11px]">{v.agent}</span>
                  {renderVerdictBadge(v.verdict)}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">{v.rationale}</p>
              </div>
            ))}
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
            <table className="w-full text-[11px] font-mono">
              <thead className="bg-slate-100 dark:bg-slate-900 text-slate-500">
                <tr>
                  <th className="px-2.5 py-1.5 text-left">Эндпоинт</th>
                  <th className="px-2.5 py-1.5 text-right">HTTP</th>
                  <th className="px-2.5 py-1.5 text-right">Задержка</th>
                  <th className="px-2.5 py-1.5 text-left">Проверка контракта</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {report.endpointProbes.map((p) => (
                  <tr key={p.path}>
                    <td className="px-2.5 py-1.5 text-slate-800 dark:text-slate-200">{p.name}</td>
                    <td className={`px-2.5 py-1.5 text-right font-bold ${p.ok ? 'text-emerald-500' : 'text-rose-500'}`}>
                      {p.status}
                    </td>
                    <td className="px-2.5 py-1.5 text-right tabular-nums text-slate-500">{p.latencyMs} мс</td>
                    <td className="px-2.5 py-1.5 text-slate-500">{p.assertSummary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {report.typecheck?.ran && !report.typecheck.ok && (
            <pre className="p-2.5 rounded-lg bg-rose-950/30 border border-rose-500/40 text-rose-300 font-mono text-[10px] whitespace-pre-wrap break-words">
              {report.typecheck.excerpt}
            </pre>
          )}

          {report.securityFindings.length > 0 && (
            <div className="p-2.5 rounded-lg bg-amber-50/70 dark:bg-amber-950/20 border border-amber-300/60 dark:border-amber-800/60 space-y-1">
              <div className="font-semibold text-amber-700 dark:text-amber-400">
                Находки Red-Team сканера ({report.securityFindings.length})
              </div>
              <ul className="space-y-1 font-mono text-[10px]">
                {report.securityFindings.slice(0, 8).map((f, idx) => (
                  <li key={`${f.file}-${f.line}-${idx}`} className="text-slate-700 dark:text-slate-300 break-words">
                    <span className={f.severity === 'high' ? 'text-rose-500 font-bold' : f.severity === 'medium' ? 'text-amber-500 font-bold' : 'text-slate-500'}>
                      [{f.severity.toUpperCase()}]
                    </span>{' '}
                    {f.file}:{f.line} — {f.rule}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {history.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-slate-500">
              <History className="w-3 h-3" />
              {history.slice(0, 6).map((h) => (
                <button
                  key={h.runId}
                  type="button"
                  onClick={() => setReport(h)}
                  className={`px-2 py-0.5 rounded border ${
                    report.runId === h.runId
                      ? 'border-emerald-500 text-emerald-500'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  {h.runId} · {h.overallVerdict} · {h.scorePct}%
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
