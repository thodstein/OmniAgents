import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Monitor,
  ShieldAlert,
  ShieldCheck,
  ShieldQuestion,
} from 'lucide-react';
import { apiGet, apiPost } from '../api/client';
import {
  WINDOWS_LLM_BACKENDS,
  type WindowsActionVerdict,
  type WindowsLlmBackendId,
} from '../engine/windows_local_agent';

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
}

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

export const WindowsLocalAgentPanel: React.FC = () => {
  const [backendId, setBackendId] = useState<WindowsLlmBackendId>('ollama');
  const [model, setModel] = useState('qwen2.5-coder:7b');
  const [deviceName, setDeviceName] = useState('Windows-Local-Agent');
  const [meta, setMeta] = useState<ScriptMetaResponse | null>(null);
  const [copied, setCopied] = useState(false);

  const [testInput, setTestInput] = useState('Get-Process');
  const [testing, setTesting] = useState(false);
  const [classifyRes, setClassifyRes] = useState<ClassifyResponse | null>(null);
  const [classifyErr, setClassifyErr] = useState<string | null>(null);

  const activeBackend = useMemo(
    () => WINDOWS_LLM_BACKENDS.find((b) => b.id === backendId) || WINDOWS_LLM_BACKENDS[0],
    [backendId],
  );

  const downloadHref = useMemo(() => {
    const qs = new URLSearchParams({
      backend: activeBackend.id,
      model: model.trim() || activeBackend.defaultModel,
      llmUrl: activeBackend.baseUrl,
      deviceName: deviceName.trim() || 'Windows-Local-Agent',
    }).toString();
    return `/api/windows-agent/script?${qs}`;
  }, [activeBackend, model, deviceName]);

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
    void runClassify('Get-Process');
  }, []);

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

  const badge = classifyRes ? verdictStyles(classifyRes.verdict) : null;
  const BadgeIcon = badge?.Icon;

  return (
    <div
      data-testid="windows-local-agent-panel"
      className="p-5 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Monitor className="w-4 h-4 text-sky-500 shrink-0" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Локальная модель → Управление Windows (.ps1)
          </h3>
        </div>
        <a
          href={downloadHref}
          download="omni-windows-local-agent.ps1"
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Скачать .ps1</span>
        </a>
      </div>

      <p className="text-xs text-slate-600 dark:text-slate-400">
        Подключает локальную LLM на loopback (<span className="font-mono">127.0.0.1</span>) к PowerShell на Windows 10/11 с жёстким DCG-контролем <span className="font-mono">ALLOW / ASK_HITL / DENY</span> и без внешних ключей.
      </p>

      {/* Backend selector */}
      <div className="flex flex-wrap gap-1.5">
        {WINDOWS_LLM_BACKENDS.map((b) => (
          <button
            key={b.id}
            type="button"
            onClick={() => {
              setBackendId(b.id);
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

      {/* Model & Device inputs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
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

      {/* Copyable PowerShell launch command */}
      {meta && (
        <div className="flex items-center gap-2">
          <code className="flex-1 min-w-0 truncate px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 font-mono text-[11px] text-sky-300">
            {meta.oneLiner}
          </code>
          <button
            type="button"
            onClick={() => void copyCommand()}
            className="shrink-0 inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-white"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>Копировать</span>
          </button>
        </div>
      )}

      {/* Live DCG Guard Tester */}
      <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
            Тестер DCG-фильтра PowerShell / JSON модели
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
    </div>
  );
};
