import React, { useEffect, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  GitBranch,
  Home,
  Laptop,
  Monitor,
  Play,
  Plus,
  RefreshCw,
  RotateCw,
  Search,
  Server,
  ShieldCheck,
  Smartphone,
  Square,
  Trash2,
} from 'lucide-react';
import { apiDelete, apiGet, apiPost } from '../api/client';
import type {
  CuratedGitHubRepoPreset,
  EmbeddedGitHubRepo,
  GitHubAnalysisReport,
  HostHypervisorProbe,
  OsEmulatorId,
  OsEmulatorProfile,
  OsEmulatorRuntimeEntry,
} from '../engine/emulators_updates';

interface EmulatorsStatePayload {
  activeOs: OsEmulatorId;
  profiles: Record<OsEmulatorId, OsEmulatorProfile>;
  emulators: Record<OsEmulatorId, OsEmulatorRuntimeEntry>;
  hostProbes: HostHypervisorProbe[];
  curatedRepos: CuratedGitHubRepoPreset[];
  embeddedRepos: EmbeddedGitHubRepo[];
}

const OS_ORDER: Array<{ id: OsEmulatorId; short: string; badge: string }> = [
  { id: 'android', short: 'Android', badge: 'TinyDroid' },
  { id: 'ios', short: 'iPhone', badge: 'iOS' },
  { id: 'macos', short: 'macOS', badge: 'Darling' },
  { id: 'linux', short: 'Linux', badge: 'MicroVM' },
  { id: 'windows', short: 'Windows', badge: 'Win32' },
];

