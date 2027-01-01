import React, { useState } from 'react';
import { Globe, Loader2, Play, Plus, RefreshCw, Trash2, Zap } from 'lucide-react';
import { apiDelete, apiPost } from '../api/client';
import type { McpServerDefinition } from '../engine/catalog';

interface ExternalMcpHubCardProps {
  servers: McpServerDefinition[];
  onRefresh: () => Promise<void>;
}

interface ExternalProbeResponse {
  ok: boolean;
  probe: {
    ok: boolean;
    url: string;
    latencyMs: number;
    protocolVersion?: string;
    serverInfo?: { name?: string; version?: string };
    tools: Array<{ name: string; description: string }>;
    resourcesCount: number;
    promptsCount: number;
    error?: string;
  };
}

interface ExternalCallResponse {
  ok: boolean;
  toolName: string;
  latencyMs: number;
  isError: boolean;
  contentText: string;
  error?: string;
}

export const ExternalMcpHubCard: React.FC<ExternalMcpHubCardProps> = ({ servers, onRefresh }) => {
  const externalServers = servers.filter((s) => s.isExternal && s.endpointUrl);
  const [name, setName] = useState('');
  const [endpointUrl, setEndpointUrl] = useState('');
  const [authEnvKey, setAuthEnvKey] = useState('');
  const [registerBusy, setRegisterBusy] = useState(false);
  const [probingId, setProbingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  // Live tool call state
  const [callServerId, setCallServerId] = useState<string>('');
  const [callToolName, setCallToolName] = useState<string>('');
  const [callArgsJson, setCallArgsJson] = useState<string>('{}');
  const [callBusy, setCallBusy] = useState(false);
  const [callOutput, setCallOutput] = useState<{ ok: boolean; latencyMs: number; text: string } | null>(null);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = endpointUrl.trim();
    if (!url) {
      setErrorMsg('Укажите URL Streamable HTTP MCP-сервера.');
      return;
    }
    setRegisterBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await apiPost<ExternalProbeResponse & { server: McpServerDefinition }>(
        '/api/mcp/external/register',
        {
          name: name.trim() || undefined,
          endpointUrl: url,
          authEnvKey: authEnvKey.trim() || undefined,
        },
      );
      await onRefresh();
      setNoticeMsg(
        res.probe.ok
          ? `Подключён «${res.server.id}»: найдено ${res.probe.tools.length} инструментов (${res.probe.latencyMs} мс, ${res.probe.protocolVersion || '2024-11-05'}).`
          : `Сервер сохранён, но handshake не прошёл: ${res.probe.error}`,
      );
      if (res.probe.ok) {
        setCallServerId(res.server.id);
        if (res.probe.tools[0]?.name) setCallToolName(res.probe.tools[0].name);
      }
      setName('');
      setEndpointUrl('');
      setAuthEnvKey('');
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setRegisterBusy(false);
    }
  };

  const handleProbe = async (serverId: string) => {
    setProbingId(serverId);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await apiPost<ExternalProbeResponse>('/api/mcp/external/probe', { serverId });
      await onRefresh();
      setNoticeMsg(
        res.probe.ok
          ? `Handshake OK: ${res.probe.tools.length} инструментов, ресурсов: ${res.probe.resourcesCount}, промптов: ${res.probe.promptsCount} (${res.probe.latencyMs} мс).`
          : `Handshake ошибка: ${res.probe.error}`,
      );
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setProbingId(null);
    }
  };

  const handleDelete = async (serverId: string) => {
    setDeletingId(serverId);
    setErrorMsg(null);
    try {
      await apiDelete(`/api/mcp/external/${encodeURIComponent(serverId)}`);
      await onRefresh();
      if (callServerId === serverId) {
        setCallServerId('');
        setCallToolName('');
      }
      setNoticeMsg(`Удалён внешний MCP-сервер ${serverId}.`);
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setDeletingId(null);
    }
  };

  const handleCallTool = async () => {
    const sid = callServerId || externalServers[0]?.id;
    const tName = callToolName.trim();
    if (!sid || !tName) {
      setErrorMsg('Выберите сервер и инструмент для вызова.');
      return;
    }
    let parsedArgs: Record<string, unknown> = {};
    try {
      parsedArgs = JSON.parse(callArgsJson || '{}') as Record<string, unknown>;
    } catch {
      setErrorMsg('Аргументы должны быть корректным JSON-объектом.');
      return;
    }
    setCallBusy(true);
    setErrorMsg(null);
    try {
      const res = await apiPost<ExternalCallResponse>('/api/mcp/external/call', {
        serverId: sid,
        toolName: tName,
        args: parsedArgs,
      });
      setCallOutput({
        ok: res.ok,
        latencyMs: res.latencyMs,
        text: res.contentText || res.error || '(пустой ответ)',
      });
    } catch (err) {
      setCallOutput({
        ok: false,
        latencyMs: 0,
        text: (err as Error).message,
      });
    } finally {
      setCallBusy(false);
    }
  };

  const fillSelfTest = () => {
    const base = typeof window !== 'undefined' ? window.location.origin : 'http://127.0.0.1:3000';
    setName('omni-self-mcp');
    setEndpointUrl(`${base}/api/mcp/rpc`);
    setAuthEnvKey('');
  };

  return (
    <section className="p-4 rounded-lg bg-white dark:bg-[#111827] border border-blue-400/40 dark:border-blue-800/60 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Globe className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Внешние MCP-серверы (Live Streamable HTTP Hub)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Подключите любой реальный Streamable HTTP MCP-сервер: живой handshake <span className="font-mono">initialize</span>, автообнаружение инструментов и прямой <span className="font-mono">tools/call</span>.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={fillSelfTest}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-blue-500"
        >
          <Zap className="w-3.5 h-3.5 text-emerald-500" />
          Подставить /api/mcp/rpc
        </button>
      </div>

      <form onSubmit={handleRegister} className="grid grid-cols-1 md:grid-cols-12 gap-2">
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Имя (напр. github-mcp)"
          className="md:col-span-3 px-2.5 py-1.5 text-xs rounded bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
        />
        <input
          type="url"
          value={endpointUrl}
          onChange={(e) => setEndpointUrl(e.target.value)}
          placeholder="https://mcp.example.com/rpc или http://127.0.0.1:8080/mcp"
          className="md:col-span-5 px-2.5 py-1.5 text-xs font-mono rounded bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
        />
        <input
          type="text"
          value={authEnvKey}
          onChange={(e) => setAuthEnvKey(e.target.value)}
          placeholder="Env-переменная токена (опц.)"
          className="md:col-span-2 px-2.5 py-1.5 text-xs font-mono rounded bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
        />
        <button
          type="submit"
          disabled={registerBusy}
          className="md:col-span-2 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50"
        >
          {registerBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
          Подключить
        </button>
      </form>

      {errorMsg && <div className="text-xs font-mono text-red-600 dark:text-red-400">{errorMsg}</div>}
      {noticeMsg && <div className="text-xs font-mono text-emerald-700 dark:text-emerald-300">{noticeMsg}</div>}

      {externalServers.length > 0 && (
        <div className="space-y-2.5 pt-1">
          {externalServers.map((srv) => (
            <div
              key={srv.id}
              className="p-3 rounded border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <span className={`w-2 h-2 rounded-full ${srv.lastProbeOk ? 'bg-emerald-500' : 'bg-red-500'}`} />
                    <span>{srv.id}</span>
                    <span className="font-mono text-[10px] text-slate-500">
                      {srv.protocolVersion || 'HTTP'} · {srv.lastLatencyMs ?? 0} мс
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                    {srv.endpointUrl}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={probingId === srv.id}
                    onClick={() => void handleProbe(srv.id)}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200"
                  >
                    <RefreshCw className={`w-3 h-3 ${probingId === srv.id ? 'animate-spin' : ''}`} />
                    Пинг
                  </button>
                  <button
                    type="button"
                    disabled={deletingId === srv.id}
                    onClick={() => void handleDelete(srv.id)}
                    aria-label={`Удалить ${srv.id}`}
                    className="p-1.5 rounded border border-slate-300 dark:border-slate-700 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>

              {srv.lastProbeError && !srv.lastProbeOk && (
                <div className="text-[11px] font-mono text-red-600 dark:text-red-400">{srv.lastProbeError}</div>
              )}

              {srv.tools.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {srv.tools.slice(0, 18).map((tool) => (
                    <button
                      key={tool}
                      type="button"
                      onClick={() => {
                        setCallServerId(srv.id);
                        setCallToolName(tool);
                      }}
                      className={`px-2 py-0.5 text-[10px] font-mono rounded border transition-colors ${
                        callServerId === srv.id && callToolName === tool
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-emerald-500'
                      }`}
                    >
                      {tool}
                    </button>
                  ))}
                  {srv.tools.length > 18 && (
                    <span className="text-[10px] font-mono text-slate-400 px-1 py-0.5">
                      +{srv.tools.length - 18} ещё
                    </span>
                  )}
                </div>
              )}
            </div>
          ))}

          {/* Quick Live Call Runner */}
          <div className="p-3 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0F17] space-y-2">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
              <select
                value={callServerId || externalServers[0]?.id || ''}
                onChange={(e) => setCallServerId(e.target.value)}
                className="md:col-span-3 px-2 py-1.5 text-xs font-mono rounded bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
              >
                {externalServers.map((s) => (
                  <option key={s.id} value={s.id}>{s.id}</option>
                ))}
              </select>
              <input
                type="text"
                value={callToolName}
                onChange={(e) => setCallToolName(e.target.value)}
                placeholder="Имя инструмента (tools/call)"
                className="md:col-span-3 px-2 py-1.5 text-xs font-mono rounded bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
              />
              <input
                type="text"
                value={callArgsJson}
                onChange={(e) => setCallArgsJson(e.target.value)}
                placeholder='{"key":"val"}'
                className="md:col-span-4 px-2 py-1.5 text-xs font-mono rounded bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
              />
              <button
                type="button"
                disabled={callBusy}
                onClick={() => void handleCallTool()}
                className="md:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-1.5 text-xs font-medium rounded bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50"
              >
                {callBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                Вызвать
              </button>
            </div>
            {callOutput && (
              <pre
                className={`p-2.5 rounded text-[11px] font-mono overflow-x-auto max-h-48 border ${
                  callOutput.ok
                    ? 'bg-slate-950 text-emerald-300 border-emerald-800/50'
                    : 'bg-slate-950 text-red-300 border-red-800/50'
                }`}
              >
                {`[${callOutput.ok ? 'OK' : 'ERROR'} · ${callOutput.latencyMs} мс]\n${callOutput.text}`}
              </pre>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
