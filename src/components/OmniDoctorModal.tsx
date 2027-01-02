import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  HardDrive,
  Layers,
  Network,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { apiGet, apiPost } from '../api/client';
import type {
  DoctorCheck,
  DoctorSuiteId,
  DoctorSuiteResult,
  OmniDoctorRepairResult,
  OmniDoctorReport,
} from '../engine/omni_doctor';

interface OmniDoctorModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeEdition?: 'windows_full' | 'mobile_companion';
  onNavigateToTab?: (tabId: string) => void;
}

const SUITE_ICONS: Record<DoctorSuiteId, React.ComponentType<{ className?: string }>> = {
  runtime: Cpu,
  toolchains: Layers,
  emulators: Smartphone,
  network: Network,
  security: ShieldCheck,
  donor_catalog: HardDrive,
  releases: Zap,
  headroom: Activity,
};

export const OmniDoctorModal: React.FC<OmniDoctorModalProps> = ({
  isOpen,
  onClose,
  activeEdition = 'windows_full',
  onNavigateToTab,
}) => {
  const [report, setReport] = useState<OmniDoctorReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [repairing, setRepairing] = useState(false);
  const [repairResult, setRepairResult] = useState<OmniDoctorRepairResult | null>(null);
  const [selectedSuite, setSelectedSuite] = useState<string>('all');
  const [downloadingBackup, setDownloadingBackup] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchDiagnostics = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiGet<{ ok: boolean; report: OmniDoctorReport }>('/api/doctor/run');
      if (res.ok && res.report) {
        setReport(res.report);
      }
    } catch (err) {
      setError(`Не удалось получить данные диагностики: ${(err as Error).message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleAutoRepair = async () => {
    setRepairing(true);
    setError(null);
    try {
      const res = await apiPost<{ ok: boolean; repair: OmniDoctorRepairResult }>('/api/doctor/repair', {});
      if (res.ok && res.repair) {
        setRepairResult(res.repair);
        await fetchDiagnostics();
      }
    } catch (err) {
      setError(`Ошибка выполнения авто-починки: ${(err as Error).message}`);
    } finally {
      setRepairing(false);
    }
  };

  const handleExportBackup = async () => {
    setDownloadingBackup(true);
    setError(null);
    try {
      const res = await fetch('/api/system/export-backup');
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const blob = await res.blob();
      const blake3 = res.headers.get('X-Omni-Blake3') || '';
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `omniagents-backup-${activeEdition}-${new Date().toISOString().slice(0, 10)}.omnipack`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setError(`Ошибка скачивания резервной копии: ${(err as Error).message}`);
    } finally {
      setDownloadingBackup(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchDiagnostics();
      setRepairResult(null);
    }
  }, [isOpen]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const filteredSuites = report?.suites.filter((s) => {
    if (selectedSuite === 'all') return true;
    if (selectedSuite === 'issues') return s.status !== 'ok';
    return s.suiteId === selectedSuite;
  }) ?? [];

  const healthColor =
    !report || report.healthScore >= 85
      ? 'text-emerald-400 border-emerald-500/40 bg-emerald-950/20'
      : report.healthScore >= 60
        ? 'text-amber-400 border-amber-500/40 bg-amber-950/20'
        : 'text-rose-400 border-rose-500/40 bg-rose-950/20';

  const healthBadge =
    !report || report.healthScore >= 85 ? (
      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
        <CheckCircle2 className="w-3.5 h-3.5" /> 100% ГОТОВНОСТЬ СИСТЕМЫ
      </span>
    ) : report.healthScore >= 60 ? (
      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/30">
        <AlertTriangle className="w-3.5 h-3.5" /> ТРЕБУЕТСЯ ВНИМАНИЕ ({report.warningCount})
      </span>
    ) : (
      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-rose-500/10 text-rose-400 border border-rose-500/30">
        <AlertCircle className="w-3.5 h-3.5" /> КРИТИЧЕСКИЙ СБОЙ ({report.failureCount})
      </span>
    );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
      <div
        className="relative w-full max-w-5xl max-h-[92vh] flex flex-col bg-[#0B0F17] text-slate-100 rounded-2xl border border-slate-800/80 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 bg-slate-900/60">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-blue-500/10 border border-blue-500/30 text-blue-400 shadow-sm">
              <Activity className="w-5 h-5 animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h2 className="text-base sm:text-lg font-bold text-white tracking-tight">
                  OmniDoctor — Предрейсовая диагностика и здоровье
                </h2>
                {healthBadge}
              </div>
              <p className="text-xs text-slate-400">
                8 аппаратных и программных подсистем · 100% реальное сканирование воркспейса и хоста
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
            title="Закрыть (Esc)"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Action bar & Health KPIs */}
        <div className="px-5 py-3.5 bg-slate-900/30 border-b border-slate-800/60 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border ${healthColor}`}>
              <span className="text-xs font-medium text-slate-400">Индекс здоровья:</span>
              <span className="text-base font-bold font-mono tracking-tight">
                {report ? `${report.healthScore}/100` : '...'}
              </span>
            </div>

            <div className="hidden sm:flex items-center gap-2 text-xs text-slate-400">
              <span>Проверок: <strong className="text-white">{report?.totalCount ?? 0}</strong></span>
              <span>·</span>
              <span className="text-emerald-400">ОК: {report?.passedCount ?? 0}</span>
              <span>·</span>
              <span className="text-amber-400">Варнингов: {report?.warningCount ?? 0}</span>
              {Boolean(report?.failureCount) && (
                <>
                  <span>·</span>
                  <span className="text-rose-400 font-bold">Ошибок: {report?.failureCount}</span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={fetchDiagnostics}
              disabled={loading || repairing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-all disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Обновить
            </button>

            <button
              onClick={handleAutoRepair}
              disabled={repairing || loading}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-500 text-white shadow-sm shadow-blue-500/20 transition-all disabled:opacity-50"
            >
              <Wrench className={`w-3.5 h-3.5 ${repairing ? 'animate-spin' : ''}`} />
              {repairing ? 'Починка...' : 'Авто-починка'}
            </button>

            <button
              onClick={handleExportBackup}
              disabled={downloadingBackup}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/40 transition-all disabled:opacity-50"
              title="Скачать полный .omnipack архив системы с BLAKE3 верификацией"
            >
              <Download className={`w-3.5 h-3.5 ${downloadingBackup ? 'animate-bounce' : ''}`} />
              Бэкап (.omnipack)
            </button>
          </div>
        </div>

        {/* Repair log notification */}
        {repairResult && (
          <div className="mx-5 mt-3 p-3 rounded-xl bg-blue-950/40 border border-blue-500/40 text-xs text-blue-200 flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
            <div className="flex-1">
              <div className="font-semibold text-white">Авто-починка успешно выполнена:</div>
              <ul className="mt-1 list-disc list-inside space-y-0.5 text-blue-300">
                {repairResult.actions.map((act, idx) => (
                  <li key={idx}>{act}</li>
                ))}
              </ul>
              <div className="mt-1 text-slate-400">
                Новый индекс здоровья: <strong className="text-emerald-400">{repairResult.resultingScore}/100</strong>
              </div>
            </div>
            <button
              onClick={() => setRepairResult(null)}
              className="text-slate-400 hover:text-white p-1"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {error && (
          <div className="mx-5 mt-3 p-3 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{error}</span>
            </div>
            <button onClick={() => setError(null)} className="text-slate-400 hover:text-white">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Subsystem filter tabs */}
        <div className="px-5 pt-3 pb-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar border-b border-slate-800/40">
          <button
            onClick={() => setSelectedSuite('all')}
            className={`px-2.5 py-1 text-xs rounded-lg font-medium whitespace-nowrap transition-colors ${
              selectedSuite === 'all'
                ? 'bg-blue-600/30 text-blue-300 border border-blue-500/40'
                : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
            }`}
          >
            Все наборы ({report?.suites.length ?? 8})
          </button>

          {Boolean(report?.warningCount || report?.failureCount) && (
            <button
              onClick={() => setSelectedSuite('issues')}
              className={`px-2.5 py-1 text-xs rounded-lg font-medium whitespace-nowrap transition-colors ${
                selectedSuite === 'issues'
                  ? 'bg-amber-600/30 text-amber-300 border border-amber-500/40'
                  : 'text-amber-400/80 hover:bg-slate-800 hover:text-amber-300'
              }`}
            >
              Замечания ({(report?.warningCount ?? 0) + (report?.failureCount ?? 0)})
            </button>
          )}

          {report?.suites.map((s) => {
            const Icon = SUITE_ICONS[s.suiteId] || Activity;
            const hasIssue = s.status !== 'ok';
            return (
              <button
                key={s.suiteId}
                onClick={() => setSelectedSuite(s.suiteId)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-lg font-medium whitespace-nowrap transition-colors ${
                  selectedSuite === s.suiteId
                    ? 'bg-slate-800 text-white border border-slate-700'
                    : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${hasIssue ? 'text-amber-400' : 'text-slate-400'}`} />
                {s.suiteName}
              </button>
            );
          })}
        </div>

        {/* Main scrollable body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {filteredSuites.map((suite) => {
            const Icon = SUITE_ICONS[suite.suiteId] || Activity;
            return (
              <div
                key={suite.suiteId}
                className="rounded-xl border border-slate-800/80 bg-slate-900/40 overflow-hidden"
              >
                <div className="flex items-center justify-between px-4 py-3 bg-slate-900/80 border-b border-slate-800/80">
                  <div className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4 text-blue-400" />
                    <h3 className="text-sm font-semibold text-white">{suite.suiteName}</h3>
                  </div>
                  <div className="flex items-center gap-2">
                    {suite.status === 'ok' ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-400">
                        <CheckCircle2 className="w-3.5 h-3.5" /> В норме
                      </span>
                    ) : suite.status === 'warn' ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-400">
                        <AlertTriangle className="w-3.5 h-3.5" /> Предупреждение
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-400">
                        <AlertCircle className="w-3.5 h-3.5" /> Ошибка
                      </span>
                    )}
                  </div>
                </div>

                <div className="divide-y divide-slate-800/50">
                  {suite.checks.map((check) => (
                    <div key={check.id} className="p-3.5 hover:bg-slate-800/20 transition-colors">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2.5">
                          {check.status === 'ok' ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                          ) : check.status === 'warn' ? (
                            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                          ) : (
                            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                          )}
                          <div>
                            <div className="text-xs font-semibold text-slate-100">{check.name}</div>
                            <div className="text-[11px] text-slate-400 mt-0.5">{check.description}</div>
                            {check.remediation && (
                              <div className="mt-1.5 p-2 rounded-lg bg-amber-950/20 border border-amber-500/30 text-[11px] text-amber-300">
                                <strong>Рекомендация:</strong> {check.remediation}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div className="text-xs font-mono font-medium text-slate-300 bg-slate-800/80 px-2 py-0.5 rounded border border-slate-700/60 inline-block">
                            {check.value}
                          </div>
                          <div className="text-[10px] text-slate-500 mt-0.5 font-mono">
                            {check.latencyMs} мс
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer info bar */}
        <div className="px-5 py-3 border-t border-slate-800 bg-slate-900/80 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
          <div className="flex items-center gap-3">
            <span>
              Хост: <strong className="text-slate-200">{report?.systemInfo.platform} ({report?.systemInfo.arch})</strong>
            </span>
            <span>·</span>
            <span>
              Node: <strong className="text-slate-200">{report?.systemInfo.nodeVersion}</strong>
            </span>
            <span>·</span>
            <span>
              RSS: <strong className="text-slate-200">{report?.systemInfo.memoryRssMb} МБ</strong>
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[11px] text-slate-500">
              Снимок: {report ? new Date(report.timestamp).toLocaleTimeString() : '...'}
            </span>
            <button
              onClick={onClose}
              className="px-4 py-1.5 text-xs font-medium rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
            >
              Готово
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
