import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Laptop,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { apiGet, apiPost } from '../api/client';
import type {
  AppEditionId,
  AppEditionSpec,
  EditionUpdateStatus,
  UpdateChannelId,
  UpdateHistoryEntry,
} from '../engine/emulators_updates';

interface UpdatesResponse {
  activeEdition: AppEditionId;
  channel: UpdateChannelId;
  autoCheck: boolean;
  lastCheckedAt: string | null;
  editions: Record<AppEditionId, AppEditionSpec>;
  statusByEdition: Record<AppEditionId, EditionUpdateStatus>;
  history: UpdateHistoryEntry[];
}

export const EditionUpdatesPanel: React.FC<{
  compact?: boolean;
  onRefreshAppState?: () => Promise<void>;
}> = ({ compact = false, onRefreshAppState }) => {
  const [data, setData] = useState<UpdatesResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const checkUpdates = async (channelOverride?: UpdateChannelId) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const q = channelOverride ? `?channel=${encodeURIComponent(channelOverride)}` : '';
      const res = await apiGet<UpdatesResponse>(`/api/updates/check${q}`);
      setData(res);
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void checkUpdates();
  }, []);

  const handleSetConfig = async (patch: {
    activeEdition?: AppEditionId;
    channel?: UpdateChannelId;
    autoCheck?: boolean;
  }) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await apiPost('/api/updates/config', patch);
      await checkUpdates(patch.channel);
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleApplyOrRollback = async (edition: AppEditionId, action: 'apply' | 'rollback') => {
    setBusy(true);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await apiPost<{ ok: boolean; message: string }>('/api/updates/apply', {
        edition,
        action,
        channel: data?.channel,
      });
      setNotice(res.message);
      await checkUpdates();
      if (onRefreshAppState) await onRefreshAppState();
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!data) {
    return (
      <div className="p-4 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 text-xs font-mono text-slate-500">
        Загрузка каналов обновлений Windows Full и Mobile...
      </div>
    );
  }

  return (
    <section className={`rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] ${compact ? 'p-3.5 space-y-3' : 'p-5 space-y-4'}`}>
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Разделение редакций и Автообновления (Windows Полная vs Mobile Удобная)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Полный инженерный десктоп для Windows + лёгкий пульт под телефон с независимыми OTA-каналами и BLAKE3 откатом
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-800 p-0.5 bg-slate-50 dark:bg-[#0B0F17]">
            {(['stable', 'canary', 'mobile-ota'] as const).map((ch) => (
              <button
                key={ch}
                type="button"
                disabled={busy}
                onClick={() => void handleSetConfig({ channel: ch })}
                className={`px-2.5 py-1 rounded text-[11px] font-mono transition-colors ${
                  data.channel === ch
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {ch}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={() => void checkUpdates()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-blue-500"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
            Проверить обновления
          </button>
        </div>
      </div>

      {notice && (
        <div role="status" className="px-3.5 py-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-200">
          {notice}
        </div>
      )}
      {errorMsg && (
        <div role="alert" className="px-3.5 py-2 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-200">
          {errorMsg}
        </div>
      )}

      {/* Two Clear Separated Editions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {(['windows_full', 'mobile_companion'] as AppEditionId[]).map((edId) => {
          const spec = data.editions[edId];
          const st = data.statusByEdition[edId];
          const isWin = edId === 'windows_full';
          const Icon = isWin ? Laptop : Smartphone;

          return (
            <div
              key={edId}
              className="p-4 rounded-xl bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-3 flex flex-col justify-between"
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Icon className={`w-4 h-4 shrink-0 ${isWin ? 'text-blue-500' : 'text-emerald-500'}`} />
                    <div>
                      <div className="text-sm font-bold text-slate-900 dark:text-slate-100">{spec.title}</div>
                      <div className="text-[11px] font-mono text-slate-500">{spec.platform}</div>
                    </div>
                  </div>
                  <span className="font-mono text-xs font-semibold text-slate-800 dark:text-slate-200 shrink-0">
                    {st.currentVersion}
                  </span>
                </div>

                <p className="text-xs text-slate-600 dark:text-slate-400">{spec.footprintSummary}</p>

                {!compact && (
                  <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-300">
                    {spec.includedCapabilities.slice(0, 4).map((cap) => (
                      <li key={cap} className="flex items-start gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 mt-0.5 shrink-0" />
                        <span>{cap}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between text-[11px] font-mono">
                  <span className={st.updateAvailable ? 'text-blue-600 dark:text-blue-400 font-semibold' : 'text-emerald-600 dark:text-emerald-400'}>
                    {st.updateAvailable
                      ? `Доступно: ${st.latestVersion} (${st.artifactFile})`
                      : `Актуально (${st.currentVersion})`}
                  </span>
                  <span className="text-slate-500">B3: {st.blake3.slice(0, 8)}</span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busy || !st.updateAvailable}
                    onClick={() => void handleApplyOrRollback(edId, 'apply')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium text-white disabled:opacity-40 ${
                      isWin ? 'bg-blue-600 hover:bg-blue-700' : 'bg-emerald-600 hover:bg-emerald-700'
                    }`}
                  >
                    <Download className="w-3.5 h-3.5" />
                    Обновить до {st.latestVersion}
                  </button>

                  {st.rollbackVersion && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleApplyOrRollback(edId, 'rollback')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-amber-400/60 text-amber-700 dark:text-amber-300 text-xs hover:bg-amber-50 dark:hover:bg-amber-950/30"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Откат к {st.rollbackVersion}
                    </button>
                  )}

                  {isWin && (
                    <a
                      href={st.artifactUrl}
                      className="text-[11px] font-mono text-blue-600 dark:text-blue-400 hover:underline ml-auto"
                    >
                      Скачать бандл
                    </a>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Auto-check toggle & recent update history */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
        <label className="inline-flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={data.autoCheck}
            onChange={(e) => void handleSetConfig({ autoCheck: e.target.checked })}
            className="rounded border-slate-400"
          />
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
          <span>Автоматически проверять обновления при запуске (BLAKE3 проверка подписи)</span>
        </label>
        {data.history.length > 0 && (
          <span className="font-mono text-[11px]">
            Последнее: {data.history[0].edition === 'windows_full' ? 'Windows' : 'Mobile'} {data.history[0].fromVersion} → {data.history[0].toVersion}
          </span>
        )}
      </div>
    </section>
  );
};
