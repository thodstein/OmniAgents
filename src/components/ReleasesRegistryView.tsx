import React, { useState } from 'react';
import { Archive, FileCode2, Package, RefreshCw, RotateCcw, Trash2 } from 'lucide-react';
import { apiGet, apiPost, type OmniAppState } from '../api/client';
import type { DonorUpdateResult } from '../engine/distill_slides_science';

interface Props {
  state: OmniAppState;
  onRefresh: () => Promise<void>;
}

export const ReleasesRegistryView: React.FC<Props> = ({ state, onRefresh }) => {
  const [releaseVersion, setReleaseVersion] = useState('v8.1.1');
  const [releasePrerelease, setReleasePrerelease] = useState(false);
  const [domainFilter, setDomainFilter] = useState('Все');
  const [updateLogs, setUpdateLogs] = useState<DonorUpdateResult[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Live Monorepo File Explorer (reads real files on disk!)
  const [selectedFile, setSelectedFile] = useState<string>('canonical/AGENTS.core.md');
  const [fileContent, setFileContent] = useState<{ path: string; content: string; blake3: string; bytes: number } | null>(null);

  const domains = ['Все', ...Array.from(new Set(state.donors.map((d) => d.domain)))];
  const visibleDonors =
    domainFilter === 'Все' ? state.donors : state.donors.filter((d) => d.domain === domainFilter);
  const updatesPendingCount = state.donors.filter((d) => d.status === 'update_available').length;

  const handleUpdateDonor = async (payload: { toolId?: string; domain?: string; updateAll?: boolean; simulateBrokenCanary?: boolean }) => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await apiPost<{ results: DonorUpdateResult[]; message?: string }>('/api/registry/update-donor', payload);
      setUpdateLogs(res.results);
      setNotice(
        res.message ||
          `Обработано доноров: ${res.results.length}. Успешно: ${res.results.filter((r) => r.success).length}, Откатов (Rollback): ${res.results.filter((r) => r.rolledBack).length}.`,
      );
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleBuildRelease = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      await apiPost('/api/releases/build', { version: releaseVersion, prerelease: releasePrerelease });
      setNotice(`Релиз ${releaseVersion} собран через Release Factory (latest.json + BLAKE3/SHA256 + архив прошлой версии).`);
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleRunGc = async () => {
    setBusy(true);
    try {
      const res = await apiPost<{ report: { reclaimedMb: number; vramFreedMb: number; removedTmpFiles: number } }>('/api/gc/run');
      setNotice(
        `OmniGC завершён: удалено ${res.report.removedTmpFiles} tmp-файлов, освобождено ${res.report.reclaimedMb} МБ NVMe и ${res.report.vramFreedMb} МБ VRAM, грязный worktree сохранён в recovery/.`,
      );
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleInspectFile = async (relPath: string) => {
    setSelectedFile(relPath);
    const data = await apiGet<{ path: string; content: string; blake3: string; bytes: number }>(
      `/api/monorepo/file?path=${encodeURIComponent(relPath)}`,
    );
    setFileContent(data);
  };

  return (
    <div className="space-y-8">
      {notice && (
        <div role="status" className="px-4 py-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-sm text-emerald-800 dark:text-emerald-200">
          {notice}
        </div>
      )}

      {/* 1. One-Click GitHub Release Factory & App Self-Updater */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                GitHub Release Factory (workflow_dispatch) и Self-Updater
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Текущая установленная версия: <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">{state.appVersion}</span> · Windows x64 + .omnimod + Android ARM64 APK
              </p>
            </div>
          </div>

          <form onSubmit={handleBuildRelease} className="flex flex-wrap items-center gap-2.5">
            <input
              aria-label="Версия нового релиза"
              type="text"
              value={releaseVersion}
              onChange={(e) => setReleaseVersion(e.target.value)}
              className="w-32 px-3 py-2 text-xs font-mono rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
            />
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
              <input
                type="checkbox"
                checked={releasePrerelease}
                onChange={(e) => setReleasePrerelease(e.target.checked)}
              />
              Canary Pre-Release
            </label>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
            >
              <Package className="w-3.5 h-3.5" />
              Собрать релиз по кнопке
            </button>
          </form>

          <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-56 overflow-y-auto">
            {state.releases.map((rel) => (
              <div key={`${rel.version}-${rel.publishedAt}`} className="py-2.5 text-xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {rel.version} · {rel.channel}
                  </span>
                  <span className="font-mono text-slate-500">{rel.publishedAt.slice(0, 10)}</span>
                </div>
                <div className="font-mono text-slate-600 dark:text-slate-400">
                  WIN: {rel.windowsZip.file} ({rel.windowsZip.blake3.slice(0, 10)}…) · APK: {rel.androidApk.file}
                </div>
                <p className="text-slate-500 dark:text-slate-400">{rel.changelog}</p>
              </div>
            ))}
          </div>
        </div>

        {/* OmniGC Hygiene Daemon + Automated Archive */}
        <div className="lg:col-span-6 p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Демон гигиены OmniGC и Автоархив ({state.archives.length})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                CAS BLAKE3 + Zstd, очистка tmp/worktree → recovery/, Process/VRAM Reaper и AI Slop Sweeper
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={handleRunGc}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Очистить сейчас
            </button>
          </div>

          <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-60 overflow-y-auto">
            {state.archives.map((arch) => (
              <div key={arch.id} className="py-2 text-xs flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 font-mono">
                    <Archive className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="font-semibold text-slate-900 dark:text-slate-100">{arch.name}</span>
                    <span className="text-slate-400">·</span>
                    <span className="text-slate-600 dark:text-slate-400">{arch.version}</span>
                  </div>
                  <div className="mt-0.5 text-slate-500 dark:text-slate-400 truncate">{arch.archivePath}</div>
                  <div className="text-slate-500 dark:text-slate-400">{arch.reason}</div>
                </div>
                <span className="font-mono text-slate-400 shrink-0">{arch.blake3.slice(0, 10)}…</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 2. Upstream Donor Sync Matrix (All 8 Domains) */}
      <section className="rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Матрица Open-Source доноров (8 доменов, tools.lock.toml) · Доступно обновлений: {updatesPendingCount}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Подхватывание обновлений оригиналов с Patch-Overlay, Canary Smoke-Test, автоархивацией и Atomic Rollback
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Фильтр по домену доноров"
              value={domainFilter}
              onChange={(e) => setDomainFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
            >
              {domains.map((d) => (
                <option key={d} value={d}>{d === 'Все' ? 'Все 8 доменов' : `Домен ${d}`}</option>
              ))}
            </select>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleUpdateDonor({ updateAll: true })}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Обновить всех доноров ({updatesPendingCount})
            </button>
          </div>
        </div>

        {updateLogs.length > 0 && (
          <div className="px-5 py-3 bg-slate-50 dark:bg-[#0B0F17] border-b border-slate-200 dark:border-slate-800 space-y-1 text-xs font-mono">
            {updateLogs.slice(0, 4).map((l) => (
              <div key={`${l.toolId}-${l.archiveRecord.id}`} className={l.rolledBack ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'}>
                [{l.toolId}] {l.previousVersion} → {l.newVersion}: {l.canaryOutput} (Архив: {l.archiveRecord.archivePath})
              </div>
            ))}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-4 font-medium">Донор · Репозиторий</th>
                <th className="py-2.5 px-4 font-medium">Домен · К</th>
                <th className="py-2.5 px-4 font-medium">Версия (Лок. → Upstr.)</th>
                <th className="py-2.5 px-4 font-medium">Патчи / Что берём</th>
                <th className="py-2.5 px-4 font-medium text-right">Действия</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {visibleDonors.map((d) => (
                <tr key={d.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-2.5 px-4">
                    <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">{d.id}</div>
                    <div className="font-mono text-slate-500">{d.upstreamRepo}</div>
                  </td>
                  <td className="py-2.5 px-4 whitespace-nowrap text-slate-600 dark:text-slate-400">
                    {d.domain} · К{d.contour}
                  </td>
                  <td className="py-2.5 px-4 font-mono tabular-nums whitespace-nowrap">
                    <span className="text-slate-900 dark:text-slate-100">{d.pinnedVersion}</span>
                    <span className="text-slate-400 mx-1">→</span>
                    <span className={d.status === 'update_available' ? 'text-blue-600 dark:text-blue-400 font-semibold' : d.status === 'rolled_back' ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}>
                      {d.upstreamLatest}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400">
                    <div>{d.whatWeTake}</div>
                    {d.customPatches.length > 0 && (
                      <div className="font-mono text-slate-400">Patch-Overlay: {d.customPatches.join(', ')}</div>
                    )}
                  </td>
                  <td className="py-2.5 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busy || d.status === 'up_to_date'}
                        onClick={() => handleUpdateDonor({ toolId: d.id })}
                        className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-blue-600 hover:text-white disabled:opacity-40"
                      >
                        Обновить
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        title="Симулировать сломанный Canary Smoke-Test и проверить Atomic Rollback + архив"
                        onClick={() => handleUpdateDonor({ toolId: d.id, simulateBrokenCanary: true })}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Тест отката
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 3. Live Monorepo Inspector (Rust Crates, Canonical Configs, CI release.yml, Flutter APK, uv Sidecar) */}
      <section className="p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Инспектор файлов монорепозитория (9 Rust крейтов, канонические конфиги, CI, APK, Sidecar)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Прямое чтение реальных файлов проекта с проверкой хеша BLAKE3 ({state.monorepoFiles.length} файлов)
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              aria-label="Выбор файла монорепозитория"
              value={selectedFile}
              onChange={(e) => handleInspectFile(e.target.value)}
              className="px-3 py-1.5 text-xs font-mono rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 max-w-xs"
            >
              {state.monorepoFiles.map((f) => (
                <option key={f} value={f}>{f}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => handleInspectFile(selectedFile)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <FileCode2 className="w-3.5 h-3.5" />
              Открыть файл
            </button>
          </div>
        </div>

        {fileContent && (
          <div className="space-y-1.5">
            <div className="flex flex-wrap justify-between text-xs font-mono text-slate-500">
              <span>{fileContent.path} ({fileContent.bytes} байт)</span>
              <span>BLAKE3: {fileContent.blake3.slice(0, 24)}…</span>
            </div>
            <pre className="p-3.5 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 text-xs font-mono overflow-x-auto max-h-72 text-slate-800 dark:text-slate-200">
              {fileContent.content}
            </pre>
          </div>
        )}
      </section>
    </div>
  );
};
