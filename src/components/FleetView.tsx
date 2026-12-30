import React, { useState } from 'react';
import { Check, Play, ShieldAlert, Trash2, X } from 'lucide-react';
import { apiPost, type OmniAppState } from '../api/client';

interface Props {
  state: OmniAppState;
  onRefresh: () => Promise<void>;
  onNavigateTab: (tab: string) => void;
}

export const FleetView: React.FC<Props> = ({ state, onRefresh, onNavigateTab }) => {
  const [taskTitle, setTaskTitle] = useState('');
  const [topology, setTopology] = useState<'Parallel Worktree' | 'Pipeline' | 'Competitive Best-of-N' | 'Red-Team'>('Parallel Worktree');
  const [coder, setCoder] = useState('OmniCoder (Rust + lora-rust.gguf)');
  const [featureFilter, setFeatureFilter] = useState('Все');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const pendingApprovals = state.approvals.filter((a) => a.status === 'pending');
  const featureGroups = ['Все', ...Array.from(new Set(state.autonomyFeatures.map((f) => f.group)))];
  const visibleFeatures =
    featureFilter === 'Все'
      ? state.autonomyFeatures
      : state.autonomyFeatures.filter((f) => f.group === featureFilter);

  const handleLaunchTask = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!taskTitle.trim()) {
      setError('Введите формулировку задачи перед запуском воркера.');
      return;
    }
    setBusy(true);
    try {
      await apiPost('/api/fleet/tasks', { title: taskTitle.trim(), topology, coder });
      setTaskTitle('');
      setNotice(`Задача запущена в топологии ${topology} (${coder}).`);
      await onRefresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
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
      {/* Top KPI Summary Row */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-500 dark:text-slate-400">RTX 3060 VRAM (потолок 5200 МБ)</div>
          <div className="mt-1.5 flex items-baseline justify-between">
            <span className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {state.vramUsedMb} МБ
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">{vramPct}%</span>
          </div>
          <div className="mt-2.5 h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
            <div
              className={`h-full transition-all ${vramPct > 85 ? 'bg-amber-500' : 'bg-blue-600'}`}
              style={{ width: `${vramPct}%` }}
            />
          </div>
        </div>

        <div className="p-4 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-500 dark:text-slate-400">Хост RAM / Свободно NVMe</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {state.ramUsedGb} / 32 ГБ
          </div>
          <div className="mt-2 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="font-mono tabular-nums">NVMe: {state.nvmeFreeGb} ГБ</span>
            <button
              type="button"
              onClick={handleQuickGc}
              disabled={busy}
              className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Очистить OmniGC
            </button>
          </div>
        </div>

        <div className="p-4 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-500 dark:text-slate-400">Арсенал в монорепозитории</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums whitespace-nowrap text-slate-900 dark:text-slate-100">
            {state.mcpServers.length} MCP · {state.skills.length} SKILL
          </div>
          <div className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            10 доменов · 9 Rust крейтов · 48 фич
          </div>
        </div>

        <div className="p-4 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-500 dark:text-slate-400">OmniDistill и Релизы</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums whitespace-nowrap text-slate-900 dark:text-slate-100">
            {state.distillTraces.length} трасс · {state.appVersion}
          </div>
          <div className="mt-2 text-xs text-slate-500 dark:text-slate-400 truncate">
            LoRA активна: {state.loras.find((l) => l.active)?.filename ?? 'нет'}
          </div>
        </div>
      </section>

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

      {/* PrivacyGate + Autonomy Profile + New Swarm Task Launcher */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Запуск инженерной задачи в OmniSwarm
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Каждая задача изолируется в отдельный git worktree с Pre-Tool BLAKE3 CAS-снапшотом и 8-уровневой экономией контекста.
          </p>

          <form onSubmit={handleLaunchTask} className="mt-4 space-y-4">
            <div>
              <label htmlFor="swarm-task-title" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Инженерная задача
              </label>
              <input
                id="swarm-task-title"
                type="text"
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder="Например: Устранить E0597 в omni-sandbox и обновить тесты cargo-nextest"
                className="w-full px-3 py-2 text-sm rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="swarm-topology" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Топология OmniSwarm
                </label>
                <select
                  id="swarm-topology"
                  value={topology}
                  onChange={(e) => setTopology(e.target.value as typeof topology)}
                  className="w-full px-3 py-2 text-sm rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                >
                  <option value="Parallel Worktree">Parallel Worktree</option>
                  <option value="Pipeline">Pipeline (Explore → Verify)</option>
                  <option value="Competitive Best-of-N">Competitive Best-of-N</option>
                  <option value="Red-Team">Red-Team (Аудит)</option>
                </select>
              </div>

              <div>
                <label htmlFor="swarm-coder" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Кодер / Модель
                </label>
                <select
                  id="swarm-coder"
                  value={coder}
                  onChange={(e) => setCoder(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                >
                  <option value="OmniCoder (Rust + lora-rust.gguf)">OmniCoder (Rust + lora-rust.gguf)</option>
                  <option value="Claude Code (ACP Tier 2)">Claude Code (ACP Tier 2)</option>
                  <option value="OpenAI Codex (codex-acp)">OpenAI Codex (codex-acp)</option>
                  <option value="Google Antigravity (agy)">Google Antigravity (agy)</option>
                  <option value="Google AI Studio (Tier 1)">Google AI Studio (Tier 1)</option>
                  <option value="OpenCode (HTTP/SSE)">OpenCode (HTTP/SSE)</option>
                </select>
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Budget Guard: <span className="font-mono tabular-nums">{state.budget.usedSteps}/{state.budget.maxSteps}</span> шагов
              </span>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
              >
                <Play className="w-4 h-4" />
                Запустить воркер
              </button>
            </div>
          </form>
        </div>

        {/* PrivacyGate & Autonomy Controls + Pending HITL */}
        <div className="lg:col-span-5 p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Контур приватности и автономность
            </h2>
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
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

      {/* Active Swarm Workers Table */}
      <section className="rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Активные воркеры и git worktree ({state.workers.length})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Изолированные рабочие деревья и замер экономии контекста по каждому агенту
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-5 font-medium">Задача / Worktree</th>
                <th className="py-2.5 px-4 font-medium">Топология</th>
                <th className="py-2.5 px-4 font-medium">Кодер</th>
                <th className="py-2.5 px-4 font-medium">Фаза</th>
                <th className="py-2.5 px-4 font-medium text-right">Экономия</th>
                <th className="py-2.5 px-5 font-medium text-right">Статус</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {state.workers.map((w) => (
                <tr key={w.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                  <td className="py-3 px-5">
                    <div className="font-medium text-slate-900 dark:text-slate-100">{w.title}</div>
                    <div className="text-xs font-mono text-slate-500 dark:text-slate-400">{w.worktreeBranch}</div>
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">{w.topology}</td>
                  <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300">{w.coder}</td>
                  <td className="py-3 px-4 text-xs font-mono text-slate-600 dark:text-slate-400">{w.phase}</td>
                  <td className="py-3 px-4 text-xs font-mono tabular-nums text-right text-emerald-700 dark:text-emerald-400">
                    -{w.tokensSavedPct}%
                  </td>
                  <td className="py-3 px-5 text-xs text-right whitespace-nowrap">
                    <span className={w.status === 'completed' ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-blue-600 dark:text-blue-400 font-medium'}>
                      {w.status === 'completed' ? 'Завершён' : w.status === 'running' ? 'В работе' : w.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Complete 48 Autonomy Features Matrix */}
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
    </div>
  );
};
