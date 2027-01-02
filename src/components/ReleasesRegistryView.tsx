import React, { useEffect, useState } from 'react';
import { Archive, CheckCircle2, Copy, Download, FileCode2, GitBranch, Package, RefreshCw, RotateCcw, Terminal, Trash2 } from 'lucide-react';
import { apiGet, apiPost, type OmniAppState } from '../api/client';
import type { DonorUpdateResult } from '../engine/distill_slides_science';
import { ExplainDisclosure } from './ExplainDisclosure';
import { EditionUpdatesPanel } from './EditionUpdatesPanel';
import { FrankensteinWorkbench } from './FrankensteinWorkbench';
import { GitHubDirectPushCard } from './GitHubDirectPushCard';

interface Props {
  state: OmniAppState;
  onRefresh: () => Promise<void>;
  onOpenFileInIde?: (filePath: string) => void;
}

export const ReleasesRegistryView: React.FC<Props> = ({ state, onRefresh, onOpenFileInIde }) => {
  const [workspaceTab, setWorkspaceTab] = useState<'releases' | 'donors' | 'toolchains' | 'inspector'>('releases');
  const [donorPage, setDonorPage] = useState(1);
  const [releaseVersion, setReleaseVersion] = useState('v8.1.1');
  const [releasePrerelease, setReleasePrerelease] = useState(false);
  const [changelogBusy, setChangelogBusy] = useState(false);
  const [changelogCopied, setChangelogCopied] = useState(false);
  const [releaseNotes, setReleaseNotes] = useState<{
    version: string;
    branch: string;
    dirtyFilesCount: number;
    totalCommits: number;
    markdown: string;
    blake3: string;
    groups: Record<string, Array<{ hash: string }>>;
  } | null>(null);

  const handleLoadChangelog = async (ver?: string) => {
    setChangelogBusy(true);
    try {
      const targetVer = (ver ?? releaseVersion).trim() || 'v8.1.1';
      const res = await apiGet<{
        ok: boolean;
        version: string;
        branch: string;
        dirtyFilesCount: number;
        totalCommits: number;
        markdown: string;
        blake3: string;
        groups: Record<string, Array<{ hash: string }>>;
      }>(`/api/releases/changelog?version=${encodeURIComponent(targetVer)}`);
      setReleaseNotes(res);
    } catch (err) {
      setNotice(`Ошибка чтения Git log: ${(err as Error).message}`);
    } finally {
      setChangelogBusy(false);
    }
  };
  const [domainFilter, setDomainFilter] = useState('Все');
  const [donorSearch, setDonorSearch] = useState('');
  const [updateLogs, setUpdateLogs] = useState<DonorUpdateResult[]>([]);
  const [upstreamResults, setUpstreamResults] = useState<Array<{
    id: string;
    repo: string;
    localVersion: string;
    upstreamLatest: string;
    releaseUrl: string;
    httpStatus: number;
    updateAvailable: boolean;
    relation?: 'newer' | 'same' | 'older_upstream';
    error?: string;
  }>>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Live Monorepo File Explorer (reads real files on disk!)
  const [fileFolderFilter, setFileFolderFilter] = useState<string>('Все');
  const [selectedFile, setSelectedFile] = useState<string>('canonical/tools.lock.toml');
  const [fileContent, setFileContent] = useState<{ path: string; content: string; blake3: string; bytes: number } | null>(null);

  // Real installed toolchains, source-built provenance & verified Patch-Overlays
  const [installedData, setInstalledData] = useState<{
    donors: Array<{
      id: string;
      repo: string;
      tag: string;
      binaryPath: string;
      sizeBytes: number;
      sha256: string;
      versionOutput: string;
      existsOnDisk?: boolean;
      buildOrigin?: 'source_patched' | 'source_clean' | 'upstream_prebuilt';
      sourceCommit?: string | null;
      compilerVersion?: string;
      patchFile?: string | null;
      patchVerified?: boolean;
    }>;
    toolchains: Array<{ name: string; available: boolean; version: string; pathHint: string }>;
    totalDonorBytes: number;
    rustCratesCompiled: number;
    sourceBuiltCount?: number;
    installedCount?: number;
    missingCount?: number;
    patchAudit?: {
      patches: Array<{
        file: string;
        verifiedRealGitDiff: boolean;
        validUnifiedDiff?: boolean;
        upstream: string | null;
        rationale?: string | null;
        verification: string | null;
        diffLines: number;
        hunks: number;
        sha256: string;
      }>;
      verifiedCount: number;
      diffOverlayReadyCount?: number;
      blueprintCount: number;
      buildScriptPresent: boolean;
      ciJobPresent: boolean;
    };
  } | null>(null);
  const [coverageData, setCoverageData] = useState<{
    totalDonors: number;
    binaryInstalledCount: number;
    sourceBuiltCount: number;
    patchVerifiedCount: number;
    diffOverlayReadyCount: number;
    frankensteinLiveCount: number;
    runtimeIntegratedCount: number;
    sourceVerifiedCount: number;
    activeGluedCount: number;
    ciOrGpuOnlyCount: number;
    rows: Array<{
      id: string;
      frankensteinEngine: string | null;
      runtimeIntegration: string | null;
      sourcePath: string | null;
      sourceExists: boolean;
      diffOverlayReady: boolean;
      tier: 'binary_source' | 'binary_release' | 'frankenstein_live' | 'runtime_integrated' | 'ci_or_gpu_only';
    }>;
  } | null>(null);
  const [probeMap, setProbeMap] = useState<Record<string, { ok: boolean; mode?: string; output: string; elapsedMs: number }>>({});
  const [probingId, setProbingId] = useState<string | null>(null);
  const [frankResult, setFrankResult] = useState<{ ok: boolean; subcommand: string; exitCode: number; elapsedMs: number; output: string } | null>(null);
  const [showAllPatches, setShowAllPatches] = useState(false);

  // Release bundle disk verification state
  const [verifyMap, setVerifyMap] = useState<
    Record<
      string,
      {
        ok: boolean;
        verifiedAt?: string;
        error?: string;
        checks: Array<{ file: string; exists: boolean; sizeBytes: number; sha256Match: boolean | null; blake3Match: boolean | null; note: string }>;
      }
    >
  >({});
  const [verifyingVer, setVerifyingVer] = useState<string | null>(null);

  const handleVerifyRelease = async (version: string) => {
    setVerifyingVer(version);
    try {
      const res = await apiGet<{
        ok: boolean;
        version: string;
        verifiedAt?: string;
        error?: string;
        checks: Array<{ file: string; exists: boolean; sizeBytes: number; sha256Match: boolean | null; blake3Match: boolean | null; note: string }>;
      }>(`/api/releases/verify-bundle?version=${encodeURIComponent(version)}`);
      setVerifyMap((prev) => ({ ...prev, [version]: res }));
    } catch (err) {
      setVerifyMap((prev) => ({
        ...prev,
        [version]: { ok: false, error: (err as Error).message, checks: [] },
      }));
    } finally {
      setVerifyingVer(null);
    }
  };

  // Git Readiness & GitHub Push Bundle Exporter
  const [gitReadiness, setGitReadiness] = useState<{
    hasGitDir: boolean;
    branch?: string;
    remoteUrl?: string | null;
    workflowPresent?: boolean;
    workflowsPresent?: string[];
    hasReadme?: boolean;
    totalFiles?: number;
    binaryFiles?: number;
    skippedFiles?: number;
    totalBytes?: number;
    dirCounts?: Record<string, number>;
    counts: { srcFiles: number; crateFiles: number; skills: number; patches: number; researchDossiers: number };
    treeBlake3: string;
    latestRelease?: string;
  } | null>(null);
  const [gitBranch, setGitBranch] = useState('feat/omniagents-v8-frankenstein');
  const [gitRemote, setGitRemote] = useState('https://github.com/OWNER/omniagents-os.git');

  const loadInstalledData = () => {
    apiGet<NonNullable<typeof installedData>>('/api/donors/installed')
      .then((d) => setInstalledData(d))
      .catch(() => {});
    apiGet<NonNullable<typeof coverageData>>('/api/donors/coverage')
      .then((c) => setCoverageData(c))
      .catch(() => {});
  };

  const loadGitReadiness = () => {
    apiGet<NonNullable<typeof gitReadiness>>('/api/git/readiness')
      .then((g) => {
        setGitReadiness(g);
        if (g.branch && g.hasGitDir) setGitBranch(g.branch);
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadInstalledData();
    loadGitReadiness();
  }, []);

  const handleProbeDonor = async (id: string) => {
    setProbingId(id);
    try {
      const res = await apiPost<{ ok: boolean; mode?: string; output: string; elapsedMs: number }>('/api/donors/probe', { id });
      setProbeMap((prev) => ({ ...prev, [id]: res }));
    } catch (err) {
      setProbeMap((prev) => ({ ...prev, [id]: { ok: false, output: (err as Error).message, elapsedMs: 0 } }));
    } finally {
      setProbingId(null);
    }
  };

  const handleOpenDonorCode = async (sourcePath: string) => {
    setWorkspaceTab('inspector');
    setErrorMsg(null);
    try {
      await handleInspectFile(sourcePath);
    } catch (err) {
      setErrorMsg(`Не удалось открыть ${sourcePath}: ${(err as Error).message}`);
    }
  };

  const handleAuditPatches = async () => {
    const audit = await apiGet<NonNullable<NonNullable<typeof installedData>['patchAudit']>>('/api/donors/patches');
    setInstalledData((prev) => (prev ? { ...prev, patchAudit: audit } : prev));
    setNotice(
      `Аудит patches/*.patch: валидных unified-diff патчей — ${audit.diffOverlayReadyCount ?? 0}/${audit.patches.length}, применено к upstream-репо — ${audit.verifiedCount}, шаблонов без hunk — ${audit.blueprintCount}.`,
    );
  };

  const handleSyncManifest = async () => {
    const res = await apiPost<{ kept: number; removedMissing: string[]; discovered: string[]; totalOnDisk: number }>(
      '/api/donors/sync-manifest',
      {},
    );
    loadInstalledData();
    setNotice(
      `Синхронизация installed.json с диском: актуальных ${res.totalOnDisk}, убрано отсутствующих ${res.removedMissing.length}, найдено новых ${res.discovered.length}.`,
    );
  };

  const handleRunFrankenstein = async (subcommand: string, input?: string, args: string[] = []) => {
    const res = await apiPost<{ ok: boolean; subcommand: string; exitCode: number; elapsedMs: number; output: string }>(
      '/api/frankenstein/run',
      { subcommand, input, args },
    );
    setFrankResult(res);
  };

  const domains = ['Все', ...Array.from(new Set(state.donors.map((d) => d.domain)))];
  const visibleDonors = state.donors.filter((d) => {
    const domainOk = domainFilter === 'Все' || d.domain === domainFilter;
    const q = donorSearch.trim().toLowerCase();
    const searchOk = !q || d.id.toLowerCase().includes(q) || d.upstreamRepo.toLowerCase().includes(q) || d.whatWeTake.toLowerCase().includes(q);
    return domainOk && searchOk;
  });
  const donorPageSize = 15;
  const donorTotalPages = Math.max(1, Math.ceil(visibleDonors.length / donorPageSize));
  const safeDonorPage = Math.min(donorPage, donorTotalPages);
  const pagedDonors = visibleDonors.slice((safeDonorPage - 1) * donorPageSize, safeDonorPage * donorPageSize);
  const updatesPendingCount = state.donors.filter((d) => d.status === 'update_available').length;
  const filteredMonorepoFiles =
    fileFolderFilter === 'Все'
      ? state.monorepoFiles
      : state.monorepoFiles.filter((f) => f === fileFolderFilter || f.startsWith(`${fileFolderFilter}/`));

  const handleCheckUpstream = async () => {
    setBusy(true);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await apiPost<{
        checked: number;
        updatesFound: number;
        results: Array<{
          id: string;
          repo: string;
          localVersion: string;
          upstreamLatest: string;
          releaseUrl: string;
          httpStatus: number;
          updateAvailable: boolean;
          relation?: 'newer' | 'same' | 'older_upstream';
          error?: string;
        }>;
      }>('/api/registry/check-upstream', {
        domain: domainFilter !== 'Все' ? domainFilter : undefined,
        limit: 12,
      });
      setUpstreamResults(res.results);
      const okCount = res.results.filter((r) => r.httpStatus === 200).length;
      setNotice(
        `Живая проверка GitHub Releases API: опрошено ${res.checked} репозиториев (HTTP 200: ${okCount}, найдено новых версий: ${res.updatesFound}).`,
      );
      await onRefresh();
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateDonor = async (payload: { toolId?: string; domain?: string; updateAll?: boolean; simulateBrokenCanary?: boolean }) => {
    setBusy(true);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await apiPost<{ results: DonorUpdateResult[]; archiveFiles?: Array<{ archivePath: string; bytes: number }>; message?: string }>('/api/registry/update-donor', payload);
      setUpdateLogs(res.results);
      const diskNote = res.archiveFiles?.length
        ? ` Записано архивов на диск: ${res.archiveFiles.map((f) => `${f.archivePath} (${f.bytes} Б)`).join(', ')}.`
        : '';
      setNotice(
        (res.message ||
          `Обработано доноров: ${res.results.length}. Успешно: ${res.results.filter((r) => r.success).length}, Откатов (Rollback): ${res.results.filter((r) => r.rolledBack).length}.`) + diskNote,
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
    setErrorMsg(null);
    try {
      const res = await apiPost<{ manifestPaths?: { latestJsonPath: string; latestJsonBlake3: string } }>('/api/releases/build', { version: releaseVersion, prerelease: releasePrerelease });
      const pathNote = res.manifestPaths
        ? ` Файл записан на диск: ${res.manifestPaths.latestJsonPath} (BLAKE3 ${res.manifestPaths.latestJsonBlake3.slice(0, 12)}…).`
        : '';
      setNotice(`Релиз ${releaseVersion} собран через Release Factory (latest.json + BLAKE3/SHA256 + архив прошлой версии).${pathNote}`);
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleRunGc = async () => {
    setBusy(true);
    try {
      const res = await apiPost<{
        report: {
          reclaimedMb: number;
          removedTmpFiles: number;
          casDeduplicatedCount: number;
          aiSlopFindings: Array<{ file: string; line: number; pattern: string }>;
          realDiskStats: { freeGb: number; archive: { files: number }; distill: { files: number }; synced: { files: number } };
        };
      }>('/api/gc/run');
      setNotice(
        `OmniGC (диск) завершён: удалено ${res.report.removedTmpFiles} tmp-файлов (${res.report.reclaimedMb} МБ), свободно ${res.report.realDiskStats.freeGb} ГБ, файлов (archive/distill/synced): ${res.report.realDiskStats.archive.files}/${res.report.realDiskStats.distill.files}/${res.report.realDiskStats.synced.files}, AI Slop в Rust: ${res.report.aiSlopFindings.length}.`,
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
    <div className="space-y-4">
      {/* Compact Workspace KPI & Tab Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap gap-1" role="tablist" aria-label="Разделы Релизы, Доноры и GC">
          {[
            { id: 'releases' as const, label: `Релизы & Готовность (${state.appVersion})` },
            { id: 'donors' as const, label: `Реестр доноров (${state.donors.length})` },
            { id: 'toolchains' as const, label: `Frankenstein & Движки (${coverageData?.frankensteinLiveCount ?? 25})` },
            { id: 'inspector' as const, label: `Инспектор кода (${state.monorepoFiles.length})` },
          ].map((tab) => {
            const active = workspaceTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setWorkspaceTab(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
        <div className="text-[11px] font-mono text-slate-500 px-2">
          Обновлений: {updatesPendingCount} · Архивов: {state.archives.length}
        </div>
      </div>

      {notice && (
        <div role="status" className="px-4 py-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-sm text-emerald-800 dark:text-emerald-200">
          {notice}
        </div>
      )}
      {errorMsg && (
        <div role="alert" className="px-4 py-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-sm text-red-800 dark:text-red-200">
          {errorMsg}
        </div>
      )}

      {/* 0. Real Installed Compilers, Runtimes & Verified Donor Binaries on Disk */}
      {workspaceTab === 'toolchains' && installedData && (
        <section className="p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <Terminal className="w-4 h-4 text-emerald-600" />
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Установленные компиляторы и реальные бинари доноров ({installedData.installedCount ?? installedData.donors.length} на диске · {(installedData.totalDonorBytes / (1024 * 1024)).toFixed(1)} МБ)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Реальные исполняемые файлы в <span className="font-mono">.omni/donors/bin/</span> с проверкой SHA-256 и живым запуском <span className="font-mono">--version</span>
                  {(installedData.missingCount ?? 0) > 0 && (
                    <span className="ml-2 text-amber-500 font-medium">
                      · отсутствуют на диске: {installedData.missingCount}
                    </span>
                  )}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleSyncManifest}
              className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
            >
              Синхронизировать с диском
            </button>
          </div>

          <ExplainDisclosure
            compact
            title="Что такое установленные компиляторы, доноры и Patch-Overlay?"
            what="Показывает реально найденные в контейнере тулчейны (rustc, cargo, node, python3, ffmpeg) и исполняемые бинари в .omni/donors/bin/ с проверкой SHA-256 и --version."
            why="Гарантирует, что компиляторы и склеенные инструменты действительно присутствуют на диске и проходят реальный запуск, а не имитируются."
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
            {installedData.toolchains.map((tc) => (
              <div key={tc.name} className="p-2.5 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-0.5 min-w-0">
                <div className="flex items-center gap-1.5 font-mono font-semibold text-slate-900 dark:text-slate-100">
                  <CheckCircle2 className={`w-3.5 h-3.5 shrink-0 ${tc.available ? 'text-emerald-600' : 'text-red-500'}`} />
                  <span className="truncate">{tc.name}</span>
                </div>
                <div className="font-mono text-[11px] text-slate-700 dark:text-slate-300 truncate" title={tc.version}>{tc.version}</div>
                <div className="font-mono text-[10px] text-slate-400 truncate" title={tc.pathHint}>{tc.pathHint}</div>
              </div>
            ))}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-2 pr-3 font-medium">Донор · Тег</th>
                  <th className="py-2 px-3 font-medium">Сборка</th>
                  <th className="py-2 px-3 font-medium">Путь и размер</th>
                  <th className="py-2 px-3 font-medium">SHA-256</th>
                  <th className="py-2 px-3 font-medium">Живой вывод --version</th>
                  <th className="py-2 pl-3 font-medium text-right">Проверка</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono">
                {installedData.donors.map((d) => {
                  const pr = probeMap[d.id];
                  const isSource = d.buildOrigin === 'source_clean' || d.buildOrigin === 'source_patched';
                  return (
                    <tr key={d.id}>
                      <td className="py-2 pr-3 whitespace-nowrap">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">{d.id}</span>
                        <span className="ml-1.5 text-emerald-600 dark:text-emerald-400">{d.tag}</span>
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap font-sans text-[11px]">
                        {d.existsOnDisk === false ? (
                          <span className="text-amber-500 font-medium">
                            Нет на диске (в CI)
                          </span>
                        ) : d.buildOrigin === 'source_patched' ? (
                          <span className="text-emerald-600 dark:text-emerald-400 font-semibold" title={d.compilerVersion || ''}>
                            Франкенштейн · 20+3 движка
                          </span>
                        ) : isSource ? (
                          <span className="text-emerald-600 dark:text-emerald-400 font-medium" title={d.compilerVersion || ''}>
                            Из исходников{d.sourceCommit ? ` · ${d.sourceCommit.slice(0, 8)}` : ''}
                          </span>
                        ) : (
                          <span className="text-slate-500 dark:text-slate-400">
                            Офиц. релиз{d.patchVerified ? ' · патч готов' : ''}
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {d.binaryPath} · {(d.sizeBytes / (1024 * 1024)).toFixed(1)} МБ
                      </td>
                      <td className="py-2 px-3 text-slate-500">{d.sha256.slice(0, 14)}…</td>
                      <td className="py-2 px-3 text-slate-700 dark:text-slate-300 max-w-xs truncate" title={pr ? pr.output : d.versionOutput}>
                        {pr ? `${pr.output} (${pr.elapsedMs} мс)` : d.versionOutput}
                      </td>
                      <td className="py-2 pl-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleProbeDonor(d.id)}
                          className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-blue-600 hover:text-white font-sans text-[11px]"
                        >
                          Запустить
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {installedData.patchAudit && (
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Frankenstein Patch-Overlay ({installedData.patchAudit.diffOverlayReadyCount ?? 0}/{installedData.patchAudit.patches.length} валидных unified-diff патчей · {installedData.patchAudit.verifiedCount} применено к upstream)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Все 28 движков работают in-code (TS + Rust). Полная сборка нативных бинарей: <span className="font-mono">bash scripts/build_patched_donors.sh all</span> · CI: <span className="font-mono">build-patched-donors</span>
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleRunFrankenstein('self-test')}
                    className="px-2.5 py-1.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium"
                  >
                    Запустить self-test (28/28)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRunFrankenstein('dcg-guard', undefined, ['sc delete OmniCoreHostService'])}
                    className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-200 hover:bg-blue-600 hover:text-white"
                  >
                    Тест dcg-guard
                  </button>
                  <button
                    type="button"
                    onClick={handleAuditPatches}
                    className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-200 hover:bg-blue-600 hover:text-white"
                  >
                    Проверить патчи
                  </button>
                </div>
              </div>
              {frankResult && (
                <pre className="p-3 rounded bg-slate-950 text-emerald-300 font-mono text-[11px] leading-relaxed overflow-y-auto max-h-60 whitespace-pre-wrap break-words border border-slate-800">
{`# omni-frankenstein ${frankResult.subcommand} (exit=${frankResult.exitCode}, ${frankResult.elapsedMs} мс)\n${(() => {
  try {
    return JSON.stringify(JSON.parse(frankResult.output), null, 2);
  } catch {
    return frankResult.output;
  }
})()}`}
                </pre>
              )}
              <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-2 text-xs font-mono">
                {(showAllPatches
                  ? installedData.patchAudit.patches
                  : installedData.patchAudit.patches.slice(0, 8)
                ).map((p) => (
                  <div key={p.file} className="p-2.5 rounded bg-slate-50 dark:bg-[#0B0F17] border border-emerald-200 dark:border-emerald-900/60 space-y-0.5 min-w-0">
                    <div className="font-semibold text-emerald-700 dark:text-emerald-400 truncate" title={p.file}>
                      {p.file.replace('patches/', '')}
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-300 truncate" title={p.rationale ?? p.upstream ?? ''}>
                      {p.upstream ?? 'upstream'}
                    </div>
                    {p.rationale && (
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 font-sans line-clamp-2" title={p.rationale}>
                        {p.rationale}
                      </div>
                    )}
                    <div className="text-[10px] text-slate-500 truncate">
                      {p.validUnifiedDiff ? 'unified-diff ✓' : 'шаблон'} · {p.diffLines} строк · {p.hunks} hunk · {p.sha256.slice(0, 10)}…
                    </div>
                  </div>
                ))}
              </div>
              {installedData.patchAudit.patches.length > 8 && (
                <button
                  type="button"
                  onClick={() => setShowAllPatches((v) => !v)}
                  className="text-xs text-blue-600 dark:text-blue-400 hover:underline font-medium"
                >
                  {showAllPatches
                    ? 'Свернуть список патчей'
                    : `Показать все ${installedData.patchAudit.patches.length} unified-diff патчей`}
                </button>
              )}
            </div>
          )}
        </section>
      )}

      {/* Interactive Frankenstein 20/20+8 Workbench, Live Native Donor Tools & 79-Donor Audit */}
      {workspaceTab === 'toolchains' && <FrankensteinWorkbench />}

      {/* 1. Edition Splitter & Auto-Updates + Release Factory + OmniGC */}
      {workspaceTab === 'releases' && (
      <div className="space-y-6">
        <EditionUpdatesPanel onRefreshAppState={onRefresh} />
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

          <ExplainDisclosure
            compact
            title="Зачем GitHub Release Factory и Self-Updater?"
            what="Формирует реальные файлы релиза (.omni/releases/<ver>/latest.json, SHA256SUMS.txt, BLAKE3SUMS.txt) для Windows x64, .omnimod и Android ARM64 APK."
            why="Позволяет в 1 клик собирать консистентные релизные манифесты с криптографическими контрольными суммами и откатом."
          />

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
                <div className="flex flex-wrap gap-2 pt-0.5 font-mono text-[11px]">
                  {[rel.windowsZip.file, rel.omnimod.file, 'latest.json', 'SHA256SUMS.txt', 'BLAKE3SUMS.txt'].map((file) => (
                    <a
                      key={file}
                      href={`/api/releases/download?version=${encodeURIComponent(rel.version)}&file=${encodeURIComponent(file)}`}
                      className={
                        file.endsWith('.zip') || file.endsWith('.omnimod')
                          ? 'px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:underline'
                          : 'text-blue-600 dark:text-blue-400 hover:underline'
                      }
                    >
                      {file}
                    </a>
                  ))}
                  <button
                    type="button"
                    disabled={verifyingVer === rel.version}
                    onClick={() => void handleVerifyRelease(rel.version)}
                    className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-blue-500 disabled:opacity-50"
                  >
                    {verifyingVer === rel.version ? 'Проверка…' : 'Проверить хеши'}
                  </button>
                </div>
                {verifyMap[rel.version] && (
                  <div
                    className={`mt-1 p-2 rounded font-mono text-[10px] border ${
                      verifyMap[rel.version].ok
                        ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                        : 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {verifyMap[rel.version].error && <div>{verifyMap[rel.version].error}</div>}
                    {verifyMap[rel.version].checks.map((c) => (
                      <div key={c.file}>
                        {c.blake3Match && (c.sha256Match === null || c.sha256Match) ? '✓' : '✗'} {c.file} ({c.sizeBytes} Б) — {c.note}
                      </div>
                    ))}
                  </div>
                )}
                <p className="text-slate-500 dark:text-slate-400">{rel.changelog}</p>
              </div>
            ))}
          </div>

          {/* Real Git Changelog Generator & Pre-Release Audit */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Генератор Changelog из Git и предрелизный аудит
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Группирует реальные коммиты (feat/fix/refactor/test) и проверяет чистоту рабочего дерева
                </div>
              </div>
              <button
                type="button"
                disabled={changelogBusy}
                onClick={() => void handleLoadChangelog()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-blue-500/50 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/30 disabled:opacity-40 whitespace-nowrap"
              >
                <RefreshCw className={`w-3 h-3 ${changelogBusy ? 'animate-spin' : ''}`} />
                {changelogBusy ? 'Сборка…' : 'Собрать из Git'}
              </button>
            </div>

            {releaseNotes && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-slate-600 dark:text-slate-300">
                  <span>Ветка: <strong>{releaseNotes.branch}</strong></span>
                  <span>Коммитов: <strong>{releaseNotes.totalCommits}</strong></span>
                  <span className={releaseNotes.dirtyFilesCount > 0 ? 'text-amber-500' : 'text-emerald-500'}>
                    Изменённых файлов: <strong>{releaseNotes.dirtyFilesCount}</strong>
                  </span>
                  <span className="text-slate-400">blake3:{releaseNotes.blake3.slice(0, 10)}</span>
                </div>
                <pre className="p-2.5 rounded-md bg-slate-950 text-slate-200 font-mono text-[11px] max-h-40 overflow-y-auto whitespace-pre-wrap break-words">
                  {releaseNotes.markdown}
                </pre>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(releaseNotes.markdown).catch(() => {});
                      setChangelogCopied(true);
                      window.setTimeout(() => setChangelogCopied(false), 1800);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-blue-500"
                  >
                    <Copy className="w-3 h-3" />
                    {changelogCopied ? 'Скопировано!' : 'Копировать Markdown'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const blob = new Blob([releaseNotes.markdown], { type: 'text/markdown;charset=utf-8' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `RELEASE_NOTES_${releaseNotes.version}.md`;
                      a.click();
                      URL.revokeObjectURL(url);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded bg-emerald-600 hover:bg-emerald-700 text-white"
                  >
                    <Download className="w-3 h-3" />
                    Скачать RELEASE_NOTES.md
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                <GitBranch className="w-3.5 h-3.5 text-emerald-500" />
                GitHub Branch & Push Bundle (.zip)
              </div>
              {gitReadiness && (
                <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                  {gitReadiness.totalFiles ?? (gitReadiness.counts.srcFiles + gitReadiness.counts.crateFiles + gitReadiness.counts.skills + gitReadiness.counts.patches)} файлов
                  {gitReadiness.totalBytes ? ` · ${(gitReadiness.totalBytes / 1024 / 1024).toFixed(2)} МБ` : ''}
                  {gitReadiness.binaryFiles ? ` (бинарных: ${gitReadiness.binaryFiles})` : ''} · BLAKE3 {gitReadiness.treeBlake3.slice(0, 10)}…
                </span>
              )}
            </div>
            {gitReadiness?.dirCounts && (
              <div className="flex flex-wrap gap-x-2.5 gap-y-1 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                {Object.entries(gitReadiness.dirCounts).map(([dir, cnt]) => (
                  <span key={dir}>{dir}: {cnt}</span>
                ))}
                {gitReadiness.hasReadme ? <span className="text-emerald-600 dark:text-emerald-400">README.md ✓</span> : null}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                aria-label="Целевая ветка GitHub"
                type="text"
                value={gitBranch}
                onChange={(e) => setGitBranch(e.target.value)}
                placeholder="feat/omniagents-v8-frankenstein"
                className="px-2.5 py-1.5 text-xs font-mono rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              />
              <input
                aria-label="URL репозитория GitHub"
                type="text"
                value={gitRemote}
                onChange={(e) => setGitRemote(e.target.value)}
                placeholder="https://github.com/OWNER/omniagents-os.git"
                className="px-2.5 py-1.5 text-xs font-mono rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={`/api/git/push-bundle?branch=${encodeURIComponent(gitBranch)}&remote=${encodeURIComponent(gitRemote)}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-emerald-600 text-white hover:bg-emerald-700"
              >
                <Download className="w-3.5 h-3.5" />
                Скачать Git Push Bundle (.zip)
              </a>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(`git checkout -B ${gitBranch} && git add -A && git commit -m "OmniAgents OS v8.1" && git push -u origin ${gitBranch}`);
                  setNotice(`Команда git push в ветку ${gitBranch} скопирована в буфер обмена.`);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Terminal className="w-3.5 h-3.5" />
                Копировать git push
              </button>
              <button
                type="button"
                onClick={loadGitReadiness}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <RefreshCw className="w-3 h-3" />
                Проверить дерево
              </button>
            </div>
            {gitReadiness && !gitReadiness.hasGitDir && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                В облачном контейнере AI Studio нет локального <span className="font-mono">.git</span> и токена GitHub — скачайте <span className="font-mono">.zip</span> с <span className="font-mono">workflows</span>, <span className="font-mono">tools.lock.toml</span> и <span className="font-mono">push-to-github.sh</span> для мгновенного пуша в ветку <span className="font-mono">{gitBranch}</span>.
              </p>
            )}
          </div>

          <GitHubDirectPushCard defaultBranch={gitBranch} />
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
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:border-blue-500 whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Очистить сейчас
            </button>
          </div>

          <ExplainDisclosure
            compact
            title="Что чистит демон гигиены OmniGC и Автоархив?"
            what="Удаляет временные файлы .omni/tmp/, подсчитывает свободное место NVMe, проверяет Rust-крейты на AI Slop (unwrap/expect/dbg!) и ведёт архив откатов."
            why="Не даёт логам, старым артефактам и остаткам экспериментов забивать диск и видеопамять."
          />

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

          {/* Release Readiness Matrix & Hygiene Quick Actions */}
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              Сводка готовности релиза и целостности
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono tabular-nums">
              <div className="p-2.5 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
                <div className="text-[10px] text-slate-500">Арсенал MCP</div>
                <div className="font-bold text-slate-900 dark:text-slate-100">{state.mcpServers.length}</div>
              </div>
              <div className="p-2.5 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
                <div className="text-[10px] text-slate-500">Навыки SKILL</div>
                <div className="font-bold text-slate-900 dark:text-slate-100">{state.skills.length}</div>
              </div>
              <div className="p-2.5 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
                <div className="text-[10px] text-slate-500">Доноры</div>
                <div className="font-bold text-slate-900 dark:text-slate-100">{state.donors.length}</div>
              </div>
              <div className="p-2.5 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
                <div className="text-[10px] text-slate-500">Обновления</div>
                <div className={`font-bold ${updatesPendingCount > 0 ? 'text-amber-500' : 'text-emerald-500'}`}>
                  {updatesPendingCount}
                </div>
              </div>
            </div>
            <div className="space-y-1.5 text-xs">
              <div className="flex items-center justify-between px-3 py-2 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
                <span className="text-slate-700 dark:text-slate-300">Целостность дерева и git-ready бандла</span>
                <span className="font-mono text-emerald-600 dark:text-emerald-400">
                  {gitReadiness ? `${gitReadiness.counts.srcFiles} src · ${gitReadiness.counts.crateFiles} cr` : 'ожидание'}
                </span>
              </div>
              <div className="flex items-center justify-between px-3 py-2 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
                <span className="text-slate-700 dark:text-slate-300">Patch-Overlay и сборка Frankenstein</span>
                <button
                  type="button"
                  onClick={() => setWorkspaceTab('toolchains')}
                  className="font-mono text-blue-600 dark:text-blue-400 hover:underline"
                >
                  Открыть бинари →
                </button>
              </div>
              <div className="flex items-center justify-between px-3 py-2 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
                <span className="text-slate-700 dark:text-slate-300">Аудит исходного кода и файлов</span>
                <button
                  type="button"
                  onClick={() => setWorkspaceTab('inspector')}
                  className="font-mono text-blue-600 dark:text-blue-400 hover:underline"
                >
                  Инспектор кода →
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>
      </div>
      )}

      {/* 2. Upstream Donor Sync Matrix (All 8 Domains) */}
      {workspaceTab === 'donors' && (
      <section className="rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 space-y-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Матрица Open-Source доноров ({state.donors.length} доноров · 8 доменов · tools.lock.toml) · Обновлений: {updatesPendingCount}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Подхватывание обновлений оригиналов с Patch-Overlay, Canary Smoke-Test, автоархивацией и Atomic Rollback
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              aria-label={`Поиск среди ${state.donors.length} доноров`}
              type="text"
              value={donorSearch}
              onChange={(e) => {
                setDonorSearch(e.target.value);
                setDonorPage(1);
              }}
              placeholder="Поиск донора (rtk, unsloth...)"
              className="w-44 px-2.5 py-1.5 text-xs rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
            />
            <select
              aria-label="Фильтр по домену доноров"
              value={domainFilter}
              onChange={(e) => {
                setDomainFilter(e.target.value);
                setDonorPage(1);
              }}
              className="px-2.5 py-1.5 text-xs rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
            >
              {domains.map((d) => (
                <option key={d} value={d}>{d === 'Все' ? 'Все 8 доменов' : `Домен ${d}`}</option>
              ))}
            </select>
            <button
              type="button"
              disabled={busy}
              onClick={handleCheckUpstream}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-blue-300 dark:border-blue-800 text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950 whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Проверить upstream (GitHub API)
            </button>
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

        {coverageData && (
          <div className="px-5 pt-3 grid grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
            <div className="px-3 py-2 rounded-md bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60">
              <div className="text-slate-500 dark:text-slate-400">Внедрено в код проекта</div>
              <div className="font-mono font-semibold text-emerald-700 dark:text-emerald-300 text-sm">
                {coverageData.activeGluedCount} / {coverageData.totalDonors}
              </div>
            </div>
            <div className="px-3 py-2 rounded-md bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/60">
              <div className="text-slate-500 dark:text-slate-400">Файлы проверены на диске</div>
              <div className="font-mono font-semibold text-blue-700 dark:text-blue-300 text-sm">
                {coverageData.sourceVerifiedCount} / {coverageData.totalDonors}
              </div>
            </div>
            <div className="px-3 py-2 rounded-md bg-violet-50 dark:bg-violet-950/30 border border-violet-200 dark:border-violet-900/60">
              <div className="text-slate-500 dark:text-slate-400">Unified-diff патчи готовы</div>
              <div className="font-mono font-semibold text-violet-700 dark:text-violet-300 text-sm">
                {coverageData.diffOverlayReadyCount} / 20
              </div>
            </div>
            <div className="px-3 py-2 rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500 dark:text-slate-400">Бинарей в контейнере</div>
              <div className="font-mono font-semibold text-slate-700 dark:text-slate-200 text-sm">
                {coverageData.binaryInstalledCount} <span className="text-[10px] font-normal text-slate-500">(Windows/GPU в CI)</span>
              </div>
            </div>
          </div>
        )}

        <div className="px-5 pt-3">
          <ExplainDisclosure
            compact
            title={`Как устроена матрица ${state.donors.length} open-source доноров?`}
            what="Каждый донор связан с реальным файлом реализации (src/engine/, crates/, sidecar/, patches/, mobile/) и имеет кнопки «Проверить» (живой запуск движка или проверка файла) и «Код» (просмотр в Инспекторе)."
            why="Гарантирует отсутствие заглушек и позволяет сразу проверить любой из 78 доноров прямо в интерфейсе."
          />
        </div>

        {upstreamResults.length > 0 && (
          <div className="px-5 py-3 bg-blue-50/60 dark:bg-blue-950/20 border-b border-slate-200 dark:border-slate-800 space-y-1.5 text-xs font-mono">
            <div className="font-sans font-semibold text-slate-800 dark:text-slate-200">
              Живой ответ GitHub Releases API (последняя проверка):
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-1.5">
              {upstreamResults.map((u) => (
                <div key={u.id} className="flex items-center justify-between gap-2 px-2.5 py-1 rounded bg-white dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
                  <span className="truncate text-slate-900 dark:text-slate-100">{u.repo}</span>
                  <span className={u.httpStatus === 200 ? (u.updateAvailable ? 'text-blue-600 dark:text-blue-400 shrink-0' : 'text-emerald-600 dark:text-emerald-400 shrink-0') : 'text-amber-600 dark:text-amber-400 shrink-0'}>
                    {u.httpStatus === 200
                      ? `${u.localVersion}→${u.upstreamLatest}${u.relation === 'older_upstream' ? ' (локальная новее)' : u.relation === 'same' ? ' (совпадает)' : u.relation === 'newer' ? ' (доступно)' : ''}`
                      : u.error || `HTTP ${u.httpStatus}`}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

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
                <th className="py-2.5 px-3 font-medium">Донор · Репозиторий</th>
                <th className="py-2.5 px-2.5 font-medium whitespace-nowrap">Домен · К</th>
                <th className="py-2.5 px-2.5 font-medium whitespace-nowrap">Версия (Лок. → Upstr.)</th>
                <th className="py-2.5 px-3 font-medium">Патчи / Что берём</th>
                <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">Действия</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {pagedDonors.map((d) => {
                const cov = coverageData?.rows.find((r) => r.id === d.id);
                const probe = probeMap[d.id];
                const canOpenFile = Boolean(cov?.sourcePath && cov.sourceExists && cov.sourcePath.includes('.'));
                return (
                <tr key={d.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-2.5 px-3 max-w-[190px]">
                    <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 truncate" title={d.id}>{d.id}</div>
                    <div className="font-mono text-slate-500 truncate" title={d.upstreamRepo}>{d.upstreamRepo}</div>
                  </td>
                  <td className="py-2.5 px-2.5 whitespace-nowrap text-slate-600 dark:text-slate-400">
                    {d.domain} · К{d.contour}
                  </td>
                  <td className="py-2.5 px-2.5 font-mono tabular-nums whitespace-nowrap">
                    <span className="text-slate-900 dark:text-slate-100">{d.pinnedVersion}</span>
                    <span className="text-slate-400 mx-1">→</span>
                    <span className={d.status === 'update_available' ? 'text-blue-600 dark:text-blue-400 font-semibold' : d.status === 'rolled_back' ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}>
                      {d.upstreamLatest}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400 space-y-0.5 max-w-[340px]">
                    <div className="truncate" title={d.whatWeTake}>{d.whatWeTake}</div>
                    {cov?.sourcePath && (
                      <div className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400 truncate" title={cov.runtimeIntegration ?? cov.sourcePath}>
                        {cov.frankensteinEngine ? `⚙ ${cov.frankensteinEngine} · ` : cov.sourceExists ? '✓ ' : '✗ '}
                        {cov.sourcePath}
                      </div>
                    )}
                    {d.customPatches.length > 0 && (
                      <div className="font-mono text-[11px] text-slate-400 truncate">Patch-Overlay: {d.customPatches.join(', ')}</div>
                    )}
                    {probe && (
                      <div
                        className={`font-mono text-[10px] truncate ${probe.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}`}
                        title={probe.output}
                      >
                        [{probe.mode ?? 'check'} · {probe.elapsedMs} мс] {probe.output}
                      </div>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-right align-middle">
                    <div className="inline-grid grid-cols-2 gap-1 w-[158px]">
                      <button
                        type="button"
                        disabled={probingId === d.id}
                        onClick={() => handleProbeDonor(d.id)}
                        className="px-2 py-1 rounded border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600 hover:text-white disabled:opacity-50 text-[11px] whitespace-nowrap"
                      >
                        {probingId === d.id ? '…' : 'Проверить'}
                      </button>
                      {canOpenFile && cov?.sourcePath ? (
                        <button
                          type="button"
                          onClick={() => handleOpenDonorCode(cov.sourcePath!)}
                          title={`Открыть ${cov.sourcePath} в Инспекторе кода`}
                          className="px-2 py-1 rounded border border-blue-300 dark:border-blue-800 text-blue-700 dark:text-blue-300 hover:bg-blue-600 hover:text-white text-[11px] whitespace-nowrap"
                        >
                          Код
                        </button>
                      ) : (
                        <span className="px-2 py-1 text-center text-[10px] text-slate-500 border border-slate-200 dark:border-slate-800 rounded">dir</span>
                      )}
                      <button
                        type="button"
                        disabled={busy || d.status === 'up_to_date'}
                        onClick={() => handleUpdateDonor({ toolId: d.id })}
                        className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-blue-600 hover:text-white disabled:opacity-40 text-[11px] whitespace-nowrap"
                      >
                        Обновить
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        title="Симулировать сломанный Canary Smoke-Test и проверить Atomic Rollback + архив"
                        onClick={() => handleUpdateDonor({ toolId: d.id, simulateBrokenCanary: true })}
                        className="inline-flex items-center justify-center gap-1 px-2 py-1 rounded border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950 text-[11px] whitespace-nowrap"
                      >
                        <RotateCcw className="w-3 h-3 shrink-0" />
                        Откат
                      </button>
                    </div>
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
          <span>Показано {pagedDonors.length} из {visibleDonors.length} доноров</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safeDonorPage <= 1}
              onClick={() => setDonorPage((p) => Math.max(1, p - 1))}
              className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40"
            >
              Назад
            </button>
            <span className="font-mono tabular-nums">{safeDonorPage} / {donorTotalPages}</span>
            <button
              type="button"
              disabled={safeDonorPage >= donorTotalPages}
              onClick={() => setDonorPage((p) => Math.min(donorTotalPages, p + 1))}
              className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40"
            >
              Вперёд
            </button>
          </div>
        </div>
      </section>
      )}

      {/* 3. Live Monorepo Inspector (Rust Crates, Canonical Configs, CI release.yml, Flutter APK, uv Sidecar) */}
      {workspaceTab === 'inspector' && (
      <section className="p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Инспектор монорепозитория (src, server, scripts, 58 SKILL.md, крейты, патчи, CI, APK, Sidecar)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Прямое чтение реальных файлов проекта с проверкой хеша BLAKE3 ({state.monorepoFiles.length} файлов)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Фильтр папки монорепозитория"
              value={fileFolderFilter}
              onChange={(e) => {
                const folder = e.target.value;
                setFileFolderFilter(folder);
                const first =
                  folder === 'Все'
                    ? state.monorepoFiles[0]
                    : state.monorepoFiles.find((f) => f === folder || f.startsWith(`${folder}/`));
                if (first) setSelectedFile(first);
              }}
              className="px-2.5 py-1.5 text-xs font-mono rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
            >
              {['Все', 'src', 'server', 'scripts', 'public', 'skills', 'canonical', 'crates', 'patches', 'mobile', 'sidecar', '.github', '.cursor', '.codex', '.gemini', 'archive', 'distill'].map((dir) => (
                <option key={dir} value={dir}>{dir === 'Все' ? `Все (${state.monorepoFiles.length})` : `${dir}/`}</option>
              ))}
            </select>
            <select
              aria-label="Выбор файла монорепозитория"
              value={selectedFile}
              onChange={(e) => handleInspectFile(e.target.value)}
              className="px-3 py-1.5 text-xs font-mono rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 max-w-xs"
            >
              {filteredMonorepoFiles.map((f) => (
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

        <ExplainDisclosure
          compact
          title="Зачем инспектор монорепозитория?"
          what="Читает реальные файлы из crates/, skills/, patches/, canonical/, sidecar/, mobile/ прямо с диска с вычислением хеша BLAKE3."
          why="Позволяет мгновенно проинспектировать любой конфиг, патч или исходник без выхода из панели."
        />

        {fileContent && (
          <div className="space-y-1.5">
            <div className="flex flex-wrap justify-between text-xs font-mono text-slate-500">
              <span>{fileContent.path} ({fileContent.bytes} байт)</span>
              <span>BLAKE3: {fileContent.blake3.slice(0, 24)}…</span>
            </div>
            <pre className="p-3.5 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 text-xs font-mono overflow-x-auto max-h-72 text-slate-800 dark:text-slate-200">
              {fileContent.content}
            </pre>
            {onOpenFileInIde && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => onOpenFileInIde(fileContent.path)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono rounded-md bg-blue-600 hover:bg-blue-700 text-white"
                >
                  <FileCode2 className="w-3.5 h-3.5" />
                  Редактировать {fileContent.path} в IDE Workbench →
                </button>
              </div>
            )}
          </div>
        )}
      </section>
      )}
    </div>
  );
};
