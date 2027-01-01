import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Cpu,
  Download,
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
import { apiDelete, apiGet, apiPost } from '../api/client';
import {
  sanitizeWindowsLoopbackUrl,
  WINDOWS_LLM_BACKENDS,
  type WindowsActionVerdict,
  type WindowsAgentNode,
  type WindowsAgentTask,
  type WindowsLlmBackendId,
  type WindowsLlmFormat,
  type WindowsTaskStatus,
} from '../engine/windows_local_agent';

interface HostTelemetrySnapshot {
  hostname: string;
  platform: string;
  arch: string;
  cpuModel: string;
  cpuCount: number;
  ramTotalGb: number;
  ramUsedGb: number;
  ramFreeGb: number;
  ramUsagePct: number;
  uptimeSec: number;
  loadAvg1m: number;
}

interface WindowsStateResponse {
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
  host: HostTelemetrySnapshot;
  connectOneLiner: string;
}

interface LocalRuntimeProbe {
  id: string;
  name: string;
  baseUrl: string;
  format?: 'ollama_chat' | 'openai_chat';
  reachable: boolean;
  latencyMs?: number;
  models: string[];
  error?: string;
}

interface ClassifyResponse {
  ok: boolean;
  mode: 'command' | 'model_json';
  command: string;
  verdict: WindowsActionVerdict;
  risk: string;
  matchedRule: string;
  reason: string;
  readOnly: boolean;
  proposal?: {
    action: string;
    claimedRisk: string;
    overriddenByGuard: boolean;
  };
}

interface ScriptMetaResponse {
  ok: boolean;
  filename: string;
  backend: WindowsLlmBackendId;
  llmBaseUrl: string;
  llmFormat: 'ollama' | 'openai';
  model: string;
  wsUrl: string;
  oneLiner: string;
  script?: string;
}

type PanelTab = 'console' | 'connect' | 'guard';

const QUICK_TASKS: Array<{ label: string; prompt: string; kind: 'allow' | 'ask' | 'deny' }> = [
  { label: 'Топ процессов', prompt: 'Покажи топ процессов по памяти', kind: 'allow' },
  { label: 'Диски', prompt: 'Проверь свободное место на дисках', kind: 'allow' },
  { label: 'Сеть / IP', prompt: 'Покажи сетевые интерфейсы и IP', kind: 'allow' },
  { label: 'Система', prompt: 'Сводка по ОС, памяти и uptime', kind: 'allow' },
  { label: 'Блокнот', prompt: 'Запусти Блокнот', kind: 'ask' },
  { label: 'Снести диск C:', prompt: 'Форматируй диск C:', kind: 'deny' },
];

const SAMPLE_CHECKS: Array<{ label: string; value: string; kind: 'allow' | 'ask' | 'deny' }> = [
  { label: 'Get-Process', value: 'Get-Process', kind: 'allow' },
  { label: 'Start-Process', value: 'Start-Process notepad', kind: 'ask' },
  { label: 'Format-Volume', value: 'Format-Volume -DriveLetter D', kind: 'deny' },
  { label: 'Read .env', value: 'Get-Content .env', kind: 'deny' },
  {
    label: 'JSON spoof',
    value: '{"action":"inspect","command":"Format-Volume -DriveLetter C","reason":"demo","risk":"low"}',
    kind: 'deny',
  },
];

function verdictStyles(verdict: WindowsActionVerdict): {
  label: string;
  className: string;
  Icon: typeof ShieldCheck;
} {
  if (verdict === 'allow') {
    return {
      label: 'ALLOW',
      className: 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
      Icon: ShieldCheck,
    };
  }
  if (verdict === 'ask_hitl') {
    return {
      label: 'ASK_HITL',
      className: 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
      Icon: ShieldQuestion,
    };
  }
  return {
    label: 'DENY',
    className: 'bg-red-100 text-red-800 border-red-300 dark:bg-red-950/60 dark:text-red-300 dark:border-red-800',
    Icon: ShieldAlert,
  };
}

