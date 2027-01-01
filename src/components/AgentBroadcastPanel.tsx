import React, { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, Radio, Send, XCircle } from 'lucide-react';
import { apiPost } from '../api/client';
import type { RemoteAgentSession } from '../hooks/useRemoteBridge';

interface BroadcastItemResult {
  sessionId: string;
  title: string;
  coder: string;
  ok: boolean;
  durationMs: number;
  preview: string;
  error?: string;
}

interface BroadcastResponse {
  ok: boolean;
  broadcastId: string;
  prompt: string;
  okCount: number;
  total: number;
  results: BroadcastItemResult[];
}

interface Props {
  sessions: RemoteAgentSession[];
  onNotify?: (msg: string) => void;
  onSessionUpdated?: () => Promise<void>;
  onSelectSession?: (sessionId: string) => void;
}

const QUICK_BROADCAST_COMMANDS = ['/status', '/git', '/typecheck', '/compact'];

export const AgentBroadcastPanel: React.FC<Props> = ({
  sessions,
  onNotify,
  onSessionUpdated,
  onSelectSession,
}) => {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [prompt, setPrompt] = useState('/status');
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<BroadcastResponse | null>(null);

  useEffect(() => {
    if (selectedIds.length === 0 && sessions.length > 0) {
      setSelectedIds(sessions.slice(0, Math.min(3, sessions.length)).map((s) => s.id));
    }
  }, [sessions, selectedIds.length]);

  const toggleSession = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id].slice(0, 6),
    );
  };

  const handleBroadcast = async () => {
    if (busy || !prompt.trim() || selectedIds.length === 0) return;
    setBusy(true);
    try {
      const res = await apiPost<BroadcastResponse>('/api/agents/broadcast', {
        prompt: prompt.trim(),
        sessionIds: selectedIds,
      });
      setReport(res);
      onNotify?.(`Broadcast «${res.prompt.slice(0, 32)}»: выполнено ${res.okCount}/${res.total} сессий.`);
      if (onSessionUpdated) await onSessionUpdated();
    } catch (err) {
      onNotify?.(`Ошибка рассылки: ${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
      <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
        <span className="inline-flex items-center gap-1.5">
          <Radio className="w-3.5 h-3.5 text-cyan-500" />
          Рассылка (Broadcast 1-ко-многим)
        </span>
        <span className="text-[10px] font-mono text-slate-500">
          выбрано {selectedIds.length}/{Math.min(6, sessions.length)}
        </span>
      </div>

      <div className="flex flex-wrap gap-1">
        {sessions.slice(0, 6).map((s, idx) => {
          const active = selectedIds.includes(s.id);
          const shortTitle = s.title.split('·')[0].trim().slice(0, 14);
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => toggleSession(s.id)}
              title={s.title}
              className={`px-2 py-0.5 rounded border text-[10px] font-mono transition-colors ${
                active
                  ? 'border-cyan-500 bg-cyan-600 text-white'
                  : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-cyan-400'
              }`}
            >
              {active ? '✓ ' : ''}#{idx + 1} · {s.coder} ({shortTitle})
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-1">
        {QUICK_BROADCAST_COMMANDS.map((cmd) => (
          <button
            key={cmd}
            type="button"
            onClick={() => setPrompt(cmd)}
            className="px-1.5 py-0.5 rounded text-[10px] font-mono border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:border-cyan-500"
          >
            {cmd}
          </button>
        ))}
      </div>

      <div className="flex items-center gap-1.5">
        <input
          type="text"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          aria-label="Команда для рассылки в сессии"
          placeholder="Команда или промпт для всех выбранных…"
          className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
        />
        <button
          type="button"
          disabled={busy || !prompt.trim() || selectedIds.length === 0}
          onClick={() => void handleBroadcast()}
          className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-medium disabled:opacity-40 whitespace-nowrap"
        >
          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
          Разослать
        </button>
      </div>

      {report && (
        <div className="space-y-1.5 pt-1">
          <div className="text-[10px] font-mono text-slate-500">
            Broadcast {report.broadcastId} · успешно {report.okCount}/{report.total}
          </div>
          {report.results.map((item) => (
            <div
              key={item.sessionId}
              className="p-2 rounded border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-1 text-[11px]"
            >
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onSelectSession?.(item.sessionId)}
                  className="font-medium text-slate-900 dark:text-slate-100 hover:text-cyan-500 truncate text-left"
                >
                  {item.title}
                </button>
                <span className="shrink-0 inline-flex items-center gap-1 font-mono text-[10px]">
                  {item.ok ? (
                    <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                  ) : (
                    <XCircle className="w-3 h-3 text-rose-500" />
                  )}
                  {item.durationMs} мс
                </span>
              </div>
              <div className="text-[10px] text-slate-600 dark:text-slate-400 line-clamp-2 font-mono">
                {item.ok ? item.preview : item.error}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
