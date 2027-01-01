import React, { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCircle2, Loader2, Play, Plus, Radar, Trash2, AlertTriangle } from 'lucide-react';
import { apiDelete, apiGet, apiPatch, apiPost } from '../api/client';
import type { RemoteAgentSession } from '../hooks/useRemoteBridge';

type WatcherCheckKind =
  | 'gitleaks_scan'
  | 'typecheck_guard'
  | 'git_dirty_guard'
  | 'omniroute_health'
  | 'agent_command';

interface AgentWatcherRuleUI {
  id: string;
  name: string;
  kind: WatcherCheckKind;
  targetPath: string;
  commandOrPrompt?: string;
  intervalMinutes: number;
  enabled: boolean;
  autoDispatchOnAlert: boolean;
  targetSessionId?: string;
  lastRunAt?: string;
  lastStatus?: 'ok' | 'alert' | 'error';
  lastSummary?: string;
  runCount: number;
  alertCount: number;
}

interface WatcherRunRecordUI {
  runId: string;
  watcherId: string;
  watcherName: string;
  kind: WatcherCheckKind;
  status: 'ok' | 'alert' | 'error';
  summary: string;
  details: string;
  durationMs: number;
  dispatchedToSessionId?: string;
  ranAt: string;
  blake3: string;
}

interface Props {
  sessions: RemoteAgentSession[];
  activeSessionId?: string;
  onNotify?: (msg: string) => void;
  onSessionUpdated?: () => Promise<void>;
}

const KIND_LABELS: Record<WatcherCheckKind, string> = {
  gitleaks_scan: 'GitLeaks (секреты)',
  git_dirty_guard: 'Git Drift Guard',
  omniroute_health: 'OmniRoute Breakers',
  typecheck_guard: 'TypeScript (tsc)',
  agent_command: 'Команда в сессию',
};