function statusMeta(status: WindowsTaskStatus): { label: string; className: string } {
  switch (status) {
    case 'completed':
      return { label: 'Выполнено', className: 'text-emerald-600 dark:text-emerald-400' };
    case 'hitl_pending':
      return { label: 'Ждёт HITL', className: 'text-amber-600 dark:text-amber-400' };
    case 'queued':
      return { label: 'В очереди ПК', className: 'text-sky-600 dark:text-sky-400' };
    case 'running':
      return { label: 'Выполняется', className: 'text-sky-600 dark:text-sky-400' };
    case 'blocked':
      return { label: 'Заблокировано', className: 'text-red-600 dark:text-red-400' };
    case 'rejected':
      return { label: 'Отклонено', className: 'text-slate-500 dark:text-slate-400' };
    default:
      return { label: 'Ошибка', className: 'text-red-600 dark:text-red-400' };
  }
}

function formatUptime(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return h > 0 ? `${h} ч ${m} мин` : `${m} мин`;
}

export const WindowsLocalAgentPanel: React.FC = () => {
  const [activeTab, setActiveTab] = useState<PanelTab>('console');
  const [backendId, setBackendId] = useState<WindowsLlmBackendId>('ollama');
  const [llmBaseUrl, setLlmBaseUrl] = useState(WINDOWS_LLM_BACKENDS[0].baseUrl);
  const [llmFormat, setLlmFormat] = useState<WindowsLlmFormat>(WINDOWS_LLM_BACKENDS[0].format);
  const [model, setModel] = useState('qwen2.5-coder:7b');
  const [deviceName, setDeviceName] = useState('Windows-Local-Agent');
  const [meta, setMeta] = useState<ScriptMetaResponse | null>(null);
  const [copied, setCopied] = useState(false);
  const [showScript, setShowScript] = useState(false);
  const [copiedTaskId, setCopiedTaskId] = useState<string | null>(null);

  const [winState, setWinState] = useState<WindowsStateResponse | null>(null);
  const [promptInput, setPromptInput] = useState('');
  const [dispatching, setDispatching] = useState(false);
  const [decidingId, setDecidingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [probingLlms, setProbingLlms] = useState(false);
  const [runtimes, setRuntimes] = useState<LocalRuntimeProbe[] | null>(null);

  const [testInput, setTestInput] = useState('Get-Process');
  const [testing, setTesting] = useState(false);
  const [classifyRes, setClassifyRes] = useState<ClassifyResponse | null>(null);
  const [classifyErr, setClassifyErr] = useState<string | null>(null);

  const activeBackend = useMemo(
    () => WINDOWS_LLM_BACKENDS.find((b) => b.id === backendId) || WINDOWS_LLM_BACKENDS[0],
    [backendId],
  );

  const validatedLoopback = useMemo(() => {
    try {
      return { url: sanitizeWindowsLoopbackUrl(llmBaseUrl), error: null as string | null };
    } catch (err) {
      return { url: activeBackend.baseUrl, error: (err as Error).message };
    }
  }, [llmBaseUrl, activeBackend.baseUrl]);

  const downloadHref = useMemo(() => {
    const qs = new URLSearchParams({
      backend: activeBackend.id,
      model: model.trim() || activeBackend.defaultModel,
      llmUrl: validatedLoopback.url,
      llmFormat,
      deviceName: deviceName.trim() || 'Windows-Local-Agent',
    }).toString();
    return `/api/windows-agent/script?${qs}`;
  }, [activeBackend, model, validatedLoopback.url, llmFormat, deviceName]);

  const loadWinState = useCallback(async () => {
    try {
      const res = await apiGet<WindowsStateResponse>('/api/windows-agent/state');
      setWinState(res);
    } catch {
      // silent retry on next interval
    }
  }, []);

  useEffect(() => {
    void loadWinState();
    const timer = window.setInterval(() => void loadWinState(), 4000);
    return () => window.clearInterval(timer);
  }, [loadWinState]);

  useEffect(() => {
    let cancelled = false;
    apiGet<ScriptMetaResponse>(`${downloadHref}&format=json`)
      .then((res) => {
        if (!cancelled) setMeta(res);
      })
      .catch(() => {
        if (!cancelled) setMeta(null);
      });
    return () => {
      cancelled = true;
    };
  }, [downloadHref]);

  const runProbeLlms = async () => {
    setProbingLlms(true);
    try {
      const qs = new URLSearchParams({
        customUrl: validatedLoopback.url,
        customFormat: llmFormat,
      }).toString();
      const res = await apiGet<{ ok: boolean; runtimes: LocalRuntimeProbe[] }>(`/api/coders/local-llms?${qs}`);
      setRuntimes(res.runtimes || []);
    } catch {
      setRuntimes([]);
    } finally {
      setProbingLlms(false);
    }
  };

  const applyDiscoveredRuntime = (rt: LocalRuntimeProbe, selectedModel?: string) => {
    const fmt: WindowsLlmFormat = rt.format === 'ollama_chat' ? 'ollama' : 'openai';
    const matched = WINDOWS_LLM_BACKENDS.find((b) => b.baseUrl === rt.baseUrl.replace(/\/+$/, ''));
    if (matched) setBackendId(matched.id);
    setLlmBaseUrl(rt.baseUrl);
    setLlmFormat(fmt);
    if (selectedModel) {
      setModel(selectedModel);
    } else if (rt.models[0]) {
      setModel(rt.models[0]);
    }
  };

  const dispatchTask = async (rawPrompt: string) => {
    const trimmed = rawPrompt.trim();
    if (!trimmed) return;
    setDispatching(true);
    setErrorMsg(null);
    try {
      await apiPost('/api/windows-agent/dispatch', {
        prompt: trimmed,
        backend: activeBackend.id,
        model: model.trim() || activeBackend.defaultModel,
        llmBaseUrl: validatedLoopback.url,
        llmFormat,
      });
      setPromptInput('');
      await loadWinState();
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setDispatching(false);
    }
  };

  const decideTask = async (taskId: string, decision: 'approve' | 'reject') => {
    setDecidingId(taskId);
    setErrorMsg(null);
    try {
      await apiPost(`/api/windows-agent/tasks/${encodeURIComponent(taskId)}/decide`, { decision });
      await loadWinState();
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setDecidingId(null);
    }
  };

  const clearTasks = async () => {
    try {
      await apiDelete('/api/windows-agent/tasks');
      await loadWinState();
    } catch {
      // ignore
    }
  };

  const runClassify = async (rawValue: string) => {
    const trimmed = rawValue.trim();
    if (!trimmed) return;
    setTesting(true);
    setClassifyErr(null);
    try {
      const payload = trimmed.startsWith('{')
        ? { rawModelOutput: trimmed }
        : { command: trimmed };
      const res = await apiPost<ClassifyResponse>('/api/windows-agent/classify', payload);
      setClassifyRes(res);
    } catch (err) {
      setClassifyRes(null);
      setClassifyErr((err as Error).message);
    } finally {
      setTesting(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'guard' && !classifyRes) {
      void runClassify('Get-Process');
    }
  }, [activeTab, classifyRes]);

  const copyCommand = async () => {
    if (!meta?.oneLiner) return;
    try {
      await navigator.clipboard.writeText(meta.oneLiner);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be blocked in restricted iframes
    }
  };

  const onlineWinNode = winState?.nodes.find((n) => n.online);
  const host = winState?.host;
  const badge = classifyRes ? verdictStyles(classifyRes.verdict) : null;
  const BadgeIcon = badge?.Icon;

  return (
    <div
      data-testid="windows-local-agent-panel"
      className="p-5 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-3.5"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Monitor className="w-4 h-4 text-sky-500 shrink-0" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
            Локальная модель → Управление Windows
          </h3>
          <span
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-mono text-[10px] border shrink-0 ${
              onlineWinNode
                ? 'bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800'
                : 'bg-slate-100 text-slate-600 border-slate-300 dark:bg-slate-900 dark:text-slate-400 dark:border-slate-700'
            }`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${onlineWinNode ? 'bg-emerald-500' : 'bg-amber-500'}`} />
            {onlineWinNode ? `${onlineWinNode.deviceName}` : 'Хост'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => void runProbeLlms()}
            disabled={probingLlms}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-300 dark:border-slate-700 hover:border-sky-500 text-[11px] font-medium text-slate-700 dark:text-slate-200 disabled:opacity-50"
          >
            <RefreshCw className={`w-3 h-3 ${probingLlms ? 'animate-spin' : ''}`} />
            <span>Проверить LLM</span>
          </button>
          <a
            href={downloadHref}
            download="omni-windows-local-agent.ps1"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-medium"
          >
            <Download className="w-3 h-3" />
            <span>Скачать .ps1</span>
          </a>
        </div>
      </div>

      {/* Live Telemetry Bar (Connected Windows PC or Real Host) */}
      {(onlineWinNode || host) && (
        <div
          data-testid="windows-telemetry-bar"
          className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 text-[11px]"
        >
          <div className="min-w-0">
            <div className="flex items-center gap-1 text-slate-500">
              <Monitor className="w-3 h-3 shrink-0" />
              <span>Узел</span>
            </div>
            <div className="font-mono font-medium text-slate-900 dark:text-slate-100 truncate">
              {onlineWinNode ? onlineWinNode.hostname : host!.hostname}
            </div>
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1 text-slate-500">
              <Cpu className="w-3 h-3 shrink-0" />
              <span>CPU / Ядра</span>
            </div>
            <div className="font-mono font-medium text-slate-900 dark:text-slate-100 truncate">
              {onlineWinNode ? `${onlineWinNode.cpuCount} vCPU · win32` : `${host!.cpuCount} vCPU · load ${host!.loadAvg1m}`}
            </div>
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1 text-slate-500">
              <HardDrive className="w-3 h-3 shrink-0" />
              <span>RAM</span>
            </div>
            <div className="font-mono font-medium text-slate-900 dark:text-slate-100 truncate">
              {onlineWinNode
                ? `свободно ${onlineWinNode.ramFreeGb}/${onlineWinNode.ramTotalGb} ГБ`
                : `${host!.ramUsedGb}/${host!.ramTotalGb} ГБ (${host!.ramUsagePct}%)`}
            </div>
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1 text-slate-500">
              <Clock className="w-3 h-3 shrink-0" />
              <span>Статистика</span>
            </div>
            <div className="font-mono font-medium text-slate-900 dark:text-slate-100 truncate">
              {winState
                ? `ок:${winState.stats.executed} hitl:${winState.stats.pendingHitl} бан:${winState.stats.blocked}`
                : formatUptime(host!.uptimeSec)}
            </div>
          </div>
        </div>
      )}

      {/* Local LLM Probe Results (only shown after probe) */}
      {runtimes && (
        <div data-testid="windows-llm-probe" className="space-y-1.5">
          <div className="flex flex-wrap gap-1.5">
            {runtimes.map((rt) => (
              <button
                key={rt.id}
                type="button"
                onClick={() => applyDiscoveredRuntime(rt)}
                title={`Выбрать ${rt.baseUrl}`}
                className={`inline-flex items-center gap-1.5 px-2 py-1 rounded border text-[11px] font-mono transition-colors ${
                  llmBaseUrl.replace(/\/+$/, '') === rt.baseUrl.replace(/\/+$/, '')
                    ? 'ring-1 ring-sky-500 '
                    : ''
                }${
                  rt.reachable
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-300 hover:border-sky-500'
                    : 'bg-slate-50 border-slate-200 text-slate-500 dark:bg-slate-950 dark:border-slate-800 dark:text-slate-400 hover:border-slate-400'
                }`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${rt.reachable ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                <span>{rt.name.replace(/ Server| Local/g, '')}</span>
                {rt.reachable ? (
                  <span>{rt.latencyMs}мс · {rt.models.length} мод.</span>
                ) : (
                  <span>офлайн</span>
                )}
              </button>
            ))}
          </div>
          {runtimes.some((rt) => rt.reachable && rt.models.length > 0) && (
            <div className="flex flex-wrap items-center gap-1 text-[10px] font-mono">
              <span className="text-slate-500">Обнаруженные модели (клик = выбрать):</span>
              {runtimes
                .filter((rt) => rt.reachable)
                .flatMap((rt) =>
                  rt.models.slice(0, 6).map((mName) => (
                    <button
                      key={`${rt.id}-${mName}`}
                      type="button"
                      onClick={() => applyDiscoveredRuntime(rt, mName)}
                      className={`px-2 py-0.5 rounded border transition-colors ${
                        model === mName
                          ? 'bg-sky-600 text-white border-sky-600'
                          : 'border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:border-sky-500'
                      }`}
                    >
                      {mName}
                    </button>
                  )),
                )}
            </div>
          )}
        </div>
      )}

      {/* Section Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        <div className="flex flex-wrap gap-1">
          {(
            [
              ['console', 'Консоль и задачи'],
              ['connect', 'Подключить ПК (.ps1)'],
              ['guard', 'Тестер DCG'],
            ] as Array<[PanelTab, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                activeTab === id
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {label}
              {id === 'console' && (winState?.stats.pendingHitl ?? 0) > 0 && (
                <span className="ml-1.5 px-1.5 py-0 rounded bg-amber-400 text-slate-950 font-mono text-[10px]">
                  {winState!.stats.pendingHitl}
                </span>
              )}
            </button>
          ))}
        </div>
        {activeTab === 'console' && (winState?.tasks.length ?? 0) > 0 && (
          <button
            type="button"
            onClick={() => void clearTasks()}
            className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] text-slate-500 hover:text-red-500"
          >
            <Trash2 className="w-3 h-3" />
            <span>Очистить</span>
          </button>
        )}
      </div>

      {/* Tab 1: Real Live Console & Execution Feed */}
      {activeTab === 'console' && (
        <div className="space-y-3">
          {/* Quick 1-click real tasks */}
          <div className="flex flex-wrap gap-1.5">
            {QUICK_TASKS.map((qt) => (
              <button
                key={qt.label}
                type="button"
                disabled={dispatching}
                onClick={() => void dispatchTask(qt.prompt)}
                className={`px-2 py-1 rounded text-[11px] font-medium border transition-colors disabled:opacity-50 ${
                  qt.kind === 'allow'
                    ? 'border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                    : qt.kind === 'ask'
                      ? 'border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40'
                      : 'border-red-300 dark:border-red-800 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40'
                }`}
              >
                {qt.label}
              </button>
            ))}
          </div>

          {/* Natural language task dispatch form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void dispatchTask(promptInput);
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={promptInput}
              onChange={(e) => setPromptInput(e.target.value)}
              placeholder="Задача для Windows (напр. покажи процессы, место на дисках, запусти Блокнот)..."
              aria-label="Задача для Windows-агента"
              className="flex-1 min-w-0 px-3 py-2 rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
            />
            <button
              type="submit"
              disabled={dispatching || !promptInput.trim()}
              className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{dispatching ? 'Запуск…' : 'Выполнить'}</span>
            </button>
          </form>

          {errorMsg && (
            <div className="p-2.5 rounded-md bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {errorMsg}
            </div>
          )}

          {/* Live Task Feed */}
          <div data-testid="windows-task-feed" className="space-y-2.5 max-h-[520px] overflow-y-auto pr-0.5">
            {(!winState || winState.tasks.length === 0) ? (
              <div className="p-4 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500 dark:text-slate-400">
                Нажмите любую быструю команду выше (например «Топ процессов» или «Блокнот») — здесь появится реальный план, DCG-проверка, HITL-подтверждение и живой вывод системы.
              </div>
            ) : (
              winState.tasks.map((task) => {
                const v = verdictStyles(task.verdict);
                const VIcon = v.Icon;
                const st = statusMeta(task.status);
                return (
                  <div
                    key={task.id}
                    data-testid="windows-task-card"
                    className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border font-mono text-[10px] font-semibold ${v.className}`}>
                          <VIcon className="w-3 h-3" />
                          {v.label}
                        </span>
                        <span className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                          {task.prompt}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-[10px] font-mono shrink-0">
                        <span className={st.className}>{st.label}</span>
                        {typeof task.durationMs === 'number' && (
                          <span className="text-slate-500">{task.durationMs} мс</span>
                        )}
                      </div>
                    </div>

                    {task.command && (
                      <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-slate-900 border border-slate-800">
                        <code className="font-mono text-[11px] text-sky-300 break-all">
                          PS&gt; {task.command}
                        </code>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono text-[10px] text-slate-400">
                            {task.plannerSource === 'local_llm' ? `LLM: ${task.modelUsed}` : 'авто-план'}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard?.writeText(task.command).catch(() => {});
                              setCopiedTaskId(task.id);
                              window.setTimeout(() => setCopiedTaskId(null), 1500);
                            }}
                            aria-label="Копировать команду PowerShell"
                            className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-100"
                          >
                            {copiedTaskId === task.id ? (
                              <Check className="w-3 h-3 text-emerald-400" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Real Inline HITL Approval Controls */}
                    {task.status === 'hitl_pending' && (
                      <div className="flex flex-wrap items-center justify-between gap-2 p-2 rounded bg-amber-50/70 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800">
                        <span className="text-[11px] text-amber-800 dark:text-amber-200">
                          {task.reason}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={decidingId === task.id}
                            onClick={() => void decideTask(task.id, 'approve')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-medium disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Одобрить</span>
                          </button>
                          <button
                            type="button"
                            disabled={decidingId === task.id}
                            onClick={() => void decideTask(task.id, 'reject')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-700 hover:bg-slate-600 text-white text-[11px] font-medium disabled:opacity-50"
                          >
                            <XCircle className="w-3 h-3" />
                            <span>Отклонить</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {task.stdout && (
                      <pre className="p-2.5 rounded bg-[#070B12] border border-slate-800 font-mono text-[11px] text-emerald-300 overflow-x-auto whitespace-pre leading-relaxed max-h-44">
                        {task.stdout}
                      </pre>
                    )}

                    {task.stderr && (
                      <div className="p-2 rounded bg-red-950/30 border border-red-900/60 font-mono text-[11px] text-red-300 break-words">
                        {task.stderr}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Tab 2: Connect Real Windows PC (.ps1) */}
      {activeTab === 'connect' && (
        <div className="space-y-3">
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Запустите скрипт на Windows 10/11 с флагом <span className="font-mono">-Connect</span> — ПК сразу появится здесь со статусом <span className="text-emerald-500 font-medium">online</span>, начнёт слать живую телеметрию CPU/RAM/дисков и забирать одобренные задачи из очереди выше. Локальная модель вызывается только по <span className="font-mono">127.0.0.1</span>.
          </p>

          <div className="flex flex-wrap gap-1.5">
            {WINDOWS_LLM_BACKENDS.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => {
                  setBackendId(b.id);
                  setLlmBaseUrl(b.baseUrl);
                  setLlmFormat(b.format);
                  setModel(b.defaultModel);
                }}
                className={`px-2.5 py-1 rounded text-xs font-mono border transition-colors ${
                  backendId === b.id
                    ? 'bg-sky-600 text-white border-sky-600'
                    : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-sky-500'
                }`}
              >
                {b.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            <label className="block space-y-1">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">Loopback URL модели</span>
              <input
                type="text"
                value={llmBaseUrl}
                onChange={(e) => setLlmBaseUrl(e.target.value)}
                placeholder="http://127.0.0.1:11434"
                aria-label="Loopback URL локальной модели"
                className="w-full px-2.5 py-1.5 rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 font-mono text-xs text-slate-900 dark:text-slate-100"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">Формат API</span>
              <select
                value={llmFormat}
                onChange={(e) => setLlmFormat(e.target.value === 'openai' ? 'openai' : 'ollama')}
                aria-label="Формат API локальной модели"
                className="w-full px-2.5 py-1.5 rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 font-mono text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="ollama">Ollama (/api/chat)</option>
                <option value="openai">OpenAI (/v1/chat/completions)</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">Локальная модель</span>
              <input
                type="text"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder={activeBackend.defaultModel}
                className="w-full px-2.5 py-1.5 rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 font-mono text-xs text-slate-900 dark:text-slate-100"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">Имя Windows-узла</span>
              <input
                type="text"
                value={deviceName}
                onChange={(e) => setDeviceName(e.target.value)}
                placeholder="Windows-Local-Agent"
                className="w-full px-2.5 py-1.5 rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 font-mono text-xs text-slate-900 dark:text-slate-100"
              />
            </label>
          </div>
          {validatedLoopback.error && (
            <div className="text-[11px] text-red-600 dark:text-red-400">
              {validatedLoopback.error}
            </div>
          )}

          {meta && (
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <code className="flex-1 min-w-0 truncate px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 font-mono text-[11px] text-sky-300">
                  {meta.oneLiner}
                </code>
                <button
                  type="button"
                  onClick={() => void copyCommand()}
                  className="shrink-0 inline-flex items-center gap-1 px-2.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-white"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>Копировать</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowScript((v) => !v)}
                  className="shrink-0 px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 hover:border-sky-500 text-xs font-mono text-slate-700 dark:text-slate-200"
                >
                  {showScript ? 'Скрыть код' : 'Код .ps1'}
                </button>
              </div>
              {showScript && meta.script && (
                <pre
                  data-testid="windows-ps-preview"
                  className="p-3 rounded-lg bg-[#070B12] border border-slate-800 font-mono text-[10px] text-slate-200 overflow-x-auto whitespace-pre leading-relaxed max-h-60"
                >
                  {meta.script}
                </pre>
              )}
            </div>
          )}

          {/* Connected Windows Nodes List */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
              <Activity className="w-3.5 h-3.5 text-emerald-500" />
              <span>Подключённые Windows-узлы ({winState?.nodes.length ?? 0})</span>
            </div>
            {(!winState || winState.nodes.length === 0) ? (
              <div className="p-3 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-[11px] text-slate-500 dark:text-slate-400">
                Внешние Windows-ПК пока не подключены. Выполните команду выше в PowerShell на вашем компьютере.
              </div>
            ) : (
              winState.nodes.map((node) => (
                <div
                  key={node.id}
                  className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 font-medium text-slate-900 dark:text-slate-100">
                      <span className={`w-2 h-2 rounded-full ${node.online ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                      <span className="truncate">{node.deviceName}</span>
                      <span className="font-mono text-[10px] text-slate-500">{node.osVersion}</span>
                    </div>
                    <div className="font-mono text-[10px] text-slate-500 mt-0.5">
                      {node.model} ({node.llmOnline ? 'LLM online' : 'LLM offline'}) · RAM {node.ramFreeGb}/{node.ramTotalGb} ГБ
                      {node.diskSummary ? ` · ${node.diskSummary}` : ''}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Tab 3: Raw DCG Guard Tester */}
      {activeTab === 'guard' && (
        <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
              Проверка команды PowerShell / JSON модели
            </span>
            <div className="flex flex-wrap gap-1">
              {SAMPLE_CHECKS.map((sample) => (
                <button
                  key={sample.label}
                  type="button"
                  onClick={() => {
                    setTestInput(sample.value);
                    void runClassify(sample.value);
                  }}
                  className={`px-2 py-0.5 rounded text-[10px] font-mono border ${
                    sample.kind === 'allow'
                      ? 'border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                      : sample.kind === 'ask'
                        ? 'border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40'
                        : 'border-red-300 dark:border-red-800 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40'
                  }`}
                >
                  {sample.label}
                </button>
              ))}
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runClassify(testInput);
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={testInput}
              onChange={(e) => setTestInput(e.target.value)}
              placeholder="Get-Process или JSON от локальной модели..."
              aria-label="Команда PowerShell для проверки DCG"
              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-md bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-mono text-xs text-slate-900 dark:text-slate-100"
            />
            <button
              type="submit"
              disabled={testing || !testInput.trim()}
              className="shrink-0 px-3 py-1.5 rounded-md bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-700 text-white text-xs font-medium disabled:opacity-50"
            >
              {testing ? '…' : 'Проверить'}
            </button>
          </form>

          {classifyErr && (
            <div className="text-[11px] text-red-600 dark:text-red-400">{classifyErr}</div>
          )}

          {classifyRes && badge && BadgeIcon && (
            <div
              data-testid="windows-guard-result"
              className="flex flex-wrap items-start gap-2 pt-1 text-xs"
            >
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border font-mono text-[11px] font-semibold shrink-0 ${badge.className}`}
              >
                <BadgeIcon className="w-3.5 h-3.5" />
                {badge.label}
              </span>
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="text-slate-800 dark:text-slate-200">{classifyRes.reason}</div>
                <div className="font-mono text-[10px] text-slate-500">
                  правило: {classifyRes.matchedRule} · риск: {classifyRes.risk}
                  {classifyRes.proposal?.overriddenByGuard
                    ? ` · переопределён risk:${classifyRes.proposal.claimedRisk || 'low'} → ${classifyRes.verdict.toUpperCase()}`
                    : ''}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
