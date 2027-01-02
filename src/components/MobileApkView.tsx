import React, { useEffect, useState } from 'react';
import {
  Bot,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  KeyRound,
  Mic,
  PauseCircle,
  Pin,
  Play,
  QrCode,
  Radio,
  Redo2,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Terminal,
  Trash2,
  Undo2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { apiGet, apiPost, type OmniAppState } from '../api/client';
import {
  useRemoteBridge,
  type MobilePersona,
  type RemoteCoderKind,
} from '../hooks/useRemoteBridge';
import { extractThinkingBlock } from '../engine/agent_client_helpers';
import { ExplainDisclosure } from './ExplainDisclosure';
import { PWAInstallButton } from './PWAInstallButton';
import { AgentMarkdown } from './shared/AgentMarkdown';
import { EmulatorsHubView } from './EmulatorsHubView';
import { WindowsLocalAgentPanel } from './WindowsLocalAgentPanel';

interface HostPairingInfo {
  hostname: string;
  platform: string;
  nodeVersion: string;
  uptimeSec: number;
  appVersion: string;
  lanAddresses: Array<{ name: string; address: string }>;
  pairingUrl: string;
  archiveFiles: number;
  distillFiles: number;
  availableReleases: string[];
}

interface DaemonScriptMeta {
  filename: string;
  coder: RemoteCoderKind;
  wsUrl: string;
  oneLiner: string;
  script: string;
}

interface Props {
  state: OmniAppState;
  onRefresh: () => Promise<void>;
  onOpenMobileClient?: (persona: MobilePersona) => void;
}

type CompanionTab = 'agents' | 'fleet' | 'terminal' | 'deck' | 'studio';

export const MobileApkView: React.FC<Props> = ({ state, onRefresh, onOpenMobileClient }) => {
  const [mobileTab, setMobileTab] = useState<'bridge' | 'emulators' | 'windows' | 'daemon'>('emulators');
  const [tab, setTab] = useState<CompanionTab>('agents');
  const [qrPersona, setQrPersona] = useState<MobilePersona>('antigravity_mobile');
  const [daemonCoder, setDaemonCoder] = useState<RemoteCoderKind>('claude_code');
  const [daemonMeta, setDaemonMeta] = useState<DaemonScriptMeta | null>(null);
  const [pairing, setPairing] = useState<HostPairingInfo | null>(null);
  const [activeDeck, setActiveDeck] = useState<{
    slides: Array<{ index: number; title: string; bodyText: string; speakerNotes: string }>;
  } | null>(null);
  const [slideIndex, setSlideIndex] = useState(1);
  const [voiceNoteInput, setVoiceNoteInput] = useState('Уточнить VRAM budget 5.2 ГБ на слайде');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Embedded live mobile preview controls
  const [selectedSessionId, setSelectedSessionId] = useState('');
  const [agentPrompt, setAgentPrompt] = useState('');
  const [agentSending, setAgentSending] = useState(false);
  const [termInput, setTermInput] = useState('rg blake3Hex');

  const bridge = useRemoteBridge({
    persona: qrPersona,
    autoConnectWs: true,
    onHitlUpdated: () => {
      void onRefresh();
    },
  });

  useEffect(() => {
    if (!selectedSessionId && bridge.sessions.length > 0) {
      setSelectedSessionId(bridge.sessions[0].id);
    }
  }, [bridge.sessions, selectedSessionId]);

  useEffect(() => {
    apiGet<HostPairingInfo>('/api/mobile/pairing')
      .then((info) => setPairing(info))
      .catch(() => {});
    apiGet<{
      deck: { slides: Array<{ index: number; title: string; bodyText: string; speakerNotes: string }> };
    }>('/api/slides/active')
      .then((d) => setActiveDeck(d.deck))
      .catch(() => {});
  }, []);

  useEffect(() => {
    apiGet<DaemonScriptMeta>(`/api/remote/daemon-script?format=json&coder=${daemonCoder}`)
      .then((d) => setDaemonMeta(d))
      .catch(() => {});
  }, [daemonCoder, bridge.status?.activeTicket.ticketId]);

  const activeSession =
    bridge.sessions.find((s) => s.id === selectedSessionId) ?? bridge.sessions[0] ?? null;
  const pendingApprovals = state.approvals.filter((a) => a.status === 'pending');

  const copyText = (key: string, value: string) => {
    navigator.clipboard?.writeText(value).catch(() => undefined);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
  };

  const handleMacro = async (label: string, endpoint: string, body: Record<string, unknown> = {}) => {
    setStatusMsg(null);
    try {
      await apiPost(endpoint, body);
      setStatusMsg(`Макрос "${label}" выполнен на хост-станции.`);
      await onRefresh();
    } catch (err) {
      setStatusMsg(`Ошибка: ${(err as Error).message}`);
    }
  };

  const handleHandshakeCheck = async () => {
    setStatusMsg(null);
    try {
      const res = await apiPost<{
        ok: boolean;
        mcp?: { ok: boolean; toolsCount?: number; error?: string };
        daemonsCount?: number;
      }>('/api/coders/handshake', { target: 'mcp' });
      setStatusMsg(
        res.mcp?.ok
          ? `MCP Handshake OK (${res.mcp.toolsCount ?? 0} инструментов) · CLI-демонов: ${res.daemonsCount ?? 0}.`
          : `Ошибка MCP Handshake: ${res.mcp?.error || 'недоступен'}`,
      );
    } catch (err) {
      setStatusMsg(`Ошибка проверки подключения: ${(err as Error).message}`);
    }
  };

  const handleSendEmbeddedAgent = async (e?: React.FormEvent, quickText?: string) => {
    e?.preventDefault();
    const text = (quickText ?? agentPrompt).trim();
    if (!text || !activeSession || agentSending) return;
    setAgentSending(true);
    if (!quickText) setAgentPrompt('');
    try {
      await bridge.sendSessionPrompt(activeSession.id, text);
    } finally {
      setAgentSending(false);
    }
  };

  const handleTerminalExec = async (e: React.FormEvent) => {
    e.preventDefault();
    const cmd = termInput.trim();
    if (!cmd) return;
    await bridge.execPty(cmd);
    await onRefresh();
  };

  const handleLiveSlideNote = async () => {
    if (!voiceNoteInput.trim()) return;
    try {
      const res = await apiPost<{
        ok: boolean;
        deck: { slides: Array<{ index: number; title: string; bodyText: string; speakerNotes: string }> };
      }>('/api/slides/live-edit', { slideIndex, noteAppend: voiceNoteInput.trim() });
      setActiveDeck(res.deck);
      setStatusMsg(`Заметка к слайду #${slideIndex} сохранена на диск (.omni/active-deck.json).`);
    } catch (err) {
      setStatusMsg(`Ошибка правки слайда: ${(err as Error).message}`);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Launchpad: Full-Screen Mobile Frankenstein Client (Antigravity Mobile + OpenCode Mobile) */}
      <div className="p-4 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center gap-2.5">
            <Smartphone className="w-5 h-5 text-blue-600 shrink-0" />
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 leading-snug">
              Удалённое управление агентами и Мобильный Франкенштейн (PWA)
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
            <span className={`inline-flex items-center gap-1 font-medium whitespace-nowrap ${bridge.wsState === 'connected' ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
              {bridge.wsState === 'connected' ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
              /ws/remote ({bridge.wsState === 'connected' ? 'подключён' : 'оффлайн'})
            </span>
            <span className="whitespace-nowrap">· WS: <strong className="text-slate-800 dark:text-slate-200">{bridge.status?.liveWsClientsCount ?? 0}</strong></span>
            <span className="whitespace-nowrap">· CLI-демонов: <strong className="text-slate-800 dark:text-slate-200">{bridge.status?.hostDaemonsCount ?? 0}</strong></span>
            <span className="whitespace-nowrap">· Устройств: <strong className="text-slate-800 dark:text-slate-200">{bridge.status?.devices.length ?? 0}</strong></span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 max-w-3xl">
            Двусторонний WebSocket-мост <span className="font-mono">/ws/remote</span> с PIN/QR-сопряжением, живыми сессиями агентов (Antigravity, OpenCode, Claude Code, OmniCoder), синхронизацией HITL-аппрувов, DCG-терминалом и подключением внешних локальных CLI-агентов с вашего ПК.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onOpenMobileClient?.('antigravity_mobile')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium transition-colors whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Открыть Antigravity Mobile</span>
            <ExternalLink className="w-3 h-3 opacity-80" />
          </button>
          <button
            type="button"
            onClick={() => onOpenMobileClient?.('opencode_mobile')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium transition-colors whitespace-nowrap"
          >
            <Terminal className="w-3.5 h-3.5" />
            <span>Открыть OpenCode Mobile</span>
            <ExternalLink className="w-3 h-3 opacity-80" />
          </button>
          <PWAInstallButton compact />
        </div>
      </div>

      {/* Workspace Tabs: 5-OS Emulators / QR Bridge / Windows PC & LLM / External CLI Daemon */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-1.5 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
        <div role="tablist" aria-label="Разделы мобильного моста, эмуляторов и ПК-управления" className="flex flex-wrap items-center gap-1">
          {(
            [
              ['emulators', 'Эмуляторы (5 OS)'],
              ['bridge', 'QR-мост & Телефон'],
              ['windows', 'Windows ПК & Локальные LLM'],
              ['daemon', 'CLI-демон ПК (.mjs)'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              role="tab"
              aria-selected={mobileTab === id}
              type="button"
              onClick={() => setMobileTab(id)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                mobileTab === id
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="hidden sm:inline px-2 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
          {pairing ? `${pairing.hostname} · ${pairing.platform}` : 'Remote Bridge v8.1'}
        </span>
      </div>

      {mobileTab === 'emulators' && (
        <EmulatorsHubView onRefreshAppState={onRefresh} />
      )}

      {mobileTab === 'windows' && (
        <div className="space-y-4">
          <WindowsLocalAgentPanel />
        </div>
      )}

      {mobileTab === 'daemon' && (
        <div className="p-5 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Radio className="w-4 h-4 text-emerald-500" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Внешний CLI-демон ПК (Claude Code / OpenCode / Codex / Antigravity)
              </h3>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleHandshakeCheck()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-emerald-400/50 text-xs font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
              >
                <Play className="w-3 h-3" />
                <span>Тест MCP</span>
              </button>
              <a
                href={`/api/remote/daemon-script?coder=${daemonCoder}`}
                download="omni-remote-agent-daemon.mjs"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium text-blue-600 dark:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Скачать .mjs</span>
              </a>
            </div>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Запустите этот zero-dependency скрипт Node 22+ на вашем рабочем компьютере — он привяжется по WebSocket <span className="font-mono">/ws/remote</span> и позволит управлять локальными CLI-агентами прямо со смартфона со стримингом stdout/stderr.
          </p>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['claude_code', 'Claude Code (claude -p)'],
                ['opencode', 'OpenCode (opencode run)'],
                ['codex', 'Codex CLI (codex exec)'],
                ['cursor', 'Cursor (cursor agent)'],
                ['antigravity', 'Antigravity'],
                ['omnicoder', 'OmniCoder'],
              ] as Array<[RemoteCoderKind, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setDaemonCoder(id)}
                className={`px-2.5 py-1 rounded text-xs font-mono border ${
                  daemonCoder === id
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {daemonMeta && (
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <code className="flex-1 min-w-0 truncate px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 font-mono text-[11px] text-emerald-300">
                  {daemonMeta.oneLiner}
                </code>
                <button
                  type="button"
                  onClick={() => copyText('daemon-cmd', daemonMeta.oneLiner)}
                  className="shrink-0 inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-white"
                >
                  {copiedKey === 'daemon-cmd' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>Копировать</span>
                </button>
              </div>
            </div>
          )}

          {statusMsg && (
            <div
              role="status"
              className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-200"
            >
              {statusMsg}
            </div>
          )}
        </div>
      )}

      {mobileTab === 'bridge' && (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column (7 cols): QR/PIN Pairing, Paired Devices */}
        <div className="lg:col-span-7 space-y-5">
          {/* Card 1: Real QR + 6-Digit PIN Pairing */}
          <div className="p-5 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <QrCode className="w-4 h-4 text-blue-500" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Сопряжение смартфона (QR-код + 6-значный PIN)
                </h3>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setQrPersona('antigravity_mobile');
                    void bridge.refreshStatus('antigravity_mobile');
                  }}
                  className={`px-2 py-1 rounded text-[11px] font-medium border ${
                    qrPersona === 'antigravity_mobile'
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Antigravity QR
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setQrPersona('opencode_mobile');
                    void bridge.refreshStatus('opencode_mobile');
                  }}
                  className={`px-2 py-1 rounded text-[11px] font-medium border ${
                    qrPersona === 'opencode_mobile'
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  OpenCode QR
                </button>
                <button
                  type="button"
                  onClick={() => void bridge.rotatePairing(qrPersona)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-blue-500"
                >
                  <RefreshCw className="w-3 h-3" />
                  Новый PIN
                </button>
              </div>
            </div>

            {bridge.status ? (
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
                <div className="sm:col-span-4 flex justify-center">
                  <img
                    src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(bridge.status.qrSvg)}`}
                    alt="QR-код для сопряжения мобильного устройства"
                    className="w-40 h-40 rounded-xl bg-white p-2 border border-slate-200 dark:border-slate-700 shadow-sm object-contain"
                  />
                </div>
                <div className="sm:col-span-8 space-y-3 min-w-0">
                  <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <div>
                      <div className="text-[11px] text-slate-500">Одноразовый 6-значный PIN сопряжения</div>
                      <div className="font-mono text-2xl font-bold tracking-[0.25em] text-blue-600 dark:text-cyan-400">
                        {bridge.status.activeTicket.pin}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyText('pin', bridge.status!.activeTicket.pin)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-slate-200 dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-200"
                    >
                      {copiedKey === 'pin' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>PIN</span>
                    </button>
                  </div>

                  <div className="space-y-1">
                    <div className="text-[11px] text-slate-500">Прямая ссылка для открытия на смартфоне (с авто-токеном):</div>
                    <div className="flex items-center gap-1.5">
                      <code className="flex-1 min-w-0 truncate px-2.5 py-1.5 rounded bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                        {bridge.status.mobileUrl}
                      </code>
                      <button
                        type="button"
                        onClick={() => copyText('url', bridge.status!.mobileUrl)}
                        className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-blue-600 hover:bg-blue-700 text-white text-xs"
                      >
                        {copiedKey === 'url' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>Копировать</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-mono text-slate-500">
                    <span>WS: {bridge.status.wsUrl}</span>
                    <span>Host: {pairing?.hostname ?? bridge.status.hostId}</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="h-32 rounded-lg bg-slate-100 dark:bg-slate-900 animate-pulse" />
            )}

            <ExplainDisclosure
              compact
              title="Как работает реальное удалённое управление агентами?"
              what="Сервер держит живой WebSocket-канал /ws/remote с криптографическими токенами устройств (BLAKE3 хэш хранится в .omni/remote-bridge/state.json). Задачи с телефона выполняются через реальные серверные движки (DAG, OpenResearch, rg/fd/gitleaks, DCG PTY) или пробрасываются на внешний CLI-демон на вашем ПК."
              why="Это превращает приложение из локальной панели в полноценный удалённый пульт уровня Antigravity Mobile + OpenCode Mobile, который можно установить как PWA на смартфон."
            />
          </div>

          {/* Card 3: Connected Devices & Revocation */}
          <div className="p-5 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <div className="flex items-center gap-2 shrink-0">
                <KeyRound className="w-4 h-4 text-blue-500 shrink-0" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Сопряжённые устройства и сессии ({bridge.status?.devices.length ?? 0})
                </h3>
              </div>
              {pairing && pairing.lanAddresses.length > 0 && (
                <span className="text-[11px] font-mono text-slate-500 truncate min-w-0">
                  LAN: {pairing.lanAddresses.map((a) => a.address).join(', ')}
                </span>
              )}
            </div>

            <div className="space-y-2">
              {(bridge.status?.devices ?? []).map((dev) => (
                <div
                  key={dev.id}
                  className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs font-medium text-slate-900 dark:text-slate-100">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          dev.online ? 'bg-emerald-500' : 'bg-slate-500'
                        }`}
                      />
                      <span className="truncate">{dev.name}</span>
                      <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                        · {dev.role}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 mt-0.5 tabular-nums">
                      Токен: {dev.tokenPreview} · Активность: {new Date(dev.lastSeenAt).toLocaleTimeString('ru-RU')}
                    </div>
                  </div>
                  {dev.id !== 'dev-local-host' && (
                    <button
                      type="button"
                      onClick={() => void bridge.revokeDevice(dev.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded text-xs text-red-600 dark:text-red-400 border border-red-300 dark:border-red-900 hover:bg-red-50 dark:hover:bg-red-950/40 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Отозвать
                    </button>
                  )}
                </div>
              ))}
            </div>

            {statusMsg && (
              <div
                role="status"
                className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-200"
              >
                {statusMsg}
              </div>
            )}
          </div>
        </div>

        {/* Right Column (5 cols): Live Interactive Remote Companion Preview */}
        <div className="lg:col-span-5 flex justify-center">
          <div className="w-full max-w-[420px] rounded-2xl border-2 border-slate-700 bg-[#0B0F17] text-slate-100 shadow-xl overflow-hidden flex flex-col">
            <div className="px-4 py-3 border-b border-slate-800 bg-[#0E131F] flex items-center justify-between text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <Bot className="w-4 h-4 text-blue-400 shrink-0" />
                <span className="font-semibold truncate">Живой предпросмотр Mobile</span>
              </div>
              <button
                type="button"
                onClick={() => onOpenMobileClient?.(qrPersona)}
                className="text-[11px] font-medium text-blue-400 hover:text-blue-300 shrink-0"
              >
                Во весь экран →
              </button>
            </div>

            <div className="p-3.5 min-h-[470px] max-h-[540px] flex-1 overflow-y-auto space-y-3">
              {tab === 'agents' && (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-2 gap-1.5">
                    {[...bridge.sessions]
                      .filter((s) => !s.archived || s.id === activeSession?.id)
                      .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)))
                      .slice(0, 6)
                      .map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          title={s.title}
                          onClick={() => setSelectedSessionId(s.id)}
                          className={`min-w-0 px-2.5 py-1.5 rounded-md text-[11px] font-medium border inline-flex items-center gap-1 transition-colors ${
                            s.id === activeSession?.id
                              ? 'bg-blue-600 border-blue-600 text-white'
                              : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
                          }`}
                        >
                          {s.pinned && <Pin className="w-2.5 h-2.5 text-amber-300 shrink-0" />}
                          {s.parentSessionId && (
                            <span className="text-[9px] font-mono text-cyan-300 shrink-0">sub</span>
                          )}
                          <span className="truncate">{s.title.split('·')[0].trim()}</span>
                        </button>
                      ))}
                  </div>

                  {activeSession && (
                    <div className="flex items-center justify-between gap-1.5 text-[10px] font-mono">
                      <button
                        type="button"
                        onClick={() =>
                          void bridge.updateSession(activeSession.id, { autoAccept: !activeSession.autoAccept })
                        }
                        className={`px-2 py-0.5 rounded border inline-flex items-center gap-1 ${
                          activeSession.autoAccept
                            ? 'bg-emerald-950/60 border-emerald-500 text-emerald-200'
                            : 'bg-slate-900 border-slate-800 text-slate-400'
                        }`}
                      >
                        <ShieldCheck className="w-2.5 h-2.5" />
                        Auto-Accept: {activeSession.autoAccept ? 'ВКЛ' : 'ВЫКЛ'}
                      </button>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={(activeSession.undoStack?.length ?? 0) === 0}
                          onClick={() => void bridge.undoTurn(activeSession.id)}
                          aria-label="Отменить шаг в предпросмотре"
                          className="p-1 rounded bg-slate-900 border border-slate-800 text-slate-300 disabled:opacity-35"
                        >
                          <Undo2 className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={(activeSession.redoStack?.length ?? 0) === 0}
                          onClick={() => void bridge.redoTurn(activeSession.id)}
                          aria-label="Вернуть шаг в предпросмотре"
                          className="p-1 rounded bg-slate-900 border border-slate-800 text-slate-300 disabled:opacity-35"
                        >
                          <Redo2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="space-y-2 max-h-[250px] overflow-y-auto pr-1">
                    {activeSession?.messages.slice(-8).map((m) => {
                      const parsed = m.role === 'user' ? null : extractThinkingBlock(m.content);
                      return (
                        <div
                          key={m.id}
                          className={`p-2.5 rounded-lg text-[11px] ${
                            m.role === 'user'
                              ? 'ml-5 bg-blue-600 text-white'
                              : m.role === 'tool'
                                ? 'bg-slate-900 border border-slate-800 font-mono text-cyan-300'
                                : 'bg-slate-900/80 border border-slate-800 text-slate-200'
                          }`}
                        >
                          {parsed?.thinking && (
                            <div className="mb-1 text-[10px] font-mono text-indigo-300">
                              [Thinking · {parsed.thinking.length} симв.]
                            </div>
                          )}
                          {m.role === 'user' || m.role === 'tool' ? (
                            <pre className="whitespace-pre-wrap break-words font-sans">
                              {parsed ? parsed.answer || m.content : m.content}
                            </pre>
                          ) : (
                            <AgentMarkdown content={parsed ? parsed.answer || m.content : m.content} />
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap gap-1">
                    {['/status', '!git status --short', '/rg ws/remote', '/gitleaks src'].map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => void handleSendEmbeddedAgent(undefined, q)}
                        className="px-2 py-1 rounded bg-slate-900 border border-slate-800 font-mono text-[10px] text-slate-300 hover:border-blue-500"
                      >
                        {q}
                      </button>
                    ))}
                  </div>

                  {agentPrompt.trimStart().startsWith('!') && (
                    <div className="px-2 py-1 rounded bg-emerald-950/50 border border-emerald-800/80 font-mono text-[10px] text-emerald-200">
                      !shell режим · DCG-песочница + матрица разрешений
                    </div>
                  )}

                  <form onSubmit={(e) => void handleSendEmbeddedAgent(e)} className="flex gap-1.5">
                    <input
                      type="text"
                      value={agentPrompt}
                      onChange={(e) => setAgentPrompt(e.target.value)}
                      placeholder="Команда агенту (/status, !cmd) по WS..."
                      className="flex-1 min-w-0 px-2.5 py-2 rounded bg-slate-950 border border-slate-700 text-xs text-white"
                    />
                    <button
                      type="submit"
                      disabled={agentSending || !agentPrompt.trim()}
                      className="px-3 py-2 rounded bg-blue-600 hover:bg-blue-700 text-white text-xs disabled:opacity-40"
                    >
                      <Send className="w-3.5 h-3.5" />
                    </button>
                  </form>
                </div>
              )}

              {tab === 'fleet' && (
                <div className="space-y-3">
                  <div className="text-xs font-semibold">Флот и управление VRAM</div>
                  <div className="p-3 rounded-lg border border-slate-800 bg-slate-950/70 space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span>VRAM</span>
                      <span className="font-mono">{state.vramUsedMb} / 5200 МБ</span>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleMacro('Обучить локальную модель', '/api/distill/train-and-exam', { template: 'gemma3' })}
                        className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded bg-blue-600 text-white text-xs font-medium"
                      >
                        <Play className="w-3 h-3" />
                        Обучить
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMacro('Освободить VRAM', '/api/distill/train-and-exam', { preemptTest: true })}
                        className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded border border-amber-600 text-amber-400 text-xs font-medium"
                      >
                        <PauseCircle className="w-3 h-3" />
                        VRAM Preempt
                      </button>
                    </div>
                  </div>
                  {state.workers.slice(0, 4).map((w) => (
                    <div key={w.id} className="p-2.5 rounded border border-slate-800 text-xs">
                      <div className="font-medium truncate">{w.title}</div>
                      <div className="text-slate-400 font-mono text-[10px] mt-0.5">
                        {w.coder} · -{w.tokensSavedPct}% токенов
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {tab === 'terminal' && (
                <div className="space-y-3">
                  <div className="text-xs font-semibold">DCG PTY через WebSocket /ws/remote</div>
                  <div className="p-2.5 rounded bg-black text-emerald-300 font-mono text-[11px] space-y-2 min-h-[220px] max-h-[260px] overflow-y-auto border border-slate-800">
                    {bridge.ptyLog.length === 0 ? (
                      <div className="text-slate-500">Готов к выполнению команд...</div>
                    ) : (
                      bridge.ptyLog.map((entry) => (
                        <div key={entry.id} className="space-y-0.5">
                          <div className="text-cyan-400">$ {entry.command}</div>
                          <div className={entry.allowed ? 'text-slate-200 whitespace-pre-wrap break-all' : 'text-red-400'}>
                            {entry.allowed ? entry.stdout || entry.stderr || '(ok)' : `[DCG ${entry.verdict}] ${entry.reason}`}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                  <form onSubmit={handleTerminalExec} className="flex gap-1.5">
                    <input
                      type="text"
                      value={termInput}
                      onChange={(e) => setTermInput(e.target.value)}
                      className="flex-1 min-w-0 px-2.5 py-2 text-xs font-mono rounded bg-slate-950 text-slate-100 border border-slate-700"
                    />
                    <button type="submit" className="px-3 py-2 text-xs rounded bg-emerald-600 text-white font-medium">
                      Run
                    </button>
                  </form>
                </div>
              )}

              {tab === 'deck' && (
                <div className="space-y-3">
                  <div className="text-xs font-semibold">HITL-аппрувы ({pendingApprovals.length})</div>
                  {pendingApprovals.length === 0 ? (
                    <p className="text-xs text-slate-400">Очередь HITL пуста.</p>
                  ) : (
                    pendingApprovals.map((a) => (
                      <div key={a.id} className="p-2.5 rounded border border-amber-700/50 space-y-2 text-xs">
                        <div className="flex items-center gap-1.5 text-amber-400 font-medium">
                          <ShieldAlert className="w-3.5 h-3.5" />
                          <span>{a.source}</span>
                        </div>
                        <div className="font-mono break-all text-[11px]">{a.commandOrAction}</div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => void bridge.decideHitl(a.id, 'approved')}
                            className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded bg-emerald-600 text-white"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => void bridge.decideHitl(a.id, 'rejected')}
                            className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded bg-red-600 text-white"
                          >
                            <X className="w-3.5 h-3.5" />
                            Reject
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-800 text-xs">
                    <button
                      type="button"
                      onClick={() => handleMacro('Очистить OmniGC', '/api/gc/run')}
                      className="py-2 rounded border border-slate-700 hover:bg-slate-800"
                    >
                      Очистить OmniGC
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMacro('Собрать релиз', '/api/releases/build', { version: 'v8.2.0' })}
                      className="py-2 rounded border border-slate-700 hover:bg-slate-800"
                    >
                      Собрать релиз
                    </button>
                  </div>
                </div>
              )}

              {tab === 'studio' && (() => {
                const totalSlides = Math.max(1, activeDeck?.slides.length ?? 1);
                const curSlide = activeDeck?.slides.find((s) => s.index === slideIndex) ?? activeDeck?.slides[0];
                return (
                  <div className="space-y-3 text-xs">
                    <div className="font-semibold">Пульт докладчика (.omni/active-deck.json)</div>
                    <div className="p-3 rounded-lg border border-slate-800 space-y-2">
                      <div className="flex justify-between font-mono text-slate-400">
                        <span>Presenter Remote</span>
                        <span>Слайд {slideIndex} / {totalSlides}</span>
                      </div>
                      {curSlide && (
                        <div className="p-2 rounded bg-slate-900 space-y-1">
                          <div className="font-semibold">{curSlide.title}</div>
                          <div className="text-[11px] text-slate-300 line-clamp-3">{curSlide.bodyText}</div>
                        </div>
                      )}
                      <div className="flex justify-center gap-3">
                        <button
                          type="button"
                          onClick={() => setSlideIndex((s) => Math.max(1, s - 1))}
                          className="p-2 rounded border border-slate-700"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setSlideIndex((s) => Math.min(totalSlides, s + 1))}
                          className="p-2 rounded bg-blue-600 text-white"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    <input
                      type="text"
                      value={voiceNoteInput}
                      onChange={(e) => setVoiceNoteInput(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs rounded bg-slate-900 text-slate-100 border border-slate-700"
                    />
                    <button
                      type="button"
                      onClick={handleLiveSlideNote}
                      className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded border border-blue-600 text-blue-300"
                    >
                      <Mic className="w-3.5 h-3.5" />
                      Сохранить заметку к слайду #{slideIndex}
                    </button>
                  </div>
                );
              })()}
            </div>

            <nav aria-label="Предпросмотр вкладок Mobile" className="grid grid-cols-5 border-t border-slate-800 bg-[#0E131F] text-[10px]">
              {(
                [
                  { key: 'agents' as const, label: 'Агенты', Icon: Bot },
                  { key: 'fleet' as const, label: 'Флот', Icon: Radio },
                  { key: 'terminal' as const, label: 'PTY', Icon: Terminal },
                  { key: 'deck' as const, label: 'HITL', Icon: ShieldCheck },
                  { key: 'studio' as const, label: 'Слайды', Icon: Mic },
                ]
              ).map(({ key, label, Icon }) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setTab(key)}
                  className={`min-h-[44px] py-1.5 flex flex-col items-center justify-center gap-0.5 font-medium transition-colors ${
                    tab === key ? 'text-blue-400 bg-blue-500/10' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              ))}
            </nav>
          </div>
        </div>
      </div>
      )}
    </div>
  );
};