export const EmulatorsHubView: React.FC<{ onRefreshAppState?: () => Promise<void> }> = ({ onRefreshAppState }) => {
  const [data, setData] = useState<EmulatorsStatePayload | null>(null);
  const [selectedOs, setSelectedOs] = useState<OsEmulatorId>('android');
  const [cmdInput, setCmdInput] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // GitHub Analyzer state
  const [repoInput, setRepoInput] = useState('tinydroid/tinydroid');
  const [analyzing, setAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState<GitHubAnalysisReport | null>(null);
  const [embedBusy, setEmbedBusy] = useState(false);

  const loadState = async () => {
    try {
      const res = await apiGet<EmulatorsStatePayload>('/api/emulators/state');
      setData(res);
      setSelectedOs(res.activeOs);
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  useEffect(() => {
    void loadState();
  }, []);

  const profile = data?.profiles[selectedOs];
  const runtime = data?.emulators[selectedOs];

  const handleSelectOs = async (osId: OsEmulatorId) => {
    setSelectedOs(osId);
    setErrorMsg(null);
    setStatusNotice(null);
    try {
      const res = await apiPost<{ ok: boolean; emulators: Record<OsEmulatorId, OsEmulatorRuntimeEntry> }>(
        '/api/emulators/action',
        { osId, action: 'select' },
      );
      setData((prev) => (prev ? { ...prev, activeOs: osId, emulators: res.emulators } : prev));
    } catch {
      // keep local selection
    }
  };

  const runAction = async (action: string, extra: Record<string, unknown> = {}) => {
    setActionBusy(true);
    setErrorMsg(null);
    try {
      const res = await apiPost<{
        ok: boolean;
        blocked?: boolean;
        reason?: string;
        runtime: OsEmulatorRuntimeEntry;
        emulators?: Record<OsEmulatorId, OsEmulatorRuntimeEntry>;
      }>('/api/emulators/action', { osId: selectedOs, action, ...extra });
      setData((prev) =>
        prev
          ? {
              ...prev,
              emulators: res.emulators ?? { ...prev.emulators, [selectedOs]: res.runtime },
            }
          : prev,
      );
      setStatusNotice(res.runtime.lastAction);
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setActionBusy(false);
    }
  };

  const handleAnalyzeRepo = async (repoSlug?: string) => {
    const target = (repoSlug ?? repoInput).trim();
    if (!target) return;
    if (repoSlug) setRepoInput(repoSlug);
    setAnalyzing(true);
    setErrorMsg(null);
    setStatusNotice(null);
    try {
      const res = await apiPost<{ ok: boolean; note?: string; report: GitHubAnalysisReport }>(
        '/api/github/analyze',
        { repo: target },
      );
      setAnalysis(res.report);
      if (res.note) setStatusNotice(res.note);
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setAnalyzing(false);
    }
  };

  const handleEmbedRepo = async () => {
    if (!analysis) return;
    setEmbedBusy(true);
    setErrorMsg(null);
    try {
      const res = await apiPost<{
        ok: boolean;
        embedded: EmbeddedGitHubRepo;
        embeddedRepos: EmbeddedGitHubRepo[];
        emulators: Record<OsEmulatorId, OsEmulatorRuntimeEntry>;
      }>('/api/github/embed', { report: analysis });
      setData((prev) =>
        prev
          ? {
              ...prev,
              embeddedRepos: res.embeddedRepos,
              emulators: res.emulators,
            }
          : prev,
      );
      setStatusNotice(`Репозиторий ${res.embedded.fullName} встроен в ${res.embedded.targetModule} (BLAKE3: ${res.embedded.blake3.slice(0, 10)}…).`);
      if (onRefreshAppState) await onRefreshAppState();
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setEmbedBusy(false);
    }
  };

  const handleRemoveEmbedded = async (id: string) => {
    try {
      const res = await apiDelete<{ ok: boolean; embeddedRepos: EmbeddedGitHubRepo[] }>(
        `/api/github/embed/${encodeURIComponent(id)}`,
      );
      setData((prev) => (prev ? { ...prev, embeddedRepos: res.embeddedRepos } : prev));
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  if (!data || !profile || !runtime) {
    return (
      <div className="p-6 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 text-xs font-mono text-slate-500">
        Инициализация эмуляторов и хост-зондов...
      </div>
    );
  }

  const savingsPct = Math.round((1 - profile.footprintRamMb / profile.heavyBaselineRamMb) * 100);
  const runningCount = Object.values(data.emulators).filter((e) => e.status === 'running').length;

  return (
    <div className="space-y-4">
      {/* 1. Clean 5-OS Segmented Switcher Bar (Zero clutter) */}
      <div className="p-3 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Выбор эмулятора ОС" className="flex flex-wrap items-center gap-1.5">
          {OS_ORDER.map((item) => {
            const entry = data.emulators[item.id];
            const active = selectedOs === item.id;
            const isRunning = entry.status === 'running';
            const Icon =
              item.id === 'android' || item.id === 'ios'
                ? Smartphone
                : item.id === 'macos'
                  ? Laptop
                  : item.id === 'linux'
                    ? Server
                    : Monitor;
            return (
              <button
                key={item.id}
                role="tab"
                aria-selected={active}
                type="button"
                onClick={() => void handleSelectOs(item.id)}
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : 'bg-slate-50 dark:bg-[#0B0F17] border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-blue-500'
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${isRunning ? 'bg-emerald-400' : 'bg-slate-400/60'}`} />
                <Icon className="w-3.5 h-3.5" />
                <span>{item.short}</span>
                <span className={`text-[10px] font-mono ${active ? 'text-blue-100' : 'text-slate-500'}`}>
                  {item.badge}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-3 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
          <span>Активных: <strong className="text-slate-900 dark:text-slate-100">{runningCount}/5</strong></span>
          <span>ОЗУ: <strong className="text-emerald-600 dark:text-emerald-400">{profile.footprintRamMb} МБ</strong> (-{savingsPct}% vs AVD/VM)</span>
        </div>
      </div>

      {statusNotice && (
        <div role="status" className="px-4 py-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-xs font-mono text-emerald-800 dark:text-emerald-200">
          {statusNotice}
        </div>
      )}
      {errorMsg && (
        <div role="alert" className="px-4 py-2.5 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-xs font-mono text-red-800 dark:text-red-200">
          {errorMsg}
        </div>
      )}

      {/* 2. Single Master-Detail Interactive Emulator Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left: Interactive Screen Viewport */}
        <div className="lg:col-span-5 p-4 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 flex flex-col items-center space-y-3">
          <div className="w-full flex items-center justify-between text-xs">
            <div className="font-semibold text-slate-900 dark:text-slate-100">{profile.name}</div>
            <span className="font-mono text-[11px] text-slate-500">
              {profile.displayResolution} · {runtime.screenState.orientation}
            </span>
          </div>

          {/* Interactive Clickable Screen Surface */}
          <button
            type="button"
            disabled={actionBusy}
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const rx = Math.round(((e.clientX - rect.left) / rect.width) * (profile.isTouchDevice ? 412 : 1280));
              const ry = Math.round(((e.clientY - rect.top) / rect.height) * (profile.isTouchDevice ? 915 : 720));
              void runAction('tap', { x: rx, y: ry });
            }}
            aria-label={`Экран эмулятора ${profile.name} — нажмите для отправки touch-координат`}
            className={`relative border-2 border-slate-700 bg-[#070B12] text-left overflow-hidden transition-all cursor-crosshair flex flex-col justify-between p-3.5 ${
              profile.isTouchDevice
                ? runtime.screenState.orientation === 'portrait'
                  ? 'w-[240px] h-[400px] rounded-[26px]'
                  : 'w-full max-w-[380px] h-[230px] rounded-[20px]'
                : 'w-full h-[270px] rounded-xl'
            }`}
          >
            <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
              <span className={runtime.status === 'running' ? 'text-emerald-400' : 'text-amber-400'}>
                ● {runtime.status.toUpperCase()}
              </span>
              <span>{runtime.pidOrContainer}</span>
            </div>

            <div className="space-y-1.5 my-auto">
              <div className="text-[10px] font-mono uppercase tracking-wider text-blue-400">
                {profile.codename}
              </div>
              <div className="text-xs font-semibold text-white truncate">
                {runtime.screenState.activeActivity}
              </div>
              <div className="p-2 rounded bg-slate-900/90 border border-slate-800 font-mono text-[10px] text-emerald-300 break-words max-h-28 overflow-y-auto">
                {runtime.lastOutput}
              </div>
            </div>

            <div className="flex items-center justify-between text-[10px] font-mono text-slate-500">
              <span>Репозиторий: {runtime.activeRepo}</span>
              {runtime.screenState.lastTap && (
                <span className="text-cyan-400">
                  tap({runtime.screenState.lastTap.x},{runtime.screenState.lastTap.y})
                </span>
              )}
            </div>
          </button>

          {/* Compact Hardware Keys */}
          <div className="w-full flex flex-wrap items-center justify-center gap-1.5">
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => void runAction('keyevent', { key: 'BACK' })}
              className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-mono text-slate-700 dark:text-slate-300 hover:border-blue-500"
            >
              ← Back
            </button>
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => void runAction('keyevent', { key: 'HOME' })}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-mono text-slate-700 dark:text-slate-300 hover:border-blue-500"
            >
              <Home className="w-3 h-3" />
              Home
            </button>
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => void runAction('keyevent', { key: 'APP_SWITCH' })}
              className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-mono text-slate-700 dark:text-slate-300 hover:border-blue-500"
            >
              Tasks
            </button>
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => void runAction('rotate')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-mono text-slate-700 dark:text-slate-300 hover:border-blue-500"
            >
              <RotateCw className="w-3 h-3" />
              Поворот
            </button>
          </div>
        </div>

        {/* Right: Controls, Footprint & DCG Command Shell */}
        <div className="lg:col-span-7 p-5 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{profile.codename}</h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">{profile.tagline}</p>
            </div>
            <div className="flex items-center gap-1.5">
              {runtime.status !== 'running' ? (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => void runAction('start')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium"
                >
                  <Play className="w-3.5 h-3.5" />
                  Запустить
                </button>
              ) : (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => void runAction('stop')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-700 hover:bg-slate-600 text-white text-xs font-medium"
                >
                  <Square className="w-3.5 h-3.5" />
                  Остановить
                </button>
              )}
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => void runAction('snapshot')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-blue-500"
              >
                <Camera className="w-3.5 h-3.5" />
                Снимок ({runtime.snapshotCount})
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
              <div className="text-[10px] text-slate-500">Потребление ОЗУ</div>
              <div className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                {profile.footprintRamMb} МБ
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
              <div className="text-[10px] text-slate-500">Диск</div>
              <div className="font-mono font-bold text-slate-900 dark:text-slate-100">
                {profile.diskFootprintMb} МБ
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
              <div className="text-[10px] text-slate-500">Архитектура</div>
              <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 truncate">
                {profile.arch}
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
              <div className="text-[10px] text-slate-500">Хост-бинарник</div>
              <div className={`font-mono font-semibold truncate ${runtime.hostBinaryAvailable ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                {runtime.hostBinaryName}: {runtime.hostBinaryAvailable ? 'локально' : 'bridge'}
              </div>
            </div>
          </div>

          <p className="text-xs text-slate-600 dark:text-slate-400">{profile.comparisonNote}</p>

          {/* Quick DCG-Protected Shell Commands */}
          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Быстрые команды ({profile.bridgeProtocol})
            </div>
            <div className="flex flex-wrap gap-1.5">
              {profile.quickCommands.map((q) => (
                <button
                  key={q.command}
                  type="button"
                  disabled={actionBusy}
                  onClick={() => void runAction('exec', { command: q.command })}
                  className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17] text-[11px] font-mono text-slate-700 dark:text-slate-300 hover:border-blue-500"
                >
                  {q.label}
                </button>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!cmdInput.trim()) return;
                void runAction('exec', { command: cmdInput });
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={cmdInput}
                onChange={(e) => setCmdInput(e.target.value)}
                placeholder={`Команда в ${profile.codename} (под защитой DCG)...`}
                className="flex-1 min-w-0 px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 font-mono text-xs text-slate-900 dark:text-slate-100"
              />
              <button
                type="submit"
                disabled={actionBusy || !cmdInput.trim()}
                className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium disabled:opacity-40"
              >
                Выполнить
              </button>
            </form>
          </div>
        </div>
      </div>

      {/* 3. Live GitHub Repository Analyzer & Embedder */}
      <section className="p-5 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <GitBranch className="w-4 h-4 text-blue-500" />
              Анализатор GitHub и встраивание движков (TinyDroid, Darling, MicroVM...)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Проверяет реальный репозиторий через GitHub API, оценивает вес ОЗУ/шум и встраивает в OmniAgents OS и реестр доноров
            </p>
          </div>
          <span className="text-[11px] font-mono text-slate-500">
            Встроено в систему: {data.embeddedRepos.length}
          </span>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleAnalyzeRepo();
          }}
          className="flex flex-col sm:flex-row gap-2"
        >
          <input
            aria-label="GitHub репозиторий owner/repo или URL"
            type="text"
            value={repoInput}
            onChange={(e) => setRepoInput(e.target.value)}
            placeholder="owner/repo или https://github.com/tinydroid/tinydroid"
            className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 font-mono text-xs text-slate-900 dark:text-slate-100"
          />
          <button
            type="submit"
            disabled={analyzing || !repoInput.trim()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium disabled:opacity-50 shrink-0"
          >
            {analyzing ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
            Анализировать GitHub
          </button>
        </form>

        <div className="flex flex-wrap gap-1.5">
          {data.curatedRepos.map((preset) => (
            <button
              key={preset.fullName}
              type="button"
              onClick={() => void handleAnalyzeRepo(preset.fullName)}
              className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] text-[11px] font-mono text-slate-700 dark:text-slate-300 hover:border-blue-500"
            >
              {preset.fullName} · {preset.targetOs}
            </button>
          ))}
        </div>

        {analysis && (
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0B0F17] border border-blue-500/40 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                  <span className="font-mono">{analysis.fullName}</span>
                  <span className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400">
                    Score {analysis.efficiencyScore}/100 · {analysis.footprintClass}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">{analysis.description}</p>
              </div>
              <button
                type="button"
                disabled={embedBusy}
                onClick={() => void handleEmbedRepo()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                {embedBusy ? 'Встраивание...' : 'Встроить в OmniAgents OS'}
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono">
              <div className="p-2 rounded bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
                Цель ОС: <strong>{analysis.targetOs}</strong>
              </div>
              <div className="p-2 rounded bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
                ОЗУ оценка: <strong>{analysis.estimatedRamMb} МБ</strong>
              </div>
              <div className="p-2 rounded bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
                Лицензия: <strong>{analysis.license}</strong>
              </div>
              <div className="p-2 rounded bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
                Шум: <strong>{analysis.noiseRisk}</strong>
              </div>
            </div>

            <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-300">
              {analysis.recommendedSteps.map((step) => (
                <li key={step} className="flex items-start gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 mt-0.5 shrink-0" />
                  <span>{step}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Active Embedded Repos List */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {data.embeddedRepos.map((repo) => (
            <div
              key={repo.id}
              className="p-3 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-2 text-xs"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-2 font-mono font-semibold text-slate-900 dark:text-slate-100">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span className="truncate">{repo.fullName}</span>
                  <span className="text-[10px] text-blue-500 shrink-0">{repo.targetOs}</span>
                </div>
                <div className="text-[11px] font-mono text-slate-500 truncate">
                  Модуль: {repo.targetModule} · {repo.footprintClass} · BLAKE3 {repo.blake3.slice(0, 8)}
                </div>
              </div>
              <button
                type="button"
                aria-label={`Удалить ${repo.fullName}`}
                onClick={() => void handleRemoveEmbedded(repo.id)}
                className="p-1.5 rounded text-slate-400 hover:text-red-500 shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
