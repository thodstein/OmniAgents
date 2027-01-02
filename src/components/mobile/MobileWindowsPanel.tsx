import React, { useCallback, useEffect, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Cpu,
  Download,
  HardDrive,
  Home,
  Monitor,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  ShieldQuestion,
  Smartphone,
  Square,
  Trash2,
  XCircle,
} from 'lucide-react';
import { apiDelete, apiGet, apiPost } from '../../api/client';
import type {
  EditionUpdateStatus,
  OsEmulatorId,
  OsEmulatorProfile,
  OsEmulatorRuntimeEntry,
} from '../../engine/emulators_updates';
import type {
  WindowsAgentNode,
  WindowsAgentTask,
} from '../../engine/windows_local_agent';

interface HostTelemetry {
  hostname: string;
  platform: string;
  cpuCount: number;
  ramTotalGb: number;
  ramUsedGb: number;
  ramUsagePct: number;
  loadAvg1m: number;
}

interface WinStateRes {
  ok: boolean;
  nodes: WindowsAgentNode[];
  tasks: WindowsAgentTask[];
  stats: {
    onlineNodes: number;
    pendingHitl: number;
    executed: number;
    blocked: number;
    total: number;
  };
  host: HostTelemetry;
}

interface LlmProbeItem {
  id: string;
  name: string;
  reachable: boolean;
  latencyMs?: number;
  models: string[];
}

const MOBILE_QUICK_WIN: Array<{ label: string; prompt: string; tone: 'allow' | 'ask' | 'deny' }> = [
  { label: 'Процессы', prompt: 'Покажи топ процессов по памяти', tone: 'allow' },
  { label: 'Диски', prompt: 'Проверь свободное место на дисках', tone: 'allow' },
  { label: 'Сеть / IP', prompt: 'Покажи сетевые интерфейсы и IP', tone: 'allow' },
  { label: 'Система', prompt: 'Сводка по ОС, памяти и uptime', tone: 'allow' },
  { label: 'Блокнот', prompt: 'Запусти Блокнот', tone: 'ask' },
  { label: 'Диск C:', prompt: 'Форматируй диск C:', tone: 'deny' },
];