export const AgentWatchersPanel: React.FC<Props> = ({
  sessions,
  activeSessionId,
  onNotify,
  onSessionUpdated,
}) => {
  const [watchers, setWatchers] = useState<AgentWatcherRuleUI[]>([]);
  const [recentRuns, setRecentRuns] = useState<WatcherRunRecordUI[]>([]);
  const [schedulerEnabled, setSchedulerEnabled] = useState(false);
  const [batchRunning, setBatchRunning] = useState(false);
  const [loading, setLoading] = useState(false);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  // Create form state
  const [newName, setNewName] = useState('');
  const [newKind, setNewKind] = useState<WatcherCheckKind>('gitleaks_scan');
  const [newTargetPath, setNewTargetPath] = useState('src');
  const [newCommand, setNewCommand] = useState('/status');
  const [newInterval, setNewInterval] = useState(15);
  const [newAutoDispatch, setNewAutoDispatch] = useState(true);
  const [newTargetSession, setNewTargetSession] = useState(activeSessionId || '');
  const [creating, setCreating] = useState(false);

  const loadWatchers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiGet<{
        ok: boolean;
        schedulerEnabled?: boolean;
        watchers: AgentWatcherRuleUI[];
        recentRuns: WatcherRunRecordUI[];
      }>('/api/watchers');
      if (typeof res.schedulerEnabled === 'boolean') setSchedulerEnabled(res.schedulerEnabled);
      if (Array.isArray(res.watchers)) setWatchers(res.watchers);
      if (Array.isArray(res.recentRuns)) setRecentRuns(res.recentRuns);
    } catch {
      // silent fallback
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWatchers();
  }, [loadWatchers]);

  useEffect(() => {
    if (!newTargetSession && (activeSessionId || sessions[0]?.id)) {
      setNewTargetSession(activeSessionId || sessions[0]?.id || '');
    }
  }, [activeSessionId, sessions, newTargetSession]);

  const handleRunWatcher = async (watcherId: string) => {
    if (runningId) return;
    setRunningId(watcherId);
    try {
      const res = await apiPost<{
        ok: boolean;
        run: WatcherRunRecordUI;
        watchers: AgentWatcherRuleUI[];
        recentRuns: WatcherRunRecordUI[];
      }>(`/api/watchers/${encodeURIComponent(watcherId)}/run`, {});
      setWatchers(res.watchers);
      setRecentRuns(res.recentRuns);
      onNotify?.(`Watcher «${res.run.watcherName}»: ${res.run.summary} (${res.run.durationMs} мс)`);
      if (res.run.dispatchedToSessionId && onSessionUpdated) {
        await onSessionUpdated();
      }
    } catch (err) {
      onNotify?.(`Ошибка наблюдателя: ${(err as Error).message}`);
    } finally {
      setRunningId(null);
    }
  };

  const handleToggleScheduler = async () => {
    try {
      const next = !schedulerEnabled;
      const res = await apiPost<{ ok: boolean; schedulerEnabled: boolean }>('/api/watchers/scheduler', {
        enabled: next,
      });
      setSchedulerEnabled(res.schedulerEnabled);
      onNotify?.(`Авто-цикл фоновых наблюдателей ${res.schedulerEnabled ? 'включён (тик 30 с)' : 'остановлен'}.`);
    } catch (err) {
      onNotify?.(`Ошибка планировщика: ${(err as Error).message}`);
    }
  };

  const handleRunAllEnabled = async () => {
    if (batchRunning) return;
    setBatchRunning(true);
    try {
      const res = await apiPost<{
        ok: boolean;
        ranCount: number;
        watchers: AgentWatcherRuleUI[];
        recentRuns: WatcherRunRecordUI[];
      }>('/api/watchers/run-due', { onlyDue: false });
      setWatchers(res.watchers);
      setRecentRuns(res.recentRuns);
      onNotify?.(`Пакетная проверка завершена: прогнано наблюдателей ${res.ranCount}.`);
      if (onSessionUpdated) await onSessionUpdated();
    } catch (err) {
      onNotify?.(`Ошибка пакетной проверки: ${(err as Error).message}`);
    } finally {
      setBatchRunning(false);
    }
  };

  const handleToggleEnabled = async (w: AgentWatcherRuleUI) => {
    try {
      const res = await apiPatch<{ ok: boolean; watchers: AgentWatcherRuleUI[] }>(
        `/api/watchers/${encodeURIComponent(w.id)}`,
        { enabled: !w.enabled },
      );
      setWatchers(res.watchers);
    } catch (err) {
      onNotify?.(`Ошибка обновления watcher: ${(err as Error).message}`);
    }
  };

  const handleDeleteWatcher = async (id: string) => {
    try {
      const res = await apiDelete<{ ok: boolean; watchers: AgentWatcherRuleUI[] }>(
        `/api/watchers/${encodeURIComponent(id)}`,
      );
      setWatchers(res.watchers);
      onNotify?.('Наблюдатель удалён.');
    } catch (err) {
      onNotify?.(`Ошибка удаления watcher: ${(err as Error).message}`);
    }
  };

  const handleCreateWatcher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || creating) return;
    setCreating(true);
    try {
      const res = await apiPost<{
        ok: boolean;
        watcher: AgentWatcherRuleUI;
        watchers: AgentWatcherRuleUI[];
        recentRuns: WatcherRunRecordUI[];
      }>('/api/watchers', {
        name: newName.trim(),
        kind: newKind,
        targetPath: newTargetPath.trim() || '.',
        commandOrPrompt: newKind === 'agent_command' ? newCommand.trim() || '/status' : undefined,
        intervalMinutes: newInterval,
        enabled: true,
        autoDispatchOnAlert: newAutoDispatch,
        targetSessionId: newTargetSession || activeSessionId || undefined,
      });
      setWatchers(res.watchers);
      setRecentRuns(res.recentRuns);
      setNewName('');
      setShowCreate(false);
      onNotify?.(`Создан фоновый наблюдатель «${res.watcher.name}».`);
    } catch (err) {
      onNotify?.(`Ошибка создания наблюдателя: ${(err as Error).message}`);
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
        <span className="inline-flex items-center gap-1.5">
          <Radar className="w-3.5 h-3.5 text-emerald-500" />
          Фоновые наблюдатели (Watchers)
        </span>
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => void handleToggleScheduler()}
            aria-pressed={schedulerEnabled}
            className={`px-2 py-0.5 text-[10px] font-mono rounded border transition-colors whitespace-nowrap ${
              schedulerEnabled
                ? 'border-emerald-500 bg-emerald-600 text-white'
                : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-emerald-500'
            }`}
          >
            Авто-цикл: {schedulerEnabled ? 'ВКЛ' : 'ВЫКЛ'}
          </button>
          <button
            type="button"
            disabled={batchRunning}
            onClick={() => void handleRunAllEnabled()}
            className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-medium rounded border border-blue-400/50 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/30 disabled:opacity-40 whitespace-nowrap"
          >
            {batchRunning ? <Loader2 className="w-2.5 h-2.5 animate-spin" /> : <Play className="w-2.5 h-2.5" />}
            Все активные
          </button>
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-emerald-500 whitespace-nowrap"
          >
            <Plus className="w-3 h-3" />
            {showCreate ? 'Скрыть' : 'Новый watcher'}
          </button>
        </div>
      </div>

      {showCreate && (
        <form
          onSubmit={(e) => void handleCreateWatcher(e)}
          className="p-2.5 rounded-md border border-emerald-500/40 bg-slate-50/80 dark:bg-slate-950/70 space-y-2 text-xs"
        >
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            aria-label="Название фонового наблюдателя"
            placeholder="Название (напр. Аудит секретов server/)"
            className="w-full px-2 py-1.5 text-xs rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
          />
          <div className="grid grid-cols-2 gap-1.5">
            <select
              aria-label="Тип проверки наблюдателя"
              value={newKind}
              onChange={(e) => setNewKind(e.target.value as WatcherCheckKind)}
              className="px-2 py-1 text-[11px] rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
            >
              {(Object.keys(KIND_LABELS) as WatcherCheckKind[]).map((k) => (
                <option key={k} value={k}>
                  {KIND_LABELS[k]}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={1}
              max={1440}
              value={newInterval}
              onChange={(e) => setNewInterval(Number(e.target.value) || 15)}
              aria-label="Интервал наблюдателя в минутах"
              className="px-2 py-1 text-[11px] font-mono rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
            />
          </div>
          {newKind === 'agent_command' ? (
            <input
              type="text"
              value={newCommand}
              onChange={(e) => setNewCommand(e.target.value)}
              placeholder="Команда агенту (напр. /status или /rg TODO)"
              className="w-full px-2 py-1 text-[11px] font-mono rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
            />
          ) : (
            <input
              type="text"
              value={newTargetPath}
              onChange={(e) => setNewTargetPath(e.target.value)}
              placeholder="Каталог (напр. src или server)"
              className="w-full px-2 py-1 text-[11px] font-mono rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
            />
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={newAutoDispatch}
                onChange={(e) => setNewAutoDispatch(e.target.checked)}
                className="rounded border-slate-300 text-emerald-600"
              />
              Отправлять алерт агенту
            </label>
            <button
              type="submit"
              disabled={creating || !newName.trim()}
              className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-medium disabled:opacity-40"
            >
              {creating ? 'Сохранение…' : 'Добавить'}
            </button>
          </div>
        </form>
      )}

      {loading && watchers.length === 0 ? (
        <div className="text-[11px] text-slate-500">Загрузка наблюдателей…</div>
      ) : (
        <div className="space-y-1.5">
          {watchers.map((w) => {
            const isRunning = runningId === w.id;
            return (
              <div
                key={w.id}
                className="p-2 rounded border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-1"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <div className="min-w-0 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleToggleEnabled(w)}
                      title={w.enabled ? 'Отключить наблюдатель' : 'Включить наблюдатель'}
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        !w.enabled
                          ? 'bg-slate-400'
                          : w.lastStatus === 'alert' || w.lastStatus === 'error'
                            ? 'bg-amber-500'
                            : 'bg-emerald-500'
                      }`}
                    />
                    <span className="text-[11px] font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {w.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={isRunning}
                      onClick={() => void handleRunWatcher(w.id)}
                      aria-label={`Запустить наблюдатель ${w.name}`}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-medium disabled:opacity-50 whitespace-nowrap"
                    >
                      {isRunning ? <Loader2 className="w-3 h-3 animate-spin" /> : <Play className="w-2.5 h-2.5" />}
                      Проверить
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteWatcher(w.id)}
                      aria-label={`Удалить наблюдатель ${w.name}`}
                      className="p-1 rounded border border-slate-300 dark:border-slate-700 text-slate-400 hover:text-red-500"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] font-mono text-slate-500 dark:text-slate-400">
                  <span>
                    {KIND_LABELS[w.kind]} · {w.intervalMinutes}м · прогонов {w.runCount}
                  </span>
                  {w.lastStatus && (
                    <span
                      className={`inline-flex items-center gap-0.5 font-semibold ${
                        w.lastStatus === 'ok'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {w.lastStatus === 'ok' ? (
                        <CheckCircle2 className="w-2.5 h-2.5" />
                      ) : (
                        <AlertTriangle className="w-2.5 h-2.5" />
                      )}
                      {w.lastStatus.toUpperCase()}
                    </span>
                  )}
                </div>
                {w.lastSummary && (
                  <div className="text-[10px] font-mono text-slate-700 dark:text-slate-300 break-words">
                    {w.lastSummary}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {recentRuns.length > 0 && (
        <div className="space-y-1 pt-1">
          <div className="text-[10px] font-mono text-slate-500 flex items-center gap-1">
            <Bell className="w-3 h-3" />
            Последние запуски ({recentRuns.length})
          </div>
          <div className="max-h-28 overflow-y-auto space-y-1">
            {recentRuns.slice(0, 4).map((r) => (
              <div
                key={r.runId}
                className="px-2 py-1 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0F17] text-[10px] font-mono flex items-center justify-between gap-2"
              >
                <span className="truncate text-slate-700 dark:text-slate-300">
                  [{r.status.toUpperCase()}] {r.watcherName}: {r.summary}
                </span>
                <span className="shrink-0 tabular-nums text-slate-400">{r.durationMs}мс</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
