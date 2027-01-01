import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  HardDrive,
  Monitor,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  ShieldQuestion,
  Trash2,
  XCircle,
} from 'lucide-react';
import { apiDelete, apiGet, apiPost } from '../../api/client';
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
  const [state, setState] = useState<WinStateRes | null>(null);
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [decidingId, setDecidingId] = useState<string | null>(null);
  const [probing, setProbing] = useState(false);
  const [runtimes, setRuntimes] = useState<LlmProbeItem[] | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiGet<WinStateRes>('/api/windows-agent/state');
      setState(res);
      onHitlBadgeChange?.(res.stats.pendingHitl);
    } catch {
      // retry next poll
    }
  }, [onHitlBadgeChange]);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 4000);
    return () => window.clearInterval(timer);
  }, [load]);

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

  const onlineNode = state?.nodes.find((n) => n.online);
  const host = state?.host;

  return (
    <div data-testid="mobile-windows-panel" className="p-3 space-y-3 text-slate-100">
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
    </div>
  );
};