export const MobileWindowsPanel: React.FC<{ onHitlBadgeChange?: (count: number) => void }> = ({
  onHitlBadgeChange,
}) => {
  const [subMode, setSubMode] = useState<'win_pc' | 'emulators' | 'ota'>('win_pc');
  const [state, setState] = useState<WinStateRes | null>(null);
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [decidingId, setDecidingId] = useState<string | null>(null);
  const [probing, setProbing] = useState(false);
  const [runtimes, setRuntimes] = useState<LlmProbeItem[] | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  // Mobile 5-OS Emulator Remote & Mobile OTA Update state
  const [emuOs, setEmuOs] = useState<OsEmulatorId>('android');
  const [emuProfiles, setEmuProfiles] = useState<Record<OsEmulatorId, OsEmulatorProfile> | null>(null);
  const [emuRuntimes, setEmuRuntimes] = useState<Record<OsEmulatorId, OsEmulatorRuntimeEntry> | null>(null);
  const [emuBusy, setEmuBusy] = useState(false);
  const [mobileOta, setMobileOta] = useState<EditionUpdateStatus | null>(null);
  const [winOta, setWinOta] = useState<EditionUpdateStatus | null>(null);
  const [otaMsg, setOtaMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiGet<WinStateRes>('/api/windows-agent/state');
      setState(res);
      onHitlBadgeChange?.(res.stats.pendingHitl);
    } catch {
      // retry next poll
    }
  }, [onHitlBadgeChange]);

  const loadEmulatorsAndOta = useCallback(async () => {
    try {
      const [emuRes, updRes] = await Promise.all([
        apiGet<{
          activeOs: OsEmulatorId;
          profiles: Record<OsEmulatorId, OsEmulatorProfile>;
          emulators: Record<OsEmulatorId, OsEmulatorRuntimeEntry>;
        }>('/api/emulators/state'),
        apiGet<{
          statusByEdition: { windows_full: EditionUpdateStatus; mobile_companion: EditionUpdateStatus };
        }>('/api/updates/check?channel=mobile-ota'),
      ]);
      setEmuOs(emuRes.activeOs);
      setEmuProfiles(emuRes.profiles);
      setEmuRuntimes(emuRes.emulators);
      setMobileOta(updRes.statusByEdition.mobile_companion);
      setWinOta(updRes.statusByEdition.windows_full);
    } catch {
      // silent background load
    }
  }, []);

  useEffect(() => {
    void load();
    void loadEmulatorsAndOta();
    const timer = window.setInterval(() => void load(), 4000);
    return () => window.clearInterval(timer);
  }, [load, loadEmulatorsAndOta]);

  const dispatch = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setErrMsg(null);
    try {
      await apiPost('/api/windows-agent/dispatch', { prompt: trimmed, backend: 'ollama' });
      setPrompt('');
      await load();
    } catch (err) {
      setErrMsg((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const decide = async (taskId: string, decision: 'approve' | 'reject') => {
    setDecidingId(taskId);
    try {
      await apiPost(`/api/windows-agent/tasks/${encodeURIComponent(taskId)}/decide`, { decision });
      await load();
    } catch (err) {
      setErrMsg((err as Error).message);
    } finally {
      setDecidingId(null);
    }
  };

  const probeLlms = async () => {
    setProbing(true);
    try {
      const res = await apiGet<{ runtimes: LlmProbeItem[] }>('/api/coders/local-llms');
      setRuntimes(res.runtimes || []);
    } catch {
      setRuntimes([]);
    } finally {
      setProbing(false);
    }
  };

  const clearHistory = async () => {
    try {
      await apiDelete('/api/windows-agent/tasks');
      await load();
    } catch {
      // ignore
    }
  };

  const runEmuAction = async (action: string, extra: Record<string, unknown> = {}) => {
    setEmuBusy(true);
    setErrMsg(null);
    try {
      const res = await apiPost<{
        ok: boolean;
        runtime: OsEmulatorRuntimeEntry;
        emulators?: Record<OsEmulatorId, OsEmulatorRuntimeEntry>;
      }>('/api/emulators/action', { osId: emuOs, action, ...extra });
      setEmuRuntimes((prev) => res.emulators ?? (prev ? { ...prev, [emuOs]: res.runtime } : prev));
    } catch (err) {
      setErrMsg((err as Error).message);
    } finally {
      setEmuBusy(false);
    }
  };

  const applyMobileOta = async (action: 'apply' | 'rollback') => {
    setEmuBusy(true);
    setOtaMsg(null);
    setErrMsg(null);
    try {
      const res = await apiPost<{ ok: boolean; message: string; status: EditionUpdateStatus }>(
        '/api/updates/apply',
        { edition: 'mobile_companion', action, channel: 'mobile-ota' },
      );
      setOtaMsg(res.message);
      setMobileOta(res.status);
    } catch (err) {
      setErrMsg((err as Error).message);
    } finally {
      setEmuBusy(false);
    }
  };

  const onlineNode = state?.nodes.find((n) => n.online);
  const host = state?.host;

  return (
    <div data-testid="mobile-windows-panel" className="p-3 space-y-3 text-slate-100 overflow-y-auto flex-1 min-h-0">
      {/* Thumb-Friendly 3-Way Mode Pill */}
      <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#0E131F] border border-slate-800 text-[11px] font-medium">
        {(
          [
            ['win_pc', 'Win-ПК'],
            ['emulators', '5 Эмуляторов'],
            ['ota', 'OTA Версия'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubMode(id)}
            className={`py-1.5 px-2 rounded-lg transition-colors truncate ${
              subMode === id ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {subMode === 'emulators' && emuProfiles && emuRuntimes && (() => {
        const prof = emuProfiles[emuOs];
        const rt = emuRuntimes[emuOs];
        return (
          <div className="space-y-3">
            <div className="grid grid-cols-5 gap-1">
              {(['android', 'ios', 'macos', 'linux', 'windows'] as OsEmulatorId[]).map((osId) => {
                const active = emuOs === osId;
                const running = emuRuntimes[osId]?.status === 'running';
                return (
                  <button
                    key={osId}
                    type="button"
                    onClick={() => {
                      setEmuOs(osId);
                      void apiPost('/api/emulators/action', { osId, action: 'select' });
                    }}
                    className={`inline-flex items-center justify-center gap-1 px-1.5 py-1.5 rounded-lg text-[10px] font-mono border truncate ${
                      active
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'bg-[#0E131F] border-slate-800 text-slate-300'
                    }`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${running ? 'bg-emerald-400' : 'bg-slate-500'}`} />
                    <span className="truncate">
                      {osId === 'android' ? 'Droid' : osId === 'ios' ? 'iOS' : osId === 'windows' ? 'Win32' : osId}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="p-3 rounded-xl bg-[#0E131F] border border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white flex items-center gap-1.5">
                    <Smartphone className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span className="truncate">{prof.name}</span>
                  </div>
                  <div className="text-[10px] font-mono text-slate-400">
                    {rt.status.toUpperCase()} · {prof.footprintRamMb} МБ ОЗУ · {rt.pidOrContainer}
                  </div>
                </div>
                {rt.status !== 'running' ? (
                  <button
                    type="button"
                    disabled={emuBusy}
                    onClick={() => void runEmuAction('start')}
                    className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-medium inline-flex items-center gap-1"
                  >
                    <Play className="w-3 h-3" />
                    Старт
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={emuBusy}
                    onClick={() => void runEmuAction('stop')}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-700 text-white text-[11px] font-medium inline-flex items-center gap-1"
                  >
                    <Square className="w-3 h-3" />
                    Стоп
                  </button>
                )}
              </div>

              <div className="p-2 rounded bg-[#070B12] border border-slate-800 font-mono text-[10px] text-emerald-300 break-words">
                {rt.lastOutput}
              </div>

              {/* Thumb Touch Controls */}
              <div className="grid grid-cols-4 gap-1.5 text-[10px] font-mono">
                <button
                  type="button"
                  disabled={emuBusy}
                  onClick={() => void runEmuAction('keyevent', { key: 'BACK' })}
                  className="py-2 rounded-lg bg-slate-900 border border-slate-800 text-slate-200"
                >
                  ← Back
                </button>
                <button
                  type="button"
                  disabled={emuBusy}
                  onClick={() => void runEmuAction('keyevent', { key: 'HOME' })}
                  className="py-2 rounded-lg bg-slate-900 border border-slate-800 text-slate-200 inline-flex items-center justify-center gap-1"
                >
                  <Home className="w-3 h-3" />
                  Home
                </button>
                <button
                  type="button"
                  disabled={emuBusy}
                  onClick={() => void runEmuAction('tap', { x: 206, y: 450 })}
                  className="py-2 rounded-lg bg-slate-900 border border-slate-800 text-cyan-300"
                >
                  Tap Center
                </button>
                <button
                  type="button"
                  disabled={emuBusy}
                  onClick={() => void runEmuAction('snapshot')}
                  className="py-2 rounded-lg bg-slate-900 border border-slate-800 text-slate-200 inline-flex items-center justify-center gap-1"
                >
                  <Camera className="w-3 h-3" />
                  #{rt.snapshotCount}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {subMode === 'ota' && (
        <div className="space-y-3">
          <div className="p-3.5 rounded-xl bg-[#0E131F] border border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="text-xs font-bold text-white flex items-center gap-1.5">
                <Smartphone className="w-4 h-4 text-emerald-400" />
                Mobile Удобная (Телефон OTA)
              </div>
              <span className="font-mono text-xs text-emerald-400">{mobileOta?.currentVersion ?? 'v8.1.0'}</span>
            </div>
            <p className="text-[11px] text-slate-400">
              Лёгкий пульт под смартфон (Голос, Чат, 1-тап HITL, D-Pad эмуляторов, Слайды). Тяжёлые IDE/QLoRA модули остаются на Windows Full.
            </p>
            {otaMsg && (
              <div className="p-2 rounded bg-emerald-950/40 border border-emerald-800/70 text-[11px] text-emerald-300">
                {otaMsg}
              </div>
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={emuBusy || !mobileOta?.updateAvailable}
                onClick={() => void applyMobileOta('apply')}
                className="flex-1 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-40"
              >
                <Download className="w-3.5 h-3.5" />
                {mobileOta?.updateAvailable ? `OTA Обновить (${mobileOta.latestVersion})` : 'Актуальная версия'}
              </button>
              {mobileOta?.rollbackVersion && (
                <button
                  type="button"
                  disabled={emuBusy}
                  onClick={() => void applyMobileOta('rollback')}
                  className="px-3 py-2 rounded-lg border border-amber-700 text-amber-300 text-xs inline-flex items-center gap-1"
                >
                  <RotateCcw className="w-3 h-3" />
                  Откат
                </button>
              )}
            </div>
          </div>

          {winOta && (
            <div className="p-3 rounded-xl bg-[#0E131F] border border-slate-800 flex items-center justify-between text-[11px] font-mono">
              <span className="text-slate-400">Хост Windows Полная:</span>
              <span className="text-blue-400">{winOta.currentVersion} → {winOta.latestVersion}</span>
            </div>
          )}
        </div>
      )}

      {subMode === 'win_pc' && (
      <>
      {/* Header & LLM Probe */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Monitor className="w-4 h-4 text-sky-400 shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-semibold truncate">
              {onlineNode ? `${onlineNode.deviceName} (Win online)` : 'Win-ПК и локальная LLM'}
            </div>
            <div className="text-[10px] font-mono text-slate-400 truncate">
              {state ? `ок:${state.stats.executed} · hitl:${state.stats.pendingHitl} · бан:${state.stats.blocked}` : 'загрузка…'}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={probing}
            onClick={() => void probeLlms()}
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-700 text-[10px] font-mono text-slate-200 hover:border-sky-500 disabled:opacity-50"
          >
            <RefreshCw className={`w-3 h-3 ${probing ? 'animate-spin' : ''}`} />
            LLM
          </button>
          {(state?.tasks.length ?? 0) > 0 && (
            <button
              type="button"
              onClick={() => void clearHistory()}
              className="p-1.5 rounded border border-slate-800 text-slate-400 hover:text-red-400"
              aria-label="Очистить историю Windows"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Live Telemetry Tiles */}
      {(onlineNode || host) && (
        <div className="grid grid-cols-3 gap-1.5 text-[10px] font-mono">
          <div className="p-2 rounded-lg bg-[#0E131F] border border-slate-800 min-w-0">
            <div className="flex items-center gap-1 text-slate-400">
              <Monitor className="w-3 h-3 shrink-0" />
              <span>Узел</span>
            </div>
            <div className="text-slate-100 truncate mt-0.5">{onlineNode ? onlineNode.hostname : host!.hostname}</div>
          </div>
          <div className="p-2 rounded-lg bg-[#0E131F] border border-slate-800 min-w-0">
            <div className="flex items-center gap-1 text-slate-400">
              <Cpu className="w-3 h-3 shrink-0" />
              <span>CPU</span>
            </div>
            <div className="text-slate-100 truncate mt-0.5">
              {onlineNode ? `${onlineNode.cpuCount} vCPU` : `${host!.cpuCount} vCPU`}
            </div>
          </div>
          <div className="p-2 rounded-lg bg-[#0E131F] border border-slate-800 min-w-0">
            <div className="flex items-center gap-1 text-slate-400">
              <HardDrive className="w-3 h-3 shrink-0" />
              <span>RAM</span>
            </div>
            <div className="text-slate-100 truncate mt-0.5">
              {onlineNode ? `${onlineNode.ramFreeGb}/${onlineNode.ramTotalGb}ГБ` : `${host!.ramUsagePct}%`}
            </div>
          </div>
        </div>
      )}

      {runtimes && (
        <div className="flex flex-wrap gap-1">
          {runtimes.map((rt) => (
            <span
              key={rt.id}
              className={`px-1.5 py-0.5 rounded border text-[10px] font-mono ${
                rt.reachable
                  ? 'border-emerald-700 bg-emerald-950/40 text-emerald-300'
                  : 'border-slate-800 bg-[#0E131F] text-slate-400'
              }`}
            >
              {rt.name.replace(/ Server| Local/g, '')}: {rt.reachable ? `${rt.latencyMs}мс` : 'офл'}
            </span>
          ))}
        </div>
      )}

      {/* Quick Actions */}
      <div className="grid grid-cols-3 gap-1.5">
        {MOBILE_QUICK_WIN.map((q) => (
          <button
            key={q.label}
            type="button"
            disabled={busy}
            onClick={() => void dispatch(q.prompt)}
            className={`py-1.5 px-2 rounded-lg text-[11px] font-medium border truncate disabled:opacity-50 ${
              q.tone === 'allow'
                ? 'border-emerald-800/80 bg-emerald-950/30 text-emerald-300'
                : q.tone === 'ask'
                  ? 'border-amber-800/80 bg-amber-950/30 text-amber-300'
                  : 'border-red-800/80 bg-red-950/30 text-red-300'
            }`}
          >
            {q.label}
          </button>
        ))}
      </div>

      {/* Free-form prompt */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void dispatch(prompt);
        }}
        className="flex items-center gap-1.5"
      >
        <input
          type="text"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Команда для Win-ПК (рус/PS)…"
          className="flex-1 min-w-0 px-2.5 py-2 rounded-lg bg-[#0E131F] border border-slate-700 text-xs text-slate-100 placeholder-slate-500"
        />
        <button
          type="submit"
          disabled={busy || !prompt.trim()}
          className="shrink-0 p-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white disabled:opacity-40"
          aria-label="Отправить задачу Windows"
        >
          <Play className="w-4 h-4" />
        </button>
      </form>

      {errMsg && (
        <div className="p-2 rounded bg-red-950/40 border border-red-900 text-[11px] text-red-300">{errMsg}</div>
      )}

      {/* Task Feed */}
      <div className="space-y-2">
        {(state?.tasks ?? []).slice(0, 8).map((t) => {
          const isAllow = t.verdict === 'allow';
          const isAsk = t.verdict === 'ask_hitl';
          const Icon = isAllow ? ShieldCheck : isAsk ? ShieldQuestion : ShieldAlert;
          return (
            <div key={t.id} className="p-2.5 rounded-lg bg-[#0E131F] border border-slate-800 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Icon
                    className={`w-3.5 h-3.5 shrink-0 ${
                      isAllow ? 'text-emerald-400' : isAsk ? 'text-amber-400' : 'text-red-400'
                    }`}
                  />
                  <span className="text-[11px] font-medium truncate">{t.prompt}</span>
                </div>
                <span className="text-[9px] font-mono text-slate-400 shrink-0">{t.status}</span>
              </div>

              {t.command && (
                <code className="block px-2 py-1 rounded bg-[#070B12] font-mono text-[10px] text-sky-300 break-all">
                  PS&gt; {t.command}
                </code>
              )}

              {t.status === 'hitl_pending' && (
                <div className="flex items-center gap-1.5 pt-0.5">
                  <button
                    type="button"
                    disabled={decidingId === t.id}
                    onClick={() => void decide(t.id, 'approve')}
                    className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded bg-emerald-600 text-white text-[11px] font-medium"
                  >
                    <CheckCircle2 className="w-3 h-3" />
                    Одобрить
                  </button>
                  <button
                    type="button"
                    disabled={decidingId === t.id}
                    onClick={() => void decide(t.id, 'reject')}
                    className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded bg-slate-700 text-slate-100 text-[11px] font-medium"
                  >
                    <XCircle className="w-3 h-3" />
                    Отклонить
                  </button>
                </div>
              )}

              {t.stdout && (
                <pre className="p-2 rounded bg-[#070B12] border border-slate-800/80 font-mono text-[10px] text-emerald-300 overflow-x-auto whitespace-pre max-h-36">
                  {t.stdout}
                </pre>
              )}

              {t.stderr && (
                <div className="text-[10px] font-mono text-red-300 break-words">{t.stderr}</div>
              )}
            </div>
          );
        })}
      </div>
      </>
      )}
    </div>
  );
};
