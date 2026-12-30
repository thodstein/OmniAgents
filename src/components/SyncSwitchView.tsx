import React, { useEffect, useState } from 'react';
import { AlertTriangle, Cpu, FileCode2, Network, Send } from 'lucide-react';
import { apiGet, apiPost, type OmniAppState } from '../api/client';
import type { CompiledCoderOutput } from '../engine/core_engine';

interface Props {
  state: OmniAppState;
  onRefresh: () => Promise<void>;
}

export const SyncSwitchView: React.FC<Props> = ({ state, onRefresh }) => {
  const [selectedCoder, setSelectedCoder] = useState('google_antigravity');
  const [simulateOversize, setSimulateOversize] = useState(true);
  const [compiled, setCompiled] = useState<(CompiledCoderOutput & { writtenFiles?: Array<{ path: string; bytes: number; blake3: string }> }) | null>(null);
  const [syncedFiles, setSyncedFiles] = useState<string[]>([]);
  const [selectedSynced, setSelectedSynced] = useState<string>('');
  const [syncedContent, setSyncedContent] = useState<{ path: string; content: string; bytes: number; blake3: string } | null>(null);
  const [switchMsg, setSwitchMsg] = useState<string | null>(null);

  const loadSyncedFiles = async () => {
    try {
      const res = await apiGet<{ files: string[] }>('/api/sync/files');
      setSyncedFiles(res.files);
      if (res.files.length > 0 && !selectedSynced) {
        setSelectedSynced(res.files[0]);
      }
    } catch {
      // ignore initial load error
    }
  };

  useEffect(() => {
    void loadSyncedFiles();
  }, []);

  const handleOpenSyncedFile = async (relPath: string) => {
    if (!relPath) return;
    setSelectedSynced(relPath);
    const data = await apiGet<{ path: string; content: string; bytes: number; blake3: string }>(
      `/api/sync/file?path=${encodeURIComponent(relPath)}`,
    );
    setSyncedContent(data);
  };

  // Live Google AI Studio / Gemini Tier 1 console
  const [geminiPrompt, setGeminiPrompt] = useState('Составь краткий чек-лист проверки PrivacyGate и zeroize перед релизом OmniAgents v8.1.');
  const [geminiReply, setGeminiReply] = useState<string | null>(null);
  const [geminiErr, setGeminiErr] = useState<string | null>(null);
  const [geminiLoading, setGeminiLoading] = useState(false);

  const handleCompile = async () => {
    const res = await apiPost<CompiledCoderOutput & { writtenFiles?: Array<{ path: string; bytes: number; blake3: string }> }>('/api/sync/compile', {
      coderId: selectedCoder,
      simulateOversize,
    });
    setCompiled(res);
    await loadSyncedFiles();
  };

  const handleFailover429 = async (accountId: string) => {
    const res = await apiPost<{ message: string }>('/api/switch/failover-429', { accountId });
    setSwitchMsg(res.message);
    await onRefresh();
  };

  const handleRoadShieldChange = async (accountId: string, roadShieldMode: string) => {
    await apiPost('/api/switch/roadshield', { accountId, roadShieldMode });
    setSwitchMsg(`Маршрут RoadShield обновлён: ${roadShieldMode} (Sticky IP закреплён).`);
    await onRefresh();
  };

  const handleGeminiRun = async (e: React.FormEvent) => {
    e.preventDefault();
    setGeminiErr(null);
    setGeminiReply(null);
    setGeminiLoading(true);
    try {
      const res = await apiPost<{ model: string; outputText: string; blake3: string }>('/api/coders/gemini-run', {
        prompt: geminiPrompt,
      });
      setGeminiReply(`[${res.model} · BLAKE3 ${res.blake3.slice(0, 12)}]\n\n${res.outputText}`);
    } catch (err) {
      setGeminiErr((err as Error).message);
    } finally {
      setGeminiLoading(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* 1. OmniSync 7-Coder Compiler */}
      <section className="p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Компилятор качества OmniSync (8 платформ из единого AGENTS.core.md)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Авторазбиение &gt;24 КБ для Antigravity, трансляция MCP JSON → TOML для Codex, санитизация схем Gemini CLI
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
              <input
                type="checkbox"
                checked={simulateOversize}
                onChange={(e) => setSimulateOversize(e.target.checked)}
                className="rounded border-slate-300 dark:border-slate-700"
              />
              Тест &gt;24 КБ split
            </label>
            <select
              aria-label="Выбор кодера для компиляции OmniSync"
              value={selectedCoder}
              onChange={(e) => setSelectedCoder(e.target.value)}
              className="px-3 py-1.5 text-xs rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
            >
              {state.coderPlatforms.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleCompile}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
            >
              <Cpu className="w-3.5 h-3.5" />
              Скомпилировать конфиг
            </button>
          </div>
        </div>

        {/* Platforms Matrix */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="py-2 pr-4 font-medium">Платформа / Кодер</th>
                <th className="py-2 px-3 font-medium">Режим подключения</th>
                <th className="py-2 px-3 font-medium">Конфиги</th>
                <th className="py-2 pl-3 font-medium">Адаптация качества</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {state.coderPlatforms.map((cp) => (
                <tr key={cp.id} className={selectedCoder === cp.id ? 'bg-blue-50/60 dark:bg-blue-950/20' : ''}>
                  <td className="py-2.5 pr-4 font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">{cp.name}</td>
                  <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400">{cp.connectionMode}</td>
                  <td className="py-2.5 px-3 font-mono text-slate-600 dark:text-slate-400">{cp.configFiles.join(', ')}</td>
                  <td className="py-2.5 pl-3 text-slate-700 dark:text-slate-300">{cp.adaptationSummary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {compiled && (
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                Результат компиляции: {compiled.coderId} ({compiled.files.length} файлов)
              </span>
              <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                Token Budget Inspector: {compiled.tokenBudgetPct}% окна (&lt;=10% норма)
              </span>
            </div>
            {compiled.warnings.map((w, i) => (
              <div key={i} className="text-xs text-amber-700 dark:text-amber-400">{w}</div>
            ))}
            {compiled.writtenFiles && compiled.writtenFiles.length > 0 && (
              <div className="p-2.5 rounded bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-xs font-mono text-emerald-800 dark:text-emerald-200 space-y-0.5">
                <div className="font-sans font-semibold">Записано на диск (.omni/synced/{compiled.coderId}/):</div>
                {compiled.writtenFiles.map((wf) => (
                  <div key={wf.path}>
                    {wf.path} · {wf.bytes} Б · BLAKE3 {wf.blake3.slice(0, 12)}…
                  </div>
                ))}
              </div>
            )}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {compiled.files.map((f) => (
                <div key={f.path} className="rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] p-3">
                  <div className="flex justify-between text-xs font-mono text-slate-500 mb-1.5">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">{f.path}</span>
                    <span className="tabular-nums">{f.bytes} байт</span>
                  </div>
                  <pre className="text-xs font-mono text-slate-700 dark:text-slate-300 overflow-x-auto max-h-40 whitespace-pre-wrap">
                    {f.content.slice(0, 700)}
                  </pre>
                </div>
              ))}
            </div>
          </div>
        )}

        {syncedFiles.length > 0 && (
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Сгенерированные файлы на диске (.omni/synced/: {syncedFiles.length})
              </span>
              <div className="flex items-center gap-2">
                <select
                  aria-label="Выбор сгенерированного файла OmniSync"
                  value={selectedSynced}
                  onChange={(e) => handleOpenSyncedFile(e.target.value)}
                  className="px-2.5 py-1 text-xs font-mono rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 max-w-xs"
                >
                  {syncedFiles.map((f) => (
                    <option key={f} value={f}>{f}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => handleOpenSyncedFile(selectedSynced)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <FileCode2 className="w-3.5 h-3.5" />
                  Открыть
                </button>
              </div>
            </div>
            {syncedContent && (
              <div className="rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] p-3 space-y-1">
                <div className="flex flex-wrap justify-between text-[11px] font-mono text-slate-500">
                  <span>{syncedContent.path} ({syncedContent.bytes} Б)</span>
                  <span>BLAKE3 {syncedContent.blake3.slice(0, 16)}…</span>
                </div>
                <pre className="text-xs font-mono text-slate-700 dark:text-slate-300 overflow-x-auto max-h-48 whitespace-pre-wrap">
                  {syncedContent.content}
                </pre>
              </div>
            )}
          </div>
        )}
      </section>

      {/* 2. OmniSwitch Quota Pool + RoadShield Per-Account Routing */}
      <section className="p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              OmniSwitch (VaultCore E2EE) и RoadShield Per-Account Routing
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Стратегия: {state.switchStrategy} · Sticky IP per Account · Блокировка утечек DNS/WebRTC
            </p>
          </div>
        </div>

        {switchMsg && (
          <div className="px-3.5 py-2.5 rounded-md bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 text-xs text-blue-900 dark:text-blue-200">
            {switchMsg}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="py-2 pr-3 font-medium">Провайдер / Профиль</th>
                <th className="py-2 px-3 font-medium text-right">Квота 5ч / 7д</th>
                <th className="py-2 px-3 font-medium">Маршрут RoadShield</th>
                <th className="py-2 px-3 font-medium">Sticky IP</th>
                <th className="py-2 px-3 font-medium">Статус</th>
                <th className="py-2 pl-3 font-medium text-right">Failover</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {state.accounts.map((acc) => (
                <tr key={acc.id}>
                  <td className="py-2.5 pr-3">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">{acc.provider}</div>
                    <div className="text-slate-500 dark:text-slate-400">{acc.label} · {acc.tier}</div>
                  </td>
                  <td className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-700 dark:text-slate-300">
                    {acc.quota5hPct}% / {acc.quota7dPct}%
                  </td>
                  <td className="py-2.5 px-3">
                    <select
                      aria-label={`Маршрут RoadShield для ${acc.label}`}
                      value={acc.roadShieldMode}
                      onChange={(e) => handleRoadShieldChange(acc.id, e.target.value)}
                      className="px-2 py-1 text-xs rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                    >
                      <option value="Direct">Direct</option>
                      <option value="sing-box (VLESS/Reality)">sing-box (VLESS/Reality)</option>
                      <option value="Zapret / ByeDPI">Zapret / ByeDPI (без VPN)</option>
                    </select>
                  </td>
                  <td className="py-2.5 px-3 font-mono text-slate-600 dark:text-slate-400">{acc.stickyIp}</td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <span className={acc.status === 'cooldown_429' ? 'text-red-600 dark:text-red-400 font-medium' : acc.status === 'active' ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-slate-500'}>
                      {acc.status === 'cooldown_429' ? '429 Cooldown' : acc.status === 'active' ? 'Активен' : 'Резерв'}
                    </span>
                  </td>
                  <td className="py-2.5 pl-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleFailover429(acc.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950"
                    >
                      <AlertTriangle className="w-3 h-3" />
                      Симуляция 429
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 3. Live Google AI Studio / Gemini Tier 1 Server-Side Runner */}
      <section className="p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Живой шлюз Google AI Studio (Tier 1 через серверный API)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Уважает PrivacyGate ({state.privacyScope}): в режиме AIRGAPPED_LOCAL_ONLY вызов автоматически блокируется с PrivacyViolation.
            </p>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-mono text-slate-500">
            <Network className="w-3.5 h-3.5" />
            {state.geminiAvailable ? 'Серверный ключ подключён' : 'Ключ не задан (офлайн)'}
          </span>
        </div>

        <form onSubmit={handleGeminiRun} className="flex flex-col sm:flex-row gap-2">
          <input
            aria-label="Запрос к Google AI Studio Tier 1"
            type="text"
            value={geminiPrompt}
            onChange={(e) => setGeminiPrompt(e.target.value)}
            className="flex-1 px-3 py-2 text-sm rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
          />
          <button
            type="submit"
            disabled={geminiLoading}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <Send className="w-4 h-4" />
            {geminiLoading ? 'Выполнение...' : 'Отправить в Tier 1'}
          </button>
        </form>

        {geminiErr && (
          <div role="alert" className="p-3 rounded bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-200">
            {geminiErr}
          </div>
        )}
        {geminiReply && (
          <pre className="p-3 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 text-xs font-mono whitespace-pre-wrap text-slate-800 dark:text-slate-200">
            {geminiReply}
          </pre>
        )}
      </section>
    </div>
  );
};
